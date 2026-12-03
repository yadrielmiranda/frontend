"use client";

import { useEffect, useState } from "react";
import { getEstimateOwnerReport } from "@/app/api/estimates.api";
import type { CompanyLocale } from "@/components/company/company-content";
import { Button } from "@/components/ui/button";
import type { EstimateWithRelations } from "@/lib/types";
import { EstimateReportShell } from "../parts/estimate-report-shell";
import { reportActionText } from "../report-action-text";
import { EstimateViewDealerInternal } from "./estimate-view-dealer-internal";

export function OwnerDealerReport({ estimateId, locale }: { estimateId: number; locale: CompanyLocale }) {
  const t = reportActionText[locale];
  const [estimate, setEstimate] = useState<EstimateWithRelations | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getEstimateOwnerReport(estimateId).then(
      report => { if (active) setEstimate(report); },
      () => { if (active) setFailed(true); },
    );
    return () => { active = false; };
  }, [estimateId, attempt]);

  if (failed) {
    return (
      <div className="flex items-center gap-3" role="alert">
        {t("Could not load the owner's report.")}
        <Button variant="outline" onClick={() => { setFailed(false); setAttempt(value => value + 1); }}>
          {t("Try again")}
        </Button>
      </div>
    );
  }
  if (!estimate) return <p role="status">{t("Loading the owner's report…")}</p>;

  const owner = estimate.user?.username;
  const label = t("Dealer Report");
  return (
    <EstimateReportShell estimate={estimate} locale={locale} showExternalDealerPresentation
      reportLabel={owner ? `${label} · ${owner}` : label} internal>
      <EstimateViewDealerInternal estimate={estimate} locale={locale} isDealer />
    </EstimateReportShell>
  );
}
