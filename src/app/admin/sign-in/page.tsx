import type { Metadata } from "next";
import { Wordmark } from "@/components/brand/logo";
import { SignInForm } from "@/components/admin/sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="flex flex-1 items-start justify-center px-5 py-16 sm:items-center">
      <div className="w-full max-w-sm">
        <Wordmark className="mx-auto w-32" priority />
        <h1 className="mt-8 text-center font-display text-3xl">Staff sign in</h1>
        <div className="mt-8 border border-line bg-paper p-6 sm:p-8">
          <SignInForm />
        </div>
        <p className="mt-6 text-center text-xs text-stone">Forgotten your password or lost your phone? Ask the store owner to reset your account.</p>
      </div>
    </main>
  );
}
