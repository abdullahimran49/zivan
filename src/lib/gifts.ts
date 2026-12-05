/**
 * The gifting hub (plan v2: "By price band, occasion (Eid, wedding, birthday, anniversary) and
 * recipient"). Occasion and recipient edits are collections the shop curates (same slug as the
 * edit); price edits are worked out from live prices, so they never go stale. Pure, so the rules
 * are tested without a database.
 */
import { rupees } from "./money";

export type GiftGroup = "occasion" | "recipient" | "price";

export type GiftEdit = {
  slug: string;
  group: GiftGroup;
  /** Short name for tiles and chips. */
  name: string;
  /** Page heading. */
  title: string;
  intro: string;
  /** Price edits only: pieces priced at or above `minMinor` and below `maxMinor` (paisa). */
  minMinor?: number;
  maxMinor?: number;
};

export const GIFT_EDITS: GiftEdit[] = [
  { slug: "eid", group: "occasion", name: "Eid", title: "Eid gifts", intro: "Pieces to give, and to wear, for Eid: festive drops, kundan and gold tones." },
  { slug: "wedding", group: "occasion", name: "Wedding", title: "Wedding gifts", intro: "For the bride, the bridesmaids and the shaadi season: sets and statement pieces." },
  { slug: "birthday", group: "occasion", name: "Birthday", title: "Birthday gifts", intro: "Everyday pieces she will wear long after the birthday: pendants, stacks and anklets." },
  { slug: "anniversary", group: "occasion", name: "Anniversary", title: "Anniversary gifts", intro: "Sterling silver made to last, for the years you have shared and the ones to come." },
  { slug: "for-her", group: "recipient", name: "For her", title: "Gifts for her", intro: "For a wife, sister, friend or daughter: pieces chosen to suit every day." },
  { slug: "for-him", group: "recipient", name: "For him", title: "Gifts for him", intro: "Clean, solid silver for a husband, brother or father." },
  { slug: "for-mum", group: "recipient", name: "For mum", title: "Gifts for mum", intro: "Classic pieces for the woman who has everything she needs, but not this." },
  { slug: "under-rs-3000", group: "price", name: "Under Rs 3,000", title: "Gifts under Rs 3,000", intro: "Thoughtful pieces that keep to a budget.", maxMinor: rupees(3000) },
  { slug: "under-rs-5000", group: "price", name: "Under Rs 5,000", title: "Gifts under Rs 5,000", intro: "Our most given range: silver and gold tones under five thousand.", maxMinor: rupees(5000) },
  { slug: "under-rs-10000", group: "price", name: "Under Rs 10,000", title: "Gifts under Rs 10,000", intro: "Sterling silver and sets for the gifts that matter most.", maxMinor: rupees(10000) },
  { slug: "luxury", group: "price", name: "Rs 10,000 and above", title: "Luxury gifts", intro: "Bridal sets and our finest silver, for the moments that call for something more.", minMinor: rupees(10000) },
];

export const giftEdit = (slug: string) => GIFT_EDITS.find((e) => e.slug === slug) ?? null;

export const giftEditsIn = (group: GiftGroup) => GIFT_EDITS.filter((e) => e.group === group);

export const isCollectionEdit = (edit: GiftEdit) => edit.group !== "price";

/** Whether a price falls in a price edit's band. */
export function inPriceBand(edit: GiftEdit, priceMinor: number) {
  return (edit.minMinor === undefined || priceMinor >= edit.minMinor) && (edit.maxMinor === undefined || priceMinor < edit.maxMinor);
}

/**
 * Pieces for a price edit, from live pieces in merchandised order. In-stock pieces first: a gift
 * page full of "Sold out" is no help. Sold-out ones still show, at the end.
 */
export function piecesInBand<T extends { priceMinor: number; stock: number }>(edit: GiftEdit, pieces: T[]) {
  const inBand = pieces.filter((p) => inPriceBand(edit, p.priceMinor));
  return [...inBand.filter((p) => p.stock > 0), ...inBand.filter((p) => p.stock === 0)];
}

