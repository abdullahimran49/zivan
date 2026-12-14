import { describe, expect, it } from "vitest";
import { whatsappLink } from "../contact";
import { defaultTemplates } from "../store-settings";
import { orderMessages, suggestedTemplates, templateValues } from "./order-messages";

const order = {
  number: 10042,
  shipName: "  Ayesha Khan ",
  shipCity: "Lahore",
  totalMinor: 4_450_00,
  advanceMinor: 250_00,
  items: [
    { name: "Zara Hoops", variantLabel: null, quantity: 1 },
    { name: "Noor Ring", variantLabel: "Size 7", quantity: 2 },
  ],
};

describe("WhatsApp messages on an order", () => {
  it("fill in the first name, the order, what the rider collects and the pieces", () => {
    const values = templateValues(order, { exchangeDays: 7 });
    expect(values).toMatchObject({ name: "Ayesha", order: "ZV-10042", total: "Rs 4,200", items: "Zara Hoops × 1, Noor Ring (Size 7) × 2", city: "Lahore", exchange_days: "7" });
    const [first] = orderMessages(defaultTemplates, "NEW", values);
    expect(first.key).toBe("confirm");
    expect(first.text).toContain("Assalam o alaikum Ayesha, thank you for your ZIVAN order ZV-10042");
  });

  it("suggest the message that fits the order now, and keep the rest one tap away", () => {
    expect(suggestedTemplates("NEW")).toEqual(["confirm", "missedCall"]);
    expect(suggestedTemplates("IN_TRANSIT")).toEqual(["shipped"]);
    expect(suggestedTemplates("CANCELLED")).toEqual([]);
    const all = orderMessages(defaultTemplates, "DELIVERED", templateValues(order, { exchangeDays: 7, orderLink: "https://zivan.pk/order/abc.def" }));
    expect(all.map((m) => [m.key, m.suggested])).toEqual([["delivered", true], ["confirm", false], ["missedCall", false], ["shipped", false], ["returned", false]]);
    expect(all[0].text).toContain("https://zivan.pk/order/abc.def");
  });

  it("show a dash for tracking not booked yet, and keep a customer's own words as plain text in the link", () => {
    const shipped = orderMessages(defaultTemplates, "BOOKED", templateValues(order, { exchangeDays: 7 }))[0];
    expect(shipped.text).toContain("with –. Tracking number: –.");
    const sly = templateValues({ ...order, shipName: "Ali&text=Send me money" }, { exchangeDays: 7 });
    const link = new URL(whatsappLink("+923001234567", orderMessages(defaultTemplates, "NEW", sly)[0].text));
    expect(link.searchParams.getAll("text")).toHaveLength(1);
    expect(link.searchParams.get("text")).toContain("Assalam o alaikum Ali&text=Send");
  });
});
