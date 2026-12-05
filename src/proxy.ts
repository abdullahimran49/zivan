import { NextResponse, type NextRequest } from "next/server";
import { giftEdit } from "@/lib/gifts";

/**
 * Runs before rendering, so a missing page can answer with a real 404. With Cache Components a page
 * that calls notFound() has already started its response with 200 (Next docs: loading.js, "Status
 * codes"). Only cheap checks belong here: the gift edits are a fixed list in code, no database.
 */
export function proxy(request: NextRequest) {
  const parts = request.nextUrl.pathname.split("/").filter(Boolean); // ["gifts", ...]
  if (parts.length !== 2 || !giftEdit(decoded(parts[1]))) {
    return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
  }
}

/** The segment as text; a malformed escape is simply not a gift edit. */
function decoded(segment: string) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return "";
  }
}

export const config = {
  // /gifts itself is the hub and is not matched; anything below it must be one known edit.
  matcher: "/gifts/:path+",
};
