// The integer-paise split engine. Pure TypeScript: no React, no database, no
// network. That makes it easy to unit-test and safe to run on both server and
// client (Stage 2 can show live totals while people tap items).
//
// The guarantee: every person's total is a whole number of paise, and the
// totals add up to the receipt's grand total EXACTLY. Not "within a rupee".

import { assertPaise, sumPaise } from "./money";

/* -------------------------------------------------------------------------- */
/* 1. The core building block: proportional allocation                        */
/* -------------------------------------------------------------------------- */

/**
 * Splits `totalPaise` into whole-paise pieces proportional to `weights`, and
 * the pieces always add up to exactly `totalPaise`.
 *
 * Method ("largest remainder"):
 *   1. Give everyone the rounded-DOWN value of their exact share.
 *   2. A few paise are left over (always fewer than the number of people).
 *   3. Hand those out one at a time to whoever lost the most in step 1.
 *
 * Example: ₹1.00 (100 paise) among 3 equal people
 *   exact shares 33.33…, 33.33…, 33.33… -> floors 33, 33, 33 -> 1 paisa left
 *   -> it goes to the first person -> [34, 33, 33]  (sum = 100 ✓)
 *
 * Ties are broken by bigger weight first, then list order, so the same input
 * always gives the same output.
 *
 * Negative totals (a discount, a negative round-off) work the same way, just
 * mirrored. If every weight is 0, the amount is split equally.
 */
export function allocateProportionally(totalPaise: number, weights: readonly number[]): number[] {
  weights.forEach((w, i) => {
    if (!Number.isSafeInteger(w) || w < 0) {
      throw new RangeError(`weights[${i}] must be a non-negative whole number, got ${w}`);
    }
  });
  return allocateByBigWeights(totalPaise, weights.map((w) => BigInt(w)));
}

/** Same as allocateProportionally, but weights can be huge (BigInt). */
function allocateByBigWeights(totalPaise: number, weights: readonly bigint[]): number[] {
  assertPaise(totalPaise, "totalPaise");
  if (weights.some((w) => w < BigInt(0))) throw new RangeError("Weights can't be negative");

  if (weights.length === 0) {
    if (totalPaise === 0) return [];
    throw new RangeError("Cannot allocate a non-zero amount among zero people");
  }

  const allZero = weights.every((w) => w === BigInt(0));
  const effective = allZero ? weights.map(() => BigInt(1)) : weights;

  const sign = totalPaise < 0 ? -1 : 1;
  const amount = BigInt(Math.abs(totalPaise));
  const weightSum = effective.reduce((a, b) => a + b, BigInt(0));

  // BigInt keeps amount × weight exact even for huge numbers.
  const floors: number[] = [];
  const remainders: bigint[] = [];
  for (const w of effective) {
    const numerator = amount * w;
    floors.push(Number(numerator / weightSum));
    remainders.push(numerator % weightSum);
  }

  let leftover = Math.abs(totalPaise) - sumPaise(floors);

  const order = effective
    .map((_, i) => i)
    .sort((a, b) => {
      if (remainders[a] !== remainders[b]) return remainders[a] > remainders[b] ? -1 : 1;
      if (effective[a] !== effective[b]) return effective[a] > effective[b] ? -1 : 1;
      return a - b;
    });

  for (const i of order) {
    if (leftover === 0) break;
    floors[i] += 1;
    leftover -= 1;
  }

  // `+ 0` turns -0 into 0 so tests and JSON stay clean.
  return floors.map((p) => sign * p + 0);
}

/* -------------------------------------------------------------------------- */
/* 2. Splitting a whole bill                                                   */
/* -------------------------------------------------------------------------- */

export interface SplitItem {
  id: string;
  totalPricePaise: number;
}

export interface SplitClaim {
  itemId: string;
  participantId: string;
  /** Weight for this person on this item (2 beers of 3 -> 2; equal split -> 1). */
  shares: number;
}

/** Bill-level amounts, all in paise. Discount is POSITIVE and gets subtracted. */
export interface BillCharges {
  cgstPaise: number;
  sgstPaise: number;
  otherTaxPaise: number;
  serviceChargePaise: number;
  discountPaise: number;
  roundOffPaise: number;
}

export interface SplitInput {
  participantIds: readonly string[];
  items: readonly SplitItem[];
  claims: readonly SplitClaim[];
  charges: BillCharges;
  grandTotalPaise: number;
}

export interface ParticipantItemShare {
  itemId: string;
  shares: number;
  amountPaise: number;
}

