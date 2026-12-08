import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { RefreshCcw, ShieldCheck, Star, Truck, Wallet } from "lucide-react";
import { ProductGallery } from "@/components/product/product-gallery";
import { photoUrl } from "@/lib/media/url";
import { ProductRow } from "@/components/product/product-row";
import { ProductView } from "@/components/analytics/page-views";
import { PurchasePanel } from "@/components/product/purchase-panel";
import { SaleNote } from "@/components/product/sale-note";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { ProductSkeleton } from "@/components/ui/skeletons";
import { getCategory, getProduct, getProductParams, getRelated, getReviews } from "@/lib/catalog";
import { lines, productHref, type CatalogProduct, type CatalogReview } from "@/lib/catalog-types";
import { formatPKR } from "@/lib/money";

export async function generateStaticParams() {
  return getProductParams();
}

export async function generateMetadata({ params }: PageProps<"/[line]/[category]/[slug]">): Promise<Metadata> {
  const { line, category, slug } = await params;
  const p = await getProduct(line, category, slug);
  if (!p) return {};
  return {
    title: p.name,
    description: `${p.description} ${p.material}. ${formatPKR(p.priceMinor)}, cash on delivery across Pakistan.`,
    alternates: { canonical: productHref(p) },
    ...(p.photos?.length ? { openGraph: { images: p.photos.slice(0, 2).map((ph) => ({ url: photoUrl(ph.key, 1600), alt: ph.alt })) } } : {}),
  };
}

export default function ProductPage({ params }: PageProps<"/[line]/[category]/[slug]">) {
  return (
    <Suspense fallback={<ProductSkeleton />}>
      <ProductContent params={params} />
    </Suspense>
  );
}

