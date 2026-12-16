import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatINR, paiseToDecimalString, rupeesToPaise } from "./money";

describe("rupeesToPaise", () => {
  it("converts plain numbers", () => {
    assert.equal(rupeesToPaise(100.5), 10050);
    assert.equal(rupeesToPaise(59), 5900);
    assert.equal(rupeesToPaise(0), 0);
  });

  it("avoids floating-point traps", () => {
    assert.equal(rupeesToPaise(2.675), 268); // Math.round(2.675 * 100) === 267
    assert.equal(rupeesToPaise(1.005), 101);
    assert.equal(rupeesToPaise(0.1 + 0.2), 30);
    assert.equal(rupeesToPaise(58.98375), 5898);
  });

  it("handles negative round-off values", () => {
    assert.equal(rupeesToPaise(-0.31), -31);
    assert.equal(rupeesToPaise("-0.07"), -7);
    assert.equal(Object.is(rupeesToPaise(-0.001), 0), true); // no -0
  });

  it("parses receipt-style strings", () => {
    assert.equal(rupeesToPaise("₹1,234.50"), 123450);
    assert.equal(rupeesToPaise("Rs. 99"), 9900);
    assert.equal(rupeesToPaise(".5"), 50);
    assert.equal(rupeesToPaise("1,23,456.7"), 12345670);
  });

  it("rejects garbage", () => {
    assert.throws(() => rupeesToPaise("abc"));
    assert.throws(() => rupeesToPaise(""));
    assert.throws(() => rupeesToPaise(Number.NaN));
  });
});

describe("formatting", () => {
  it("prints exact decimals for UPI", () => {
    assert.equal(paiseToDecimalString(236707), "2367.07");
    assert.equal(paiseToDecimalString(5), "0.05");
    assert.equal(paiseToDecimalString(-31), "-0.31");
  });

  it("uses Indian digit grouping", () => {
    assert.equal(formatINR(12345600), "₹1,23,456.00");
  });
});