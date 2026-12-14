import { ImageOff } from "lucide-react";
import { photoUrl } from "@/lib/media/url";

/** A small square of a piece's first photo, or an empty frame. */
export function PhotoThumb({ photo, size = 56 }: { photo?: { key: string; alt: string } | null; size?: number }) {
  if (!photo) {
    return (
      <span className="flex aspect-square items-center justify-center bg-ivory text-stone" style={{ width: size }}>
        <ImageOff className="h-4 w-4" aria-label="No photo yet" strokeWidth={1.5} />
      </span>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element -- already resized WebP; Vercel image optimisation is not used for product photos
  return <img src={photoUrl(photo.key, 480)} alt={photo.alt} width={size} height={size} loading="lazy" className="aspect-square object-cover" style={{ width: size }} />;
}
