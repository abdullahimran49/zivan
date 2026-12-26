import Link from "next/link";
import { Gem, RefreshCcw, Truck, Wallet } from "lucide-react";
import { Diamond } from "@/components/brand/logo";
import { ProductRow } from "@/components/product/product-row";
import { NewsletterForm } from "@/components/site/newsletter-form";
import { ButtonLink } from "@/components/ui/button-link";
import { SectionHeading } from "@/components/ui/section-heading";
import { JewelPlaceholder } from "@/components/ui/jewel-placeholder";
import { ProductPhoto } from "@/components/product/photo";
import { HeroVideo } from "./hero-video";
import type { CatalogProduct } from "@/lib/catalog-types";
import type { HomeContent } from "@/lib/homepage";
import { categories, lines } from "@/lib/catalog-types";
import { EXCHANGE_RULES } from "@/lib/exchanges/rules";
import { giftEditsIn } from "@/lib/gifts";

/** `days`: delivery time across Pakistan, from the live delivery settings ("2 to 5"). */
const trust = (days: string) => [
  { icon: Gem, title: "Certified 925 silver", text: "Stamped and carded" },
  { icon: Wallet, title: "Cash on delivery", text: "Across Pakistan" },
  { icon: Truck, title: `${days} day delivery`, text: "Tracked to your door" },
  { icon: RefreshCcw, title: "Easy exchanges", text: `Within ${EXCHANGE_RULES.windowDays} days` },
];

const occasions = [...giftEditsIn("occasion"), ...giftEditsIn("recipient")];

export type HomeRowData = { eyebrow: string; title: string; href: string; items: CatalogProduct[] };

/**
 * The home page, drawn from its content (the published copy on the shop, the draft in the staff
 * preview). Featured rows: the first sits under the line tiles, the rest under the categories.
 * A row whose collection has nothing live in it is left out.
 */
export function HomeView({ content, rows, deliveryDays }: { content: HomeContent; rows: HomeRowData[]; deliveryDays: string }) {
  const [first, ...others] = rows;
  return (
    <>
      <Hero hero={content.hero} />
      <TrustStrip days={deliveryDays} />
      <LineTiles photos={content.lines} />
      {first && <ProductRow {...first} />}
      <CategoryTiles />
      {others.map((row) => (
        <ProductRow key={row.href} {...row} />
      ))}
      <GiftingBand />
      <BrandStory />
      <InstagramStrip />
      <Newsletter />
    </>
  );
}

function Hero({ hero }: { hero: HomeContent["hero"] }) {
  return (
    <section className="relative">
      <div className="grid md:min-h-[78vh] md:grid-cols-2">
        {hero.photo ? (
          <div className="relative order-1 md:order-2">
            <ProductPhoto
              photo={{ ...hero.photo, worn: true }}
              sizes="(min-width: 768px) 50vw, 100vw"
              priority
              className="aspect-[4/3] h-full w-full bg-ivory md:aspect-auto"
            />
            {hero.video && <HeroVideo video={hero.video} posterKey={hero.photo.key} />}
          </div>
        ) : (
          <JewelPlaceholder shape="necklace" line="silver" worn label="Model wearing the Seher pendant in silver" className="order-1 aspect-[4/3] md:order-2 md:aspect-auto" />
        )}
        <div className="order-2 flex flex-col justify-center bg-ivory px-6 py-10 md:order-1 md:px-16 md:py-14 lg:px-24">
          {hero.eyebrow && <p className="label animate-fade-up text-stone">{hero.eyebrow}</p>}
          <h1 className="mt-5 break-words font-display text-[2.6rem] font-light leading-[1.05] text-ink md:text-6xl lg:text-7xl">
            {hero.headline}
            {hero.emphasis && (
              <>
                <br />
                <em className="font-light">{hero.emphasis}</em>
              </>
            )}
          </h1>
          {hero.intro && <p className="mt-6 max-w-md animate-fade-up text-[0.95rem] leading-relaxed text-stone">{hero.intro}</p>}
          <div className="mt-9 flex animate-fade-up flex-wrap gap-3">
            <ButtonLink href={hero.primary.href}>{hero.primary.label}</ButtonLink>
            {hero.secondary && (
              <ButtonLink href={hero.secondary.href} variant="outline">{hero.secondary.label}</ButtonLink>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function TrustStrip({ days }: { days: string }) {
  return (
    <section aria-label="Why ZIVAN" className="border-b border-line">
      <ul className="mx-auto grid max-w-[1440px] grid-cols-2 gap-y-6 px-4 py-7 md:grid-cols-4 md:px-10">
        {trust(days).map(({ icon: Icon, title, text }) => (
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

/** The Silver and Fashion tiles: the shop's photo for each once one is published, else the drawn placeholder. */
function LineTiles({ photos }: { photos: HomeContent["lines"] }) {
  return (
    <section className="mx-auto max-w-[1440px] px-4 pt-16 md:px-10 md:pt-24">
      <div className="grid gap-4 md:grid-cols-2 md:gap-6">
        {(["silver", "fashion"] as const).map((key) => (
          <Link key={key} href={lines[key].href} className="group relative block overflow-hidden">
            <div className="overflow-hidden">
              {photos[key] ? (
                <ProductPhoto
                  photo={{ ...photos[key], worn: true }}
                  sizes="(min-width: 768px) 50vw, 100vw"
                  className="aspect-[4/3] w-full bg-ivory object-cover transition-transform duration-700 ease-[var(--ease-soft)] group-hover:scale-[1.03] md:aspect-[5/6]"
                />
              ) : (
                <JewelPlaceholder
                  shape={key === "silver" ? "ring" : "earring"}
                  line={key}
                  label={lines[key].name}
                  className="aspect-[4/3] transition-transform duration-700 ease-[var(--ease-soft)] group-hover:scale-[1.03] md:aspect-[5/6]"
                />
              )}
            </div>
            {/* Over a photo on larger screens the words sit on an ivory panel, so they stay readable on any picture. */}
            <div className={`pt-5 md:absolute md:bottom-0 md:left-0 ${photos[key] ? "md:m-6 md:max-w-sm md:bg-ivory/95 md:p-8" : "md:inset-x-0 md:p-10"}`}>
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

function CategoryTiles() {
  return (
    <section aria-label="Shop by category" className="mx-auto max-w-[1440px] px-4 pt-16 md:px-10 md:pt-24">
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
              {giftEditsIn("price").map((b) => (
                <li key={b.slug}>
                  <Link href={`/gifts/${b.slug}`} className="flex min-h-14 items-center justify-between border border-line bg-paper px-5 text-sm text-ink transition-colors hover:border-ink">
                    {b.name}
                    <span aria-hidden className="text-gold">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="label mb-4 text-stone">By occasion or person</p>
            <ul className="flex flex-wrap gap-2">
              {occasions.map((o) => (
                <li key={o.slug}>
                  <Link href={`/gifts/${o.slug}`} className="inline-flex min-h-11 items-center rounded-full border border-line bg-paper px-5 text-sm text-ink transition-colors hover:border-ink">
                    {o.name}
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
        <h2 className="font-display text-3xl font-light text-ink md:text-4xl">Hear about new pieces first</h2>
        <p className="mt-3 text-sm text-stone">New arrivals, private sales and care tips. No spam.</p>
        <NewsletterForm />
      </div>
    </section>
  );
}
