import type { PaymentSchedule, PaymentScheduleRow } from "./payment-plan";

import type { PaymentQuote } from "@/app/api/payments.api";

export function paymentAmountCents(value: string): number | null {
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(value.trim())) return null;
  const cents = Math.round(Number(value) * 100);
  return Number.isSafeInteger(cents) ? cents : null;
}

export type CustomPaymentAllocation = { row: PaymentScheduleRow; amount: number; remaining: number };

export function previewCustomPayment(schedule: PaymentSchedule | null | undefined, input: string, quote?: PaymentQuote | null) {
  const maximum = paymentAmountCents(schedule?.fullBalance?.amount ?? "");
  const available = Boolean(maximum && maximum > 0 && !schedule?.estimateCanceled
    && !schedule?.materialRevisionPending && !schedule?.refundReviewPending);
  const amountCents = paymentAmountCents(input);
  const error: string | null = !available ? "A custom payment is not available for this project balance."
    : amountCents == null || amountCents <= 0 ? "Enter an amount greater than zero with up to two decimal places."
    : amountCents > maximum! ? "The amount cannot exceed the outstanding project balance." : null;
  const allocations: CustomPaymentAllocation[] = [];
  if (!error && quote && Number(quote.amountBeforeCredit ?? quote.baseAmount) === Number(input)) {
    for (const item of quote.items) {
      const row = schedule?.rows.find(row => row.sequence === item.sequence);
      if (item.type !== "INSTALLMENT" || !row || !schedule?.fullBalance?.sequences.includes(item.sequence)) break;
      allocations.push({ row, amount: Number(item.baseAmount), remaining: Number(item.remaining) });
    }
  }
  const valid = !!quote && allocations.length > 0 && allocations.length === quote.items.length;
  return {
    available, valid, error, amount: amountCents == null ? 0 : amountCents / 100,
    maximum: (maximum ?? 0) / 100, allocations: valid ? allocations : [],
    cityFeeAmount: Number(quote?.cityFeeAmount ?? 0),
    cityFeeKey: valid && quote.cityFeeAmount != null ? quote.confirmation : "",
  };
}
