// Step 1: /bill/<slug>/review. Loads the bill, then hands it to the editor.

import { notFound } from "next/navigation";
import ReceiptEditor from "@/components/ReceiptEditor";
import { getBill } from "@/lib/bills";

export default async function ReviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const bill = await getBill(slug);
  if (!bill) notFound();

  return (
    <ReceiptEditor
      slug={slug}
      bill={{
        merchantName: bill.merchantName,
        items: bill.items.map((item) => ({
          id: item.id,
          name: item.name,
          quantity: item.quantity,
          unitPricePaise: item.unitPricePaise,
          totalPricePaise: item.totalPricePaise,
        })),
        cgstPaise: bill.cgstPaise,
        sgstPaise: bill.sgstPaise,
        otherTaxPaise: bill.otherTaxPaise,
        serviceChargePaise: bill.serviceChargePaise,
        discountPaise: bill.discountPaise,
        roundOffPaise: bill.roundOffPaise,
        grandTotalPaise: bill.grandTotalPaise,
      }}
    />
  );
}
