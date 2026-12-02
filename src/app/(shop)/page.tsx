import Link from "next/link";
import { Gem, RefreshCcw, Truck, Wallet } from "lucide-react";
import { Diamond } from "@/components/brand/logo";
import { ProductCard } from "@/components/product/product-card";
import { NewsletterForm } from "@/components/site/newsletter-form";
import { ButtonLink } from "@/components/ui/button-link";
import { JewelPlaceholder } from "@/components/ui/jewel-placeholder";
import { bestsellers, categories, lines, newIn, priceBands, type SampleProduct } from "@/lib/catalog-sample";

const trust = [
  { icon: Gem, title: "Certified 925 silver", text: "Stamped and carded" },
  { icon: Wallet, title: "Cash on delivery", text: "Across Pakistan" },
  { icon: Truck, title: "2–5 day delivery", text: "Tracked to your door" },
  { icon: RefreshCcw, title: "Easy exchanges", text: "Within 7 days" },
];

const occasions = ["Eid", "Wedding", "Birthday", "Anniversary", "For her", "For him"];

export default function HomePage() {
  return (
    <>
      <Hero />
      <TrustStrip />
      <LineTiles />
      <ProductRow eyebrow="Just arrived" title="New in" href="/new" items={newIn} />
      <CategoryTiles />
      <ProductRow eyebrow="Most loved" title="Bestsellers" href="/bestsellers" items={bestsellers} />
      <GiftingBand />
      <BrandStory />
      <InstagramStrip />
      <Newsletter />
    </>
  );
}

function Hero() {
  return (
    <section className="relative">
      <div className="grid md:min-h-[78vh] md:grid-cols-2">
        <JewelPlaceholder shape="necklace" line="silver" worn label="Model wearing the Seher pendant in silver" className="order-1 aspect-[4/3] md:order-2 md:aspect-auto" />
        <div className="order-2 flex flex-col justify-center bg-ivory px-6 py-10 md:order-1 md:px-16 md:py-14 lg:px-24">
          <p className="label animate-fade-up text-stone">The Silver Edit, 2026</p>
          <h1 className="mt-5 animate-fade-up font-display text-[2.6rem] font-light leading-[1.05] text-ink md:text-6xl lg:text-7xl">
            Made to be worn,
            <br />
            <em className="font-light">every day.</em>
          </h1>
          <p className="mt-6 max-w-md animate-fade-up text-[0.95rem] leading-relaxed text-stone">
            Hallmarked 925 sterling silver and gold-plated fashion pieces, designed in Pakistan for the moments you live in.
          </p>
          <div className="mt-9 flex animate-fade-up flex-wrap gap-3">
            <ButtonLink href="/silver">Shop Silver</ButtonLink>
            <ButtonLink href="/fashion" variant="outline">Shop Fashion</ButtonLink>
          </div>
        </div>
      </div>
    </section>
  );
}

