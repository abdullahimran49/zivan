"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useId, useRef, useState } from "react";
import { ArrowUp, MessageCircle, Package, RotateCcw, Sparkles, X } from "lucide-react";
import { track } from "@/components/analytics/track";
import { updateBag } from "@/components/bag/bag-store";
import { JewelPlaceholder } from "@/components/ui/jewel-placeholder";
import { isShopPath } from "@/lib/assistant/guard";
import { ASSISTANT_LIMITS, type AssistantAction, type AssistantCard } from "@/lib/assistant/types";
import { addToBag, itemCount } from "@/lib/bag";
import { productHref } from "@/lib/catalog-types";
import { photoUrl } from "@/lib/media/url";
import { formatPKR } from "@/lib/money";
import { ask, closeAssistant, newConversation, useAssistant, type Entry } from "./assistant-store";

/** Questions shoppers really ask a jewelry shop, as one-tap starts. */
export const STARTERS = ["Gifts under Rs 5,000", "Show me silver jhumka", "What's my ring size?", "Delivery to Lahore", "Does silver tarnish?", "Ammi ke liye tohfa"];

/**
 * The shopping assistant's panel: a native modal <dialog> (focus stays inside, Escape closes it,
 * focus returns to what opened it), full screen on phones and a side panel on larger screens.
 * Answers come with product cards drawn from live data and can add straight to the bag.
 */
export function AssistantDialog() {
  const { open } = useAssistant();
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // With a mouse, straight into the question box. On touch screens the keyboard would cover the
      // suggestions, so focus stays at the top of the panel until the shopper taps the box.
      if (window.matchMedia("(pointer: fine)").matches) d.querySelector("textarea")?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);
  // Following a link from an answer (a piece, a policy page) closes the panel. Only a real change of
  // page: closing on first mount would swallow a tap on "Ask ZIVAN" made before this panel loaded.
  const shownPath = useRef(pathname);
  useEffect(() => {
    if (shownPath.current === pathname) return;
    shownPath.current = pathname;
    closeAssistant();
  }, [pathname]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="assistant-title"
      onClose={closeAssistant}
      onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      className="m-0 ml-auto h-dvh max-h-none w-full max-w-lg overflow-hidden bg-paper p-0 text-ink backdrop:bg-ink/40 open:flex open:animate-slide-in open:flex-col"
    >
      {open && <Panel onClose={() => dialog.current?.close()} />}
    </dialog>
  );
}

function usePerson() {
  const [person, setPerson] = useState<AssistantAction | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/assistant", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.person && setPerson(d.person))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return person;
}

function Panel({ onClose }: { onClose: () => void }) {
  const { entries, status, busy } = useAssistant();
  const person = usePerson();
  const id = useId();
  const [draft, setDraft] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const latest = useRef<HTMLLIElement>(null);

  // A new answer is shown from its start (its words, then the pieces); anything else keeps the end in
  // view. Only the conversation scrolls (scrollIntoView would also scroll the dialog box itself).
  const lastRole = entries.at(-1)?.role;
  useEffect(() => {
    const box = log.current;
    if (!box) return;
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    const answer = lastRole === "assistant" && !status ? latest.current : null;
    const top = answer ? box.scrollTop + answer.getBoundingClientRect().top - box.getBoundingClientRect().top - 16 : box.scrollHeight;
    box.scrollTo({ top, behavior });
  }, [entries.length, lastRole, status]);

  const send = (text: string) => {
    if (!text.trim() || busy) return;
    void ask(text);
    setDraft("");
    input.current?.focus();
  };

  return (
    <>
      <div className="flex items-center gap-3 border-b border-line px-5 py-3">
        <Sparkles className="h-5 w-5 shrink-0 text-gold" strokeWidth={1.5} aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 id="assistant-title" className="font-display text-2xl leading-tight">
            Ask ZIVAN
          </h2>
          <p className="text-xs text-stone">AI assistant. Answers can be wrong; prices on the pieces are live.</p>
        </div>
        {entries.length > 0 && (
          <button type="button" onClick={newConversation} disabled={busy} className="flex h-11 w-11 items-center justify-center text-ink hover:bg-ivory disabled:opacity-40" aria-label="Start a new conversation">
            <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden />
          </button>
        )}
        <button type="button" onClick={onClose} className="-mr-2 flex h-11 w-11 items-center justify-center text-ink hover:bg-ivory" aria-label="Close the assistant">
          <X className="h-5 w-5" strokeWidth={1.5} aria-hidden />
        </button>
      </div>

      <div ref={log} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5" role="log" aria-live="polite" aria-relevant="additions" aria-label="Conversation" tabIndex={0}>
        {entries.length === 0 ? (
          <Welcome onPick={send} />
        ) : (
          <ol className="space-y-6">
            {entries.map((e, i) => (
              <li key={e.id} ref={i === entries.length - 1 ? latest : undefined}>{e.role === "user" ? <UserMessage text={e.text} /> : <AssistantMessage entry={e} />}</li>
            ))}
          </ol>
        )}
        {status && (
          <p className="mt-6 flex items-center gap-2 text-sm text-stone" role="status">
            <span className="h-2 w-2 rounded-full bg-gold motion-safe:animate-pulse" aria-hidden />
            {status}
          </p>
        )}
      </div>

      <form
        className="border-t border-line px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <label htmlFor={`${id}-q`} className="sr-only">
          Ask about pieces, gifts, sizes or delivery
        </label>
        <div className="flex items-end gap-2 border border-line bg-paper focus-within:border-ink">
          <textarea
            ref={input}
            id={`${id}-q`}
            rows={1}
            value={draft}
            maxLength={ASSISTANT_LIMITS.message}
            enterKeyHint="send"
            placeholder="Ask about pieces, gifts, sizes…"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(draft);
              }
            }}
            className="max-h-32 min-h-12 w-full resize-none bg-transparent px-4 py-3 text-base text-ink placeholder:text-stone focus:outline-none [field-sizing:content]"
          />
          <button type="submit" disabled={busy || !draft.trim()} className="m-1 flex h-10 w-10 shrink-0 items-center justify-center bg-ink text-paper transition-colors hover:bg-ink-soft disabled:bg-line disabled:text-stone" aria-label="Send">
            <ArrowUp className="h-5 w-5" strokeWidth={1.5} aria-hidden />
          </button>
        </div>
        {person && (
          <p className="mt-2 text-center text-xs text-stone">
            Prefer a person?{" "}
            <ActionLink action={person} className="text-ink underline underline-offset-4">
              {person.kind === "whatsapp" ? "Message our team on WhatsApp" : "Contact us"}
            </ActionLink>
          </p>
        )}
      </form>
    </>
  );
}

