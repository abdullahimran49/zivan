import type { Metadata } from "next";
import Link from "next/link";
import { Mail, Package, RefreshCcw, Ruler } from "lucide-react";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { contactFrom, whatsappLink } from "@/lib/contact";
import { getStoreSettings } from "@/lib/settings";

export const metadata: Metadata = {
  title: "Contact",
  description: "Message ZIVAN on WhatsApp about an order, sizing, gifting or exchanges.",
  alternates: { canonical: "/contact" },
};

const quick = [
  { href: "/track", label: "Where is my order?", Icon: Package },
  { href: "/returns", label: "Exchanges and refunds", Icon: RefreshCcw },
  { href: "/size-guide", label: "Finding your size", Icon: Ruler },
] as const;

export default async function ContactPage() {
  const { whatsapp, email, instagram, hours } = contactFrom((await getStoreSettings()).shop);
  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-20 pt-6 md:px-10 md:pb-28 md:pt-8">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Contact" }]} />
      <div className="mx-auto max-w-3xl pt-10 md:pt-16">
        <h1 className="font-display text-4xl font-light text-ink md:text-6xl">Contact us</h1>
        <p className="mt-4 max-w-xl text-sm leading-relaxed text-stone md:text-base">
          The quickest way to reach us is WhatsApp. Have your order number ready if your message is about an order. {hours ? `We reply ${hours}.` : "We usually reply within a working day."}
        </p>

        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <section aria-labelledby="contact-whatsapp" className="border border-line bg-ivory p-6">
            <WhatsAppIcon className="h-6 w-6 text-gold" />
            <h2 id="contact-whatsapp" className="mt-4 font-display text-2xl text-ink">WhatsApp</h2>
            {whatsapp ? (
              <>
                <p className="mt-2 text-sm tabular-nums text-stone">{whatsapp.display}</p>
                <a
                  href={whatsappLink(whatsapp.e164, "Hello ZIVAN,")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="label mt-6 inline-flex min-h-12 items-center justify-center bg-ink px-8 text-paper transition-colors duration-300 hover:bg-ink-soft"
                >
                  Chat on WhatsApp<span className="sr-only"> (opens WhatsApp)</span>
                </a>
              </>
            ) : (
              <p className="mt-2 text-sm leading-relaxed text-stone">Our WhatsApp number is on its way. Until then, use <Link href="/track" className="text-ink underline decoration-gold underline-offset-4 hover:decoration-ink">Track order</Link> to follow your order{email ? ", or email us" : ""}.</p>
            )}
          </section>

          <section aria-labelledby="contact-email" className="border border-line p-6">
            <Mail className="h-6 w-6 text-gold" strokeWidth={1.5} aria-hidden />
            <h2 id="contact-email" className="mt-4 font-display text-2xl text-ink">Email</h2>
            {email ? (
              <a href={`mailto:${email}`} className="mt-2 inline-flex min-h-11 items-center text-sm text-ink underline decoration-gold underline-offset-4 hover:decoration-ink">
                {email}
              </a>
            ) : (
              <p className="mt-2 text-sm leading-relaxed text-stone">Our email address is on its way.</p>
            )}
            <p className="mt-2 text-sm leading-relaxed text-stone">Please do not send card or bank details by email.</p>
          </section>
        </div>
        {instagram && (
          <p className="mt-6 text-sm text-stone">
            New pieces first on Instagram:{" "}
            <a href={instagram.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-ink underline decoration-gold underline-offset-4 hover:decoration-ink">
              @{instagram.handle}<span className="sr-only"> (opens Instagram)</span>
            </a>
          </p>
        )}

        <section aria-labelledby="contact-quick" className="mt-14">
          <h2 id="contact-quick" className="label text-stone">You may find your answer here</h2>
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {quick.map(({ href, label, Icon }) => (
              <li key={href}>
                <Link href={href} className="flex min-h-14 items-center gap-4 text-sm text-ink transition-colors hover:bg-ivory">
                  <Icon className="h-5 w-5 text-gold" strokeWidth={1.5} aria-hidden />
                  {label}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/faq" className="flex min-h-14 items-center gap-4 text-sm text-ink transition-colors hover:bg-ivory">
                <span aria-hidden className="w-5 text-center font-display text-lg text-gold">?</span>
                All questions
              </Link>
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
