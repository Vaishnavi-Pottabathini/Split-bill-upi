"use client";

// The four steps of splitting a bill. The current step is filled in; every
// step stays clickable so you can go back and fix things.

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";

const STEPS = [
  { path: "review", label: "Check receipt" },
  { path: "people", label: "People" },
  { path: "assign", label: "Who had what" },
  { path: "summary", label: "Totals" },
];

export default function StepNav() {
  const { slug } = useParams<{ slug: string }>();
  const pathname = usePathname();
  const current = STEPS.findIndex((step) => pathname.endsWith(`/${step.path}`));

  return (
    <nav aria-label="Steps" className="mb-6">
      <ol className="grid grid-cols-4 gap-1.5">
        {STEPS.map((step, i) => {
          const style =
            i === current
              ? "bg-emerald-600 text-white"
              : i < current
                ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                : "bg-white text-gray-500 ring-1 ring-gray-200 hover:text-gray-900";
          return (
            <li key={step.path}>
              <Link
                href={`/bill/${slug}/${step.path}`}
                aria-current={i === current ? "step" : undefined}
                className={`flex min-h-11 items-center justify-center rounded-lg px-1.5 py-1.5 text-center text-xs leading-tight font-medium sm:text-sm ${style}`}
              >
                {i + 1}. {step.label}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
