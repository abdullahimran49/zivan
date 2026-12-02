/**
 * Money is always stored and calculated as integer paisa (1 PKR = 100 paisa).
 * Never use floating-point numbers for prices.
 */

const pkr = new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 });

/** 249900 -> "Rs 2,499" */
export function formatPKR(paisa: number): string {
  if (!Number.isInteger(paisa)) throw new Error(`Money must be integer paisa, got ${paisa}`);
  return `Rs ${pkr.format(Math.round(paisa / 100))}`;
}

/** Whole rupees -> paisa. For seed data and admin input only. */
export function rupees(amount: number): number {
  return Math.round(amount * 100);
}

/**
 * Rate-linked silver price: weight (milligrams) x rate (paisa per gram) + making charge,
 * rounded up to the nearest PKR 50.
 */
export function silverPrice(weightMg: number, ratePaisaPerGram: number, makingChargePaisa: number): number {
  const metal = Math.round((weightMg * ratePaisaPerGram) / 1000);
  const raw = metal + makingChargePaisa;
  const step = 50 * 100;
  return Math.ceil(raw / step) * step;
}
