import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SAMPLE_RECEIPT } from "./sample-receipt";
import { allocateProportionally, calculateSplit, SplitError, type SplitClaim } from "./split-engine";

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

describe("allocateProportionally", () => {
  it("splits ₹1 three ways without losing a paisa", () => {
    assert.deepEqual(allocateProportionally(100, [1, 1, 1]), [34, 33, 33]);
  });

  it("follows the weights", () => {
    assert.deepEqual(allocateProportionally(1000, [1, 3]), [250, 750]);
    // exact: 3216.62, 1331.81, 1087.57 -> floors leave 2 paise -> .81 and .62 get them
    assert.deepEqual(allocateProportionally(5636, [69800, 28900, 23600]), [3217, 1332, 1087]);
  });

  it("gives leftover paise to the biggest remainder, then the biggest weight", () => {
    // exact: 3.33, 6.67 -> floors 3, 6 -> 1 left -> goes to the 6.67 person
    assert.deepEqual(allocateProportionally(10, [1, 2]), [3, 7]);
    // exact 0.5 and 1.5: remainders tie, so the bigger weight gets the paisa
    assert.deepEqual(allocateProportionally(2, [1, 3]), [0, 2]);
    // full tie: list order decides
    assert.deepEqual(allocateProportionally(1, [2, 2]), [1, 0]);
  });

  it("handles negatives (discounts, round-off)", () => {
    assert.deepEqual(allocateProportionally(-100, [1, 1, 1]), [-34, -33, -33]);
    assert.deepEqual(allocateProportionally(-7, [2, 1]), [-5, -2]);
  });

  it("splits equally when every weight is zero", () => {
    assert.deepEqual(allocateProportionally(10, [0, 0, 0]), [4, 3, 3]);
  });

  it("never gives anything to a zero weight", () => {
    assert.deepEqual(allocateProportionally(99, [0, 5, 0, 5]), [0, 50, 0, 49]);
  });

  it("always sums exactly and stays within 1 paisa of the exact share (randomised)", () => {
    let seed = 42;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    for (let run = 0; run < 2000; run++) {
      const total = rand(2_000_000) - 50_000;
      const weights = Array.from({ length: 1 + rand(12) }, () => rand(100_000));
      const shares = allocateProportionally(total, weights);
      assert.equal(sum(shares), total);
      const weightSum = sum(weights);
      if (weightSum > 0) {
        shares.forEach((s, i) => assert.ok(Math.abs(s - (total * weights[i]) / weightSum) < 1));
      }
    }
  });

  it("rejects bad input", () => {
    assert.throws(() => allocateProportionally(10.5, [1]));
    assert.throws(() => allocateProportionally(10, [-1, 2]));
    assert.throws(() => allocateProportionally(10, []));
    assert.deepEqual(allocateProportionally(0, []), []);
  });
});

