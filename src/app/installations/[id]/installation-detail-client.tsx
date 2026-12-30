"use client";

import { MaterialRevisionAccess } from "@/components/estimates/material-revisions/material-revision-access";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { isApiError } from "@/app/api/_base";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { canceledQuoteMessage, installationStageConflict, isCanceledQuoteError, isUpdatedQuoteError } from "@/lib/estimate-action-language";
import { useQuoteReview } from "@/lib/use-quote-review";
import { canceledPermitMessage, installationActionError, installationCancellationMessage, isStartDeliveryError } from "@/lib/installation-action-language";
import { pieceFormText } from "@/lib/piece-form-language";
import { isAdminRole, isOperatorRole } from "@/lib/rbac";
import { toast } from "sonner";
import {
  AlertTriangle,
  CalendarDays,
  Plus,
  RefreshCw,
  Replace,
  Trash2,
  XCircle,
} from "lucide-react";
import type {
  Coating,
  CreatePieceData,
  Crystal,
  EstimateRevisionChangeReason,
  EstimateRevisionItem,
  FrameColor,
  InstallationJob,
  InstallationAppointmentStatus,
  InstallationMeasurement,
  InstallationPermitStatus,
  InstallationService,
  MuntinPattern,
  MuntinType,
  PieceWithRelations,
  ProductWithBrands,
  Privacy,
  SysConf,
  SystemWithConfigs,
  Tint,
} from "@/lib/types";
import {
  acceptDealerMeasurements,
  addInstallationLine,
  addInstallationMeasurement,
  calculateInstallationMeasurementPiece,
  calculateInstallationAddedPiece,
  saveInstallationAddedPiece,
  removeInstallationAddedPiece,
  cancelInstallation,
  changePermitResponsibility,
  completeInstallation,
  decideInstallationQuoteAsAdmin,
  decideInstallationQuoteAsCustomer,
  deleteInstallationLine,
  type InstallationMeasurementInput,
  proposeInstallationAppointment,
  proposeInstallationMeasurementPiece,
  recalculateInstallationQuote,
  respondInstallationAppointment,
  startInstallation,
  submitInstallationQuote,
  updateInstallationMeasurement,
  updateInstallationPermit,
} from "@/app/api/installations.api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { BackLink } from "@/components/navigation/back-link";
import { DeleteConfirmationDialog } from "@/components/delete-conf-dialog";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PaymentScheduleView } from "@/components/payments/payment-schedule";
import {
  installationAppointmentStatusLabel,
  installationAppointmentTypeLabel,
  installationPermitStatusLabel,
  installationQuoteStatusLabel,
  installationStageLabel,
  isInstallationCanceled,
  isInstallationCompleted,
  schedulableAppointmentType,
} from "@/lib/installation-flow";
import { PieceModal } from "@/components/estimates/piece-modal";
import type { PieceFormProps } from "@/components/estimates/piece-form";
import type { PieceFormValues } from "@/components/estimates/types";
import { EstimateRevisionSummary, estimateRevisionLabel } from "@/components/estimates/estimate-revision-summary";
import { revisionPieceForm, revisionPieceInput } from "@/components/estimates/material-revisions/piece-values";
import { usesOpeningWidth } from "@/components/estimates/piece-dimension-description";
import { InstallationQuoteTable } from "@/components/installations/installation-quote-table";
import { InstallationFinancialSummary } from "@/components/installations/installation-financial-summary";
import { AdditionalServiceFields } from "@/components/installations/additional-service-fields";
import {
  additionalServiceValidationError,
  additionalServiceValues,
  emptyAdditionalServiceDraft,
} from "@/lib/installation-additional-service";

const PERMIT_CHANGE_REASON_LIMIT = 120;
const ACTIVE_APPOINTMENT_STATUSES: InstallationAppointmentStatus[] = [
  "PROPOSED",
  "ACCEPTED",
  "RESCHEDULE_REQUESTED",
];

// Las opciones siguen las transiciones admitidas por el backend.
const PERMIT_TRANSITIONS: Record<
  InstallationPermitStatus,
  InstallationPermitStatus[]
> = {
  PAYMENT_PENDING: [],
  PAID: ["SUBMITTED"],
  SUBMITTED: ["CHANGES_REQUIRED", "APPROVED", "REJECTED"],
  CHANGES_REQUIRED: ["SUBMITTED", "REJECTED"],
  APPROVED: [],
  REJECTED: ["SUBMITTED"],
};

const money = (value: string | number | null | undefined) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(Number(value ?? 0));

const numeric = (value: string | number | null | undefined) =>
  value == null ? "" : String(Number(value));

const CHANGE_REASONS: Array<{
  value: Exclude<EstimateRevisionChangeReason, "REMEASUREMENT">;
  label: string;
  labelEs: string;
}> = [
  { value: "EGRESS", label: "Does not meet egress requirements", labelEs: "Incumple los requisitos de salida de emergencia" },
  { value: "DIMENSION_LIMITS", label: "Does not meet dimension limits", labelEs: "Medidas fuera de los límites permitidos" },
  { value: "STRUCTURAL_CONDITION", label: "Structural condition", labelEs: "Condición estructural" },
  { value: "CUSTOMER_REQUEST", label: "Customer request", labelEs: "Solicitud del cliente" },
  { value: "OTHER", label: "Other", labelEs: "Otro" },
];

function pieceToForm(piece: PieceWithRelations): PieceFormValues {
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
    leftPanels: piece.leftPanels == null ? null : Number(piece.leftPanels),
    rightPanels: piece.rightPanels == null ? null : Number(piece.rightPanels),
    panelCount: piece.panelCount == null ? null : Number(piece.panelCount),
    horizontalHeights: Array.isArray(piece.horizontalHeights)
      ? piece.horizontalHeights.map(Number)
      : null,
    rate: Number(piece.rate) || 0,
    price: Number(piece.price) || 0,
    subtotal: Number(piece.subtotal) || 0,
    dealerMarkup: Number(piece.dealerMarkup || 0) * 100,
    total: Number(piece.customerSubtotal) || 0,
    netProfitD: Number(piece.netProfitD) || 0,
    customerPrice: Number(piece.customerPrice) || 0,
    customerSubtotal: Number(piece.customerSubtotal) || 0,
    dpPosPsf: piece.dpPosPsf == null ? null : Number(piece.dpPosPsf),
    dpNegPsf: piece.dpNegPsf == null ? null : Number(piece.dpNegPsf),
    highBottom: piece.highBottom ?? false,
    highBottomPercent:
      piece.highBottomPercent == null ? null : Number(piece.highBottomPercent),
    muntin: piece.pieceMuntin
      ? {
          idPattern: Number(piece.pieceMuntin.patternId),
          idType:
            piece.pieceMuntin.typeId == null
              ? null
              : Number(piece.pieceMuntin.typeId),
          panels: piece.pieceMuntin.panels.map((panel, index) => ({
            panelIndex: Number(panel.panelIndex),
            panelCode: panel.panelCode ?? undefined,
            panelLabel:
              panel.panelLabel ?? panel.panelCode ?? `Panel ${index + 1}`,
            horizontalLites: Number(panel.horizontalLites || 1),
            verticalLites: Number(panel.verticalLites || 1),
          })),
        }
      : null,
  };
}

function pieceForPersistence(
  piece: PieceFormValues,
  products: ProductWithBrands[],
): CreatePieceData {
  const product = products.find((product) => product.id === Number(piece.idProd));
  const isLinear = product?.kind === "LINEAR_MATERIAL";
  const text = (value: unknown) =>
    value == null || value === "" ? null : String(value);
  return {
    mark: piece.mark.trim(),
    idProd: Number(piece.idProd),
    idBrand: Number(piece.idBrand),
    idSyst: Number(piece.idSyst),
    idConf: Number(piece.idConf),
    idFC: Number(piece.idFC),
    idDesign: piece.idDesign == null ? null : Number(piece.idDesign),
    idDesignColor: piece.idDesignColor == null ? null : Number(piece.idDesignColor),
    frameColorBeforeDesignId: piece.frameColorBeforeDesignId == null ? null : Number(piece.frameColorBeforeDesignId),
    designSnapshot: piece.designSnapshot ?? null,
    idDoorDesign: piece.idDoorDesign ?? null,
    width: text(piece.width),
    height: text(piece.height),
    heightLeft: text(piece.heightLeft),
    heightRight: text(piece.heightRight),
    legHeight: text(piece.legHeight),
    sashHeight: text(piece.sashHeight),
    windowHeight: text(piece.windowHeight),
    doorWidth: text(piece.doorWidth),
    doorHeight: text(piece.doorHeight),
    leftSideliteWidth: text(piece.leftSideliteWidth),
    rightSideliteWidth: text(piece.rightSideliteWidth),
    leftPanels: piece.leftPanels == null ? null : Number(piece.leftPanels),
    rightPanels: piece.rightPanels == null ? null : Number(piece.rightPanels),
    panelCount: piece.panelCount == null ? null : Number(piece.panelCount),
    horizontalHeights: Array.isArray(piece.horizontalHeights)
      ? piece.horizontalHeights.map(Number)
      : null,
    idCryst: isLinear ? null : Number(piece.idCryst),
    idTint: isLinear || piece.idTint == null ? null : Number(piece.idTint),
    idCoat: isLinear || piece.idCoat == null ? null : Number(piece.idCoat),
    idPrivacy: isLinear || piece.idPrivacy == null ? null : Number(piece.idPrivacy),
    screen: isLinear ? false : Boolean(piece.screen),
    highBottom: isLinear ? false : Boolean(piece.highBottom),
    idActiveOption:
      isLinear || !piece.idActiveOption ? null : Number(piece.idActiveOption),
    idPreparationOption:
      isLinear || !piece.idPreparationOption
        ? null
        : Number(piece.idPreparationOption),
    idSillOption:
      isLinear || !piece.idSillOption ? null : Number(piece.idSillOption),
    idReinforcementOption:
      isLinear || !piece.idReinforcementOption
        ? null
        : Number(piece.idReinforcementOption),
    muntin: isLinear || product?.allowMuntin === false ? null : (piece.muntin ?? null),
    qty: 1,
    dealerMarkup: Number(piece.dealerMarkup || 0),
  };
}

type DimensionRequirements = {
  requiresWidth: boolean;
  requiresHeight: boolean;
  requiresHeightLeft: boolean;
  requiresHeightRight: boolean;
  requiresLegHeight: boolean;
  requiresSashHeight: boolean;
  requiresWindowHeight: boolean;
  requiresDoorWidth: boolean;
  requiresDoorHeight: boolean;
  requiresLeftSideliteWidth: boolean;
  requiresRightSideliteWidth: boolean;
  requiresLeftPanels: boolean;
  requiresRightPanels: boolean;
  requiresPanelCount: boolean;
  requiresHorizontalHeights: boolean;
  requiresLength: boolean;
};

function dimensionRequirements(
  piece: Pick<PieceWithRelations, "prod" | "conf">,
  sysConf: SysConf | undefined,
  replacement: boolean,
): DimensionRequirements {
  const linear = piece.prod.kind === "LINEAR_MATERIAL";
  if (linear) {
    return {
      requiresWidth: false,
      requiresHeight: false,
      requiresHeightLeft: false,
      requiresHeightRight: false,
      requiresLegHeight: false,
      requiresSashHeight: false,
      requiresWindowHeight: false,
      requiresDoorWidth: false,
      requiresDoorHeight: false,
      requiresLeftSideliteWidth: false,
      requiresRightSideliteWidth: false,
      requiresLeftPanels: false,
      requiresRightPanels: false,
      requiresPanelCount: false,
      requiresHorizontalHeights: false,
      requiresLength: Boolean(sysConf?.requiresWidth),
    };
  }
  if ((sysConf?.dimensionMode ?? "STANDARD") === "STANDARD") {
    return {
      requiresWidth: Boolean(piece.conf.requiresWidth),
      requiresHeight: Boolean(piece.conf.requiresHeight),
      requiresHeightLeft: Boolean(piece.conf.requiresHeightLeft),
      requiresHeightRight: Boolean(piece.conf.requiresHeightRight),
      requiresLegHeight: Boolean(piece.conf.requiresLegHeight),
      requiresSashHeight: Boolean(piece.conf.requiresSashHeight),
      requiresWindowHeight: Boolean(piece.conf.requiresWindowHeight),
      requiresDoorWidth: false,
      requiresDoorHeight: false,
      requiresLeftSideliteWidth: false,
      requiresRightSideliteWidth: false,
      requiresLeftPanels: false,
      requiresRightPanels: false,
      requiresPanelCount: replacement && piece.conf.fixedPanelCount == null && Boolean(sysConf?.requiresPanelCount),
      requiresHorizontalHeights: false,
      requiresLength: false,
    };
  }
  return {
    requiresWidth: Boolean(sysConf?.requiresWidth),
    requiresHeight: Boolean(sysConf?.requiresHeight),
    requiresHeightLeft: Boolean(sysConf?.requiresHeightLeft),
    requiresHeightRight: Boolean(sysConf?.requiresHeightRight),
    requiresLegHeight: false,
    requiresSashHeight: false,
    requiresWindowHeight: false,
    requiresDoorWidth: Boolean(sysConf?.requiresDoorWidth),
    requiresDoorHeight: Boolean(sysConf?.requiresDoorHeight),
    requiresLeftSideliteWidth: Boolean(sysConf?.requiresLeftSideliteWidth),
    requiresRightSideliteWidth: Boolean(sysConf?.requiresRightSideliteWidth),
    requiresLeftPanels: Boolean(sysConf?.requiresLeftPanels),
    requiresRightPanels: Boolean(sysConf?.requiresRightPanels),
    requiresPanelCount:
      piece.conf.fixedPanelCount == null &&
      Boolean(sysConf?.requiresPanelCount),
    requiresHorizontalHeights: Boolean(sysConf?.requiresHorizontalHeights),
    requiresLength: false,
  };
}

