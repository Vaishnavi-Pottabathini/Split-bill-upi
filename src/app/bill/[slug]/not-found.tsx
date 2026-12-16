import Link from "next/link";

export default function BillNotFound() {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6">
      <h1 className="text-xl font-semibold">This bill doesn&apos;t exist</h1>
      <p className="mt-2 text-gray-600">Check the link, or start a new bill.</p>
      <Link
        href="/"
        className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-4 font-medium text-white hover:bg-emerald-700"
      >
        Start a new bill
      </Link>
    </section>
  );
}
