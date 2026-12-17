import type { Metadata } from "next";
import { NotFoundMessage } from "@/components/site/not-found-message";

export const metadata: Metadata = {
  title: "Page not found",
};

/** A missing shop page, inside the shop's own header and footer (so the logo is not shown twice). */
export default function ShopNotFound() {
  return (
    <div className="flex min-h-[60vh] items-center bg-ivory">
      <NotFoundMessage />
    </div>
  );
}
