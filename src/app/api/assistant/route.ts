import * as Sentry from "@sentry/nextjs";
import { z } from "zod";
import { createLimiter } from "@/lib/analytics/limiter";
import { AssistantBusy, assistantProvider } from "@/lib/assistant/provider";
import { answer } from "@/lib/assistant/run";
import { runTool, TOOL_SPECS } from "@/lib/assistant/tools";
import { ASSISTANT_LIMITS, type AssistantAction, type AssistantEvent } from "@/lib/assistant/types";
import { clientKey } from "@/lib/client-key";
import { contactFrom, whatsappLink } from "@/lib/contact";
import { takeLimits } from "@/lib/rate-limit";
import { getStoreSettings } from "@/lib/settings";

/**
 * The shopping assistant (see `src/lib/assistant/`). Public, so it trusts nothing it is sent:
 * same-origin browsers only, a size cap, a strict body, a burst limit per address in memory, and
 * daily limits per address and for the whole shop in Postgres (the shop-wide one is the spending
 * cap). Conversations are not stored: the browser keeps them and sends the recent turns back.
 * Answers stream as one JSON object per line: status lines while tools run, then the answer.
 */

const MAX_BODY = 16_000;
const DAY = 24 * 60 * 60 * 1000;
const burst = createLimiter({ limit: 10, windowMs: 60_000 });

const bodySchema = z
  .object({
    messages: z
      .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(ASSISTANT_LIMITS.message * 3) }).strict())
      .min(1)
      .max(40),
  })
  .strict();

const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });

function sameOrigin(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

async function personAction(): Promise<AssistantAction> {
  const { whatsapp } = contactFrom((await getStoreSettings()).shop);
  return whatsapp ? { kind: "whatsapp", href: whatsappLink(whatsapp.e164, "Hello ZIVAN, I have a question from the website.") } : { kind: "page", href: "/contact", label: "Contact us" };
}

/** What the panel needs before the first question: whether it is on, and the way to a person. */
export async function GET() {
  if (!assistantProvider()) return json({ enabled: false, person: await personAction() });
  return json({ enabled: true, person: await personAction() });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Not allowed." }, 403);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "Send JSON." }, 415);
  if (Number(request.headers.get("content-length") ?? "0") > MAX_BODY) return json({ error: "Too long." }, 413);
  const provider = assistantProvider();
  if (!provider) return json({ error: "The assistant is switched off." }, 503);

  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ error: "Too long." }, 413);
  let parsed;
  try {
    parsed = bodySchema.safeParse(JSON.parse(raw));
  } catch {
    return json({ error: "Not valid JSON." }, 400);
  }
  if (!parsed.success) return json({ error: "Not a conversation." }, 400);
  const turns = parsed.data.messages.slice(-ASSISTANT_LIMITS.history);
  const question = turns[turns.length - 1];
  if (question.role !== "user" || question.content.length > ASSISTANT_LIMITS.message) return json({ error: "Ask a question of up to 500 characters." }, 400);

  const address = await clientKey();
  if (address && !burst.take(address)) return json({ error: "You're asking quickly. Please wait a moment." }, 429);
  const dailyShop = Number(process.env.ASSISTANT_DAILY_LIMIT) || 1500;
  const allowed = await takeLimits(
    ...(address ? [["assistant", address, { limit: 80, windowMs: DAY }] as [string, string, { limit: number; windowMs: number }]] : []),
    ["assistant-shop", "all", { limit: dailyShop, windowMs: DAY }],
  );
  if (!allowed) return json({ error: "The assistant has answered all it can for today. Our team is on WhatsApp.", person: await personAction() }, 429);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: AssistantEvent) => controller.enqueue(encoder.encode(`${JSON.stringify(e)}\n`));
      try {
        const { blocked, rounds, ...reply } = await answer(turns, { provider, tools: TOOL_SPECS, runTool, emit: send, signal: request.signal });
        // Counts only, never the conversation: how often the guard steps in, and how hard the model worked.
        if (blocked.length) console.warn(`[assistant] guard replaced a reply (${blocked.length} unbacked numbers, ${rounds} rounds)`);
        // Outside production the answer also says what the guard blocked, for the evaluation report.
        send(process.env.VERCEL_ENV === "production" ? reply : { ...reply, debug: { blocked, rounds } });
      } catch (e) {
        const busy = e instanceof AssistantBusy;
        // A failed answer is an error to look at (Sentry, scrubbed of personal data); a busy provider
        // is the free tier's limit and only logged, or a busy day would flood the alerts.
        if (busy) console.warn("[assistant] provider busy");
        else if (!request.signal.aborted) {
          // The server log too: Sentry is off without a DSN (local work), and an error must never vanish.
          console.error("[assistant] answer failed:", e instanceof Error ? e.message.slice(0, 500) : e);
          Sentry.captureException(e, { tags: { area: "assistant", provider: provider.name } });
        }
        send({
          type: "error",
          text: busy ? "I'm busy right now. Please try again in a minute, or message our team." : "Sorry, I couldn't answer that just now. Please try again, or message our team.",
          actions: [await personAction()],
        });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { ...headers, "Content-Type": "application/x-ndjson; charset=utf-8" } });
}
