"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { BalanceFilters, UserBalanceDetail } from "@/app/api/user-balances.api";
import {
  AccountExpenseTable, DataTable, dateTime, EarningsHistory, Pagination, PayoutTable, Section,
} from "@/components/company-profits/statement";
import { CreditEntries } from "@/components/payments/account-credit";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { referralMoney as money, referralStatus } from "@/lib/referrals";
import { AdminReport, balanceHref, RefreshBalances, roleLabels, Summary } from "./balance-common";

const statuses: Record<string, string> = {
  REQUESTED: "Solicitado", PROCESSING: "En proceso", PAID: "Pagado", CANCELED: "Cancelado",
  REJECTED: "Rechazado", FAILED: "No enviado", AVAILABLE: "Disponible", PENDING: "Pendiente",
  PENDING_PAYMENT: "Pendiente del pago de materiales", REVERSED: "Revertida", PENDING_REVIEW: "En revisión",
};

export function BalanceDetail({ adminId, data, filters }: {
  adminId: number; data: UserBalanceDetail; filters: BalanceFilters;
}) {
  const { locale } = usePortalLanguage();
  const es = locale === "es";
  const { user, credit, referrals, earnings, referralHistory, earningsHistory } = data;
  const status = (value: string) => es ? (statuses[value] ?? "En revisión") : referralStatus(value);
  const excluded = [
    { amount: credit?.reserved, label: es ? "Crédito reservado para un pago o reembolso" : "Credit reserved for a payment or refund" },
    { amount: referrals?.pending, label: es ? "Referidos pendientes de liberación" : "Referral rewards pending release" },
    { amount: referrals?.adjustmentDebt, label: es ? "Ajuste a descontar de futuros referidos" : "Adjustment to future referral rewards" },
    { amount: earnings?.carryforward, label: es ? "Importe a descontar de ganancias futuras" : "Deduction from future earnings" },
  ].filter(row => Number(row.amount) > 0);
  const hasHistory = data.creditEntries.length || referralHistory?.rewards.length || referralHistory?.payouts.length ||
    earningsHistory?.entries.length || earningsHistory?.expenses?.length || earningsHistory?.payouts.length;
  const empty = es ? "No hay movimientos en esta página." : "No activity on this page.";

  return <AdminReport adminId={adminId}>
    <Link href={balanceHref(filters)} prefetch={false} className="inline-flex items-center gap-2 text-sm font-medium text-blue-800 hover:underline">
      <ArrowLeft aria-hidden="true" className="size-4" />{es ? "Saldos de usuarios" : "User Balances"}
    </Link>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 [overflow-wrap:anywhere]">
        <h1 className="text-3xl font-bold tracking-tight">{user.firstName} {user.lastName}</h1>
        <p className="mt-1 text-sm text-slate-600">
          @{user.username} · {roleLabels(es)[user.role]}{user.companyName && " · " + user.companyName}
          {!user.isActive && <span className="ml-2 font-medium text-amber-800">{es ? "Inactivo" : "Inactive"}</span>}
        </p>
      </div>
      <RefreshBalances es={es} />
    </header>
    <Summary amounts={data.amounts} es={es} />
    {referrals && Number(referrals.reserved) > 0 && <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-xl border bg-white p-4 text-sm tabular-nums">
      <p>{es ? "Referidos disponibles" : "Available referral rewards"} <strong>{money(referrals.available)}</strong></p>
      <p>{es ? "Retiros en proceso incluidos en el saldo" : "Withdrawals in progress included in balance"} <strong>{money(referrals.reserved)}</strong></p>
    </div>}
    {excluded.length > 0 && <Section title={es ? "Fuera del saldo total" : "Excluded from total balance"}>
      <dl className="space-y-2 text-sm">{excluded.map(row => <div key={row.label} className="flex flex-wrap justify-between gap-x-4">
        <dt>{row.label}</dt><dd className="font-medium tabular-nums">{money(row.amount!)}</dd>
      </div>)}</dl>
    </Section>}
    {credit && !referrals && <p className="text-sm text-slate-600">
      {es ? "El saldo de referidos no está disponible para esta cuenta." : "Referral balance is unavailable for this account."}
    </p>}
    {!hasHistory && <p className="rounded-xl border border-dashed p-5 text-sm text-slate-600">
      {!credit && !referrals && !earnings
        ? (es ? "Esta cuenta no tiene un saldo personal." : "This account has no personal balance.")
        : data.page > 1 ? empty : (es ? "Esta cuenta aún no tiene movimientos." : "This account has no activity yet.")}
    </p>}
    {data.creditEntries.length > 0 && <Section title={es ? "Historial de crédito" : "Credit history"}>
      <CreditEntries entries={data.creditEntries} locale={locale} />
    </Section>}
    <div className="space-y-5 empty:hidden
      max-md:[&_table]:block max-md:[&_thead]:sr-only max-md:[&_tbody]:block max-md:[&_tr]:block max-md:[&_tr]:py-2
      max-md:[&_td]:flex max-md:[&_td]:justify-between max-md:[&_td]:gap-3 max-md:[&_td]:whitespace-normal
      max-md:[&_td]:px-0 max-md:[&_td]:py-1 max-md:[&_td]:text-right max-md:[&_td]:[overflow-wrap:anywhere]
      max-md:[&_td]:before:content-[attr(data-label)] max-md:[&_td]:before:text-left max-md:[&_td]:before:text-slate-600">
    {referralHistory && referralHistory.rewards.length > 0 && <Section title={es ? "Recompensas por referidos" : "Referral rewards"}>
      <DataTable headings={es ? ["Fecha (ET)", "Orden", "Estado", "Ganado", "Liberado"] : ["Date (ET)", "Order", "Status", "Earned", "Released"]}
        empty={empty} rows={referralHistory.rewards.map(r => ({ key: r.id, cells: [
          dateTime(r.createdAt, locale), r.orderNumber, status(r.reason), money(r.amount), money(r.available),
        ] }))} />
    </Section>}
    {referralHistory && referralHistory.payouts.length > 0 && <Section title={es ? "Retiros de referidos" : "Referral withdrawals"}>
      <DataTable headings={es ? ["Solicitud (ET)", "Estado", "Importe"] : ["Requested (ET)", "Status", "Amount"]}
        empty={empty} rows={referralHistory.payouts.map(p => ({ key: p.id, cells: [
          dateTime(p.requestedAt, locale), status(p.status), money(p.amount),
        ] }))} />
    </Section>}
    {earningsHistory && <>
      {earningsHistory.entries.length > 0 && <EarningsHistory data={earningsHistory} locale={locale} />}
      {!!earningsHistory.expenses?.length && <AccountExpenseTable rows={earningsHistory.expenses} locale={locale} />}
      {earningsHistory.payouts.length > 0 && <PayoutTable rows={earningsHistory.payouts} locale={locale} />}
    </>}
    </div>
    <Pagination page={data.page} hasMore={data.hasMore} locale={locale} pageLink={page => balanceHref(filters, user.id, page)} />
  </AdminReport>;
}
