"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  CreditCard,
  Factory,
  MapPin,
  PackageCheck,
  Store,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { isApiError } from "@/app/api/_base";
import type { CompanyLocale } from "@/components/company/company-content";
import { deliveryError, deliveryStatusEs, deliveryText } from "@/lib/order-delivery-language";
import { hasDeliveryInstallation, requiresInstallationDeliveryReview } from "@/lib/estimate-fulfillment-policy";
import { checkoutErrorText } from "@/lib/estimate-payment-language";
import type {
  DeliveryType,
  InstallationAddress,
  InstallationJob,
  OrderDelivery,
  OrderFulfillmentMethod,
  OrderWithRelations,
} from "@/lib/types";
import {
  completeOrderDelivery,
  completeOrderPickup,
  createOrderDelivery,
  getOrderDeliveryQuoteConfirmation,
  type OrderDeliveryQuoteConfirmation,
  scheduleOrderDelivery,
  selectOrderFactoryPickup,
  selectOrderPickup,
} from "@/app/api/orders.api";
import {
  cancelCheckoutSession,
  createCheckoutSession,
} from "@/app/api/payments.api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { AddressAutocomplete } from "@/components/address-autocomplete";
import { AddressConfirmationPanel } from "@/components/address-confirmation-panel";
import { addressKey, addressText, useAddressConfirmation, withoutLocation } from "@/lib/use-address-confirmation";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/formatters";
import { titleCase } from "@/lib/installation-flow";
import { ManualPaymentDialog } from "@/components/payments/manual-payment-dialog";
import { EstimatePaymentLinkActions } from "@/components/estimates/estimate-payment-link-actions";
import { CardFeeBreakdown } from "@/components/payments/card-fee-breakdown";
import { getCardPaymentBreakdown } from "@/lib/card-payment";
import { paidPrincipal } from "@/lib/payment-accounting";
import { isEstimateBillingAccount } from "@/lib/rbac";
import { OrderPaymentSection } from "./order-payment-section";
import { WarehousePickupAddress } from "./warehouse-pickup-address";

const deliveryName = (type: DeliveryType) => {
  if (type === "INSTALLATION_OVERRIDE") return "Delivery with installation";
  if (type === "PRE_DELIVERY") return "Separate pre-delivery";
  if (type === "REDELIVERY") return "Redelivery";
  return "Delivery";
};

const displayDateTime = (value: string, locale: CompanyLocale) =>
  new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));

