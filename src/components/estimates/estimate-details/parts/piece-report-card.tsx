"use client";

import { PieceDiagram } from "@/components/piece-diagram";
import { resolveMuntinForDiagram } from "@/components/piece-diagram/muntin-data";
import { PromotionPrice } from "@/components/promotions/promotion-price";
import type { ReactNode } from "react";
import type { EstimateWithRelations } from "@/lib/types";
import type { CompanyLocale } from "@/components/company/company-content";
import { pieceListText } from "../../piece-list-language";

import { buildPieceReportDetails } from "./piece-decription";
import { pieceHasSolidGarageDesign } from "../../piece-garage-design";

type PieceWithRelations = EstimateWithRelations["pieces"][number];

type PieceReportCardProps = {
  piece: PieceWithRelations;
  displayMark: string;
  locale?: CompanyLocale;
  showDealerMarkup?: boolean;
  showDealerCustomerPricing?: boolean;
} & (
  | {
      showPrices: false;
      unitPrice?: never;
      originalUnitPrice?: never;
      originalSubtotal?: never;
      subtotal?: never;
    }
  | {
      showPrices?: true;
      unitPrice: number;
      originalUnitPrice?: number;
      originalSubtotal?: string | null;
      subtotal: number;
    }
);

function PieceReportDiagram({
  piece,
  displayMark,
  locale,
}: {
  piece: PieceWithRelations;
  displayMark: string;
  locale: CompanyLocale;
}) {
  const diagramMetadata = piece.diagramMetadata;
  const hasSolidDesign = pieceHasSolidGarageDesign(piece, piece.syst);

  return (
    <div
      className="flex h-[205px] w-full items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100 p-2 lg:h-[195px]"
      aria-label={locale === "es" ? `Diagrama de ${displayMark}` : `Diagram for ${displayMark}`}
    >
      <div className="h-full w-full" data-piece-diagram-id={piece.id}>
        <PieceDiagram
          variant="report"
          locale={locale}
          diagramFamily={piece.prod?.diagramFamily}
          systemName={piece.syst?.name}
          brandName={piece.bran?.name}
          configuration={piece.conf?.conf}
          diagramSpec={piece.conf?.diagramSpec}
          dimensionMode={diagramMetadata?.dimensionMode ?? "STANDARD"}
          piece={piece}
          frenchDoorDesignKey={piece.doorDesignSnapshot?.artworkKey}
          garageMaxSectionHeightIn={diagramMetadata?.garageMaxSectionHeightIn ?? piece.syst?.garageMaxSectionHeightIn}
          muntin={resolveMuntinForDiagram(piece.pieceMuntin)}
          frameColorHex={piece.fColor?.hexCode}
          glassTintHex={hasSolidDesign ? null : piece.tin?.hexCode}
          hasCoating={!hasSolidDesign && (diagramMetadata?.hasCoating ?? false)}
          hasPrivacy={!hasSolidDesign && (diagramMetadata?.hasPrivacy ?? false)}
          screenEnabled={Boolean(piece.screen)}
          activeOptionName={piece.activeOption?.name}
          preparationOptionName={piece.preparationOption?.name}
          showDimensions={false}
          className="h-full w-full"
        />
      </div>
    </div>
  );
}

function PriceRow({
  label,
  value,
  strong = false,
  success = false,
  highlight = false,
}: {
  label: string;
  value: ReactNode;
  strong?: boolean;
  success?: boolean;
  highlight?: boolean;
}) {
  const valueClassName = success
    ? strong
      ? "whitespace-nowrap text-right text-xl font-bold tabular-nums text-emerald-700"
      : "whitespace-nowrap text-right text-sm font-semibold tabular-nums text-emerald-700"
    : strong
      ? "whitespace-nowrap text-right text-base font-bold tabular-nums text-black"
      : "whitespace-nowrap text-right text-sm font-semibold tabular-nums text-black";

  return (
    <div className={`flex items-baseline justify-between gap-3 ${highlight ? "rounded-md bg-emerald-50 px-2 py-1.5" : ""}`}>
      <span
        className={`min-w-0 text-[10px] font-bold uppercase tracking-wide ${
          success ? "text-emerald-700" : "text-black"
        }`}
      >
        {label}
      </span>
      <span className={valueClassName}>{value}</span>
    </div>
  );
}

