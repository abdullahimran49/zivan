import { describe, expect, it } from "vitest";
import { defaultHome } from "@/lib/homepage";
import { readHomeForm } from "./home-input";

/** The editor's form as the browser sends it, starting from the built-in home page. */
function form(over: Record<string, string> = {}) {
  const h = defaultHome.hero;
  const fields: Record<string, string> = {
    message0: defaultHome.announcement[0],
    message1: defaultHome.announcement[1],
    message2: "",
    eyebrow: h.eyebrow,
    headline: h.headline,
    emphasis: h.emphasis,
    intro: h.intro,
    primaryLabel: h.primary.label,
    primaryHref: h.primary.href,
    secondaryLabel: h.secondary!.label,
    secondaryHref: h.secondary!.href,
    row0Collection: "new-in",
    row0Eyebrow: "Just arrived",
    row0Title: "New in",
    row1Collection: "bestsellers",
    row1Eyebrow: "Most loved",
    row1Title: "Bestsellers",
    row2Collection: "",
    row3Collection: "",
    ...over,
  };
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

const fieldsOf = (over: Record<string, string>) => {
  const read = readHomeForm(form(over));
  if (!("fields" in read)) throw new Error("expected problems");
  return read.fields;
};

describe("the home page editor form", () => {
  it("reads the page as built back exactly", () => {
    expect(readHomeForm(form())).toEqual({ input: defaultHome });
  });

  it("drops empty messages and rows, and tidies spaces and line breaks", () => {
    const read = readHomeForm(form({ message0: "", message1: "  Eid   orders\r\nclose Friday ", row0Collection: "" }));
    if (!("input" in read)) throw new Error(JSON.stringify(read));
    expect(read.input.announcement).toEqual(["Eid orders close Friday"]);
    expect(read.input.rows.map((r) => r.collection)).toEqual(["bestsellers"]);
  });

  it("makes the second button optional, but only as a pair", () => {
    const one = readHomeForm(form({ secondaryLabel: "", secondaryHref: "" }));
    expect("input" in one && one.input.hero.secondary).toBeNull();
    expect(fieldsOf({ secondaryLabel: "" })).toEqual({ secondaryLabel: "This is needed." });
    expect(fieldsOf({ secondaryHref: "" })).toHaveProperty("secondaryHref");
  });

  it("puts each problem under its own box", () => {
    expect(fieldsOf({ headline: "   " })).toEqual({ headline: "This is needed." });
    expect(fieldsOf({ primaryHref: "https://evil.example" }).primaryHref).toMatch(/page on this shop/);
    expect(fieldsOf({ message0: "", message2: "x".repeat(91) })).toEqual({ message2: expect.stringMatching(/under 91/) });
    expect(fieldsOf({ row1Title: "" })).toEqual({ row1Title: "This is needed." });
    expect(fieldsOf({ row0Collection: "", row2Collection: "eid", row2Title: "" })).toEqual({ row2Title: "This is needed." });
    expect(fieldsOf({ row2Collection: "bestsellers", row2Title: "Again" })).toEqual({ rows: "Each collection can be shown once." });
    expect(fieldsOf({ row0Collection: "../admin" })).toEqual({ row0Collection: "Choose a collection." });
  });

  it("keeps a photo only from the home upload, with a description", () => {
    const photo = { photoKey: "home/abcdefghijkl", photoWidth: "1200", photoHeight: "1500" };
    expect(fieldsOf(photo)).toEqual({ photoAlt: "This is needed." });
    const read = readHomeForm(form({ ...photo, photoAlt: "Model wearing the Seher pendant" }));
    expect("input" in read && read.input.hero.photo).toEqual({ key: "home/abcdefghijkl", width: 1200, height: 1500, alt: "Model wearing the Seher pendant" });
    expect(fieldsOf({ ...photo, photoKey: "products/x/abcdefghijkl", photoAlt: "x" })).toEqual({ photoKey: "Upload the photo again." });
    expect(fieldsOf({ ...photo, photoWidth: "-5", photoAlt: "x" })).toEqual({ photoWidth: "Upload the photo again." });
  });

  it("keeps a photo on each line tile, with its own description and its own errors", () => {
    const silver = { silverPhotoKey: "home/silverphoto1", silverPhotoWidth: "1200", silverPhotoHeight: "1440" };
    expect(fieldsOf(silver)).toEqual({ silverPhotoAlt: "This is needed." });
    const read = readHomeForm(form({ ...silver, silverPhotoAlt: "Silver rings on a hand" }));
    expect("input" in read && read.input.lines).toEqual({ silver: { key: "home/silverphoto1", width: 1200, height: 1440, alt: "Silver rings on a hand" }, fashion: null });
    expect(fieldsOf({ fashionPhotoKey: "products/x", fashionPhotoWidth: "1", fashionPhotoHeight: "1", fashionPhotoAlt: "x" })).toEqual({ fashionPhotoKey: "Upload the photo again." });
  });

  it("keeps a hero video only from the home video upload, and only with a photo", () => {
    const photo = { photoKey: "home/abcdefghijkl", photoWidth: "1200", photoHeight: "1500", photoAlt: "Model wearing the Seher pendant" };
    const video = { videoKey: "home/video-abcdefghijkl", videoWidth: "1920", videoHeight: "1080" };
    const read = readHomeForm(form({ ...photo, ...video }));
    expect("input" in read && read.input.hero.video).toEqual({ key: "home/video-abcdefghijkl", width: 1920, height: 1080 });
    expect(fieldsOf(video)).toEqual({ videoKey: "Add a photo as well. Phones show the photo, and it shows while the video loads." });
    expect(fieldsOf({ ...photo, ...video, videoKey: "products/x/video-abcdefghijkl" })).toEqual({ videoKey: "Upload the video again." });
    const none = readHomeForm(form(photo));
    expect("input" in none && none.input.hero.video).toBeNull();
  });

  it("refuses hidden direction marks that could disguise text", () => {
    expect(fieldsOf({ headline: "Sale‮elas" })).toEqual({ headline: "Remove hidden characters." });
  });
});
