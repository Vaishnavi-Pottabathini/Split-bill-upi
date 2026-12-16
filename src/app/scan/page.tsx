"use client";

// /scan: take or pick a photo. Once Gemini has read it, the bill is saved and
// you go straight to the review screen to check every line.

import { useState, useTransition } from "react";
import Link from "next/link";
import { LoaderCircle } from "lucide-react";
import { createBillFromScan } from "@/app/bill/actions";
import ReceiptUploader from "@/components/ReceiptUploader";
import SampleButton from "@/components/SampleButton";
import type { ScanSuccess } from "@/lib/receipt-schema";

export default function ScanPage() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleScanned(result: ScanSuccess) {
    setError(null);
    startTransition(async () => {
      try {
        const saved = await createBillFromScan(result.receipt);
        if (saved?.error) setError(saved.error);
      } catch {
        setError("Couldn't save the bill. Check your connection and try again.");
      }
    });
  }

  return (
    <main className="min-h-dvh bg-gray-50 px-4 py-6 font-sans text-gray-900">
      <div className="mx-auto flex max-w-xl flex-col gap-6">
        <Link href="/" className="self-start text-sm font-semibold text-emerald-700">
          SplitBill
        </Link>
        <header>
          <h1 className="text-2xl font-bold">Scan a receipt</h1>
          <p className="mt-1 text-gray-600">You&apos;ll check every line on the next screen.</p>
        </header>

        <ReceiptUploader onScanned={handleScanned} />

        {pending && (
          <p className="flex items-center gap-2 text-sm font-medium text-gray-800" aria-live="polite">
            <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
            Saving the bill…
          </p>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-x-1.5 text-sm text-gray-600">
          <span>No receipt handy?</span>
          <SampleButton variant="link" />
        </div>
      </div>
    </main>
  );
}
