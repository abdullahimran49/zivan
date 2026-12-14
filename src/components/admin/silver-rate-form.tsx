"use client";

import { useActionState } from "react";
import { setSilverRateAction, type SilverRateState } from "@/app/admin/(dashboard)/silver-rate/actions";
import { Notice, SelectField, SubmitButton, TextField } from "./form";

export function SilverRateForm() {
  const [state, action] = useActionState<SilverRateState, FormData>(setSilverRateAction, {});
  return (
    <form action={action} key={state.saved ?? "form"} className="space-y-5" noValidate>
      {state.error && <Notice tone="error">{state.error}</Notice>}
      {state.saved && <Notice tone="success">{state.saved}</Notice>}
      {state.confirm && <Notice tone="error">{state.confirm}</Notice>}
      <div className="grid grid-cols-[1fr_auto] gap-3">
        <TextField label="Today's rate (Rs)" name="rate" inputMode="decimal" defaultValue={state.value} required />
        <SelectField label="Per" name="unit" defaultValue={state.unit ?? "gram"} options={[{ value: "gram", label: "gram" }, { value: "tola", label: "tola (11.664 g)" }]} />
      </div>
      {state.confirmFor && <input type="hidden" name="confirmed" value={state.confirmFor} />}
      <SubmitButton pendingLabel="Saving…">{state.confirm ? "Yes, save this rate" : "Save rate"}</SubmitButton>
    </form>
  );
}

