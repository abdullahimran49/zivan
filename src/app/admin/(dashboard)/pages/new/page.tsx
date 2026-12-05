import type { Metadata } from "next";
import Link from "next/link";
import { NewPostForm } from "@/components/admin/new-post-form";
import { requireStaff } from "@/lib/staff/session";

export const metadata: Metadata = { title: "New journal post" };

export default async function NewPostPage() {
  await requireStaff("content.edit");
  return (
    <div className="max-w-xl">
      <Link href="/admin/pages" className="text-sm text-stone underline underline-offset-4 hover:text-ink">All pages</Link>
      <h1 className="mt-3 font-display text-3xl">New journal post</h1>
      <p className="mt-2 text-sm text-stone">It starts as a draft. Nothing shows on the shop until you publish it.</p>
      <div className="mt-8">
        <NewPostForm />
      </div>
    </div>
  );
}
