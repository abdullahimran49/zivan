import { blocksFromText, type PageContent } from "./blocks";

/**
 * The content pages staff can edit, with the text they start from. A page shows this built-in text
 * until someone publishes a version from the dashboard. The copy is a draft for the client's adviser
 * (S8). Numbers that can change are placeholders such as {delivery_fee}, filled in when shown.
 *
 * The size guide (ring sizer) and contact page (live contact details) stay in code: they are tools.
 */

type EditablePage = { slug: string; label: string; content: PageContent };

const page = (slug: string, label: string, title: string, intro: string, description: string, text: string): EditablePage => ({
  slug,
  label,
  content: { title, intro, description, cover: null, blocks: blocksFromText(text) },
});

export const EDITABLE_PAGES: EditablePage[] = [
  page(
    "about",
    "About",
    "About ZIVAN",
    "Jewelry made to be worn, not kept for best. Two lines, one standard: pieces you can trust, delivered to your door anywhere in Pakistan.",
    "ZIVAN makes 925 sterling silver and fashion jewelry for every day, delivered across Pakistan.",
    `
## Two lines
**[Silver Jewelry](/silver)** is 925 sterling silver, stamped and sent with an authenticity card. Calm, fine pieces meant to last for years.

**[Fashion Jewelry](/fashion)** is playful and current: plated pieces for styling, layering and gifting, with the plating and base metal always stated.

## What we promise
- **Honest materials.** Every product says exactly what it is made of. Silver is 925, never plated brass sold as silver.
- **Real photographs.** Each piece is shown on its own and worn, so you can judge its size before you buy.
- **Pay when it arrives.** Cash on delivery across Pakistan, with free gift wrap.
- **Easy exchanges.** Unworn pieces can be exchanged or returned within {exchange_days} days of delivery.

## Est. 2026
ZIVAN is a young brand, and we read every message. If something is not right, or you have an idea for a piece, [tell us](/contact).
`,
  ),
  page(
    "shipping",
    "Shipping",
    "Shipping and delivery",
    "We deliver across Pakistan with cash on delivery. Delivery is {delivery_fees}, and free on orders of {free_delivery_over} or more.",
    "Cash on delivery across Pakistan in {delivery_days} working days. Free delivery on larger orders.",
    `
## How long it takes
Most orders arrive in **{delivery_days} working days**. Large cities are usually quicker; smaller towns can take a day or two longer.

## What it costs
- Orders under {free_delivery_over}: {delivery_fees}. Checkout shows the fee for your city before you order.
- Orders of {free_delivery_over} or more: **free delivery**.
- Gift wrap with a handwritten note is free on any order.

## What happens after you order
1. **We confirm.** We call or message the mobile number you gave to confirm the order and address. Please keep your phone with you.
2. **We pack and send it** with our courier, in a ZIVAN box.
3. **You pay the rider** in cash when the parcel arrives. Please have the exact amount ready.

If we cannot reach you to confirm, we try again. An order we still cannot confirm after 48 hours is cancelled, and nothing is owed.

## Following your order
Use [Track order](/track) with your order number and mobile number. Once your parcel is with the courier, the tracking number appears there.

## If you are not home
The courier will try again or call you. If a parcel cannot be delivered, it comes back to us and the order is closed; message us if you would still like it.

Please only order what you mean to receive. A parcel refused at the door costs us the delivery both ways, so after two refused parcels we stop offering cash on delivery to that number.
`,
  ),
  page(
    "returns",
    "Returns",
    "Returns and exchanges",
    "Changed your mind, or need another size? Unworn pieces can be exchanged or returned within {exchange_days} days of delivery.",
    "Exchange or return unworn pieces within a week of delivery. Ask from your order page; a courier collects from your door.",
    `
## What can come back
- Any piece, earrings included, within **{exchange_days} days** of the day it was delivered.
- Unworn, undamaged, in its box with its pouch and authenticity card.

## How to ask
1. Open your order from [Track order](/track) (order number and mobile number), or from the link on your order page.
2. Choose **Exchange or return a piece**, pick the pieces and tell us what happened.
3. We reply within a working day and book a courier to collect the piece from your address.

You can also message us on WhatsApp from the [Contact](/contact) page.

## Who pays the delivery
- **The piece was faulty, damaged or not what you ordered:** we pay all delivery, both ways.
- **Any other reason** (a different size, a change of mind): a {delivery_fee} delivery fee, once. It is taken off your refund, or added to your exchange.

## Exchanges
When the piece is back with us and checked, we send the new one as a fresh order. If the new piece costs more, pay the difference in cash on delivery. If it costs less, we refund the difference.

## Refunds
Because you paid in cash, we refund by bank transfer, JazzCash, Easypaisa or Raast. We ask for your account details on WhatsApp once the piece is back and checked, and keep a receipt of the transfer. You can see the refund on your order page.

We refund what you paid for the pieces, after any delivery fee above. A piece that comes back worn or damaged may not be accepted; we will explain why on your order page.
`,
  ),
  page(
    "care",
    "Care guide",
    "Care guide",
    "A little care keeps every piece looking the way it did the day it arrived.",
    "How to keep 925 sterling silver bright and plated fashion jewelry looking new.",
    `
## Every piece
- Put jewelry on last, after perfume, lotion and hairspray, and take it off first.
- Take it off to shower, swim, exercise, clean or sleep.
- Store each piece on its own in its pouch or box, away from damp, so pieces do not scratch or tangle.
- Wipe it with a soft, dry cloth after wearing.

## 925 sterling silver
Sterling silver is 92.5% pure silver. It darkens over time when it meets air and moisture: this is normal, and a sign it is real silver. Wearing it often actually slows tarnish.

- Polish gently with a silver polishing cloth to bring the shine back.
- For a deeper clean, wash in warm water with a drop of mild soap, rinse and dry completely.
- Keep it in the zip pouch it came in: less air means less tarnish.
- Avoid silver dips on pieces with stones or oxidised (dark) detail.

## Fashion jewelry (plated)
Our fashion pieces have a thin layer of gold or rhodium over a base metal. The plating lasts longest when it stays dry and is not rubbed.

- Keep it away from water, sweat, perfume and sanitiser.
- Wipe with a soft, dry cloth only. No polish, no dips, no brushes.
- Store it flat and apart from other pieces.

## Stones and pearls
- Wipe with a damp cloth and dry straight away.
- Pearls are soft: put them on after make-up and keep them away from anything sharp.
`,
  ),
  page(
    "faq",
    "FAQ",
    "Frequently asked questions",
    "Quick answers about our jewelry, delivery and exchanges.",
    "Real 925 silver, cash on delivery, delivery times, sizing, gift wrap, exchanges and refunds.",
    `
## Our jewelry
? Is your silver real?
Yes. Every piece in Silver Jewelry is 925 sterling silver: 92.5% pure silver, stamped 925 and sent with an authenticity card. [Caring for silver](/care)

? What is fashion jewelry made of?
Fashion pieces are gold- or rhodium-plated over brass, stainless steel or alloy. Each product page states the plating and base metal, and whether the piece is nickel-free.

? Will my silver tarnish?
Silver darkens slowly when it meets air and moisture. It polishes back to bright with a silver cloth, and wearing it often slows tarnish. [Care guide](/care)

? How do I find my ring size?
Our size guide has a chart and a ring sizer you can print at home. Between two sizes, choose the larger. [Size guide](/size-guide)

## Ordering and delivery
? How do I pay?
Cash on delivery, anywhere in Pakistan. You pay the rider when the parcel arrives. Card and wallet payments are coming soon.

? How much is delivery?
{delivery_fees}, and free on orders of {free_delivery_over} or more. [Shipping](/shipping)

? How long does delivery take?
Most orders arrive in {delivery_days} working days. We call or message you to confirm the order first.

? Why did you call me?
We confirm every cash-on-delivery order by phone or WhatsApp before sending it. If we cannot confirm an order within 48 hours, it is cancelled and nothing is owed.

? Can I change my order?
Yes, until it is packed. Message us with your order number and what you would like to change.

? Where is my order?
Use Track order with your order number and mobile number to see where it is and its tracking number. [Track order](/track)

? Do you gift wrap?
Yes, free. Choose gift wrap at checkout and add a note; we handwrite it on a card.

## Exchanges and refunds
? Can I exchange or return a piece?
Yes, within {exchange_days} days of delivery, if it is unworn and in its box. Earrings too. Ask from your order page and a courier collects it. [Returns and exchanges](/returns)

? Who pays for the return?
If the piece was faulty or not what you ordered, we pay. Otherwise a {delivery_fee} delivery fee applies once.

? How do I get my money back?
By bank transfer, JazzCash, Easypaisa or Raast, once the piece is back with us and checked. Your order page shows when it is sent.
`,
  ),
  page(
    "privacy",
    "Privacy",
    "Privacy",
    "We collect only what we need to deliver your order and run the shop, and we never sell it.",
    "What ZIVAN collects, why, who sees it and how long we keep it.",
    `
! Last updated 5 December 2026.

## What we collect when you order
- Your name, mobile number and delivery address, and a gift note if you add one.
- What you ordered, what it cost, and the order's progress.
- If you ask for a refund, the account you want it sent to and the transfer receipt.

We use these to confirm, pack, deliver, exchange and refund your order, and to answer you. We do not ask for card details: you pay in cash on delivery.

## Who sees it
- **Our team**, each person only as their job needs. Packers see your name and address, not your phone number. Every staff account uses two-step sign-in, and changes are logged.
- **Our courier** receives your name, phone and address to deliver or collect a parcel.
- **Our service providers** store and run the site for us (hosting, database, file storage) and may not use your details for anything else.

We never sell or rent your details, and we do not share them with advertisers.

## How we measure the shop
To see which pages and pieces people visit, the site sets one cookie, \`zv_vid\`, holding a random number. It records the page, the piece viewed, whether something was added to the bag, whether the visit was on a phone or a computer, and the website or campaign a visit came from. When you place an order, the order is noted against the same random number, so we can count how many visits end in an order; that is the only link to an order, and the reports staff see show counts, never who. It does not record your IP address, your browser, the address of your private order page or anything you type. Your browser's Global Privacy Control or Do Not Track setting turns it off. These records are deleted after {visit_days} days.

If your browser sends “Do Not Track” or “Global Privacy Control”, we record nothing at all. There are no advertising or tracking tags from other companies on this site.

Your bag and your wishlist are kept in your own browser.

To stop one person holding all the stock or flooding the shop, checkout keeps a scrambled, one-way code made from your internet address while pieces are held for you (about {hold_minutes} minutes). The address itself is never stored.

## How long we keep it
- Orders, exchanges and refunds: as long as the law requires us to keep sales records.
- Visit records: {visit_days} days.

## Your choices
You can ask to see the details we hold about you, correct them, or delete what we do not need to keep. [Contact us](/contact) from the mobile number you ordered with.
`,
  ),
  page(
    "terms",
    "Terms",
    "Terms of sale",
    "The short version: prices are in rupees, you pay when your order arrives, and unworn pieces can come back within a week.",
    "The terms for buying from ZIVAN: prices, orders, cash on delivery, exchanges and refunds.",
    `
! Last updated 5 December 2026.

## Prices
All prices are in Pakistani rupees and include the price of the piece. Delivery is shown separately at checkout. Silver prices can change with the silver rate; the price you see when you place your order is the price you pay.

## Your order
- Placing an order is an offer to buy. It is accepted when we confirm it with you by phone or WhatsApp.
- We may cancel an order we cannot confirm within 48 hours, or one with a pricing mistake or a piece that is no longer available. Nothing is owed for a cancelled order.
- Pieces are held for you for a short time while you check out. Until your order is placed, they may sell to someone else.

## Paying
You pay the courier in cash when the parcel arrives. Please only order what you mean to receive: after two refused parcels we may stop offering cash on delivery to that number.

## Delivery
Delivery times and fees are on our [Shipping](/shipping) page. The parcel is yours once you have received it and paid.

## Exchanges and refunds
Unworn pieces can be exchanged or returned within {exchange_days} days of delivery, as set out on our [Returns and exchanges](/returns) page. This does not affect your rights if a piece is faulty.

## Product details
We describe and photograph every piece as accurately as we can. Handmade finishes, stones and screen colours vary slightly from piece to piece.

## Contact
Questions about these terms? [Contact us](/contact).
`,
  ),
];

export const editablePage = (slug: string) => EDITABLE_PAGES.find((p) => p.slug === slug) ?? null;

/** Addresses journal posts cannot take: the shop's own pages. */
export const RESERVED_SLUGS = new Set(["new", "journal", "size-guide", "contact", ...EDITABLE_PAGES.map((p) => p.slug)]);

/** Where the shop shows a page or journal post. */
export const pageShopPath = (slug: string) => (editablePage(slug) ? `/${slug}` : `/journal/${slug}`);
