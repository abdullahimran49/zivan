import { describe, expect, it } from "vitest";
import {
  cityFee,
  daysFor,
  defaultDelivery,
  defaultTemplates,
  deliveryFeeFor,
  deliverySchema,
  feesSentence,
  feesVary,
  fillTemplate,
  parseDelivery,
  parseShop,
  parseTemplates,
  shopperDelivery,
  shopSchema,
  templatesSchema,
  zoneFor,
  type DeliverySettings,
  type DeliveryZone,
} from "./store-settings";

const zone = (over: Partial<DeliveryZone> = {}): DeliveryZone => ({ id: "aaaaaaaa", name: "Lahore", cities: ["Lahore"], feeMinor: 150_00, days: { min: 1, max: 2 }, ...over });
const withZones = (...zones: DeliveryZone[]): DeliverySettings => ({ ...defaultDelivery, zones });

describe("delivery fees by city", () => {
  const d = withZones(zone(), zone({ id: "bbbbbbbb", name: "Big cities", cities: ["Karachi", "Islamabad"], feeMinor: 200_00, days: { min: 2, max: 3 } }));

  it("charges a zone city its own fee, any other city (or none yet) the standard fee", () => {
    expect(deliveryFeeFor(2_000_00, "Lahore", d)).toBe(150_00);
    expect(deliveryFeeFor(2_000_00, "  lahore ", d)).toBe(150_00); // as customers type it
    expect(deliveryFeeFor(2_000_00, "ISLAMABAD", d)).toBe(200_00);
    expect(deliveryFeeFor(2_000_00, "Skardu", d)).toBe(250_00);
    expect(deliveryFeeFor(2_000_00, "", d)).toBe(250_00);
    expect(deliveryFeeFor(2_000_00, null, d)).toBe(250_00);
  });

  it("is free at the free-delivery size in every zone, and nothing for an empty bag", () => {
    expect(deliveryFeeFor(4_999_99, "Lahore", d)).toBe(150_00);
    expect(deliveryFeeFor(5_000_00, "Lahore", d)).toBe(0);
    expect(deliveryFeeFor(5_000_00, "Skardu", d)).toBe(0);
    expect(deliveryFeeFor(0, "Lahore", d)).toBe(0);
    expect(deliveryFeeFor(1, "Lahore", { ...d, freeOverMinor: 0 })).toBe(0);
  });

  it("charges an exchange pickup the city fee, even on a large order", () => {
    expect(cityFee("Karachi", d)).toBe(200_00);
    expect(cityFee("Quetta", d)).toBe(250_00);
  });

  it("gives working days by city and a sentence for the shipping page", () => {
    expect(daysFor("Lahore", d)).toEqual({ min: 1, max: 2 });
    expect(daysFor("Gilgit", d)).toEqual(defaultDelivery.standardDays);
    expect(feesSentence(defaultDelivery)).toBe("Rs 250 anywhere in Pakistan");
    expect(feesSentence(d)).toBe("Rs 150 in Lahore, Rs 200 in Karachi or Islamabad, and Rs 250 everywhere else");
    expect(feesSentence(withZones(zone({ cities: ["Lahore", "Kasur", "Okara", "Sheikhupura", "Gujranwala"] })))).toBe(
      "Rs 150 in Lahore, Kasur, Okara and 2 more cities, and Rs 250 everywhere else",
    );
  });

  it("says fees vary only when a zone charges something different", () => {
    expect(feesVary(defaultDelivery)).toBe(false);
    expect(feesVary(withZones(zone({ feeMinor: 250_00 })))).toBe(false);
    expect(feesVary(d)).toBe(true);
    expect(zoneFor("Lahore", withZones(zone({ feeMinor: 250_00 })))?.days).toEqual({ min: 1, max: 2 });
  });

  it("tells shoppers fees and times, never zone ids or names", () => {
    const shown = JSON.stringify(shopperDelivery(d));
    expect(shown).not.toContain("aaaaaaaa");
    expect(shown).not.toContain("Big cities");
    expect(shopperDelivery(d).zones[0]).toEqual({ cities: ["Lahore"], feeMinor: 150_00, days: { min: 1, max: 2 } });
  });
});

