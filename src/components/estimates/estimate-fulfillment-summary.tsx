import type { EstimateFulfillmentSummary as Selection } from "@/lib/types";
import { formatMoney } from "@/lib/formatters";
import { fulfillmentCopy } from "./estimate-fulfillment-copy";

export function EstimateFulfillmentSummary({ selection, locale = "en", variant = "checkout" }: {
  selection?: Selection | null;
  locale?: keyof typeof fulfillmentCopy;
  variant?: "checkout" | "report" | "total";
}) {
  if (!selection?.choice) return null;
  const copy = fulfillmentCopy[locale];
  if (variant === "total" && selection.choice === "DELIVERY") {
    return <p className="text-sm text-slate-600">{copy.deliveryNotice}</p>;
  }
  const label = selection.choice === "INSTALLATION" ? copy.installation : selection.choice === "DELIVERY" ? copy.delivery : copy.pickup;
  return <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm" aria-label={copy.selected}>
    <div className="flex flex-wrap justify-between gap-2 font-semibold"><span>{label}</span>
      {selection.choice === "DELIVERY" && selection.deliveryTotal != null && <span>{formatMoney(selection.deliveryTotal)}</span>}
    </div>
    <p className="mt-1 text-slate-600">{selection.choice === "INSTALLATION" ? copy.included
      : selection.choice === "PICKUP" ? copy.freePickup
      : variant === "checkout" ? copy.chargedLater : copy.deliveryNotice}</p>
  </div>;
}