describe("calculateSplit with the sample Hyderabad bill", () => {
  const items = SAMPLE_RECEIPT.items.map((item, i) => ({ id: `i${i}`, totalPricePaise: item.totalPricePaise }));
  const people = ["rahul", "priya", "arjun"];
  const claims: SplitClaim[] = [
    { itemId: "i0", participantId: "rahul", shares: 1 }, // biryani ×2: Rahul 1, Arjun 1
    { itemId: "i0", participantId: "arjun", shares: 1 },
    { itemId: "i1", participantId: "priya", shares: 1 }, // paneer: Priya
    { itemId: "i2", participantId: "rahul", shares: 1 }, // naan ×4: R1 P2 A1
    { itemId: "i2", participantId: "priya", shares: 2 },
    { itemId: "i2", participantId: "arjun", shares: 1 },
    { itemId: "i3", participantId: "rahul", shares: 1 }, // kebab shared R + A
    { itemId: "i3", participantId: "arjun", shares: 1 },
    { itemId: "i4", participantId: "rahul", shares: 1 }, // lime soda ×3: one each
    { itemId: "i4", participantId: "priya", shares: 1 },
    { itemId: "i4", participantId: "arjun", shares: 1 },
    { itemId: "i5", participantId: "priya", shares: 1 }, // meetha ×2: P + A
    { itemId: "i5", participantId: "arjun", shares: 1 },
  ];

  const result = calculateSplit({
    participantIds: people,
    items,
    claims,
    charges: SAMPLE_RECEIPT,
    grandTotalPaise: SAMPLE_RECEIPT.grandTotalPaise,
  });

  it("adds up to the grand total exactly", () => {
    assert.equal(sum(result.participants.map((p) => p.totalPaise)), 236700);
    assert.equal(result.adjustmentPaise, 0);
  });

  it("splits items by shares", () => {
    const [rahul, priya, arjun] = result.participants;
    assert.equal(rahul.itemsSubtotalPaise, 34900 + 5900 + 21450 + 9900); // 72150
    assert.equal(priya.itemsSubtotalPaise, 28900 + 11800 + 9900 + 14900); // 65500
    assert.equal(arjun.itemsSubtotalPaise, 34900 + 5900 + 21450 + 9900 + 14900); // 87050
  });

  it("makes every charge column sum to the bill's charge", () => {
    const col = (key: "cgstPaise" | "sgstPaise" | "serviceChargePaise" | "discountPaise" | "roundOffPaise") =>
      sum(result.participants.map((p) => p[key]));
    assert.equal(col("cgstPaise"), 5636);
    assert.equal(col("sgstPaise"), 5636);
    assert.equal(col("serviceChargePaise"), 10735);
    assert.equal(col("discountPaise"), 10000);
    assert.equal(col("roundOffPaise"), -7);
  });

  it("adds each person's breakdown lines up to their total", () => {
    for (const p of result.participants) {
      const parts =
        p.itemsSubtotalPaise + p.cgstPaise + p.sgstPaise + p.otherTaxPaise + p.serviceChargePaise -
        p.discountPaise + p.roundOffPaise + p.adjustmentPaise + p.roundingPaise;
      assert.equal(parts, p.totalPaise);
      assert.ok(Math.abs(p.roundingPaise) <= 3, `rounding line too big: ${p.roundingPaise}`);
    }
    assert.equal(sum(result.participants.map((p) => p.roundingPaise)), 0);
  });

  it("charges everyone exactly their food share of the grand total (±1 paisa)", () => {
    // Rahul ate 72150 of 224700 paise of food -> owes 72150/224700 of ₹2,367.00
    const food = [72150, 65500, 87050];
    result.participants.forEach((p, i) => {
      assert.ok(Math.abs(p.totalPaise - (236700 * food[i]) / 224700) < 1);
    });
  });

  it("gives identical totals when everyone shares everything", () => {
    const equal = calculateSplit({
      participantIds: people,
      items,
      claims: items.flatMap((item) => people.map((participantId) => ({ itemId: item.id, participantId, shares: 1 }))),
      charges: SAMPLE_RECEIPT,
      grandTotalPaise: SAMPLE_RECEIPT.grandTotalPaise,
    });
    assert.deepEqual(equal.participants.map((p) => p.totalPaise), [78900, 78900, 78900]);
  });
});

