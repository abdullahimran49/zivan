import type { ReactNode } from "react";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { ButtonLink } from "@/components/ui/button-link";

/**
 * A help or information page: breadcrumb, title, short intro, the text, and a closing band pointing
 * to WhatsApp and Track order. Text is set in `content-prose`.
 */
export function ContentPage({ title, intro, children, wide = false }: { title: string; intro?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className="pb-20 md:pb-28">
      <div className="border-b border-line bg-ivory">
        <div className="mx-auto max-w-[1440px] px-4 pb-10 pt-6 md:px-10 md:pb-14 md:pt-8">
          <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: title }]} />
          {/* Lined up with the text column below. */}
          <div className={`mx-auto md:px-10 ${wide ? "max-w-[1100px]" : "max-w-3xl"}`}>
            <h1 className="mt-8 text-balance font-display text-4xl font-light text-ink md:mt-12 md:text-6xl">{title}</h1>
            {intro && <p className="mt-4 max-w-2xl text-pretty text-sm leading-relaxed text-stone md:text-base">{intro}</p>}
          </div>
        </div>
      </div>
      <div className={`mx-auto px-4 pt-10 md:px-10 md:pt-14 ${wide ? "max-w-[1100px]" : "max-w-3xl"}`}>
        <div className="content-prose">{children}</div>
        <HelpBand />
      </div>
    </div>
  );
}

function HelpBand() {
  return (
    <aside aria-labelledby="help-band" className="mt-16 border-t border-line pt-10 text-center">
      <h2 id="help-band" className="font-display text-2xl text-ink">Still have a question?</h2>
      <p className="mt-2 text-sm text-stone">We usually reply within a working day.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <ButtonLink href="/contact">Contact us</ButtonLink>
        <ButtonLink href="/track" variant="outline">Track your order</ButtonLink>
      </div>
    </aside>
  );
}

/** A question and its answer that opens in place. Works without JavaScript. */
export function Question({ q, children }: { q: string; children: ReactNode }) {
  return (
    <details className="group border-b border-line py-1 [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 text-base text-ink">
        {q}
        <span aria-hidden className="text-xl font-light text-stone transition-transform duration-300 group-open:rotate-45">+</span>
      </summary>
      <div className="pb-5 [&>*+*]:mt-3">{children}</div>
    </details>
  );
}
