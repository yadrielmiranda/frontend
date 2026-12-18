"use client";

import React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { CompanyLocale } from "@/components/company/company-content";
import type { EstimatePieceSummary } from "@/lib/types";
import { pieceListText } from "./piece-list-language";

interface PiecesBreakdownBarProps {
  locale?: CompanyLocale;
  summary?: EstimatePieceSummary;
}

export function PiecesBreakdownBar({
  locale = "en",
  summary,
}: PiecesBreakdownBarProps) {
  if (!summary) return null;
  const t = pieceListText(locale);
  return (
    <div>
      <div className="flex justify-between items-center mb-2">
        <Label>{locale === "es" ? "Desglose de piezas" : "Pieces Breakdown"}</Label>
        <div className="flex items-center gap-2">
          <Label className="text-sm font-medium">{locale === "es" ? "Cantidad" : "Qty"}</Label>
          <Input
            aria-label={locale === "es" ? "Total de piezas" : "Total pieces"}
            value={summary.totalUnits}
            readOnly
            className="font-bold text-center cursor-not-allowed border-dashed bg-white w-20 h-8"
          />
        </div>
      </div>

      <div className="p-3 border rounded-md bg-slate-100 min-h-[40px] text-sm font-mono flex items-center flex-wrap gap-x-4 gap-y-2">
        {summary.groups.length > 0 ? (
          summary.groups
            .map(({ name, qty }) => `${name ?? t("Product")}: ${qty}`)
            .join(" | ")
        ) : (
          <span className="text-gray-500 italic">{locale === "es" ? "Aún no hay piezas calculadas." : "No calculated pieces yet."}</span>
        )}
      </div>
    </div>
  );
}
