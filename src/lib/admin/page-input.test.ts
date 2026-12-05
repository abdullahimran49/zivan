import { describe, expect, it } from "vitest";
import { MAX_BLOCKS_JSON, readPageForm } from "./page-input";

function form(over: Record<string, string> = {}, blocks: unknown = [{ type: "paragraph", text: "Hello" }]) {
  const data = new FormData();
  const fields: Record<string, string> = { title: "About ZIVAN", intro: "", description: "", blocks: JSON.stringify(blocks), ...over };
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

const fieldsOf = (data: FormData) => {
  const read = readPageForm(data);
  if (!("fields" in read)) throw new Error("expected problems");
  return read.fields;
};

describe("the page editor form", () => {
  it("reads a page and tidies spaces, keeping list items one per line", () => {
    const read = readPageForm(form({ title: "  About   ZIVAN " }, [{ type: "list", ordered: false, items: [" One ", "", "Two\r"] }, { type: "paragraph", text: "A\n\nB" }]));
    expect(read).toEqual({
      input: { title: "About ZIVAN", intro: "", description: "", cover: null, blocks: [{ type: "list", ordered: false, items: ["One", "Two"] }, { type: "paragraph", text: "A B" }] },
    });
  });

  it("puts each problem against its own box or block", () => {
    expect(fieldsOf(form({ title: "" }))).toEqual({ title: "This is needed." });
    expect(fieldsOf(form({}, [{ type: "heading", text: "Fine" }, { type: "paragraph", text: "" }]))).toEqual({ "block-1": expect.stringMatching(/empty/) });
    expect(fieldsOf(form({}, [{ type: "paragraph", text: "[x](javascript:alert(1))" }]))["block-0"]).toMatch(/links must be/i);
    expect(fieldsOf(form({}, [{ type: "paragraph", text: "{price}" }]))["block-0"]).toMatch(/placeholders/);
    expect(fieldsOf(form({}, [{ type: "list", ordered: true, items: ["", " "] }]))["block-0"]).toMatch(/at least one/);
  });

  it("asks for a photo description, and refuses photos that did not come from the upload", () => {
    const photo = { key: "pages/abcdefghijkl", width: 1200, height: 900, alt: "" };
    expect(fieldsOf(form({}, [{ type: "image", photo, caption: "" }]))).toEqual({ "block-0": "This is needed." });
    expect(fieldsOf(form({}, [{ type: "image", photo: { ...photo, key: "home/abcdefghijkl", alt: "x" }, caption: "" }]))).toEqual({ "block-0": "Upload the photo again." });
    expect(fieldsOf(form({ coverKey: "pages/abcdefghijkl", coverWidth: "10", coverHeight: "10", coverAlt: "" }))).toEqual({ coverAlt: "This is needed." });
    expect(fieldsOf(form({ coverKey: "../../etc/passwd", coverWidth: "10", coverHeight: "10", coverAlt: "x" }))).toEqual({ coverKey: "Upload the cover photo again." });
  });

  it("refuses blocks that are not blocks, without throwing", () => {
    expect(fieldsOf(form({ blocks: "not json" }))).toEqual({ blocks: expect.stringMatching(/could not be read/) });
    expect(fieldsOf(form({ blocks: "x".repeat(MAX_BLOCKS_JSON + 1) }))).toEqual({ blocks: expect.stringMatching(/too long/) });
    expect(fieldsOf(form({}, { type: "paragraph" }))).toHaveProperty("blocks");
    expect(fieldsOf(form({}, [null, "x", [1]]))).toHaveProperty("block-0");
    expect(fieldsOf(form({}, [{ type: "script", text: "alert(1)" }]))).toHaveProperty("block-0");
    expect(fieldsOf(form({}, [{ type: "paragraph", text: "x", onclick: "alert(1)" }]))).toHaveProperty("block-0");
  });
});
