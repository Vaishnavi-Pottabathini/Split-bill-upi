"use client";

// Step 1: the correction screen. Every line Gemini read is editable; rows can
// be added or removed; the "does it add up?" check reruns on every keystroke.
// Amounts are typed in rupees and turned into integer paise straight away.

import { useMemo, useState, useTransition } from "react";
import { CircleCheck, LoaderCircle, Plus, Trash2, TriangleAlert } from "lucide-react";
import { saveReceipt } from "@/app/bill/actions";
import { MAX_ITEMS, MAX_QUANTITY } from "@/lib/bill-schemas";
import { formatINR, paiseToDecimalString, rupeesToPaise } from "@/lib/money";
import type { ParsedReceipt } from "@/lib/receipt-schema";
import { validateReceipt } from "@/lib/receipt-validation";

export interface EditorBill {
  merchantName: string | null;
  items: { id: string; name: string; quantity: number; unitPricePaise: number; totalPricePaise: number }[];
  cgstPaise: number;
  sgstPaise: number;
  otherTaxPaise: number;
  serviceChargePaise: number;
  discountPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
}

interface Row {
  key: string;
  id?: string;
  name: string;
  quantity: string;
  unitPrice: string;
  total: string;
}

type ChargeKey = "cgst" | "sgst" | "otherTax" | "serviceCharge" | "discount" | "roundOff" | "grandTotal";

const CHARGE_FIELDS: { key: ChargeKey; label: string; hint?: string }[] = [
  { key: "cgst", label: "CGST" },
  { key: "sgst", label: "SGST" },
  { key: "otherTax", label: "Other tax", hint: "VAT, IGST, cess" },
  { key: "serviceCharge", label: "Service charge" },
  { key: "discount", label: "Discount" },
  { key: "roundOff", label: "Round off", hint: "can be negative" },
];

let rowCounter = 0;
const newRowKey = () => `new-${++rowCounter}`;

/** Paise as text for an input: 34950 -> "349.50", 0 -> "" (empty box). */
const asText = (paise: number) => (paise === 0 ? "" : paiseToDecimalString(paise));

/** "349.5" -> 34950. Empty -> `empty`. Unreadable -> null. */
function readRupees(text: string, empty: number | null): number | null {
  if (text.trim() === "") return empty;
  try {
    return rupeesToPaise(text);
  } catch {
    return null;
  }
}

function readQuantity(text: string): number | null {
  if (!/^\d+$/.test(text.trim())) return null;
  const n = Number(text);
  return n >= 1 && n <= MAX_QUANTITY ? n : null;
}

const inputBase =
  "w-full rounded-lg border bg-white px-3 py-2 text-base outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/30";
const inputStyle = (bad: boolean) => `${inputBase} ${bad ? "border-red-500 bg-red-50" : "border-gray-300"}`;