function TrustStrip() {
  return (
    <section aria-label="Why ZIVAN" className="border-b border-line">
      <ul className="mx-auto grid max-w-[1440px] grid-cols-2 gap-y-6 px-4 py-7 md:grid-cols-4 md:px-10">
        {trust.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex items-center gap-3 px-2 md:justify-center">
            <Icon className="h-5 w-5 shrink-0 text-gold" strokeWidth={1.25} aria-hidden />
            <div>
              <p className="text-[0.8rem] font-medium text-ink">{title}</p>
              <p className="text-xs text-stone">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function LineTiles() {
  return (
    <section className="mx-auto max-w-[1440px] px-4 pt-16 md:px-10 md:pt-24">
      <div className="grid gap-4 md:grid-cols-2 md:gap-6">
        {(["silver", "fashion"] as const).map((key) => (
          <Link key={key} href={lines[key].href} className="group relative block overflow-hidden">
            <div className="overflow-hidden">
              <JewelPlaceholder
                shape={key === "silver" ? "ring" : "earring"}
                line={key}
                label={lines[key].name}
                className="aspect-[4/3] transition-transform duration-700 ease-[var(--ease-soft)] group-hover:scale-[1.03] md:aspect-[5/6]"
              />
            </div>
            <div className="pt-5 md:absolute md:inset-x-0 md:bottom-0 md:p-10">
              <p className="label text-stone">{key === "silver" ? "925 Sterling" : "Gold-plated"}</p>
              <h2 className="mt-2 font-display text-4xl font-light text-ink md:text-5xl">{lines[key].name}</h2>
              <p className="mt-2 max-w-xs text-sm text-stone">{lines[key].tagline}</p>
              <span className="label mt-5 inline-block border-b border-ink pb-1 text-ink">Explore</span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

function SectionHeading({ eyebrow, title, href }: { eyebrow: string; title: string; href?: string }) {
  return (
    <div className="mb-8 flex items-end justify-between gap-4 md:mb-10">
      <div>
        <p className="label text-stone">{eyebrow}</p>
        <h2 className="mt-2 font-display text-3xl font-light text-ink md:text-[2.75rem]">{title}</h2>
      </div>
      {href && <ButtonLink href={href} variant="text">View all</ButtonLink>}
    </div>
  );
}

function ProductRow({ eyebrow, title, href, items }: { eyebrow: string; title: string; href: string; items: SampleProduct[] }) {
  return (
    <section className="mx-auto max-w-[1440px] px-4 pt-16 md:px-10 md:pt-24">
      <SectionHeading eyebrow={eyebrow} title={title} href={href} />
      <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] md:mx-0 md:grid md:grid-cols-4 md:gap-6 md:overflow-visible md:px-0">
        {items.slice(0, 4).map((p) => (
          <li key={p.slug} className="w-[68%] shrink-0 snap-start sm:w-[44%] md:w-auto">
            <ProductCard product={p} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function CategoryTiles() {
  return (
    <section className="mx-auto max-w-[1440px] px-4 pt-16 md:px-10 md:pt-24">
      <SectionHeading eyebrow="Find your piece" title="Shop by category" />
      <ul className="grid grid-cols-3 gap-3 md:grid-cols-6 md:gap-6">
        {categories.map((c, i) => (
          <li key={c.slug}>
            <Link href={`/${c.slug}`} className="group block text-center">
              <JewelPlaceholder shape={c.shape} line={i % 2 === 0 ? "silver" : "fashion"} label={c.name} className="aspect-square transition-opacity duration-300 group-hover:opacity-85" />
              <span className="label mt-3 block text-ink">{c.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function GiftingBand() {
  return (
    <section className="mt-16 bg-ivory md:mt-24">
      <div className="mx-auto grid max-w-[1440px] gap-10 px-6 py-16 md:grid-cols-[1fr_1.4fr] md:items-center md:px-10 md:py-24">
        <div>
          <p className="label text-stone">The gift edit</p>
          <h2 className="mt-3 font-display text-4xl font-light leading-tight text-ink md:text-5xl">
            A gift they will
            <br />
            <em>keep forever</em>
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-stone">
            Every order arrives in a ZIVAN box with a pouch and an optional handwritten note.
          </p>
          <ButtonLink href="/gifts" className="mt-8">Shop gifts</ButtonLink>
        </div>
        <div className="space-y-8">
          <div>
            <p className="label mb-4 text-stone">By price</p>
            <ul className="grid grid-cols-2 gap-3">
              {priceBands.map((b) => (
                <li key={b.label}>
                  <Link href={`/gifts?price=${b.maxMinor ?? "luxury"}`} className="flex min-h-14 items-center justify-between border border-line bg-paper px-5 text-sm text-ink transition-colors hover:border-ink">
                    {b.label}
                    <span aria-hidden className="text-gold">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="label mb-4 text-stone">By occasion</p>
            <ul className="flex flex-wrap gap-2">
              {occasions.map((o) => (
                <li key={o}>
                  <Link href={`/gifts/${o.toLowerCase().replace(/ /g, "-")}`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-paper px-5 text-sm text-ink transition-colors hover:border-ink">
                    {o}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

function BrandStory() {
  return (
    <section className="mx-auto max-w-3xl px-6 py-20 text-center md:py-28">
      <Diamond className="mx-auto w-12" />
      <p className="mt-8 font-display text-2xl font-light leading-relaxed text-ink md:text-[2rem] md:leading-snug">
        ZIVAN began with a simple idea: jewelry you never take off. Real silver you can trust, and fashion pieces that feel
        as good as they look.
      </p>
      <ButtonLink href="/about" variant="text" className="mt-8">Our story</ButtonLink>
    </section>
  );
}

function InstagramStrip() {
  const shots = ["ring", "earring", "necklace", "bracelet", "set", "anklet"] as const;
  return (
    <section className="mx-auto max-w-[1440px] px-4 md:px-10">
      <SectionHeading eyebrow="@zivan" title="Worn by you" />
      <ul className="grid grid-cols-3 gap-2 md:grid-cols-6 md:gap-3">
        {shots.map((s, i) => (
          <li key={s}>
            <JewelPlaceholder shape={s} line={i % 2 ? "fashion" : "silver"} worn label="Customer photo from Instagram" className="aspect-square" />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Newsletter() {
  return (
    <section className="mx-auto max-w-[1440px] px-4 py-20 md:px-10 md:py-28">
      <div className="mx-auto max-w-xl text-center">
        <h2 className="font-display text-3xl font-light text-ink md:text-4xl">10% off your first order</h2>
        <p className="mt-3 text-sm text-stone">New arrivals, private sales and care tips. No spam.</p>
        <NewsletterForm />
      </div>
    </section>
  );
}
