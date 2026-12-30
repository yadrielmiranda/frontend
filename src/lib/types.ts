import type { DoorDesignKind, DoorDesignOption, DoorDesignSnapshot } from "./door-designs";

// --- Tipos de Entidades Base ---

export interface Role {
  id: number;
  name: string;
  markup: string | number;
  paymentPlanId?: number | null;
  paymentPlan?: import("./payment-plan").PaymentPlan | null;
  installationPriceProfileId?: number | null;
  installationPriceProfile?: InstallationPriceProfile | null;
}

export type DealerMode = "EXTERNAL" | "INTERNAL";

export type DealerLevel = 'DEALER' | 'SUBDEALER' | 'DISTRIBUTOR';
export type EstimateDealerNetwork = {
  participantProfits?: import("./network-profit-breakdown").NetworkProfitBreakdown["members"];
  level: DealerLevel; parentDealerId: number; rootDealerId: number;
  rootMode: DealerMode; billingAccountId: number; billingAccountName: string;
  payerType: 'ACCOUNT_OWNER' | 'CUSTOMER'; canPay: boolean; canAssist: boolean;
  canRecordManualPayment: boolean; viewerIsOwner: boolean; materialProfit: string | null;
};

export interface User {
  parentDealerId?: number | null;
  parentDealer?: { parentDealerId: number | null; dealerMode: DealerMode | null } | null;
  dealerLevel?: DealerLevel;
  networkSuspended?: boolean;
  networkAccessBlocked?: boolean;
  networkSalesBlocked?: boolean;
  id: number;
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  contactEmail?: string | null;
  phone: string;

  street: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  postalCode: string;

  markupOverride?: number | null;
  isTaxExempt: boolean;
  dealerMode?: DealerMode | null;
  dealerEarningsPlanId?: number | null;
  dealerEarningsPlan?: import("./dealer-earnings").DealerEarningsPlan | null;
  noInstallationDeposit?: boolean;

  isActive: boolean;
  deletedAt?: string | null;

  idRole: number;
  role: Role;
  paymentPlanId?: number | null;
  paymentPlan?: import("./payment-plan").PaymentPlan | null;
  installationPriceProfileId?: number | null;
  installationPriceProfile?: InstallationPriceProfile | null;
}

export interface Brand {
  id: number;
  name: string;
  isActive: boolean;
  highBottomPercent?: number | null;
}

export interface Product {
  id: number;
  name: string;
  sortOrder: number;
  isActive: boolean;
  kind: ProductKind;
  pricingMode: PricingMode;
  diagramFamily: DiagramFamily;
  allowMuntin?: boolean;
}

export type ProductKind = "GLAZED_UNIT" | "LINEAR_MATERIAL";

export type PricingMode = "AREA_PERIMETER" | "LINEAR_INCH";

export type DiagramFamily =
  | "GENERIC"
  | "BIFOLD"
  | "CASEMENT"
  | "FIXED_SHAPE"
  | "FRENCH_DOOR"
  | "GARAGE_DOOR"
  | "HORIZONTAL_SLIDER"
  | "LINEAR_MATERIAL"
  | "PIVOT_DOOR"
  | "SINGLE_HUNG"
  | "SLIDING_DOOR"
  | "WINDOW_WALL";

export interface ConfigCategory {
  id: number;
  name: string;
  sortOrder: number;
  isActive: boolean;
  idProduct: number;
  createdAt?: string;
  updatedAt?: string;

  product?: Product;
  _count?: {
    configs: number;
  };
}

export interface BrandProduct {
  idBrand: number;
  idProduct: number;
  isDefault: boolean;
  brand: Brand;
  product: Product;
}

export interface System {
  allowDesign?: boolean;
  doorDesigns?: DoorDesignOption[];
  garageMaxSectionHeightIn?: number | string;
  defaultDesignId?: number | null;
  defaultDesignColorId?: number | null;
  designOptions?: import("./garage-designs").SystemDesignOption[];
  id: number;
  name: string;
  sortOrder: number;
  idProduct: number;
  idBrand: number;
  brandProduct: BrandProduct;
  isActive: boolean;
  isDefault: boolean;
  allowHighBottom: boolean;

  defaultConfigId?: number | null;
  defaultCrystalId?: number | null;
  systemCrystals?: {
    idCrystal: number;
    sortOrder?: number;
    crystal: Crystal;
  }[];

  systemFrameColors?: {
    idFrameColor: number;
    sortOrder?: number;
    isDefault?: boolean;
    frameColor: FrameColor;
  }[];
}

export interface ConfigMuntinLayoutItem {
  panelIndex: number;
  panelLabel: string;
  panelCode?: string;
}

export type JsonPrimitive = string | number | boolean | null;

export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };

export interface DiagramSpec {
  family: DiagramFamily;
  [key: string]: JsonValue;
}

export type DimensionMode =
  | "STANDARD"
  | "ECO_WINDOWS_DOOR"
  | "ECO_NOVO_DOOR"
  | "WINDOW_WALL";

export type BillableHeightMode = "ACTUAL_HEIGHT" | "WIDTH_PERCENTAGE" | "FIXED";

export type DimensionRuleType = "MAIN" | "DOOR" | "SIDELITE";

export interface Config {
  id: number;
  conf: string;
  idProduct: number;
  isActive: boolean;

  categoryId?: number | null;
  category?: ConfigCategory | null;

  requiresWidth?: boolean;
  requiresHeight?: boolean;
  requiresHeightLeft?: boolean;
  requiresHeightRight?: boolean;
  requiresLegHeight?: boolean;
  requiresSashHeight?: boolean;
  requiresWindowHeight?: boolean;
  fixedPanelCount?: number | null;

  muntinLayout?: ConfigMuntinLayoutItem[] | null;

  diagramSpec?: DiagramSpec | null;
  diagramSpecVersion: number;

  prod?: Product;
}

export type PricingComponentType = "DOOR" | "SIDELITE";

export interface PricingSourceConfig {
  id: number;
  conf: string;
  categoryId?: number | null;
  isActive: boolean;
  category?: ConfigCategory | null;
}

export interface SysConfPricingComponent {
  componentType: PricingComponentType;
  sourceConfigId: number;
  quantity?: number | null;
  sourceConfig?: PricingSourceConfig;
}

export interface FrameColor {
  id: number;
  color: string;
  hexCode: string;
  isActive: boolean;
  isGlobal: boolean;
  globalSortOrder: number;
}

export interface Crystal {
  id: number;
  glass: string;
  isActive: boolean;
}

export interface BrandGlassOptionAssociation {
  idBrand: number;
  sortOrder: number;
  surchargeEnabled: boolean;
  isDefault: boolean;
}

