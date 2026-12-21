"use client";

import { useRef, useState } from "react";
import {
  refundCredit, transferProjectCredit,
  type CreditRefund, type CreditSummary, type ProjectCredit, type RefundSource,
} from "@/app/api/project-credit";
import { isApiError } from "@/app/api/_base";
import type { CompanyLocale } from "@/components/company/company-content";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { paymentMethodText } from "@/lib/estimate-payment-language";
import { formatDateEn, formatDateEs, formatMoney } from "@/lib/formatters";

export type CreditAction = "transfer" | "refund" | "refund-credit";

const sourceKey = (source: RefundSource) => `${source.receiptId}:${source.lotId ?? ""}`;

// Validate the entries against the server's limits. Project and receipt balances
// are always taken from the server and rechecked there before processing.
function refundSelection(sources: RefundSource[], inputs: Record<string, string>, limit: string) {
  const allocations: CreditRefund["allocations"] = [];
  const receipts = new Set<number>();
  let cents = 0;
  for (const source of sources) {
    const raw = inputs[sourceKey(source)]?.trim().replace(",", ".");
    if (!raw) continue;
    const amount = Number(raw);
    if (!/^\d+(\.\d{1,2})?$/.test(raw) || !(amount > 0 && amount <= Number(source.available))) {
      return { allocations: [], error: "amount" };
    }
    if (receipts.has(source.receiptId)) return { allocations: [], error: "duplicate" };
    if (allocations.length >= 100) return { allocations: [], error: "count" };
    receipts.add(source.receiptId);
    allocations.push({ receiptId: source.receiptId, amount, ...(source.lotId ? { lotId: source.lotId } : {}) });
    cents += Math.round(amount * 100);
  }
  if (cents > Math.round(Number(limit) * 100)) return { allocations: [], error: "limit" };
  return { allocations, total: cents / 100 };
}

