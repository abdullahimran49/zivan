import "server-only";
import { db } from "@/lib/db";
import { silverPrice } from "@/lib/money";
import { audit } from "@/lib/staff/audit";
import type { Staff } from "@/lib/staff/session";

export const TOLA_GRAMS = 11.664;
/** Sanity bounds for a rate per gram, in paisa: catches a per-tola price typed as per-gram. */
export const RATE_MIN = 50_00;
export const RATE_MAX = 5_000_00;

/**
 * Saves a new silver rate and reprices every silver-rate variant in the same transaction.
 * Orders already placed keep their frozen prices.
 */
export async function setSilverRate(staff: Staff, ratePaisaPerGram: number) {
  return db.$transaction(
    async (tx) => {
      const previous = await tx.silverRate.findFirst({ orderBy: { createdAt: "desc" } });
      const rate = await tx.silverRate.create({ data: { ratePaisaPerGram, setById: staff.id } });
      const variants = await tx.variant.findMany({
        where: { product: { pricingMode: "SILVER_RATE" }, weightMg: { not: null } },
        select: { id: true, priceMinor: true, weightMg: true, product: { select: { makingChargeMinor: true } } },
      });
      let changed = 0;
      for (const v of variants) {
        const price = silverPrice(v.weightMg!, ratePaisaPerGram, v.product.makingChargeMinor ?? 0);
        if (price !== v.priceMinor) {
          await tx.variant.update({ where: { id: v.id }, data: { priceMinor: price } });
          changed++;
        }
      }
      await audit(tx, {
        staffId: staff.id,
        action: "silverRate.set",
        entity: "SilverRate",
        entityId: rate.id,
        before: previous ? { ratePaisaPerGram: previous.ratePaisaPerGram } : undefined,
        after: { ratePaisaPerGram, repriced: changed },
      });
      return { changed, total: variants.length };
    },
    { maxWait: 10_000, timeout: 60_000 },
  );
}

export const recentRates = () =>
  db.silverRate.findMany({ orderBy: { createdAt: "desc" }, take: 10, include: { setBy: { select: { name: true } } } });

export const silverRatePieces = () => db.product.count({ where: { pricingMode: "SILVER_RATE", status: { not: "ARCHIVED" } } });
