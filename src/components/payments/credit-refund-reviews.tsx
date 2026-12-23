"use client";

import { useRef, useState } from "react";
import { isApiError } from "@/app/api/_base";
import {
  reviewCreditRefund, type CreditRefundReview, type CreditReviewDecision, type CreditReviewResult, type CreditSummary,
} from "@/app/api/project-credit";
import type { CompanyLocale } from "@/components/company/company-content";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDateEn, formatDateEs, formatMoney } from "@/lib/formatters";

const messages: Record<CreditReviewResult["outcome"], Record<CompanyLocale, string>> = {
  NOT_FOUND: {
    en: "No matching refund found. Check the Stripe Dashboard or contact Stripe support. If unsure, keep the reservation.",
    es: "No se encontró el reembolso. Consulta el panel de Stripe o contacta a su soporte. Si tienes dudas, conserva la reserva.",
  },
  CONFLICT: {
    en: "The reservation cannot be released. Check the payment in Stripe and review it again later.",
    es: "No se puede liberar la reserva. Consulta el pago en Stripe y vuelve a revisarlo más tarde.",
  },
  PENDING: { en: "Stripe is processing the refund.", es: "Stripe está procesando el reembolso." },
  SUCCEEDED: { en: "Stripe confirmed the refund.", es: "Stripe confirmó el reembolso." },
  FAILED: { en: "The refund failed or was canceled.", es: "El reembolso falló o se canceló." },
  RELEASED: { en: "Reservation released without a refund.", es: "Reserva liberada sin reembolso." },
};

type Checked = Pick<CreditReviewResult, "outcome" | "verification"> & { review: CreditRefundReview };

export function CreditRefundReviews({ reviews, estimateId, locale, disabled, busy, setBusy, onChecked, onError }: {
  reviews: CreditRefundReview[];
  estimateId: number;
  locale: CompanyLocale;
  disabled: boolean;
  busy: boolean;
  setBusy: (value: boolean) => void;
  onChecked: (result: CreditSummary) => void;
  onError: (stale: boolean) => void;
}) {
  const es = locale === "es";
  const receipt = es ? "Recibo" : "Receipt";
  const date = es ? formatDateEs : formatDateEn;
  const [checked, setChecked] = useState<Checked | null>(null);
  const [open, setOpen] = useState(false);
  const submitting = useRef(false);
  const token = checked?.verification;

  async function submit(review: CreditRefundReview, decision?: CreditReviewDecision) {
    if (disabled || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    if (!decision) setChecked(null);
    try {
      const { summary, outcome, verification } = await reviewCreditRefund(estimateId, review.id, decision);
      if (!summary?.project || !Object.hasOwn(messages, outcome)) {
        setChecked(null);
        onError(false);
        return;
      }
      // A verification is single-use in this view and only applies to this exact reservation.
      const eligible = !decision && outcome === "NOT_FOUND" && verification?.trim() &&
        summary.project.reviews?.some(item => item.id === review.id && item.receiptId === review.receiptId &&
          item.amount === review.amount && item.fromCredit === review.fromCredit && item.createdAt === review.createdAt);
      setChecked(eligible ? { review, outcome, verification }
        : { review, outcome: outcome === "NOT_FOUND" ? "CONFLICT" : outcome });
      onChecked(summary);
    } catch (err) {
      setChecked(null);
      onError(isApiError(err) && err.status === 409);
    } finally {
      setOpen(false);
      setBusy(false);
      submitting.current = false;
    }
  }

  return <>
    {checked && !token && <p role="status" className="text-slate-700">
      {receipt} #{checked.review.receiptId} · {messages[checked.outcome][locale]}
    </p>}
    {reviews.length > 0 && <ul className="divide-y divide-amber-200 rounded-lg border border-amber-200 bg-amber-50 px-3">
      {reviews.map(review => <li key={review.id} className="space-y-2 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-medium">{receipt} #{review.receiptId} · {formatMoney(review.amount)} · {es ? "En revisión" : "Under review"}</p>
            <p className="text-xs text-slate-600">
              {review.fromCredit ? (es ? "Crédito sin usar" : "Unused credit") : (es ? "Saldo a favor del proyecto" : "Project overpayment")} · {date(review.createdAt)}
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" disabled={busy || disabled} onClick={() => submit(review)}>
            {es ? "Consultar Stripe" : "Check with Stripe"}
          </Button>
        </div>
        {checked?.review.id === review.id && token && <>
          <p role="status" className="text-amber-900">{messages.NOT_FOUND[locale]}</p>
          <Button type="button" size="sm" disabled={busy || disabled} onClick={() => setOpen(true)}>
            {es ? "Resolver revisión" : "Resolve review"}
          </Button>
        </>}
      </li>)}
    </ul>}
    {open && checked && token && <ReleaseDialog locale={locale} review={checked.review}
      saving={busy} disabled={disabled} onClose={() => setOpen(false)}
      onRelease={reason => submit(checked.review, { verification: token, reason, confirmed: true })} />}
  </>;
}

function ReleaseDialog({ locale, review, saving, disabled, onClose, onRelease }: {
  locale: CompanyLocale;
  review: CreditRefundReview;
  saving: boolean;
  disabled: boolean;
  onClose: () => void;
  onRelease: (reason: string) => void;
}) {
  const es = locale === "es";
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const amount = formatMoney(review.amount);
  return <Dialog open onOpenChange={open => { if (!open && !saving) onClose(); }}>
    <DialogContent lang={locale} closeLabel={es ? "Cerrar" : "Close"} showCloseButton={!saving}
      className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>{es ? "Resolver revisión" : "Resolve review"} · {es ? "Recibo" : "Receipt"} #{review.receiptId}</DialogTitle>
        <DialogDescription>
          {es ? "Se volverá a consultar Stripe. Si se libera la reserva, " : "Stripe will be checked again. If the reservation is released, "}
          {review.fromCredit
            ? (es ? `los ${amount} volverán al crédito disponible de la cuenta pagadora.` : `${amount} will be restored to the paying account's available credit.`)
            : (es ? `los ${amount} volverán al saldo a favor del proyecto.` : `${amount} will be available again as a project overpayment.`)}
          {" "}{es ? "No se enviará ningún reembolso." : "No refund will be sent."}
        </DialogDescription>
      </DialogHeader>
      <fieldset className="space-y-3 text-sm" disabled={saving || disabled}>
        <label className="block space-y-1">
          <span className="font-medium">{es ? "Motivo (3 a 120 caracteres)" : "Reason (3–120 characters)"}</span>
          <textarea className="w-full rounded-md border p-2" rows={2} required minLength={3} maxLength={120}
            value={reason} onChange={event => setReason(event.target.value)} />
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
          {es ? "Verifiqué en el panel de Stripe o con su equipo de soporte que este reembolso no se realizó ni está pendiente."
            : "I verified in the Stripe Dashboard or with Stripe support that this refund was never issued and is not pending."}
        </label>
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>{es ? "Cancelar" : "Cancel"}</Button>
        <Button type="button" className="h-auto whitespace-normal" disabled={saving || disabled || !confirmed || reason.trim().length < 3}
          onClick={() => onRelease(reason.trim())}>
          {saving ? (es ? "Consultando…" : "Checking…") : (es ? "Liberar reserva" : "Release reservation")}
        </Button>
      </div>
    </DialogContent>
  </Dialog>;
}
