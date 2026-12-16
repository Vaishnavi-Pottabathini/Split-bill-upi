"use server";

// Server actions: the only way the browser can create or change a bill.
// Each one re-checks its input with zod (anything sent from a browser can be
// edited by whoever is using it), writes to the database, then redirects to
// the next step. On a problem it returns { error } for the screen to show.

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  claimsInputSchema,
  firstProblem,
  MAX_QUANTITY,
  peopleInputSchema,
  receiptInputSchema,
  scannedReceiptSchema,
} from "@/lib/bill-schemas";
import { createBill, isUniqueViolation } from "@/lib/bills";
import { prisma } from "@/lib/db";
import { createRateLimiter } from "@/lib/rate-limit";
import { SAMPLE_RECEIPT } from "@/lib/sample-receipt";

export type ActionResult = { error: string } | undefined;

// New bills per IP address: 20 every 10 minutes, so nobody can flood the database.
const checkNewBillLimit = createRateLimiter({ limit: 20, windowMs: 10 * 60 * 1000 });

// Neon may be on another continent; give multi-step transactions time to finish.
const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 20_000 };

const TOO_MANY = "Too many new bills from this network. Try again in a few minutes.";
const GONE = "This bill doesn't exist any more. Start a new one from the home page.";

async function allowNewBill(): Promise<boolean> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0].trim() || h.get("x-real-ip") || "local";
  return checkNewBillLimit(ip).allowed;
}

/* -------------------------------------------------------------------------- */
/* Creating a bill                                                             */
/* -------------------------------------------------------------------------- */

/** "Try with sample receipt": copies the sample bill into the database. */
export async function createSampleBill(): Promise<ActionResult> {
  if (!(await allowNewBill())) return { error: TOO_MANY };
  const slug = await createBill(SAMPLE_RECEIPT);
  redirect(`/bill/${slug}/review`);
}

/** After a scan: saves what Gemini read, then opens the review screen. */
export async function createBillFromScan(receipt: unknown): Promise<ActionResult> {
  const parsed = scannedReceiptSchema.safeParse(receipt);
  if (!parsed.success) return { error: "The scanned receipt looks incomplete. Try scanning it again." };
  if (!(await allowNewBill())) return { error: TOO_MANY };
  const slug = await createBill(parsed.data);
  redirect(`/bill/${slug}/review`);
}

/* -------------------------------------------------------------------------- */
/* Step 1: review and correct the receipt                                      */
/* -------------------------------------------------------------------------- */

export async function saveReceipt(slug: string, input: unknown): Promise<ActionResult> {
  const parsed = receiptInputSchema.safeParse(input);
  if (!parsed.success) return { error: firstProblem(parsed.error) };
  const receipt = parsed.data;

  const bill = await prisma.session.findUnique({
    where: { slug },
    select: { id: true, items: true },
  });
  if (!bill) return { error: GONE };

  // Rows that already exist keep their id, so people already assigned to them stay assigned.
  const existing = new Map(bill.items.map((item) => [item.id, item]));
  const keptIds = new Set<string>();
  for (const item of receipt.items) {
    if (item.id && existing.has(item.id)) keptIds.add(item.id);
  }

  await prisma.$transaction(async (tx) => {
    await tx.receiptItem.deleteMany({ where: { sessionId: bill.id, id: { notIn: [...keptIds] } } });

    const used = new Set<string>();
    const toCreate = [];
    for (const [position, item] of receipt.items.entries()) {
      const fields = {
        position,
        name: item.name,
        quantity: item.quantity,
        unitPricePaise: item.unitPricePaise,
        totalPricePaise: item.totalPricePaise,
      };
      const old = item.id && !used.has(item.id) ? existing.get(item.id) : undefined;
      if (!old) {
        toCreate.push({ ...fields, sessionId: bill.id });
        continue;
      }
      used.add(old.id);
      const changed =
        old.position !== position ||
        old.name !== item.name ||
        old.quantity !== item.quantity ||
        old.unitPricePaise !== item.unitPricePaise ||
        old.totalPricePaise !== item.totalPricePaise;
      if (changed) await tx.receiptItem.update({ where: { id: old.id }, data: fields });
    }
    if (toCreate.length > 0) await tx.receiptItem.createMany({ data: toCreate });

    await tx.session.update({
      where: { id: bill.id },
      data: {
        merchantName: receipt.merchantName,
        cgstPaise: receipt.cgstPaise,
        sgstPaise: receipt.sgstPaise,
        otherTaxPaise: receipt.otherTaxPaise,
        serviceChargePaise: receipt.serviceChargePaise,
        discountPaise: receipt.discountPaise,
        roundOffPaise: receipt.roundOffPaise,
        grandTotalPaise: receipt.grandTotalPaise,
      },
    });
  }, TRANSACTION_OPTIONS);

  redirect(`/bill/${slug}/people`);
}

