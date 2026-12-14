"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { addNoteAction, logCallAction, moveOrderAction, recordAdvanceAction, refundAdvanceAction, resendWhatsAppAction, setCodAction, waiveAdvanceAction, type OrderActionResult } from "@/app/admin/(dashboard)/orders/actions";
import { cancelReasons, courierOptions, steps, type OrderAction } from "@/lib/admin/order-flow";
import { Notice, SelectField, SubmitButton, TextArea, TextField, buttonClass } from "./form";

/** Runs a server action from a form, shows its result, and refreshes the page on success. */
function useRun() {
  const router = useRouter();
  const [result, setResult] = useState<OrderActionResult>({});
  const run = (work: (form: FormData) => Promise<OrderActionResult>) => async (form: FormData) => {
    const r = await work(form);
    setResult(r);
    if (r.done) router.refresh();
  };
  return { result, run };
}

function Result({ result }: { result: OrderActionResult }) {
  if (result.error) return <Notice tone="error">{result.error}</Notice>;
  if (result.done) return <Notice tone="success">{result.done}</Notice>;
  return null;
}

/** A form that opens under a button, for steps that need a few details (cancel, returned). */
function Disclosure({ summary, children, tone = "outline" }: { summary: string; children: ReactNode; tone?: "outline" | "danger" }) {
  return (
    <details className="group border-t border-line pt-4">
      <summary className={buttonClass(tone, "w-full cursor-pointer list-none [&::-webkit-details-marker]:hidden")}>{summary}</summary>
      <div className="mt-4 space-y-4">{children}</div>
    </details>
  );
}

