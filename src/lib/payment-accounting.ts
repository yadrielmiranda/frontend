import type { EstimatePayment } from './types';

export function paidPrincipal(payment: EstimatePayment): number {
  return Number(payment.netPaidBaseAmount ?? (payment.status === 'PAID' ? payment.baseAmount : 0));
}
export function hasRefundHistory(payment: EstimatePayment): boolean {
  return payment.netPaidBaseAmount != null && Number(payment.refundedAmount) > 0;
}
