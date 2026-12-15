import "server-only";
import { scriptedReply } from "./script";

/**
 * The model behind the shopping assistant, chosen by settings so it can change without code:
 * - `groq` (default when ASSISTANT_API_KEY is set): Groq's OpenAI-compatible API.
 * - `openai`: any other OpenAI-compatible chat API at ASSISTANT_BASE_URL (OpenAI, OpenRouter, a
 *   paid fallback).
 * - `script`: a fixed, keyword-driven stand-in for tests and local work with no key. Refused on the
 *   production deployment.
 * No provider (no key) means the assistant is switched off and the shop hides its buttons.
 */

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: ToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
export type ToolSpec = { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } };
export type Completion = { content: string | null; toolCalls: ToolCall[] };

export type Provider = { name: string; complete(messages: ChatMessage[], tools: ToolSpec[], signal?: AbortSignal): Promise<Completion> };

/** The provider said no for now (rate limit, overload): the shop says the assistant is busy. */
export class AssistantBusy extends Error {}

const DEFAULTS = {
  groq: { baseUrl: "https://api.groq.com/openai/v1", model: "openai/gpt-oss-120b" },
  openai: { baseUrl: "https://api.openai.com/v1", model: "gpt-5.4-mini" },
} as const;

/** Longest a single model call may take before the shopper is told to try again. */
const TIMEOUT_MS = 20_000;
const MAX_REPLY_TOKENS = 1000;

function httpProvider(name: string, baseUrl: string, model: string, apiKey: string): Provider {
  return {
    name,
    async complete(messages, tools, signal) {
      // Open models now and then write a tool call the API refuses (400 "tool_use_failed"), and a
      // server can stumble (5xx): up to two more tries settle nearly all of these.
      for (let attempt = 1; ; attempt++) {
        const res = await fetch(`${baseUrl.replace(/\/$/, "")}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            messages,
            tools,
            tool_choice: "auto",
            temperature: 0.3,
            max_completion_tokens: MAX_REPLY_TOKENS,
            // gpt-oss models think before answering, out of the same budget; on "low" they leave room
            // for the reply (with more, a long think can end with nothing said).
            ...(/gpt-oss/.test(model) ? { reasoning_effort: "low" } : {}),
          }),
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
          cache: "no-store",
        });
        if (res.status === 429 || res.status === 503) throw new AssistantBusy(`${name} ${res.status}`);
        if (!res.ok) {
          const body = (await res.text()).slice(0, 300);
          if (attempt < 3 && (res.status >= 500 || /tool_use_failed|failed_generation/.test(body))) continue;
          throw new Error(`${name} answered ${res.status}: ${body}`);
        }
        const data = (await res.json()) as { choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[] };
        const message = data.choices?.[0]?.message;
        if (!message) throw new Error(`${name} sent no message`);
        const toolCalls = (message.tool_calls ?? []).filter((c) => c?.type === "function" && c.function?.name);
        // Nothing said and nothing asked (it ran out of room thinking): ask once more.
        if (!message.content?.trim() && !toolCalls.length && attempt < 3) continue;
        return { content: message.content ?? null, toolCalls };
      }
    },
  };
}

const scriptProvider: Provider = { name: "script", complete: async (messages) => scriptedReply(messages) };

/** The configured provider, or null when the assistant is switched off. */
export function assistantProvider(env: Record<string, string | undefined> = process.env): Provider | null {
  const kind = env.ASSISTANT_PROVIDER || (env.ASSISTANT_API_KEY ? "groq" : "");
  if (kind === "script") return env.VERCEL_ENV === "production" ? null : scriptProvider;
  if (kind !== "groq" && kind !== "openai") return null;
  const key = env.ASSISTANT_API_KEY;
  if (!key) return null;
  const defaults = DEFAULTS[kind];
  return httpProvider(kind, env.ASSISTANT_BASE_URL || defaults.baseUrl, env.ASSISTANT_MODEL || defaults.model, key);
}

/** Whether the shop should offer the assistant at all. */
export const assistantEnabled = () => assistantProvider() !== null;
