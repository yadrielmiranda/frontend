"use client";

import { useEffect, useState } from "react";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { summaryText } from "@/lib/estimate-financial-language";
import { paymentMethodText } from "@/lib/estimate-payment-language";
import { MaterialRevisionAccess } from "@/components/estimates/material-revisions/material-revision-access";
import { EstimatePaymentCard } from "@/components/estimates/estimate-payment-card";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import type { InstallationJob, OrderWithRelations } from "@/lib/types";
import { formatDateEn, formatDateEs, formatMoney } from "@/lib/formatters";
import { OrderStatusBadge } from "@/components/orders/order-status-badge";
import { OrderFulfillmentStatus, visibleOrderStatus } from "@/components/orders/order-fulfillment-status";
import { OrderInstallationPanel } from "@/components/orders/order-installation-panel";
import { InstallationSummaryPanel } from "@/components/orders/installation-summary-panel";
import { OrderExtraChargesPanel } from "@/components/orders/order-extra-charges-panel";
import { OrderMaterialPanel } from "@/components/orders/order-material-panel";
import { OrderDeliveryPanel } from "@/components/orders/order-delivery-panel";
import { DealerEarningsSummaryCard } from "@/components/estimates/dealer-earnings-summary";
import { DealerCompanyMaterialSummary, NetworkProfitBreakdownCard } from "@/components/estimates/network-profit-breakdown-card";
import { MaterialProfitAdjustments } from "@/components/estimates/material-profit-adjustments";
import { internalDealerServiceEarnings } from "@/lib/dealer-service-earnings";

