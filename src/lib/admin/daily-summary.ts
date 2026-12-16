import "server-only";
import { db } from "@/lib/db";
import { sendEmail, type SendResult } from "@/lib/email/resend";
import { siteUrl } from "@/lib/seo";
import { ORDER_RULES } from "./order-flow";
import { parsePeriod } from "./report-period";
import { codOperations, inventory, productPerformance, summary } from "./reports";
import { renderDailySummary, type DailySummary } from "./daily-summary-email";
import { SUMMARY_TEMPLATE, summaryRecipients, summaryTemplateValues } from "./daily-summary-whatsapp";
import { hashedKey } from "@/lib/client-key";
import { takeLimit } from "@/lib/rate-limit";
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

/**
 * Emails today's summary to every active Owner who has finished 2FA setup, one message each (no
 * Owner sees another's address). Keyed by day and recipient, so a retried run never sends twice.
 */
export async function sendDailySummary(now = new Date()) {
  const owners = await db.staffUser.findMany({ where: { role: "OWNER", isActive: true, twoFactorEnabled: true }, select: { id: true, email: true } });
  const phones = summaryRecipients(process.env.SUMMARY_WHATSAPP_TO);
  if (owners.length === 0 && phones.length === 0) return { recipients: 0, sent: 0, skipped: 0, failed: 0, whatsapp: { recipients: 0, sent: 0, skipped: 0, failed: 0 } };
  const data = await collectDailySummary(now);
  const whatsapp = await sendSummaryOnWhatsApp(data, phones);
  const email = renderDailySummary(data, siteUrl());
  const results: SendResult[] = [];
  for (const owner of owners) {
    results.push(await sendEmail({ to: owner.email, ...email, idempotencyKey: `daily-summary/${data.day}/${owner.id}` }));
  }
  const tally = (r: SendResult) => results.filter((x) => x === r).length;
  return { recipients: owners.length, sent: tally("sent"), skipped: tally("skipped"), failed: tally("failed"), whatsapp };
}

/**
 * The same summary on WhatsApp, to each number in SUMMARY_WHATSAPP_TO (the `daily_summary`
 * template). Each number is claimed for the day first (in Postgres, so it holds across instances),
 * so a job that runs twice never sends twice. Without WhatsApp keys a deployed site skips it.
 */
async function sendSummaryOnWhatsApp(data: DailySummary, phones: string[]) {
  const tally = { recipients: phones.length, sent: 0, skipped: 0, failed: 0 };
  if (phones.length === 0) return tally;
  const values = summaryTemplateValues(data);
  for (const phone of phones) {
    const key = hashedKey("summary-phone", phone) ?? phone.slice(-4);
    if (!(await takeLimit("summary:whatsapp", `${data.day}:${key}`, { limit: 1, windowMs: 36 * 3_600_000 }))) {
      tally.skipped++;
      continue;
    }
    const result = await sendNamedTemplate(phone, process.env.WHATSAPP_TEMPLATE_SUMMARY || SUMMARY_TEMPLATE, values, "summary");
    if (result.ok) tally.sent++;
    else if ("skipped" in result && result.skipped) tally.skipped++;
    else {
      tally.failed++;
      console.error("Daily summary on WhatsApp failed", result.error);
    }
  }
  return tally;
}
