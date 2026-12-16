// Money helpers. Everything inside the app is an integer number of PAISE.
//
// Why not just use rupees as decimals? Because computers store 0.1 + 0.2 as
// 0.30000000000000004. Split a ₹100 bill three ways with decimals and the shares
// can add up to ₹99.99 or ₹100.01. Integers never drift: 10000 paise is 10000 paise.

/** Throws if `value` is not a whole number of paise. Use at module boundaries. */
export function assertPaise(value: number, label = "amount"): number {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${label} must be a whole number of paise, got ${value}`);
  }
  return value;
}

/**
 * Converts a rupee amount to integer paise WITHOUT floating-point rounding errors.
 *
 *   rupeesToPaise(100.5)       -> 10050
 *   rupeesToPaise("1,234.50")  -> 123450
 *   rupeesToPaise("₹ 59")      -> 5900
 *   rupeesToPaise(2.675)       -> 268   (Math.round(2.675 * 100) would wrongly give 267)
 *   rupeesToPaise(-0.31)       -> -31   (round-off lines can be negative)
 *
 * It works on the decimal TEXT of the number, so a third decimal place is
 * rounded half away from zero, the way a cashier would.
 */
export function rupeesToPaise(value: number | string): number {
  let text: string;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new RangeError(`Not a valid amount: ${value}`);
    text = String(value);
    // Very small/large numbers print as "1e-7"; spell them out instead.
    if (/e/i.test(text)) text = value.toFixed(10);
  } else {
    text = value.replace(/₹|rs\.?|inr|,|\s/gi, "");
  }

  const match = /^([+-])?(\d*)(?:\.(\d*))?$/.exec(text);
  if (!match || (match[2] === "" && (match[3] ?? "") === "")) {
    throw new RangeError(`Not a valid amount: "${value}"`);
  }

  const negative = match[1] === "-";
  const whole = match[2] === "" ? 0 : Number(match[2]);
  const decimals = (match[3] ?? "").padEnd(3, "0");

  let paise = whole * 100 + Number(decimals.slice(0, 2));
  if (Number(decimals[2]) >= 5) paise += 1; // round on the 3rd decimal digit

  assertPaise(paise);
  return negative && paise !== 0 ? -paise : paise;
}

/** 236707 -> "2367.07". Exact (integer maths only). Use for UPI `am=` in Stage 3. */
export function paiseToDecimalString(paise: number): string {
  assertPaise(paise);
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, "0");
  return `${sign}${rupees}.${rest}`;
}

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 236707 -> "₹2,367.07" (Indian digit grouping, e.g. ₹1,23,456.00). Display only. */
export function formatINR(paise: number): string {
  return inrFormatter.format(Number(paiseToDecimalString(paise)));
}

/** Adds up a list of paise amounts. */
export function sumPaise(values: readonly number[]): number {
  let total = 0;
  for (const v of values) total += v;
  return assertPaise(total, "sum");
}