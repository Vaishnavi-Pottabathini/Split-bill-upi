"use client";

// "Try with sample receipt": creates a bill from the built-in sample and opens
// its review screen, so anyone can try the app without a real receipt.

import { useState, useTransition } from "react";
import { LoaderCircle } from "lucide-react";
import { createSampleBill } from "@/app/bill/actions";

interface Props {
  variant?: "button" | "link";
}

export default function SampleButton({ variant = "button" }: Props) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function start() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await createSampleBill();
        if (result?.error) setError(result.error);
      } catch {
        setError("Couldn't reach the server. Check that it's running and try again.");
      }
    });
  }

  const style =
    variant === "button"
      ? "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-gray-300 bg-white px-5 py-3 font-medium text-gray-900 hover:bg-gray-50 disabled:opacity-60"
      : "inline-flex items-center gap-1.5 font-medium text-emerald-700 underline underline-offset-2 disabled:opacity-60";

  return (
    <div>
      <button type="button" onClick={start} disabled={pending} className={style}>
        {pending && <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />}
        {pending ? "Setting up the sample bill…" : "Try with sample receipt"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
