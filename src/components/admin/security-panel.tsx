"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { authClient } from "@/lib/auth-client";
import { Notice, TextField, buttonClass } from "./form";

const MIN_PASSWORD = 12;

/** Turns on 2FA (required for every staff member), changes the password, and signs out. */
export function SecurityPanel({ name, email, twoFactorEnabled }: { name: string; email: string; twoFactorEnabled: boolean }) {
  return (
    <div className="mt-8 space-y-8">
      <p className="text-sm text-stone">
        Signed in as {name} ({email}).
      </p>
      {twoFactorEnabled ? (
        <>
          <section aria-labelledby="tfa-on" className="border border-line bg-paper p-6">
            <h2 id="tfa-on" className="font-display text-2xl">Two-step sign-in is on</h2>
            <p className="mt-2 text-sm text-stone">Each sign-in asks for a code from your authenticator app.</p>
            <Link href="/admin" className={buttonClass("solid", "mt-5")}>Go to the dashboard</Link>
          </section>
          <BackupCodes />
          <ChangePassword />
        </>
      ) : (
        <EnableTwoFactor />
      )}
      <SignOut />
    </div>
  );
}

function useAsync() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
  return { busy, error, setError, run };
}

function secretFrom(uri: string) {
  try {
    return new URL(uri).searchParams.get("secret") ?? "";
  } catch {
    return "";
  }
}

