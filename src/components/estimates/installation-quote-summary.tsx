import type { ReactNode } from "react";
import type { CompanyLocale } from "@/components/company/company-content";
import { OriginalPrice } from "@/components/promotions/promotion-price";
import type { InstallationJob } from "@/lib/types";
import { formatMoney } from "@/lib/formatters";
import { isInstallationCanceled } from "@/lib/installation-flow";
import { summaryText } from "@/lib/estimate-financial-language";

function SummaryRow({
  label,
  children,
  strong = false,
}: {
  label: string;
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4 py-1.5 text-sm">
      <span className={strong ? "font-semibold" : "text-muted-foreground"}>
        {label}
      </span>
      <span className={`text-right ${strong ? "font-semibold" : "font-medium"}`}>
        {children}
      </span>
    </div>
  );
}

export function InstallationQuoteSummary({ job, locale = "en" }: { job: InstallationJob; locale?: CompanyLocale }) {
  const t = summaryText(locale);
  const quote = job.quotes[0];
  const canceled = isInstallationCanceled(job);
  const amounts = job.installationAmounts;
  const extras = quote?.additionalServices ?? [];
  const installationDiscount = Number(amounts?.installationDiscount ?? 0);

  return (
    <div className="p-4">
      <SummaryRow label={t("Installation")}>
        {canceled ? (locale === "es" ? "Cancelada" : "Canceled") : !quote || amounts?.installationBase == null ? t("Pending") : installationDiscount > 0 ? (
          <OriginalPrice amount={Number(amounts.installationBase)} label={t("Before discount")} />
        ) : formatMoney(amounts.installationBase)}
      </SummaryRow>

      {!canceled && quote && (
        <>
          {Number(quote.installationSurcharge ?? 0) > 0 && <SummaryRow label={t("Installation surcharge")}>{formatMoney(Number(quote.installationSurcharge))}</SummaryRow>}
          {extras.length > 0 ? (
            <div className="mt-1 border-t pt-1">
              <p className="py-1.5 text-sm font-semibold">{t("Additional services")}</p>
              <div className="border-l-2 border-slate-200 pl-3">
                {extras.map((service) => (
                  <SummaryRow key={service.serviceId} label={service.name}>
                    {formatMoney(service.amount)}
                  </SummaryRow>
                ))}
              </div>
            </div>
          ) : (
            <SummaryRow label={t("Additional services")}>{t("None included")}</SummaryRow>
          )}
          {installationDiscount > 0 && (
            <SummaryRow label={t("Additional discount · Installation")}>
              <span className="text-emerald-700">−{formatMoney(installationDiscount)}</span>
            </SummaryRow>
          )}
        </>
      )}

      {!canceled && (job.permit ? (
        <div className="mt-1 border-t pt-1">
          <p className="py-1.5 text-sm font-semibold">{t("Permit management")}</p>
          <div className="border-l-2 border-slate-200 pl-3">
            <SummaryRow label={t("Permit Fee")}>
              {amounts?.permitFee == null ? t("Pending") : formatMoney(amounts.permitFee)}
            </SummaryRow>
            <SummaryRow label={t("City Fee")}>
              {amounts?.cityFee == null
                ? t("Pending")
                : formatMoney(amounts.cityFee)}
            </SummaryRow>
          </div>
        </div>
      ) : (
        <SummaryRow label={t("Permit management")}>{t("Not included")}</SummaryRow>
      ))}

      {!canceled && quote && (
        <div className="mt-1 border-t pt-1">
          <SummaryRow label="Total" strong>
            {amounts?.total == null ? t("Pending") : formatMoney(amounts.total)}
          </SummaryRow>
          {job.permit && amounts?.cityFee == null && (
            <p className="mt-1 text-xs font-medium text-amber-800">
              {t("Final total pending City Fee.")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
