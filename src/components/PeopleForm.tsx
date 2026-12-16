"use client";

// Step 2: who's splitting, their optional UPI IDs, and who paid the bill.
// The same zod rules as the server check the form as you type (after the
// first save attempt), so mistakes show next to the box that has them.

import { useState, useTransition } from "react";
import { LoaderCircle, Plus, Trash2, Wallet } from "lucide-react";
import { saveParticipants } from "@/app/bill/actions";
import { MAX_PEOPLE, peopleInputSchema, problemsByPath } from "@/lib/bill-schemas";
import { personColor } from "@/lib/people-colors";

interface PersonRow {
  key: string;
  id?: string;
  name: string;
  upiId: string;
}

let rowCounter = 0;
const newRow = (): PersonRow => ({ key: `new-${++rowCounter}`, name: "", upiId: "" });

interface Props {
  slug: string;
  people: { id: string; name: string; upiId: string | null }[];
  payerId: string | null;
}

const inputBase =
  "w-full rounded-lg border bg-white px-3 py-2 text-base outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/30";

export default function PeopleForm({ slug, people, payerId }: Props) {
  const [rows, setRows] = useState<PersonRow[]>(() =>
    people.length > 0
      ? people.map((p) => ({ key: p.id, id: p.id, name: p.name, upiId: p.upiId ?? "" }))
      : [newRow(), newRow()],
  );
  const [payerKey, setPayerKey] = useState<string | null>(payerId);
  const [showProblems, setShowProblems] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const input = {
    people: rows.map((r) => ({ id: r.id, name: r.name, upiId: r.upiId })),
    payerIndex: rows.findIndex((r) => r.key === payerKey),
  };
  const check = peopleInputSchema.safeParse(input); // cheap: a few rows
  const problems = check.success ? {} : problemsByPath(check.error);

  function update(key: string, field: "name" | "upiId", value: string) {
    setRows((current) => current.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  }

  function remove(key: string) {
    setRows((current) => current.filter((r) => r.key !== key));
    if (payerKey === key) setPayerKey(null);
  }

  function save() {
    setShowProblems(true);
    setError(null);
    if (!check.success) return;
    startTransition(async () => {
      try {
        const result = await saveParticipants(slug, input);
        if (result?.error) setError(result.error);
      } catch {
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  }

  const formProblem = showProblems ? (problems["people"] ?? problems["payerIndex"]) : undefined;

  return (
    <>
      <h1 className="text-2xl font-bold">Who&apos;s splitting?</h1>
      <p className="mt-1 text-gray-600">Add everyone at the table and pick who paid the restaurant.</p>

      <ul className="mt-6 space-y-3">
        {rows.map((row, i) => {
          const nameProblem = showProblems ? problems[`people.${i}.name`] : undefined;
          const upiProblem = showProblems ? problems[`people.${i}.upiId`] : undefined;
          const isPayer = payerKey === row.key;
          return (
            <li
              key={row.key}
              className={`rounded-2xl border bg-white p-4 shadow-sm ${isPayer ? "border-emerald-500" : "border-gray-200"}`}
            >
              <div className="flex items-start gap-3">
                <span className={`mt-3.5 h-3 w-3 shrink-0 rounded-full ${personColor(i).dot}`} aria-hidden />
                <div className="min-w-0 flex-1 space-y-2">
                  <input
                    value={row.name}
                    onChange={(e) => update(row.key, "name", e.target.value)}
                    placeholder="Name"
                    aria-label={`Person ${i + 1} name`}
                    aria-invalid={Boolean(nameProblem)}
                    maxLength={40}
                    className={`${inputBase} ${nameProblem ? "border-red-500 bg-red-50" : "border-gray-300"}`}
                  />
                  {nameProblem && <p className="text-sm text-red-700">{nameProblem}</p>}
                  <input
                    value={row.upiId}
                    onChange={(e) => update(row.key, "upiId", e.target.value)}
                    placeholder="UPI ID, optional (name@bank)"
                    aria-label={`Person ${i + 1} UPI ID, optional`}
                    aria-invalid={Boolean(upiProblem)}
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    inputMode="email"
                    maxLength={100}
                    className={`${inputBase} ${upiProblem ? "border-red-500 bg-red-50" : "border-gray-300"}`}
                  />
                  {upiProblem && <p className="text-sm text-red-700">{upiProblem}</p>}
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-gray-800">
                    <input
                      type="radio"
                      name="payer"
                      checked={isPayer}
                      onChange={() => setPayerKey(row.key)}
                      className="h-5 w-5 accent-emerald-600"
                    />
                    Paid the bill
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() => remove(row.key)}
                  aria-label={`Remove ${row.name || `person ${i + 1}`}`}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-700"
                >
                  <Trash2 className="h-5 w-5" aria-hidden />
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={() => setRows((current) => [...current, newRow()])}
        disabled={rows.length >= MAX_PEOPLE}
        className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
      >
        <Plus className="h-5 w-5" aria-hidden />
        Add person
      </button>

      <p className="mt-4 flex items-start gap-2 rounded-lg bg-white p-3 text-sm text-gray-600 ring-1 ring-gray-200">
        <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden />
        Everyone else pays back whoever paid the bill. Add their UPI ID so friends can pay them in one tap.
      </p>

      <div className="fixed inset-x-0 bottom-0 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto max-w-2xl space-y-2">
          {(formProblem || error) && (
            <p role="alert" className="text-sm text-red-700">
              {error ?? formProblem}
            </p>
          )}
          <button
            type="button"
            onClick={save}
            disabled={pending}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending && <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden />}
            {pending ? "Saving…" : "Save and assign items"}
          </button>
        </div>
      </div>
    </>
  );
}
