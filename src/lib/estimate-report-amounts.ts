import type { EditorAmounts, ServiceEarnings } from "./estimate-editor-amounts";

export type ReportMaterial = EditorAmounts["internal"] & {
  manualNetDiscount: number;
  afterDiscount: number;
};

// Each response contains only those fields the viewer is allowed to see.
// Public total-only links use publicProjectTotal instead of this breakdown.
export type EstimateReportAmounts = {
  internal?: ReportMaterial;
  customer?: ReportMaterial;
  installationBase?: number;
  installationAfterDiscount?: number;
  serviceDiscount: number;
  otherServiceDiscount: number;
  internalCharges?: number;
  customerServiceCharges?: number;
  internalProjectTotal?: number;
  customerProjectTotal?: number;
  ownerProjectTotal?: number | null;
  profit?: EditorAmounts["profit"];
  serviceEarnings?: ServiceEarnings;
  company?: { factoryRate: number; materialSaleSubtotal: number; estimatedCompanyProfit: number };
};
