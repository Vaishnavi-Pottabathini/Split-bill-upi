import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { claimsInputSchema, peopleInputSchema, problemsByPath, receiptInputSchema } from "./bill-schemas";
import { SAMPLE_RECEIPT } from "./sample-receipt";

describe("receiptInputSchema", () => {
  it("accepts the sample bill", () => {
    assert.equal(receiptInputSchema.safeParse(SAMPLE_RECEIPT).success, true);
  });

  it("rejects decimals, negatives and a missing total", () => {
    const bad = (patch: object) => receiptInputSchema.safeParse({ ...SAMPLE_RECEIPT, ...patch }).success;
    assert.equal(bad({ cgstPaise: 56.36 }), false); // rupees sent instead of paise
    assert.equal(bad({ discountPaise: -100 }), false);
    assert.equal(bad({ grandTotalPaise: 0 }), false);
    assert.equal(bad({ items: [] }), false);
    assert.equal(bad({ roundOffPaise: -7 }), true); // round-off may be negative
  });
});

describe("peopleInputSchema", () => {
  const ok = { people: [{ name: "Rahul", upiId: "rahul@okicici" }, { name: "Priya", upiId: "" }], payerIndex: 0 };

  it("accepts names, an optional UPI ID and a payer", () => {
    const parsed = peopleInputSchema.parse(ok);
    assert.equal(parsed.people[1].upiId, null); // empty becomes null
  });

  it("explains each problem next to its field", () => {
    const result = peopleInputSchema.safeParse({
      people: [{ name: "Rahul", upiId: "rahul" }, { name: " ", upiId: "" }],
      payerIndex: 0,
    });
    assert.equal(result.success, false);
    const problems = problemsByPath(result.error!);
    assert.match(problems["people.0.upiId"], /name@bank/);
    assert.match(problems["people.1.name"], /needs a name/);
  });

  it("catches duplicate names (any case) and a missing payer", () => {
    const dupes = peopleInputSchema.safeParse({ people: [{ name: "Rahul", upiId: "" }, { name: "rahul", upiId: "" }], payerIndex: 0 });
    assert.match(problemsByPath(dupes.error!)["people.1.name"], /already/);
    const noPayer = peopleInputSchema.safeParse({ ...ok, payerIndex: -1 });
    assert.match(problemsByPath(noPayer.error!)["payerIndex"], /who paid/);
  });

  it("needs at least two people", () => {
    assert.equal(peopleInputSchema.safeParse({ people: [ok.people[0]], payerIndex: 0 }).success, false);
  });
});

describe("claimsInputSchema", () => {
  it("only allows whole, positive shares", () => {
    assert.equal(claimsInputSchema.safeParse([{ itemId: "a", participantId: "b", shares: 2 }]).success, true);
    assert.equal(claimsInputSchema.safeParse([{ itemId: "a", participantId: "b", shares: 0 }]).success, false);
    assert.equal(claimsInputSchema.safeParse([{ itemId: "a", participantId: "b", shares: 1.5 }]).success, false);
  });
});
