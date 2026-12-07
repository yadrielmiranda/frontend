import type { ProfitRules } from "@/app/api/company-profits.api";
import type { Locale } from "./statement";

export const initialProfitRules: ProfitRules = {
  materialImpactBps: 5000, authenticYadrielBps: 5000, installationImpactBps: 10000,
};

export function rulePercent(bps: number, locale: Locale) {
  return new Intl.NumberFormat(locale === "es" ? "es-US" : "en-US", {
    style: "percent", maximumFractionDigits: 2,
  }).format(bps / 10000);
}

export function MaterialRule({ rules, locale }: { rules: ProfitRules; locale: Locale }) {
  const pct = (bps: number) => rulePercent(bps, locale);
  return <div className="space-y-0.5">
    <p>Impact Plus {pct(rules.materialImpactBps)} · Authentic {pct(10000 - rules.materialImpactBps)}</p>
    <p className="text-muted-foreground">{locale === "es" ? "Del subtotal Authentic" : "Of the Authentic subtotal"} ·
      {" "}Yadriel {pct(rules.authenticYadrielBps)} · Anthony {pct(10000 - rules.authenticYadrielBps)}</p>
  </div>;
}
