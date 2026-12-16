// Home page: what the app does, a real split of the sample bill (worked out by
// the same engine the app uses), and the two ways to start.

import Link from "next/link";
import { Camera, ShieldCheck } from "lucide-react";
import SampleButton from "@/components/SampleButton";
import { formatINR } from "@/lib/money";
import { personColor } from "@/lib/people-colors";
import { SAMPLE_RECEIPT } from "@/lib/sample-receipt";
import { calculateSplit, type SplitClaim } from "@/lib/split-engine";

// Who had what on the sample bill, for the receipt on the right.
const FRIENDS = ["Rahul", "Priya", "Arjun"];
const WHO: number[][] = [[0, 2], [1], [0, 1, 1, 2], [0, 2], [0, 1, 2], [1, 2]]; // per item, by friend index

const items = SAMPLE_RECEIPT.items.map((item, i) => ({ ...item, id: `item-${i}` }));
const claims: SplitClaim[] = items.flatMap((item, i) => {
  const counts = new Map<number, number>();
  for (const f of WHO[i]) counts.set(f, (counts.get(f) ?? 0) + 1);
  return [...counts].map(([f, shares]) => ({ itemId: item.id, participantId: FRIENDS[f], shares }));
});
const split = calculateSplit({
  participantIds: FRIENDS,
  items,
  claims,
  charges: SAMPLE_RECEIPT,
  grandTotalPaise: SAMPLE_RECEIPT.grandTotalPaise,
});

const STEPS = [
  { title: "Scan the receipt", body: "AI reads every line, tax and discount. You fix anything it misread." },
  { title: "Tap who had what", body: "Give a dish to one person, share it between a few, or hand out 2 of 3 beers." },
  {
    title: "Everyone gets an exact share",
    body: "Tax and service charge follow what each person ordered, and the shares add up to the bill to the paisa.",
  },
];

// A torn-paper edge for the bottom of the receipt.
const tornEdge = {
  backgroundImage:
    "linear-gradient(-45deg, transparent 6px, #ffffff 0), linear-gradient(45deg, transparent 6px, #ffffff 0)",
  backgroundRepeat: "repeat-x",
  backgroundSize: "12px 12px",
  backgroundPosition: "left bottom",
};

export default function Home() {
  const r = SAMPLE_RECEIPT;
  const charges: [string, number][] = [
    ["Discount", -r.discountPaise],
    ["Service charge", r.serviceChargePaise],
    ["CGST 2.5%", r.cgstPaise],
    ["SGST 2.5%", r.sgstPaise],
    ["Round off", r.roundOffPaise],
  ];

  return (
    <main className="min-h-dvh bg-white font-sans text-gray-900">
      <div className="mx-auto max-w-5xl px-5 pt-6 pb-16">
        <p className="text-lg font-bold text-emerald-700">SplitBill</p>

        <section className="mt-10 grid items-center gap-12 md:grid-cols-[1.1fr_1fr]">
          <div>
            <h1 className="text-4xl leading-tight font-bold tracking-tight sm:text-5xl">Split the bill to the paisa.</h1>
            <p className="mt-4 max-w-md text-lg text-gray-600">
              Snap the receipt, tap who had what, and everyone sees exactly what they owe, GST and service charge
              included.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-start">
              <Link
                href="/scan"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 font-medium text-white hover:bg-emerald-700"
              >
                <Camera className="h-5 w-5" aria-hidden />
                Scan a receipt
              </Link>
              <SampleButton />
            </div>
            <p className="mt-5 flex items-center gap-1.5 text-sm text-gray-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden />
              No sign-up. Receipt photos are read in memory and never stored.
            </p>
          </div>

          {/* The sample bill, split by the real engine. */}
          <figure className="rounded-3xl bg-emerald-50 p-5 sm:p-8">
            <div className="mx-auto max-w-sm">
              <div className="rounded-t-md bg-white px-5 pt-5 pb-4 font-mono text-[13px] text-gray-800 shadow-sm">
                <p className="text-center font-semibold tracking-wide">{r.merchantName}</p>
                <p className="text-center text-xs text-gray-500">Banjara Hills, Hyderabad</p>
                <ul className="mt-4 space-y-1.5">
                  {items.map((item, i) => (
                    <li key={item.id} className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="flex shrink-0 -space-x-1">
                          {[...new Set(WHO[i])].map((f) => (
                            <span key={f} className={`h-2.5 w-2.5 rounded-full ring-2 ring-white ${personColor(f).dot}`} />
                          ))}
                        </span>
                        <span className="truncate">
                          {item.quantity > 1 ? `${item.quantity}× ` : ""}
                          {item.name}
                        </span>
                      </span>
                      <span className="tabular-nums">{formatINR(item.totalPricePaise).replace("₹", "")}</span>
                    </li>
                  ))}
                </ul>
                <ul className="mt-3 space-y-1 border-t border-dashed border-gray-300 pt-3 text-gray-600">
                  {charges.map(([label, paise]) => (
                    <li key={label} className="flex justify-between">
                      <span>{label}</span>
                      <span className="tabular-nums">{formatINR(paise).replace("₹", "")}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 flex justify-between border-t border-dashed border-gray-300 pt-3 font-semibold">
                  <span>Grand total</span>
                  <span className="tabular-nums">{formatINR(r.grandTotalPaise)}</span>
                </p>
              </div>
              <div className="h-3" style={tornEdge} aria-hidden />
              <ul className="mt-5 space-y-2">
                {split.participants.map((share, i) => (
                  <li key={share.participantId} className="flex items-center justify-between rounded-xl bg-white px-4 py-2.5 shadow-sm">
                    <span className="flex items-center gap-2 font-medium">
                      <span className={`h-3 w-3 rounded-full ${personColor(i).dot}`} aria-hidden />
                      {FRIENDS[i]}
                    </span>
                    <span className="font-semibold tabular-nums">{formatINR(share.totalPaise)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <figcaption className="mt-4 text-center text-sm text-emerald-900">
              The sample bill, split three ways. The shares add up to {formatINR(r.grandTotalPaise)}.
            </figcaption>
          </figure>
        </section>

        <section className="mt-20" aria-labelledby="how-heading">
          <h2 id="how-heading" className="text-2xl font-bold">
            How it works
          </h2>
          <ol className="mt-6 grid gap-6 sm:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="border-t-2 border-emerald-600 pt-4">
                <p className="text-sm font-semibold text-emerald-700 tabular-nums">Step {i + 1}</p>
                <h3 className="mt-1 text-lg font-semibold">{step.title}</h3>
                <p className="mt-1 text-gray-600">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </main>
  );
}
