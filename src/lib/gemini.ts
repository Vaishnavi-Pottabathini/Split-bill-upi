// Sends a receipt photo to Gemini and gets structured JSON back.
// SERVER ONLY: this file reads GEMINI_API_KEY, which must never reach the browser.
// (Next.js only exposes env vars starting with NEXT_PUBLIC_ to the browser,
//  so keep the key's name exactly GEMINI_API_KEY.)

import { ApiError, GoogleGenAI } from "@google/genai";
import { extractedReceiptSchema, receiptJsonSchema, type ExtractedReceipt, type ScanErrorCode } from "./receipt-schema";

// Latest stable Flash model as of Dec 2026. Override with GEMINI_MODEL in .env
// if Google retires it or your key's free tier doesn't include it.
const DEFAULT_MODEL = "gemini-3.8-flash";
const TIMEOUT_MS = 25_000;

const SYSTEM_PROMPT = `You read photos of Indian restaurant bills and shop receipts and return their contents as JSON.

Rules:
- Amounts are in Indian rupees. Return plain numbers: 1249.50, not "₹1,249.50".
- "items" contains ONLY things that were ordered (food, drinks, products), in printed order.
  Never put CGST, SGST, VAT, service charge, discount, round off, subtotal or total lines in "items".
- If an item line has no quantity, quantity is 1.
- CGST and SGST are separate fields. If only a combined "GST" is printed, split it equally into cgst and sgst.
- Discounts are positive numbers in "discount". Round off keeps its sign.
- grand_total is the final amount the customer pays.
- Copy numbers exactly as printed. Do not "fix" the bill's arithmetic.
- If the image is not a bill or receipt, set status "not_a_receipt" and leave items empty.
- If it is a bill but you cannot read the prices reliably, set status "unreadable".`;

export class ScanError extends Error {
  constructor(
    public readonly code: ScanErrorCode,
    message: string,
    public readonly httpStatus: number,
  ) {
    super(message);
    this.name = "ScanError";
  }
}

let client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new ScanError("SERVER_MISCONFIGURED", "GEMINI_API_KEY is missing from .env.", 500);
  }
  client ??= new GoogleGenAI({ apiKey });
  return client;
}

/**
 * Reads one receipt image. The image stays in memory: it's base64-encoded,
 * sent to Gemini, and garbage-collected after this function returns.
 */
export async function extractReceipt(image: Buffer, mimeType: string): Promise<ExtractedReceipt> {
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;

  let text: string | undefined;
  try {
    const response = await getClient().models.generateContent({
      model,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType, data: image.toString("base64") } },
            { text: "Extract this receipt." },
          ],
        },
      ],
      config: {
        systemInstruction: SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseJsonSchema: receiptJsonSchema,
        temperature: 0, // we want the same answer every time, not creativity
        abortSignal: AbortSignal.timeout(TIMEOUT_MS),
      },
    });
    text = response.text;
  } catch (error) {
    throw toScanError(error, model);
  }

  if (!text) {
    throw new ScanError("AI_BAD_RESPONSE", "The AI returned an empty answer. Please try again.", 502);
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ScanError("AI_BAD_RESPONSE", "The AI's answer wasn't valid JSON. Please try again.", 502);
  }

  const parsed = extractedReceiptSchema.safeParse(json);
  if (!parsed.success) {
    console.error("[scan] Gemini JSON failed validation:", parsed.error.issues);
    throw new ScanError("AI_BAD_RESPONSE", "The AI's answer was missing fields. Please try again.", 502);
  }
  return parsed.data;
}

function toScanError(error: unknown, model: string): ScanError {
  if (error instanceof ScanError) return error;

  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return new ScanError("AI_UNAVAILABLE", "Reading the receipt took too long. Please try again.", 504);
  }

  // Node's fetch throws "TypeError: fetch failed" when it can't reach Google at all.
  if (error instanceof TypeError && /fetch failed/i.test(error.message)) {
    console.error("[scan] Could not reach Gemini:", error.cause ?? error);
    return new ScanError("AI_UNAVAILABLE", "Couldn't reach the AI service. Check the server's internet connection.", 502);
  }

  if (error instanceof ApiError) {
    // Full details go to your terminal; the user gets a friendly message.
    console.error(`[scan] Gemini API error ${error.status}:`, error.message);
    if (error.status === 401 || error.status === 403) {
      return new ScanError("SERVER_MISCONFIGURED", "Gemini rejected the API key. Check GEMINI_API_KEY in .env.", 500);
    }
    if (error.status === 404) {
      return new ScanError(
        "SERVER_MISCONFIGURED",
        `Gemini model "${model}" isn't available for this key. Set GEMINI_MODEL in .env to a model listed in AI Studio.`,
        500,
      );
    }
    if (error.status === 429) {
      return new ScanError("AI_BUSY", "The AI is rate-limited right now. Wait a minute and try again.", 503);
    }
    if (error.status === 400) {
      return new ScanError("AI_UNAVAILABLE", "The AI couldn't process this image. Try a clearer photo.", 502);
    }
    return new ScanError("AI_UNAVAILABLE", "The AI service is having trouble. Please try again shortly.", 502);
  }

  console.error("[scan] Unexpected error calling Gemini:", error);
  return new ScanError("INTERNAL_ERROR", "Something went wrong while reading the receipt.", 500);
}