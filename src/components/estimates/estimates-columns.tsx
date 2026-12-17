"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CellContext, ColumnDef } from "@tanstack/react-table";
import { CreditCard, Loader2, MoreHorizontal, RefreshCw } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";

import { deleteEstimate, recalculateEstimate } from "@/app/api/estimates.api";
import { createCheckoutSession } from "@/app/api/payments.api";
import { hasFulfillmentPaymentHistory, isEstimatePaymentLocked } from "@/lib/estimate-fulfillment-policy";
import { DeleteConfirmationDialog } from "@/components/delete-conf-dialog";

import type { EstimateWithRelations } from "@/lib/types";
import type { AuthUser } from "@/app/types/auth";
import { estimateStatusLabel, getEstimateStatusBadgeAppearance } from "@/lib/estimate-status";
import { formatDateEn, formatDateEs, formatMoney, roundMoney } from "@/lib/formatters";
import type { CompanyLocale } from "@/components/company/company-content";
import { estimateActionError } from "@/lib/estimate-action-language";
import { firstPaymentExpired, isEstimateExpiredError, paymentExpiryNotice, useFirstPaymentExpired } from "@/lib/first-payment-expiry";
import {
  canViewDealerEstimateProfit,
  canViewInternalEstimateProfit,
  isAdminRole,
  isOperatorRole,
} from "@/lib/rbac";
import type { DataTableDateRangeValue } from "@/components/data-table";
import { getEstimateCostColumns } from "./estimate-cost-columns";
import { EstimatePaymentLinkActions } from "@/components/estimates/estimate-payment-link-actions";
import { estimateLifecycleAction, EstimateLifecycleDialog, type EstimateLifecycleAction } from "./estimate-lifecycle-actions";
import { DuplicateEstimateButton } from "./duplicate-estimate-dialog";

export { estimateStatusLabel };

// =============================
// Helpers
// =============================

export const getEstimateStatusName = (
  estimate: EstimateWithRelations,
): string => {
  const baseStatus = estimate.status?.name;
  if (baseStatus === "Active" && estimate.installationJob) {
    if (estimate.paymentPlanSnapshot && ["PERMIT_PAYMENT_PENDING", "PERMIT_PROCESSING"].includes(estimate.installationJob.status)) return "Awaiting order payment";
    const installationStages: Record<string, string> = {
      REQUESTED: "Installation requested",
      DEPOSIT_PAYMENT_PENDING: "Awaiting installation deposit",
      MEASUREMENT_SCHEDULING: "Awaiting remeasurement schedule",
      MEASUREMENT_SCHEDULED: "Remeasurement scheduled",
      MEASUREMENT_PENDING: "Awaiting remeasurement",
      QUOTE_DRAFT: "Installation quote under review",
      ADMIN_APPROVAL_PENDING: "Awaiting internal approval",
      CUSTOMER_APPROVAL_PENDING: "Awaiting customer approval",
      APPROVED: "Installation approved",
      PERMIT_PAYMENT_PENDING: "Awaiting permit payment",
      PERMIT_PROCESSING: "Permit processing",
      MATERIAL_PAYMENT_PENDING: "Awaiting order payment",
      MATERIAL_PAID: "Order placed",
      INSTALLATION_PAYMENT_PENDING: "Awaiting required payment",
      INSTALLATION_PAID: "Ready to schedule installation",
      SCHEDULING: "Scheduling",
      SCHEDULED: "Installation scheduled",
      IN_PROGRESS: "Installation in progress",
      COMPLETED: "Installed",
      CANCELED: "Active",
    };
    return installationStages[estimate.installationJob.status] ?? baseStatus;
  }
  if (baseStatus) return baseStatus;
  if (estimate.order) return "Ordered";
  return "Unknown";
};

const spanishRoles = new Map([
  ["admin", "Administrador"], ["operator", "Operador"], ["client", "Cliente"],
  ["dealer", "Distribuidor"], ["subdealer", "Subdistribuidor"], ["distributor", "Distribuidor final"],
  ["technician", "Técnico"],
]);

