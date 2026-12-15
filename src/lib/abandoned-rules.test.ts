import { describe, expect, it } from "vitest";
import { ABANDON_RULES, firstNameOf, piecesText, reminderValues, reminderWindow } from "./abandoned-rules";

describe("abandoned-bag reminders", () => {
  it("are due between an hour and a day after the checkout was left", () => {
    const now = new Date("2026-12-16T12:00:00Z");
    const { newest, oldest } = reminderWindow(now);
    expect(newest.toISOString()).toBe("2026-12-16T11:00:00.000Z");
    expect(oldest.toISOString()).toBe("2026-12-15T12:00:00.000Z");
    expect(ABANDON_RULES.perPhoneDays).toBeGreaterThanOrEqual(ABANDON_RULES.keepDays);
  });

  it("name the pieces briefly", () => {
    expect(piecesText(["Zara Hoops"])).toBe("Zara Hoops");
    expect(piecesText(["Zara Hoops", "Noor Ring", "Zara Hoops"])).toBe("Zara Hoops and Noor Ring");
    expect(piecesText(["A", "B", "C", "D"])).toBe("A and 3 more pieces");
    expect(piecesText([])).toBe("your pieces");
  });

  it("fill the template on one line each, with a fallback greeting", () => {
    expect(reminderValues("Ayesha", ["Zara\nHoops"], "https://zivan.pk/bag/restore/x")).toEqual(["Ayesha", "Zara Hoops", "https://zivan.pk/bag/restore/x"]);
    expect(reminderValues("", ["Zara Hoops"], "l")[0]).toBe("there");
    expect(firstNameOf("  Ayesha   Khan ")).toBe("Ayesha");
  });
});
