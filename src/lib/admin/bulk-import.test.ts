import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";
import { FIELDS, IMPORT_LIMITS, matchPhotos, parseCsv, readImport, TEMPLATE_HEADER, TEMPLATE_ROWS, type ImportCategory } from "./bulk-import";

const categories: ImportCategory[] = [
  { id: "c-s-rings", line: "SILVER", slug: "rings", name: "Rings" },
  { id: "c-s-neck", line: "SILVER", slug: "necklaces", name: "Necklaces" },
  { id: "c-f-ear", line: "FASHION", slug: "earrings", name: "Earrings" },
  { id: "c-f-rings", line: "FASHION", slug: "rings", name: "Rings" },
];
const csv = (rows: string[][]) => rows.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(",")).join("\n");
const head = ["handle", "name", "line", "category", "price", "stock", "size", "sku"];

describe("parseCsv", () => {
  it("reads quotes, commas and line breaks inside cells, and Windows line ends", () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi""\nthere"\r\n\r\n')).toEqual([
      ["a", "b"],
      ["x, y", 'say "hi"\nthere'],
    ]);
  });
  it("finds semicolon and tab separators, and drops a byte-order mark", () => {
    expect(parseCsv("﻿a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
    expect(parseCsv("a\tb\n1\t2")).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("readImport", () => {
  it("reads the template into pieces, sizes grouped by handle", () => {
    const plan = readImport(toCsv(TEMPLATE_HEADER, TEMPLATE_ROWS), categories);
    expect(plan.errors).toEqual([]);
    expect(plan.pieces.map((p) => [p.handle, p.input.name, p.input.line, p.input.categoryId, p.input.variants.length, p.rows])).toEqual([
      ["zara-hoops", "Zara Hoops", "FASHION", "c-f-ear", 1, [2]],
      ["ayla-ring", "Ayla Solitaire Ring", "SILVER", "c-s-rings", 2, [3, 4]],
    ]);
    const ayla = plan.pieces[1].input;
    expect(ayla.variants.map((v) => [v.size, v.price, v.weight, v.stock])).toEqual([
      ["6", 745_000, 2100, 3],
      ["7", 745_000, 2200, 4],
    ]);
    expect(ayla).toMatchObject({ metal: "925 Sterling Silver", purity: "925", plating: "Rhodium", stone: "Zircon", nickelFree: true, pricingMode: "FIXED" });
    expect(TEMPLATE_ROWS.every((r) => r.length === FIELDS.length)).toBe(true);
  });

  it("accepts columns in any order, other header spellings and forgiving values", () => {
    const plan = readImport(csv([["Price (Rs)", "Qty", "Title", "Type", "LINE", "Handle", "Nickel free"], ["1,850", "", "Mira", "earring", "fashion jewellery", "Mira Drops", "y"]]), categories);
    expect(plan.errors).toEqual([]);
    expect(plan.pieces[0]).toMatchObject({ handle: "mira-drops", input: { name: "Mira", line: "FASHION", categoryId: "c-f-ear", nickelFree: true, variants: [{ price: 185_000, stock: 0 }] } });
  });

  it("names the row and column of every problem, using the editor's own rules", () => {
    const plan = readImport(
      csv([
        head,
        ["a", "Alpha", "Gold", "Rings", "100", "1", "", ""],
        ["b", "Beta", "Silver", "Hats", "100", "1", "", ""],
        ["c", "Gamma", "Silver", "Rings", "", "1", "", ""],
        ["d", "Delta", "Silver", "Rings", "100", "-2", "", ""],
        ["e", "Eps", "Silver", "Rings", "100", "1", "6", ""],
        ["e", "Epsilon", "Silver", "Rings", "100", "1", "7", ""],
        ["", "No handle", "Silver", "Rings", "100", "1", "", ""],
      ]),
      categories,
    );
    expect(plan.pieces).toEqual([]);
    expect(plan.errors.map((e) => [e.row, e.column])).toEqual([
      [2, "line"],
      [3, "category"],
      [4, "price"],
      [5, "stock"],
      [7, "name"],
      [8, "handle"],
    ]);
    expect(plan.errors[1].message).toContain("Rings, Necklaces");
  });

  it("asks for sizes when a piece has several rows, and for different SKUs across the file", () => {
    const plan = readImport(
      csv([
        head,
        ["r", "Ring", "Silver", "Rings", "100", "1", "", "ZV-1"],
        ["r", "", "", "", "100", "1", "", "ZV-2"],
      ]),
      categories,
    );
    expect(plan.errors.map((e) => [e.row, e.column, e.message])).toEqual([
      [2, "size", "Name the size or colour so shoppers can choose."],
      [3, "size", "Name the size or colour so shoppers can choose."],
    ]);
    const skus = readImport(csv([head, ["s", "Stud", "Fashion", "Earrings", "100", "1", "", "ZV-3"], ["t", "Tops", "Fashion", "Earrings", "100", "1", "", "zv-3"]]), categories);
    expect(skus.errors).toEqual([{ row: 3, column: "sku", message: "ZV-3 is also on row 2. Each SKU must be different." }]);
  });

  it("refuses files without the needed columns, and too many pieces", () => {
    expect(readImport("name,price\nA,100", categories).errors.map((e) => e.column)).toEqual(["handle", "line", "category"]);
    expect(readImport("handle", categories).errors[0].message).toContain("no rows");
    const many = [head, ...Array.from({ length: IMPORT_LIMITS.pieces + 1 }, (_, i) => [`p${i}`, `Piece ${i}`, "Silver", "Rings", "100", "1", "", ""])];
    expect(readImport(csv(many), categories).errors[0].message).toContain(`up to ${IMPORT_LIMITS.pieces} pieces`);
  });

  it("warns about columns it does not read", () => {
    expect(readImport(csv([[...head, "Vendor"], ["a", "A", "Silver", "Rings", "100", "1", "", "", "x"]]), categories).warnings).toEqual(["The column “Vendor” is not one we read, so it was left out."]);
  });
});

describe("matchPhotos", () => {
  const files = [
    { name: "ayla-ring-2.jpg", path: "photos/ayla-ring-2.jpg" },
    { name: "ayla-ring.JPG", path: "photos/ayla-ring.JPG" },
    { name: "ayla-ring-3-worn.png", path: "photos/ayla-ring-3-worn.png" },
    { name: "1.jpg", path: "photos/zara-hoops/1.jpg" },
    { name: "notes.txt", path: "photos/notes.txt" },
    { name: "mystery.jpg", path: "photos/mystery.jpg" },
    { name: "ayla.jpg", path: "photos/ayla.jpg" },
  ];
  it("matches by file name or folder, in number order, and marks worn shots", () => {
    const { byHandle, unmatched } = matchPhotos(files, ["ayla-ring", "zara-hoops", "ayla"]);
    expect(byHandle.get("ayla-ring")).toEqual([
      { file: 1, order: 0, worn: false },
      { file: 0, order: 2, worn: false },
      { file: 2, order: 3, worn: true },
    ]);
    expect(byHandle.get("zara-hoops")).toEqual([{ file: 3, order: 1, worn: false }]);
    expect(byHandle.get("ayla")).toEqual([{ file: 6, order: 0, worn: false }]);
    expect(unmatched).toEqual(["photos/mystery.jpg"]);
  });
  it("keeps a handle's own digits out of the photo number", () => {
    expect(matchPhotos([{ name: "set-2026-2.jpg", path: "set-2026-2.jpg" }], ["set-2026"]).byHandle.get("set-2026")).toEqual([{ file: 0, order: 2, worn: false }]);
  });
  it("keeps at most 12 photos a piece and says which had more", () => {
    const many = Array.from({ length: 14 }, (_, i) => ({ name: `a-${i}.jpg`, path: `a-${i}.jpg` }));
    const { byHandle, tooMany } = matchPhotos(many, ["a"]);
    expect(byHandle.get("a")).toHaveLength(12);
    expect(tooMany).toEqual(["a"]);
  });
});
