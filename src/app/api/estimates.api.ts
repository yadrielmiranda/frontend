import { API_URL, apiFetch } from "./_base";
import type { EnergySnapshot } from "@/lib/energy-ratings";
import type {
  EstimateWithRelations,
  CreateEstimateHeaderData,
  UpdateEstimateHeaderData,
  CreatePieceData,
  EstimateCustomerChargePricingMode,
  EstimateCustomerChargeSource,
  EstimateCustomerChargeSummary,
} from "../../lib/types";

export interface CalculatedPiece extends CreatePieceData {
  id?: number;
  energyRatingId?: number | null;
  energySnapshot?: EnergySnapshot | null;
  highBottom?: boolean;
  highBottomPercent?: number | null;
  rate: number;
  price: number;
  markup: number;
  subtotal: number;
  netProfit: number;
  dealerMarkup: number;
  customerPrice: number;
  regularPrice?: number | string;
  regularCustomerPrice?: number | string;
  regularSubtotal?: string | null;
  regularCustomerSubtotal?: string | null;
  promotionSnapshot?: unknown;
  customerSubtotal: number;
  netProfitD: number;
  dpPosPsf?: number | null;
  dpNegPsf?: number | null;
}

export type ValidateReason = "NOT_RATED" | "OVERSIZE";

export interface ValidatePieceResponse {
  ok: boolean;
  reason?: ValidateReason;
  dpPos?: number;
  dpNeg?: number;
  usedRange?: { w: [number, number]; h: [number, number] };
  suggestion?: {
    maxWidthIn?: number;
    maxHeightIn?: number;
    minWidthIn?: number;
    minHeightIn?: number;
  };
  belowMinimum?: boolean;
  note?: string;
}

export interface ValidatePieceRequest {
  idSyst: number;
  idConf: number;
  idCryst: number;
  idReinforcementOption?: number | null;

  width?: number;
  height?: number;
  heightLeft?: number;
  heightRight?: number;
  legHeight?: number;
  windowHeight?: number;
  doorWidth?: number;
  doorHeight?: number;
  leftSideliteWidth?: number;
  rightSideliteWidth?: number;
  leftPanels?: number;
  rightPanels?: number;
  panelCount?: number;
  horizontalHeights?: number[];
}

export function calculatePiece(
  data: CreatePieceData,
  estimateId?: number,
  pieceId?: number,
) {
  return apiFetch<CalculatedPiece>("/api/estimates/calculate-piece", {
    method: "POST",
    body: data,
    query: { estimateId, pieceId },
  });
}

export function validatePiece(data: ValidatePieceRequest) {
  return apiFetch<ValidatePieceResponse>("/api/estimates/preview-dimension", {
    method: "POST",
    body: data,
  });
}

// crea inmediatamente el Estimate vacío
// y devuelve el Estimate persistido con su id y número.
export function initializeEstimate(data: CreateEstimateHeaderData) {
  return apiFetch<EstimateWithRelations>("/api/estimates/initialize", {
    method: "POST",
    body: data,
  });
}

export function duplicateEstimate(estimateId: number, data: { name: string; includeInstallation: boolean }) {
  return apiFetch<{ id: number; number: string }>(`/api/estimates/${estimateId}/duplicate`, {
    method: "POST", body: data, timeoutMs: 120000,
  });
}

// actualiza solamente el encabezado.
// Este endpoint no modifica las piezas guardadas.
export function updateEstimateHeader(
  estimateId: number,
  data: UpdateEstimateHeaderData,
) {
  return apiFetch<EstimateWithRelations>(
    `/api/estimates/${estimateId}/header`,
    {
      method: "PATCH",
      body: data,
    },
  );
}

// calcula y guarda una pieza nueva
// dentro de un Estimate ya persistido.
export function addEstimatePiece(estimateId: number, data: CreatePieceData) {
  return apiFetch<EstimateWithRelations>(
    `/api/estimates/${estimateId}/pieces`,
    {
      method: "POST",
      body: data,
    },
  );
}

// recalcula y reemplaza los datos
// de una pieza que ya pertenece al Estimate.
export function updateEstimatePiece(
  estimateId: number,
  pieceId: number,
  data: CreatePieceData,
) {
  return apiFetch<EstimateWithRelations>(
    `/api/estimates/${estimateId}/pieces/${pieceId}`,
    {
      method: "PATCH",
      body: data,
    },
  );
}

// actualiza solamente el Mark de una pieza persistida.
export function updateEstimatePieceMark(
  estimateId: number,
  pieceId: number,
  mark: string,
) {
  return apiFetch<EstimateWithRelations>(
    `/api/estimates/${estimateId}/pieces/${pieceId}/mark`,
    {
      method: "PATCH",
      body: { mark },
    },
  );
}

