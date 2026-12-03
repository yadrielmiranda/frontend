"use client";

import { EstimateWithRelations } from "@/lib/types";
import type { CompanyLocale } from "@/components/company/company-content";
import { PiecesTable } from "../parts/pieces-table";
import { ReportFinancialSummary } from "../parts/report-financial-summary";

type Piece = EstimateWithRelations["pieces"][number];

export function EstimateViewDealerInternal({
  estimate,
  isDealer,
  showYourCost,
  locale = "en",
}: {
  estimate: EstimateWithRelations;
  isDealer: boolean;
  showYourCost?: boolean;
  locale?: CompanyLocale;
}) {
  return (
    <>
      <PiecesTable
        locale={locale}
        pieces={estimate.pieces}
        showDealerMarkup
        getUnitPrice={(p: Piece) => Number(p.price) || 0}
        getOriginalUnitPrice={(p: Piece) =>
          p.promotionSnapshot && p.regularPrice != null
            ? Number(p.regularPrice)
            : undefined
        }
        getSubtotal={(p: Piece) => Number(p.subtotal) || 0}
      />

      <ReportFinancialSummary estimate={estimate} locale={locale} reportKind="dealer" isDealer={isDealer} showYourCost={showYourCost} />
    </>
  );
}
