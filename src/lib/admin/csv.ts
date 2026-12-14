/**
 * CSV for spreadsheets (Excel, Google Sheets). Fields are quoted per RFC 4180, lines end in CRLF,
 * and the file starts with a byte-order mark so Excel reads non-English text correctly.
 *
 * Formula injection (OWASP "CSV injection"): any text cell starting with = + - @ tab or carriage
 * return is prefixed with an apostrophe, so a name like `=HYPERLINK(...)` typed into the shop shows
 * as text instead of running when staff open the file. Numbers are written as numbers.
 */

export type Cell = string | number | null | undefined;

const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: Cell) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  const text = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(header: string[], rows: Cell[][]) {
  return "﻿" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Paisa as rupees with two decimals, as a number the spreadsheet can add up. */
export const csvRupees = (paisa: number | null | undefined) => (paisa === null || paisa === undefined ? null : Math.round(paisa) / 100);
