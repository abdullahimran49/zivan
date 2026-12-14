import Link from "next/link";

const tabs = [
  { href: "/admin/settings", label: "Shop info" },
  { href: "/admin/settings/delivery", label: "Delivery" },
  { href: "/admin/settings/cod", label: "Cash on delivery" },
  { href: "/admin/settings/messages", label: "WhatsApp messages" },
] as const;

/** The settings sections. Plain links, so they work before the page has loaded its scripts. */
export function SettingsTabs({ current }: { current: (typeof tabs)[number]["href"] }) {
  return (
    <nav aria-label="Settings sections" className="mt-6 border-b border-line">
      <ul className="flex flex-wrap gap-x-6">
        {tabs.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              aria-current={t.href === current ? "page" : undefined}
              className={`label inline-flex min-h-11 items-center whitespace-nowrap border-b-2 ${t.href === current ? "border-gold text-ink" : "border-transparent text-stone hover:text-ink"}`}
            >
              {t.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export const savedAtFormat = new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" });
