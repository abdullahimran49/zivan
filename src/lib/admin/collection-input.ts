import { isCollectionSlug, MAX_SLUG, ruleSchema, type CollectionRule } from "@/lib/collections";
import { parseRupees, slugify } from "./product-input";

/**
 * Reading the collection editor's form. Pure, so it is unit-tested; the data layer adds the checks
 * that need the database (address taken, category exists, permissions, stale edits).
 */

export type CollectionInput = {
  name: string;
  slug: string;
  description: string;
  kind: "MANUAL" | "RULE";
  line: "SILVER" | "FASHION" | null;
  isFeatured: boolean;
  rule: CollectionRule | null;
};

export type CollectionFields = Partial<Record<"name" | "slug" | "description" | "rule" | "ruleMin" | "ruleMax", string>>;

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
const lineOf = (v: string) => (v === "SILVER" || v === "FASHION" ? v : null);

/** The form as typed, or the problems with it, field by field. */
export function readCollectionForm(form: FormData): { input: CollectionInput } | { fields: CollectionFields } {
  const fields: CollectionFields = {};
  const name = str(form.get("name")).trim().replace(/\s+/g, " ");
  if (!name) fields.name = "Give the collection a name.";
  else if (name.length > 80) fields.name = "Keep the name under 80 characters.";

  const typedSlug = str(form.get("slug")).trim().toLowerCase();
  const slug = typedSlug || (name ? slugify(name).slice(0, MAX_SLUG).replace(/-+$/, "") : "");
  if (name && !isCollectionSlug(slug)) fields.slug = "Use lowercase letters, numbers and single dashes, like eid-edit.";
  if (slug === "piece") fields.slug = "Type a web address in English letters, like eid-edit.";

  const description = str(form.get("description")).trim();
  if (description.length > 400) fields.description = "Keep the description under 400 characters.";

  const kind = str(form.get("kind")) === "RULE" ? "RULE" : "MANUAL";
  let rule: CollectionRule | null = null;
  if (kind === "RULE") {
    const min = parseRupees(str(form.get("ruleMin")));
    const max = parseRupees(str(form.get("ruleMax")));
    if (Number.isNaN(min)) fields.ruleMin = "Type a price in rupees, like 2000.";
    if (Number.isNaN(max)) fields.ruleMax = "Type a price in rupees, like 5000.";
    if (max === 0) fields.ruleMax = "The highest price must be more than Rs 0.";
    const category = str(form.get("ruleCategory"));
    const candidate = {
      line: lineOf(str(form.get("ruleLine"))) ?? undefined,
      categorySlug: category || undefined,
      minPriceMinor: min ?? undefined,
      maxPriceMinor: max ?? undefined,
      inStockOnly: form.get("ruleInStock") === "on" || undefined,
    };
    if (!fields.ruleMin && !fields.ruleMax) {
      const parsed = ruleSchema.safeParse(candidate);
      if (parsed.success) rule = parsed.data;
      else fields.rule = parsed.error.issues[0]?.message ?? "Check the rule.";
    }
  }

  if (Object.keys(fields).length > 0) return { fields };
  return { input: { name, slug, description, kind, line: lineOf(str(form.get("line"))), isFeatured: form.get("isFeatured") === "on", rule } };
}

