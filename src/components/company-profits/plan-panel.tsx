"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { AdminStatement, ProfitPlanEditorData, PublishedProfitPlan } from "@/app/api/company-profits.api";
import { Button } from "@/components/ui/button";
import { accountLabel, exactCutoff, InitialAccountsForm } from "./plan-forms";
import { MaterialRule, rulePercent } from "./plan-rules";
import { DataTable, Section, type Locale } from "./statement";

function publishedState(p: PublishedProfitPlan, asOf: number, es: boolean) {
  if (p.retiredAt && Date.parse(p.retiredAt) <= asOf) return es ? "Histórico" : "Historical";
  if (!p.validatedAt || !p.yadrielUserId || !p.anthonyUserId || p.yadrielUserId === p.anthonyUserId)
    return es ? "Pendiente de validación" : "Pending validation";
  if (!p.enabled && !p.retiredAt) return es ? "Deshabilitado" : "Disabled";
  if (Date.parse(p.effectiveAt) > asOf) return es ? "Programado" : "Scheduled";
  return es ? "En vigor" : "In effect";
}

export function PlanPanel({ data, editor, asOf, locale }: {
  data: AdminStatement; editor: ProfitPlanEditorData | null; asOf: number; locale: Locale;
}) {
  const es = locale === "es";
  const router = useRouter();
  const [accountsNotice, setAccountsNotice] = useState<"saved" | "conflict" | null>(null);
  const accounts = editor?.accounts ?? [];
  const canSetAccounts = editor != null && !editor.schemaPending && !data.schemaPending && Boolean(data.cutoffAt);
  return <Section title={es ? "Plan de reparto" : "Profit-sharing plan"}>
    {data.cutoffAt && <div className="space-y-1 text-sm">
      <p>{es ? "Inicio automático del reparto (Miami)" : "Automatic start of profit sharing (Miami)"} · <strong>{exactCutoff(data.cutoffAt, locale)}</strong></p>
      <p><time dateTime={data.cutoffAt}>UTC · {data.cutoffAt}</time></p>
    </div>}
    {data.schemaPending && <p className="text-sm">{es ? "La migración del reparto está pendiente en esta base de datos." : "The profit-sharing migration is pending in this database."}</p>}
    {!data.schemaPending && editor?.schemaPending && <p className="text-sm">
      {es ? "La migración para registrar los cobros automáticamente está pendiente en esta base de datos." : "This database is awaiting the automatic charge registration migration."}</p>}
    {!data.schemaPending && (editor == null || (canSetAccounts && editor.firstConfirmedPlanId === null && !editor.initialRules)) && <div className="flex items-center gap-2 text-sm">
      <p>{es ? "No se pudieron cargar las cuentas beneficiarias." : "Beneficiary accounts could not be loaded."}</p>
      <Button type="button" variant="outline" onClick={() => router.refresh()}>{es ? "Reintentar" : "Retry"}</Button></div>}
    {canSetAccounts && editor.firstConfirmedPlanId === null && editor.initialRules && !accountsNotice &&
      <InitialAccountsForm accounts={accounts} initialRules={editor.initialRules} locale={locale}
      onSaved={() => { setAccountsNotice("saved"); router.refresh(); }}
      onConflict={() => { setAccountsNotice("conflict"); router.refresh(); }} refreshAccounts={() => router.refresh()} />}
    {accountsNotice === "saved" && <p role="status" className="text-sm font-medium text-emerald-800">
      {es ? "Cuentas guardadas." : "Accounts saved."}</p>}
    {accountsNotice === "conflict" && <p role="alert" className="text-sm text-amber-800">
      {es ? "Las cuentas ya se guardaron. Revisa las cuentas confirmadas." : "The accounts have already been saved. Review the confirmed accounts."}</p>}
    {data.plans.length > 0 && <><h3 className="font-semibold">{es ? "Versiones del plan" : "Plan versions"}</h3>
    <DataTable headings={[es ? "Versión" : "Version", es ? "Estado" : "Status", es ? "Vigente desde (Miami)" : "Effective from (Miami)",
      es ? "Validación" : "Validation", es ? "Fin de vigencia" : "Effective until", "Yadriel", "Anthony",
      es ? "Regla de material" : "Material rule", es ? "Instalación neta" : "Net installation"]}
      empty={es ? "Aún no hay versiones de plan registradas." : "No plan versions have been registered."}
      rows={data.plans.map(p => {
        const rules = p.displayRules;
        return { key: p.id, cells: ["v" + p.version, publishedState(p, asOf, es), exactCutoff(p.effectiveAt, locale),
          p.validatedAt ? exactCutoff(p.validatedAt, locale) : "—", p.retiredAt ? exactCutoff(p.retiredAt, locale) : "—",
          accountLabel(accounts, p.yadrielUserId), accountLabel(accounts, p.anthonyUserId),
          rules ? <MaterialRule key="material" rules={rules} locale={locale} /> : "—",
          rules ? "Impact Plus " + rulePercent(rules.installationImpactBps, locale) : "—"] };
      })} /></>}
  </Section>;
}
