"use client";

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useForm, Controller, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Loader2, Pencil, Calculator } from "lucide-react";

import {
  calculatePiece,
  validatePiece,
  type CalculatedPiece,
} from "@/app/api/estimates.api";
import {
  getPolicies,
  type PolicyListItem,
} from "@/app/api/dimension-policies.api";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { DialogFooter } from "@/components/ui/dialog";

import type {
  ProductWithBrands,
  SystemWithConfigs,
  FrameColor,
  Crystal,
  Tint,
  Coating,
  Privacy,
  Config,
  CalculatePiecePayload,
  PieceMuntin,
  MuntinPattern,
  MuntinType,
  SysConfMuntinRule,
  ConfigMuntinLayoutItem,
} from "@/lib/types";

import { PieceDiagram } from "@/components/piece-diagram";
import { resolveFixedWindowSelection } from "@/components/piece-diagram/window-renderer-spec";
import { SystemApprovalLink } from "@/components/systems/system-approval-link";
import { resolveFormMuntinForDiagram } from "@/components/piece-diagram/muntin-data";
import { PromotionPrice } from "@/components/promotions/promotion-price";
import {
  normalizeInchesToEighthStep,
  DimensionParseError,
  formatPsf,
} from "@/lib/dimensions";
import { halfEyebrowHeightError } from "@/lib/half-eyebrow";
import { formatEnergyValue, type EnergySelection } from "@/lib/energy-ratings";

import type { PieceFormValues } from "./types";
import { selectedDoorDesign, type DoorDesignKind } from "@/lib/door-designs";
import { FrenchDoorDesignFields } from "./french-door-design-fields";
import { GarageDesignFields } from "./garage-design-fields";
import { availableGarageDesignOptions, defaultGarageDesignPair, garageDesignPairForColor, garageDesignPairForDesign, garageDesignSelectionError, garageDesignFrameSelection, isRetainedGarageDesign, pieceGarageDesign, pieceHasSolidGarageDesign, type ExistingGarageDesignContext } from "./piece-garage-design";
import { positiveFrameColorId, restoreFrameColorAfterDesign } from "./piece-frame-restore";
import { PIECE_MARK_MAX_LENGTH } from "./piece-mark";
import type { CompanyLocale } from "@/components/company/company-content";
import { pieceFormMessage, pieceFormText, pieceDimensionError } from "@/lib/piece-form-language";
import { usesOpeningWidth } from "./piece-dimension-description";
import { getMuntinInputMode, getMuntinOptions, isMuntinSelectionAvailable, muntinPatternRequiresType, normalizeMuntinSelection, type MuntinOptions } from "./muntin-availability";
import { buildWindowWallMuntinLayout, hasAmbiguousWindowWallMuntinPanels, syncWindowWallMuntinPanels } from "./window-wall-muntin";

// Keep dimension text while editing (for example "33 1/4" or "33.").
// Calculation and submission normalize it to the numeric API representation.
type PieceFormInputValues = Omit<PieceFormValues, "horizontalHeights"> & {
  horizontalHeights?: (string | number)[] | null;
};

type NamedOption = {
  id: number;
  name: string;
};

type SystemConfigLink = {
  idSystem: number;
  idConfig: number;
  allowScreen: boolean;
  muntinRules?: SysConfMuntinRule[];
  doorDesignKind?: DoorDesignKind | null;
  isSelectableInEstimate: boolean;
  sortOrder: number;
  config: Config;

  dimensionMode?:
    "STANDARD" | "ECO_WINDOWS_DOOR" | "ECO_NOVO_DOOR" | "WINDOW_WALL";

  requiresWidth?: boolean;
  requiresHeight?: boolean;
  requiresHeightLeft?: boolean;
  requiresHeightRight?: boolean;
  requiresDoorWidth?: boolean;
  requiresDoorHeight?: boolean;
  requiresLeftSideliteWidth?: boolean;
  requiresRightSideliteWidth?: boolean;
  requiresLeftPanels?: boolean;
  requiresRightPanels?: boolean;
  requiresPanelCount?: boolean;
  requiresHorizontalHeights?: boolean;

  defaultActiveOptionId?: number | null;
  defaultPreparationOptionId?: number | null;
  defaultSillOptionId?: number | null;
  defaultReinforcementOptionId?: number | null;

  activeOptions?: { optionId: number; option: NamedOption }[];
  preparationOptions?: { optionId: number; option: NamedOption }[];
  sillOptions?: { optionId: number; option: NamedOption }[];
  reinforcementOptions?: { optionId: number; option: NamedOption }[];
};

type PieceDimensionRequirements = {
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
};

const STRING_DIMENSION_FIELDS = [
  ["width", "requiresWidth"],
  ["height", "requiresHeight"],
  ["heightLeft", "requiresHeightLeft"],
  ["heightRight", "requiresHeightRight"],
  ["legHeight", "requiresLegHeight"],
  ["sashHeight", "requiresSashHeight"],
  ["windowHeight", "requiresWindowHeight"],
  ["doorWidth", "requiresDoorWidth"],
  ["doorHeight", "requiresDoorHeight"],
  ["leftSideliteWidth", "requiresLeftSideliteWidth"],
  ["rightSideliteWidth", "requiresRightSideliteWidth"],
] as const;

const NUMBER_DIMENSION_FIELDS = [
  ["leftPanels", "requiresLeftPanels"],
  ["rightPanels", "requiresRightPanels"],
  ["panelCount", "requiresPanelCount"],
] as const;

function withoutInactiveDimensions(
  values: PieceFormInputValues,
  requirements: PieceDimensionRequirements,
): PieceFormInputValues {
  return {
    ...values,
    width: requirements.requiresWidth ? values.width : null,
    height: requirements.requiresHeight ? values.height : null,
    heightLeft: requirements.requiresHeightLeft ? values.heightLeft : null,
    heightRight: requirements.requiresHeightRight ? values.heightRight : null,
    legHeight: requirements.requiresLegHeight ? values.legHeight : null,
    sashHeight: requirements.requiresSashHeight ? values.sashHeight : null,
    windowHeight: requirements.requiresWindowHeight
      ? values.windowHeight
      : null,
    doorWidth: requirements.requiresDoorWidth ? values.doorWidth : null,
    doorHeight: requirements.requiresDoorHeight ? values.doorHeight : null,
    leftSideliteWidth: requirements.requiresLeftSideliteWidth
      ? values.leftSideliteWidth
      : null,
    rightSideliteWidth: requirements.requiresRightSideliteWidth
      ? values.rightSideliteWidth
      : null,
    leftPanels: requirements.requiresLeftPanels ? values.leftPanels : null,
    rightPanels: requirements.requiresRightPanels ? values.rightPanels : null,
    panelCount: requirements.requiresPanelCount ? values.panelCount : null,
    horizontalHeights: requirements.requiresHorizontalHeights
      ? values.horizontalHeights
      : null,
  };
}

const MIN_HORIZONTAL_HEIGHT_IN = 18;

function PieceSectionHeader({ title, locale }: { title: string; locale: CompanyLocale }) {
  const toggleLabel = locale === "es" ? `Mostrar u ocultar ${title}` : `Show or hide ${title}`;
  return (
    <div className="my-1 flex items-center justify-between rounded-md border border-slate-200 border-l-4 border-l-blue-400 bg-slate-50 px-3 py-0.5">
      <span className="text-base font-semibold text-slate-900">{title}</span>

      <AccordionTrigger
        aria-label={toggleLabel}
        title={toggleLabel}
        className="h-8 w-8 flex-none items-center justify-center gap-0 rounded-md p-0 text-slate-600 hover:bg-blue-100 hover:no-underline focus-visible:border-blue-400 focus-visible:ring-blue-200 [&>svg]:size-5 [&>svg]:translate-y-0"
      />
    </div>
  );
}

function buildDefaultPanelsFromLayout(
  layout: ConfigMuntinLayoutItem[] | null | undefined,
  existingPanels?: PieceMuntin["panels"] | null,
  isWindowWall = false,
): PieceMuntin["panels"] {
  if (isWindowWall) return syncWindowWallMuntinPanels(layout, existingPanels);
  if (!Array.isArray(layout) || layout.length === 0) return [];

  return layout.map((layoutPanel) => {
    const existing = existingPanels?.find(
      (p) => p.panelIndex === layoutPanel.panelIndex,
    );

    return {
      panelIndex: layoutPanel.panelIndex,
      panelLabel: layoutPanel.panelLabel,
      panelCode: layoutPanel.panelCode,
      horizontalLites: Math.max(1, Number(existing?.horizontalLites ?? 1)),
      verticalLites: Math.max(1, Number(existing?.verticalLites ?? 1)),
    };
  });
}

function buildDefaultMuntinFromConfig(
  config: Config | null | undefined,
  fallbackPatternId: number,
  existing?: PieceMuntin | null,
): PieceMuntin | null {
  if (!config || !fallbackPatternId) return null;

  const hasLayout =
    Array.isArray(config.muntinLayout) && config.muntinLayout.length > 0;

  return {
    idPattern: existing?.idPattern ?? fallbackPatternId,
    idType: hasLayout ? (existing?.idType ?? null) : null,
    panels: buildDefaultPanelsFromLayout(config.muntinLayout, existing?.panels),
  };
}

function syncMuntinWithConfigLayout(
  existing: PieceMuntin | null | undefined,
  config: Config | null | undefined,
  fallbackPatternId: number,
  options: MuntinOptions,
  windowWallLayout?: ConfigMuntinLayoutItem[] | null,
): PieceMuntin | null {
  if (!config || !fallbackPatternId) return null;

  const selection = normalizeMuntinSelection(existing ?? {
    idPattern: fallbackPatternId, idType: null, panels: [],
  }, options);
  if (!selection) return null;
  const requiresLites = getMuntinInputMode(options.patterns.find((pattern) => pattern.id === selection.idPattern)) === "GRID";

  return {
    ...selection,
    panels: requiresLites ? buildDefaultPanelsFromLayout(
      windowWallLayout === undefined ? config.muntinLayout : windowWallLayout,
      selection.panels,
      windowWallLayout !== undefined,
    ) : [],
  };
}

function ColorSelectOption({
  label,
  hexCode,
}: {
  label: string;
  hexCode: string;
}) {
  return (
    <span className="flex min-w-0 items-center gap-2">
      <span
        aria-hidden="true"
        className="size-4 shrink-0 rounded-sm border border-slate-300 shadow-sm"
        style={{ backgroundColor: hexCode }}
      />
      <span className="truncate">{label}</span>
    </span>
  );
}

export interface PieceFormProps {
  locale?: CompanyLocale;
  initialData: PieceFormValues;
  onSubmit: (data: PieceFormValues) => void | Promise<void>;
  onCancel: () => void;
  index: number;

  productsWithBrands: ProductWithBrands[];
  systemsWithConfigs: SystemWithConfigs[];
  frameColors: FrameColor[];
  crystals: Crystal[];
  tints: Tint[];
  coatings: Coating[];
  privacies: Privacy[];
  muntinPatterns: MuntinPattern[];
  muntinTypes: MuntinType[];

  canUseCustomerPricing: boolean;
  estimateId?: number;
  estimateFrameColorId?: number | null;
  onCalculate?: (data: CalculatePiecePayload) => Promise<CalculatedPiece>;
  startUnlocked?: boolean;
  lockQuantity?: boolean;
  lockDealerMarkup?: boolean;
  existingDesignContext?: ExistingGarageDesignContext;
}

