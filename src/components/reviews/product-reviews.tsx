import type { CatalogReview } from "@/lib/catalog-types";
import { photoSrcSet, photoUrl } from "@/lib/media/url";
import { ratingText } from "@/lib/reviews/rules";

const longDate = new Intl.DateTimeFormat("en-PK", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Karachi" });

/** One five-point star, 20 units wide, as path data; repeated 24 units apart for each star in a rating. */
const STAR = (x: number) => `M${x + 12} 2.5l2.8 6.1 6.6.7-4.9 4.5 1.4 6.5L${x + 12} 17l-5.9 3.3 1.4-6.5-4.9-4.5 6.6-.7z`;

/**
 * A star rating, rounded to whole stars and read out as "4.5 out of 5 stars". One small SVG with two paths (filled and empty stars):
 * a product page lists many reviews, and five separate icon SVGs each made the page far heavier.
 */
export function Stars({ rating, size = "sm" }: { rating: number; size?: "sm" | "md" }) {
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  const stars = [0, 1, 2, 3, 4].map((i) => STAR(i * 24));
  return (
    <svg
      role="img"
      aria-label={ratingText(Number(rating.toFixed(1)))}
      viewBox="0 0 120 24"
      className={size === "md" ? "h-4 w-20" : "h-3.5 w-[4.375rem]"}
      strokeWidth={1.4}
      strokeLinejoin="round"
    >
      {filled > 0 && <path d={stars.slice(0, filled).join("")} className="fill-ink stroke-ink" />}
      {filled < 5 && <path d={stars.slice(filled).join("")} className="fill-none stroke-line" />}
    </svg>
  );
}

/**
 * Published reviews on a product page: the average, how many of each star, customers' photos, and the
 * reviews themselves (the first few shown, the rest behind "More reviews", which needs no script).
 */
export function ProductReviews({ rating, count, stars, reviews, shown }: { rating: number; count: number; stars: number[]; reviews: CatalogReview[]; shown: number }) {
  const photos = reviews.flatMap((r) => r.photos.map((key) => ({ key, author: r.author })));
  const first = reviews.slice(0, shown);
  const rest = reviews.slice(shown);
  return (
    <section aria-labelledby="reviews" className="mx-auto max-w-[1440px] px-4 pt-16 md:px-10 md:pt-24">
      <div className="grid gap-10 md:grid-cols-[1fr_2fr] md:gap-16">
        <div>
          <p className="label text-stone">Reviews</p>
          <h2 id="reviews" className="mt-2 scroll-mt-28 font-display text-3xl font-light text-ink md:text-[2.75rem]">
            {rating.toFixed(1)} out of 5
          </h2>
          <div className="mt-3 flex items-center gap-3 text-sm text-stone">
            <Stars rating={rating} />
            Based on {count} {count === 1 ? "review" : "reviews"}
          </div>
          <dl aria-label="Reviews by star rating" className="mt-6 space-y-2 text-xs text-stone">
            {[5, 4, 3, 2, 1].map((n) => {
              const c = stars[n - 1] ?? 0;
              const pct = count ? Math.round((c / count) * 100) : 0;
              return (
                <div key={n} className="grid grid-cols-[3.5rem_1fr_2rem] items-center gap-3">
                  <dt>{n} {n === 1 ? "star" : "stars"}</dt>
                  <dd className="h-1 bg-line" aria-hidden>
                    <span className="block h-1 bg-ink" style={{ width: `${pct}%` }} />
                  </dd>
                  <dd className="text-right tabular-nums">
                    {c}
                    <span className="sr-only"> {c === 1 ? "review" : "reviews"}</span>
                  </dd>
                </div>
              );
            })}
          </dl>
          {photos.length > 0 && (
            <div className="mt-8">
              <p className="label text-stone">Customer photos</p>
              <ul className="mt-3 grid grid-cols-4 gap-2">
                {photos.slice(0, 8).map((p, i) => (
                  <li key={p.key}>
                    <a href={photoUrl(p.key, 1600)} target="_blank" rel="noopener" className="block aspect-square overflow-hidden bg-ivory">
                      {/* eslint-disable-next-line @next/next/no-img-element -- photos are pre-sized WebP from R2 */}
                      <img src={photoUrl(p.key, 480)} alt={`Customer photo ${i + 1}, from ${p.author}'s review (opens full size)`} loading="lazy" decoding="async" width={480} height={480} className="h-full w-full object-cover" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div>
          <ul aria-label="Latest reviews" className="divide-y divide-line border-y border-line">
            {first.map((r) => (
              <ReviewItem key={r.id} review={r} />
            ))}
          </ul>
          {rest.length > 0 && (
            <details className="group">
              <summary className="label mt-6 inline-flex min-h-12 cursor-pointer list-none items-center justify-center border border-ink px-8 text-ink transition-colors duration-300 hover:bg-ink hover:text-paper group-open:hidden [&::-webkit-details-marker]:hidden">
                More reviews ({rest.length})
              </summary>
              <ul aria-label="More reviews" className="divide-y divide-line border-b border-line">
                {rest.map((r) => (
                  <ReviewItem key={r.id} review={r} />
                ))}
              </ul>
              {count > reviews.length && (
                <p className="mt-4 text-xs text-stone">
                  Showing the {reviews.length} newest of {count} reviews. Every review counts towards the rating above.
                </p>
              )}
            </details>
          )}
        </div>
      </div>
    </section>
  );
}

function ReviewItem({ review: r }: { review: CatalogReview }) {
  return (
    <li className="py-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <Stars rating={r.rating} />
        <p className="text-xs text-stone">
          {r.city ? `${r.author}, ${r.city}` : r.author}
          {r.verified && <span className="ml-2 text-ink">· Verified buyer</span>}
        </p>
      </div>
      {r.title && <h3 className="mt-3 text-sm font-medium text-ink">{r.title}</h3>}
      <p className={`${r.title ? "mt-1" : "mt-3"} whitespace-pre-line text-sm leading-relaxed text-ink`}>{r.body}</p>
      {r.photos.length > 0 && (
        <ul aria-label="Photos with this review" className="mt-4 flex gap-2">
          {r.photos.map((key, i) => (
            <li key={key}>
              <a href={photoUrl(key, 1600)} target="_blank" rel="noopener" className="block h-20 w-20 overflow-hidden bg-ivory">
                {/* eslint-disable-next-line @next/next/no-img-element -- photos are pre-sized WebP from R2 */}
                <img src={photoUrl(key, 480)} srcSet={photoSrcSet(key)} sizes="80px" alt={`Photo ${i + 1} from ${r.author}'s review (opens full size)`} loading="lazy" decoding="async" width={80} height={80} className="h-full w-full object-cover" />
              </a>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-stone">
        <time dateTime={r.date}>{longDate.format(new Date(r.date))}</time>
      </p>
      {r.reply && (
        <div className="mt-4 border-l border-gold pl-4">
          <p className="label text-stone">Reply from the shop</p>
          <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink">{r.reply}</p>
        </div>
      )}
    </li>
  );
}