export interface Tint {
  id: number;
  color: string;
  hexCode: string;
  isActive: boolean;
  isGlobal: boolean;
  globalSortOrder: number;
  brandTints?: BrandGlassOptionAssociation[];
}

export interface Coating {
  id: number;
  name: string;
  isActive: boolean;
  isGlobal: boolean;
  globalSortOrder: number;
  brandCoatings?: BrandGlassOptionAssociation[];
}

export interface Privacy {
  id: number;
  name: string;
  isActive: boolean;
  brandPrivacies?: BrandGlassOptionAssociation[];
}

export type MuntinInputMode = "NONE" | "GRID" | "PRESET";

export interface MuntinPattern {
  id: number;
  name: string;
  requiresLites: boolean;
  inputMode?: MuntinInputMode;
  requiresType?: boolean;
  isActive: boolean;
  isDefault: boolean;
}

export interface MuntinType {
  id: number;
  name: string;
  isActive: boolean;
  isDefault: boolean;
}

export interface PieceMuntinPanel {
  panelIndex: number;
  panelLabel: string;
  panelCode?: string;
  horizontalLites: number;
  verticalLites: number;
}

export interface CreatePieceMuntinPanelData {
  panelIndex: number;
  panelLabel: string;
  panelCode?: string;
  horizontalLites: number;
  verticalLites: number;
}

export interface CreatePieceMuntinData {
  idPattern: number;
  idType?: number | null;
  panels: CreatePieceMuntinPanelData[];
}

export type PieceMuntin = CreatePieceMuntinData;

export interface Piece {
  idDoorDesign?: number | null;
  doorDesignSnapshot?: DoorDesignSnapshot | null;
  idDesign?: number | null;
  idDesignColor?: number | null;
  frameColorBeforeDesignId?: number | null;
  designSnapshot?: import("./garage-designs").GarageDesignSnapshot | null;
  energyRatingId?: number | null;
  energySnapshot?: import("./energy-ratings").EnergySnapshot | null;
  regularPrice?: string | number;
  regularCustomerPrice?: string | number;
  regularSubtotal?: string | null;
  regularCustomerSubtotal?: string | null;
  promotionSnapshot?: unknown;
  id: number;
  idEst: number;
  mark: string;
  idProd: number;
  idBrand: number;
  idSyst: number;
  idConf: number;
  idFC: number;

  width: string | null;
  height: string | null;
  heightLeft?: string | null;
  heightRight?: string | null;
  legHeight?: string | null;
  sashHeight?: string | null;
  windowHeight?: string | null;

  doorWidth?: string | null;
  doorHeight?: string | null;
  leftSideliteWidth?: string | null;
  rightSideliteWidth?: string | null;
  leftPanels?: number | null;
  rightPanels?: number | null;
  panelCount?: number | null;
  horizontalHeights?: number[] | null;

  idCryst?: number | null;
  idTint?: number | null;
  idCoat?: number | null;
  idPrivacy?: number | null;
  screen: boolean;
  highBottom: boolean;
  highBottomPercent?: number | null;
  idActiveOption?: number | null;
  idPreparationOption?: number | null;
  idSillOption?: number | null;
  idReinforcementOption?: number | null;
  qty: number;

  rate: number;
  price: number;
  markup: number;
  subtotal: number;
  netProfit: number;
  dealerMarkup: number;
  customerPrice: number;
  customerSubtotal: number;
  netProfitD: number;
  dpPosPsf?: number | null;
  dpNegPsf?: number | null;
}

export interface EstimateStatus {
  id: number;
  name: string;
}

export type PaymentType =
  | "INSTALLMENT"
  | "MATERIAL"
  | "INSTALLATION_DEPOSIT"
  | "PERMIT"
  | "INSTALLATION"
  | "DELIVERY"
  | "EXTRA";
export type PaymentStatus =
  | "PENDING"
  | "PAID"
  | "FAILED"
  | "CANCELED"
  | "EXPIRED"
  | "REFUNDED";
export type PaymentMethod =
  | "BANK"
  | "CARD"
  | "CHECK"
  | "ZELLE"
  | "CASH"
  | "ACH"
  | "WIRE"
  | "OTHER";
export type PaymentPayerType = "ACCOUNT_OWNER" | "CUSTOMER";

