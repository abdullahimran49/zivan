"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { readHomeForm } from "@/lib/admin/home-input";
import { discardHomeDraft, HomeError, NO_DRAFT, publishHome, saveHomeDraft } from "@/lib/admin/homepage";
import { HOME_TAG, HOME_VIDEO_KEY } from "@/lib/homepage";
import { PhotoError, removePhotoFiles, storeHomePhoto } from "@/lib/media/photos";
import { StorageUnavailableError } from "@/lib/media/storage";
import { confirmUploadedVideo, removeVideoFiles, startHomeVideoUpload, VideoError } from "@/lib/media/videos";
import { requireStaff } from "@/lib/staff/session";

export type HomeFormState = { error?: string; fields?: Record<string, string> };
export type HomeStepState = { error?: string };
export type HomePhotoResult = { error?: string; photo?: { key: string; width: number; height: number } };

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");
/** A draft version is "none", the ISO time of its last save, or "none:" and the time it was published or discarded; anything else is refused unread. */
const version = (form: FormData) => {
  const v = str(form.get("version"));
  return v === NO_DRAFT || /^(none:)?\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v) ? v : null;
};
const STALE = "This page is out of date. Reload it and try again.";

/** Removes files no version of the home page uses any more: photos, and the hero video. */
async function removeHomeFiles(keys: string[]) {
  const videos = keys.filter((k) => HOME_VIDEO_KEY.test(k));
  await removePhotoFiles(keys.filter((k) => !HOME_VIDEO_KEY.test(k)));
  await Promise.all(videos.map((k) => removeVideoFiles(k)));
}

export async function saveHomeDraftAction(_prev: HomeFormState, form: FormData): Promise<HomeFormState> {
  const staff = await requireStaff("content.edit");
  const expected = version(form);
  if (!expected) return { error: STALE };
  const read = readHomeForm(form);
  if ("fields" in read) return { error: "Please check the highlighted fields.", fields: read.fields };
  let saved;
  try {
    saved = await saveHomeDraft(staff, read.input, expected);
  } catch (error) {
    if (error instanceof HomeError) return { error: error.message, fields: error.fields };
    throw error;
  }
  await removeHomeFiles(saved.removed);
  revalidatePath("/admin/homepage");
  redirect(str(form.get("then")) === "preview" ? "/preview/home" : "/admin/homepage?saved=1");
}

export async function publishHomeAction(_prev: HomeStepState, form: FormData): Promise<HomeStepState> {
  const staff = await requireStaff("content.edit");
  const expected = version(form);
  if (!expected) return { error: STALE };
  let done;
  try {
    done = await publishHome(staff, expected);
  } catch (error) {
    if (error instanceof HomeError) return { error: error.message };
    throw error;
  }
  updateTag(HOME_TAG);
  await removeHomeFiles(done.removed);
  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?published=1");
}

export async function discardHomeDraftAction(_prev: HomeStepState, form: FormData): Promise<HomeStepState> {
  const staff = await requireStaff("content.edit");
  const expected = version(form);
  if (!expected) return { error: STALE };
  if (str(form.get("confirm")) !== "discard") return { error: "Tick the box to confirm, then discard." };
  let done;
  try {
    done = await discardHomeDraft(staff, expected);
  } catch (error) {
    if (error instanceof HomeError) return { error: error.message };
    throw error;
  }
  await removeHomeFiles(done.removed);
  revalidatePath("/admin/homepage");
  redirect("/admin/homepage?discarded=1");
}

/**
 * Stores a hero photo (shrunk in the browser first) and returns its key for the editor's form.
 * Nothing changes on the home page until the draft is saved and published.
 */
export async function uploadHomePhotoAction(form: FormData): Promise<HomePhotoResult> {
  await requireStaff("content.edit");
  const file = form.get("photo");
  if (!(file instanceof Blob) || file.size === 0) return { error: "Choose a photo." };
  if (file.size > 4 * 1024 * 1024) return { error: "That photo is too large to upload. Try again; it is made smaller first." };
  try {
    const stored = await storeHomePhoto(file);
    return { photo: { key: stored.key, width: stored.width, height: stored.height } };
  } catch (error) {
    if (error instanceof PhotoError || error instanceof StorageUnavailableError) return { error: error.message };
    throw error;
  }
}

export type HomeVideoStart = { error?: string; key?: string; url?: string };

/**
 * Step 1 of a hero video: where the browser uploads the file (straight to storage). Nothing changes
 * on the home page until the draft is saved and published.
 */
export async function startHomeVideoUploadAction(type: string, bytes: number): Promise<HomeVideoStart> {
  await requireStaff("content.edit");
  try {
    return await startHomeVideoUpload(String(type).slice(0, 50), Number(bytes));
  } catch (error) {
    if (error instanceof VideoError || error instanceof StorageUnavailableError) return { error: error.message };
    throw error;
  }
}

/** Step 2: the upload arrived whole. The editor then keeps the key in the form until it is saved. */
export async function confirmHomeVideoAction(key: string, bytes: number): Promise<{ error?: string }> {
  await requireStaff("content.edit");
  if (!HOME_VIDEO_KEY.test(String(key))) return { error: "That upload is not a hero video. Please try again." };
  if (!(await confirmUploadedVideo(String(key), Number(bytes)))) return { error: "The video did not finish uploading. Please try again." };
  return {};
}
