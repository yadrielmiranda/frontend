"use client";

import { useEffect, useRef, useState } from "react";
import { materialQuote, previewMaterialReceipt, type MaterialQuote, type MaterialQuoteRequest } from "@/app/api/materials.api";
import { errorText } from "./materials-shared";

const maxSaleCents = 999_999_999_999;
const amount = (value: number, min = 1) => Number.isSafeInteger(value) && value >= min && value <= maxSaleCents;

export function validTerms(data: Omit<MaterialQuote, "lines"> & { lines: { unitPriceCents: number }[] }) {
  return typeof data?.taxRate === "string" && /^(?:100(?:\.0{1,2})?|\d{1,2}(?:\.\d{1,2})?)$/.test(data.taxRate)
    && amount(data.subtotalCents) && amount(data.taxAmountCents, 0) && amount(data.totalCents)
    && Array.isArray(data.lines) && data.lines.every(line => amount(line?.unitPriceCents));
}

async function fetchQuote(request: MaterialQuoteRequest) {
  const quote = await materialQuote(request);
  if (!validTerms(quote) || quote.lines.length !== request.lines.length || quote.lines.some((line, index) =>
    line.presentationId !== request.lines[index].presentationId || line.quantity !== request.lines[index].quantity
    || !amount(line.lineTotalCents))) throw new Error("Reload the page and review the material prices and tax before continuing.");
  const changed = Number(quote.taxRate) !== Number(request.shownTaxRate)
    || quote.lines.some((line, index) => line.unitPriceCents / 100 !== request.lines[index].shownUnitPrice);
  if ((changed || request.previousTaxRate != null) && !/^\d+\.\d{2}$/.test(quote.previousTotal ?? ""))
    throw new Error("Reload the page and review the material prices and tax before continuing.");
  return quote;
}

// Only expose a result for the current inputs. Keep an uncertain sale frozen
// on its original terms, including while the user retries the same request.
function usePreview<Input, Output>(request: Input | null, key: string, paused: boolean,
  fetchPreview: (body: Input) => Promise<Output>, accept?: (response: Output) => void) {
  const [result, setResult] = useState<{ key: string; value: Output | null; error: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const currentKey = JSON.stringify([key, attempt]);
  const payload = request && JSON.stringify(request);
  const current = payload && result?.key === currentKey ? result : null;
  const latest = useRef({ accept, currentKey });
  latest.current = { accept, currentKey };
  useEffect(() => {
    if (current || paused) return;
    setResult(null);
    if (!payload) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const value = await fetchPreview(JSON.parse(payload));
        if (active && currentKey === latest.current.currentKey) {
          latest.current.accept?.(value);
          setResult({ key: currentKey, value, error: "" });
        }
      } catch (error) {
        if (active) setResult({ key: currentKey, value: null, error: errorText(error) });
      }
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [current, currentKey, payload, paused, fetchPreview]);
  return { quote: current?.value ?? null, error: current?.error ?? "", refresh: () => setAttempt(value => value + 1) };
}

export function useMaterialQuote(request: MaterialQuoteRequest | null, viewer: string, paused: boolean, accept: (quote: MaterialQuote) => void) {
  // Applying returned prices updates the comparison inputs, not the basket.
  // Explicit availability refreshes and conflicts invalidate it via refresh().
  const key = JSON.stringify([viewer, request?.lines.map(line => [line.presentationId, line.quantity])]);
  return usePreview(request, key, paused, fetchQuote, accept);
}

export function useReceiptPreview(quantity: number, cost: string, paused: boolean) {
  const costPerPackage = Number(cost);
  const body = cost && Number.isInteger(quantity) && quantity > 0 && quantity <= 1000000
    && Number.isFinite(costPerPackage) && costPerPackage >= 0 && costPerPackage <= 99999999.99
    ? { quantity, costPerPackage } : null;
  return usePreview(body, JSON.stringify(body), paused, previewMaterialReceipt);
}
