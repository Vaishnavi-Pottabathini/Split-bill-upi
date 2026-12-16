"use client";

// Step 3: tap who had what.
//  - Tap people on an item to split it equally between them (one person = theirs alone).
//  - For items with a quantity above 1, "Split by quantity" hands out units instead
//    (2 beers to Rahul, 1 to Priya).
// "Save and see totals" stays disabled until every item is fully assigned, and
// the server checks the same rule again.

import { useState, useTransition } from "react";
import { Check, LoaderCircle, Minus, Plus, Users } from "lucide-react";
import { saveClaims } from "@/app/bill/actions";
import {
  assignToEveryone,
  changeUnits,
  claimsFrom,
  emptyAssignment,
  itemState,
  runningSubtotals,
  switchMode,
  togglePerson,
  assignmentsFromClaims,
  type ItemAssignment,
  type ItemState,
} from "@/lib/assign";
import { formatINR } from "@/lib/money";
import { personColor } from "@/lib/people-colors";
import { allocateProportionally, calculateSplit, type BillCharges, type SplitClaim } from "@/lib/split-engine";

interface Props {
  slug: string;
  items: { id: string; name: string; quantity: number; unitPricePaise: number; totalPricePaise: number }[];
  people: { id: string; name: string }[];
  claims: SplitClaim[];
  charges: BillCharges;
  grandTotalPaise: number;
}

export default function AssignBoard({ slug, items, people, claims, charges, grandTotalPaise }: Props) {
  const [assignments, setAssignments] = useState<Record<string, ItemAssignment>>(() =>
    assignmentsFromClaims(items, claims),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const personIds = people.map((p) => p.id);
  const get = (itemId: string) => assignments[itemId] ?? emptyAssignment();
  const update = (itemId: string, next: ItemAssignment) => setAssignments((a) => ({ ...a, [itemId]: next }));

  const states = items.map((item) => itemState(item, get(item.id)));
  const assignedCount = states.filter((s) => s.status === "assigned").length;
  const allAssigned = assignedCount === items.length;

  // Live totals: with tax once everything is assigned, food only before that.
  // Cheap enough to recompute on every render.
  let totals = { final: false, amounts: runningSubtotals(items, assignments, personIds) };
  if (allAssigned) {
    try {
      const split = calculateSplit({
        participantIds: personIds,
        items,
        claims: claimsFrom(items, assignments),
        charges,
        grandTotalPaise,
      });
      totals = { final: true, amounts: split.participants.map((p) => p.totalPaise) };
    } catch {
      // keep the food-only totals
    }
  }

  function assignRestToEveryone() {
    setAssignments((current) => {
      const next = { ...current };
      for (const item of items) {
        if (itemState(item, next[item.id] ?? emptyAssignment()).status === "unassigned") {
          next[item.id] = assignToEveryone(personIds);
        }
      }
      return next;
    });
  }

  function save() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await saveClaims(slug, claimsFrom(items, assignments));
        if (result?.error) setError(result.error);
      } catch {
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  }

  const unassignedCount = states.filter((s) => s.status === "unassigned").length;

  return (
    <>
      <h1 className="text-2xl font-bold">Who had what?</h1>
      <p className="mt-1 text-gray-600">
        Tap names on each item. Tap more than one name to split it equally.
      </p>

      <ul className="mt-6 space-y-3">
        {items.map((item, index) => (
          <ItemCard
            key={item.id}
            item={item}
            state={states[index]}
            assignment={get(item.id)}
            people={people}
            onChange={(next) => update(item.id, next)}
          />
        ))}
      </ul>

      <div className="fixed inset-x-0 bottom-0 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto max-w-2xl space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium" aria-live="polite">
              {assignedCount} of {items.length} items assigned
            </p>
            {unassignedCount > 0 && (
              <button
                type="button"
                onClick={assignRestToEveryone}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-emerald-700 hover:bg-emerald-50"
              >
                <Users className="h-4 w-4" aria-hidden />
                Split the rest between everyone
              </button>
            )}
          </div>
          <div
            className="h-1.5 overflow-hidden rounded-full bg-gray-200"
            role="progressbar"
            aria-label="Items assigned"
            aria-valuemin={0}
            aria-valuemax={items.length}
            aria-valuenow={assignedCount}
          >
            <div
              className="h-full rounded-full bg-emerald-600 transition-[width]"
              style={{ width: `${items.length ? (assignedCount / items.length) * 100 : 0}%` }}
            />
          </div>
          <div>
            <p className="text-xs text-gray-500">{totals.final ? "Each person's total with tax" : "Food so far, before tax"}</p>
            <ul className="mt-1 flex gap-x-4 gap-y-1 overflow-x-auto pb-1 text-sm whitespace-nowrap">
              {people.map((person, i) => (
                <li key={person.id} className="flex items-center gap-1.5">
                  <span className={`h-2.5 w-2.5 rounded-full ${personColor(i).dot}`} aria-hidden />
                  {person.name}
                  <span className="font-semibold tabular-nums">{formatINR(totals.amounts[i] ?? 0)}</span>
                </li>
              ))}
            </ul>
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={save}
            disabled={!allAssigned || pending}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending && <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden />}
            {pending ? "Saving…" : allAssigned ? "Save and see totals" : "Assign every item to continue"}
          </button>
        </div>
      </div>
    </>
  );
}

