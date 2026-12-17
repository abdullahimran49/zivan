import { describe, expect, it } from "vitest";
import { defaultHome, isInternalHref, mediaKeys, parseHome, rowHref, type HomeContent } from "./homepage";

const withHero = (hero: Partial<HomeContent["hero"]>): unknown => ({ ...defaultHome, hero: { ...defaultHome.hero, ...hero } });

describe("home page links", () => {
  it("stay on this shop", () => {
    for (const ok of ["/", "/silver", "/gifts/eid", "/silver?price=3000", "/collections/bridal-silver#top", "/search?q=jhumka"]) {
      expect(isInternalHref(ok), ok).toBe(true);
    }
  });

  it("refuse other sites and tricks that lead to them", () => {
    for (const bad of [
      "",
      "silver",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "\\\\evil.example",
      "javascript:alert(1)",
      "/%2F%2Fevil.example",
      "/%5cevil.example",
      "/ silver",
      "/silver\n",
      "/silver<script>",
      "/" + "a".repeat(200),
    ]) {
      expect(isInternalHref(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});

describe("home page content", () => {
  it("starts as the page that was built", () => {
    expect(parseHome(defaultHome)).toEqual(defaultHome);
    expect(defaultHome.hero.headline).toBe("Made to be worn,");
    expect(defaultHome.rows.map((r) => r.collection)).toEqual(["new-in", "bestsellers"]);
  });

  it("is read back defensively: anything off the rules is refused, without throwing", () => {
    for (const bad of [
      null,
      undefined,
      "home",
      [],
      {},
      { ...defaultHome, extra: 1 },
      { ...defaultHome, announcement: ["a", "b", "c", "d"] },
      { ...defaultHome, announcement: ["x".repeat(91)] },
      { ...defaultHome, announcement: [""] },
      { ...defaultHome, announcement: ["Sale‮elas"] },
      withHero({ headline: "" }),
      withHero({ primary: { label: "Go", href: "https://evil.example" } }),
      withHero({ secondary: { label: "", href: "/silver" } }),
      withHero({ photo: { key: "products/abc/def", width: 10, height: 10, alt: "x" } }),
      withHero({ photo: { key: "home/../../etc", width: 10, height: 10, alt: "x" } }),
      withHero({ photo: { key: "home/abcdefghijkl", width: 10, height: 10, alt: "" } }),
      withHero({ photo: { key: "home/abcdefghijkl", width: 1.5, height: 10, alt: "x" } }),
      { ...defaultHome, rows: [{ collection: "new-in", eyebrow: "", title: "A" }, { collection: "new-in", eyebrow: "", title: "B" }] },
      { ...defaultHome, rows: [{ collection: "../admin", eyebrow: "", title: "A" }] },
      { ...defaultHome, rows: Array.from({ length: 5 }, (_, i) => ({ collection: `c${i}`, eyebrow: "", title: "T" })) },
      JSON.parse('{"__proto__": {"announcement": []}}'),
    ]) {
      expect(parseHome(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it("allows no announcement, one button, no photo and no rows", () => {
    const plain = { announcement: [], hero: { ...defaultHome.hero, eyebrow: "", emphasis: "", intro: "", secondary: null, photo: null }, rows: [] };
    expect(parseHome(plain)).toEqual({ ...plain, lines: { silver: null, fashion: null } });
  });

  it("trims what it keeps", () => {
    expect(parseHome(withHero({ headline: "  New season  " }))?.hero.headline).toBe("New season");
  });

  it("knows which photo and video files a version uses", () => {
    const photo = { key: "home/abcdefghijkl", width: 1200, height: 1500, alt: "Model wearing a pendant" };
    const video = { key: "home/video-abcdefghijkl", width: 1920, height: 1080 };
    expect(mediaKeys(parseHome(withHero({ photo })))).toEqual(["home/abcdefghijkl"]);
    expect(mediaKeys(parseHome(withHero({ photo, video })))).toEqual(["home/abcdefghijkl", "home/video-abcdefghijkl"]);
    const tile = { key: "home/silvertile12", width: 1200, height: 1440, alt: "Silver rings" };
    expect(mediaKeys(parseHome({ ...defaultHome, lines: { silver: tile, fashion: null } }))).toEqual(["home/silvertile12"]);
    expect(mediaKeys(defaultHome)).toEqual([]);
    expect(mediaKeys(null)).toEqual([]);
  });

  it("reads versions saved before the line tiles had photos", () => {
    const older: Record<string, unknown> = { ...defaultHome };
    delete older.lines;
    expect(parseHome(older)?.lines).toEqual({ silver: null, fashion: null });
  });

  it("needs a photo with a video, and still reads versions saved before videos existed", () => {
    const video = { key: "home/video-abcdefghijkl", width: 1920, height: 1080 };
    expect(parseHome(withHero({ photo: null, video }))).toBeNull();
    const older: Record<string, unknown> = { ...defaultHome.hero };
    delete older.video;
    expect(parseHome({ ...defaultHome, hero: older })?.hero.video).toBeNull();
  });
});

describe("featured rows", () => {
  it("link to the collection's own page on the shop", () => {
    expect(rowHref("new-in")).toBe("/new");
    expect(rowHref("eid")).toBe("/gifts/eid");
    expect(rowHref("bestsellers")).toBe("/collections/bestsellers");
    expect(rowHref("bridal-silver")).toBe("/collections/bridal-silver");
  });
});
