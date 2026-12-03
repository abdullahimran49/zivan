import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Wordmark } from "@/components/brand/logo";
import { SecurityPanel } from "@/components/admin/security-panel";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Sign-in security" };

/** The only staff page open before 2FA is set up: everyone lands here until it is. */
export default function SecurityPage() {
  return (
    <>
      <header className="border-b border-line bg-paper">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <Link href="/admin" aria-label="Staff dashboard">
            <Wordmark className="w-24" />
          </Link>
          <span className="label text-stone">Staff</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
        <h1 className="font-display text-3xl">Sign-in security</h1>
        <Suspense fallback={<p className="mt-8 text-sm text-stone">Loading…</p>}>
          <Security />
        </Suspense>
      </main>
    </>
  );
}

async function Security() {
  const staff = await requireStaff(undefined, { allowWithout2FA: true });
  return <SecurityPanel name={staff.name} email={staff.email} twoFactorEnabled={staff.twoFactorEnabled} />;
}