function Welcome({ onPick }: { onPick: (q: string) => void }) {
  return (
    <div>
      <p className="font-display text-2xl text-ink">Hello. What are you looking for?</p>
      <p className="mt-2 text-sm text-stone">Describe a piece, a gift or a budget, in English, Roman Urdu or Urdu. I can also help with sizes, care and delivery.</p>
      <p className="label mt-8 text-stone" id="assistant-starters">
        Try asking
      </p>
      <ul className="mt-3 flex flex-wrap gap-2" aria-labelledby="assistant-starters">
        {STARTERS.map((s) => (
          <li key={s}>
            <button type="button" onClick={() => onPick(s)} className="inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm text-ink transition-colors hover:border-ink">
              {s}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UserMessage({ text }: { text: string }) {
  return (
    <div className="flex justify-end">
      <p className="max-w-[85%] whitespace-pre-wrap break-words bg-ivory px-4 py-3 text-sm text-ink">
        <span className="sr-only">You: </span>
        {text}
      </p>
    </div>
  );
}

function AssistantMessage({ entry }: { entry: Extract<Entry, { role: "assistant" }> }) {
  return (
    <div className={entry.failed ? "border-l-2 border-alert pl-3" : undefined}>
      <span className="sr-only">ZIVAN assistant: </span>
      <Reply text={entry.text} />
      {entry.cards.length > 0 && (
        <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-6" aria-label="Pieces found">
          {entry.cards.map((c) => (
            <li key={c.id}>
              <PieceCard card={c} />
            </li>
          ))}
        </ul>
      )}
      {entry.actions.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {entry.actions.map((a) => (
            <ActionLink key={a.kind} action={a} className="label inline-flex min-h-11 items-center gap-2 border border-ink px-4 text-ink transition-colors hover:bg-ink hover:text-paper">
              {a.kind === "track" ? (
                <>
                  <Package className="h-4 w-4" strokeWidth={1.5} aria-hidden /> Track your order
                </>
              ) : a.kind === "whatsapp" ? (
                <>
                  <MessageCircle className="h-4 w-4" strokeWidth={1.5} aria-hidden /> Message us on WhatsApp
                </>
              ) : (
                a.label
              )}
            </ActionLink>
          ))}
        </div>
      )}
    </div>
  );
}

function ActionLink({ action, className, children }: { action: AssistantAction; className: string; children: React.ReactNode }) {
  if (action.kind === "whatsapp") {
    if (!action.href) return null;
    return (
      <a href={action.href} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
        <span className="sr-only"> (opens WhatsApp)</span>
      </a>
    );
  }
  return (
    <Link href={action.kind === "track" ? "/track" : action.href} className={className}>
      {children}
    </Link>
  );
}

/** Inline formatting the assistant may use: **bold** and [links](/on-the-shop). Everything else is text. */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return (
    <>
      {parts.map((p, i) => {
        const bold = /^\*\*([^*]+)\*\*$/.exec(p);
        if (bold) return <strong key={i}>{bold[1]}</strong>;
        const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(p);
        if (link && isShopPath(link[2]))
          return (
            <Link key={i} href={link[2]} className="underline underline-offset-4">
              {link[1]}
            </Link>
          );
        return <Fragment key={i}>{link ? link[1] : p}</Fragment>;
      })}
    </>
  );
}

/** Paragraphs and "- " lists. */
function Reply({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-3 text-sm leading-relaxed text-ink" dir="auto">
      {blocks.map((block, i) => {
        const lines = block.split("\n");
        if (lines.every((l) => /^\s*[-*•]\s+/.test(l)))
          return (
            <ul key={i} className="list-disc space-y-1 pl-5">
              {lines.map((l, j) => (
                <li key={j}>
                  <Inline text={l.replace(/^\s*[-*•]\s+/, "")} />
                </li>
              ))}
            </ul>
          );
        return (
          <p key={i} className="whitespace-pre-line">
            <Inline text={block} />
          </p>
        );
      })}
    </div>
  );
}

function PieceCard({ card }: { card: AssistantCard }) {
  const sized = card.variants.length > 1;
  const choice = (card.optionName ?? "Size").toLowerCase();
  const id = useId();
  const [size, setSize] = useState("");
  const [note, setNote] = useState<"added" | "pick" | "max" | null>(null);
  const href = productHref(card);

  const add = () => {
    const variant = sized ? card.variants.find((v) => v.id === size) : card.variants.find((v) => v.stock > 0);
    if (!variant) return setNote("pick");
    let added = false;
    updateBag((bag) => {
      const before = itemCount(bag);
      const next = addToBag(
        bag,
        {
          variantId: variant.id,
          quantity: 1,
          snapshot: { productId: card.id, name: card.name, href, line: card.line, shape: card.shape, variantLabel: sized ? (variant.full ?? (variant.label ? `Size ${variant.label}` : null)) : null, priceMinor: variant.priceMinor ?? card.priceMinor, photo: card.photo?.key },
        },
        variant.stock,
      );
      added = itemCount(next) > before;
      return next;
    });
    if (added) track("add_to_cart", { productId: card.id });
    setNote(added ? "added" : "max");
  };

  return (
    <div>
      <Link href={href} className="group block">
        <div className="relative aspect-square overflow-hidden bg-ivory">
          {card.photo ? (
            // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP from R2 (see CLAUDE.md)
            <img src={photoUrl(card.photo.key, 480)} alt={card.photo.alt} width={240} height={240} loading="lazy" decoding="async" className="h-full w-full object-cover transition-opacity group-hover:opacity-90" />
          ) : (
            <JewelPlaceholder shape={card.shape} line={card.line} label={card.name} className="absolute inset-0" />
          )}
        </div>
        <p className="mt-2 font-display text-lg leading-snug text-ink group-hover:underline group-hover:underline-offset-4">{card.name}</p>
      </Link>
      <p className="mt-0.5 line-clamp-1 text-xs text-stone">{card.material}</p>
      <p className="mt-1 text-sm text-ink">
        {card.priceFrom && "From "}
        {formatPKR(card.priceMinor)}
        {card.compareAtMinor && card.compareAtMinor > card.priceMinor && (
          <s className="ml-2 text-stone">
            <span className="sr-only">was </span>
            {formatPKR(card.compareAtMinor)}
          </s>
        )}
      </p>
      {card.stock === 0 ? (
        <p className="mt-2 text-xs text-stone">Sold out</p>
      ) : (
        <div className="mt-2 space-y-2">
          {sized && (
            <>
              <label htmlFor={`${id}-size`} className="sr-only">
                {card.optionName ?? "Size"} for {card.name}
              </label>
              <select
                id={`${id}-size`}
                value={size}
                onChange={(e) => {
                  setSize(e.target.value);
                  setNote(null);
                }}
                className="h-11 w-full border border-line bg-paper px-2 text-sm text-ink focus:border-ink"
              >
                <option value="">Choose {choice}</option>
                {card.variants.map((v) => (
                  <option key={v.id} value={v.id} disabled={v.stock === 0}>
                    {v.label}
                    {card.priceFrom && v.priceMinor ? ` · ${formatPKR(v.priceMinor)}` : ""}
                    {v.stock === 0 ? " (sold out)" : ""}
                  </option>
                ))}
              </select>
            </>
          )}
          <button type="button" onClick={add} className="label min-h-11 w-full border border-ink px-2 text-ink transition-colors hover:bg-ink hover:text-paper">
            Add to bag<span className="sr-only">: {card.name}</span>
          </button>
          <p className="text-xs text-stone" aria-live="polite">
            {note === "added" && (
              <>
                Added.{" "}
                <Link href="/bag" className="text-ink underline underline-offset-4">
                  View bag
                </Link>
              </>
            )}
            {note === "pick" && <span className="text-alert">Choose a {choice} first.</span>}
            {note === "max" && "You have the most we can sell of this in your bag."}
          </p>
        </div>
      )}
    </div>
  );
}
