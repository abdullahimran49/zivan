# WhatsApp templates for ZIVAN

The shop sends two WhatsApp messages by itself. Meta only allows business-started messages that use
templates approved in **WhatsApp Manager → Message templates**. Create these two before launch,
exactly as written. The `{{1}}`, `{{2}}`… values are filled in by the shop in this order, so keep
them in place. Names and language can be changed with `WHATSAPP_TEMPLATE_CONFIRM`,
`WHATSAPP_TEMPLATE_SHIPPED` and `WHATSAPP_TEMPLATE_LANGUAGE`.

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

## Webhook

In the Meta app's **WhatsApp → Configuration**:

- **Callback URL:** `https://<the shop's domain>/api/whatsapp/webhook`
- **Verify token:** the value of `WHATSAPP_VERIFY_TOKEN`.

Then subscribe to the **messages** field. Deliveries are checked against `WHATSAPP_APP_SECRET`.
