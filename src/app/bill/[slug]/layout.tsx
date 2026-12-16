// Shared frame for every step of a bill: app name, step bar, then the page.

import { Suspense } from "react";
import Link from "next/link";
import StepNav from "@/components/StepNav";

export default function BillLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-gray-50 px-4 pt-5 pb-44 font-sans text-gray-900">
      <div className="mx-auto max-w-2xl">
        <Link href="/" className="mb-4 inline-block text-sm font-semibold text-emerald-700">
          SplitBill
        </Link>
        {/* The step bar reads the URL, which is only known per request, so it streams in. */}
        <Suspense fallback={<div className="mb-6 h-11" aria-hidden />}>
          <StepNav />
        </Suspense>
        {children}
      </div>
    </main>
  );
}
