import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyButton } from "@/components/account/verify-button";
import { safeNext } from "@/lib/account/rules";

/** The emailed link lands here. The token is used only when the button is pressed. */
export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function VerifyPage({ searchParams }: PageProps<"/account/verify">) {
  return (
    <div className="mx-auto max-w-md px-4 pb-20 pt-10 md:pb-28 md:pt-16">
      <h1 className="font-display text-4xl font-light text-ink md:text-5xl">Sign in to ZIVAN</h1>
      <Suspense fallback={<div className="mt-8 h-24" />}>
        <Verify searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Verify({ searchParams }: Pick<PageProps<"/account/verify">, "searchParams">) {
  const query = await searchParams;
  const token = typeof query.token === "string" ? query.token.slice(0, 100) : "";
  return <VerifyButton token={token} next={safeNext(query.next)} />;
}