export function OrderActions({ orderId, actions, canCall, callAttempts, pending }: { orderId: string; actions: OrderAction[]; canCall: boolean; callAttempts: number; pending?: string }) {
  const { result, run } = useRun();
  const move = (action: OrderAction) => run((form) => moveOrderAction(orderId, action, form));
  const forward = actions.filter((a) => a !== "cancel" && a !== "return");

  // The last step (cash received) leaves nothing to do: still show what it did.
  if (actions.length === 0 && !canCall) {
    return (
      <div className="space-y-4" aria-live="polite">
        <Result result={result} />
        <p className="text-sm text-stone">{pending ?? "Nothing left to do on this order."}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4" aria-live="polite">
      <Result result={result} />

      {forward.map((action) =>
        action === "book" ? (
          <form key={action} action={move(action)} className="space-y-4">
            <SelectField label="Courier" name="courier" defaultValue="postex" options={courierOptions} />
            <TextField label="Tracking number" name="trackingNumber" required autoComplete="off" maxLength={40} hint="From the courier's booking or airway bill." />
            <SubmitButton pendingLabel="Saving…" className="w-full">{steps.book.label}</SubmitButton>
          </form>
        ) : action === "cash" ? (
          <form key={action} action={move(action)} className="space-y-4">
            <TextField label="Payment reference (optional)" name="reference" maxLength={80} hint="The courier's payout or invoice number." />
            <SubmitButton pendingLabel="Saving…" className="w-full">{steps.cash.label}</SubmitButton>
          </form>
        ) : (
          <form key={action} action={move(action)}>
            <SubmitButton pendingLabel="Saving…" variant={forward[0] === action ? "solid" : "outline"} className="w-full">
              {steps[action].label}
            </SubmitButton>
          </form>
        ),
      )}

      {canCall && (
        <Disclosure summary={callAttempts ? `Called, no answer (${callAttempts} so far)` : "Called, no answer"}>
          <form action={run((form) => logCallAction(orderId, form))} className="space-y-4">
            <TextField label="Note (optional)" name="note" maxLength={200} placeholder="e.g. Phone switched off" />
            <SubmitButton pendingLabel="Saving…" variant="outline" className="w-full">Log the call</SubmitButton>
          </form>
        </Disclosure>
      )}

      {actions.includes("return") && (
        <Disclosure summary={steps.return.label}>
          <form action={move("return")} className="space-y-4">
            <fieldset className="space-y-1">
              <legend className="mb-1.5 text-sm text-ink">What happened?</legend>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="radio" name="refused" value="yes" required className="h-5 w-5 accent-ink" /> The customer refused it
              </label>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input type="radio" name="refused" value="no" className="h-5 w-5 accent-ink" /> It could not be delivered
              </label>
            </fieldset>
            <TextField label="Details" name="reason" required maxLength={200} placeholder="e.g. Refused at the door" />
            <p className="text-xs text-stone">The pieces go back into stock. Two refusals switch off cash on delivery for this number.</p>
            <SubmitButton pendingLabel="Saving…" variant="danger" className="w-full">Mark returned</SubmitButton>
          </form>
        </Disclosure>
      )}

      {actions.includes("cancel") && (
        <Disclosure summary={steps.cancel.label} tone="danger">
          <form action={move("cancel")} className="space-y-4">
            <SelectField label="Reason" name="reason" required defaultValue="" options={[{ value: "", label: "Choose a reason" }, ...cancelReasons.map((r) => ({ value: r, label: r }))]} />
            <TextField label="Details (needed for Other)" name="note" maxLength={200} />
            <p className="text-xs text-stone">The pieces go back into stock. This cannot be undone.</p>
            <SubmitButton pendingLabel="Cancelling…" variant="danger" className="w-full">Cancel this order</SubmitButton>
          </form>
        </Disclosure>
      )}
    </div>
  );
}

export function OrderNoteForm({ orderId }: { orderId: string }) {
  const { result, run } = useRun();
  const [key, setKey] = useState(0);
  return (
    <form
      key={key}
      action={run(async (form) => {
        const r = await addNoteAction(orderId, form);
        if (r.done) setKey((k) => k + 1);
        return r;
      })}
      className="space-y-3"
    >
      <Result result={result.error ? result : {}} />
      <TextArea label="Add a note for the team" name="body" rows={2} maxLength={1000} required />
      <SubmitButton pendingLabel="Adding…" variant="outline">Add note</SubmitButton>
    </form>
  );
}

export function CodToggle({ customerId, blocked }: { customerId: string; blocked: boolean }) {
  const { result, run } = useRun();
  return (
    <form action={run(() => setCodAction(customerId, !blocked))} className="space-y-3">
      <Result result={result} />
      <SubmitButton pendingLabel="Saving…" variant={blocked ? "outline" : "danger"} className="w-full">
        {blocked ? "Allow cash on delivery again" : "Switch off cash on delivery"}
      </SubmitButton>
    </form>
  );
}

/** The advance delivery fee: record it once it arrives, or waive it. Shown while the order waits for it. */
export function AdvanceActions({ orderId, amount }: { orderId: string; amount: string }) {
  const { result, run } = useRun();
  return (
    <div className="space-y-4" aria-live="polite">
      <Result result={result} />
      <form action={run((form) => recordAdvanceAction(orderId, form))} className="space-y-4">
        <TextField label="Transfer reference" name="reference" required maxLength={80} autoComplete="off" hint={`From the customer's receipt for ${amount}: the transaction id, or the sender's name and time.`} />
        <SubmitButton pendingLabel="Saving…" className="w-full">Advance received</SubmitButton>
      </form>
      <Disclosure summary="Waive the advance">
        <form action={run((form) => waiveAdvanceAction(orderId, form))} className="space-y-4">
          <TextField label="Why" name="reason" required maxLength={200} placeholder="e.g. Known customer, confirmed on a call" />
          <p className="text-xs text-stone">The rider then collects the whole total.</p>
          <SubmitButton pendingLabel="Saving…" variant="outline" className="w-full">Waive it</SubmitButton>
        </form>
      </Disclosure>
    </div>
  );
}

/** A cancelled order's received advance: record that it went back to the customer. */
export function RefundAdvance({ orderId, amount }: { orderId: string; amount: string }) {
  const { result, run } = useRun();
  return (
    <div className="space-y-4" aria-live="polite">
      <Result result={result} />
      <form action={run((form) => refundAdvanceAction(orderId, form))} className="space-y-4">
        <TextField label="Refund reference" name="reference" required maxLength={80} autoComplete="off" hint={`The transfer id of the ${amount} sent back to the customer.`} />
        <SubmitButton pendingLabel="Saving…" className="w-full">Advance refunded</SubmitButton>
      </form>
    </div>
  );
}

/** Sends a failed or skipped WhatsApp message again. */
export function ResendWhatsApp({ orderId, kind, label }: { orderId: string; kind: "CONFIRM" | "SHIPPED"; label: string }) {
  const { result, run } = useRun();
  return (
    <form action={run(() => resendWhatsAppAction(orderId, kind))} className="mt-2 space-y-2">
      <Result result={result} />
      <SubmitButton pendingLabel="Sending…" variant="outline">
        Send again<span className="sr-only">: {label}</span>
      </SubmitButton>
    </form>
  );
}
