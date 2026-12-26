/**
 * Page links for the dashboard's lists: always the first and last page, the pages around the current
 * one, and a gap ("…") where pages are left out. Pure, so the shape is tested on its own.
 *
 *   pageLinks(1, 3)   -> [1, 2, 3]
 *   pageLinks(7, 20)  -> [1, "gap", 6, 7, 8, "gap", 20]
 */
export const PAGING = {
  /** Pages shown on each side of the current one. */
  around: 1,
} as const;

export type PageLink = number | "gap";

export function pageLinks(page: number, pages: number, around: number = PAGING.around): PageLink[] {
  if (pages <= 1) return pages === 1 ? [1] : [];
  const current = Math.min(Math.max(1, page), pages);
  const wanted = new Set([1, pages]);
  for (let p = current - around; p <= current + around; p++) if (p >= 1 && p <= pages) wanted.add(p);
  const sorted = [...wanted].sort((a, b) => a - b);
  const links: PageLink[] = [];
  sorted.forEach((p, i) => {
    const before = sorted[i - 1];
    // One left-out page is shown as itself: "…" in its place would save nothing.
    if (before !== undefined && p - before === 2) links.push(before + 1);
    else if (before !== undefined && p - before > 2) links.push("gap");
    links.push(p);
  });
  return links;
}

/** The page to show and how many there are: one past the end (an old link, a typed address) shows the last, never an empty list. */
export function clampPage(page: number, total: number, size: number) {
  const pages = Math.max(1, Math.ceil(total / size));
  return { page: Math.min(Math.max(1, Number.isFinite(page) ? Math.trunc(page) : 1), pages), pages };
}
