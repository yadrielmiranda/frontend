"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { isApiError } from "@/app/api/_base";
import { previewProfitExpense, recordProfitExpense, type AdminExpense, type ExpenseInput, type ExpensePreview, type ExpenseScope } from "@/app/api/company-profits.api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { newFactoryPaymentRequestId } from "@/lib/factory-payments";
import { accountName, DataTable, dollars, expenseDate, type Locale, Section } from "./statement";

function scopeName(scope: ExpenseScope, locale: Locale) {
  const names = locale === "es" ? { AUTHENTIC: "Solo Authentic", IMPACT_PLUS: "Solo Impact Plus", SHARED: "Compartido" } :
    { AUTHENTIC: "Authentic only", IMPACT_PLUS: "Impact Plus only", SHARED: "Shared" };
  return names[scope];
}

function positiveCents(value: string) {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return cents > 0 ? cents : null;
}

function expenseErrorCode(error: unknown) {
  const data = isApiError(error) ? error.data : null;
  return data && typeof data === "object" && "code" in data ? data.code : null;
}

function expenseError(error: unknown, locale: Locale) {
  const es = locale === "es", code = expenseErrorCode(error);
  if (code === "EXPENSE_ACCOUNTS_REQUIRED")
    return es ? "Vincula las cuentas de Yadriel y Anthony en el plan de reparto antes de registrar un gasto de Authentic." :
      "Link Yadriel’s and Anthony’s accounts in the profit-sharing plan before recording an Authentic expense.";
  if (code === "EXPENSE_ACCOUNTS_CHANGED")
    return es ? "Las cuentas cambiaron. Revisa una nueva vista previa antes de guardar." : "The accounts changed. Review a new preview before saving.";
  if (code === "EXPENSE_PREVIEW_CHANGED")
    return es ? "Otro gasto cambió quién asume el centavo. Vuelve a calcular la vista previa y confirma los descuentos." :
      "Another expense changed who covers the extra cent. Preview the expense again and confirm the deductions.";
  if (code === "EXPENSE_SCHEMA_PENDING")
    return es ? "El registro de gastos aún no está disponible en esta base de datos." : "Expense recording is not yet available in this database.";
  if (code === "EXPENSE_REQUEST_CONFLICT")
    return es ? "La referencia de esta solicitud ya se utilizó. Revisa el historial de gastos." : "This request reference was already used. Check the expense history.";
  return es ? "Revisa la fecha, el concepto y los importes del gasto." : "Check the expense date, description and amounts.";
}

