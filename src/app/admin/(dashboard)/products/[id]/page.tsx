import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PhotoManager } from "@/components/admin/photo-manager";
import { ProductEditor } from "@/components/admin/product-editor";
import { VideoManager } from "@/components/admin/video-manager";
import { PHOTO_QUALITY } from "@/lib/media/photo-quality";
import { getCategoriesForEdit, getProductForEdit, latestSilverRate } from "@/lib/admin/products";
import { productHref } from "@/lib/catalog-types";
import { can } from "@/lib/staff/roles";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "Edit piece" };

const notices: Record<string, string> = {
  save: "Saved.",
  publish: "Saved and live on the shop.",
  schedule: "Saved and scheduled. It goes live on its own at the time shown.",
  unpublish: "Saved and hidden from the shop (draft).",
  archive: "Archived. It no longer shows on the shop.",
};

export default async function EditProductPage({ params, searchParams }: PageProps<"/admin/products/[id]">) {
  const staff = await requireStaff("catalog.view");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [product, categories, rate] = await Promise.all([getProductForEdit(id), getCategoriesForEdit(), latestSilverRate()]);
  if (!product) notFound();

  const canPublish = can(staff.role, "catalog.publish");
  const readOnly = !can(staff.role, "catalog.edit") || (product.status !== "DRAFT" && !canPublish);
  const canSeeCost = can(staff.role, "catalog.cost");
  const notice = sp.created ? "Draft saved. Add photos below, then put it live when it is ready." : notices[String(sp.saved)];
  const live = product.status === "LIVE";

  return (
    <>
      <Link href="/admin/products" className="text-sm text-stone underline underline-offset-4 hover:text-ink">All products</Link>
      <div className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h1 className="font-display text-3xl">{product.name}</h1>
        <span className="label text-stone">{product.status.toLowerCase()}</span>
        <Link href={`/preview/product/${product.id}`} prefetch={false} target="_blank" className="text-sm text-ink underline underline-offset-4 hover:text-stone">
          Preview the last save<span className="sr-only"> (opens in a new tab)</span>
        </Link>
      </div>

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_340px]">
        <div className="lg:order-2">
          <PhotoManager
            productId={product.id}
            productName={product.name}
            readOnly={readOnly}
            photos={product.media.map((m) => ({ id: m.id, key: m.key, alt: m.alt, isWorn: m.isWorn, small: Math.min(m.width, m.height) < PHOTO_QUALITY.goodEdge }))}
          />
          <div className="mt-6">
            <VideoManager productId={product.id} productName={product.name} readOnly={readOnly} video={product.videoKey ? { key: product.videoKey, alt: product.videoAlt } : null} />
          </div>
        </div>
        <div className="lg:order-1">
          <ProductEditor
            key={product.updatedAt.toISOString()}
            notice={notice}
            photoCount={product.media.length}
            product={{
              ...product,
              updatedAt: product.updatedAt.toISOString(),
              publishAt: product.publishAt?.toISOString() ?? null,
              variants: product.variants.map((v) => ({ ...v, costMinor: canSeeCost ? v.costMinor : null })),
            }}
            categories={categories}
            silverRatePerGram={rate?.ratePaisaPerGram ?? null}
            canPublish={canPublish}
            canSeeCost={canSeeCost}
            readOnly={readOnly}
            shopHref={live ? productHref({ line: product.line === "SILVER" ? "silver" : "fashion", category: product.category.slug, slug: product.slug }) : null}
          />
        </div>
      </div>
    </>
  );
}
