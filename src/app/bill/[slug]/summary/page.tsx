// Step 4: /bill/<slug>/summary. Each person's total from the split engine,
// what they had, and who owes the payer. (Stage 3 adds the full tax
// breakdown and UPI payment links.)

import Link from "next/link";
import { notFound } from "next/navigation";
import { CircleCheck, Pencil } from "lucide-react";
import { chargesOf, getBill } from "@/lib/bills";
import { formatINR } from "@/lib/money";
import { personColor } from "@/lib/people-colors";
import { calculateSplit } from "@/lib/split-engine";

export default async function SummaryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const bill = await getBill(slug);
  if (!bill) notFound();

  const unassigned = bill.items.filter((item) => item.claims.length === 0).length;
  if (bill.participants.length < 2 || unassigned > 0) {
    const needsPeople = bill.participants.length < 2;
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-6">
        <h1 className="text-xl font-semibold">Not ready yet</h1>
        <p className="mt-2 text-gray-600">
          {needsPeople
            ? "Add at least two people, then assign the items."
            : `${unassigned} ${unassigned === 1 ? "item isn't" : "items aren't"} assigned to anyone yet.`}
        </p>
        <Link
          href={`/bill/${slug}/${needsPeople ? "people" : "assign"}`}
          className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-4 font-medium text-white hover:bg-emerald-700"
        >
          {needsPeople ? "Add people" : "Assign items"}
        </Link>
      </section>
    );
  }

  const split = calculateSplit({
    participantIds: bill.participants.map((p) => p.id),
    items: bill.items,
    claims: bill.items.flatMap((item) => item.claims),
    charges: chargesOf(bill),
    grandTotalPaise: bill.grandTotalPaise,
  });

  const payer = bill.participants.find((p) => p.id === bill.payerId) ?? null;
  const itemsById = new Map(bill.items.map((item) => [item.id, item]));
  const sum = split.participants.reduce((acc, p) => acc + p.totalPaise, 0);

  return (
    <>
      <h1 className="text-2xl font-bold">Totals</h1>
      <p className="mt-1 text-gray-600">
        {bill.merchantName ?? "This bill"} came to {formatINR(bill.grandTotalPaise)}.
        {payer ? ` ${payer.name} paid.` : ""}
      </p>

      <ul className="mt-6 space-y-3">
        {split.participants.map((share, i) => {
          const person = bill.participants[i];
          const isPayer = person.id === payer?.id;
          const extras = share.totalPaise - share.itemsSubtotalPaise;
          return (
            <li key={person.id} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-lg font-semibold">
                    <span className={`h-3 w-3 rounded-full ${personColor(i).dot}`} aria-hidden />
                    {person.name}
                  </p>
                  <p className="mt-0.5 text-sm text-gray-600">
                    {isPayer
                      ? `Paid the bill, gets back ${formatINR(bill.grandTotalPaise - share.totalPaise)}`
                      : payer
                        ? `Owes ${payer.name}`
                        : "Share of the bill"}
                  </p>
                </div>
                <p className="text-xl font-bold tabular-nums">{formatINR(share.totalPaise)}</p>
              </div>

              <ul className="mt-3 space-y-1 border-t border-gray-100 pt-3 text-sm text-gray-700">
                {share.items.map((line) => {
                  const item = itemsById.get(line.itemId)!;
                  const totalShares = item.claims.reduce((acc, c) => acc + c.shares, 0);
                  const detail =
                    item.claims.length === 1
                      ? ""
                      : totalShares === item.quantity && item.quantity > 1
                        ? ` (${line.shares} of ${item.quantity})`
                        : ` (shared ${item.claims.length} ways)`;
                  return (
                    <li key={line.itemId} className="flex justify-between gap-3">
                      <span className="min-w-0">
                        {item.name}
                        <span className="text-gray-500">{detail}</span>
                      </span>
                      <span className="shrink-0 whitespace-nowrap tabular-nums">{formatINR(line.amountPaise)}</span>
                    </li>
                  );
                })}
                <li className="flex justify-between gap-3 text-gray-500">
                  <span>Tax, service, discount, round-off</span>
                  <span className="shrink-0 whitespace-nowrap tabular-nums">
                    {extras < 0 ? "−" : "+"}
                    {formatINR(Math.abs(extras))}
                  </span>
                </li>
              </ul>
            </li>
          );
        })}
      </ul>

      <p className="mt-4 flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
        <CircleCheck className="h-4 w-4 shrink-0" aria-hidden />
        Everyone&apos;s shares add up to {formatINR(sum)}, the bill&apos;s total.
      </p>

      <nav aria-label="Edit this bill" className="mt-6 flex flex-wrap gap-2 text-sm">
        {[
          { href: "review", label: "Edit items" },
          { href: "people", label: "Edit people" },
          { href: "assign", label: "Edit who had what" },
        ].map((link) => (
          <Link
            key={link.href}
            href={`/bill/${slug}/${link.href}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 font-medium text-gray-800 hover:bg-gray-50"
          >
            <Pencil className="h-4 w-4" aria-hidden />
            {link.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
