import type { Metadata } from "next";
import { atLeastOne, PLACEHOLDER_SLUG } from "@/lib/static-params";
import { notFound, permanentRedirect } from "next/navigation";
import { ProductView } from "@/components/analytics/page-views";
import { ProductDetail } from "@/components/product/product-detail";
import { getBoughtTogether, getCategory, getCompleteLook, getProduct, getProductBySlug, getProductParams, getRelated, getReviews, getStoreRating } from "@/lib/catalog";
import { withoutRepeats } from "@/lib/bought-together";
import { productHref, type CatalogProduct } from "@/lib/catalog-types";
import { contactFrom, pieceWhatsapp } from "@/lib/contact";
import { photoUrl } from "@/lib/media/url";
import { formatPKR } from "@/lib/money";
import { absoluteUrl } from "@/lib/seo";
import { getStoreSettings } from "@/lib/settings";
import { shopperDelivery } from "@/lib/store-settings";

export async function generateStaticParams() {
  return atLeastOne(await getProductParams(), { line: "silver", category: PLACEHOLDER_SLUG, slug: PLACEHOLDER_SLUG });
}

export async function generateMetadata({ params }: PageProps<"/[line]/[category]/[slug]">): Promise<Metadata> {
  const { line, category, slug } = await params;
  const p = await getProduct(line, category, slug);
  if (!p) return {};
  return {
    // The editor's search title and description when staff set them.
    title: p.seoTitle ?? p.name,
    description: p.seoDescription ?? `${p.description} ${p.material}. ${p.priceFrom ? "From " : ""}${formatPKR(p.priceMinor)}, cash on delivery across Pakistan.`,
    alternates: { canonical: productHref(p) },
    ...(p.photos?.length ? { openGraph: { images: p.photos.slice(0, 2).map((ph) => ({ url: photoUrl(ph.key, 1600), alt: ph.alt })) } } : {}),
  };
}

/**
 * Instant-navigation validation is off for this page on purpose: params are awaited outside any
 * Suspense so the whole page is in the static HTML (Lighthouse speed gate). Wrapping it would stream
 * the page and hold the content back on phones. Nothing else changes: it is still prerendered and prefetched.
 */
export const instant = false;

/**
 * Params are awaited here, outside any Suspense: generateStaticParams lists every live piece, so the
 * whole page is in the static HTML. A streamed boundary held the name and photos back until a script
 * revealed them, which made pieces slow to show on phones.
 */
export default async function ProductPage({ params }: PageProps<"/[line]/[category]/[slug]">) {
  const { line, category, slug } = await params;
  const product = await getProduct(line, category, slug);
  if (!product) {
    // A piece moved to another line or category: old links lead to where it is now.
    const moved = await getProductBySlug(slug);
    if (moved) permanentRedirect(productHref(moved));
    notFound();
  }

  const [cat, together, fullLook, moreRelated, reviews, settings, storeRating] = await Promise.all([
    getCategory(product.line, product.category),
    getBoughtTogether(product.id),
    getCompleteLook({ slug: product.slug, line: product.line }),
    getRelated({ slug: product.slug, line: product.line, category: product.category }, 8),
    product.reviewCount ? getReviews(product.id) : Promise.resolve(null),
    getStoreSettings(),
    // Only needed when the piece has no stars of its own yet.
    product.rating ? Promise.resolve(null) : getStoreRating(),
  ]);
  const delivery = shopperDelivery(settings.delivery);
  const shopWhatsapp = contactFrom(settings.shop).whatsapp;
  const whatsapp = shopWhatsapp ? pieceWhatsapp(shopWhatsapp.e164, product.name, absoluteUrl(productHref(product))) : null;
  // No piece is suggested twice: "Complete the look" leaves out what shoppers already buy with it, and
  // "You may also like" leaves out both (a look of one piece is not shown).
  const { look, related } = withoutRepeats(together, fullLook, moreRelated);
  if (!cat) notFound();

  return (
    <>
      <ProductJsonLd product={product} />
      <ProductView productId={product.id} />
      <ProductDetail product={product} category={cat} together={together} look={look} related={related} reviews={reviews} storeRating={storeRating} delivery={delivery} whatsapp={whatsapp} />
    </>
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
    url: absoluteUrl(productHref(product)),
    // Absolute photo URLs only (R2 in production); local development photos are relative.
    ...(product.photos?.length && photoUrl(product.photos[0].key, 1600).startsWith("http")
      ? { image: product.photos.slice(0, 4).map((ph) => photoUrl(ph.key, 1600)) }
      : {}),
    offers: {
      priceCurrency: "PKR",
      ...(product.priceFrom && product.sizes
        ? {
            "@type": "AggregateOffer",
            lowPrice: (product.priceMinor / 100).toFixed(0),
            highPrice: (Math.max(...product.sizes.map((s) => s.priceMinor)) / 100).toFixed(0),
            offerCount: product.sizes.length,
          }
        : { "@type": "Offer", price: (product.priceMinor / 100).toFixed(0) }),
      availability: product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
    },
    ...(product.rating && product.reviewCount
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: product.rating, reviewCount: product.reviewCount } }
      : {}),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
