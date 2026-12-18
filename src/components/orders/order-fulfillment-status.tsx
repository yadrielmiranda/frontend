import type { CompanyLocale } from "@/components/company/company-content";
import type { OrderWithRelations } from "@/lib/types";
import { hasDeliveryInstallation } from "@/lib/estimate-fulfillment-policy";

const spanish = {
  "—": "—",
  "Payment pending": "Pago pendiente",
  "Payment under review": "Pago en revisión",
  "Awaiting selection": "Por seleccionar",
  "Delivery selected on estimate": "Entrega elegida en el estimado",
  "Pickup selected on estimate": "Recogida elegida en el estimado",
  "Customer pickup": "Recogida en almacén",
  "Factory pickup": "Recogida en fábrica",
  "Delivery": "Entrega",
  "Delivery with installation": "Entrega con instalación",
  "Delivery needs review": "Entrega por revisar",
  "Delivery payment pending": "Pago de entrega pendiente",
  "Delivery awaiting scheduling": "Entrega por programar",
  "Delivery scheduled": "Entrega programada",
  "Delivery completed": "Entrega completada",
} as const;

type FulfillmentLabel = keyof typeof spanish;
type FulfillmentStatus = { label: FulfillmentLabel; scheduledFor?: string | null };

export function fulfillmentLabel(label: FulfillmentLabel, locale: CompanyLocale) {
  return locale === "es" ? spanish[label] : label;
}

// El personal sigue viendo la etapa operativa que puede editar.
export function visibleOrderStatus(order: OrderWithRelations, staff: boolean) {
  const name = order.status?.name ?? "";
  if (!staff && ["COMPANY_DELIVERY", "INSTALLATION_DELIVERY", "UNDECIDED"].includes(order.fulfillmentMethod)) {
    if (name === "Preparing for pickup") return "Preparing materials";
    if (name === "Ready to pick up") return "Materials ready";
  }
  return name;
}

export function fulfillmentStatus(order: OrderWithRelations): FulfillmentStatus {
  const stage = order.status?.name;
  if (stage === "Awaiting release") {
    const schedule = order.paymentSchedule;
    if (schedule?.canRelease || schedule?.materialRevisionPending || schedule?.estimateCanceled) return { label: "—" };
    if (schedule?.refundReviewPending || order.estimate?.payments?.some(p =>
      (p.type === "INSTALLMENT" || p.type === "MATERIAL") && p.refundReviewPending)) {
      return { label: "Payment under review" };
    }
    // El listado solo trae el enlace de cobro. El detalle puede incluir el plan.
    return { label: schedule?.canRelease === false || order.paymentAnchor === "estimate-payment" ? "Payment pending" : "—" };
  }
  if (stage === "Pending" || stage === "In production" || stage === "Canceled" || stage === "Cancelled") {
    return { label: "—" };
  }

  const method = order.fulfillmentMethod;
  const canChoose = stage === "Preparing for pickup" || stage === "Ready to pick up";
  const installationActive = hasDeliveryInstallation(order.estimate?.installationJob ?? order.estimate?.installationSummary);
  if (!installationActive && order.deliveries?.some(item => item.type === "INSTALLATION_OVERRIDE" &&
    item.status !== "CANCELED" && !item.canceledAt && item.status !== "COMPLETED" && !item.completedAt)) {
    return { label: "Delivery needs review" };
  }
  if (method === "CUSTOMER_PICKUP") return { label: "Customer pickup" };
  if (method === "FACTORY_PICKUP") return { label: "Factory pickup" };
  if (method === "UNDECIDED" && canChoose) {
    // La elección del estimado aún requiere confirmación en la orden.
    if (order.estimateFulfillment?.choice === "DELIVERY") return { label: "Delivery selected on estimate" };
    if (order.estimateFulfillment?.choice === "PICKUP") return { label: "Pickup selected on estimate" };
    return { label: "Awaiting selection" };
  }
  if (method !== "COMPANY_DELIVERY" && method !== "INSTALLATION_DELIVERY") return { label: "—" };

  // Las reentregas tienen su propio historial y no sustituyen la entrega principal.
  const installation = method === "INSTALLATION_DELIVERY";
  const delivery = order.deliveries?.find(item =>
    item.status !== "CANCELED" && !item.canceledAt && (installation
      ? item.type === "INSTALLATION_OVERRIDE"
      : item.type === "STANDARD" || item.type === "PRE_DELIVERY"),
  );
  if (delivery?.status === "COMPLETED" || delivery?.completedAt) return { label: "Delivery completed" };
  if (installation && !installationActive) return { label: canChoose ? "Awaiting selection" : "—" };
  if (delivery?.payment?.refundReviewPending) return { label: "Payment under review" };
  if (delivery?.status === "PAYMENT_DUE") return { label: "Delivery payment pending" };
  if (installation) return { label: "Delivery with installation" };
  if (delivery?.status === "READY_TO_SCHEDULE") return { label: "Delivery awaiting scheduling" };
  if (delivery?.status === "SCHEDULED") return { label: "Delivery scheduled", scheduledFor: delivery.scheduledFor };
  return { label: "Delivery" };
}

export function OrderFulfillmentStatus({ order, locale, compact = false }: {
  order: OrderWithRelations;
  locale: CompanyLocale;
  compact?: boolean;
}) {
  const { label, scheduledFor } = fulfillmentStatus(order);
  if (label === "—") return <span className="text-muted-foreground">—</span>;
  const date = scheduledFor ? new Date(scheduledFor) : null;
  const color = label === "Delivery scheduled" ? "text-blue-800"
    : label === "Delivery completed" ? "text-emerald-800"
    : label === "Delivery payment pending" || label === "Payment pending" || label === "Payment under review" || label === "Delivery needs review"
      ? "text-amber-800" : "text-slate-700";

  return (
    <div className={`flex flex-col gap-0.5 whitespace-normal ${compact ? "mx-auto max-w-44 text-center text-xs" : "text-sm"} ${color}`}>
      <span className="font-semibold">{fulfillmentLabel(label, locale)}</span>
      {date && Number.isFinite(date.getTime()) && (
        <time dateTime={date.toISOString()} className={`font-medium tabular-nums ${compact ? "whitespace-nowrap" : ""}`} suppressHydrationWarning>
          {new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", {
            dateStyle: compact ? "medium" : "full", timeStyle: "short",
          }).format(date)}
        </time>
      )}
    </div>
  );
}
