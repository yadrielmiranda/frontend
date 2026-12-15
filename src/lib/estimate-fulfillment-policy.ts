import type { EstimateFulfillment } from "@/app/api/estimate-fulfillment.api";
import type { EstimatePayment } from "@/lib/types";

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
export function fulfillmentDeliveryTotal(data?: Pick<EstimateFulfillment, "choice" | "pricing"> | null) {
  const total = data?.choice === "DELIVERY" ? Number(data.pricing?.total ?? 0) : 0;
  return Number.isFinite(total) && total >= 0 ? total : 0;
}
