import { describe, expect, it } from "vitest";
import { parseOrderNumber } from "./track";

describe("parseOrderNumber", () => {
  it("reads the ways customers write it", () => {
    for (const v of ["ZV-10042", "zv-10042", "ZV 10042", "zv10042", "#10042", "10042", "  10042 "]) expect(parseOrderNumber(v)).toBe(10042);
  });
  it("refuses anything else", () => {
    for (const v of ["", "ZV-", "abc", "10042a", "1e5", "-5", "0", "10 042", "99999999999", "ZV-10042; DROP", null, 10042, {}]) expect(parseOrderNumber(v)).toBeNull();
  });
});
