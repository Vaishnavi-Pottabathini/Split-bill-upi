// Pure helpers behind the tap-to-assign screen. No React and no database, so
// the rules ("is this item fully assigned?", "how many beers are left?") are
// unit-tested on their own.
//
// Two ways to share an item:
//   equal     tap people; each selected person gets 1 share (pizza split 3 ways)
//   quantity  hand out units; shares = units (2 beers to Rahul, 1 to Priya)

import { allocateProportionally, type SplitClaim } from "./split-engine";

export type AssignMode = "equal" | "quantity";

/** How one item is shared. `units` maps person id -> shares; only people above 0 appear. */
export interface ItemAssignment {
  mode: AssignMode;
  units: Record<string, number>;
}

export interface AssignableItem {
  id: string;
  quantity: number;
  totalPricePaise: number;
}

export type AssignStatus = "unassigned" | "partial" | "assigned";

export interface ItemState {
  status: AssignStatus;
  assignedUnits: number;
  remainingUnits: number;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

export function emptyAssignment(): ItemAssignment {
  return { mode: "equal", units: {} };
}

/** Rebuilds the screen's state from claims saved in the database. */
export function assignmentsFromClaims(
  items: readonly AssignableItem[],
  claims: readonly SplitClaim[],
): Record<string, ItemAssignment> {
  const result: Record<string, ItemAssignment> = {};
  for (const item of items) {
    const mine = claims.filter((c) => c.itemId === item.id);
    const units: Record<string, number> = {};
    for (const claim of mine) units[claim.participantId] = (units[claim.participantId] ?? 0) + claim.shares;
    // All shares of 1 reads as an equal split; anything else was handed out by quantity.
    const mode: AssignMode = Object.values(units).every((u) => u === 1) ? "equal" : "quantity";
    result[item.id] = { mode, units };
  }
  return result;
}

export function itemState(item: AssignableItem, assignment: ItemAssignment): ItemState {
  const assignedUnits = sum(Object.values(assignment.units));
  if (assignment.mode === "equal") {
    const anyone = assignedUnits > 0;
    return { status: anyone ? "assigned" : "unassigned", assignedUnits, remainingUnits: 0 };
  }
  const remainingUnits = Math.max(0, item.quantity - assignedUnits);
  const status: AssignStatus =
    assignedUnits === 0 ? "unassigned" : assignedUnits === item.quantity ? "assigned" : "partial";
  return { status, assignedUnits, remainingUnits };
}

/** Equal mode: tap a person to add them, tap again to remove them. */
export function togglePerson(assignment: ItemAssignment, personId: string): ItemAssignment {
  const units = { ...assignment.units };
  if (units[personId]) delete units[personId];
  else units[personId] = 1;
  return { mode: "equal", units };
}

/** Equal mode with everyone selected. */
export function assignToEveryone(personIds: readonly string[]): ItemAssignment {
  return { mode: "equal", units: Object.fromEntries(personIds.map((id) => [id, 1])) };
}

/** Quantity mode: one more (+1) or one less (-1). Never below 0 or past the item's quantity. */
export function changeUnits(
  assignment: ItemAssignment,
  item: AssignableItem,
  personId: string,
  delta: number,
): ItemAssignment {
  const current = assignment.units[personId] ?? 0;
  const remaining = item.quantity - sum(Object.values(assignment.units));
  const next = Math.max(0, Math.min(current + delta, current + remaining));
  const units = { ...assignment.units };
  if (next === 0) delete units[personId];
  else units[personId] = next;
  return { mode: "quantity", units };
}

/**
 * Switching modes keeps as much as makes sense:
 *  - to quantity: one person gets every unit; people who divide the quantity evenly
 *    get equal units; otherwise start empty.
 *  - to equal: everyone who had units stays selected.
 */
export function switchMode(assignment: ItemAssignment, item: AssignableItem, mode: AssignMode): ItemAssignment {
  if (mode === assignment.mode) return assignment;
  const people = Object.keys(assignment.units);
  if (mode === "equal") return { mode, units: Object.fromEntries(people.map((p) => [p, 1])) };
  if (people.length === 1) return { mode, units: { [people[0]]: item.quantity } };
  if (people.length > 1 && item.quantity % people.length === 0) {
    const each = item.quantity / people.length;
    return { mode, units: Object.fromEntries(people.map((p) => [p, each])) };
  }
  return { mode, units: {} };
}

/** Claims for every fully assigned item, ready for the split engine or the database. */
export function claimsFrom(
  items: readonly AssignableItem[],
  assignments: Record<string, ItemAssignment>,
): SplitClaim[] {
  const claims: SplitClaim[] = [];
  for (const item of items) {
    const assignment = assignments[item.id] ?? emptyAssignment();
    if (itemState(item, assignment).status !== "assigned") continue;
    for (const [participantId, shares] of Object.entries(assignment.units)) {
      claims.push({ itemId: item.id, participantId, shares });
    }
  }
  return claims;
}

/** Food each person has so far, counting only fully assigned items (before tax). */
export function runningSubtotals(
  items: readonly AssignableItem[],
  assignments: Record<string, ItemAssignment>,
  personIds: readonly string[],
): number[] {
  const totals = personIds.map(() => 0);
  for (const item of items) {
    const assignment = assignments[item.id] ?? emptyAssignment();
    if (itemState(item, assignment).status !== "assigned") continue;
    const people = Object.keys(assignment.units);
    const amounts = allocateProportionally(
      item.totalPricePaise,
      people.map((p) => assignment.units[p]),
    );
    people.forEach((p, k) => {
      const i = personIds.indexOf(p);
      if (i >= 0) totals[i] += amounts[k];
    });
  }
  return totals;
}
