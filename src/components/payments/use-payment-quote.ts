"use client";

import { useEffect, useState } from "react";
import { previewPayment, type PaymentQuote, type PaymentQuoteRequest } from "@/app/api/payments.api";

type Result = { key: string; quote: PaymentQuote | null; error: unknown };

/** Never render a previous amount for a different selection, even during the debounce. */
export function usePaymentQuote(request: PaymentQuoteRequest | null, revisionKey = "") {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const payload = request && JSON.stringify(request);
  const key = JSON.stringify([payload, revisionKey, attempt]);
  useEffect(() => {
    if (!payload) {
      setResult(null);
      return;
    }
    let active = true;
    const selection: PaymentQuoteRequest = JSON.parse(payload);
    const fetchQuote = async () => {
      try {
        const quote = await previewPayment(selection);
        // A credit request may never silently turn into a full card charge, or vice versa.
        const requested = "applyAccountCredit" in selection && !!selection.applyAccountCredit;
        const applied = Number(quote?.accountCreditApplied) > 0;
        if (!quote?.confirmation || !quote.items?.length ||
            ![quote.baseAmount, quote.surchargeAmount, quote.totalAmount,
              quote.amountBeforeCredit ?? "0.00", quote.accountCreditAvailable ?? "0.00",
              quote.accountCreditApplied ?? "0.00"].every(value => /^\d+\.\d{2}$/.test(value)) ||
            (requested && !applied) ||
            (applied && (!quote.amountBeforeCredit || "token" in selection || selection.manual ||
              (!requested && !quote.checkoutStarted)))) {
          throw new Error("The selected balance changed. Refresh and review the updated amount before payment.");
        }
        if (active) setResult({ key, quote, error: null });
      } catch (error) {
        if (active) setResult({ key, quote: null, error });
      }
    };
    const timer = setTimeout(fetchQuote, selection.customAmount === undefined ? 0 : 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [payload, key]);
  const current = payload && result?.key === key ? result : null;
  return {
    quote: current?.quote ?? null,
    loading: !!payload && !current,
    error: current?.error ?? null,
    refresh: () => setAttempt(value => value + 1),
  };
}
