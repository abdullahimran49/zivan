import { describe, expect, it } from "vitest";
import {
  blocksFromText,
  faqStructuredData,
  fillPlaceholders,
  isAllowedHref,
  isJournalSlug,
  linksIn,
  pagePhotoKeys,
  parseInline,
  parsePageContent,
  plainText,
  type PageContent,
  type PlaceholderValues,
} from "./blocks";
import { EDITABLE_PAGES, RESERVED_SLUGS } from "./default-pages";

const values: PlaceholderValues = { delivery_fee: "Rs 250", delivery_fees: "Rs 250 anywhere in Pakistan", delivery_days: "2 to 5", free_delivery_over: "Rs 5,000", exchange_days: "7", hold_minutes: "15", visit_days: "400" };
const base: PageContent = { title: "About", intro: "", description: "", cover: null, blocks: [] };
const withBlocks = (blocks: unknown[]): unknown => ({ ...base, blocks });

describe("page text formatting", () => {
  it("reads bold, code and links, nested", () => {
    expect(parseInline("**[Silver](/silver)** is `925`.")).toEqual([
      { t: "strong", c: [{ t: "link", href: "/silver", c: [{ t: "text", v: "Silver" }] }] },
      { t: "text", v: " is " },
      { t: "code", v: "925" },
      { t: "text", v: "." },
    ]);
  });

  it("leaves markers without a partner as plain text", () => {
    for (const s of ["a ** b", "[no link]", "[x](has space)", "`open", "**", "[](/x)", "<script>alert(1)</script>"]) {
      expect(plainText(s), s).toBe(s);
    }
  });

  it("finds every link, and gives the words alone for previews", () => {
    expect(linksIn("See [a](/a) and **[b](https://b.example)**")).toEqual(["/a", "https://b.example"]);
    expect(plainText("**Bold** and [a link](/x)")).toBe("Bold and a link");
  });

  it("fills in live numbers and leaves unknown names alone", () => {
    expect(fillPlaceholders("Delivery is {delivery_fee}, free over {free_delivery_over}. {nope} {__proto__}", values)).toBe("Delivery is Rs 250, free over Rs 5,000. {nope} {__proto__}");
  });
});

describe("links in pages", () => {
  it("allow the shop's pages, https sites and email", () => {
    for (const ok of ["/shipping", "/gifts/eid?x=1", "https://www.instagram.com/zivan", "https://wa.me/923001234567", "mailto:hello@zivan.pk"]) {
      expect(isAllowedHref(ok), ok).toBe(true);
    }
  });

  it("refuse everything that could run code or mislead", () => {
    for (const bad of [
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "data:text/html,hi",
      "http://insecure.example",
      "//evil.example",
      "/\\evil.example",
      "https://user:pass@evil.example",
      "https://localhost",
      "https://evil.example/‮fdp.exe",
      "mailto:a@b.c?bcc=x@y.z",
      "vbscript:x",
      "",
    ]) {
      expect(isAllowedHref(bad), bad).toBe(false);
    }
  });
});

describe("page content", () => {
  it("accepts each kind of block", () => {
    const content = withBlocks([
      { type: "heading", text: "Two lines" },
      { type: "paragraph", text: "Delivery is {delivery_fee}. [Shipping](/shipping)" },
      { type: "note", text: "Last updated today." },
      { type: "list", ordered: true, items: ["One", "Two"] },
      { type: "question", question: "Is it real?", answer: "Yes." },
      { type: "image", photo: { key: "pages/abcdefghijkl", width: 1200, height: 900, alt: "A ring" }, caption: "" },
    ]);
    expect(parsePageContent(content)).toEqual(content);
  });

  it("is read back defensively: anything off the rules is refused, without throwing", () => {
    for (const bad of [
      null,
      "page",
      [],
      { ...base, extra: 1 },
      { ...base, title: "" },
      withBlocks([{ type: "html", text: "<b>x</b>" }]),
      withBlocks([{ type: "paragraph", text: "" }]),
      withBlocks([{ type: "paragraph", text: "x".repeat(3001) }]),
      withBlocks([{ type: "paragraph", text: "[click](javascript:alert(1))" }]),
      withBlocks([{ type: "paragraph", text: "Fee {fee}" }]),
      withBlocks([{ type: "paragraph", text: "Sale‮elas" }]),
      withBlocks([{ type: "heading", text: "x", level: 1 }]),
      withBlocks([{ type: "list", ordered: false, items: [] }]),
      withBlocks([{ type: "image", photo: { key: "products/x/abcdefghijkl", width: 1, height: 1, alt: "x" }, caption: "" }]),
      withBlocks([{ type: "image", photo: { key: "pages/abcdefghijkl", width: 1, height: 1, alt: "" }, caption: "" }]),
      withBlocks(Array.from({ length: 121 }, () => ({ type: "heading", text: "x" }))),
      JSON.parse('{"title":"x","intro":"","description":"","cover":null,"blocks":[],"__proto__":{"admin":true}}'),
    ]) {
      expect(parsePageContent(bad), JSON.stringify(bad)?.slice(0, 80)).toBeNull();
    }
  });

  it("knows which photo files a version uses", () => {
    const photo = (k: string) => ({ key: `pages/${k.repeat(12)}`, width: 10, height: 10, alt: "x" });
    const content = { ...base, cover: photo("a"), blocks: [{ type: "image" as const, photo: photo("b"), caption: "" }] };
    expect(pagePhotoKeys(content)).toEqual(["pages/aaaaaaaaaaaa", "pages/bbbbbbbbbbbb"]);
    expect(pagePhotoKeys(null)).toEqual([]);
  });

  it("turns questions into search-engine answers with live numbers and no formatting", () => {
    const data = faqStructuredData([{ type: "question", question: "How much is delivery?", answer: "**{delivery_fee}**. [Shipping](/shipping)" }], values);
    expect(data?.mainEntity).toEqual([{ "@type": "Question", name: "How much is delivery?", acceptedAnswer: { "@type": "Answer", text: "Rs 250. Shipping" } }]);
    expect(faqStructuredData([{ type: "heading", text: "x" }], values)).toBeNull();
  });
});

describe("the built-in pages", () => {
  it("follow the same rules as edited pages", () => {
    for (const p of EDITABLE_PAGES) expect(parsePageContent(p.content), p.slug).toEqual(p.content);
  });

  it("quote live numbers, never typed ones", () => {
    const text = JSON.stringify(EDITABLE_PAGES.map((p) => p.content));
    expect(text).not.toMatch(/Rs \d|\b7 days|\b400 days|15 minutes/);
    expect(text).toContain("{delivery_fee}");
  });

  it("are written in the short text format", () => {
    expect(blocksFromText("## A\nOne\ntwo\n\n- x\n- y\n1. z\n! small\n? Q\nAnswer\nmore\n\nEnd")).toEqual([
      { type: "heading", text: "A" },
      { type: "paragraph", text: "One two" },
      { type: "list", ordered: false, items: ["x", "y"] },
      { type: "list", ordered: true, items: ["z"] },
      { type: "note", text: "small" },
      { type: "question", question: "Q", answer: "Answer more" },
      { type: "paragraph", text: "End" },
    ]);
  });
});

describe("journal addresses", () => {
  it("are plain and never take a shop page's address", () => {
    expect(isJournalSlug("how-to-clean-silver")).toBe(true);
    for (const bad of ["", "Eid", "a--b", "../x", "a/b", "x".repeat(81)]) expect(isJournalSlug(bad), bad).toBe(false);
    for (const taken of ["about", "faq", "new", "size-guide"]) expect(RESERVED_SLUGS.has(taken)).toBe(true);
  });
});
