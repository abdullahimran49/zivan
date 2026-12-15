import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "../db";
import type { Role } from "../staff/roles";
import type { Staff } from "../staff/session";
import { checkImport, ImportError, importProducts } from "./product-import";

/** Bulk upload against a real Postgres: drafts, the editor's rules, all or nothing. Cleans up after itself. */

const run = randomBytes(4).toString("hex");
const made = { staff: [] as string[], categories: [] as string[] };
const catName = `Imp${run}`;
let uploader: Staff;

async function staff(role: Role): Promise<Staff> {
  const u = await db.staffUser.create({ data: { email: `imp-${run}-${role.toLowerCase()}@zivan.test`, name: `Import ${role}`, role, twoFactorEnabled: true } });
  made.staff.push(u.id);
  return { id: u.id, name: u.name, email: u.email, role, twoFactorEnabled: true };
}

const head = "handle,name,line,category,price,compare_at,cost,stock,size,sku";
const file = (...rows: string[]) => [head, ...rows].join("\n");
const productsOfRun = () => db.product.findMany({ where: { name: { startsWith: `Imp ${run}` } }, include: { variants: { orderBy: { sortOrder: "asc" } } }, orderBy: { createdAt: "asc" } });

beforeAll(async () => {
  made.categories.push((await db.category.create({ data: { line: "FASHION", slug: `imp${run}`, name: catName } })).id);
  uploader = await staff("UPLOADER");
});

afterAll(async () => {
  await db.auditLog.deleteMany({ where: { staffId: { in: made.staff } } });
  await db.product.deleteMany({ where: { name: { startsWith: `Imp ${run}` } } });
  await db.category.deleteMany({ where: { id: { in: made.categories } } });
  await db.staffUser.deleteMany({ where: { id: { in: made.staff } } });
});

describe("importProducts", () => {
  it("adds every piece as a draft, numbering SKUs and auditing each piece and the file", async () => {
    const created = await importProducts(
      uploader,
      file(`a-${run},Imp ${run} Alpha,Fashion,${catName},1850,2200,900,5,,`, `b-${run},Imp ${run} Beta,Fashion,${catName},1200,,,2,6,`, `b-${run},,,,1300,,,3,7,`),
      "pieces.csv",
    );
    expect(created.map((c) => c.name)).toEqual([`Imp ${run} Alpha`, `Imp ${run} Beta`]);
    const [alpha, beta] = await productsOfRun();
    expect(alpha).toMatchObject({ status: "DRAFT", line: "FASHION" });
    expect(alpha.variants[0]).toMatchObject({ priceMinor: 185_000, compareAtMinor: 220_000, stock: 5, costMinor: null }); // an Uploader cannot set cost
    expect(alpha.variants[0].sku).toMatch(/^ZV-FSH-IMP-\d{4}$/);
    expect(beta.variants.map((v) => [v.size, v.priceMinor, v.stock])).toEqual([
      ["6", 120_000, 2],
      ["7", 130_000, 3],
    ]);
    const audits = await db.auditLog.findMany({ where: { staffId: uploader.id }, select: { action: true, after: true } });
    expect(audits.filter((a) => a.action === "product.create")).toHaveLength(2);
    expect(audits.find((a) => a.action === "product.import")?.after).toMatchObject({ file: "pieces.csv", rows: 3, pieces: 2 });
  });

  it("refuses SKUs the shop already uses, at the check, naming the row", async () => {
    const used = (await db.variant.findFirstOrThrow({ select: { sku: true } })).sku;
    const plan = await checkImport(file(`c-${run},Imp ${run} Gamma,Fashion,${catName},100,,,1,,${used}`));
    expect(plan.errors).toEqual([{ row: 2, column: "sku", message: `${used} is already used by a piece in the shop. Change it, or leave it blank to number it automatically.` }]);
    await expect(importProducts(uploader, file(`c-${run},Imp ${run} Gamma,Fashion,${catName},100,,,1,,${used}`), "x.csv")).rejects.toBeInstanceOf(ImportError);
  });

  it("warns when a name is already in the shop", async () => {
    const plan = await checkImport(file(`d-${run},Imp ${run} Alpha,Fashion,${catName},100,,,1,,`));
    expect(plan.errors).toEqual([]);
    expect(plan.warnings).toEqual([`A piece called “Imp ${run} Alpha” is already in the shop; this file adds another one.`]);
  });

  it("saves nothing when the transaction fails after pieces were written", async () => {
    const before = (await productsOfRun()).length;
    // A staff member who does not exist: the piece is written, then its audit entry fails, so the
    // whole import must roll back (no half-imported file).
    const ghost: Staff = { ...uploader, id: `ghost-${run}` };
    await expect(importProducts(ghost, file(`e-${run},Imp ${run} Epsilon,Fashion,${catName},500,,,1,,`, `f-${run},Imp ${run} Zeta,Fashion,${catName},600,,,1,,`), "y.csv")).rejects.toThrow();
    expect((await productsOfRun()).length).toBe(before);
  });
});
