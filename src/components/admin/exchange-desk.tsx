"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useState, useTransition, type FormHTMLAttributes, type ReactNode } from "react";
import {
  approveExchangeAction,
  receiveExchangeAction,
  recordRefundAction,
  rejectExchangeAction,
  sendReplacementAction,
  startExchangeAction,
  type ExchangeActionResult,
} from "@/app/admin/(dashboard)/exchanges/actions";
import { courierOptions } from "@/lib/admin/order-flow";
import { reasonCodes, reasonLabels, refundMethodLabels, refundMethods } from "@/lib/exchanges/rules";
import { Checkbox, Notice, SelectField, TextArea, TextField, buttonClass } from "./form";
import type { ButtonVariant } from "./button-class";
import { shrinkImage } from "./shrink-image";

/** Runs a desk action, shows its result, and refreshes the page when it worked. */
function useRun() {
  const router = useRouter();
  const [result, setResult] = useState<ExchangeActionResult>({});
  const run = (work: (form: FormData) => Promise<ExchangeActionResult>) => async (form: FormData) => {
    let r: ExchangeActionResult;
    try {
      r = await work(form);
    } catch (error) {
      r = { error: error instanceof Error && error.message ? error.message : "Something went wrong. Try again." };
    }
    setResult(r);
    if (r.done) router.refresh();
  };
  return { result, run };
}

const Pending = createContext(false);

/**
 * A desk form. Submits through a handler rather than a form action, because React empties a form
 * after its action runs: a refused refund would lose the reference and the receipt staff chose.
 */
function DeskForm({ action, children, ...rest }: { action: (form: FormData) => Promise<void>; children: ReactNode } & Omit<FormHTMLAttributes<HTMLFormElement>, "action" | "onSubmit">) {
  const [pending, start] = useTransition();
  return (
    <form
      {...rest}
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const data = new FormData(event.currentTarget);
        start(() => action(data));
      }}
    >
      <Pending.Provider value={pending}>{children}</Pending.Provider>
    </form>
  );
}

function Submit({ children, pendingLabel, variant = "solid", className = "" }: { children: ReactNode; pendingLabel: string; variant?: ButtonVariant; className?: string }) {
  const pending = useContext(Pending);
  return (
    <button type="submit" disabled={pending} aria-disabled={pending} className={buttonClass(variant, className)}>
      {pending ? pendingLabel : children}
    </button>
  );
}

function Result({ result }: { result: ExchangeActionResult }) {
  if (result.error) return <Notice tone="error">{result.error}</Notice>;
  if (result.done) return <Notice tone="success">{result.done}</Notice>;
  return null;
}

