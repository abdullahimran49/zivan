import { describe, expect, it } from "vitest";
import { seedContentsProblem, seedTargetProblem } from "./seed-guard";

const DEMO = "postgresql://u:secret@ep-demo-1.ap-southeast-1.aws.neon.tech/neondb?sslmode=require";
const LOCAL = "postgres://postgres:postgres@localhost:51214/template1";
const sample = ["noor-drop-earrings", "rawan-cuff"];
const empty = { products: [], orders: 0, staff: 0 };

describe("where the demo seed may run", () => {
  it("always allows this computer's own database", () => {
    expect(seedTargetProblem(LOCAL, undefined)).toBeNull();
    expect(seedContentsProblem(LOCAL, { products: ["real-piece"], orders: 9, staff: 3 }, sample)).toBeNull();
  });

  it("needs the exact host name for any other database, whoever hosts it", () => {
    expect(seedTargetProblem(DEMO, "ep-demo-1.ap-southeast-1.aws.neon.tech")).toBeNull();
    for (const allowed of [undefined, "", "1", "true", "ep-shop-2.ap-southeast-1.aws.neon.tech"]) {
      expect(seedTargetProblem(DEMO, allowed)).toMatch(/Refusing to add demo data to ep-demo-1/);
    }
    expect(seedTargetProblem("postgres://u:p@db.example.com/shop", "1")).toMatch(/Refusing/);
  });

  it("never shows the password", () => {
    expect(seedTargetProblem(DEMO, "1")).not.toContain("secret");
    expect(seedContentsProblem(DEMO, { ...empty, orders: 1 }, sample)).not.toContain("secret");
  });

  it("allows an empty demo database, and seeding the demo again", () => {
    expect(seedContentsProblem(DEMO, empty, sample)).toBeNull();
    expect(seedContentsProblem(DEMO, { products: sample, orders: 0, staff: 2 }, sample)).toBeNull();
  });

  it("refuses a real shop: its own pieces, orders, or an Owner before any piece", () => {
    expect(seedContentsProblem(DEMO, { products: [...sample, "real-piece"], orders: 0, staff: 1 }, sample)).toMatch(/1 piece that is not from the demo/);
    expect(seedContentsProblem(DEMO, { products: sample, orders: 2, staff: 1 }, sample)).toMatch(/2 orders/);
    expect(seedContentsProblem(DEMO, { ...empty, staff: 1 }, sample)).toMatch(/real shop being set up/);
  });
});