function EnableTwoFactor() {
  const router = useRouter();
  const { busy, error, setError, run } = useAsync();
  const [setup, setSetup] = useState<{ uri: string; backupCodes: string[] } | null>(null);
  const [qr, setQr] = useState<string>("");

  useEffect(() => {
    if (!setup) return;
    let live = true;
    QRCode.toString(setup.uri, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then((svg) => live && setQr(svg));
    return () => {
      live = false;
    };
  }, [setup]);

  function start(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password") ?? "");
    run(async () => {
      const { data, error } = await authClient.twoFactor.enable({ password, method: "totp" });
      if (error || !data || data.method !== "totp") return setError(error?.status === 429 ? "Too many attempts. Wait a minute." : "That password is not right.");
      setSetup({ uri: data.totpURI, backupCodes: data.backupCodes });
    });
  }

  function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") ?? "").replace(/\s/g, "");
    run(async () => {
      const { error } = await authClient.twoFactor.verifyTotp({ code });
      if (error) return setError("That code is not right. Check the time on your phone is set automatically, then try the newest code.");
      router.replace("/admin");
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="tfa-setup" className="border border-line bg-paper p-6">
      <h2 id="tfa-setup" className="font-display text-2xl">Set up two-step sign-in</h2>
      <p className="mt-2 text-sm text-stone">
        Required for every staff account. You need an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator.
      </p>
      {error && <div className="mt-5"><Notice tone="error">{error}</Notice></div>}
      {!setup ? (
        <form onSubmit={start} className="mt-6 max-w-sm space-y-5">
          <TextField label="Your password" name="password" type="password" autoComplete="current-password" required />
          <button type="submit" disabled={busy} className={buttonClass("solid")}>{busy ? "Checking…" : "Start setup"}</button>
        </form>
      ) : (
        <div className="mt-6 grid gap-8 md:grid-cols-2">
          <div>
            <h3 className="text-sm font-medium">1. Scan this with the app</h3>
            {qr ? (
              <div role="img" aria-label="QR code for your authenticator app" className="mt-3 w-48 border border-line bg-paper p-2 [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: qr }} />
            ) : (
              <div className="mt-3 h-48 w-48 border border-line bg-ivory" aria-hidden />
            )}
            <p className="mt-3 text-xs text-stone">Cannot scan? Enter this key in the app:</p>
            <p className="mt-1 font-mono text-sm tracking-wide" aria-label="Setup key">{secretFrom(setup.uri).replace(/(.{4})/g, "$1 ").trim()}</p>
          </div>
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-medium">2. Save these backup codes</h3>
              <p className="mt-1 text-xs text-stone">Each one signs you in once if you lose your phone. Keep them somewhere safe, not on the phone.</p>
              <CodeList codes={setup.backupCodes} />
            </div>
            <form onSubmit={confirm} className="space-y-5">
              <h3 className="text-sm font-medium">3. Enter the code the app shows</h3>
              <TextField label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required />
              <button type="submit" disabled={busy} className={buttonClass("solid")}>{busy ? "Checking…" : "Turn on"}</button>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

function CodeList({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  return (
    <>
      <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 font-mono text-sm" aria-label="Backup codes">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => navigator.clipboard?.writeText(codes.join("\n")).then(() => setCopied(true), () => setCopied(false))}
        className="mt-3 text-sm text-stone underline underline-offset-4 hover:text-ink"
      >
        Copy the codes
      </button>
      <span role="status" className="ml-3 text-sm text-stone">{copied ? "Copied" : ""}</span>
    </>
  );
}

function BackupCodes() {
  const { busy, error, setError, run } = useAsync();
  const [codes, setCodes] = useState<string[] | null>(null);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const password = String(new FormData(form).get("password") ?? "");
    run(async () => {
      const { data, error } = await authClient.twoFactor.generateBackupCodes({ password });
      if (error || !data) return setError("That password is not right.");
      form.reset();
      setCodes(data.backupCodes);
    });
  }
  return (
    <section aria-labelledby="backup" className="border border-line bg-paper p-6">
      <h2 id="backup" className="font-display text-2xl">New backup codes</h2>
      <p className="mt-2 text-sm text-stone">Makes a fresh set and cancels the old ones.</p>
      {error && <div className="mt-5"><Notice tone="error">{error}</Notice></div>}
      {codes ? (
        <CodeList codes={codes} />
      ) : (
        <form onSubmit={submit} className="mt-5 max-w-sm space-y-5">
          <TextField label="Your password" name="password" type="password" autoComplete="current-password" required />
          <button type="submit" disabled={busy} className={buttonClass("outline")}>{busy ? "Making…" : "Make new codes"}</button>
        </form>
      )}
    </section>
  );
}

function ChangePassword() {
  const { busy, error, setError, run } = useAsync();
  const [done, setDone] = useState(false);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get("current") ?? "");
    const newPassword = String(data.get("next") ?? "");
    if (newPassword.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    if (newPassword !== data.get("confirm")) return setError("The two new passwords do not match.");
    run(async () => {
      const { error } = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
      if (error) return setError(error.status === 429 ? "Too many attempts. Wait a minute." : "Your current password is not right.");
      form.reset();
      setDone(true);
    });
  }
  return (
    <section aria-labelledby="password" className="border border-line bg-paper p-6">
      <h2 id="password" className="font-display text-2xl">Change password</h2>
      <p className="mt-2 text-sm text-stone">Signs you out on every other device.</p>
      <form onSubmit={submit} className="mt-5 max-w-sm space-y-5" onChange={() => done && setDone(false)}>
        {error && <Notice tone="error">{error}</Notice>}
        {done && <Notice tone="success">Password changed.</Notice>}
        <TextField label="Current password" name="current" type="password" autoComplete="current-password" required />
        <TextField label="New password" name="next" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} required hint={`At least ${MIN_PASSWORD} characters. A short sentence is easy to remember.`} />
        <TextField label="New password again" name="confirm" type="password" autoComplete="new-password" required />
        <button type="submit" disabled={busy} className={buttonClass("outline")}>{busy ? "Saving…" : "Change password"}</button>
      </form>
    </section>
  );
}

export function SignOut({ className = "" }: { className?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await authClient.signOut().catch(() => undefined);
        router.replace("/admin/sign-in");
        router.refresh();
      }}
      className={`text-sm text-stone underline underline-offset-4 hover:text-ink ${className}`}
    >
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}
