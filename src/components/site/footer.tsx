import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";
import { shopContact, whatsappLink } from "@/lib/contact";

const columns = [
  { title: "Shop", links: [["Silver Jewelry", "/silver"], ["Fashion Jewelry", "/fashion"], ["New in", "/new"], ["Gifts", "/gifts"], ["Sets", "/sets"]] },
  { title: "Help", links: [["Track your order", "/track"], ["Shipping", "/shipping"], ["Returns and exchanges", "/returns"], ["Size guide", "/size-guide"], ["FAQ", "/faq"]] },
  { title: "ZIVAN", links: [["About us", "/about"], ["Journal", "/journal"], ["Care guide", "/care"], ["Contact", "/contact"]] },
] as const;

export function Footer() {
  const { whatsapp } = shopContact();
  return (
    <footer className="mt-auto bg-ink text-paper">
      <div className="mx-auto grid max-w-[1440px] gap-12 px-6 py-16 md:grid-cols-[1.3fr_repeat(3,1fr)] md:px-10">
        <div className="space-y-5">
          <Wordmark white className="w-[132px]" />
          <p className="max-w-xs text-sm leading-relaxed text-paper/70">
            925 sterling silver and fashion jewelry, designed to be worn every day. Delivered across Pakistan.
          </p>
          {whatsapp ? (
            <a href={whatsappLink(whatsapp.e164, "Hello ZIVAN,")} target="_blank" rel="noopener noreferrer" className="label inline-flex min-h-11 items-center border border-paper/40 px-5 transition-colors hover:border-paper">
              Chat on WhatsApp<span className="sr-only"> (opens WhatsApp)</span>
            </a>
          ) : (
            <Link href="/contact" className="label inline-flex min-h-11 items-center border border-paper/40 px-5 transition-colors hover:border-paper">
              Contact us
            </Link>
          )}
        </div>
        {columns.map((col) => (
          <div key={col.title}>
            <p className="label mb-5 text-paper/60">{col.title}</p>
            <ul className="space-y-3">
              {col.links.map(([label, href]) => (
                <li key={href}>
                  <Link href={href} className="text-sm text-paper/85 transition-colors hover:text-paper">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-paper/15">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-3 px-6 py-6 text-xs text-paper/60 md:flex-row md:items-center md:justify-between md:px-10">
          <p>© 2026 ZIVAN. All rights reserved.</p>
          <div className="flex gap-6">
            <Link href="/privacy" className="hover:text-paper">Privacy</Link>
            <Link href="/terms" className="hover:text-paper">Terms</Link>
            <span>Prices in PKR</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