export function OrderDetails({
  order,
  installation,
  installationDetailsRestricted,
  isOwner,
  currentUserId,
  isPrivileged,
  isAdmin,
  isDealer,
  canEdit,
  canViewFinancials,
  cardSurchargeFraction,
  canRecordManualPayment,
}: {
  order: OrderWithRelations;
  installation: InstallationJob | null;
  installationDetailsRestricted: boolean;
  isOwner: boolean;
  currentUserId: number;
  isPrivileged: boolean;
  isAdmin: boolean;
  isDealer: boolean;
  canEdit: boolean;
  canViewFinancials: boolean;
  cardSurchargeFraction: number;
  canRecordManualPayment: boolean;
}) {
  const { locale } = usePortalLanguage();
  const es = locale === "es";
  const t = summaryText(locale);
  const formatDate = es ? formatDateEs : formatDateEn;
  const [paymentTarget, setPaymentTarget] = useState<HTMLDivElement | null>(null);
  const installationState = installationDetailsRestricted
    ? order.estimate.installationJob ?? order.estimate.installationSummary ?? null
    : installation;
  const dealerNetwork = order.dealerNetwork ?? order.estimate?.dealerNetwork;
  const canShowPersonalProfit = !isDealer || dealerNetwork?.canAssist !== false;
  const participantProfits = canShowPersonalProfit && isDealer ? dealerNetwork?.participantProfits : undefined;
  const companyMaterial = canShowPersonalProfit && isDealer ? order.dealerCompanyMaterialProfit : undefined;
  const showNetworkProfit = (isAdmin && Boolean(order.networkProfitBreakdown))
    || (participantProfits?.length ?? 0) > (order.dealerEarnings ? 1 : 0);
  const serviceEarnings = internalDealerServiceEarnings({
    dealerMode: order.estimate?.dealerModeSnapshot ?? order.dealerModeSnapshot, network: order.estimate?.dealerNetwork,
    summary: order.estimate?.customerChargesSummary,
  });

  useEffect(() => {
    if (!paymentTarget) return;
    // Reajustar los enlaces directos tras montar los cobros adicionales en su portal.
    const scrollToSection = () => {
      const anchor = window.location.hash.slice(1);
      if (anchor === "estimate-payment" || anchor === "order-additional-payments" || anchor === "pickup-delivery") {
        document.getElementById(anchor)?.scrollIntoView({ block: "start" });
      }
    };
    scrollToSection();
    window.addEventListener("hashchange", scrollToSection);
    return () => window.removeEventListener("hashchange", scrollToSection);
  }, [paymentTarget, order.id]);

  return (
    <div lang={locale} className="space-y-6">
      <MaterialRevisionAccess estimateId={order.idEst} context="order" locale={locale} />
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">{es ? "Orden" : "Order"} #{order.number}</h1>
          <p className="text-sm text-muted-foreground mt-1 flex items-center gap-2">
            <span>{es ? "Fecha de creación" : "Created"}: {formatDate(order.date)}</span>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href="/orders">{es ? "Volver a Órdenes" : "Back to Orders"}</Link>
          </Button>

          {isAdmin && (
            <Button asChild variant="outline">
              <Link href={`/orders/${order.id}/factory-import`}>{es ? "Importar orden de fábrica" : "Import factory order"}</Link>
            </Button>
          )}

          {canEdit ? (
            <Button asChild>
              <Link href={`/orders/${order.id}/edit`}>{es ? "Editar estado" : "Edit Status"}</Link>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Core info (todo el mundo lo ve) */}
      <div className="rounded-xl border bg-white shadow-sm p-5 space-y-4">
        <h2 className="text-lg font-semibold">{es ? "Resumen" : "Summary"}</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-muted-foreground">{es ? "Cotización" : "Estimate"}</div>
            <div className="font-medium">
              #{order.estimate?.number} — {order.estimate?.name}
            </div>
            <div className="mt-2">
              <Button asChild variant="outline" size="sm">
                <Link href={`/estimates/${order.estimate?.id}`}>
                  {es ? "Ver cotización" : "View Estimate"}
                </Link>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-[auto_1fr] content-start gap-x-6 gap-y-3">
            <div>
              <div className="text-muted-foreground">{es ? "Unidades" : "Units"}</div>
              <div className="font-medium">{order.units}</div>
            </div>
            <div>
              <div className="text-muted-foreground">{es ? "Estado de la orden" : "Order status"}</div>
              <div className="font-medium">
                <OrderStatusBadge locale={locale} name={visibleOrderStatus(order, isPrivileged)} />
                {order.status?.name === "Installed" && Number(order.paymentSchedule?.balance) > 0 && <span className="ml-2 text-amber-700">{es ? "Saldo pendiente" : "Balance due"}</span>}
              </div>
            </div>
            <div className="col-span-2 border-t pt-3">
              <div className="text-muted-foreground">{es ? "Recogida y entrega" : "Pickup & Delivery"}</div>
              <OrderFulfillmentStatus order={order} locale={locale} />
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border bg-white p-4 shadow-sm sm:p-5">
        <div className="grid min-w-0 grid-cols-1 items-start gap-5 md:grid-cols-2">
          <OrderMaterialPanel locale={locale} order={order} />
          {installationDetailsRestricted ? (
            <InstallationSummaryPanel estimate={order.estimate} locale={locale}
              estimateStatus={order.estimate.status?.name} paymentSchedule={order.paymentSchedule} />
          ) : installation ? (
            <OrderInstallationPanel
              locale={locale}
              paymentTarget={paymentTarget}
              order={order}
              initialJob={installation}
              isOwner={isOwner}
              cardSurchargeFraction={cardSurchargeFraction}
              canRecordManualPayment={canRecordManualPayment}
            />
          ) : (
            <section className="min-w-0 overflow-hidden rounded-lg border bg-white">
              <h2 className="bg-slate-50 px-4 py-3 text-sm font-semibold">
                {t("Installation & services")}
              </h2>
              <div className="flex items-center justify-between gap-4 p-4 text-sm">
                <span className="text-muted-foreground">{t("Installation")}</span>
                <span className="font-medium">{t("Not included")}</span>
              </div>
            </section>
          )}
        </div>
      </div>

      <OrderDeliveryPanel
        locale={locale}
        paymentTarget={paymentTarget}
        order={order}
        installation={installationState}
        currentUserId={currentUserId}
        isOwner={isOwner}
        isPrivileged={isPrivileged}
        isAdmin={isAdmin}
        cardSurchargeFraction={cardSurchargeFraction}
        canRecordManualPayment={canRecordManualPayment}
      />

      {installationState && installationState.status !== "CANCELED" && (
        <OrderExtraChargesPanel
          locale={locale}
          paymentTarget={paymentTarget}
          order={order}
          isOwner={isOwner}
          isPrivileged={isPrivileged}
          cardSurchargeFraction={cardSurchargeFraction}
          canRecordManualPayment={canRecordManualPayment}
        />
      )}

      {showNetworkProfit ? (
        <NetworkProfitBreakdownCard locale={locale} breakdown={order.networkProfitBreakdown} isAdmin={isAdmin} participantProfits={participantProfits} dealerCompanyMaterialProfit={companyMaterial} />
      ) : canShowPersonalProfit && order.dealerEarnings && (
        <DealerEarningsSummaryCard locale={locale} earnings={order.dealerEarnings} serviceProfit={serviceEarnings.dealer} />
      )}

      {!showNetworkProfit && companyMaterial && <DealerCompanyMaterialSummary locale={locale} profit={companyMaterial} />}
      {!showNetworkProfit && isPrivileged && order.subdealerEarnings && <DealerEarningsSummaryCard locale={locale} label={t(serviceEarnings.subdealer === undefined ? "Subdealer material earnings" : "Subdealer Profit")} earnings={order.subdealerEarnings} serviceProfit={serviceEarnings.subdealer} />}

      {/* Privileged info (solo admin/operator) */}
      {canViewFinancials ? (
        <div className="rounded-xl border bg-white shadow-sm p-5 space-y-4">
          <div>
            <h2 className="text-lg font-semibold">
              {t("Material financial summary")}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t("Installation profit is not included in these figures.")}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-muted-foreground">{t("Sale channel")}</div>
              <div className="font-medium">
                {order.dealerModeSnapshot
                  ? t(`${order.dealerModeSnapshot} DEALER`)
                  : t("DIRECT CLIENT")}
              </div>
            </div>

            <div>
              <div className="text-muted-foreground">
                {t("Material sale subtotal")}
              </div>
              <div className="font-medium">
                {formatMoney(order.saleSubtotal)}
              </div>
            </div>

            <div>
              <div className="text-muted-foreground">
                {order.dealerModeSnapshot === "INTERNAL" ? t("App base price (before markups)") : t("Estimated factory cost")}
              </div>
              <div className="font-medium">{formatMoney(order.rate)}</div>
            </div>

            <div>
              <div className="text-muted-foreground">
                {order.dealerModeSnapshot === "INTERNAL" ? t("Expected material profit") : t("Estimated material profit")}
              </div>
              <div className="font-medium">{formatMoney(order.netProfit)}</div>
            </div>

            <div>
              <div className="text-muted-foreground">{es ? "Número de PO de fábrica" : "Factory PO Number"}</div>
              <div className="font-medium">{order.poNumber ?? "—"}</div>
            </div>

            <div>
              <div className="text-muted-foreground">{es ? "Costo real de fábrica" : "Real factory cost"}</div>
              <div className="font-medium">
                {order.rateReal === null || order.rateReal === undefined
                  ? "—"
                  : formatMoney(order.rateReal)}
              </div>
            </div>

            <div>
              <div className="text-muted-foreground">{order.materialProfits?.processingCostStatus ? t("Gross real material profit") : t("Real material profit")}</div>
              <div className="font-medium">
                {order.netProfitReal === null ||
                order.netProfitReal === undefined
                  ? t("Pending real factory cost")
                  : formatMoney(order.netProfitReal)}
              </div>
            </div>
            {order.materialProfits && (
              <MaterialProfitAdjustments
                locale={locale}
                profits={order.materialProfits}
                referralCosts={order.referralCosts}
                showDealerEarnings={order.dealerModeSnapshot === "INTERNAL" || Boolean(order.dealerEarnings || order.subdealerEarnings)}
              />
            )}
          </div>

          <div className="border-t pt-3 text-xs text-muted-foreground">
            {es ? "Pago" : "Payment"}: {paymentMethodText(locale, order.payment?.paymentMethodLabel ?? (order.payment?.stripeSessionId ? "Stripe — pending verification" : order.payment?.paymentMethod ?? "Not recorded"))}
            {order.payment?.manualReference
              ? ` · Ref. ${order.payment.manualReference}`
              : ""}
            {order.payment?.payerName
              ? ` · ${es ? "Pagado por" : "Payer"}: ${order.payment.payerName}`
              : ""}
            <br />
            {es ? "Creada por" : "Created By"}: {order.user?.username ?? "—"} ({es ? "ID de usuario" : "User ID"}: {order.userId})
          </div>
        </div>
      ) : null}

      {<EstimatePaymentCard
        customerChargesSummary={installation?.customerChargesSummary ?? order.estimate.customerChargesSummary}
        estimateId={order.idEst} estimateOwnerId={order.userId} ownerRole={order.user.role.name}
        estimateStatus="Ordered" order={order} materialPayments={order.estimate.payments ?? []}
        installationJob={installation} currentUserId={currentUserId} dealerNetwork={order.estimate.dealerNetwork}
        materialAmount={0} dealerMode={order.dealerModeSnapshot} paymentSchedule={order.paymentSchedule}
        cardSurchargeFraction={cardSurchargeFraction} canRecordManualPayment={canRecordManualPayment}
      />}
      <div id="order-additional-payments" ref={setPaymentTarget} className="scroll-mt-28 space-y-6 empty:hidden" />
    </div>
  );
}