export interface EstimatePayment {
  hasReviewedBalance?: boolean;
  netPaidBaseAmount?: string | number | null;
  originalBaseAmount?: string | number | null;
  refundedAmount?: string | number;
  refundCreditAmount?: string | number;
  refundReviewPending?: boolean;
  paymentMethodLabel?: string | null;
  stripeMethodType?: string | null;
  id: number;
  type: PaymentType;
  sequence: number;
  status: PaymentStatus;
  baseAmount: string | number;
  surchargePercent: string | number;
  surchargeAmount: string | number;
  amount: string | number;
  stripeSessionId: string | null;
  stripePaymentIntentId?: string | null;
  receipts?: Array<{ id: number }>;
  paymentMethod: PaymentMethod;
  payerType: PaymentPayerType;
  payerName?: string | null;
  payerEmail?: string | null;
  payerPhone?: string | null;
  paidAt?: string | null;
  manualReference?: string | null;
  manualNote?: string | null;
  recordedById?: number | null;
  deliveryId?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface Estimate {
  listAmounts?: { material: string; tax: string; services: string | null; netProfit?: string; netProfitD?: string | null };
  materialPricing?: import("./material-pricing").MaterialPricingColumn[];
  dealerCompanyMaterialProfit?: import("./network-profit-breakdown").DealerCompanyMaterialProfit;
  earningsReview?: import("./dealer-earnings").EarningsReview;
  networkProfitBreakdown?: import("./network-profit-breakdown").NetworkProfitBreakdown | null;
  referralCosts?: import("./dealer-earnings").ReferralCostsSummary | null;
  networkPaymentBlocked?: boolean;
  materialPaymentLocked?: boolean;
  lifecycleAction?: "cancel" | "reactivate" | null;
  dealerNetwork?: EstimateDealerNetwork | null;
  networkBillingPriceT?: string | number | null;
  subdealerEarnings?: import("./dealer-earnings").DealerEarningsSummary | null;
  dealerEarnings?: import("./dealer-earnings").DealerEarningsSummary | null;
  materialProfits?: import("./dealer-earnings").MaterialProfitsSummary | null;
  paymentPlanSnapshot?: unknown;
  paymentSchedule?: import("./payment-plan").PaymentSchedule | null;
  manualDiscount?: import("./estimate-discount").EstimateDiscountConfig | null;
  manualDiscountSummary?: import("./estimate-discount").EstimateDiscountSummary | null;
  customerPromotionsVisible?: boolean;
  termsPreservedAfterPayment?: boolean;
  standardExpiresAt?: string | null;
  promotionExpiresAt?: string | null;
  promotionLockedAt?: string | null;
  originalPriceT?: string | number;
  originalCustomerPriceT?: string | number;
  discountAmount?: string | number;
  customerDiscountAmount?: string | number;

  id: number;
  number: string;
  name: string;
  date: string;
  expiresAt?: string | null;
  firstPaymentExpiresAt?: string | null;
  customerFirstName?: string | null;
  customerLastName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  customerStreet?: string | null;
  customerAddressLine2?: string | null;
  customerCity?: string | null;
  customerState?: string | null;
  customerPostalCode?: string | null;
  units: number;
  dealerModeSnapshot?: DealerMode | null;
  ownerMarkupSnapshot?: string | number;
  rateT: number;
  priceT: number;
  netProfit: number;
  taxRate: number;
  taxAmount: number;
  totalPayable: number;
  customerPriceT: number;
  customerTaxRate: number;
  customerTaxAmount: number;
  customerTotalPayable: number;
  netProfitD: number;
  idUser: number;
  statusId: number;
  status?: EstimateStatus;
  order?: Order | null;
  payments?: EstimatePayment[];
  installationJob?: {
    id: number;
    status: InstallationJobStatus;
    canceledAt?: string | null;
    canDeleteWithEstimate?: boolean;
  } | null;
}

export type InstallationBillingUnit =
  | "UNIT"
  | "PANEL"
  | "SQFT"
  | "SQFT_RECTANGULAR"
  | "LINEAR_FOOT";

export type InstallationRuleMetric =
  | "NONE"
  | "WIDTH"
  | "HEIGHT"
  | "AREA"
  | "PANEL_COUNT"
  | "LENGTH";

export type InstallationLineOrigin = "AUTO" | "USER_SELECTED" | "FIELD_ADDED";

export type InstallationJobStatus =
  | "REQUESTED"
  | "DEPOSIT_PAYMENT_PENDING"
  | "MEASUREMENT_SCHEDULING"
  | "MEASUREMENT_SCHEDULED"
  | "MEASUREMENT_PENDING"
  | "QUOTE_DRAFT"
  | "ADMIN_APPROVAL_PENDING"
  | "CUSTOMER_APPROVAL_PENDING"
  | "APPROVED"
  | "PERMIT_PAYMENT_PENDING"
  | "PERMIT_PROCESSING"
  | "MATERIAL_PAYMENT_PENDING"
  | "MATERIAL_PAID"
  | "INSTALLATION_PAYMENT_PENDING"
  | "INSTALLATION_PAID"
  | "SCHEDULING"
  | "SCHEDULED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELED";

export type InstallationQuoteReason =
  | "REMEASUREMENT"
  | "PERMIT_REVISION"
  | "FIELD_CHANGE"
  | "DEALER_MEASUREMENTS";

export type InstallationQuoteStatus =
  | "DRAFT"
  | "PENDING_ADMIN_APPROVAL"
  | "PENDING_CUSTOMER_APPROVAL"
  | "APPROVED"
  | "REJECTED"
  | "SUPERSEDED";

export type InstallationPermitStatus =
  | "PAYMENT_PENDING"
  | "PAID"
  | "SUBMITTED"
  | "CHANGES_REQUIRED"
  | "APPROVED"
  | "REJECTED";

export type InstallationAppointmentStatus =
  | "PROPOSED"
  | "ACCEPTED"
  | "RESCHEDULE_REQUESTED"
  | "SUPERSEDED"
  | "CANCELED"
  | "COMPLETED";

export type InstallationAppointmentType = "REMEASUREMENT" | "INSTALLATION";

export interface InstallationServiceRule {
  id: number;
  serviceId: number;
  minValue: string | number | null;
  minInclusive: boolean;
  maxValue: string | number | null;
  maxInclusive: boolean;
  rate: string | number;
  estimatedMinutes?: string | number | null;
  sortOrder: number;
  isActive: boolean;
}

export interface InstallationService {
  id: number;
  name: string;
  description?: string | null;
  billingUnit: InstallationBillingUnit;
  ruleMetric: InstallationRuleMetric;
  baseRate?: string | number;
  minimumCharge?: string | number;
  estimatedMinutes?: string | number | null;
  availableForRequest: boolean;
  availableForField: boolean;
  isActive: boolean;
  sortOrder: number;
  rules?: InstallationServiceRule[];
  _count?: { sysConfs: number; lines: number };
}

export interface InstallationPriceProfile {
  id: number;
  name: string;
  adjustmentPercent: string | number;
  adjustments?: InstallationProfileAdjustment[];
  minimumCharge: string | number;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  _count?: { roles: number; users: number; quotes: number };
}

export interface InstallationProfileAdjustment {
  serviceId: number;
  ruleId: number | null;
  type: "PERCENT" | "AMOUNT";
  value: string | number;
  legacyLineRounding?: boolean;
}

export interface InstallationMeasurement {
  id: number;
  jobId: number;
  pieceId: number | null;
  unitIndex: number;
  label: string;
  isManual: boolean;
  status: "PENDING" | "COMPLETED";
  widthIn: string | number | null;
  heightIn: string | number | null;
  heightLeftIn: string | number | null;
  heightRightIn: string | number | null;
  legHeightIn: string | number | null;
  sashHeightIn: string | number | null;
  windowHeightIn: string | number | null;
  doorWidthIn: string | number | null;
  doorHeightIn: string | number | null;
  leftSideliteWidthIn: string | number | null;
  rightSideliteWidthIn: string | number | null;
  leftPanels: number | null;
  rightPanels: number | null;
  panelCount: number | null;
  horizontalHeights: number[] | null;
  lengthIn: string | number | null;
  notes?: string | null;
  measuredAt?: string | null;
  updatedAt?: string;
}

export type EstimateRevisionStatus =
  | "DRAFT"
  | "PENDING_ADMIN_APPROVAL"
  | "PENDING_CUSTOMER_APPROVAL"
  | "APPROVED"
  | "REJECTED"
  | "SUPERSEDED";

export type EstimateRevisionItemAction =
  | "ADD"
  | "UNCHANGED"
  | "UPDATE"
  | "REPLACE"
  | "REMOVE";

export type EstimateRevisionChangeReason =
  | "REMEASUREMENT"
  | "EGRESS"
  | "DIMENSION_LIMITS"
  | "STRUCTURAL_CONDITION"
  | "CUSTOMER_REQUEST"
  | "OTHER";

export interface EstimateRevisionTotals {
  originalPriceT?: string;
  originalCustomerPriceT?: string;
  discountAmount?: string;
  customerDiscountAmount?: string;
  units: number;
  rateT: string | number;
  priceT: string | number;
  netProfit: string | number;
  taxRate: string | number;
  taxAmount: string | number;
  totalPayable: string | number;
  customerPriceT: string | number;
  customerTaxRate: string | number;
  customerTaxAmount: string | number;
  customerTotalPayable: string | number;
  netProfitD: string | number;
}

export interface EstimateRevisionPieceSnapshot {
  mark?: string;
  productName?: string | null;
  brandName?: string | null;
  systemName?: string | null;
  configName?: string | null;
  crystalName?: string | null;
  width?: string | number | null;
  height?: string | number | null;
  doorWidth?: string | number | null;
  doorHeight?: string | number | null;
  pieceInput?: CreatePieceData;
  display?: {
    productName?: string | null;
    brandName?: string | null;
    systemName?: string | null;
    configName?: string | null;
    crystalName?: string | null;
  };
}

export interface EstimateRevisionItem {
  id: number;
  revisionId: number;
  measurementId: number;
  originalPieceId: number | null;
  sourceUnitIndex: number;
  action: EstimateRevisionItemAction;
  reason: EstimateRevisionChangeReason;
  reasonNote?: string | null;
  originalSnapshot: EstimateRevisionPieceSnapshot;
  proposedPieceInput?: CreatePieceData | null;
  calculatedSnapshot?:
    | (EstimateRevisionPieceSnapshot & {
        designSnapshot?: CreatePieceData["designSnapshot"];
        doorDesignSnapshot?: DoorDesignSnapshot | null;
        rate?: string | number;
        price?: string | number;
        customerPrice?: string | number;
        dealerMarkupDecimal?: string | number;
      })
    | null;
}

export interface EstimateRevision {
  id: number;
  estimateId: number;
  installationJobId: number;
  quoteId: number;
  version: number;
  status: EstimateRevisionStatus;
  reason: InstallationQuoteReason;
  originalTotals: EstimateRevisionTotals;
  revisedTotals: EstimateRevisionTotals;
  submittedAt?: string | null;
  approvedAt?: string | null;
  rejectedAt?: string | null;
  appliedAt?: string | null;
  items: EstimateRevisionItem[];
}

export interface InstallationQuoteLine {
  unitPrice?: string | number;
  isRequestedService?: boolean;
  canRemove?: boolean;
  id: number;
  quoteId: number;
  serviceId: number;
  measurementId: number | null;
  origin?: InstallationLineOrigin;
  serviceNameSnapshot: string;
  billingUnitSnapshot?: InstallationBillingUnit;
  ruleMetricSnapshot?: InstallationRuleMetric;
  componentLabel?: string | null;
  widthIn?: string | number | null;
  heightIn?: string | number | null;
  areaSqFt?: string | number | null;
  panelCount?: number | null;
  lengthIn?: string | number | null;
  rate?: string | number;
  saleRate?: string | number;
  rateAdjustmentSnapshot?: {
    schema: 1;
    source: "LEGACY" | "RULE" | "SERVICE" | "NONE";
    type: "PERCENT" | "AMOUNT" | null;
    value: string;
    providerRate: string;
    saleRate: string;
    legacyLineRounding: boolean;
  } | null;
  billableQuantity?: string | number;
  occurrences: number;
  baseAmount?: string | number;
  adjustmentPercent?: string | number;
  adjustedAmount: string | number;
  description?: string | null;
  sortOrder: number;
}

export interface InstallationQuoteApproval {
  id: number;
  stage: "ADMIN" | "CUSTOMER";
  decision: "APPROVED" | "REJECTED";
  comment?: string | null;
  createdAt: string;
  actor?: {
    id: number;
    firstName: string;
    lastName: string;
    username: string;
  };
}

export interface InstallationServiceMinimumSnapshot {
  serviceId: number;
  serviceName: string;
  minimumCharge: string | number;
  calculatedAmount: string | number;
  adjustment: string | number;
}

export type AddressLocation = { lat: number; lng: number };
export type InstallationAddress = { street: string; addressLine2?: string | null; city: string; state: string; postalCode: string; confirmedLocation?: AddressLocation };

export interface InstallationQuote {
  profileIncrease?: string;
  companyGrossMargin?: string | null;
  profileRateAdjustmentsSnapshot?: { schema: 1; adjustments: InstallationProfileAdjustment[] } | null;
  providerCostSnapshot?: {
    schema: 1;
    baseSubtotal: string;
    serviceMinimumAdjustment: string;
    minimumAdjustment: string;
    installationSurcharge: string;
    total: string;
  } | null;
  installationSurcharge?: string | number;
  pricingDetailsVisible?: boolean;
  additionalInstallationCharge?: string | number;
  additionalServices?: Array<{ serviceId: number; name: string; amount: string | number }>;
  id: number;
  jobId: number;
  version: number;
  status: InstallationQuoteStatus;
  approvalReason: InstallationQuoteReason;
  profileNameSnapshot?: string;
  profileAdjustmentPercent?: string | number;
  profileMinimumSnapshot?: string | number;
  baseSubtotal?: string | number;
  adjustedSubtotal?: string | number;
  serviceMinimumAdjustment?: string | number;
  serviceMinimumsSnapshot?: InstallationServiceMinimumSnapshot[] | null;
  minimumAdjustment?: string | number;
  total: string | number;
  needsRecalculation: boolean;
  notes?: string | null;
  submittedAt?: string | null;
  approvedAt?: string | null;
  lines: InstallationQuoteLine[];
  approvals: InstallationQuoteApproval[];
}

export interface InstallationPermit {
  id: number;
  status: InstallationPermitStatus;
  permitFeeSnapshot: string | number;
  cityFee: string | number | null;
  notes?: string | null;
  paidAt?: string | null;
  submittedAt?: string | null;
  approvedAt?: string | null;
}

export interface InstallationAppointment {
  id: number;
  type: InstallationAppointmentType;
  status: InstallationAppointmentStatus;
  startsAt: string;
  endsAt?: string | null;
  note?: string | null;
  responseNote?: string | null;
  proposedBy?: { id: number; firstName: string; lastName: string };
  respondedBy?: { id: number; firstName: string; lastName: string } | null;
}

export type PaidInstallationCancellationBlock =
  | "ORDER_WITH_PLAN"
  | "OPEN_CHECKOUT"
  | "INSTALLATION_DELIVERY_REVIEW"
  | "MATERIAL_REVISION"
  | "INSTALLATION_PAID"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "DEPOSIT_REFUNDED";

export interface InstallationJob {
  quoteReviewToken?: string | null;
  canEditAddedPieceMarkups?: boolean;
  installationAmounts?: InstallationSummaryAmounts & {
    installationBase: string | null;
    installationDiscount: string;
    total: string | null;
  };
  measurementRevisionId?: number | null;
  canCancelPaidInstallation?: boolean;
  depositSummary?: {
    hasDepositCredit: boolean;
    hasNetDeposit: boolean;
    netDeposit?: string;
    depositCredited?: string;
    installationCredited?: string;
  };
  canChangePermitResponsibility?: boolean;
  permitManagementLocked?: boolean;
  installationPaymentReadiness?: { schedule: boolean; start: boolean };
  paidInstallationCancellationBlock?: PaidInstallationCancellationBlock | null;
  installationDeliveryCancellation?: { deliveryId: number; amount: string; updatedAt: string } | null;
  installationProcessingSummary?: InstallationProcessingSummary | null;
  customerChargesSummary?: EstimateCustomerChargeSummary | null;
  installationAddress?: InstallationAddress | null;
  installationAddressConfirmedAt?: string | null;
  revisionComparison?: InstallationRevisionComparison | null;
  paymentSchedule?: import("./payment-plan").PaymentSchedule | null;
  legacyPaymentSummary?: { depositCredited: string; depositDue?: string; installationBalance?: string };
  manualDiscountSummary?: import("./estimate-discount").EstimateDiscountSummary | null;
  id: number;
  estimateId: number;
  status: InstallationJobStatus;
  depositAmountSnapshot: string | number;
  depositTermsSnapshot?: string | null;
  depositTermsAcceptedAt?: string | null;
  dealerMeasurementsAcceptedAt?: string | null;
  dealerMeasurementsAcceptedById?: number | null;
  dealerMeasurementsAcceptedBy?: { id: number; firstName: string; lastName: string } | null;
  cancellationReason?: string | null;
  canceledAt?: string | null;
  completedAt?: string | null;
  requestedAt: string;
  updatedAt: string;
  estimate: Estimate & {
    user: User;
    order?: (Order & { status?: OrderStatus }) | null;
    pieces?: PieceWithRelations[];
  };
  measurements: InstallationMeasurement[];
  quotes: InstallationQuote[];
  permit?: InstallationPermit | null;
  payments: EstimatePayment[];
  appointments: InstallationAppointment[];
  revisions: EstimateRevision[];
}

export interface InstallationProcessingPartySummary {
  collected: string;
  processingFee: string | null;
  surcharge: string;
  netProcessingCost: string | null;
  netCollected: string | null;
}

export interface InstallationProcessingSummary {
  status: "CONFIRMED" | "PENDING" | "REVIEW" | "UNALLOCATED" | "NONE";
  provider: InstallationProcessingPartySummary;
  company: InstallationProcessingPartySummary;
  dealer: InstallationProcessingPartySummary;
}

export interface InstallationRevisionAmounts {
  additionalCharges?: string;
  units: number;
  materialSubtotal: string;
  materialTax: string;
  materialTotal: string;
  installationTotal: string | null;
  permitFee: string | null;
  cityFee: string | null;
  projectTotal: string | null;
  discountApplied: boolean;
}

export type AddedPieceMarkup = { itemId: number; dealerMarkup: number };

export type AddedPieceMarkupPreview = {
  items: { itemId: number; customerPrice: string }[];
  revisionComparison: InstallationRevisionComparison;
};

export interface InstallationRevisionComparison {
  revisionId: number;
  originalQuoteId: number | null;
  revisedQuoteId: number;
  accountCost: boolean;
  includesPermit: boolean;
  cityFeePending: boolean;
  original: InstallationRevisionAmounts;
  revised: InstallationRevisionAmounts;
  difference: string | null;
}

export interface InstallationSummaryAmounts {
  installationTotal: string | null;
  permitFee: string | null;
  cityFee: string | null;
}

export interface EstimateInstallationReportSummary {
  amounts?: InstallationSummaryAmounts;
  installationSurcharge?: string | number;
  installationAddress?: InstallationAddress | null;
  status: InstallationJobStatus;
  quoteStatus: InstallationQuoteStatus | null;
  installationAmount: string | number | null;
  installationTotal: string | number | null;
  additionalServices: Array<{
    serviceId: number;
    name: string;
    amount: string | number;
  }>;
  permitIncluded: boolean;
  permitFee: string | number | null;
  cityFee: string | number | null;
}

export type EstimateCustomerChargeOrigin = "SYSTEM" | "DEALER";
export type EstimateCustomerChargeSource =
  | "INSTALLATION"
  | "INSTALLATION_SERVICE"
  | "PERMIT"
  | "CITY_FEE"
  | "CUSTOM";
export type EstimateCustomerChargePricingMode =
  | "SAME"
  | "PERCENTAGE"
  | "AMOUNT"
  | "FINAL";

export interface EstimateCustomerChargeSummaryLine {
  id: number | null;
  origin: EstimateCustomerChargeOrigin;
  source: EstimateCustomerChargeSource;
  sourceKey: string | null;
  sourceRefId: number | null;
  description: string;
  systemAmount: string | number | null;
  customerAmount: string | number | null;
  pricingMode: EstimateCustomerChargePricingMode | null;
  pricingValue: string | number | null;
  usedInCustomerQuote: boolean;
  needsReview: boolean;
  sortOrder: number;
}

export interface EstimateCustomerChargeSummary {
  enabled: true;
  lines: EstimateCustomerChargeSummaryLine[];
  systemTotal: string | number;
  customerTotal: string | number;
  knownSystemMargin: string | number;
  dealerCreatedTotal: string | number;
  systemTotalIncomplete: boolean;
  customerTotalIncomplete: boolean;
}

export type InstallationListScope = "active" | "completed" | "canceled" | "all";

export interface InstallationListQuery {
  page?: number;
  pageSize?: 25 | 50 | 100;
  scope?: InstallationListScope;
  status?: InstallationJobStatus;
  search?: string;
}

export interface InstallationJobSummary {
  id: number;
  estimateId: number;
  status: InstallationJobStatus;
  requestedAt: string;
  updatedAt: string;
  estimate: {
    idUser: number;
    status?: { name: string };
    number: string;
    name: string;
    customerFirstName?: string | null;
    customerLastName?: string | null;
    customerEmail?: string | null;
    user: {
      id: number;
      username: string;
      firstName: string;
      lastName: string;
      role: { name: string };
    };
    order?: { id: number; number: string } | null;
  };
  unitCount: number;
  latestQuote: {
    id: number;
    version: number;
    status: InstallationQuoteStatus;
    approvalReason: InstallationQuoteReason;
    total: string | number;
  } | null;
  nextAppointment: {
    id: number;
    type: InstallationAppointmentType;
    status: InstallationAppointmentStatus;
    startsAt: string;
    endsAt?: string | null;
  } | null;
}

export interface InstallationJobsPage {
  items: InstallationJobSummary[];
  page: number;
  pageSize: 25 | 50 | 100;
  total: number;
  totalPages: number;
}

export interface OrderStatus {
  id: number;
  name: string;
}

export interface Order {
  dealerCompanyMaterialProfit?: import("./network-profit-breakdown").DealerCompanyMaterialProfit;
  dealerNetwork?: EstimateDealerNetwork | null;
  earningsReview?: import("./dealer-earnings").EarningsReview;
  networkProfitBreakdown?: import("./network-profit-breakdown").NetworkProfitBreakdown | null;
  referralCosts?: import("./dealer-earnings").ReferralCostsSummary | null;
  subdealerEarnings?: import("./dealer-earnings").DealerEarningsSummary | null;
  dealerEarnings?: import("./dealer-earnings").DealerEarningsSummary | null;
  materialProfits?: import("./dealer-earnings").MaterialProfitsSummary | null;
  id: number;
  number: string;
  date: string;