type MeasurementDraft = {
  label: string;
  widthIn: string;
  heightIn: string;
  heightLeftIn: string;
  heightRightIn: string;
  legHeightIn: string;
  sashHeightIn: string;
  windowHeightIn: string;
  doorWidthIn: string;
  doorHeightIn: string;
  leftSideliteWidthIn: string;
  rightSideliteWidthIn: string;
  leftPanels: string;
  rightPanels: string;
  panelCount: string;
  horizontalHeights: string[];
  lengthIn: string;
  notes: string;
};

const measurementDraft = (
  measurement?: InstallationMeasurement,
  defaultLabel = "",
): MeasurementDraft => ({
  label: measurement?.label?.trim() || defaultLabel,
  widthIn: numeric(measurement?.widthIn),
  heightIn: numeric(measurement?.heightIn),
  heightLeftIn: numeric(measurement?.heightLeftIn),
  heightRightIn: numeric(measurement?.heightRightIn),
  legHeightIn: numeric(measurement?.legHeightIn),
  sashHeightIn: numeric(measurement?.sashHeightIn),
  windowHeightIn: numeric(measurement?.windowHeightIn),
  doorWidthIn: numeric(measurement?.doorWidthIn),
  doorHeightIn: numeric(measurement?.doorHeightIn),
  leftSideliteWidthIn: numeric(measurement?.leftSideliteWidthIn),
  rightSideliteWidthIn: numeric(measurement?.rightSideliteWidthIn),
  leftPanels: numeric(measurement?.leftPanels),
  rightPanels: numeric(measurement?.rightPanels),
  panelCount: numeric(measurement?.panelCount),
  horizontalHeights: Array.isArray(measurement?.horizontalHeights)
    ? measurement.horizontalHeights.map(numeric)
    : [],
  lengthIn: numeric(measurement?.lengthIn),
  notes: measurement?.notes ?? "",
});

const toMeasurementPayload = (draft: MeasurementDraft) => {
  const decimal = (value: string) => (value === "" ? undefined : Number(value));
  return {
    label: draft.label.trim(),
    widthIn: decimal(draft.widthIn),
    heightIn: decimal(draft.heightIn),
    heightLeftIn: decimal(draft.heightLeftIn),
    heightRightIn: decimal(draft.heightRightIn),
    legHeightIn: decimal(draft.legHeightIn),
    sashHeightIn: decimal(draft.sashHeightIn),
    windowHeightIn: decimal(draft.windowHeightIn),
    doorWidthIn: decimal(draft.doorWidthIn),
    doorHeightIn: decimal(draft.doorHeightIn),
    leftSideliteWidthIn: decimal(draft.leftSideliteWidthIn),
    rightSideliteWidthIn: decimal(draft.rightSideliteWidthIn),
    leftPanels: decimal(draft.leftPanels),
    rightPanels: decimal(draft.rightPanels),
    panelCount: decimal(draft.panelCount),
    horizontalHeights:
      draft.horizontalHeights.length > 0
        ? draft.horizontalHeights.map(Number)
        : undefined,
    lengthIn: decimal(draft.lengthIn),
    notes: draft.notes.trim() || undefined,
  };
};

