// Step 3: /bill/<slug>/assign

import Link from "next/link";
import { notFound } from "next/navigation";
import AssignBoard from "@/components/AssignBoard";
import { chargesOf, getBill } from "@/lib/bills";

export default async function AssignPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const bill = await getBill(slug);
  if (!bill) notFound();

  if (bill.participants.length < 2) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-6">
        <h1 className="text-xl font-semibold">Add people first</h1>
        <p className="mt-2 text-gray-600">You need at least two people before you can assign items.</p>
        <Link
          href={`/bill/${slug}/people`}
          className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-4 font-medium text-white hover:bg-emerald-700"
        >
          Add people
        </Link>
      </section>
    );
  }

  return (
    <AssignBoard
      slug={slug}
      items={bill.items.map((item) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise,
        totalPricePaise: item.totalPricePaise,
      }))}
      people={bill.participants.map((p) => ({ id: p.id, name: p.name }))}
      claims={bill.items.flatMap((item) =>
        item.claims.map((c) => ({ itemId: c.itemId, participantId: c.participantId, shares: c.shares })),
      )}
      charges={chargesOf(bill)}
      grandTotalPaise={bill.grandTotalPaise}
    />
  );
}
