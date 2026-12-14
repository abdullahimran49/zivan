import { connection } from "next/server";
import { Tag } from "lucide-react";
import { getAutomaticSales, salesFor } from "@/lib/discount-offers";
import { offerText } from "@/lib/discounts";
import { formatPKR } from "@/lib/money";

/**
 * Automatic sales that cover this piece ("Eid sale: 15% off at checkout"). Read at request time in
 * its own Suspense hole, so a sale shows from the minute it starts; the list itself is cached.
 * Codes are never shown here: shoppers only see a code they were given.
 */
export async function SaleNote({ piece }: { piece: { id: string; line: "silver" | "fashion"; category: string; priceMinor: number; stock: number } }) {
  await connection();
  const sales = salesFor(await getAutomaticSales(), piece);
  if (sales.length === 0) return null;
  return (
    <ul className="mt-4 space-y-2">
      {sales.slice(0, 3).map((s) => (
        <li key={s.name} className="flex items-start gap-2.5 text-sm text-ink">
          <Tag className="mt-0.5 h-4 w-4 shrink-0 text-gold" strokeWidth={1.5} aria-hidden />
          <span>
            <span className="font-medium">{s.name}:</span> {offerText(s).replace(/^Any /, "any ")} at checkout
            {s.minSubtotalMinor ? ` on orders of ${formatPKR(s.minSubtotalMinor)} or more` : ""}.
          </span>
        </li>
      ))}
    </ul>
  );
}
