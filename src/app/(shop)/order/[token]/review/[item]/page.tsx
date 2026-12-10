import type { Metadata } from "next";
import Link from "next/link";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ReviewForm } from "@/components/reviews/review-form";
import { ButtonLink } from "@/components/ui/button-link";
import { verifyOrderToken } from "@/lib/orders";
import { reviewTarget } from "@/lib/reviews/reviews";
import { REVIEW_RULES } from "@/lib/reviews/rules";

/** Private: only someone holding the signed order link can review. Never indexed. */
export const metadata: Metadata = {
  title: "Review your piece",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function ReviewPage({ params }: PageProps<"/order/[token]/review/[item]">) {
  return (
    <div className="mx-auto max-w-2xl px-4 pb-20 pt-10 md:px-10 md:pb-28 md:pt-16">
      <Suspense fallback={<p className="py-16 text-center text-sm text-stone">Loading…</p>}>
        <Review params={params} />
      </Suspense>
    </div>
  );
}

async function Review({ params }: Pick<PageProps<"/order/[token]/review/[item]">, "params">) {
  const { token, item: itemId } = await params;
  let decoded = "";
  try {
    decoded = decodeURIComponent(token);
  } catch {
    notFound();
  }
  const orderId = verifyOrderToken(decoded);
  if (!orderId || !/^[a-z0-9]{10,40}$/.test(itemId)) notFound();
  await io(); // the review window is read against the time of this request
  const target = await reviewTarget(orderId, itemId);
  if (!target) notFound();
  const { item } = target;
  const back = `/order/${encodeURIComponent(decoded)}`;

  const blocked = item.review
    ? "You have already reviewed this piece. Thank you!"
    : !target.window.open
      ? `Reviews close ${REVIEW_RULES.windowDays} days after delivery.`
      : !item.canReview
        ? "This piece is no longer in the shop, so it cannot be reviewed."
        : null;

  return (
    <>
      <p className="label text-stone">
        <Link href={back} className="underline-offset-4 hover:underline">Back to your order</Link>
      </p>
      <h1 className="mt-3 font-display text-4xl font-light text-ink md:text-5xl">Review your piece</h1>
      <p className="mt-3 text-sm text-ink">
        {item.name}
        {item.variantLabel && <span className="text-stone"> · {item.variantLabel}</span>}
      </p>
      {blocked ? (
        <>
          <p className="mt-6 text-sm leading-relaxed text-stone">{blocked}</p>
          <ButtonLink href={back} className="mt-8">Back to your order</ButtonLink>
        </>
      ) : (
        <ReviewForm token={decoded} itemId={item.id} />
      )}
    </>
  );
}
