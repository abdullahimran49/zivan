import { describe, expect, it } from "vitest";
import { sizesFrom } from "./sizes";

describe("sizesFrom", () => {
  it("reads sizes separated by commas, semicolons or new lines, keeping spaces inside a size", () => {
    expect(sizesFrom("6, 7;8\n US 9 ", [], 30).sizes).toEqual(["6", "7", "8", "US 9"]);
    expect(sizesFrom("16 inch, 18  inch", [], 30).sizes).toEqual(["16 inch", "18 inch"]);
  });
  it("leaves out empty entries, repeats and sizes the piece already has", () => {
    expect(sizesFrom("6,,7, 7, 8", ["8"], 30)).toEqual({ sizes: ["6", "7"], skipped: ["7", "8"] });
    expect(sizesFrom("small, SMALL", ["Small"], 30)).toEqual({ sizes: [], skipped: ["small", "SMALL"] });
  });
  it("takes no more than there is room for", () => {
    expect(sizesFrom("5, 6, 7, 8", [], 2)).toEqual({ sizes: ["5", "6"], skipped: ["7", "8"] });
    expect(sizesFrom("5", [], 0)).toEqual({ sizes: [], skipped: ["5"] });
  });
  it("cuts a size to the field's length", () => {
    expect(sizesFrom("x".repeat(50), [], 1).sizes[0]).toHaveLength(40);
  });
});
