import type { CompanyLocale } from "@/components/company/company-content";
import { summaryText } from "@/lib/estimate-financial-language";
import { formatMoney } from "@/lib/formatters";
import type { DealerCompanyMaterialProfit, NetworkProfitBreakdown, ProfitAmount } from "@/lib/network-profit-breakdown";

import { MaterialProfitProvisionalLabel } from "./material-profit-provisional-label";

const levelLabels = {
  DISTRIBUTOR: "Distributor",
  SUBDEALER: "Subdealer",
  DEALER: "Dealer",
} as const;

function ProfitValue({ value, pendingChanges, locale, showPendingReason = true }: {
  value: ProfitAmount; pendingChanges: boolean; locale: CompanyLocale; showPendingReason?: boolean;
}) {
  const t = summaryText(locale);
  const amount = value.amount == null ? null : Number(value.amount);
  if (pendingChanges || value.status !== "CALCULATED" || amount == null || !Number.isFinite(amount)) {
    const label = pendingChanges ? t("Pending update")
      : !showPendingReason ? t("Pending confirmation")
      : value.status === "PENDING_REAL_COST" ? t("Pending real cost")
        : value.status === "PENDING_REVIEW" ? t("Pending review") : t("Pending confirmation");
    return <span className="text-xs font-medium text-amber-800">{label}</span>;
  }
  return <span className={`font-semibold tabular-nums ${amount < 0 ? "text-red-700" : "text-emerald-900"}`}>{formatMoney(amount)}</span>;
}

export function DealerCompanyMaterialSummary({ locale, profit, pendingChanges = false }: {
  locale: CompanyLocale; profit: DealerCompanyMaterialProfit; pendingChanges?: boolean;
}) {
  return <div className="flex items-baseline justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm">
    <span className="font-medium text-emerald-950">{summaryText(locale)("Company material profit")}</span>
    <div className="text-right">
      <ProfitValue locale={locale} value={profit.material} pendingChanges={pendingChanges} showPendingReason={false} />
      {!pendingChanges && <MaterialProfitProvisionalLabel locale={locale} reason={profit.materialProvisionalReason ?? undefined} />}
    </div>
  </div>;
}

export function NetworkProfitBreakdownCard({
  locale = "en",
  breakdown,
  participantProfits,
  dealerCompanyMaterialProfit,
  isAdmin,
  pendingChanges = false,
}: {
  locale?: CompanyLocale;
  breakdown?: NetworkProfitBreakdown | null;
  participantProfits?: NetworkProfitBreakdown["members"];
  dealerCompanyMaterialProfit?: DealerCompanyMaterialProfit;
  isAdmin: boolean;
  pendingChanges?: boolean;
}) {
  const t = summaryText(locale);
  const members = isAdmin ? breakdown?.members : participantProfits;
  if (!members || (!isAdmin && members.length === 0)) return null;
  const company = isAdmin ? breakdown?.company : undefined;
  const dealerCompany = isAdmin ? undefined : dealerCompanyMaterialProfit;
  const material = company ? company.material ?? company.materialExpected : dealerCompany?.material;
  const total = company ? company.total ?? company.expectedTotal : dealerCompany?.material;
  const materialProvisionalReason = company
    ? company.materialProvisionalReason === undefined ? company.expectedMaterialProvisionalReason : company.materialProvisionalReason
    : dealerCompany?.materialProvisionalReason;

  return (
    <section aria-label={t("Profit by participant")} className="overflow-hidden rounded-lg border border-emerald-200 bg-emerald-50/50">
      <div className="border-b border-emerald-200 px-4 py-3">
        <h4 className="text-sm font-semibold text-emerald-950">{t("Profit by participant")}</h4>
        {pendingChanges && <p className="mt-1 text-xs text-amber-800">{t("Profits update after changes are saved and approved.")}</p>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="bg-emerald-50 text-xs text-emerald-900">
            <tr>
              <th scope="col" className="px-4 py-3 text-left font-medium">{t("Participant")}</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">{t("Material")}</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">{t("Installation & services")}</th>
              <th scope="col" className="px-4 py-3 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => (
              <tr key={member.userId} className="break-inside-avoid border-t border-emerald-100">
                <th scope="row" className="px-4 py-3 text-left font-normal">
                  <span className="block font-semibold text-slate-900">{t(levelLabels[member.level])}</span>
                  <span className="block break-words text-xs text-slate-600">{member.username}</span>
                </th>
                <td className="px-4 py-3 text-right"><ProfitValue locale={locale} value={member.material} pendingChanges={pendingChanges} showPendingReason={isAdmin} />{!pendingChanges && <MaterialProfitProvisionalLabel locale={locale} reason={member.materialProvisionalReason} />}</td>
                <td className="px-4 py-3 text-right"><ProfitValue locale={locale} value={member.services} pendingChanges={pendingChanges} showPendingReason={isAdmin} /></td>
                <td className="px-4 py-3 text-right"><ProfitValue locale={locale} value={member.total} pendingChanges={pendingChanges} showPendingReason={isAdmin} /></td>
              </tr>
            ))}
            {material && total && <tr className="break-inside-avoid border-t border-emerald-200 bg-emerald-100/50">
              <th scope="row" className="px-4 py-3 text-left font-semibold text-emerald-950">{company ? <>{t("Company")} <span className="font-normal">{t("(estimated)")}</span></> : t("Company (material)")}</th>
              <td className="px-4 py-3 text-right"><ProfitValue locale={locale} value={material} pendingChanges={pendingChanges} showPendingReason={isAdmin} />{!pendingChanges && <MaterialProfitProvisionalLabel locale={locale} reason={materialProvisionalReason ?? undefined} />}</td>
              <td className="px-4 py-3 text-right">{company ? <ProfitValue locale={locale} value={company.installation} pendingChanges={pendingChanges} /> : "—"}</td>
              <td className="px-4 py-3 text-right"><ProfitValue locale={locale} value={total} pendingChanges={pendingChanges} showPendingReason={isAdmin} /></td>
            </tr>}
          </tbody>
        </table>
      </div>
      <div className="space-y-1 border-t border-emerald-200 px-4 py-3 text-xs text-emerald-900">
        <p>{t("Sales tax excluded. Installation & services shown before card processing fees.")}</p>
        {company && <p>{t("Company totals include material and installation margin; other service margins are not included.")}</p>}
      </div>
    </section>
  );
}
