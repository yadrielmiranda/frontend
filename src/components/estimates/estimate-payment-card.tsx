"use client";

import { previewCustomPayment } from "@/lib/custom-payment";
import { usePaymentQuote } from "@/components/payments/use-payment-quote";
import { firstPaymentExpired, isEstimateExpiredError, paymentExpiryNotice, useFirstPaymentExpired } from "@/lib/first-payment-expiry";
import { isEstimateBillingAccount } from "@/lib/rbac";
import { PaymentHistory } from "@/components/payments/payment-history";
import { FullBalancePrompt, FullBalanceReview, FullBalanceToggle, useInstallmentSelection } from "@/components/payments/installment-selection";
import { PaymentScheduleView } from "@/components/payments/payment-schedule";
import { CustomPaymentAmount, useCustomPayment } from "@/components/payments/custom-payment-amount";
import type { PaymentSchedule } from "@/lib/payment-plan";
import type { CompanyLocale } from "@/components/company/company-content";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { paymentRowTitle, paymentRowDescription } from "@/lib/payment-plan-language";
import { paymentText, paymentDepositTerms, reviewedBalanceDescription, checkoutErrorText } from "@/lib/estimate-payment-language";
import type { EstimateDiscountSummary } from "@/lib/estimate-discount";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CreditCard, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { createCheckoutSession } from "@/app/api/payments.api";
import { isApiError } from "@/app/api/_base";
import { ClientDeliveryReview } from "./client-delivery-review";
import { fulfillmentBlocksPayment, requiresInstallationDeliveryReview, type FulfillmentState } from "@/lib/estimate-fulfillment-policy";
import { fulfillmentCopy } from "./estimate-fulfillment-copy";
import type { DeliveryProfileAddress } from "@/app/api/client-delivery.api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { formatMoney } from "@/lib/formatters";
import type {
  DealerMode,
  EstimateCustomerChargeSummary,
  EstimatePayment,
  InstallationJob,
  Order,
  OrderWithRelations,
  PaymentType,
} from "@/lib/types";
import { ManualPaymentDialog } from "@/components/payments/manual-payment-dialog";
import { EstimatePaymentLinkActions } from "@/components/estimates/estimate-payment-link-actions";
import { CardFeeBreakdown } from "@/components/payments/card-fee-breakdown";

type CheckoutPaymentType = PaymentType;

type PaymentAction = {
  type: CheckoutPaymentType;
  sequence?: number;
  title: string;
  description: string;
};

const DEFAULT_DEPOSIT_NOTICE =
  "Once paid, this deposit is non-refundable. If installation proceeds, the full deposit is credited toward the installation balance.";

type PaymentOrder = Order & Partial<Pick<OrderWithRelations, "estimate">>;

