"use client";
import { PromotionBanner, usePromotionExpired } from "@/components/promotions/promotion-banner";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useForm, useFieldArray, useWatch } from "react-hook-form";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, Loader2, RefreshCw } from "lucide-react";

import {
  getEstimate,
  getEstimateDiscount,
  addEstimatePiece,
  applyBulkPieceAttribute,
  applyGeneralDealerMarkup,
  deleteEstimatePiece,
  recalculateEstimate,
  updateEstimateHeader,
  updateEstimatePiece,
  updateEstimatePieceMark,
  type ApplyBulkPieceAttributeData,
} from "@/app/api/estimates.api";
import type {
  CreatePieceData,
  EstimateCustomerChargeSummary,
  EstimateWithRelations,
  UpdateEstimateHeaderData,
} from "@/lib/types";

import { Button } from "@/components/ui/button";
import { roundMoney } from "@/lib/formatters";
import { useAuth } from "@/contexts/AuthContext";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { editorNotice, type EditorNotice } from "@/lib/estimate-editor-language";
import type { DeliveryProfileAddress } from "@/app/api/client-delivery.api";

import type {
  EstimateFormProps,
  EstimateFormValues,
  PieceFormValues,
} from "./types";

import { ColorUpdateAlertDialog } from "./color-update-alert-dialog";
import { EstimateDetailsLeft } from "./estimate-details-left";
import { EstimateInternalNote } from "./estimate-internal-note";
import { EstimateProductApprovals } from "./estimate-product-approvals";
import { ManualDiscountEditor } from "./manual-discount-editor";
import { EstimateFinancialSummary } from "./estimate-financial-summary";
import { EstimatePaymentCard } from "./estimate-payment-card";
import { PaymentScheduleView } from "@/components/payments/payment-schedule";
import { InstallationSummaryPanel } from "@/components/orders/installation-summary-panel";
import { EstimateFulfillmentPanel } from "./estimate-fulfillment-panel";
import { canManageEstimateFulfillment, useEstimateFulfillment } from "@/lib/estimate-fulfillment";
import { fulfillmentForSummary, hasFulfillmentPaymentHistory, isEstimatePaymentLocked } from "@/lib/estimate-fulfillment-policy";
import { PiecesDealerTable } from "./pieces-dealer-table";
import { PiecesClientList } from "./pieces-client-list";
import { PieceModal } from "./piece-modal";
import { CustomerDetailsCard, type CustomerDetailsSaveState } from "./customer-details-card";
import {
  canSetCustomerOnEstimate,
  isAdminRole,
  isDealerRole,
} from "@/lib/rbac";
import { InstallationEstimatePanel } from "./installation-estimate-panel";
import { DuplicateEstimateButton } from "./duplicate-estimate-dialog";
import { DealerCustomerChargesCard } from "./dealer-customer-charges-card";
import { normalizePieceMark, PIECE_MARK_MAX_LENGTH } from "./piece-mark";
import { canEditInstallationBeforePayment, hasStartedInstallationPayment } from "@/lib/installation-flow";

function mapPieceMuntinToForm(
  piece: EstimateWithRelations["pieces"][number],
): PieceFormValues["muntin"] {
  const pm = piece.pieceMuntin;
  if (!pm) return null;

  return {
    idPattern: Number(pm.patternId),
    idType: pm.typeId != null ? Number(pm.typeId) : null,
    panels: Array.isArray(pm.panels)
      ? pm.panels.map((panel, index) => ({
          panelIndex: Number(panel.panelIndex),
          panelLabel:
            panel.panelLabel ??
            panel.panelCode ??
            `Panel ${Number(panel.panelIndex ?? index + 1)}`,
          panelCode: panel.panelCode ?? undefined,
          horizontalLites: Number(panel.horizontalLites || 1),
          verticalLites: Number(panel.verticalLites || 1),
        }))
      : [],
  };
}

function mapEstimatePieceToForm(
  piece: EstimateWithRelations["pieces"][number],
): PieceFormValues {
  return {
    ...piece,

    width: piece.width ?? "",
    height: piece.height ?? "",
    heightLeft: piece.heightLeft ?? "",
    heightRight: piece.heightRight ?? "",
    legHeight: piece.legHeight ?? "",
    sashHeight: piece.sashHeight ?? "",
    windowHeight: piece.windowHeight ?? "",

    doorWidth: piece.doorWidth ?? "",
    doorHeight: piece.doorHeight ?? "",
    leftSideliteWidth: piece.leftSideliteWidth ?? "",
    rightSideliteWidth: piece.rightSideliteWidth ?? "",

    leftPanels:
      piece.leftPanels === null || piece.leftPanels === undefined
        ? null
        : Number(piece.leftPanels),

    rightPanels:
      piece.rightPanels === null || piece.rightPanels === undefined
        ? null
        : Number(piece.rightPanels),

    panelCount:
      piece.panelCount === null || piece.panelCount === undefined
        ? null
        : Number(piece.panelCount),

    horizontalHeights: Array.isArray(piece.horizontalHeights)
      ? piece.horizontalHeights.map((value) => Number(value))
      : null,

    rate: Number(piece.rate) || 0,
    price: Number(piece.price) || 0,
    subtotal: Number(piece.subtotal) || 0,
    promotionSnapshot: piece.promotionSnapshot,
    regularPrice: Number(piece.regularPrice ?? piece.price),
    regularCustomerPrice: Number(piece.regularCustomerPrice ?? piece.customerPrice),

    // comentario en español:
    // el backend guarda dealerMarkup como fracción decimal.
    // El formulario lo muestra como porcentaje.
    dealerMarkup: (Number(piece.dealerMarkup) || 0) * 100,

    total: Number(piece.customerSubtotal) || 0,
    netProfitD: Number(piece.netProfitD) || 0,
    customerPrice: Number(piece.customerPrice) || 0,
    customerSubtotal: Number(piece.customerSubtotal) || 0,

    dpPosPsf:
      piece.dpPosPsf === null || piece.dpPosPsf === undefined
        ? null
        : Number(piece.dpPosPsf),

    dpNegPsf:
      piece.dpNegPsf === null || piece.dpNegPsf === undefined
        ? null
        : Number(piece.dpNegPsf),

    highBottom: piece.highBottom ?? false,

    highBottomPercent:
      piece.highBottomPercent === null || piece.highBottomPercent === undefined
        ? null
        : Number(piece.highBottomPercent),

    muntin: mapPieceMuntinToForm(piece),

    idActiveOption: piece.idActiveOption ?? null,
    idPreparationOption: piece.idPreparationOption ?? null,
    idSillOption: piece.idSillOption ?? null,
    idReinforcementOption: piece.idReinforcementOption ?? null,
  };
}

const ESTIMATE_HEADER_FIELDS: Array<keyof EstimateFormValues> = [
  "name",
  "customerFirstName",
  "customerLastName",
  "customerEmail",
  "customerPhone",
  "customerStreet",
  "customerAddressLine2",
  "customerCity",
  "customerState",
  "customerPostalCode",
  "customerTaxRate",
];

