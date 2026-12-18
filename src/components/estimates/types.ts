import type {
  CreatePieceData,
  EstimateWithRelations,
  ProductWithBrands,
  SystemWithConfigs,
  FrameColor,
  Crystal,
  Tint,
  Coating,
  Privacy,
  MuntinPattern,
  MuntinType,
  PieceMuntin,
  InstallationJob,
} from "@/lib/types";

export interface PieceFormValues extends CreatePieceData {
  energyRatingId?: number | null;
  energySnapshot?: import("@/lib/energy-ratings").EnergySnapshot | null;
  id?: number;
  rate: number;
  price: number;
  subtotal: number;
  dealerMarkup: number;
  total: number;
  netProfitD: number;
  customerPrice: number;
  regularPrice?: number | string;
  regularCustomerPrice?: number | string;
  regularSubtotal?: string | null;
  regularCustomerSubtotal?: string | null;
  promotionSnapshot?: unknown;
  customerSubtotal: number;
  dpPosPsf: number | null;
  dpNegPsf: number | null;
  muntin?: PieceMuntin | null;

  highBottom?: boolean;
  highBottomPercent?: number | null;

  idActiveOption?: number | null;
  idPreparationOption?: number | null;
  idSillOption?: number | null;
  idReinforcementOption?: number | null;

  heightLeft?: string | null;
  heightRight?: string | null;
  legHeight?: string | null;

  doorWidth?: string | null;
  doorHeight?: string | null;
  leftSideliteWidth?: string | null;
  rightSideliteWidth?: string | null;
  leftPanels?: number | null;
  rightPanels?: number | null;
  panelCount?: number | null;
  horizontalHeights?: number[] | null;
}

export interface EstimateFormValues {
  name: string;
  customerFirstName?: string;
  customerLastName?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerStreet?: string;
  customerAddressLine2?: string;
  customerCity?: string;
  customerState?: string;
  customerPostalCode?: string;

  generalDealerMarkup: number;
  defaultFrameColorId: number;
  defaultTintId: number;
  defaultCoatingId: number;
  customerTaxRate: string;
  pieces: PieceFormValues[];
}

export interface EstimateFormProps {
  estimate?: EstimateWithRelations;
  initialInstallation?: InstallationJob | null;
  canViewInstallation: boolean;
  currentUserId?: number;
  isPrivileged?: boolean;
  readOnly?: boolean;
  taxRate: number;
  productsWithBrands: ProductWithBrands[];
  systemsWithConfigs: SystemWithConfigs[];
  frameColors: FrameColor[];
  globalFrameColors: FrameColor[];
  crystals: Crystal[];
  tints: Tint[];
  coatings: Coating[];
  privacies: Privacy[];
  muntinPatterns: MuntinPattern[];
  muntinTypes: MuntinType[];
}
