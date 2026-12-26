"use client";

import { useEffect, useId, useState } from "react";
import { Truck } from "lucide-react";
import { arrivalWindow, estimateFor, windowText } from "@/lib/delivery-estimate";
import { formatPKR } from "@/lib/money";
import { CityCombobox } from "@/components/ui/city-combobox";
import { cities, normaliseCity } from "@/lib/pakistan";
import type { ShopperDelivery } from "@/lib/store-settings";

/** The city the shopper last checked, kept on this device for the next piece they look at. */
const CITY_KEY = "zivan.deliveryCity";

/**
 * "Deliver to …": the delivery fee for this piece to a city and when it usually arrives, from the
 * shop's delivery zones. The date is worked out here in the browser (the page itself is prerendered),
 * so it is always counted from today.
 */
export function DeliveryEstimate({ priceMinor, delivery }: { priceMinor: number; delivery: ShopperDelivery }) {
  const id = useId();
  const [city, setCity] = useState("");
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const input = document.getElementById(`${id}-city`) as HTMLInputElement | null;
    // Typed before the page's script loaded (a slow phone): keep it rather than clear it.
    const typedEarly = input?.value ?? "";
    let saved = "";
    try {
      saved = localStorage.getItem(CITY_KEY) ?? "";
    } catch {
      // Storage can be off (private browsing): the box just starts empty.
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- today's date and the saved city are only readable after hydration
    setNow(new Date());
    if (typedEarly) setCity(typedEarly);
    else if (saved && input) {
      input.value = saved;
      setCity(saved);
    }
  }, [id]);

  // Only a city the shop knows (the list, or a delivery zone) gets its own line, so the live text does
  // not change, and is not read out, at every letter typed. Anything else gets the standard terms.
  const typed = normaliseCity(city);
  const key = typed.toLowerCase();
  const known = typed.length >= 2 && (cities.some((c) => c.toLowerCase() === key) || delivery.zones.some((z) => z.cities.some((c) => c.toLowerCase() === key))) ? typed : "";
  const estimate = known ? estimateFor(known, priceMinor, delivery) : null;
  const standard = estimateFor("", priceMinor, delivery);

  const remember = (value: string) => {
    setCity(value);
    try {
      if (value.trim().length >= 2) localStorage.setItem(CITY_KEY, normaliseCity(value.trim()));
    } catch {}
  };

  return (
    <div className="mt-6 border border-line p-4">
      <label htmlFor={`${id}-city`} className="flex items-center gap-2 text-sm text-ink">
        <Truck className="h-4 w-4 text-gold" strokeWidth={1.5} aria-hidden /> Deliver to
      </label>
      <div className="mt-2">
        <CityCombobox
          id={`${id}-city`}
          // Left to the browser (React never writes it), so nothing typed before the script loads is lost.
          defaultValue=""
          onValue={remember}
          // Only a guide: any town typed gets the standard terms.
          strict={false}
          autoComplete="address-level2"
          placeholder="Your city, like Lahore"
          aria-describedby={`${id}-estimate`}
          className="min-h-11 w-full border border-line bg-paper px-3 text-base focus:border-ink focus:outline-none"
        />
      </div>
      <p id={`${id}-estimate`} className="mt-2 text-sm text-stone" aria-live="polite">
        {estimate && now ? (
          <>
            <span className="text-ink">{estimate.free ? "Free delivery" : `${formatPKR(estimate.feeMinor)} delivery`}</span> to {known}. Usually arrives{" "}
            <span className="text-ink">{windowText(arrivalWindow(now, estimate.days))}</span>, once your order is confirmed.
          </>
        ) : typed.length >= 2 && now ? (
          <>
            Across Pakistan: <span className="text-ink">{standard.free ? "free delivery" : `${formatPKR(standard.feeMinor)} delivery`}</span>, usually{" "}
            <span className="text-ink">{windowText(arrivalWindow(now, standard.days))}</span> once your order is confirmed.
          </>
        ) : (
          <>Enter your city to see the delivery fee and when it arrives. {delivery.freeOverMinor === 0 ? "Delivery is free on every order." : `Free delivery on orders of ${formatPKR(delivery.freeOverMinor)} or more.`}</>
        )}
      </p>
    </div>
  );
}
