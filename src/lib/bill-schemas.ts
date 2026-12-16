// Rules for what the browser may send to the server when editing a bill.
// The same zod schemas run in the browser (instant feedback while typing) and
// in the server actions (the real gatekeeper: anything sent from a browser can
// be tampered with, so the server never trusts it).

import { z } from "zod";

export const MAX_ITEMS = 100;
export const MAX_PEOPLE = 20;
export const MAX_QUANTITY = 999;
const MAX_PAISE = 1_000_000_000; // ₹1 crore per amount, well inside a Postgres Int

const id = z.string().min(1).max(40);

const amount = (label: string) =>
  z
    .number({ error: `${label} must be a number` })
    .int(`${label} must be in whole paise`)
    .min(0, `${label} can't be negative`)
    .max(MAX_PAISE, `${label} is too large`);

/* -------------------------------------------------------------------------- */
/* Receipt (review screen)                                                     */
/* -------------------------------------------------------------------------- */

export const receiptItemSchema = z.object({
  id: id.optional(), // present for rows that already exist in the database
  name: z.string().trim().min(1, "Every item needs a name").max(120, "Item names can be up to 120 characters"),
  quantity: z
    .number()
    .int("Quantity must be a whole number")
    .min(1, "Quantity must be at least 1")
    .max(MAX_QUANTITY, `Quantity can be up to ${MAX_QUANTITY}`),
  unitPricePaise: amount("Price"),
  totalPricePaise: amount("Line total"),
});

export const receiptInputSchema = z.object({
  merchantName: z
    .string()
    .trim()
    .max(120, "Restaurant names can be up to 120 characters")
    .nullable()
    .transform((v) => v || null),
  items: z
    .array(receiptItemSchema)
    .min(1, "Add at least one item")
    .max(MAX_ITEMS, `A bill can have up to ${MAX_ITEMS} items`),
  cgstPaise: amount("CGST"),
  sgstPaise: amount("SGST"),
  otherTaxPaise: amount("Other tax"),
  serviceChargePaise: amount("Service charge"),
  discountPaise: amount("Discount"),
  roundOffPaise: z.number().int().min(-MAX_PAISE).max(MAX_PAISE),
  grandTotalPaise: amount("Grand total").min(1, "Enter the grand total from the receipt"),
});

export type ReceiptInput = z.output<typeof receiptInputSchema>;

/**
 * A freshly scanned receipt is saved BEFORE the person reviews it, so this is
 * deliberately forgiving (a missing total or an odd negative is fixed on the
 * review screen). It only guards against junk and oversized input.
 */
const looseAmount = z.number().int().min(-MAX_PAISE).max(MAX_PAISE);
export const scannedReceiptSchema = z.object({
  merchantName: z
    .string()
    .nullable()
    .transform((v) => v?.trim().slice(0, 120) || null),
  items: z
    .array(
      z.object({
        name: z.string().transform((v) => v.trim().slice(0, 120) || "Item"),
        quantity: z.number().int().min(1).max(MAX_QUANTITY),
        unitPricePaise: looseAmount,
        totalPricePaise: looseAmount,
      }),
    )
    .min(1)
    .max(MAX_ITEMS),
  cgstPaise: looseAmount,
  sgstPaise: looseAmount,
  otherTaxPaise: looseAmount,
  serviceChargePaise: looseAmount,
  discountPaise: looseAmount,
  roundOffPaise: looseAmount,
  grandTotalPaise: looseAmount,
});

/* -------------------------------------------------------------------------- */
/* People (people screen)                                                      */
/* -------------------------------------------------------------------------- */

/** name@bank, e.g. rahul@okicici. Letters only after the @ (the bank's handle). */
export const UPI_ID_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

export const personSchema = z.object({
  id: id.optional(),
  name: z.string().trim().min(1, "Every person needs a name").max(40, "Names can be up to 40 characters"),
  upiId: z
    .string()
    .trim()
    .max(100, "That UPI ID is too long")
    .refine((v) => v === "" || UPI_ID_PATTERN.test(v), "UPI IDs look like name@bank, for example rahul@okicici")
    .transform((v) => v || null),
});

export const peopleInputSchema = z
  .object({
    people: z
      .array(personSchema)
      .min(2, "Add at least two people to split with")
      .max(MAX_PEOPLE, `A bill can have up to ${MAX_PEOPLE} people`),
    payerIndex: z.number().int().min(0, "Choose who paid the bill"),
  })
  .superRefine((value, ctx) => {
    if (value.payerIndex >= value.people.length) {
      ctx.addIssue({ code: "custom", path: ["payerIndex"], message: "Choose who paid the bill" });
    }
    const seen = new Set<string>();
    value.people.forEach((person, i) => {
      const key = person.name.toLowerCase();
      if (seen.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: ["people", i, "name"],
          message: `There's already a "${person.name}" on this bill`,
        });
      }
      seen.add(key);
    });
  });

export type PeopleInput = z.output<typeof peopleInputSchema>;

/* -------------------------------------------------------------------------- */
/* Claims (assign screen)                                                      */
/* -------------------------------------------------------------------------- */

export const claimsInputSchema = z
  .array(
    z.object({
      itemId: id,
      participantId: id,
      shares: z.number().int().min(1).max(MAX_QUANTITY),
    }),
  )
  .max(MAX_ITEMS * MAX_PEOPLE);

/* -------------------------------------------------------------------------- */
/* Turning zod errors into words for people                                    */
/* -------------------------------------------------------------------------- */

export function firstProblem(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Something in the form isn't valid.";
}

/** { "people.1.name": "Every person needs a name", ... } for highlighting fields. */
export function problemsByPath(error: z.ZodError): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    problems[key] ??= issue.message;
  }
  return problems;
}