/* -------------------------------------------------------------------------- */

interface ItemCardProps {
  item: Props["items"][number];
  state: ItemState;
  assignment: ItemAssignment;
  people: Props["people"];
  onChange: (next: ItemAssignment) => void;
}

function ItemCard({ item, state, assignment, people, onChange }: ItemCardProps) {
  const selected = people.filter((p) => assignment.units[p.id]);
  const done = state.status === "assigned";

  // What each person pays for this line (before tax), to show under the names.
  let note = "";
  if (assignment.mode === "equal" && selected.length === 1) {
    note = `${selected[0].name} pays for this`;
  } else if (assignment.mode === "equal" && selected.length > 1) {
    const shares = allocateProportionally(item.totalPricePaise, selected.map(() => 1));
    note = `Split ${selected.length} ways, ${shares[0] === shares.at(-1) ? "" : "about "}${formatINR(shares[0])} each`;
  }

  return (
    <li
      className={`rounded-2xl border bg-white p-4 shadow-sm ${done ? "border-gray-200" : "border-amber-300"}`}
      aria-label={item.name}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{item.name}</p>
          <p className="text-sm text-gray-500 tabular-nums">
            {item.quantity > 1
              ? `${item.quantity} × ${formatINR(item.unitPricePaise)} = ${formatINR(item.totalPricePaise)}`
              : formatINR(item.totalPricePaise)}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
            done ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-900"
          }`}
        >
          {done ? (
            <span className="inline-flex items-center gap-1">
              <Check className="h-3.5 w-3.5" aria-hidden />
              Assigned
            </span>
          ) : state.status === "partial" ? (
            `${state.remainingUnits} left`
          ) : (
            "Not assigned"
          )}
        </span>
      </div>

      {assignment.mode === "equal" ? (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            {people.map((person, i) => {
              const on = Boolean(assignment.units[person.id]);
              return (
                <button
                  key={person.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => onChange(togglePerson(assignment, person.id))}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors ${
                    on ? personColor(i).selected : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  <span className={`h-2.5 w-2.5 rounded-full ${personColor(i).dot}`} aria-hidden />
                  {person.name}
                </button>
              );
            })}
            {people.length > 2 && (
              <button
                type="button"
                onClick={() => onChange(assignToEveryone(people.map((p) => p.id)))}
                className="inline-flex min-h-11 items-center rounded-full border border-dashed border-gray-300 px-4 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Everyone
              </button>
            )}
          </div>
          {note && <p className="mt-2 text-sm text-gray-600 tabular-nums">{note}</p>}
          {item.quantity > 1 && (
            <button
              type="button"
              onClick={() => onChange(switchMode(assignment, item, "quantity"))}
              className="mt-2 min-h-9 text-sm font-medium text-emerald-700 underline underline-offset-2"
            >
              Split by quantity instead
            </button>
          )}
        </>
      ) : (
        <>
          <ul className="mt-3 space-y-1">
            {people.map((person, i) => {
              const units = assignment.units[person.id] ?? 0;
              return (
                <li key={person.id} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <span className={`h-2.5 w-2.5 rounded-full ${personColor(i).dot}`} aria-hidden />
                    {person.name}
                  </span>
                  <span className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onChange(changeUnits(assignment, item, person.id, -1))}
                      disabled={units === 0}
                      aria-label={`One less for ${person.name}`}
                      className="flex h-11 w-11 items-center justify-center rounded-full text-gray-700 hover:bg-gray-100 disabled:opacity-30"
                    >
                      <Minus className="h-4 w-4" aria-hidden />
                    </button>
                    <span className="w-8 text-center font-semibold tabular-nums" aria-label={`${units} for ${person.name}`}>
                      {units}
                    </span>
                    <button
                      type="button"
                      onClick={() => onChange(changeUnits(assignment, item, person.id, +1))}
                      disabled={state.remainingUnits === 0}
                      aria-label={`One more for ${person.name}`}
                      className="flex h-11 w-11 items-center justify-center rounded-full text-gray-700 hover:bg-gray-100 disabled:opacity-30"
                    >
                      <Plus className="h-4 w-4" aria-hidden />
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-sm text-gray-600">
            {state.remainingUnits > 0
              ? `${state.remainingUnits} of ${item.quantity} still to hand out`
              : `All ${item.quantity} handed out`}
          </p>
          <button
            type="button"
            onClick={() => onChange(switchMode(assignment, item, "equal"))}
            className="mt-1 min-h-9 text-sm font-medium text-emerald-700 underline underline-offset-2"
          >
            Split equally instead
          </button>
        </>
      )}
    </li>
  );
}
