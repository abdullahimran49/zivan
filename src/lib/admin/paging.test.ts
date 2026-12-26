import { describe, expect, it } from "vitest";
import { clampPage, pageLinks } from "./paging";

describe("pageLinks", () => {
  it("has nothing to link for an empty or single-page list", () => {
    expect(pageLinks(1, 0)).toEqual([]);
    expect(pageLinks(1, 1)).toEqual([1]);
  });
  it("lists every page of a short list", () => {
    expect(pageLinks(1, 3)).toEqual([1, 2, 3]);
    expect(pageLinks(2, 5)).toEqual([1, 2, 3, 4, 5]);
  });
  it("always offers the first and the last page, with gaps around the current one", () => {
    expect(pageLinks(7, 20)).toEqual([1, "gap", 6, 7, 8, "gap", 20]);
    expect(pageLinks(1, 20)).toEqual([1, 2, "gap", 20]);
    expect(pageLinks(20, 20)).toEqual([1, "gap", 19, 20]);
  });
  it("shows a single left-out page instead of a gap", () => {
    expect(pageLinks(4, 20)).toEqual([1, 2, 3, 4, 5, "gap", 20]);
  });
  it("keeps a page out of range on the list", () => {
    expect(pageLinks(99, 5)).toEqual([1, "gap", 4, 5]);
    expect(pageLinks(0, 5)).toEqual([1, 2, "gap", 5]);
  });
});

describe("clampPage", () => {
  it("shows the last page for one past the end, and the first for nonsense", () => {
    expect(clampPage(2, 60, 25)).toEqual({ page: 2, pages: 3 });
    expect(clampPage(99, 60, 25)).toEqual({ page: 3, pages: 3 });
    expect(clampPage(Number.NaN, 60, 25)).toEqual({ page: 1, pages: 3 });
    expect(clampPage(5, 0, 25)).toEqual({ page: 1, pages: 1 });
  });
});
