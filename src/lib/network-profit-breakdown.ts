import type { MaterialProfitProvisionalReason } from "./dealer-earnings";

export type ProfitAmount = {
  amount: string | null;
  status: "CALCULATED" | "PENDING_REAL_COST" | "PENDING_COST" | "PENDING_REVIEW";
};

export type DealerCompanyMaterialProfit = {
  material: ProfitAmount;
  materialProvisionalReason?: MaterialProfitProvisionalReason | null;
};

// Amounts and participant order come from the server's saved pricing hierarchy.
export type NetworkProfitBreakdown = {
  version: 1;
  members: Array<{
    userId: number;
    username: string;
    level: "DEALER" | "SUBDEALER" | "DISTRIBUTOR";
    mode: "INTERNAL" | "EXTERNAL";
    material: ProfitAmount;
    materialProvisionalReason?: MaterialProfitProvisionalReason;
    services: ProfitAmount;
    total: ProfitAmount;
  }>;
  company: {
    material?: ProfitAmount;
    total?: ProfitAmount;
    materialProvisionalReason?: MaterialProfitProvisionalReason | null;
    materialExpected: ProfitAmount;
    expectedMaterialProvisionalReason?: MaterialProfitProvisionalReason;
    materialReal: ProfitAmount;
    installation: ProfitAmount;
    expectedTotal: ProfitAmount;
  };
};
