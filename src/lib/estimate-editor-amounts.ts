import type { MaterialPricingColumn } from "./material-pricing";

export type ServiceEarnings = {
  dealer?: number | null;
  dealerTotal?: number | null;
  subdealer?: number | null;
  subdealerTotal?: number | null;
};

type Material = {
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  discount: number;
  beforePromotion: number;
};

export type EditorAmounts = {
  proposed: boolean;
  proposedColumns?: MaterialPricingColumn[];
  internal: Material;
  internalProjectTotal: number | null;
  customer?: Material;
  customerProjectTotal?: number | null;
  deliveryTotal: number;
  extras: Array<{ serviceId: number; name: string; amount: string }>;
  installationBase: number;
  installationTotal: number;
  permitFee: number;
  cityFee: number | null;
  retainedDeposit: number;
  serviceDiscount?: number;
  systemServices?: number;
  customerServices?: number;
  profit?: { material: number; services: number; total: number };
  serviceEarnings?: ServiceEarnings;
};
