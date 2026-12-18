"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { isApiError } from "@/app/api/_base";
import type { MaterialOrderInput } from "@/app/api/materials.api";
import { money } from "./materials-shared";

type PricedLine = {
  presentationId: number;
  productName: string;
  presentationName: string;
  quantity: number;
  unitPrice: number;
};
type Prices = { taxRate: string; prices: Map<number, number> };
const cents = (amount: number) => Math.round(amount * 100);
const maxSaleCents = 999_999_999_999;

function differs(previous: Prices, lines: PricedLine[], taxRate: string) {
  return lines.length > 0 && (Number(previous.taxRate) !== Number(taxRate)
    || lines.some(line => previous.prices.has(line.presentationId) && previous.prices.get(line.presentationId) !== line.unitPrice));
}

function totals(lines: PricedLine[], taxRate: string) {
  // A number input can briefly contain an invalid exponent or fraction while
  // editing. Such quantities cannot be submitted or converted to BigInt.
  const subtotalCents = lines.reduce((sum, line) => Number.isSafeInteger(line.quantity) && line.quantity > 0
    ? sum + cents(line.unitPrice) * line.quantity : sum, 0);
  // SALES_TAX is stored to four decimal places as a fraction. Round once on
  // the subtotal, half up, without multiplying dollar amounts by a float.
  const basisPoints = Math.round(Number(taxRate) * 100);
  const taxAmountCents = Number((BigInt(subtotalCents) * BigInt(basisPoints) + BigInt(5000)) / BigInt(10000));
  return { subtotalCents, taxAmountCents, totalCents: subtotalCents + taxAmountCents };
}

// A generic conflict may still mean a previous attempt succeeded. Only a
// complete price response for this cart can release an uncertain retry.
function changedPrices<T extends PricedLine>(error: unknown, lines: T[]) {
  if (!isApiError(error) || error.status !== 409) return null;
  const data = error.data as {
    code?: string; taxRate?: string; lines?: { presentationId: number; unitPriceCents: number }[];
    subtotalCents?: number; taxAmountCents?: number; totalCents?: number;
  } | undefined;
  if (data?.code !== "MATERIAL_PRICES_CHANGED" || !Array.isArray(data.lines) || data.lines.length !== lines.length
    || typeof data.taxRate !== "string" || !/^\d{1,3}(?:\.\d{1,2})?$/.test(data.taxRate) || Number(data.taxRate) > 100) return null;
  const prices = new Map<number, number>();
  for (const line of data.lines) {
    if (!Number.isSafeInteger(line?.unitPriceCents) || line.unitPriceCents <= 0 || line.unitPriceCents > maxSaleCents) return null;
    prices.set(line.presentationId, line.unitPriceCents / 100);
  }
  if (lines.some(line => !prices.has(line.presentationId))) return null;
  const updated = lines.map(line => ({ ...line, unitPrice: prices.get(line.presentationId)! }));
  const check = totals(updated, data.taxRate);
  if (check.subtotalCents !== data.subtotalCents || check.taxAmountCents !== data.taxAmountCents
    || check.totalCents !== data.totalCents || check.totalCents > maxSaleCents) return null;
  return { updated, taxRate: data.taxRate };
}

export function useMaterialPricing<T extends PricedLine>(lines: T[], setLines: Dispatch<SetStateAction<T[]>>, initialRate: string) {
  const [taxRate, setTaxRate] = useState(initialRate);
  const [previous, setPrevious] = useState<Prices | null>(null);
  const { subtotalCents, taxAmountCents, totalCents } = totals(lines, taxRate);
  const current = { taxRate, prices: new Map(lines.map(l => [l.presentationId, l.unitPrice])) };
  const review = previous && differs(previous, lines, taxRate) ? previous : null;

  function updatePrices(updated: T[], rate: string) {
    setPrevious(differs(current, updated, rate) ? current : review);
    setTaxRate(rate);
    setLines(updated);
  }

  function removeLine(presentationId: number) {
    const remaining = lines.filter(line => line.presentationId !== presentationId);
    setLines(remaining);
    if (review) {
      const prices = new Map(review.prices);
      prices.delete(presentationId);
      setPrevious(differs(review, remaining, taxRate) ? { ...review, prices } : null);
    }
  }

  function reviewConflict(error: unknown) {
    const change = changedPrices(error, lines);
    if (!change || !differs(current, change.updated, change.taxRate)) return false;
    updatePrices(change.updated, change.taxRate);
    return true;
  }

  function orderInput(): MaterialOrderInput {
    return {
      lines: lines.map(({ presentationId, quantity, unitPrice }) => ({ presentationId, quantity, expectedUnitPriceCents: cents(unitPrice) })),
      expectedTaxRate: taxRate, expectedTotalCents: totalCents,
    };
  }

  return {
    subtotal: subtotalCents / 100, tax: taxAmountCents / 100, total: totalCents / 100, taxRate,
    review, updatePrices, reviewConflict, orderInput, removeLine, clearReview: () => setPrevious(null),
    prices: current.prices,
  };
}

export function MaterialPriceReview({ previous, lines, taxRate }: { previous: Prices; lines: PricedLine[]; taxRate: string }) {
  // If quantities are edited, compare the same basket at both sets of prices.
  const before = lines.map(line => ({ ...line, unitPrice: previous.prices.get(line.presentationId) ?? line.unitPrice }));
  const original = totals(before, previous.taxRate), updated = totals(lines, taxRate);
  return <section role="alert" className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
    <div>
      <h3 className="font-semibold">Prices have changed</h3>
      <p className="mt-1">Review the updated prices and sales tax before continuing.</p>
    </div>
    <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-3 gap-y-2 tabular-nums">
      <span className="text-xs font-medium">Item</span>
      <span className="text-right text-xs font-medium">Previous</span>
      <span className="text-right text-xs font-medium">Updated</span>
      {lines.map((line, index) => line.unitPrice !== before[index].unitPrice && <div className="contents" key={line.presentationId}>
        <span className="wrap-anywhere">{line.productName} · {line.presentationName} (each)</span>
        <span className="text-right">{money(before[index].unitPrice)}</span>
        <strong className="text-right">{money(line.unitPrice)}</strong>
      </div>)}
      {Number(previous.taxRate) !== Number(taxRate) && <>
        <span>Sales tax</span><span className="text-right">{previous.taxRate}%</span><strong className="text-right">{taxRate}%</strong>
      </>}
      <span className="font-semibold">Total</span>
      <span className="text-right">{money(original.totalCents / 100)}</span>
      <strong className="text-right">{money(updated.totalCents / 100)}</strong>
    </div>
  </section>;
}
