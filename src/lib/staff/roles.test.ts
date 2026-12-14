import { describe, expect, it } from "vitest";
import { can, homeFor, isRole, roles } from "./roles";

describe("staff roles", () => {
  it("lets only Owners and Managers see sales and costs", () => {
    expect(roles.filter((r) => can(r, "sales.view"))).toEqual(["OWNER", "MANAGER"]);
    expect(roles.filter((r) => can(r, "catalog.cost"))).toEqual(["OWNER", "MANAGER"]);
    // Collections change the live shop and its menus, like publishing does.
    expect(roles.filter((r) => can(r, "catalog.collections"))).toEqual(["OWNER", "MANAGER"]);
    expect(roles.filter((r) => can(r, "content.edit"))).toEqual(["OWNER", "MANAGER"]);
  });

  it("keeps phone numbers from Packers and staff management with Owners", () => {
    expect(can("PACKER", "orders.view")).toBe(true);
    expect(can("PACKER", "orders.contact")).toBe(false);
    expect(roles.filter((r) => can(r, "staff.manage"))).toEqual(["OWNER"]);
  });

  it("refuses unknown roles and sends each role to a page it can open", () => {
    expect(isRole("ADMIN")).toBe(false);
    expect(isRole("__proto__")).toBe(false);
    expect(homeFor("OWNER")).toBe("/admin");
    expect(homeFor("UPLOADER")).toBe("/admin/products");
    expect(homeFor("PACKER")).toBe("/admin/orders");
  });
});
