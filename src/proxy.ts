import { NextResponse, type NextRequest } from "next/server";
import { giftEdit, isCollectionEdit } from "@/lib/gifts";

/**
 * Runs before rendering. Only cheap checks belong here: fixed lists in code, no database.
 *
 * /gifts/<edit>: a missing edit answers with a real 404. With Cache Components a page that calls
 * notFound() has already started its response with 200 (Next docs: loading.js, "Status codes").
 *
 * /collections/<slug>: collections that already have a page of their own (New in, the gift edits)
 * redirect there, so the shop never has two addresses for one list; so do capitalised addresses.
 */
export function proxy(request: NextRequest) {
  const parts = request.nextUrl.pathname.split("/").filter(Boolean);
  const slug = parts.length === 2 ? decoded(parts[1]) : "";

  if (parts[0] === "collections") {
    // One address per collection: capital letters lead to the lowercase page (slugs are lowercase).
    if (parts.length === 2 && slug !== slug.toLowerCase() && slug.length <= 60) {
      return NextResponse.redirect(new URL(`/collections/${encodeURIComponent(slug.toLowerCase())}`, request.url), 308);
    }
    const edit = giftEdit(slug);
    const home = slug === "new-in" ? "/new" : edit && isCollectionEdit(edit) ? `/gifts/${edit.slug}` : null;
    return home ? NextResponse.redirect(new URL(home, request.url), 308) : NextResponse.next();
  }

  if (!giftEdit(slug)) {
    return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
  }
}

/** The segment as text; a malformed escape is simply not a known slug. */
function decoded(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return "";
  }
}

export const config = {
  // /gifts itself is the hub and is not matched; anything below it must be one known edit.
  matcher: ["/gifts/:path+", "/collections/:path+"],
};