function MeasurementEditor({
  measurement,
  piece,
  replacementProduct,
  sysConf,
  revisionItem,
  defaultLabel,
  canChangePiece,
  onSave,
  onReplace,
  onRemove,
  onRestore,
  busy,
}: {
  measurement: InstallationMeasurement;
  piece: PieceWithRelations;
  replacementProduct?: ProductWithBrands;
  sysConf?: SysConf;
  revisionItem?: EstimateRevisionItem;
  defaultLabel: string;
  canChangePiece: boolean;
  onSave: (input: Partial<InstallationMeasurementInput>) => Promise<void>;
  onReplace: (
    reason: Exclude<EstimateRevisionChangeReason, "REMEASUREMENT">,
    note?: string,
  ) => void;
  onRemove: (
    reason: Exclude<EstimateRevisionChangeReason, "REMEASUREMENT">,
    note?: string,
  ) => Promise<void>;
  onRestore?: () => Promise<void>;
  busy: boolean;
}) {
  const { locale } = usePortalLanguage();
  const t = (english: string, spanish: string) => locale === "es" ? spanish : english;
  const [draft, setDraft] = useState(() => {
    const value = measurementDraft(measurement, defaultLabel);
    const sourceMark = piece.mark.trim();
    const oldDefault = piece.qty > 1 ? `${sourceMark} (${measurement.unitIndex}/${piece.qty})`.trim() : sourceMark;
    if (measurement.status === "PENDING" && value.label.trim() === oldDefault) value.label = defaultLabel;
    return value;
  });
  const [reason, setReason] = useState<
    Exclude<EstimateRevisionChangeReason, "REMEASUREMENT"> | ""
  >(
    revisionItem?.reason && revisionItem.reason !== "REMEASUREMENT"
      ? revisionItem.reason
      : "",
  );
  const [reasonNote, setReasonNote] = useState(revisionItem?.reasonNote ?? "");
  const [confirmAction, setConfirmAction] = useState<"REMOVE" | "RESTORE" | null>(null);
  const originalSize = piece.width
    ? `${Number(piece.width)}${piece.height ? ` × ${Number(piece.height)}` : ""}`
    : "—";
  const unit = `${t("Unit", "Unidad")} ${measurement.unitIndex} ${t("of", "de")} ${piece.qty}`;
  const originalName = `${piece.prod.name} · ${piece.syst.name} · ${piece.conf.conf}`;
  if (revisionItem?.action === "REMOVE") {
    const removal = CHANGE_REASONS.find(option => option.value === revisionItem.reason);
    return (
      <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">{draft.label || defaultLabel} · {unit} · {originalName}</h3>
          <Badge variant="destructive">{estimateRevisionLabel("REMOVE", locale)}</Badge>
        </div>
        <p className="text-sm">{t("This unit is proposed for removal from the Estimate. Nothing changes until customer approval.", "Se propuso quitar esta unidad de la cotización. El cambio se aplicará cuando el cliente lo apruebe.")}</p>
        <p className="whitespace-pre-wrap break-words text-sm">{[removal && t(removal.label, removal.labelEs), revisionItem.reasonNote].filter(Boolean).join(" · ")}</p>
        {onRestore && (
          <>
            <Button variant="outline" disabled={busy} onClick={() => setConfirmAction("RESTORE")}>
              {t("Restore Piece", "Restaurar pieza")}
            </Button>
            <DeleteConfirmationDialog
              isOpen={confirmAction === "RESTORE"}
              onClose={() => setConfirmAction(null)}
              onConfirm={() => { if (!busy && confirmAction === "RESTORE") return onRestore(); }}
              title={t("Restore the original piece?", "¿Restaurar la pieza original?")}
              description={t(
                `Restore ${defaultLabel} · ${unit} with its original specifications and confirm its original measurements (${originalSize} in)? You can adjust them afterward. Previous replacements will stay discarded.`,
                `¿Restaurar ${defaultLabel} · ${unit} con sus características originales y confirmar sus medidas iniciales (${originalSize} pulg.)? Podrás ajustarlas después. Los reemplazos anteriores seguirán descartados.`,
              )}
              confirmText={t("Restore Piece", "Restaurar pieza")}
              confirmClassName="bg-blue-600 hover:bg-blue-700"
              cancelText={t("Cancel", "Cancelar")}
              lang={locale}
            />
          </>
        )}
      </div>
    );
  }
  const replacing = revisionItem?.action === "REPLACE";
  const source = replacing
    ? replacementProduct && sysConf?.config ? { prod: replacementProduct, conf: sysConf.config } : null
    : piece;
  const requirements = source && dimensionRequirements(source, sysConf, replacing);
  if (!source || !requirements) {
    return (
      <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
        <p className="font-medium">{draft.label || defaultLabel} · {unit}</p>
        {t("The replacement configuration is unavailable. Review the replacement before continuing.", "La configuración del reemplazo no está disponible. Revisa el reemplazo antes de continuar.")}
      </div>
    );
  }
  const fields: Array<{
    key: Exclude<
      keyof MeasurementDraft,
      "label" | "notes" | "horizontalHeights"
    >;
    label: string;
    step: string;
    show: boolean;
  }> = [
    {
      key: "widthIn",
      label: replacing && usesOpeningWidth(sysConf) ? "Opening Width" : "Width",
      step: "0.001",
      show: requirements.requiresWidth,
    },
    {
      key: "heightIn",
      label: requirements.requiresWindowHeight
        ? "Open Height"
        : requirements.requiresDoorHeight
          ? "Opening Height"
          : "Height",
      step: "0.001",
      show: requirements.requiresHeight,
    },
    {
      key: "heightLeftIn",
      label: "Height Left",
      step: "0.001",
      show: requirements.requiresHeightLeft,
    },
    {
      key: "heightRightIn",
      label: "Height Right",
      step: "0.001",
      show: requirements.requiresHeightRight,
    },
    {
      key: "legHeightIn",
      label: "Leg Height",
      step: "0.001",
      show: requirements.requiresLegHeight,
    },
    {
      key: "sashHeightIn",
      label: "Sash Height",
      step: "0.001",
      show: requirements.requiresSashHeight,
    },
    {
      key: "windowHeightIn",
      label: "Window Height",
      step: "0.001",
      show: requirements.requiresWindowHeight,
    },
    {
      key: "doorWidthIn",
      label: "Door Width",
      step: "0.001",
      show: requirements.requiresDoorWidth,
    },
    {
      key: "doorHeightIn",
      label: "Door Height",
      step: "0.001",
      show: requirements.requiresDoorHeight,
    },
    {
      key: "leftSideliteWidthIn",
      label: "Left Sidelite Width",
      step: "0.001",
      show: requirements.requiresLeftSideliteWidth,
    },
    {
      key: "rightSideliteWidthIn",
      label: "Right Sidelite Width",
      step: "0.001",
      show: requirements.requiresRightSideliteWidth,
    },
    {
      key: "leftPanels",
      label: "Left Panels",
      step: "1",
      show: requirements.requiresLeftPanels,
    },
    {
      key: "rightPanels",
      label: "Right Panels",
      step: "1",
      show: requirements.requiresRightPanels,
    },
    {
      key: "panelCount",
      label: "Panel Count",
      step: "1",
      show: requirements.requiresPanelCount,
    },
    {
      key: "lengthIn",
      label: "Length",
      step: "0.001",
      show: requirements.requiresLength,
    },
  ];
  const saveMeasurement = () => {
    if (busy) return;
    if (!replacing) return onSave(toMeasurementPayload(draft));
    // Only changed fields from the replacement are sent. A hidden original
    // dimension must never overwrite the proposed configuration.
    const changes: Partial<InstallationMeasurementInput> = {};
    for (const { key, show, step } of fields) {
      if (!show) continue;
      const value = Number(draft[key]);
      if (!Number.isFinite(value) || value <= 0 || (step === "1" && !Number.isInteger(value))) {
        toast.error(t("Enter all required measurements and whole panel counts.", "Completa las medidas requeridas y usa números enteros para los paneles."));
        return;
      }
      if (value !== Number(measurement[key])) changes[key] = value;
    }
    if (requirements.requiresHorizontalHeights) {
      const heights = draft.horizontalHeights.map(Number);
      if (heights.some(value => !Number.isFinite(value) || value <= 0)) {
        toast.error(t("Enter a height for each horizontal or remove its row.", "Indica la altura de cada travesaño o elimina su fila."));
        return;
      }
      const previousHeights = measurement.horizontalHeights ?? [];
      if (heights.length !== previousHeights.length || heights.some((height, i) => height !== Number(previousHeights[i]))) {
        changes.horizontalHeights = heights;
      }
    }
    if (draft.label.trim() !== (measurement.label?.trim() || defaultLabel)) changes.label = draft.label.trim();
    if (draft.notes.trim() !== (measurement.notes?.trim() ?? "")) changes.notes = draft.notes.trim();
    return onSave(changes);
  };

  return (
    <>
      <details
        className="rounded-lg border bg-white"
        open={measurement.status === "PENDING"}
      >
        <summary className="cursor-pointer list-none p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="font-medium">
                {draft.label.trim() || defaultLabel} · {replacing
                  ? [source.prod.name, revisionItem.calculatedSnapshot?.display?.systemName, source.conf.conf].filter(Boolean).join(" · ")
                  : originalName}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {unit} · Original {replacing && `${originalName} · `}{originalSize}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {revisionItem && (
                <Badge variant="outline">
                  {estimateRevisionLabel(revisionItem.action, locale)}
                </Badge>
              )}
              <Badge
                variant={
                  measurement.status === "COMPLETED" ? "default" : "secondary"
                }
              >
                {measurement.status === "COMPLETED" ? t("Completed", "Completada") : t("Pending", "Pendiente")}
              </Badge>
            </div>
          </div>
        </summary>
        <div className="space-y-4 border-t p-4">
          {replacing && (
            <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-sm">
              {t("These measurements apply to the proposed replacement.", "Estas medidas corresponden al reemplazo propuesto.")}
              {source.conf.fixedPanelCount != null && ` · ${t("Panels", "Paneles")} ${source.conf.fixedPanelCount}`}
            </div>
          )}
          <div className="space-y-2">
            <Label>{t("Label (optional)", "Etiqueta (opcional)")}</Label>
            <Input
              placeholder={defaultLabel}
              value={draft.label}
              onChange={(event) =>
                setDraft((value) => ({ ...value, label: event.target.value }))
              }
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {fields
              .filter((field) => field.show)
              .map((field) => (
                <div key={field.key} className="space-y-1">
                  <Label className="text-xs">{field.key === "lengthIn" ? t("Length", "Longitud") : pieceFormText(locale, field.label)}</Label>
                  <Input
                    type="number"
                    min="0"
                    step={field.step}
                    value={draft[field.key]}
                    onChange={(event) =>
                      setDraft((value) => ({
                        ...value,
                        [field.key]: event.target.value,
                      }))
                    }
                  />
                </div>
              ))}
          </div>
          {requirements.requiresHorizontalHeights && (
            <div className="space-y-2 rounded-md border p-3">
              <div className="flex items-center justify-between gap-2">
                <Label>{pieceFormText(locale, "Horizontal Heights")}</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setDraft((value) => ({
                      ...value,
                      horizontalHeights: [...value.horizontalHeights, "18"],
                    }))
                  }
                >
                  <Plus className="mr-1 h-3.5 w-3.5" /> {t("Add height", "Agregar altura")}
                </Button>
              </div>
              {draft.horizontalHeights.map((height, index) => (
                <div key={index} className="flex gap-2">
                  <Input
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={height}
                    onChange={(event) =>
                      setDraft((value) => ({
                        ...value,
                        horizontalHeights: value.horizontalHeights.map(
                          (current, currentIndex) =>
                            currentIndex === index
                              ? event.target.value
                              : current,
                        ),
                      }))
                    }
                  />
                  <Button
                    type="button"
                    size="icon"
                    aria-label={t(`Remove height ${index + 1}`, `Quitar altura ${index + 1}`)}
                    variant="ghost"
                    onClick={() =>
                      setDraft((value) => ({
                        ...value,
                        horizontalHeights: value.horizontalHeights.filter(
                          (_, currentIndex) => currentIndex !== index,
                        ),
                      }))
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
          <div className="space-y-1">
            <Label>{t("Notes", "Notas")}</Label>
            <Textarea
              value={draft.notes}
              onChange={(event) =>
                setDraft((value) => ({ ...value, notes: event.target.value }))
              }
            />
          </div>
          <div className="grid gap-3 rounded-md border border-amber-200 bg-amber-50/50 p-3 md:grid-cols-[240px_1fr]">
            <Select
              value={reason}
              onValueChange={(value) =>
                setReason(
                  value as Exclude<
                    EstimateRevisionChangeReason,
                    "REMEASUREMENT"
                  >,
                )
              }
            >
              <SelectTrigger>
                <SelectValue placeholder={t("Reason for replacement/removal", "Motivo del reemplazo o la eliminación")} />
              </SelectTrigger>
              <SelectContent>
                {CHANGE_REASONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {t(option.label, option.labelEs)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              value={reasonNote}
              onChange={(event) => setReasonNote(event.target.value)}
              placeholder={t("Reason details (required for Other)", "Detalles del motivo (obligatorios si eliges «Otro»)")}
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              onClick={() =>
                reason && onReplace(reason, reasonNote.trim() || undefined)
              }
              disabled={busy || !canChangePiece || !reason}
            >
              <Replace className="mr-2 h-4 w-4" /> {t("Replace Piece", "Reemplazar pieza")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => setConfirmAction("REMOVE")}
              disabled={busy || !canChangePiece || !reason}
            >
              <XCircle className="mr-2 h-4 w-4" /> {t("Unable to install", "Imposible instalar")}
            </Button>
            <Button
              onClick={saveMeasurement}
              disabled={busy}
            >
              {measurement.status === "COMPLETED"
                ? t("Update measured Piece", "Actualizar pieza medida")
                : t("Confirm as measured", "Confirmar medidas")}
            </Button>
          </div>
        </div>
      </details>
      <DeleteConfirmationDialog
        isOpen={confirmAction === "REMOVE"}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => {
          if (busy || !canChangePiece || !reason || confirmAction !== "REMOVE") return;
          return onRemove(reason, reasonNote.trim() || undefined);
        }}
        title={t("Mark this unit as unable to install?", "¿Marcar esta unidad como imposible de instalar?")}
        description={t(
          `This will propose removing ${piece.mark} · Unit ${measurement.unitIndex} from the Estimate. Nothing changes until the customer approves the revision.`,
          `Se propondrá quitar ${piece.mark} · Unidad ${measurement.unitIndex} de la cotización. El cambio se aplicará cuando el cliente apruebe la revisión.`,
        )}
        confirmText={t("Propose removal", "Proponer eliminación")}
        cancelText={t("Cancel", "Cancelar")}
        lang={locale}
      />
    </>
  );
}

export function InstallationDetailClient({
  initialJob,
  services,
  userId,
  userRole,
  returnHref,
  productsWithBrands,
  systemsWithConfigs,
  frameColors,
  crystals,
  tints,
  coatings,
  privacies,
  muntinPatterns,
  muntinTypes,
}: {
  initialJob: InstallationJob;
  services: InstallationService[];
  userId: number;
  userRole: string;
  returnHref: string;
  productsWithBrands: ProductWithBrands[];
  systemsWithConfigs: SystemWithConfigs[];
  frameColors: FrameColor[];
  crystals: Crystal[];
  tints: Tint[];
  coatings: Coating[];
  privacies: Privacy[];
  muntinPatterns: MuntinPattern[];
  muntinTypes: MuntinType[];
}) {
  const router = useRouter();
  const { locale } = usePortalLanguage();
  const t = (english: string, spanish: string) => locale === "es" ? spanish : english;
  const [job, setJob] = useState(initialJob);
  const [stageStale, setStageStale] = useState(false);
  const [appointmentsStale, setAppointmentsStale] = useState(false);
  const [cancellationStale, setCancellationStale] = useState(false);
  const [permitChangeStale, setPermitChangeStale] = useState(false);
  const [permitChangeReason, setPermitChangeReason] = useState<string | null>(null);
  // Incorpora los datos del servidor al refrescar la ruta sin desmontar la vista.
  useEffect(() => {
    setJob(initialJob);
    setStageStale(false);
    setAppointmentsStale(false);
    setCancellationStale(false);
    setPermitChangeStale(false);
  }, [initialJob]);
  const [busy, setBusy] = useState(false);
  const [manualDraft, setManualDraft] = useState(measurementDraft());
  const [serviceId, setServiceId] = useState<string>("");
  const [serviceDraft, setServiceDraft] = useState(
    emptyAdditionalServiceDraft(),
  );
  const [quoteNotes, setQuoteNotes] = useState("");
  const [permitStatus, setPermitStatus] = useState<InstallationPermitStatus>(
    job.permit?.status === "PAID"
      ? "SUBMITTED"
      : (job.permit?.status ?? "SUBMITTED"),
  );
  const [cityFee, setCityFee] = useState(numeric(job.permit?.cityFee));
  const [permitNotes, setPermitNotes] = useState(job.permit?.notes ?? "");
  const [canceledJobId, setCanceledJobId] = useState<number | null>(null);
  useEffect(() => {
    setPermitStatus(
      job.permit?.status === "PAID"
        ? "SUBMITTED"
        : (job.permit?.status ?? "SUBMITTED"),
    );
    setCityFee(numeric(job.permit?.cityFee));
    setPermitNotes(job.permit?.notes ?? "");
  }, [job.permit?.id, job.permit?.status, job.permit?.cityFee, job.permit?.notes]);
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [appointmentNote, setAppointmentNote] = useState("");
  const [replaceAppointmentId, setReplaceAppointmentId] = useState<number | null>(null);
  const proposingAppointment = useRef(false);
  const [appointmentResponseNotes, setAppointmentResponseNotes] = useState<
    Record<number, string>
  >({});
  const [cancellationReason, setCancellationReason] = useState("");
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [replacement, setReplacement] = useState<{
    measurement: InstallationMeasurement;
    piece: PieceWithRelations;
    quoteId: number;
    input?: CreatePieceData;
    reason: Exclude<EstimateRevisionChangeReason, "REMEASUREMENT">;
    note?: string;
  } | null>(null);

  const [addedPieceEditor, setAddedPieceEditor] = useState<{
    measurementId?: number;
    input?: CreatePieceData;
    key: string;
  } | null>(null);

  const estimateCanceled = job.estimate.status?.name === "Canceled";
  const installationCanceled = isInstallationCanceled(job) || canceledJobId === job.id;
  // Completion freezes field work and the quote. Permits and payments have their own rules.
  const workLocked = installationCanceled || isInstallationCompleted(job) || stageStale;
  useEffect(() => {
    if (!workLocked) return;
    setAddedPieceEditor(null);
    setReplacement(null);
  }, [workLocked]);
  const admin = !estimateCanceled && isAdminRole(userRole);
  const privileged = admin || (!estimateCanceled && isOperatorRole(userRole));
  const owner = !estimateCanceled && job.estimate.idUser === userId;
  const review = useQuoteReview(workLocked ? null : job, locale, owner && userRole === "dealer");
  const latest = job.quotes[0];
  const canAdvanceInstallation = privileged && !workLocked &&
    !["DRAFT", "PENDING_ADMIN_APPROVAL", "PENDING_CUSTOMER_APPROVAL"].includes(latest?.status ?? "");
  const addedMeasurementId = addedPieceEditor?.measurementId;
  const quoteId = latest?.id;
  const refreshCanceledJob = useCallback(() => {
    setCanceledJobId(job.id);
    router.refresh();
  }, [job.id, router]);
  const refreshStage = useCallback(() => {
    setStageStale(true);
    router.refresh();
  }, [router]);
  const handlePreviewError = useCallback((error: unknown): never => {
    const stage = installationStageConflict(error);
    if (stage) {
      refreshStage();
      throw new Error(stage[locale]);
    }
    if (!isCanceledQuoteError(error)) throw error;
    refreshCanceledJob();
    throw new Error(canceledQuoteMessage[locale]);
  }, [refreshCanceledJob, refreshStage, locale]);
  const calculateAddedPiece = useCallback<NonNullable<PieceFormProps["onCalculate"]>>(
    piece => calculateInstallationAddedPiece(job.id, {
      measurementId: addedMeasurementId, quoteId, piece: revisionPieceInput(piece, productsWithBrands),
    }).catch(handlePreviewError),
    [job.id, addedMeasurementId, quoteId, productsWithBrands, handlePreviewError],
  );
  const replacementMeasurementId = replacement?.measurement.id;
  const calculateReplacement = useMemo<PieceFormProps["onCalculate"]>(() => {
    if (replacementMeasurementId == null) return undefined;
    return piece => calculateInstallationMeasurementPiece(job.id, replacementMeasurementId, piece).catch(handlePreviewError);
  }, [job.id, replacementMeasurementId, handlePreviewError]);
  const pendingMeasurements = job.measurements.filter((measurement) => measurement.status === "PENDING");
  const quoteHistory = job.quotes.filter((quote) => quote.status !== "DRAFT");
  const latestRevision = latest
    ? job.revisions?.find((revision) => revision.quoteId === latest.id)
    : job.revisions?.[0];
  // A new draft may inherit a rejected revision. An explicit null means
  // no proposal is reusable, even when the quote still has a summary.
  const measurementRevision = job.measurementRevisionId === undefined
    ? latestRevision
    : job.revisions?.find(revision => revision.id === job.measurementRevisionId);
  const revisionItemByMeasurement = new Map(
    (measurementRevision?.items ?? []).map((item) => [item.measurementId, item]),
  );
  const combinedRevisionSubmitted = Boolean(latest &&
    ["PENDING_ADMIN_APPROVAL", "PENDING_CUSTOMER_APPROVAL"].includes(latest.status) &&
    latestRevision?.items.some((item) => item.action === "ADD"));
  const pieceById = new Map(
    (job.estimate.pieces ?? []).map((piece) => [piece.id, piece]),
  );
  const appliedServiceMinimums = (latest?.serviceMinimumsSnapshot ?? []).filter(
    (minimum) => Number(minimum.adjustment) > 0,
  );
  const serviceChoices = services.filter((service) =>
    privileged ? service.availableForField : service.availableForRequest,
  );
  const selectedService =
    serviceChoices.find((service) => service.id === Number(serviceId)) ?? null;
  const deposit = job.depositSummary;
  const cancellationBlock = privileged && !installationCanceled ? job.paidInstallationCancellationBlock : null;
  const canCancelPaidInstallation = privileged && !workLocked && job.canCancelPaidInstallation === true &&
    !cancellationBlock && deposit?.netDeposit != null;
  const deliveryCancellation = job.installationDeliveryCancellation;
  // A refreshed charge must be reviewed again, even if cancellation is still allowed.
  useEffect(() => {
    setCancelDialogOpen(false);
  }, [canCancelPaidInstallation, job.id, deliveryCancellation?.deliveryId, deliveryCancellation?.updatedAt, deliveryCancellation?.amount]);
  useEffect(() => {
    setCancellationReason("");
  }, [canCancelPaidInstallation, job.id]);
  const netDeposit = deposit?.netDeposit;
  const depositNotice = deposit?.hasNetDeposit
    ? t(
        `The project will continue with materials only. The ${money(netDeposit)} deposit will be retained for remeasurement and will not reduce the material balance.`,
        `El proyecto seguirá solo con los materiales. El depósito de ${money(netDeposit)} se retendrá por la nueva medición y no reducirá el saldo de materiales.`,
      )
    : t("The estimate will continue with materials only.", "La cotización seguirá solo con los materiales.");
  const cancellationNotice = deliveryCancellation ? depositNotice + " " + t(
    `The unpaid delivery charge of ${money(deliveryCancellation.amount)} will also be canceled. Choose pickup or delivery on the order afterward.`,
    `También se cancelará el cargo de entrega pendiente de ${money(deliveryCancellation.amount)}. Después, elige recogida o entrega en la orden.`,
  ) : depositNotice;
  const canManageAdditionalServices =
    !estimateCanceled &&
    !workLocked &&
    (privileged ||
      (userRole === "dealer" && job.status === "DEPOSIT_PAYMENT_PENDING"));
  const showServiceChangeNotice =
    !workLocked && userRole === "client" &&
    deposit?.hasDepositCredit &&
    [
      "MEASUREMENT_SCHEDULING",
      "MEASUREMENT_SCHEDULED",
      "MEASUREMENT_PENDING",
    ].includes(job.status);
  const permitUsesPaymentPlan = Boolean(job.paymentSchedule);
  const permitHistoryOnly = installationCanceled;
  const canChangePermitResponsibility = admin && !permitHistoryOnly && !permitChangeStale &&
    job.canChangePermitResponsibility === true && Number.isSafeInteger(quoteId) && quoteId > 0;
  const validPermitChangeReason = Boolean(permitChangeReason?.trim()) &&
    (permitChangeReason?.length ?? 0) <= PERMIT_CHANGE_REASON_LIMIT;
  useEffect(() => {
    setPermitChangeReason(null);
  }, [canChangePermitResponsibility, job.id, quoteId, job.permit?.id]);
  // On a cancellation conflict, display the saved fees until the new job arrives.
  const permitAmounts = permitHistoryOnly && !isInstallationCanceled(job) ? null : job.installationAmounts;
  const permitLocked = !permitUsesPaymentPlan && (job.payments ?? []).some(
    (payment) =>
      ["MATERIAL", "INSTALLMENT"].includes(payment.type) &&
      (payment.status === "PAID" || Boolean(payment.stripeSessionId)),
  );
  const canEditPermit = privileged && job.permit && !permitHistoryOnly && !permitLocked &&
    (permitUsesPaymentPlan || job.permit.status !== "PAYMENT_PENDING");
  const permitOptions: InstallationPermitStatus[] = job.permit ? (permitUsesPaymentPlan && job.permit.status === "PAYMENT_PENDING" ? ["SUBMITTED"] : PERMIT_TRANSITIONS[job.permit.status]) : [];
  const approvingPermit = permitStatus === "APPROVED";
  const validCityFee =
    cityFee.trim() !== "" &&
    Number.isFinite(Number(cityFee)) &&
    Number(cityFee) >= 0;
  const permitChanged = Boolean(
    job.permit &&
      (permitStatus !== job.permit.status ||
        permitNotes.trim() !== (job.permit.notes ?? "").trim() ||
        (approvingPermit &&
          validCityFee &&
          (job.permit.cityFee == null ||
            Number(cityFee) !== Number(job.permit.cityFee)))),
  );
  const validPermitStatus =
    permitOptions.includes(permitStatus) ||
    (permitStatus === job.permit?.status &&
      !["PAYMENT_PENDING", "PAID"].includes(permitStatus));
  const canSavePermit =
    canEditPermit &&
    !busy &&
    validPermitStatus &&
    (!approvingPermit || validCityFee) &&
    permitChanged;
  const canRecordMeasurements = !workLocked && (
    Number(job.depositAmountSnapshot) === 0 ||
    [
      "MEASUREMENT_SCHEDULED",
      "MEASUREMENT_PENDING",
      "QUOTE_DRAFT",
      "ADMIN_APPROVAL_PENDING",
      "CUSTOMER_APPROVAL_PENDING",
    ].includes(job.status));
  const canEditRemeasurementRevision = privileged && canRecordMeasurements && !job.estimate.order &&
    Boolean(latest && !["PENDING_ADMIN_APPROVAL", "PENDING_CUSTOMER_APPROVAL"].includes(latest.status));
  const canEditUnit = privileged && canRecordMeasurements && !job.estimate.order &&
    !combinedRevisionSubmitted && Boolean(latest);
  const canRestoreUnit = canEditUnit && !latest.approvedAt &&
    ["DRAFT", "REJECTED", "PENDING_ADMIN_APPROVAL", "PENDING_CUSTOMER_APPROVAL"].includes(latest.status) &&
    !job.payments.some(payment => payment.status === "PENDING" && payment.stripeSessionId != null &&
      ["INSTALLATION_DEPOSIT", "MATERIAL", "INSTALLMENT", "INSTALLATION"].includes(payment.type));
  const showRemeasurementNotReady =
    !workLocked && !canRecordMeasurements &&
    ["REQUESTED", "DEPOSIT_PAYMENT_PENDING", "MEASUREMENT_SCHEDULING"].includes(
      job.status,
    );
  const appointmentType = appointmentsStale || workLocked ? null : schedulableAppointmentType(job);
  const activeAppointmentsForType = job.appointments.filter(
    (appointment) =>
      appointment.type === appointmentType &&
      ACTIVE_APPOINTMENT_STATUSES.includes(appointment.status),
  );
  const blockingAppointment = activeAppointmentsForType.find(
    (appointment) =>
      appointment.status === "PROPOSED" || appointment.status === "ACCEPTED",
  );
  const rescheduleRequested = activeAppointmentsForType.some(
    (appointment) => appointment.status === "RESCHEDULE_REQUESTED",
  );
  const replaceableAppointment = admin && appointmentType === "REMEASUREMENT" &&
    job.status === "MEASUREMENT_SCHEDULING" && activeAppointmentsForType.length === 1 &&
    blockingAppointment?.status === "PROPOSED" ? blockingAppointment : null;
  const replacingAppointment = replaceAppointmentId !== null && replaceableAppointment?.id === replaceAppointmentId;
  const resetAppointmentDraft = useCallback(() => {
    setReplaceAppointmentId(null);
    setStartsAt("");
    setEndsAt("");
    setAppointmentNote("");
  }, []);
  useEffect(() => {
    resetAppointmentDraft();
  }, [job.id, appointmentType, blockingAppointment?.id, blockingAppointment?.status, resetAppointmentDraft]);
  const installationOrder = job.estimate.order;
  const orderReadyToStartInstallation = Boolean(
    installationOrder &&
      (installationOrder.status?.name === "Delivered" ||
        (["Preparing for pickup", "Ready to pick up"].includes(
          installationOrder.status?.name ?? "",
        ) &&
          installationOrder.fulfillmentMethod === "INSTALLATION_DELIVERY")) &&
      job.installationPaymentReadiness?.start,
  );

  const run = async (
    action: () => Promise<InstallationJob>,
    success: string | ((result: InstallationJob) => string),
    onConflict?: () => void,
  ) => {
    if (installationCanceled) return;
    setBusy(true);
    try {
      const result = await action();
      setJob(result);
      toast.success(typeof success === "function" ? success(result) : success);
    } catch (error) {
      toast.error(installationActionError(locale, error));
      if (installationStageConflict(error) || isStartDeliveryError(error)) {
        refreshStage();
      } else if (isCanceledQuoteError(error) ||
          (isApiError(error) && error.status === 409 && error.message === canceledPermitMessage.en)) {
        refreshCanceledJob();
      } else if (isUpdatedQuoteError(error)) {
        review.invalidate();
        router.refresh();
      } else if (isApiError(error) && error.status === 409) {
        onConflict?.();
      }
    } finally {
      setBusy(false);
    }
  };

  const decideQuote = (decision: "APPROVED" | "REJECTED") => {
    const { token, comment } = review;
    if (!token || busy) return;
    if (admin && latest?.status === "PENDING_ADMIN_APPROVAL") {
      return run(
        () => decideInstallationQuoteAsAdmin(job.id, decision, token, comment || undefined),
        decision === "APPROVED"
          ? t("Quote sent to customer.", "Se envió la cotización al cliente.")
          : t("Quote returned to draft.", "La cotización volvió a borrador."),
      );
    }
    if (owner && latest?.status === "PENDING_CUSTOMER_APPROVAL") {
      if (decision === "APPROVED" && review.markupEditor?.blocked) return;
      return run(
        () => decideInstallationQuoteAsCustomer(job.id, decision, token, comment || undefined, ...review.approvalMarkups(decision)),
        decision === "APPROVED"
          ? t("Installation quote approved.", "Cotización de instalación aprobada.")
          : t("Installation quote rejected.", "Cotización de instalación rechazada."),
      );
    }
  };

  const refreshAppointments = () => {
    setAppointmentsStale(true);
    router.refresh();
  };

  const submitAppointment = async () => {
    if (busy || proposingAppointment.current || !privileged || !appointmentType || !startsAt ||
        (blockingAppointment && !replacingAppointment)) return;
    proposingAppointment.current = true;
    try {
      await run(
        async () => {
          const updated = await proposeInstallationAppointment(job.id, {
            type: appointmentType,
            ...(replacingAppointment && { replaceAppointmentId }),
            startsAt: new Date(startsAt).toISOString(),
            endsAt: endsAt ? new Date(endsAt).toISOString() : undefined,
            note: appointmentNote || undefined,
          });
          resetAppointmentDraft();
          return updated;
        },
        appointmentType === "REMEASUREMENT"
          ? t("Remeasurement date proposed.", "Se propuso una fecha para la nueva medición.")
          : t("Installation date proposed.", "Se propuso una fecha para la instalación."),
        refreshAppointments,
      );
    } finally {
      proposingAppointment.current = false;
    }
  };

  const respondToAppointment = async (
    appointmentId: number,
    response: "ACCEPT" | "REQUEST_RESCHEDULE",
  ) => {
    setBusy(true);
    try {
      const updated = await respondInstallationAppointment(
        appointmentId,
        response,
        appointmentResponseNotes[appointmentId]?.trim() || undefined,
      );
      setJob(updated);
      setAppointmentResponseNotes((current) => {
        const next = { ...current };
        delete next[appointmentId];
        return next;
      });
      toast.success(
        response === "ACCEPT"
          ? t("Appointment accepted.", "Cita aceptada.")
          : t("Reschedule requested.", "Se solicitó un cambio de fecha."),
      );
    } catch (error) {
      toast.error(installationActionError(locale, error));
      if (installationStageConflict(error)) refreshStage();
      else if (isApiError(error) && error.status === 409) refreshAppointments();
    } finally {
      setBusy(false);
    }
  };

  const addAdditionalService = async () => {
    if (!canManageAdditionalServices) return;
    const error = additionalServiceValidationError(
      selectedService,
      serviceDraft,
      locale,
    );
    if (error) {
      toast.error(error);
      return;
    }

    await run(async () => {
      const result = await addInstallationLine(job.id, {
        serviceId: selectedService!.id,
        ...additionalServiceValues(selectedService!, serviceDraft),
        origin: privileged ? "FIELD_ADDED" : "USER_SELECTED",
      });
      setServiceId("");
      setServiceDraft(emptyAdditionalServiceDraft());
      return result;
    }, t("Additional service added.", "Servicio adicional agregado."));
  };

  const confirmPermitChange = async () => {
    if (!canChangePermitResponsibility || busy || !validPermitChangeReason || !permitChangeReason) return;
    await run(async () => {
      const updated = await changePermitResponsibility(job.id, {
        expectedQuoteId: quoteId, permitRequested: !job.permit, reason: permitChangeReason.trim(),
      });
      setPermitChangeReason(null);
      return updated;
    }, t("Permit responsibility updated.", "Responsable del permiso actualizado."), () => {
      setPermitChangeStale(true);
      router.refresh();
    });
  };

  const cancelPaidInstallation = async () => {
    if (!canCancelPaidInstallation || !cancelDialogOpen || cancellationStale || busy) return;
    setCancelDialogOpen(false);
    setBusy(true);
    try {
      const reason = cancellationReason.trim() || undefined;
      const result = deliveryCancellation
        ? await cancelInstallation(job.id, reason, deliveryCancellation)
        : await cancelInstallation(job.id, reason);
      if (result) {
        setJob(result);
      } else {
        router.replace(`/estimates/${job.estimateId}/edit`);
      }
      toast.success(
        t("Installation canceled. The deposit remains non-refundable.", "Instalación cancelada. El depósito no es reembolsable."),
      );
    } catch (error) {
      toast.error(installationActionError(locale, error));
      // An order or payment may have changed while the confirmation was open.
      if (installationStageConflict(error)) refreshStage();
      else if (isApiError(error) && (error.status === 400 || error.status === 409)) {
        if (error.status === 409) setCancellationStale(true);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <BackLink href={returnHref} label={t("Back to Installations", "Volver a instalaciones")} />
          <h1 className="mt-3 text-3xl font-bold tracking-tight">
            {t("Installation · Estimate #", "Instalación · Cotización n.º ")}{job.estimate.number}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {job.estimate.customerFirstName} {job.estimate.customerLastName} ·{" "}
            {t("Requested", "Fecha de solicitud")} {new Date(job.requestedAt).toLocaleDateString(locale === "es" ? "es-US" : "en-US")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge className="text-sm">{installationStageLabel(installationCanceled ? { ...job, status: "CANCELED" } : job, locale)}</Badge>
          <Button variant="outline" asChild>
            <Link
              href={
                job.estimate.order
                  ? `/orders/${job.estimate.order.id}`
                  : `/estimates/${job.estimateId}${estimateCanceled ? "" : "/edit"}`
              }
            >
              {job.estimate.order ? t("Open order", "Abrir orden") : t("Open estimate", "Abrir cotización")}
            </Link>
          </Button>
        </div>
      </div>

      {estimateCanceled && <p role="status" className="rounded-lg border bg-slate-50 p-4 text-sm">{t("This estimate is canceled. Reactivate it from the estimate to resume this project.", "Esta cotización está cancelada. Reactívala desde la cotización para continuar con el proyecto.")}</p>}
      {!estimateCanceled && <MaterialRevisionAccess key={installationCanceled ? "canceled" : "active"} estimateId={job.estimateId} context="installation" locale={locale} />}
      {job.installationAddress && <div className="rounded-lg border bg-white p-4 text-sm"><strong>{t("Installation address", "Dirección de instalación")}</strong><p className="mt-1">{[job.installationAddress.street, job.installationAddress.addressLine2, job.installationAddress.city, job.installationAddress.state, job.installationAddress.postalCode].filter(Boolean).join(", ")}</p></div>}
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          {!workLocked && (admin || (owner && userRole === "dealer" && job.estimate.user.dealerMode === "INTERNAL")) &&
            job.estimate.user.role?.name === "dealer" &&
            job.status === "DEPOSIT_PAYMENT_PENDING" &&
            !job.dealerMeasurementsAcceptedAt &&
            deposit?.hasDepositCredit === false && (
              <Card className="border-blue-200">
                <CardHeader>
                  <CardTitle>{t("Accept dealer measurements", "Aceptar las medidas del distribuidor")}</CardTitle>
                  <CardDescription>
                    {t("Use the current estimate measurements without a company remeasurement visit or an installation deposit. The full installation balance remains due. Continue with the current price without submitting the quote or requesting approvals.", "Usa las medidas actuales de la cotización y omite la visita de verificación y el depósito de instalación. El saldo completo de la instalación queda pendiente. Se mantiene el precio actual y puedes continuar sin enviar la cotización ni solicitar aprobaciones.")}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex justify-end">
                  <Button
                    className="h-auto whitespace-normal"
                    disabled={busy}
                    onClick={() => run(
                      () => acceptDealerMeasurements(job.id),
                      t("Dealer measurements accepted. Deposit and remeasurement waived.", "Se aceptaron las medidas del distribuidor. Se omitieron el depósito y la visita de verificación."),
                    )}
                  >
                    {t("Accept measurements and waive deposit", "Aceptar las medidas y omitir el depósito")}
                  </Button>
                </CardContent>
              </Card>
            )}

          {job.dealerMeasurementsAcceptedAt && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
              <strong className="block">{t("Dealer measurements accepted", "Medidas del distribuidor aceptadas")}</strong>
              <p>{t("No installation deposit or remeasurement visit is required.", "Se omiten el depósito de instalación y la visita de verificación de medidas.")}</p>
              {admin && job.dealerMeasurementsAcceptedById && (
                <p className="mt-1 text-xs">
                  {t("Authorized by", "Autorizado por")} {job.dealerMeasurementsAcceptedBy?.firstName}{" "}
                  {job.dealerMeasurementsAcceptedBy?.lastName} ·{" "}
                  {new Date(job.dealerMeasurementsAcceptedAt).toLocaleString(locale === "es" ? "es-US" : "en-US")}
                </p>
              )}
              {admin && !job.dealerMeasurementsAcceptedById && (
                <p className="mt-1 text-xs">{t("Applied from the dealer's No installation deposit setting.", "Se aplicó la opción «Sin depósito de instalación» del distribuidor.")}</p>
              )}
            </div>
          )}

          {privileged && showRemeasurementNotReady && (
            <Card className="border-amber-200 bg-amber-50">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5" /> {t("Remeasurement is not ready", "Verificación de medidas pendiente")}
                </CardTitle>
                <CardDescription>
                  {t("Record measurements only after the deposit is paid and the customer accepts the remeasurement date.", "Registra las medidas después de que se pague el depósito y el cliente acepte la fecha de la visita.")}
                </CardDescription>
              </CardHeader>
            </Card>
          )}

          {privileged && canRecordMeasurements && (
            <Card id="material-revision">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle>{job.dealerMeasurementsAcceptedAt ? t("Accepted measurements", "Medidas aceptadas") : t("Field Measurements", "Medidas en obra")}</CardTitle>
                  {canEditRemeasurementRevision && <Button disabled={busy} onClick={() =>
                    setAddedPieceEditor({ key: `new-${Date.now()}` })}>
                    <Plus className="mr-2 h-4 w-4" /> {t("Add Piece", "Agregar pieza")}
                  </Button>}
                </div>
                <CardDescription>
                  {t("Each physical unit is identified from its Estimate Piece. Only the dimensions required by that System configuration are shown. Added pieces and measurement changes stay in this same revision; submit the quote once all units have been confirmed.", "Cada unidad se identifica por su pieza en la cotización. Aquí aparecen las medidas que requiere la configuración de ese sistema. Las piezas nuevas y los cambios de medidas se incluyen en esta revisión. Envía la cotización cuando hayas confirmado todas las unidades.")}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {combinedRevisionSubmitted && <p className="text-sm text-muted-foreground">
                  {t("This revision is awaiting approval. Return it for changes before editing its material or measurements.", "Esta revisión está pendiente de aprobación. Devuélvela para hacer cambios antes de editar los materiales o las medidas.")}
                </p>}
                {job.measurements
                  .filter((measurement) => !measurement.isManual)
                  .map((measurement) => {
                    const piece =
                      measurement.pieceId == null
                        ? undefined
                        : pieceById.get(measurement.pieceId);
                    if (!piece) {
                      const addition = revisionItemByMeasurement.get(measurement.id);
                      const input = addition?.proposedPieceInput;
                      if (addition?.action !== "ADD" || !input) return null;
                      const display = addition.calculatedSnapshot?.display;
                      const dimensions = ([
                        ["Width", input.width], ["Height", input.height], ["Height Left", input.heightLeft],
                        ["Height Right", input.heightRight], ["Leg Height", input.legHeight],
                        ["Sash Height", input.sashHeight], ["Window Height", input.windowHeight],
                        ["Door Width", input.doorWidth], ["Door Height", input.doorHeight],
                        ["Left Sidelite Width", input.leftSideliteWidth], ["Right Sidelite Width", input.rightSideliteWidth],
                      ] as const).filter(([, value]) => value != null && value !== "");
                      return <div key={`${measurement.id}-${measurement.updatedAt}`} className="space-y-3 rounded-lg border p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-semibold">{input.mark || t("New piece", "Nueva pieza")} · {t("Unit", "Unidad")} {addition.sourceUnitIndex}</h3>
                          <div className="flex gap-2"><Badge variant="outline">{t("Added piece", "Pieza agregada")}</Badge><Badge variant="outline">{measurement.status === "COMPLETED" ? t("Completed", "Completada") : t("Pending", "Pendiente")}</Badge></div>
                        </div>
                        <p className="text-sm">{[display?.productName, display?.systemName, display?.configName].filter(Boolean).join(" · ")}</p>
                        <p className="text-sm">{dimensions.map(([name, value]) => `${pieceFormText(locale, name)}: ${Number(value)} ${t("in", "pulg.")}`).join(" · ")}</p>
                        {input.horizontalHeights?.length ? <p className="text-sm">{pieceFormText(locale, "Horizontal Heights")}: {input.horizontalHeights.join(" / ")} {t("in", "pulg.")}</p> : null}
                        {input.panelCount != null && <p className="text-sm">{t("Panels", "Paneles")}: {input.panelCount}</p>}
                        <p className="text-xs text-muted-foreground">{t("Pending material addition. It is not part of the original estimate until approval. Use Edit Piece to review all specifications.", "Esta pieza se incorporará a la cotización original cuando se apruebe la revisión. Selecciona «Editar pieza» para ver sus especificaciones.")}</p>
                        {canEditRemeasurementRevision && <div className="flex flex-wrap gap-2">
                          <Button variant="outline" disabled={busy} onClick={() => setAddedPieceEditor({
                            measurementId: measurement.id,
                            input: { ...input, doorDesignSnapshot: addition.calculatedSnapshot?.doorDesignSnapshot },
                            key: `added-${measurement.id}-${measurement.updatedAt}`,
                          })}>{t("Edit Piece", "Editar pieza")}</Button>
                          <Button disabled={busy || measurement.status === "COMPLETED"} onClick={() => void run(
                            () => updateInstallationMeasurement(job.id, measurement.id, { label: measurement.label, quoteId }),
                            t("Added unit measurement confirmed. Continue preparing the same revision.", "Se confirmó la medida de la unidad agregada. Puedes continuar con esta revisión."),
                            () => router.refresh(),
                          )}>{measurement.status === "COMPLETED" ? t("Measurement confirmed", "Medida confirmada") : t("Confirm measurement", "Confirmar medida")}</Button>
                          <Button variant="outline" disabled={busy} onClick={() => {
                            if (window.confirm(t("Remove this added unit from the pending revision? Original material will not change.", "¿Quieres quitar esta unidad de la revisión pendiente? El material original se conserva.")))
                              void run(() => removeInstallationAddedPiece(job.id, measurement.id), t("Pending added unit removed.", "Se quitó la unidad de la revisión pendiente."));
                          }}>{t("Remove added unit", "Quitar unidad agregada")}</Button>
                        </div>}
                      </div>;
                    }
                    const revisionItem = measurementRevision?.appliedAt || measurementRevision?.approvedAt ||
                      measurementRevision?.status === "APPROVED" || measurementRevision?.status === "SUPERSEDED"
                      ? undefined : revisionItemByMeasurement.get(measurement.id);
                    const replacing = revisionItem?.action === "REPLACE";
                    const input = replacing ? revisionItem.proposedPieceInput : null;
                    const source = replacing ? input : piece;
                    const system = systemsWithConfigs.find(candidate => candidate.id === source?.idSyst);
                    const sysConf = system?.sysconfs.find(candidate => candidate.idConfig === source?.idConf);
                    const replacementProduct = input && system?.isActive !== false && sysConf?.config?.isActive !== false
                      ? productsWithBrands.find(candidate => candidate.id === input.idProd && candidate.isActive !== false)
                      : undefined;
                    return (
                      <MeasurementEditor
                        key={`${quoteId}-${measurementRevision?.id}-${measurement.id}-${measurement.updatedAt ?? measurement.status}-${revisionItem?.action}`}
                        measurement={measurement}
                        piece={piece}
                        replacementProduct={replacementProduct}
                        defaultLabel={piece.mark.trim() || `#${(job.estimate.pieces ?? []).findIndex((item) => item.id === piece.id) + 1}`}
                        sysConf={sysConf}
                        revisionItem={revisionItem}
                        canChangePiece={canEditUnit}
                        busy={busy || combinedRevisionSubmitted || (replacing && !canEditUnit)}
                        onSave={(data) =>
                          run(
                            () => updateInstallationMeasurement(job.id, measurement.id, { ...data, quoteId }),
                            t("Measurement confirmed. Submit Quote when the visit is complete.", "Medida confirmada. Envía la cotización al terminar la visita."),
                            () => router.refresh(),
                          )
                        }
                        onReplace={(reason, note) => {
                          if (!canEditUnit || busy || (replacing && !input)) return;
                          setReplacement({
                            measurement,
                            piece,
                            quoteId,
                            input: input ? {
                              ...input, qty: 1,
                              designSnapshot: revisionItem?.calculatedSnapshot?.designSnapshot ?? input.designSnapshot,
                              doorDesignSnapshot: revisionItem?.calculatedSnapshot?.doorDesignSnapshot ?? input.doorDesignSnapshot,
                            } : undefined,
                            reason,
                            note,
                          });
                        }}
                        onRemove={(reason, note) =>
                          run(
                            () =>
                              proposeInstallationMeasurementPiece(
                                job.id,
                                measurement.id,
                                { action: "REMOVE", reason, note, quoteId },
                              ),
                            t("Removal added to the pending Estimate revision.", "Se incluyó la eliminación de la pieza en la revisión pendiente."),
                            () => router.refresh(),
                          )
                        }
                        onRestore={canRestoreUnit && revisionItem?.action === "REMOVE" ? () => run(
                          () => proposeInstallationMeasurementPiece(job.id, measurement.id, { action: "RESTORE", quoteId }),
                          t("Original piece restored in this revision. You can now adjust the measurements.", "Se restauró la pieza original en esta revisión. Ya puedes ajustar sus medidas."),
                          () => router.refresh(),
                        ) : undefined}
                      />
                    );
                  })}
                {job.measurements.some(
                  (measurement) => measurement.isManual,
                ) && (
                  <div className="rounded-md border border-dashed p-3 text-sm text-muted-foreground">
                    {t("Manual installation-only openings:", "Aberturas manuales solo para instalación:")}{" "}
                    {job.measurements
                      .filter((measurement) => measurement.isManual)
                      .map((measurement) => measurement.label)
                      .join(", ")}
                    {t(". These do not add material Pieces to the Estimate.", ". Estas aberturas se usan solo para calcular la instalación.")}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {privileged && canRecordMeasurements && (
            <Card>
              <CardHeader>
                <CardTitle>{t("Add an opening not in the estimate", "Agregar una abertura que falta en la cotización")}</CardTitle>
                <CardDescription>
                  {t("Add each physical component separately when needed, then attach existing catalog services. No duplicate manual service is created.", "Agrega cada componente por separado y asígnale los servicios del catálogo que correspondan. Así evitas duplicar servicios.")}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1 sm:col-span-2">
                    <Label>{t("Label", "Etiqueta")}</Label>
                    <Input
                      value={manualDraft.label}
                      onChange={(event) =>
                        setManualDraft((value) => ({
                          ...value,
                          label: event.target.value,
                        }))
                      }
                      placeholder={t("Existing opening / component", "Abertura o componente existente")}
                    />
                  </div>
                  {(
                    [
                      ["widthIn", "Width"],
                      ["heightIn", "Height"],
                      ["doorWidthIn", "Door Width"],
                      ["doorHeightIn", "Door Height"],
                      ["panelCount", "Panel Count"],
                      ["lengthIn", "Length"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key} className="space-y-1">
                      <Label className="text-xs">
                        {key === "lengthIn" ? t("Length", "Longitud") : pieceFormText(locale, label)}
                      </Label>
                      <Input
                        type="number"
                        min="0"
                        step={key === "panelCount" ? "1" : "0.001"}
                        value={manualDraft[key]}
                        onChange={(event) =>
                          setManualDraft((value) => ({
                            ...value,
                            [key]: event.target.value,
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
                <Textarea
                  value={manualDraft.notes}
                  onChange={(event) =>
                    setManualDraft((value) => ({
                      ...value,
                      notes: event.target.value,
                    }))
                  }
                  placeholder={t("Notes", "Notas")}
                />
                <div className="flex justify-end">
                  <Button
                    disabled={busy || !manualDraft.label.trim()}
                    onClick={() =>
                      run(async () => {
                        const result = await addInstallationMeasurement(
                          job.id,
                          toMeasurementPayload(manualDraft),
                        );
                        setManualDraft(measurementDraft());
                        return result;
                      }, t("Manual opening added.", "Se agregó la abertura manual."))
                    }
                  >
                    <Plus className="mr-2 h-4 w-4" /> {t("Add opening", "Agregar abertura")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {latestRevision && (
            <EstimateRevisionSummary revision={latestRevision} comparison={review.markupEditor?.comparison ?? job.revisionComparison}
              locale={locale} installationCanceled={installationCanceled} markupEditor={review.markupEditor} busy={busy} />
          )}

          <Card
            className={
              !workLocked && latest?.needsRecalculation ? "border-amber-300" : undefined
            }
          >
            <CardHeader>
              <CardTitle>{t("Quote", "Cotización")} {latest?.submittedAt ? `v${latest.version}` : ""}</CardTitle>
              <CardDescription>
                {installationCanceled ? canceledQuoteMessage[locale] : admin && !workLocked
                  ? t("Confirm all measurements, then submit the completed visit.", "Confirma todas las medidas y envía la cotización al terminar la visita.")
                  : t("Installation services and prices.", "Servicios y precios de instalación.")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {!workLocked && latest?.needsRecalculation && (
                <div className="flex gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {privileged
                      ? t("Changes will be recalculated when you submit. You can also recalculate now to preview the total.", "El total se recalculará cuando envíes la cotización. También puedes recalcularlo ahora para revisarlo.")
                      : t("The quote is being checked. You will be asked to review it if measurements, services, or prices change.", "Se está revisando la cotización. Te pediremos que la revises si cambian las medidas, los servicios o los precios.")}
                  </span>
                </div>
              )}
              {latest?.lines.length ? (
                <InstallationQuoteTable
                  quote={latest}
                  locale={locale}
                  showInternal={admin}
                  renderAction={canManageAdditionalServices ? (line) => {
                    const removable = line.canRemove ??
                      (line.origin !== "AUTO" && (latest.status === "DRAFT" || (latest.status === "SUPERSEDED" && !latest.submittedAt)) &&
                        (privileged || line.origin === "USER_SELECTED"));
                    return removable ? (
                      <Button
                        size="icon"
                        aria-label={t("Remove service", "Quitar servicio")}
                        variant="ghost"
                        disabled={busy}
                        onClick={() => run(
                          () => deleteInstallationLine(job.id, line.id),
                          t("Service removed.", "Se quitó el servicio."),
                        )}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    ) : null;
                  } : undefined}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  {t("No quote lines yet.", "Aún no hay servicios en la cotización.")}
                </p>
              )}

              {latest && (
                <div className="ml-auto grid max-w-sm grid-cols-2 gap-2 rounded-lg bg-slate-50 p-4 text-sm">
                  {admin && (<>
                  <span className="text-muted-foreground">{t("Base subtotal", "Subtotal base")}</span>
                  <span className="text-right">
                    {money(latest.baseSubtotal)}
                  </span>
                  <span className="text-muted-foreground">
                    {t("Profile increases", "Incrementos del perfil")} ({latest.profileNameSnapshot})
                  </span>
                  <span className="text-right">
                    {latest.profileIncrease == null ? "—" : money(latest.profileIncrease)}
                  </span>
                  <span className="text-muted-foreground">
                    {t("Adjusted subtotal", "Subtotal ajustado")}
                  </span>
                  <span className="text-right">
                    {money(latest.adjustedSubtotal)}
                  </span>
                  {appliedServiceMinimums.map((minimum) => (
                    <div
                      key={minimum.serviceId}
                      className="col-span-2 grid grid-cols-2 gap-2"
                    >
                      <span className="text-muted-foreground">
                        {t(`${minimum.serviceName} minimum`, `Mínimo de ${minimum.serviceName}`)} ({money(minimum.minimumCharge)})
                      </span>
                      <span className="text-right">
                        {money(minimum.adjustment)}
                      </span>
                    </div>
                  ))}
                  {Number(latest.minimumAdjustment) > 0 && (
                    <>
                      <span className="text-muted-foreground">
                        {latest.providerCostSnapshot ? t("Provider minimum adjustment", "Ajuste por el mínimo del proveedor") : t("Initial minimum adjustment", "Ajuste por el mínimo inicial")}
                      </span>
                      <span className="text-right">
                        {money(latest.minimumAdjustment)}
                      </span>
                    </>
                  )}
                  </>)}
                  {Number(latest.installationSurcharge ?? 0) > 0 && <><span className="text-muted-foreground">{t("Installation surcharge", "Recargo de instalación")}</span><span className="text-right">{money(latest.installationSurcharge)}</span></>}
                  <strong>Total</strong>
                  <strong className="text-right">{money(latest.total)}</strong>
                </div>
              )}
              {latest && <InstallationFinancialSummary quote={latest} processing={job.installationProcessingSummary} userRole={userRole} locale={locale} />}
            </CardContent>
          </Card>

          {showServiceChangeNotice && (
            <div className="rounded-lg border bg-muted/30 p-4 text-sm">
              {t("You can request additional services or changes to existing services during the technician's remeasurement visit.", "Puedes solicitar servicios adicionales o cambios a los servicios existentes durante la visita de verificación de medidas.")}
            </div>
          )}

          {serviceChoices.length > 0 &&
            canManageAdditionalServices && (
              <Card>
                <CardHeader>
                  <CardTitle>{t("Add additional service", "Agregar un servicio adicional")}</CardTitle>
                  <CardDescription>
                    {t("Add work outside this estimate. It is priced from the manual values below and is never linked to an estimate opening.", "Agrega trabajos adicionales a la cotización. Su precio se calcula con los valores que ingreses aquí y se registra por separado de las aberturas.")}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <Select
                    value={serviceId}
                    onValueChange={(value) => {
                      setServiceId(value);
                      setServiceDraft(emptyAdditionalServiceDraft());
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={t("Select additional service", "Selecciona un servicio adicional")} />
                    </SelectTrigger>
                    <SelectContent>
                      {serviceChoices.map((service) => (
                        <SelectItem key={service.id} value={String(service.id)}>
                          {service.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <AdditionalServiceFields
                    service={selectedService}
                    locale={locale}
                    value={serviceDraft}
                    onChange={setServiceDraft}
                  />
                  <Textarea
                    value={serviceDraft.description}
                    onChange={(event) =>
                      setServiceDraft((value) => ({
                        ...value,
                        description: event.target.value,
                      }))
                    }
                    placeholder={t("Description or field note (optional)", "Descripción o nota de la visita (opcional)")}
                  />
                  <div className="flex justify-end">
                    <Button
                      disabled={
                        busy ||
                        Boolean(
                          additionalServiceValidationError(
                            selectedService,
                            serviceDraft,
                            locale,
                          ),
                        )
                      }
                      onClick={addAdditionalService}
                    >
                      <Plus className="mr-2 h-4 w-4" /> {t("Add service", "Agregar servicio")}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

          {privileged && !workLocked &&
            ["DRAFT", "SUPERSEDED"].includes(latest?.status ?? "") &&
            (Number(job.depositAmountSnapshot) === 0 ||
              (job.estimate.order && latest.status === "DRAFT" && ["SCHEDULED", "IN_PROGRESS"].includes(job.status)) ||
              ["MEASUREMENT_SCHEDULED", "MEASUREMENT_PENDING", "QUOTE_DRAFT"].includes(job.status)) && (
              <Card>
                <CardHeader>
                  <CardTitle>{t("Submit final quote", "Enviar cotización final")}</CardTitle>
                  <CardDescription>
                    {pendingMeasurements.length > 0
                      ? t(`${pendingMeasurements.length} unit(s) still need confirmation.`, pendingMeasurements.length === 1 ? "Falta confirmar una unidad." : `Faltan ${pendingMeasurements.length} unidades por confirmar.`)
                      : t("Submit the completed visit. Unchanged measurements and prices keep the current quote; changes are sent for review.", "Envía la cotización al terminar la visita. Si las medidas y los precios siguen iguales, se mantiene la cotización actual. Los cambios se envían a revisión.")}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Textarea
                    value={quoteNotes}
                    onChange={(event) => setQuoteNotes(event.target.value)}
                    placeholder={t("Quote notes", "Notas de la cotización")}
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="outline"
                      disabled={busy || !latest?.needsRecalculation}
                      onClick={() =>
                        run(
                          () => recalculateInstallationQuote(job.id),
                          t("Quote recalculated and ready to submit.", "Cotización recalculada y lista para enviar."),
                        )
                      }
                    >
                      <RefreshCw className="mr-2 h-4 w-4" /> {t("Recalculate quote", "Recalcular cotización")}
                    </Button>
                    <Button
                      disabled={busy || pendingMeasurements.length > 0}
                      onClick={() =>
                        run(
                          () =>
                            submitInstallationQuote(
                              job.id,
                              quoteNotes || undefined,
                            ),
                          (result) => result.quotes[0]?.status === "APPROVED"
                            ? t("Remeasurement completed without changes. No new version or approval required.", "Las medidas se verificaron sin cambios. La cotización conserva su versión y su aprobación.")
                            : t("Changes submitted for review.", "Se enviaron los cambios a revisión."),
                        )
                      }
                    >
                      {t("Submit quote", "Enviar cotización")}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

          {admin && !workLocked && latest?.status === "PENDING_ADMIN_APPROVAL" && (
            <Card key={review.token} className="border-amber-200">
              <CardHeader>
                <CardTitle>{t("Admin approval", "Aprobación del administrador")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {review.notice && <p role="alert" className="text-sm text-amber-800">{review.notice}</p>}
                <Textarea
                  disabled={busy || !review.token}
                  value={review.comment}
                  onChange={(event) => review.setComment(event.target.value)}
                  placeholder={t("Approval or rejection comment", "Comentario sobre la aprobación o el rechazo")}
                />
                <div className="flex justify-end gap-2">
                  <Button
                    variant="destructive"
                    disabled={busy || !review.token}
                    onClick={() => decideQuote("REJECTED")}
                  >
                    {t("Reject", "Rechazar")}
                  </Button>
                  <Button
                    disabled={busy || !review.token}
                    onClick={() => decideQuote("APPROVED")}
                  >
                    {t("Approve", "Aprobar")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {owner && !workLocked && latest?.status === "PENDING_CUSTOMER_APPROVAL" && (
            <Card key={review.token} className="border-blue-200">
              <CardHeader>
                <CardTitle>{t("Installation approval", "Aprobación de la instalación")}</CardTitle>
                <CardDescription>
                  {t("Review the quote above and respond without leaving this installation.", "Revisa la cotización de arriba y responde aquí.")}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {review.notice && <p role="alert" className="text-sm text-amber-800">{review.notice}</p>}
                {review.markupEditor?.notice && <p role="status" className="text-sm text-blue-800">{review.markupEditor.notice}</p>}
                <Textarea
                  disabled={busy || !review.token}
                  value={review.comment}
                  onChange={(event) => review.setComment(event.target.value)}
                  placeholder={t("Optional response", "Respuesta opcional")}
                />
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="destructive"
                    disabled={busy || !review.token}
                    onClick={() => decideQuote("REJECTED")}
                  >
                    {t("Reject", "Rechazar")}
                  </Button>
                  <Button
                    disabled={busy || !review.token || review.markupEditor?.blocked}
                    onClick={() => decideQuote("APPROVED")}
                  >
                    {t("Approve", "Aprobar")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        <aside className="space-y-6">
          {(job.permit || (admin && !permitHistoryOnly)) && (
            <Card>
              <CardHeader>
                <CardTitle>{t("Permit", "Permiso")}</CardTitle>
                {admin && !permitHistoryOnly && (
                  <CardDescription>
                    {job.permit
                      ? t("The company manages the permit.", "La empresa gestiona el permiso.")
                      : t("The customer manages the permit.", "El cliente gestiona el permiso.")}
                  </CardDescription>
                )}
                {canChangePermitResponsibility && (
                  <Dialog open={permitChangeReason !== null} onOpenChange={(open) => {
                    if (!busy) setPermitChangeReason(open ? "" : null);
                  }}>
                    <DialogTrigger asChild>
                      <Button variant="outline" className="mt-2 h-auto w-full whitespace-normal" disabled={busy}>
                        {t("Change permit responsibility", "Cambiar responsable del permiso")}
                      </Button>
                    </DialogTrigger>
                    <DialogContent lang={locale} className="max-h-[90dvh] overflow-y-auto" showCloseButton={!busy} closeLabel={t("Close", "Cerrar")}>
                      <DialogHeader className="text-left">
                        <DialogTitle className="pr-6 leading-snug">
                          {job.permit
                            ? t("Assign the permit to the customer?", "¿Pasar la gestión del permiso al cliente?")
                            : t("Assign the permit to the company?", "¿Pasar la gestión del permiso a la empresa?")}
                        </DialogTitle>
                        <DialogDescription>
                          {job.permit
                            ? t("The customer will handle the permit and cover city fees. The estimate will exclude the permit management fee and City Fee.", "El cliente se encargará del permiso y de las tasas municipales. La cotización excluirá la tarifa de gestión y la tasa municipal.")
                            : t("The company will handle the permit. The current permit management fee will be added to the estimate. The City Fee will be added on approval.", "La empresa tramitará el permiso. Se agregará a la cotización la tarifa de gestión vigente y, al aprobarse el permiso, la tasa municipal.")}
                        </DialogDescription>
                      </DialogHeader>
                      <p className="text-sm">
                        {latest?.status === "APPROVED"
                          ? t("The deposit and accepted measurements stay in place.", "Se conservan el depósito y las medidas aceptadas.")
                          : t("The deposit and any recorded measurements stay in place.", "Se conservan el depósito y las medidas que ya se hayan registrado.")}{" "}
                        {t("Review the updated estimate and request a new contract signature if required.", "Revisa la cotización actualizada y solicita una nueva firma del contrato si corresponde.")}
                      </p>
                      <div className="space-y-2">
                        <Label htmlFor="permit-change-reason">{t("Reason for change (required)", "Motivo del cambio (obligatorio)")}</Label>
                        <Textarea
                          id="permit-change-reason"
                          aria-describedby="permit-change-length"
                          maxLength={PERMIT_CHANGE_REASON_LIMIT}
                          required
                          disabled={busy}
                          value={permitChangeReason ?? ""}
                          onChange={(event) => setPermitChangeReason(event.target.value)}
                        />
                        <p id="permit-change-length" className="text-right text-xs text-muted-foreground">
                          {permitChangeReason?.length ?? 0}/{PERMIT_CHANGE_REASON_LIMIT} {t("characters", "caracteres")}
                        </p>
                      </div>
                      <DialogFooter>
                        <Button variant="outline" disabled={busy} onClick={() => setPermitChangeReason(null)}>
                          {t("Cancel", "Cancelar")}
                        </Button>
                        <Button disabled={busy || !validPermitChangeReason} onClick={confirmPermitChange}>
                          {t("Confirm change", "Confirmar cambio")}
                        </Button>
                      </DialogFooter>
                    </DialogContent>
                  </Dialog>
                )}
              </CardHeader>
              {job.permit && <CardContent className="space-y-3">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span>{permitHistoryOnly
                    ? t("Last permit status", "Último estado del permiso")
                    : t("Permit status", "Estado del permiso")}</span>
                  <Badge variant="outline">
                    {permitUsesPaymentPlan && ["PAYMENT_PENDING", "PAID"].includes(job.permit.status)
                      ? t("Pending", "Pendiente")
                      : installationPermitStatusLabel(job.permit.status, locale)}
                  </Badge>
                </div>
                {!permitHistoryOnly && permitUsesPaymentPlan && privileged && (
                  <p className="text-sm text-muted-foreground">
                    {t("The permit can be submitted before or after the order is placed.", "El permiso se puede presentar antes o después de realizar la orden.")}
                  </p>
                )}
                {canEditPermit && (
                    <div className="space-y-3 rounded-lg border p-3">
                      {permitOptions.length > 0 && (
                        <div className="space-y-2">
                          <Label htmlFor="permit-next-status">{t("Update permit status", "Actualizar el estado del permiso")}</Label>
                          <Select
                            value={
                              permitStatus === job.permit.status ? "" : permitStatus
                            }
                            disabled={busy}
                            onValueChange={(value) =>
                              setPermitStatus(value as InstallationPermitStatus)
                            }
                          >
                            <SelectTrigger id="permit-next-status" aria-label={t("Permit status", "Estado del permiso")}>
                              <SelectValue placeholder={t("Select permit status", "Selecciona el estado del permiso")} />
                            </SelectTrigger>
                            <SelectContent>
                              {permitOptions.map((status) => (
                                <SelectItem key={status} value={status}>
                                  {installationPermitStatusLabel(status, locale)}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      {approvingPermit && (
                        <div className="space-y-2">
                          <Label htmlFor="permit-city-fee">{t("City Fee", "Tasa municipal")}</Label>
                          <Input
                            id="permit-city-fee"
                            type="number"
                            min="0"
                            step="0.01"
                            value={cityFee}
                            disabled={busy}
                            onChange={(event) => setCityFee(event.target.value)}
                            placeholder={t("Required for approval", "Obligatoria para aprobar el permiso")}
                          />
                        </div>
                      )}
                      <div className="space-y-2">
                        <Label htmlFor="permit-notes">{t("Permit notes", "Notas del permiso")}</Label>
                        <Textarea
                          id="permit-notes"
                          value={permitNotes}
                          disabled={busy}
                          onChange={(event) => setPermitNotes(event.target.value)}
                          placeholder={t("Permit notes", "Notas del permiso")}
                        />
                      </div>
                      <Button
                        className="w-full"
                        disabled={!canSavePermit}
                        onClick={() =>
                          run(
                            () =>
                              updateInstallationPermit(job.id, {
                                status: permitStatus,
                                cityFee: approvingPermit
                                  ? Number(cityFee)
                                  : undefined,
                                notes: permitNotes.trim(),
                              }),
                            t("Permit updated.", "Permiso actualizado."),
                          )
                        }
                      >
                        {t("Save permit", "Guardar permiso")}
                      </Button>
                    </div>
                  )}
                {(permitHistoryOnly || (privileged && permitLocked)) && (
                  <div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
                    <p>
                      {permitHistoryOnly
                        ? canceledPermitMessage[locale]
                        : t("Permit status and City Fee are locked because material checkout has started.", "El estado del permiso y la tasa municipal están bloqueados porque ya comenzó el pago de los materiales.")}
                    </p>
                    {privileged && job.permit.notes && (
                      <p className="mt-2 whitespace-pre-wrap text-foreground">
                        {job.permit.notes}
                      </p>
                    )}
                  </div>
                )}
                <div className="space-y-3 border-t pt-3">
                  <div className="flex justify-between gap-3 text-sm">
                    <span>{t("Permit Fee", "Tarifa del permiso")}</span>
                    <strong>{money(permitAmounts?.permitFee ?? job.permit.permitFeeSnapshot)}</strong>
                  </div>
                  {!permitHistoryOnly && permitUsesPaymentPlan && (
                    <p className="text-xs text-muted-foreground">
                      {t("Included in the project payment schedule.", "Incluida en el plan de pagos del proyecto.")}
                    </p>
                  )}
                  <div className="flex justify-between gap-3 text-sm">
                    <span>{t("City Fee", "Tasa municipal")}</span>
                    <strong>{job.permit.cityFee != null
                      ? money(permitAmounts?.cityFee ?? job.permit.cityFee)
                      : permitHistoryOnly ? t("Not recorded", "Sin registrar") : t("Pending", "Pendiente")}</strong>
                  </div>
                  {!permitHistoryOnly && job.permit.cityFee == null && (
                    <p className="text-xs text-muted-foreground">
                      {t("The amount is entered when the permit is approved.", "El importe se indica al aprobar el permiso.")}
                    </p>
                  )}
                </div>
              </CardContent>}
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>{t("Appointments", "Citas")}</CardTitle>
              <CardDescription>
                {t("Remeasurement and installation schedules are tracked independently.", "La nueva medición y la instalación se programan por separado.")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {job.appointments.map((appointment) => (
                <div
                  key={appointment.id}
                  className="rounded-lg border p-3 text-sm"
                >
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <Badge variant="secondary">
                      {installationAppointmentTypeLabel(appointment.type, locale)}
                    </Badge>
                    <Badge variant="outline">{installationAppointmentStatusLabel(appointment.status, locale)}</Badge>
                  </div>
                  <strong>
                    {new Date(appointment.startsAt).toLocaleString(locale === "es" ? "es-US" : "en-US")}
                  </strong>
                  {appointment.note && (
                    <p className="mt-2 text-muted-foreground">
                      {appointment.note}
                    </p>
                  )}
                  {appointment.responseNote && (
                    <p className="mt-1 text-muted-foreground">
                      {t("Response:", "Respuesta:")} {appointment.responseNote}
                    </p>
                  )}

                  {owner && appointment.type === appointmentType && appointment.status === "PROPOSED" && (
                    <div className="mt-3 space-y-2 border-t pt-3">
                      <Textarea
                        value={appointmentResponseNotes[appointment.id] ?? ""}
                        onChange={(event) =>
                          setAppointmentResponseNotes((current) => ({
                            ...current,
                            [appointment.id]: event.target.value,
                          }))
                        }
                        placeholder={t("Optional response", "Respuesta opcional")}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          className="border-red-200 bg-red-50 text-red-700 hover:border-red-300 hover:bg-red-100 hover:text-red-800 focus-visible:border-red-400 focus-visible:ring-red-200"
                          disabled={busy}
                          onClick={() =>
                            void respondToAppointment(
                              appointment.id,
                              "REQUEST_RESCHEDULE",
                            )
                          }
                        >
                          {t("Request reschedule", "Solicitar otra fecha")}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          className="border-emerald-200 bg-emerald-50 text-emerald-700 hover:border-emerald-300 hover:bg-emerald-100 hover:text-emerald-800 focus-visible:border-emerald-400 focus-visible:ring-emerald-200"
                          disabled={busy}
                          onClick={() =>
                            void respondToAppointment(appointment.id, "ACCEPT")
                          }
                        >
                          {t("Accept schedule", "Aceptar la fecha")}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
              {privileged &&
                appointmentType &&
                blockingAppointment && !replacingAppointment && (
                  <div className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
                    <p className="font-medium text-foreground">
                      {blockingAppointment.status === "PROPOSED"
                        ? t("A date is already awaiting the project owner response.", "Hay una fecha propuesta pendiente de respuesta del titular del proyecto.")
                        : t("The current appointment has been accepted.", "El titular aceptó la cita actual.")}
                    </p>
                    {replaceableAppointment ? (
                      <Button type="button" className="mt-3 w-full" variant="outline" disabled={busy}
                        onClick={() => setReplaceAppointmentId(replaceableAppointment.id)}>
                        <CalendarDays className="mr-2 h-4 w-4" />
                        {t("Propose another date", "Proponer otra fecha")}
                      </Button>
                    ) : (
                      <p className="mt-1">
                        {t("A new date can only be proposed after the project owner requests rescheduling.", "Podrás proponer otra fecha cuando el titular solicite cambiar la cita.")}
                      </p>
                    )}
                  </div>
                )}
              {privileged &&
                appointmentType && (!blockingAppointment || replacingAppointment) &&
                (appointmentType !== "INSTALLATION" ||
                  job.installationPaymentReadiness?.schedule) && (
                <>
                  {replacingAppointment && (
                    <p className="rounded-md border bg-muted/40 p-3 text-sm">
                      {t("Sending this proposal will replace the pending date. The project owner must confirm the new date.",
                        "Al enviar esta propuesta, la fecha pendiente quedará sustituida. El titular del proyecto deberá confirmar la nueva fecha.")}
                    </p>
                  )}
                  <Label htmlFor="installation-appointment-start">
                    {t(
                      `${rescheduleRequested || replacingAppointment ? "New proposed" : "Proposed"} ${appointmentType === "REMEASUREMENT" ? "remeasurement" : "installation"} start`,
                      `${rescheduleRequested || replacingAppointment ? "Nueva fecha y hora" : "Fecha y hora"} de inicio para la ${appointmentType === "REMEASUREMENT" ? "nueva medición" : "instalación"}`,
                    )}
                  </Label>
                  <Input
                    id="installation-appointment-start"
                    type="datetime-local"
                    value={startsAt}
                    onChange={(event) => setStartsAt(event.target.value)}
                  />
                  <Label htmlFor="installation-appointment-end">{t("Optional end", "Fecha y hora de fin (opcional)")}</Label>
                  <Input
                    id="installation-appointment-end"
                    type="datetime-local"
                    value={endsAt}
                    onChange={(event) => setEndsAt(event.target.value)}
                  />
                  <Textarea
                    value={appointmentNote}
                    onChange={(event) => setAppointmentNote(event.target.value)}
                    placeholder={t("Appointment note", "Nota de la cita")}
                  />
                  <Button
                    type="button"
                    className="w-full"
                    disabled={busy || !startsAt}
                    onClick={submitAppointment}
                  >
                    <CalendarDays className="mr-2 h-4 w-4" />
                    {replacingAppointment ? t("Send new proposal", "Enviar nueva propuesta") : t(
                      `Propose ${rescheduleRequested ? "new " : ""}${appointmentType === "REMEASUREMENT" ? "remeasurement" : "installation"} date`,
                      `Proponer ${rescheduleRequested ? "otra fecha" : "fecha"} para la ${appointmentType === "REMEASUREMENT" ? "nueva medición" : "instalación"}`,
                    )}
                  </Button>
                  {replacingAppointment && (
                    <Button type="button" className="w-full" variant="outline" disabled={busy}
                      onClick={resetAppointmentDraft}>
                      {t("Keep pending date", "Mantener fecha pendiente")}
                    </Button>
                  )}
                </>
              )}
              {canAdvanceInstallation &&
                job.status === "SCHEDULED" &&
                orderReadyToStartInstallation && (
                  <div className="space-y-2">
                  {job.permit && job.permit.status !== "APPROVED" && <p id="installation-permit-blocked" className="text-sm text-amber-800">{t("The company-managed permit must be approved before installation can start.", "El permiso que tramita la empresa debe estar aprobado para iniciar la instalación.")}</p>}
                  <Button
                    className="w-full"
                    aria-describedby={job.permit && job.permit.status !== "APPROVED" ? "installation-permit-blocked" : undefined}
                    disabled={busy || Boolean(job.permit && job.permit.status !== "APPROVED")}
                    onClick={() =>
                      run(
                        () => startInstallation(job.id),
                        t("Installation started.", "Instalación iniciada."),
                      )
                    }
                  >
                    {t("Start installation", "Iniciar instalación")}
                  </Button>
                  </div>
                )}
              {canAdvanceInstallation && job.status === "IN_PROGRESS" && (
                <Button
                  className="w-full"
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => completeInstallation(job.id),
                      t("Installation marked Installed.", "Instalación marcada como completada."),
                    )
                  }
                >
                  {t("Mark Installed", "Marcar como instalada")}
                </Button>
              )}
            </CardContent>
          </Card>

          {cancellationBlock && (
            <p role="status" className="rounded-lg border bg-muted/40 p-4 text-sm text-muted-foreground">
              {installationCancellationMessage(locale, cancellationBlock)}
            </p>
          )}
          {canCancelPaidInstallation && cancellationStale && (
            <Button variant="outline" onClick={() => router.refresh()}>
              {t("Refresh installation", "Actualizar instalación")}
            </Button>
          )}
          {canCancelPaidInstallation && !cancellationStale && (
            <Card className="border-red-200">
              <CardHeader>
                <CardTitle>{t("Cancel installation", "Cancelar instalación")}</CardTitle>
                <CardDescription>{cancellationNotice}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Textarea
                  value={cancellationReason}
                  onChange={(event) =>
                    setCancellationReason(event.target.value)
                  }
                  placeholder={t("Cancellation reason", "Motivo de la cancelación")}
                />
                <Button
                  variant="destructive"
                  className="w-full"
                  disabled={busy}
                  onClick={() => setCancelDialogOpen(true)}
                >
                  {t("Cancel installation", "Cancelar instalación")}
                </Button>
              </CardContent>
            </Card>
          )}

          {quoteHistory.length > 1 && (
            <Card>
              <CardHeader>
                <CardTitle>{t("Version history", "Historial de versiones")}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {quoteHistory.map((quote) => (
                  <div
                    key={quote.id}
                    className="flex items-center justify-between rounded-md border p-3 text-sm"
                  >
                    <span>{t("Version", "Versión")} {quote.version}</span>
                    <span>{money(quote.total)}</span>
                    <Badge variant="outline">
                      {installationCanceled && !quote.approvedAt &&
                        (quote.status.startsWith("PENDING_") || (quote.id === latest?.id && quote.status === "SUPERSEDED"))
                        ? t("Closed", "Cerrada")
                        : installationQuoteStatusLabel(quote.status, locale)}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </aside>
      </div>

      {admin && <PaymentScheduleView schedule={job.paymentSchedule} locale={locale} />}

      {canCancelPaidInstallation && !cancellationStale && (
        <DeleteConfirmationDialog
          isOpen={cancelDialogOpen}
          onClose={() => setCancelDialogOpen(false)}
          onConfirm={cancelPaidInstallation}
          lang={locale}
          title={t("Cancel this installation?", "¿Cancelar esta instalación?")}
          description={cancellationNotice}
          cancelText={t("Cancel", "Volver")}
          confirmText={t("Cancel installation", "Cancelar instalación")}
        />
      )}

      {canEditRemeasurementRevision && addedPieceEditor && (
        <PieceModal
          open
          onOpenChange={(open) => { if (!open && !busy) setAddedPieceEditor(null); }}
          locale={locale}
          title={addedPieceEditor.measurementId ? t("Edit added Piece", "Editar pieza agregada") : t("Add Piece to this revision", "Agregar pieza a esta revisión")}
          pieceKey={addedPieceEditor.key}
          initialData={revisionPieceForm(addedPieceEditor.input,
            job.estimate.user.role.name === "dealer" ? Number(job.estimate.pieces?.[0]?.dealerMarkup ?? 0) * 100 : 0)}
          index={0}
          startUnlocked
          lockQuantity={Boolean(addedPieceEditor.measurementId)}
          estimateId={job.estimateId}
          onCalculate={calculateAddedPiece}
          onSave={async (piece) => {
            setBusy(true);
            try {
              const updated = await saveInstallationAddedPiece(job.id, {
                measurementId: addedPieceEditor.measurementId, quoteId: latest?.id,
                piece: revisionPieceInput(piece, productsWithBrands),
              });
              setJob(updated);
              setAddedPieceEditor(null);
              toast.success(t("Piece saved in the same remeasurement revision. Confirm all units before submitting the quote.", "Pieza guardada en la revisión de la nueva medición. Confirma todas las unidades antes de enviar la cotización."));
            } catch (error) {
              toast.error(installationActionError(locale, error));
              if (isCanceledQuoteError(error)) refreshCanceledJob();
              else if (installationStageConflict(error)) refreshStage();
            } finally { setBusy(false); }
          }}
          onCancel={() => { if (!busy) setAddedPieceEditor(null); }}
          productsWithBrands={productsWithBrands} systemsWithConfigs={systemsWithConfigs}
          frameColors={frameColors} crystals={crystals} tints={tints} coatings={coatings}
          privacies={privacies} muntinPatterns={muntinPatterns} muntinTypes={muntinTypes}
          canUseCustomerPricing={job.estimate.user.role.name === "dealer"}
        />
      )}

      {canEditUnit && replacement && replacement.quoteId === quoteId && (
        <PieceModal
          open
          onOpenChange={(open) => {
            if (!open) setReplacement(null);
          }}
          locale={locale}
          title={`${t("Replace", "Reemplazar")} ${replacement.piece.mark} · ${t("Unit", "Unidad")} ${replacement.measurement.unitIndex}`}
          pieceKey={`${replacement.measurement.id}-${replacement.piece.id}`}
          initialData={replacement.input ? revisionPieceForm(replacement.input) : {
            ...pieceToForm(replacement.piece),
            mark:
              replacement.piece.qty > 1
                ? `${replacement.piece.mark}-${replacement.measurement.unitIndex}`
                : replacement.piece.mark,
            qty: 1,
          }}
          existingDesignContext={replacement.input}
          lockQuantity
          index={replacement.measurement.unitIndex - 1}
          onCalculate={calculateReplacement}
          startUnlocked
          onSave={async (piece) => {
            setBusy(true);
            try {
              const updated = await proposeInstallationMeasurementPiece(
                job.id,
                replacement.measurement.id,
                {
                  action: "REPLACE",
                  quoteId: replacement.quoteId,
                  reason: replacement.reason,
                  note: replacement.note,
                  piece: pieceForPersistence(piece, productsWithBrands),
                },
              );
              setJob(updated);
              setReplacement(null);
              toast.success(
                t("Replacement added to the pending Estimate revision.", "Se agregó el reemplazo a la revisión pendiente de la cotización."),
              );
            } catch (error) {
              toast.error(installationActionError(locale, error));
              if (isCanceledQuoteError(error)) refreshCanceledJob();
              else if (installationStageConflict(error)) refreshStage();
              else if (isApiError(error) && error.status === 409) {
                setReplacement(null);
                router.refresh();
              }
            } finally {
              setBusy(false);
            }
          }}
          onCancel={() => setReplacement(null)}
          productsWithBrands={productsWithBrands}
          systemsWithConfigs={systemsWithConfigs}
          frameColors={frameColors}
          crystals={crystals}
          tints={tints}
          coatings={coatings}
          privacies={privacies}
          muntinPatterns={muntinPatterns}
          muntinTypes={muntinTypes}
          canUseCustomerPricing={job.estimate.user.role.name === "dealer"}
        />
      )}
    </div>
  );
}