function Disclosure({ summary, children, tone = "outline" }: { summary: string; children: ReactNode; tone?: "outline" | "danger" }) {
  return (
    <details className="border-t border-line pt-4">
      <summary className={buttonClass(tone, "w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>{summary}</summary>
      <div className="mt-4 space-y-4">{children}</div>
    </details>
  );
}

type Run = ReturnType<typeof useRun>["run"];

type NextStepProps = {
  id: string;
  status: string;
  isRefund: boolean;
  hasReplacement: boolean;
  refundDue: number | null;
  shopAtFault: boolean;
  fee: string;
  wanted: string | null;
  items: { id: string; label: string }[];
  closedNote: string;
};

/**
 * The request's next step. One component for every status, so the confirmation of the step just
 * taken stays on screen while the page refreshes into the next one.
 */
export function ExchangeNextStep(p: NextStepProps) {
  const { result, run } = useRun();
  return (
    <div className="space-y-4" aria-live="polite">
      <Result result={result} />
      {p.status === "REQUESTED" && <DecideForms id={p.id} shopAtFault={p.shopAtFault} fee={p.fee} run={run} />}
      {p.status === "APPROVED" && <ReceiveForm id={p.id} items={p.items} run={run} />}
      {p.status === "RECEIVED" && !p.isRefund && !p.hasReplacement && <ReplacementForm id={p.id} wanted={p.wanted} run={run} />}
      {p.status === "RECEIVED" && p.refundDue !== null && p.refundDue > 0 && <RefundForm id={p.id} due={p.refundDue} run={run} />}
      {(p.status === "COMPLETED" || p.status === "REJECTED") && <p className="text-sm text-stone">{p.closedNote}</p>}
    </div>
  );
}

/** To decide: approve with the reverse pickup, or decline with a reason the customer will read. */
function DecideForms({ id, shopAtFault, fee, run }: { id: string; shopAtFault: boolean; fee: string; run: Run }) {
  return (
    <>
      <DeskForm action={run((f) => approveExchangeAction(id, f))} className="space-y-4">
        <Checkbox label="ZIVAN pays the delivery" name="shopPays" value="yes" defaultChecked={shopAtFault} hint={`Tick when the piece was faulty or wrong. Otherwise the customer pays ${fee} once.`} />
        <SelectField label="Pickup courier" name="courier" defaultValue="postex" options={courierOptions} />
        <TextField label="Pickup tracking number" name="trackingNumber" required autoComplete="off" maxLength={40} hint="From the courier's reverse pickup booking." />
        <Submit pendingLabel="Saving…" className="w-full">Approve and book pickup</Submit>
      </DeskForm>
      <RejectForm id={id} run={run} />
    </>
  );
}

function RejectForm({ id, run }: { id: string; run: Run }) {
  return (
    <Disclosure summary="Decline" tone="danger">
      <DeskForm action={run((f) => rejectExchangeAction(id, f))} className="space-y-4">
        <TextField label="Reason (the customer sees this)" name="reason" required maxLength={300} placeholder="e.g. The piece has been worn" />
        <Submit pendingLabel="Saving…" variant="danger" className="w-full">Decline this request</Submit>
      </DeskForm>
    </Disclosure>
  );
}

/** Coming back: the parcel arrived; say which pieces can be sold again. */
function ReceiveForm({ id, items, run }: { id: string; items: { id: string; label: string }[]; run: Run }) {
  return (
    <>
      <DeskForm action={run((f) => receiveExchangeAction(id, f))} className="space-y-4">
        <fieldset>
          <legend className="mb-1 text-sm text-ink">Back in stock (unworn, undamaged, in its box)</legend>
          {items.map((i) => (
            <Checkbox key={i.id} label={i.label} name="restock" value={i.id} defaultChecked />
          ))}
          <p className="mt-1 text-xs text-stone">Untick a faulty or damaged piece: it stays out of stock.</p>
        </fieldset>
        <TextArea label="What you found (optional)" name="note" rows={2} maxLength={500} />
        <Submit pendingLabel="Saving…" className="w-full">Mark received</Submit>
      </DeskForm>
      <RejectForm id={id} run={run} />
    </>
  );
}

/** To settle: the refund sent by bank or wallet, logged with its receipt (O5). */
function RefundForm({ id, due, run }: { id: string; due: number; run: Run }) {
  const [key, setKey] = useState(0);
  return (
    <DeskForm
        key={key}
        action={run(async (form) => {
          const file = form.get("proof");
          if (file instanceof File && file.size > 0) form.set("proof", await shrinkImage(file), "receipt.jpg");
          const r = await recordRefundAction(id, form);
          if (r.done) setKey((k) => k + 1);
          return r;
        })}
        className="space-y-4"
      >
        <TextField label="Amount sent (Rs)" name="amount" inputMode="decimal" required defaultValue={String(due / 100)} autoComplete="off" />
        <SelectField label="Sent by" name="method" defaultValue="BANK" options={refundMethods.map((m) => ({ value: m, label: refundMethodLabels[m] }))} />
        <TextField label="Transaction ID or reference" name="reference" required maxLength={80} autoComplete="off" />
        <div>
          <label htmlFor={`proof-${id}`} className="mb-1.5 block text-sm text-ink">Receipt (photo or screenshot)</label>
          <input id={`proof-${id}`} type="file" name="proof" required accept="image/jpeg,image/png,image/webp,image/heic,image/heif" aria-describedby={`proof-${id}-hint`} className="block w-full text-sm text-ink file:mr-4 file:min-h-11 file:border file:border-ink file:bg-paper file:px-4 file:text-ink" />
          <p id={`proof-${id}-hint`} className="mt-1.5 text-xs text-stone">Kept privately. Only Owners and Managers can open it.</p>
        </div>
        <Submit pendingLabel="Uploading…" className="w-full">Log the refund</Submit>
    </DeskForm>
  );
}

/** To settle, exchange: the new piece, sent as a confirmed order with the credit applied (O9). */
function ReplacementForm({ id, wanted, run }: { id: string; wanted: string | null; run: Run }) {
  return (
    <>
      {wanted && <p className="text-sm text-stone">The customer would like: {wanted}</p>}
      <DeskForm action={run((f) => sendReplacementAction(id, f))} className="space-y-4">
        {[0, 1].map((n) => (
          <div key={n} className="grid grid-cols-[1fr_5rem] gap-3">
            <TextField label={n === 0 ? "SKU" : "Another SKU (optional)"} name="sku" required={n === 0} maxLength={40} autoComplete="off" className="min-w-0" />
            <SelectField label="Qty" name="quantity" defaultValue="1" options={[1, 2, 3, 4, 5].map((q) => ({ value: String(q), label: String(q) }))} />
          </div>
        ))}
        <p className="text-xs text-stone">Priced as the shop is now. The returned pieces&apos; value is taken off; the customer pays any balance in cash on delivery.</p>
        <Submit pendingLabel="Creating…" className="w-full">Send the replacement</Submit>
      </DeskForm>
    </>
  );
}

/** On the order page: record a request the customer sent on WhatsApp. */
export function StartExchangeForm({ orderId, items }: { orderId: string; items: { id: string; label: string; available: number }[] }) {
  const { result, run } = useRun();
  const [kind, setKind] = useState("exchange");
  const err = result.errors ?? {};
  return (
    <details className="border-t border-line pt-4">
      <summary className={buttonClass("outline", "w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>Record a WhatsApp request</summary>
      <DeskForm action={run((f) => startExchangeAction(orderId, f))} className="mt-4 space-y-4" aria-live="polite">
        <Result result={result} />
        <fieldset>
          <legend className="mb-1 text-sm text-ink">Pieces coming back</legend>
          {items.map((i) => (
            <SelectField
              key={i.id}
              label={i.label}
              name={`qty:${i.id}`}
              defaultValue={items.length === 1 ? "1" : "0"}
              disabled={i.available === 0}
              options={Array.from({ length: i.available + 1 }, (_, n) => ({ value: String(n), label: n === 0 ? "None" : String(n) }))}
              className="mt-2"
            />
          ))}
          {err.items && <p className="mt-1.5 text-sm text-alert">{err.items}</p>}
        </fieldset>
        <SelectField label="Reason" name="reasonCode" defaultValue="" error={err.reasonCode} options={[{ value: "", label: "Choose a reason" }, ...reasonCodes.map((c) => ({ value: c, label: reasonLabels[c] }))]} />
        <TextArea label="Details" name="reason" rows={2} maxLength={500} error={err.reason} />
        <SelectField label="The customer wants" name="kind" value={kind} onChange={(e) => setKind(e.target.value)} options={[{ value: "exchange", label: "Another size or piece" }, { value: "refund", label: "Their money back" }]} />
        {kind === "exchange" && <TextField label="Size or piece instead" name="wanted" maxLength={200} error={err.wanted} />}
        <Submit pendingLabel="Saving…" className="w-full">Record request</Submit>
      </DeskForm>
    </details>
  );
}
