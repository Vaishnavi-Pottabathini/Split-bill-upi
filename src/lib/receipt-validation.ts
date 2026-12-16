// Checks that a receipt's numbers add up. Pure function, safe on server and
// client: Stage 2's correction screen re-runs it on every edit.
//
// The core rule (all in paise):
//   sum(item totals) + CGST + SGST + other tax + service charge − discount + round-off
//     === grand total

import { formatINR, sumPaise } from "./money";
import type { ParsedReceipt } from "./receipt-schema";

export type ValidationSeverity = "error" | "warning";

export type ValidationCode =
  | "NO_ITEMS"
  | "MATH_MISMATCH"
  | "SUBTOTAL_MISMATCH"
  | "LINE_TOTAL_MISMATCH"
  | "NEGATIVE_ITEM"
  | "NON_POSITIVE_TOTAL";

export interface ValidationIssue {
  code: ValidationCode;
  severity: ValidationSeverity;
  message: string;
  /** Which item row the issue is about, when it's about one row. */
  itemIndex?: number;
}

export interface ReceiptValidation {
  /** true when there are no "error" issues (warnings are allowed). */
  isValid: boolean;
  itemsTotalPaise: number;
  computedGrandTotalPaise: number;
  printedGrandTotalPaise: number;
  /** printed − computed. 0 means the maths checks out. */
  differencePaise: number;
  issues: ValidationIssue[];
}

export function validateReceipt(receipt: ParsedReceipt): ReceiptValidation {
  const issues: ValidationIssue[] = [];

  const itemsTotalPaise = sumPaise(receipt.items.map((item) => item.totalPricePaise));
  const computedGrandTotalPaise =
    itemsTotalPaise +
    receipt.cgstPaise +
    receipt.sgstPaise +
    receipt.otherTaxPaise +
    receipt.serviceChargePaise -
    receipt.discountPaise +
    receipt.roundOffPaise;
  const differencePaise = receipt.grandTotalPaise - computedGrandTotalPaise;

  if (receipt.items.length === 0) {
    issues.push({ code: "NO_ITEMS", severity: "error", message: "No items found on this receipt." });
  }

  if (receipt.grandTotalPaise <= 0) {
    issues.push({
      code: "NON_POSITIVE_TOTAL",
      severity: "error",
      message: "The grand total is missing or ₹0. Enter it from the receipt.",
    });
  }

  if (differencePaise !== 0) {
    const direction = differencePaise > 0 ? "more" : "less";
    issues.push({
      code: "MATH_MISMATCH",
      severity: "error",
      message:
        `Items and charges add up to ${formatINR(computedGrandTotalPaise)}, but the receipt total is ` +
        `${formatINR(receipt.grandTotalPaise)} (${formatINR(Math.abs(differencePaise))} ${direction}). ` +
        `A line was probably missed or misread.`,
    });
  }

  // Printed subtotal (if any) should equal the items we found. A warning only:
  // the grand-total check above is the one that matters for splitting.
  if (receipt.subtotalPaise > 0 && receipt.subtotalPaise !== itemsTotalPaise) {
    issues.push({
      code: "SUBTOTAL_MISMATCH",
      severity: "warning",
      message: `Items add up to ${formatINR(itemsTotalPaise)} but the printed subtotal is ${formatINR(receipt.subtotalPaise)}.`,
    });
  }

  receipt.items.forEach((item, itemIndex) => {
    if (item.totalPricePaise < 0) {
      issues.push({
        code: "NEGATIVE_ITEM",
        severity: "warning",
        itemIndex,
        message: `"${item.name}" has a negative price. Discounts belong in the discount field.`,
      });
    }
    // Unit prices are sometimes rounded on the paper, so allow 1 paisa per unit.
    const expected = item.quantity * item.unitPricePaise;
    if (Math.abs(expected - item.totalPricePaise) > item.quantity) {
      issues.push({
        code: "LINE_TOTAL_MISMATCH",
        severity: "warning",
        itemIndex,
        message: `"${item.name}": ${item.quantity} × ${formatINR(item.unitPricePaise)} isn't ${formatINR(item.totalPricePaise)}.`,
      });
    }
  });

  return {
    isValid: !issues.some((issue) => issue.severity === "error"),
    itemsTotalPaise,
    computedGrandTotalPaise,
    printedGrandTotalPaise: receipt.grandTotalPaise,
    differencePaise,
    issues,
  };
}