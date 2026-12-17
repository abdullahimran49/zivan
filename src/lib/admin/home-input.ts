import { homeSchema, LIMITS, type HomeContent } from "@/lib/homepage";

/**
 * Reading the home page editor's form. Pure, so it is unit-tested; the data layer adds the checks
 * that need the database (the chosen collections exist, nobody saved in between).
 *
 * Field names: message0-2; eyebrow, headline, emphasis, intro; primaryLabel/Href, secondaryLabel/Href;
 * photoKey, photoWidth, photoHeight, photoAlt; videoKey, videoWidth, videoHeight; the same four for the line tiles
 * as silverPhotoKey… and fashionPhotoKey…; row0-3 Collection, Eyebrow, Title.
 */

export type HomeFields = Record<string, string>;

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
/** One line of text: runs of spaces and line breaks become one space. */
const line = (form: FormData, name: string) => str(form.get(name)).replace(/\s+/g, " ").trim();
const int = (v: string) => (/^\d{1,5}$/.test(v) ? Number(v) : NaN);
/** A photo from its four fields (`photoKey`, `photoWidth`…, or with a prefix: `silverPhotoKey`…), or null when none was uploaded. */
function photoFrom(form: FormData, prefix: "" | "silver" | "fashion") {
  const name = (part: string) => (prefix ? `${prefix}Photo${part}` : `photo${part}`);
  const key = line(form, name("Key"));
  return key ? { key, width: int(line(form, name("Width"))), height: int(line(form, name("Height"))), alt: line(form, name("Alt")) } : null;
}

/** The form as typed, or the problems with it, field by field. */
export function readHomeForm(form: FormData): { input: HomeContent } | { fields: HomeFields } {
  const announcement: string[] = [];
  const messageIndex: number[] = []; // which box each kept message came from
  for (let i = 0; i < LIMITS.messages; i++) {
    const message = line(form, `message${i}`);
    if (!message) continue;
    announcement.push(message);
    messageIndex.push(i);
  }

  const secondaryLabel = line(form, "secondaryLabel");
  const secondaryHref = line(form, "secondaryHref");
  const videoKey = line(form, "videoKey");

  const rows: { collection: string; eyebrow: string; title: string }[] = [];
  const rowIndex: number[] = []; // which form row each kept row came from, for error messages
  for (let i = 0; i < LIMITS.rows; i++) {
    const collection = line(form, `row${i}Collection`);
    if (!collection) continue;
    rows.push({ collection, eyebrow: line(form, `row${i}Eyebrow`), title: line(form, `row${i}Title`) });
    rowIndex.push(i);
  }

  const candidate = {
    announcement,
    hero: {
      eyebrow: line(form, "eyebrow"),
      headline: line(form, "headline"),
      emphasis: line(form, "emphasis"),
      intro: line(form, "intro"),
      primary: { label: line(form, "primaryLabel"), href: line(form, "primaryHref") },
      secondary: secondaryLabel || secondaryHref ? { label: secondaryLabel, href: secondaryHref } : null,
      photo: photoFrom(form, ""),
      video: videoKey ? { key: videoKey, width: int(line(form, "videoWidth")), height: int(line(form, "videoHeight")) } : null,
    },
    lines: { silver: photoFrom(form, "silver"), fashion: photoFrom(form, "fashion") },
    rows,
  };

  const parsed = homeSchema.safeParse(candidate);
  if (parsed.success) return { input: parsed.data };

  const fields: HomeFields = {};
  for (const issue of parsed.error.issues) {
    const name = fieldName(issue.path, messageIndex, rowIndex);
    fields[name] ??=
      /^(silver|fashion)?[pP]hoto(Key|Width|Height)$/.test(name) ? "Upload the photo again." : name === "videoKey" && issue.path.length > 2 ? "Upload the video again." : tidy(issue.message);
  }
  return { fields };
}

/** The form field a problem belongs to. */
function fieldName(path: PropertyKey[], messageIndex: number[], rowIndex: number[]): string {
  const [top, a, b, c] = path.map(String);
  if (top === "announcement") return a === undefined ? "message0" : `message${messageIndex[Number(a)] ?? 0}`;
  if (top === "lines") return a && b ? `${a}Photo${cap(b)}` : `${a ?? "silver"}PhotoAlt`;
  if (top === "rows") return a === undefined || b === undefined ? "rows" : `row${rowIndex[Number(a)]}${cap(b)}`;
  if (top === "hero") {
    if ((a === "primary" || a === "secondary" || a === "photo") && b) return `${a}${cap(b)}`;
    if (a === "photo") return "photoAlt";
    if (a === "video") return "videoKey";
    return a ?? "headline";
  }
  return String(c ?? top);
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Headline: this is needed." reads as "This is needed." under the Headline box. */
function tidy(message: string) {
  const own = message.replace(/^[A-Za-z ]+: /, "");
  return own.charAt(0).toUpperCase() + own.slice(1);
}