/** One person's line-by-line breakdown. Every field is in paise. */
export interface ParticipantSplit {
  participantId: string;
  items: ParticipantItemShare[];
  itemsSubtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  otherTaxPaise: number;
  serviceChargePaise: number;
  discountPaise: number; // positive; already subtracted in totalPaise
  roundOffPaise: number;
  /** Only non-zero if the receipt's own maths didn't add up (see validation). */
  adjustmentPaise: number;
  /**
   * A few paise at most. Rounding each line separately can drift a person away
   * from their fair total; this line corrects it. It sums to 0 across the group.
   */
  roundingPaise: number;
  /** Within 1 paisa of this person's exact fair share of the grand total. */
  totalPaise: number;
}

export interface SplitResult {
  participants: ParticipantSplit[];
  itemsTotalPaise: number;
  /** items + taxes + service − discount + round-off, before any adjustment. */
  computedTotalPaise: number;
  /** grandTotal − computedTotal. Zero for a receipt that passed validation. */
  adjustmentPaise: number;
  grandTotalPaise: number;
}

export type SplitErrorCode =
  | "NO_PARTICIPANTS"
  | "DUPLICATE_PARTICIPANT"
  | "UNKNOWN_ITEM"
  | "UNKNOWN_PARTICIPANT"
  | "INVALID_SHARES"
  | "UNCLAIMED_ITEMS"
  | "NEGATIVE_SUBTOTAL";

export class SplitError extends Error {
  constructor(
    public readonly code: SplitErrorCode,
    message: string,
    public readonly itemIds: string[] = [],
  ) {
    super(message);
    this.name = "SplitError";
  }
}

/**
 * Works out what each person owes.
 *
 * Step 1: work out each person's EXACT share of the food as a fraction
 *         (e.g. 1/3 of a ₹698 biryani is 232.666… paise, kept as a fraction).
 * Step 2: each person's fair total = grand total × their food share. Someone who
 *         ate 40% of the food pays 40% of the tax, service charge and discount.
 *         Round these totals ONCE with allocateProportionally: they add up to the
 *         grand total exactly, and nobody is more than 1 paisa off their fair share.
 * Step 3: build the line-by-line breakdown (items, CGST, SGST, …). Each line is
 *         split the same way, so every column adds up to the bill's figure.
 *         Rounding many lines can drift a few paise from the fair total, so a
 *         tiny "rounding" line closes the gap. It nets to zero across the group.
 */
