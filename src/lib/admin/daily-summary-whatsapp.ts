import { formatPKR } from "../money";
import { normalisePkMobile } from "../pakistan";
import type { DailySummary } from "./daily-summary-email";

/**
 * The Owners' evening summary on WhatsApp (plan: "A daily summary goes to the owner on WhatsApp or
 * email at 9 pm"). A business-started message must use an approved template (`daily_summary`,
 * docs/whatsapp-templates.md); these are its {{1}}…{{8}} values, in order. Counts and piece names
 * only, never customer details. Pure, so it is tested on its own.
 */
export const SUMMARY_TEMPLATE = "daily_summary";

const clean = (s: string, max: number) => s.replace(/[\r\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, max) || "-";

/** "+12%", "−8%", "no change", or "new" when yesterday had nothing. */
export function changeText(now: number, before: number) {
  if (before === 0) return now === 0 ? "no change" : "new today";
  const pct = Math.round(((now - before) / before) * 100);
  return pct === 0 ? "no change" : `${pct > 0 ? "+" : "−"}${Math.abs(pct)}% on yesterday`;
}

export function summaryTemplateValues(d: DailySummary): string[] {
  const day = new Date(`${d.day}T12:00:00+05:00`).toLocaleDateString("en-PK", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Karachi" });
  const top = d.top.length ? d.top.map((t) => `${t.name} × ${t.units}`).join(", ") : "nothing sold yet";
  return [
    clean(day, 30),
    String(d.orders),
    clean(`${formatPKR(d.sales)} (${changeText(d.sales, d.salesBefore)})`, 60),
    clean(top, 200),
    String(d.toConfirm),
    String(d.toPack + d.toBook),
    clean(`${d.soldOut} sold out, ${d.runningLow} running low`, 60),
    clean(`${formatPKR(d.cashPending.amount)} on ${d.cashPending.orders} orders`, 60),
  ];
}

/** SUMMARY_WHATSAPP_TO: Owners' mobile numbers, comma separated; anything that is not a Pakistani mobile is left out. */
export function summaryRecipients(value: string | undefined): string[] {
  return [...new Set((value ?? "").split(",").map((v) => normalisePkMobile(v.trim())).filter((v): v is string => Boolean(v)))];
}
