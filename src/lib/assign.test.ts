import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assignmentsFromClaims,
  assignToEveryone,
  changeUnits,
  claimsFrom,
  emptyAssignment,
  itemState,
  runningSubtotals,
  switchMode,
  togglePerson,
} from "./assign";

const beers = { id: "beer", quantity: 3, totalPricePaise: 90000 }; // 3 beers, ₹900
const pizza = { id: "pizza", quantity: 1, totalPricePaise: 60000 }; // 1 pizza, ₹600

describe("equal mode", () => {
  it("tapping a person adds them, tapping again removes them", () => {
    let a = emptyAssignment();
    assert.equal(itemState(pizza, a).status, "unassigned");
    a = togglePerson(a, "rahul");
    assert.equal(itemState(pizza, a).status, "assigned");
    a = togglePerson(a, "priya");
    assert.deepEqual(a.units, { rahul: 1, priya: 1 });
    a = togglePerson(a, "rahul");
    assert.deepEqual(a.units, { priya: 1 });
  });

  it("everyone gets one share each", () => {
    assert.deepEqual(assignToEveryone(["a", "b", "c"]).units, { a: 1, b: 1, c: 1 });
  });
});

describe("quantity mode", () => {
  it("hands out units and counts what's left", () => {
    let a = switchMode(emptyAssignment(), beers, "quantity");
    a = changeUnits(a, beers, "rahul", +1);
    a = changeUnits(a, beers, "rahul", +1);
    assert.deepEqual(itemState(beers, a), { status: "partial", assignedUnits: 2, remainingUnits: 1 });
    a = changeUnits(a, beers, "priya", +1);
    assert.equal(itemState(beers, a).status, "assigned");
  });

  it("never goes past the quantity or below zero", () => {
    let a = switchMode(emptyAssignment(), beers, "quantity");
    for (let i = 0; i < 5; i++) a = changeUnits(a, beers, "rahul", +1);
    assert.equal(a.units.rahul, 3);
    a = changeUnits(a, beers, "priya", +1); // nothing left to give
    assert.equal(a.units.priya, undefined);
    for (let i = 0; i < 5; i++) a = changeUnits(a, beers, "rahul", -1);
    assert.deepEqual(a.units, {});
  });

  it("switching from equal keeps what makes sense", () => {
    const one = togglePerson(emptyAssignment(), "rahul");
    assert.deepEqual(switchMode(one, beers, "quantity").units, { rahul: 3 }); // all to the only person
    const three = assignToEveryone(["a", "b", "c"]);
    assert.deepEqual(switchMode(three, beers, "quantity").units, { a: 1, b: 1, c: 1 }); // 3 ÷ 3
    const two = assignToEveryone(["a", "b"]);
    assert.deepEqual(switchMode(two, beers, "quantity").units, {}); // 3 ÷ 2 doesn't divide
    const back = switchMode({ mode: "quantity", units: { a: 2, b: 1 } }, beers, "equal");
    assert.deepEqual(back.units, { a: 1, b: 1 });
  });
});

describe("claims and totals", () => {
  const items = [beers, pizza];
  const assignments = {
    beer: { mode: "quantity" as const, units: { rahul: 2, priya: 1 } },
    pizza: { mode: "equal" as const, units: { rahul: 1, priya: 1, arjun: 1 } },
  };

  it("turns assignments into claims for the split engine", () => {
    assert.deepEqual(claimsFrom(items, assignments), [
      { itemId: "beer", participantId: "rahul", shares: 2 },
      { itemId: "beer", participantId: "priya", shares: 1 },
      { itemId: "pizza", participantId: "rahul", shares: 1 },
      { itemId: "pizza", participantId: "priya", shares: 1 },
      { itemId: "pizza", participantId: "arjun", shares: 1 },
    ]);
  });

  it("leaves out items that aren't fully assigned", () => {
    const partial = { ...assignments, beer: { mode: "quantity" as const, units: { rahul: 2 } } };
    assert.equal(claimsFrom(items, partial).some((c) => c.itemId === "beer"), false);
  });

  it("round-trips through saved claims", () => {
    const back = assignmentsFromClaims(items, claimsFrom(items, assignments));
    assert.deepEqual(back, assignments);
  });

  it("adds up running food totals exactly", () => {
    const totals = runningSubtotals(items, assignments, ["rahul", "priya", "arjun"]);
    // beer: 600 / 300; pizza: 200 each
    assert.deepEqual(totals, [80000, 50000, 20000]);
    assert.equal(totals.reduce((a, b) => a + b, 0), 150000);
  });
});