  units: number;
  amount: number;

  price: number;
  saleSubtotal: number;
  rate: number;
  netProfit: number;

  dealerModeSnapshot?: DealerMode | null;

  poNumber?: string | null;
  rateReal?: number | null;
  netProfitReal?: number | null;

  updateStatus: string;

  fulfillmentMethod: OrderFulfillmentMethod;
  estimateFulfillment?: {
    choice: "PICKUP" | "DELIVERY" | "INSTALLATION";
    revision: string;
    acceptedAt: string;
    deliveryQuote?: {
      destination: InstallationAddress;
      roadMiles: string | number;
      total: string | number;
    } | null;
  } | null;
  fulfillmentSelectedAt?: string | null;
  pickupCompletedAt?: string | null;

  idEst: number;
  statusId: number;
  userId: number;

  createdAt?: string;
  updatedAt?: string;
  extraCharges?: OrderExtraCharge[];
  deliveries?: OrderDelivery[];
}

export type OrderFulfillmentMethod =
  | "UNDECIDED"
  | "CUSTOMER_PICKUP"
  | "FACTORY_PICKUP"
  | "COMPANY_DELIVERY"
  | "INSTALLATION_DELIVERY";

export type DeliveryType =
  | "STANDARD"
  | "INSTALLATION_OVERRIDE"
  | "PRE_DELIVERY"
  | "REDELIVERY";

export type DeliveryStatus =
  | "PAYMENT_DUE"
  | "READY_TO_SCHEDULE"
  | "SCHEDULED"
  | "COMPLETED"
  | "CANCELED";

export interface OrderDelivery {
  pickupAction?: "AVAILABLE" | "CANCEL_CHECKOUT" | "TEAM_REVIEW" | null;
  destinationLocation?: AddressLocation | null;
  id: number;
  orderId: number;
  sequence: number;
  type: DeliveryType;
  status: DeliveryStatus;
  vehicleProfile: string;
  routeProvider: string;
  originStreet: string;
  originAddressLine2?: string | null;
  originCity: string;
  originState: string;
  originPostalCode: string;
  destinationStreet: string;
  destinationAddressLine2?: string | null;
  destinationCity: string;
  destinationState: string;
  destinationPostalCode: string;
  distanceMeters: number;
  roadMiles: string | number;
  basePriceSnapshot: string | number;
  includedMilesSnapshot: string | number;
  additionalMilePriceSnapshot: string | number;
  additionalMiles: string | number;
  additionalMileageCharge?: string | null;
  tollAmount: string | number;
  taxable: boolean;
  taxRateSnapshot: string | number;
  subtotal: string | number;
  taxAmount: string | number;
  total: string | number;
  internalReason?: string | null;
  payment?: EstimatePayment | null;
  scheduledFor?: string | null;
  paidAt?: string | null;
  completedAt?: string | null;
  canceledAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type OrderExtraChargeStatus =
  | "DRAFT"
  | "PENDING_CUSTOMER_APPROVAL"
  | "PAYMENT_DUE"
  | "PAID"
  | "REJECTED"
  | "CANCELED";

export interface OrderExtraChargeLine {
  id: number;
  description: string;
  quantity: string | number;
  unitPrice: string | number;
  taxable: boolean;
  subtotal: string | number;
  taxAmount: string | number;
  total: string | number;
  sortOrder: number;
}

export interface OrderExtraCharge {
  id: number;
  orderId: number;
  sequence: number;
  status: OrderExtraChargeStatus;
  subtotal: string | number;
  taxRateSnapshot: string | number;
  taxAmount: string | number;
  total: string | number;
  notes?: string | null;
  decisionComment?: string | null;
  lines: OrderExtraChargeLine[];
  payment?: EstimatePayment | null;
  submittedAt?: string | null;
  respondedAt?: string | null;
  paidAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

// --- NUEVOS TIPOS PARA REGLAS DE PRECIOS ---

export interface PricingRule {
  id: number;
  idBrand: number;
  idProduct: number;
  idSystem: number;
  idConfig: number;
  idCrystal: number;

