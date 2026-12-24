import "server-only";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/email/resend";
import { siteUrl } from "@/lib/seo";
import { ORDER_RULES } from "./order-flow";
import { parsePeriod } from "./report-period";
import { codOperations, inventory, productPerformance, summary } from "./reports";
import { renderDailySummary, type DailySummary } from "./daily-summary-email";
import { SUMMARY_TEMPLATE, summaryRecipients, summaryTemplateValues } from "./daily-summary-whatsapp";
import { hashedKey } from "@/lib/client-key";
import { sendOnce } from "@/lib/rate-limit";
import { sendNamedTemplate } from "@/lib/whatsapp/cloud";

/** Today's figures (Pakistan day, up to now) for the Owners' evening email. */
export async function collectDailySummary(now = new Date()): Promise<DailySummary> {
  const { period } = parsePeriod({ period: "today" }, now);
  const overdueBefore = new Date(now.getTime() - ORDER_RULES.confirmOverdueHours * 3_600_000);
  const [totals, top, stock, cod, byStatus, overdue] = await Promise.all([
    summary(period, null),
    productPerformance(period, null, false, 3),
    inventory(null, false, now),
    codOperations(period),
    db.order.groupBy({ by: ["status"], where: { status: { in: ["NEW", "CONFIRMED", "PACKED"] } }, _count: { _all: true } }),
    db.order.count({ where: { status: "NEW", createdAt: { lt: overdueBefore } } }),
  ]);
  const count = (s: string) => byStatus.find((g) => g.status === s)?._count._all ?? 0;
  const { current, previous } = totals;
  return {
    day: period.firstDay,
    sales: current.sales,
    salesBefore: previous.sales,
    orders: current.orders,
    ordersBefore: previous.orders,
    cancelled: current.cancelled,
    returned: current.returned,
    top: top.map((t) => ({ name: t.name, units: t.units, sales: t.sales })),
    toConfirm: count("NEW"),
    overdue,
    toPack: count("CONFIRMED"),
    toBook: count("PACKED"),
    soldOut: stock.restock.filter((r) => r.stock === 0).length,
    runningLow: stock.restock.filter((r) => r.stock > 0).length,
    cashPending: cod.cashPending,
  };
}

/** How long a day's summary counts as sent: past the end of its day. */
const SENT_FOR_MS = 36 * 3_600_000;

/**
 * Emails today's summary to every active Owner who has finished 2FA setup, one message each (no
 * Owner sees another's address). Each Owner is claimed for the day, so a later run reaches only
 * the Owners who were missed (SMTP has no idempotency key to rely on). One still being sent by another
 * run counts as failed: that run may have died, and the job runs again half an hour later.
 */
export async function sendDailySummary(now = new Date()) {
  const owners = await db.staffUser.findMany({ where: { role: "OWNER", isActive: true, twoFactorEnabled: true }, select: { id: true, email: true } });
  const phones = summaryRecipients(process.env.SUMMARY_WHATSAPP_TO);
  if (owners.length === 0 && phones.length === 0) return { recipients: 0, sent: 0, skipped: 0, failed: 0, whatsapp: { recipients: 0, sent: 0, skipped: 0, failed: 0 } };
  const data = await collectDailySummary(now);
  const whatsapp = await sendSummaryOnWhatsApp(data, phones);
  const email = renderDailySummary(data, siteUrl());
  const results: Awaited<ReturnType<typeof sendOnce>>[] = [];
  for (const owner of owners) {
    results.push(await sendOnce("summary:email", `${data.day}:${owner.id}`, SENT_FOR_MS, () => sendEmail({ to: owner.email, ...email, idempotencyKey: `daily-summary/${data.day}/${owner.id}` })));
  }
  const tally = (r: (typeof results)[number]) => results.filter((x) => x === r).length;
  return { recipients: owners.length, sent: tally("sent"), skipped: tally("skipped") + tally("already"), failed: tally("failed") + tally("busy"), whatsapp };
}

/**
 * The same summary on WhatsApp, to each number in SUMMARY_WHATSAPP_TO (the `daily_summary`
 * template). Each number is claimed for the day first (in Postgres, so it holds across instances),
 * so a job that runs twice never sends twice; a send that failed is tried again. Without WhatsApp
 * keys a deployed site skips it.
 */
async function sendSummaryOnWhatsApp(data: DailySummary, phones: string[]) {
  const tally = { recipients: phones.length, sent: 0, skipped: 0, failed: 0 };
  if (phones.length === 0) return tally;
  const values = summaryTemplateValues(data);
  for (const [i, phone] of phones.entries()) {
    // Without ORDER_LINK_SECRET there is no safe hash: its place in the list, never part of the number.
    const key = hashedKey("summary-phone", phone) ?? `place-${i + 1}`;
    const outcome = await sendOnce("summary:whatsapp", `${data.day}:${key}`, SENT_FOR_MS, async () => {
      const result = await sendNamedTemplate(phone, process.env.WHATSAPP_TEMPLATE_SUMMARY || SUMMARY_TEMPLATE, values, "summary");
      if (result.ok) return "sent";
      if (result.skipped) return "skipped";
      console.error("Daily summary on WhatsApp failed", result.error);
      return "failed";
    });
    tally[outcome === "already" ? "skipped" : outcome === "busy" ? "failed" : outcome]++;
  }
  return tally;
}
