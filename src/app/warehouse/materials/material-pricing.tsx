"use client";

import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { isApiError } from "@/app/api/_base";
import { useMaterialQuote, validTerms } from "./use-material-quote";
import type { MaterialOrderInput, MaterialQuote } from "@/app/api/materials.api";
import { money } from "./materials-shared";

type PricedLine = {
  presentationId: number;
  productName: string;
  presentationName: string;
  quantity: number;
  unitPrice: number;
};
type Prices = { taxRate: string; prices: Map<number, number> };
export const quotedMoney = (value: number | string | null) => value === null ? "—" : money(value);

function differs(previous: Prices, lines: PricedLine[], taxRate: string) {
  return lines.length > 0 && (Number(previous.taxRate) !== Number(taxRate)
    || lines.some(line => previous.prices.has(line.presentationId) && previous.prices.get(line.presentationId) !== line.unitPrice));
}

// A generic conflict may still mean a previous attempt succeeded. Only a
// complete price response for this cart can release an uncertain retry.
function changedPrices<T extends PricedLine>(error: unknown, lines: T[]) {
  if (!isApiError(error) || error.status !== 409) return null;
  const data = error.data as (Omit<MaterialQuote, "lines"> & {
    code: string; lines: Omit<MaterialQuote["lines"][number], "lineTotalCents">[];
  }) | undefined;
  if (data?.code !== "MATERIAL_PRICES_CHANGED" || !validTerms(data) || data.lines.length !== lines.length) return null;
  const prices = new Map(data.lines.map(line => [line.presentationId, line]));
  if (lines.some(line => prices.get(line.presentationId)?.quantity !== line.quantity)) return null;
  const updated = lines.map(line => ({ ...line, unitPrice: prices.get(line.presentationId)!.unitPriceCents / 100 }));
  return { updated, taxRate: data.taxRate };
}

export function useMaterialPricing<T extends PricedLine>(lines: T[], setLines: Dispatch<SetStateAction<T[]>>, initialRate: string, viewer: string, paused: boolean) {
  const [taxRate, setTaxRate] = useState(initialRate);
  const [previous, setPrevious] = useState<Prices | null>(null);
  const current = { taxRate, prices: new Map(lines.map(l => [l.presentationId, l.unitPrice])) };
  const review = previous && differs(previous, lines, taxRate) ? previous : null;

  const eligible = lines.length > 0 && lines.length <= 100 && lines.every(line =>
    Number.isInteger(line.quantity) && line.quantity >= 1 && line.quantity <= 1000000);
  const { quote, error, refresh } = useMaterialQuote(eligible ? {
    shownTaxRate: taxRate, previousTaxRate: review?.taxRate,
    lines: lines.map(line => ({
      presentationId: line.presentationId, quantity: line.quantity, shownUnitPrice: line.unitPrice,
      previousUnitPrice: review?.prices.get(line.presentationId),
    })),
  } : null, viewer, paused, result => {
    const updated = lines.map((line, index) => ({ ...line, unitPrice: result.lines[index].unitPriceCents / 100 }));
    if (differs(current, updated, result.taxRate)) applyPrices(updated, result.taxRate);
  });
  const activeQuote = useRef<MaterialQuote | null>(null);
  activeQuote.current = paused ? null : quote;

  function updatePrices(updated: T[], rate: string) {
    refresh();
    applyPrices(updated, rate);
  }

  function applyPrices(updated: T[], rate: string) {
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

  function orderInput(): MaterialOrderInput | null {
    if (!quote || quote !== activeQuote.current) return null;
    return {
      lines: quote.lines.map(({ presentationId, quantity, unitPriceCents }) => ({ presentationId, quantity, expectedUnitPriceCents: unitPriceCents })),
      expectedTaxRate: quote.taxRate, expectedTotalCents: quote.totalCents,
    };
  }

  const pending = lines.length ? null : 0;
  return {
    subtotal: quote ? quote.subtotalCents / 100 : pending, tax: quote ? quote.taxAmountCents / 100 : pending,
    total: quote ? quote.totalCents / 100 : pending, taxRate,
    lineTotals: new Map(quote?.lines.map(line => [line.presentationId, line.lineTotalCents / 100])),
    review: review && quote?.previousTotal ? { ...review, previousTotal: quote.previousTotal, total: quote.totalCents / 100 } : null,
    updatePrices, reviewConflict, orderInput, removeLine, clearReview: () => setPrevious(null),
    prices: current.prices, ready: !!quote, checkoutError: quote?.checkoutError, error, refresh,
  };
}

export function MaterialPriceReview({ previous, lines, taxRate }: { previous: Prices & { previousTotal: string; total: number }; lines: PricedLine[]; taxRate: string }) {
  // If quantities are edited, compare the same basket at both sets of prices.
  const before = lines.map(line => ({ ...line, unitPrice: previous.prices.get(line.presentationId) ?? line.unitPrice }));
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
      <span className="text-right">{money(previous.previousTotal)}</span>
      <strong className="text-right">{money(previous.total)}</strong>
    </div>
  </section>;
}
