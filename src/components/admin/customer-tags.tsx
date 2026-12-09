/** A customer's tags as small labels. Risky stands out (alert colour, never colour alone: the word says it). */
export function CustomerTags({ tags }: { tags: string[] }) {
  if (tags.length === 0) return <span className="hidden md:block" />;
  return (
    <span className="col-span-2 flex flex-wrap gap-1.5 md:col-span-1">
      {tags.map((tag) => (
        <span
          key={tag}
          className={`label border px-2 py-1 text-[10px] ${tag === "Risky" ? "border-alert text-alert" : tag === "VIP" ? "border-ink text-ink" : "border-line text-stone"}`}
        >
          {tag}
        </span>
      ))}
    </span>
  );
}