/* -------------------------------------------------------------------------- */
/* Step 2: people and payer                                                    */
/* -------------------------------------------------------------------------- */

export async function saveParticipants(slug: string, input: unknown): Promise<ActionResult> {
  const parsed = peopleInputSchema.safeParse(input);
  if (!parsed.success) return { error: firstProblem(parsed.error) };
  const { people, payerIndex } = parsed.data;

  const bill = await prisma.session.findUnique({
    where: { slug },
    select: { id: true, participants: { select: { id: true, name: true, upiId: true } } },
  });
  if (!bill) return { error: GONE };

  const existing = new Map(bill.participants.map((p) => [p.id, p]));
  const seen = new Set<string>();
  // For each submitted person: the existing row it updates, or undefined for a new person.
  const matches = people.map((person) => {
    if (!person.id || seen.has(person.id) || !existing.has(person.id)) return undefined;
    seen.add(person.id);
    return existing.get(person.id);
  });

  try {
    await prisma.$transaction(async (tx) => {
      // People removed from the form are deleted; their assignments go with them.
      await tx.participant.deleteMany({ where: { sessionId: bill.id, id: { notIn: [...seen] } } });

      // Renames happen in two steps so swapping two names can't trip the
      // "names are unique in a bill" rule halfway through.
      const renamed = people.flatMap((person, i) => {
        const old = matches[i];
        return old && old.name !== person.name ? [old.id] : [];
      });
      for (const id of renamed) await tx.participant.update({ where: { id }, data: { name: `~${id}` } });

      const ids: string[] = [];
      for (const [i, person] of people.entries()) {
        const old = matches[i];
        if (old) {
          if (renamed.includes(old.id) || old.upiId !== person.upiId) {
            await tx.participant.update({ where: { id: old.id }, data: { name: person.name, upiId: person.upiId } });
          }
          ids.push(old.id);
        } else {
          const created = await tx.participant.create({
            data: { sessionId: bill.id, name: person.name, upiId: person.upiId },
            select: { id: true },
          });
          ids.push(created.id);
        }
      }

      await tx.session.update({ where: { id: bill.id }, data: { payerId: ids[payerIndex] } });
    }, TRANSACTION_OPTIONS);
  } catch (error) {
    if (isUniqueViolation(error)) return { error: "Two people on one bill can't have the same name." };
    throw error;
  }

  redirect(`/bill/${slug}/assign`);
}

/* -------------------------------------------------------------------------- */
/* Step 3: who had what                                                        */
/* -------------------------------------------------------------------------- */

export async function saveClaims(slug: string, input: unknown): Promise<ActionResult> {
  const parsed = claimsInputSchema.safeParse(input);
  if (!parsed.success) return { error: "Those assignments couldn't be read. Reload the page and try again." };

  const bill = await prisma.session.findUnique({
    where: { slug },
    select: { id: true, items: { select: { id: true } }, participants: { select: { id: true } } },
  });
  if (!bill) return { error: GONE };

  const itemIds = new Set(bill.items.map((i) => i.id));
  const personIds = new Set(bill.participants.map((p) => p.id));

  const merged = new Map<string, { itemId: string; participantId: string; shares: number }>();
  for (const claim of parsed.data) {
    if (!itemIds.has(claim.itemId) || !personIds.has(claim.participantId)) {
      return { error: "This bill changed in another tab. Reload the page and try again." };
    }
    const key = `${claim.itemId}:${claim.participantId}`;
    const before = merged.get(key)?.shares ?? 0;
    merged.set(key, { ...claim, shares: Math.min(before + claim.shares, MAX_QUANTITY) });
  }

  // The server enforces "every item must be paid for", not just the button.
  const covered = new Set([...merged.values()].map((c) => c.itemId));
  const missing = [...itemIds].filter((id) => !covered.has(id)).length;
  if (missing > 0) {
    return { error: `${missing} ${missing === 1 ? "item still needs" : "items still need"} someone to pay for it.` };
  }

  await prisma.$transaction([
    prisma.itemClaim.deleteMany({ where: { item: { sessionId: bill.id } } }),
    prisma.itemClaim.createMany({ data: [...merged.values()] }),
  ]);

  redirect(`/bill/${slug}/summary`);
}
