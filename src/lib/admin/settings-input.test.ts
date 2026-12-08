import { describe, expect, it } from "vitest";
import { defaultTemplates } from "../store-settings";
import { citiesFrom, readDeliveryForm, readShopForm, readTemplatesForm } from "./settings-input";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};

const fieldsOf = (read: { input: unknown } | { fields: Record<string, string> }) => {
  if (!("fields" in read)) throw new Error("expected problems");
  return read.fields;
};

describe("the shop info form", () => {
  const shop = { whatsapp: "", email: "", instagram: "", returnAddress: "", hours: "" };

  it("stores a number however it was typed, and tidies the rest", () => {
    expect(readShopForm(form({ ...shop, whatsapp: "0300-123 4567", email: " Hello@Zivan.PK ", instagram: "https://www.instagram.com/zivan.pk/", returnAddress: " Shop 4,  Main Blvd \n\n Lahore ", hours: " from 11 am  to 8 pm " }))).toEqual({
      input: { whatsapp: "+923001234567", email: "hello@zivan.pk", instagram: "zivan.pk", returnAddress: "Shop 4, Main Blvd\nLahore", hours: "from 11 am to 8 pm" },
    });
    expect(readShopForm(form({ ...shop, instagram: "@zivan.pk" }))).toMatchObject({ input: { instagram: "zivan.pk" } });
  });

  it("puts each problem against its own box", () => {
    expect(fieldsOf(readShopForm(form({ ...shop, whatsapp: "12345", email: "nope" })))).toEqual({
      whatsapp: "Enter a Pakistani mobile number, like 0300 1234567.",
      email: "Enter an email address, like hello@zivan.pk.",
    });
  });

  it("ignores fields it does not know", () => {
    expect(readShopForm(form({ ...shop, role: "OWNER" }))).toEqual({ input: shop });
  });
});

describe("the delivery form", () => {
  const base = { standardFee: "250", standardDaysMin: "2", standardDaysMax: "5", freeOver: "Rs 5,000", holdMinutes: "15", zoneCount: "0" };
  const zone = (i: number, over: Record<string, string> = {}) => ({
    [`zone${i}Id`]: `zone000${i}`,
    [`zone${i}Name`]: "Lahore",
    [`zone${i}Cities`]: "lahore, Kasur\nLAHORE",
    [`zone${i}Fee`]: "150",
    [`zone${i}DaysMin`]: "1",
    [`zone${i}DaysMax`]: "2",
    ...over,
  });

  it("reads rupees into paisa and cities into their known spelling, once each", () => {
    expect(readDeliveryForm(form({ ...base, zoneCount: "1", ...zone(0) }))).toEqual({
      input: {
        standardFeeMinor: 250_00,
        standardDays: { min: 2, max: 5 },
        freeOverMinor: 5_000_00,
        holdMinutes: 15,
        zones: [{ id: "zone0000", name: "Lahore", cities: ["Lahore", "Kasur"], feeMinor: 150_00, days: { min: 1, max: 2 } }],
      },
    });
  });

  it("puts each problem against its own box, zone by zone", () => {
    expect(fieldsOf(readDeliveryForm(form({ ...base, standardFee: "two fifty", standardDaysMin: "6", holdMinutes: "" })))).toEqual({
      standardFee: "Enter a number.",
      standardDaysMax: "The first number of days must not be more than the second.",
      holdMinutes: "Enter a number.",
    });
    const broken = form({ ...base, zoneCount: "2", ...zone(0), ...zone(1, { zone1Name: "Punjab", zone1Cities: "Multan", zone1Fee: "", zone1DaysMax: "x" }) });
    expect(fieldsOf(readDeliveryForm(broken))).toEqual({ zone1Fee: "Enter a number.", zone1DaysMax: "Enter a number." });
    // A city in two zones is checked once every box reads.
    const twice = form({ ...base, zoneCount: "2", ...zone(0), ...zone(1, { zone1Name: "Punjab", zone1Cities: "Multan, lahore" }) });
    expect(fieldsOf(readDeliveryForm(twice))).toEqual({ zone1Cities: "Lahore is already in Lahore." });
    expect(fieldsOf(readDeliveryForm(form({ ...base, zoneCount: "1", ...zone(0, { zone0Cities: " , ,", zone0Name: "" }) })))).toEqual({
      zone0Name: "Give the zone a name, like Lahore or Big cities.",
      zone0Cities: "List at least one city.",
    });
  });

  it("refuses a forged zone count or id without throwing", () => {
    expect(fieldsOf(readDeliveryForm(form({ ...base, zoneCount: "9999" })))).toHaveProperty("zones");
    expect(fieldsOf(readDeliveryForm(form({ ...base, zoneCount: "-1" })))).toHaveProperty("zones");
    expect(fieldsOf(readDeliveryForm(form({ ...base, zoneCount: "1" })))).toHaveProperty("zone0Name"); // a counted row that was never sent
    expect(fieldsOf(readDeliveryForm(form({ ...base, zoneCount: "1", ...zone(0, { zone0Id: "<script>" }) })))).toEqual({ zone0Name: "Refresh the page and try again." });
  });

  it("splits cities on lines, commas and semicolons", () => {
    expect(citiesFrom("karachi;  hyderabad\n\nSukkur, sukkur")).toEqual(["Karachi", "Hyderabad", "Sukkur"]);
    expect(citiesFrom("Chak 45  NB")).toEqual(["Chak 45 NB"]);
  });
});

describe("the WhatsApp messages form", () => {
  it("keeps paragraph breaks and tidies spaces", () => {
    const read = readTemplatesForm(form({ ...defaultTemplates, confirm: "Hi  {name},\r\n\r\n\r\n\r\nThanks.  " }));
    expect(read).toEqual({ input: { ...defaultTemplates, confirm: "Hi {name},\n\nThanks." } });
  });
  it("names the message with a word it cannot fill in", () => {
    expect(fieldsOf(readTemplatesForm(form({ ...defaultTemplates, shipped: "Price {price}", delivered: "" })))).toEqual({
      shipped: expect.stringMatching(/Only these can go in curly brackets/),
      delivered: "Write the message, or put back the suggested words.",
    });
  });
});
