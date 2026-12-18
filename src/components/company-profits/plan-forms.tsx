"use client";

import { useRef, useState, type FormEvent } from "react";
import { isApiError } from "@/app/api/_base";
import { saveProfitAccounts, type ProfitDisplayRules, type ProfitPlanAccount } from "@/app/api/company-profits.api";
import { Button } from "@/components/ui/button";
import { newFactoryPaymentRequestId } from "@/lib/factory-payments";
import { MaterialRule, rulePercent } from "./plan-rules";
import type { Locale } from "./statement";

const errors: Record<string, [string, string]> = {
  PLAN_ACCOUNTS_INVALID: ["Select two different eligible accounts.", "Selecciona dos cuentas permitidas y distintas."],
  PLAN_REQUEST_CONFLICT: ["Review the saved details before retrying.", "Revisa los datos guardados antes de volver a intentarlo."],
  PLAN_EDITOR_SCHEMA_PENDING: ["This database is awaiting the automatic charge registration migration.", "La migración para registrar los cobros automáticamente está pendiente en esta base de datos."],
};
function errorCode(error: unknown) {
  const response = isApiError(error) ? error.data : undefined;
  return response && typeof response === "object" && "code" in response ? String(response.code) : "";
}
function errorMessage(error: unknown, locale: Locale) {
  return errors[errorCode(error)]?.[locale === "es" ? 1 : 0] ??
    (locale === "es" ? "No se pudo confirmar la operación. Vuelve a intentarlo con los mismos datos." :
      "Could not confirm this action. Retry with the same details.");
}

// Keep an indeterminate request repeatable until the user changes its payload.
function usePlanRequest() {
  const last = useRef<{ signature: string; key: string } | null>(null);
  return (payload: object) => {
    const signature = JSON.stringify(payload);
    if (last.current?.signature !== signature) last.current = { signature, key: newFactoryPaymentRequestId() };
    return last.current.key;
  };
}

export function accountLabel(accounts: ProfitPlanAccount[], id: number | null) {
  if (!id) return "—";
  const account = accounts.find(a => a.id === id);
  if (!account) return "#" + id;
  return displayAccount(account);
}

function displayAccount(account: ProfitPlanAccount) {
  const name = [account.firstName, account.lastName].filter(Boolean).join(" ").trim();
  return (name || account.username) + " · #" + account.id;
}

function eligiblePair(accounts: ProfitPlanAccount[], yadriel: number, anthony: number) {
  return yadriel !== anthony && [yadriel, anthony].every(id => accounts.some(a => a.id === id));
}

function AccountSelectors({ accounts, locale, yadriel, anthony, setYadriel, setAnthony }: {
  accounts: ProfitPlanAccount[]; locale: Locale; yadriel: number; anthony: number;
  setYadriel: (id: number) => void; setAnthony: (id: number) => void;
}) {
  const es = locale === "es";
  function select(name: string, label: string, value: number, other: number, onChange: (id: number) => void) {
    return <label className="grid gap-1 text-sm font-medium">{label}
      <select name={name} required value={value || ""} onChange={e => onChange(Number(e.target.value))}
        className="h-9 rounded-md border bg-white px-2">
        <option value="">{es ? "Selecciona una cuenta" : "Select an account"}</option>
        {value > 0 && !accounts.some(a => a.id === value) &&
          <option value={value} disabled>#{value} · {es ? "Cuenta no disponible" : "Account unavailable"}</option>}
        {accounts.map(a => <option key={a.id} value={a.id} disabled={a.id === other}>{displayAccount(a)}</option>)}
      </select>
    </label>;
  }
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      {select("yadrielUserId", es ? "Cuenta de Yadriel" : "Yadriel account", yadriel, anthony, setYadriel)}
      {select("anthonyUserId", es ? "Cuenta de Anthony" : "Anthony account", anthony, yadriel, setAnthony)}
    </div>
    {accounts.length < 2 && <p className="text-sm text-amber-800">{es ? "Se necesitan dos cuentas permitidas." : "Two eligible accounts are required."}</p>}
  </>;
}

export function InitialAccountsForm({ accounts, initialRules, locale, onSaved, onConflict, refreshAccounts }: {
  initialRules: ProfitDisplayRules;
  accounts: ProfitPlanAccount[]; locale: Locale; onSaved: () => void;
  onConflict: () => void; refreshAccounts: () => void;
}) {
  const es = locale === "es";
  const [yadriel, setYadriel] = useState(0);
  const [anthony, setAnthony] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const sending = useRef(false);
  const requestKey = usePlanRequest();
  const valid = eligiblePair(accounts, yadriel, anthony);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!valid || sending.current) return;
    const pair = { yadrielUserId: yadriel, anthonyUserId: anthony };
    sending.current = true;
    setBusy(true);
    setMessage("");
    try {
      await saveProfitAccounts({ ...pair, requestKey: requestKey(pair) });
      onSaved();
    } catch (error) {
      if (errorCode(error) === "PLAN_ACCOUNTS_ALREADY_SAVED") { onConflict(); return; }
      setMessage(errorMessage(error, locale));
      if (isApiError(error) && (error.status === 409 || errorCode(error) === "PLAN_ACCOUNTS_INVALID")) refreshAccounts();
    } finally { sending.current = false; setBusy(false); }
  }
  return <form onSubmit={save} aria-label={es ? "Cuentas beneficiarias" : "Beneficiary accounts"} className="space-y-4">
    <div className="grid gap-4 rounded-lg border p-4 text-sm sm:grid-cols-2">
      <div><h3 className="font-semibold">{es ? "Ganancia de material" : "Material profit"}</h3>
        <MaterialRule rules={initialRules} locale={locale} /></div>
      <div><h3 className="font-semibold">{es ? "Ganancia neta de instalación" : "Net installation profit"}</h3>
        <p>Impact Plus {rulePercent(initialRules.installationImpactBps, locale)}</p></div>
    </div>
    <fieldset disabled={busy} className="space-y-3">
      <AccountSelectors accounts={accounts} locale={locale} yadriel={yadriel} anthony={anthony}
        setYadriel={setYadriel} setAnthony={setAnthony} />
      <p className="text-sm text-muted-foreground">{es ? "Al guardar las cuentas se concilian los cobros pendientes desde el corte." :
        "Saving the accounts reconciles pending charges from the cutoff."}</p>
      <Button type="submit" disabled={!valid || busy}>{es ? "Guardar cuentas" : "Save accounts"}</Button>
    </fieldset>
    {message && <p role="alert" className="text-sm text-red-700">{message}</p>}
  </form>;
}

export function exactCutoff(iso: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", {
    timeZone: "America/New_York", year: "numeric", month: "short", day: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZoneName: "longOffset",
  }).format(new Date(iso));
}