export default function ReceiptEditor({ slug, bill }: { slug: string; bill: EditorBill }) {
  const [merchant, setMerchant] = useState(bill.merchantName ?? "");
  const [rows, setRows] = useState<Row[]>(() =>
    bill.items.map((item) => ({
      key: item.id,
      id: item.id,
      name: item.name,
      quantity: String(item.quantity),
      unitPrice: paiseToDecimalString(item.unitPricePaise),
      total: paiseToDecimalString(item.totalPricePaise),
    })),
  );
  const [charges, setCharges] = useState<Record<ChargeKey, string>>({
    cgst: asText(bill.cgstPaise),
    sgst: asText(bill.sgstPaise),
    otherTax: asText(bill.otherTaxPaise),
    serviceCharge: asText(bill.serviceChargePaise),
    discount: asText(bill.discountPaise),
    roundOff: asText(bill.roundOffPaise),
    grandTotal: asText(bill.grandTotalPaise),
  });
  const [acceptGap, setAcceptGap] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Read every box into paise. Boxes that can't be read are collected in `bad`.
  const { receipt, bad } = useMemo(() => {
    const bad = new Set<string>();
    const items = rows.map((row) => {
      const quantity = readQuantity(row.quantity);
      const unitPricePaise = readRupees(row.unitPrice, null);
      const totalPricePaise = readRupees(row.total, null);
      if (row.name.trim() === "") bad.add(`${row.key}.name`);
      if (quantity === null) bad.add(`${row.key}.quantity`);
      if (unitPricePaise === null || unitPricePaise < 0) bad.add(`${row.key}.unitPrice`);
      if (totalPricePaise === null || totalPricePaise < 0) bad.add(`${row.key}.total`);
      return { name: row.name.trim(), quantity: quantity ?? 1, unitPricePaise: unitPricePaise ?? 0, totalPricePaise: totalPricePaise ?? 0 };
    });
    const read = (key: ChargeKey, allowNegative = false) => {
      const value = readRupees(charges[key], key === "grandTotal" ? null : 0);
      if (value === null || (!allowNegative && value < 0)) bad.add(`charge.${key}`);
      return value ?? 0;
    };
    const receipt: ParsedReceipt = {
      merchantName: merchant.trim() || null,
      items,
      subtotalPaise: 0, // not kept after the scan, so that check is skipped here
      cgstPaise: read("cgst"),
      sgstPaise: read("sgst"),
      otherTaxPaise: read("otherTax"),
      serviceChargePaise: read("serviceCharge"),
      discountPaise: Math.abs(read("discount", true)), // "-100" and "100" both mean ₹100 off
      roundOffPaise: read("roundOff", true),
      grandTotalPaise: read("grandTotal"),
    };
    return { receipt, bad };
  }, [rows, charges, merchant]);

  const validation = useMemo(() => validateReceipt(receipt), [receipt]);
  const gapOnly = validation.issues.every((i) => i.severity !== "error" || i.code === "MATH_MISMATCH");
  const hasGap = validation.differencePaise !== 0;
  const canSave = bad.size === 0 && rows.length > 0 && gapOnly && (!hasGap || acceptGap);

  function updateRow(key: string, field: "name" | "quantity" | "unitPrice" | "total", value: string) {
    setRows((current) =>
      current.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, [field]: value };
        // Changing quantity or price recalculates the line total; typing a total leaves it as typed.
        if (field === "quantity" || field === "unitPrice") {
          const q = readQuantity(next.quantity);
          const u = readRupees(next.unitPrice, null);
          if (q !== null && u !== null && u >= 0) next.total = paiseToDecimalString(q * u);
        }
        return next;
      }),
    );
  }

  function addRow() {
    setRows((current) => [...current, { key: newRowKey(), name: "", quantity: "1", unitPrice: "", total: "" }]);
  }

  function removeRow(key: string) {
    setRows((current) => current.filter((row) => row.key !== key));
  }

  function save() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await saveReceipt(slug, {
          merchantName: receipt.merchantName,
          items: receipt.items.map((item, i) => ({ id: rows[i].id, ...item })),
          cgstPaise: receipt.cgstPaise,
          sgstPaise: receipt.sgstPaise,
          otherTaxPaise: receipt.otherTaxPaise,
          serviceChargePaise: receipt.serviceChargePaise,
          discountPaise: receipt.discountPaise,
          roundOffPaise: receipt.roundOffPaise,
          grandTotalPaise: receipt.grandTotalPaise,
        });
        if (result?.error) setError(result.error);
      } catch {
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  }

  const lineWarnings = new Map(
    validation.issues.filter((i) => i.itemIndex !== undefined).map((i) => [i.itemIndex as number, i.message]),
  );
  const billWarnings = validation.issues.filter((i) => i.itemIndex === undefined && i.code !== "MATH_MISMATCH");

  return (
    <>
      <h1 className="text-2xl font-bold">Check the receipt</h1>
      <p className="mt-1 text-gray-600">Fix anything the scan got wrong. The total check updates as you type.</p>

      <label className="mt-6 block text-sm font-medium text-gray-700">
        Restaurant
        <input
          value={merchant}
          onChange={(e) => setMerchant(e.target.value)}
          placeholder="Restaurant name"
          maxLength={120}
          className={`mt-1 ${inputStyle(false)}`}
        />
      </label>

      <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="items-heading">
        <h2 id="items-heading" className="text-lg font-semibold">
          Items
        </h2>
        <div className="mt-3 hidden grid-cols-[minmax(0,1fr)_4.5rem_7rem_7rem_2.75rem] gap-2 px-1 text-xs font-medium text-gray-500 sm:grid">
          <span>Item</span>
          <span>Qty</span>
          <span>Price (₹)</span>
          <span>Total (₹)</span>
          <span className="sr-only">Remove</span>
        </div>
        {/* On phones each row is two lines; this labels the second line's three boxes. */}
        <div className="mt-3 grid grid-cols-[4.5rem_1fr_1fr] gap-2 px-1 text-right text-xs font-medium text-gray-500 sm:hidden">
          <span>Qty</span>
          <span>Price (₹)</span>
          <span>Total (₹)</span>
        </div>
        <ul className="mt-2 divide-y divide-gray-100">
          {rows.map((row, index) => {
            const n = index + 1;
            return (
              <li key={row.key} className="py-3">
                <div className="grid grid-cols-[minmax(0,1fr)_2.75rem] gap-2 sm:grid-cols-[minmax(0,1fr)_4.5rem_7rem_7rem_2.75rem] sm:items-center">
                  <input
                    value={row.name}
                    onChange={(e) => updateRow(row.key, "name", e.target.value)}
                    placeholder="Item name"
                    aria-label={`Item ${n} name`}
                    maxLength={120}
                    className={inputStyle(bad.has(`${row.key}.name`))}
                  />
                  <div className="col-span-2 row-start-2 grid grid-cols-[4.5rem_1fr_1fr] gap-2 sm:contents">
                    <input
                      value={row.quantity}
                      onChange={(e) => updateRow(row.key, "quantity", e.target.value)}
                      inputMode="numeric"
                      aria-label={`Item ${n} quantity`}
                      className={`${inputStyle(bad.has(`${row.key}.quantity`))} text-right tabular-nums`}
                    />
                    <input
                      value={row.unitPrice}
                      onChange={(e) => updateRow(row.key, "unitPrice", e.target.value)}
                      inputMode="decimal"
                      placeholder="Price"
                      aria-label={`Item ${n} price for one, in rupees`}
                      className={`${inputStyle(bad.has(`${row.key}.unitPrice`))} text-right tabular-nums`}
                    />
                    <input
                      value={row.total}
                      onChange={(e) => updateRow(row.key, "total", e.target.value)}
                      inputMode="decimal"
                      placeholder="Total"
                      aria-label={`Item ${n} line total, in rupees`}
                      className={`${inputStyle(bad.has(`${row.key}.total`))} text-right tabular-nums`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => removeRow(row.key)}
                    aria-label={`Remove item ${n}${row.name ? `, ${row.name}` : ""}`}
                    className="col-start-2 row-start-1 flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-700 sm:col-start-auto sm:row-start-auto"
                  >
                    <Trash2 className="h-5 w-5" aria-hidden />
                  </button>
                </div>
                {lineWarnings.has(index) && (
                  <p className="mt-1.5 text-sm text-amber-800">{lineWarnings.get(index)}</p>
                )}
              </li>
            );
          })}
        </ul>
        {rows.length === 0 && <p className="py-4 text-gray-600">No items yet. Add the first one below.</p>}
        <button
          type="button"
          onClick={addRow}
          disabled={rows.length >= MAX_ITEMS}
          className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
        >
          <Plus className="h-5 w-5" aria-hidden />
          Add item
        </button>
      </section>

      <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5" aria-labelledby="charges-heading">
        <h2 id="charges-heading" className="text-lg font-semibold">
          Taxes and charges
        </h2>
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-4">
          {CHARGE_FIELDS.map((field) => (
            <label key={field.key} className="block text-sm font-medium text-gray-700">
              {field.label}
              {field.hint && <span className="font-normal text-gray-500"> ({field.hint})</span>}
              <input
                value={charges[field.key]}
                onChange={(e) => setCharges((c) => ({ ...c, [field.key]: e.target.value }))}
                inputMode="decimal"
                placeholder="0.00"
                className={`mt-1 ${inputStyle(bad.has(`charge.${field.key}`))} text-right tabular-nums`}
              />
            </label>
          ))}
          <label className="col-span-2 block text-base font-semibold text-gray-900">
            Grand total on the receipt (₹)
            <input
              value={charges.grandTotal}
              onChange={(e) => setCharges((c) => ({ ...c, grandTotal: e.target.value }))}
              inputMode="decimal"
              placeholder="0.00"
              className={`mt-1 ${inputStyle(bad.has("charge.grandTotal"))} text-right text-lg font-semibold tabular-nums`}
            />
          </label>
        </div>
      </section>

      {billWarnings.map((issue) => (
        <p
          key={issue.code}
          className={`mt-4 flex items-start gap-2 rounded-lg p-3 text-sm ${
            issue.severity === "error" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"
          }`}
        >
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {issue.message}
        </p>
      ))}

      {/* Sticky bar: the live check and the save button. */}
      <div className="fixed inset-x-0 bottom-0 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto max-w-2xl space-y-2" aria-live="polite">
          {bad.size > 0 ? (
            <p className="flex items-center gap-2 text-sm text-red-800">
              <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
              Fix the boxes outlined in red to continue.
            </p>
          ) : !hasGap ? (
            <p className="flex items-center gap-2 text-sm text-emerald-800">
              <CircleCheck className="h-4 w-4 shrink-0" aria-hidden />
              Adds up to {formatINR(receipt.grandTotalPaise)} exactly.
            </p>
          ) : (
            <>
              <p className="flex items-start gap-2 text-sm text-amber-900">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                Items and charges come to {formatINR(validation.computedGrandTotalPaise)}, but the receipt says{" "}
                {formatINR(receipt.grandTotalPaise)}.
              </p>
              <label className="flex items-start gap-2 text-sm text-gray-800">
                <input
                  type="checkbox"
                  checked={acceptGap}
                  onChange={(e) => setAcceptGap(e.target.checked)}
                  className="mt-0.5 h-5 w-5 accent-emerald-600"
                />
                Continue anyway and share the {formatINR(Math.abs(validation.differencePaise))} difference in proportion
              </label>
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <button
            type="button"
            onClick={save}
            disabled={!canSave || pending}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
          >
            {pending && <LoaderCircle className="h-5 w-5 animate-spin" aria-hidden />}
            {pending ? "Saving…" : "Save and add people"}
          </button>
        </div>
      </div>
    </>
  );
}
