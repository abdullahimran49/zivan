import { ButtonLink } from "@/components/ui/button-link";

export function SectionHeading({ eyebrow, title, href, id }: { eyebrow: string; title: string; href?: string; id?: string }) {
  return (
    <div className="mb-8 flex items-end justify-between gap-4 md:mb-10">
      <div>
        <p className="label text-stone">{eyebrow}</p>
        <h2 id={id} className="mt-2 font-display text-3xl font-light text-ink md:text-[2.75rem]">{title}</h2>
      </div>
      {href && <ButtonLink href={href} variant="text">View all</ButtonLink>}
    </div>
  );
}
