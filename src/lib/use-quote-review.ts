"use client";

import { useEffect, useMemo, useState } from "react";
import { previewAddedPieceMarkups } from "@/app/api/installations.api";
import type { CompanyLocale } from "@/components/company/company-content";
import type { AddedPieceMarkup, AddedPieceMarkupPreview, EstimateRevisionItem, InstallationJob } from "./types";
import { isUpdatedQuoteError, updatedQuoteMessage } from "@/lib/estimate-action-language";

type MarkupInputs = Record<number, string>;

const markupPercent = new Intl.NumberFormat("en-US", {
  style: "percent", useGrouping: false, maximumFractionDigits: 2,
});

function proposedMarkup(item: EstimateRevisionItem) {
  const saved = item.calculatedSnapshot?.dealerMarkupDecimal;
  return saved == null
    ? String(item.proposedPieceInput?.dealerMarkup ?? 0)
    : markupPercent.format(Number(saved)).replace("%", "");
}

function validMarkup(input: string) {
  return /^(?:\d+\.?\d{0,2}|\.\d{1,2})$/.test(input) && Number(input) <= 99999999.99;
}

export function useQuoteReview(job: InstallationJob | null, locale: CompanyLocale, dealerOwner = false) {
  const token = job?.quoteReviewToken?.trim() || null;
  const [staleToken, setStaleToken] = useState<string | null>(null);
  const [draft, setDraft] = useState({ token, comment: "", updated: false, inputs: {} as MarkupInputs });
  const [result, setResult] = useState<{ inputs: MarkupInputs; preview: AddedPieceMarkupPreview | null }>();

  // A refresh can change prices even when the quote ID stays the same.
  if (draft.token !== token) {
    setDraft({ token, comment: "", updated: Boolean(draft.token && token), inputs: {} });
  }

  const stale = Boolean(token && token === staleToken);
  const available = token && !stale;
  const jobId = job?.id;
  const quote = job?.quotes[0];
  const revision = available && dealerOwner && job?.canEditAddedPieceMarkups &&
    draft.token === token && !job.estimate.order && job.estimate.user?.role?.name === "dealer" &&
    quote?.status === "PENDING_CUSTOMER_APPROVAL" && quote.approvalReason === "REMEASUREMENT"
    ? job.revisions.find(r => r.quoteId === quote.id && r.status === quote.status && r.reason === "REMEASUREMENT")
    : undefined;
  const revisionId = revision?.id;
  const inputs = draft.inputs;
  const changes = useMemo(() => Object.entries(inputs).map(([id, input]) =>
    ({ itemId: Number(id), dealerMarkup: Number(input) })), [inputs]);
  const invalid = Object.values(inputs).some(input => !validMarkup(input));
  const changed = revisionId != null && changes.length > 0;
  const current = result?.inputs === inputs ? result : undefined;
  const preview = changed ? current?.preview : null;

  // El borrador pertenece a una sola revisión y las respuestas pueden llegar fuera de orden.
  useEffect(() => {
    if (!token || !jobId || !changed || invalid) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const next = await previewAddedPieceMarkups(jobId, token, changes);
        if (!active) return;
        const priced = new Set(next.items.filter(item => item.customerPrice != null).map(item => item.itemId));
        const complete = next.revisionComparison?.revisionId === revisionId &&
          changes.every(change => priced.has(change.itemId));
        setResult({ inputs, preview: complete ? next : null });
      } catch (error) {
        if (!active) return;
        if (isUpdatedQuoteError(error)) setStaleToken(token);
        else setResult({ inputs, preview: null });
      }
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [jobId, token, revisionId, changed, invalid, inputs, changes]);

  const spanish = locale === "es";
  const markupNotice = !changed ? null : invalid
    ? (spanish ? "Revisa los recargos de las piezas nuevas. Usa un porcentaje de 0 o más con hasta dos decimales." : "Check the new piece markups. Enter 0 or more with up to two decimal places.")
    : !current
      ? (spanish ? "Actualizando precios…" : "Updating prices…")
      : !preview
        ? (spanish ? "No se pudo calcular el precio. Revisa el porcentaje o vuelve a intentarlo." : "Could not calculate the price. Check the markup or try again.")
        : (spanish ? "Los nuevos porcentajes se guardarán al aprobar la revisión." : "Your new markups will be saved when you approve the revision.");
  const prices = useMemo(() => new Map(preview?.items.map(item => [item.itemId, item.customerPrice])), [preview]);
  const markupEditor = revision ? {
    notice: markupNotice,
    blocked: changed && !preview,
    retry: current && !invalid && !preview && changed
      ? () => setDraft({ ...draft, inputs: { ...inputs } }) : undefined,
    comparison: preview?.revisionComparison,
    field(item: EstimateRevisionItem) {
      const input = inputs[item.id];
      return {
        value: input ?? proposedMarkup(item),
        invalid: input !== undefined && !validMarkup(input),
        price: input === undefined ? item.calculatedSnapshot?.customerPrice : prices.get(item.id),
        change(value: string) {
          setDraft(current => {
            if (current.token !== token) return current;
            const next = { ...current.inputs };
            if (validMarkup(value) && Number(value) === Number(proposedMarkup(item))) delete next[item.id];
            else next[item.id] = value;
            return { ...current, inputs: next };
          });
        },
      };
    },
  } : undefined;
  return {
    token: available ? token : null,
    stale,
    markupEditor,
    approvalMarkups(decision: "APPROVED" | "REJECTED"): [AddedPieceMarkup[]?] {
      return decision === "APPROVED" && preview ? [changes] : [];
    },
    comment: available && draft.token === token ? draft.comment : "",
    setComment: (comment: string) => setDraft(current => ({ ...current, comment })),
    invalidate: () => {
      setStaleToken(token);
      setDraft(current => current.token === token ? { ...current, comment: "", inputs: {} } : current);
    },
    notice: !available
      ? (locale === "es"
        ? "Recarga la página para consultar la cotización vigente antes de responder."
        : "Reload the page to see the current quote before responding.")
      : draft.updated ? updatedQuoteMessage[locale] : null,
  };
}

export type AddedPieceMarkupEditor = NonNullable<ReturnType<typeof useQuoteReview>["markupEditor"]>;
