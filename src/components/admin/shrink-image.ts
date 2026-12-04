const MAX_EDGE = 2400;
const MAX_BYTES = 3.8 * 1024 * 1024;

/**
 * Phone photos are often 5-12 MB. Shrink to 2400 px JPEG in the browser (EXIF rotation applied)
 * so uploads are quick on mobile data and fit the request limit; the server re-encodes them.
 */
export async function shrinkImage(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    if (file.size <= MAX_BYTES) return file; // let the server try (it reads more formats)
    throw new Error(`${file.name}: this browser cannot read that photo. Save it as a JPEG and try again.`);
  }
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= MAX_BYTES && /jpe?g|png|webp/i.test(file.type)) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const quality of [0.9, 0.8, 0.7]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error(`${file.name}: this photo is too large even after shrinking.`);
}
