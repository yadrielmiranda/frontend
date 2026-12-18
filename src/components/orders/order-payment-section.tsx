"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CreditCard, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { isApiError } from "@/app/api/_base";
import { createCheckoutSession, type ManualPaymentResult } from "@/app/api/payments.api";
import { Button } from "@/components/ui/button";
import { CardFeeBreakdown } from "@/components/payments/card-fee-breakdown";
import { ManualPaymentDialog } from "@/components/payments/manual-payment-dialog";
import { usePaymentQuote } from "@/components/payments/use-payment-quote";
import { formatMoney } from "@/lib/formatters";
import type { CompanyLocale } from "@/components/company/company-content";
import { checkoutErrorText, paymentText } from "@/lib/estimate-payment-language";

/** Mantiene el estado de cada cobro en su panel y lo muestra al final de la orden. */
export function OrderPaymentSection({
  locale = "en",
  target,
  title,
  description,
  estimateId,
  type,
  sequence,
  revisionKey,
  chargeAmount,
  payLabel,
  resumeLabel,
  manual,
  busy,
  setBusy,
  children,
}: {
  locale?: CompanyLocale;
  target: HTMLDivElement | null;
  title: string;
  description?: string;
  estimateId: number;
  type: "DELIVERY" | "EXTRA" | "INSTALLATION";
  sequence?: number;
  revisionKey: string;
  chargeAmount?: string | number;
  payLabel?: string;
  resumeLabel?: string;
  manual?: {
    label: string;
    installationQuoteVersion?: number;
    onRecorded: (payment: ManualPaymentResult) => void;
  };
  busy: boolean;
  setBusy: (value: boolean) => void;
  children?: ReactNode;
}) {
  const router = useRouter();
  const opening = useRef<symbol | null>(null);
  const needsQuote = Boolean(payLabel || manual);
  const { quote, loading, error, refresh } = usePaymentQuote(
    target && needsQuote
      ? { estimateId, type, sequence, ...(!payLabel ? { manual: true } : {}) }
      : null,
    revisionKey,
  );
  const current = loading || error != null ? null : quote;
  const confirmation = target && payLabel ? current?.confirmation : undefined;
  // A late checkout must not redirect away from a different order or a newer quote.
  useEffect(() => () => {
    if (opening.current) {
      opening.current = null;
      setBusy(false);
    }
  }, [estimateId, type, sequence, revisionKey, confirmation, setBusy]);
  if (!target) return null;
  const amount = needsQuote ? current?.baseAmount : chargeAmount;
  const pay = async () => {
    if (!confirmation || busy || opening.current) return;
    const attempt = Symbol();
    opening.current = attempt;
    setBusy(true);
    try {
      const { url } = await createCheckoutSession(
        estimateId, type, sequence,
        undefined, undefined, undefined, undefined, undefined, undefined, undefined,
        confirmation,
      );
      if (opening.current === attempt) window.location.href = url;
    } catch (cause) {
      if (opening.current !== attempt) return;
      toast.error(checkoutErrorText(locale, cause));
      opening.current = null;
      setBusy(false);
      refresh();
      if (isApiError(cause) && cause.status === 409) router.refresh();
    }
  };

  return createPortal(
    <section className="print:hidden rounded-xl border border-slate-300 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">{title}</h3>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">{paymentText(locale, "Payment amount")}</p>
          <p className="text-lg font-semibold" aria-busy={loading}>{amount == null ? "—" : formatMoney(amount)}</p>
        </div>
      </div>
      {needsQuote && error != null && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
          <p role="alert">{checkoutErrorText(locale, error)}</p>
          <Button variant="outline" size="sm" aria-label={locale === "es" ? "Reintentar" : "Retry"}
            disabled={busy || loading} onClick={() => { refresh(); router.refresh(); }}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      )}
      {payLabel && (
        <div className="mt-4 space-y-2">
          <div className="ml-auto max-w-md rounded-lg border p-3 text-sm">
            <div className="flex items-center justify-between gap-3 font-semibold">
              <span>{paymentText(locale, "Payment total")}</span>
              <span aria-live="polite">{current ? formatMoney(current.totalAmount) : "—"}</span>
            </div>
            {current && <CardFeeBreakdown locale={locale} breakdown={current} className="mt-2" />}
          </div>
          <Button className="w-full" disabled={busy || !confirmation} onClick={pay}>
            <CreditCard className="mr-2 h-4 w-4" /> {current?.checkoutStarted && resumeLabel ? resumeLabel : payLabel}
            {current && <> · {formatMoney(current.totalAmount)}</>}
          </Button>
        </div>
      )}
      {children}
      {manual && current && Number(current.baseAmount) > 0 && (
        <div className="mt-4 flex justify-end">
          <ManualPaymentDialog
            locale={locale}
            estimateId={estimateId}
            type={type}
            sequence={sequence}
            amount={Number(current.baseAmount)}
            onPaymentError={cause => { if (isApiError(cause) && cause.status === 409) refresh(); }}
            {...manual}
          />
        </div>
      )}
    </section>,
    target,
  );
}
