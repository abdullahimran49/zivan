"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { deleteAccountAction, saveAddressAction, saveDetailsAction, type AddressState, type DetailsState } from "@/app/(shop)/account/actions";
import { CityCombobox } from "@/components/ui/city-combobox";
import { formatPkMobile } from "@/lib/pakistan";

const inputClass = (error?: string) => `min-h-12 w-full border bg-paper px-4 text-base text-ink placeholder:text-stone focus:border-ink focus:outline-none ${error ? "border-alert" : "border-line"}`;
const solid = "label inline-flex min-h-12 items-center justify-center bg-ink px-8 text-paper transition-colors hover:bg-ink-soft disabled:cursor-not-allowed disabled:bg-mist disabled:text-stone";

function Field({ label, name, error, ...input }: { label: string; name: string; error?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm text-ink">{label}</label>
      <input id={id} name={name} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} className={inputClass(error)} {...input} />
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm text-alert">{error}</p>}
    </div>
  );
}

/** "City or town" with the list of Pakistani cities under it (any other town can be typed). */
function CityField({ defaultValue, error }: { defaultValue?: string; error?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm text-ink">City or town</label>
      <CityCombobox
        id={id}
        name="city"
        autoComplete="address-level2"
        maxLength={60}
        defaultValue={defaultValue}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={inputClass(error)}
      />
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm text-alert">{error}</p>}
    </div>
  );
}

/**
 * Submits with onSubmit + a transition (not a form action), so a refused save keeps what was typed.
 * Refreshes the page's server data once saved.
 */
function useSubmit<T extends { done?: boolean }>(work: (form: FormData) => Promise<T>, onDone?: (form: HTMLFormElement) => void) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<T | null>(null);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    startTransition(async () => {
      const result = await work(data);
      setState(result);
      if (result.done) {
        router.refresh();
        onDone?.(form);
      }
    });
  };
  return { pending, state, onSubmit };
}

type Address = { id: string; name: string; phone: string; line1: string; area: string | null; city: string; isDefault: boolean };

export function AddressForm({ address }: { address?: Address }) {
  // A new address clears once saved (it now shows in the list above), so it is not added twice.
  const { pending, state, onSubmit } = useSubmit<AddressState>(saveAddressAction, address ? undefined : (form) => form.reset());
  const e = state?.errors ?? {};
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {state?.error && <p role="alert" className="border border-alert px-4 py-3 text-sm text-alert">{state.error}</p>}
      {state?.done && !address && <p role="status" className="border border-line bg-ivory px-4 py-3 text-sm text-ink">Address saved.</p>}
      {address && <input type="hidden" name="id" value={address.id} />}
      <Field label="Full name" name="name" autoComplete="name" maxLength={80} defaultValue={address?.name} error={e.name} />
      <Field label="Mobile number" name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="0300 1234567" defaultValue={address?.phone ? formatPkMobile(address.phone) : undefined} error={e.phone} />
      <Field label="House number and street" name="line1" autoComplete="address-line1" maxLength={160} defaultValue={address?.line1} error={e.line1} />
      <Field label="Area or sector (optional)" name="area" autoComplete="address-line2" maxLength={80} defaultValue={address?.area ?? undefined} />
      <CityField defaultValue={address?.city} error={e.city} />
      {!address?.isDefault && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
          <input type="checkbox" name="isDefault" className="h-5 w-5 accent-ink" />
          Use for checkout
        </label>
      )}
      <button type="submit" disabled={pending} className={solid}>{pending ? "Saving…" : address ? "Save changes" : "Save address"}</button>
    </form>
  );
}

export function DetailsForm({ name, phone }: { name: string | null; phone: string | null }) {
  const { pending, state, onSubmit } = useSubmit<DetailsState>(saveDetailsAction);
  const e = state?.errors ?? {};
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {state?.done && <p role="status" className="border border-line bg-ivory px-4 py-3 text-sm text-ink">Saved.</p>}
      <Field label="Your name (optional)" name="name" autoComplete="name" maxLength={80} defaultValue={name ?? ""} error={e.name} />
      <Field label="Mobile number (optional)" name="phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="0300 1234567" defaultValue={phone ? formatPkMobile(phone) : ""} error={e.phone} />
      <button type="submit" disabled={pending} className={solid}>{pending ? "Saving…" : "Save"}</button>
    </form>
  );
}

export function DeleteAccountForm() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(async () => setError((await deleteAccountAction(data))?.error));
      }}
    >
      {error && <p role="alert" className="border border-alert px-4 py-3 text-sm text-alert">{error}</p>}
      <Field label="Type DELETE to confirm" name="confirm" autoComplete="off" maxLength={10} error={error ? " " : undefined} />
      <button type="submit" disabled={pending} className="label inline-flex min-h-12 items-center border border-alert px-8 text-alert transition-colors duration-300 hover:bg-alert hover:text-paper disabled:opacity-50">
        {pending ? "Deleting…" : "Delete my account"}
      </button>
    </form>
  );
}
