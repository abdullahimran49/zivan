import Link from "next/link";
import { Heart } from "lucide-react";
import { JewelPlaceholder } from "@/components/ui/jewel-placeholder";
import { formatPKR } from "@/lib/money";
import type { SampleProduct } from "@/lib/catalog-sample";

/** Packshot by default, worn shot on hover. Name, material line, price, badge, wishlist. */
export function ProductCard({ product }: { product: SampleProduct }) {
  const href = `/${product.line}/${product.category}/${product.slug}`;
  return (
    <article className="group relative">
      <Link href={href} className="block">
        <div className="relative aspect-[4/5] overflow-hidden">
          <JewelPlaceholder shape={product.shape} line={product.line} label={`${product.name}, product photo`} className="absolute inset-0 transition-opacity duration-500 group-hover:opacity-0" />
          <JewelPlaceholder shape={product.shape} line={product.line} worn label={`${product.name}, worn`} className="absolute inset-0 opacity-0 transition-opacity duration-500 group-hover:opacity-100" />
          {product.badge && (
            <span className="label absolute left-3 top-3 bg-paper px-2 py-1 text-[0.6rem] text-ink">{product.badge}</span>
          )}
        </div>
        <div className="mt-3 space-y-1 pr-8">
          <p className="label text-[0.6rem] text-stone">{product.line === "silver" ? "Silver" : "Fashion"}</p>
          <h3 className="font-display text-lg leading-snug text-ink">{product.name}</h3>
          <p className="text-xs text-stone">{product.material}</p>
          <p className="pt-1 text-sm text-ink">
            {formatPKR(product.priceMinor)}
            {product.compareAtMinor && (
              <span className="ml-2 text-stone line-through">{formatPKR(product.compareAtMinor)}</span>
            )}
          </p>
        </div>
      </Link>
      <button
        type="button"
        aria-label={`Add ${product.name} to wishlist`}
        className="absolute bottom-[4.5rem] right-0 flex h-10 w-10 items-center justify-center text-ink transition-colors hover:text-gold"
      >
        <Heart className="h-[18px] w-[18px]" strokeWidth={1.25} />
      </button>
    </article>
  );
}
