import { Suspense, type ReactNode } from "react";
import { RefreshCcw, ShieldCheck, Truck, Wallet } from "lucide-react";
import { DeliveryEstimate } from "@/components/product/delivery-estimate";
import { ProductGallery } from "@/components/product/product-gallery";
import { ProductRow } from "@/components/product/product-row";
import { PurchasePanel } from "@/components/product/purchase-panel";
import { SaleNote } from "@/components/product/sale-note";
import { ProductReviews, Stars } from "@/components/reviews/product-reviews";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { REVIEWS_SHOWN } from "@/lib/catalog";
import { lines, type CatalogCategory, type CatalogProduct, type CatalogReview } from "@/lib/catalog-types";
import { EXCHANGE_RULES } from "@/lib/exchanges/rules";
import { formatPKR } from "@/lib/money";
import { careText, deliverySentence, materialPromise, type ProductFacts } from "@/lib/product-facts";
import { daysText, type ShopperDelivery } from "@/lib/store-settings";

export type ProductDetailProps = {
  product: CatalogProduct & { facts: ProductFacts };
  category: CatalogCategory;
  /** "Frequently bought together": pieces ordered with this one (src/lib/bought-together.ts). */
  together?: CatalogProduct[];
  look: CatalogProduct[];
  related: CatalogProduct[];
  reviews: { reviews: CatalogReview[]; stars: number[] } | null;
  storeRating: { rating: number; count: number } | null;
  delivery: ShopperDelivery;
  whatsapp: { order: string; notify: string } | null;
  /** The staff preview of an unpublished save: buying is shown but switched off. */
  preview?: boolean;
};

/**
 * A product page's content: gallery, purchase panel, details, Frequently bought together, Complete the look, reviews and more.
 * Shared by the shop and the staff preview, so the preview is exactly what shoppers will see.
 */
