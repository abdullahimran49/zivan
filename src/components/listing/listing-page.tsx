import Link from "next/link";
import { ListingView } from "@/components/listing/listing-view";
import { Breadcrumbs } from "@/components/ui/breadcrumbs";
import { categories, lines, productsFor, type Line } from "@/lib/catalog-sample";

const intros: Record<string, string> = {
  rings: "Bands, solitaires and stacks, in sizes 6 to 10.",
  necklaces: "Pendants and chains, each with an extender for the perfect length.",
  earrings: "Studs, hoops and drops for every day and every occasion.",
  bracelets: "Cuffs and chains that sit well alone or stacked.",
  anklets: "Fine chains and ghungroo, made for summer and mehndi.",
  sets: "Matching pieces, boxed and ready to give.",
};

/** Shared by the line page (/silver) and the category page (/silver/rings). */
export function ListingPage({ line, category }: { line: Line; category?: string }) {
  const info = lines[line];
  const cat = categories.find((c) => c.slug === category);
  const title = cat ? `${info.short} ${cat.name}` : info.name;
  const products = productsFor(line, category);

  return (
    <>
      <header className={line === "silver" ? "bg-ivory" : "bg-sand"}>
        <div className="mx-auto max-w-[1440px] px-4 pb-8 pt-5 md:px-10 md:pb-12 md:pt-6">
          <Breadcrumbs
            items={[{ label: "Home", href: "/" }, ...(cat ? [{ label: info.name, href: info.href }, { label: cat.name }] : [{ label: info.name }])]}
          />
          <h1 className="mt-8 font-display text-4xl font-light text-ink md:mt-12 md:text-6xl">{title}</h1>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-stone">{cat ? intros[cat.slug] : info.tagline}</p>
        </div>
      </header>

      <nav aria-label={`${info.name} categories`} className="border-b border-line">
        <ul className="mx-auto flex max-w-[1440px] gap-2 overflow-x-auto px-4 py-4 [scrollbar-width:none] md:px-10">
          <li className="shrink-0">
            <Chip href={info.href} active={!cat}>All</Chip>
          </li>
          {categories.map((c) => (
            <li key={c.slug} className="shrink-0">
              <Chip href={`${info.href}/${c.slug}`} active={c.slug === cat?.slug}>{c.name}</Chip>
            </li>
          ))}
        </ul>
      </nav>

      <section aria-label="Products" className="mx-auto max-w-[1440px] px-4 pb-20 pt-1 md:px-10 md:pb-28 lg:pt-10">
        <ListingView products={products} />
      </section>
    </>
  );
}

function Chip({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-10 items-center rounded-full border px-5 text-sm transition-colors ${
        active ? "border-ink bg-ink text-paper" : "border-line bg-paper text-ink hover:border-ink"
      }`}
    >
      {children}
    </Link>
  );
}
