import { apiFetch } from "./_base";
import type {
  OrderExtraCharge,
  OrderDelivery,
  DeliveryType,
  Order,
  OrderWithRelations,
  UpdateOrderData,
  OrderStatus,
} from "../../lib/types";

/**
 * Obtiene todas las órdenes (SSR opcional con token).
 */
export function getOrders() {
  return apiFetch<OrderWithRelations[]>("/api/orders", {
    cache: "no-store",
    timeoutMs: 15000,
  });
}

/**
 * Obtiene una sola orden por su ID (SSR opcional con token).
 */
export function getOrder(id: number) {
  return apiFetch<OrderWithRelations>(`/api/orders/${id}`, {
    cache: "no-store",
  });
}

/**
 * Actualiza una orden (principalmente el estado).
 */
export function updateOrder(id: number, data: UpdateOrderData) {
  return apiFetch<OrderWithRelations>(`/api/orders/${id}`, {
    method: "PATCH",
    body: data,
  });
}

/**
 * Obtiene los posibles estados de una orden (SSR opcional con token).
 */
export function getOrderStatuses() {
  return apiFetch<OrderStatus[]>("/api/orders/statuses");
}

export type CreateOrderExtraChargeInput = {
  notes?: string;
  lines: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    taxable?: boolean;
  }>;
};

export type ExtraChargeLinePreview =
  | { subtotal: string }
  | { error: "ZERO_SUBTOTAL" | "AMOUNT_TOO_LARGE" };

export function previewOrderExtraChargeSubtotals(
  lines: Array<{ quantity: number; unitPrice: number }>,
) {
  return apiFetch<{ lines: ExtraChargeLinePreview[] }>("/api/orders/extra-charges/preview-subtotals", {
    method: "POST",
    body: { lines },
    timeoutMs: 5000,
  });
}

export function createOrderExtraCharge(
  orderId: number,
  data: CreateOrderExtraChargeInput,
) {
  return apiFetch<OrderExtraCharge>(`/api/orders/${orderId}/extra-charges`, {
    method: "POST",
    body: data,
  });
}

export function respondOrderExtraCharge(
  chargeId: number,
  decision: "APPROVE" | "REJECT",
  comment?: string,
) {
  return apiFetch<OrderExtraCharge>(
    `/api/orders/extra-charges/${chargeId}/respond`,
    {
      method: "POST",
      body: { decision, comment },
    },
  );
}

export function selectOrderPickup(orderId: number) {
  return apiFetch<{
    order: Order;
    canceledDelivery: OrderDelivery | null;
  }>(`/api/orders/${orderId}/fulfillment/pickup`, { method: "POST" });
}

export function selectOrderFactoryPickup(orderId: number) {
  return apiFetch<{
    order: Order;
    canceledDelivery: OrderDelivery | null;
  }>(`/api/orders/${orderId}/fulfillment/factory-pickup`, { method: "POST" });
}

export function completeOrderPickup(orderId: number) {
  return apiFetch<Order>(`/api/orders/${orderId}/fulfillment/pickup/complete`, {
    method: "POST",
  });
}

export type CreateOrderDeliveryInput = {
  confirmedQuoteKey?: string;
  acceptedFulfillmentRevision?: string;
  confirmedLocation?: import("@/lib/types").AddressLocation;
  type?: DeliveryType;
  street?: string;
  addressLine2?: string | null;
  city?: string;
  state?: string;
  postalCode?: string;
  taxable?: boolean;
  internalReason?: string;
};

export type OrderDeliveryQuoteConfirmation = {
  confirmationKey: string;
  quote: {
    destination: import("@/lib/types").InstallationAddress;
    total: string | number;
  };
};

export function getOrderDeliveryQuoteConfirmation(error: unknown): OrderDeliveryQuoteConfirmation | null {
  if (!error || typeof error !== "object" || !("status" in error) || error.status !== 400 || !("data" in error)) return null;
  const response = error.data as Partial<OrderDeliveryQuoteConfirmation> & { code?: string } | null;
  if (response?.code !== "DELIVERY_QUOTE_CONFIRMATION_REQUIRED" || !response.confirmationKey) return null;
  const quote = response.quote;
  if (!quote?.destination?.street || quote.total == null || quote.total === "" || !Number.isFinite(Number(quote.total))) return null;
  return { confirmationKey: response.confirmationKey, quote };
}

export function createOrderDelivery(
  orderId: number,
  data: CreateOrderDeliveryInput,
) {
  return apiFetch<OrderDelivery>(`/api/orders/${orderId}/deliveries`, {
    method: "POST",
    body: data,
  });
}

export function scheduleOrderDelivery(
  deliveryId: number,
  scheduledFor: string,
  expectedUpdatedAt?: string,
) {
  return apiFetch<OrderDelivery>(
    `/api/orders/deliveries/${deliveryId}/schedule`,
    { method: "PATCH", body: { scheduledFor, ...(expectedUpdatedAt && { expectedUpdatedAt }) } },
  );
}

export function completeOrderDelivery(deliveryId: number) {
  return apiFetch<OrderDelivery>(
    `/api/orders/deliveries/${deliveryId}/complete`,
    { method: "POST" },
  );
}
