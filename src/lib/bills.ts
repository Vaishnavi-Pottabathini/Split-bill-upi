// Reading and creating bills in the database. Server-only (it uses Prisma).

import { Prisma } from "@/generated/prisma/client";
import type { ReceiptInput } from "./bill-schemas";
import { prisma } from "./db";
import { generateSlug } from "./slug";
import type { BillCharges } from "./split-engine";

/** A bill with its items (and who claimed them) and its people, in display order. */
export async function getBill(slug: string) {
  return prisma.session.findUnique({
    where: { slug },
    include: {
      items: { orderBy: { position: "asc" }, include: { claims: true } },
      participants: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
    },
  });
}

export type Bill = NonNullable<Awaited<ReturnType<typeof getBill>>>;

export function chargesOf(bill: Bill): BillCharges {
  return {
    cgstPaise: bill.cgstPaise,
    sgstPaise: bill.sgstPaise,
    otherTaxPaise: bill.otherTaxPaise,
    serviceChargePaise: bill.serviceChargePaise,
    discountPaise: bill.discountPaise,
    roundOffPaise: bill.roundOffPaise,
  };
}

/** Postgres "unique constraint" error (P2002): a duplicate slug or name. */
export function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

type NewBill = Omit<ReceiptInput, "items"> & {
  items: { name: string; quantity: number; unitPricePaise: number; totalPricePaise: number }[];
};

/** Saves a receipt as a new bill and returns its share-link slug. */
export async function createBill(receipt: NewBill): Promise<string> {
  // A slug clash is about 1 in 10^14, but retrying costs nothing.
  for (let attempt = 1; ; attempt++) {
    const slug = generateSlug();
    try {
      await prisma.session.create({
        data: {
          slug,
          merchantName: receipt.merchantName,
          cgstPaise: receipt.cgstPaise,
          sgstPaise: receipt.sgstPaise,
          otherTaxPaise: receipt.otherTaxPaise,
          serviceChargePaise: receipt.serviceChargePaise,
          discountPaise: receipt.discountPaise,
          roundOffPaise: receipt.roundOffPaise,
          grandTotalPaise: receipt.grandTotalPaise,
          items: {
            create: receipt.items.map((item, position) => ({
              position,
              name: item.name,
              quantity: item.quantity,
              unitPricePaise: item.unitPricePaise,
              totalPricePaise: item.totalPricePaise,
            })),
          },
        },
      });
      return slug;
    } catch (error) {
      if (isUniqueViolation(error) && attempt < 3) continue;
      throw error;
    }
  }
}
