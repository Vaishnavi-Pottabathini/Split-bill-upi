// The shape of a receipt at each step of the pipeline:
//
//   photo ──Gemini──▶ ExtractedReceipt (rupees, raw AI output, checked by zod)
//                          │ toPaiseReceipt()
//                          ▼
//                     ParsedReceipt (integer paise, what the app and DB use)

import { z } from "zod";
import { rupeesToPaise } from "./money";
import type { ReceiptValidation } from "./receipt-validation";

/* -------------------------------------------------------------------------- */
/* What we ask Gemini for (JSON Schema, sent with the request)                 */
/* -------------------------------------------------------------------------- */

const money = (description: string) => ({ type: "number", description });

/**
 * Gemini is forced to answer in exactly this shape (structured output).
 * Every field is required and "missing" is expressed as 0 or "" rather than
 * null; that keeps the model's job simple and the parsing predictable.
 */
export const receiptJsonSchema = {
  type: "object",
  properties: {
    status: {
      type: "string",
      enum: ["ok", "not_a_receipt", "unreadable"],
      description:
        "'ok' if this is a readable bill/receipt. 'not_a_receipt' if the image is not a bill. " +
        "'unreadable' if it is a bill but too blurry, dark or cut off to read the prices.",
    },
    status_reason: {
      type: "string",
      description: "Empty if status is 'ok'. Otherwise one short sentence explaining why.",
    },
    merchant_name: { type: "string", description: "Restaurant or shop name. Empty string if not visible." },
    items: {
      type: "array",
      description: "Every food/drink/product line, top to bottom. Never include tax, service charge, discount or total lines.",
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: "Item name as printed, typos fixed if obvious." },
          quantity: { type: "number", description: "Quantity. Use 1 if not printed." },
          unit_price: money("Price of ONE unit in rupees. If only the line total is printed, line total ÷ quantity."),
          total_item_price: money("Line total in rupees (quantity × unit price) as printed."),
        },
        required: ["name", "quantity", "unit_price", "total_item_price"],
      },
    },
    subtotal: money("Printed subtotal before taxes/charges in rupees. 0 if not printed."),
    cgst: money("CGST amount in rupees. 0 if not present."),
    sgst: money("SGST amount in rupees (UTGST counts as SGST). 0 if not present."),
    other_tax: money("Any OTHER tax in rupees: VAT, IGST, cess, etc., added together. 0 if none."),
    service_charge: money("Service charge in rupees. 0 if not present."),
    discount: money("Total discount in rupees as a POSITIVE number. 0 if none."),
    round_off: money("Round-off adjustment in rupees, keep its sign (e.g. -0.31 or 0.45). 0 if none."),
    grand_total: money("Final amount payable in rupees (the biggest 'Total'/'Net Amount'/'Grand Total')."),
  },
  required: [
    "status",
    "status_reason",
    "merchant_name",
    "items",
    "subtotal",
    "cgst",
    "sgst",
    "other_tax",
    "service_charge",
    "discount",
    "round_off",
    "grand_total",
  ],
} as const;

/* -------------------------------------------------------------------------- */
/* Checking what Gemini actually sent back (never trust AI output blindly)     */
/* -------------------------------------------------------------------------- */

/** Accepts 120, "120", "₹1,200.50"; treats null/missing as 0. */
const rupees = z.preprocess((v) => {
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "string") return Number(v.replace(/[₹,\s]/g, ""));
  return v;
}, z.number());

export const extractedReceiptSchema = z.object({
  status: z.enum(["ok", "not_a_receipt", "unreadable"]),
  status_reason: z.string().catch(""),
  merchant_name: z.string().catch(""),
  items: z
    .array(
      z.object({
        name: z.string(),
        quantity: rupees,
        unit_price: rupees,
        total_item_price: rupees,
      }),
    )
    .catch([]),
  subtotal: rupees,
  cgst: rupees,
  sgst: rupees,
  other_tax: rupees,
  service_charge: rupees,
  discount: rupees,
  round_off: rupees,
  grand_total: rupees,
});

export type ExtractedReceipt = z.infer<typeof extractedReceiptSchema>;

/* -------------------------------------------------------------------------- */
/* The app's own receipt type: integer paise everywhere                        */
/* -------------------------------------------------------------------------- */

export interface ParsedReceiptItem {
  name: string;
  quantity: number; // whole number, at least 1
  unitPricePaise: number;
  totalPricePaise: number;
}

export interface ParsedReceipt {
  merchantName: string | null;
  items: ParsedReceiptItem[];
  subtotalPaise: number; // as printed; 0 if the receipt didn't show one
  cgstPaise: number;
  sgstPaise: number;
  otherTaxPaise: number;
  serviceChargePaise: number;
  discountPaise: number; // positive
  roundOffPaise: number; // signed
  grandTotalPaise: number;
}

/** Converts Gemini's rupee numbers to paise and tidies obvious quirks. */
export function toPaiseReceipt(extracted: ExtractedReceipt): ParsedReceipt {
  const items: ParsedReceiptItem[] = extracted.items
    .filter((item) => item.name.trim() !== "")
    .map((item) => {
      let totalPricePaise = rupeesToPaise(item.total_item_price);
      let unitPricePaise = rupeesToPaise(item.unit_price);
      let quantity = item.quantity;

      // Fractional or missing quantities (e.g. "0.5 kg") are treated as one line.
      if (!Number.isInteger(quantity) || quantity < 1) {
        quantity = 1;
        if (totalPricePaise === 0) totalPricePaise = unitPricePaise;
        unitPricePaise = totalPricePaise;
      }
      // Model gave only the unit price.
      if (totalPricePaise === 0 && unitPricePaise !== 0) totalPricePaise = unitPricePaise * quantity;
      // Model gave only the line total.
      if (unitPricePaise === 0 && totalPricePaise !== 0) unitPricePaise = Math.round(totalPricePaise / quantity);

      return { name: item.name.trim(), quantity, unitPricePaise, totalPricePaise };
    });

  return {
    merchantName: extracted.merchant_name.trim() || null,
    items,
    subtotalPaise: rupeesToPaise(extracted.subtotal),
    cgstPaise: rupeesToPaise(extracted.cgst),
    sgstPaise: rupeesToPaise(extracted.sgst),
    otherTaxPaise: rupeesToPaise(extracted.other_tax),
    serviceChargePaise: rupeesToPaise(extracted.service_charge),
    discountPaise: Math.abs(rupeesToPaise(extracted.discount)),
    roundOffPaise: rupeesToPaise(extracted.round_off),
    grandTotalPaise: rupeesToPaise(extracted.grand_total),
  };
}

/* -------------------------------------------------------------------------- */
/* What /api/scan returns                                                      */
/* -------------------------------------------------------------------------- */

export type ScanErrorCode =
  | "RATE_LIMITED"
  | "NO_IMAGE"
  | "UNSUPPORTED_TYPE"
  | "IMAGE_TOO_LARGE"
  | "NOT_A_RECEIPT"
  | "IMAGE_UNREADABLE"
  | "AI_BUSY"
  | "AI_UNAVAILABLE"
  | "AI_BAD_RESPONSE"
  | "SERVER_MISCONFIGURED"
  | "INTERNAL_ERROR";

export interface ScanSuccess {
  ok: true;
  receipt: ParsedReceipt;
  validation: ReceiptValidation;
}

export interface ScanFailure {
  ok: false;
  error: { code: ScanErrorCode; message: string };
}

export type ScanResponse = ScanSuccess | ScanFailure;