  costoA: string;
  costoB: string;
  costoC: string;

  brand?: { name: string };
  product?: { name: string };
  system?: { name: string };
  config?: {
    id?: number;
    conf: string;
    categoryId?: number | null;
    category?: ConfigCategory | null;
  };
  crystal?: { glass: string };
}

export interface LinearPricingRule {
  id: number;
  idBrand: number;
  idProduct: number;
  idSystem: number;
  idConfig: number;

  costPerInch: number;
  minLengthIn: number;
  maxLengthIn: number;

  brand?: Brand;
  product?: Product;
  system?: System;
  config?: Config;

  createdAt?: string;
  updatedAt?: string;
}

export type CreateLinearPricingRuleData = {
  idBrand: number;
  idProduct: number;
  idSystem: number;
  idConfig: number;
  costPerInch: number;
  minLengthIn?: number;
  maxLengthIn?: number;
};

export type UpdateLinearPricingRuleData = Partial<CreateLinearPricingRuleData>;

export interface PricingRangeRule {
  id: number;
  rangeId: number;
  idCrystal: number;

  costoA: string;
  costoB: string;
  costoC: string;

  crystal: Crystal;

  createdAt: string;
  updatedAt: string;
}

export interface PricingRange {
  id: number;

  idSystem: number;
  idConfig: number;

