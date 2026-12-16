import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DiscountActions, DiscountEditor } from "@/components/admin/discount-forms";
import { Notice } from "@/components/admin/form";
import { toPkDateTime, valueText } from "@/lib/admin/discount-input";
import { collectionsForDiscounts, getDiscountForEdit } from "@/lib/admin/discounts";
import { rupeesValue } from "@/lib/admin/product-input";
import { statusOf } from "@/lib/discounts";
import { formatPKR } from "@/lib/money";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Edit discount" };

export default async function EditDiscountPage({ params, searchParams }: PageProps<"/admin/discounts/[id]">) {
  await requireStaff("discounts.manage");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!/^[a-z0-9]{10,40}$/.test(id)) notFound();
  const [d, collections] = await Promise.all([getDiscountForEdit(id), collectionsForDiscounts()]);
  if (!d) notFound();
  const status = statusOf(d, new Date(), d.uses);
  const archived = Boolean(d.archivedAt);

  return (
    <>
      <Link href="/admin/discounts" className="text-sm text-stone underline underline-offset-4 hover:text-ink">All discounts</Link>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-2">
        <h1 className="font-display text-3xl">{d.name}</h1>
        <span className="label border border-line px-2 py-1 text-[0.65rem] text-stone">{status}</span>
      </div>
      <p className="mt-2 text-sm text-stone">
        Used by {d.uses} {d.uses === 1 ? "order" : "orders"}, saving shoppers {formatPKR(d.savedMinor)} (cancelled orders aside).
      </p>
      {(sp.archived || sp.restored) && (
        <div className="mt-4 max-w-2xl">
          <Notice tone="success">{sp.archived ? "Archived. Checkout no longer uses it." : "Brought back, paused. Turn it on when you are ready."}</Notice>
        </div>
      )}

      <div className="mt-8 grid gap-12 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section aria-labelledby="details" className="max-w-2xl">
          <h2 id="details" className="label mb-4 text-stone">Details</h2>
          {archived ? (
            <p className="text-sm text-stone">Archived discounts cannot be changed. Bring it back to edit it.</p>
          ) : (
            <DiscountEditor
              key={d.updatedAt.toISOString()}
              notice={sp.created ? "Discount created." : undefined}
              collections={collections}
              discount={{
                id: d.id,
                updatedAt: d.updatedAt.toISOString(),
                name: d.name,
                code: d.code,
                kind: d.kind,
                value: valueText(d.kind, d.value),
                scope: d.line ? `line:${d.line}` : d.collectionId ? `collection:${d.collectionId}` : "all",
                minSubtotal: rupeesValue(d.minSubtotalMinor),
                minQuantity: d.minQuantity ? String(d.minQuantity) : "",
                maxDiscount: rupeesValue(d.maxDiscountMinor),
                firstOrderOnly: d.firstOrderOnly,
                oncePerCustomer: d.oncePerCustomer,
                startsAt: toPkDateTime(d.startsAt),
                endsAt: toPkDateTime(d.endsAt),
                usageLimit: d.usageLimit ? String(d.usageLimit) : "",
                isActive: d.isActive,
                codeLocked: d.everUsed,
              }}
            />
          )}
        </section>
        <section aria-labelledby="manage">
          <h2 id="manage" className="label mb-4 text-stone">Archive or delete</h2>
          <DiscountActions id={d.id} archived={archived} everUsed={d.everUsed} />
        </section>
      </div>
    </>
  );
}
