import type { EstimatePayment } from './types';

export function hasRefundHistory(payment: EstimatePayment): boolean {
  return payment.netPaidBaseAmount != null && Number(payment.refundedAmount) > 0;
}
