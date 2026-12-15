/**
 * Shop pages with a fixed list of addresses await their params outside any Suspense, so the whole
 * page is in the static HTML (faster on phones). Next.js then needs at least one address to
 * prerender: on an empty catalog (a new shop's first deploy) this placeholder stands in. It matches
 * nothing, so it answers "not found" like any unknown address.
 */
export const PLACEHOLDER_SLUG = "zv-none";

export function atLeastOne<T>(params: T[], placeholder: T): T[] {
  return params.length > 0 ? params : [placeholder];
}
