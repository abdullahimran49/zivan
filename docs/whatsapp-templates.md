# WhatsApp templates for ZIVAN

The shop sends four WhatsApp messages by itself. Meta only allows business-started messages that use
templates approved in **WhatsApp Manager → Message templates**. Create these four before launch,
exactly as written. The `{{1}}`, `{{2}}`… values are filled in by the shop in this order, so keep
them in place. Names and language can be changed with `WHATSAPP_TEMPLATE_CONFIRM`,
`WHATSAPP_TEMPLATE_SHIPPED`, `WHATSAPP_TEMPLATE_SUMMARY`, `WHATSAPP_TEMPLATE_BAG_REMINDER` and `WHATSAPP_TEMPLATE_LANGUAGE`.

## 1. Order confirmation

- **Name:** `order_confirmation`
- **Category:** Utility
- **Language:** English (`en`)
- **Body:**

  > Assalam o alaikum {{1}}, thank you for your ZIVAN order {{2}}: {{3}}. Please keep {{4}} ready to pay in cash on delivery in {{5}}. Tap a button below to confirm or cancel your order.

  Sample values for review: `Ayesha`, `ZV-10042`, `Zara Hoops × 2, Noor Ring`, `Rs 4,950`, `Lahore`.
- **Buttons:** two **Quick reply** buttons, with exactly these labels:
  1. `Confirm order`
  2. `Cancel order`

  The shop reads the label of the button the customer taps, so the labels must match.

## 2. On its way

- **Name:** `order_shipped`
- **Category:** Utility
- **Language:** English (`en`)
- **Body:**

  > Good news {{1}}: your ZIVAN order {{2}} is on its way with {{3}}. Tracking number: {{4}}. Please keep {{5}} ready for the rider.

  Sample values for review: `Ayesha`, `ZV-10042`, `PostEx`, `PX123456789`, `Rs 4,950`.
- **Buttons:** none.

## 3. Owners' evening summary

Sent at 9 pm to the numbers in `SUMMARY_WHATSAPP_TO` (the shop's Owners), with the same figures as the
summary email. Counts and piece names only, never customer details.

- **Name:** `daily_summary`
- **Category:** Utility
- **Language:** English (`en`)
- **Body:**

  > ZIVAN today, {{1}}: {{2}} orders, {{3}}. Top pieces: {{4}}. Waiting: {{5}} to confirm, {{6}} to pack or book. Stock: {{7}}. Cash with couriers: {{8}}.

  Sample values for review: `Tue, 15 Dec`, `13`, `Rs 23,540 (+40% on yesterday)`, `Zara Hoops × 7, Ghungroo Anklet × 3`, `4`, `3`, `1 sold out, 3 running low`, `Rs 10,500 on 5 orders`.
- **Buttons:** none.

Meta may file it under another category when it reviews it; it costs one message per Owner per day.

## 4. Bag reminder

Sent once, about an hour after a shopper leaves checkout, and only if they ticked "Remind me on
WhatsApp if I don't finish" there (Meta requires this opt-in for marketing messages). At most one a
week per number, never after they order, never to a number with cash on delivery switched off.

- **Name:** `bag_reminder`
- **Category:** Marketing
- **Language:** English (`en`)
- **Body:**

  > Assalam o alaikum {{1}}, you left {{2}} in your ZIVAN bag. They are still waiting for you: {{3}}

  Sample values for review: `Ayesha`, `Zara Hoops and Noor Ring`, `https://zivan.pk/bag/restore/abc123`.
- **Buttons:** none. The link puts the same pieces back in the bag, on any phone, for a week.

Marketing messages cost more than utility ones (about $0.047 each in Pakistan; check Meta's rate card).

## Webhook

In the Meta app's **WhatsApp → Configuration**:

- **Callback URL:** `https://<the shop's domain>/api/whatsapp/webhook`
- **Verify token:** the value of `WHATSAPP_VERIFY_TOKEN`.

Then subscribe to the **messages** field. Deliveries are checked against `WHATSAPP_APP_SECRET`.
