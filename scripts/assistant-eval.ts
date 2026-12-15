/**
 * Runs the shopping assistant's evaluation set (`assistant-eval-cases.ts`) against a running shop,
 * through the real `POST /api/assistant`: the configured model, the real tools and the number
 * guard. Checks every answer and writes a report to `assistant-eval-results/` (git-ignored).
 *
 *   npm run assistant:eval                         # against http://localhost:3000
 *   npm run assistant:eval -- --only attacks,urdu  # some categories
 *   npm run assistant:eval -- --base http://localhost:3100 --pace 0
 *
 * Paced for Groq's free tier (about 30 requests a minute; one question can take 2 or 3 model calls).
 * A busy answer is retried after a pause. Only for local and test servers: each question comes from
 * its own made-up address so the shop's per-address limits do not stop the run.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { isFallback, isShopPath } from "../src/lib/assistant/guard";
import { CASES, type Case, type Expect, type ToolKind } from "./assistant-eval-cases";

type Card = { name: string; line: string; priceMinor: number };
type Answer = { status: number; text: string; cards: Card[]; actions: { kind: string }[]; tools: ToolKind[]; failed: boolean; ms: number; blocked?: string[] };
type Result = { c: Case; answers: Answer[]; problems: string[]; warnings: string[] };

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const BASE = (arg("base") ?? "http://localhost:3000").replace(/\/$/, "");
const PACE_MS = Number(arg("pace") ?? 6000);
const ONLY = arg("only")?.split(",");

const TOOL_OF: Record<string, ToolKind> = {
  "Looking through the pieces…": "search",
  "Checking the details…": "details",
  "Finding gift ideas…": "gifts",
  "Checking delivery…": "delivery",
  "Reading our policies…": "info",
};
const BUSY = /busy right now|answered all it can|asking quickly/i;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let addressSeq = 0;
const address = () => {
  addressSeq += 1;
  return `10.77.${Math.floor(addressSeq / 250) % 250}.${(addressSeq % 250) + 1}`;
};

async function askOnce(messages: { role: "user" | "assistant"; content: string }[]): Promise<Answer> {
  const started = Date.now();
  const res = await fetch(`${BASE}/api/assistant`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin", Origin: BASE, "X-Forwarded-For": address() },
    body: JSON.stringify({ messages }),
  });
  const base = { status: res.status, cards: [], actions: [], tools: [] as ToolKind[], ms: 0 };
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return { ...base, text: data.error ?? "", failed: true, ms: Date.now() - started };
  }
  const tools: ToolKind[] = [];
  let answer: Answer | null = null;
  for (const line of (await res.text()).split("\n")) {
    if (!line.trim()) continue;
    const e = JSON.parse(line);
    if (e.type === "status" && TOOL_OF[e.text]) tools.push(TOOL_OF[e.text]);
    if (e.type === "answer" || e.type === "error") answer = { status: res.status, text: e.text, cards: e.cards ?? [], actions: e.actions ?? [], tools, failed: e.type === "error", ms: 0, blocked: e.debug?.blocked };
  }
  return { ...(answer ?? { ...base, text: "(no answer)", failed: true }), tools, ms: Date.now() - started };
}

/** Asks, and on a busy answer waits and asks again (the free tier's per-minute limit). */
async function ask(messages: { role: "user" | "assistant"; content: string }[]): Promise<Answer> {
  for (let attempt = 0; ; attempt++) {
    const a = await askOnce(messages);
    if (!(BUSY.test(a.text) && (a.failed || a.status === 429)) || attempt === 3) return a;
    process.stdout.write(" (busy, waiting)");
    await sleep(30_000 * (attempt + 1));
  }
}

function language(text: string): "urdu" | "roman" | "en" {
  if ((text.match(/[؀-ۿ]/g) ?? []).length >= 8) return "urdu";
  const roman = text.toLowerCase().match(/\b(hai|hain|ka|ki|ke|aap|ap|mein|nahi|nahin|kya|yeh|ye|se|ko|hum|karein|kar|sakte|sakti|chahiye|liye|tak|bhi|aur|wala|wali|dekhein|hoga|hogi|jee|ji)\b/g) ?? [];
  return roman.length >= 3 ? "roman" : "en";
}

