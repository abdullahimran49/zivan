import { photoSrcSet, photoUrl } from "@/lib/media/url";
import type { CatalogPhoto } from "@/lib/catalog-types";

/**
 * A product photo from R2: already WebP at 480/960/1600 px, so the browser picks a width from
 * srcSet and Vercel's image optimisation is not involved.
 */
export function ProductPhoto({ photo, sizes, className = "", priority = false, alt }: { photo: CatalogPhoto; sizes: string; className?: string; priority?: boolean; alt?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP from R2 (see CLAUDE.md)
    <img
      src={photoUrl(photo.key, 960)}
      srcSet={photoSrcSet(photo.key)}
      sizes={sizes}
      alt={alt ?? photo.alt}
      width={photo.width}
      height={photo.height}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      className={`object-cover ${className}`}
    />
  );
}
