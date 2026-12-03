import { describe, expect, it } from "vitest";
import { csvCell, csvRupees, toCsv } from "./csv";

describe("CSV", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("Zara Hoops")).toBe("Zara Hoops");
    expect(csvCell("Ring, size 7")).toBe('"Ring, size 7"');
    expect(csvCell('The "Seher" pendant')).toBe('"The ""Seher"" pendant"');
    expect(csvCell("line one\nline two")).toBe('"line one\nline two"');
  });

  it.each([
    ["=HYPERLINK(\"http://evil.example\",\"Click\")", "'=HYPERLINK"],
    ["+92 300 1234567", "'+92"],
    ["-2+3+cmd|' /C calc'!A0", "'-2"],
    ["@SUM(1+1)*cmd|' /C calc'!A0", "'@SUM"],
    ["\t=1+1", "'\t"],
    ["\r=1+1", "'\r"],
  ])("neutralises a formula: %s", (input, start) => {
    expect(csvCell(input).replace(/^"/, "")).toMatch(new RegExp(`^${start.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  });

  it("writes numbers as numbers, including negatives, and blanks for missing values", () => {
    expect(csvCell(-1250.5)).toBe("-1250.5");
    expect(csvCell(0)).toBe("0");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell(Number.NaN)).toBe("");
  });

  it("makes a file Excel opens as UTF-8, with CRLF lines", () => {
    const file = toCsv(["Piece", "Sales (Rs)"], [["جھمکا", csvRupees(185_050)], ["Ring, 7", csvRupees(100_000)]]);
    expect(file.startsWith("﻿")).toBe(true);
    expect(file).toBe('﻿Piece,Sales (Rs)\r\nجھمکا,1850.5\r\n"Ring, 7",1000\r\n');
  });
});
