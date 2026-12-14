import type { Metadata } from "next";
import { Diamond } from "@/components/brand/logo";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { ButtonLink } from "@/components/ui/button-link";

export const metadata: Metadata = {
  title: "Journal",
  description: "Stories, styling and care from ZIVAN.",
};

/** The journal opens with its first stories at launch; until then it says so and points onward. */
export default function JournalPage() {
  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-20 pt-6 md:px-10 md:pb-28 md:pt-8">
      <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: "Journal" }]} />
      <div className="mx-auto max-w-xl py-16 text-center md:py-24">
        <Diamond className="mx-auto w-10" />
        <h1 className="mt-8 font-display text-4xl font-light text-ink md:text-6xl">Journal</h1>
        <p className="mt-4 text-pretty text-sm leading-relaxed text-stone">Our first stories on styling, gifting and caring for silver are on their way. In the meantime, these guides answer the questions we hear most.</p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/care">Care guide</ButtonLink>
          <ButtonLink href="/size-guide" variant="outline">Size guide</ButtonLink>
        </div>
      </div>
    </div>
  );
}
