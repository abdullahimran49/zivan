"use client";

import { ShopErrorPanel } from "@/components/site/error-panel";

/** A shop page that fails keeps the header and footer, so the shopper can carry on browsing. */
export default function ShopError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <>
      <title>Something went wrong | ZIVAN</title>
      <ShopErrorPanel error={error} retry={retry} />
    </>
  );
}
