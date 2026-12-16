import type { CompanyLocale } from "@/components/company/company-content";
import type { Estimate, EstimateInstallationReportSummary } from "@/lib/types";
import { summaryText } from "@/lib/estimate-financial-language";
import { formatMoney } from "@/lib/formatters";
import { installationStageLabelFromStatus } from "@/lib/installation-flow";

export function InstallationSummaryPanel({
  estimate,
  locale,
  estimateStatus,
  paymentSchedule,
  showAmounts = true,
}: {
  estimate: Pick<Estimate, "installationJob" | "manualDiscountSummary"> & {
    installationSummary?: EstimateInstallationReportSummary | null;
  };
  locale: CompanyLocale;
  estimateStatus?: string;
  paymentSchedule?: Estimate["paymentSchedule"];
  showAmounts?: boolean;
}) {
  const t = summaryText(locale);
  const es = locale === "es";
  const summary = estimate.installationSummary;
  const status = estimate.installationJob?.status ?? summary?.status;
  const discount = estimate.manualDiscountSummary;
  const amount = (value: string | number | null, discounted?: string) =>
    value == null ? t("Pending") : formatMoney(discounted ?? value);

  return (
    <section className="min-w-0 overflow-hidden rounded-lg border bg-white">
      <h2 className="bg-slate-50 px-4 py-3 text-sm font-semibold">
        {t("Installation & services")}
      </h2>
      <div className="space-y-3 p-4 text-sm">
        <div className="flex items-start justify-between gap-4">
          <span className="text-muted-foreground">{t("Installation")}</span>
          <span className="text-right font-medium">
            {!status ? t("Not included") : status === "QUOTE_DRAFT"
              ? (es ? "Cotización en revisión" : "Quote under review")
              : installationStageLabelFromStatus(status, undefined, locale, { estimateStatus, paymentSchedule })}
          </span>
        </div>
        {status && status !== "CANCELED" && (
          <>
            {showAmounts && summary && (
              <>
                <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3">
                  <dt className="text-muted-foreground">{t("Installation total")}</dt>
                  <dd className="text-right font-medium">{amount(summary.installationTotal, discount?.installation.total)}</dd>
                  {summary.permitIncluded && (
                    <>
                      <dt className="text-muted-foreground">{t("Permit Fee")}</dt>
                      <dd className="text-right font-medium">{amount(summary.permitFee, discount?.permit.total)}</dd>
                      <dt className="text-muted-foreground">{t("City Fee")}</dt>
                      <dd className="text-right font-medium">{amount(summary.cityFee, discount?.city.total)}</dd>
                    </>
                  )}
                </dl>
                {summary.quoteStatus !== "APPROVED" && summary.installationTotal != null && (
                  <p className="text-xs text-amber-800">{t("Installation amounts remain preliminary until the current quote is approved.")}</p>
                )}
              </>
            )}
            <p className="text-xs text-muted-foreground">
              {es ? "Tu cuenta solo tiene acceso al resumen de esta instalación." : "Your account can only view the summary of this installation."}
            </p>
          </>
        )}
      </div>
    </section>
  );
}
