"use client";

import { useActionState, useState } from "react";
import { addStaffAction, manageStaffAction, type StaffActionState } from "@/app/admin/(dashboard)/staff/actions";
import { roleLabels, roles, type Role } from "@/lib/staff/roles";
import { Notice, SelectField, SubmitButton, TextField } from "./form";

const roleOptions = roles.map((r) => ({ value: r, label: roleLabels[r] }));

/** Shown once: the Owner passes it on in person. */
function OneTimePassword({ password }: { password: NonNullable<StaffActionState["password"]> }) {
  return (
    <div role="status" className="border border-ink bg-paper p-4 text-sm">
      <p>
        One-time password for {password.name || password.email}. Give it to them in person or by phone; it is not shown again.
      </p>
      <p className="mt-2 select-all font-mono text-lg tracking-wider">{password.value}</p>
      <p className="mt-2 text-xs text-stone">At first sign-in they set up two-step sign-in, then change this password on the security page.</p>
    </div>
  );
}

export function AddStaffForm() {
  const [state, action] = useActionState<StaffActionState, FormData>(addStaffAction, {});
  return (
    <section aria-labelledby="add-staff" className="h-fit border border-line bg-paper p-5 sm:p-6">
      <h2 id="add-staff" className="font-display text-2xl">Add someone</h2>
      <form action={action} key={state.password?.value ?? "add"} className="mt-5 space-y-5" noValidate>
        {state.error && <Notice tone="error">{state.error}</Notice>}
        {state.password && <OneTimePassword password={state.password} />}
        <TextField label="Name" name="name" autoComplete="off" required error={state.fields?.name} />
        <TextField label="Email" name="email" type="email" autoComplete="off" required error={state.fields?.email} />
        <SelectField label="Role" name="role" defaultValue="UPLOADER" options={roleOptions} error={state.fields?.role} />
        <SubmitButton pendingLabel="Adding…">Add and make a password</SubmitButton>
      </form>
    </section>
  );
}

type Member = { id: string; name: string; email: string; role: Role; isActive: boolean; twoFactorEnabled: boolean; lastSeen: string | null };

export function StaffRow({ member, isMe }: { member: Member; isMe: boolean }) {
  const [state, action] = useActionState<StaffActionState, FormData>(manageStaffAction, {});
  const [role, setRole] = useState<Role>(member.role);
  return (
    <li className={`border bg-paper p-5 ${member.isActive ? "border-line" : "border-dashed border-line opacity-80"}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-ink">
          {member.name}
          {isMe && <span className="text-stone"> (you)</span>}
        </p>
        <p className="label text-stone">{member.isActive ? roleLabels[member.role] : "Deactivated"}</p>
      </div>
      <p className="text-sm text-stone">{member.email}</p>
      <p className="mt-1 text-xs text-stone">
        {member.twoFactorEnabled ? "Two-step sign-in on" : "Two-step sign-in not set up yet"}
        {member.lastSeen ? ` · last active ${member.lastSeen}` : ""}
      </p>
      {!isMe && (
        <form
          action={action}
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            const op = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value;
            const ask =
              op === "deactivate" ? `Deactivate ${member.name}? They are signed out at once.` : op === "reset" ? `Reset ${member.name}'s sign-in? Their password and two-step sign-in are replaced.` : null;
            if (ask && !window.confirm(ask)) e.preventDefault();
          }}
        >
          <input type="hidden" name="id" value={member.id} />
          <input type="hidden" name="name" value={member.name} />
          <input type="hidden" name="email" value={member.email} />
          {member.isActive && (
            <>
              <SelectField label={`Role for ${member.name}`} name="role" value={role} onChange={(e) => setRole(e.target.value as Role)} options={roleOptions} className="w-44" />
              {role !== member.role && <SubmitButton name="op" value="role" pendingLabel="Saving…">Change role</SubmitButton>}
              <SubmitButton name="op" value="reset" variant="outline" pendingLabel="Resetting…">Reset sign-in</SubmitButton>
            </>
          )}
          <SubmitButton name="op" value={member.isActive ? "deactivate" : "reactivate"} variant={member.isActive ? "danger" : "outline"} pendingLabel="Saving…">
            {member.isActive ? "Deactivate" : "Reactivate"}
          </SubmitButton>
        </form>
      )}
      <div className="mt-3 space-y-3" aria-live="polite">
        {state.error && <Notice tone="error">{state.error}</Notice>}
        {state.done && <Notice tone="success">{state.done}</Notice>}
        {state.password && <OneTimePassword password={state.password} />}
      </div>
    </li>
  );
}
