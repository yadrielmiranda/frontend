"use client";

import Link from "next/link";
import { useRef, type ReactNode } from "react";
import type { AccountExpense, PersonalStatement, ProfitAccount, ProfitBalance } from "@/app/api/company-profits.api";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export type Locale = "en" | "es";
export function accountName(a: ProfitAccount, locale: Locale) {
  const names = { IMPACT_PLUS: "Impact Plus", YADRIEL: "Yadriel", ANTHONY: "Anthony", DEALER: locale === "es" ? "Dealer interno" : "Internal dealer" };
  return names[a.beneficiary] + (a.userId == null ? "" : " · #" + a.userId);
}
export const dollars = (amount: string, locale: Locale) =>
  Number(amount).toLocaleString(locale === "es" ? "es-US" : "en-US", { style: "currency", currency: "USD" });
export function EarningsSummary({ rows, locale, admin = false }: { rows: ProfitBalance[]; locale: Locale; admin?: boolean }) {
  const es = locale === "es";
  const cents = (amount: string) => Math.round(Number(amount) * 100);
  const total = rows.reduce((t, row) => ({
    earned: t.earned + cents(row.earned),
    expenses: t.expenses + cents(row.expenses ?? "0"),
    payable: t.payable + Math.max(0, cents(row.balance)),
    paid: t.paid + cents(row.paid),
    carryforward: t.carryforward + (row.carryforward == null ? Math.max(0, -cents(row.balance)) : cents(row.carryforward)),
  }), { earned: 0, expenses: 0, payable: 0, paid: 0, carryforward: 0 });
  const cards = [
    { label: es ? "Ganado" : "Earned", cents: total.earned, style: "border-t-emerald-500 bg-emerald-50/60", amount: "text-emerald-900" },
    { label: es ? "Gastos" : "Expenses", cents: total.expenses, style: "border-t-violet-400 bg-violet-50/60", amount: "text-violet-900" },
    { label: admin ? (es ? "Pagado" : "Paid") : (es ? "Pagado a ti" : "Paid to you"), cents: total.paid, style: "border-t-blue-500 bg-blue-50/60", amount: "text-blue-900" },
    { label: admin ? (es ? "Por pagar" : "To pay") : (es ? "Por recibir" : "To receive"), cents: total.payable, style: "border-t-amber-400 bg-amber-50/60", amount: "text-amber-900" },
  ];
  return <div className="space-y-3"><dl aria-label={es ? "Resumen de ganancias" : "Earnings summary"} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
    {cards.map(card => <div key={card.label} className={`rounded-2xl border border-t-4 p-5 shadow-sm sm:p-6 ${card.style}`}>
      <dt className="text-sm font-medium text-slate-700">{card.label}</dt>
      <dd className={`mt-2 text-2xl font-semibold tabular-nums sm:text-3xl ${card.amount}`}>{dollars((card.cents / 100).toFixed(2), locale)}</dd>
    </div>)}
  </dl>
    {total.carryforward > 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <strong>{es ? "Arrastre pendiente" : "Carryforward"} · {dollars((total.carryforward / 100).toFixed(2), locale)}</strong>
      {" · "}{es ? "Se descontará de las próximas ganancias de las cuentas afectadas." : "Future earnings on the affected accounts will cover this amount."}
    </p>}
  </div>;
}

export function StatementDetails({ title, children, initiallyOpen = false }: { title: string; children: ReactNode; initiallyOpen?: boolean }) {
  const startOpen = useRef(initiallyOpen);
  return <details open={startOpen.current} className="group rounded-xl border bg-white shadow-sm">
    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-5 py-4 font-semibold marker:content-none focus-visible:outline-2 focus-visible:outline-blue-600 [&::-webkit-details-marker]:hidden">
      {title}<span aria-hidden="true" className="text-slate-500 transition-transform group-open:rotate-180">⌄</span>
    </summary>
    <div className="space-y-4 px-3 pb-3 sm:px-4 sm:pb-4">{children}</div>
  </details>;
}

export const dateTime = (value: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", {
    dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York",
  }).format(new Date(value));

