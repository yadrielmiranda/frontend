"use client";

import { hasRefundHistory, refundedBalance } from "@/lib/payment-accounting";
import { firstPaymentExpired, isEstimateExpiredError, paymentExpiryNotice, useFirstPaymentExpired } from "@/lib/first-payment-expiry";
import { isEstimateBillingAccount } from "@/lib/rbac";
import { PaymentHistory } from "@/components/payments/payment-history";
import { FullBalancePrompt, FullBalanceReview, FullBalanceToggle, selectedInstallmentCheckout, useInstallmentSelection } from "@/components/payments/installment-selection";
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
import { CreditCard, Loader2, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { createCheckoutSession } from "@/app/api/payments.api";
import { isApiError } from "@/app/api/_base";
import { ClientDeliveryReview } from "./client-delivery-review";
import { fulfillmentBlocksPayment, requiresInstallationDeliveryReview, type FulfillmentState } from "@/lib/estimate-fulfillment-policy";
import { fulfillmentCopy } from "./estimate-fulfillment-copy";
import type { DeliveryProfileAddress } from "@/app/api/client-delivery.api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { formatMoney, roundMoney } from "@/lib/formatters";
import { paidInstallationCredit } from "@/lib/installation-flow";
import { customerChargeAdditions } from "@/lib/customer-charge-additions";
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
import { getCardPaymentBreakdown } from "@/lib/card-payment";

type CheckoutPaymentType = PaymentType;

type PaymentAction = {
  type: CheckoutPaymentType;
  sequence?: number;
  title: string;
  description: string;
  amount: number;
  requiresCityFeeAcceptance?: boolean;
  cityFeeAmount?: number;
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
  const additions = customerChargeAdditions(
    customerChargesSummary ?? installationJob?.customerChargesSummary,
    dealerMode === "INTERNAL",
    Boolean(activeJob),
  );
  if (!activeJob) materialAmount = roundMoney(materialAmount + additions.custom);

  const payments = [...materialPayments, ...(installationJob?.payments ?? [])];
  const deliveries = order?.deliveries ?? installationJob?.estimate?.order?.deliveries;
  const deliveryInstallation = installationJob ?? order?.estimate?.installationJob ?? order?.estimate?.installationSummary;
  const recovery = payments.find(p => p.type !== 'INSTALLMENT' &&
    !(p.type === 'INSTALLATION_DEPOSIT' && installationJob?.status === 'CANCELED') &&
    !p.refundReviewPending && hasRefundHistory(p) && refundedBalance(p) > 0 &&
    !(p.type === 'DELIVERY' && deliveries?.some(d => (d.id === p.deliveryId || d.sequence === p.sequence) &&
      requiresInstallationDeliveryReview(d, deliveryInstallation))) &&
    (!paymentSchedule || ['DELIVERY', 'EXTRA'].includes(p.type) || (p.type === 'INSTALLATION_DEPOSIT' && activeJob?.status === 'DEPOSIT_PAYMENT_PENDING')));
  if (recovery) return {
    type: recovery.type, sequence: recovery.sequence, amount: refundedBalance(recovery),
    title: t("Reviewed payment balance"), description: reviewedBalanceDescription(locale, recovery.type),
  };
  if (payments.some(p => p.refundReviewPending && p.type === 'INSTALLATION_DEPOSIT') && activeJob?.status === 'DEPOSIT_PAYMENT_PENDING') return null;

  if (paymentSchedule && activeJob?.status !== 'DEPOSIT_PAYMENT_PENDING') {
    const next = paymentSchedule.next;
    return next ? {
      type: "INSTALLMENT", sequence: next.sequence, title: paymentRowTitle(locale, next),
      description: paymentRowDescription(locale, next), amount: Number(next.balance),
      requiresCityFeeAcceptance: next.kind === "CITY_FEE", cityFeeAmount: Number(next.amount),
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
      (materialAmount <= 0 && !(materialAmount === 0 && allowNoCharge))
    ) {
      return null;
    }

    return {
      type: "MATERIAL",
      title: t("Ready to place your order"),
      description: t(additions.custom > 0
        ? "Pay the material total and additional charges. Your order will be created automatically after payment is confirmed."
        : "Pay the material total. Your order will be created automatically after payment is confirmed."),
      amount: materialAmount,
    };
  }

  if (!order && activeJob.status === "DEPOSIT_PAYMENT_PENDING") {
    return {
      type: "INSTALLATION_DEPOSIT",
      title: t("Installation deposit"),
      description: t("This is the next required payment before remeasurement can be scheduled."),
      amount: manualDiscount ? Math.min(Number(activeJob.depositAmountSnapshot), Number(manualDiscount.installation.total)) : Number(activeJob.depositAmountSnapshot),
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
      amount: roundMoney(Number(manualDiscount?.permit.total ?? activeJob.permit.permitFeeSnapshot) + additions.permit),
    };
  }

  if (!order && activeJob.status === "MATERIAL_PAYMENT_PENDING") {
    const cityFee = Number(manualDiscount?.city.total ?? activeJob.permit?.cityFee ?? 0) + additions.city;

    return {
      type: "MATERIAL",
      title: t(activeJob.permit ? "Materials + City Fee" : "Material payment"),
      description: t("Payment submits this estimate for administrative order review."),
      amount: roundMoney(materialAmount + cityFee),
    };
  }

  if (order && activeJob.status === "INSTALLATION_PAYMENT_PENDING") {
    const quote =
      activeJob.quotes.find((candidate) => candidate.status === "APPROVED") ??
      activeJob.quotes[0];
    const balance = roundMoney(
      Math.max(
        0,
        Number(manualDiscount?.installation.total ?? quote?.total ?? 0) + additions.installation + additions.custom - paidInstallationCredit(activeJob),
      ),
    );

    if (balance <= 0) return null;

    return {
      type: "INSTALLATION",
      title: t("Installation balance"),
      description: t("The remaining installation balance is now available for payment."),
      amount: balance,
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
  cardSurchargeFraction = 0,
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
  cardSurchargeFraction?: number;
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
  const deadlinePassed = useFirstPaymentExpired(firstPaymentExpiresAt);
  const expired = !order && (deadlinePassed || estimateStatus === "Expired");
  const isOwner = currentUserId === estimateOwnerId;
  const isInternalDealer = dealerNetwork ? dealerNetwork.payerType === "CUSTOMER" : dealerMode === "INTERNAL";
  const canPay = dealerNetwork ? dealerNetwork.canPay : isOwner && !isInternalDealer;
  const paymentPool = installationJob && installationJob.status !== "CANCELED"
    ? installationJob.payments : materialPayments;
  const pending = paymentPool.find(p => p.status === "PENDING" && p.stripeSessionId);
  // The resumed checkout can cover a partial or advance amount, not just schedule.next.
  const resumeAmount = expired && canPay && pending?.type === "INSTALLMENT"
    ? selectedInstallmentCheckout(paymentPool, paymentPool.filter(p => p.stripeSessionId === pending.stripeSessionId)
        .map(p => p.sequence))?.baseAmount
    : undefined;
  const installments = useInstallmentSelection(paymentSchedule, installationJob?.status !== "DEPOSIT_PAYMENT_PENDING", !expired);
  const custom = useCustomPayment(paymentSchedule, installationJob?.status !== "DEPOSIT_PAYMENT_PENDING"
    && !paymentBlockedReason && !networkPaymentBlocked && (!expired || Boolean(resumeAmount)),
    resumeAmount == null ? undefined : Number(resumeAmount).toFixed(2));
  if (estimateStatus === "Canceled" || paymentSchedule?.estimateCanceled) return null;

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
  const action: PaymentAction | null = custom.active ? {
    type: "INSTALLMENT" as const,
    amount: custom.preview.valid ? custom.preview.amount : 0,
    title: t("Custom project payment"),
    description: t("Choose an amount to apply toward your project installments."),
    requiresCityFeeAcceptance: Boolean(custom.preview.cityFeeKey),
    cityFeeAmount: custom.preview.cityFeeAmount,
  } : installments.isFullBalance ? {
    type: "INSTALLMENT" as const,
    sequence: installments.selected[0]?.sequence,
    amount: installments.amount,
    title: t("Full project balance"),
    description: t("Pay all remaining project installments, including payments not yet due."),
    requiresCityFeeAcceptance: Boolean(installments.cityFeeKey),
    cityFeeAmount: installments.cityFeeAmount,
  } : defaultAction;
  const cityKey = custom.active ? custom.preview.cityFeeKey : selectingInstallments ? installments.cityFeeKey : "";
  const cityFeeAccepted = Boolean(cityKey) && acceptedCityKey === cityKey;
  const hasSelection = custom.active ? custom.preview.valid : !selectingInstallments || installments.sequences.length > 0;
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
  const showPaymentOptions = canPay || (isOwner && isInternalDealer) || canRecordManualPayment;
  const customer = isOwner && ownerRole === "client";
  const expiryNotice = expired && showPaymentOptions && <p id={pending ? undefined : "estimate-payment"} role="status" className="mb-4 scroll-mt-28 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 print:hidden">
    {paymentExpiryNotice(locale, customer, Boolean(pending))}
  </p>;
  if (!showPaymentOptions || (expired && !pending) || !action || !Number.isFinite(action.amount) || (!custom.active && action.amount <= 0 && !(action.amount === 0 && (paymentSchedule || allowNoCharge || Number(manualDiscount?.discount ?? installationJob?.manualDiscountSummary?.discount) > 0)))) {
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
  const selectedSequences = custom.active ? custom.preview.allocations.map(({ row }) => row.sequence) : installments.sequences;
  const requiresMaterialAcceptance = ownerRole === "client" && (action.type === "MATERIAL" || (action.type === "INSTALLMENT" && selectedSequences.includes(paymentSchedule?.initialSequence ?? -1)));
  const activeCheckoutPayment = selectingInstallments
    ? selectedInstallmentCheckout(paymentPool, selectedSequences, custom.active ? action.amount : installments.amount)
    : paymentPool.find(payment => payment.type === action.type &&
        (action.sequence == null || payment.sequence === action.sequence) && payment.status === "PENDING" && payment.stripeSessionId);
  const checkoutStarted = Boolean(activeCheckoutPayment && (!expired || roundMoney(Number(activeCheckoutPayment.baseAmount)) === roundMoney(action.amount)));
  const showCardCheckoutAmounts = canPay;
  const cardBreakdown = getCardPaymentBreakdown({
    baseAmount: action.amount,
    surchargeFraction: cardSurchargeFraction,
    payment: activeCheckoutPayment,
  });

  const handlePayment = async () => {
    if (busy || !hasSelection || networkPaymentBlocked || fulfillmentBlocked) return;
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
        ...(fulfillmentRevision ? [fulfillmentRevision] as const : [] as const),
      );
      window.location.href = url;
    } catch (error) {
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
            {(fulfillment?.choice || separateDelivery) && showCardCheckoutAmounts ? (locale === "es" ? "Pago de hoy" : "Payment today")
              : t(showCardCheckoutAmounts ? "Payment total" : installments.isFullBalance || custom.active ? "Payment amount" : "Due now")}
          </p>
          <p aria-live="polite" className="text-2xl font-semibold tracking-tight text-slate-950">
            {formatMoney(
              showCardCheckoutAmounts
                ? cardBreakdown.totalAmount
                : action.amount,
            )}
          </p>
          {showCardCheckoutAmounts && (
            <CardFeeBreakdown
              locale={locale}
              breakdown={cardBreakdown}
              className="mt-2 text-left"
            />
          )}
        </div>
      </div>

      {custom.active ? <CustomPaymentAmount locale={locale} input={custom.input} preview={custom.preview} disabled={busy || expired}
        onChange={value => { custom.setInput(value); setAcceptedCityKey(""); }} />
        : installments.isFullBalance && <FullBalanceReview locale={locale} rows={installments.rows} cityFeePending={paymentSchedule?.cityFeePending} />}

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
          installments.setFullBalance(false); setAcceptedCityKey("");
        }}>{t(custom.active ? "Back to next payment" : "Pay another amount")}</Button>}
        {(installments.offerFullBalance || installments.isFullBalance) && <FullBalanceToggle locale={locale} selected={installments.isFullBalance}
          disabled={busy} onChange={() => { custom.disable(); installments.setFullBalance(!installments.isFullBalance); setAcceptedCityKey(""); }} />}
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
                busy || !hasSelection || networkPaymentBlocked || fulfillmentBlocked || (expired && !checkoutStarted) ||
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
                ? "Opening checkout..."
                : !hasSelection ? custom.active ? "Enter a valid amount" : "Select a payment"
                : (requiresDepositTerms && !depositTermsSatisfied) || (requiresMaterialAcceptance && !materialAccepted)
                  ? "Accept terms to continue"
                  : checkoutStarted
                    ? "Resume payment"
                    : action.amount === 0 ? action.requiresCityFeeAcceptance ? "Confirm City Fee" : ((action.type === "MATERIAL" || (action.type === "INSTALLMENT" && installments.sequences.includes(paymentSchedule?.initialSequence ?? -1))) ? (installationJob && installationJob.status !== "CANCELED" ? "Submit for order review" : "Confirm order") : "Confirm step") : action.type === "INSTALLMENT" && !custom.active && !installments.isFullBalance ? "Pay next installment" : "Continue to payment")}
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

export function EstimatePaymentCard(props: Omit<Parameters<typeof EstimatePaymentCardContent>[0], "locale">) {
  const { locale } = usePortalLanguage();
  const canViewHistory = props.canRecordManualPayment ||
    isEstimateBillingAccount(props.currentUserId, props.estimateOwnerId, props.dealerNetwork);
  return <div lang={locale} className="space-y-5"><EstimatePaymentCardContent key={props.estimateId} {...props} locale={locale} />
    {canViewHistory && <PaymentHistory
      key={`${props.estimateId}-${props.currentUserId}`}
      locale={locale}
      estimateId={props.estimateId}
      reviewPending={[...props.materialPayments, ...(props.installationJob?.payments ?? [])].some(p => p.refundReviewPending)}
    />}
  </div>;
}
