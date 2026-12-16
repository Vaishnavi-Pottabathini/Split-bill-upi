import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRateLimiter } from "./rate-limit";
import { extractedReceiptSchema, toPaiseReceipt } from "./receipt-schema";
import { validateReceipt } from "./receipt-validation";
import { SAMPLE_RECEIPT } from "./sample-receipt";

describe("validateReceipt", () => {
  it("passes the sample bill", () => {
    const v = validateReceipt(SAMPLE_RECEIPT);
    assert.equal(v.isValid, true);
    assert.equal(v.differencePaise, 0);
    assert.deepEqual(v.issues, []);
  });

  it("flags a missed line as a maths mismatch", () => {
    const broken = { ...SAMPLE_RECEIPT, items: SAMPLE_RECEIPT.items.slice(1) }; // drop the biryani
    const v = validateReceipt(broken);
    assert.equal(v.isValid, false);
    assert.equal(v.differencePaise, 69800);
    assert.ok(v.issues.some((i) => i.code === "MATH_MISMATCH" && i.severity === "error"));
    assert.ok(v.issues.some((i) => i.code === "SUBTOTAL_MISMATCH"));
  });

  it("warns (but doesn't fail) when qty × price doesn't match a line total", () => {
    const items = SAMPLE_RECEIPT.items.map((item, i) => (i === 2 ? { ...item, unitPricePaise: 6900 } : item));
    const v = validateReceipt({ ...SAMPLE_RECEIPT, items });
    assert.equal(v.isValid, true);
    assert.equal(v.issues[0].code, "LINE_TOTAL_MISMATCH");
    assert.equal(v.issues[0].itemIndex, 2);
  });

  it("fails an empty receipt", () => {
    const v = validateReceipt({ ...SAMPLE_RECEIPT, items: [], subtotalPaise: 0, grandTotalPaise: 0 });
    assert.equal(v.isValid, false);
    assert.ok(v.issues.some((i) => i.code === "NO_ITEMS"));
  });
});

describe("Gemini output -> paise receipt", () => {
  // Shaped exactly like a Gemini answer, including a few typical quirks.
  const geminiAnswer = {
    status: "ok",
    status_reason: "",
    merchant_name: " Spice Route Kitchen ",
    items: [
      { name: "Chicken Dum Biryani", quantity: 2, unit_price: 349, total_item_price: 698 },
      { name: "Paneer Butter Masala", quantity: 1, unit_price: 289, total_item_price: 289 },
      { name: "Butter Naan", quantity: 4, unit_price: 59, total_item_price: "236.00" }, // string
      { name: "Mutton Seekh Kebab", quantity: 0, unit_price: 0, total_item_price: 429 }, // no qty
      { name: "Fresh Lime Soda", quantity: 3, unit_price: 99, total_item_price: 0 }, // no line total
      { name: "Double Ka Meetha", quantity: 2, unit_price: 149, total_item_price: 298 },
    ],
    subtotal: 2247,
    cgst: 56.36,
    sgst: 56.36,
    other_tax: null, // model sent null instead of 0
    service_charge: 107.35,
    discount: -100, // model sent the discount as negative
    round_off: -0.07,
    grand_total: "₹2,367.00",
  };

  it("cleans up and converts to the sample receipt exactly", () => {
    const parsed = extractedReceiptSchema.parse(geminiAnswer);
    const receipt = toPaiseReceipt(parsed);
    assert.deepEqual(receipt, SAMPLE_RECEIPT);
    assert.equal(validateReceipt(receipt).isValid, true);
  });

  it("rejects answers with a missing grand total type", () => {
    const result = extractedReceiptSchema.safeParse({ ...geminiAnswer, grand_total: "lots" });
    assert.equal(result.success, false);
  });
});

describe("rate limiter", () => {
  it("allows `limit` requests per window, then blocks with a retry time", () => {
    const check = createRateLimiter({ limit: 2, windowMs: 60_000 });
    assert.equal(check("1.2.3.4", 0).allowed, true);
    assert.equal(check("1.2.3.4", 1_000).allowed, true);
    const blocked = check("1.2.3.4", 2_000);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.retryAfterSeconds, 58);
    assert.equal(check("5.6.7.8", 2_000).allowed, true); // other IPs unaffected
    assert.equal(check("1.2.3.4", 61_000).allowed, true); // window moved on
  });
});