describe("calculateSplit on random bills", () => {
  it("always sums to the grand total and keeps everyone within 1 paisa of fair", () => {
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    for (let run = 0; run < 500; run++) {
      const people = Array.from({ length: 1 + rand(8) }, (_, i) => `p${i}`);
      const items = Array.from({ length: 1 + rand(15) }, (_, i) => ({ id: `i${i}`, totalPricePaise: 1 + rand(100_000) }));
      const claims: SplitClaim[] = items.flatMap((item) => {
        const who = people.filter(() => rand(2) === 0);
        return (who.length ? who : [people[0]]).map((participantId) => ({
          itemId: item.id,
          participantId,
          shares: 1 + rand(4),
        }));
      });
      const charges = {
        cgstPaise: rand(5000),
        sgstPaise: rand(5000),
        otherTaxPaise: rand(2000),
        serviceChargePaise: rand(8000),
        discountPaise: rand(3000),
        roundOffPaise: rand(99) - 49,
      };
      const itemsTotal = sum(items.map((i) => i.totalPricePaise));
      const grand = itemsTotal + charges.cgstPaise + charges.sgstPaise + charges.otherTaxPaise +
        charges.serviceChargePaise - charges.discountPaise + charges.roundOffPaise;

      const result = calculateSplit({ participantIds: people, items, claims, charges, grandTotalPaise: grand });
      assert.equal(sum(result.participants.map((p) => p.totalPaise)), grand);

      // exact food share per person, in (floating) paise
      const food = people.map(() => 0);
      for (const item of items) {
        const mine = claims.filter((c) => c.itemId === item.id);
        const total = sum(mine.map((c) => c.shares));
        for (const c of mine) food[people.indexOf(c.participantId)] += (item.totalPricePaise * c.shares) / total;
      }
      result.participants.forEach((p, i) => {
        assert.ok(Math.abs(p.totalPaise - (grand * food[i]) / itemsTotal) < 1 + 1e-6);
      });
    }
  });
});

describe("calculateSplit edge cases", () => {
  const charges = { cgstPaise: 0, sgstPaise: 0, otherTaxPaise: 0, serviceChargePaise: 0, discountPaise: 0, roundOffPaise: 0 };

  it("refuses to split while items are unassigned", () => {
    assert.throws(
      () =>
        calculateSplit({
          participantIds: ["a"],
          items: [{ id: "x", totalPricePaise: 100 }, { id: "y", totalPricePaise: 200 }],
          claims: [{ itemId: "x", participantId: "a", shares: 1 }],
          charges,
          grandTotalPaise: 300,
        }),
      (error: unknown) => error instanceof SplitError && error.code === "UNCLAIMED_ITEMS" && error.itemIds[0] === "y",
    );
  });

  it("spreads a receipt maths error as an adjustment so totals still match", () => {
    const result = calculateSplit({
      participantIds: ["a", "b"],
      items: [{ id: "x", totalPricePaise: 1000 }],
      claims: [
        { itemId: "x", participantId: "a", shares: 1 },
        { itemId: "x", participantId: "b", shares: 1 },
      ],
      charges,
      grandTotalPaise: 1001, // receipt says ₹10.01, items say ₹10.00
    });
    assert.equal(result.adjustmentPaise, 1);
    assert.deepEqual(result.participants.map((p) => p.totalPaise), [501, 500]);
  });

  it("charges nothing to someone who claimed nothing", () => {
    const result = calculateSplit({
      participantIds: ["a", "b"],
      items: [{ id: "x", totalPricePaise: 1000 }],
      claims: [{ itemId: "x", participantId: "a", shares: 1 }],
      charges: { ...charges, cgstPaise: 25, sgstPaise: 25 },
      grandTotalPaise: 1050,
    });
    assert.deepEqual(result.participants.map((p) => p.totalPaise), [1050, 0]);
  });

  it("rejects claims for unknown people or items", () => {
    const base = { participantIds: ["a"], items: [{ id: "x", totalPricePaise: 1 }], charges, grandTotalPaise: 1 };
    assert.throws(() => calculateSplit({ ...base, claims: [{ itemId: "x", participantId: "zzz", shares: 1 }] }), SplitError);
    assert.throws(() => calculateSplit({ ...base, claims: [{ itemId: "nope", participantId: "a", shares: 1 }] }), SplitError);
    assert.throws(() => calculateSplit({ ...base, claims: [{ itemId: "x", participantId: "a", shares: 0 }] }), SplitError);
  });
});