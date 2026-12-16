// Shown while a step loads the bill from the database.
// Next.js wraps every page under /bill/[slug] in a Suspense boundary with this
// as the fallback, which is what lets those pages read the database per request.

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading the bill" className="animate-pulse space-y-4">
      <div className="h-8 w-2/3 rounded-lg bg-gray-200" />
      <div className="h-4 w-1/2 rounded bg-gray-200" />
      <div className="h-40 rounded-2xl bg-gray-200" />
      <div className="h-40 rounded-2xl bg-gray-200" />
    </div>
  );
}
