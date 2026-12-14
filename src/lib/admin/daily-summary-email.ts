import { formatPKR } from "@/lib/money";

/**
 * The 9 pm summary for Owners, as HTML and plain text. Pure, so it is tested without a database.
 * Holds counts and piece names only: no customer names, phones or addresses, since email leaves
 * the shop's systems. Every value from the database is HTML-escaped.
 */

export type DailySummary = {
  day: string; // YYYY-MM-DD, Pakistan time
  sales: number;
  salesBefore: number;
  orders: number;
  ordersBefore: number;
  cancelled: number;
  returned: number;
  top: { name: string; units: number; sales: number }[];
  toConfirm: number;
  overdue: number;
  toPack: number;
  toBook: number;
  soldOut: number;
  runningLow: number;
  cashPending: { orders: number; amount: number };
};

// Email clients ignore CSS variables, so the brand tokens from globals.css are repeated here.
const C = { ink: "#111111", paper: "#ffffff", ivory: "#f7f4ef", stone: "#6b6660", line: "#e6e1d9", alert: "#9b2c2c" };

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Strips line breaks and control characters, so a value can never start a new header line. */
const oneLine = (value: string) => value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();

const num = new Intl.NumberFormat("en-PK");
const longDay = (day: string) => new Intl.DateTimeFormat("en-PK", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));

function versus(now: number, before: number, money: boolean) {
  if (now === before) return "same as yesterday";
  const fmt = (v: number) => (money ? formatPKR(v) : num.format(v));
  return `${fmt(before)} yesterday`;
}

export function renderDailySummary(s: DailySummary, siteUrl: string) {
  const base = siteUrl.replace(/\/+$/, "");
  const subject = oneLine(`ZIVAN today: ${formatPKR(s.sales)} from ${num.format(s.orders)} ${s.orders === 1 ? "order" : "orders"}`);
  const needs = [
    s.toConfirm ? `${num.format(s.toConfirm)} to confirm${s.overdue ? ` (${num.format(s.overdue)} waiting over a day)` : ""}` : null,
    s.toPack ? `${num.format(s.toPack)} to pack` : null,
    s.toBook ? `${num.format(s.toBook)} to book with a courier` : null,
    s.soldOut ? `${num.format(s.soldOut)} ${s.soldOut === 1 ? "size" : "sizes"} sold out` : null,
    s.runningLow ? `${num.format(s.runningLow)} running low` : null,
  ].filter((x): x is string => x !== null);

  const figures: [string, string, string][] = [
    ["Sales", formatPKR(s.sales), versus(s.sales, s.salesBefore, true)],
    ["Orders", num.format(s.orders), versus(s.orders, s.ordersBefore, false)],
    ["Cancelled", num.format(s.cancelled), ""],
    ["Came back", num.format(s.returned), ""],
    ["Cash with couriers", formatPKR(s.cashPending.amount), `${num.format(s.cashPending.orders)} delivered orders not yet paid out`],
  ];

  const text = [
    `ZIVAN, ${longDay(s.day)}`,
    "",
    ...figures.map(([label, value, note]) => `${label}: ${value}${note ? ` (${note})` : ""}`),
    "",
    s.top.length ? "Best sellers today:" : "No pieces sold today.",
    ...s.top.map((t, i) => `${i + 1}. ${oneLine(t.name)}: ${num.format(t.units)} sold, ${formatPKR(t.sales)}`),
    "",
    needs.length ? `Needs attention: ${needs.join(", ")}.` : "Nothing waiting on the team.",
    "",
    `Sales dashboard: ${base}/admin/sales`,
    `Orders: ${base}/admin/orders`,
    "",
    "You get this because you are an Owner on the ZIVAN staff dashboard.",
  ].join("\n");

  const cell = `padding:10px 0;border-bottom:1px solid ${C.line};font-size:14px;`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:${C.ivory};color:${C.ink};font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.ivory};padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${C.paper};border:1px solid ${C.line};padding:28px;">
<tr><td>
<img src="${escapeHtml(base)}/brand/zivan-wordmark.png" width="112" alt="ZIVAN" style="display:block;border:0;">
<h1 style="font-size:22px;font-weight:normal;margin:24px 0 4px;">Today at the shop</h1>
<p style="margin:0 0 16px;color:${C.stone};font-size:14px;">${escapeHtml(longDay(s.day))}, up to 9 pm</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${figures
  .map(
    ([label, value, note]) =>
      `<tr><td style="${cell}color:${C.stone};">${escapeHtml(label)}</td><td align="right" style="${cell}"><strong style="font-size:16px;">${escapeHtml(value)}</strong>${note ? `<br><span style="color:${C.stone};font-size:12px;">${escapeHtml(note)}</span>` : ""}</td></tr>`,
  )
  .join("\n")}
</table>
<h2 style="font-size:16px;font-weight:normal;margin:24px 0 8px;">Best sellers today</h2>
${
  s.top.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${s.top
        .map((t) => `<tr><td style="${cell}">${escapeHtml(t.name)}</td><td align="right" style="${cell}white-space:nowrap;">${num.format(t.units)} sold · ${escapeHtml(formatPKR(t.sales))}</td></tr>`)
        .join("")}</table>`
    : `<p style="margin:0;color:${C.stone};font-size:14px;">No pieces sold today.</p>`
}
<h2 style="font-size:16px;font-weight:normal;margin:24px 0 8px;">Needs attention</h2>
${
  needs.length
    ? `<ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.6;">${needs.map((n) => `<li${n.includes("over a day") || n.includes("sold out") ? ` style="color:${C.alert};"` : ""}>${escapeHtml(n)}</li>`).join("")}</ul>`
    : `<p style="margin:0;color:${C.stone};font-size:14px;">Nothing waiting on the team.</p>`
}
<p style="margin:28px 0 0;"><a href="${escapeHtml(base)}/admin/sales" style="display:inline-block;background:${C.ink};color:${C.paper};text-decoration:none;padding:12px 20px;font-size:14px;">Open the sales dashboard</a></p>
<p style="margin:24px 0 0;color:${C.stone};font-size:12px;">You get this because you are an Owner on the ZIVAN staff dashboard.</p>
</td></tr></table>
</td></tr></table>
</body></html>`;

  return { subject, html, text };
}
