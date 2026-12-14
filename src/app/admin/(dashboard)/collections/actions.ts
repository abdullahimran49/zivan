"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { readCollectionForm } from "@/lib/admin/collection-input";
import { addPieces, CollectionError, createCollection, deleteCollection, moveCollection, movePiece, removePiece, updateCollection } from "@/lib/admin/collections";
import { CATALOG_TAG } from "@/lib/catalog";
import { MAX_PIECES } from "@/lib/collections";
import { requireStaff } from "@/lib/staff/session";

export type CollectionFormState = { error?: string; fields?: Record<string, string>; saved?: string };
export type PiecesState = { error?: string; done?: string };

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
/** Ids are cuids; anything else is not ours, so it is never sent to the database. */
const ID = /^[a-z0-9]{10,40}$/;
const id = (v: FormDataEntryValue | null) => (ID.test(str(v)) ? str(v) : "");

/** Refreshes the shop and the dashboard pages that show collections. */
function refresh(collectionId?: string) {
  updateTag(CATALOG_TAG);
  revalidatePath("/admin/collections");
  if (collectionId) revalidatePath(`/admin/collections/${collectionId}`);
}

export async function saveCollectionAction(_prev: CollectionFormState, form: FormData): Promise<CollectionFormState> {
  const staff = await requireStaff("catalog.collections");
  const collectionId = id(form.get("id"));
  if (str(form.get("id")) && !collectionId) return { error: "This collection no longer exists." };
  const read = readCollectionForm(form);
  if ("fields" in read) return { error: "Please check the highlighted fields.", fields: read.fields };

  let created: string | null = null;
  try {
    if (collectionId) await updateCollection(staff, collectionId, read.input, str(form.get("updatedAt")) || null);
    else created = (await createCollection(staff, read.input)).id;
  } catch (error) {
    if (error instanceof CollectionError) return { error: error.message, fields: error.fields };
    throw error;
  }
  refresh(collectionId || undefined);
  if (created) redirect(`/admin/collections/${created}?created=1`);
  return { saved: "Saved. The shop shows the change now." };
}

export async function deleteCollectionAction(_prev: PiecesState, form: FormData): Promise<PiecesState> {
  const staff = await requireStaff("catalog.collections");
  const collectionId = id(form.get("id"));
  if (!collectionId) return { error: "This collection no longer exists." };
  if (str(form.get("confirm")) !== "delete") return { error: "Tick the box to confirm, then delete." };
  try {
    await deleteCollection(staff, collectionId);
  } catch (error) {
    if (error instanceof CollectionError) return { error: error.message };
    throw error;
  }
  refresh();
  redirect("/admin/collections?deleted=1");
}

/** One form for a collection's pieces; the pressed button says what to do ("remove:<id>", "up:<id>", "add"). */
export async function piecesAction(_prev: PiecesState, form: FormData): Promise<PiecesState> {
  const staff = await requireStaff("catalog.collections");
  const collectionId = id(form.get("id"));
  if (!collectionId) return { error: "This collection no longer exists." };
  const [op, target = ""] = str(form.get("op")).split(":");
  try {
    if (op === "add") {
      const ids = form.getAll("productId").slice(0, MAX_PIECES).map(id).filter(Boolean);
      const n = await addPieces(staff, collectionId, ids);
      refresh(collectionId);
      return { done: `Added ${n} ${n === 1 ? "piece" : "pieces"}.` };
    }
    if (!ID.test(target)) return { error: "Choose a piece." };
    if (op === "remove") await removePiece(staff, collectionId, target);
    else if (op === "up" || op === "down") await movePiece(staff, collectionId, target, op === "up" ? -1 : 1);
    else return { error: "Unknown action." };
  } catch (error) {
    if (error instanceof CollectionError) return { error: error.message };
    throw error;
  }
  refresh(collectionId);
  return { done: op === "remove" ? "Removed from the collection. The piece itself is unchanged." : "Order saved." };
}

export async function moveCollectionAction(_prev: PiecesState, form: FormData): Promise<PiecesState> {
  const staff = await requireStaff("catalog.collections");
  const [op, target = ""] = str(form.get("op")).split(":");
  if (!ID.test(target) || (op !== "up" && op !== "down")) return { error: "Choose a collection." };
  try {
    await moveCollection(staff, target, op === "up" ? -1 : 1);
  } catch (error) {
    if (error instanceof CollectionError) return { error: error.message };
    throw error;
  }
  refresh();
  return { done: "Order saved. Menus show collections in this order." };
}
