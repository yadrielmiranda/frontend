"use client";

import { useEffect, useRef, useState } from "react";
import { previewMaterialWithdrawal, type MaterialStoreCountProduct, type MaterialStoreInternalUseInput, type MaterialWithdrawalPreview } from "@/app/api/materials.api";
import { errorText } from "./materials-shared";

type Lines = MaterialStoreInternalUseInput["lines"];
type Presentation = MaterialStoreCountProduct["presentations"][number];
type Result = { key: string; scope: string; preview: MaterialWithdrawalPreview | null; error: string };
const warning = "Unable to complete this action. Please try again.";

async function requestPreview(fetchPreview: typeof previewMaterialWithdrawal, storeId: number, lines: Lines) {
  const preview = await fetchPreview(storeId, lines);
  if (preview?.storeId !== storeId || typeof preview.valid !== "boolean" || !Array.isArray(preview.limits)
    || !Array.isArray(preview.opened) || preview.limits.some(row => !Number.isInteger(row.maximum) || row.maximum < 0
      || !Number.isSafeInteger(row.baseUnits) || row.baseUnits < 0)) throw new Error(warning);
  const selected = new Map(preview.limits.filter(row => row.quantity > 0).map(row => [row.presentationId, row]));
  if (selected.size !== lines.length || lines.some(line => {
    const row = selected.get(line.presentationId);
    return !row || row.productId !== line.productId || row.quantity !== line.quantity || (preview.valid && row.maximum < line.quantity);
  })) throw new Error(warning);
  return preview;
}

// A row's maximum depends on the other rows of its product, never its own
// quantity. Keep it usable while typing, without reusing another row's limit.
export function withdrawalMaximum(product: MaterialStoreCountProduct, presentation: Presentation, entries: Record<string, string>,
  preview: MaterialWithdrawalPreview | null) {
  const limits = new Map(preview?.limits.filter(row => row.productId === product.id).map(row => [row.presentationId, row]));
  const row = limits.get(presentation.id);
  const others = product.presentations.filter(item => item.id !== presentation.id);
  const selected = (id: number) => Number(entries[product.id + ":" + id] || 0);
  if (row && others.every(item => selected(item.id) === (limits.get(item.id)?.quantity ?? 0))) {
    return row.maximum;
  }
  return others.some(item => selected(item.id) > 0) ? null : presentation.withdrawalMaximum ?? presentation.availableQuantity;
}

export function useWithdrawalPreview(storeId: number, lines: Lines, viewer: string, paused: boolean, fetchPreview = previewMaterialWithdrawal) {
  const [result, setResult] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const scope = JSON.stringify([storeId, viewer, attempt]);
  const payload = lines.length ? JSON.stringify(lines) : "";
  const key = JSON.stringify([scope, payload]);
  const current = result?.key === key ? result : null;
  const latest = useRef({ key, paused });
  latest.current = { key, paused };
  useEffect(() => {
    if (!payload) { setResult(null); return; }
    if (paused || current) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const preview = await requestPreview(fetchPreview, storeId, JSON.parse(payload));
        if (active && key === latest.current.key && !latest.current.paused) setResult({ key, scope, preview, error: "" });
      } catch (error) {
        if (active && key === latest.current.key && !latest.current.paused) setResult({ key, scope, preview: null, error: errorText(error) });
      }
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [payload, key, scope, current, paused, fetchPreview, storeId]);

  // If a second package is scanned before the debounce fires, only its
  // product needs an immediate check. Never post a withdrawal on a scan.
  async function checkScan(product: MaterialStoreCountProduct, entries: Record<string, string>) {
    const selection = product.presentations.flatMap(item => {
      const quantity = Number(entries[product.id + ":" + item.id] || 0);
      return quantity > 0 ? [{ productId: product.id, presentationId: item.id, quantity }] : [];
    });
    const preview = await requestPreview(fetchPreview, storeId, selection);
    if (latest.current.key === key && !latest.current.paused) {
      // Keep the scanned field usable before the complete list arrives.
      // A partial result must never authorize review or confirmation.
      setResult(previous => previous?.key === key ? previous : { key: "", scope, preview, error: "" });
    }
    return preview;
  }

  return {
    preview: current?.preview ?? null, error: current?.error ?? "", refresh: () => setAttempt(value => value + 1),
    limits: result?.scope === scope ? result.preview : null, checkScan,
    isCurrent: () => !latest.current.paused && latest.current.key === key && current?.preview?.valid === true,
  };
}
