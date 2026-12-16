import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ProductCard } from "@/components/product/product-card";
import { ProductDetail } from "@/components/product/product-detail";
import { getBoughtTogether, getCategory, getProductForPreview, getProducts, getReviews, getStoreRating } from "@/lib/catalog";
import { withoutRepeats } from "@/lib/bought-together";
import { productHref, relatedFrom } from "@/lib/catalog-types";
import { completeLookFrom } from "@/lib/complete-look";
import { contactFrom, pieceWhatsapp } from "@/lib/contact";
import { absoluteUrl } from "@/lib/seo";
import { getStoreSettings } from "@/lib/settings";
import { can } from "@/lib/staff/roles";
import { getStaff } from "@/lib/staff/session";
import { shopperDelivery } from "@/lib/store-settings";

export const metadata: Metadata = {
  title: "Piece preview",
  robots: { index: false, follow: false },
};

/**
 * A piece's last save, drawn exactly as the shop shows it (plan: "A live preview shows the product
 * card and page before publishing"), whatever its state. Staff who can see the catalog only; never
 * cached, never indexed; buying is shown but switched off.
 */
export default function ProductPreviewPage({ params }: PageProps<"/preview/product/[id]">) {
  return (
    <Suspense fallback={<p className="mx-auto max-w-[1440px] px-4 py-16 text-sm text-stone md:px-10">Loading the preview…</p>}>
      <Preview params={params} />
    </Suspense>
  );
}

const STATE: Record<string, string> = {
  DRAFT: "a draft: shoppers cannot see it yet",
  SCHEDULED: "scheduled: shoppers see it once it goes live",
  LIVE: "live: this is what shoppers see",
  ARCHIVED: "archived: shoppers cannot see it",
};

async function Preview({ params }: Pick<PageProps<"/preview/product/[id]">, "params">) {
  const staff = await getStaff();
  if (!staff) redirect("/admin/sign-in");
  if (!staff.twoFactorEnabled) redirect("/admin/security");
  if (!can(staff.role, "catalog.view")) return <Message>Your role cannot see the catalog.</Message>;
  const { id } = await params;
  if (!/^[a-z0-9]{10,40}$/.test(id)) return <Message>There is no such piece.</Message>;
  const found = await getProductForPreview(id);
  if (!found) return <Message>There is no such piece.</Message>;
  const { product, status } = found;

  const [category, pool, reviews, settings, storeRating] = await Promise.all([
    getCategory(product.line, product.category),
    getProducts(product.line),
    product.reviewCount ? getReviews(product.id) : Promise.resolve(null),
    getStoreSettings(),
    product.rating ? Promise.resolve(null) : getStoreRating(),
  ]);
  if (!category) return <Message id={id}>This piece&apos;s category no longer exists. Choose another in the editor.</Message>;
  // Worked out against the live catalog, with this piece in place of its live copy (if any).
  const others = pool.filter((p) => p.id !== product.id);
  const together = await getBoughtTogether(product.id);
  const { look, related } = withoutRepeats(together, completeLookFrom(product, [product, ...others]), relatedFrom(product, others, 8));
  const shopWhatsapp = contactFrom(settings.shop).whatsapp;
  const whatsapp = shopWhatsapp ? pieceWhatsapp(shopWhatsapp.e164, product.name, absoluteUrl(productHref(product))) : null;

  return (
    <>
      <div role="region" aria-label="Preview" className="sticky top-0 z-40 border-b border-line bg-paper">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 md:px-10">
          <p className="text-sm text-ink">
            <strong className="font-medium">Preview of the last save.</strong> This piece is {STATE[status] ?? status.toLowerCase()}.
          </p>
          <Link href={`/admin/products/${product.id}`} className="label inline-flex min-h-11 items-center bg-ink px-5 text-paper hover:bg-ink-soft">
            Back to the editor
          </Link>
        </div>
      </div>
      <section aria-labelledby="card-preview" className="mx-auto max-w-[1440px] px-4 pt-8 md:px-10">
        <h2 id="card-preview" className="label text-stone">In listings</h2>
        <div className="mt-4 w-56 max-w-full" inert>
          <ProductCard product={product} />
        </div>
        <h2 className="label mt-10 border-t border-line pt-8 text-stone">The piece&apos;s page</h2>
      </section>
      <ProductDetail
        product={product}
        category={category}
        together={together}
        look={look}
        related={related}
        reviews={reviews}
        storeRating={storeRating}
        delivery={shopperDelivery(settings.delivery)}
        whatsapp={whatsapp}
        preview
      />
    </>
  );
}

function Message({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <div className="mx-auto max-w-[1440px] px-4 py-16 md:px-10">
      <p className="text-ink">{children}</p>
      <Link href={id ? `/admin/products/${id}` : "/admin/products"} className="label mt-6 inline-block border-b border-ink pb-1 text-ink">
        Back to the dashboard
      </Link>
    </div>
  );
}
