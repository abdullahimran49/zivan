import Link from "next/link";
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react";
import { pageLinks } from "@/lib/admin/paging";

const step = "flex min-h-11 min-w-11 items-center justify-center gap-1 px-2 text-ink underline-offset-4 hover:underline";

/**
 * Pages of a dashboard list: first, previous, the page numbers around this one, next and last.
 * `href` builds the address of a page, keeping the list's search and filters.
 */
export function Pager({ page, pages, href }: { page: number; pages: number; href: (page: number) => string }) {
  if (pages <= 1) return null;
  const links = pageLinks(page, pages);
  return (
    <nav aria-label="Pages" className="mt-6 flex flex-col items-center gap-3 text-sm md:flex-row md:justify-between">
      <p className="text-stone">Page {page} of {pages}</p>
      <ul className="flex flex-wrap items-center justify-center">
        {page > 1 && (
          <li>
            <Link href={href(1)} className={step} aria-label="First page"><ChevronsLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden /><span className="hidden md:inline">First</span></Link>
          </li>
        )}
        {page > 1 && (
          <li>
            <Link href={href(page - 1)} className={step} aria-label="Previous page" rel="prev"><ChevronLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden /><span className="hidden md:inline">Previous</span></Link>
          </li>
        )}
        {links.map((p, i) =>
          p === "gap" ? (
            <li key={`gap-${i}`} aria-hidden className="hidden px-1 text-stone md:block">…</li>
          ) : (
            // On a phone only this page shows between the arrows; "Page 6 of 11" above says where it is.
            <li key={p} className={p === page ? "" : "hidden md:block"}>
              {p === page ? (
                <span aria-current="page" className="flex min-h-11 min-w-11 items-center justify-center border-b-2 border-gold font-medium text-ink">{p}</span>
              ) : (
                <Link href={href(p)} className={step} aria-label={`Page ${p}`}>{p}</Link>
              )}
            </li>
          ),
        )}
        {page < pages && (
          <li>
            <Link href={href(page + 1)} className={step} aria-label="Next page" rel="next"><span className="hidden md:inline">Next</span><ChevronRight className="h-4 w-4" strokeWidth={1.5} aria-hidden /></Link>
          </li>
        )}
        {page < pages && (
          <li>
            <Link href={href(pages)} className={step} aria-label={`Last page, ${pages}`}><span className="hidden md:inline">Last</span><ChevronsRight className="h-4 w-4" strokeWidth={1.5} aria-hidden /></Link>
          </li>
        )}
      </ul>
    </nav>
  );
}