export function estimateRoleLabel(value: string, locale: CompanyLocale) {
  return (locale === "es" ? spanishRoles.get(value.toLowerCase()) : undefined)
    ?? value.charAt(0).toUpperCase() + value.slice(1);
}

const getStatusBadge = (statusName: string, locale: CompanyLocale) => {
  const appearance = getEstimateStatusBadgeAppearance(statusName);

  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${appearance.className}`}
    >
      {estimateStatusLabel(appearance.label, locale)}
    </span>
  );
};

const getEstimateDateKey = (value: string): string => {
  const parsedDate = new Date(value);

  if (Number.isNaN(parsedDate.getTime())) {
    return "";
  }

  // Usa la misma fecha local que formatDateEn.
  const year = parsedDate.getFullYear();
  const month = String(parsedDate.getMonth() + 1).padStart(2, "0");
  const day = String(parsedDate.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

function canEditEstimateFromList(
  estimate: EstimateWithRelations,
  currentUser: AuthUser | null,
): boolean {
  if (
    !currentUser ||
    estimate.status?.name !== "Active" ||
    estimate.order ||
    estimate.promotionLockedAt
  ) {
    return false;
  }

  const canManage =
    currentUser.id === estimate.idUser || estimate.dealerNetwork?.canAssist === true ||
    isAdminRole(currentUser.role?.name) ||
    isOperatorRole(currentUser.role?.name);
  if (!canManage || isEstimatePaymentLocked(estimate)) return false;

  const installation = estimate.installationJob;
  if (installation && installation.status !== "CANCELED") {
    if (installation.status !== "DEPOSIT_PAYMENT_PENDING") return false;
    const depositLocked = estimate.payments?.some(
      (payment) =>
        payment.type === "INSTALLATION_DEPOSIT" &&
        (payment.status === "PAID" || Boolean(payment.stripeSessionId)),
    );
    if (depositLocked) return false;
  }

  return true;
}

const estimateListActions = {
  edit: {
    label: "Edit Estimate",
    spanish: "Editar cotización",
    colorClassName:
      "hover:text-blue-600 focus-visible:text-blue-600 dark:hover:text-blue-400 dark:focus-visible:text-blue-400",
  },
  open: {
    label: "Open Estimate",
    spanish: "Abrir cotización",
    colorClassName:
      "hover:text-violet-600 focus-visible:text-violet-600 dark:hover:text-violet-400 dark:focus-visible:text-violet-400",
  },
  details: {
    label: "View Details",
    spanish: "Ver detalles",
    colorClassName:
      "hover:text-teal-700 focus-visible:text-teal-700 dark:hover:text-teal-400 dark:focus-visible:text-teal-400",
  },
};

function getEstimateListAction(
  estimate: EstimateWithRelations,
  currentUser: AuthUser | null,
): keyof typeof estimateListActions {
  if (canEditEstimateFromList(estimate, currentUser)) return "edit";

  const canManage =
    currentUser?.id === estimate.idUser || estimate.dealerNetwork?.canAssist === true ||
    isAdminRole(currentUser?.role?.name) ||
    isOperatorRole(currentUser?.role?.name);

  // Un pago bloquea la edición de las piezas, no el acceso a los pagos pendientes.
  // La página del estimado conserva sus controles de solo lectura.
  const canOpen =
    (estimate.status?.name ?? "").trim().toLowerCase() === "active" &&
    !estimate.order &&
    canManage;

  return canManage && estimate.status?.name === "Pending order review" ? "open" : canOpen ? "open" : "details";
}

// =============================
// Columns
// =============================

export const getEstimateColumns = (
  currentUser: AuthUser | null,
  locale: CompanyLocale = "en",
): ColumnDef<EstimateWithRelations>[] => {
  const role = currentUser?.role?.name ?? null;
  const spanish = locale === "es";

  const showInternalProfit = canViewInternalEstimateProfit(role);
  const showDealerProfit = canViewDealerEstimateProfit(role);

  const renderEstimateLink = (
    estimate: EstimateWithRelations,
    value: string | null | undefined,
  ) => {
    if (!value) return value;

    const action = getEstimateListAction(estimate, currentUser);
    const label = spanish ? estimateListActions[action].spanish : estimateListActions[action].label;
    const { colorClassName } = estimateListActions[action];
    const href = `/estimates/${estimate.id}${action === "details" ? "" : "/edit"}`;

    return (
      <Tooltip delayDuration={300}>
        <TooltipTrigger asChild>
          <Link
            href={href}
            prefetch={false}
            aria-label={`${label}: ${value}`}
            className={`inline-block cursor-pointer rounded-sm underline-offset-4 transition-colors duration-150 hover:underline focus-visible:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none ${colorClassName}`}
          >
            {value}
          </Link>
        </TooltipTrigger>
        <TooltipContent
          side="top"
          sideOffset={8}
          className="rounded-lg px-3 py-2 font-medium shadow-lg"
        >
          {label}
        </TooltipContent>
      </Tooltip>
    );
  };

  const columns: ColumnDef<EstimateWithRelations>[] = [
    {
      accessorKey: "number",
      header: spanish ? "Número" : "Number",
      filterFn: "includesString",
      cell: ({ row }) => renderEstimateLink(row.original, row.original.number),
    },
    {
      accessorKey: "name",
      header: spanish ? "Nombre" : "Name",
      filterFn: "includesString",
      cell: ({ row }) => renderEstimateLink(row.original, row.original.name),
    },
    {
      accessorKey: "date",
      header: spanish ? "Fecha" : "Date",
      filterFn: (row, _columnId, range: DataTableDateRangeValue) => {
        const dateKey = getEstimateDateKey(row.original.date);

        if (!dateKey) {
          return false;
        }

        if (range?.from && dateKey < range.from) {
          return false;
        }

        if (range?.to && dateKey > range.to) {
          return false;
        }

        return true;
      },
      cell: ({ row }) => spanish ? formatDateEs(row.original.date) : formatDateEn(row.original.date),
    },
    {
      accessorKey: "units",
      header: () => <div className="text-center">{spanish ? "Unidades" : "Units"}</div>,
      cell: ({ row }) => (
        <div className="text-center tabular-nums">{row.original.units}</div>
      ),
    },
    ...getEstimateCostColumns<EstimateWithRelations>((estimate) => estimate, locale),
    ...(showInternalProfit
      ? [
          {
            accessorKey: "netProfit",
            header: () => <div className="text-center">{spanish ? "Ganancia neta ($)" : "Net Profit ($)"}</div>,
            cell: ({ row }) => (
              <div className="text-center tabular-nums">
                {row.original.earningsReview ? <span className="text-amber-700">{spanish ? "Pendiente de revisión" : "Pending review"}</span> :
                  formatMoney(row.original.dealerNetwork && row.original.materialProfits ? Number(row.original.materialProfits.expectedProfit) : Number(row.original.netProfit) -
                    (row.original.manualDiscountSummary?.payer === "ACCOUNT_OWNER" ? Number(row.original.manualDiscountSummary.material.netDiscount) : 0))}
              </div>
            ),
          } satisfies ColumnDef<EstimateWithRelations>,
        ]
      : []),

    ...(showDealerProfit
      ? [
          {
            accessorKey: "netProfitD",
            header: () => <div className="text-center">{spanish ? "Ganancia neta del distribuidor ($)" : "Net Profit D ($)"}</div>,
            cell: ({ row }) => (
              <div className="text-center tabular-nums">
                {row.original.earningsReview ? <span className="text-amber-700">{spanish ? "Pendiente de revisión" : "Pending review"}</span> :
                  row.original.dealerNetwork && row.original.dealerEarnings ? (row.original.dealerEarnings.amount == null ? (spanish ? "Pendiente" : "Pending") : formatMoney(Number(row.original.dealerEarnings.amount))) : formatMoney(row.original.dealerNetwork?.materialProfit != null ? Number(row.original.dealerNetwork.materialProfit) : Number(row.original.netProfitD) +
                  Number(row.original.manualDiscountSummary?.material.netDiscount ?? 0) *
                  (row.original.manualDiscountSummary?.payer === "CUSTOMER" ? -1 : 1))}
              </div>
            ),
          } satisfies ColumnDef<EstimateWithRelations>,
        ]
      : []),
    ...(role !== "client"
      ? [
          {
            id: "createdBy",
            accessorFn: (estimate) => estimate.user?.username ?? "",
            header: () => <div className="text-center">{spanish ? "Creada por" : "Created By"}</div>,
            filterFn: "equalsString",
            cell: ({ row }) => (
              <div className="text-center">{row.original.user?.username ?? "—"}</div>
            ),
          } satisfies ColumnDef<EstimateWithRelations>,
        ]
      : []),
    ...(role !== "client"
      ? [
          {
            id: "createdByRole",
            accessorFn: (estimate) => (estimate.dealerNetwork?.level ?? estimate.user?.role?.name ?? "").toLowerCase(),
            header: () => <div className="text-center">{spanish ? "Rol" : "Role"}</div>,
            filterFn: "equalsString",
            cell: ({ row }) => (
              <div className="text-center">
                {estimateRoleLabel((row.original.dealerNetwork?.level ?? row.original.user?.role?.name ?? "-").toLowerCase(), locale)}
              </div>
            ),
          } satisfies ColumnDef<EstimateWithRelations>,
        ]
      : []),
    {
      id: "status",
      accessorFn: (estimate) => getEstimateStatusName(estimate),
      header: () => <div className="text-center">{spanish ? "Estado" : "Status"}</div>,
      filterFn: "equalsString",
      cell: ({ row }) => {
        const statusName = getEstimateStatusName(row.original);

        return <div className="text-center">
          {getStatusBadge(statusName, locale)}
          {role === "admin" && row.original.earningsReview && (
            <p className="mt-1 text-xs font-medium text-amber-700" title={spanish && row.original.earningsReview.code === "INVALID_SAVED_EARNINGS_PLAN"
              ? "Falta el plan de ganancias guardado o el plan no es válido." : row.original.earningsReview.message}>
              {spanish ? "Ganancias pendientes de revisión" : "Earnings pending review"}
            </p>
          )}
        </div>;
      },
    },
    {
      id: "actions",
      header: () => <div className="text-right">{spanish ? "Acciones" : "Actions"}</div>,
      meta: { currentUser, locale } satisfies EstimateActionsMeta,
      cell: EstimateActionsCell,
    },
  ];
  return columns;
};

type EstimateActionsMeta = { currentUser: AuthUser | null; locale: CompanyLocale };

function EstimateActionsCell({ row, column }: CellContext<EstimateWithRelations, unknown>) {
  const { currentUser, locale } = column.columnDef.meta as EstimateActionsMeta;
  const spanish = locale === "es";
  const estimate = row.original;

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [lifecycle, setLifecycle] = useState<EstimateLifecycleAction | null>(null);
  const lifecycleAction = estimateLifecycleAction(estimate, currentUser);
  const [isPaying, setIsPaying] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const router = useRouter();

  const statusName =
    estimate.status?.name ?? (estimate.order ? "Ordered" : "Unknown");
  const statusLower = statusName.trim().toLowerCase();

  const isOwner = currentUser?.id === estimate.idUser;
  const canDelete = isOwner || isAdminRole(currentUser?.role?.name);
  const isDealer = currentUser?.role?.name === "dealer";
  const effectiveDealerMode = estimate.dealerModeSnapshot ?? null;
  const isInternalDealer = isDealer && effectiveDealerMode === "INTERNAL";

  const isActive = statusLower === "active";
  const isExpired = statusLower === "expired";
  const isCanceled = statusLower === "canceled";
  const isOrdered = statusLower === "ordered" || !!estimate.order;
  const deadlinePassed = useFirstPaymentExpired(estimate.firstPaymentExpiresAt);
  const paymentExpired = !isOrdered && (isExpired || deadlinePassed);
  const hasOpenCheckout = Boolean(estimate.payments?.some(payment => payment.status === "PENDING" && payment.stripeSessionId));
  const newPaymentBlocked = paymentExpired && !hasOpenCheckout;

  const isPaymentLocked = isEstimatePaymentLocked(estimate);
  const materialPayment = estimate.payments?.find(
    (payment) => payment.type === "MATERIAL" || (payment.type === "INSTALLMENT" && payment.sequence === 1),
  );
  // A confirmed contribution may still leave the first installment outstanding.
  const materialCovered = materialPayment?.type === "INSTALLMENT" &&
    materialPayment.originalBaseAmount != null && materialPayment.netPaidBaseAmount != null
    ? roundMoney(Number(materialPayment.netPaidBaseAmount) + Number(materialPayment.refundCreditAmount ?? 0))
      >= Number(materialPayment.originalBaseAmount)
    : materialPayment?.status === "PAID";
  const hasPayableMaterial = Number(estimate.totalPayable) > 0 || (Number(estimate.totalPayable) === 0 && estimate.units > 0 && Number(estimate.discountAmount) > 0);
  const materialPaymentDue = isActive && !estimate.order && !materialPayment?.refundReviewPending &&
    !materialCovered && hasPayableMaterial;

  const hasActiveInstallation = Boolean(
    estimate.installationJob &&
      estimate.installationJob.status !== "CANCELED",
  );
  const installationAllowsDelete =
    !estimate.installationJob ||
    (estimate.installationJob.canDeleteWithEstimate ??
      ["DEPOSIT_PAYMENT_PENDING", "CANCELED"].includes(
        estimate.installationJob.status,
      ));
  const hasDeletePaymentBlock = isPaymentLocked || hasFulfillmentPaymentHistory(estimate.payments) ||
    estimate.payments?.some(payment => payment.stripeSessionId || payment.stripePaymentIntentId);

  const primaryAction = getEstimateListAction(estimate, currentUser);

  const canPay =
    materialPaymentDue &&
    (estimate.dealerNetwork ? estimate.dealerNetwork.canPay : isOwner && !isInternalDealer) &&
    (!estimate.installationJob ||
      estimate.installationJob.status === "CANCELED" ||
      estimate.installationJob.status === "MATERIAL_PAYMENT_PENDING" ||
      (Boolean(estimate.paymentPlanSnapshot) &&
        ["PERMIT_PAYMENT_PENDING", "PERMIT_PROCESSING"].includes(
          estimate.installationJob.status,
        )));

  const paymentInstallation = hasActiveInstallation
    ? estimate.installationJob
    : null;
  const internalPaymentDue = paymentInstallation
    ? [
        "DEPOSIT_PAYMENT_PENDING",
        "PERMIT_PAYMENT_PENDING",
        "MATERIAL_PAYMENT_PENDING",
        "INSTALLATION_PAYMENT_PENDING",
      ].includes(paymentInstallation.status) ||
      (Boolean(estimate.paymentPlanSnapshot) &&
        paymentInstallation.status === "PERMIT_PROCESSING")
    : materialPaymentDue;
  const canCopyPaymentLink =
    !isCanceled && isInternalDealer && isOwner && internalPaymentDue;
  const checkLinkFulfillment = isActive && !estimate.order && !hasFulfillmentPaymentHistory(estimate.payments) && !hasOpenCheckout;
  const linkFulfillmentReady = estimate.paymentLinkFulfillmentReady ?? !checkLinkFulfillment;

  const canRecalculate =
    isExpired && !estimate.order &&
    (isOwner || isAdminRole(currentUser?.role?.name)) && !isPaymentLocked;

  const handleDelete = async () => {
    try {
      await deleteEstimate(estimate.id);
      setShowDeleteConfirm(false);
      toast.success(spanish ? "Se eliminó la cotización." : "Estimate deleted successfully.");
      router.refresh();
    } catch (error) {
      toast.error(estimateActionError(locale, error, spanish ? "No se pudo eliminar la cotización." : "Could not delete the estimate."));
    }
  };

  const handlePay = async () => {
    if (!hasOpenCheckout && (paymentExpired || firstPaymentExpired(estimate.firstPaymentExpiresAt))) return;
    if (estimate.paymentPlanSnapshot || materialPayment?.type === "INSTALLMENT" || currentUser?.role?.name === "client" || !hasFulfillmentPaymentHistory(estimate.payments)) {
      router.push(`/estimates/${estimate.id}/edit#estimate-payment`);
      return;
    }
    setIsPaying(true);
    try {
      const { url } = await createCheckoutSession(estimate.id);
      window.location.href = url; // Stripe Checkout
    } catch (error) {
      if (isEstimateExpiredError(error)) {
        toast.error(paymentExpiryNotice(locale, currentUser?.role?.name === "client"));
        router.refresh();
      } else toast.error(estimateActionError(locale, error, spanish ? "No se pudo abrir el pago." : "Could not open the payment."));
      setIsPaying(false);
    }
  };

  const handleRecalculate = async () => {
    setIsRecalculating(true);

    try {
      await recalculateEstimate(estimate.id);
      toast.success(spanish ? "Se recalculó la cotización." : "Estimate recalculated successfully.");
      router.refresh();
    } catch (error) {
      toast.error(estimateActionError(locale, error, spanish ? "No se pudo recalcular la cotización." : "Could not recalculate the estimate."));
    } finally {
      setIsRecalculating(false);
    }
  };

  return (
    <div className="flex items-center justify-end gap-2">
      {newPaymentBlocked && (canPay || canCopyPaymentLink) && (
        <span className="max-w-40 whitespace-normal text-right text-xs font-medium text-amber-800">
          {currentUser?.role?.name === "client"
            ? (spanish ? "Cotización vencida. Solicita una actualización." : "Estimate expired. Ask for an update.")
            : (spanish ? "Cotización vencida. Recalcula antes de cobrar." : "Estimate expired. Recalculate before payment.")}
        </span>
      )}
      {canPay && !newPaymentBlocked && (
        <Button
          type="button"
          size="sm"
          className="h-8 px-3 shadow-sm"
          onClick={() => void handlePay()}
          disabled={isPaying || estimate.networkPaymentBlocked}
          title={spanish ? "Abrir el pago de la cotización" : "Open estimate payment"}
          aria-label={spanish ? `Abrir el pago de la cotización #${estimate.number}` : `Open payment for estimate #${estimate.number}`}
        >
          {isPaying ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <CreditCard className="h-4 w-4" />
          )}
          {isPaying ? (spanish ? "Abriendo..." : "Opening...") : paymentExpired ? (spanish ? "Reanudar pago" : "Resume payment") : (spanish ? "Pagar ahora" : "Pay now")}
        </Button>
      )}

      {canCopyPaymentLink && !newPaymentBlocked && (
        <EstimatePaymentLinkActions
          locale={locale}
          disabled={estimate.networkPaymentBlocked || !linkFulfillmentReady}
          checkFulfillment={checkLinkFulfillment}
          onFulfillmentBlocked={() => router.refresh()}
          estimateId={estimate.id}
          firstPaymentExpiresAt={hasOpenCheckout ? null : estimate.firstPaymentExpiresAt}
          estimateNumber={estimate.number}
          size="sm"
        />
      )}

      <DuplicateEstimateButton estimate={estimate} actor={currentUser} locale={locale} iconOnly />

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-8 w-8 p-0">
            <span className="sr-only">{spanish ? "Abrir menú" : "Open menu"}</span>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>

        <DropdownMenuContent align="end" lang={locale}>
          <DropdownMenuLabel>{spanish ? "Acciones" : "Actions"}</DropdownMenuLabel>

          {isDealer ? (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                {spanish ? "Ver detalles" : "View Details"}
              </DropdownMenuSubTrigger>

              <DropdownMenuSubContent lang={locale}>
                <DropdownMenuItem asChild>
                  <Link href={`/estimates/${estimate.id}?view=details`}>
                    {spanish ? "Vista del distribuidor" : "Dealer View"}
                  </Link>
                </DropdownMenuItem>

                <DropdownMenuItem asChild>
                  <Link href={`/estimates/${estimate.id}?view=public`}>
                    {spanish ? "Vista del cliente" : "Customer View"}
                  </Link>
                </DropdownMenuItem>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          ) : (
            <DropdownMenuItem asChild>
              <Link href={`/estimates/${estimate.id}?view=details`}>{spanish ? "Ver detalles" : "View Details"}</Link>
            </DropdownMenuItem>
          )}

          {primaryAction !== "details" && (
            <DropdownMenuItem asChild>
              <Link href={`/estimates/${estimate.id}/edit`}>
                {spanish ? estimateListActions[primaryAction].spanish : estimateListActions[primaryAction].label}
              </Link>
            </DropdownMenuItem>
          )}

          {canRecalculate && (
            <DropdownMenuItem
              onSelect={handleRecalculate}
              disabled={isRecalculating || estimate.user?.networkSalesBlocked}
              className="text-blue-700 focus:bg-blue-50 focus:text-blue-800"
            >
              <RefreshCw className="mr-2 h-4 w-4" />
              {isRecalculating
                ? (spanish ? "Recalculando..." : "Recalculating...")
                : (spanish ? "Recalcular cotización" : "Recalculate Estimate")}
            </DropdownMenuItem>
          )}

          {lifecycleAction && <DropdownMenuItem disabled={lifecycleAction === "reactivate" && estimate.user?.networkSalesBlocked} onSelect={() => setLifecycle(lifecycleAction)}>
            {lifecycleAction === "reactivate"
              ? (spanish ? "Reactivar cotización" : "Reactivate estimate")
              : (spanish ? "Cancelar cotización" : "Cancel estimate")}
          </DropdownMenuItem>}

          {canDelete && !isCanceled &&
            !isOrdered &&
            !hasDeletePaymentBlock &&
            installationAllowsDelete && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-red-600 focus:bg-red-50 focus:text-red-700"
                  onSelect={() => setShowDeleteConfirm(true)}
                >
                  {spanish ? "Eliminar cotización" : "Delete Estimate"}
                </DropdownMenuItem>
              </>
            )}
        </DropdownMenuContent>
      </DropdownMenu>

      <DeleteConfirmationDialog
        isOpen={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleDelete}
        lang={locale}
        title={spanish ? `¿Eliminar la cotización #${estimate.number}?` : `Delete estimate #${estimate.number}?`}
        description={estimate.installationJob
          ? (spanish ? "Se eliminarán permanentemente esta cotización y su cálculo de instalación." : "This action cannot be undone. This will permanently delete this estimate and its calculated installation together.")
          : (spanish ? "Se eliminará permanentemente esta cotización." : "This action cannot be undone. This will permanently delete this estimate.")}
        cancelText={spanish ? "Cancelar" : "Cancel"}
        confirmText={spanish ? "Eliminar cotización" : "Delete estimate"}
      />
      <EstimateLifecycleDialog estimate={estimate} action={lifecycle} locale={locale} onClose={() => setLifecycle(null)} />
    </div>
  );
}
