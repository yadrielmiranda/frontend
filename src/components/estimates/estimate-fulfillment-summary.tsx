import type { EstimateFulfillment } from "@/app/api/estimate-fulfillment.api";
import { formatMoney } from "@/lib/formatters";
import { fulfillmentCopy } from "./estimate-fulfillment-copy";

export function EstimateFulfillmentSummary({ selection, locale = "en" }: {
  selection?: { choice: EstimateFulfillment["choice"]; deliveryTotal: string | null } | null;
  locale?: keyof typeof fulfillmentCopy;
}) {
  if (!selection?.choice) return null;
  const copy = fulfillmentCopy[locale];
  const label = selection.choice === "INSTALLATION" ? copy.installation : selection.choice === "DELIVERY" ? copy.delivery : copy.pickup;
  return <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm" aria-label={copy.selected}>
    <div className="flex flex-wrap justify-between gap-2 font-semibold"><span>{label}</span>
      {selection.choice === "DELIVERY" && selection.deliveryTotal != null && <span>{formatMoney(selection.deliveryTotal)}</span>}
    </div>
    <p className="mt-1 text-slate-600">{selection.choice === "INSTALLATION" ? copy.included
      : selection.choice === "PICKUP" ? copy.freePickup : copy.chargedLater}</p>
  </div>;
}