export function CreditDecision({ action, estimateId, project, account, locale, onClose, onSaved, onError }: {
  action: CreditAction;
  estimateId: number;
  project: ProjectCredit;
  account: CreditSummary["account"];
  locale: CompanyLocale;
  onClose: () => void;
  onSaved: (result: CreditSummary) => void;
  onError: (stale: boolean) => void;
}) {
  const es = locale === "es";
  const date = es ? formatDateEs : formatDateEn;
  const transfer = action === "transfer";
  const fromCredit = action === "refund-credit";
  const limit = fromCredit ? account?.available ?? "0" : project.excess;
  const eligible = project.sources.filter(source => (source.lotId != null) === fromCredit && Number(source.available) > 0);
  const hasBoth = eligible.some(s => s.manual) && eligible.some(s => !s.manual);
  const [manual, setManual] = useState(!eligible.some(s => !s.manual));
  const sources = eligible.filter(s => s.manual === manual);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [reference, setReference] = useState("");
  const [returned, setReturned] = useState(false);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const { allocations, error, total } = refundSelection(sources, amounts, limit);
  const canSubmit = reason.trim() && (transfer ? project.canTransfer
    : allocations.length > 0 && (!manual || (returned && reference.trim())));
  const title = transfer ? (es ? "Guardar como crédito" : "Save as account credit")
    : fromCredit ? (es ? "Reembolsar crédito sin usar" : "Refund unused credit")
    : (es ? "Reembolsar saldo a favor" : "Refund overpayment");

  async function confirm() {
    if (!canSubmit || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    const decision = { reason: reason.trim(), version: project.version };
    let result: CreditSummary;
    try {
      result = transfer ? await transferProjectCredit(estimateId, decision)
        : await refundCredit(estimateId, {
          ...decision, allocations,
          ...(manual ? { manualReference: reference.trim(), fundsReturned: true } : {}),
        });
    } catch (err) {
      // The response may have been interrupted after funds moved. Never retry a POST here.
      onError(isApiError(err) && err.status === 409);
      return;
    }
    onSaved(result);
  }

  return <Dialog open onOpenChange={open => { if (!open && !submitting.current) onClose(); }}>
    <DialogContent lang={locale} closeLabel={es ? "Cerrar" : "Close"} showCloseButton={!saving}
      className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {transfer
            ? (es ? "La cuenta que pagó podrá usar este saldo en futuras órdenes." : "The paying account can use this credit on future orders.")
            : fromCredit
              ? (es ? "Se descontará el importe del crédito disponible de la cuenta." : "The refund will be deducted from the available account credit.")
              : (es ? "El precio aprobado del proyecto se mantiene." : "The approved project price stays the same.")}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-1 rounded-lg border bg-slate-50 p-3 text-sm">
        {project.billingAccountName && <div className="flex flex-wrap justify-between gap-2">
          <span>{es ? "Cuenta pagadora" : "Paying account"}</span><strong>{project.billingAccountName}</strong>
        </div>}
        <div className="flex flex-wrap justify-between gap-2">
          <span>{fromCredit ? (es ? "Crédito disponible" : "Available account credit") : (es ? "Saldo a favor del proyecto" : "Project overpayment")}</span>
          <strong>{formatMoney(limit)}</strong>
        </div>
      </div>
      <fieldset className="min-w-0 space-y-4 text-sm" disabled={saving}>
        {!transfer && <>
          {hasBoth && <div className="flex flex-wrap gap-2">
            {[false, true].map(option => <Button key={String(option)} type="button" size="sm" aria-pressed={manual === option}
              variant={manual === option ? "default" : "outline"}
              onClick={() => { setManual(option); setAmounts({}); setReference(""); setReturned(false); }}>
              {option ? (es ? "Pago manual" : "Manual payment") : "Stripe"}
            </Button>)}
          </div>}
          <p className="text-muted-foreground">
            {manual
              ? (es ? "Registra únicamente dinero que ya devolviste por fuera del sistema." : "Only record money you already returned outside the system.")
              : (es ? "Stripe devolverá cada importe al método de pago original. Cada reembolso se procesa por separado." : "Stripe will refund each amount to its original payment method. Each refund is processed separately.")}
          </p>
          <div className="divide-y rounded-lg border px-3">
            {sources.map((source, index) => <label key={sourceKey(source)} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span>
                <span className="block font-medium">
                  {es ? "Recibo" : "Receipt"} #{source.receiptId} · {source.installment == null
                    ? (es ? "Pago de materiales" : "Material payment")
                    : `${es ? "Cuota" : "Installment"} #${source.installment}`}
                  {fromCredit && ` · ${es ? "Crédito" : "Credit"} ${index + 1}`}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {date(source.paidAt)} · {paymentMethodText(locale, source.method)} · {formatMoney(source.paidAmount)}
                </span>
                <span className="mt-1 block text-xs font-medium">{es ? "Hasta" : "Up to"} {formatMoney(source.available)}</span>
              </span>
              <Input className="w-32 text-right tabular-nums" inputMode="decimal" placeholder="0.00" autoComplete="off"
                aria-label={`${fromCredit ? (es ? "Crédito " : "Credit ") + (index + 1) + " · " : ""}${es ? "Reembolso del pago" : "Refund for payment"} #${source.receiptId}`}
                value={amounts[sourceKey(source)] ?? ""}
                onChange={event => setAmounts({ ...amounts, [sourceKey(source)]: event.target.value })} />
            </label>)}
          </div>
          {error && <p role="alert" className="text-red-700">
            {error === "duplicate" ? (es ? "Selecciona un solo crédito por pago en cada reembolso." : "Select only one credit per payment in each refund.")
              : error === "count" ? (es ? "Selecciona hasta 100 pagos por operación." : "Select up to 100 payments at a time.")
              : error === "limit" ? (es ? "El importe total supera el saldo disponible." : "The total exceeds the available balance.")
              : (es ? "Ingresa un importe positivo dentro del límite de cada pago, con hasta dos decimales." : "Enter a positive amount within each payment limit, with up to two decimal places.")}
          </p>}
          {manual && <label className="block space-y-1">
            <span className="font-medium">{es ? "Referencia del reembolso" : "Refund reference"}</span>
            <Input value={reference} maxLength={500} onChange={event => setReference(event.target.value)} />
          </label>}
        </>}
        <label className="block space-y-1">
          <span className="font-medium">{es ? "Motivo" : "Reason"}</span>
          <textarea value={reason} maxLength={500} className="w-full rounded-md border p-2" rows={2}
            onChange={event => setReason(event.target.value)} />
        </label>
        {!transfer && manual && <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={returned} onChange={event => setReturned(event.target.checked)} />
          {es ? "Confirmo que ya devolví este dinero." : "I confirm that I already returned these funds."}
        </label>}
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>{es ? "Cancelar" : "Cancel"}</Button>
        <Button type="button" disabled={!canSubmit || saving} onClick={confirm} className="h-auto whitespace-normal">
          {saving ? (es ? "Procesando…" : "Processing…") : transfer
            ? (es ? `Acreditar ${formatMoney(limit)}` : `Credit ${formatMoney(limit)}`)
            : manual ? (es ? "Registrar reembolso" : "Record refund") : (es ? "Reembolsar con Stripe" : "Refund via Stripe")}
          {!saving && !transfer && !!total && ` ${formatMoney(total)}`}
        </Button>
      </div>
    </DialogContent>
  </Dialog>;
}
