"use client";

import { useEffect, useState } from "react";
import { getCreditSummary, type CreditEntry, type CreditSummary } from "@/app/api/project-credit";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { formatDateEn, formatDateEs, formatMoney } from "@/lib/formatters";
import { Button } from "@/components/ui/button";
import type { CompanyLocale } from "@/components/company/company-content";

const entryLabels: Record<CreditEntry["kind"], Record<CompanyLocale, string>> = {
  TRANSFER: { en: "Credit added", es: "Crédito recibido" },
  APPLIED: { en: "Credit used", es: "Crédito utilizado" },
  RESERVED: { en: "Credit reserved", es: "Crédito reservado" },
  RELEASED: { en: "Reservation released", es: "Reserva liberada" },
  REFUND: { en: "Credit refunded", es: "Crédito reembolsado" },
  REFUND_PENDING: { en: "Refund pending", es: "Reembolso pendiente" },
  REFUND_FAILED: { en: "Refund failed", es: "Falló el reembolso" },
  REVIEW: { en: "Under review", es: "En revisión" },
};

export function CreditHistory({ account, locale }: {
  account: NonNullable<CreditSummary["account"]>;
  locale: CompanyLocale;
}) {
  const es = locale === "es";
  const date = es ? formatDateEs : formatDateEn;
  return <div className="space-y-3 text-sm">
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
      <span>{es ? "Crédito disponible" : "Available account credit"} <strong className="text-emerald-800">{formatMoney(account.available)}</strong></span>
      {Number(account.reserved) > 0 &&
        <span>{es ? "Reservado" : "Reserved"} <strong>{formatMoney(account.reserved)}</strong></span>}
    </div>
    {account.entries.length > 0 && <details>
      <summary className="cursor-pointer font-medium text-slate-700">{es ? "Historial de crédito" : "Credit history"}</summary>
      <ul className="mt-2 max-h-80 divide-y overflow-y-auto rounded-lg border px-3">
        {account.entries.map(entry => <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <div>
            <p className="font-medium">{entryLabels[entry.kind][locale]}</p>
            <p className="text-xs text-muted-foreground">
              {date(entry.createdAt)} · {es ? "Cotización" : "Estimate"} #{entry.estimateNumber}
              {entry.orderNumber && ` · ${es ? "Orden" : "Order"} #${entry.orderNumber}`}
            </p>
          </div>
          <span className="font-medium tabular-nums">{formatMoney(entry.amount)}</span>
        </li>)}
      </ul>
    </details>}
  </div>;
}

export function AccountCredit() {
  const { locale } = usePortalLanguage();
  const es = locale === "es";
  const [account, setAccount] = useState<CreditSummary["account"]>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let canceled = false;
    setFailed(false);
    getCreditSummary().then(data => { if (!canceled) setAccount(data.account); })
      .catch(() => { if (!canceled) setFailed(true); });
    return () => { canceled = true; };
  }, [attempt]);
  if (!failed && (!account || (!account.entries.length && !Number(account.available) && !Number(account.reserved)))) return null;
  return <section lang={locale} className="space-y-3 rounded-3xl border bg-white p-6 shadow-sm print:hidden">
    <h2 className="text-xl font-semibold">{es ? "Crédito de la cuenta" : "Account credit"}</h2>
    {account && <CreditHistory account={account} locale={locale} />}
    {failed && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
      {es ? "No se pudo consultar el crédito." : "Could not load account credit."}
      <Button type="button" size="sm" variant="outline" onClick={() => retry(n => n + 1)}>{es ? "Reintentar" : "Retry"}</Button>
    </div>}
  </section>;
}
