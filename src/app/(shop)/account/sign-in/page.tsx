import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { SignInForm } from "@/components/account/sign-in-form";
import { safeNext } from "@/lib/account/rules";
import { getAccount } from "@/lib/account/session";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

export default function SignInPage({ searchParams }: PageProps<"/account/sign-in">) {
  return (
    <div className="mx-auto max-w-md px-4 pb-20 pt-10 md:pb-28 md:pt-16">
      <h1 className="font-display text-4xl font-light text-ink md:text-5xl">Sign in</h1>
      <p className="mt-3 text-sm leading-relaxed text-stone">
        See your orders, keep your addresses for checkout, and have your wishlist on every device. You never need an account to order.
      </p>
      <Suspense fallback={<div className="mt-8 h-40" />}>
        <Form searchParams={searchParams} />
      </Suspense>
      <p className="mt-10 border-t border-line pt-6 text-sm text-stone">
        Ordered without signing in? <Link href="/track" className="text-ink underline underline-offset-4">Track your order</Link> with its number and your mobile.
      </p>
    </div>
  );
}

async function Form({ searchParams }: Pick<PageProps<"/account/sign-in">, "searchParams">) {
  const next = safeNext((await searchParams).next);
  if (await getAccount()) redirect(next);
  return <SignInForm next={next} />;
}
