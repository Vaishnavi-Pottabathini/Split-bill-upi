// POST /api/scan
// Body: multipart/form-data with one field, "image" (a JPEG/PNG/WebP/HEIC file).
// Returns: ScanResponse JSON. See src/lib/receipt-schema.ts.
//
// Pipeline: rate limit -> check file -> Gemini -> zod check -> paise -> validate.

import { extractReceipt, ScanError } from "@/lib/gemini";
import { createRateLimiter, getClientIp } from "@/lib/rate-limit";
import { toPaiseReceipt, type ScanErrorCode, type ScanResponse } from "@/lib/receipt-schema";
import { validateReceipt } from "@/lib/receipt-validation";

// Runs on Node.js (the default), so Buffer and the Gemini SDK work.
export const maxDuration = 30; // seconds; Gemini usually answers in 3–10

const MAX_BYTES = 6 * 1024 * 1024; // 6 MB. Compressed uploads are ~150–400 KB.
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

// 10 scans per IP every 10 minutes.
const checkRateLimit = createRateLimiter({ limit: 10, windowMs: 10 * 60 * 1000 });

function fail(status: number, code: ScanErrorCode, message: string, headers?: HeadersInit) {
  const body: ScanResponse = { ok: false, error: { code, message } };
  return Response.json(body, { status, headers });
}

export async function POST(request: Request) {
  const limit = checkRateLimit(getClientIp(request));
  if (!limit.allowed) {
    const wait =
      limit.retryAfterSeconds >= 60
        ? `${Math.ceil(limit.retryAfterSeconds / 60)} minutes`
        : `${limit.retryAfterSeconds} seconds`;
    return fail(429, "RATE_LIMITED", `Too many scans. Try again in ${wait}.`, {
      "Retry-After": String(limit.retryAfterSeconds),
    });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "NO_IMAGE", "Send the photo as multipart/form-data in a field named \"image\".");
  }

  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) {
    return fail(400, "NO_IMAGE", "No photo was received. Please choose an image.");
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    return fail(415, "UNSUPPORTED_TYPE", "Please upload a JPEG, PNG, WebP or HEIC photo.");
  }
  if (file.size > MAX_BYTES) {
    return fail(413, "IMAGE_TOO_LARGE", "That photo is over 6 MB. Try a smaller one.");
  }

  // Privacy: the image only ever lives in this Buffer. Nothing touches disk or
  // cloud storage, and it is discarded when this request finishes.
  const image = Buffer.from(await file.arrayBuffer());

  try {
    const extracted = await extractReceipt(image, file.type);

    if (extracted.status === "not_a_receipt") {
      return fail(422, "NOT_A_RECEIPT", "That doesn't look like a bill or receipt. Try another photo.");
    }
    if (extracted.status === "unreadable") {
      const reason = extracted.status_reason ? ` (${extracted.status_reason})` : "";
      return fail(422, "IMAGE_UNREADABLE", `The receipt is hard to read${reason}. Retake it flat, in good light.`);
    }

    const receipt = toPaiseReceipt(extracted);
    if (receipt.items.length === 0) {
      return fail(422, "IMAGE_UNREADABLE", "No line items could be read. Make sure the whole bill is in the photo.");
    }

    const body: ScanResponse = { ok: true, receipt, validation: validateReceipt(receipt) };
    return Response.json(body);
  } catch (error) {
    if (error instanceof ScanError) return fail(error.httpStatus, error.code, error.message);
    console.error("[scan] Unexpected error:", error);
    return fail(500, "INTERNAL_ERROR", "Something went wrong while reading the receipt.");
  }
}