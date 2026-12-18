"use client";

import { useActionState, useState, useTransition, type FormEvent } from "react";
import { discountAction, saveDiscountAction, type DiscountActionState, type DiscountFormState } from "@/app/admin/(dashboard)/discounts/actions";
import { DISCOUNT_LIMITS, KIND_LABELS, type DiscountKind } from "@/lib/discounts";
import { buttonClass, Checkbox, Notice, SelectField, TextField } from "./form";

export type EditableDiscount = {
  id: string;
  updatedAt: string;
  name: string;
  code: string | null;
  kind: DiscountKind;
  /** As typed: "15" for 15%, "500" for Rs 500. */
  value: string;
  scope: string;
  minSubtotal: string;
  minQuantity: string;
  /** The cap on a percentage, in rupees as typed; "" for none. */
  maxDiscount: string;
  firstOrderOnly: boolean;
  oncePerCustomer: boolean;
  startsAt: string;
  endsAt: string;
  usageLimit: string;
  isActive: boolean;
  /** Orders have used it: the code stays as it is. */
  codeLocked: boolean;
};

const kindHelp: Record<DiscountKind, string> = {
  PERCENT: "A share off the pieces it covers.",
  FIXED_AMOUNT: "Rupees off the pieces it covers, never more than they cost.",
  BUNDLE: "Set price: any number of covered pieces for one price, like any 3 for Rs 5,000.",
  FREE_SHIPPING: "The delivery fee is waived on the whole order.",
};