function savedReportAmount(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !value.trim()) return null;
  const price = Number(value);
  return Number.isFinite(price) ? price : null;
}

export function PieceReportCard(props: PieceReportCardProps) {
  const { piece, displayMark, locale = "en" } = props;
  const t = pieceListText(locale);
  const details = buildPieceReportDetails(piece, locale);
  const showPrices = props.showPrices !== false;
  const dealerMarkup = piece.dealerMarkup == null ? null : Number(piece.dealerMarkup);
  const dealerPricing = showPrices && props.showDealerCustomerPricing === true;
  const customerUnitPrice = dealerPricing ? savedReportAmount(piece.customerPrice) : null;
  const customerSubtotal = dealerPricing ? savedReportAmount(piece.customerSubtotal) : null;
  const multipleUnits = piece.qty > 1;
  const es = locale === "es";

  return (
    <article
      className="relative break-inside-avoid-page overflow-hidden rounded-xl border border-slate-200 bg-white [page-break-inside:avoid]"
      data-estimate-piece-card={piece.id}
    >
      <div className={`grid grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)_var(--piece-price-width)] ${dealerPricing ? "[--piece-price-width:268px]" : "[--piece-price-width:220px]"}`}>
        <div className="p-3">
          <span
            className="mb-0.5 inline-flex min-w-12 items-center justify-center rounded-md bg-[var(--report-brand-color)] px-3 py-1.5 text-center text-xs font-bold text-[var(--report-brand-contrast)]"
            data-piece-mark-badge
          >
            {displayMark}
          </span>
          <PieceReportDiagram piece={piece} displayMark={displayMark} locale={locale} />
        </div>

        <div className="min-w-0 px-4 pb-4 pt-1 lg:py-4">
          <h4 className="text-lg font-bold leading-tight text-black">
            {details.productName}
          </h4>
          {details.systemLine ? (
            <p className="mt-1 text-sm font-bold text-[var(--report-brand-color)]">
              {details.systemLine}
            </p>
          ) : null}

          <p className="mt-4 text-sm font-bold leading-snug text-black">
            {details.summaryLine}
          </p>
          <div className="mt-1.5 space-y-1">
            {details.detailLines.map((line) => (
              <p key={line} className="text-xs leading-snug text-black">
                {line}
              </p>
            ))}
          </div>
        </div>

        <div className={`flex flex-col border-t border-slate-200 bg-white px-4 py-4 lg:justify-between lg:border-l lg:border-t-0 ${dealerPricing ? "gap-3" : "gap-5 lg:gap-0"}`}>
          <PriceRow label={t("Qty")} value={piece.qty} />
          {showPrices ? (
            <>
              <PriceRow
                label={dealerPricing ? (es ? "Costo unitario del dealer" : "Dealer unit cost") : (es ? t("Unit price") : "Unit Price")}
                value={
                  <PromotionPrice
                    locale={locale}
                    amount={props.unitPrice}
                    originalAmount={props.originalUnitPrice}
                  />
                }
              />
              {props.showDealerMarkup ? (
                <PriceRow
                  label={t("Markup")}
                  value={
                    dealerMarkup !== null && Number.isFinite(dealerMarkup)
                      ? `${(dealerMarkup * 100).toFixed(2)}%`
                      : "—"
                  }
                />
              ) : null}
              {dealerPricing ? (
                <>
                  {multipleUnits ? (
                    <PriceRow
                      label={es ? "Precio unitario al cliente" : "Customer unit price"}
                      value={customerUnitPrice === null ? "—" : <PromotionPrice locale={locale} amount={customerUnitPrice} />}
                    />
                  ) : null}
                  <PriceRow
                    label={es ? "Subtotal al cliente" : "Customer subtotal"}
                    value={customerSubtotal === null ? "—" : <PromotionPrice locale={locale} amount={customerSubtotal} />}
                    strong
                    success
                    highlight
                  />
                </>
              ) : (
                <PriceRow
                  label="Subtotal"
                  value={
                    <PromotionPrice
                      locale={locale}
                      amount={props.subtotal}
                      originalAmount={
                        props.originalUnitPrice == null || props.originalSubtotal == null
                          ? undefined
                          : Number(props.originalSubtotal)
                      }
                    />
                  }
                  strong
                  success
                />
              )}
            </>
          ) : null}
        </div>
      </div>
    </article>
  );
}
