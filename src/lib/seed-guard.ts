/**
 * Whether the demo seed may fill a database. Pure, so every refusal is tested. The seed adds sample
 * pieces and invented reviews, which must never reach the real shop: not once it has data, and not
 * while it is still empty either, which is when the two addresses are easiest to mix up.
 */
const LOCAL = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const isLocalDatabase = (url: string) => LOCAL.has(new URL(url).hostname);

/** Before connecting: a database on another computer must be named, by copying its host name from the demo's own page. */
export function seedTargetProblem(url: string, allowed: string | undefined): string | null {
  if (isLocalDatabase(url)) return null;
  const host = new URL(url).hostname;
  if (allowed?.trim() === host) return null;
  return `Refusing to add demo data to ${host}. If this is the demo's database, set SEED_ALLOW_REMOTE to its host name, copied from the demo's project in Neon. Never do this for the real shop.`;
}

export type SeedContents = {
  /** Addresses (slugs) of every piece in the database. */
  products: string[];
  orders: number;
  staff: number;
};

/** After connecting, before writing: a database that holds anything but the demo is left alone. */
export function seedContentsProblem(url: string, found: SeedContents, sample: Iterable<string>): string | null {
  if (isLocalDatabase(url)) return null;
  const demo = new Set(sample);
  const others = found.products.filter((slug) => !demo.has(slug)).length;
  const why =
    others > 0 ? `it has ${others} piece${others === 1 ? "" : "s"} that ${others === 1 ? "is" : "are"} not from the demo`
    : found.orders > 0 ? `it has ${found.orders} order${found.orders === 1 ? "" : "s"}`
    : found.staff > 0 && found.products.length === 0 ? "it has a staff account but no demo pieces, like a real shop being set up"
    : null;
  return why && `Refusing to add demo data to ${new URL(url).hostname}: ${why}. Nothing was changed.`;
}