/** One form for codes and automatic sales. Only the best saving applies to an order. */
export function DiscountEditor({ discount, collections, notice }: { discount?: EditableDiscount; collections: { id: string; name: string }[]; notice?: string }) {
  const [state, action, pending] = useActionState<DiscountFormState, FormData>(saveDiscountAction, {});
  const [, startTransition] = useTransition();
  const [trigger, setTrigger] = useState<"code" | "automatic">(discount && !discount.code ? "automatic" : "code");
  const [kind, setKind] = useState<DiscountKind>(discount?.kind ?? "PERCENT");
  const f = state.fields ?? {};
  const automatic = trigger === "automatic";

  const scopeOptions = [
    { value: "all", label: "Every piece" },
    { value: "line:SILVER", label: "Silver line" },
    { value: "line:FASHION", label: "Fashion line" },
    ...collections.map((c) => ({ value: `collection:${c.id}`, label: `Collection: ${c.name}` })),
  ];

  return (
    // Submitted by hand, not with action=, so React does not reset what was typed when a save is refused.
    <form
      onSubmit={(e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="space-y-6"
      noValidate
      aria-busy={pending}
    >
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {!state.error && (state.saved ?? notice) && <Notice tone="success">{state.saved ?? notice}</Notice>}
      {discount && <input type="hidden" name="id" value={discount.id} />}
      {discount && <input type="hidden" name="updatedAt" value={discount.updatedAt} />}

      <TextField
        label="Name"
        name="name"
        defaultValue={discount?.name}
        error={f.name}
        required
        maxLength={DISCOUNT_LIMITS.name}
        autoComplete="off"
        hint="Shoppers see it next to the saving, like Eid sale or Welcome offer."
      />

      <fieldset>
        <legend className="mb-2 text-sm text-ink">How shoppers get it</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <Choice name="trigger" value="code" checked={!automatic} onChange={() => setTrigger("code")} disabled={discount?.codeLocked} title="With a code" text={discount?.codeLocked && !discount.code ? "Not for this one: orders have used it." : "Shoppers type it at checkout."} />
          <Choice
            name="trigger"
            value="automatic"
            checked={automatic}
            onChange={() => setTrigger("automatic")}
            disabled={discount?.codeLocked}
            title="Automatic sale"
            text={discount?.codeLocked && discount.code ? "Not for this one: orders have used it." : "Applies by itself to everyone."}
          />
        </div>
      </fieldset>

      {!automatic &&
        (discount?.codeLocked ? (
          <div>
            <input type="hidden" name="code" value={discount.code ?? ""} />
            <p className="mb-1.5 text-sm text-ink">Code</p>
            <p className="text-sm text-stone">
              <span className="font-medium text-ink">{discount.code}</span> (orders have used it, so it stays)
            </p>
          </div>
        ) : (
          <TextField
            label="Code"
            name="code"
            defaultValue={discount?.code ?? ""}
            error={f.code}
            maxLength={DISCOUNT_LIMITS.code + 4}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="[&_input]:uppercase"
            hint="3 to 20 letters, numbers or dashes. Not case sensitive: eid25 and EID25 are the same code."
          />
        ))}

      <fieldset aria-describedby={f.kind ? "kind-error" : undefined}>
        <legend className="mb-2 text-sm text-ink">What it gives</legend>
        {f.kind && <p id="kind-error" className="mb-2 text-sm text-alert">{f.kind}</p>}
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(KIND_LABELS) as DiscountKind[]).map((k) => (
            <Choice key={k} name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} title={KIND_LABELS[k]} text={kindHelp[k]} />
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        {kind === "PERCENT" && (
          <TextField label="Percentage off" name="value" inputMode="decimal" defaultValue={discount?.kind === kind ? discount.value : ""} error={f.value} hint="Like 15 or 12.5. At most 90." autoComplete="off" />
        )}
        {kind === "FIXED_AMOUNT" && (
          <TextField label="Amount off (Rs)" name="value" inputMode="decimal" defaultValue={discount?.kind === kind ? discount.value : ""} error={f.value} hint="Taken off the pieces it covers." autoComplete="off" />
        )}
        {kind === "PERCENT" && (
          <TextField
            label="Most it takes off (Rs, optional)"
            name="maxDiscount"
            inputMode="decimal"
            defaultValue={discount?.maxDiscount}
            error={f.maxDiscountMinor}
            hint="A cap, like 5000: 20% off a Rs 40,000 order then saves Rs 5,000, not Rs 8,000. Blank for no cap."
            autoComplete="off"
          />
        )}
        {kind === "BUNDLE" && (
          <TextField label="Price of the set (Rs)" name="value" inputMode="decimal" defaultValue={discount?.kind === kind ? discount.value : ""} error={f.value} hint="What the whole set costs, like 5000." autoComplete="off" />
        )}
        {kind === "BUNDLE" && (
          <TextField label="Pieces in the set" name="minQuantity" inputMode="numeric" defaultValue={discount?.minQuantity} error={f.minQuantity} hint="Like 3 for any 3 pieces." autoComplete="off" />
        )}
      </div>

      {kind === "FREE_SHIPPING" ? (
        <input type="hidden" name="scope" value="all" />
      ) : (
        <SelectField label="Pieces it covers" name="scope" defaultValue={discount?.scope ?? "all"} options={scopeOptions} error={f.collectionId ?? f.line} />
      )}

      <fieldset className="space-y-4 border border-line p-4">
        <legend className="px-1 text-sm text-ink">Conditions</legend>
        <TextField label="Smallest order (Rs)" name="minSubtotal" inputMode="decimal" defaultValue={discount?.minSubtotal} error={f.minSubtotalMinor} hint="The pieces' total before any discount. Blank for none." autoComplete="off" />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Starts (Pakistan time)" name="startsAt" type="datetime-local" defaultValue={discount?.startsAt} error={f.startsAt} hint="Blank to start now." />
          <TextField label="Ends (Pakistan time)" name="endsAt" type="datetime-local" defaultValue={discount?.endsAt} error={f.endsAt} hint="Blank for no end." />
        </div>
        {!automatic && (
          <>
            <TextField label="Number of orders" name="usageLimit" inputMode="numeric" defaultValue={discount?.usageLimit} error={f.usageLimit} hint="How many orders may use the code in all. Cancelled orders give their use back. Blank for no limit." autoComplete="off" />
            <Checkbox label="First order only" name="firstOrderOnly" defaultChecked={discount?.firstOrderOnly} hint="For mobile numbers that have not ordered before." />
            <Checkbox label="Once per customer" name="oncePerCustomer" defaultChecked={discount?.oncePerCustomer} hint="Each mobile number can use it once." />
            {(f.firstOrderOnly || f.oncePerCustomer) && <p className="text-sm text-alert">{f.firstOrderOnly ?? f.oncePerCustomer}</p>}
          </>
        )}
      </fieldset>

      <Checkbox label="On" name="isActive" defaultChecked={discount ? discount.isActive : true} hint="Turn it off to pause it. Its dates and uses are kept." />

      <button type="submit" disabled={pending} className={buttonClass("solid")}>
        {pending ? "Saving…" : discount ? "Save changes" : "Create discount"}
      </button>
    </form>
  );
}

function Choice({ name, value, checked, onChange, title, text, disabled }: { name: string; value: string; checked: boolean; onChange: () => void; title: string; text: string; disabled?: boolean }) {
  return (
    <label className={`flex min-h-11 gap-3 border p-3 ${checked ? "border-ink" : "border-line"} ${disabled && !checked ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} disabled={disabled && !checked} className="mt-0.5 h-5 w-5 shrink-0 accent-ink" />
      <span>
        <span className="block text-sm text-ink">{title}</span>
        <span className="block text-xs text-stone">{text}</span>
      </span>
    </label>
  );
}

/** Archive or bring back; delete only while no order has used it. */
export function DiscountActions({ id, archived, everUsed }: { id: string; archived: boolean; everUsed: boolean }) {
  const [state, action, pending] = useActionState<DiscountActionState, FormData>(discountAction, {});
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="space-y-6">
      {state.error && <Notice tone="error">{state.error}</Notice>}
      <form action={action}>
        <input type="hidden" name="id" value={id} />
        <p className="text-sm text-stone">
          {archived
            ? "Archived: checkout ignores it and its code stays taken. Bring it back to use it again (it comes back paused)."
            : "Archiving stops it for good and keeps its record of orders. Its code stays taken."}
        </p>
        <button type="submit" name="op" value={archived ? "restore" : "archive"} disabled={pending} className={buttonClass("outline", "mt-3")}>
          {archived ? "Bring back" : "Archive"}
        </button>
      </form>
      {!everUsed && (
        <form action={action} className="border-t border-line pt-6">
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="op" value="delete" />
          <p className="text-sm text-stone">No order has used it, so it can be deleted.</p>
          <Checkbox label="Yes, delete this discount" name="confirm" value="delete" checked={confirm} onChange={(e) => setConfirm(e.currentTarget.checked)} />
          <button type="submit" disabled={pending || !confirm} className={buttonClass("danger", "mt-2")}>
            Delete
          </button>
        </form>
      )}
    </div>
  );
}
