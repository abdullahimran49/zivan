import { describe, expect, it } from "vitest";
import { atLeastOne, PLACEHOLDER_SLUG } from "./static-params";

describe("atLeastOne", () => {
  it("keeps a list that has addresses, and stands one placeholder in for an empty one", () => {
    expect(atLeastOne([{ slug: "a" }], { slug: PLACEHOLDER_SLUG })).toEqual([{ slug: "a" }]);
    expect(atLeastOne([], { slug: PLACEHOLDER_SLUG })).toEqual([{ slug: "zv-none" }]);
  });
});
