"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { track } from "./track";

/**
 * One page_view per shop page shown, including moves inside the app (not staff previews). Where the visit came from
 * (referrer, utm_source) is sent with the first view only, since later views come from our own pages.
 */
export function PageViews() {
  const path = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (path.startsWith("/preview/")) return; // staff previews are not visits
    if (first.current) {
      first.current = false;
      track("page_view", { entry: true, referrer: document.referrer || null, utmSource: new URLSearchParams(window.location.search).get("utm_source") });
    } else {
      track("page_view");
    }
  }, [path]);
  return null;
}

/** Logs one view of the piece whose page this is. */
export function ProductView({ productId }: { productId: string }) {
  useEffect(() => track("product_view", { productId }), [productId]);
  return null;
}
