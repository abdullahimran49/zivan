import type { Metadata } from "next";
import Link from "next/link";
import { ContentPage, Question } from "@/components/content/content-page";
import { EXCHANGE_RULES } from "@/lib/exchanges/rules";
import { formatPKR } from "@/lib/money";
import { getStoreSettings } from "@/lib/settings";

export const metadata: Metadata = {
  title: "Frequently asked questions",
  description: "Real 925 silver, cash on delivery, delivery times, sizing, gift wrap, exchanges and refunds.",
};

type Faq = { q: string; a: string; link?: { href: string; label: string } };

function questions(fee: string, free: string): { group: string; items: Faq[] }[] {
  const days = EXCHANGE_RULES.windowDays;
  return [
    {
      group: "Our jewelry",
      items: [
        { q: "Is your silver real?", a: "Yes. Every piece in Silver Jewelry is 925 sterling silver: 92.5% pure silver, stamped 925 and sent with an authenticity card.", link: { href: "/care", label: "Caring for silver" } },
        { q: "What is fashion jewelry made of?", a: "Fashion pieces are gold- or rhodium-plated over brass, stainless steel or alloy. Each product page states the plating and base metal, and whether the piece is nickel-free." },
        { q: "Will my silver tarnish?", a: "Silver darkens slowly when it meets air and moisture. It polishes back to bright with a silver cloth, and wearing it often slows tarnish.", link: { href: "/care", label: "Care guide" } },
        { q: "How do I find my ring size?", a: "Our size guide has a chart and a ring sizer you can print at home. Between two sizes, choose the larger.", link: { href: "/size-guide", label: "Size guide" } },
      ],
    },
    {
      group: "Ordering and delivery",
      items: [
        { q: "How do I pay?", a: "Cash on delivery, anywhere in Pakistan. You pay the rider when the parcel arrives. Card and wallet payments are coming soon." },
        { q: "How much is delivery?", a: `${fee} anywhere in Pakistan, and free on orders of ${free} or more.`, link: { href: "/shipping", label: "Shipping" } },
        { q: "How long does delivery take?", a: "Most orders arrive in 2 to 5 working days. We call or message you to confirm the order first." },
        { q: "Why did you call me?", a: "We confirm every cash-on-delivery order by phone or WhatsApp before sending it. If we cannot confirm an order within 48 hours, it is cancelled and nothing is owed." },
        { q: "Can I change my order?", a: "Yes, until it is packed. Message us with your order number and what you would like to change." },
        { q: "Where is my order?", a: "Use Track order with your order number and mobile number to see where it is and its tracking number.", link: { href: "/track", label: "Track order" } },
        { q: "Do you gift wrap?", a: "Yes, free. Choose gift wrap at checkout and add a note; we handwrite it on a card." },
      ],
    },
    {
      group: "Exchanges and refunds",
      items: [
        { q: "Can I exchange or return a piece?", a: `Yes, within ${days} days of delivery, if it is unworn and in its box. Earrings too. Ask from your order page and a courier collects it.`, link: { href: "/returns", label: "Returns and exchanges" } },
        { q: "Who pays for the return?", a: `If the piece was faulty or not what you ordered, we pay. Otherwise a ${fee} delivery fee applies once.` },
        { q: "How do I get my money back?", a: "By bank transfer, JazzCash, Easypaisa or Raast, once the piece is back with us and checked. Your order page shows when it is sent." },
      ],
    },
  ];
}

export default async function FaqPage() {
  const { deliveryFeeMinor, freeShippingThresholdMinor } = await getStoreSettings();
  const groups = questions(formatPKR(deliveryFeeMinor), formatPKR(freeShippingThresholdMinor));
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: groups.flatMap((g) => g.items).map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  return (
    <ContentPage title="Frequently asked questions" intro="Quick answers about our jewelry, delivery and exchanges.">
      {groups.map((g) => (
        <section key={g.group} aria-labelledby={`faq-${g.group}`}>
          <h2 id={`faq-${g.group}`}>{g.group}</h2>
          <div className="mt-4 border-t border-line">
            {g.items.map((f) => (
              <Question key={f.q} q={f.q}>
                <p>{f.a}</p>
                {f.link && (
                  <p>
                    <Link href={f.link.href}>{f.link.label}</Link>
                  </p>
                )}
              </Question>
            ))}
          </div>
        </section>
      ))}
      {/* Static text we wrote; "<" is escaped so it can never close the script tag. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
    </ContentPage>
  );
}