export function RecordExpense({ locale, asOf, missingAccounts }: { locale: Locale; asOf: number; missingAccounts: boolean }) {
  const es = locale === "es";
  const router = useRouter();
  const [date, setDate] = useState(new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date(asOf)));
  const [concept, setConcept] = useState("");
  const [scope, setScope] = useState<ExpenseScope | "">("");
  const [amount, setAmount] = useState("");
  const [authenticAmount, setAuthentic] = useState("");
  const [impactPlusAmount, setImpact] = useState("");
  const [preview, setPreview] = useState<ExpensePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [message, setMessage] = useState("");
  const [savedId, setSavedId] = useState<number | null>(null);
  const key = useRef<string | null>(null);
  const sending = useRef(false);
  const total = positiveCents(amount), authentic = positiveCents(authenticAmount), impact = positiveCents(impactPlusAmount);
  const splitValid = scope !== "SHARED" || (authentic != null && impact != null && authentic + impact === total);
  const blocked = missingAccounts && (scope === "SHARED" || scope === "AUTHENTIC");
  const valid = !!scope && /^\d{4}-\d{2}-\d{2}$/.test(date) && !!concept.trim() && total != null && splitValid && !blocked;
  function clearPreview() {
    setPreview(null); key.current = null; setSavedId(null); setMessage("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!scope || !valid || sending.current) return;
    const input: ExpenseInput = { scope, amount, date, concept: concept.trim(), ...(scope === "SHARED" ? { authenticAmount, impactPlusAmount } : {}) };
    sending.current = true;
    setBusy(true); setMessage(""); setSavedId(null);
    try {
      if (!preview) {
        setPreview(await previewProfitExpense(input));
      } else {
        const expected = scope !== "IMPACT_PLUS" ? {
          expectedYadrielUserId: preview.allocations.find(a => a.beneficiary === "YADRIEL")?.userId ?? undefined,
          expectedAnthonyUserId: preview.allocations.find(a => a.beneficiary === "ANTHONY")?.userId ?? undefined,
          expectedOddCentBeneficiary: preview.oddCentBeneficiary,
        } : {};
        key.current ??= newFactoryPaymentRequestId();
        const saved = await recordProfitExpense({ ...input, ...expected, requestKey: key.current });
        clearPreview(); setUncertain(false); setSavedId(saved.id);
        setConcept(""); setAmount(""); setAuthentic(""); setImpact(""); setScope("");
        router.refresh();
      }
    } catch (error) {
      if ((isApiError(error) && error.status >= 400 && error.status < 500) || expenseErrorCode(error) === "EXPENSE_SCHEMA_PENDING") {
        clearPreview(); setUncertain(false); setMessage(expenseError(error, locale)); router.refresh();
      } else if (preview) {
        setUncertain(true);
        setMessage(es ? "Falta confirmar el registro. Reintenta con los mismos datos." : "The entry needs confirmation. Retry with the same details.");
      } else {
        setMessage(es ? "No se pudo preparar la vista previa. Vuelve a intentarlo." : "Could not prepare the preview. Try again.");
      }
    } finally { sending.current = false; setBusy(false); }
  }
  const title = es ? "Registrar gasto" : "Record expense";
  return <Section title={title}>
    <form aria-label={title} onSubmit={submit} className="space-y-4">
      <fieldset disabled={busy || uncertain} onChange={clearPreview} className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium">{es ? "Fecha del gasto" : "Expense date"}
          <Input type="date" name="date" required value={date} onChange={e => setDate(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-medium">{es ? "Concepto" : "Description"}
          <Input name="concept" required maxLength={200} value={concept} onChange={e => setConcept(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-medium">{es ? "Monto del gasto (USD)" : "Expense amount (USD)"}
          <Input name="amount" type="number" required min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} />
        </label>
        <label className="grid gap-1 text-sm font-medium">{es ? "Quién asume el gasto" : "Who covers the expense"}
          <select name="scope" required value={scope} onChange={e => setScope(e.target.value as ExpenseScope)}
            className="h-9 rounded-md border bg-white px-2">
            <option value="">{es ? "Selecciona una opción" : "Select an option"}</option>
            {(["AUTHENTIC", "IMPACT_PLUS", "SHARED"] as const).map(s => <option value={s} key={s}>{scopeName(s, locale)}</option>)}
          </select>
        </label>
        {scope === "SHARED" && <>
          <label className="grid gap-1 text-sm font-medium">{es ? "Parte de Authentic (USD)" : "Authentic share (USD)"}
            <Input name="authenticAmount" type="number" required min="0.01" step="0.01" value={authenticAmount} onChange={e => setAuthentic(e.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-medium">{es ? "Parte de Impact Plus (USD)" : "Impact Plus share (USD)"}
            <Input name="impactPlusAmount" type="number" required min="0.01" step="0.01" value={impactPlusAmount} onChange={e => setImpact(e.target.value)} />
          </label>
          {!splitValid && <p className="text-sm text-muted-foreground sm:col-span-2">{es ? "Ambas partes deben ser mayores que cero y sumar el monto del gasto." :
            "Both shares must be positive and add up to the expense amount."}</p>}
        </>}
      </fieldset>
      {blocked && <p role="status" className="text-sm text-amber-800">{es ? "Vincula las cuentas de Yadriel y Anthony en el plan de reparto antes de registrar un gasto de Authentic." :
        "Link Yadriel’s and Anthony’s accounts in the profit-sharing plan before recording an Authentic expense."}</p>}
      {preview && <div className="space-y-2 rounded-lg border bg-slate-50 p-4">
        <h3 className="font-semibold">{es ? "Descuento por cuenta" : "Deduction by account"}</h3>
        <dl className="space-y-1">{preview.allocations.map(a => <div key={a.beneficiary} className="flex items-baseline justify-between gap-3 text-sm">
          <dt>{accountName(a, locale)}</dt><dd className="font-semibold tabular-nums">{dollars(a.amount, locale)}</dd>
        </div>)}</dl>
      </div>}
      <Button type="submit" disabled={!valid || busy}>{preview ? title : (es ? "Vista previa del gasto" : "Preview expense")}</Button>
      {savedId != null && <p role="status" className="text-sm font-medium text-emerald-800">{es ? "Gasto registrado" : "Expense recorded"} · #{savedId}</p>}
      {message && <p role="alert" className="text-sm text-amber-800">{message}</p>}
    </form>
  </Section>;
}

export function AdminExpenseHistory({ rows, locale }: { rows: AdminExpense[]; locale: Locale }) {
  const es = locale === "es";
  return <Section title={es ? "Historial de gastos" : "Expense history"}>
    <DataTable headings={es ? ["Gasto", "Fecha", "Concepto", "Empresa", "Monto", "Descuento por cuenta", "Registrado por"] :
      ["Expense", "Date", "Description", "Company", "Amount", "Deduction by account", "Recorded by"]}
      empty={es ? "No hay gastos en esta página." : "No expenses on this page."}
      rows={rows.map(e => ({ key: e.id, cells: ["#" + e.id, expenseDate(e.date, locale), e.concept, scopeName(e.scope, locale),
        dollars(e.amount, locale), <ul key="allocations">{e.allocations.map(a => <li key={a.beneficiary}>
          {accountName(a, locale)} · {dollars(a.amount, locale)}</li>)}</ul>, "#" + e.recordedById] }))} />
  </Section>;
}
