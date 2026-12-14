import Link from "next/link";
import { Heart } from "lucide-react";
import { JewelPlaceholder } from "@/components/ui/jewel-placeholder";
import { ProductPhoto } from "./photo";
import { formatPKR } from "@/lib/money";
import { lines, productHref, type CatalogProduct } from "@/lib/catalog-types";

/** Packshot by default, worn shot on hover. Name, material line, price, badge, wishlist. */
export function ProductCard({ product }: { product: CatalogProduct }) {
  const soldOut = product.stock === 0;
  const [first, ...rest] = product.photos ?? [];
  const hover = first ? rest.find((p) => p.worn !== first.worn) ?? rest[0] : undefined;
  const sizes = "(min-width: 1024px) 25vw, (min-width: 768px) 33vw, 50vw";
  const badge = soldOut ? "Sold out" : product.badge;
  return (
    <article className="group relative">
      <Link href={productHref(product)} className="block">
        <div className="relative aspect-[4/5] overflow-hidden">
          {first ? (
            <>
              <ProductPhoto photo={first} sizes={sizes} className={`absolute inset-0 h-full w-full ${hover ? "transition-opacity duration-500 group-hover:opacity-0" : ""}`} />
              {hover && <ProductPhoto photo={hover} sizes={sizes} alt="" className="absolute inset-0 h-full w-full opacity-0 transition-opacity duration-500 group-hover:opacity-100" />}
            </>
          ) : (
            <>
              <JewelPlaceholder shape={product.shape} line={product.line} label={`${product.name}, product photo`} className="absolute inset-0 transition-opacity duration-500 group-hover:opacity-0" />
              <JewelPlaceholder shape={product.shape} line={product.line} worn label={`${product.name}, worn`} className="absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
            </>
          )}
          {badge && (
            <span className={`label absolute left-2 top-2 px-2 py-1 text-[0.6rem] md:left-3 md:top-3 ${soldOut ? "bg-ink text-paper" : "bg-paper text-ink"}`}>{badge}</span>
          )}
        </div>
        <div className="mt-3 space-y-1">
          <p className="label text-[0.6rem] text-stone">{lines[product.line].short}</p>
          <h3 className="font-display text-lg leading-snug text-ink">{product.name}</h3>
          <p className="text-xs text-stone">{product.material}</p>
          <p className="pt-1 text-sm text-ink">
            {product.compareAtMinor && <span className="sr-only">Sale price </span>}
            {formatPKR(product.priceMinor)}
            {product.compareAtMinor && (
              <>
                <span className="sr-only">, was </span>
                <span className="ml-2 text-stone line-through">{formatPKR(product.compareAtMinor)}</span>
              </>
            )}
          </p>
        </div>
      </Link>
      <button
        type="button"
        aria-label={`Add ${product.name} to wishlist`}
        className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center text-ink transition-colors hover:text-stone"
      >
        <Heart className="h-[18px] w-[18px]" strokeWidth={1.25} aria-hidden />
      </button>
    </article>
  );
}
