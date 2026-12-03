export type MaterialPricingColumn = {
  level: "DEALER" | "SUBDEALER" | "DISTRIBUTOR" | "CUSTOMER";
  name: string | null;
  isYourCost: boolean;
  subtotal: string | null;
  taxRate: string | null;
  taxAmount: string | null;
  total: string | null;
  beforePromotion?: string;
  promotionDiscount?: string;
  beforeDiscount?: string;
  discount?: string;
};