export function resolveEstimatePaymentAction({
  locale = "en",
  estimateStatus,
  order,
  materialPayments,
  installationJob,
  materialAmount,
  allowNoCharge = false,
  manualDiscount,
  paymentSchedule,
  dealerMode,
  customerChargesSummary,
}: {
  locale?: CompanyLocale;
  estimateStatus: string;
  order: PaymentOrder | null;
  materialPayments: EstimatePayment[];
  installationJob: InstallationJob | null;
  materialAmount: number;
  allowNoCharge?: boolean;
  manualDiscount?: EstimateDiscountSummary | null;
  paymentSchedule?: PaymentSchedule | null;
  dealerMode?: DealerMode | null;
  customerChargesSummary?: EstimateCustomerChargeSummary | null;
}): PaymentAction | null {
  const t = paymentText.bind(null, locale);
  if (estimateStatus === "Canceled" || paymentSchedule?.estimateCanceled) return null;
  manualDiscount = manualDiscount ?? installationJob?.manualDiscountSummary;
  materialAmount = Number(manualDiscount?.material.total ?? materialAmount);
  const activeJob =
    installationJob && installationJob.status !== "CANCELED"
      ? installationJob
      : null;
  const hasCustomCharges = dealerMode === "INTERNAL" &&
    (customerChargesSummary ?? installationJob?.customerChargesSummary)?.lines.some(line =>
      line.usedInCustomerQuote && line.origin === "DEALER" && Number(line.customerAmount) > 0);

  const payments = [...materialPayments, ...(installationJob?.payments ?? [])];
  const deliveries = order?.deliveries ?? installationJob?.estimate?.order?.deliveries;
  const deliveryInstallation = installationJob ?? order?.estimate?.installationJob ?? order?.estimate?.installationSummary;
  const recovery = payments.find(p => p.type !== 'INSTALLMENT' &&
    !(p.type === 'INSTALLATION_DEPOSIT' && installationJob?.status === 'CANCELED') &&
    !p.refundReviewPending && p.hasReviewedBalance &&
    !(p.type === 'DELIVERY' && deliveries?.some(d => (d.id === p.deliveryId || d.sequence === p.sequence) &&
      requiresInstallationDeliveryReview(d, deliveryInstallation))) &&
    (!paymentSchedule || ['DELIVERY', 'EXTRA'].includes(p.type) || (p.type === 'INSTALLATION_DEPOSIT' && activeJob?.status === 'DEPOSIT_PAYMENT_PENDING')));
  if (recovery) return {
    type: recovery.type, sequence: recovery.sequence,
    title: t("Reviewed payment balance"), description: reviewedBalanceDescription(locale, recovery.type),
  };
  if (payments.some(p => p.refundReviewPending && p.type === 'INSTALLATION_DEPOSIT') && activeJob?.status === 'DEPOSIT_PAYMENT_PENDING') return null;

  if (paymentSchedule && activeJob?.status !== 'DEPOSIT_PAYMENT_PENDING') {
    const next = paymentSchedule.next;
    return next ? {
      type: "INSTALLMENT", sequence: next.sequence, title: paymentRowTitle(locale, next),
      description: paymentRowDescription(locale, next),
    } : null;
  }

  if (!activeJob) {
    const materialPaid = materialPayments.some(
      (payment) => payment.type === "MATERIAL" && payment.status === "PAID",
    );

    if (
      estimateStatus !== "Active" ||
      order ||
      materialPaid ||
      (materialAmount <= 0 && !hasCustomCharges && !(materialAmount === 0 && allowNoCharge))
    ) {
      return null;
    }

    return {
      type: "MATERIAL",
      title: t("Ready to place your order"),
      description: t(hasCustomCharges
        ? "Pay the material total and additional charges. Your order will be created automatically after payment is confirmed."
        : "Pay the material total. Your order will be created automatically after payment is confirmed."),
    };
  }

  if (!order && activeJob.status === "DEPOSIT_PAYMENT_PENDING") {
    return {
      type: "INSTALLATION_DEPOSIT",
      title: t("Installation deposit"),
      description: t("This is the next required payment before remeasurement can be scheduled."),
    };
  }

  if (
    !order &&
    activeJob.status === "PERMIT_PAYMENT_PENDING" &&
    activeJob.permit
  ) {
    return {
      type: "PERMIT",
      title: t("Permit Fee"),
      description: t("The installation quote is approved. The Permit Fee is the next required payment."),
    };
  }

  if (!order && activeJob.status === "MATERIAL_PAYMENT_PENDING") {
    return {
      type: "MATERIAL",
      title: t(activeJob.permit ? "Materials + City Fee" : "Material payment"),
      description: t("Payment submits this estimate for administrative order review."),
    };
  }

  if (order && activeJob.status === "INSTALLATION_PAYMENT_PENDING") {
    return {
      type: "INSTALLATION",
      title: t("Installation balance"),
      description: t("The remaining installation balance is now available for payment."),
    };
  }

  return null;
}