describe("delivery settings rules", () => {
  const issues = (value: unknown) => {
    const r = deliverySchema.safeParse(value);
    return r.success ? [] : r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
  };

  it("refuses a city in two zones, naming it, and two zones with one name", () => {
    expect(issues(withZones(zone(), zone({ id: "bbbbbbbb", name: "Punjab", cities: ["Multan", "LAHORE"] })))).toEqual(["zones.1.cities: Lahore is already in Lahore."]);
    expect(issues(withZones(zone(), zone({ id: "bbbbbbbb", name: "lahore ", cities: ["Multan"] })))).toEqual(["zones.1.name: Another zone has this name."]);
  });

  it("refuses typos in money and days, and hidden characters", () => {
    expect(issues({ ...defaultDelivery, standardFeeMinor: 50_000_00 })[0]).toMatch(/looks wrong/);
    expect(issues({ ...defaultDelivery, standardFeeMinor: -1 })[0]).toMatch(/below zero/);
    expect(issues({ ...defaultDelivery, standardFeeMinor: 1.5 })[0]).toMatch(/Whole/);
    expect(issues({ ...defaultDelivery, standardDays: { min: 5, max: 2 } })).toEqual(["standardDays.max: The first number of days must not be more than the second."]);
    expect(issues({ ...defaultDelivery, holdMinutes: 600 })[0]).toMatch(/at most 60/);
    expect(issues(withZones(zone({ name: "Lahore‮" })))[0]).toMatch(/hidden characters/);
    expect(issues(withZones(zone({ id: "../../x" })))[0]).toMatch(/Refresh the page/);
    expect(issues({ ...defaultDelivery, extra: 1 })).not.toEqual([]);
  });

  it("reads stored settings defensively, falling back to the three older settings", () => {
    expect(parseDelivery(withZones(zone()))).toEqual(withZones(zone()));
    expect(parseDelivery({ standardFeeMinor: "free" })).toEqual(defaultDelivery);
    expect(parseDelivery(undefined, { deliveryFeeMinor: 300_00, freeShippingThresholdMinor: 6_000_00, reservationMinutes: 20 })).toEqual({
      ...defaultDelivery,
      standardFeeMinor: 300_00,
      freeOverMinor: 6_000_00,
      holdMinutes: 20,
    });
    expect(parseDelivery(null, { deliveryFeeMinor: -5, reservationMinutes: 9999 })).toEqual(defaultDelivery);
  });
});

describe("shop info", () => {
  it("accepts a stored number, an email and an Instagram name, or nothing at all", () => {
    expect(shopSchema.safeParse({ whatsapp: "+923001234567", email: "hello@zivan.pk", instagram: "zivan.pk", returnAddress: "Shop 4\nLahore", hours: "" }).success).toBe(true);
    expect(shopSchema.safeParse(parseShop(undefined)).success).toBe(true);
  });
  it("refuses what is not a Pakistani mobile, an email or an Instagram name", () => {
    const bad = (over: object) => !shopSchema.safeParse({ ...parseShop(undefined), ...over }).success;
    expect(bad({ whatsapp: "0300 1234567" })).toBe(true); // stored values are always +92…
    expect(bad({ whatsapp: "+441234567890" })).toBe(true);
    expect(bad({ email: "<script>@x.com" })).toBe(true);
    expect(bad({ email: "a@b" })).toBe(true);
    expect(bad({ instagram: "zivan..pk" })).toBe(true);
    expect(bad({ instagram: "javascript:alert(1)" })).toBe(true);
    expect(bad({ hours: "x".repeat(200) })).toBe(true);
  });
});

describe("WhatsApp templates", () => {
  it("fill in each word, and a dash for one not known yet", () => {
    expect(fillTemplate("Hi {name}, order {order}. Tracking {tracking}.", { name: "Ayesha", order: "ZV-10042", tracking: "" })).toBe("Hi Ayesha, order ZV-10042. Tracking –.");
  });
  it("leave unknown or inherited words as typed", () => {
    expect(fillTemplate("{price} {constructor} {__proto__}", { name: "x" })).toBe("{price} {constructor} {__proto__}");
  });
  it("allow only the listed words in curly brackets", () => {
    expect(templatesSchema.safeParse(defaultTemplates).success).toBe(true);
    expect(templatesSchema.safeParse({ ...defaultTemplates, confirm: "Total {price}" }).success).toBe(false);
    expect(templatesSchema.safeParse({ ...defaultTemplates, confirm: "" }).success).toBe(false);
    expect(templatesSchema.safeParse({ ...defaultTemplates, confirm: "x".repeat(701) }).success).toBe(false);
  });
  it("read stored templates one by one, putting back the suggested words for any that no longer fit", () => {
    expect(parseTemplates({ confirm: "Hello {name}", shipped: "{bad}", delivered: 7 })).toEqual({ ...defaultTemplates, confirm: "Hello {name}" });
    expect(parseTemplates("nonsense")).toEqual(defaultTemplates);
  });
});
