"use server";

import { updateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/catalog";
import { parseRupees } from "@/lib/admin/product-input";
import { RATE_MAX, RATE_MIN, TOLA_GRAMS, setSilverRate } from "@/lib/admin/silver";
import { db } from "@/lib/db";
import { formatPKR } from "@/lib/money";
import { requireStaff } from "@/lib/staff/session";

export type SilverRateState = { error?: string; confirm?: string; confirmFor?: string; saved?: string; value?: string; unit?: string };

export async function setSilverRateAction(_prev: SilverRateState, form: FormData): Promise<SilverRateState> {
  const staff = await requireStaff("silver.set");
  const value = String(form.get("rate") ?? "");
  const unit = form.get("unit") === "tola" ? "tola" : "gram";
  const amount = parseRupees(value);
  if (amount === null || !Number.isFinite(amount) || amount <= 0) return { error: "Enter the rate in rupees, like 260 a gram.", value, unit };
  const perGram = Math.round(unit === "tola" ? amount / TOLA_GRAMS : amount);
  if (perGram < RATE_MIN || perGram > RATE_MAX) {
    return { error: `That works out to ${formatPKR(perGram)} a gram, which looks wrong. Check the number and whether it is per gram or per tola.`, value, unit };
  }

  const previous = await db.silverRate.findFirst({ orderBy: { createdAt: "desc" } });
  const swing = previous ? Math.abs(perGram - previous.ratePaisaPerGram) / previous.ratePaisaPerGram : 0;
  if (swing > 0.2 && form.get("confirmed") !== String(perGram)) {
    return {
      confirm: `That is a ${Math.round(swing * 100)}% change from ${formatPKR(previous!.ratePaisaPerGram)} a gram. Save it anyway?`,
      confirmFor: String(perGram),
      value,
      unit,
    };
  }

  const { changed } = await setSilverRate(staff, perGram);
  updateTag(CATALOG_TAG);
  return { saved: `Saved ${formatPKR(perGram)} a gram. ${changed} ${changed === 1 ? "price" : "prices"} updated on the shop.` };
}
