"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { Checkbox, Notice, TextField, buttonClass } from "./form";

type Step = "password" | "code" | "backup";

function messageFor(error: { status?: number; code?: string } | null | undefined) {
  if (!error) return "Something went wrong. Please try again.";
  if (error.status === 429) return "Too many attempts. Wait a minute, then try again.";
  if (error.code === "ACCOUNT_LOCKED" || error.code?.includes("LOCK")) return "Too many wrong codes. Wait a few minutes, then try again.";
  return null;
}

/** Password first; then the 6-digit code from the authenticator app, or a backup code. */
export function SignInForm() {
  const [step, setStep] = useState<Step>("password");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const done = () => {
    router.replace("/admin");
    router.refresh();
  };

  function onPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    run(async () => {
      const { data, error } = await authClient.signIn.email({
        email: String(form.get("email") ?? "").trim(),
        password: String(form.get("password") ?? ""),
      });
      if (error) return setError(messageFor(error) ?? "That email and password do not match an active staff account.");
      if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) return setStep("code");
      done(); // 2FA not set up yet: the dashboard sends them to set it up
    });
  }

  function onCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const code = String(form.get("code") ?? "").replace(/[\s-]/g, "");
    run(async () => {
      const { error } =
        step === "code"
          ? await authClient.twoFactor.verifyTotp({ code, trustDevice: form.get("trust") === "on" })
          : await authClient.twoFactor.verifyBackupCode({ code, trustDevice: form.get("trust") === "on" });
      if (error) {
        if (error.status === 401 && /expired|invalid two factor cookie/i.test(error.message ?? "")) {
          setStep("password");
          return setError("That took too long. Please sign in again.");
        }
        return setError(messageFor(error) ?? (step === "code" ? "That code is not right. Codes change every 30 seconds." : "That backup code is not right, or it was already used."));
      }
      done();
    });
  }

  if (step === "password") {
    return (
      <form onSubmit={onPassword} className="space-y-5" aria-describedby={error ? "sign-in-error" : undefined}>
        {error && <Notice tone="error" id="sign-in-error">{error}</Notice>}
        <TextField label="Email" name="email" type="email" autoComplete="username" required autoFocus />
        <TextField label="Password" name="password" type="password" autoComplete="current-password" required />
        <button type="submit" disabled={busy} className={buttonClass("solid", "w-full")}>{busy ? "Checking…" : "Continue"}</button>
      </form>
    );
  }

  return (
    <form key={step} onSubmit={onCode} className="space-y-5" aria-describedby={error ? "sign-in-error" : undefined}>
      {error && <Notice tone="error" id="sign-in-error">{error}</Notice>}
      {step === "code" ? (
        <TextField
          label="Code from your authenticator app"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]{6,7}"
          maxLength={7}
          required
          autoFocus
        />
      ) : (
        <TextField label="Backup code" name="code" autoComplete="off" spellCheck={false} required autoFocus hint="Each backup code works once." />
      )}
      <Checkbox name="trust" label="Trust this device for 30 days" hint="Only on a phone or computer that is yours." />
      <button type="submit" disabled={busy} className={buttonClass("solid", "w-full")}>{busy ? "Checking…" : "Sign in"}</button>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setStep(step === "code" ? "backup" : "code");
        }}
        className="block w-full py-2 text-center text-sm text-stone underline underline-offset-4 hover:text-ink"
      >
        {step === "code" ? "Use a backup code instead" : "Use the authenticator app instead"}
      </button>
    </form>
  );
}