function EstimatePaymentCardContent({
  locale = "en",
  estimateId,
  estimateOwnerId,
  dealerNetwork,
  ownerRole,
  clientOwner = false,
  hasSavedProfileAddress = false,
  estimateStatus,
  firstPaymentExpiresAt,
  order,
  materialPayments,
  installationJob,
  currentUserId,
  materialAmount,
  allowNoCharge = false,
  manualDiscount,
  paymentSchedule,
  dealerMode,
  customerChargesSummary,
  canRecordManualPayment = false,
  paymentBlockedReason,
  networkPaymentBlocked = false,
  beforePayment,
  onProfileAddressSaved,
  separateDelivery = false,
  fulfillmentState,
  onFulfillmentRefresh,
  className = "",
}: {
  locale?: CompanyLocale;
  estimateId: number;
  estimateOwnerId: number;
  dealerNetwork?: import("@/lib/types").EstimateDealerNetwork | null;
  ownerRole: string;
  clientOwner?: boolean;
  hasSavedProfileAddress?: boolean;
  estimateStatus: string;
  firstPaymentExpiresAt?: string | null;
  order: PaymentOrder | null;
  materialPayments: EstimatePayment[];
  installationJob: InstallationJob | null;
  currentUserId: number;
  materialAmount: number;
  allowNoCharge?: boolean;
  manualDiscount?: EstimateDiscountSummary | null;
  paymentSchedule?: PaymentSchedule | null;
  dealerMode?: DealerMode | null;
  customerChargesSummary?: EstimateCustomerChargeSummary | null;
  canRecordManualPayment?: boolean;
  paymentBlockedReason?: string;
  networkPaymentBlocked?: boolean;
  beforePayment?: () => Promise<boolean>;
  onProfileAddressSaved?: (address: DeliveryProfileAddress) => void;
  separateDelivery?: boolean;
  fulfillmentState?: FulfillmentState;
  onFulfillmentRefresh?: () => Promise<void>;
  className?: string;
}) {
  const router = useRouter();
  const t = paymentText.bind(null, locale);
  const [busy, setBusy] = useState(false);
  const [depositTermsAccepted, setDepositTermsAccepted] = useState(false);
  const [materialAccepted, setMaterialAccepted] = useState(false);
  const [deliveryReviewedEstimate, setDeliveryReviewedEstimate] = useState<number | null>(null);
  const [deliveryRetry, setDeliveryRetry] = useState<{ estimateId: number; attempt: number } | null>(null);
  const [acceptedCityKey, setAcceptedCityKey] = useState("");
  const [creditSelection, setCreditSelection] = useState<string | null>(null);
  const deadlinePassed = useFirstPaymentExpired(firstPaymentExpiresAt);
  const expired = !order && (deadlinePassed || estimateStatus === "Expired");
  const isOwner = currentUserId === estimateOwnerId;
  const isInternalDealer = dealerNetwork ? dealerNetwork.payerType === "CUSTOMER" : dealerMode === "INTERNAL";
  const canPay = dealerNetwork ? dealerNetwork.canPay : isOwner && !isInternalDealer;
  const paymentPool = installationJob && installationJob.status !== "CANCELED"
    ? installationJob.payments : materialPayments;
  const pending = paymentPool.find(p => p.status === "PENDING" && p.stripeSessionId);
  const canPreview = canPay || (isOwner && isInternalDealer) || canRecordManualPayment;
  const canceled = estimateStatus === "Canceled" || !!paymentSchedule?.estimateCanceled;
  const revision = JSON.stringify([currentUserId, estimateOwnerId, dealerNetwork?.billingAccountId, estimateStatus,
    order?.id, installationJob?.status, installationJob?.quotes?.[0]?.version,
    paymentSchedule?.rows, materialAmount, manualDiscount, customerChargesSummary, fulfillmentState?.data?.revision,
    paymentPool.map(p => [p.type, p.sequence, p.status, p.baseAmount, p.stripeSessionId, p.updatedAt])]);
  const resume = usePaymentQuote(!canceled && expired && canPay && pending?.type === "INSTALLMENT"
    ? { estimateId, type: "INSTALLMENT", resumeSequence: pending.sequence } : null, revision);
  const resumeAmount = resume.quote?.amountBeforeCredit ?? resume.quote?.baseAmount;
  const installments = useInstallmentSelection(paymentSchedule, installationJob?.status !== "DEPOSIT_PAYMENT_PENDING", !expired);
  const custom = useCustomPayment(paymentSchedule, installationJob?.status !== "DEPOSIT_PAYMENT_PENDING"
    && !paymentBlockedReason && !networkPaymentBlocked && (!expired || Boolean(resumeAmount)),
    resumeAmount);
  const fulfillmentBlocked = fulfillmentBlocksPayment(fulfillmentState);
  const fulfillment = fulfillmentState?.data;
  const scheduleView = <PaymentScheduleView schedule={paymentSchedule} locale={locale} separateDelivery={separateDelivery} />;
  const fulfillmentRevision = fulfillment?.choice === "PICKUP" || fulfillment?.choice === "DELIVERY"
    ? fulfillment.revision ?? undefined : undefined;
  const usesFulfillmentFlow = Boolean(fulfillmentState && (fulfillmentState.loading || fulfillmentState.error ||
    fulfillment?.eligible && !(fulfillment.locked && !fulfillment.choice)));
  const fulfillmentNotice = fulfillmentBlocked && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
    <a href="#estimate-fulfillment" className="font-semibold underline underline-offset-4">{fulfillmentCopy[locale].review}</a>
  </p>;
  const refreshFulfillmentAfterError = (error: unknown) => {
    if (isApiError(error) && error.data && typeof error.data === "object" && "code" in error.data
      && String(error.data.code).includes("FULFILLMENT")) void onFulfillmentRefresh?.();
  };
  const defaultAction = resolveEstimatePaymentAction({
    locale,
    estimateStatus,
    order,
    materialPayments,
    installationJob,
    materialAmount,
    allowNoCharge,
    manualDiscount,
    paymentSchedule,
    dealerMode: isInternalDealer ? "INTERNAL" : "EXTERNAL",
    customerChargesSummary,
  });

  const selectingInstallments = defaultAction?.type === "INSTALLMENT" || installments.isFullBalance || custom.active;
  const selectedAction: PaymentAction | null = custom.active ? {
    type: "INSTALLMENT",
    title: t("Custom project payment"),
    description: t("Choose an amount to apply toward your project installments."),
  } : installments.isFullBalance ? {
    type: "INSTALLMENT",
    sequence: installments.selected[0]?.sequence,
    title: t("Full project balance"),
    description: t("Pay all remaining project installments, including payments not yet due."),
  } : defaultAction;
  const selection = custom.active
    ? custom.preview.error ? null : { customAmount: custom.preview.amount, expectedBalance: custom.preview.maximum }
    : installments.isFullBalance ? { payFullBalance: true, expectedBalance: installments.amount }
    : selectingInstallments ? { sequences: installments.sequences }
    : { sequence: selectedAction?.sequence };
  const resuming = expired && canPay && pending?.type === "INSTALLMENT";
  const creditPayer = canPay && !isInternalDealer && isEstimateBillingAccount(currentUserId, estimateOwnerId, dealerNetwork)
    && (selectedAction?.type === "MATERIAL" || selectedAction?.type === "INSTALLMENT");
  const creditKey = JSON.stringify([estimateId, revision, selectedAction?.type, selection]);
  const applyAccountCredit = creditPayer && !expired && creditSelection === creditKey;
  const preview = usePaymentQuote(canPreview && !canceled && (!expired || !!pending) && !resuming &&
    selectedAction && selection && (!selectingInstallments || custom.active || installments.sequences.length > 0)
    ? { estimateId, type: selectedAction.type, ...selection, ...(!canPay ? { manual: true } : {}),
      ...(applyAccountCredit && { applyAccountCredit: true }) } : null, revision);
  if (canceled) return null;
  const { quote, error: quoteError, refresh: refreshQuote } = resuming ? resume : preview;
  const customPreview = previewCustomPayment(paymentSchedule, custom.input, quote);
  const cityKey = quote?.cityFeeAmount != null ? quote.confirmation : "";
  const action = selectedAction && {
    ...selectedAction, amount: Number(quote?.amountBeforeCredit ?? quote?.baseAmount ?? 0),
    requiresCityFeeAcceptance: Boolean(cityKey), cityFeeAmount: Number(quote?.cityFeeAmount ?? 0),
  };
  const cityFeeAccepted = Boolean(cityKey) && acceptedCityKey === cityKey;
  const hasSelection = custom.active ? customPreview.valid : !selectingInstallments || installments.sequences.length > 0;
  const materialPaidBefore = materialPayments.some(payment =>
    (payment.type === "MATERIAL" || payment.type === "INSTALLMENT") && (payment.status === "PAID" || payment.status === "REFUNDED" ||
      Boolean(payment.paidAt || payment.receipts?.length) || Number(payment.netPaidBaseAmount) > 0));
  const firstMaterialOrder = clientOwner && !order && !materialPaidBefore &&
    (!installationJob || installationJob.status === "CANCELED") && (materialAmount > 0 || allowNoCharge);
  const reviewRetry = deliveryRetry?.estimateId === estimateId;
  const optionalPickupAddress = fulfillment?.choice === "PICKUP" && !hasSavedProfileAddress;
  const showAddressOption = isOwner && clientOwner && !order &&
    (usesFulfillmentFlow ? optionalPickupAddress : !hasSavedProfileAddress || reviewRetry);
  const requiresDeliveryReview = !usesFulfillmentFlow && showAddressOption && firstMaterialOrder && canPay && estimateStatus === "Active" &&
    !expired && !paymentBlockedReason && !networkPaymentBlocked && (action?.type === "MATERIAL" || action?.type === "INSTALLMENT");
  const deliveryReview = showAddressOption && (
    <div key="profile-address" className="not-first:mt-4 empty:hidden">
      <ClientDeliveryReview key={`${estimateId}:${deliveryRetry?.attempt ?? 0}`} estimateId={estimateId} locale={locale}
        requiredForCheckout={requiresDeliveryReview} onProfileAddressSaved={onProfileAddressSaved}
        onAcknowledged={() => setDeliveryReviewedEstimate(estimateId)} />
    </div>
  );
  const showPaymentOptions = canPreview;
  const customer = isOwner && ownerRole === "client";
  const expiryNotice = expired && showPaymentOptions && <p id={pending ? undefined : "estimate-payment"} role="status" className="mb-4 scroll-mt-28 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 print:hidden">
    {paymentExpiryNotice(locale, customer, Boolean(pending))}
  </p>;
  if (!showPaymentOptions || (expired && !pending) || !action || (quote && !custom.active && action.amount === 0 &&
      !(paymentSchedule || allowNoCharge || Number(manualDiscount?.discount ?? installationJob?.manualDiscountSummary?.discount) > 0))) {
    // Keep the same keyed address panel mounted when an editable draft acquires its first payable item.
    return <div className="space-y-5">
      {scheduleView}
      {deliveryReview && <section className="has-[>div:empty]:hidden print:hidden">{deliveryReview}</section>}
      {expiryNotice}
      {showPaymentOptions && !expired && !action && installments.canPayFullBalance && paymentSchedule &&
        <FullBalancePrompt locale={locale} schedule={paymentSchedule} onSelect={() => installments.setFullBalance(true)}
          onCustomAmount={custom.available ? custom.enable : undefined} />}
      {!expired && fulfillmentNotice}
    </div>;
  }

  const depositTermsPreviouslyAccepted = Boolean(
    installationJob?.depositTermsAcceptedAt,
  );
  const depositTermsSatisfied =
    depositTermsPreviouslyAccepted || depositTermsAccepted;
  const requiresDepositTerms = action.type === "INSTALLATION_DEPOSIT";
  const selectedSequences = quote?.items.map(item => item.sequence) ?? installments.sequences;
  const requiresMaterialAcceptance = ownerRole === "client" && (action.type === "MATERIAL" || (action.type === "INSTALLMENT" && selectedSequences.includes(paymentSchedule?.initialSequence ?? -1)));
  const checkoutStarted = !!quote?.checkoutStarted;
  const showCardCheckoutAmounts = canPay;
  const offerCredit = creditPayer && !expired && !checkoutStarted && (Number(quote?.accountCreditAvailable) > 0 || applyAccountCredit);
  const creditApplied = creditPayer && Number(quote?.accountCreditApplied) > 0;
  const creditOnly = creditApplied && Number(quote?.totalAmount) === 0;

  const handlePayment = async () => {
    if (!quote || !canPay || busy || !hasSelection || networkPaymentBlocked || fulfillmentBlocked) return;
    if (expired && !checkoutStarted) return;
    if (requiresDeliveryReview && deliveryReviewedEstimate !== estimateId) return;
    if (paymentBlockedReason) {
      toast.error(paymentBlockedReason);
      return;
    }

    if (requiresDepositTerms && !depositTermsSatisfied) {
      toast.error(t("Accept the non-refundable deposit terms first."));
      return;
    }
    if (requiresMaterialAcceptance && !materialAccepted) {
      toast.error(t("Accept the material details first."));
      return;
    }

    if (action.requiresCityFeeAcceptance && !cityFeeAccepted) { toast.error(t("Review and accept the City Fee adjustment first.")); return; }
    setBusy(true);
    try {
      if ((requiresDepositTerms || installationJob?.dealerMeasurementsAcceptedAt) && beforePayment && !(await beforePayment())) {
        setBusy(false);
        return;
      }
      if (!checkoutStarted && firstPaymentExpired(firstPaymentExpiresAt)) {
        setBusy(false);
        toast.error(paymentExpiryNotice(locale, customer));
        return;
      }
      const { url } = await createCheckoutSession(
        estimateId,
        action.type,
        selectingInstallments ? undefined : action.sequence,
        requiresDepositTerms ? depositTermsSatisfied : undefined,
        requiresMaterialAcceptance ? materialAccepted : undefined,
        action.requiresCityFeeAcceptance ? cityFeeAccepted : undefined,
        selectingInstallments && !installments.isFullBalance && !custom.active ? installments.sequences : undefined,
        !custom.active && installments.isFullBalance ? { payFullBalance: true, expectedBalance: installments.amount } : undefined,
        custom.active ? { customAmount: custom.preview.amount, expectedBalance: custom.preview.maximum } : undefined,
        fulfillmentRevision, quote.confirmation,
        applyAccountCredit && !checkoutStarted ? true : undefined,
      );
      window.location.href = url;
    } catch (error) {
      refreshQuote();
      if (isApiError(error) && error.status === 409) router.refresh();
      refreshFulfillmentAfterError(error);
      if (isApiError(error) && typeof error.data === "object" && error.data !== null &&
        "code" in error.data && error.data.code === "CLIENT_DELIVERY_DECISION_REQUIRED") {
        setDeliveryReviewedEstimate(null);
        setDeliveryRetry(previous => ({ estimateId, attempt: (previous?.attempt ?? 0) + 1 }));
      }
      if (isEstimateExpiredError(error)) {
        toast.error(paymentExpiryNotice(locale, customer));
        router.refresh();
      } else toast.error(checkoutErrorText(locale, error));
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
    {scheduleView}
    <section
      id="estimate-payment"
      className={`group/payment scroll-mt-28 print:hidden rounded-xl border border-slate-300 bg-gradient-to-br from-white to-slate-50 p-5 shadow-sm ${className}`}
    >
      {expiryNotice}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-950 text-white">
            <CreditCard className="h-5 w-5" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {t(custom.active ? "Custom payment" : installments.isFullBalance ? "Advance payment" : "Next payment")}
            </p>
            <h3 className="mt-0.5 text-base font-semibold text-slate-950">
              {action.title}
            </h3>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">
              {action.description}
            </p>
          </div>
        </div>

        <div className="shrink-0 text-left sm:min-w-80 sm:text-right">
          <p className="text-xs font-medium text-slate-500">
            {creditApplied ? t("Card total")
              : (fulfillment?.choice || separateDelivery) && showCardCheckoutAmounts ? (locale === "es" ? "Pago de hoy" : "Payment today")
              : t(showCardCheckoutAmounts ? "Payment total" : installments.isFullBalance || custom.active ? "Payment amount" : "Due now")}
          </p>
          <p aria-live="polite" className="text-2xl font-semibold tracking-tight text-slate-950">
            {quote ? formatMoney(showCardCheckoutAmounts ? Number(quote.totalAmount) : action.amount)
              : custom.active && custom.preview.error ? formatMoney(0) : "—"}
          </p>
          {quoteError != null && <p role="alert" className="text-sm text-amber-800">
            {checkoutErrorText(locale, quoteError)}
            <button type="button" className="ml-2 p-1 align-middle" onClick={refreshQuote} aria-label={locale === "es" ? "Reintentar" : "Retry"}>
              <RefreshCw className="h-4 w-4" />
            </button>
          </p>}
          {showCardCheckoutAmounts && quote && (
            <CardFeeBreakdown
              locale={locale}
              breakdown={quote}
              className="mt-2 text-left"
            />
          )}
        </div>
      </div>

      {custom.active ? <CustomPaymentAmount locale={locale} input={custom.input} preview={customPreview} disabled={busy || expired}
        onChange={value => { custom.setInput(value); setAcceptedCityKey(""); setCreditSelection(null); }} />
        : installments.isFullBalance && <FullBalanceReview locale={locale} rows={installments.rows} cityFeePending={paymentSchedule?.cityFeePending} />}

      {(offerCredit || creditApplied) && (
        <div className="mt-4 space-y-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
          {offerCredit && (
            <label className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">
              <Checkbox id="apply-account-credit" checked={applyAccountCredit} disabled={busy}
                onCheckedChange={value => setCreditSelection(value === true ? creditKey : null)} />
              <span className="font-semibold">{t("Use account credit")}</span>
              {quote?.accountCreditAvailable != null && <span className="ml-auto">
                {t("Available credit")} <strong>{formatMoney(quote.accountCreditAvailable)}</strong>
              </span>}
            </label>
          )}
          {creditApplied && quote && <dl aria-live="polite" className="space-y-1 tabular-nums">
            <div className="flex justify-between gap-3">
              <dt>{t("Amount before credit")}</dt><dd>{formatMoney(quote.amountBeforeCredit)}</dd>
            </div>
            <div className="flex justify-between gap-3 font-semibold">
              <dt>{t("Account credit applied")}</dt><dd>−{formatMoney(quote.accountCreditApplied)}</dd>
            </div>
          </dl>}
          {creditOnly && <p>{t("No card payment required.")}</p>}
        </div>
      )}

      {requiresDepositTerms && canPay && (
        <label
          htmlFor="installation-deposit-terms"
          className={`mt-4 flex items-start gap-3 rounded-lg border-2 p-4 text-sm transition-colors ${
            depositTermsSatisfied
              ? "border-emerald-400 bg-emerald-50 text-emerald-950"
              : "border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100/70"
          } ${depositTermsPreviouslyAccepted ? "cursor-default" : "cursor-pointer"}`}
        >
          <Checkbox
            id="installation-deposit-terms"
            className="mt-0.5"
            checked={depositTermsSatisfied}
            disabled={depositTermsPreviouslyAccepted}
            aria-describedby="installation-deposit-terms-description"
            aria-required={!depositTermsPreviouslyAccepted}
            onCheckedChange={(checked) =>
              setDepositTermsAccepted(Boolean(checked))
            }
          />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <strong className="font-semibold">
                {t("I understand and accept the non-refundable deposit terms")}
              </strong>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                  depositTermsSatisfied
                    ? "bg-emerald-200 text-emerald-900"
                    : "bg-amber-200 text-amber-950"
                }`}
              >
                {t(depositTermsSatisfied ? "Accepted" : "Required")}
              </span>
            </span>
            <span
              id="installation-deposit-terms-description"
              className="mt-1 block text-xs leading-relaxed"
            >
              {paymentDepositTerms(locale, installationJob?.depositTermsSnapshot || DEFAULT_DEPOSIT_NOTICE)}
            </span>
          </span>
        </label>
      )}

      {deliveryReview}
      {fulfillmentNotice}
      {!usesFulfillmentFlow && firstMaterialOrder && !hasSavedProfileAddress && canRecordManualPayment && !isOwner && (
        <p className="mt-4 text-sm text-slate-600">
          {t("If this client registered online, ask them to add an address or confirm they can pick up in Miami before paying.")}
        </p>
      )}

      {requiresMaterialAcceptance && (canPay || isOwner && isInternalDealer) && (
        <label
          htmlFor="material-acceptance"
          className={`mt-4 flex cursor-pointer items-start gap-3 rounded-lg border-2 p-4 text-sm transition-colors ${
            materialAccepted
              ? "border-emerald-400 bg-emerald-50 text-emerald-950"
              : "border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100/70"
          }`}
        >
          <Checkbox
            id="material-acceptance"
            className="mt-0.5"
            checked={materialAccepted}
            disabled={busy}
            aria-required="true"
            onCheckedChange={(checked) => setMaterialAccepted(checked === true)}
          />
          <span className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-2">
            <strong className="max-w-4xl font-semibold">
              {t("I have reviewed and accept the products, dimensions, configurations and prices in this estimate.")}
            </strong>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                materialAccepted
                  ? "bg-emerald-200 text-emerald-900"
                  : "bg-amber-200 text-amber-950"
              }`}
            >
              {t(materialAccepted ? "Accepted" : "Required")}
            </span>
          </span>
        </label>
      )}

      {action.requiresCityFeeAcceptance && canPay && (
        <label className="mt-4 flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm">
          <Checkbox checked={cityFeeAccepted} disabled={busy} onCheckedChange={value => setAcceptedCityKey(value === true ? cityKey : "")} />
          <span>{locale === "es" ? "Acepto el ajuste de la tasa municipal de" : "I accept the City Fee adjustment of"} {formatMoney(action.cityFeeAmount ?? action.amount)}.</span>
        </label>
      )}

      {paymentBlockedReason && (
        <p
          role="status"
          className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900"
        >
          {paymentBlockedReason}
        </p>
      )}

      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
        {!expired && custom.available && <Button type="button" variant="outline" disabled={busy} onClick={() => {
          if (custom.active) custom.disable(); else custom.enable();
          installments.setFullBalance(false); setAcceptedCityKey(""); setCreditSelection(null);
        }}>{t(custom.active ? "Back to next payment" : "Pay another amount")}</Button>}
        {(installments.offerFullBalance || installments.isFullBalance) && <FullBalanceToggle locale={locale} selected={installments.isFullBalance}
          disabled={busy} onChange={() => { custom.disable(); installments.setFullBalance(!installments.isFullBalance); setAcceptedCityKey(""); setCreditSelection(null); }} />}
        {canPay ? (
          <>
            {requiresDeliveryReview && (
              <a href={`#delivery-review-${estimateId}`}
                className="hidden min-h-11 items-center justify-center rounded-sm px-1 text-center text-sm font-semibold text-amber-900 underline underline-offset-4 hover:text-amber-950 focus-visible:outline-2 focus-visible:outline-offset-2 group-has-[[data-delivery-pending]]/payment:inline-flex">
                {t("Add your address or confirm you can pick up in Miami")}
              </a>
            )}
            <span className="flex items-center justify-center gap-1.5 text-xs text-slate-500 group-has-[[data-delivery-pending]]/payment:hidden">
              <ShieldCheck className="h-3.5 w-3.5" /> {t("Secure checkout")}
            </span>
            <Button
              type="button"
              className="w-full sm:w-auto"
              disabled={
                !quote || busy || !hasSelection || networkPaymentBlocked || fulfillmentBlocked || (expired && !checkoutStarted) ||
                (requiresDeliveryReview && deliveryReviewedEstimate !== estimateId) ||
                Boolean(paymentBlockedReason) ||
                (requiresDepositTerms && !depositTermsSatisfied) ||
                (requiresMaterialAcceptance && !materialAccepted) ||
                (action.requiresCityFeeAcceptance && !cityFeeAccepted)
              }
              onClick={() => void handlePayment()}
            >
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CreditCard className="h-4 w-4" />
              )}
              {t(busy
                ? creditOnly ? "Confirming payment..." : "Opening checkout..."
                : !hasSelection && (!custom.active || custom.preview.error) ? custom.active ? "Enter a valid amount" : "Select a payment"
                : (requiresDepositTerms && !depositTermsSatisfied) || (requiresMaterialAcceptance && !materialAccepted)
                  ? "Accept terms to continue"
                  : checkoutStarted
                    ? "Resume payment"
                    : creditOnly ? "Pay with account credit"
                    : quote && action.amount === 0 ? action.requiresCityFeeAcceptance ? "Confirm City Fee" : ((action.type === "MATERIAL" || (action.type === "INSTALLMENT" && installments.sequences.includes(paymentSchedule?.initialSequence ?? -1))) ? (installationJob && installationJob.status !== "CANCELED" ? "Submit for order review" : "Confirm order") : "Confirm step") : action.type === "INSTALLMENT" && !custom.active && !installments.isFullBalance ? "Pay next installment" : "Continue to payment")}
            </Button>
          </>
        ) : isOwner && isInternalDealer && !custom.active ? (
          <div className="space-y-2 text-right">
            {!fulfillmentBlocked && <p className="text-sm text-slate-600">
              {t("Send this payment link to the final customer.")}
            </p>}
            <EstimatePaymentLinkActions
              locale={locale}
              estimateId={estimateId}
              showShare
              firstPaymentExpiresAt={pending ? null : firstPaymentExpiresAt}
              beforeAction={beforePayment}
              disabled={networkPaymentBlocked || fulfillmentBlocked || Boolean(fulfillmentState && !fulfillment)}
              checkFulfillment={usesFulfillmentFlow && !order}
              onFulfillmentBlocked={onFulfillmentRefresh}
            />
          </div>
        ) : null}

        {!expired && canRecordManualPayment && hasSelection && action.amount > 0 && !paymentBlockedReason && (
          <ManualPaymentDialog
            locale={locale}
            disabled={networkPaymentBlocked || fulfillmentBlocked}
            fulfillmentRevision={fulfillmentRevision}
            onPaymentError={error => {
              if (isApiError(error) && error.status === 409) refreshQuote();
              if (isEstimateExpiredError(error)) router.refresh();
              else refreshFulfillmentAfterError(error);
            }}
            estimateId={estimateId}
            type={action.type}
            key={`${custom.active}:${installments.sequences.join(",")}:${action.amount}:${cityKey}:${paymentSchedule?.fullBalance?.amount}:${fulfillment?.revision}`}
            sequence={selectingInstallments ? undefined : action.sequence}
            installationQuoteVersion={action.type === "INSTALLATION"
              ? installationJob?.quotes.find(quote => quote.status === "APPROVED")?.version : undefined}
            sequences={selectingInstallments && !installments.isFullBalance && !custom.active ? installments.sequences : undefined}
            payFullBalance={!custom.active && installments.isFullBalance}
            amount={action.amount}
            paymentSchedule={installationJob?.status === "DEPOSIT_PAYMENT_PENDING" ? null : paymentSchedule}
            customAmount={custom.active ? custom.preview.amount : undefined}
            requiresCityFeeAcceptance={action.requiresCityFeeAcceptance}
            cityFeeAmount={action.cityFeeAmount}
            requiresDepositTerms={
              requiresDepositTerms && !depositTermsPreviouslyAccepted
            }
            depositTerms={installationJob?.depositTermsSnapshot ? paymentDepositTerms(locale, installationJob.depositTermsSnapshot) : undefined}
            beforeSubmit={async () => {
              if ((requiresDepositTerms || installationJob?.dealerMeasurementsAcceptedAt) && beforePayment && !(await beforePayment())) return false;
              if (!firstPaymentExpired(firstPaymentExpiresAt)) return true;
              toast.error(paymentExpiryNotice(locale, false));
              return false;
            }}
            label={t("Record verified payment")}
            onRecorded={(payment) => {
              if (order?.id) { router.replace(`/orders/${order.id}`); router.refresh(); return; }
              if (payment.order?.id) {
                router.replace(`/orders/${payment.order.id}`);
                return;
              }
              if (action.type === "INSTALLMENT" || action.type === "MATERIAL") { router.replace(`/estimates/${estimateId}/edit`); router.refresh(); return; }
              if (payment.installationJobId) {
                router.replace(`/installations/${payment.installationJobId}`);
                return;
              }
              router.replace("/estimates");
            }}
          />
        )}
      </div>
    </section>
    </div>
  );
}

export function EstimatePaymentCard(props: Omit<Parameters<typeof EstimatePaymentCardContent>[0], "locale"> & {
  isAdmin?: boolean;
  onBalanceChange?: () => void;
}) {
  const { locale } = usePortalLanguage();
  const canViewHistory = props.canRecordManualPayment ||
    isEstimateBillingAccount(props.currentUserId, props.estimateOwnerId, props.dealerNetwork);
  return <div lang={locale} className="space-y-5"><EstimatePaymentCardContent key={props.estimateId} {...props} locale={locale} />
    {canViewHistory && <PaymentHistory
      key={`${props.estimateId}-${props.currentUserId}`}
      locale={locale}
      estimateId={props.estimateId}
      manageCredit={props.isAdmin && Boolean(props.order || Number(props.paymentSchedule?.paid) > 0 ||
        Number(props.paymentSchedule?.creditBalance) > 0)}
      onBalanceChange={props.onBalanceChange}
      reviewPending={[...props.materialPayments, ...(props.installationJob?.payments ?? [])].some(p => p.refundReviewPending)}
    />}
  </div>;
}
