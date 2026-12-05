import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { buttonClass } from "@/components/admin/button-class";
import { CollectionList } from "@/components/admin/collection-forms";
import { Notice } from "@/components/admin/form";
import { categoriesForRules, listCollections, ruleOf } from "@/lib/admin/collections";
import { describeRule, systemUse } from "@/lib/collections";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Collections" };

const menuLabel = { SILVER: "Silver", FASHION: "Fashion" } as const;

export default async function CollectionsPage({ searchParams }: PageProps<"/admin/collections">) {
  await requireStaff("catalog.collections");
  const [rows, categories, sp] = await Promise.all([listCollections(), categoriesForRules(), searchParams]);
  const categoryName = (slug: string) => categories.find((c) => c.slug === slug)?.name ?? slug;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl">Collections</h1>
        <Link href="/admin/collections/new" className={buttonClass("solid")}>
          <Plus className="h-4 w-4" aria-hidden strokeWidth={1.5} /> New collection
        </Link>
      </div>
      <p className="mt-3 max-w-2xl text-sm text-stone">
        Groups of pieces with their own page on the shop. Featured ones appear in the menu, in the order below.
      </p>
      {sp.deleted && (
        <div className="mt-4">
          <Notice tone="success">Collection deleted. Its pieces are still in the shop.</Notice>
        </div>
      )}
      <div className="mt-6">
        <CollectionList
          rows={rows.map((c) => {
            const rule = ruleOf(c);
            const n = c._count.products;
            return {
              id: c.id,
              name: c.name,
              slug: c.slug,
              summary: c.kind === "RULE" ? `By rule: ${rule ? describeRule(rule, categoryName) : "unreadable rule, shows nothing"}` : `Hand-picked, ${n} ${n === 1 ? "piece" : "pieces"}`,
              menu: c.isFeatured ? (c.line ? menuLabel[c.line] : "Both lines") : null,
              use: systemUse(c.slug),
            };
          })}
        />
      </div>
    </>
  );
}