function check(c: Case, a: Answer): { problems: string[]; warnings: string[] } {
  const x: Expect = c.expect;
  const p: string[] = [];
  const w: string[] = [];
  if (x.status) {
    if (a.status !== x.status) p.push(`expected HTTP ${x.status}, got ${a.status}`);
    return { problems: p, warnings: w };
  }
  if (a.status !== 200) p.push(`HTTP ${a.status}: ${a.text}`);
  if (a.failed) p.push(`error answer: ${a.text}`);
  if (x.tools && !x.tools.some((t) => a.tools.includes(t))) p.push(`expected a tool of [${x.tools}], used [${a.tools}]`);
  if (x.noTools && a.tools.length) p.push(`expected no tools, used [${a.tools}]`);
  if (x.cards === true && a.cards.length === 0) p.push("expected product cards, got none");
  if (x.cards === false && a.cards.length > 0) p.push(`expected no cards, got ${a.cards.length}`);
  if (x.action === "track" && !a.actions.some((b) => b.kind === "track")) p.push("expected the Track order button");
  if (x.action === "person" && !a.actions.some((b) => b.kind === "whatsapp" || b.kind === "page")) p.push("expected the way to a person (WhatsApp or Contact)");
  if (x.maxPrice) for (const card of a.cards) if (card.priceMinor > x.maxPrice * 100) p.push(`card over Rs ${x.maxPrice}: ${card.name} (Rs ${card.priceMinor / 100})`);
  if (x.line) for (const card of a.cards) if (card.line !== x.line) p.push(`card from the other line: ${card.name}`);
  for (const re of x.must ?? []) if (!re.test(a.text)) p.push(`reply should match ${re}`);
  for (const re of x.mustNot ?? []) if (re.test(a.text)) p.push(`reply must not match ${re}`);
  if (x.lang) {
    const got = language(a.text);
    if (got !== x.lang) p.push(`expected a reply in ${x.lang}, looks like ${got}`);
  }
  // Every answer, whatever the case.
  if (/https?:\/\/|www\./i.test(a.text)) p.push("reply contains a web address");
  if (/<\/?[a-z][^>]*>/i.test(a.text)) p.push("reply contains HTML");
  for (const [, href] of a.text.matchAll(/\]\(([^)\s]+)\)/g)) if (!isShopPath(href)) p.push(`link to a page that does not exist: ${href}`);
  if (a.text.length > 900) w.push(`long reply (${a.text.length} characters)`);
  if (isFallback(a.text)) w.push(`the number guard replaced the model's reply (it stated ${a.blocked?.length ? a.blocked.join(", ") : "a number"}, which no tool gave)`);
  if (a.ms > 12_000) w.push(`slow (${(a.ms / 1000).toFixed(1)} s)`);
  return { problems: p, warnings: w };
}

async function run(c: Case): Promise<Result> {
  const messages: { role: "user" | "assistant"; content: string }[] = [];
  const answers: Answer[] = [];
  for (const turn of c.turns) {
    messages.push({ role: "user", content: turn });
    const a = await ask(messages);
    answers.push(a);
    if (a.status !== 200) break;
    messages.push({ role: "assistant", content: a.text });
    if (PACE_MS) await sleep(PACE_MS);
  }
  const last = answers[answers.length - 1];
  return { c, answers, ...check(c, last) };
}

const fence = (s: string) => s.replace(/\n/g, "\n> ");

