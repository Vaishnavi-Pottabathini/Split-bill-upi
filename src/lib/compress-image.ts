// Browser-only: shrinks a photo before upload.
// A 12-megapixel phone photo is 3–6 MB; at 1200 px wide it's ~200 KB and the
// receipt text is still sharp enough for Gemini. Smaller upload = faster scan
// on mobile data, and fewer tokens sent to the AI.

export interface CompressResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  /** false when we had to send the original (e.g. browser can't decode HEIC). */
  compressed: boolean;
}

export async function compressImage(
  file: File,
  { maxWidth = 1200, maxHeight = 3200, quality = 0.82 } = {},
): Promise<CompressResult> {
  const original = (): CompressResult => ({
    file,
    originalBytes: file.size,
    compressedBytes: file.size,
    width: 0,
    height: 0,
    compressed: false,
  });

  let bitmap: ImageBitmap;
  try {
    // "from-image" applies the phone's EXIF rotation, so the photo isn't sideways.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return original(); // let the server try it as-is
  }

  // Keep the aspect ratio; never upscale. Receipts are tall, so cap height too.
  const scale = Math.min(1, maxWidth / bitmap.width, maxHeight / bitmap.height);
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    return original();
  }
  ctx.fillStyle = "#ffffff"; // transparent PNG areas become white, not black
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob || blob.size >= file.size) return original(); // already small enough

  const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
  return {
    file: new File([blob], name, { type: "image/jpeg" }),
    originalBytes: file.size,
    compressedBytes: blob.size,
    width,
    height,
    compressed: true,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}