  code: string;

  minWidthIn: string | null;
  minWidthInclusive: boolean;
  maxWidthIn: string | null;
  maxWidthInclusive: boolean;

  minHeightIn: string | null;
  minHeightInclusive: boolean;
  maxHeightIn: string | null;
  maxHeightInclusive: boolean;

  sortOrder: number;
  isActive: boolean;

  rules: PricingRangeRule[];

  createdAt: string;
  updatedAt: string;
}

export interface CreatePricingRangeData {
  idSystem: number;
  idConfig: number;

  code: string;

  minWidthIn?: string | null;
  minWidthInclusive?: boolean;
  maxWidthIn?: string | null;
  maxWidthInclusive?: boolean;

  minHeightIn?: string | null;
  minHeightInclusive?: boolean;
  maxHeightIn?: string | null;
  maxHeightInclusive?: boolean;

  sortOrder?: number;
  isActive?: boolean;

  rules: UpsertPricingRangeRuleData[];
}

export type UpdatePricingRangeData = Partial<
  Omit<CreatePricingRangeData, "idSystem" | "idConfig">
>;

export interface PricingRangeFilters {
  idSystem?: number;
  idConfig?: number;
}

export interface UpsertPricingRangeRuleData {
  idCrystal: number;
  costoA: string;
  costoB: string;
  costoC: string;
}

// --- Tipos con Relaciones (Para Obtener y Mostrar Datos) ---

export interface PieceMuntinPanelRelation {
  id?: number;
  pieceMuntinId?: number;
  panelIndex: number;
  panelCode: string;
  panelLabel?: string | null;
  horizontalLites: number;
  verticalLites: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface PieceMuntinWithRelations {
  id?: number;
  pieceId?: number;
  patternId: number;
  typeId?: number | null;
  totalLites?: number | null;
  createdAt?: string;
  updatedAt?: string;
  pattern?: MuntinPattern | null;
  type?: MuntinType | null;
  panels: PieceMuntinPanelRelation[];
}

export interface PieceDiagramMetadata {
  dimensionMode: DimensionMode;
  hasCoating: boolean;
  hasPrivacy: boolean;
  garageMaxSectionHeightIn?: number;
}

export interface PieceWithRelations extends Piece {
  prod: Product;
  bran: Brand;
  syst: System;
  conf: Config;
  fColor: FrameColor;
  cryst: Crystal | null;
  tin: Tint | null;
  coat: Coating | null;
  privacyOption: Privacy | null;