async function ProductContent({ params }: Pick<PageProps<"/[line]/[category]/[slug]">, "params">) {
  const { line, category, slug } = await params;
  const product = await getProduct(line, category, slug);
  if (!product) notFound();

  const info = lines[product.line];
  const [cat, related, reviews] = await Promise.all([
    getCategory(product.line, product.category),
    getRelated({ slug: product.slug, line: product.line, category: product.category }),
    product.reviewCount ? getReviews(product.id) : Promise.resolve([]),
  ]);
  if (!cat) notFound();

  return (
    <>
      <ProductJsonLd product={product} />
      <div className="mx-auto max-w-[1440px] md:px-10">
        <Breadcrumbs
          className="px-4 py-4 md:px-0 md:py-5"
          items={[
            { label: "Home", href: "/" },
            { label: info.name, href: info.href },
            { label: cat.name, href: `${info.href}/${cat.slug}` },
            { label: product.name },
          ]}
        />

        <div className="lg:grid lg:grid-cols-[1.35fr_1fr] lg:gap-14 xl:gap-20">
          <ProductGallery name={product.name} shape={product.shape} line={product.line} photos={product.photos} />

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

            <p className="mt-6 text-xl text-ink">
              {product.compareAtMinor && <span className="sr-only">Sale price </span>}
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

            <PurchasePanel product={product} />
            <ProductView productId={product.id} />

            <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-5 border-y border-line py-6">
              <Assurance icon={Truck} title="Delivery in 2–5 days" text="Tracked, across Pakistan" />
              <Assurance icon={Wallet} title="Cash on delivery" text="Pay when it arrives" />
              <Assurance icon={RefreshCcw} title="Easy exchanges" text="Within 7 days" />
              <Assurance icon={ShieldCheck} title={product.line === "silver" ? "Certified 925" : "Nickel-free"} text={product.line === "silver" ? "Stamped and carded" : "Gentle on skin"} />
            </ul>

            <div className="divide-y divide-line border-b border-line">
              <Detail title="Description" open>
                <p>{product.description}</p>
              </Detail>
              <Detail title="Details and materials">
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
                  <dt className="text-stone">Material</dt>
                  <dd>{product.material}</dd>
                  {product.weightMg && (
                    <>
                      <dt className="text-stone">Silver weight</dt>
                      <dd>{(product.weightMg / 1000).toFixed(1)} g</dd>
                    </>
                  )}
                  <dt className="text-stone">Category</dt>
                  <dd>{cat.name}</dd>
                  <dt className="text-stone">Packaging</dt>
                  <dd>ZIVAN box and pouch</dd>
                </dl>
              </Detail>
              <Detail title="Care">
                <p>
                  {product.line === "silver"
                    ? "Store in the pouch to slow tarnish. Polish with the cloth provided. Remove before swimming or showering."
                    : "Keep away from perfume, water and lotion. Wipe with a soft dry cloth and store in the pouch."}
                </p>
              </Detail>
              <Detail title="Delivery and exchanges">
                <p>
                  Delivered in 2–5 working days across Pakistan, with free delivery over Rs 5,000. Exchange unworn pieces within 7 days
                  of delivery.
                </p>
              </Detail>
            </div>
          </div>
        </div>
      </div>

      {product.rating && product.reviewCount && <Reviews product={product} reviews={reviews} />}

      <ProductRow eyebrow="You may also like" title="More to discover" href={info.href} items={related} />
      <div className="pb-20 md:pb-28" />
    </>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="flex" role="img" aria-label={`Rated ${rating.toFixed(1)} out of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`h-3.5 w-3.5 ${n <= Math.round(rating) ? "fill-ink text-ink" : "text-line"}`} strokeWidth={1.25} aria-hidden />
      ))}
    </span>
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

function Detail({ title, open = false, children }: { title: string; open?: boolean; children: React.ReactNode }) {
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

/** Approved reviews: the average across all of them, and the latest few in full. */
function Reviews({ product, reviews }: { product: CatalogProduct; reviews: CatalogReview[] }) {
  return (
    <section aria-labelledby="reviews" className="mx-auto max-w-[1440px] px-4 pt-16 md:px-10 md:pt-24">
      <div className="grid gap-10 md:grid-cols-[1fr_2fr] md:gap-16">
        <div>
          <p className="label text-stone">Reviews</p>
          <h2 id="reviews" className="mt-2 scroll-mt-28 font-display text-3xl font-light text-ink md:text-[2.75rem]">
            {product.rating!.toFixed(1)} out of 5
          </h2>
          <div className="mt-3 flex items-center gap-3 text-sm text-stone">
            <Stars rating={product.rating!} />
            Based on {product.reviewCount} {product.reviewCount === 1 ? "review" : "reviews"}
          </div>
        </div>
        <ul aria-label="Latest reviews" className="divide-y divide-line border-y border-line">
          {reviews.map((r) => (
            <li key={r.id} className="py-6">
              <div className="flex items-center justify-between gap-4">
                <Stars rating={r.rating} />
                <p className="text-right text-xs text-stone">
                  {r.city ? `${r.author}, ${r.city}` : r.author}
                  {r.verified && <span className="ml-2 text-ink">· Verified buyer</span>}
                </p>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-ink">{r.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** Structured data so Google can show price and stock in results. */
function ProductJsonLd({ product }: { product: CatalogProduct }) {
  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description,
    material: product.material,
    brand: { "@type": "Brand", name: "ZIVAN" },
    url: productHref(product),
    // Absolute photo URLs only (R2 in production); local development photos are relative.
    ...(product.photos?.length && photoUrl(product.photos[0].key, 1600).startsWith("http")
      ? { image: product.photos.slice(0, 4).map((ph) => photoUrl(ph.key, 1600)) }
      : {}),
    offers: {
      "@type": "Offer",
      priceCurrency: "PKR",
      price: (product.priceMinor / 100).toFixed(0),
      availability: product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
    ...(product.rating && product.reviewCount
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: product.rating, reviewCount: product.reviewCount } }
      : {}),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
