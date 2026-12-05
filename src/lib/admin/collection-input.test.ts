import { describe, expect, it } from "vitest";
import { rupees } from "../money";
import { readCollectionForm } from "./collection-input";

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

describe("reading the collection form", () => {
  it("makes the web address from the name when it is left blank", () => {
    const r = readCollectionForm(form({ name: "  Eid   Edit & Gifts ", kind: "MANUAL", line: "FASHION", isFeatured: "on" }));
    expect(r).toEqual({ input: { name: "Eid Edit & Gifts", slug: "eid-edit-and-gifts", description: "", kind: "MANUAL", line: "FASHION", isFeatured: true, rule: null } });
  });

  it("asks for a name, a clean address and a short description", () => {
    expect(readCollectionForm(form({ name: "" }))).toEqual({ fields: { name: "Give the collection a name." } });
    const r = readCollectionForm(form({ name: "Eid", slug: "Eid Edit!", description: "x".repeat(401) }));
    expect("fields" in r && Object.keys(r.fields).sort()).toEqual(["description", "slug"]);
    // An Urdu-only name has no English letters to make an address from.
    expect(readCollectionForm(form({ name: "عید" }))).toMatchObject({ fields: { slug: expect.stringContaining("English letters") } });
  });

  it("keeps a rule only for rule collections, with prices in paisa", () => {
    const manual = readCollectionForm(form({ name: "A", kind: "MANUAL", ruleLine: "SILVER", ruleMax: "5000" }));
    expect("input" in manual && manual.input.rule).toBeNull();
    const r = readCollectionForm(form({ name: "Silver rings", kind: "RULE", ruleLine: "SILVER", ruleCategory: "rings", ruleMin: "2,000", ruleMax: "Rs 5000", ruleInStock: "on" }));
    expect("input" in r && r.input.rule).toEqual({ line: "SILVER", categorySlug: "rings", minPriceMinor: rupees(2000), maxPriceMinor: rupees(5000), inStockOnly: true });
  });

  it("refuses an empty rule, unreadable prices and an upside-down price band", () => {
    expect(readCollectionForm(form({ name: "A", kind: "RULE" }))).toEqual({ fields: { rule: "A rule needs at least one condition." } });
    expect(readCollectionForm(form({ name: "A", kind: "RULE", ruleMin: "two thousand" }))).toMatchObject({ fields: { ruleMin: expect.any(String) } });
    expect(readCollectionForm(form({ name: "A", kind: "RULE", ruleMax: "0" }))).toMatchObject({ fields: { ruleMax: expect.any(String) } });
    expect(readCollectionForm(form({ name: "A", kind: "RULE", ruleMin: "5000", ruleMax: "2000" }))).toEqual({ fields: { rule: "The lowest price must be below the highest." } });
    expect(readCollectionForm(form({ name: "A", kind: "RULE", ruleCategory: "../x" }))).toMatchObject({ fields: { rule: expect.any(String) } });
  });

  it("treats unknown choices as the safe default", () => {
    const r = readCollectionForm(form({ name: "A", kind: "DROP TABLE", line: "GOLD", isFeatured: "yes" }));
    expect(r).toMatchObject({ input: { kind: "MANUAL", line: null, isFeatured: false } });
  });
});
