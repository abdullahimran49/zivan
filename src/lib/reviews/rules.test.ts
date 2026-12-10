import { describe, expect, it } from "vitest";
import { cleanText, hasLink, ratingText, readReply, readReview, REVIEW_RULES, reviewWindow } from "./rules";

const DAY = 86_400_000;

describe("reviewWindow", () => {
  it("is closed before delivery", () => {
    expect(reviewWindow(null)).toEqual({ open: false, closesAt: null });
  });
  it("is open for 90 days after delivery, then closes", () => {
    const delivered = new Date("2026-12-01T10:00:00Z");
    expect(reviewWindow(delivered, new Date(delivered.getTime() + DAY)).open).toBe(true);
    expect(reviewWindow(delivered, new Date(delivered.getTime() + REVIEW_RULES.windowDays * DAY - 1)).open).toBe(true);
    expect(reviewWindow(delivered, new Date(delivered.getTime() + REVIEW_RULES.windowDays * DAY)).open).toBe(false);
  });
});

describe("cleanText", () => {
  it("tidies spaces and blank lines and keeps Urdu", () => {
    expect(cleanText("  Bohat   khoobsurat\r\n\r\n\r\n\r\nبہت اچھا  ")).toBe("Bohat khoobsurat\n\nبہت اچھا");
  });
  it("drops control characters and invisible direction marks", () => {
    expect(cleanText("Nice\u0000 ring‮​!")).toBe("Nice ring!");
  });
});

describe("hasLink", () => {
  it("catches web addresses, plain and disguised", () => {
    for (const t of ["see https://x.y", "www.cheap.pk", "buy at fakegold.com", "fakegold dot com", "visit shop.store"]) expect(hasLink(t), t).toBe(true);
  });
  it("leaves ordinary text alone", () => {
    for (const t of ["Rs.5,000 well spent", "925 silver, 4.5 grams", "Got it in 3 days. Love it.", "Size 7.5 fits"]) expect(hasLink(t), t).toBe(false);
  });
});

describe("readReview", () => {
  it("accepts a rating and a review, with an optional title", () => {
    expect(readReview({ rating: "5", title: " ", body: "Beautiful ring, fits well." })).toEqual({ ok: true, input: { rating: 5, title: null, body: "Beautiful ring, fits well." } });
    expect(readReview({ rating: 4, title: "Lovely", body: "Shines like real silver." })).toMatchObject({ ok: true, input: { title: "Lovely" } });
  });
  it("needs 1 to 5 whole stars", () => {
    for (const rating of ["", "0", "6", "4.5", "five", null]) {
      expect(readReview({ rating, title: "", body: "Beautiful ring, fits well." }), String(rating)).toEqual({ ok: false, errors: { rating: "Choose from 1 to 5 stars." } });
    }
  });
  it("needs a few words, and not too many", () => {
    expect(readReview({ rating: 5, title: "", body: "Nice" })).toMatchObject({ ok: false, errors: { body: expect.stringContaining("at least 10") } });
    expect(readReview({ rating: 5, title: "", body: "a".repeat(REVIEW_RULES.bodyMax + 1) })).toMatchObject({ ok: false, errors: { body: expect.stringContaining("under") } });
    expect(readReview({ rating: 5, title: "t".repeat(81), body: "Beautiful ring, fits well." })).toMatchObject({ ok: false, errors: { title: expect.any(String) } });
  });
  it("refuses links in the title or the review", () => {
    expect(readReview({ rating: 5, title: "", body: "Cheaper at fakegold.pk, go there" })).toEqual({ ok: false, errors: { body: "Links are not allowed in reviews." } });
    expect(readReview({ rating: 5, title: "www.spam.com", body: "Beautiful ring, fits well." })).toEqual({ ok: false, errors: { title: "Links are not allowed in reviews." } });
  });
  it("counts length after tidying, so spaces cannot pad a short review", () => {
    expect(readReview({ rating: 3, title: "", body: "ok          \n\n\n\n   " })).toMatchObject({ ok: false, errors: { body: expect.any(String) } });
  });
  it("keeps markup as plain text (it is never rendered as HTML)", () => {
    expect(readReview({ rating: 1, title: "", body: "<script>alert(1)</script> bad" })).toMatchObject({ ok: true, input: { body: "<script>alert(1)</script> bad" } });
  });
});

describe("readReply", () => {
  it("tidies, empties to null, and caps the length", () => {
    expect(readReply("  Thank you, Ayesha!  ")).toEqual({ ok: true, reply: "Thank you, Ayesha!" });
    expect(readReply("   ")).toEqual({ ok: true, reply: null });
    expect(readReply("x".repeat(1001))).toMatchObject({ ok: false });
  });
});

it("ratingText reads well", () => {
  expect(ratingText(1)).toBe("1 out of 5 stars");
  expect(ratingText(4)).toBe("4 out of 5 stars");
});
