"use client";

import { useActionState, useTransition, type FormEvent } from "react";
import { payoutAction, type PayoutFormState } from "@/app/admin/(dashboard)/payouts/actions";
import { formatPKR } from "@/lib/money";
import { buttonClass } from "./button-class";
import { Notice, SelectField, TextArea, TextField } from "./form";

/**
 * Record a courier payout: the money received and the courier's report, pasted. "Check" matches
 * every line to a parcel and shows the totals; "Save" records it, only once everything matches and
 * adds up. Sent by hand (not action=) so nothing typed is lost when a check finds problems.
 */
export function PayoutForm({ couriers, today }: { couriers: { value: string; label: string }[]; today: string }) {
  const [state, run, pending] = useActionState<PayoutFormState, FormData>(payoutAction, {});
  const [, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    data.set("intent", submitter?.value === "save" ? "save" : "check");
    startTransition(() => run(data));
  }

  const p = state.preview;
  const ready = p && (state.problems?.length ?? 0) === 0 && p.differenceMinor === 0 && p.lines.length > 0;

  return (
    <form onSubmit={submit} noValidate aria-busy={pending} className="space-y-8">
      <div aria-live="polite" className="space-y-3">
        {state.problems && state.problems.length > 0 && (
          <Notice tone="error">
            <p>{state.problems.length === 1 ? "One thing to fix:" : `${state.problems.length} things to fix:`}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {state.problems.slice(0, 20).map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </Notice>
        )}
        {ready && <Notice tone="success">Everything matches. Check the totals below, then save.</Notice>}
      </div>

      <fieldset disabled={pending} className="space-y-4">
        <legend className="font-display text-2xl">The payment</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField label="Courier" name="courier" defaultValue="postex" options={couriers} />
          <TextField label="Payout reference" name="reference" required maxLength={60} autoComplete="off" hint="The courier's payment or report number, like CPR-48213." />
          <TextField label="Day it reached the bank" name="receivedOn" type="date" required defaultValue={today} max={today} />
          <TextField label="Amount received (Rs)" name="amount" required inputMode="decimal" autoComplete="off" hint="What the bank statement shows." />
        </div>
      </fieldset>

      <fieldset disabled={pending} className="space-y-4">
        <legend className="font-display text-2xl">The courier&rsquo;s report</legend>
        <TextArea
          label="Parcels in this payout"
          name="report"
          rows={8}
          required
          hint="Copy the rows from the courier's payment report and paste them here, one parcel per line: tracking number, cash collected, courier fee, tax withheld. Returned parcels have 0 cash and their fee. A row of headings is fine."
        />
        <TextField label="Note (optional)" name="note" maxLength={300} autoComplete="off" />
      </fieldset>

      {p && p.lines.length > 0 && (
        <section aria-labelledby="preview-heading" className="border border-line bg-paper p-4 sm:p-5">
          <h2 id="preview-heading" className="font-display text-2xl">What will be recorded</h2>
          {/* Focusable so keyboard users can scroll a wide table on a phone. */}
          <div className="mt-4 overflow-x-auto" role="region" aria-label="Parcels in this payout" tabIndex={0}>
            <table className="w-full min-w-[32rem] text-sm">
              <caption className="sr-only">Parcels in this payout</caption>
              <thead>
                <tr className="border-b border-line text-left text-xs text-stone">
                  <th scope="col" className="py-2 pr-3 font-normal">Tracking</th>
                  <th scope="col" className="py-2 pr-3 font-normal">Order</th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">Cash</th>
                  <th scope="col" className="py-2 pr-3 text-right font-normal">Fee</th>
                  <th scope="col" className="py-2 text-right font-normal">Tax</th>
                </tr>
              </thead>
              <tbody>
                {p.lines.map((l) => (
                  <tr key={l.tracking} className="border-b border-line">
                    <td className="py-2 pr-3 tabular-nums">{l.tracking}</td>
                    <td className="py-2 pr-3 tabular-nums">
                      ZV-{l.order}
                      {l.kind === "returned" && <span className="text-stone"> · returned</span>}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatPKR(l.cashMinor)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatPKR(l.feeMinor)}</td>
                    <td className="py-2 text-right tabular-nums">{formatPKR(l.taxMinor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="mt-4 space-y-1 text-sm">
            <Total label="Cash collected" value={formatPKR(p.totals.cashMinor)} />
            <Total label="Less courier fees" value={`− ${formatPKR(p.totals.feesMinor)}`} />
            <Total label="Less tax withheld" value={`− ${formatPKR(p.totals.taxMinor)}`} />
            <Total label="Should reach the bank" value={formatPKR(p.totals.netMinor)} strong />
            {p.differenceMinor !== 0 && (
              <p className="pt-2 text-alert">
                The amount received is {formatPKR(Math.abs(p.differenceMinor))} {p.differenceMinor > 0 ? "more" : "less"} than this. Check the amount and the report before saving.
              </p>
            )}
          </dl>
        </section>
      )}

      <div className="flex flex-wrap gap-3">
        <button type="submit" name="intent" value="check" disabled={pending} className={buttonClass(ready ? "outline" : "solid")}>
          {pending ? "Checking…" : "Check the report"}
        </button>
        {ready && (
          <button type="submit" name="intent" value="save" disabled={pending} className={buttonClass("solid")}>
            Save payout
          </button>
        )}
      </div>
    </form>
  );
}

function Total({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className={strong ? "text-ink" : "text-stone"}>{label}</dt>
      <dd className={`tabular-nums ${strong ? "font-medium text-ink" : ""}`}>{value}</dd>
    </div>
  );
}
