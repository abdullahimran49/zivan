import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";
import { StorageUnavailableError } from "./storage";

export { StorageUnavailableError };

/**
 * Private files: refund receipts, which can show account numbers. They never go in the public photo
 * bucket (its address serves every key). On R2 they live in a separate bucket with no public access
 * (R2_PRIVATE_BUCKET, same account keys); in development in .private-uploads. Staff read them only
 * through an authenticated route. Uploads are re-encoded, so what is stored is always a plain WebP
 * with no metadata, whatever was sent.
 */

export const LOCAL_PRIVATE_DIR = path.join(process.cwd(), ".private-uploads");
export const MAX_PROOF_BYTES = 8 * 1024 * 1024;
const FORMATS = new Set(["jpeg", "png", "webp", "heif", "avif"]);

export class ProofError extends Error {}

/** Keys we make look like this; anything else is refused before touching storage. */
export const isPrivateKey = (key: unknown): key is string => typeof key === "string" && /^refunds\/[a-z0-9]{10,40}\/[a-z0-9]{12,24}\.webp$/.test(key);

function bucket() {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_PRIVATE_BUCKET } = process.env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_PRIVATE_BUCKET) return null;
  const client = new S3Client({ region: "auto", endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY } });
  return { client, name: R2_PRIVATE_BUCKET };
}

function ensureAvailable() {
  const remote = bucket();
  if (!remote && process.env.VERCEL) throw new StorageUnavailableError("Private file storage is not set up yet (R2_PRIVATE_BUCKET).");
  return remote;
}

/** Stores a refund receipt (photo or screenshot) for an exchange and returns its key. */
export async function storeRefundProof(exchangeId: string, file: Blob) {
  if (!/^[a-z0-9]{10,40}$/.test(exchangeId)) throw new ProofError("Unknown exchange.");
  if (file.size === 0) throw new ProofError("Add a photo or screenshot of the transfer receipt.");
  if (file.size > MAX_PROOF_BYTES) throw new ProofError("The receipt is too large. Use a file under 8 MB.");
  const input = Buffer.from(await file.arrayBuffer());
  let body: Buffer;
  try {
    const meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
    if (!meta.format || !FORMATS.has(meta.format)) throw new Error("format");
    body = await sharp(input, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
  } catch {
    throw new ProofError("The receipt must be a photo or screenshot (JPEG, PNG or WebP).");
  }
  const key = `refunds/${exchangeId}/${randomBytes(12).toString("hex").slice(0, 20)}.webp`;
  const remote = ensureAvailable();
  if (remote) {
    await remote.client.send(new PutObjectCommand({ Bucket: remote.name, Key: key, Body: body, ContentType: "image/webp", CacheControl: "private, no-store" }));
  } else {
    const target = path.join(LOCAL_PRIVATE_DIR, key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, body);
  }
  return key;
}

/** Reads a private file. Null when the key is not one of ours or the file is gone. */
export async function readPrivateFile(key: string): Promise<Uint8Array | null> {
  if (!isPrivateKey(key)) return null;
  const remote = ensureAvailable();
  try {
    if (remote) {
      const out = await remote.client.send(new GetObjectCommand({ Bucket: remote.name, Key: key }));
      return out.Body ? await out.Body.transformToByteArray() : null;
    }
    return new Uint8Array(await readFile(path.join(LOCAL_PRIVATE_DIR, key)));
  } catch {
    return null;
  }
}

/** Removes a receipt that was stored but never attached (the refund was refused). Never throws. */
export async function deletePrivateFile(key: string) {
  if (!isPrivateKey(key)) return;
  try {
    const remote = ensureAvailable();
    if (remote) await remote.client.send(new DeleteObjectCommand({ Bucket: remote.name, Key: key }));
    else await rm(path.join(LOCAL_PRIVATE_DIR, key), { force: true });
  } catch {
    // An orphaned private file is harmless: nothing links to it.
  }
}