// elimina una pieza persistida
// y devuelve el Estimate con sus totales actualizados.
export function deleteEstimatePiece(estimateId: number, pieceId: number) {
  return apiFetch<EstimateWithRelations>(
    `/api/estimates/${estimateId}/pieces/${pieceId}`,
    {
      method: "DELETE",
    },
  );
}

export function applyGeneralDealerMarkup(
  estimateId: number,
  dealerMarkup: number,
) {
  return apiFetch<EstimateWithRelations>(
    `/api/estimates/${estimateId}/pieces/general-markup`,
    {
      method: "PATCH",
      body: {
        dealerMarkup,
      },
    },
  );
}

export type ApplyBulkPieceAttributeData = {
  idFC?: number;
  idTint?: number;
  idCoat?: number;
};

export function applyBulkPieceAttribute(
  estimateId: number,
  data: ApplyBulkPieceAttributeData,
) {
  return apiFetch<EstimateWithRelations>(
    `/api/estimates/${estimateId}/pieces/bulk-attribute`,
    {
      method: "PATCH",
      body: data,
    },
  );
}

export function getEstimate(id: number) {
  return apiFetch<EstimateWithRelations>(`/api/estimates/${id}`);
}

export function getEstimateOwnerReport(id: number) {
  return apiFetch<EstimateWithRelations>(`/api/estimates/${id}/owner-report`);
}

export type EstimateInternalNoteResponse = {
  internalNote: {
    text: string;
    version: number;
    updatedAt: string;
    updatedBy: { id: number | null; name: string };
  } | null;
  canEdit: boolean;
};

export function getEstimateInternalNote(estimateId: number) {
  return apiFetch<EstimateInternalNoteResponse>(`/api/estimates/${estimateId}/internal-note`);
}

export function updateEstimateInternalNote(
  estimateId: number,
  data: { text: string; expectedVersion: number },
) {
  return apiFetch<EstimateInternalNoteResponse>(`/api/estimates/${estimateId}/internal-note`, {
    method: "PATCH",
    body: data,
  });
}

export type EstimateNoteAttachment = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
};

export type EstimateNoteAttachmentsResponse = {
  attachments: EstimateNoteAttachment[];
  usedBytes: number;
  storage: { usedBytes: number; warning: boolean } | null;
};

const attachmentsPath = (estimateId: number) => `/api/estimates/${estimateId}/internal-note/attachments`;

export function getEstimateNoteAttachments(estimateId: number) {
  return apiFetch<EstimateNoteAttachmentsResponse>(attachmentsPath(estimateId));
}

export function uploadEstimateNoteAttachment(estimateId: number, file: File) {
  const body = new FormData();
  body.append("file", file);
  return apiFetch<EstimateNoteAttachmentsResponse>(attachmentsPath(estimateId), { method: "POST", body });
}

