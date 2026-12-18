"use client";

import type { ColumnDef } from "@tanstack/react-table";
import type { Estimate, EstimateInstallationReportSummary } from "@/lib/types";
import { formatMoney } from "@/lib/formatters";
import type { CompanyLocale } from "@/components/company/company-content";

type EstimateCosts = Pick<Estimate, "listAmounts" | "installationJob"> & {
  installationSummary?: EstimateInstallationReportSummary | null;
};

export function getEstimateCostColumns<T>(getEstimate: (row: T) => EstimateCosts, locale: CompanyLocale = "en"): ColumnDef<T>[] {
  const spanish = locale === "es";
  return [
    {
      id: "priceT",
      accessorFn: (item) => Number(getEstimate(item).listAmounts?.material),
      header: () => <div className="text-center">Material</div>,
      cell: ({ row }) => <div className="whitespace-nowrap text-center font-medium tabular-nums">{formatMoney(row.getValue<number>("priceT"))}</div>,
    },
    {
      id: "taxAmount",
      accessorFn: (item) => Number(getEstimate(item).listAmounts?.tax),
      header: () => <div className="text-center">{spanish ? "Impuesto" : "Tax"}</div>,
      cell: ({ row }) => <div className="whitespace-nowrap text-center font-medium tabular-nums">{formatMoney(row.getValue<number>("taxAmount"))}</div>,
    },
    {
      id: "installationAmount",
      accessorFn: (item) => {
        const amount = getEstimate(item).listAmounts?.services;
        return amount == null ? null : Number(amount);
      },
      header: () => <div className="whitespace-nowrap text-center">{spanish ? "Instalación y servicios" : "Installation & services"}</div>,
      cell: ({ row }) => {
        const estimate = getEstimate(row.original);
        const summary = estimate.installationSummary;
        const amount = row.getValue<number | null>("installationAmount");
        const hasInstallation = Boolean(estimate.installationJob && estimate.installationJob.status !== "CANCELED");
        const preliminary = summary && (summary.quoteStatus !== "APPROVED" || summary.status === "DEPOSIT_PAYMENT_PENDING");
        return (
          <div className="whitespace-nowrap text-center tabular-nums">
            <span className="font-medium">{amount == null
              ? (hasInstallation ? (spanish ? "Pendiente" : "Pending") : (spanish ? "No incluida" : "Not included"))
              : formatMoney(amount)}</span>
            {amount != null && preliminary && <p className="text-xs text-slate-500">{spanish ? "Preliminar" : "Preliminary"}</p>}
            {summary?.permitIncluded && summary.cityFee == null && <p className="text-xs text-amber-700">{spanish ? "Tasa municipal pendiente" : "City Fee pending"}</p>}
          </div>
        );
      },
    },
  ];
}