  activeOption?: ActiveOption | null;
  preparationOption?: PreparationOption | null;
  sillOption?: SillOption | null;
  reinforcementOption?: ReinforcementOption | null;

  pieceMuntin?: PieceMuntinWithRelations | null;
  diagramMetadata?: PieceDiagramMetadata;
}

export interface SysConfOptionLink<T> {
  optionId: number;
  option: T;
}

export type MuntinAvailability = "NONE" | "ALL" | "SELECTED";

export interface SysConfMuntinRule {
  ruleId: number;
  crystalId: number;
  patternId: number;
  availability: "ALL" | "SELECTED";
  allowedTypeIds: number[];
}

export interface SysConf {
  doorDesignKind?: DoorDesignKind | null;
  idSystem: number;
  idConfig: number;
  allowScreen: boolean;
  muntinAvailability?: MuntinAvailability;
  allowedMuntinTypeIds?: number[];
  muntinRules?: SysConfMuntinRule[];
  isSelectableInEstimate: boolean;
  sortOrder: number;
  config: Config;

  dimensionMode: DimensionMode;
  minimumBillableWidthIn?: string | null;
  minimumBillableHeightIn?: string | null;
  billableHeightMode: BillableHeightMode;
  billableHeightPercentOfWidth?: string | null;
  billableHeightFixedIn?: string | null;

  requiresWidth: boolean;
  requiresHeight: boolean;
  requiresHeightLeft: boolean;
  requiresHeightRight: boolean;
  requiresLegHeight: boolean;
  requiresDoorWidth: boolean;
  requiresDoorHeight: boolean;
  requiresLeftSideliteWidth: boolean;
  requiresRightSideliteWidth: boolean;
  requiresLeftPanels: boolean;
  requiresRightPanels: boolean;
  requiresPanelCount: boolean;
  requiresHorizontalHeights: boolean;

  defaultActiveOptionId?: number | null;
  defaultPreparationOptionId?: number | null;
  defaultSillOptionId?: number | null;
  defaultReinforcementOptionId?: number | null;

  pricingComponents?: SysConfPricingComponent[];

