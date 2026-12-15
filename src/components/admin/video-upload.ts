"use client";

/** Browser-side helpers for video uploads (product videos and the home page hero). */

export const UNPLAYABLE =
  "This video cannot be played in this browser, so shoppers may not see it either. On an iPhone, set Settings → Camera → Formats → Most Compatible and record again, or export it as MP4.";

/** What the browser can tell about a chosen video: its length, size and a poster frame to show before it plays. */
export async function readVideo(file: File): Promise<{ seconds: number; width: number; height: number; poster: Blob }> {
  const url = URL.createObjectURL(file);
  const el = document.createElement("video");
  el.muted = true;
  el.playsInline = true;
  el.preload = "auto";
  el.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      el.onloadedmetadata = () => resolve();
      el.onerror = () => reject(new Error("unplayable"));
    });
    const seconds = el.duration;
    // A frame a little in, not the often-black first one.
    await new Promise<void>((resolve, reject) => {
      el.onseeked = () => resolve();
      el.onerror = () => reject(new Error("unplayable"));
      el.currentTime = Math.min(1, seconds / 2 || 0);
    });
    const canvas = document.createElement("canvas");
    canvas.width = el.videoWidth;
    canvas.height = el.videoHeight;
    canvas.getContext("2d")!.drawImage(el, 0, 0);
    const poster = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("unplayable"))), "image/jpeg", 0.9));
    return { seconds, width: el.videoWidth, height: el.videoHeight, poster };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** PUT the file to the address the server gave (R2, or the local stand-in), reporting progress. */
export function putVideo(url: string, file: File, onProgress: (percent: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", "video/mp4");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(String(xhr.status))));
    xhr.onerror = () => reject(new Error("network"));
    xhr.send(file);
  });
}
