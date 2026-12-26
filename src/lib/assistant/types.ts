import type { JewelShape, Line } from "@/lib/catalog-types";

/**
 * What the assistant's answer stream carries to the shop's chat panel. Product cards are drawn from
 * live catalog data on the server, never from the model's words, so a price on a card is always
 * the shop's own.
 */

export type AssistantCard = {
  id: string;
  slug: string;
  line: Line;
  category: string;
  name: string;
  shape: JewelShape;
  material: string;
  priceMinor: number;
  compareAtMinor?: number;
  /** Options cost different amounts: the price is where they start. */
  priceFrom?: true;
  stock: number;
  photo?: { key: string; alt: string };
  /** Purchasable variants; more than one means the shopper picks one before adding. */
  variants: { id: string; label: string | null; full?: string; stock: number; priceMinor?: number }[];
  /** What they pick: "Size", "Colour"… */
  optionName?: string;
};

/** Buttons the assistant may show under an answer. Links are fixed by the server. */
export type AssistantAction = { kind: "track" } | { kind: "whatsapp"; href: string | null } | { kind: "page"; href: string; label: string };

export type AssistantEvent =
  | { type: "status"; text: string }
  | { type: "answer"; text: string; cards: AssistantCard[]; actions: AssistantAction[]; debug?: { blocked: string[]; rounds: number } }
  | { type: "error"; text: string; actions: AssistantAction[] };

/** One turn as the panel keeps it (in the browser only) and sends back for context. */
export type AssistantTurn = { role: "user" | "assistant"; content: string };

export const ASSISTANT_LIMITS = {
  /** Longest message a shopper may type. */
  message: 500,
  /** Turns of earlier conversation sent with each question. */
  history: 10,
  /** Product cards under one answer. */
  cards: 6,
} as const;