const vocabulary: Record<string, [string, string]> = {
  SETTLED: ["Reconciled", "Conciliado"], PROVISIONAL: ["Provisional", "Provisional"],
  RECOGNITION: ["Earnings", "Ganancia reconocida"], REVIEW: ["Review", "Revisión"],
  REFUND: ["Refund", "Reembolso"], ADJUSTMENT: ["Adjustment", "Ajuste"],
  RECEIPT_IDENTITY: ["Charge identity needs verification", "Falta verificar la identidad del cobro"],
  RECEIPT_TIME_CONFLICT: ["Conflicting effective charge times", "Las fechas efectivas del cobro no coinciden"],
  RECEIPT_REVIEW: ["Verify receipt allocation", "Verificar los conceptos del recibo"],
  PROCESSING_PENDING: ["Awaiting processing cost", "Falta el costo de procesamiento"],
  PROCESSING_REVIEW: ["Verify processing cost", "Verificar el costo de procesamiento"],
  REFUND_PENDING: ["Awaiting refund confirmation", "Reembolso pendiente de confirmación"],
  INSTALLATION_REVIEW: ["Verify installation allocation", "Verificar el desglose de instalación"],
  ORDER_PENDING: ["Awaiting order approval", "Orden pendiente de aprobación"],
  MATERIAL_REVIEW: ["Verify material allocation", "Verificar el reparto de material"],
  MATERIAL_ROUNDING_REVIEW: ["Verify the original material split before this adjustment", "Verificar el reparto original de material antes de este ajuste"],
  DEALER_SERVICES_REVIEW: ["Verify dealer service charges", "Verificar los adicionales de servicios del dealer"],
  REAL_COST_PENDING: ["Awaiting actual factory cost", "Falta el costo real de fábrica"],
  pending: ["Pending", "Pendiente"], succeeded: ["Completed", "Completado"],
  failed: ["Failed", "Fallido"], canceled: ["Canceled", "Cancelado"], requires_action: ["Action required", "Requiere intervención"],
};
export function term(value: string, locale: Locale) {
  return value.split(",").map(key => vocabulary[key]?.[locale === "es" ? 1 : 0] ?? key).join(" · ");
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-3 rounded-xl border bg-white p-4 shadow-sm sm:p-6">
    <h2 className="text-lg font-semibold">{title}</h2>{children}
  </section>;
}
export function DataTable({ headings, rows, empty }: {
  headings: string[]; rows: { key: string | number; cells: ReactNode[] }[]; empty: string;
}) {
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return <Table><TableHeader><TableRow>{headings.map(h => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
    <TableBody>{rows.map(row => <TableRow key={row.key}>
      {row.cells.map((cell, i) => <TableCell key={headings[i]} className="align-top tabular-nums">{cell}</TableCell>)}
    </TableRow>)}</TableBody></Table>;
}
export function BalanceTable({ rows, locale, accountLink }: { rows: ProfitBalance[]; locale: Locale; accountLink?: (account: ProfitAccount) => string }) {
  const es = locale === "es";
  return <Section title={es ? "Saldos por cuenta" : "Account balances"}>
    <DataTable headings={es ? ["Cuenta", "Ganado", "Gastos", "Pagado", "Saldo pagable", "Arrastre"] : ["Account", "Earned", "Expenses", "Paid", "Payable balance", "Carryforward"]}
      empty={es ? "Aún no hay ganancias registradas." : "No earnings recorded yet."}
      rows={rows.map(a => ({ key: a.beneficiary + a.userId, cells: [accountLink
        ? <Link key="account" prefetch={false} href={accountLink(a)} className="font-medium text-blue-700 underline underline-offset-4">{accountName(a, locale)}</Link>
        : accountName(a, locale),
        dollars(a.earned, locale), dollars(a.expenses ?? "0", locale), dollars(a.paid, locale),
        <strong key="balance">{dollars(Number(a.balance) < 0 ? "0" : a.balance, locale)}</strong>,
        dollars(a.carryforward ?? (Number(a.balance) < 0 ? a.balance.slice(1) : "0"), locale)] }))} />
  </Section>;
}
export function expenseDate(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", { dateStyle: "medium", timeZone: "UTC" })
    .format(new Date(value.slice(0, 10) + "T00:00:00Z"));
}
export function AccountExpenseTable({ rows, locale }: { rows: AccountExpense[]; locale: Locale }) {
  const es = locale === "es";
  return <Section title={es ? "Historial de gastos" : "Expense history"}>
    <DataTable headings={es ? ["Gasto", "Fecha", "Concepto", "Cuenta", "Descuento"] : ["Expense", "Date", "Description", "Account", "Deduction"]}
      empty={es ? "No hay gastos en esta página." : "No expenses on this page."}
      rows={rows.map(e => ({ key: e.id + "/" + e.beneficiary, cells: ["#" + e.id, expenseDate(e.date, locale),
        e.concept, accountName(e, locale), dollars(e.amount, locale)] }))} />
  </Section>;
}
export function PayoutTable({ rows, locale, admin = false }: { rows: PersonalStatement["payouts"]; locale: Locale; admin?: boolean }) {
  const es = locale === "es";
  const headings = es ? ["Fecha (ET)", "Cuenta", "Importe", "Referencia"] : ["Date (ET)", "Account", "Amount", "Reference"];
  if (admin) headings.push(es ? "Registrado por" : "Recorded by");
  return <Section title={es ? "Pagos manuales registrados" : "Recorded manual payments"}>
    <DataTable headings={headings} empty={es ? "No hay pagos en esta página." : "No payments on this page."}
      rows={rows.map(p => ({ key: p.id, cells: [dateTime(p.createdAt, locale), accountName(p, locale),
        dollars(p.amount, locale), p.reference, ...(admin ? ["#" + p.recordedById] : [])] }))} />
  </Section>;
}
export function Pagination({ page, hasMore, locale, pageLink = page => "?page=" + page }: {
  page: number; hasMore: boolean; locale: Locale; pageLink?: (page: number) => string;
}) {
  if (page === 1 && !hasMore) return null;
  const es = locale === "es";
  return <nav className="flex items-center justify-end gap-3" aria-label={es ? "Paginación" : "Pagination"}>
    {page > 1 && <Button asChild variant="outline"><Link href={pageLink(page - 1)}>{es ? "Anterior" : "Previous"}</Link></Button>}
    <span>{es ? "Página" : "Page"} {page}</span>
    {hasMore && <Button asChild variant="outline"><Link href={pageLink(page + 1)}>{es ? "Siguiente" : "Next"}</Link></Button>}
  </nav>;
}
export function MyEarnings({ data, page }: { data: PersonalStatement; page: number }) {
  const { locale } = usePortalLanguage();
  const es = locale === "es";
  return <main lang={locale} className="mx-auto max-w-5xl space-y-5 px-4 py-8">
    <h1 className="text-3xl font-bold">{es ? "Mis ganancias" : "My earnings"}</h1>
    {data.schemaPending ? <p>{es ? "El registro de ganancias aún no está disponible." : "Earnings statements are not available yet."}</p> : <>
    <EarningsSummary rows={data.balances} locale={locale} />
    {!data.entries.length && !data.payouts.length && !data.expenses?.length && <p className="rounded-xl border border-dashed px-5 py-4 text-sm text-muted-foreground">
      {es ? "Tus ganancias aparecerán aquí cuando se registre un cobro elegible." : "Your earnings will appear here when an eligible charge is recorded."}
    </p>}
    <StatementDetails title={es ? "Mis movimientos" : "My activity"}>
    {data.balances.length > 1 && <BalanceTable rows={data.balances} locale={locale} />}
    <Section title={es ? "Historial de ganancias" : "Earnings history"}>
      {data.entries.some(e => e.status === "PROVISIONAL") && <p className="text-sm text-muted-foreground">
        {es ? "Los movimientos provisionales muestran solo el importe conciliado hasta esa fecha." :
          "Provisional entries show the amount reconciled as of that date."}</p>}
      <DataTable headings={es ? ["Registrado (ET)", "Cobrado (ET)", "Orden / estimado", "Cuenta", "Movimiento", "Estado", "Importe"] :
        ["Recorded (ET)", "Collected (ET)", "Order / estimate", "Account", "Entry", "Status", "Amount"]}
        empty={es ? "No hay movimientos en esta página." : "No entries on this page."}
        rows={data.entries.map(e => ({ key: e.id + e.beneficiary, cells: [dateTime(e.createdAt, locale),
          dateTime(e.effectiveAt, locale), e.orderNumber || e.estimateNumber || "#" + e.estimateId, accountName(e, locale),
          term(e.kind, locale), e.servicesUnderReview ? term("DEALER_SERVICES_REVIEW", locale) : term(e.status, locale), dollars(e.amount, locale)] }))} />
    </Section>
    {data.expensesAvailable && <AccountExpenseTable rows={data.expenses ?? []} locale={locale} />}
    <PayoutTable rows={data.payouts} locale={locale} />
    <Pagination page={page} hasMore={data.hasMore} locale={locale} />
    </StatementDetails>
    </>}
  </main>;
}
