"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { isApiError } from "@/app/api/_base";
import { recordProfitPayout, refreshProfitReview, type AdminStatement, type PayoutHistory, type ProfitAccount, type ProfitBalance, type ProfitEvidence, type ProfitPlanEditorData } from "@/app/api/company-profits.api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { newFactoryPaymentRequestId } from "@/lib/factory-payments";
import { accountName, AccountExpenseTable, BalanceTable, DataTable, dateTime, dollars, EarningsSummary, type Locale, Pagination, PayoutTable, Section, StatementDetails, term } from "./statement";
import { PlanPanel } from "./plan-panel";
import { AdminExpenseHistory, RecordExpense } from "./expenses";

function RecordPayment({ balances, locale }: { balances: ProfitBalance[]; locale: Locale }) {
  const router = useRouter();
  const es = locale === "es";
  const accounts = balances.filter(b => Number(b.balance) > 0);
  const [account, setAccount] = useState("");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<"recorded" | "balance" | "invalid" | "retry" | null>(null);
  const pending = useRef<{ signature: string; key: string } | null>(null);
  const sending = useRef(false);
  const selected = accounts.find(a => a.beneficiary + "/" + a.userId === account);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!selected || sending.current || !reference.trim()) return;
    const data = { beneficiary: selected.beneficiary, userId: selected.userId, amount, reference: reference.trim() };
    const signature = JSON.stringify(data);
    sending.current = true;
    setBusy(true);
    setResult(null);
    try {
      if (pending.current?.signature !== signature) pending.current = { signature, key: newFactoryPaymentRequestId() };
      await recordProfitPayout({ ...data, requestKey: pending.current.key });
      pending.current = null;
      setResult("recorded");
      setAmount("");
      setReference("");
      router.refresh();
    } catch (error) {
      if (isApiError(error) && error.status === 400) {
        setResult(error.message.includes("available balance") ? "balance" : "invalid");
        router.refresh();
      } else {
        setResult("retry");
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  const messages = es ? {
    recorded: "Pago registrado.", balance: "El importe supera el saldo disponible.", invalid: "Revisa los datos del pago.",
    retry: "No se pudo confirmar el registro. Reintenta con los mismos datos.",
  } : {
    recorded: "Payment recorded.", balance: "The amount exceeds the available balance.", invalid: "Check the payment details.",
    retry: "Could not confirm the entry. Retry with the same details.",
  };
  return <Section title={es ? "Registrar un pago manual" : "Record a manual payment"}>
    {accounts.length ? <form aria-label={es ? "Registrar un pago manual" : "Record a manual payment"} onSubmit={submit} className="space-y-4">
      <p className="text-sm text-muted-foreground">{es ? "Registra una transferencia o un pago ya realizado." : "Record a transfer or payment that has already been made."}</p>
      <fieldset disabled={busy} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1.35fr_.7fr_1.3fr_auto]">
        <label className="grid gap-1 text-sm font-medium">{es ? "Beneficiario" : "Beneficiary"}
          <select name="payoutAccount" required className="h-9 rounded-md border bg-white px-2" value={account} onChange={e => setAccount(e.target.value)}>
            <option value="">{es ? "Selecciona una cuenta" : "Select an account"}</option>
            {accounts.map(a => { const key = a.beneficiary + "/" + a.userId;
              return <option key={key} value={key}>{accountName(a, locale)} · {dollars(a.balance, locale)}</option>; })}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">{es ? "Importe (USD)" : "Amount (USD)"}
          <Input name="payoutAmount" type="number" required min="0.01" step="0.01" max={selected?.balance} value={amount} onChange={e => setAmount(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-medium">{es ? "Referencia del pago" : "Payment reference"}
          <Input name="payoutReference" required maxLength={150} value={reference} onChange={e => setReference(e.target.value)} />
        </label>
        <Button type="submit" disabled={!selected || !reference.trim() || busy}>{es ? "Registrar pago" : "Record payment"}</Button>
      </fieldset>
    </form> : <p className="text-sm text-muted-foreground">{es ? "Ninguna cuenta tiene saldo disponible para pagar." : "No account has an available balance to pay."}</p>}
    {result && <p role="status" className="text-sm font-medium">{messages[result]}</p>}
  </Section>;
}

function ReviewButton({ estimateId, locale }: { estimateId: number; locale: Locale }) {
  const router = useRouter();
  const [state, setState] = useState<"ready" | "busy" | "done" | "failed">("ready");
  const es = locale === "es";
  return <div className="mt-1">
    <button type="button" className="text-xs underline" disabled={state === "busy"} onClick={async () => {
      setState("busy");
      try {
        await refreshProfitReview(estimateId);
        setState("done");
        router.refresh();
      } catch { setState("failed"); }
    }}>{es ? "Volver a conciliar" : "Reconcile again"}</button>
    {state === "done" && <div role="status">{es ? "Conciliación revisada." : "Reconciliation checked."}</div>}
    {state === "failed" && <div role="status">{es ? "No se pudo revisar la conciliación." : "Could not check the reconciliation."}</div>}
  </div>;
}

function Evidence({ value, locale }: { value: ProfitEvidence | null; locale: Locale }) {
  if (!value) return null;
  const es = locale === "es";
  const fields: [string, string | undefined | null][] = [
    [es ? "Principal de material" : "Material principal", value.materialPrincipal],
    [es ? "Procesamiento neto del material" : "Net material processing", value.materialProcessingCost],
    [es ? "Costo real de fábrica de la orden" : "Actual factory cost for the order", value.factoryCost],
    [es ? "Ganancia prevista de material de la orden" : "Expected order material profit", value.expectedCompanyMaterial],
    [es ? "Proveedor de instalación" : "Installation provider", value.installationProvider?.netCollected],
    [es ? "Dealer de instalación" : "Installation dealer", value.installationDealer?.netCollected],
  ];
  const components = es ? ["Material", "Instalación", "Permiso", "Ciudad", "Otros"] : ["Material", "Installation", "Permit", "City", "Other"];
  return <details className="text-sm"><summary className="cursor-pointer underline">{es ? "Ver comprobantes" : "View evidence"}</summary>
    <div className="mt-2 space-y-1">
      <p>{es ? "Recibos" : "Receipts"} · {value.receiptIds?.map(id => "#" + id).join(", ") || "—"}</p>
      {["material", "installation", "permit", "city", "other"].map((key, index) => value.components?.[key] != null &&
        <p key={key}>{components[index]} · {dollars(value.components[key], locale)}</p>)}
      {fields.filter(([, amount]) => amount != null).map(([label, amount]) => <p key={label}>{label} · {dollars(amount!, locale)}</p>)}
      {value.refunds?.map(r => <p key={r.id}>{term("REFUND", locale)} {r.id} · {term(r.status, locale)}
        {r.requestedAmount != null && Number(r.requestedAmount) !== Number(r.amount) &&
          <> · {es ? "Solicitado" : "Requested"} {dollars(r.requestedAmount, locale)}</>}
        {" · "}{es ? "Devuelto" : "Refunded"} {dollars(r.amount, locale)}</p>)}
    </div>
  </details>;
}

const companyProfitsPath = "/settings/company-profits";
function payoutHistoryLink(account: ProfitAccount, page = 1) {
  const params = new URLSearchParams({ beneficiary: account.beneficiary });
  if (account.userId != null) params.set("userId", String(account.userId));
  if (page > 1) params.set("page", String(page));
  return companyProfitsPath + "?" + params.toString();
}

export function BeneficiaryPayments({ data, page }: { data: PayoutHistory; page: number }) {
  const { locale } = usePortalLanguage();
  const es = locale === "es";
  const fullName = [data.owner?.firstName, data.owner?.lastName].filter(Boolean).join(" ") || data.owner?.username;
  return <main lang={locale} className="mx-auto max-w-7xl space-y-5 px-4 py-8">
    <Link className="text-sm font-medium text-blue-700 underline underline-offset-4" href={companyProfitsPath}>
      {es ? "Volver a saldos por cuenta" : "Back to account balances"}
    </Link>
    <header className="space-y-1">
      <h1 className="text-3xl font-bold">{es ? "Historial de la cuenta" : "Account history"}</h1>
      <p className="text-muted-foreground">{fullName && <>{fullName} · </>}{accountName(data.account, locale)}</p>
    </header>
    {data.schemaPending ? <p>{es ? "El historial aún no está disponible." : "Payment history is not available yet."}</p> : <>
      <EarningsSummary admin summary={data.summary} locale={locale} />
      {data.expensesAvailable && <AccountExpenseTable rows={data.expenses ?? []} locale={locale} />}
      <PayoutTable rows={data.payouts} locale={locale} admin />
      <Pagination page={page} hasMore={data.hasMore} locale={locale} pageLink={p => payoutHistoryLink(data.account, p)} />
    </>}
  </main>;
}

export function AdminProfits({ data, page, editor, asOf }: {
  data: AdminStatement; page: number; editor: ProfitPlanEditorData | null; asOf: number;
}) {
  const { locale } = usePortalLanguage();
  const es = locale === "es";
  const money = (s: string) => dollars(s, locale);
  const status = (s: string, reason?: string | null) => <div>{term(s, locale)}
    {reason && <div className="max-w-64 whitespace-normal text-xs text-amber-800">{term(reason, locale)}</div>}</div>;
  const activePlan = data.plans.find(plan => plan.enabled && plan.validatedAt && Date.parse(plan.effectiveAt) <= asOf &&
    (!plan.retiredAt || Date.parse(plan.retiredAt) > asOf));
  const accountRows = [...data.balances];
  if (activePlan?.yadrielUserId && activePlan.anthonyUserId) {
    const known = [
      { beneficiary: "IMPACT_PLUS", userId: null },
      { beneficiary: "YADRIEL", userId: activePlan.yadrielUserId },
      { beneficiary: "ANTHONY", userId: activePlan.anthonyUserId },
    ] as const;
    for (const account of known) {
      if (!accountRows.some(row => row.beneficiary === account.beneficiary && row.userId === account.userId))
        accountRows.push({ ...account, earned: "0.00", expenses: "0.00", paid: "0.00", balance: "0.00", carryforward: "0.00" });
    }
  }
  return <main lang={locale} className="mx-auto max-w-7xl space-y-5 px-4 py-8">
    <h1 className="text-3xl font-bold">{es ? "Planes y liquidaciones de Company" : "Company plans and settlements"}</h1>
    {data.recoveryIncomplete && <p role="status" className="rounded-lg border border-amber-300 px-4 py-3 text-sm text-amber-900">
      {es ? "La conciliación de recibos se volverá a intentar. Los saldos y los cobros mostrados pueden cambiar al completarse." :
        "Receipt reconciliation will be retried. The balances and charges shown may change when it finishes."}</p>}
    {!data.schemaPending && <>
      <EarningsSummary summary={data.summary} locale={locale} admin />
      <BalanceTable rows={accountRows} locale={locale} accountLink={payoutHistoryLink} />
      <RecordPayment balances={data.balances} locale={locale} />
      {data.expensesAvailable ? <RecordExpense asOf={asOf} locale={locale} missingAccounts={editor?.firstConfirmedPlanId === null} /> :
        <p className="text-sm text-muted-foreground">{es ? "El registro de gastos aún no está disponible en esta base de datos." : "Expense recording is not yet available in this database."}</p>}
      {data.expensesAvailable && <AdminExpenseHistory rows={data.expenses ?? []} locale={locale} />}
    </>}
    <StatementDetails title={es ? "Plan de reparto e historial de versiones" : "Profit-sharing plan and version history"} initiallyOpen={!activePlan || editor == null || editor.schemaPending}>
      <PlanPanel data={data} editor={editor} asOf={asOf} locale={locale} />
    </StatementDetails>
    {!data.schemaPending && <>
    <StatementDetails title={es ? "Detalle de cobros y movimientos" : "Charge and entry details"}
      initiallyOpen={data.pendingCount > 0 || data.receiptReviewCount > 0 || !!data.unverifiedPayments?.length}>
    {data.cutoffAt && <Section title={es ? "Cobros pendientes de reparto" : "Charges awaiting allocation"}>
      <p className="text-sm">{es ? "Total pendiente de reparto" : "Total awaiting allocation"} · {data.pendingCount}</p>
      <DataTable headings={[es ? "Cobro" : "Charge", es ? "Fecha efectiva (Miami)" : "Effective time (Miami)", es ? "Orden o estimado" : "Order or estimate"]}
        empty={es ? "No hay cobros pendientes en esta página." : "No pending charges on this page."}
        rows={(data.pendingCaptures ?? []).map(c => ({ key: c.stripeChargeId, cells: [c.stripeChargeId, dateTime(c.effectiveAt, locale),
          c.estimate.order?.number || c.estimate.number || "#" + c.estimateId] }))} />
    </Section>}
    {data.receiptReviewCount > 0 && <Section title={es ? "Recibos que requieren revisión" : "Receipts requiring review"}>
      <p className="text-sm">{es ? "Total de recibos por revisar" : "Total receipts to review"} · {data.receiptReviewCount}</p>
      <DataTable headings={[es ? "Recibo" : "Receipt", es ? "Cobro" : "Charge", es ? "Motivo" : "Reason"]}
        empty={es ? "No hay recibos por revisar en esta página." : "No receipts to review on this page."}
        rows={(data.receiptReviews ?? []).map(r => ({ key: r.receiptId, cells: ["#" + r.receiptId, r.stripeChargeId ?? "—", term(r.reason, locale)] }))} />
    </Section>}
    {!!data.unverifiedPayments?.length && <Section title={es ? "Pagos sin recibo de Stripe verificable" : "Payments without a verifiable Stripe receipt"}>
      <p className="text-sm">{es ? "Hace falta un recibo que identifique el cobro y su fecha efectiva para determinar si corresponde un reparto." :
        "A receipt identifying the charge and its effective date is needed to determine eligibility."}</p>
      <DataTable headings={[es ? "Pago" : "Payment", es ? "Referencia de Stripe" : "Stripe reference", es ? "Estimado" : "Estimate"]} empty="—"
        rows={data.unverifiedPayments.map(p => ({ key: p.paymentId + "/" + p.stripeReference, cells: ["#" + p.paymentId, p.stripeReference,
          <Link key="estimate" className="underline" href={"/estimates/" + p.estimateId}>#{p.estimateId}</Link>] }))} />
    </Section>}
    <Section title={es ? "Reparto por cobro" : "Allocation by charge"}>
      <DataTable headings={[es ? "Cobro (ET)" : "Charge (ET)", es ? "Orden o estimado / plan" : "Order or estimate / plan", es ? "Estado" : "Status",
        "Material", es ? "Instalación" : "Installation", "Impact Plus", "Authentic (subtotal)", "Yadriel", "Anthony", es ? "Comprobantes" : "Evidence"]}
        empty={es ? "No hay cobros en esta página." : "No charges on this page."}
        rows={data.captures.map(c => ({ key: c.stripeChargeId, cells: [
          <div key="charge">{dateTime(c.effectiveAt, locale)}<div className="text-xs text-muted-foreground">{c.stripeChargeId}</div></div>,
          <Link key="order" className="underline" href={c.order.estimate?.order ? "/orders/" + c.order.estimate.order.id : "/estimates/" + c.estimateId}>
            {c.order.estimate?.order?.number || c.order.estimate?.number || "#" + c.estimateId} · v{c.order.planVersion}</Link>,
          <div key="status">{status(c.status, c.reason)}{c.status === "PROVISIONAL" &&
            <ReviewButton estimateId={c.estimateId} locale={locale} />}</div>, money(c.material), money(c.installation), money(c.impactPlus),
          money(c.authenticSubtotal), money(c.yadriel), money(c.anthony), <Evidence key="evidence" value={c.evidence} locale={locale} />,
        ] }))} />
    </Section>
    <Section title={es ? "Historial de movimientos" : "Entry history"}>
      <DataTable headings={[es ? "Registrado (ET)" : "Recorded (ET)", es ? "Cobro / revisión" : "Charge / revision", es ? "Movimiento" : "Entry",
        "Impact Plus", "Yadriel", "Anthony", es ? "Dealer interno" : "Internal dealer", "Subdealer", es ? "Comprobantes" : "Evidence"]}
        empty={es ? "No hay movimientos en esta página." : "No entries on this page."}
        rows={data.entries.map(e => ({ key: e.id, cells: [dateTime(e.createdAt, locale), e.stripeChargeId + " · r" + e.revision,
          status(e.kind, e.evidence.reason), money(e.impactPlus), money(e.yadriel), money(e.anthony), money(e.dealer), money(e.subdealer),
          <Evidence key="entry-evidence" value={e.evidence} locale={locale} />] }))} />
    </Section>
    <PayoutTable rows={data.payouts} locale={locale} admin />
    </StatementDetails>
    <Pagination page={page} hasMore={data.hasMore} locale={locale} />
    </>}
  </main>;
}
