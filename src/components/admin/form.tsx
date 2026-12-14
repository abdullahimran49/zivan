"use client";

import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { useFormStatus } from "react-dom";

/**
 * Form parts for the staff dashboard. Labels are always visible, hints and errors are tied to the
 * control with aria-describedby, and every control is at least 44 px tall for touch.
 */
const control =
  "w-full border bg-paper px-3 text-base text-ink placeholder:text-stone focus:border-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/20 disabled:bg-ivory disabled:text-stone";

type Common = { label: string; hint?: ReactNode; error?: string; className?: string };

function useDescribed(hint?: ReactNode, error?: string) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
  return { id, describedBy };
}

function Help({ id, hint, error }: { id: string; hint?: ReactNode; error?: string }) {
  return (
    <>
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-xs text-stone">{hint}</p>}
      {error && <p id={`${id}-error`} className="mt-1.5 text-sm text-alert">{error}</p>}
    </>
  );
}

export function TextField({ label, hint, error, className = "", ...input }: Common & InputHTMLAttributes<HTMLInputElement>) {
  const { id, describedBy } = useDescribed(hint, error);
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm text-ink">{label}</label>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...input}
        className={`${control} min-h-11 ${error ? "border-alert" : "border-line"}`}
      />
      <Help id={id} hint={hint} error={error} />
    </div>
  );
}

export function TextArea({ label, hint, error, className = "", ...input }: Common & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { id, describedBy } = useDescribed(hint, error);
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm text-ink">{label}</label>
      <textarea
        id={id}
        rows={4}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...input}
        className={`${control} py-2.5 ${error ? "border-alert" : "border-line"}`}
      />
      <Help id={id} hint={hint} error={error} />
    </div>
  );
}

export function SelectField({
  label,
  hint,
  error,
  className = "",
  options,
  ...select
}: Common & SelectHTMLAttributes<HTMLSelectElement> & { options: readonly { value: string; label: string }[] }) {
  const { id, describedBy } = useDescribed(hint, error);
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm text-ink">{label}</label>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        {...select}
        className={`${control} min-h-11 ${error ? "border-alert" : "border-line"}`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <Help id={id} hint={hint} error={error} />
    </div>
  );
}

export function Checkbox({ label, hint, className = "", ...input }: Omit<Common, "error"> & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className={className}>
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-ink">
        <input id={id} type="checkbox" aria-describedby={hint ? `${id}-hint` : undefined} {...input} className="h-5 w-5 accent-ink" />
        {label}
      </label>
      {hint && <p id={`${id}-hint`} className="-mt-1 ml-8 text-xs text-stone">{hint}</p>}
    </div>
  );
}

const buttons = {
  solid: "bg-ink text-paper hover:bg-ink-soft disabled:bg-mist disabled:text-stone",
  outline: "border border-ink text-ink hover:bg-ink hover:text-paper disabled:border-line disabled:text-stone disabled:hover:bg-transparent",
  danger: "border border-alert text-alert hover:bg-alert hover:text-paper disabled:opacity-50",
} as const;

export function buttonClass(variant: keyof typeof buttons = "solid", className = "") {
  return `label inline-flex min-h-11 items-center justify-center gap-2 px-6 transition-colors duration-300 disabled:cursor-not-allowed ${buttons[variant]} ${className}`;
}

/** A submit button that shows its own pending label while the form's action runs. */
export function SubmitButton({
  children,
  pendingLabel,
  variant = "solid",
  className = "",
  disabled,
  ...rest
}: { children: ReactNode; pendingLabel: string; variant?: keyof typeof buttons; className?: string; disabled?: boolean; name?: string; value?: string; formAction?: (data: FormData) => void }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending || disabled} aria-disabled={pending || disabled} className={buttonClass(variant, className)} {...rest}>
      {pending ? pendingLabel : children}
    </button>
  );
}

/** A message at the top of a form. Errors are announced at once; confirmations politely. */
export function Notice({ tone, children, id }: { tone: "error" | "success"; children: ReactNode; id?: string }) {
  return tone === "error" ? (
    <div id={id} role="alert" className="border border-alert bg-paper px-4 py-3 text-sm text-alert">{children}</div>
  ) : (
    <div id={id} role="status" className="border border-ink bg-paper px-4 py-3 text-sm text-ink">{children}</div>
  );
}
