"use client";

import Form from "next/form";
import { useEffect, useRef, type ComponentProps } from "react";

/** How long typing has to pause before the list updates. */
const TYPING_PAUSE_MS = 350;

/**
 * A dashboard list's search and filter form that updates the list as staff type or pick, without a
 * full reload (next/form) and without filling the back button with every letter (`replace`). The
 * Find / Filter button still works for anyone who presses Enter or prefers to.
 */
export function SearchForm({ action, children, ...props }: Omit<ComponentProps<typeof Form>, "action" | "replace" | "scroll"> & { action: string }) {
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const submitSoon = (delay: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => form.current?.requestSubmit(), delay);
  };

  return (
    <Form
      {...props}
      ref={form}
      action={action}
      replace
      scroll={false}
      onInput={(e) => {
        // Text boxes wait for a pause in typing; lists and boxes to tick update straight away.
        if (e.target instanceof HTMLInputElement && (e.target.type === "search" || e.target.type === "text")) submitSoon(TYPING_PAUSE_MS);
      }}
      onChange={(e) => {
        if (e.target instanceof HTMLSelectElement) submitSoon(0);
      }}
      onSubmit={() => clearTimeout(timer.current)}
    >
      {children}
    </Form>
  );
}