export function EstimateForm({
  estimate,
  initialInstallation,
  canViewInstallation,
  currentUserId,
  isPrivileged = false,
  readOnly: initialReadOnly = false,
  taxRate: defaultTaxRate,
  productsWithBrands,
  systemsWithConfigs,
  frameColors,
  globalFrameColors,
  crystals,
  tints,
  coatings,
  privacies,
  muntinPatterns,
  muntinTypes,
}: EstimateFormProps) {
  const { locale } = usePortalLanguage();
  const spanish = locale === "es";
  const activeLocale = useRef(locale);
  useEffect(() => { activeLocale.current = locale; }, [locale]);
  const [discountData, setDiscountData] = useState<Awaited<ReturnType<typeof getEstimateDiscount>>>({
    config: estimate?.manualDiscount ?? null,
    summary: estimate?.manualDiscountSummary ?? null,
    dealerEarnings: estimate?.dealerEarnings ?? null,
    subdealerEarnings: estimate?.subdealerEarnings,
    networkProfitBreakdown: estimate?.networkProfitBreakdown,
    materialPricing: estimate?.materialPricing,
    dealerCompanyMaterialProfit: estimate?.dealerCompanyMaterialProfit,
    dealerNetwork: estimate?.dealerNetwork,
    paymentSchedule: initialInstallation?.paymentSchedule ?? estimate?.paymentSchedule ?? null,
    installationJob: estimate?.installationJob,
    installationSummary: estimate?.installationSummary,
    installationAllowsMaterialEdit: estimate?.installationAllowsMaterialEdit,
  });
  const [discountDirty, setDiscountDirty] = useState(false);
  const [discountLoading, setDiscountLoading] = useState(false);
  const [discountError, setDiscountError] = useState(false);
  const discountRequestGeneration = useRef(0);
  const [customerChargesBusy, setCustomerChargesBusy] = useState(false);
  const router = useRouter();
  const [promotionEstimate, setPromotionEstimate] = useState(estimate);
  const owner = estimate?.user;
  const profile = useMemo(() => ({
    ownerId: owner?.id,
    address: {
      street: owner?.street ?? "", addressLine2: owner?.addressLine2 ?? null,
      city: owner?.city ?? "", state: owner?.state ?? "", postalCode: owner?.postalCode ?? "",
    },
  }), [owner?.id, owner?.street, owner?.addressLine2, owner?.city, owner?.state, owner?.postalCode]);
  // Keep a successful save through unrelated renders until the server profile changes.
  const [profileUpdate, setProfileUpdate] = useState<{ initial: typeof profile; address: DeliveryProfileAddress } | null>(null);
  const ownerAddress = profileUpdate?.initial === profile ? profileUpdate.address : profile.address;
  useEffect(() => setPromotionEstimate(estimate), [estimate]);
  const taxRate = Number(promotionEstimate?.taxRate ?? estimate?.taxRate ?? defaultTaxRate);
  const { user } = useAuth();
  // El bloqueo temporal no cambia los campos ni las condiciones del borrador.
  // AuthContext descarta este editor si se autentica una identidad diferente.
  const [initialRole] = useState(user?.role?.name ?? null);
  const role = user?.role?.name ?? initialRole;

  const savedEstimate = promotionEstimate ?? estimate;
  const ownerRole = savedEstimate
    ? (savedEstimate.dealerNetwork || savedEstimate.dealerModeSnapshot != null ? "dealer" : "client")
    : role ?? "client";
  // Los campos de reventa dependen del dueño del estimado, además del permiso del editor.
  const canUseCustomerPricing =
    isDealerRole(ownerRole) && canSetCustomerOnEstimate(role);
  // Reading/editing a saved quote must not adopt the owner's new account mode.
  const dealerMode = savedEstimate
    ? savedEstimate.dealerModeSnapshot ?? null
    : user?.dealerMode ?? null;
  const isTaxExempt = estimate?.dealerNetwork ? false : estimate
    ? taxRate === 0 && Boolean(estimate.user.isTaxExempt)
    : Boolean(user?.isTaxExempt);
  const isEditMode = !!estimate;
  const [financialInstallation, setFinancialInstallation] = useState(
    initialInstallation ?? null,
  );
  // The totals refresh also returns the commercial summary after the server reprices a piece.
  const restrictedStatus = canViewInstallation ? null :
    discountData.installationJob?.status ?? discountData.installationSummary?.status;
  const restrictedInstallation = restrictedStatus && savedEstimate ? {
    status: restrictedStatus,
    summary: discountData.installationSummary ?? null,
    estimate: savedEstimate,
  } : null;
  const depositWaived = Boolean(financialInstallation?.dealerMeasurementsAcceptedAt &&
    financialInstallation.status !== "CANCELED");
  const paymentLocked = Boolean(savedEstimate && isEstimatePaymentLocked(savedEstimate));
  const readOnly = initialReadOnly || paymentLocked || (canViewInstallation
    ? !canEditInstallationBeforePayment(financialInstallation, estimate?.payments)
    : discountData.installationAllowsMaterialEdit !== true);
  const [isInstallationRequestEditing, setIsInstallationRequestEditing] =
    useState(false);
  const [fulfillmentReviewPending, setFulfillmentReviewPending] = useState(false);
  const canRecordPayment = Boolean(estimate?.dealerNetwork?.canRecordManualPayment || isAdminRole(role) ||
    role === "dealer" && dealerMode === "INTERNAL" && currentUserId === estimate?.idUser);
  const canManageFulfillment = canManageEstimateFulfillment({ currentUserId, estimateOwnerId: estimate?.idUser,
    isAdmin: isAdminRole(role), canPay: estimate?.dealerNetwork?.canPay, canRecordManualPayment: canRecordPayment });
  const reviewFulfillment = canViewInstallation && estimate && !estimate.order && canManageFulfillment &&
    !hasFulfillmentPaymentHistory(estimate.payments) && !hasFulfillmentPaymentHistory(financialInstallation?.payments);
  const fulfillment = useEstimateFulfillment(reviewFulfillment ? estimate.id : null,
    JSON.stringify([financialInstallation?.id, financialInstallation?.status, financialInstallation?.updatedAt,
      savedEstimate?.status?.name, estimate?.payments?.some(payment => payment.status === "PENDING" && payment.stripeSessionId)]));
  const integratedFulfillment = Boolean(fulfillment.state && fulfillment.state.data?.eligible !== false);
  const fulfillmentSummary = fulfillmentForSummary(estimate, fulfillment.state?.data);
  const installationStatus = financialInstallation?.status ?? restrictedStatus;
  const financialInstallationActive = Boolean(installationStatus && installationStatus !== "CANCELED");
  const [customerChargesSummary, setCustomerChargesSummary] =
    useState<EstimateCustomerChargeSummary | null>(
      estimate?.customerChargesSummary ?? null,
    );

  const globalTints = useMemo(
    () => tints.filter((tint) => tint.isActive && tint.isGlobal),
    [tints],
  );

  const globalCoatings = useMemo(
    () => coatings.filter((coating) => coating.isActive && coating.isGlobal),
    [coatings],
  );

  const [pieceModalOpen, setPieceModalOpen] = useState(false);
  const [editingPieceIndex, setEditingPieceIndex] = useState<number | null>(
    null,
  );

  const [duplicatingPieceData, setDuplicatingPieceData] =
    useState<PieceFormValues | null>(null);

  const isApplyingGeneralMarkupRef = useRef(false);
  const isDeletingPieceRef = useRef(false);

  const isApplyingBulkAttributeRef = useRef(false);

  const [isApplyingBulkAttribute, setIsApplyingBulkAttribute] = useState(false);

  const headerAutosaveReadyRef = useRef(false);

  const headerAutosaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const lastSavedHeaderRef = useRef("");

  const headerSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [headerSaveState, setHeaderSaveState] = useState<CustomerDetailsSaveState>("idle");

  const [isExiting, setIsExiting] = useState(false);
  const expiredPromotion = usePromotionExpired(promotionEstimate);
  const needsRecalculation = expiredPromotion || promotionEstimate?.status?.name === "Expired";
  const [isOpeningDetails, setIsOpeningDetails] = useState(false);
  const [isRecalculating, setIsRecalculating] = useState(false);

  const [showColorUpdateAlert, setShowColorUpdateAlert] = useState(false);
  const [pendingColorId, setPendingColorId] = useState<number | null>(null);
  const previousColorIdRef = useRef<number>(0);

  const [showTintUpdateAlert, setShowTintUpdateAlert] = useState(false);
  const [pendingTintId, setPendingTintId] = useState<number | null>(null);
  const previousTintIdRef = useRef<number>(0);

  const [showCoatingUpdateAlert, setShowCoatingUpdateAlert] = useState(false);
  const [pendingCoatingId, setPendingCoatingId] = useState<number | null>(null);
  const previousCoatingIdRef = useRef<number>(0);

  const {
    register,
    control,
    setValue,
    getValues,
    trigger,
    formState: { errors },
  } = useForm<EstimateFormValues>({
    defaultValues: isEditMode
      ? {
          name: estimate!.name,
          customerFirstName: estimate!.customerFirstName ?? "",
          customerLastName: estimate!.customerLastName ?? "",
          customerEmail: estimate!.customerEmail ?? "",
          customerPhone: estimate!.customerPhone ?? "",
          customerStreet: estimate!.customerStreet ?? "",
          customerAddressLine2: estimate!.customerAddressLine2 ?? "",
          customerCity: estimate!.customerCity ?? "",
          customerState: estimate!.customerState ?? "",
          customerPostalCode: estimate!.customerPostalCode ?? "",
          generalDealerMarkup: 0,
          customerTaxRate: roundMoney(
            Number(estimate!.customerTaxRate || 0) * 100,
            2,
          ),
          pieces: estimate!.pieces.map(mapEstimatePieceToForm),
          defaultFrameColorId: 0,
          defaultTintId: 0,
          defaultCoatingId: 0,
        }
      : {
          name: "",
          customerFirstName: "",
          customerLastName: "",
          customerEmail: "",
          customerPhone: "",
          customerStreet: "",
          customerAddressLine2: "",
          customerCity: "",
          customerState: "",
          customerPostalCode: "",
          generalDealerMarkup: 0,
          customerTaxRate: 0,
          pieces: [],
          defaultFrameColorId: 0,
          defaultTintId: 0,
          defaultCoatingId: 0,
        },
  });

  const defaultFrameColorId = useWatch({
    control,
    name: "defaultFrameColorId",
  });

  const defaultTintId = useWatch({
    control,
    name: "defaultTintId",
  });

  const defaultCoatingId = useWatch({
    control,
    name: "defaultCoatingId",
  });

  const watchedHeaderValues = useWatch({
    control,
    name: [
      "name",
      "customerFirstName",
      "customerLastName",
      "customerEmail",
      "customerPhone",
      "customerStreet",
      "customerAddressLine2",
      "customerCity",
      "customerState",
      "customerPostalCode",
      "customerTaxRate",
    ],
  });

  const headerSnapshot = useMemo(
    () =>
      JSON.stringify({
        canUseCustomerPricing,
        values: watchedHeaderValues,
      }),
    [canUseCustomerPricing, watchedHeaderValues],
  );

  const buildEstimateHeaderPayload =
    useCallback((): UpdateEstimateHeaderData => {
      const values = getValues();

      const customerHeader = canUseCustomerPricing
        ? {
            customerFirstName: values.customerFirstName?.trim() || null,

            customerLastName: values.customerLastName?.trim() || null,

            customerEmail: values.customerEmail?.trim() || null,

            customerPhone: values.customerPhone?.trim() || null,

            customerStreet: values.customerStreet?.trim() || null,

            customerAddressLine2: values.customerAddressLine2?.trim() || null,

            customerCity: values.customerCity?.trim() || null,

            customerState: values.customerState?.trim() || null,

            customerPostalCode: values.customerPostalCode?.trim() || null,
          }
        : {};

      return {
        name: values.name.trim(),

        customerTaxRate: canUseCustomerPricing
          ? (Number(values.customerTaxRate) || 0) / 100
          : 0,

        ...customerHeader,
      };
    }, [canUseCustomerPricing, getValues]);

  const saveEstimateHeader = useCallback(async (): Promise<boolean> => {
    if (readOnly) return true;
    if (needsRecalculation) return true;
    if (!estimate?.id) {
      return true;
    }

    const saveTask = headerSaveQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        const isValid = await trigger(ESTIMATE_HEADER_FIELDS);

        if (!isValid) {
          setHeaderSaveState("invalid");
          return false;
        }

        const payload = buildEstimateHeaderPayload();
        const serializedPayload = JSON.stringify(payload);

        if (serializedPayload === lastSavedHeaderRef.current) {
          setHeaderSaveState("saved");
          return true;
        }

        setHeaderSaveState("saving");
        try {
          const updatedEstimate = await updateEstimateHeader(estimate.id, payload);
          setPromotionEstimate(updatedEstimate);

          lastSavedHeaderRef.current = serializedPayload;
          // A completed request must not mark newer edits as already saved.
          setHeaderSaveState(JSON.stringify(buildEstimateHeaderPayload()) === serializedPayload ? "saved" : "pending");

          return true;
        } catch (error) {
          setHeaderSaveState("error");
          toast.error(editorNotice(activeLocale.current, "Failed to save the Estimate details.", error));

          return false;
        }
      });

    headerSaveQueueRef.current = saveTask.then(
      () => undefined,
      () => undefined,
    );

    return saveTask;
  }, [estimate?.id, trigger, buildEstimateHeaderPayload, needsRecalculation, readOnly]);

  const flushEstimateHeaderAutosave = useCallback(() => {
    if (headerAutosaveTimeoutRef.current) {
      clearTimeout(headerAutosaveTimeoutRef.current);
      headerAutosaveTimeoutRef.current = null;
    }
    return saveEstimateHeader();
  }, [saveEstimateHeader]);

  useEffect(() => {
    if (!estimate?.id) {
      return;
    }

    if (!headerAutosaveReadyRef.current) {
      headerAutosaveReadyRef.current = true;

      lastSavedHeaderRef.current = JSON.stringify(buildEstimateHeaderPayload());

      return;
    }

    if (headerAutosaveTimeoutRef.current) {
      clearTimeout(headerAutosaveTimeoutRef.current);
    }

    if (!readOnly && !needsRecalculation && JSON.stringify(buildEstimateHeaderPayload()) !== lastSavedHeaderRef.current) {
      setHeaderSaveState("pending");
    }
    headerAutosaveTimeoutRef.current = setTimeout(() => {
      void saveEstimateHeader();
    }, 600);

    return () => {
      if (headerAutosaveTimeoutRef.current) {
        clearTimeout(headerAutosaveTimeoutRef.current);
      }
    };
  }, [
    estimate?.id,
    headerSnapshot,
    buildEstimateHeaderPayload,
    saveEstimateHeader,
    readOnly,
    needsRecalculation,
  ]);

  const handleExit = async () => {
    if (isExiting) {
      return;
    }

    setIsExiting(true);

    if (headerAutosaveTimeoutRef.current) {
      clearTimeout(headerAutosaveTimeoutRef.current);
      headerAutosaveTimeoutRef.current = null;
    }

    const headerWasSaved = await saveEstimateHeader();

    if (!headerWasSaved) {
      setIsExiting(false);
      return;
    }

    router.push("/estimates");
  };

  const { fields, append, remove, update, replace } = useFieldArray({
    control,
    name: "pieces",
  });

  const watchedPieces = useWatch({ control, name: "pieces" });
  const customerTaxRatePercent = useWatch({ control, name: "customerTaxRate" });

  const refreshAfterQuoteApproval = async () => {
    if (!estimate?.id) return;
    const updated = await getEstimate(estimate.id);
    // Actualiza el formulario controlado; refrescar la ruta no sustituye
    // los valores iniciales de react-hook-form.
    replace(updated.pieces.map(mapEstimatePieceToForm));
    setPromotionEstimate(updated);
    setCustomerChargesSummary(updated.customerChargesSummary ?? null);
    setDiscountData({
      config: updated.manualDiscount ?? null,
      summary: updated.manualDiscountSummary ?? null,
      dealerEarnings: updated.dealerEarnings ?? null,
      subdealerEarnings: updated.subdealerEarnings,
      networkProfitBreakdown: updated.networkProfitBreakdown,
      materialPricing: updated.materialPricing,
      dealerCompanyMaterialProfit: updated.dealerCompanyMaterialProfit,
      dealerNetwork: updated.dealerNetwork,
      paymentSchedule: updated.paymentSchedule ?? null,
    });
  };

  const prepareEstimateDuplication = async () => {
    if (isApplyingGeneralMarkupRef.current || isDeletingPieceRef.current || isApplyingBulkAttributeRef.current) return false;
    // Espera el autoguardado del editor antes de preparar una copia de los datos actuales.
    if (headerAutosaveTimeoutRef.current) {
      clearTimeout(headerAutosaveTimeoutRef.current);
      headerAutosaveTimeoutRef.current = null;
    }
    return saveEstimateHeader();
  };

  const handleViewDetails = async () => {
    if (!estimate?.id || isOpeningDetails) {
      return;
    }

    setIsOpeningDetails(true);

    try {
      // La vista de detalles debe abrirse después de guardar cualquier cambio
      // pendiente para no mostrar información anterior.
      if (!readOnly) {
        if (headerAutosaveTimeoutRef.current) {
          clearTimeout(headerAutosaveTimeoutRef.current);
          headerAutosaveTimeoutRef.current = null;
        }

        const headerWasSaved = await saveEstimateHeader();
        if (!headerWasSaved) return;
      }

      // Conserva el origen para que "Back" regrese a este mismo estimado en
      // edición, sin alterar el comportamiento de la vista abierta desde la lista.
      router.push(`/estimates/${estimate.id}?from=edit`);
    } finally {
      setIsOpeningDetails(false);
    }
  };

  const handleRecalculateEstimate = async () => {
    if (!estimate?.id || readOnly || isRecalculating || isOpeningDetails || estimate.user?.networkSalesBlocked) {
      return;
    }

    setIsRecalculating(true);

    try {
      // Evita perder cambios del encabezado que todavía estén pendientes del
      // autosave antes de recalcular todas las piezas.
      if (headerAutosaveTimeoutRef.current) {
        clearTimeout(headerAutosaveTimeoutRef.current);
        headerAutosaveTimeoutRef.current = null;
      }

      const headerWasSaved = await saveEstimateHeader();
      if (!headerWasSaved) return;

      const updatedEstimate = await recalculateEstimate(estimate.id);

      // La respuesta recalculada vuelve a ser la fuente de verdad para los
      // precios, presiones y totales visibles sin abandonar la pantalla.
      replace(updatedEstimate.pieces.map(mapEstimatePieceToForm));
      setPromotionEstimate(updatedEstimate);

      toast.success(editorNotice(activeLocale.current, "Estimate recalculated successfully."));
      router.refresh();
    } catch (error) {
      toast.error(editorNotice(activeLocale.current, "Failed to recalculate the Estimate.", error));
    } finally {
      setIsRecalculating(false);
    }
  };

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(amount);

  const handleDefaultColorChange = (colorIdStr: string) => {
    const newColorId = Number(colorIdStr);
    const currentColorId = getValues("defaultFrameColorId");

    if (newColorId === 0) {
      setValue("defaultFrameColorId", 0, { shouldDirty: true });
      return;
    }

    if (fields.length > 0 && newColorId !== currentColorId) {
      previousColorIdRef.current = currentColorId;
      setPendingColorId(newColorId);
      setShowColorUpdateAlert(true);
    } else {
      setValue("defaultFrameColorId", newColorId, { shouldDirty: true });
    }
  };

  const handleDefaultTintChange = (tintIdStr: string) => {
    const newTintId = Number(tintIdStr);
    const currentTintId = getValues("defaultTintId");

    if (newTintId === 0) {
      setValue("defaultTintId", 0, { shouldDirty: true });
      return;
    }

    if (fields.length > 0 && newTintId !== currentTintId) {
      previousTintIdRef.current = currentTintId;
      setPendingTintId(newTintId);
      setShowTintUpdateAlert(true);
    } else {
      setValue("defaultTintId", newTintId, { shouldDirty: true });
    }
  };

  const handleDefaultCoatingChange = (coatingIdStr: string) => {
    const newCoatingId = Number(coatingIdStr);
    const currentCoatingId = getValues("defaultCoatingId");

    if (newCoatingId === 0) {
      setValue("defaultCoatingId", 0, { shouldDirty: true });
      return;
    }

    if (fields.length > 0 && newCoatingId !== currentCoatingId) {
      previousCoatingIdRef.current = currentCoatingId;
      setPendingCoatingId(newCoatingId);
      setShowCoatingUpdateAlert(true);
    } else {
      setValue("defaultCoatingId", newCoatingId, { shouldDirty: true });
    }
  };

  const handleApplyBulkPieceAttribute = async (
    changes: ApplyBulkPieceAttributeData,
    successMessage: EditorNotice,
  ): Promise<boolean> => {
    if (isApplyingBulkAttributeRef.current) {
      return false;
    }

    if (!estimate?.id) {
      toast.error(editorNotice(activeLocale.current, "The Estimate must be created before updating its pieces."));

      return false;
    }

    if (!fields.length) {
      toast.error(editorNotice(activeLocale.current, "Add at least one Piece before applying this update."));

      return false;
    }

    isApplyingBulkAttributeRef.current = true;
    setIsApplyingBulkAttribute(true);

    try {
      // Guardamos primero cualquier cambio pendiente del encabezado,
      // especialmente Customer Sales Tax.
      if (headerAutosaveTimeoutRef.current) {
        clearTimeout(headerAutosaveTimeoutRef.current);
        headerAutosaveTimeoutRef.current = null;
      }

      const headerWasSaved = await saveEstimateHeader();

      if (!headerWasSaved) {
        return false;
      }

      const updatedEstimate = await applyBulkPieceAttribute(
        estimate.id,
        changes,
      );

      // La respuesta del backend vuelve a ser la fuente de verdad.
      replace(updatedEstimate.pieces.map(mapEstimatePieceToForm));
      setPromotionEstimate(updatedEstimate);

      toast.success(editorNotice(activeLocale.current, successMessage));

      return true;
    } catch (error) {
      toast.error(editorNotice(activeLocale.current, "Failed to update the Pieces.", error));

      return false;
    } finally {
      isApplyingBulkAttributeRef.current = false;
      setIsApplyingBulkAttribute(false);
    }
  };

  const updateAllPiecesColor = async (): Promise<void> => {
    if (pendingColorId === null) return;

    const applied = await handleApplyBulkPieceAttribute(
      {
        idFC: pendingColorId,
      },
      "Frame Color updated and saved for all Pieces.",
    );

    if (!applied) return;

    setValue("defaultFrameColorId", pendingColorId, {
      shouldDirty: true,
    });

    setShowColorUpdateAlert(false);
    setPendingColorId(null);
  };

  const updateAllPiecesTint = async (): Promise<void> => {
    if (pendingTintId === null) return;

    const applied = await handleApplyBulkPieceAttribute(
      {
        idTint: pendingTintId,
      },
      "Glass color saved for all applicable pieces.",
    );

    if (!applied) return;

    setValue("defaultTintId", pendingTintId, {
      shouldDirty: true,
    });

    setShowTintUpdateAlert(false);
    setPendingTintId(null);
  };

  const updateAllPiecesCoating = async (): Promise<void> => {
    if (pendingCoatingId === null) return;

    const applied = await handleApplyBulkPieceAttribute(
      {
        idCoat: pendingCoatingId,
      },
      "Coating updated and saved for all applicable Pieces.",
    );

    if (!applied) return;

    setValue("defaultCoatingId", pendingCoatingId, {
      shouldDirty: true,
    });

    setShowCoatingUpdateAlert(false);
    setPendingCoatingId(null);
  };

  const setNewColorForFuturePieces = () => {
    if (pendingColorId === null) return;
    setValue("defaultFrameColorId", pendingColorId, { shouldDirty: true });
    setShowColorUpdateAlert(false);
    setPendingColorId(null);
  };

  const setNewTintForFuturePieces = () => {
    if (pendingTintId === null) return;
    setValue("defaultTintId", pendingTintId, { shouldDirty: true });
    setShowTintUpdateAlert(false);
    setPendingTintId(null);
  };

  const setNewCoatingForFuturePieces = () => {
    if (pendingCoatingId === null) return;
    setValue("defaultCoatingId", pendingCoatingId, { shouldDirty: true });
    setShowCoatingUpdateAlert(false);
    setPendingCoatingId(null);
  };

  const handleCancelColorChange = () => {
    setValue("defaultFrameColorId", previousColorIdRef.current);
    setShowColorUpdateAlert(false);
    setPendingColorId(null);
  };

  const handleCancelTintChange = () => {
    setValue("defaultTintId", previousTintIdRef.current);
    setShowTintUpdateAlert(false);
    setPendingTintId(null);
  };

  const handleCancelCoatingChange = () => {
    setValue("defaultCoatingId", previousCoatingIdRef.current);
    setShowCoatingUpdateAlert(false);
    setPendingCoatingId(null);
  };

  const handleGeneralDealerMarkupBlur = async (value: string) => {
    if (!canUseCustomerPricing) return;
    if (isApplyingGeneralMarkupRef.current) return;

    const generalMarkup = Number(value || 0);

    if (!Number.isFinite(generalMarkup) || generalMarkup < 0) {
      toast.error(editorNotice(activeLocale.current, "General Dealer Markup must be zero or greater."));
      return;
    }

    setValue("generalDealerMarkup", generalMarkup, { shouldDirty: true });

    const pieces = getValues("pieces");

    // Sin estimado persistido o sin piezas, el valor queda como default para
    // las piezas nuevas y no hay nada que actualizar todavía en el backend.
    if (!estimate?.id || !pieces.length) return;

    isApplyingGeneralMarkupRef.current = true;

    try {
      // Guardamos primero cualquier cambio pendiente del encabezado,
      // especialmente Customer Sales Tax.
      if (headerAutosaveTimeoutRef.current) {
        clearTimeout(headerAutosaveTimeoutRef.current);
        headerAutosaveTimeoutRef.current = null;
      }

      const headerWasSaved = await saveEstimateHeader();

      if (!headerWasSaved) {
        return;
      }

      const updatedEstimate = await applyGeneralDealerMarkup(
        estimate.id,
        generalMarkup,
      );

      // La respuesta del backend es la nueva fuente de verdad.
      replace(updatedEstimate.pieces.map(mapEstimatePieceToForm));
      setPromotionEstimate(updatedEstimate);

      toast.success(editorNotice(activeLocale.current, "General Dealer Markup applied and saved successfully."));
    } catch (error) {
      toast.error(editorNotice(activeLocale.current, "Failed to apply General Dealer Markup.", error));
    } finally {
      isApplyingGeneralMarkupRef.current = false;
    }
  };

  const refreshDiscountData = useCallback(async () => {
    if (!estimate?.id) return;
    const generation = ++discountRequestGeneration.current;
    setDiscountLoading(true);
    try {
      const data = await getEstimateDiscount(estimate.id);
      if (generation === discountRequestGeneration.current) {
        setDiscountData(data);
        setDiscountError(false);
      }
    } catch (error) {
      if (generation === discountRequestGeneration.current) {
        setDiscountError(true);
        throw error;
      }
    } finally {
      if (generation === discountRequestGeneration.current) setDiscountLoading(false);
    }
  }, [estimate?.id]);
  const discountRefreshKey = JSON.stringify([watchedPieces, financialInstallation?.id, financialInstallation?.status, financialInstallation?.updatedAt, financialInstallation?.quotes?.[0]?.status, financialInstallation?.quotes?.[0]?.total, financialInstallation?.permit?.cityFee, taxRate, customerTaxRatePercent, promotionEstimate]);
  useEffect(() => {
    void refreshDiscountData().catch(() => undefined);
    return () => { discountRequestGeneration.current += 1; };
  }, [refreshDiscountData, discountRefreshKey]);
  const onCustomerChargesChange = async (next: EstimateCustomerChargeSummary | null) => {
    setCustomerChargesSummary(next);
    // La tarjeta permanece ocupada hasta recibir las cuotas actualizadas.
    await refreshDiscountData();
  };
  const onCustomerChargesError = () => {
    discountRequestGeneration.current += 1;
    setDiscountLoading(false);
    setDiscountError(true);
  };
  const onDiscountSaved = (updated: EstimateWithRelations) => {
    setDiscountData({
      config: updated.manualDiscount ?? null,
      summary: updated.manualDiscountSummary ?? null,
      dealerEarnings: updated.dealerEarnings ?? null,
      subdealerEarnings: updated.subdealerEarnings,
      networkProfitBreakdown: updated.networkProfitBreakdown,
      materialPricing: updated.materialPricing,
      dealerCompanyMaterialProfit: updated.dealerCompanyMaterialProfit,
      dealerNetwork: updated.dealerNetwork,
      paymentSchedule: updated.paymentSchedule ?? null,
    });
    setPromotionEstimate(updated);
    setDiscountDirty(false);
    router.refresh();
  };

  const summary = useMemo(() => {
    if (!watchedPieces || watchedPieces.length === 0) {
      return {
        totalUnits: 0,
        discountAmount: 0, customerDiscountAmount: 0,
        subtotal: 0,
        taxAmount: 0,
        totalPayable: 0,
        dealerTotal: 0,
        dealerProfit: 0,
        dealerTaxAmount: 0,
        dealerGrandTotal: 0,
        pieceBreakdown: {} as Record<string, number>,
      };
    }

    const breakdown: Record<string, number> = {};

    const totals = watchedPieces.reduce(
      (acc, piece) => {
        if (!piece || !piece.idProd || Number(piece.idProd) <= 0) return acc;

        const qty = Number(piece.qty) || 0;

        const unitPrice = roundMoney(Number(piece.price) || 0);
        const lineFactorySubtotal = roundMoney(unitPrice * qty);

        const lineDealerTotal = roundMoney(
          Number(piece.total) || lineFactorySubtotal,
        );

        if (piece.promotionSnapshot) {
          acc.discount += (Number(piece.regularPrice ?? piece.price) - unitPrice) * qty;
          acc.customerDiscount += Number(piece.regularCustomerPrice ?? piece.customerPrice) * qty - lineDealerTotal;
        }
        acc.totalUnits += qty;
        acc.subtotal = roundMoney(acc.subtotal + lineFactorySubtotal);
        acc.dealerTotal = roundMoney(acc.dealerTotal + lineDealerTotal);

        const productIdNumber = Number(piece.idProd);
        const product = productsWithBrands.find(
          (p) => p.id === productIdNumber,
        );
        if (product) {
          breakdown[product.name] = (breakdown[product.name] || 0) + qty;
        }

        return acc;
      },
      { totalUnits: 0, subtotal: 0, dealerTotal: 0, discount:0, customerDiscount:0 },
    );

    const effectiveTaxRate = isTaxExempt ? 0 : taxRate;
    const factoryTaxAmount = roundMoney(totals.subtotal * effectiveTaxRate);
    const factoryTotalPayable = roundMoney(totals.subtotal + factoryTaxAmount);

    const customerTaxRateDec = roundMoney(
      (Number(customerTaxRatePercent) || 0) / 100,
      4,
    );
    const dealerTaxAmount = roundMoney(totals.dealerTotal * customerTaxRateDec);
    const dealerGrandTotal = roundMoney(totals.dealerTotal + dealerTaxAmount);

    const dealerProfit = roundMoney(totals.dealerTotal - totals.subtotal);

    return {
      discountAmount: roundMoney(totals.discount),
      customerDiscountAmount: roundMoney(totals.customerDiscount),
      totalUnits: totals.totalUnits,
      subtotal: roundMoney(totals.subtotal),
      taxAmount: factoryTaxAmount,
      totalPayable: factoryTotalPayable,
      dealerTotal: roundMoney(totals.dealerTotal),
      dealerTaxAmount,
      dealerGrandTotal,
      dealerProfit,
      pieceBreakdown: breakdown,
    };
  }, [
    watchedPieces,
    productsWithBrands,
    taxRate,
    customerTaxRatePercent,
    isTaxExempt,
  ]);

  const mapPieceForPersistence = (piece: PieceFormValues): CreatePieceData => {
    const product = productsWithBrands.find(
      (item) => item.id === Number(piece.idProd),
    );

    const isLinearMaterial = product?.kind === "LINEAR_MATERIAL";

    return {
      mark: normalizePieceMark(piece.mark),

      idProd: Number(piece.idProd),
      idBrand: Number(piece.idBrand),
      idSyst: Number(piece.idSyst),
      idConf: Number(piece.idConf),
      idFC: Number(piece.idFC),
      idDoorDesign: piece.idDoorDesign ?? null,
      idDesign: piece.idDesign == null ? null : Number(piece.idDesign),
      idDesignColor: piece.idDesignColor == null ? null : Number(piece.idDesignColor),
      frameColorBeforeDesignId: piece.frameColorBeforeDesignId == null ? null : Number(piece.frameColorBeforeDesignId),
      designSnapshot: piece.designSnapshot ?? null,

      width: piece.width ? String(piece.width) : null,
      height: piece.height ? String(piece.height) : null,
      heightLeft: piece.heightLeft ? String(piece.heightLeft) : null,
      heightRight: piece.heightRight ? String(piece.heightRight) : null,
      legHeight: piece.legHeight ? String(piece.legHeight) : null,
      sashHeight: piece.sashHeight ? String(piece.sashHeight) : null,
      windowHeight: piece.windowHeight ? String(piece.windowHeight) : null,

      doorWidth: piece.doorWidth ? String(piece.doorWidth) : null,
      doorHeight: piece.doorHeight ? String(piece.doorHeight) : null,

      leftSideliteWidth: piece.leftSideliteWidth
        ? String(piece.leftSideliteWidth)
        : null,

      rightSideliteWidth: piece.rightSideliteWidth
        ? String(piece.rightSideliteWidth)
        : null,

      leftPanels:
        piece.leftPanels === null || piece.leftPanels === undefined
          ? null
          : Number(piece.leftPanels),

      rightPanels:
        piece.rightPanels === null || piece.rightPanels === undefined
          ? null
          : Number(piece.rightPanels),

      panelCount:
        piece.panelCount === null || piece.panelCount === undefined
          ? null
          : Number(piece.panelCount),

      horizontalHeights: Array.isArray(piece.horizontalHeights)
        ? piece.horizontalHeights.map((value) => Number(value))
        : null,

      idCryst: isLinearMaterial ? null : Number(piece.idCryst),
      idTint: isLinearMaterial || piece.idTint == null ? null : Number(piece.idTint),
      idCoat: isLinearMaterial || piece.idCoat == null ? null : Number(piece.idCoat),
      idPrivacy: isLinearMaterial || piece.idPrivacy == null ? null : Number(piece.idPrivacy),
      screen: isLinearMaterial ? false : Boolean(piece.screen),
      highBottom: isLinearMaterial ? false : piece.highBottom === true,

      idActiveOption: isLinearMaterial
        ? null
        : piece.idActiveOption
          ? Number(piece.idActiveOption)
          : null,

      idPreparationOption: isLinearMaterial
        ? null
        : piece.idPreparationOption
          ? Number(piece.idPreparationOption)
          : null,

      idSillOption: isLinearMaterial
        ? null
        : piece.idSillOption
          ? Number(piece.idSillOption)
          : null,

      idReinforcementOption: isLinearMaterial
        ? null
        : piece.idReinforcementOption
          ? Number(piece.idReinforcementOption)
          : null,

      muntin: isLinearMaterial || product?.allowMuntin === false ? null : (piece.muntin ?? null),

      qty: Number(piece.qty),

      dealerMarkup: canUseCustomerPricing ? Number(piece.dealerMarkup || 0) : 0,
    };
  };

  const closePieceModal = () => {
    setPieceModalOpen(false);
    setEditingPieceIndex(null);
    setDuplicatingPieceData(null);
  };

  const handleAddNewPiece = () => {
    setEditingPieceIndex(null);
    setDuplicatingPieceData(null);
    setPieceModalOpen(true);
  };

  const handleEditPiece = (index: number) => {
    setEditingPieceIndex(index);
    setPieceModalOpen(true);
  };

  const handleDuplicatePiece = (index: number) => {
    const pieceToDuplicate = getValues(`pieces.${index}`);

    const newPiece: PieceFormValues = {
      ...pieceToDuplicate,
      id: undefined,
      promotionSnapshot: null,
      energyRatingId: null,
      energySnapshot: null,
      designSnapshot: null,
      doorDesignSnapshot: null,
      regularPrice: undefined,
      regularCustomerPrice: undefined,
      mark: "",
      rate: 0,
      price: 0,
      subtotal: 0,
      total: 0,
      netProfitD: 0,
      customerPrice: 0,
      customerSubtotal: 0,
      dpPosPsf: null,
      dpNegPsf: null,
      highBottom: pieceToDuplicate.highBottom ?? false,
      highBottomPercent: null,
    };

    setEditingPieceIndex(null);
    setDuplicatingPieceData(newPiece);
    setPieceModalOpen(true);

    toast.info(editorNotice(locale, "Piece duplicated. Please enter a new mark and recalculate."));
  };

  const handleSavePiece = async (data: PieceFormValues): Promise<void> => {
    // mantenemos el fallback local mientras exista algún uso antiguo
    // de EstimateForm sin un Estimate persistido.
    if (!estimate?.id) {
      if (editingPieceIndex !== null) {
        update(editingPieceIndex, data);
      } else {
        append(data);
      }

      closePieceModal();
      return;
    }

    try {
      const payload = mapPieceForPersistence(data);

      let updatedEstimate: EstimateWithRelations;

      if (editingPieceIndex !== null) {
        const currentPiece = getValues(`pieces.${editingPieceIndex}`);

        const pieceId = Number(currentPiece?.id ?? data.id ?? 0);

        if (!pieceId) {
          toast.error(editorNotice(activeLocale.current, "The persisted Piece could not be identified."));
          return;
        }

        updatedEstimate = await updateEstimatePiece(
          estimate.id,
          pieceId,
          payload,
        );

        toast.success(editorNotice(activeLocale.current, "Piece updated successfully."));
      } else {
        updatedEstimate = await addEstimatePiece(estimate.id, payload);

        toast.success(editorNotice(activeLocale.current, "Piece added successfully."));
      }

      // reemplazamos las piezas locales con la fuente de verdad
      // devuelta por el backend.
      replace(updatedEstimate.pieces.map(mapEstimatePieceToForm));
      setPromotionEstimate(updatedEstimate);

      closePieceModal();
    } catch (error) {
      toast.error(editorNotice(activeLocale.current, "Failed to save the Piece.", error));

      // no cerramos el modal cuando falla el backend.
    }
  };

  const handleSavePieceMark = async (
    index: number,
    mark: string,
  ): Promise<boolean> => {
    const normalizedMark = normalizePieceMark(mark);

    if (normalizedMark.length > PIECE_MARK_MAX_LENGTH) {
      toast.error(spanish ? `El identificador admite hasta ${PIECE_MARK_MAX_LENGTH} caracteres.` : `Mark must be ${PIECE_MARK_MAX_LENGTH} characters or fewer.`);
      return false;
    }

    const currentPiece = getValues(`pieces.${index}`);

    if (!currentPiece) {
      toast.error(editorNotice(activeLocale.current, "The Piece could not be found."));
      return false;
    }

    if (normalizePieceMark(currentPiece.mark) === normalizedMark) {
      return true;
    }

    const previousMark = String(currentPiece.mark ?? "");

    // Conservamos el fallback local para un Estimate aún no persistido.
    if (!estimate?.id || !currentPiece.id) {
      setValue(`pieces.${index}.mark`, normalizedMark, {
        shouldDirty: true,
      });
      return true;
    }

    // Reflejamos el cambio inmediatamente; si el servidor falla, lo revertimos.
    setValue(`pieces.${index}.mark`, normalizedMark, {
      shouldDirty: false,
    });

    try {
      await updateEstimatePieceMark(
        estimate.id,
        Number(currentPiece.id),
        normalizedMark,
      );

      toast.success(editorNotice(activeLocale.current, "Mark updated successfully."));
      return true;
    } catch (error) {
      setValue(`pieces.${index}.mark`, previousMark, {
        shouldDirty: false,
      });
      toast.error(editorNotice(activeLocale.current, "Failed to update the Mark.", error));
      return false;
    }
  };

  const handleRemovePiece = async (index: number): Promise<void> => {
    if (isDeletingPieceRef.current) return;

    const currentPiece = getValues(`pieces.${index}`);

    if (!currentPiece) {
      toast.error(editorNotice(activeLocale.current, "The Piece could not be found."));
      return;
    }
    // fallback para cualquier flujo antiguo no persistido.
    if (!estimate?.id || !currentPiece.id) {
      remove(index);
      return;
    }

    isDeletingPieceRef.current = true;

    try {
      const updatedEstimate = await deleteEstimatePiece(
        estimate.id,
        Number(currentPiece.id),
      );

      replace(updatedEstimate.pieces.map(mapEstimatePieceToForm));
      setPromotionEstimate(updatedEstimate);

      toast.success(editorNotice(activeLocale.current, "Piece deleted successfully."));
    } catch (error) {
      toast.error(editorNotice(activeLocale.current, "Failed to delete the Piece.", error));
    } finally {
      isDeletingPieceRef.current = false;
    }
  };

  const editingPieceData = useMemo<PieceFormValues>(() => {
    if (
      editingPieceIndex !== null &&
      watchedPieces &&
      watchedPieces[editingPieceIndex]
    ) {
      return getValues(`pieces.${editingPieceIndex}`);
    }

    if (duplicatingPieceData) {
      return duplicatingPieceData;
    }

    return {
      mark: "",
      idProd: 0,
      idBrand: 0,
      idSyst: 0,
      idConf: 0,
      idFC: Number(defaultFrameColorId) || 0,
      idTint: Number(defaultTintId) || 0,
      idCoat: Number(defaultCoatingId) || 0,
      idPrivacy: 0,
      width: "",
      height: "",
      heightLeft: "",
      heightRight: "",
      legHeight: "",
      sashHeight: "",
      idCryst: 0,
      screen: false,
      highBottom: false,
      highBottomPercent: null,

      idActiveOption: null,
      idPreparationOption: null,
      idSillOption: null,
      idReinforcementOption: null,

      muntin: null,
      qty: 1,
      rate: 0,
      price: 0,
      subtotal: 0,
      dealerMarkup: getValues("generalDealerMarkup") || 0,
      total: 0,
      netProfitD: 0,
      customerPrice: 0,
      customerSubtotal: 0,
      dpPosPsf: null,
      dpNegPsf: null,
    };
  }, [
    editingPieceIndex,
    duplicatingPieceData,
    getValues,
    watchedPieces,
    defaultFrameColorId,
    defaultTintId,
    defaultCoatingId,
  ]);

  const systemsForPieceModal = useMemo(() => {
    const editingSystemId =
      editingPieceIndex !== null ? Number(editingPieceData.idSyst) : null;

    const editingConfigId =
      editingPieceIndex !== null ? Number(editingPieceData.idConf) : null;

    return systemsWithConfigs
      .map((system) => {
        const selectableSysconfs = system.sysconfs.filter((sysConf) => {
          const isSelectable = sysConf.isSelectableInEstimate === true;

          // Una configuración desactivada no puede agregarse como pieza nueva,
          // pero continúa disponible al editar una pieza histórica existente.
          const isCurrentEditingConfig =
            editingSystemId === system.id &&
            editingConfigId === sysConf.idConfig;

          return isSelectable || isCurrentEditingConfig;
        });

        const selectableDefaultConfigId =
          system.defaultConfigId != null &&
          selectableSysconfs.some(
            (sysConf) => sysConf.idConfig === system.defaultConfigId,
          )
            ? system.defaultConfigId
            : (selectableSysconfs[0]?.idConfig ?? null);

        return {
          ...system,
          defaultConfigId: selectableDefaultConfigId,
          sysconfs: selectableSysconfs,
        };
      })
      .filter((system) => system.sysconfs.length > 0);
  }, [
    systemsWithConfigs,
    editingPieceIndex,
    editingPieceData.idSyst,
    editingPieceData.idConf,
  ]);

  const modalTitle =
    editingPieceIndex !== null
      ? `${spanish ? "Editar pieza" : "Edit Piece"} - ${editingPieceData.mark || `#${editingPieceIndex + 1}`}`
      : spanish ? "Nueva pieza" : "New Piece";

  const pieceKey = editingPieceIndex ?? "new";
  const pieceIndex = editingPieceIndex ?? fields.length;

  const installationPieces = useMemo(
    () =>
      (watchedPieces ?? [])
        .filter((piece) => Number(piece?.id) > 0)
        .map((piece) => ({
          id: Number(piece.id),
          mark: piece.mark || `Piece #${piece.id}`,
          qty: Number(piece.qty) || 1,
        })),
    [watchedPieces],
  );
  const suggestedAddress = isDealerRole(ownerRole) ? {
    street: getValues("customerStreet") ?? "",
    addressLine2: getValues("customerAddressLine2") ?? "",
    city: getValues("customerCity") ?? "",
    state: getValues("customerState") ?? "",
    postalCode: getValues("customerPostalCode") ?? "",
  } : ownerAddress;
  // Legacy payment status is returned with the job. Refresh it after a saved
  // discount or service charge even if the material total stayed the same.
  const legacyPaymentKey = financialInstallation?.legacyPaymentSummary
    ? JSON.stringify([discountData.summary?.installation.total, customerChargesSummary?.lines])
    : undefined;
  const installationRefreshKey = useMemo(
    () =>
      JSON.stringify({
        legacyPaymentKey,
        pieces: (watchedPieces ?? []).map((piece) => ({
          id: piece?.id,
          idSyst: piece?.idSyst,
          idConf: piece?.idConf,
          qty: piece?.qty,
          width: piece?.width,
          height: piece?.height,
          heightLeft: piece?.heightLeft,
          heightRight: piece?.heightRight,
          legHeight: piece?.legHeight,
          doorWidth: piece?.doorWidth,
          doorHeight: piece?.doorHeight,
          leftSideliteWidth: piece?.leftSideliteWidth,
          rightSideliteWidth: piece?.rightSideliteWidth,
          leftPanels: piece?.leftPanels,
          rightPanels: piece?.rightPanels,
          panelCount: piece?.panelCount,
          price: piece?.price,
        })),
        totalPayable: summary.totalPayable,
        // El resumen también usa los importes del estimado dentro de la instalación.
        // Refrescarlos después de guardar, incluso si solo cambia el precio o
        // el impuesto del cliente y el costo del dealer permanece igual.
        savedMaterialTotals: {
          subtotal: promotionEstimate?.priceT,
          taxRate: promotionEstimate?.taxRate,
          taxAmount: promotionEstimate?.taxAmount,
          totalPayable: promotionEstimate?.totalPayable,
          discountAmount: promotionEstimate?.discountAmount,
          customerSubtotal: promotionEstimate?.customerPriceT,
          customerTaxRate: promotionEstimate?.customerTaxRate,
          customerTaxAmount: promotionEstimate?.customerTaxAmount,
          customerTotalPayable: promotionEstimate?.customerTotalPayable,
          customerDiscountAmount: promotionEstimate?.customerDiscountAmount,
        },
      }),
    [watchedPieces, summary.totalPayable, promotionEstimate, legacyPaymentKey],
  );

  return (
    <>
      <div className="min-w-0 space-y-6 sm:space-y-8">
        {isEditMode && estimate && (
          <div lang={locale} className="flex flex-wrap items-center justify-end gap-2 sm:absolute sm:right-6 sm:top-6 sm:z-10">
            <Button
              type="button"
              variant="outline"
              className="group gap-2 border-blue-200 bg-blue-50 text-blue-800 shadow-sm hover:border-blue-300 hover:bg-blue-100 hover:text-blue-900"
              onClick={() => void handleViewDetails()}
              disabled={isOpeningDetails || isRecalculating || isExiting}
            >
              {isOpeningDetails ? (
                <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-blue-700 transition-all duration-200 group-hover:scale-110 group-hover:bg-blue-600 group-hover:text-white">
                  <Eye className="h-3.5 w-3.5" />
                </span>
              )}
              {isOpeningDetails ? (spanish ? "Abriendo..." : "Opening...") : (spanish ? "Ver detalles" : "View Details")}
            </Button>

            <Button
              type="button"
              variant="blue"
              onClick={() => void handleRecalculateEstimate()}
              disabled={
                readOnly || isRecalculating || isOpeningDetails || isExiting || estimate?.user?.networkSalesBlocked
              }
              title={
                readOnly
                  ? (spanish ? "La cotización está bloqueada para recalcular." : "Recalculation is unavailable while this Estimate is locked.")
                  : (spanish ? "Recalcula todas las piezas con los precios vigentes." : "Recalculate every Piece using the current pricing rules.")
              }
            >
              {isRecalculating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              {isRecalculating ? (spanish ? "Recalculando..." : "Recalculating...") : (spanish ? "Recalcular" : "Recalculate")}
            </Button>
            <DuplicateEstimateButton
              locale={locale}
              estimate={{
                ...(promotionEstimate ?? estimate),
                installationJob: financialInstallation
                  ? { id: financialInstallation.id, status: financialInstallation.status }
                  : canViewInstallation ? null : discountData.installationJob,
              }}
              actor={user}
              iconOnly
              beforeOpen={prepareEstimateDuplication}
              disabled={isOpeningDetails || isRecalculating || isExiting || isApplyingBulkAttribute || isInstallationRequestEditing || discountDirty || discountLoading}
            />
          </div>
        )}

        <PromotionBanner locale={locale} estimate={promotionEstimate} />
        {readOnly && estimate?.status?.name !== "Pending order review" && (
          <div lang={locale} className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            {depositWaived
              ? (spanish ? "La instalación se bloquea al comenzar los pagos o durante una revisión." : "This installation is locked after payment starts or while a revision is in progress.")
              : (spanish ? "Esta cotización es de solo lectura. Solicita los cambios mediante una revisión. Los pagos realizados siguen acreditados." : "This estimate is read-only. Use a revision to request changes. Existing payments stay credited.")}
          </div>
        )}

        <div
          lang={locale} className="min-w-0 space-y-6 sm:space-y-8"
        >
          <div className="min-w-0 rounded-lg border border-slate-300 bg-white p-4 shadow-sm sm:p-6">
            <h3 className="mb-4 border-l-4 border-red-600 pl-3 text-xl font-semibold sm:mb-6">
              {spanish ? "Detalles" : "Details"}
            </h3>

            <fieldset disabled={readOnly || needsRecalculation}>
            <EstimateDetailsLeft
              locale={locale}
              isEditMode={isEditMode}
              estimateNumber={estimate?.number}
              canUseCustomerPricing={canUseCustomerPricing}
              nameError={errors.name?.message}
              nameRegister={register("name", {
                required: "The name is required",
              })}
              defaultFrameColorId={getValues("defaultFrameColorId")}
              frameColors={globalFrameColors}
              onDefaultColorChange={handleDefaultColorChange}
              defaultTintId={getValues("defaultTintId")}
              defaultCoatingId={getValues("defaultCoatingId")}
              tints={globalTints}
              coatings={globalCoatings}
              onDefaultTintChange={handleDefaultTintChange}
              onDefaultCoatingChange={handleDefaultCoatingChange}
              generalDealerMarkupRegister={register("generalDealerMarkup", {
                valueAsNumber: true,
                min: 0,
              })}
              onGeneralDealerMarkupBlur={handleGeneralDealerMarkupBlur}
              customerTaxRateRegister={register("customerTaxRate", {
                valueAsNumber: true,
                min: 0,
              })}
              onCustomerTaxBlur={(value) => {
                const v = roundMoney(Number(value) || 0, 2);
                setValue("customerTaxRate", v, { shouldDirty: true });
              }}
            />
            </fieldset>

            {canUseCustomerPricing && (
              <fieldset disabled={readOnly || needsRecalculation} className="mt-6 min-w-0"
                onBlur={() => { void flushEstimateHeaderAutosave(); }}>
                <CustomerDetailsCard
                  locale={locale}
                  register={register}
                  control={control}
                  setValue={setValue}
                  disabled={readOnly || needsRecalculation}
                  errors={errors}
                  saveState={headerSaveState}
                  onRetrySave={() => { void flushEstimateHeaderAutosave(); }}
                />
              </fieldset>
            )}
          </div>

          <EstimateProductApprovals locale={locale} pieces={watchedPieces ?? []} />

          {estimate?.id && <EstimateInternalNote estimateId={estimate.id} userRole={role} />}

          <fieldset disabled={readOnly || needsRecalculation} className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-xl font-semibold">{spanish ? "Piezas" : "Pieces"}</h3>
              <Button type="button" variant="green" onClick={handleAddNewPiece}>
                {spanish ? "+ Agregar pieza" : "+ Add Piece"}
              </Button>
            </div>

            {canUseCustomerPricing ? (
              <PiecesDealerTable
                locale={locale}
                fields={fields as any}
                watchedPieces={watchedPieces}
                productsWithBrands={productsWithBrands}
                systemsWithConfigs={systemsWithConfigs}
                frameColors={frameColors}
                crystals={crystals}
                tints={tints}
                coatings={coatings}
                privacies={privacies}
                muntinPatterns={muntinPatterns}
                muntinTypes={muntinTypes}
                formatCurrency={formatCurrency}
                onDuplicate={handleDuplicatePiece}
                onEdit={handleEditPiece}
                onRemove={handleRemovePiece}
                onMarkSave={handleSavePieceMark}
              />
            ) : (
              <PiecesClientList
                locale={locale}
                fields={fields as any}
                watchedPieces={watchedPieces}
                productsWithBrands={productsWithBrands}
                systemsWithConfigs={systemsWithConfigs}
                frameColors={frameColors}
                crystals={crystals}
                tints={tints}
                coatings={coatings}
                privacies={privacies}
                muntinPatterns={muntinPatterns}
                muntinTypes={muntinTypes}
                formatCurrency={formatCurrency}
                onDuplicate={handleDuplicatePiece}
                onEdit={handleEditPiece}
                onRemove={handleRemovePiece}
                onMarkSave={handleSavePieceMark}
              />
            )}
          </fieldset>
        </div>

        {restrictedInstallation && (
          <InstallationSummaryPanel estimate={discountData} locale={locale} showAmounts={false}
            estimateStatus={savedEstimate?.status?.name} paymentSchedule={discountData.paymentSchedule} />
        )}
        {canViewInstallation && isEditMode && estimate && currentUserId && (
          <div id={integratedFulfillment ? "estimate-fulfillment" : undefined} className="scroll-mt-28 empty:hidden" lang={locale}>
            {integratedFulfillment && fulfillment.state && (
              <EstimateFulfillmentPanel
                key={estimate.id}
                estimateId={estimate.id}
                state={fulfillment.state}
                locale={locale}
                suggestedAddress={suggestedAddress}
                disabled={Boolean(estimate.networkPaymentBlocked) || needsRecalculation || watchedPieces.length === 0}
                installationActive={isInstallationRequestEditing || financialInstallationActive}
                installationDisabled={paymentLocked || Boolean(financialInstallation) || !installationPieces.length || hasStartedInstallationPayment(estimate.payments ?? [])}
                onInstallation={() => setIsInstallationRequestEditing(true)}
                onReviewStateChange={setFulfillmentReviewPending}
                onSave={fulfillment.save}
                onCancel={fulfillment.cancel}
                onRefresh={fulfillment.refresh}
              />
            )}
            <InstallationEstimatePanel
              integrated={integratedFulfillment}
              fulfillmentLocked={paymentLocked || (integratedFulfillment && fulfillment.state?.data?.locked)}
              startRequest={isInstallationRequestEditing && !financialInstallation}
              locale={locale}
              networkPaymentBlocked={estimate.networkPaymentBlocked}
              estimateId={estimate.id}
              estimateOwnerId={estimate.idUser}
              suggestedAddress={suggestedAddress}
              estimateStatus={needsRecalculation ? "Expired" : savedEstimate?.status?.name ?? ""}
              order={estimate.order ?? null}
              estimatePayments={estimate.payments ?? []}
              pieces={installationPieces}
              initialJob={initialInstallation ?? null}
              currentUserId={currentUserId}
              isPrivileged={isPrivileged}
              isAdmin={isAdminRole(role)}
              canAssist={estimate.dealerNetwork?.canAssist}
              allowAdditionalServiceNotes={isDealerRole(ownerRole)}
              companyName={estimate.companyBranding?.name?.trim() || (spanish ? "la empresa" : "Company")}
              refreshKey={fulfillment.state?.data?.choice === "INSTALLATION"
                ? `${installationRefreshKey}:installation`
                : installationRefreshKey}
              onFulfillmentConflict={integratedFulfillment ? fulfillment.refresh : undefined}
              beforeRequest={saveEstimateHeader}
              onJobChange={setFinancialInstallation}
              onQuoteApproved={refreshAfterQuoteApproval}
              onRequestEditingChange={setIsInstallationRequestEditing}
            />
          </div>
        )}

        {isEditMode &&
          estimate &&
          isDealerRole(ownerRole) && (
            <DealerCustomerChargesCard
              estimateId={estimate.id}
              dealerMode={dealerMode}
              initialSummary={estimate.customerChargesSummary ?? null}
              refreshKey={[
                restrictedInstallation && JSON.stringify([restrictedStatus, restrictedInstallation.summary]),
                financialInstallation?.id ?? "none",
                financialInstallation?.status ?? "none",
                financialInstallation?.updatedAt ?? "none",
                financialInstallation?.quotes?.[0]?.id ?? "none",
                financialInstallation?.quotes?.[0]?.status ?? "none",
                financialInstallation?.quotes?.[0]?.total ?? "none",
                financialInstallation?.permit?.cityFee ?? "none",
              ].join(":")}
              editable={
                (isAdminRole(role) || (isDealerRole(role) && currentUserId === estimate.idUser)) &&
                estimate.status?.name === "Active" &&
                !estimate.order &&
                (dealerMode !== "INTERNAL" || (!readOnly &&
                  ![...(estimate.payments ?? []), ...(financialInstallation?.payments ?? [])]
                    .some(payment => ["PENDING", "PAID", "REFUNDED"].includes(payment.status) || payment.paidAt != null)))
              }
              onSummaryChange={onCustomerChargesChange}
              onBusyChange={setCustomerChargesBusy}
              onError={onCustomerChargesError}
            />
          )}

        <EstimateFinancialSummary
          fulfillment={fulfillmentSummary}
          locale={locale}
          isAdmin={isAdminRole(role)}
          isDealer={isDealerRole(role)}
          networkProfitBreakdown={discountData.networkProfitBreakdown}
          materialPricing={discountData.materialPricing}
          materialPricingPending={headerSaveState !== "idle" && headerSaveState !== "saved"}
          dealerCompanyMaterialProfit={discountData.dealerCompanyMaterialProfit}
          manualDiscount={discountData.summary}
          discountEditor={role === "admin" && estimate ? <ManualDiscountEditor
            estimateId={estimate.id} config={discountData.config} summary={discountData.summary}
            hasInstallation={Boolean(financialInstallation && financialInstallation.status !== "CANCELED" && Number(financialInstallation.quotes.find(q => q.status !== "REJECTED")?.total ?? 0) > 0)}
            busy={discountLoading || discountError || isInstallationRequestEditing}
            disabled={readOnly || needsRecalculation || Boolean(estimate.order) || Boolean(discountData.config?.lockedAt) || (estimate.payments ?? []).some(p => ["PENDING", "PAID", "REFUNDED"].includes(p.status))}
            onSaved={onDiscountSaved} onDirtyChange={setDiscountDirty}
          /> : undefined}
          ownerRole={ownerRole}
          dealerMode={dealerMode}
          dealerEarnings={discountData.dealerEarnings}
          subdealerEarnings={discountData.subdealerEarnings}
          dealerNetwork={discountData.dealerNetwork}
          earningsPending={needsRecalculation || discountDirty || discountLoading || discountError}
          serviceEarningsPending={customerChargesBusy || discountError || needsRecalculation || isInstallationRequestEditing}
          ownerIsTaxExempt={isTaxExempt}
          taxRate={taxRate}
          customerTaxRatePercent={Number(customerTaxRatePercent) || 0}
          materialSummary={summary}
          installationJob={isEditMode ? financialInstallation : null}
          restrictedInstallation={restrictedInstallation}
          customerChargesSummary={customerChargesSummary}
        />

        {!canViewInstallation && (
          <PaymentScheduleView schedule={discountData.paymentSchedule} locale={locale}
            separateDelivery={fulfillmentSummary?.choice === "DELIVERY" && !financialInstallationActive} />
        )}
        {canViewInstallation && isEditMode && estimate && currentUserId && (
          <EstimatePaymentCard
            separateDelivery={fulfillmentSummary?.choice === "DELIVERY" && !financialInstallationActive}
            fulfillmentState={fulfillment.state ? { ...fulfillment.state,
              saving: fulfillment.state.saving || fulfillmentReviewPending || (integratedFulfillment && isInstallationRequestEditing),
            } : undefined}
            onFulfillmentRefresh={fulfillment.refresh}
            onProfileAddressSaved={address => setProfileUpdate({ initial: profile, address })}
            hasSavedProfileAddress={Boolean(profile.address.street.trim() && profile.address.city.trim()
              && profile.address.state.trim() && profile.address.postalCode.trim())}
            clientOwner={currentUserId === estimate.idUser ? role === "client" : estimate.user?.role?.name === "client"}
            customerChargesSummary={customerChargesSummary}
            networkPaymentBlocked={estimate.networkPaymentBlocked}
            paymentSchedule={discountData.paymentSchedule}
            dealerNetwork={discountData.dealerNetwork ?? estimate.dealerNetwork}
            estimateId={estimate.id}
            estimateOwnerId={estimate.idUser}
            ownerRole={ownerRole}
            estimateStatus={promotionEstimate?.status?.name ?? ""}
            firstPaymentExpiresAt={savedEstimate?.firstPaymentExpiresAt}
            manualDiscount={discountData.summary}
            allowNoCharge={(Number(promotionEstimate?.discountAmount) > 0 || Number(discountData.summary?.discount) > 0) && Number(promotionEstimate?.units) > 0}
            order={estimate.order ?? null}
            materialPayments={estimate.payments ?? []}
            installationJob={financialInstallation}
            currentUserId={currentUserId}
            materialAmount={
              dealerMode === "INTERNAL"
                ? summary.dealerGrandTotal
                : summary.totalPayable
            }
            dealerMode={dealerMode}
            beforePayment={saveEstimateHeader}
            paymentBlockedReason={
              customerChargesBusy ? (spanish ? "Actualizando los cargos del cliente y los totales de pago…" : "Updating customer charges and payment totals…")
                : discountDirty ? (spanish ? "Guarda o descarta los cambios del descuento adicional antes de pagar." : "Save or discard the additional discount changes before payment.")
                : discountLoading ? (spanish ? "Actualizando los totales de la cotización…" : "Updating estimate totals…")
                : discountError ? (spanish ? "No se pudieron actualizar los totales de la cotización. Recarga la página para continuar." : "Could not refresh estimate totals. Reload to continue.")
                : needsRecalculation ? (spanish ? "La promoción o la cotización venció. Vuelve a calcularla para continuar." : "This promotion or estimate has expired. Recalculate to continue.")
                : isInstallationRequestEditing
                ? (spanish ? "Completa o cancela el cálculo de la instalación para continuar con el pago." : "Finish or cancel the installation calculation to continue to payment.")
                : undefined
            }
            canRecordManualPayment={canRecordPayment}
          />
        )}

        <div lang={locale} className="flex justify-end mt-8">
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleExit()}
            disabled={isExiting}
          >
            {isExiting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}

            {isExiting ? (spanish ? "Guardando..." : "Saving...") : (spanish ? "Salir" : "Exit")}
          </Button>
        </div>
      </div>

      <PieceModal
        locale={locale}
        open={pieceModalOpen}
        onOpenChange={open => { if (!open) closePieceModal(); }}
        title={modalTitle}
        pieceKey={pieceKey}
        initialData={editingPieceData}
        index={pieceIndex}
        startUnlocked={editingPieceIndex !== null}
        onSave={handleSavePiece}
        onCancel={closePieceModal}
        productsWithBrands={productsWithBrands}
        systemsWithConfigs={systemsForPieceModal}
        frameColors={frameColors}
        crystals={crystals}
        tints={tints}
        coatings={coatings}
        privacies={privacies}
        muntinPatterns={muntinPatterns}
        muntinTypes={muntinTypes}
        canUseCustomerPricing={canUseCustomerPricing}
        estimateId={estimate?.id}
        estimateFrameColorId={defaultFrameColorId}
      />

      <ColorUpdateAlertDialog
        locale={locale}
        open={showColorUpdateAlert}
        onOpenChange={setShowColorUpdateAlert}
        onCancel={handleCancelColorChange}
        onNewPiecesOnly={setNewColorForFuturePieces}
        onUpdateAll={updateAllPiecesColor}
        isUpdating={isApplyingBulkAttribute}
      />

      <ColorUpdateAlertDialog
        locale={locale} attribute="tint"
        open={showTintUpdateAlert}
        onOpenChange={setShowTintUpdateAlert}
        onCancel={handleCancelTintChange}
        onNewPiecesOnly={setNewTintForFuturePieces}
        onUpdateAll={updateAllPiecesTint}
        isUpdating={isApplyingBulkAttribute}
      />

      <ColorUpdateAlertDialog
        locale={locale} attribute="coating"
        open={showCoatingUpdateAlert}
        onOpenChange={setShowCoatingUpdateAlert}
        onCancel={handleCancelCoatingChange}
        onNewPiecesOnly={setNewCoatingForFuturePieces}
        onUpdateAll={updateAllPiecesCoating}
        isUpdating={isApplyingBulkAttribute}
      />
    </>
  );
}