  activeOptions?: SysConfOptionLink<ActiveOption>[];
  preparationOptions?: SysConfOptionLink<PreparationOption>[];
  sillOptions?: SysConfOptionLink<SillOption>[];
  reinforcementOptions?: SysConfOptionLink<ReinforcementOption>[];
}

export interface ProductWithBrands extends Product {
  brandProducts: {
    isDefault: boolean;
    brand: Brand;
  }[];
}

export interface SystemWithConfigs extends System {
  sysconfs: SysConf[];
}

export type EstimateFulfillmentSummary = {
  choice: import("@/app/api/estimate-fulfillment.api").EstimateFulfillmentChoice;
  deliveryTotal: string | null;
};

export type EstimatePieceSummary = {
  totalUnits: number;
  groups: { name: string | null; qty: number }[];
};

export type EstimateWithRelations = Estimate & {
  customerTaxPercent?: string;
  editorAmounts?: import('./estimate-editor-amounts').EditorAmounts;
  installationAllowsMaterialEdit?: boolean;
  fulfillmentSummary?: EstimateFulfillmentSummary | null;
  paymentLinkFulfillmentReady?: boolean;
  paymentShortcut?: "REVIEW" | "CHECKOUT" | "COPY_LINK" | null;
  pieces: PieceWithRelations[];
  pieceSummary?: EstimatePieceSummary;
  user: User;
  branding?: Branding | null;
  companyBranding?: Branding | null;
  externalDealerPresentation?: {
    name: string;
    phone: string | null;
    email: string | null;
  } | null;
  installationSummary?: EstimateInstallationReportSummary | null;
  customerChargesSummary?: EstimateCustomerChargeSummary | null;
  publicPricingMode?: "detailed" | "total";
  publicProjectTotal?: string | number;
  publicProjectTotalIncomplete?: boolean;
};

export type OrderWithRelations = Order & {
  pendingFactoryPo?: boolean;
  orderMaterialAmounts?: {
    customer: boolean;
    beforePromotion: string;
    promotionDiscount: string;
    beforeDiscount: string;
    manualNetDiscount: string;
    subtotal: string;
    taxPercent: string;
    taxAmount: string;
    total: string;
  };
  serviceEarnings?: import('./estimate-editor-amounts').ServiceEarnings;
  paymentSchedule?: import("./payment-plan").PaymentSchedule | null;
  paymentAnchor?: "estimate-payment" | "order-additional-payments" | null;
  materialReleasePaymentStatus?: "DUE" | "REVIEW" | null;
  estimate: Estimate & {
    installationSummary?: EstimateInstallationReportSummary | null;
    customerChargesSummary?: EstimateCustomerChargeSummary | null;
  };
  status: OrderStatus;
  user: User;
  payment: EstimatePayment;
};

// --- Tipos para Creación y Actualización (DTOs del Frontend) ---

export type CreateProductData = {
  name: string;
  sortOrder?: number;
  kind?: ProductKind;
  pricingMode?: PricingMode;
  diagramFamily?: DiagramFamily;
  allowMuntin?: boolean;
};

export type UpdateProductData = {
  name?: string;
  sortOrder?: number;
  isActive?: boolean;
  kind?: ProductKind;
  pricingMode?: PricingMode;
  diagramFamily?: DiagramFamily;
  allowMuntin?: boolean;
};

export type CreateBrandData = {
  name: string;
  highBottomPercent?: number | null;
};

export type UpdateBrandData = {
  name?: string;
  isActive?: boolean;
  highBottomPercent?: number | null;
};

export type CreateFrameColorData = {
  color: string;
  hexCode: string;
  isGlobal?: boolean;
  globalSortOrder?: number;
};

export type UpdateFrameColorData = {
  color?: string;
  hexCode?: string;
  isActive?: boolean;
  isGlobal?: boolean;
  globalSortOrder?: number;
};

export type CreateCrystalData = {
  glass: string;
};

export type UpdateCrystalData = {
  glass?: string;
  isActive?: boolean;
};

export type CreateTintData = {
  color: string;
  hexCode: string;
  isGlobal?: boolean;
  globalSortOrder?: number;
};

export type UpdateTintData = {
  color?: string;
  hexCode?: string;
  isActive?: boolean;
  isGlobal?: boolean;
  globalSortOrder?: number;
};

export type CreateCoatingData = {
  name: string;
  isGlobal?: boolean;
  globalSortOrder?: number;
};

export type UpdateCoatingData = {
  name?: string;
  isActive?: boolean;
  isGlobal?: boolean;
  globalSortOrder?: number;
};

export type CreatePrivacyData = {
  name: string;
};

export type UpdatePrivacyData = {
  name?: string;
  isActive?: boolean;
};

export interface CreatePieceData {
  idDoorDesign?: number | null;
  doorDesignSnapshot?: DoorDesignSnapshot | null;
  idDesign?: number | null;
  idDesignColor?: number | null;
  frameColorBeforeDesignId?: number | null;
  designSnapshot?: import("./garage-designs").GarageDesignSnapshot | null;
  mark: string;
  idProd: number;
  idBrand: number;
  idSyst: number;
  idConf: number;
  idFC: number;

  width?: string | null;
  height?: string | null;
  heightLeft?: string | null;
  heightRight?: string | null;
  legHeight?: string | null;
  sashHeight?: string | null;
  windowHeight?: string | null;

  doorWidth?: string | null;
  doorHeight?: string | null;
  leftSideliteWidth?: string | null;
  rightSideliteWidth?: string | null;
  leftPanels?: number | null;
  rightPanels?: number | null;
  panelCount?: number | null;
  horizontalHeights?: number[] | null;

  idCryst?: number | null;
  idTint?: number | null;
  idCoat?: number | null;
  idPrivacy?: number | null;
  screen?: boolean;
  highBottom?: boolean;

  idActiveOption?: number | null;
  idPreparationOption?: number | null;
  idSillOption?: number | null;
  idReinforcementOption?: number | null;

  muntin?: CreatePieceMuntinData | null;
  qty: number;
  dealerMarkup?: number;
}

export type CalculatePiecePayload = CreatePieceData;

export type CreateEstimateHeaderData = Pick<
  Estimate,
  | "name"
  | "customerFirstName"
  | "customerLastName"
  | "customerEmail"
  | "customerPhone"
  | "customerStreet"
  | "customerAddressLine2"
  | "customerCity"
  | "customerState"
  | "customerPostalCode"
> & {
  // Fracción decimal, por ejemplo 0.07 representa 7%.
  customerTaxRate?: number;
  customerTaxPercent?: string;
};

export type UpdateEstimateHeaderData = Partial<CreateEstimateHeaderData>;

export interface CreateUserDto {
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;

  street: string;
  addressLine2?: string | null;
  city: string;
  state: string;
  postalCode: string;

  password: string;
  idRole: number;
  isTaxExempt?: boolean;
  paymentPlanId?: number | null;
  installationPriceProfileId?: number | null;
  dealerMode?: DealerMode;
  dealerEarningsPlanId?: number | null;
  noInstallationDeposit?: boolean;
}

export type UpdateUserDto = Partial<CreateUserDto> & {
  markupOverride?: string | null;
  isActive?: boolean;
};

export type CreatePricingRuleData = Omit<
  PricingRule,
  "id" | "brand" | "product" | "system" | "config" | "crystal"
>;
export type UpdatePricingRuleData = Partial<CreatePricingRuleData>;

export interface UpdateOrderData {
  statusId?: number;
  poNumber?: string | null;
  rateReal?: number | null;
}

export interface Notification {
  id: number;
  message: string;
  actionUrl: string | null;
  actionLabel: string | null;
  dedupeKey: string | null;
  isRead: boolean;
  createdAt: string;
  recipientId: number;
}

export interface GlobalParameter {
  id: number;
  key: string;
  value: number;
  percent?: string;
  description: string | null;
  unit: string | null;
  updatedAt: string;
}

export type UpdateGlobalParameterData = {
  description?: string;
  unit?: string;
} & ({ value: string; percent?: never } | { percent: string; value?: never });

export type BrandingType = "COMPANY" | "DEALER";

export interface Branding {
  id: number;
  type: BrandingType;
  userId: number | null;

  name: string;
  phone: string | null;
  email: string | null;
  website: string | null;

  street: string | null;
  addressLine2?: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;

  logoUrl: string | null;
  brandingColor: string;

  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveOption {
  id: number;
  name: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface PreparationOption {
  id: number;
  name: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface SillOption {
  id: number;
  name: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReinforcementOption {
  id: number;
  name: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}
