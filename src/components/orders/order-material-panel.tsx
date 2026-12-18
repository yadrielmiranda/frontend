import type { CompanyLocale } from "@/components/company/company-content";
import { summaryText } from "@/lib/estimate-financial-language";
import { OriginalPrice } from "@/components/promotions/promotion-price";
import { formatMoney } from "@/lib/formatters";
import type { OrderWithRelations } from "@/lib/types";

export function OrderMaterialPanel({ order, locale = "en" }: { order: OrderWithRelations; locale?: CompanyLocale }) {
  const t = summaryText(locale);
  const amounts = order.orderMaterialAmounts;
  if (!amounts) return null;
  const discount = Number(amounts.promotionDiscount);
  const manualNetDiscount = Number(amounts.manualNetDiscount);

  return (
    <section className="min-w-0 overflow-hidden rounded-lg border bg-white">
      <h2 className="bg-slate-50 px-4 py-3 text-sm font-semibold">{t("Materials")}</h2>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 p-4 text-sm">
        {discount > 0 && <><span>{t("Before promotion")}</span><span className="text-right"><OriginalPrice amount={Number(amounts.beforePromotion)} label={t("Before promotion")} /></span><span>{t("Promotion discount")}</span><span className="text-right text-red-700">−{formatMoney(discount)}</span></>}
        {manualNetDiscount > 0 && discount === 0 && <><span>{t("Before additional discount")}</span><span className="text-right"><OriginalPrice amount={Number(amounts.beforeDiscount)} label={t("Before discount")} /></span></>}
        {manualNetDiscount > 0 && <><span>{t("Additional discount")}</span><span className="text-right text-emerald-700">−{formatMoney(manualNetDiscount)}</span></>}
        <span className="text-muted-foreground">
          {manualNetDiscount > 0 ? t("Subtotal after discount") : amounts.customer
            ? t("Customer material subtotal")
            : t("Material subtotal")}
        </span>
        <span className="text-right font-medium">
          {formatMoney(amounts.subtotal)}
        </span>

        <span className="text-muted-foreground">
          {t("Sales Tax")} ({amounts.taxPercent}%)
        </span>
        <span className="text-right font-medium">{formatMoney(amounts.taxAmount)}</span>

        <strong className="border-t pt-2">{t("Material total")}</strong>
        <strong className="border-t pt-2 text-right">
          {formatMoney(amounts.total)}
        </strong>
      </div>
    </section>
  );
}
