import type { EstimateFulfillment } from "@/app/api/estimate-fulfillment.api";
import type { Estimate, EstimateFulfillmentSummary, EstimatePayment, EstimateWithRelations, InstallationJob, OrderDelivery } from "@/lib/types";

type DeliveryInstallation = Pick<InstallationJob, "status" | "canceledAt"> | null | undefined;

export function hasDeliveryInstallation(job: DeliveryInstallation) {
  return Boolean(job && job.status !== "CANCELED" && !job.canceledAt);
}

export function requiresInstallationDeliveryReview(
  delivery: Pick<OrderDelivery, "type" | "status" | "canceledAt">,
  job: DeliveryInstallation,
) {
  return delivery.type === "INSTALLATION_OVERRIDE" &&
    (!hasDeliveryInstallation(job) || delivery.status === "CANCELED" || !!delivery.canceledAt);
}

export type FulfillmentState = {
  data: EstimateFulfillment | null;
  loading: boolean;
  saving: boolean;
  error: boolean;
};
export function hasFulfillmentPaymentHistory(payments: EstimatePayment[] = []) {
  return payments.some(payment => payment.status === "PAID" || payment.status === "REFUNDED" ||
    payment.paidAt || payment.receipts?.length || Number(payment.netPaidBaseAmount) > 0 ||
    Number(payment.refundedAmount) > 0 || Number(payment.refundCreditAmount) > 0 || payment.refundReviewPending);
}
export function isEstimatePaymentLocked(estimate: Pick<Estimate, "materialPaymentLocked" | "payments" | "status">) {
  const payments = estimate.payments ?? [];
  // Recalculating an expired estimate also checks non-material payments.
  if (estimate.status?.name === "Expired" && payments.some(p => p.status === "PAID" || p.stripeSessionId)) return true;
  // The server evaluates receipts before hiding financial data from non-paying dealers.
  if (estimate.materialPaymentLocked != null) return estimate.materialPaymentLocked;
  const material = payments.filter(p => p.type === "MATERIAL" || p.type === "INSTALLMENT");
  return hasFulfillmentPaymentHistory(material) || material.some(p => p.stripeSessionId);
}
export function canManageEstimateFulfillment(input: {
  currentUserId?: number;
  estimateOwnerId?: number;
  isAdmin?: boolean;
  canPay?: boolean;
  canRecordManualPayment?: boolean;
}) {
  return Boolean(input.currentUserId && (input.currentUserId === input.estimateOwnerId
    || input.isAdmin || input.canPay || input.canRecordManualPayment));
}
export function fulfillmentBlocksPayment(state?: FulfillmentState) {
  return Boolean(state && (state.loading || state.saving || state.error
    || state.data?.eligible && !(state.data.locked && !state.data.choice) && (!state.data.choice ||
      state.data.choice !== "INSTALLATION" && !state.data.revision)));
}
export function fulfillmentForSummary(
  estimate?: Pick<EstimateWithRelations, "order" | "fulfillmentSummary">,
  live?: EstimateFulfillment | null,
): EstimateFulfillmentSummary | null {
  if (estimate?.order) return null;
  if (live?.choice) return { choice: live.choice, deliveryTotal: live.pricing?.total ?? null };
  // Clearing an editable selection overrides the estimate loaded before the cancellation.
  if (live?.eligible) return null;
  return estimate?.fulfillmentSummary ?? null;
}

export function fulfillmentDeliveryTotal(data?: EstimateFulfillmentSummary | Pick<EstimateFulfillment, "choice" | "pricing"> | null) {
  if (data?.choice !== "DELIVERY") return 0;
  const total = Number("deliveryTotal" in data ? data.deliveryTotal : data.pricing?.total);
  return Number.isFinite(total) && total >= 0 ? total : 0;
}