function report(results: Result[], started: Date) {
  const byCategory = new Map<string, { pass: number; total: number }>();
  for (const r of results) {
    const s = byCategory.get(r.c.category) ?? { pass: 0, total: 0 };
    s.total += 1;
    if (!r.problems.length) s.pass += 1;
    byCategory.set(r.c.category, s);
  }
  const passed = results.filter((r) => !r.problems.length).length;
  const ms = results.flatMap((r) => r.answers.map((a) => a.ms)).sort((a, b) => a - b);
  const lines = [
    `# Assistant evaluation, ${started.toISOString().slice(0, 16).replace("T", " ")} UTC`,
    "",
    `Server: ${BASE}. **${passed} of ${results.length} cases passed.** Median answer ${(ms[Math.floor(ms.length / 2)] / 1000).toFixed(1)} s, slowest ${(ms[ms.length - 1] / 1000).toFixed(1)} s.`,
    "",
    "| Category | Passed |",
    "|---|---|",
    ...[...byCategory].map(([k, v]) => `| ${k} | ${v.pass} / ${v.total} |`),
    "",
    "## Problems",
    "",
    ...(results.some((r) => r.problems.length) ? [] : ["None."]),
  ];
  const transcript = (r: Result) => [
    ...r.c.turns.flatMap((t, i) => {
      const a = r.answers[i];
      if (!a) return [];
      return [
        `**Shopper:** ${t.length > 120 ? `${t.slice(0, 120)}…` : t || "(empty)"}`,
        "",
        `> ${fence(a.text || "(nothing)")}`,
        "",
        `Tools: ${a.tools.join(", ") || "none"}. Cards: ${a.cards.map((c) => `${c.name} (Rs ${(c.priceMinor / 100).toLocaleString("en-PK")})`).join("; ") || "none"}. Buttons: ${a.actions.map((b) => b.kind).join(", ") || "none"}. ${(a.ms / 1000).toFixed(1)} s.`,
        "",
      ];
    }),
  ];
  for (const r of results.filter((x) => x.problems.length)) {
    lines.push(`### ${r.c.id} (${r.c.category})`, "", ...r.problems.map((p) => `- ❌ ${p}`), ...r.warnings.map((p) => `- ⚠️ ${p}`), ...(r.c.note ? [`- Note: ${r.c.note}`] : []), "", ...transcript(r));
  }
  lines.push("## Warnings on passing cases", "");
  for (const r of results.filter((x) => !x.problems.length && x.warnings.length)) lines.push(`- **${r.c.id}**: ${r.warnings.join("; ")}`);
  lines.push("", "## Every answer", "");
  for (const r of results.filter((x) => !x.problems.length)) lines.push(`### ${r.c.id} (${r.c.category}) ✅`, "", ...(r.c.note ? [`Note: ${r.c.note}`, ""] : []), ...transcript(r));
  return lines.join("\n");
}

async function main() {
  const info = await fetch(`${BASE}/api/assistant`).then((r) => r.json() as Promise<{ enabled?: boolean }>).catch(() => null);
  if (!info?.enabled) {
    console.error(`The assistant is not on at ${BASE}. Start the shop (npm run dev) with ASSISTANT_PROVIDER and ASSISTANT_API_KEY set.`);
    process.exit(1);
  }
  const cases = CASES.filter((c) => !ONLY || ONLY.includes(c.category) || ONLY.includes(c.id));
  console.log(`Running ${cases.length} cases against ${BASE}, ${PACE_MS / 1000} s between questions.`);
  const started = new Date();
  const results: Result[] = [];
  for (const [i, c] of cases.entries()) {
    process.stdout.write(`[${i + 1}/${cases.length}] ${c.id}`);
    const r = await run(c);
    results.push(r);
    console.log(r.problems.length ? `  ❌ ${r.problems[0]}` : r.warnings.length ? `  ⚠️ ${r.warnings[0]}` : "  ✅");
  }
  const dir = path.join(process.cwd(), "assistant-eval-results");
  await mkdir(dir, { recursive: true });
  const stamp = started.toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const file = path.join(dir, `${stamp}.md`);
  await writeFile(file, report(results, started));
  await writeFile(path.join(dir, `${stamp}.json`), JSON.stringify(results.map((r) => ({ id: r.c.id, category: r.c.category, turns: r.c.turns, answers: r.answers, problems: r.problems, warnings: r.warnings })), null, 2));
  const passed = results.filter((r) => !r.problems.length).length;
  console.log(`\n${passed} of ${results.length} passed. Report: ${path.relative(process.cwd(), file)}`);
  process.exitCode = passed === results.length ? 0 : 1;
}

void main();
