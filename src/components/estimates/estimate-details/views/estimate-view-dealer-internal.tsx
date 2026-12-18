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
  // Keep the same owner/viewer projection and respect the existing downstream
  // pricing boundary when a dealer account has changed chains.
  const showDealerCustomerPricing = !isDealer || !estimate.dealerNetwork ||
    (estimate.dealerNetwork.canAssist === true &&
      estimate.materialPricing?.some(column => column.level === "CUSTOMER") === true);

  return (
    <>
      <PiecesTable
        locale={locale}
        pieces={estimate.pieces}
        pieceSummary={estimate.pieceSummary}
        showDealerMarkup
        showDealerCustomerPricing={showDealerCustomerPricing}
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
