import { describe, expect, it } from "vitest";
import { escapeHtml, renderDailySummary, type DailySummary } from "./daily-summary-email";

const base: DailySummary = {
  day: "2026-12-04",
  sales: 1_250_000,
  salesBefore: 900_000,
  orders: 5,
  ordersBefore: 5,
  cancelled: 1,
  returned: 0,
  top: [{ name: "Seher Jhumka", units: 3, sales: 750_000 }],
  toConfirm: 4,
  overdue: 1,
  toPack: 2,
  toBook: 0,
  soldOut: 1,
  runningLow: 0,
  cashPending: { orders: 3, amount: 600_000 },
};

describe("daily summary email", () => {
  it("escapes HTML in every value from the database", () => {
    expect(escapeHtml(`<img src=x onerror="alert('1')">&`)).toBe("&lt;img src=x onerror=&quot;alert(&#39;1&#39;)&quot;&gt;&amp;");
    const { html, text } = renderDailySummary({ ...base, top: [{ name: `<script>alert("x")</script>`, units: 1, sales: 100 }] }, "https://zivan.pk");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(text).toContain(`<script>alert("x")</script>`); // plain text is not HTML
  });

  it("keeps the subject on one line whatever the data", () => {
    const { subject } = renderDailySummary(base, "https://zivan.pk");
    expect(subject).not.toMatch(/[\r\n]/);
    expect(subject).toMatch(/^ZIVAN today: Rs\.? ?12,500 from 5 orders$/);
  });

  it("lists what needs attention, comparing with yesterday", () => {
    const { html, text } = renderDailySummary(base, "https://zivan.pk/");
    expect(text).toContain("Needs attention: 4 to confirm (1 waiting over a day), 2 to pack, 1 size sold out.");
    expect(text).toContain("Orders: 5 (same as yesterday)");
    expect(text).toContain("Sales dashboard: https://zivan.pk/admin/sales");
    expect(html).toContain('href="https://zivan.pk/admin/sales"');
    expect(html).toContain('alt="ZIVAN"');
  });

  it("says so on a quiet day", () => {
    const quiet = { ...base, sales: 0, orders: 0, top: [], toConfirm: 0, overdue: 0, toPack: 0, soldOut: 0 };
    const { text, subject } = renderDailySummary(quiet, "https://zivan.pk");
    expect(text).toContain("No pieces sold today.");
    expect(text).toContain("Nothing waiting on the team.");
    expect(subject).toContain("from 0 orders");
  });
});
