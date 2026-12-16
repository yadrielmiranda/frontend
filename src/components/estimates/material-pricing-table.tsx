import type { ReactNode } from "react";
import type { CompanyLocale } from "@/components/company/company-content";
import { OriginalPrice } from "@/components/promotions/promotion-price";
import { summaryText } from "@/lib/estimate-financial-language";
import { formatMoney } from "@/lib/formatters";
import type { MaterialPricingColumn } from "@/lib/material-pricing";

const levelLabels = { DEALER: "Dealer", SUBDEALER: "Subdealer", DISTRIBUTOR: "Distributor" } as const;

export function materialProjectCostLabel(locale: CompanyLocale, owner?: MaterialPricingColumn, includesDelivery = false) {
  const t = summaryText(locale);
  if (!owner || owner.isYourCost) return t(includesDelivery ? "Your Project Cost Including Delivery" : "Your Project Cost");
  const level = owner.level === "CUSTOMER" ? t("Customer") : t(levelLabels[owner.level]);
  return `${t(includesDelivery ? "Project Cost Including Delivery" : "Project cost")} · ${owner.name || level}`;
}

export function MaterialPricingTable({ locale, columns, pending = false, showYourCost = false }: {
  locale: CompanyLocale;
  columns: MaterialPricingColumn[];
  pending?: boolean;
  showYourCost?: boolean;
}) {
  const t = summaryText(locale);
  const money = (value: string | null | undefined) =>
    value == null || !Number.isFinite(Number(value)) ? t("Not recorded") : formatMoney(Number(value));
  const row = (label: string, cell: (column: MaterialPricingColumn) => ReactNode, strong = false) => (
    <tr className={strong ? "border-t bg-slate-50/60 font-semibold" : "border-t"}>
      <th scope="row" className={`px-4 py-2.5 text-left ${strong ? "font-semibold" : "font-normal text-muted-foreground"}`}>{label}</th>
      {columns.map(column => (
        <td key={column.level} className="px-4 py-2.5 text-right tabular-nums">
          {pending ? "—" : cell(column)}
        </td>
      ))}
    </tr>
  );
  const hasPromotion = !pending && columns.some(column => Number(column.promotionDiscount) > 0);
  const hasDiscount = !pending && columns.some(column => Number(column.discount) > 0);
  return (
    <div className="min-w-0 overflow-x-auto rounded-lg border print:overflow-visible">
      <table aria-label={t("Material pricing")} className="w-full text-sm print:table-fixed print:text-[10px] print:[&_th]:min-w-0 print:[&_th]:px-2 print:[&_td]:px-2">
        <thead className="bg-slate-50">
          <tr>
            <th scope="col" className="min-w-32 px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">{t("Material pricing")}</th>
            {columns.map(column => (
              <th key={column.level} scope="col" className="min-w-28 px-4 py-3 text-right align-top">
                {showYourCost && column.isYourCost ? (
                  <span className="block font-semibold text-slate-900">{t("Your Cost")}</span>
                ) : (
                  <>
                    <span className="block font-semibold text-slate-900">{column.level === "CUSTOMER" ? t("Customer") : t(levelLabels[column.level])}</span>
                    {column.name && <span className="block break-words text-xs font-normal text-slate-600">{column.name}</span>}
                  </>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {pending && <tr className="border-t"><td colSpan={columns.length + 1} className="px-4 py-2 text-xs text-slate-600" role="status">{t("Pending")}</td></tr>}
          {hasPromotion && row(t("Before promotion"), column =>
            Number(column.promotionDiscount) > 0 && column.beforePromotion != null ? <OriginalPrice amount={Number(column.beforePromotion)} label={t("Before promotion")} /> : money(column.beforeDiscount ?? column.subtotal))}
          {hasPromotion && row(t("Promotion discount"), column =>
            Number(column.promotionDiscount) > 0 ? `−${money(column.promotionDiscount)}` : "—")}
          {hasDiscount && row(t("Before additional discount"), column =>
            column.beforeDiscount != null ? <OriginalPrice amount={Number(column.beforeDiscount)} label={t("Before discount")} /> : money(column.subtotal))}
          {hasDiscount && row(t("Additional discount"), column =>
            Number(column.discount) > 0 ? `−${money(column.discount)}` : "—")}
          {row(t("Material subtotal"), column => money(column.subtotal))}
          {row(t("Sales Tax"), column => <>
            <span className="block">{money(column.taxAmount)}</span>
            {column.taxRate != null && <span className="block text-[11px] text-muted-foreground">{(Number(column.taxRate) * 100).toFixed(2)}%</span>}
          </>)}
          {row(t("Material total"), column => money(column.total), true)}
        </tbody>
      </table>
    </div>
  );
}
