"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CreditCard, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { usePromotionExpired } from "@/components/promotions/promotion-banner";
import { firstPaymentExpired, isEstimateExpiredError, paymentExpiryNotice, useFirstPaymentExpired } from "@/lib/first-payment-expiry";
import { usePaymentQuote } from "@/components/payments/use-payment-quote";
import { previewCustomPayment } from "@/lib/custom-payment";
import { checkoutErrorText } from "@/lib/estimate-payment-language";
import { PaymentScheduleView } from "@/components/payments/payment-schedule";
import { CustomPaymentAmount, useCustomPayment } from "@/components/payments/custom-payment-amount";
import {
  createPublicCheckoutSession,
  type PublicPaymentContext,
  type PublicPaymentOption,
  type PublicPaymentSelection,
} from "@/app/api/payments.api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { formatMoney } from "@/lib/formatters";
import { EstimateFulfillmentSummary } from "./estimate-fulfillment-summary";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";

const itemKey = (item: PublicPaymentSelection) => `${item.type}:${item.sequence}`;

export function PublicEstimatePaymentCard({ token, context, agreementId }: {
  token: string;
  context: PublicPaymentContext;
  agreementId?: string;
}) {
  const router = useRouter();
  const { locale } = usePortalLanguage();
  const [busy, setBusy] = useState(false);
  const [refreshQuotes, setRefreshQuotes] = useState(false);
  const [selection, setSelection] = useState<{ contextKey: string; key: string } | null>(null);
  const [selectedFullKey, setSelectedFullKey] = useState("");
  const [acceptedTermsKey, setAcceptedTermsKey] = useState("");
  const [acceptedCityKey, setAcceptedCityKey] = useState("");
  const promotionExpired = usePromotionExpired(context);
  const deadlinePassed = useFirstPaymentExpired(context.firstPaymentExpiresAt);
  const expired = deadlinePassed || (context.status === "expired" && context.expirationReason === "estimate");
  const pending = expired ? context.checkouts?.[0] : undefined;
  const fulfillmentBlocked = context.fulfillmentRequired === true && !context.fulfillment;
  const projectAmount = context.projectTotalWithDelivery;
  const deliveryAmount = context.fulfillment?.choice === "DELIVERY" ? context.fulfillment.deliveryTotal : null;
  const scheduleView = <PaymentScheduleView schedule={context.schedule} locale={locale} separateDelivery={deliveryAmount != null} />;
  const fulfillmentNotice = fulfillmentBlocked ? <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
    {locale === "es" ? "Contacta a tu distribuidor para confirmar instalación, entrega o recogida en almacén antes de pagar."
      : "Contact your dealer to confirm installation, delivery or warehouse pickup before payment."}
  </p> : <>
    <EstimateFulfillmentSummary selection={context.fulfillment} locale={locale} />
    {deliveryAmount != null && projectAmount != null && <p className="flex flex-wrap justify-between gap-2 text-sm font-semibold">
      <span>{locale === "es" ? "Total del proyecto con entrega" : "Project total including delivery"}</span>
      <span>{formatMoney(Number(projectAmount))}</span>
    </p>}
  </>;
  const materialRevisionPending = Boolean(context.materialRevisionPending || context.schedule?.materialRevisionPending);
  const resumeAmount = pending?.items.every(item => item.type === "INSTALLMENT") ? pending.baseAmount : undefined;
  const custom = useCustomPayment(context.schedule, !materialRevisionPending && (!expired || Boolean(resumeAmount)), resumeAmount);
  useEffect(() => {
    if (!materialRevisionPending) return;
    // Una selección anterior no debe reaparecer después de aprobar otra versión.
    setSelection(null);
    setSelectedFullKey("");
    setAcceptedTermsKey("");
    setAcceptedCityKey("");
  }, [materialRevisionPending]);
  const options: PublicPaymentOption[] = context.payments ?? (context.payment ? [context.payment] : []);
  const isPaymentPaused = (item: PublicPaymentOption) => materialRevisionPending &&
    ["MATERIAL", "INSTALLMENT", "INSTALLATION", "PERMIT"].includes(item.type);
  const independentOptions = options.filter(item => item.type === "DELIVERY" || item.type === "EXTRA");
  const projectOptions = options.filter(item => item.type !== "DELIVERY" && item.type !== "EXTRA");
  const scheduledNext = context.schedule?.next
    ? projectOptions.find(item => item.type === "INSTALLMENT" && item.sequence === context.schedule!.next!.sequence)
    : undefined;
  const nextPayment = scheduledNext ?? projectOptions.find(item => !item.advanceOnly && (!context.schedule || item.type !== "INSTALLMENT"));
  const selectionContextKey = JSON.stringify([context.schedule?.next, options.map(item => [itemKey(item), item.baseAmount, item.advanceOnly])]);
  const selectedCharge = selection?.contextKey === selectionContextKey
    ? independentOptions.find(item => itemKey(item) === selection.key) : undefined;
  // El saldo público general también contiene cargos separados. Sólo el plan
  // aprobado define el saldo del proyecto y las cuotas que se muestran aquí.
  const full = context.projectFullBalance;
  const fullOptions = full?.sequences.map(sequence => options.find(item => item.type === "INSTALLMENT" && item.sequence === sequence));
  const fullAvailable = Boolean(full && Number(full.amount) > 0 && full.sequences.length && fullOptions?.every(Boolean));
  const fullKey = fullAvailable ? JSON.stringify([full, selectionContextKey]) : "";
  const isFullBalance = !expired && !materialRevisionPending && Boolean(fullKey && selectedFullKey === fullKey);
  const currentPayment = selectedCharge ?? nextPayment;
  const savedQuote = !refreshQuotes && !custom.active && !isFullBalance ? currentPayment?.quote : null;
  const amountRequest = custom.active
    ? custom.preview.error ? null : { customAmount: custom.preview.amount, expectedBalance: custom.preview.maximum }
    : isFullBalance ? { customAmount: Number(full!.amount), expectedBalance: Number(full!.amount) } : null;
  const directRequest = !custom.active && !isFullBalance && currentPayment
    ? { items: [{ type: currentPayment.type, sequence: currentPayment.sequence }], expectedBalance: Number(currentPayment.baseAmount) }
    : null;
  const request = amountRequest ?? directRequest;
  const preview = usePaymentQuote(!savedQuote && request && context.enabled && !promotionExpired
    ? { token, ...request } : null, JSON.stringify([
      selectionContextKey, options.map(item => item.quote?.confirmation), context.fulfillment?.revision, context.checkouts,
    ]));
  const quote = savedQuote ?? preview.quote;
  const customPreview = previewCustomPayment(context.schedule, custom.input, quote);
  const selected = custom.active
    ? options.filter(item => item.type === "INSTALLMENT" && customPreview.allocations.some(({ row }) => row.sequence === item.sequence))
    : isFullBalance ? fullOptions!.filter((item): item is PublicPaymentOption => Boolean(item))
      : currentPayment ? [currentPayment] : [];
  const hasSelection = custom.active ? customPreview.valid : selected.length > 0;
  const paymentPaused = selected.some(isPaymentPaused);
  const baseAmount = Number(quote?.baseAmount ?? 0);
  const cityKey = quote?.cityFeeAmount != null ? quote.confirmation : "";
  const cityAmount = Number(quote?.cityFeeAmount ?? 0);
  const citySatisfied = !cityKey || acceptedCityKey === cityKey;
  const termsItems = selected.filter(item => item.requiresTerms);
  const termsKey = termsItems.map(item => `${itemKey(item)}:${item.baseAmount}:${item.terms}`).sort().join("|");
  const termsSatisfied = !termsKey || acceptedTermsKey === termsKey;
  // La exención pertenece al depósito; una selección mixta sigue exigiendo firma.
  const signatureRequired = (custom.active || selected.some(item => item.type !== "INSTALLATION_DEPOSIT")) &&
    Boolean(context.agreement?.required && !context.agreement.satisfied);
  const existingCheckout = quote?.checkoutStarted;
  const surchargeAmount = Number(quote?.surchargeAmount ?? 0);

  const pay = async () => {
    if (!quote || !hasSelection || busy || paymentPaused || signatureRequired || !citySatisfied || !termsSatisfied || fulfillmentBlocked) return;
    if (!existingCheckout && (expired || firstPaymentExpired(context.firstPaymentExpiresAt))) {
      toast.error(paymentExpiryNotice(locale, true));
      return;
    }
    setBusy(true);
    try {
      const { url } = await createPublicCheckoutSession(
        token, termsKey ? true : undefined, agreementId, cityKey ? true : undefined, undefined,
        undefined,
        directRequest ?? undefined, amountRequest ?? undefined,
        context.fulfillment?.revision ?? undefined, quote.confirmation,
      );
      window.location.href = url;
    } catch (error) {
      // The signed agreement panel may keep the original context across a route refresh.
      setRefreshQuotes(true);
      preview.refresh();
      toast.error(isEstimateExpiredError(error) ? paymentExpiryNotice(locale, true) : checkoutErrorText(locale, error));
      setBusy(false);
      router.refresh();
    }
  };

  if (context.status === "canceled") return <p role="status" className="rounded-lg border bg-slate-50 p-4 text-sm print:hidden">This estimate has been canceled.</p>;
  if (context.status === "unavailable") return <Button className="mt-6 print:hidden" disabled>Continue to payment</Button>;
  if ((context.status === "expired" && context.expirationReason !== "estimate") || promotionExpired) return (
    <section className="mt-6 rounded-xl border p-5">
      {locale === "es" ? "La promoción venció. Pide a tu distribuidor que recalcule la cotización antes de pagar."
        : "This promotion has expired. Contact your dealer to recalculate the estimate before payment."}
    </section>
  );
  if (!context.enabled) return null;
  const quoteError = preview.error != null && <p role="alert" className="mt-2 text-sm text-amber-800">
    {checkoutErrorText(locale, preview.error)}
    <button type="button" className="ml-2 p-1 align-middle" onClick={preview.refresh} aria-label={locale === "es" ? "Reintentar" : "Retry"}>
      <RefreshCw className="h-4 w-4" />
    </button>
  </p>;
  if (expired && pending && quoteError) return quoteError;
  if (expired && pending && preview.loading) return <Loader2 className="h-4 w-4 animate-spin" />;
  const expiryNotice = expired && <p role="status" className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 print:hidden">
    {paymentExpiryNotice(locale, true, Boolean(existingCheckout))}
  </p>;
  if (expired && !existingCheckout) return expiryNotice;
  if (!options.length && !custom.available) return (
    <div className="mt-6 space-y-5 print:hidden">
      {scheduleView}
      {fulfillmentNotice}
      {context.status === "review" ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
          A refund is under review. Any remaining amount to pay will appear once the balance is confirmed.
        </p>
      ) : (
        <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5" />
            <div>
              <h2 className="font-semibold">{context.schedule?.orderReviewPending ? "Pending order review" : "No payment is currently due"}</h2>
              <p className="text-sm text-emerald-800">{context.schedule?.orderReviewPending
                ? "Your payment is confirmed and credited. An administrator will review the project and create the order."
                : "This link will automatically show the next charge when it becomes available."}</p>
            </div>
          </div>
        </section>
      )}
    </div>
  );

  const reviewingAlternative = custom.active || isFullBalance || Boolean(selectedCharge);
  const backToNextPayment = () => {
    custom.disable(); setSelectedFullKey(""); setSelection(null); setAcceptedCityKey(""); setAcceptedTermsKey("");
  };
  return (
    <div className="mt-6 space-y-5 print:hidden">
      {expiryNotice}
      {scheduleView}
      {fulfillmentNotice}
      <section className="rounded-xl border border-slate-300 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-950 text-white"><CreditCard className="h-5 w-5" /></span>
            <div>
              <h2 className="font-semibold text-slate-950">{custom.active ? "Custom project payment" : isFullBalance ? "Full project balance" : selectedCharge ? selectedCharge.title : "Next payment"}</h2>
              {!reviewingAlternative && nextPayment && <p className="mt-1 font-medium text-slate-950">{nextPayment.title}</p>}
              <p className="mt-1 text-sm text-slate-600">{custom.active ? "Choose an amount to apply toward your project installments."
                : isFullBalance
                ? "Pay all remaining project installments, including payments not yet due."
                : currentPayment?.description || (currentPayment ? "Review this payment before continuing." : "No project payment is currently due.")}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs text-slate-500">{context.fulfillment
              ? locale === "es" ? "Pago de hoy" : "Payment today"
              : "Payment total"}</p>
            <p aria-live="polite" className="text-2xl font-semibold">{quote ? formatMoney(Number(quote.totalAmount)) : request ? "—" : formatMoney(0)}</p>
            {surchargeAmount > 0 && <p className="mt-1 text-xs text-slate-500">Payment {formatMoney(baseAmount)} + processing fee {formatMoney(surchargeAmount)}</p>}
          </div>
        </div>

        {quoteError}
        {custom.active && <CustomPaymentAmount input={custom.input} preview={customPreview} disabled={busy || expired}
          onChange={value => { custom.setInput(value); setAcceptedCityKey(""); setAcceptedTermsKey(""); }} />}
        {isFullBalance && <div className="mt-4 rounded-lg border p-4">
          <p className="text-sm font-medium">Included project installments</p>
          <dl className="mt-2 divide-y text-sm">{selected.map(item => <div key={itemKey(item)} className="flex justify-between gap-3 py-2">
            <dt>{item.title}{item.advanceOnly && <span className="ml-2 text-xs text-slate-500">Upcoming</span>}</dt>
            <dd className="shrink-0 font-medium">{formatMoney(Number(item.baseAmount))}</dd>
          </div>)}</dl>
          <p className="mt-2 text-xs text-slate-500">Delivery and separate extra charges are not included.</p>
        </div>}
        {isFullBalance && context.schedule?.cityFeePending && <p className="mt-3 text-sm text-amber-800">City Fee is not yet known and will be added separately.</p>}
        {termsKey && (
          <label className="mt-4 flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            <Checkbox checked={termsSatisfied} disabled={busy || paymentPaused} onCheckedChange={value => {
              if (!paymentPaused) setAcceptedTermsKey(value === true ? termsKey : "");
            }} />
            <span><strong className="block">I accept the non-refundable installation deposit terms</strong>
              <span className="mt-1 block text-xs leading-relaxed">{termsItems.map(item => item.terms).join(" ")}</span>
            </span>
          </label>
        )}
        {cityKey && (
          <label className="mt-4 flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
            <Checkbox checked={citySatisfied} disabled={busy || paymentPaused} onCheckedChange={value => {
              if (!paymentPaused) setAcceptedCityKey(value === true ? cityKey : "");
            }} />
            <span>I accept the City Fee adjustment of {formatMoney(cityAmount)}.</span>
          </label>
        )}
        {context.schedule?.orderReviewPending && <p className="mt-4 text-sm text-amber-900">Pending order review. An administrator will create the order after reviewing the project.</p>}
        {signatureRequired && (
          <div role="status" className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            {context.agreement?.signingUrl ? <>
              <p>Review and sign the current agreement before payment.</p>
              <a className="mt-2 inline-block font-medium underline underline-offset-4" href={context.agreement.signingUrl}>Review agreement</a>
            </> : <p>Ask your dealer for the updated agreement to sign before payment.</p>}
          </div>
        )}
        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
          {!expired && reviewingAlternative && <Button type="button" variant="outline" disabled={busy} onClick={backToNextPayment}>Back to next payment</Button>}
          {!expired && custom.available && !custom.active && <Button type="button" variant="outline" disabled={busy} onClick={() => {
            custom.enable(); setSelection(null); setSelectedFullKey(""); setAcceptedCityKey(""); setAcceptedTermsKey("");
          }}>Pay another amount</Button>}
          {!expired && fullAvailable && !isFullBalance && <Button type="button" variant="outline" disabled={busy || materialRevisionPending} onClick={() => {
            if (materialRevisionPending) return;
            custom.disable(); setSelection(null);
            setSelectedFullKey(fullKey); setAcceptedCityKey(""); setAcceptedTermsKey("");
          }}>Pay full balance</Button>}
          <span className="flex items-center gap-1.5 text-xs text-slate-500"><ShieldCheck className="h-3.5 w-3.5" />Secure checkout</span>
          {(hasSelection || custom.active) && <Button disabled={!quote || !hasSelection || busy || paymentPaused || signatureRequired || !citySatisfied || !termsSatisfied || fulfillmentBlocked} onClick={() => void pay()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
            {busy ? "Opening checkout..." : !hasSelection && (!custom.active || custom.preview.error) ? custom.active ? "Enter a valid amount" : "Select a payment" : existingCheckout ? (locale === "es" ? "Reanudar pago" : "Resume payment")
              : !quote || baseAmount > 0 ? !reviewingAlternative && currentPayment?.type === "INSTALLMENT" ? "Pay next installment" : "Continue to payment" : cityKey ? "Confirm City Fee"
              : selected.some(item => item.type === "INSTALLMENT" && item.sequence === (context.schedule?.initialSequence ?? 1))
                ? context.schedule?.requiresOrderReview ? "Submit for order review" : "Confirm order" : "Confirm step"}
          </Button>}
        </div>
      </section>
      {!expired && independentOptions.length > 0 && <section className="rounded-xl border bg-white p-5">
        <h2 className="font-semibold text-slate-950">Delivery and extra charges</h2>
        <p className="mt-1 text-sm text-slate-600">These charges are separate from your project installments.</p>
        <div className="mt-3 divide-y">{independentOptions.map(item => <div key={itemKey(item)} className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div><p className="text-sm font-medium">{item.title}</p><p className="text-sm text-slate-600">{formatMoney(Number(item.baseAmount))}</p></div>
          <Button type="button" variant="outline" disabled={busy} onClick={() => {
            custom.disable(); setSelectedFullKey(""); setAcceptedCityKey(""); setAcceptedTermsKey("");
            setSelection({ contextKey: selectionContextKey, key: itemKey(item) });
          }}>Pay {item.title}</Button>
        </div>)}</div>
      </section>}
    </div>
  );
}
