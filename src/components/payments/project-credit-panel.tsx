"use client";

import { useEffect, useState } from "react";
import { getCreditSummary, type CreditSummary, type ProjectCredit } from "@/app/api/project-credit";
import type { CompanyLocale } from "@/components/company/company-content";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/formatters";
import { CreditHistory } from "./account-credit";
import { CreditDecision, type CreditAction } from "./credit-decision";
import { CreditRefundReviews } from "./credit-refund-reviews";

const refundLabels: Record<ProjectCredit["results"][number]["status"], Record<CompanyLocale, string>> = {
  RESERVED: { en: "Reserved for refund", es: "Reservado para reembolso" },
  PENDING: { en: "Refund pending", es: "Reembolso pendiente" },
  SUCCEEDED: { en: "Refunded", es: "Reembolsado" },
  FAILED: { en: "Refund failed", es: "Falló el reembolso" },
  REVIEW: { en: "Under review", es: "En revisión" },
  RELEASED: { en: "Refund reservation released", es: "Reserva de reembolso liberada" },
};

export function ProjectCreditPanel({ estimateId, locale, disabled, onChanged }: {
  estimateId: number;
  locale: CompanyLocale;
  disabled: boolean;
  onChanged: () => void;
}) {
  const es = locale === "es";
  const [data, setData] = useState<CreditSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<"stale" | "unknown" | "transfer" | "refund" | null>(null);
  const [revision, reload] = useState(0);
  const [action, setAction] = useState<CreditAction | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const hasProject = !!data?.project;

  useEffect(() => {
    if (hasProject && window.location.hash === "#refund-review") {
      document.getElementById("refund-review")?.scrollIntoView();
    }
  }, [hasProject]);

  useEffect(() => {
    let canceled = false;
    getCreditSummary(estimateId).then(result => { if (!canceled) setData(result); })
      .catch(() => { if (!canceled) setFailed(true); });
    return () => { canceled = true; };
  }, [estimateId, revision]);

  function refresh() {
    setData(null);
    setFailed(false);
    reload(n => n + 1);
    onChanged();
  }

  function failedAction(stale: boolean) {
    setNotice(stale ? "stale" : "unknown");
    setAction(null);
    refresh();
  }

  const project = data?.project;
  const account = data?.account;
  if (!project && !failed && !notice) return null;
  const reviews = project?.reviews ?? [];
  const results = project?.results.filter(item => item.status !== "REVIEW" || !reviews.length) ?? [];
  const blocked = disabled || reviewing || reviews.length > 0 || project?.review || Number(project?.pending) > 0;
  const overpaid = Number(project?.excess) > 0;
  const canRefund = overpaid && project?.sources.some(s => s.lotId == null && Number(s.available) > 0);
  const canRefundCredit = Number(account?.available) > 0 && project?.sources.some(s => s.lotId != null && Number(s.available) > 0);
  return <section id="refund-review" className="scroll-mt-28 space-y-3 rounded-xl border bg-white p-5 text-sm shadow-sm print:hidden">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-base font-semibold">{es ? "Reembolsos y crédito" : "Refunds and credit"}</h3>
      <Button size="sm" variant="outline" type="button" disabled={disabled || reviewing || (!failed && !data)}
        onClick={() => { setNotice(null); refresh(); }}>{es ? "Actualizar" : "Refresh"}</Button>
    </div>
    {failed && <p role="alert" className="text-red-700">
      {es ? "No se pudo consultar el saldo. Actualiza para volver a intentarlo." : "Could not load the balance. Refresh to try again."}
    </p>}
    {notice && <p role="status" className={notice === "unknown" || notice === "stale" ? "text-amber-800" : "text-slate-700"}>
      {notice === "stale" ? (es ? "El saldo cambió. Revisa los importes actualizados antes de continuar." : "The balance changed. Review the updated amounts before continuing.")
        : notice === "unknown" ? (es ? "No se pudo confirmar el resultado. Revisa el historial de pagos y el saldo antes de repetir la operación." : "Could not confirm the result. Check payment history and the balance before trying again.")
        : notice === "transfer" ? (es ? "Se guardó el saldo a favor en la cuenta pagadora." : "The overpayment was credited to the paying account.")
        : (es ? "Solicitud registrada. Verifica el estado de cada reembolso." : "Request recorded. Check the status of each refund.")}
    </p>}
    {project && <>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        {overpaid && <span>{es ? "Saldo a favor del proyecto" : "Project overpayment"} <strong>{formatMoney(project.excess)}</strong></span>}
        {Number(project.transferred) > 0 && <span>{es ? "Transferido a crédito" : "Transferred to account credit"} <strong>{formatMoney(project.transferred)}</strong></span>}
        {Number(project.pending) > 0 && <span className="text-amber-800">{es ? "Pendiente de reembolso" : "Pending refund"} <strong>{formatMoney(project.pending)}</strong></span>}
      </div>
      {project.review && !reviews.length && <p className="text-amber-800">
        {es ? "El saldo está en revisión. Consulta el historial de pagos antes de continuar." : "This balance is under review. Check payment history before continuing."}
      </p>}
      <CreditRefundReviews reviews={reviews} estimateId={estimateId} disabled={disabled} busy={reviewing} locale={locale}
        setBusy={setReviewing} onError={failedAction}
        onChecked={result => {
          setNotice(null);
          setData(result);
          onChanged();
        }} />
      {overpaid && !canRefund && !project.canTransfer && !blocked && <p className="text-amber-800">
        {es ? "No hay pagos de materiales disponibles para devolver o acreditar este saldo. Consulta el historial de pagos."
          : "There are no eligible material payments for this overpayment. Check payment history."}
      </p>}
      {results.length > 0 && <ul className="divide-y rounded-lg border px-3">
        {results.map((item, index) => <li key={`${item.receiptId}-${index}`} className="flex flex-wrap justify-between gap-2 py-2">
          <span>{es ? "Recibo" : "Receipt"} #{item.receiptId} · {formatMoney(item.amount)}</span>
          <strong className={item.status === "FAILED" ? "text-red-700" : "font-medium"}>{refundLabels[item.status][locale]}</strong>
        </li>)}
      </ul>}
      {account && <div className="space-y-2 border-t pt-3">
        {project.billingAccountName && <p className="font-medium">{es ? "Cuenta pagadora" : "Paying account"} · {project.billingAccountName}</p>}
        <CreditHistory account={account} locale={locale} />
      </div>}
      {(canRefund || canRefundCredit || (overpaid && project.canTransfer)) &&
        <div className="flex flex-wrap gap-2">
          {canRefund && <Button type="button" disabled={blocked} onClick={() => setAction("refund")}>
            {es ? "Reembolsar saldo a favor" : "Refund overpayment"}
          </Button>}
          {overpaid && project.canTransfer && <Button variant="outline" type="button" disabled={blocked} onClick={() => setAction("transfer")}>
            {es ? "Guardar como crédito" : "Save as account credit"}
          </Button>}
          {canRefundCredit && <Button variant="outline" type="button" disabled={blocked} onClick={() => setAction("refund-credit")}>
            {es ? "Reembolsar crédito sin usar" : "Refund unused credit"}
          </Button>}
        </div>}
      {action && <CreditDecision action={action} estimateId={estimateId} project={project} account={account ?? null}
        locale={locale} onClose={() => setAction(null)}
        onSaved={result => {
          setNotice(action === "transfer" ? "transfer" : "refund");
          setAction(null);
          setData(result);
          onChanged();
        }}
        onError={failedAction} />}
    </>}
  </section>;
}
