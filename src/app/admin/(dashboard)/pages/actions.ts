"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { readPageForm } from "@/lib/admin/page-input";
import { createJournalPost, deleteJournalPost, discardPageDraft, NO_DRAFT, PageError, publishPage, savePageDraft, unpublishPage } from "@/lib/admin/pages";
import { slugify } from "@/lib/admin/product-input";
import { isJournalSlug } from "@/lib/content/blocks";
import { editablePage } from "@/lib/content/default-pages";
import { PhotoError, removePhotoFiles, storePagePhoto } from "@/lib/media/photos";
import { StorageUnavailableError } from "@/lib/media/storage";
import { PAGES_TAG } from "@/lib/page-content";
import { requireStaff } from "@/lib/staff/session";

export type PageFormState = { error?: string; fields?: Record<string, string> };
export type PageStepState = { error?: string };
export type PagePhotoResult = { error?: string; photo?: { key: string; width: number; height: number } };

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
/** A page address the editor could have sent: a content page or a journal address. */
const slugOf = (form: FormData) => {
  const s = str(form.get("slug"));
  return editablePage(s) || isJournalSlug(s) ? s : null;
};
const version = (form: FormData) => {
  const v = str(form.get("version"));
  return v === NO_DRAFT || /^(none:)?\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v) ? v : null;
};
const GONE = "This page no longer exists.";
const STALE = "This page is out of date. Reload it and try again.";

function refreshShop(slug: string) {
  updateTag(PAGES_TAG);
  revalidatePath("/admin/pages");
  revalidatePath(`/admin/pages/${slug}`);
}

export async function createPostAction(_prev: PageFormState, form: FormData): Promise<PageFormState> {
  const staff = await requireStaff("content.edit");
  const title = str(form.get("title"));
  const typed = str(form.get("slug")).trim().toLowerCase();
  const slug = typed || slugify(title).slice(0, 80).replace(/-+$/, "");
  try {
    await createJournalPost(staff, title, slug);
  } catch (error) {
    if (error instanceof PageError) return { error: error.message, fields: error.fields };
    throw error;
  }
  revalidatePath("/admin/pages");
  redirect(`/admin/pages/${slug}?created=1`);
}

export async function savePageAction(_prev: PageFormState, form: FormData): Promise<PageFormState> {
  const staff = await requireStaff("content.edit");
  const slug = slugOf(form);
  const expected = version(form);
  if (!slug) return { error: GONE };
  if (!expected) return { error: STALE };
  const read = readPageForm(form);
  if ("fields" in read) return { error: "Please check the highlighted fields.", fields: read.fields };
  let saved;
  try {
    saved = await savePageDraft(staff, slug, read.input, expected);
  } catch (error) {
    if (error instanceof PageError) return { error: error.message, fields: error.fields };
    throw error;
  }
  await removePhotoFiles(saved.removed);
  revalidatePath("/admin/pages");
  redirect(str(form.get("then")) === "preview" ? `/preview/page/${slug}` : `/admin/pages/${slug}?saved=1`);
}

/** Publish, discard, unpublish or delete, named by the pressed button ("op"). */
export async function pageStepAction(_prev: PageStepState, form: FormData): Promise<PageStepState> {
  const staff = await requireStaff("content.edit");
  const slug = slugOf(form);
  if (!slug) return { error: GONE };
  const op = str(form.get("op"));
  let removed: string[] = [];
  try {
    if (op === "publish" || op === "discard") {
      const expected = version(form);
      if (!expected) return { error: STALE };
      removed = (op === "publish" ? await publishPage(staff, slug, expected) : await discardPageDraft(staff, slug, expected)).removed;
    } else if (op === "unpublish") {
      await unpublishPage(staff, slug);
    } else if (op === "delete") {
      if (str(form.get("confirm")) !== "delete") return { error: "Tick the box to confirm, then delete." };
      removed = (await deleteJournalPost(staff, slug)).removed;
    } else {
      return { error: "Unknown action." };
    }
  } catch (error) {
    if (error instanceof PageError) return { error: error.message };
    throw error;
  }
  await removePhotoFiles(removed);
  refreshShop(slug);
  if (op === "delete") redirect("/admin/pages?deleted=1");
  redirect(`/admin/pages/${slug}?done=${op}`);
}

/** Stores a photo for a page (shrunk in the browser first). Nothing changes until the draft is saved. */
export async function uploadPagePhotoAction(form: FormData): Promise<PagePhotoResult> {
  await requireStaff("content.edit");
  const file = form.get("photo");
  if (!(file instanceof Blob) || file.size === 0) return { error: "Choose a photo." };
  if (file.size > 4 * 1024 * 1024) return { error: "That photo is too large to upload. Try again; it is made smaller first." };
  try {
    const stored = await storePagePhoto(file);
    return { photo: { key: stored.key, width: stored.width, height: stored.height } };
  } catch (error) {
    if (error instanceof PhotoError || error instanceof StorageUnavailableError) return { error: error.message };
    throw error;
  }
}
