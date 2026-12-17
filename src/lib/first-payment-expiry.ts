import { useEffect, useState } from "react";
import type { CompanyLocale } from "@/components/company/company-content";

// Only the server decides whether a deadline applies. The estimate's printed
// validity date can be in the past while subsequent installments are still due.
export function firstPaymentExpired(deadline?: string | null) {
  return Boolean(deadline && Date.parse(deadline) <= Date.now());
}

export function useFirstPaymentExpired(deadline?: string | null) {
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!deadline || !Number.isFinite(Date.parse(deadline))) return;
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      const remaining = Date.parse(deadline) - Date.now();
      if (remaining <= 0) refresh(value => value + 1);
      // Long estimates can exceed the maximum browser timeout.
      else timer = setTimeout(check, Math.min(remaining, 2_147_483_647));
    };
    check();
    return () => clearTimeout(timer);
  }, [deadline]);
  return firstPaymentExpired(deadline);
}

export function isEstimateExpiredError(error: unknown) {
  const data = error && typeof error === "object" && "data" in error ? error.data : null;
  return Boolean(data && typeof data === "object" && "code" in data && data.code === "ESTIMATE_EXPIRED");
}

export function paymentExpiryNotice(locale: CompanyLocale, customer: boolean, resuming = false) {
  if (resuming) return locale === "es"
    ? "La cotización venció. Solo se puede reanudar el pago que ya estaba abierto."
    : "This estimate has expired. Only the payment already in progress can be resumed.";
  if (customer) return locale === "es"
    ? "La cotización venció. Pide a tu distribuidor que la actualice antes de pagar."
    : "This estimate has expired. Ask your dealer for an updated estimate before paying.";
  return locale === "es"
    ? "La cotización venció. Vuelve a calcularla antes de iniciar un nuevo pago."
    : "This estimate has expired. Recalculate it before starting a new payment.";
}
