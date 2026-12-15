import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { PHOTO_QUALITY, photoWarnings, sharpnessOf } from "./photo-quality";

/** A detailed test picture: fine lines and text, like jewellery under good light. */
const detailed = () =>
  sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1500"><rect width="100%" height="100%" fill="#d8cfc0"/>
      ${Array.from({ length: 60 }, (_, i) => `<line x1="${i * 20}" y1="0" x2="${1200 - i * 20}" y2="1500" stroke="#3a3530" stroke-width="2"/>`).join("")}
      <text x="80" y="300" font-size="120" fill="#111">925 SILVER</text></svg>`),
  ).jpeg().toBuffer();

/** A small sharp ring on a plain white background: a packshot. */
const packshot = () =>
  sharp(
    Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1500"><rect width="100%" height="100%" fill="#ffffff"/>
      <circle cx="600" cy="750" r="120" fill="none" stroke="#8a8174" stroke-width="10"/><circle cx="600" cy="620" r="18" fill="#cfd8e8" stroke="#555" stroke-width="3"/></svg>`),
  ).jpeg().toBuffer();

describe("photo quality", () => {
  it("scores a detailed photo sharp and the same photo blurred as blurry", async () => {
    const sharpPhoto = await detailed();
    const blurred = await sharp(sharpPhoto).blur(8).jpeg().toBuffer();
    expect(await sharpnessOf(sharpPhoto)).toBeGreaterThan(PHOTO_QUALITY.minSharpness * 2);
    expect(await sharpnessOf(blurred)).toBeLessThan(PHOTO_QUALITY.minSharpness);
  });

  it("does not call a sharp piece on plain white blurry", async () => {
    expect(await sharpnessOf(await packshot())).toBeGreaterThan(PHOTO_QUALITY.minSharpness);
  });

  it("warns about small and blurry photos, and nothing else", () => {
    expect(photoWarnings(1500, 400)).toEqual([]);
    expect(photoWarnings(900, 400)).toEqual(["small"]);
    expect(photoWarnings(1500, 10)).toEqual(["blurry"]);
    expect(photoWarnings(800, 10)).toEqual(["small", "blurry"]);
    expect(photoWarnings(800, null)).toEqual(["small"]);
  });
});
