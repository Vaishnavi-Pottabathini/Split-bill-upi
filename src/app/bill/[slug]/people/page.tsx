// Step 2: /bill/<slug>/people

import { notFound } from "next/navigation";
import PeopleForm from "@/components/PeopleForm";
import { getBill } from "@/lib/bills";

export default async function PeoplePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const bill = await getBill(slug);
  if (!bill) notFound();

  return (
    <PeopleForm
      slug={slug}
      people={bill.participants.map((p) => ({ id: p.id, name: p.name, upiId: p.upiId }))}
      payerId={bill.payerId}
    />
  );
}