export function ProductDetail({ product, category, together = [], look, related, reviews, storeRating, delivery, whatsapp, preview = false }: ProductDetailProps) {
  const info = lines[product.line];
  const { facts } = product;
  const promise = materialPromise(product.line, product.facets, facts);
  return (
    <>
      <div className="mx-auto max-w-[1440px] md:px-10">
        <Breadcrumbs
          className="px-4 py-4 md:px-0 md:py-5"
          items={[
            { label: "Home", href: "/" },
            { label: info.name, href: info.href },
            { label: category.name, href: `${info.href}/${category.slug}` },
            { label: product.name },
          ]}
        />

        <div className="lg:grid lg:grid-cols-[1.35fr_1fr] lg:gap-14 xl:gap-20">
          <ProductGallery name={product.name} shape={product.shape} line={product.line} photos={product.photos} video={product.video} />

          <div className="px-4 pt-7 md:px-0 lg:sticky lg:top-28 lg:self-start lg:pt-0">
            <p className="label text-stone">{info.name}</p>
            <h1 className="mt-3 font-display text-[2.1rem] font-light leading-tight text-ink md:text-5xl">{product.name}</h1>
            <p className="mt-2 text-sm text-stone">{product.material}</p>

            {product.rating && product.reviewCount && (
              <a href="#reviews" className="mt-4 inline-flex items-center gap-2 text-sm text-ink">
                <Stars rating={product.rating} />
                <span>{product.rating.toFixed(1)}</span>
                <span className="text-stone underline underline-offset-4">{product.reviewCount} reviews</span>
              </a>
            )}
            {/* Too few reviews of its own for stars: the shop's overall rating, said to be the shop's. */}
            {!product.rating && storeRating && (
              <p className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink">
                <Stars rating={storeRating.rating} />
                <span>{storeRating.rating.toFixed(1)}</span>
                <span className="text-stone">from {storeRating.count.toLocaleString("en-PK")} reviews across ZIVAN</span>
                <span className="w-full text-xs text-stone">Not enough reviews of this piece yet.</span>
              </p>
            )}

            <p className="mt-6 text-xl text-ink">
              {product.compareAtMinor && <span className="sr-only">Sale price </span>}
              {product.priceFrom && "From "}
              {formatPKR(product.priceMinor)}
              {product.compareAtMinor && (
                <>
                  <span className="sr-only">, was </span>
                  <span className="ml-3 text-base text-stone line-through">{formatPKR(product.compareAtMinor)}</span>
                </>
              )}
            </p>
            <p className="mt-1 text-xs text-stone">Cash on delivery available across Pakistan.</p>
            <Suspense fallback={null}>
              <SaleNote
                piece={{ id: product.id, line: product.line, category: product.category, priceMinor: product.priceMinor, stock: product.variants.reduce((n, v) => n + v.stock, 0) }}
              />
            </Suspense>

            {preview ? (
              // As shoppers will see it, but nothing can go in a bag before the piece is live.
              <div inert className="opacity-80">
                <PurchasePanel product={product} whatsapp={whatsapp} />
              </div>
            ) : (
              <PurchasePanel product={product} whatsapp={whatsapp} />
            )}
            <DeliveryEstimate priceMinor={product.priceMinor} delivery={delivery} />

            <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-5 border-y border-line py-6">
              <Assurance icon={Truck} title={`Delivery in ${daysText(delivery.standardDays)} days`} text="Tracked, across Pakistan" />
              <Assurance icon={Wallet} title="Cash on delivery" text="Pay when it arrives" />
              <Assurance icon={RefreshCcw} title="Easy exchanges" text={`Within ${EXCHANGE_RULES.windowDays} days`} />
              {promise && <Assurance icon={ShieldCheck} title={promise.title} text={promise.text} />}
            </ul>

            <div className="divide-y divide-line border-b border-line">
              <Detail title="Description" open>
                <p>{product.description}</p>
              </Detail>
              <Detail title="Details and materials">
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
                  {product.material && <Fact term="Material">{product.material}</Fact>}
                  {facts.purity && <Fact term="Purity">{facts.purity}</Fact>}
                  {facts.dimensions && <Fact term="Dimensions">{facts.dimensions}</Fact>}
                  {product.weightMg && <Fact term="Silver weight">{product.priceFrom && "From "}{(product.weightMg / 1000).toFixed(1)} g</Fact>}
                  <Fact term="Category">{category.name}</Fact>
                  {facts.inTheBox && <Fact term="In the box">{facts.inTheBox}</Fact>}
                </dl>
              </Detail>
              <Detail title="Care">
                <p className="whitespace-pre-line">{careText(product.line, facts)}</p>
              </Detail>
              <Detail title="Delivery and exchanges">
                <p>
                  {deliverySentence(delivery)} Exchange unworn pieces within {EXCHANGE_RULES.windowDays} days of delivery.
                </p>
              </Detail>
            </div>
          </div>
        </div>
      </div>

      <ProductRow eyebrow="Frequently bought together" title="Often ordered with this" items={together} />

      <ProductRow eyebrow="Complete the look" title="Wear it with" items={look} />

      {product.rating && product.reviewCount && reviews && (
        <ProductReviews rating={product.rating} count={product.reviewCount} stars={reviews.stars} reviews={reviews.reviews} shown={REVIEWS_SHOWN} />
      )}

      <ProductRow eyebrow="You may also like" title="More to discover" href={info.href} items={related} />
      <div className="pb-20 md:pb-28" />
    </>
  );
}

function Assurance({ icon: Icon, title, text }: { icon: typeof Truck; title: string; text: string }) {
  return (
    <li className="flex gap-3">
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-gold" strokeWidth={1.25} aria-hidden />
      <div>
        <p className="text-[0.8rem] font-medium text-ink">{title}</p>
        <p className="text-xs text-stone">{text}</p>
      </div>
    </li>
  );
}

/** One row of the details list. */
function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-stone">{term}</dt>
      <dd>{children}</dd>
    </>
  );
}

function Detail({ title, open = false, children }: { title: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between text-sm font-medium text-ink [&::-webkit-details-marker]:hidden">
        {title}
        <span aria-hidden className="text-lg font-light text-stone transition-transform duration-300 group-open:rotate-45">+</span>
      </summary>
      <div className="pb-6 text-sm leading-relaxed text-ink">{children}</div>
    </details>
  );
}

