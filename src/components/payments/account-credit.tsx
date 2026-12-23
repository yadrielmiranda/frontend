"use client";

import { useEffect, useState } from "react";
import type { MyBalance } from "@/app/api/my-balance.api";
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
  REFUND_RELEASED: { en: "Refund reservation released", es: "Reserva de reembolso liberada" },
  REVIEW: { en: "Under review", es: "En revisión" },
};

export function CreditEntries({ entries, locale }: {
  entries: CreditEntry[];
  locale: CompanyLocale;
}) {
  const es = locale === "es";
  const date = es ? formatDateEs : formatDateEn;
  return <ul className="mt-2 max-h-80 divide-y overflow-y-auto rounded-lg border px-3">
    {entries.map(entry => <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
      <div>
        <p className="font-medium">{entryLabels[entry.kind][locale]}</p>
        <p className="text-xs text-muted-foreground">
          {date(entry.createdAt)} · {es ? "Cotización" : "Estimate"} #{entry.estimateNumber}
          {entry.orderNumber && ` · ${es ? "Orden" : "Order"} #${entry.orderNumber}`}
        </p>
      </div>
      <span className="font-medium tabular-nums">{formatMoney(entry.amount)}</span>
    </li>)}
  </ul>;
}

export function CreditHistory({ account, locale }: {
  account: NonNullable<CreditSummary["account"]>;
  locale: CompanyLocale;
}) {
  const es = locale === "es";
  return <div className="space-y-3 text-sm">
    <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
      <span>{es ? "Crédito disponible" : "Available account credit"} <strong className="text-emerald-800">{formatMoney(account.available)}</strong></span>
      {Number(account.reserved) > 0 &&
        <span>{es ? "Reservado" : "Reserved"} <strong>{formatMoney(account.reserved)}</strong></span>}
    </div>
    {account.entries.length > 0 && <details>
      <summary className="cursor-pointer font-medium text-slate-700">{es ? "Historial de crédito" : "Credit history"}</summary>
      <CreditEntries entries={account.entries} locale={locale} />
    </details>}
  </div>;
}

type CreditBalance = NonNullable<Extract<MyBalance, { visible: true }>["credit"]>;

export function AccountCredit({ credit }: { credit: CreditBalance }) {
  const { locale } = usePortalLanguage();
  const es = locale === "es";
  const [history, setHistory] = useState<{ credit: CreditBalance; entries: CreditEntry[] | null }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (window.location.hash === "#account-credit") document.getElementById("account-credit")?.scrollIntoView();
  }, []);

  useEffect(() => {
    let canceled = false;
    getCreditSummary().then(data => {
      if (!canceled) setHistory({ credit, entries: data.account?.entries ?? null });
    }).catch(() => { if (!canceled) setHistory({ credit, entries: null }); });
    return () => { canceled = true; };
  }, [credit, attempt]);

  // Keep the history tied to the same private summary, including on account changes.
  const entries = history?.credit === credit ? history.entries : undefined;
  return <section id="account-credit" className="scroll-mt-28 space-y-3 rounded-2xl border bg-white p-4 text-sm shadow-sm sm:p-6 print:hidden">
    <h2 className="text-lg font-semibold">{es ? "Historial de crédito" : "Credit history"}</h2>
    {entries === undefined ? <p role="status">{es ? "Cargando movimientos…" : "Loading activity…"}</p>
      : entries === null ? <div role="alert" className="flex flex-wrap items-center gap-2">
        {es ? "No se pudo cargar el historial." : "Could not load credit history."}
        <Button type="button" size="sm" variant="outline" onClick={() => { setHistory(undefined); retry(n => n + 1); }}>
          {es ? "Reintentar" : "Retry"}
        </Button>
      </div>
      : entries.length ? <CreditEntries entries={entries} locale={locale} />
      : <p>{es ? "Aún no hay movimientos de crédito." : "No credit activity yet."}</p>}
  </section>;
}
