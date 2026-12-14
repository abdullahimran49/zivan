import { describe, expect, it } from "vitest";
import { can } from "../staff/roles";
import { fieldErrors, formToProduct, gramsValue, nextSku, parseGrams, parseRupees, productSchema, rupeesValue, skuPrefix, slugify } from "./product-input";

describe("money and weight input", () => {
  it.each([
    ["1850", 185_000],
    ["1,850", 185_000],
    ["Rs 1,850.5", 185_050],
    ["rs. 99.99", 9_999],
    ["0", 0],
  ])("reads %s rupees", (input, paisa) => expect(parseRupees(input)).toBe(paisa));
  it("treats blank as no value and rejects junk", () => {
    expect(parseRupees("  ")).toBeNull();
    for (const bad of ["-5", "1.234", "12abc", "1e5", "Infinity"]) expect(parseRupees(bad)).toBeNaN();
  });
  it("reads grams to milligrams without float drift", () => {
    expect(parseGrams("4.2")).toBe(4200);
    expect(parseGrams("0.035 g")).toBe(35);
    expect(parseGrams("4.2345")).toBeNaN();
    expect(gramsValue(4200)).toBe("4.2");
  });
  it("round-trips paisa for the form", () => {
    expect(rupeesValue(185_000)).toBe("1850");
    expect(rupeesValue(185_050)).toBe("1850.50");
    expect(parseRupees(rupeesValue(185_050))).toBe(185_050);
  });
});

describe("slugs and SKUs", () => {
  it("makes readable slugs", () => {
    expect(slugify("Zara Hoops (Gold)")).toBe("zara-hoops-gold");
    expect(slugify("Café Ring & Band")).toBe("cafe-ring-and-band");
    expect(slugify("جھمکا")).toBe("piece");
    expect(slugify("x".repeat(200))).toHaveLength(80);
  });
  it("numbers SKUs per line and category", () => {
    expect(skuPrefix("SILVER", "rings")).toBe("ZV-SLV-RNG-");
    expect(skuPrefix("FASHION", "earrings")).toBe("ZV-FSH-EAR-");
    expect(nextSku("ZV-SLV-RNG-", [])).toBe("ZV-SLV-RNG-0001");
    expect(nextSku("ZV-SLV-RNG-", ["ZV-SLV-RNG-0041", "ZV-SLV-RNG-0007", "ZV-FSH-RNG-0099", "ZV-SLV-RNG-OLD"])).toBe("ZV-SLV-RNG-0042");
  });
});

function form(entries: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.append(k, v);
  return f;
}

const base = { name: "Zara Hoops", line: "FASHION", categoryId: "cat1", description: "", pricingMode: "FIXED" };

describe("product form", () => {
  it("reads variants in row order and converts units", () => {
    const parsed = productSchema.parse(
      formToProduct(form({ ...base, "v.1.size": "M", "v.1.price": "2,000", "v.1.stock": "2", "v.0.size": "S", "v.0.price": "1850", "v.0.stock": "3", "v.0.sku": "zv-fsh-ear-0001" })),
    );
    expect(parsed.variants.map((v) => [v.size, v.price, v.stock, v.sku])).toEqual([
      ["S", 185_000, 3, "ZV-FSH-EAR-0001"],
      ["M", 200_000, 2, ""],
    ]);
    expect(parsed.metal).toBeNull();
  });

  it("explains every problem by field", () => {
    const result = productSchema.safeParse(
      formToProduct(form({ ...base, name: "", "v.0.price": "abc", "v.0.stock": "-1", "v.1.price": "100", "v.1.compareAt": "90", "v.1.stock": "1" })),
    );
    expect(result.success).toBe(false);
    const errors = fieldErrors(result.error!);
    expect(errors.name).toBe("Give the piece a name.");
    expect(errors["variants.0.price"]).toMatch(/rupees/);
    expect(errors["variants.0.stock"]).toMatch(/below 0/);
    expect(errors["variants.1.compareAt"]).toMatch(/higher/);
    expect(errors["variants.0.size"]).toMatch(/size or colour/);
  });

  it("needs a weight and making charge for silver-rate pricing, on Silver only", () => {
    const f = formToProduct(form({ ...base, pricingMode: "SILVER_RATE", "v.0.stock": "1" }));
    const errors = fieldErrors(productSchema.safeParse(f).error!);
    expect(errors["variants.0.weight"]).toBeDefined();
    expect(errors.pricingMode).toMatch(/Silver/);
    expect(errors.makingCharge).toBeDefined();
    expect(productSchema.safeParse({ ...f, line: "SILVER", makingCharge: "500", variants: [{ ...f.variants[0], weight: "4.2" }] }).success).toBe(true);
  });

  it("refuses duplicate SKUs within one piece", () => {
    const f = formToProduct(form({ ...base, "v.0.size": "S", "v.0.sku": "A-1", "v.0.price": "1", "v.0.stock": "1", "v.1.size": "M", "v.1.sku": "a-1", "v.1.price": "1", "v.1.stock": "1" }));
    expect(fieldErrors(productSchema.safeParse(f).error!)["variants.1.sku"]).toMatch(/different/);
  });
});

describe("roles", () => {
  it("lets uploaders edit but not publish, and keeps costs and staff to the right people", () => {
    expect(can("UPLOADER", "catalog.edit")).toBe(true);
    expect(can("UPLOADER", "catalog.publish")).toBe(false);
    expect(can("UPLOADER", "catalog.cost")).toBe(false);
    expect(can("MANAGER", "catalog.publish")).toBe(true);
    expect(can("MANAGER", "staff.manage")).toBe(false);
    expect(can("PACKER", "catalog.view")).toBe(false);
    expect(can("OWNER", "staff.manage")).toBe(true);
  });
});
