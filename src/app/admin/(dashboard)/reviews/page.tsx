import type { Metadata } from "next";
import Link from "next/link";
import { ReplyForm, ReviewFlash, ReviewPhoto, StatusButtons } from "@/components/admin/review-forms";
import { Stars } from "@/components/reviews/product-reviews";
import { publicName } from "@/lib/catalog-types";
import { orderCode } from "@/lib/pakistan";
import { listReviews, parseReviewQuery, REVIEW_QUEUES, reviewCounts, type ReviewQuery, type ReviewQueue } from "@/lib/reviews/reviews";
import { reviewStatusLabels, type ReviewStatus } from "@/lib/reviews/rules";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Reviews" };

const queueLabels: Record<ReviewQueue, string> = { waiting: "Waiting", published: "Published", hidden: "Hidden", all: "All" };
const day = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeZone: "Asia/Karachi" });

export default async function ReviewsPage({ searchParams }: PageProps<"/admin/reviews">) {
  const staff = await requireStaff("reviews.manage");
  const query = parseReviewQuery(await searchParams);
  const [counts, { rows, total, page, pages }] = await Promise.all([reviewCounts(), listReviews(query)]);
  const customers = can(staff.role, "customers.view");
  const href = (change: Partial<Record<keyof ReviewQuery, string>>) => {
    const next = { queue: query.queue === "waiting" ? "" : query.queue, rating: query.rating ? String(query.rating) : "", photos: query.photos ? "1" : "", page: "", ...change };
    const qs = new URLSearchParams(Object.entries(next).filter(([, v]) => v));
    return `/admin/reviews${qs.size ? `?${qs}` : ""}`;
  };

  return (
    <>
      <h1 className="font-display text-3xl">Reviews</h1>
      <p className="mt-3 max-w-2xl text-sm text-stone">
        Customers review pieces from their order page after delivery, so every review is from a real buyer. Nothing shows on the shop until you publish it.
        Stars appear on a piece once it has 3 published reviews.
      </p>

      <nav aria-label="Which reviews" className="mt-6 border-b border-line">
        <ul className="-mb-px flex gap-1 overflow-x-auto">
          {REVIEW_QUEUES.map((key) => (
            <li key={key}>
              <Link
                href={href({ queue: key === "waiting" ? "" : key })}
                aria-current={key === query.queue ? "page" : undefined}
                className={`flex min-h-11 items-center gap-2 whitespace-nowrap border-b-2 px-3 text-sm ${key === query.queue ? "border-gold text-ink" : "border-transparent text-stone hover:text-ink"}`}
              >
                {queueLabels[key]}
                <span className="tabular-nums text-xs">{counts[key]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <form aria-label="Filter reviews" className="mt-6 flex flex-wrap items-end gap-3">
        {query.queue !== "waiting" && <input type="hidden" name="queue" value={query.queue} />}
        <div>
          <label htmlFor="rating" className="mb-1 block text-xs text-stone">Stars</label>
          <select id="rating" name="rating" defaultValue={query.rating ?? ""} className="min-h-11 border border-line bg-paper px-3 text-base focus:border-ink focus:outline-none">
            <option value="">Any</option>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} {n === 1 ? "star" : "stars"}</option>)}
          </select>
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm text-ink">
          <input type="checkbox" name="photos" value="1" defaultChecked={query.photos} className="h-5 w-5 accent-ink" />
          With photos
        </label>
        <button type="submit" className="label inline-flex min-h-11 items-center border border-ink px-6 text-ink transition-colors duration-300 hover:bg-ink hover:text-paper">Show</button>
      </form>

      <ReviewFlash>
        <p className="mt-6 text-sm text-stone" role="status">
          {total === 0 ? (query.queue === "waiting" && !query.rating && !query.photos ? "No reviews waiting. You are all caught up." : "No reviews match.") : `${total} ${total === 1 ? "review" : "reviews"}`}
        </p>

        {rows.length > 0 && (
          <ul className="mt-3 space-y-4">
            {rows.map((r) => {
              const version = r.updatedAt.toISOString();
              const name = r.customer?.erasedAt ? "Erased customer" : (r.customer?.name ?? "No name given");
              return (
                <li key={r.id} aria-labelledby={`review-${r.id}`} className="border border-line bg-paper p-4 md:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 id={`review-${r.id}`} className="text-sm text-ink">
                        <Link href={`/admin/products/${r.product.id}`} className="underline-offset-4 hover:underline">{r.product.name}</Link>
                      </h2>
                      <p className="mt-1 text-xs text-stone">
                        {customers && r.customer && !r.customer.erasedAt ? <Link href={`/admin/customers/${r.customer.id}`} className="underline-offset-4 hover:underline">{name}</Link> : name}
                        {" "}(shown as {publicName(r.customer?.erasedAt ? null : r.customer?.name)})
                        {r.order && (
                          <>
                            {" · "}
                            <Link href={`/admin/orders/${r.order.id}`} className="underline-offset-4 hover:underline">Order {orderCode(r.order.number)}</Link>
                          </>
                        )}
                        {" · "}
                        {day.format(r.createdAt)}
                      </p>
                    </div>
                    <span className={`label border px-2 py-1 ${r.status === "PENDING" ? "border-gold text-ink" : r.status === "HIDDEN" ? "border-line text-stone" : "border-ink text-ink"}`}>
                      {reviewStatusLabels[r.status as ReviewStatus]}
                    </span>
                  </div>
                  <div className="mt-3"><Stars rating={r.rating} size="md" /></div>
                  {r.title && <p className="mt-3 text-sm font-medium text-ink">{r.title}</p>}
                  <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink">{r.body}</p>
                  {r.photoKeys.length > 0 && (
                    <ul aria-label="Photos" className="mt-4 flex flex-wrap gap-3">
                      {r.photoKeys.map((key, i) => <ReviewPhoto key={key} id={r.id} version={version} photoKey={key} index={i} />)}
                    </ul>
                  )}
                  {r.reply && (
                    <div className="mt-4 border-l border-gold pl-4">
                      <p className="label text-stone">Your reply{r.repliedAt ? `, ${day.format(r.repliedAt)}` : ""}</p>
                      <p className="mt-1 whitespace-pre-line text-sm text-ink">{r.reply}</p>
                    </div>
                  )}
                  <div className="mt-5 grid gap-4 border-t border-line pt-4 md:grid-cols-[auto_1fr] md:items-start md:gap-8">
                    <StatusButtons id={r.id} version={version} status={r.status} />
                    <ReplyForm id={r.id} version={version} reply={r.reply} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </ReviewFlash>

      {pages > 1 && (
        <nav aria-label="Pages" className="mt-6 flex items-center justify-between text-sm">
          {page > 1 ? <Link href={href({ page: String(page - 1) })} className="min-h-11 py-3 underline underline-offset-4">Previous</Link> : <span />}
          <span className="text-stone">Page {page} of {pages}</span>
          {page < pages ? <Link href={href({ page: String(page + 1) })} className="min-h-11 py-3 underline underline-offset-4">Next</Link> : <span />}
        </nav>
      )}
    </>
  );
}
