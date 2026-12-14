"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AdminNav({ links }: { links: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Dashboard" className="order-last w-full min-w-0 sm:order-none sm:w-auto sm:flex-1">
      <ul className="-mx-3 flex gap-1 overflow-x-auto lg:flex-wrap lg:overflow-visible">
        {links.map((l) => {
          const active = path === l.href || path.startsWith(`${l.href}/`);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={active ? "page" : undefined}
                className={`label flex min-h-11 items-center whitespace-nowrap border-b-2 px-3 ${active ? "border-gold text-ink" : "border-transparent text-stone hover:text-ink"}`}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