export function deleteEstimateNoteAttachment(estimateId: number, id: string) {
  return apiFetch<EstimateNoteAttachmentsResponse>(`${attachmentsPath(estimateId)}/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function estimateNoteAttachmentUrl(estimateId: number, id: string, download = false) {
  return `${API_URL}${attachmentsPath(estimateId)}/${encodeURIComponent(id)}${download ? "?download=1" : ""}`;
}

export function getEstimates() {
  return apiFetch<EstimateWithRelations[]>(`/api/estimates`);
}

export function deleteEstimate(id: number) {
  return apiFetch<void>(`/api/estimates/${id}`, {
    method: "DELETE",
  });
}

export function recalculateEstimate(id: number) {
  return apiFetch<EstimateWithRelations>(`/api/estimates/${id}/recalculate`, {
    method: "POST",
  });
}

export function cancelEstimate(id: number) {
  return apiFetch<{ id: number; status: { id: number; name: string } }>(`/api/estimates/${id}/cancel`, { method: "POST", timeoutMs: 60000 });
}

export function reactivateEstimate(id: number) {
  return apiFetch<EstimateWithRelations>(`/api/estimates/${id}/reactivate`, { method: "POST", timeoutMs: 60000 });
}

export type EstimatePublicTokenResponse = {
  token: string;
  enabled: boolean;
  pricingMode: "detailed" | "total";
};

export function getOrCreateEstimatePublicToken(
  id: number,
  pricingMode: "detailed" | "total" = "detailed",
) {
  return apiFetch<EstimatePublicTokenResponse>(
    `/api/estimates/${id}/public-token`,
    {
      method: "POST",
      body: { pricingMode },
    },
  );
}

export type EstimateShareEmailResult =
  | { sent: true }
  | { sent: false; accepted: string[]; rejected: string[]; unconfirmed: string[] };

export function emailEstimateShare(
  id: number,
  data: { to: string; cc?: string; pricingMode: "detailed" | "total"; includeContract: boolean },
) {
  return apiFetch<EstimateShareEmailResult>(`/api/estimates/${id}/share-email`, {
    method: "POST",
    body: data,
    timeoutMs: 120000,
  });
}

export type EstimateSendChannel = "email" | "sms" | "both";
export type EstimateSendResult = {
  sent: boolean;
  email?: {
    status: "sent" | "partial" | "failed" | "unknown";
    message?: string;
    accepted?: string[];
    rejected?: string[];
    unconfirmed?: string[];
  };
  sms?: { status: "sent" | "failed" | "unknown"; message?: string };
};

export function sendEstimateShare(
  id: number,
  data: {
    channel: EstimateSendChannel;
    to?: string;
    cc?: string;
    phone?: string;
    pricingMode: "detailed" | "total";
    includeContract: boolean;
  },
) {
  return apiFetch<EstimateSendResult>(`/api/estimates/${id}/share-message`, {
    method: "POST",
    body: data,
    timeoutMs: 120000,
  });
}

export function getPublicEstimate(token: string) {
  return apiFetch<EstimateWithRelations>(`/api/public/estimates/${token}`, {
    cache: "no-store",
  });
}

export function getEstimateCustomerCharges(estimateId: number) {
  return apiFetch<EstimateCustomerChargeSummary | null>(
    `/api/estimates/${estimateId}/customer-charges`,
    { cache: "no-store" },
  );
}

type SystemCustomerChargeInput = {
  source: Exclude<EstimateCustomerChargeSource, "CUSTOM">;
  sourceRefId?: number | null;
  pricingMode: EstimateCustomerChargePricingMode;
  value: number;
  usedInCustomerQuote: boolean;
};

export function previewSystemCustomerCharge(
  estimateId: number,
  data: SystemCustomerChargeInput,
) {
  return apiFetch<{ customerAmount: string | null }>(
    `/api/estimates/${estimateId}/customer-charges/system/preview`,
    { method: "POST", body: data },
  );
}

export function saveSystemCustomerCharge(
  estimateId: number,
  data: SystemCustomerChargeInput,
) {
  return apiFetch<EstimateCustomerChargeSummary>(
    `/api/estimates/${estimateId}/customer-charges/system`,
    { method: "PUT", body: data },
  );
}

export function createDealerCustomerCharge(
  estimateId: number,
  data: { description: string; amount: number },
) {
  return apiFetch<EstimateCustomerChargeSummary>(
    `/api/estimates/${estimateId}/customer-charges`,
    { method: "POST", body: data },
  );
}

export function updateDealerCustomerCharge(
  estimateId: number,
  chargeId: number,
  data: { description?: string; amount?: number },
) {
  return apiFetch<EstimateCustomerChargeSummary>(
    `/api/estimates/${estimateId}/customer-charges/${chargeId}`,
    { method: "PATCH", body: data },
  );
}

export function deleteEstimateCustomerCharge(
  estimateId: number,
  chargeId: number,
) {
  return apiFetch<EstimateCustomerChargeSummary>(
    `/api/estimates/${estimateId}/customer-charges/${chargeId}`,
    { method: "DELETE" },
  );
}

export function getEstimateDiscount(id: number, customerTaxPercent?: number) {
  return apiFetch<Pick<EstimateWithRelations, "installationJob" | "installationSummary" | "installationAllowsMaterialEdit"> & {
    editorAmounts?: EstimateWithRelations['editorAmounts'];
    materialPricing?: import('@/lib/material-pricing').MaterialPricingColumn[];
    networkProfitBreakdown?: import('@/lib/network-profit-breakdown').NetworkProfitBreakdown | null;
    dealerCompanyMaterialProfit?: import('@/lib/network-profit-breakdown').DealerCompanyMaterialProfit;
    dealerNetwork?: import('@/lib/types').EstimateDealerNetwork | null;
    config: import('@/lib/estimate-discount').EstimateDiscountConfig | null;
    summary: import('@/lib/estimate-discount').EstimateDiscountSummary | null;
    dealerEarnings: import('@/lib/dealer-earnings').DealerEarningsSummary | null;
    subdealerEarnings?: import('@/lib/dealer-earnings').DealerEarningsSummary | null;
    paymentSchedule: import('@/lib/payment-plan').PaymentSchedule | null;
  }>(`/api/estimates/${id}/discount`, { cache: 'no-store', query: { customerTaxPercent } });
}
export function updateEstimateDiscount(id: number, body: import('@/lib/estimate-discount').EstimateDiscountUpdate | { scope?: import('@/lib/estimate-discount').EstimateDiscountScope; type?: 'PERCENTAGE' | 'AMOUNT'; value: number }) {
  return apiFetch<EstimateWithRelations>(`/api/estimates/${id}/discount`, { method: 'PATCH', body });
}