export function calculateSplit(input: SplitInput): SplitResult {
  const { participantIds, items, claims, charges, grandTotalPaise } = input;

  if (participantIds.length === 0) {
    throw new SplitError("NO_PARTICIPANTS", "Add at least one person before splitting.");
  }
  const indexOf = new Map<string, number>();
  participantIds.forEach((id, i) => {
    if (indexOf.has(id)) throw new SplitError("DUPLICATE_PARTICIPANT", `Person ${id} is listed twice.`);
    indexOf.set(id, i);
  });

  const chargeKeys = [
    "cgstPaise",
    "sgstPaise",
    "otherTaxPaise",
    "serviceChargePaise",
    "discountPaise",
    "roundOffPaise",
  ] as const;
  for (const key of chargeKeys) assertPaise(charges[key], key);
  assertPaise(grandTotalPaise, "grandTotalPaise");

  // Group claims by item (and merge duplicates for the same person).
  const itemIds = new Set(items.map((item) => item.id));
  const claimsByItem = new Map<string, Map<string, number>>();
  for (const claim of claims) {
    if (!itemIds.has(claim.itemId)) {
      throw new SplitError("UNKNOWN_ITEM", `A claim points to an item that isn't on this bill.`, [claim.itemId]);
    }
    if (!indexOf.has(claim.participantId)) {
      throw new SplitError("UNKNOWN_PARTICIPANT", `A claim points to someone who isn't on this bill.`, [claim.itemId]);
    }
    if (!Number.isSafeInteger(claim.shares) || claim.shares <= 0) {
      throw new SplitError("INVALID_SHARES", `Shares must be a whole number above 0.`, [claim.itemId]);
    }
    const byPerson = claimsByItem.get(claim.itemId) ?? new Map<string, number>();
    byPerson.set(claim.participantId, (byPerson.get(claim.participantId) ?? 0) + claim.shares);
    claimsByItem.set(claim.itemId, byPerson);
  }

  const unclaimed = items.filter((item) => !claimsByItem.has(item.id)).map((item) => item.id);
  if (unclaimed.length > 0) {
    throw new SplitError(
      "UNCLAIMED_ITEMS",
      `${unclaimed.length} item(s) haven't been assigned to anyone yet.`,
      unclaimed,
    );
  }

  // Step 1: exact food shares. To keep fractions exact, put every item over one
  // common denominator L (the lowest common multiple of each item's total shares):
  //   person's share of an item = itemTotal × myShares / itemShares
  //                             = itemTotal × myShares × (L / itemShares) / L
  // Every person has the same "/ L", so the numerators alone are the weights.
  const sharesPerItem = new Map(
    items.map((item) => [item.id, [...claimsByItem.get(item.id)!.values()].reduce((a, b) => a + b, 0)]),
  );
  const commonDenominator = [...sharesPerItem.values()].reduce((l, s) => lcm(l, BigInt(s)), BigInt(1));
  const exactFoodWeights = participantIds.map(() => BigInt(0));

  // Also split each item into whole paise for the breakdown.
  const perPersonItems: ParticipantItemShare[][] = participantIds.map(() => []);
  const subtotals = participantIds.map(() => 0);

  for (const item of items) {
    assertPaise(item.totalPricePaise, `item ${item.id} total`);
    const byPerson = claimsByItem.get(item.id)!;
    const people = [...byPerson.keys()];
    const amounts = allocateProportionally(
      item.totalPricePaise,
      people.map((p) => byPerson.get(p)!),
    );
    const scale = commonDenominator / BigInt(sharesPerItem.get(item.id)!);
    people.forEach((personId, k) => {
      const idx = indexOf.get(personId)!;
      const shares = byPerson.get(personId)!;
      perPersonItems[idx].push({ itemId: item.id, shares, amountPaise: amounts[k] });
      subtotals[idx] += amounts[k];
      exactFoodWeights[idx] += BigInt(item.totalPricePaise) * BigInt(shares) * scale;
    });
  }

  if (exactFoodWeights.some((w) => w < BigInt(0))) {
    throw new SplitError("NEGATIVE_SUBTOTAL", "Someone's items add up to less than ₹0. Check for negative prices.");
  }

  // Step 2: fair totals, rounded once.
  const fairTotals = allocateByBigWeights(grandTotalPaise, exactFoodWeights);

  // Step 3: the breakdown. Every bill-level line is split by exact food share.
  const split = (amount: number) => allocateByBigWeights(amount, exactFoodWeights);
  const cgst = split(charges.cgstPaise);
  const sgst = split(charges.sgstPaise);
  const otherTax = split(charges.otherTaxPaise);
  const service = split(charges.serviceChargePaise);
  const discount = split(charges.discountPaise);
  const roundOff = split(charges.roundOffPaise);

  const itemsTotalPaise = sumPaise(items.map((i) => i.totalPricePaise));
  const computedTotalPaise =
    itemsTotalPaise +
    charges.cgstPaise +
    charges.sgstPaise +
    charges.otherTaxPaise +
    charges.serviceChargePaise -
    charges.discountPaise +
    charges.roundOffPaise;

  // If the receipt's numbers don't add up, share the difference fairly too,
  // so the totals still match what the restaurant actually charged.
  const adjustmentPaise = grandTotalPaise - computedTotalPaise;
  const adjustment = split(adjustmentPaise);

  const participants: ParticipantSplit[] = participantIds.map((participantId, i) => {
    const lines =
      subtotals[i] + cgst[i] + sgst[i] + otherTax[i] + service[i] - discount[i] + roundOff[i] + adjustment[i];
    return {
      participantId,
      items: perPersonItems[i],
      itemsSubtotalPaise: subtotals[i],
      cgstPaise: cgst[i],
      sgstPaise: sgst[i],
      otherTaxPaise: otherTax[i],
      serviceChargePaise: service[i],
      discountPaise: discount[i],
      roundOffPaise: roundOff[i],
      adjustmentPaise: adjustment[i],
      roundingPaise: fairTotals[i] - lines,
      totalPaise: fairTotals[i],
    };
  });

  // Belt and braces: this can only fail if the code above has a bug.
  const check = sumPaise(participants.map((p) => p.totalPaise));
  if (check !== grandTotalPaise) {
    throw new Error(`Split engine bug: totals add to ${check}, expected ${grandTotalPaise}`);
  }

  return { participants, itemsTotalPaise, computedTotalPaise, adjustmentPaise, grandTotalPaise };
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== BigInt(0)) [a, b] = [b, a % b];
  return a;
}

function lcm(a: bigint, b: bigint): bigint {
  return (a / gcd(a, b)) * b;
}