export function OrderDeliveryPanel({
  locale = "en",
  paymentTarget,
  order,
  installation,
  currentUserId,
  isOwner,
  isPrivileged,
  isAdmin,
  cardSurchargeFraction,
  canRecordManualPayment,
}: {
  locale?: CompanyLocale;
  paymentTarget: HTMLDivElement | null;
  order: OrderWithRelations;
  installation: Pick<InstallationJob, "status" | "canceledAt"> | null;
  currentUserId: number;
  isOwner: boolean;
  isPrivileged: boolean;
  isAdmin: boolean;
  cardSurchargeFraction: number;
  canRecordManualPayment: boolean;
}) {
  const t = deliveryText.bind(null, locale);
  const network = order.estimate.dealerNetwork;
  const canPay = network ? network.canPay : isOwner;
  const canCancelPaymentAttempt = isEstimateBillingAccount(currentUserId, order.estimate.idUser, network);
  const canSharePaymentLink = order.dealerModeSnapshot === "INTERNAL" &&
    (canPay || (isOwner && network?.payerType === "CUSTOMER"));
  const router = useRouter();
  const installationActive = hasDeliveryInstallation(installation);
  const dealerCustomer = order.user.role?.name === "dealer";
  const initialAddress = useMemo(
    () => ({
      street: dealerCustomer
        ? (order.estimate.customerStreet ?? "")
        : (order.user.street ?? ""),
      addressLine2: dealerCustomer
        ? (order.estimate.customerAddressLine2 ?? "")
        : (order.user.addressLine2 ?? ""),
      city: dealerCustomer
        ? (order.estimate.customerCity ?? "")
        : (order.user.city ?? ""),
      state: dealerCustomer
        ? (order.estimate.customerState ?? "")
        : (order.user.state ?? ""),
      postalCode: dealerCustomer
        ? (order.estimate.customerPostalCode ?? "")
        : (order.user.postalCode ?? ""),
    }),
    [dealerCustomer, order.estimate, order.user],
  );

  const [deliveries, setDeliveries] = useState(order.deliveries ?? []);
  const [fulfillmentMethod, setFulfillmentMethod] =
    useState<OrderFulfillmentMethod>(order.fulfillmentMethod);
  const [formType, setFormType] = useState<DeliveryType | null>(null);
  const [address, setAddress] = useState<InstallationAddress>(initialAddress);
  const [internalReason, setInternalReason] = useState("");
  const [taxable, setTaxable] = useState(false);
  // Un conflicto invalida solo el borrador de esa entrega y versión.
  const [scheduleDrafts, setScheduleDrafts] = useState<
    Record<number, { updatedAt: string; date?: string; conflict?: boolean }>
  >({});
  const [busy, setBusy] = useState(false);
  const selection = order.estimateFulfillment;
  const canceledInstallationChoice = selection?.choice === "INSTALLATION" && !installationActive &&
    Boolean(installation || deliveries.some(delivery => delivery.type === "INSTALLATION_OVERRIDE"));
  useEffect(() => {
    setFulfillmentMethod(order.fulfillmentMethod);
    setDeliveries(order.deliveries ?? []);
  }, [order.estimateFulfillment, order.fulfillmentMethod, order.deliveries]);
  const acceptedQuote = selection?.choice === "DELIVERY" && fulfillmentMethod === "UNDECIDED"
    ? selection.deliveryQuote : null;
  const [pendingQuote, setPendingQuote] = useState<(OrderDeliveryQuoteConfirmation & { context: string }) | null>(null);

  const addressRevision = useRef(0);
  const requestInFlight = useRef(false);
  const mounted = useRef(true);
  const requestContext = JSON.stringify([order.id, formType, initialAddress, order.status.name, installationActive, isOwner, isPrivileged, isAdmin,
    fulfillmentMethod, selection?.revision, taxable]);
  const quoteContext = JSON.stringify([requestContext, addressKey(address)]);
  const currentQuote = pendingQuote?.context === quoteContext ? pendingQuote : null;
  const latestContext = useRef(requestContext);
  latestContext.current = requestContext;
  useEffect(() => { mounted.current = true; const lifetime = addressRevision; return () => { mounted.current = false; lifetime.current++; }; }, []);
  const confirmation = useAddressConfirmation({ purpose: "DELIVERY", address, contextKey: requestContext,
    onAddressChange: setAddress, disabled: busy });
  const editAddress = (update: (current: InstallationAddress) => InstallationAddress) => {
    addressRevision.current++;
    setPendingQuote(null);
    confirmation.invalidate();
    setAddress(current => withoutLocation(update(current)));
  };

  const replaceDelivery = (updated: OrderDelivery) => {
    setDeliveries((current) =>
      current.map((delivery) =>
        delivery.id === updated.id ? updated : delivery,
      ),
    );
  };

  const choosePickup = async () => {
    setBusy(true);
    try {
      const result = await selectOrderPickup(order.id);
      if (result.canceledDelivery) {
        replaceDelivery(result.canceledDelivery);
      }
      setFulfillmentMethod("CUSTOMER_PICKUP");
      setFormType(null);
      toast.success(t("Pickup selected."));
      router.refresh();
    } catch (error) {
      toast.error(deliveryError(locale, error));
    } finally {
      setBusy(false);
    }
  };

  const chooseFactoryPickup = async () => {
    setBusy(true);
    try {
      const result = await selectOrderFactoryPickup(order.id);
      if (result.canceledDelivery) {
        replaceDelivery(result.canceledDelivery);
      }
      setFulfillmentMethod("FACTORY_PICKUP");
      setFormType(null);
      toast.success(t("Factory pickup selected."));
      router.refresh();
    } catch (error) {
      toast.error(deliveryError(locale, error));
    } finally {
      setBusy(false);
    }
  };

  const finishPickup = async () => {
    setBusy(true);
    try {
      await completeOrderPickup(order.id);
      toast.success(t("Pickup completed."));
      router.refresh();
    } catch (error) {
      toast.error(deliveryError(locale, error));
    } finally {
      setBusy(false);
    }
  };

  const calculateDelivery = async (useAccepted = false) => {
    const type = useAccepted ? "STANDARD" : formType;
    const destination = useAccepted ? acceptedQuote?.destination : address;
    if (!type || !destination || busy || requestInFlight.current || confirmation.checking) return;
    if (
      !destination.street.trim() ||
      !destination.city.trim() ||
      !destination.state.trim() ||
      !destination.postalCode.trim()
    ) {
      toast.error(t("Complete the entire delivery address."));
      return;
    }
    if (destination.street.trim().length > 150 || destination.city.trim().length > 100) {
      toast.error(t("Use no more than 150 characters for the street and 100 for the city."));
      return;
    }
    if ((destination.addressLine2 ?? "").trim().length > 150) {
      toast.error(t("Address details must be 150 characters or fewer."));
      return;
    }
    if (!/^[A-Za-z]{2}$/.test(destination.state.trim())) {
      toast.error(t("Enter the two-letter state code, for example FL."));
      return;
    }
    if (!/^\d{5}(?:-\d{4})?$/.test(destination.postalCode.trim())) {
      toast.error(t("Enter a valid 5-digit ZIP code or ZIP+4."));
      return;
    }
    if (type !== "STANDARD" && !internalReason.trim()) {
      toast.error(t("Enter the required internal reason."));
      return;
    }

    if (!useAccepted && !confirmation.isConfirmed) { toast.error(t("Confirm the delivery address before creating its charge.")); return; }
    requestInFlight.current = true;
    const revision = addressRevision.current, context = requestContext;
    const isCurrent = () => mounted.current && revision === addressRevision.current && context === latestContext.current;
    setBusy(true);
    try {
      const created = await createOrderDelivery(order.id, {
        type,
        ...(useAccepted ? { acceptedFulfillmentRevision: selection?.revision }
          : currentQuote ? { confirmedQuoteKey: currentQuote.confirmationKey } : {}),
        ...(destination.confirmedLocation ? { confirmedLocation: destination.confirmedLocation } : {}),
        street: destination.street.trim(),
        addressLine2: (destination.addressLine2 ?? "").trim() || null,
        city: destination.city.trim(),
        state: destination.state.trim().toUpperCase(),
        postalCode: destination.postalCode.trim(),
        taxable: isAdmin && !useAccepted ? taxable : undefined,
        internalReason:
          type === "STANDARD" ? undefined : internalReason.trim(),
      });
      if (!isCurrent()) return;
      setDeliveries((current) => [...current, created]);
      if (type !== "REDELIVERY") {
        setFulfillmentMethod(
          type === "INSTALLATION_OVERRIDE"
            ? "INSTALLATION_DELIVERY"
            : "COMPANY_DELIVERY",
        );
      }
      setFormType(null);
      setPendingQuote(null);
      setInternalReason("");
      setTaxable(false);
      toast.success(t("Delivery address verified and charge added for payment."));
      router.refresh();
    } catch (error) {
      if (!isCurrent()) return;
      const nextQuote = selection && type === "STANDARD" && !useAccepted ? getOrderDeliveryQuoteConfirmation(error) : null;
      if (nextQuote) {
        setPendingQuote({ ...nextQuote, context: quoteContext });
      } else if (!confirmation.handleFinalError(error)) {
        toast.error(deliveryError(locale, error));
        if (useAccepted) router.refresh();
      }
    } finally {
      requestInFlight.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  const payDelivery = async (delivery: OrderDelivery) => {
    if (requiresInstallationDeliveryReview(delivery, installation)) return;
    setBusy(true);
    try {
      const { url } = await createCheckoutSession(
        order.idEst,
        "DELIVERY",
        delivery.sequence,
      );
      window.location.href = url;
    } catch (error) {
      toast.error(checkoutErrorText(locale, error));
      setBusy(false);
    }
  };

  const cancelDeliveryPayment = async (delivery: OrderDelivery) => {
    setBusy(true);
    try {
      const result = await cancelCheckoutSession(
        order.idEst,
        "DELIVERY",
        delivery.sequence,
      );
      if (result.status === "paid") {
        toast.success(t("Delivery payment was already confirmed."));
        router.refresh();
        return;
      }

      if (delivery.payment) {
        replaceDelivery({
          ...delivery,
          payment: {
            ...delivery.payment,
            status: "CANCELED",
            stripeSessionId: null,
          },
        });
      }
      toast.success(t("Payment attempt canceled."));
      router.refresh();
    } catch (error) {
      toast.error(deliveryError(locale, error));
    } finally {
      setBusy(false);
    }
  };

  const scheduleDraft = (delivery: OrderDelivery) => {
    const draft = scheduleDrafts[delivery.id];
    return draft?.updatedAt === delivery.updatedAt ? draft : undefined;
  };

  const handleDeliveryUpdateError = (delivery: OrderDelivery, error: unknown) => {
    toast.error(deliveryError(locale, error));
    if (isApiError(error) && error.status === 409) {
      setScheduleDrafts((current) => ({
        ...current,
        [delivery.id]: { updatedAt: delivery.updatedAt, conflict: true },
      }));
      router.refresh();
    }
  };

  const schedule = async (delivery: OrderDelivery) => {
    const localDate = scheduleDraft(delivery)?.date;
    if (!localDate || Number.isNaN(new Date(localDate).getTime())) {
      toast.error(t("Select a valid delivery date and time."));
      return;
    }
    setBusy(true);
    try {
      replaceDelivery(
        await scheduleOrderDelivery(
          delivery.id,
          new Date(localDate).toISOString(),
          delivery.updatedAt,
        ),
      );
      toast.success(t("Delivery scheduled."));
      router.refresh();
    } catch (error) {
      handleDeliveryUpdateError(delivery, error);
    } finally {
      setBusy(false);
    }
  };

  const complete = async (delivery: OrderDelivery) => {
    setBusy(true);
    try {
      replaceDelivery(await completeOrderDelivery(delivery.id));
      toast.success(t("Delivery completed."));
      router.refresh();
    } catch (error) {
      handleDeliveryUpdateError(delivery, error);
    } finally {
      setBusy(false);
    }
  };

  const preparing = order.status.name === "Preparing for pickup";
  const ready = order.status.name === "Ready to pick up";
  const fulfillmentStage = preparing || ready;
  const releaseBlocked = order.paymentSchedule?.canRelease === false;
  const releasePaymentRelevant = [
    "Awaiting release",
    "Preparing for pickup",
    "Ready to pick up",
  ].includes(order.status.name);
  const activePrimaryDelivery = deliveries.some(
    (delivery) =>
      delivery.type !== "REDELIVERY" && delivery.status !== "CANCELED",
  );
  const canChoose = fulfillmentStage && (isOwner || isPrivileged);
  const factoryPickupLocked =
    fulfillmentMethod === "FACTORY_PICKUP" && !isPrivileged;
  const canCreateStandard =
    canChoose &&
    !installationActive &&
    !activePrimaryDelivery &&
    !factoryPickupLocked;
  const canCreateSpecial =
    fulfillmentStage &&
    installationActive &&
    isAdmin &&
    !activePrimaryDelivery;
  const canCreateRedelivery =
    isAdmin &&
    ["Delivered", "Installation in progress", "Installed"].includes(
      order.status.name,
    );

  return (
    <section id="pickup-delivery" className="scroll-mt-28 rounded-xl border bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{t("Pickup & Delivery")}</h2>
          {fulfillmentStage && !installationActive && !activePrimaryDelivery && (
            <p className="text-sm text-muted-foreground">
              {t("Pickup is free. A valid delivery address, including the correct ZIP code, is required for delivery.")}
            </p>
          )}
        </div>
      </div>

      {releasePaymentRelevant && releaseBlocked && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          {t("Pay the installments required for material release before pickup or delivery.")}
        </p>
      )}
      {installationActive && (
        <div className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950">
          <strong className="block">{t("Delivery included with installation")}</strong>
          <span>
            {t("Materials travel with the installation crew at no additional delivery charge unless an administrator creates an exception or a separate pre-delivery.")}
          </span>
        </div>
      )}

      {selection && !canceledInstallationChoice && !installationActive && !activePrimaryDelivery && fulfillmentMethod === "UNDECIDED" && (
        <div className="mt-4 rounded-lg border p-4 text-sm">
          {acceptedQuote ? (
            <>
              <strong>{t("Delivery accepted on the estimate")} · {formatMoney(acceptedQuote.total)}</strong>
              <p className="mt-1">{addressText(acceptedQuote.destination)}</p>
              {canCreateStandard && !formType && (
                <Button className="mt-3" disabled={busy} onClick={() => void calculateDelivery(true)}>
                  <Truck className="h-4 w-4" /> {t("Use accepted delivery")}
                </Button>
              )}
            </>
          ) : selection.choice === "PICKUP" ? (
            <strong>{t("Warehouse pickup selected on the estimate")}</strong>
          ) : selection.choice === "INSTALLATION" ? (
            <strong>{t("Installation selected on the estimate")}</strong>
          ) : (
            <strong>{t("Delivery selected on the estimate")}</strong>
          )}
        </div>
      )}

      {fulfillmentStage && !installationActive && !activePrimaryDelivery && (
        <div className="mt-4 rounded-lg border p-4">
          {fulfillmentMethod === "CUSTOMER_PICKUP" ? (
            <div>
              <WarehousePickupAddress locale={locale} />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <strong className="flex items-center gap-2">
                    <Store className="h-4 w-4" /> {t("Pickup selected")}
                  </strong>
                  {!releaseBlocked && (
                    <p className="mt-1 text-sm text-muted-foreground">
                      {ready
                        ? t("This order is ready for pickup.")
                        : t("An administrator will mark the order Ready to pick up when the materials are available.")}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {canCreateStandard && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => setFormType("STANDARD")}
                    >
                      {t("Change to delivery")}
                    </Button>
                  )}
                  {isAdmin && preparing && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => void chooseFactoryPickup()}
                    >
                      <Factory className="h-4 w-4" /> {t("Change to factory pickup")}
                    </Button>
                  )}
                  {isPrivileged && ready && (
                    <Button
                      disabled={busy || releaseBlocked}
                      onClick={() => void finishPickup()}
                    >
                      <PackageCheck className="h-4 w-4" /> {t("Complete pickup")}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          ) : fulfillmentMethod === "FACTORY_PICKUP" ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <strong className="flex items-center gap-2">
                  <Factory className="h-4 w-4" /> {t("Factory pickup selected")}
                </strong>
                {!releaseBlocked && (
                  <p className="mt-1 text-sm text-muted-foreground">
                    {ready
                      ? t("Pickup is authorized. Follow the pickup instructions provided by the company.")
                      : t("Pickup instructions will be provided when the order is ready.")}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {isPrivileged && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void choosePickup()}
                  >
                    <Store className="h-4 w-4" /> {t("Change to pickup")}
                  </Button>
                )}
                {canCreateStandard && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => setFormType("STANDARD")}
                  >
                    {t("Change to delivery")}
                  </Button>
                )}
                {isPrivileged && ready && (
                  <Button disabled={busy || releaseBlocked} onClick={() => void finishPickup()}>
                    <PackageCheck className="h-4 w-4" /> {t("Complete pickup")}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div>
              {!selection && <strong>{t("Choose how to receive this order")}</strong>}
              <div className="mt-3 flex flex-wrap gap-2">
                {canChoose && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void choosePickup()}
                  >
                    <Store className="h-4 w-4" /> {selection?.choice === "PICKUP" ? t("Confirm warehouse pickup") : t("Pickup")}
                  </Button>
                )}
                {isAdmin && (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void chooseFactoryPickup()}
                  >
                    <Factory className="h-4 w-4" /> {t("Factory pickup")}
                  </Button>
                )}
                {canCreateStandard && (
                  <Button
                    disabled={busy}
                    onClick={() => {
                      if (acceptedQuote) editAddress(() => acceptedQuote.destination);
                      setFormType("STANDARD");
                    }}
                  >
                    <Truck className="h-4 w-4" /> {acceptedQuote ? t("Use a different delivery address") : t("Calculate delivery")}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {canCreateSpecial && formType === null && (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => setFormType("INSTALLATION_OVERRIDE")}
          >
            {t("Charge delivery with installation")}
          </Button>
          <Button variant="outline" onClick={() => setFormType("PRE_DELIVERY")}>
            {t("Add separate pre-delivery")}
          </Button>
        </div>
      )}

      {canCreateRedelivery && formType === null && (
        <div className="mt-4">
          <Button variant="outline" onClick={() => setFormType("REDELIVERY")}>
            {t("Add redelivery charge")}
          </Button>
        </div>
      )}

      {formType && (
        <div className="mt-4 space-y-4 rounded-lg border border-dashed p-4">
          <div>
            <strong>{t(deliveryName(formType))}</strong>
            <p className="text-sm text-muted-foreground">
              {t("Enter the complete delivery address, including the correct ZIP code. It must be verified before a delivery charge can be created.")}
            </p>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="md:col-span-2">
              <Label htmlFor="delivery-street">{t("Street")}</Label>
              <AddressAutocomplete
                locale={locale}
                id="delivery-street"
                value={address.street}
                maxLength={150}
                disabled={busy}
                contextKey={JSON.stringify([address.city, address.state, address.postalCode])}
                onAddressSelect={(selected) => editAddress((current) => ({ ...current, ...selected }))}
                onChange={(event) =>
                  editAddress((current) => ({
                    ...current,
                    street: event.target.value,
                  }))
                }
              />
            </div>
            <div className="md:col-span-2">
              <Label htmlFor="delivery-address-line2">{t("Apartment, suite, unit, etc. (optional)")}</Label>
              <Input
                id="delivery-address-line2"
                value={address.addressLine2 ?? ""}
                maxLength={150}
                disabled={busy}
                autoComplete="address-line2"
                placeholder={t("e.g. Apt 4B, Suite 200, Building C")}
                onChange={(event) => editAddress((current) => ({ ...current, addressLine2: event.target.value }))}
              />
            </div>
            <div>
              <Label htmlFor="delivery-city">{t("City")}</Label>
              <Input
                id="delivery-city"
                value={address.city}
                maxLength={100}
                disabled={busy}
                autoComplete="address-level2"
                onChange={(event) =>
                  editAddress((current) => ({
                    ...current,
                    city: event.target.value,
                  }))
                }
              />
            </div>
            <div className="grid grid-cols-[1fr_1.4fr] gap-3">
              <div>
                <Label htmlFor="delivery-state">{t("State")}</Label>
                <Input
                  id="delivery-state"
                  value={address.state}
                  disabled={busy}
                  maxLength={2}
                  autoComplete="address-level1"
                  onChange={(event) =>
                    editAddress((current) => ({
                      ...current,
                      state: event.target.value.toUpperCase(),
                    }))
                  }
                />
              </div>
              <div>
                <Label htmlFor="delivery-zip">{t("ZIP code")}</Label>
                <Input
                  id="delivery-zip"
                  value={address.postalCode}
                  disabled={busy}
                  maxLength={10}
                  inputMode="numeric"
                  autoComplete="postal-code"
                  placeholder={t("12345 or 12345-6789")}
                  onChange={(event) =>
                    editAddress((current) => ({
                      ...current,
                      postalCode: event.target.value,
                    }))
                  }
                />
              </div>
            </div>
          </div>

          <AddressConfirmationPanel locale={locale} confirmation={confirmation} address={address} purpose="delivery"
            disabled={busy || confirmation.checking} onEdit={() => editAddress(current => current)} />
          <Button type="button" disabled={busy || confirmation.checking} onClick={() => void confirmation.review()}>{t("Use this address")}</Button>

          {formType !== "STANDARD" && (
            <div>
              <Label htmlFor="delivery-internal-reason">
                {t("Internal reason (required)")}
              </Label>
              <Textarea
                id="delivery-internal-reason"
                value={internalReason}
                maxLength={1000}
                onChange={(event) => setInternalReason(event.target.value)}
                placeholder={t("Company-only explanation; the customer will not see it")}
              />
            </div>
          )}

          {isAdmin && (
            <label className="flex items-start gap-3 rounded-lg border p-3 text-sm">
              <Checkbox
                checked={taxable}
                onCheckedChange={(checked) => { setPendingQuote(null); setTaxable(Boolean(checked)); }}
                className="mt-0.5"
              />
              <span>
                <strong className="block">{t("Apply sales tax")}</strong>
                {t("Leave this off when the separately stated delivery charge is treated as non-taxable.")}
              </span>
            </label>
          )}

          {currentQuote && (
            <div aria-live="polite" className="rounded-md border p-3 text-sm">
              <strong>{t("Delivery quote")} · {formatMoney(currentQuote.quote.total)}</strong>
              <p>{addressText(currentQuote.quote.destination)}</p>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                addressRevision.current++;
                confirmation.invalidate();
                setPendingQuote(null);
                setFormType(null);
                setInternalReason("");
                setTaxable(false);
              }}
            >
              {t("Cancel")}
            </Button>
            <Button disabled={busy || confirmation.checking || !confirmation.isConfirmed} onClick={() => void calculateDelivery()}>
              <MapPin className="h-4 w-4" /> {currentQuote ? t("Accept delivery quote") : t("Calculate delivery charge")}
            </Button>
          </div>
        </div>
      )}

      <div className="mt-4 space-y-4">
        {deliveries.map((delivery) => {
          const status = delivery.status === "CANCELED" || delivery.canceledAt
            ? "CANCELED" : delivery.completedAt ? "COMPLETED" : delivery.status;
          const installationReview = status !== "COMPLETED" && status !== "CANCELED" &&
            requiresInstallationDeliveryReview(delivery, installation);
          const draft = scheduleDraft(delivery);
          const activeCheckout = Boolean(
            delivery.payment?.status === "PENDING" &&
              delivery.payment.stripeSessionId,
          );
          const requiresTeamReview = Boolean(selection && delivery.type === "STANDARD" && delivery.status !== "CANCELED" && (
            delivery.paidAt || delivery.scheduledFor || delivery.payment?.status === "PAID" || delivery.payment?.status === "REFUNDED" ||
            (delivery.payment && paidPrincipal(delivery.payment) > 0) || ["READY_TO_SCHEDULE", "SCHEDULED", "COMPLETED"].includes(delivery.status)
          ));
          const pickupAllowed =
            canChoose &&
            !requiresTeamReview &&
            !installationActive &&
            delivery.type === "STANDARD" &&
            delivery.status === "PAYMENT_DUE" &&
            !delivery.paidAt &&
            delivery.payment?.status !== "PAID" &&
            delivery.payment?.status !== "REFUNDED";
          const cardBreakdown = getCardPaymentBreakdown({
            baseAmount: Number(delivery.total),
            surchargeFraction: cardSurchargeFraction,
            payment: delivery.payment,
          });

          return (
            <div key={delivery.id} className="rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>
                  {t(deliveryName(delivery.type))} #{delivery.sequence}
                </strong>
                <Badge
                  variant={
                    status === "COMPLETED" ? "default" : "secondary"
                  }
                >
                  {installationReview ? t("Delivery needs review") : (locale === "es" && deliveryStatusEs[status]) || titleCase(status)}
                </Badge>
              </div>

              <div className="mt-3 grid gap-3 text-sm md:grid-cols-2">
                <div>
                  <div className="text-muted-foreground">{t("Destination")}</div>
                  <div className="font-medium">
                    {[delivery.destinationStreet, delivery.destinationAddressLine2].filter(Boolean).join(", ")}, {delivery.destinationCity},{" "}
                    {delivery.destinationState} {delivery.destinationPostalCode}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">{t("Road distance")}</div>
                  <div className="font-medium">
                    {Number(delivery.roadMiles).toFixed(2)} {t("one-way miles")}
                  </div>
                </div>
              </div>

              <div className="ml-auto mt-3 max-w-lg space-y-1 text-sm">
                <div className="flex justify-between gap-3">
                  <span>
                    {locale === "es"
                      ? `Precio base (incluye ${Number(delivery.includedMilesSnapshot)} millas)`
                      : `Base price · first ${Number(delivery.includedMilesSnapshot)} miles`}
                  </span>
                  <span>{formatMoney(Number(delivery.basePriceSnapshot))}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span>
                    {t("Additional miles")} ·{" "}
                    {Number(delivery.additionalMiles).toFixed(2)} ×{" "}
                    {formatMoney(Number(delivery.additionalMilePriceSnapshot))}
                  </span>
                  <span>
                    {formatMoney(
                      Number(delivery.additionalMiles) *
                        Number(delivery.additionalMilePriceSnapshot),
                    )}
                  </span>
                </div>
                {Number(delivery.tollAmount) > 0 && (
                  <div className="flex justify-between gap-3">
                    <span>{t("Tolls")}</span>
                    <span>{formatMoney(Number(delivery.tollAmount))}</span>
                  </div>
                )}
                {Number(delivery.taxAmount) > 0 && (
                  <div className="flex justify-between gap-3">
                    <span>{t("Sales Tax")}</span>
                    <span>{formatMoney(Number(delivery.taxAmount))}</span>
                  </div>
                )}
                <div className="flex justify-between gap-3 border-t pt-2 font-semibold">
                  <span>{t("Delivery total")}</span>
                  <span>{formatMoney(Number(delivery.total))}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("Additional mileage is prorated using the measured one-way road distance. Return mileage is not charged automatically.")}
                </p>
              </div>

              {isAdmin && delivery.internalReason && (
                <p className="mt-3 rounded-md bg-slate-50 p-2 text-xs">
                  <strong>{t("Internal reason:")}</strong> {delivery.internalReason}
                </p>
              )}

              {installationReview && (
                <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                  {t("This delivery requires an active installation. Contact our team to review the charge.")}
                </p>
              )}

              {!installationReview && status !== "CANCELED" && delivery.scheduledFor && Number.isFinite(Date.parse(delivery.scheduledFor)) && (
                <p className="mt-3 text-sm">
                  <CalendarDays className="mr-1 inline h-4 w-4" /> {t(status === "COMPLETED" ? "Previously scheduled for" : "Scheduled for")}{" "}
                  <strong><time dateTime={delivery.scheduledFor} suppressHydrationWarning>{displayDateTime(delivery.scheduledFor, locale)}</time></strong>
                </p>
              )}

              {!installationReview && status === "PAYMENT_DUE" && (canPay || canSharePaymentLink || canRecordManualPayment) && (
                <OrderPaymentSection
                  locale={locale}
                  target={paymentTarget}
                  title={`${t(deliveryName(delivery.type))} #${delivery.sequence}`}
                  description={[delivery.destinationStreet, delivery.destinationAddressLine2, delivery.destinationCity, `${delivery.destinationState} ${delivery.destinationPostalCode}`].filter(Boolean).join(", ")}
                  amount={Number(delivery.total)}
                >
                  {canPay &&
                    order.dealerModeSnapshot !== "INTERNAL" &&
                    delivery.status === "PAYMENT_DUE" && (
                      <div className="mt-4 space-y-2">
                        <div className="ml-auto max-w-md rounded-lg border p-3 text-sm">
                          <div className="flex items-center justify-between gap-3 font-semibold">
                            <span>{t("Payment total")}</span>
                            <span>{formatMoney(cardBreakdown.totalAmount)}</span>
                          </div>
                          <CardFeeBreakdown
                            locale={locale}
                            breakdown={cardBreakdown}
                            className="mt-2"
                          />
                        </div>
                        <Button
                          className="w-full"
                          disabled={busy}
                          onClick={() => void payDelivery(delivery)}
                        >
                          <CreditCard className="h-4 w-4" />{" "}
                          {activeCheckout
                            ? t("Resume delivery payment")
                            : t("Pay delivery")}
                          {" · "}
                          {formatMoney(cardBreakdown.totalAmount)}
                        </Button>
                      </div>
                    )}

                  {canSharePaymentLink &&
                    delivery.status === "PAYMENT_DUE" && (
                      <div className="mt-4 space-y-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-800">
                        <p>{t("Send the payment link to the final customer.")}</p>
                        <EstimatePaymentLinkActions
                          locale={locale}
                          estimateId={order.idEst}
                          estimateNumber={order.estimate.number}
                          showShare
                          size="sm"
                        />
                      </div>
                    )}

                  {canRecordManualPayment && delivery.status === "PAYMENT_DUE" && (
                    <div className="mt-4 flex justify-end">
                      <ManualPaymentDialog
                        locale={locale}
                        estimateId={order.idEst}
                        type="DELIVERY"
                        sequence={delivery.sequence}
                        amount={Number(delivery.total)}
                        label={t("Record delivery payment")}
                        onRecorded={(payment) => {
                          replaceDelivery({
                            ...delivery,
                            status: "READY_TO_SCHEDULE",
                            paidAt: payment.paidAt ?? new Date().toISOString(),
                            payment,
                          });
                          router.refresh();
                        }}
                      />
                    </div>
                  )}
                </OrderPaymentSection>
              )}

              {activeCheckout && status === "PAYMENT_DUE" && (
                <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
                  <strong className="block">{t("Payment checkout is active")}</strong>
                  <p className="mt-1">
                    {pickupAllowed && t("The billing account must cancel this payment attempt before switching to free pickup.")}{" "}
                    {t("Returning to this page does not cancel Stripe checkout.")}
                  </p>
                  {canCancelPaymentAttempt && (
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      className="mt-3"
                      disabled={busy}
                      onClick={() => void cancelDeliveryPayment(delivery)}
                    >
                      <XCircle className="h-4 w-4" /> {t("Cancel payment attempt")}
                    </Button>
                  )}
                </div>
              )}

              {pickupAllowed && !activeCheckout && (
                <div className="mt-3 flex justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void choosePickup()}
                  >
                    <Store className="h-4 w-4" /> {t("Change to free pickup")}
                  </Button>
                </div>
              )}

              {requiresTeamReview && (
                <p className="mt-3 text-sm text-muted-foreground">{t("Contact our team to review changes to this delivery.")}</p>
              )}

              {isPrivileged &&
                !draft?.conflict &&
                delivery.type !== "INSTALLATION_OVERRIDE" &&
                (status === "READY_TO_SCHEDULE" || status === "SCHEDULED") && (
                  <div className="mt-4 space-y-3 border-t pt-4">
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="min-w-64 flex-1">
                        <Label htmlFor={`delivery-date-${delivery.id}`}>
                          {t("Delivery date and time")}
                        </Label>
                        <Input
                          id={`delivery-date-${delivery.id}`}
                          type="datetime-local"
                          value={draft?.date ?? ""}
                          onChange={(event) =>
                            setScheduleDrafts((current) => ({
                              ...current,
                              [delivery.id]: { updatedAt: delivery.updatedAt, date: event.target.value },
                            }))
                          }
                        />
                      </div>
                      <Button
                        variant="outline"
                        disabled={busy || releaseBlocked}
                        onClick={() => void schedule(delivery)}
                      >
                        {t("Schedule")}
                      </Button>
                      <Button
                        disabled={busy || releaseBlocked}
                        onClick={() => void complete(delivery)}
                      >
                        {t("Complete delivery")}
                      </Button>
                    </div>
                  </div>
                )}

              {installationActive && delivery.type === "INSTALLATION_OVERRIDE" &&
                status === "READY_TO_SCHEDULE" && (
                  <p className="mt-4 rounded-md bg-blue-50 p-3 text-sm text-blue-800">
                    {t("Paid. This delivery uses the accepted installation appointment and completes automatically when installation starts.")}
                  </p>
                )}
            </div>
          );
        })}
      </div>

      {order.status.name === "Picked up" && (
        <p className="mt-4 text-sm font-medium text-emerald-800">{t("Pickup completed.")}</p>
      )}
      {["Pending", "In production", "Awaiting release"].includes(order.status.name) && deliveries.length === 0 && !installationActive && (
        <p className="mt-4 text-sm text-muted-foreground">
          {t("Pickup or delivery becomes available after the material release stage.")}
        </p>
      )}
    </section>
  );
}