export function PieceForm({
  locale = "en",
  onSubmit,
  onCancel,
  initialData,
  index,
  startUnlocked = false,
  ...props
}: PieceFormProps) {
  const t = (text: string) => pieceFormText(locale, text);
  const languageRef = useRef(locale);
  useLayoutEffect(() => { languageRef.current = locale; }, [locale]);
  // Una promoción de 100% también tiene resultados calculados.
  const hasInitialResults =
    Number(initialData.price) > 0 ||
    (!!initialData.promotionSnapshot && Number(initialData.regularPrice) > 0);

  const {
    control,
    register,
    handleSubmit,
    setValue,
    setError,
    clearErrors,
    getFieldState,
    getValues,
    trigger,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<PieceFormInputValues>({
    defaultValues: {
      ...initialData,
      idProd: initialData.idProd,
      idBrand: initialData.idBrand,
      idSyst: initialData.idSyst,
      idDesign: initialData.idDesign ?? null,
      idDesignColor: initialData.idDesignColor ?? null,
      frameColorBeforeDesignId: initialData.frameColorBeforeDesignId ?? null,
      designSnapshot: initialData.designSnapshot ?? null,
      idDoorDesign: initialData.idDoorDesign ?? null,
      doorDesignSnapshot: initialData.doorDesignSnapshot ?? null,
      width: initialData.width ?? "",
      height: initialData.height ?? "",
      heightLeft: initialData.heightLeft ?? "",
      heightRight: initialData.heightRight ?? "",
      legHeight: initialData.legHeight ?? "",
      sashHeight: initialData.sashHeight ?? "",
      windowHeight: initialData.windowHeight ?? "",
      doorWidth: initialData.doorWidth ?? "",
      doorHeight: initialData.doorHeight ?? "",
      leftSideliteWidth: initialData.leftSideliteWidth ?? "",
      rightSideliteWidth: initialData.rightSideliteWidth ?? "",
      leftPanels: initialData.leftPanels ?? null,
      rightPanels: initialData.rightPanels ?? null,
      panelCount: initialData.panelCount ?? null,
      horizontalHeights: initialData.horizontalHeights ?? null,
      muntin: initialData.idDoorDesign ? null : initialData.muntin ?? null,
      rate: initialData.rate ?? 0,
      price: initialData.price ?? 0,
      subtotal: initialData.subtotal ?? 0,
      dealerMarkup: initialData.dealerMarkup ?? 0,
      total: initialData.total ?? 0,
      netProfitD: initialData.netProfitD ?? 0,
      customerPrice: initialData.customerPrice ?? 0,
      customerSubtotal: initialData.customerSubtotal ?? 0,
      dpPosPsf: initialData.dpPosPsf ?? null,
      dpNegPsf: initialData.dpNegPsf ?? null,
      highBottom: initialData.highBottom ?? false,
      highBottomPercent: initialData.highBottomPercent ?? null,
    },
  });

  const latestCalculationRef = useRef(0);
  const calculationValuesVersionRef = useRef(0);
  const [designEnabled, setDesignEnabled] = useState(Boolean(initialData.idDesign || initialData.idDesignColor));

  useLayoutEffect(() => {
    // Observe real value changes, including nested setValue edits and changes
    // reverted before a render. Blur/validation notifications alone do not count.
    let snapshot = JSON.stringify(getValues());
    const subscription = watch(() => {
      const next = JSON.stringify(getValues());
      if (next !== snapshot) {
        snapshot = next;
        calculationValuesVersionRef.current++;
      }
    });
    return () => {
      // A different piece, calculation context or unmount invalidates pending work.
      latestCalculationRef.current++;
      subscription.unsubscribe();
    };
  }, [
    getValues,
    watch,
    initialData.id,
    props.estimateId,
    props.onCalculate,
    props.canUseCustomerPricing,
    props.productsWithBrands,
    props.systemsWithConfigs,
    props.frameColors,
    props.crystals,
    props.tints,
    props.coatings,
    props.privacies,
    props.muntinPatterns,
    props.muntinTypes,
    props.existingDesignContext,
  ]);

  const [isLocked, setIsLocked] = useState(
    startUnlocked ? false : hasInitialResults,
  );

  const [activeAccordionItems, setActiveAccordionItems] = useState<string[]>(
    [],
  );
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [resultsScrollRequest, setResultsScrollRequest] = useState(0);

  useEffect(() => {
    if (!resultsScrollRequest) return;

    let canceled = false;
    const frame = window.requestAnimationFrame(async () => {
      const container = scrollContainerRef.current;
      const results = resultsRef.current;
      if (!container || !results) return;

      // Results must finish expanding before the scroll range is measured.
      await Promise.allSettled(
        results.getAnimations({ subtree: true }).map((animation) => animation.finished),
      );
      if (
        canceled ||
        resultsScrollRequest !== latestCalculationRef.current ||
        results.dataset.state !== "open"
      ) return;

      container.scrollTo({
        top:
          container.scrollTop +
          results.getBoundingClientRect().top -
          container.getBoundingClientRect().top -
          8,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    });

    return () => {
      canceled = true;
      window.cancelAnimationFrame(frame);
    };
  }, [resultsScrollRequest]);

  const [hasPendingDealerMarkup, setHasPendingDealerMarkup] = useState(false);
  const [dimensionPolicies, setDimensionPolicies] = useState<PolicyListItem[]>(
    [],
  );
  const [isLoadingDimensionPolicies, setIsLoadingDimensionPolicies] =
    useState(false);

  const pieceValues = useWatch({ control });
  const { idProd, idConf, width, height, price } = pieceValues;
  const originalUnitPrice =
    pieceValues.promotionSnapshot && pieceValues.regularPrice != null
      ? Number(pieceValues.regularPrice)
      : undefined;
  const originalCustomerUnitPrice =
    pieceValues.promotionSnapshot && pieceValues.regularCustomerPrice != null
      ? Number(pieceValues.regularCustomerPrice)
      : undefined;
  const originalLinePrice =
    originalUnitPrice == null || pieceValues.regularSubtotal == null
      ? undefined
      : Number(pieceValues.regularSubtotal);
  const originalCustomerLinePrice =
    originalCustomerUnitPrice == null || pieceValues.regularCustomerSubtotal == null
      ? undefined
      : Number(pieceValues.regularCustomerSubtotal);
  const hasResults =
    Number(price || 0) > 0 ||
    (originalUnitPrice != null && originalUnitPrice > 0);
  const currentMuntin = pieceValues.muntin ?? null;

  const selectedProduct = useMemo(() => {
    if (!idProd) {
      return null;
    }

    return (
      props.productsWithBrands.find(
        (product) => product.id === Number(idProd),
      ) ?? null
    );
  }, [idProd, props.productsWithBrands]);

  const isLinearMaterial = selectedProduct?.kind === "LINEAR_MATERIAL";
  const hasDoorDesign = !!pieceValues.idDoorDesign;
  const muntinAllowed = !isLinearMaterial && selectedProduct?.allowMuntin !== false && !hasDoorDesign;

  const [brandId, systemId] = useWatch({
    control,
    name: ["idBrand", "idSyst"],
  });

  const initialDesignSelection = props.existingDesignContext
    ? { ...initialData, ...props.existingDesignContext, preserveExistingDesign: true }
    : initialData;
  const currentDesignSelection = { idProd: Number(idProd), idBrand: Number(brandId), idSyst: Number(systemId),
    idDesign: pieceValues.idDesign, idDesignColor: pieceValues.idDesignColor, designSnapshot: getValues("designSnapshot") };
  const retainedGarageDesign = isRetainedGarageDesign(currentDesignSelection, initialDesignSelection);

  const availableBrands = useMemo(() => {
    if (!idProd) return [];

    const selectedProduct = props.productsWithBrands.find(
      (p) => p.id === Number(idProd),
    );

    if (!selectedProduct) return [];

    return selectedProduct.brandProducts
      .map((bp) => bp.brand)
      .filter((brand) =>
        props.systemsWithConfigs.some(
          (system) =>
            system.isActive === true &&
            system.idProduct === Number(idProd) &&
            system.idBrand === brand.id,
        ),
      );
  }, [idProd, props.productsWithBrands, props.systemsWithConfigs]);

  useEffect(() => {
    if (isLocked || !selectedProduct || retainedGarageDesign) return;

    const currentBrandId = Number(brandId || 0);
    const currentBrandIsAvailable = availableBrands.some(
      (brand) => brand.id === currentBrandId,
    );

    if (currentBrandIsAvailable) return;

    const defaultBrandAssociation = selectedProduct.brandProducts.find(
      (association) =>
        association.isDefault === true &&
        association.brand.isActive === true &&
        availableBrands.some((brand) => brand.id === association.brand.id),
    );
    const nextBrandId = defaultBrandAssociation?.brand.id ?? 0;

    if (currentBrandId === nextBrandId) return;

    if (designEnabled) changeGarageDesign(false, null, null, true);
    setValue("idBrand", nextBrandId, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue("idSyst", 0, { shouldDirty: true, shouldValidate: false });
    setValue("idConf", 0, { shouldDirty: true, shouldValidate: false });
  }, [isLocked, selectedProduct, brandId, availableBrands, setValue, retainedGarageDesign, designEnabled]);

  const availableSystems = useMemo(() => {
    if (!idProd || !brandId) return [];

    return props.systemsWithConfigs
      .filter(
        (system) =>
          system.isActive === true &&
          system.idProduct === Number(idProd) &&
          system.idBrand === Number(brandId),
      )
      .sort(
        (left, right) =>
          left.sortOrder - right.sortOrder ||
          left.name.localeCompare(right.name) ||
          left.id - right.id,
      );
  }, [idProd, brandId, props.systemsWithConfigs]);

  useEffect(() => {
    if (isLocked || !idProd || !brandId || retainedGarageDesign) return;

    const currentSystemId = Number(systemId || 0);
    const currentSystemIsAvailable = availableSystems.some(
      (system) => system.id === currentSystemId,
    );

    if (currentSystemIsAvailable) return;

    const defaultSystem = availableSystems.find(
      (system) => system.isDefault === true,
    );
    const nextSystemId = defaultSystem?.id ?? 0;

    if (currentSystemId === nextSystemId) return;

    if (designEnabled) changeGarageDesign(false, null, null, true);
    setValue("idSyst", nextSystemId, {
      shouldDirty: true,
      shouldValidate: true,
    });
    setValue("idConf", 0, { shouldDirty: true, shouldValidate: false });
    setValue("idCryst", 0, { shouldDirty: true, shouldValidate: false });
    setValue("idReinforcementOption", null, { shouldDirty: true });
  }, [isLocked, idProd, brandId, systemId, availableSystems, setValue, retainedGarageDesign, designEnabled]);

  const selectedSystem = useMemo(() => {
    if (!systemId) return null;

    return (
      props.systemsWithConfigs.find((s) => s.id === Number(systemId)) ?? null
    );
  }, [systemId, props.systemsWithConfigs]);

  const garageDesignAllowed = selectedProduct?.diagramFamily === "GARAGE_DOOR" && selectedSystem?.allowDesign === true;
  const garageDesignOptions = availableGarageDesignOptions(selectedSystem);
  const designPairError = garageDesignSelectionError({
    enabled: designEnabled, piece: currentDesignSelection, initial: initialDesignSelection,
    diagramFamily: selectedProduct?.diagramFamily, system: selectedSystem,
  });
  const selectedGarageDesign = pieceGarageDesign({
    ...currentDesignSelection,
    designSnapshot: currentDesignSelection.designSnapshot ?? (retainedGarageDesign ? initialDesignSelection.designSnapshot : null),
  }, selectedSystem);
  const hasSolidGarageDesign = designEnabled && pieceHasSolidGarageDesign({
    ...currentDesignSelection,
    designSnapshot: currentDesignSelection.designSnapshot ?? (retainedGarageDesign ? initialDesignSelection.designSnapshot : null),
  }, selectedSystem);

  const changeGarageDesign = (enabled: boolean, idDesign: number | null, idDesignColor: number | null, resetContext = false) => {
    latestCalculationRef.current++;
    if (resetContext) {
      setValue("frameColorBeforeDesignId", null, { shouldDirty: true });
      // A different product or series must select its own available ordinary frame.
      if (designEnabled) setValue("idFC", 0, { shouldDirty: true, shouldValidate: true });
    } else if (enabled && !designEnabled) {
      setValue("frameColorBeforeDesignId", positiveFrameColorId(getValues("idFC")), { shouldDirty: true });
    } else if (!enabled && designEnabled) {
      const restored = restoreFrameColorAfterDesign({
        previousFrameColorId: getValues("frameColorBeforeDesignId"),
        estimateFrameColorId: props.estimateFrameColorId,
        systemDefaultFrameColorId: selectedSystem?.systemFrameColors?.find(item => item.isDefault)?.idFrameColor,
        availableFrameColors,
      });
      setValue("idFC", restored?.id ?? 0, { shouldDirty: true, shouldValidate: true });
      setValue("frameColorBeforeDesignId", null, { shouldDirty: true });
      toast.info(restored
        ? locale === "es"
          ? `Se quitó el diseño. El color del marco ahora es ${restored.color}. Vuelve a calcular la pieza.`
          : `Design removed. Frame color is now ${restored.color}. Recalculate the piece.`
        : t("Design removed. Select a frame color before calculating."));
    }
    setDesignEnabled(enabled);
    setValue("idDesign", idDesign, { shouldDirty: true });
    setValue("idDesignColor", idDesignColor, { shouldDirty: true });
    setValue("designSnapshot", null, { shouldDirty: true });
    setIsLocked(false);
    setResultsScrollRequest(0);
    setActiveAccordionItems(items => items.filter(item => item !== "item-results"));
  };

  const availableFrameColors = useMemo(() => {
    return [...(selectedSystem?.systemFrameColors ?? [])]
      .sort(
        (left, right) =>
          (left.sortOrder ?? 0) - (right.sortOrder ?? 0) ||
          left.frameColor.color.localeCompare(right.frameColor.color) ||
          left.idFrameColor - right.idFrameColor,
      )
      .map((item) => item.frameColor)
      .filter((color) => color && color.isActive !== false);
  }, [selectedSystem]);

  const garageFrameSelection = garageDesignFrameSelection({
    enabled: designEnabled,
    piece: { ...currentDesignSelection,
      designSnapshot: currentDesignSelection.designSnapshot ?? (retainedGarageDesign ? initialDesignSelection.designSnapshot : null) },
    system: selectedSystem,
    frameColors: availableFrameColors,
  });
  const designSelectionError = designPairError ?? garageFrameSelection.error;

  // The linked frame is the actual pricing/persistence selection, including
  // legacy pieces whose earlier design snapshot did not capture a frame ID.
  useLayoutEffect(() => {
    if (!designEnabled) return;
    const nextFrameColorId = garageFrameSelection.idFrameColor ?? 0;
    if (Number(getValues("idFC")) === nextFrameColorId) return;
    latestCalculationRef.current++;
    setValue("idFC", nextFrameColorId, { shouldDirty: true, shouldValidate: true });
    setIsLocked(false);
    setResultsScrollRequest(0);
    setActiveAccordionItems(items => items.filter(item => item !== "item-results"));
  }, [designEnabled, garageFrameSelection.idFrameColor, pieceValues.idFC, getValues, setValue]);

  // Catalog refreshes invalidate a calculation when its design or linked frame
  // is no longer available instead of substituting an unrelated pricing color.
  useEffect(() => {
    if (!designSelectionError) return;
    latestCalculationRef.current++;
    setIsLocked(false);
    setResultsScrollRequest(0);
    setActiveAccordionItems(items => items.includes("item-results") ? items.filter(item => item !== "item-results") : items);
  }, [designSelectionError]);

  useEffect(() => {
    if (isLocked || !selectedSystem || designEnabled) return;

    const currentFrameColorId = Number(getValues("idFC") || 0);
    const currentFrameColorIsAvailable = availableFrameColors.some(
      (frameColor) => frameColor.id === currentFrameColorId,
    );

    // No sobrescribimos el default del Estimate ni una selección manual válida.
    if (currentFrameColorIsAvailable) return;

    const nextFrameColorId = restoreFrameColorAfterDesign({
      estimateFrameColorId: props.estimateFrameColorId,
      systemDefaultFrameColorId: selectedSystem.systemFrameColors?.find(item => item.isDefault)?.idFrameColor,
      availableFrameColors,
    })?.id ?? 0;

    if (currentFrameColorId === nextFrameColorId) return;

    setValue("idFC", nextFrameColorId, {
      shouldDirty: true,
      shouldValidate: true,
    });
  }, [
    isLocked,
    designEnabled,
    selectedSystem,
    availableFrameColors,
    props.estimateFrameColorId,
    getValues,
    setValue,
  ]);

  const availableTints = useMemo(() => {
    const selectedBrandId = Number(brandId || 0);
    if (!selectedBrandId || isLinearMaterial) return [];

    return props.tints
      .filter(
        (tint) =>
          tint.isActive === true &&
          (tint.brandTints ?? []).some(
            (association) => association.idBrand === selectedBrandId,
          ),
      )
      .sort((left, right) => {
        const leftAssociation = (left.brandTints ?? []).find(
          (association) => association.idBrand === selectedBrandId,
        );
        const rightAssociation = (right.brandTints ?? []).find(
          (association) => association.idBrand === selectedBrandId,
        );

        return (
          (leftAssociation?.sortOrder ?? Number.MAX_SAFE_INTEGER) -
            (rightAssociation?.sortOrder ?? Number.MAX_SAFE_INTEGER) ||
          left.color.localeCompare(right.color) ||
          left.id - right.id
        );
      });
  }, [brandId, isLinearMaterial, props.tints]);

  const availableCoatings = useMemo(() => {
    const selectedBrandId = Number(brandId || 0);
    if (!selectedBrandId || isLinearMaterial) return [];

    return props.coatings
      .filter(
        (coating) =>
          coating.isActive === true &&
          (coating.brandCoatings ?? []).some(
            (association) => association.idBrand === selectedBrandId,
          ),
      )
      .sort((left, right) => {
        const leftAssociation = (left.brandCoatings ?? []).find(
          (association) => association.idBrand === selectedBrandId,
        );
        const rightAssociation = (right.brandCoatings ?? []).find(
          (association) => association.idBrand === selectedBrandId,
        );

        return (
          (leftAssociation?.sortOrder ?? Number.MAX_SAFE_INTEGER) -
            (rightAssociation?.sortOrder ?? Number.MAX_SAFE_INTEGER) ||
          left.name.localeCompare(right.name) ||
          left.id - right.id
        );
      });
  }, [brandId, isLinearMaterial, props.coatings]);

  const availablePrivacies = useMemo(() => {
    const selectedBrandId = Number(brandId || 0);
    if (!selectedBrandId || isLinearMaterial) return [];

    return props.privacies
      .filter(
        (privacy) =>
          privacy.isActive === true &&
          (privacy.brandPrivacies ?? []).some(
            (association) => association.idBrand === selectedBrandId,
          ),
      )
      .sort((left, right) => {
        const leftAssociation = (left.brandPrivacies ?? []).find(
          (association) => association.idBrand === selectedBrandId,
        );
        const rightAssociation = (right.brandPrivacies ?? []).find(
          (association) => association.idBrand === selectedBrandId,
        );

        return (
          (leftAssociation?.sortOrder ?? Number.MAX_SAFE_INTEGER) -
            (rightAssociation?.sortOrder ?? Number.MAX_SAFE_INTEGER) ||
          left.name.localeCompare(right.name) ||
          left.id - right.id
        );
      });
  }, [brandId, isLinearMaterial, props.privacies]);

  useEffect(() => {
    const selectedBrandId = Number(brandId || 0);
    if (!selectedBrandId || isLinearMaterial || hasSolidGarageDesign) return;

    const currentTintId = Number(getValues("idTint") || 0);
    const currentTintIsAvailable = availableTints.some(
      (tint) => tint.id === currentTintId,
    );

    if (!currentTintIsAvailable) {
      const defaultTint = availableTints.find((tint) =>
        (tint.brandTints ?? []).some(
          (association) =>
            association.idBrand === selectedBrandId && association.isDefault,
        ),
      );

      setValue("idTint", defaultTint?.id ?? 0, {
        shouldDirty: true,
        shouldValidate: true,
      });
    }

    const currentCoatingId = Number(getValues("idCoat") || 0);
    const currentCoatingIsAvailable = availableCoatings.some(
      (coating) => coating.id === currentCoatingId,
    );

    if (!currentCoatingIsAvailable) {
      const defaultCoating = availableCoatings.find((coating) =>
        (coating.brandCoatings ?? []).some(
          (association) =>
            association.idBrand === selectedBrandId && association.isDefault,
        ),
      );

      setValue("idCoat", defaultCoating?.id ?? 0, {
        shouldDirty: true,
        shouldValidate: true,
      });
    }

    const currentPrivacyId = Number(getValues("idPrivacy") || 0);
    const currentPrivacyIsAvailable = availablePrivacies.some(
      (privacy) => privacy.id === currentPrivacyId,
    );

    if (!currentPrivacyIsAvailable) {
      const defaultPrivacy = availablePrivacies.find((privacy) =>
        (privacy.brandPrivacies ?? []).some(
          (association) =>
            association.idBrand === selectedBrandId && association.isDefault,
        ),
      );

      setValue("idPrivacy", defaultPrivacy?.id ?? 0, {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
  }, [
    brandId,
    isLinearMaterial,
    hasSolidGarageDesign,
    availableTints,
    availableCoatings,
    availablePrivacies,
    getValues,
    setValue,
  ]);

  const selectedFrameColor =
    availableFrameColors.find(
      (frameColor) => frameColor.id === Number(pieceValues.idFC),
    ) ?? props.frameColors.find((frameColor) => frameColor.id === Number(pieceValues.idFC)) ?? null;
  const selectedFrameColorHex = designEnabled
    ? selectedGarageDesign?.color.hexCode ?? null
    : selectedFrameColor?.hexCode ?? null;

  const selectedTintHex =
    props.tints.find((tint) => tint.id === Number(pieceValues.idTint))
      ?.hexCode ?? null;

  const selectedCoating =
    props.coatings.find(
      (coating) => coating.id === Number(pieceValues.idCoat),
    ) ?? null;

  const selectedCoatingAssociation = selectedCoating?.brandCoatings?.find(
    (association) => association.idBrand === Number(brandId || 0),
  );

  const hasCoating = !hasSolidGarageDesign && selectedCoatingAssociation?.surchargeEnabled === true;

  const selectedPrivacy =
    props.privacies.find(
      (privacy) => privacy.id === Number(pieceValues.idPrivacy),
    ) ?? null;

  const selectedPrivacyAssociation = selectedPrivacy?.brandPrivacies?.find(
    (association) => association.idBrand === Number(brandId || 0),
  );

  const hasPrivacy = !hasSolidGarageDesign && selectedPrivacyAssociation?.surchargeEnabled === true;

  const availableSysConfs = useMemo<SystemConfigLink[]>(() => {
    return [
      ...((selectedSystem?.sysconfs ?? []) as SystemConfigLink[]).filter(
        (sc) => !!sc?.config,
      ),
    ].sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) {
        return a.sortOrder - b.sortOrder;
      }

      return a.config.conf.localeCompare(b.config.conf);
    });
  }, [selectedSystem]);

  const systemCrystalOptions = useMemo(() => {
    return (selectedSystem?.systemCrystals ?? [])
      .map((item) => item.crystal)
      .filter((crystal): crystal is Crystal => !!crystal);
  }, [selectedSystem]);

  const availableConfigs = useMemo(() => {
    return availableSysConfs
      .map((sc) => sc.config)
      .filter((c): c is Config => Boolean(c) && c.isActive === true);
  }, [availableSysConfs]);

  useEffect(() => {
    if (!selectedSystem) return;

    const currentConfigId = Number(idConf || 0);

    const currentConfigIsAvailable =
      currentConfigId > 0 &&
      availableSysConfs.some(
        (sysConf) =>
          sysConf.idConfig === currentConfigId &&
          sysConf.config?.isActive === true,
      );

    // Conserva una configuración válida existente,
    // especialmente cuando se edita una pieza.
    if (currentConfigIsAvailable) return;

    const defaultConfigId = Number(selectedSystem.defaultConfigId || 0);

    const defaultConfigIsAvailable =
      defaultConfigId > 0 &&
      availableSysConfs.some(
        (sysConf) =>
          sysConf.idConfig === defaultConfigId &&
          sysConf.config?.isActive === true,
      );

    const nextConfigId = defaultConfigIsAvailable ? defaultConfigId : 0;

    if (currentConfigId === nextConfigId) return;

    setValue("idConf", nextConfigId, {
      shouldDirty: true,
      shouldValidate: true,
    });
  }, [systemId, idConf, selectedSystem, availableSysConfs, setValue]);

  const groupedConfigs = useMemo(() => {
    const uncategorized: Config[] = [];
    const groups = new Map<
      string,
      {
        key: string;
        name: string;
        sortOrder: number;
        configs: Config[];
      }
    >();

    for (const config of availableConfigs) {
      const category = config.category;

      if (!category?.id || !category.name) {
        uncategorized.push(config);
        continue;
      }

      const key = String(category.id);

      if (!groups.has(key)) {
        groups.set(key, {
          key,
          name: category.name,
          sortOrder: Number(category.sortOrder ?? 0),
          configs: [],
        });
      }

      groups.get(key)!.configs.push(config);
    }

    const orderByConfigId = new Map(
      availableSysConfs.map((sysConf) => [sysConf.idConfig, sysConf.sortOrder]),
    );

    const sortConfigs = (items: Config[]) =>
      [...items].sort((a, b) => {
        const orderA = orderByConfigId.get(a.id) ?? Number.MAX_SAFE_INTEGER;

        const orderB = orderByConfigId.get(b.id) ?? Number.MAX_SAFE_INTEGER;

        if (orderA !== orderB) {
          return orderA - orderB;
        }

        return a.conf.localeCompare(b.conf);
      });

    return {
      hasCategories: groups.size > 0,
      uncategorized: sortConfigs(uncategorized),
      groups: Array.from(groups.values())
        .map((group) => ({
          ...group,
          configs: sortConfigs(group.configs),
        }))
        .sort((a, b) => {
          if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
          return a.name.localeCompare(b.name);
        }),
    };
  }, [availableConfigs, availableSysConfs]);

  const selectedConfig = useMemo(() => {
    if (!idConf) return null;
    return availableConfigs.find((c) => c.id === Number(idConf)) ?? null;
  }, [idConf, availableConfigs]);

  const fixedShape = useMemo(() => selectedProduct?.diagramFamily === "FIXED_SHAPE" && selectedConfig
    ? resolveFixedWindowSelection(selectedConfig.conf, selectedConfig.diagramSpec)?.shape
    : undefined, [selectedProduct, selectedConfig]);

  // Either height, or a switch of handedness, can resolve a cross-field error.
  useEffect(() => {
    for (const field of ["heightLeft", "heightRight"] as const) {
      if (getFieldState(field).error?.type === "halfEyebrow") clearErrors(field);
    }
  }, [pieceValues.heightLeft, pieceValues.heightRight, fixedShape, clearErrors, getFieldState]);

  const selectedSysConf = useMemo(() => {
    if (!idConf) return null;
    return (
      availableSysConfs.find((sc) => sc.config?.id === Number(idConf)) ?? null
    );
  }, [idConf, availableSysConfs]);

  const doorDesignOptions = selectedProduct?.diagramFamily === "FRENCH_DOOR" && selectedSystem?.allowDesign && selectedSysConf?.doorDesignKind
    ? (selectedSystem.doorDesigns ?? []).filter(design => design.kind === selectedSysConf.doorDesignKind)
    : [];
  const currentDoorDesign = selectedDoorDesign(pieceValues.idDoorDesign, Number(systemId), Number(idConf),
    doorDesignOptions, getValues("doorDesignSnapshot"));
  const doorDesignError = hasDoorDesign && !currentDoorDesign
    ? "Select an available door design or No design before calculating." : null;
  const previousDoorContext = useRef(`${initialData.idProd}:${initialData.idBrand}:${initialData.idSyst}:${initialData.idConf}`);

  useLayoutEffect(() => {
    const context = `${idProd}:${brandId}:${systemId}:${idConf}`;
    if (previousDoorContext.current === context) return;
    previousDoorContext.current = context;
    if (getValues("idDoorDesign") != null) {
      setValue("idDoorDesign", null, { shouldDirty: true });
      setValue("doorDesignSnapshot", null, { shouldDirty: true });
    }
  }, [idProd, brandId, systemId, idConf, getValues, setValue]);

  function changeDoorDesign(id: number | null) {
    if (isLocked || id === getValues("idDoorDesign")) return;
    latestCalculationRef.current++;
    setValue("idDoorDesign", id, { shouldDirty: true });
    const original = initialData.doorDesignSnapshot;
    const retained = original?.id === id && original.systemId === Number(systemId) && original.configId === Number(idConf);
    setValue("doorDesignSnapshot", retained ? original : null, { shouldDirty: true });
    if (id != null) setValue("muntin", null, { shouldDirty: true });
    setResultsScrollRequest(0);
    setActiveAccordionItems(items => items.filter(item => item !== "item-results"));
  }

  const isWindowWall = selectedSysConf?.dimensionMode === "WINDOW_WALL";

  const windowWallMuntinLayout = useMemo(() => {
    if (!isWindowWall) return undefined;
    return buildWindowWallMuntinLayout();
  }, [isWindowWall]);

  const hasMuntinLayout = useMemo(() => {
    // Window Wall repeats one grid across all glass panels, independently of
    // its dimensions and the static configuration layout.
    if (isWindowWall) return true;
    return (
      Array.isArray(selectedConfig?.muntinLayout) &&
      selectedConfig.muntinLayout.length > 0
    );
  }, [selectedConfig, isWindowWall]);

  const muntinOptions = useMemo(
    () => getMuntinOptions(selectedSysConf, props.muntinPatterns, props.muntinTypes, hasMuntinLayout,
      Number(pieceValues.idCryst || 0), Number(currentMuntin?.idPattern || 0), muntinAllowed),
    [selectedSysConf, props.muntinPatterns, props.muntinTypes, hasMuntinLayout, pieceValues.idCryst, currentMuntin?.idPattern, muntinAllowed],
  );
  const activeMuntinPatterns = muntinOptions.patterns;
  const activeMuntinTypes = muntinOptions.types;

  const defaultMuntinPattern = useMemo(
    () => activeMuntinPatterns.find((p) => p.isDefault) ?? null,
    [activeMuntinPatterns],
  );

  const defaultFullViewPattern = muntinOptions.fullViewPattern;

  const selectedConfigUnavailable =
    selectedSysConf?.isSelectableInEstimate === false;

  const dimensionMode = selectedSysConf?.dimensionMode ?? "STANDARD";
  const isStandardDimensionMode = dimensionMode === "STANDARD";

  const fixedPanelCount = useMemo(() => {
    if (selectedConfig?.fixedPanelCount == null) return null;

    const value = Number(selectedConfig.fixedPanelCount);

    return Number.isInteger(value) && value >= 1 ? value : null;
  }, [selectedConfig?.fixedPanelCount]);

  const dimensionRequirements = useMemo<PieceDimensionRequirements>(() => {
    if (isLinearMaterial) {
      return {
        requiresWidth: !!selectedSysConf?.requiresWidth,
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
      };
    }

    if (isStandardDimensionMode) {
      return {
        requiresWidth: !!selectedConfig?.requiresWidth,
        requiresHeight: !!selectedConfig?.requiresHeight,
        requiresHeightLeft: !!selectedConfig?.requiresHeightLeft,
        requiresHeightRight: !!selectedConfig?.requiresHeightRight,
        requiresLegHeight: !!selectedConfig?.requiresLegHeight,
        requiresSashHeight: !!selectedConfig?.requiresSashHeight,
        requiresWindowHeight: !!selectedConfig?.requiresWindowHeight,

        requiresDoorWidth: false,
        requiresDoorHeight: false,
        requiresLeftSideliteWidth: false,
        requiresRightSideliteWidth: false,
        requiresLeftPanels: false,
        requiresRightPanels: false,
        requiresPanelCount:
          fixedPanelCount !== null || !!selectedSysConf?.requiresPanelCount,
        requiresHorizontalHeights: false,
      };
    }

    return {
      requiresWidth: !!selectedSysConf?.requiresWidth,
      requiresHeight: !!selectedSysConf?.requiresHeight,
      requiresHeightLeft: !!selectedSysConf?.requiresHeightLeft,
      requiresHeightRight: !!selectedSysConf?.requiresHeightRight,

      // Estos tres campos pertenecen exclusivamente a Config + STANDARD.
      requiresLegHeight: false,
      requiresSashHeight: false,
      requiresWindowHeight: false,

      requiresDoorWidth: !!selectedSysConf?.requiresDoorWidth,
      requiresDoorHeight: !!selectedSysConf?.requiresDoorHeight,
      requiresLeftSideliteWidth: !!selectedSysConf?.requiresLeftSideliteWidth,
      requiresRightSideliteWidth: !!selectedSysConf?.requiresRightSideliteWidth,
      requiresLeftPanels: !!selectedSysConf?.requiresLeftPanels,
      requiresRightPanels: !!selectedSysConf?.requiresRightPanels,
      requiresPanelCount:
        fixedPanelCount !== null || !!selectedSysConf?.requiresPanelCount,
      requiresHorizontalHeights: !!selectedSysConf?.requiresHorizontalHeights,
    };
  }, [
    isStandardDimensionMode,
    selectedConfig,
    selectedSysConf,
    isLinearMaterial,
    fixedPanelCount,
  ]);

  const requiresManualPanelCount =
    dimensionRequirements.requiresPanelCount && fixedPanelCount === null;

  const screenAllowed = isLinearMaterial
    ? false
    : (selectedSysConf?.allowScreen ?? false);

  const highBottomAllowed = isLinearMaterial
    ? false
    : selectedSystem?.allowHighBottom === true;
  const showHighBottom = highBottomAllowed && pieceValues.highBottom === true;
  const requiresSashHeight = dimensionRequirements.requiresSashHeight === true;

  const requiresWindowHeight =
    dimensionRequirements.requiresWindowHeight === true;

  const widthLabel = usesOpeningWidth({
    dimensionMode,
    requiresDoorWidth: dimensionRequirements.requiresDoorWidth,
  })
    ? "Opening Width"
    : "Width";

  const heightLabel = requiresWindowHeight
    ? "Open Height"
    : dimensionRequirements.requiresDoorHeight
      ? "Opening Height"
      : "Height";

  useEffect(() => {
    if (!selectedConfig || !selectedSysConf) return;

    if (fixedPanelCount !== null) {
      const currentPanelCount = Number(getValues("panelCount"));

      if (currentPanelCount !== fixedPanelCount) {
        setValue("panelCount", fixedPanelCount, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
    }

    for (const [field, requirement] of STRING_DIMENSION_FIELDS) {
      const current = getValues(field);

      if (
        !dimensionRequirements[requirement] &&
        current !== "" &&
        current != null
      ) {
        setValue(field, "", {
          shouldDirty: true,
          shouldValidate: false,
        });
      }
    }

    for (const [field, requirement] of NUMBER_DIMENSION_FIELDS) {
      const current = getValues(field);

      if (!dimensionRequirements[requirement] && current != null) {
        setValue(field, null, {
          shouldDirty: true,
          shouldValidate: false,
        });
      }
    }

    const currentHorizontalHeights = getValues("horizontalHeights");

    if (
      !dimensionRequirements.requiresHorizontalHeights &&
      currentHorizontalHeights != null
    ) {
      setValue("horizontalHeights", null, {
        shouldDirty: true,
        shouldValidate: false,
      });
    }
  }, [
    selectedConfig,
    selectedSysConf,
    dimensionRequirements,
    fixedPanelCount,
    getValues,
    setValue,
  ]);

  useEffect(() => {
    if (!highBottomAllowed) {
      if (getValues("highBottom")) {
        setValue("highBottom", false, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }

      if (getValues("highBottomPercent") != null) {
        setValue("highBottomPercent", null, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
    }
  }, [highBottomAllowed, getValues, setValue]);

  const availableActiveOptions = useMemo(
    () =>
      (selectedSysConf?.activeOptions ?? [])
        .map((item) => item.option)
        .filter(Boolean),
    [selectedSysConf],
  );

  const availablePreparationOptions = useMemo(
    () =>
      (selectedSysConf?.preparationOptions ?? [])
        .map((item) => item.option)
        .filter(Boolean),
    [selectedSysConf],
  );

  const selectedActiveOptionId = Number(pieceValues.idActiveOption);
  const selectedActiveOption = availableActiveOptions.find(
    (option) => option.id === selectedActiveOptionId,
  );
  const selectedActiveOptionName = selectedActiveOption?.name ?? null;

  const selectedPreparationOptionName =
    availablePreparationOptions.find(
      (option) => Number(option.id) === Number(pieceValues.idPreparationOption),
    )?.name ?? null;

  const availableSillOptions = useMemo(
    () =>
      (selectedSysConf?.sillOptions ?? [])
        .map((item) => item.option)
        .filter(Boolean),
    [selectedSysConf],
  );

  const availableReinforcementOptions = useMemo(
    () =>
      (selectedSysConf?.reinforcementOptions ?? [])
        .map((item) => item.option)
        .filter(Boolean),
    [selectedSysConf],
  );

  const reinforcementRequired = availableReinforcementOptions.length > 0;

  const selectedReinforcementOptionId =
    Number(pieceValues.idReinforcementOption || 0) || null;

  const dimensionPolicyReinforcementId = reinforcementRequired
    ? selectedReinforcementOptionId
    : null;

  useEffect(() => {
    if (isLinearMaterial) {
      setDimensionPolicies([]);
      setIsLoadingDimensionPolicies(false);
      return;
    }

    const idSystem = Number(systemId || 0);
    const idConfig = Number(idConf || 0);

    if (!idSystem || !idConfig) {
      setDimensionPolicies([]);
      return;
    }

    let cancelled = false;

    async function loadPolicies() {
      try {
        setIsLoadingDimensionPolicies(true);

        const policies = await getPolicies({
          idSystem,
          idConfig,
          activeOnly: true,
        });

        if (!cancelled) {
          setDimensionPolicies(policies);
        }
      } catch (error) {
        if (!cancelled) {
          setDimensionPolicies([]);
          toast.error(pieceFormMessage(languageRef.current, "Failed to load rated glass options."));
        }
      } finally {
        if (!cancelled) {
          setIsLoadingDimensionPolicies(false);
        }
      }
    }

    loadPolicies();

    return () => {
      cancelled = true;
    };
  }, [systemId, idConf, isLinearMaterial]);

  const allowedCrystalIds = useMemo(() => {
    return new Set(
      dimensionPolicies
        .filter(
          (policy) =>
            (policy.idReinforcementOption ?? null) ===
            dimensionPolicyReinforcementId,
        )
        .map((policy) => policy.idCrystal),
    );
  }, [dimensionPolicies, dimensionPolicyReinforcementId]);

  const availableCrystals = useMemo(() => {
    if (isLinearMaterial) {
      return [];
    }

    if (!systemId || !idConf) {
      return systemCrystalOptions;
    }

    if (isLoadingDimensionPolicies) {
      return [];
    }

    if (reinforcementRequired && !selectedReinforcementOptionId) {
      return [];
    }

    return systemCrystalOptions.filter((crystal) =>
      allowedCrystalIds.has(crystal.id),
    );
  }, [
    systemId,
    idConf,
    systemCrystalOptions,
    isLoadingDimensionPolicies,
    reinforcementRequired,
    selectedReinforcementOptionId,
    allowedCrystalIds,
    isLinearMaterial,
  ]);

  const selectedCrystalId = Number(pieceValues.idCryst || 0);

  const selectedCrystalUnavailable =
    !isLinearMaterial &&
    Boolean(systemId) &&
    Boolean(idConf) &&
    selectedCrystalId > 0 &&
    !isLoadingDimensionPolicies &&
    (!reinforcementRequired || Boolean(selectedReinforcementOptionId)) &&
    !availableCrystals.some((crystal) => crystal.id === selectedCrystalId);

  const crystalSelectOptions = useMemo(() => {
    if (!selectedCrystalUnavailable) {
      return availableCrystals;
    }

    const selectedCrystal =
      systemCrystalOptions.find(
        (crystal) => crystal.id === selectedCrystalId,
      ) ?? props.crystals.find((crystal) => crystal.id === selectedCrystalId);

    if (!selectedCrystal) {
      return availableCrystals;
    }

    return [
      selectedCrystal,
      ...availableCrystals.filter(
        (crystal) => crystal.id !== selectedCrystalId,
      ),
    ];
  }, [
    selectedCrystalUnavailable,
    selectedCrystalId,
    systemCrystalOptions,
    availableCrystals,
    props.crystals,
  ]);

  useEffect(() => {
    if (!systemId || !idConf) return;
    if (isLocked) return;
    if (isLoadingDimensionPolicies) return;

    // comentario en español: si la configuración usa reinforcement,
    // no tocamos el crystal hasta que el usuario tenga un reinforcement seleccionado.
    if (reinforcementRequired && !selectedReinforcementOptionId) return;

    const currentCrystalId = Number(getValues("idCryst") || 0);

    // Conserva una selección existente aunque temporalmente no esté disponible.
    // El usuario tendrá que escoger manualmente otra opción para recalcular.
    if (currentCrystalId > 0) {
      return;
    }

    if (availableCrystals.length === 0) {
      return;
    }

    const defaultCrystalId = Number(selectedSystem?.defaultCrystalId || 0);

    const defaultStillAllowed = availableCrystals.some(
      (crystal) => crystal.id === defaultCrystalId,
    );

    const nextCrystalId = defaultStillAllowed
      ? defaultCrystalId
      : availableCrystals[0]?.id || 0;

    setValue("idCryst", nextCrystalId, {
      shouldDirty: true,
      shouldValidate: true,
    });
  }, [
    systemId,
    idConf,
    isLinearMaterial,
    reinforcementRequired,
    selectedReinforcementOptionId,
    availableCrystals,
    selectedSystem?.defaultCrystalId,
    isLocked,
    isLoadingDimensionPolicies,
    getValues,
    setValue,
  ]);

  const hasOptionsSection =
    !isLinearMaterial &&
    (garageDesignAllowed || designEnabled || highBottomAllowed ||
      screenAllowed ||
      availableActiveOptions.length > 0 ||
      availablePreparationOptions.length > 0 ||
      availableSillOptions.length > 0 ||
      availableReinforcementOptions.length > 0);

  const selectedPattern = useMemo(() => {
    const patternId = Number(pieceValues.muntin?.idPattern || 0);
    if (!patternId) return null;
    return props.muntinPatterns.find((p) => p.id === patternId) ?? null;
  }, [pieceValues.muntin?.idPattern, props.muntinPatterns]);

  const patternRequiresLites = getMuntinInputMode(selectedPattern) === "GRID";
  const patternRequiresType = muntinPatternRequiresType(selectedPattern);
  const [muntinAvailabilityNotice, setMuntinAvailabilityNotice] = useState<string | null>(null);
  const previousMuntinContextRef = useRef(`${Number(initialData.idSyst || 0)}:${Number(initialData.idConf || 0)}:${Number(initialData.idCryst || 0)}`);
  const muntinContextChangedRef = useRef(false);
  const hasAmbiguousWindowWallMuntin = isWindowWall && patternRequiresLites
    && hasAmbiguousWindowWallMuntinPanels(windowWallMuntinLayout, currentMuntin?.panels);
  const initialMuntinAdjustedRef = useRef(false);

  useLayoutEffect(() => {
    const current = getValues("muntin");
    if (!muntinAllowed) {
      setMuntinAvailabilityNotice(null);
      if (current) {
        setValue("muntin", null, { shouldDirty: true });
        initialMuntinAdjustedRef.current = true;
        setIsLocked(false);
        setActiveAccordionItems((items) => items.filter((item) => item !== "item-results"));
      }
      return;
    }
    if (!selectedConfig || !selectedSysConf || isLinearMaterial) return;
    const context = `${Number(systemId || 0)}:${Number(idConf || 0)}:${Number(pieceValues.idCryst || 0)}`;
    if (previousMuntinContextRef.current !== context) muntinContextChangedRef.current = true;
    previousMuntinContextRef.current = context;
    if (!isMuntinSelectionAvailable(current, muntinOptions)) {
      if (!muntinContextChangedRef.current) {
        // Historical details remain intact until an explicit context/selection edit.
        setMuntinAvailabilityNotice("The saved muntin selection is unavailable for this glass and configuration. Select an available pattern before calculating again.");
        initialMuntinAdjustedRef.current = true;
        setIsLocked(false);
        setActiveAccordionItems((items) => items.includes("item-results")
          ? items.filter((item) => item !== "item-results") : items);
        return;
      }
      setMuntinAvailabilityNotice("The previous muntin selection is unavailable for this glass and configuration. Full View has been selected; review the selection and calculate again.");
    }
    const supported = normalizeMuntinSelection(current, muntinOptions);
    if (supported === (current ?? null) && !isWindowWall) return;
    const next = supported && getMuntinInputMode(muntinOptions.patterns.find((pattern) => pattern.id === supported.idPattern)) === "GRID"
      ? { ...supported, panels: buildDefaultPanelsFromLayout(
          isWindowWall ? windowWallMuntinLayout : selectedConfig.muntinLayout,
          supported.panels, isWindowWall,
        ) }
      : supported;
    const unchanged = JSON.stringify(next) === JSON.stringify(current ?? null);
    const requiresReconfiguration = isWindowWall && supported
      && getMuntinInputMode(muntinOptions.patterns.find((pattern) => pattern.id === supported.idPattern)) === "GRID"
      && hasAmbiguousWindowWallMuntinPanels(windowWallMuntinLayout, supported.panels);
    if (unchanged && !requiresReconfiguration) return;
    initialMuntinAdjustedRef.current = true;
    if (!unchanged) setValue("muntin", next, { shouldDirty: true });
    // A permitted replacement can carry a different price. Require Calculate
    // before submitting it; the existing value watcher invalidates pending work.
    setIsLocked(false);
    setActiveAccordionItems((items) => items.includes("item-results")
      ? items.filter((item) => item !== "item-results") : items);
  }, [currentMuntin, selectedConfig, selectedSysConf, isLinearMaterial, isWindowWall, muntinAllowed,
    windowWallMuntinLayout, muntinOptions, getValues, setValue, systemId, idConf, pieceValues.idCryst]);

  const dealerMarkupField = register("dealerMarkup", {
    valueAsNumber: true,
    min: 0,
  });

  const previousSysConfKeyRef = useRef(
    Number(initialData.idSyst || 0) && Number(initialData.idConf || 0)
      ? `${Number(initialData.idSyst)}:${Number(initialData.idConf)}`
      : "",
  );

  useEffect(() => {
    const defaultItems = [
      "item-frame",
      "item-details-size",
      ...(hasOptionsSection || !isLinearMaterial ? ["item-options"] : []),
    ];

    setActiveAccordionItems((prev) => {
      const hadResultsOpen = prev.includes("item-results");
      if (hadResultsOpen || (hasInitialResults && !initialMuntinAdjustedRef.current)) {
        return [...defaultItems, "item-results"];
      }
      return defaultItems;
    });
  }, [hasOptionsSection, hasInitialResults, isLinearMaterial]);

  useEffect(() => {
    const currentSystemId = Number(systemId || 0);
    const currentConfigId = Number(idConf || 0);

    const currentSysConfKey =
      currentSystemId && currentConfigId
        ? `${currentSystemId}:${currentConfigId}`
        : "";

    if (!currentConfigId) {
      previousSysConfKeyRef.current = "";

      setValue("panelCount", null, {
        shouldDirty: true,
        shouldValidate: false,
      });

      if (getValues("screen")) {
        setValue("screen", false, { shouldDirty: true });
      }

      setValue("muntin", null, { shouldDirty: false });
      setValue("idActiveOption", null, { shouldDirty: false });
      setValue("idPreparationOption", null, { shouldDirty: false });
      setValue("idSillOption", null, { shouldDirty: false });
      setValue("idReinforcementOption", null, { shouldDirty: false });
      return;
    }

    if (!selectedConfig) return;

    if (isLinearMaterial) {
      previousSysConfKeyRef.current = currentSysConfKey;

      setValue("panelCount", null, {
        shouldDirty: true,
        shouldValidate: false,
      });
      setValue("screen", false, { shouldDirty: true });
      setValue("highBottom", false, { shouldDirty: true });
      setValue("highBottomPercent", null, { shouldDirty: true });

      setValue("idCryst", 0, { shouldDirty: true, shouldValidate: false });
      setValue("idTint", 0, { shouldDirty: true, shouldValidate: false });
      setValue("idCoat", 0, { shouldDirty: true, shouldValidate: false });
      setValue("idPrivacy", 0, { shouldDirty: true, shouldValidate: false });

      setValue("muntin", null, { shouldDirty: true });
      setValue("idActiveOption", null, { shouldDirty: true });
      setValue("idPreparationOption", null, { shouldDirty: true });
      setValue("idSillOption", null, { shouldDirty: true });
      setValue("idReinforcementOption", null, { shouldDirty: true });

      return;
    }

    if (previousSysConfKeyRef.current === currentSysConfKey) {
      if (!screenAllowed && getValues("screen")) {
        setValue("screen", false, { shouldDirty: false });
      }

      if (availableActiveOptions.length === 0 && getValues("idActiveOption")) {
        setValue("idActiveOption", null, { shouldDirty: false });
      }

      if (
        availablePreparationOptions.length === 0 &&
        getValues("idPreparationOption")
      ) {
        setValue("idPreparationOption", null, { shouldDirty: false });
      }

      if (availableSillOptions.length === 0 && getValues("idSillOption")) {
        setValue("idSillOption", null, { shouldDirty: false });
      }

      if (
        availableReinforcementOptions.length === 0 &&
        getValues("idReinforcementOption")
      ) {
        setValue("idReinforcementOption", null, { shouldDirty: false });
      }
      return;
    }

    const fallbackPatternId =
      defaultFullViewPattern?.id ?? defaultMuntinPattern?.id;

    if (muntinAllowed && fallbackPatternId) {
      const syncedMuntin = syncMuntinWithConfigLayout(
        getValues("muntin"),
        selectedConfig,
        fallbackPatternId,
        muntinOptions,
        windowWallMuntinLayout,
      );

      setValue("muntin", syncedMuntin, { shouldDirty: false });
    }

    previousSysConfKeyRef.current = currentSysConfKey;

    setValue("panelCount", fixedPanelCount, {
      shouldDirty: true,
      shouldValidate: false,
    });
    setValue("screen", screenAllowed, { shouldDirty: true });

    setValue("idActiveOption", selectedSysConf?.defaultActiveOptionId ?? null, {
      shouldDirty: true,
    });

    setValue(
      "idPreparationOption",
      selectedSysConf?.defaultPreparationOptionId ?? null,
      { shouldDirty: true },
    );

    setValue("idSillOption", selectedSysConf?.defaultSillOptionId ?? null, {
      shouldDirty: true,
    });

    setValue(
      "idReinforcementOption",
      selectedSysConf?.defaultReinforcementOptionId ?? null,
      { shouldDirty: true },
    );
  }, [
    systemId,
    idConf,
    selectedConfig,
    fixedPanelCount,
    isLinearMaterial,
    screenAllowed,
    hasMuntinLayout,
    muntinAllowed,
    defaultMuntinPattern?.id,
    defaultFullViewPattern?.id,
    muntinOptions,
    windowWallMuntinLayout,
    availableActiveOptions,
    availablePreparationOptions,
    availableSillOptions,
    availableReinforcementOptions,
    selectedSysConf,
    availableFrameColors,
    getValues,
    setValue,
  ]);

  const handleMuntinPatternChange = (patternIdValue: string) => {
    if (patternIdValue === "none" && !defaultFullViewPattern) {
      setValue("muntin", null, { shouldDirty: true });
      setMuntinAvailabilityNotice(null);
      return;
    }
    const patternId = Number(patternIdValue);
    const pattern = activeMuntinPatterns.find((p) => p.id === patternId);

    if (!pattern) return;

    const current = getValues("muntin");
    const permittedTypes = muntinOptions.typesByPattern.get(patternId) ?? [];
    const defaultType = permittedTypes.find((type) => type.isDefault) ?? permittedTypes[0];

    const nextPanels =
      getMuntinInputMode(pattern) === "GRID" && hasMuntinLayout
        ? buildDefaultPanelsFromLayout(
            isWindowWall ? windowWallMuntinLayout : selectedConfig?.muntinLayout,
            current?.panels,
            isWindowWall,
          )
        : [];

    setValue(
      "muntin",
      {
        idPattern: pattern.id,
        idType:
          muntinPatternRequiresType(pattern)
            ? (permittedTypes.find((type) => type.id === Number(current?.idType))?.id ?? defaultType?.id ?? null)
            : null,
        panels: nextPanels,
      },
      { shouldDirty: true },
    );
    setMuntinAvailabilityNotice(null);
  };

  const handleMuntinTypeChange = (typeIdValue: string) => {
    const typeId = Number(typeIdValue);
    const current = getValues("muntin");

    if (!current || !muntinOptions.typesByPattern.get(Number(current.idPattern))?.some((type) => type.id === typeId)) return;

    setValue(
      "muntin",
      {
        ...current,
        idType: typeId > 0 ? typeId : null,
      },
      { shouldDirty: true },
    );
    setMuntinAvailabilityNotice(null);
  };

  const handleReconfigureWindowWallMuntin = () => {
    if (!isWindowWall || !windowWallMuntinLayout || !patternRequiresLites) return;
    const current = getValues("muntin");
    if (!current) return;
    setValue("muntin", { ...current, panels: syncWindowWallMuntinPanels(windowWallMuntinLayout, []) }, { shouldDirty: true });
    setIsLocked(false);
    setActiveAccordionItems((items) => items.filter((item) => item !== "item-results"));
  };

  const handleMuntinPanelChange = (
    panelIndex: number,
    axis: "horizontalLites" | "verticalLites",
    value: string,
  ) => {
    const numericValue = Math.max(1, Number(value || 1));

    const current = getValues("muntin");
    if (!current) return;

    const nextPanels = current.panels.map((panel) =>
      panel.panelIndex === panelIndex
        ? {
            ...panel,
            [axis]: numericValue,
          }
        : panel,
    );

    setValue(
      "muntin",
      {
        ...current,
        panels: nextPanels,
      },
      { shouldDirty: true },
    );
  };

  const validateFixedShapeHeights = (values: PieceFormInputValues) => {
    let message: string;
    if (fixedShape === "HALF_EYEBROW_LEFT" || fixedShape === "HALF_EYEBROW_RIGHT") {
      const left = normalizeInchesToEighthStep(values.heightLeft, "Height Left", 1);
      const right = normalizeInchesToEighthStep(values.heightRight, "Height Right", 1);
      const error = halfEyebrowHeightError(fixedShape, left, right);
      if (!error) return true;
      message = error;
      const field = fixedShape === "HALF_EYEBROW_LEFT" ? "heightLeft" : "heightRight";
      setError(field, { type: "halfEyebrow", message }, { shouldFocus: true });
    } else if (selectedConfig?.conf?.trim().toLowerCase() === "pentagon (symmetric)" && dimensionRequirements.requiresLegHeight) {
      const height = normalizeInchesToEighthStep(values.height, "Height", 1);
      const legHeight = normalizeInchesToEighthStep(values.legHeight, "Leg Height", 1);
      if (legHeight < height) return true;
      message = "Leg Height must be less than Height.";
      setError("legHeight", { type: "validate", message }, { shouldFocus: true });
    } else {
      return true;
    }
    setIsLocked(false);
    setActiveAccordionItems((items) => [
      ...items.filter((item) => item !== "item-results" && item !== "item-details-size"),
      "item-details-size",
    ]);
    toast.error(pieceFormMessage(languageRef.current, message));
    return false;
  };

  const handleCalculate = async (scrollToResults = false) => {
    setResultsScrollRequest(0);
    const calculationId = ++latestCalculationRef.current;
    let valuesVersion = calculationValuesVersionRef.current;
    const isCurrentCalculation = () =>
      calculationId === latestCalculationRef.current &&
      valuesVersion === calculationValuesVersionRef.current;

    try {
      if (designSelectionError || doorDesignError) {
        toast.error(pieceFormMessage(languageRef.current, designSelectionError || doorDesignError));
        return;
      }
      if (selectedConfigUnavailable) {
        toast.error(
          pieceFormMessage(languageRef.current, "The selected configuration is currently unavailable in estimates."),
        );
        return;
      }
      if (!isLinearMaterial && selectedCrystalUnavailable) {
        toast.error(
          pieceFormMessage(languageRef.current, hasSolidGarageDesign
            ? "The base pricing configuration is unavailable for this piece. Review the series settings before recalculating."
            : "The selected glass is currently unavailable. Select another glass before recalculating."),
        );
        return;
      }
      const fieldsToValidate: (keyof PieceFormValues)[] = [
        "idProd",
        "idBrand",
        "idSyst",
        "idConf",
        "idFC",
        "qty",
      ];

      if (!isLinearMaterial) {
        fieldsToValidate.push("idCryst");
        if (!hasSolidGarageDesign)
          fieldsToValidate.push("idTint", "idCoat", "idPrivacy");
      }

      if (!isLinearMaterial && reinforcementRequired) {
        fieldsToValidate.push("idReinforcementOption");
      }
      if (dimensionRequirements.requiresWidth) fieldsToValidate.push("width");
      if (dimensionRequirements.requiresHeight) fieldsToValidate.push("height");
      if (dimensionRequirements.requiresHeightLeft)
        fieldsToValidate.push("heightLeft");
      if (dimensionRequirements.requiresHeightRight)
        fieldsToValidate.push("heightRight");
      if (dimensionRequirements.requiresLegHeight)
        fieldsToValidate.push("legHeight");
      if (dimensionRequirements.requiresSashHeight) {
        fieldsToValidate.push("sashHeight");
      }

      if (dimensionRequirements.requiresWindowHeight) {
        fieldsToValidate.push("windowHeight");
      }

      if (dimensionRequirements.requiresDoorWidth) {
        fieldsToValidate.push("doorWidth");
      }
      if (dimensionRequirements.requiresDoorHeight)
        fieldsToValidate.push("doorHeight");
      if (dimensionRequirements.requiresLeftSideliteWidth)
        fieldsToValidate.push("leftSideliteWidth");
      if (dimensionRequirements.requiresRightSideliteWidth)
        fieldsToValidate.push("rightSideliteWidth");
      if (dimensionRequirements.requiresLeftPanels)
        fieldsToValidate.push("leftPanels");
      if (dimensionRequirements.requiresRightPanels)
        fieldsToValidate.push("rightPanels");
      if (requiresManualPanelCount) fieldsToValidate.push("panelCount");

      const isValid = await trigger(fieldsToValidate);
      if (!isCurrentCalculation()) return;

      if (!isValid) {
        toast.error(pieceFormMessage(languageRef.current, "Please complete the required fields before calculating."));
        return;
      }

      const currentValues = withoutInactiveDimensions(
        getValues(),
        dimensionRequirements,
      );

      if (!selectedConfig) {
        toast.error(pieceFormMessage(languageRef.current, "Please select a configuration first."));
        return;
      }

      const widthNorm = dimensionRequirements.requiresWidth
        ? normalizeInchesToEighthStep(currentValues.width, widthLabel, 1)
        : undefined;

      const heightNorm = dimensionRequirements.requiresHeight
        ? normalizeInchesToEighthStep(currentValues.height, heightLabel, 1)
        : undefined;

      const heightLeftNorm = dimensionRequirements.requiresHeightLeft
        ? normalizeInchesToEighthStep(
            currentValues.heightLeft,
            "Height Left",
            1,
          )
        : undefined;

      const heightRightNorm = dimensionRequirements.requiresHeightRight
        ? normalizeInchesToEighthStep(
            currentValues.heightRight,
            "Height Right",
            1,
          )
        : undefined;

      const legHeightNorm = dimensionRequirements.requiresLegHeight
        ? normalizeInchesToEighthStep(currentValues.legHeight, "Leg Height", 1)
        : undefined;

      if (!validateFixedShapeHeights(currentValues)) return;

      const sashHeightNorm = dimensionRequirements.requiresSashHeight
        ? normalizeInchesToEighthStep(
            currentValues.sashHeight,
            "Sash Height",
            1,
          )
        : undefined;

      const windowHeightNorm = dimensionRequirements.requiresWindowHeight
        ? normalizeInchesToEighthStep(
            currentValues.windowHeight,
            "Window Height",
            1,
          )
        : undefined;

      if (sashHeightNorm !== undefined) {
        if (sashHeightNorm < 19.625) {
          toast.error(pieceFormMessage(languageRef.current, "Sash Height cannot be less than 19.625 inches."));
          return;
        }

        const totalHeightForSash =
          heightNorm !== undefined
            ? heightNorm
            : Number(currentValues.height || 0);

        if (!Number.isFinite(totalHeightForSash) || totalHeightForSash <= 0) {
          toast.error(locale === "es" ? `Ingresa el valor de «${t(heightLabel)}» para validar la altura de la hoja.` : `${heightLabel} is required to validate Sash Height.`);
          return;
        }

        const maxSashHeight = totalHeightForSash / 2;

        if (sashHeightNorm > maxSashHeight) {
          toast.error(
            locale === "es"
              ? `La altura de la hoja no puede superar la mitad de la altura total (${maxSashHeight.toFixed(3)} pulgadas).`
              : `Sash Height cannot be greater than half of the total height (${maxSashHeight.toFixed(3)} inches).`,
          );
          return;
        }
      }

      // Window Height validation
      if (windowHeightNorm !== undefined) {
        const openHeightForWindow =
          heightNorm !== undefined
            ? heightNorm
            : Number(currentValues.height || 0);

        if (!Number.isFinite(openHeightForWindow) || openHeightForWindow <= 0) {
          toast.error(pieceFormMessage(languageRef.current, "Open Height is required to validate Window Height."));
          return;
        }

        if (windowHeightNorm >= openHeightForWindow) {
          toast.error(pieceFormMessage(languageRef.current, "Window Height must be less than Open Height."));
          return;
        }
      }

      const doorWidthNorm = dimensionRequirements.requiresDoorWidth
        ? normalizeInchesToEighthStep(currentValues.doorWidth, "Door Width", 1)
        : undefined;

      const doorHeightNorm = dimensionRequirements.requiresDoorHeight
        ? normalizeInchesToEighthStep(
            currentValues.doorHeight,
            "Door Height",
            1,
          )
        : undefined;

      if (doorHeightNorm !== undefined) {
        const openingHeightForDoor =
          heightNorm !== undefined
            ? heightNorm
            : Number(currentValues.height || 0);

        if (
          !Number.isFinite(openingHeightForDoor) ||
          openingHeightForDoor <= 0
        ) {
          toast.error(locale === "es" ? `Ingresa el valor de «${t(heightLabel)}» para validar la altura de la puerta.` : `${heightLabel} is required to validate Door Height.`);
          return;
        }

        if (doorHeightNorm > openingHeightForDoor) {
          toast.error(locale === "es" ? `La altura de la puerta no puede superar el valor de «${t(heightLabel)}».` : `Door Height cannot be greater than ${heightLabel}.`);
          return;
        }
      }

      const leftSideliteWidthNorm =
        dimensionRequirements.requiresLeftSideliteWidth
          ? normalizeInchesToEighthStep(
              currentValues.leftSideliteWidth,
              "Left Sidelite Width",
              1,
            )
          : undefined;

      const rightSideliteWidthNorm =
        dimensionRequirements.requiresRightSideliteWidth
          ? normalizeInchesToEighthStep(
              currentValues.rightSideliteWidth,
              "Right Sidelite Width",
              1,
            )
          : undefined;

      const horizontalHeightsNorm =
        dimensionRequirements.requiresHorizontalHeights
          ? (Array.isArray(currentValues.horizontalHeights)
              ? currentValues.horizontalHeights
              : []
            ).map((value, idx) =>
              normalizeInchesToEighthStep(
                String(value),
                `Horizontal Height ${idx + 1}`,
                1,
              ),
            )
          : undefined;

      if (
        dimensionRequirements.requiresHorizontalHeights &&
        horizontalHeightsNorm &&
        horizontalHeightsNorm.length > 0
      ) {
        const totalHeightForHorizontals =
          heightNorm !== undefined
            ? heightNorm
            : Number(currentValues.height || 0);

        if (
          !Number.isFinite(totalHeightForHorizontals) ||
          totalHeightForHorizontals <= 0
        ) {
          toast.error(
            locale === "es" ? `Ingresa el valor de «${t(heightLabel)}» para validar las alturas de los travesaños.` : `${heightLabel} is required to validate Horizontal Heights.`,
          );
          return;
        }

        const sortedHorizontalHeights = [...horizontalHeightsNorm].sort(
          (a, b) => a - b,
        );

        const outOfRangeIndex = sortedHorizontalHeights.findIndex(
          (value) => value <= 0 || value >= totalHeightForHorizontals,
        );

        if (outOfRangeIndex !== -1) {
          toast.error(
            locale === "es"
              ? `La altura del travesaño ${outOfRangeIndex + 1} debe ser mayor que 0 y menor que el valor de «${t(heightLabel)}».`
              : `Horizontal Height ${outOfRangeIndex + 1} must be greater than 0 and less than ${heightLabel}.`,
          );
          return;
        }

        const duplicatedIndex = sortedHorizontalHeights.findIndex(
          (value, idx) => idx > 0 && value === sortedHorizontalHeights[idx - 1],
        );

        if (duplicatedIndex !== -1) {
          toast.error(pieceFormMessage(languageRef.current, "Horizontal Heights cannot contain duplicate positions."));
          return;
        }

        const horizontalPoints = [
          0,
          ...sortedHorizontalHeights,
          totalHeightForHorizontals,
        ];

        const invalidGapIndex = horizontalPoints.findIndex((point, idx) => {
          if (idx === 0) return false;
          return point - horizontalPoints[idx - 1] < MIN_HORIZONTAL_HEIGHT_IN;
        });

        if (invalidGapIndex !== -1) {
          const from = horizontalPoints[invalidGapIndex - 1];
          const to = horizontalPoints[invalidGapIndex];

          toast.error(
            locale === "es"
              ? `La separación entre ${from}″ y ${to}″ debe ser de al menos ${MIN_HORIZONTAL_HEIGHT_IN} pulgadas.`
              : `The space between ${from}" and ${to}" cannot be less than ${MIN_HORIZONTAL_HEIGHT_IN} inches.`,
          );
          return;
        }
      }

      if (widthNorm !== undefined) setValue("width", String(widthNorm));
      if (heightNorm !== undefined) setValue("height", String(heightNorm));
      if (heightLeftNorm !== undefined)
        setValue("heightLeft", String(heightLeftNorm));
      if (heightRightNorm !== undefined)
        setValue("heightRight", String(heightRightNorm));
      if (legHeightNorm !== undefined) {
        setValue("legHeight", String(legHeightNorm));
      }

      if (sashHeightNorm !== undefined) {
        setValue("sashHeight", String(sashHeightNorm));
      }

      if (windowHeightNorm !== undefined) {
        setValue("windowHeight", String(windowHeightNorm));
      }

      if (doorWidthNorm !== undefined) {
        setValue("doorWidth", String(doorWidthNorm));
      }

      if (doorHeightNorm !== undefined) {
        setValue("doorHeight", String(doorHeightNorm));
      }

      if (leftSideliteWidthNorm !== undefined) {
        setValue("leftSideliteWidth", String(leftSideliteWidthNorm));
      }

      if (rightSideliteWidthNorm !== undefined) {
        setValue("rightSideliteWidth", String(rightSideliteWidthNorm));
      }

      if (horizontalHeightsNorm !== undefined) {
        setValue("horizontalHeights", horizontalHeightsNorm, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }

      const resolvedPanelCountForRequest =
        fixedPanelCount ??
        (requiresManualPanelCount
          ? Number(currentValues.panelCount || 0)
          : undefined);

      const pieceDtoToSend: CalculatePiecePayload = {
        idDoorDesign: currentValues.idDoorDesign ?? null,
        mark: currentValues.mark ?? "",
        idProd: Number(currentValues.idProd),
        idBrand: Number(currentValues.idBrand),
        idSyst: Number(currentValues.idSyst),
        idConf: Number(currentValues.idConf),
        idFC: designEnabled ? Number(garageFrameSelection.idFrameColor) : Number(currentValues.idFC),
        idDesign: designEnabled ? Number(currentValues.idDesign) : null,
        idDesignColor: designEnabled ? Number(currentValues.idDesignColor) : null,
        frameColorBeforeDesignId: designEnabled ? positiveFrameColorId(currentValues.frameColorBeforeDesignId) : null,
        width: widthNorm !== undefined ? String(widthNorm) : undefined,
        height: heightNorm !== undefined ? String(heightNorm) : undefined,
        heightLeft:
          heightLeftNorm !== undefined ? String(heightLeftNorm) : undefined,
        heightRight:
          heightRightNorm !== undefined ? String(heightRightNorm) : undefined,
        legHeight:
          legHeightNorm !== undefined ? String(legHeightNorm) : undefined,

        sashHeight:
          sashHeightNorm !== undefined ? String(sashHeightNorm) : undefined,

        windowHeight:
          windowHeightNorm !== undefined ? String(windowHeightNorm) : undefined,

        doorWidth:
          doorWidthNorm !== undefined ? String(doorWidthNorm) : undefined,
        doorHeight:
          doorHeightNorm !== undefined ? String(doorHeightNorm) : undefined,
        leftSideliteWidth:
          leftSideliteWidthNorm !== undefined
            ? String(leftSideliteWidthNorm)
            : undefined,
        rightSideliteWidth:
          rightSideliteWidthNorm !== undefined
            ? String(rightSideliteWidthNorm)
            : undefined,
        leftPanels: dimensionRequirements.requiresLeftPanels
          ? Number(currentValues.leftPanels || 0)
          : undefined,
        rightPanels: dimensionRequirements.requiresRightPanels
          ? Number(currentValues.rightPanels || 0)
          : undefined,
        panelCount: resolvedPanelCountForRequest,
        horizontalHeights: dimensionRequirements.requiresHorizontalHeights
          ? horizontalHeightsNorm
          : undefined,
        idCryst: isLinearMaterial ? null : Number(currentValues.idCryst),
        idTint: isLinearMaterial || (hasSolidGarageDesign && !(Number(currentValues.idTint) > 0)) ? null : Number(currentValues.idTint),
        idCoat: isLinearMaterial || (hasSolidGarageDesign && !(Number(currentValues.idCoat) > 0)) ? null : Number(currentValues.idCoat),
        idPrivacy: isLinearMaterial || (hasSolidGarageDesign && !(Number(currentValues.idPrivacy) > 0)) ? null : Number(currentValues.idPrivacy),
        screen: isLinearMaterial ? false : Boolean(currentValues.screen),
        highBottom:
          !isLinearMaterial && highBottomAllowed
            ? currentValues.highBottom === true
            : false,

        idActiveOption: isLinearMaterial
          ? null
          : currentValues.idActiveOption
            ? Number(currentValues.idActiveOption)
            : undefined,
        idPreparationOption: isLinearMaterial
          ? null
          : currentValues.idPreparationOption
            ? Number(currentValues.idPreparationOption)
            : undefined,
        idSillOption: isLinearMaterial
          ? null
          : currentValues.idSillOption
            ? Number(currentValues.idSillOption)
            : undefined,
        idReinforcementOption: isLinearMaterial
          ? null
          : currentValues.idReinforcementOption
            ? Number(currentValues.idReinforcementOption)
            : undefined,

        muntin: muntinAllowed ? (currentValues.muntin ?? null) : null,
        qty: Number(currentValues.qty),
        dealerMarkup: props.canUseCustomerPricing
          ? Number(currentValues.dealerMarkup || 0)
          : undefined,
      };

      // Accept this attempt's own synchronous dimension normalization. There is
      // no await since the previous guard, so user edits cannot interleave here.
      valuesVersion = calculationValuesVersionRef.current;

      if (!isLinearMaterial) {
        const idCrystForPreview = Number(pieceDtoToSend.idCryst);

        if (!Number.isFinite(idCrystForPreview) || idCrystForPreview <= 0) {
          toast.error(pieceFormMessage(languageRef.current, hasSolidGarageDesign
            ? "A base pricing selection is required. Review the series settings before calculating."
            : "Please select a valid glass type."));
          return;
        }

        const precheck = await validatePiece({
          idSyst: pieceDtoToSend.idSyst,
          idConf: pieceDtoToSend.idConf,
          idCryst: idCrystForPreview,
          idReinforcementOption: pieceDtoToSend.idReinforcementOption ?? null,

          width: widthNorm,
          // The dimensional precheck uses the overall height. A sided piece
          // reaches its full height at the top of its taller side.
          height: heightNorm ?? (heightLeftNorm !== undefined && heightRightNorm !== undefined
            ? Math.max(heightLeftNorm, heightRightNorm) : undefined),
          heightLeft: heightLeftNorm,
          heightRight: heightRightNorm,
          legHeight: legHeightNorm,
          windowHeight: windowHeightNorm,

          doorWidth: doorWidthNorm,
          doorHeight: doorHeightNorm,
          leftSideliteWidth: leftSideliteWidthNorm,
          rightSideliteWidth: rightSideliteWidthNorm,
          leftPanels: pieceDtoToSend.leftPanels ?? undefined,
          rightPanels: pieceDtoToSend.rightPanels ?? undefined,
          panelCount: pieceDtoToSend.panelCount ?? undefined,
          horizontalHeights: horizontalHeightsNorm ?? undefined,
        });
        if (!isCurrentCalculation()) return;

        if (!precheck.ok) {
          if (precheck.reason === "NOT_RATED") {
            toast.error(
              pieceFormMessage(languageRef.current, precheck.note || "No dimension policy exists for this System + Config + Crystal combination."),
            );
          } else if (precheck.reason === "OVERSIZE") {
            toast.error(
              pieceFormMessage(languageRef.current, "The entered dimensions are not allowed for this piece. Please review and adjust the measurements."),
            );
          } else {
            toast.error(pieceFormMessage(languageRef.current, "Dimension validation failed."));
          }

          return;
        }
      }

      // Las revisiones calculan en su propio flujo, sin desbloquear el Estimate.
      const calculated = props.onCalculate
        ? await props.onCalculate(pieceDtoToSend)
        : await calculatePiece(
            pieceDtoToSend,
            props.estimateId,
            initialData.id,
          );
      if (!isCurrentCalculation()) return;

      const unitPrice = Number(calculated.price);
      const lineSubtotal = Number(calculated.subtotal);
      const dealerProfitLine = Number(calculated.netProfitD ?? 0);
      const customerSubtotalLine = Number(calculated.customerSubtotal ?? 0);
      const customerUnitPrice = Number(calculated.customerPrice ?? 0);

      setValue("price", unitPrice);
      setValue("subtotal", lineSubtotal);
      setValue("netProfitD", dealerProfitLine);
      setValue("highBottom", calculated.highBottom === true, {
        shouldDirty: true,
      });

      setValue("highBottomPercent", calculated.highBottomPercent ?? null, {
        shouldDirty: true,
      });
      setValue("customerSubtotal", customerSubtotalLine);
      setValue("customerPrice", customerUnitPrice);
      // Mantiene la comparación alineada con el último cálculo del servidor.
      setValue("regularPrice", calculated.regularPrice ?? unitPrice);
      setValue("regularSubtotal", calculated.regularSubtotal ?? null);
      setValue("regularCustomerSubtotal", calculated.regularCustomerSubtotal ?? null);
      setValue(
        "regularCustomerPrice",
        calculated.regularCustomerPrice ?? customerUnitPrice,
      );
      setValue("promotionSnapshot", calculated.promotionSnapshot ?? null);
      setValue("total", customerSubtotalLine);
      setValue("muntin", calculated.idDoorDesign ? null : calculated.muntin ?? null, { shouldDirty: true });
      setValue("panelCount", calculated.panelCount ?? null, {
        shouldDirty: true,
        shouldValidate: false,
      });

      const dpPos =
        calculated.dpPosPsf === null || calculated.dpPosPsf === undefined
          ? null
          : Number(calculated.dpPosPsf);

      const dpNeg =
        calculated.dpNegPsf === null || calculated.dpNegPsf === undefined
          ? null
          : Number(calculated.dpNegPsf);

      setValue("dpPosPsf", dpPos);
      setValue("dpNegPsf", dpNeg);
      setValue("energyRatingId", calculated.energyRatingId ?? null);
      setValue("energySnapshot", calculated.energySnapshot ?? null);
      setValue("idFC", Number(calculated.idFC));
      setValue("idDesign", calculated.idDesign ?? null);
      setValue("idDesignColor", calculated.idDesignColor ?? null);
      setValue("frameColorBeforeDesignId", calculated.frameColorBeforeDesignId ?? null);
      setValue("designSnapshot", calculated.designSnapshot ?? null);
      setValue("idDoorDesign", calculated.idDoorDesign ?? null);
      setValue("doorDesignSnapshot", calculated.doorDesignSnapshot ?? null);
      setDesignEnabled(Boolean(calculated.idDesign || calculated.idDesignColor));

      if (props.canUseCustomerPricing) {
        setValue("dealerMarkup", Number(currentValues.dealerMarkup || 0));
      }

      setIsLocked(true);
      if (!activeAccordionItems.includes("item-results")) {
        setActiveAccordionItems((prev) => [...prev, "item-results"]);
      }

      setHasPendingDealerMarkup(false);
      if (scrollToResults) setResultsScrollRequest(calculationId);
      toast.success(pieceFormMessage(languageRef.current, "Piece calculated successfully."));
    } catch (error) {
      if (!isCurrentCalculation()) return;
      toast.error(error instanceof DimensionParseError
        ? pieceDimensionError(languageRef.current, error.message)
        : pieceFormMessage(languageRef.current, (error as Error).message ?? "Error during calculation"));
    }
  };

  const handleUnlock = () => {
    setResultsScrollRequest(0);
    setIsLocked(false);
    setActiveAccordionItems((prev) =>
      prev.filter((item) => item !== "item-results"),
    );
  };

  const dpPlusText =
    pieceValues.dpPosPsf == null ? "—" : formatPsf(pieceValues.dpPosPsf, 1);
  const dpMinusText =
    pieceValues.dpNegPsf == null ? "—" : formatPsf(pieceValues.dpNegPsf, 1);
  const energySnapshot = pieceValues.energySnapshot;
  const energySelection = energySnapshot?.selection;
  const hasCurrentEnergyValues =
    energySnapshot?.status === "AVAILABLE" &&
    (!energySelection ||
      (Object.keys(energySelection) as Array<keyof EnergySelection>).every(
        (key) =>
          energySelection[key] ===
          (pieceValues[key] == null ? null : Number(pieceValues[key])),
      ));

  const currentMuntinPanels = useMemo(
    () =>
      (currentMuntin?.panels ?? []).map((panel, index) => ({
        panelIndex: panel.panelIndex ?? index + 1,
        panelLabel: panel.panelLabel ?? `Panel ${index + 1}`,
        panelCode: panel.panelCode,
        horizontalLites: panel.horizontalLites ?? 1,
        verticalLites: panel.verticalLites ?? 1,
      })),
    [currentMuntin?.panels],
  );

  const currentHorizontalHeights = useMemo(() => {
    return Array.isArray(pieceValues.horizontalHeights)
      ? pieceValues.horizontalHeights
      : [];
  }, [pieceValues.horizontalHeights]);

  const horizontalHeightsForPreview = useMemo(
    () => currentHorizontalHeights.flatMap((value) => {
      try {
        const normalized = normalizeInchesToEighthStep(value, "Horizontal Height", 1);
        return normalized > 0 ? [normalized] : [];
      } catch {
        return [];
      }
    }),
    [currentHorizontalHeights],
  );

  const handleAddHorizontalHeight = () => {
    const current = Array.isArray(getValues("horizontalHeights"))
      ? (getValues("horizontalHeights") ?? [])
      : [];

    setValue("horizontalHeights", [...current, MIN_HORIZONTAL_HEIGHT_IN], {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const handleRemoveHorizontalHeight = (heightIndex: number) => {
    const current = Array.isArray(getValues("horizontalHeights"))
      ? (getValues("horizontalHeights") ?? [])
      : [];

    const next = current.filter((_, idx) => idx !== heightIndex);

    setValue("horizontalHeights", next.length > 0 ? next : null, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const handleHorizontalHeightChange = (
    heightIndex: number,
    rawValue: string,
  ) => {
    const current = Array.isArray(getValues("horizontalHeights"))
      ? (getValues("horizontalHeights") ?? [])
      : [];

    const next = [...current];
    next[heightIndex] = rawValue;

    setValue("horizontalHeights", next, {
      shouldDirty: true,
      shouldValidate: true,
    });
  };

  const fieldLabelClass = "mb-2 block text-sm font-semibold text-slate-800";

  const selectTriggerClass =
    "h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm justify-between";

  const inputClass =
    "h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm shadow-none";

  const checkboxClass =
    "h-5 w-5 border-2 border-slate-400 data-[state=checked]:border-emerald-600 data-[state=checked]:bg-white data-[state=checked]:text-emerald-600 disabled:data-[state=checked]:border-emerald-500 disabled:data-[state=checked]:bg-white disabled:data-[state=checked]:text-emerald-500";

  return (
    <form
      className="relative flex min-h-0 flex-1 flex-col"
      onSubmit={handleSubmit((values) => {
        if (designSelectionError || doorDesignError) { toast.error(pieceFormMessage(languageRef.current, designSelectionError || doorDesignError)); return; }
        const activeValues = withoutInactiveDimensions(values, dimensionRequirements);
        try {
          if (!validateFixedShapeHeights(activeValues)) return;
          return onSubmit({
            ...activeValues,
            horizontalHeights: activeValues.horizontalHeights?.map((value, index) =>
              normalizeInchesToEighthStep(value, `Horizontal Height ${index + 1}`, 1),
            ) ?? null,
          });
        } catch (err) {
          if (err instanceof DimensionParseError) toast.error(pieceDimensionError(languageRef.current, err.message));
          else throw err;
        }
      })}
    >
      <div ref={scrollContainerRef} className="grid min-h-0 flex-1 grid-cols-1 gap-8 overflow-y-auto p-1 pb-40 sm:pb-24 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="min-w-0">
          <Accordion
            type="multiple"
            value={activeAccordionItems}
            onValueChange={(items) => {
              setActiveAccordionItems(items);
              if (!items.includes("item-results")) setResultsScrollRequest(0);
            }}
            className="w-full"
          >
            <AccordionItem value="item-frame">
              <PieceSectionHeader locale={locale} title={t("Product Specifications")} />

              <AccordionContent>
                <div
                  className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 pt-3 ${
                    isLocked ? "opacity-70" : ""
                  }`}
                >
                  <div>
                    <Label className={fieldLabelClass}>{t("Product")}</Label>
                    <Controller
                      name="idProd"
                      control={control}
                      rules={{ required: true, min: 1 }}
                      render={({ field }) => (
                        <Select
                          disabled={isLocked}
                          onValueChange={(v) => {
                            if (Number(v) === Number(field.value)) return;
                            changeGarageDesign(false, null, null, true);
                            field.onChange(Number(v));
                            setValue("idBrand", 0);
                            setValue("idSyst", 0);
                            setValue("idConf", 0);
                            setValue("idCryst", 0);
                            setValue("idReinforcementOption", null);
                            setValue("highBottom", false);
                            setValue("highBottomPercent", null);
                            setValue("sashHeight", "");
                            setValue("windowHeight", "");
                          }}
                          value={String(field.value || "0")}
                        >
                          <SelectTrigger className={selectTriggerClass}>
                            <SelectValue placeholder={t("Select product")} />
                          </SelectTrigger>
                          <SelectContent>
                            {/* Solo activos; se conserva el valor previo inactivo, pero no se puede seleccionar. */}
                            {props.productsWithBrands
                              .filter(
                                (p) =>
                                  p.isActive === true ||
                                  p.id === Number(field.value),
                              )
                              .map((p) => (
                                <SelectItem
                                  key={p.id}
                                  value={String(p.id)}
                                  disabled={p.isActive !== true}
                                >
                                  {p.name}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    {errors.idProd && (
                      <p className="mt-1 text-xs text-red-500">
                        {t("Product required")}
                      </p>
                    )}
                  </div>

                  <div>
                    <Label className={fieldLabelClass}>{t("Brand")}</Label>
                    <Controller
                      name="idBrand"
                      control={control}
                      rules={{ required: true, min: 1 }}
                      render={({ field }) => (
                        <Select
                          disabled={isLocked || !idProd}
                          onValueChange={(v) => {
                            if (Number(v) === Number(field.value)) return;
                            changeGarageDesign(false, null, null, true);
                            field.onChange(Number(v));
                            setValue("idSyst", 0);
                            setValue("idConf", 0);
                            setValue("idCryst", 0);
                            setValue("idReinforcementOption", null);
                            setValue("highBottom", false);
                            setValue("highBottomPercent", null);
                            setValue("sashHeight", "");
                            setValue("windowHeight", "");
                          }}
                          value={String(field.value || "0")}
                        >
                          <SelectTrigger className={selectTriggerClass}>
                            <SelectValue placeholder={t("Select brand")} />
                          </SelectTrigger>
                          <SelectContent>
                            {retainedGarageDesign && Number(field.value) > 0 && !availableBrands.some(brand => brand.id === Number(field.value)) && (
                              <SelectItem value={String(field.value)} disabled>
                                {selectedProduct?.brandProducts.find(link => link.brand.id === Number(field.value))?.brand.name ?? `${t("Brand")} #${field.value}`} {t("(saved)")}
                              </SelectItem>
                            )}
                            {availableBrands.map((b) => (
                              <SelectItem key={b.id} value={String(b.id)}>
                                {b.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    {errors.idBrand && (
                      <p className="mt-1 text-xs text-red-500">
                        {t("Brand required")}
                      </p>
                    )}
                  </div>

                  <div>
                    <div className="mb-2 flex h-5 items-center gap-1.5">
                      <Label className="text-sm font-semibold text-slate-800">{t("System")}</Label>
                      <SystemApprovalLink locale={locale} systemId={systemId} />
                    </div>
                    <Controller
                      name="idSyst"
                      control={control}
                      rules={{ required: true, min: 1 }}
                      render={({ field }) => (
                        <Select
                          disabled={isLocked || !brandId}
                          onValueChange={(v) => {
                            const nextSystemId = Number(v);
                            if (nextSystemId === Number(field.value)) return;
                            changeGarageDesign(false, null, null, true);

                            field.onChange(nextSystemId);

                            setValue("idConf", 0, {
                              shouldDirty: true,
                              shouldValidate: false,
                            });

                            setValue("idReinforcementOption", null);
                            setValue("highBottom", false);
                            setValue("highBottomPercent", null);
                            setValue("sashHeight", "");
                            setValue("windowHeight", "");

                            setValue("idCryst", 0, {
                              shouldDirty: true,
                              shouldValidate: true,
                            });
                          }}
                          value={String(field.value || "0")}
                        >
                          <SelectTrigger className={selectTriggerClass}>
                            <SelectValue placeholder={t("Select system")} />
                          </SelectTrigger>
                          <SelectContent>
                            {retainedGarageDesign && Number(field.value) > 0 && !availableSystems.some(system => system.id === Number(field.value)) && (
                              <SelectItem value={String(field.value)} disabled>{selectedSystem?.name ?? `${t("System")} #${field.value}`} {t("(saved)")}</SelectItem>
                            )}
                            {availableSystems.map((s) => (
                              <SelectItem key={s.id} value={String(s.id)}>
                                {s.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    {errors.idSyst && (
                      <p className="mt-1 text-xs text-red-500">
                        {t("System required")}
                      </p>
                    )}
                  </div>

                  <div>
                    <Label className={fieldLabelClass}>{t("Configuration")}</Label>
                    <Controller
                      name="idConf"
                      control={control}
                      rules={{ required: true, min: 1 }}
                      render={({ field }) => (
                        <Select
                          disabled={isLocked || !systemId}
                          onValueChange={(v) => {
                            field.onChange(Number(v));

                            setValue("idReinforcementOption", null);
                            setValue("idCryst", 0, {
                              shouldDirty: true,
                              shouldValidate: true,
                            });

                            setValue("sashHeight", "");
                            setValue("windowHeight", "");
                          }}
                          value={String(field.value || "0")}
                        >
                          <SelectTrigger className={selectTriggerClass}>
                            <SelectValue placeholder={t("Select configuration")} />
                          </SelectTrigger>
                          <SelectContent position="popper" align="start">
                            {!groupedConfigs.hasCategories ? (
                              availableConfigs.map((config) => (
                                <SelectItem
                                  key={config.id}
                                  value={String(config.id)}
                                >
                                  {config.conf}
                                </SelectItem>
                              ))
                            ) : (
                              <>
                                {groupedConfigs.uncategorized.map((config) => (
                                  <SelectItem
                                    key={config.id}
                                    value={String(config.id)}
                                  >
                                    {config.conf}
                                  </SelectItem>
                                ))}

                                {groupedConfigs.groups.map((group) => (
                                  <SelectGroup key={group.key}>
                                    <SelectLabel className="font-bold text-slate-900">
                                      {group.name}
                                    </SelectLabel>

                                    {group.configs.map((config) => (
                                      <SelectItem
                                        key={config.id}
                                        value={String(config.id)}
                                      >
                                        {config.conf}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                ))}
                              </>
                            )}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    {errors.idConf && (
                      <p className="mt-1 text-xs text-red-500">
                        {t("Config required")}
                      </p>
                    )}
                    {!errors.idConf && selectedConfigUnavailable && (
                      <p className="mt-1 text-xs text-red-500">
                        {t("This configuration is currently unavailable. Select another configuration before recalculating.")}
                      </p>
                    )}
                  </div>

                  <div>
                    <Label className={fieldLabelClass}>{t("Frame Color")}</Label>
                    {designEnabled && (
                      <div data-frame-color-source="DESIGN">
                        <div className={`${selectTriggerClass} flex items-center bg-slate-50`} aria-label={t("Frame color matches design color")}>
                          <ColorSelectOption
                            label={pieceValues.idDesignColor ? selectedGarageDesign?.color.name ?? t("Select a design color") : t("Select a design color")}
                            hexCode={selectedGarageDesign?.color.hexCode ?? "transparent"}
                          />
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{t("Matches Design Color.")}</p>
                        {garageFrameSelection.error && <p className="mt-1 text-xs text-red-500">{pieceFormMessage(locale, garageFrameSelection.error)}</p>}
                      </div>
                    )}
                    <Controller
                      name="idFC"
                      control={control}
                      rules={{ required: true, min: 1 }}
                      render={({ field }) => designEnabled ? <></> : (
                        <Select
                          disabled={isLocked || !selectedSystem}
                          onValueChange={(v) => field.onChange(Number(v))}
                          value={
                            field.value && field.value > 0
                              ? String(field.value)
                              : undefined
                          }
                        >
                          <SelectTrigger className={selectTriggerClass} aria-label={t("Frame Color")}>
                            <SelectValue placeholder={t("Select frame color")} />
                          </SelectTrigger>
                          <SelectContent>
                            {availableFrameColors.map((fc) => (
                              <SelectItem key={fc.id} value={String(fc.id)}>
                                <ColorSelectOption
                                  label={fc.color}
                                  hexCode={fc.hexCode}
                                />
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    />
                    {errors.idFC && (
                      <p className="mt-1 text-xs text-red-500">
                        {t("Color required")}
                      </p>
                    )}
                  </div>

                  {!isLinearMaterial && !hasSolidGarageDesign && (
                    <>
                      <div>
                        <Label className={fieldLabelClass}>{t("Glass Color")}</Label>
                        <Controller
                          name="idTint"
                          control={control}
                          rules={{ required: true, min: 1 }}
                          render={({ field }) => (
                            <Select
                              disabled={isLocked || !brandId}
                              onValueChange={(v) => field.onChange(Number(v))}
                              value={String(field.value || "0")}
                            >
                              <SelectTrigger className={selectTriggerClass}>
                                <SelectValue placeholder={t("Select glass color")} />
                              </SelectTrigger>
                              <SelectContent>
                                {availableTints.map((t) => (
                                  <SelectItem key={t.id} value={String(t.id)}>
                                    <ColorSelectOption
                                      label={t.color}
                                      hexCode={t.hexCode}
                                    />
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        />
                        {errors.idTint && (
                          <p className="mt-1 text-xs text-red-500">
                            {t("Glass Color required")}
                          </p>
                        )}
                        {!errors.idTint &&
                          Number(brandId) > 0 &&
                          availableTints.length === 0 && (
                            <p className="mt-1 text-xs text-red-500">
                              {t("No active Glass Color is configured for this Brand.")}
                            </p>
                          )}
                      </div>

                      <div>
                        <Label className={fieldLabelClass}>{t("Coating")}</Label>
                        <Controller
                          name="idCoat"
                          control={control}
                          rules={{ required: true, min: 1 }}
                          render={({ field }) => (
                            <Select
                              disabled={isLocked || !brandId}
                              onValueChange={(v) => field.onChange(Number(v))}
                              value={String(field.value || "0")}
                            >
                              <SelectTrigger className={selectTriggerClass}>
                                <SelectValue placeholder={t("Select coating")} />
                              </SelectTrigger>
                              <SelectContent>
                                {availableCoatings.map((c) => (
                                  <SelectItem key={c.id} value={String(c.id)}>
                                    {c.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        />
                        {errors.idCoat && (
                          <p className="mt-1 text-xs text-red-500">
                            {t("Coating required")}
                          </p>
                        )}
                        {!errors.idCoat &&
                          Number(brandId) > 0 &&
                          availableCoatings.length === 0 && (
                            <p className="mt-1 text-xs text-red-500">
                              {t("No active Coating is configured for this Brand.")}
                            </p>
                          )}
                      </div>

                      <div>
                        <Label className={fieldLabelClass}>{t("Privacy")}</Label>
                        <Controller
                          name="idPrivacy"
                          control={control}
                          rules={{ required: true, min: 1 }}
                          render={({ field }) => (
                            <Select
                              disabled={isLocked || !brandId}
                              onValueChange={(value) =>
                                field.onChange(Number(value))
                              }
                              value={String(field.value || "0")}
                            >
                              <SelectTrigger className={selectTriggerClass}>
                                <SelectValue placeholder={t("Select privacy")} />
                              </SelectTrigger>
                              <SelectContent>
                                {availablePrivacies.map((privacy) => (
                                  <SelectItem
                                    key={privacy.id}
                                    value={String(privacy.id)}
                                  >
                                    {privacy.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        />
                        {errors.idPrivacy && (
                          <p className="mt-1 text-xs text-red-500">
                            {t("Privacy required")}
                          </p>
                        )}
                        {!errors.idPrivacy &&
                          Number(brandId) > 0 &&
                          availablePrivacies.length === 0 && (
                            <p className="mt-1 text-xs text-red-500">
                              {t("No active Privacy is configured for this Brand.")}
                            </p>
                          )}
                      </div>
                    </>
                  )}
                </div>
              </AccordionContent>
            </AccordionItem>

            <AccordionItem value="item-details-size">
              <PieceSectionHeader locale={locale} title={t("Details & Size")} />
              <AccordionContent>
                <div className={`pt-3 ${isLocked ? "opacity-70" : ""}`}>
                  <div className="mb-3 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                    <div>
                      <Label className={fieldLabelClass}>{t("Mark")}</Label>
                      <Input
                        className={inputClass}
                        disabled={isLocked}
                        maxLength={PIECE_MARK_MAX_LENGTH}
                        {...register("mark", {
                          maxLength: {
                            value: PIECE_MARK_MAX_LENGTH,
                            message: `Mark must be ${PIECE_MARK_MAX_LENGTH} characters or fewer.`,
                          },
                        })}
                      />
                      {errors.mark && (
                        <p className="mt-1 text-xs text-red-500">
                          {pieceFormMessage(locale, errors.mark.message)}
                        </p>
                      )}
                    </div>

                    <div>
                      <Label className={fieldLabelClass}>{t("Quantity")}</Label>
                      <Input
                        className={inputClass}
                        type="number"
                        disabled={isLocked}
                        readOnly={props.lockQuantity}
                        {...register("qty", {
                          required: "Qty is required",
                          valueAsNumber: true,
                          min: { value: 1, message: "Min qty is 1" },
                        })}
                      />
                      {errors.qty && (
                        <p className="mt-1 text-xs text-red-500">
                          {pieceFormMessage(locale, errors.qty.message)}
                        </p>
                      )}
                    </div>
                  </div>

                  {!idConf && (
                    <p className="text-sm text-muted-foreground">
                      {t("Select a configuration to see required dimensions.")}
                    </p>
                  )}

                  {Number(idConf) > 0 && (
                    <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                      <div className="grid grid-cols-1 gap-x-4 gap-y-3 md:grid-cols-2 xl:grid-cols-4">
                        {dimensionRequirements.requiresWidth && (
                          <div className="min-w-0">
                            <Label className={fieldLabelClass}>
                              {t(widthLabel)} {t("(inches)")}
                            </Label>
                            <Input
                              className={inputClass}
                              autoComplete="off"
                              type="text"
                              disabled={isLocked}
                              {...register("width", {
                                required: `${widthLabel} is required`,
                              })}
                              onBlur={(e) => {
                                const raw = e.target.value;
                                if (!raw) return;
                                try {
                                  const v = normalizeInchesToEighthStep(
                                    raw,
                                    widthLabel,
                                    1,
                                  );
                                  setValue("width", String(v), {
                                    shouldValidate: true,
                                  });
                                } catch (err) {
                                  if (err instanceof DimensionParseError) {
                                    toast.error(pieceDimensionError(languageRef.current, err.message));
                                  }
                                }
                              }}
                            />
                            {errors.width && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.width.message)}
                              </p>
                            )}
                          </div>
                        )}

                        {dimensionRequirements.requiresHeight && (
                          <div className="min-w-0">
                            <Label className={fieldLabelClass}>
                              {t(heightLabel)} {t("(inches)")}
                            </Label>
                            <Input
                              className={inputClass}
                              autoComplete="off"
                              type="text"
                              disabled={isLocked}
                              {...register("height", {
                                required: `${heightLabel} is required`,
                              })}
                              onBlur={(e) => {
                                const raw = e.target.value;
                                if (!raw) return;
                                try {
                                  const v = normalizeInchesToEighthStep(
                                    raw,
                                    heightLabel,
                                    1,
                                  );
                                  setValue("height", String(v), {
                                    shouldValidate: true,
                                  });
                                } catch (err) {
                                  if (err instanceof DimensionParseError) {
                                    toast.error(pieceDimensionError(languageRef.current, err.message));
                                  }
                                }
                              }}
                            />
                            {errors.height && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.height.message)}
                              </p>
                            )}
                          </div>
                        )}

                        {dimensionRequirements.requiresSashHeight && (
                          <div className="min-w-0">
                            <Label className={fieldLabelClass}>
                              {t("Sash Height (inches)")}
                            </Label>
                            <Input
                              className={inputClass}
                              autoComplete="off"
                              type="text"
                              disabled={isLocked}
                              {...register("sashHeight", {
                                required: "Sash Height is required",
                              })}
                              onBlur={(e) => {
                                const raw = e.target.value;
                                if (!raw) return;
                                try {
                                  const v = normalizeInchesToEighthStep(
                                    raw,
                                    "Sash Height",
                                    1,
                                  );
                                  setValue("sashHeight", String(v), {
                                    shouldValidate: true,
                                  });
                                } catch (err) {
                                  if (err instanceof DimensionParseError) {
                                    toast.error(pieceDimensionError(languageRef.current, err.message));
                                  }
                                }
                              }}
                            />
                            {errors.sashHeight && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.sashHeight.message)}
                              </p>
                            )}
                            <p className="mt-1 text-xs text-muted-foreground">
                              {t("Min 19.625″. Cannot exceed half of total height.")}
                            </p>
                          </div>
                        )}

                        {dimensionRequirements.requiresWindowHeight && (
                          <div className="min-w-0">
                            <Label className={fieldLabelClass}>
                              {t("Window Height (inches)")}
                            </Label>

                            <Input
                              className={inputClass}
                              autoComplete="off"
                              type="text"
                              disabled={isLocked}
                              {...register("windowHeight", {
                                required: "Window Height is required",
                              })}
                              onBlur={(e) => {
                                const raw = e.target.value;
                                if (!raw) return;

                                try {
                                  const value = normalizeInchesToEighthStep(
                                    raw,
                                    "Window Height",
                                    1,
                                  );

                                  setValue("windowHeight", String(value), {
                                    shouldValidate: true,
                                  });
                                } catch (error) {
                                  if (error instanceof DimensionParseError) {
                                    toast.error(pieceDimensionError(languageRef.current, error.message));
                                  }
                                }
                              }}
                            />

                            {errors.windowHeight && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.windowHeight.message)}
                              </p>
                            )}

                            <p className="mt-1 text-xs text-muted-foreground">
                              {t("Height of the upper Single Hung. Must be less than Open Height.")}
                            </p>
                          </div>
                        )}

                        {dimensionRequirements.requiresHeightLeft && (
                          <div className="min-w-0">
                            <Label className={fieldLabelClass}>
                              {t("Height Left (inches)")}
                            </Label>
                            <Input
                              className={inputClass}
                              autoComplete="off"
                              type="text"
                              disabled={isLocked}
                              {...register("heightLeft", {
                                required: "Height Left is required",
                              })}
                              onBlur={(e) => {
                                const raw = e.target.value;
                                if (!raw) return;
                                try {
                                  const v = normalizeInchesToEighthStep(
                                    raw,
                                    "Height Left",
                                    1,
                                  );
                                  setValue("heightLeft", String(v), {
                                    shouldValidate: true,
                                  });
                                } catch (err) {
                                  if (err instanceof DimensionParseError) {
                                    toast.error(pieceDimensionError(languageRef.current, err.message));
                                  }
                                }
                              }}
                            />
                            {errors.heightLeft && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.heightLeft.message)}
                              </p>
                            )}
                          </div>
                        )}

                        {dimensionRequirements.requiresHeightRight && (
                          <div className="min-w-0">
                            <Label className={fieldLabelClass}>
                              {t("Height Right (inches)")}
                            </Label>
                            <Input
                              className={inputClass}
                              autoComplete="off"
                              type="text"
                              disabled={isLocked}
                              {...register("heightRight", {
                                required: "Height Right is required",
                              })}
                              onBlur={(e) => {
                                const raw = e.target.value;
                                if (!raw) return;
                                try {
                                  const v = normalizeInchesToEighthStep(
                                    raw,
                                    "Height Right",
                                    1,
                                  );
                                  setValue("heightRight", String(v), {
                                    shouldValidate: true,
                                  });
                                } catch (err) {
                                  if (err instanceof DimensionParseError) {
                                    toast.error(pieceDimensionError(languageRef.current, err.message));
                                  }
                                }
                              }}
                            />
                            {errors.heightRight && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.heightRight.message)}
                              </p>
                            )}
                          </div>
                        )}

                        {dimensionRequirements.requiresLegHeight && (
                          <div className="min-w-0">
                            <Label className={fieldLabelClass}>
                              {t("Leg Height (inches)")}
                            </Label>
                            <Input
                              className={inputClass}
                              autoComplete="off"
                              type="text"
                              disabled={isLocked}
                              {...register("legHeight", {
                                required: "Leg Height is required",
                              })}
                              onBlur={(e) => {
                                const raw = e.target.value;
                                if (!raw) return;
                                try {
                                  const v = normalizeInchesToEighthStep(
                                    raw,
                                    "Leg Height",
                                    1,
                                  );
                                  setValue("legHeight", String(v), {
                                    shouldValidate: true,
                                  });
                                } catch (err) {
                                  if (err instanceof DimensionParseError) {
                                    toast.error(pieceDimensionError(languageRef.current, err.message));
                                  }
                                }
                              }}
                            />
                            {errors.legHeight && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.legHeight.message)}
                              </p>
                            )}
                          </div>
                        )}

                        {dimensionRequirements.requiresDoorWidth && (
                          <div className="min-w-0">
                            <Label className={fieldLabelClass}>
                              {t("Door Width (inches)")}
                            </Label>
                            <Input
                              className={inputClass}
                              autoComplete="off"
                              type="text"
                              disabled={isLocked}
                              {...register("doorWidth", {
                                required: "Door Width is required",
                              })}
                              onBlur={(e) => {
                                const raw = e.target.value;
                                if (!raw) return;
                                try {
                                  const v = normalizeInchesToEighthStep(
                                    raw,
                                    "Door Width",
                                    1,
                                  );
                                  setValue("doorWidth", String(v), {
                                    shouldValidate: true,
                                  });
                                } catch (err) {
                                  if (err instanceof DimensionParseError) {
                                    toast.error(pieceDimensionError(languageRef.current, err.message));
                                  }
                                }
                              }}
                            />
                            {errors.doorWidth && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.doorWidth.message)}
                              </p>
                            )}
                          </div>
                        )}

                        {dimensionRequirements.requiresDoorHeight && (
                          <div className="min-w-0">
                            <Label className={fieldLabelClass}>
                              {t("Door Height (inches)")}
                            </Label>
                            <Input
                              className={inputClass}
                              autoComplete="off"
                              type="text"
                              disabled={isLocked}
                              {...register("doorHeight", {
                                required: "Door Height is required",
                              })}
                              onBlur={(e) => {
                                const raw = e.target.value;
                                if (!raw) return;

                                try {
                                  const v = normalizeInchesToEighthStep(
                                    raw,
                                    "Door Height",
                                    1,
                                  );

                                  setValue("doorHeight", String(v), {
                                    shouldValidate: true,
                                  });
                                } catch (err) {
                                  if (err instanceof DimensionParseError) {
                                    toast.error(pieceDimensionError(languageRef.current, err.message));
                                  }
                                }
                              }}
                            />
                            {errors.doorHeight && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.doorHeight.message)}
                              </p>
                            )}
                          </div>
                        )}

                        {dimensionRequirements.requiresLeftSideliteWidth && (
                          <div className="min-w-0">
                            <Label className={fieldLabelClass}>
                              {t("Left Sidelite Width (inches)")}
                            </Label>
                            <Input
                              className={inputClass}
                              autoComplete="off"
                              type="text"
                              disabled={isLocked}
                              {...register("leftSideliteWidth", {
                                required: "Left Sidelite Width is required",
                              })}
                              onBlur={(e) => {
                                const raw = e.target.value;
                                if (!raw) return;
                                try {
                                  const v = normalizeInchesToEighthStep(
                                    raw,
                                    "Left Sidelite Width",
                                    1,
                                  );
                                  setValue("leftSideliteWidth", String(v), {
                                    shouldValidate: true,
                                  });
                                } catch (err) {
                                  if (err instanceof DimensionParseError) {
                                    toast.error(pieceDimensionError(languageRef.current, err.message));
                                  }
                                }
                              }}
                            />
                            {errors.leftSideliteWidth && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.leftSideliteWidth.message)}
                              </p>
                            )}
                          </div>
                        )}

                        {dimensionRequirements.requiresRightSideliteWidth && (
                          <div className="min-w-0">
                            <Label className={fieldLabelClass}>
                              {t("Right Sidelite Width (inches)")}
                            </Label>
                            <Input
                              className={inputClass}
                              autoComplete="off"
                              type="text"
                              disabled={isLocked}
                              {...register("rightSideliteWidth", {
                                required: "Right Sidelite Width is required",
                              })}
                              onBlur={(e) => {
                                const raw = e.target.value;
                                if (!raw) return;
                                try {
                                  const v = normalizeInchesToEighthStep(
                                    raw,
                                    "Right Sidelite Width",
                                    1,
                                  );
                                  setValue("rightSideliteWidth", String(v), {
                                    shouldValidate: true,
                                  });
                                } catch (err) {
                                  if (err instanceof DimensionParseError) {
                                    toast.error(pieceDimensionError(languageRef.current, err.message));
                                  }
                                }
                              }}
                            />
                            {errors.rightSideliteWidth && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.rightSideliteWidth.message)}
                              </p>
                            )}
                          </div>
                        )}

                        {dimensionRequirements.requiresLeftPanels && (
                          <div className="min-w-0 xl:max-w-40">
                            <Label className={fieldLabelClass}>
                              {t("Left Panels")}
                            </Label>
                            <Input
                              className={inputClass}
                              type="number"
                              min={1}
                              disabled={isLocked}
                              {...register("leftPanels", {
                                required: "Left Panels is required",
                                valueAsNumber: true,
                                min: { value: 1, message: "Min value is 1" },
                              })}
                            />
                            {errors.leftPanels && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.leftPanels.message)}
                              </p>
                            )}
                          </div>
                        )}

                        {dimensionRequirements.requiresRightPanels && (
                          <div className="min-w-0 xl:max-w-40">
                            <Label className={fieldLabelClass}>
                              {t("Right Panels")}
                            </Label>
                            <Input
                              className={inputClass}
                              type="number"
                              min={1}
                              disabled={isLocked}
                              {...register("rightPanels", {
                                required: "Right Panels is required",
                                valueAsNumber: true,
                                min: { value: 1, message: "Min value is 1" },
                              })}
                            />
                            {errors.rightPanels && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.rightPanels.message)}
                              </p>
                            )}
                          </div>
                        )}

                        {fixedPanelCount !== null && (
                          <div className="min-w-0 xl:max-w-40">
                            <Label className={fieldLabelClass}>
                              {t("Panel Count")}
                            </Label>
                            <Input
                              className={inputClass}
                              type="number"
                              value={fixedPanelCount}
                              disabled
                              readOnly
                            />
                            <p className="mt-1 text-xs text-muted-foreground">
                              {t("Automatic from configuration.")}
                            </p>
                          </div>
                        )}

                        {requiresManualPanelCount && (
                          <div className="min-w-0 xl:max-w-40">
                            <Label className={fieldLabelClass}>
                              {t("Panel Count")}
                            </Label>
                            <Input
                              className={inputClass}
                              type="number"
                              min={1}
                              disabled={isLocked}
                              {...register("panelCount", {
                                required: "Panel Count is required",
                                valueAsNumber: true,
                                min: { value: 1, message: "Min value is 1" },
                              })}
                            />
                            {errors.panelCount && (
                              <p className="mt-1 text-xs text-red-500">
                                {pieceFormMessage(locale, errors.panelCount.message)}
                              </p>
                            )}
                          </div>
                        )}

                        {dimensionRequirements.requiresHorizontalHeights && (
                          <div className="w-full max-w-[640px] rounded-md border border-slate-200 bg-white md:col-span-2">
                            <div className="flex items-center justify-between border-b bg-slate-50 px-3 py-2">
                              <div>
                                <Label className="text-sm font-semibold text-slate-800">
                                  {t("Horizontal Heights")}
                                </Label>
                                <p className="text-xs text-muted-foreground">
                                  {t("Positions from bottom. Min spacing")}{" "}
                                  {MIN_HORIZONTAL_HEIGHT_IN}
                                  &quot;.
                                </p>
                              </div>

                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={isLocked}
                                onClick={handleAddHorizontalHeight}
                                className="h-8 px-3"
                              >
                                {t("Add")}
                              </Button>
                            </div>

                            {currentHorizontalHeights.length === 0 ? (
                              <div className="px-3 py-3 text-sm text-slate-600">
                                {t("No horizontal heights added.")}
                              </div>
                            ) : (
                              <div className="divide-y divide-slate-100">
                                {currentHorizontalHeights.map(
                                  (value, heightIndex) => (
                                    <div
                                      key={heightIndex}
                                      className="grid grid-cols-[120px_minmax(120px,180px)_40px] items-center gap-3 px-3 py-2"
                                    >
                                      <Label className="text-sm font-medium text-slate-700">
                                        Horizontal {heightIndex + 1}
                                      </Label>

                                      <Input
                                        className="h-9 rounded-md border border-slate-300 bg-white px-3 text-sm shadow-none"
                                        autoComplete="off"
                                        type="text"
                                        disabled={isLocked}
                                        value={value ?? ""}
                                        aria-label={`${t("Horizontal Height")} ${heightIndex + 1} ${t("(inches)")}`}
                                        onChange={(e) =>
                                          handleHorizontalHeightChange(
                                            heightIndex,
                                            e.target.value,
                                          )
                                        }
                                        onBlur={(e) => {
                                          const raw = e.target.value;
                                          if (!raw) return;

                                          try {
                                            const normalized =
                                              normalizeInchesToEighthStep(
                                                raw,
                                                `Horizontal Height ${heightIndex + 1}`,
                                                1,
                                              );

                                            if (
                                              normalized <
                                              MIN_HORIZONTAL_HEIGHT_IN
                                            ) {
                                              toast.error(
                                                locale === "es"
                                                  ? `El travesaño ${heightIndex + 1} debe estar al menos a ${MIN_HORIZONTAL_HEIGHT_IN} pulgadas de la base.`
                                                  : `Horizontal ${heightIndex + 1} must be at least ${MIN_HORIZONTAL_HEIGHT_IN} inches from the bottom.`,
                                              );
                                              return;
                                            }

                                            handleHorizontalHeightChange(
                                              heightIndex,
                                              String(normalized),
                                            );
                                          } catch (err) {
                                            if (
                                              err instanceof DimensionParseError
                                            ) {
                                              toast.error(pieceDimensionError(languageRef.current, err.message));
                                            }
                                          }
                                        }}
                                      />

                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        disabled={isLocked}
                                        onClick={() =>
                                          handleRemoveHorizontalHeight(
                                            heightIndex,
                                          )
                                        }
                                        className="h-8 w-8 px-0 text-red-600 hover:text-red-700"
                                        aria-label={locale === "es" ? `Quitar la altura del travesaño ${heightIndex + 1}` : `Remove Horizontal Height ${heightIndex + 1}`}
                                      >
                                        ×
                                      </Button>
                                    </div>
                                  ),
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {!Object.values(dimensionRequirements).some(
                          Boolean,
                        ) && (
                          <p className="text-sm text-muted-foreground md:col-span-2 xl:col-span-4">
                            {t("This configuration does not require specific dimensions for calculation.")}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </AccordionContent>
            </AccordionItem>

            {(hasOptionsSection || !isLinearMaterial) && (
              <AccordionItem value="item-options">
                <PieceSectionHeader locale={locale} title={t("Options")} />
                <AccordionContent>
                  <div
                    className={`space-y-4 pt-4 ${isLocked ? "opacity-70" : ""}`}
                  >
                    {((!isLinearMaterial && !hasSolidGarageDesign) || availableActiveOptions.length > 0 || availablePreparationOptions.length > 0) && <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                      {!isLinearMaterial && !hasSolidGarageDesign && (
                        <div>
                          <Label className={fieldLabelClass}>{t("Glass Type")}</Label>
                          <Controller
                            name="idCryst"
                            control={control}
                            rules={{ required: true, min: 1 }}
                            render={({ field }) => (
                              <Select
                                disabled={
                                  isLocked ||
                                  !systemId ||
                                  !idConf ||
                                  isLoadingDimensionPolicies ||
                                  (reinforcementRequired &&
                                    !selectedReinforcementOptionId) ||
                                  availableCrystals.length === 0
                                }
                                onValueChange={(v) => field.onChange(Number(v))}
                                value={String(field.value || "0")}
                              >
                                <SelectTrigger className={selectTriggerClass}>
                                  <SelectValue placeholder={t("Select glass type")} />
                                </SelectTrigger>
                                <SelectContent>
                                  {crystalSelectOptions.map((crystal) => {
                                    const isUnavailableOption =
                                      selectedCrystalUnavailable &&
                                      crystal.id === selectedCrystalId;

                                    return (
                                      <SelectItem
                                        key={crystal.id}
                                        value={String(crystal.id)}
                                        disabled={isUnavailableOption}
                                      >
                                        {crystal.glass}
                                        {isUnavailableOption
                                            ? (locale === "es" ? " (No disponible)" : " (Unavailable)")
                                          : ""}
                                      </SelectItem>
                                    );
                                  })}
                                </SelectContent>
                              </Select>
                            )}
                          />
                          {errors.idCryst && (
                            <p className="mt-1 text-xs text-red-500">
                              {t("Glass type required")}
                            </p>
                          )}
                          {!errors.idCryst && selectedCrystalUnavailable && (
                            <p className="mt-1 text-xs text-red-500">
                              {t("This glass is currently unavailable. Select another glass before recalculating.")}
                            </p>
                          )}
                          {!errors.idCryst &&
                            Number(systemId) > 0 &&
                            Number(idConf) > 0 &&
                            reinforcementRequired &&
                            !selectedReinforcementOptionId && (
                              <p className="mt-1 text-xs text-amber-600">
                                {t("Select a Reinforcement option first.")}
                              </p>
                            )}

                          {!errors.idCryst &&
                            !selectedCrystalUnavailable &&
                            Number(systemId) > 0 &&
                            Number(idConf) > 0 &&
                            !isLoadingDimensionPolicies &&
                            (!reinforcementRequired ||
                              Boolean(selectedReinforcementOptionId)) &&
                            availableCrystals.length === 0 && (
                              <p className="mt-1 text-xs text-red-500">
                                {reinforcementRequired
                                  ? t("No rated glass is available for this System + Config + Reinforcement.")
                                : t("No rated glass is available for this System + Config.")}
                              </p>
                            )}
                        </div>
                      )}

                      {availableActiveOptions.length > 0 && (
                        <div>
                          <Label className={fieldLabelClass}>{t("Active")}</Label>
                          <Controller
                            name="idActiveOption"
                            control={control}
                            rules={{ required: "Active option is required" }}
                            render={({ field }) => (
                              <Select
                                disabled={isLocked}
                                onValueChange={(value) => {
                                  const nextOption =
                                    availableActiveOptions.find(
                                      (option) => String(option.id) === value,
                                    ) ?? null;

                                  field.onChange(nextOption?.id ?? null);
                                }}
                                key={`${idConf}-${field.name}-${field.value ?? "empty"}`}
                                value={
                                  field.value == null
                                    ? undefined
                                    : String(field.value)
                                }
                              >
                                <SelectTrigger className={selectTriggerClass}>
                                  <SelectValue placeholder={t("Select active...")} />
                                </SelectTrigger>
                                <SelectContent>
                                  {availableActiveOptions.map((opt) => (
                                    <SelectItem
                                      key={opt.id}
                                      value={String(opt.id)}
                                    >
                                      {opt.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                          />
                          {errors.idActiveOption && (
                            <p className="text-red-500 text-xs mt-1">
                              {pieceFormMessage(locale, errors.idActiveOption.message)}
                            </p>
                          )}
                        </div>
                      )}

                      {availablePreparationOptions.length > 0 && (
                        <div className="xl:col-span-2">
                          <Label className={fieldLabelClass}>{t("Preparation")}</Label>
                          <Controller
                            name="idPreparationOption"
                            control={control}
                            rules={{
                              required: "Preparation option is required",
                            }}
                            render={({ field }) => (
                              <Select
                                disabled={isLocked}
                                onValueChange={(v) => field.onChange(Number(v))}
                                key={`${idConf}-${field.name}-${field.value ?? "empty"}`}
                                value={
                                  field.value == null
                                    ? undefined
                                    : String(field.value)
                                }
                              >
                                <SelectTrigger className={selectTriggerClass}>
                                  <SelectValue placeholder={t("Select preparation...")} />
                                </SelectTrigger>
                                <SelectContent>
                                  {availablePreparationOptions.map((opt) => (
                                    <SelectItem
                                      key={opt.id}
                                      value={String(opt.id)}
                                    >
                                      {opt.name}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            )}
                          />
                          {errors.idPreparationOption && (
                            <p className="text-red-500 text-xs mt-1">
                              {pieceFormMessage(locale, errors.idPreparationOption.message)}
                            </p>
                          )}
                        </div>
                      )}
                    </div>}

                    <FrenchDoorDesignFields locale={locale} options={doorDesignOptions} selectedId={pieceValues.idDoorDesign}
                      selected={currentDoorDesign} locked={isLocked} frameColorHex={selectedFrameColorHex}
                      glassTintHex={selectedTintHex} highBottom={showHighBottom}
                      onChange={changeDoorDesign} />

                    <GarageDesignFields locale={locale} index={index} allowed={garageDesignAllowed} enabled={designEnabled}
                      locked={isLocked} retained={retainedGarageDesign} idDesign={pieceValues.idDesign}
                      idDesignColor={pieceValues.idDesignColor} options={garageDesignOptions}
                      selected={selectedGarageDesign} error={designSelectionError ? pieceFormMessage(locale, designSelectionError) : null}
                      onToggle={enabled => {
                        const pair = enabled ? defaultGarageDesignPair(selectedSystem) : { idDesign: null, idDesignColor: null };
                        changeGarageDesign(enabled, pair.idDesign, pair.idDesignColor);
                      }}
                      onDesignChange={id => {
                        const pair = garageDesignPairForDesign(garageDesignOptions, id, pieceValues.idDesignColor ?? null);
                        changeGarageDesign(true, pair.idDesign, pair.idDesignColor);
                      }}
                      onColorChange={id => {
                        const pair = garageDesignPairForColor(garageDesignOptions, pieceValues.idDesign ?? null, id);
                        changeGarageDesign(true, pair.idDesign, pair.idDesignColor);
                      }} />

                    {highBottomAllowed && (
                      <div className="flex flex-col gap-2">
                        <Controller
                          name="highBottom"
                          control={control}
                          render={({ field }) => (
                            <div className="flex items-center gap-3">
                              <Checkbox
                                id={`highBottom-${index}`}
                                className={checkboxClass}
                                checked={field.value === true}
                                onCheckedChange={(v) =>
                                  field.onChange(v === true)
                                }
                                disabled={isLocked}
                              />

                              <Label
                                htmlFor={`highBottom-${index}`}
                                className="cursor-pointer select-none text-sm"
                              >
                                {t("High Bottom")}
                              </Label>
                            </div>
                          )}
                        />

                        <p className="text-xs text-muted-foreground">
                          {t("Applies High Bottom to this piece.")}
                        </p>
                      </div>
                    )}
                    {screenAllowed && (
                      <div className="flex flex-col gap-2">
                        <Controller
                          name="screen"
                          control={control}
                          render={({ field }) => (
                            <div className="flex items-center gap-3">
                              <Checkbox
                                id={`screen-${index}`}
                                className={checkboxClass}
                                checked={!!field.value}
                                onCheckedChange={(v) =>
                                  field.onChange(Boolean(v))
                                }
                                disabled={isLocked}
                              />
                              <Label
                                htmlFor={`screen-${index}`}
                                className="cursor-pointer select-none text-sm"
                              >
                                {t("Screen")}
                              </Label>
                            </div>
                          )}
                        />

                        <p className="text-xs text-muted-foreground">
                          {t("Screen is allowed for this configuration and is selected by default.")}
                        </p>
                      </div>
                    )}

                    {(availableSillOptions.length > 0 ||
                      availableReinforcementOptions.length > 0) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {availableSillOptions.length > 0 && (
                          <div>
                            <Label>{t("Sill")}</Label>
                            <Controller
                              name="idSillOption"
                              control={control}
                              rules={{ required: "Sill option is required" }}
                              render={({ field }) => (
                                <Select
                                  disabled={isLocked}
                                  onValueChange={(v) =>
                                    field.onChange(Number(v))
                                  }
                                  key={`${idConf}-${field.name}-${field.value ?? "empty"}`}
                                  value={
                                    field.value == null
                                      ? undefined
                                      : String(field.value)
                                  }
                                >
                                  <SelectTrigger>
                                    <SelectValue placeholder={t("Select sill...")} />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {availableSillOptions.map((opt) => (
                                      <SelectItem
                                        key={opt.id}
                                        value={String(opt.id)}
                                      >
                                        {opt.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              )}
                            />
                            {errors.idSillOption && (
                              <p className="text-red-500 text-xs mt-1">
                                {pieceFormMessage(locale, errors.idSillOption.message)}
                              </p>
                            )}
                          </div>
                        )}

                        {availableReinforcementOptions.length > 0 && (
                          <div>
                            <Label>{t("Reinforcement")}</Label>
                            <Controller
                              name="idReinforcementOption"
                              control={control}
                              rules={{
                                required: "Reinforcement option is required",
                              }}
                              render={({ field }) => (
                                <Select
                                  disabled={isLocked}
                                  onValueChange={(v) => {
                                    field.onChange(Number(v));

                                    setValue(
                                      "idReinforcementOption",
                                      Number(v),
                                      {
                                        shouldDirty: true,
                                        shouldValidate: true,
                                      },
                                    );

                                    setValue("idCryst", 0, {
                                      shouldDirty: true,
                                      shouldValidate: true,
                                    });
                                  }}
                                  key={`${idConf}-${field.name}-${field.value ?? "empty"}`}
                                  value={
                                    field.value == null
                                      ? undefined
                                      : String(field.value)
                                  }
                                >
                                  <SelectTrigger>
                                    <SelectValue placeholder={t("Select reinforcement...")} />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {availableReinforcementOptions.map(
                                      (opt) => (
                                        <SelectItem
                                          key={opt.id}
                                          value={String(opt.id)}
                                        >
                                          {opt.name}
                                        </SelectItem>
                                      ),
                                    )}
                                  </SelectContent>
                                </Select>
                              )}
                            />
                            {errors.idReinforcementOption && (
                              <p className="text-red-500 text-xs mt-1">
                                {pieceFormMessage(locale, errors.idReinforcementOption.message)}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    {hasDoorDesign && selectedProduct?.allowMuntin !== false && <div className="max-w-sm">
                      <label className={fieldLabelClass} htmlFor={`door-design-full-view-${index}`}>{t("Muntin")}</label>
                      <Input id={`door-design-full-view-${index}`} value="Full View" readOnly disabled />
                      <p className="mt-1 text-xs text-muted-foreground">{t("Door designs use Full View. Remove the design to choose a muntin.")}</p>
                    </div>}
                    {muntinAllowed && (
                      <div className="pb-4 text-sm">
                        {!selectedConfig ? (
                          <div>
                            <Label className={fieldLabelClass}>{t("Muntin")}</Label>
                            <p className="text-sm text-muted-foreground">
                              {t("Select a configuration first to configure muntin.")}
                            </p>
                          </div>
                        ) : (
                          <div
                            className={`space-y-4 pt-3 ${isLocked ? "opacity-70" : ""}`}
                          >
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                              <div>
                                <Label className={fieldLabelClass}>
                                  {t("Muntin")}
                                </Label>
                                <Select
                                  disabled={isLocked}
                                  value={String(currentMuntin?.idPattern || defaultFullViewPattern?.id || "none")}
                                  onValueChange={handleMuntinPatternChange}
                                >
                                  <SelectTrigger className={selectTriggerClass}>
                                    <SelectValue placeholder={t("Select pattern...")}>
                                      {selectedPattern?.name ?? (currentMuntin?.idPattern ? `${locale === "es" ? "Patrón guardado" : "Saved pattern"} #${currentMuntin.idPattern}` : "Full View")}
                                    </SelectValue>
                                  </SelectTrigger>
                                  <SelectContent>
                                    {!defaultFullViewPattern && <SelectItem value="none">Full View</SelectItem>}
                                    {activeMuntinPatterns.map((pattern) => (
                                      <SelectItem
                                        key={pattern.id}
                                        value={String(pattern.id)}
                                      >
                                        {pattern.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>

                              {patternRequiresType && (
                                <div>
                                  <Label className={fieldLabelClass}>
                                    {t("Muntin Type")}
                                  </Label>
                                  <Select
                                    disabled={isLocked}
                                    value={
                                      currentMuntin?.idType
                                        ? String(currentMuntin.idType)
                                        : undefined
                                    }
                                    onValueChange={handleMuntinTypeChange}
                                  >
                                    <SelectTrigger
                                      className={selectTriggerClass}
                                    >
                                      <SelectValue placeholder={t("Select type...")}>
                                        {props.muntinTypes.find((type) => type.id === Number(currentMuntin?.idType))?.name}
                                      </SelectValue>
                                    </SelectTrigger>
                                    <SelectContent>
                                      {activeMuntinTypes.map((type) => (
                                        <SelectItem
                                          key={type.id}
                                          value={String(type.id)}
                                        >
                                          {type.name}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>
                              )}
                            </div>

                            {muntinAvailabilityNotice && (
                              <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                                {pieceFormMessage(locale, muntinAvailabilityNotice)}
                              </p>
                            )}
                            {getMuntinInputMode(selectedPattern) === "PRESET" && (
                              <p className="text-sm text-muted-foreground">
                                {t("This pattern is included in the specification. A drawing preview is not available.")}
                              </p>
                            )}
                            {hasAmbiguousWindowWallMuntin && (
                              <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                                <p>{t("Window Wall uses the same grid in every glass panel. Reconfigure the saved grids to choose one Horizontal and Vertical setting for all panels.")}</p>
                                <Button type="button" variant="outline" size="sm" className="mt-2" onClick={handleReconfigureWindowWallMuntin}>
                                  {t("Reconfigure grid")}
                                </Button>
                              </div>
                            )}
                            {!patternRequiresLites || hasAmbiguousWindowWallMuntin ? null : !hasMuntinLayout ? (
                              <div className="rounded-md border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-600">
                                {t("This configuration supports Full View only.")}
                              </div>
                            ) : currentMuntinPanels.length === 0 ? (
                              <div className="rounded-md border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-600">
                                {t("This configuration does not define a muntin panel layout.")}
                              </div>
                            ) : (
                              <div className="rounded-md border border-slate-200 overflow-hidden">
                                <div className="grid grid-cols-3 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700">
                                  <div>Panel</div>
                                  <div>Horizontal</div>
                                  <div>Vertical</div>
                                </div>

                                <div className="divide-y divide-slate-200 bg-white">
                                  {currentMuntinPanels.map((panel) => (
                                    <div
                                      key={panel.panelIndex}
                                      className="grid grid-cols-3 gap-4 px-4 py-3 items-center"
                                    >
                                      <div className="font-medium text-slate-700">
                                        {panel.panelLabel}
                                      </div>

                                      <Input
                                        className={inputClass}
                                        type="number"
                                        min={1}
                                        disabled={isLocked}
                                        value={panel.horizontalLites}
                                        onChange={(e) =>
                                          handleMuntinPanelChange(
                                            panel.panelIndex,
                                            "horizontalLites",
                                            e.target.value,
                                          )
                                        }
                                      />

                                      <Input
                                        className={inputClass}
                                        type="number"
                                        min={1}
                                        disabled={isLocked}
                                        value={panel.verticalLites}
                                        onChange={(e) =>
                                          handleMuntinPanelChange(
                                            panel.panelIndex,
                                            "verticalLites",
                                            e.target.value,
                                          )
                                        }
                                      />
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            )}

            {hasResults && (
              <AccordionItem ref={resultsRef} value="item-results">
                <AccordionTrigger className="font-semibold text-base text-green-700">
                  {t("Results")}
                </AccordionTrigger>
                <AccordionContent>
                  <div className="p-4 bg-green-50 border-t space-y-4">
                    <div className="flex justify-between items-center flex-wrap gap-4 text-sm">
                      <div>
                        <span className="font-semibold mr-2">
                          {t("Your Price (Unit):")}
                        </span>
                        <strong className="font-mono text-base">
                            <PromotionPrice
                              locale={locale}
                            amount={pieceValues.price || 0}
                            originalAmount={originalUnitPrice}
                          />
                        </strong>
                      </div>
                      <div>
                        <span className="font-semibold mr-2">
                          {t("Your Price (Line):")}
                        </span>
                        <strong className="font-mono text-base">
                          <PromotionPrice
                            locale={locale}
                            amount={pieceValues.subtotal || 0}
                            originalAmount={originalLinePrice}
                          />
                        </strong>
                      </div>
                    </div>

                    <div className="bg-white border rounded-md p-3">
                      <div className="text-xs font-semibold text-gray-600 mb-2">
                        {t("Design Pressures")}
                      </div>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="text-gray-500">DP +:</span>
                          <span className="font-mono font-semibold">
                            {dpPlusText}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-gray-500">DP -:</span>
                          <span className="font-mono font-semibold">
                            {dpMinusText}
                          </span>
                        </div>
                      </div>
                    </div>

                    {!isLinearMaterial && !hasSolidGarageDesign && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        {([
                          ["uFactor", "U-factor"],
                          ["shgc", "SHGC"],
                          ["vlt", "VLT"],
                        ] as const).map(([key, label]) => (
                          <div key={key}>
                            <Label htmlFor={`energy-${key}-${index}`} className="mb-2 block">
                              {label}
                            </Label>
                            <Input
                              id={`energy-${key}-${index}`}
                              readOnly
                              value={formatEnergyValue(hasCurrentEnergyValues ? energySnapshot?.[key] : null)}
                              className="bg-white"
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {props.canUseCustomerPricing && (
                      <div className="border-t border-green-200 pt-4 space-y-3">
                        <h4 className="font-semibold text-gray-600">
                          {t("Dealer Pricing")}
                        </h4>

                        <div className="flex items-center gap-4">
                          <div className="flex items-center gap-2">
                            <Label
                              htmlFor={`dealerMarkup-${index}`}
                              className="flex-shrink-0"
                            >
                              {t("Dealer Markup (%)")}
                            </Label>
                            <Input
                              id={`dealerMarkup-${index}`}
                              readOnly={props.lockDealerMarkup}
                              type="number"
                              step="any"
                              className="w-24"
                              {...dealerMarkupField}
                              onChange={(e) => {
                                dealerMarkupField.onChange(e);
                                setHasPendingDealerMarkup(true);
                              }}
                              onBlur={(e) => {
                                dealerMarkupField.onBlur(e);

                                if (hasPendingDealerMarkup) {
                                  void handleCalculate();
                                }
                              }}
                            />
                          </div>

                          <span className="text-xs text-slate-500">
                            {t("Updates automatically when you leave the field.")}
                          </span>
                        </div>

                        <div className="flex justify-between items-center text-sm">
                          <span>{t("Customer Price (Unit):")}</span>
                          <strong className="font-mono text-base">
                            <PromotionPrice
                              locale={locale}
                              amount={pieceValues.customerPrice || 0}
                              originalAmount={originalCustomerUnitPrice}
                            />
                          </strong>
                        </div>

                        <div className="flex justify-between items-center text-sm">
                          <span>{t("Customer Subtotal (Line):")}</span>
                          <strong className="font-mono text-base">
                            <PromotionPrice
                              locale={locale}
                              amount={pieceValues.customerSubtotal || 0}
                              originalAmount={originalCustomerLinePrice}
                            />
                          </strong>
                        </div>

                        <div className="flex justify-between items-center text-sm">
                          <span>{t("Your Net Profit (Line):")}</span>
                          <strong className="font-mono text-base text-green-700">
                            {new Intl.NumberFormat("en-US", {
                              style: "currency",
                              currency: "USD",
                            }).format(pieceValues.netProfitD || 0)}
                          </strong>
                        </div>
                      </div>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            )}
          </Accordion>
        </div>

        <div className="hidden xl:block">
          <div className="sticky top-8">
            <Label className="text-center block mb-2 font-semibold text-gray-600">
              {t("Preview")}
            </Label>
            <div className="flex h-[clamp(400px,65vh,640px)] items-center justify-center overflow-hidden rounded-lg border bg-slate-50 p-4">
              <PieceDiagram
                locale={locale}
                variant="editor"
                diagramFamily={selectedProduct?.diagramFamily}
                systemName={selectedSystem?.name}
                brandName={selectedSystem?.brandProduct?.brand?.name}
                configuration={selectedConfig?.conf}
                diagramSpec={selectedConfig?.diagramSpec}
                dimensionMode={dimensionMode}
                piece={{ ...pieceValues, horizontalHeights: horizontalHeightsForPreview, highBottom: showHighBottom }}
                garageDesign={designEnabled ? selectedGarageDesign : null}
                frenchDoorDesignKey={currentDoorDesign?.artworkKey ?? null}
                garageMaxSectionHeightIn={selectedSystem?.garageMaxSectionHeightIn == null ? undefined : Number(selectedSystem.garageMaxSectionHeightIn)}
                muntin={muntinAllowed ? resolveFormMuntinForDiagram(pieceValues.muntin, props.muntinPatterns, props.muntinTypes) : null}
                frameColorHex={selectedFrameColorHex}
                glassTintHex={selectedTintHex}
                hasCoating={hasCoating}
                hasPrivacy={hasPrivacy}
                screenEnabled={Boolean(pieceValues.screen)}
                activeOptionName={selectedActiveOptionName}
                preparationOptionName={selectedPreparationOptionName}
              />
            </div>
          </div>
        </div>
      </div>

      <DialogFooter className="absolute -bottom-3 right-6 z-20 rounded-xl border border-slate-200 bg-white/95 p-2 shadow-md backdrop-blur-sm max-sm:left-3 max-sm:right-3">
        <Button
          type="button"
          variant="outline"
          className="border-red-200 bg-red-50 text-red-700 shadow-none hover:bg-red-100 hover:text-red-800"
          onClick={onCancel}
        >
          {t("Cancel")}
        </Button>

        {isLocked ? (
          <Button
            type="button"
            variant="secondary"
            className="border border-amber-200 bg-amber-100 text-amber-800 shadow-none hover:bg-amber-200"
            onClick={handleUnlock}
          >
            <Pencil className="mr-2 h-4 w-4" /> {t("Edit")}
          </Button>
        ) : (
          <Button
            type="button"
            variant="secondary"
            className="border border-blue-200 bg-blue-100 text-blue-800 shadow-none hover:bg-blue-200"
            onClick={() => void handleCalculate(true)}
          >
            <Calculator className="mr-2 h-4 w-4" /> {t("Calculate")}
          </Button>
        )}

        <Button
          type="submit"
          variant="green"
          disabled={!isLocked || isSubmitting || hasPendingDealerMarkup || Boolean(designSelectionError)}
        >
          {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {t("Submit")}
        </Button>
      </DialogFooter>
    </form>
  );
}
