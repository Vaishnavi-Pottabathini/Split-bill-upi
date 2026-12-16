// Every person keeps one colour on every screen (assign chips, totals,
// summary), so "who has what" can be read at a glance.
// Class names are written out in full because Tailwind only generates the
// classes it can find spelled out in the source code.

export interface PersonColor {
  dot: string; // small colour dot
  selected: string; // chip when the person is selected
  text: string; // coloured text
}

const COLORS: PersonColor[] = [
  { dot: "bg-sky-500", selected: "bg-sky-100 text-sky-950 ring-2 ring-sky-500", text: "text-sky-700" },
  { dot: "bg-violet-500", selected: "bg-violet-100 text-violet-950 ring-2 ring-violet-500", text: "text-violet-700" },
  { dot: "bg-rose-500", selected: "bg-rose-100 text-rose-950 ring-2 ring-rose-500", text: "text-rose-700" },
  { dot: "bg-amber-500", selected: "bg-amber-100 text-amber-950 ring-2 ring-amber-500", text: "text-amber-700" },
  { dot: "bg-teal-500", selected: "bg-teal-100 text-teal-950 ring-2 ring-teal-500", text: "text-teal-700" },
  { dot: "bg-fuchsia-500", selected: "bg-fuchsia-100 text-fuchsia-950 ring-2 ring-fuchsia-500", text: "text-fuchsia-700" },
  { dot: "bg-lime-600", selected: "bg-lime-100 text-lime-950 ring-2 ring-lime-600", text: "text-lime-700" },
  { dot: "bg-orange-500", selected: "bg-orange-100 text-orange-950 ring-2 ring-orange-500", text: "text-orange-700" },
];

export function personColor(index: number): PersonColor {
  return COLORS[((index % COLORS.length) + COLORS.length) % COLORS.length];
}
