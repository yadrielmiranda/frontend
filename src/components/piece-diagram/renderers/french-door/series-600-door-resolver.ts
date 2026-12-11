import type { DimensionMode } from "@/lib/types";
import type { PieceDiagramData } from "../../legacy-piece-diagram";
import type { FrenchDoorLeverModel } from "./french-door-lever-handle";
import type {
  PieceDiagramActiveLeaf,
  PieceDiagramBoreCount,
  PieceDiagramExteriorHingeSide,
  PieceDiagramSeries600MixedConfiguration,
  PieceDiagramSeries600MixedPiece,
  PieceDiagramVisualTemplate,
} from "./series-600-door-diagram";
import { MAX_FRENCH_DOOR_RENDER_SECTIONS, mixedDoorPattern } from "./mixed-door-pattern";

type StandaloneConfiguration = "X" | "XX" | "O";

type StandaloneResolution = {
  kind: "STANDALONE";
  configuration: StandaloneConfiguration;
  visualTemplate: PieceDiagramVisualTemplate;
  piece: {
    width: number;
    height: number;
  };
  exteriorHingeSide?: PieceDiagramExteriorHingeSide;
  activeLeaf?: PieceDiagramActiveLeaf;
  boreCount?: PieceDiagramBoreCount;
};

type MixedResolution = {
  kind: "MIXED";
  configuration: PieceDiagramSeries600MixedConfiguration;
  pieces: readonly PieceDiagramSeries600MixedPiece[];
};

type TransomResolution = {
  kind: "TRANSOM";
  configuration: "XT" | "XXT";
  integratedTransom: boolean;
  piece: { width: number; height: number; doorHeight: number };
  exteriorHingeSide?: PieceDiagramExteriorHingeSide;
  activeLeaf?: PieceDiagramActiveLeaf;
  boreCount?: PieceDiagramBoreCount;
};

export type FrenchDoorLeverHardware = {
  model: FrenchDoorLeverModel;
  color: string;
  inactiveHandle: boolean;
};

export type Series600DoorResolution = (StandaloneResolution | MixedResolution | TransomResolution) & {
  hideHardware?: boolean;
  hasCHandle: boolean;
  leverHardware?: FrenchDoorLeverHardware;
};

const STANDALONE_CONFIGURATIONS = new Set<StandaloneConfiguration>([
  "X",
  "XX",
  "O",
]);

const SHARED_FRENCH_DOOR_SERIES = new Set(["600", "650", "675", "800", "810", "950"]);

const LEVER_FINISH_COLORS = new Map([
  ["WHITE", "#FFFFFF"],
  ["BRONZE", "#45403E"],
  ["BRUSHED CHROME", "#C2C8CA"],
  ["SILVER GRAY", "#93989A"],
  ["NICKEL", "#B8B4A6"],
  ["ANTIQUE", "#87724D"],
]);

function normalizeWords(value?: string | null): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeConfiguration(value?: string | null): string {
  return (value ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s_\-/]+/g, "");
}

function resolveLeverHardware(preparation?: string | null): FrenchDoorLeverHardware | undefined {
  const match = preparation?.toLowerCase().match(/\+\s*hardware\s+(acacia|aria|summit)\s+([^+]+)/);
  if (!match) return undefined;
  const color = LEVER_FINISH_COLORS.get(normalizeWords(match[2]));
  if (!color) return undefined;

  return {
    model: match[1] as FrenchDoorLeverModel,
    color,
    inactiveHandle: /\b(?:INACT|INACTV|INACTIVE) (?:2P|2 POINT) LOCK\b/.test(normalizeWords(preparation)),
  };
}

export function usesSharedFrenchDoorVisuals(value?: string | null): boolean {
  return normalizeWords(value)
    .split(" ")
    .some((part) => SHARED_FRENCH_DOOR_SERIES.has(part));
}

function positiveDimension(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  if (typeof value !== "string") return null;

  const normalized = value.trim().replace(/[\u2033\u201d"]/g, "");
  if (!normalized) return null;

  const decimal = Number(normalized);
  if (Number.isFinite(decimal) && decimal > 0) return decimal;

  const fraction = normalized.match(/^(?:(\d+)(?:\s+|-))?(\d+)\/(\d+)$/);
  if (!fraction) return null;

  const whole = fraction[1] ? Number(fraction[1]) : 0;
  const numerator = Number(fraction[2]);
  const denominator = Number(fraction[3]);

  if (denominator <= 0 || numerator >= denominator) return null;

  const parsed = whole + numerator / denominator;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function activeSide(
  activeOptionName?: string | null,
): PieceDiagramActiveLeaf | null {
  const normalized = normalizeWords(activeOptionName);

  if (normalized.includes("LEFT") && normalized.includes("ACTIVE")) {
    return "left";
  }
  if (normalized.includes("RIGHT") && normalized.includes("ACTIVE")) {
    return "right";
  }

  return null;
}

function xxBoreCount(
  preparationOptionName?: string | null,
): PieceDiagramBoreCount | null {
  const normalized = normalizeWords(preparationOptionName);
  // Conserva la preparación estándar mientras el formulario carga la opción.
  if (!normalized) return 2;

  // Eco Novo indica los orificios en el nombre abreviado de la preparación.
  const explicitBores = normalized.match(/\b([23]) (?:HOLES?|BORES?)\b/);
  if (explicitBores) return Number(explicitBores[1]) as PieceDiagramBoreCount;

  if (
    normalized.includes("INACT HANDLE PREP") ||
    normalized.includes("INACT 2P LOCK")
  ) {
    return 3;
  }

  if (
    normalized.includes("INACT 2 FLUSH BOLTS") ||
    normalized.startsWith("4 FLUSH BOLTS ACTIVE HANDLE DEADBOLT PREP")
  ) {
    return 2;
  }

  return null;
}

function resolveDoorIdentity({
  doorKind,
  activeOptionName,
  boreCount,
}: {
  doorKind: "X" | "XX";
  activeOptionName?: string | null;
  boreCount: PieceDiagramBoreCount | null | undefined;
}):
  | {
      exteriorHingeSide: PieceDiagramExteriorHingeSide;
    }
  | {
      activeLeaf: PieceDiagramActiveLeaf;
      boreCount?: PieceDiagramBoreCount;
    }
  | null {
  const active = activeSide(activeOptionName);
  if (!active) return null;

  if (doorKind === "X") {
    return { exteriorHingeSide: active };
  }

  return boreCount === null ? null : { activeLeaf: active, boreCount };
}

function standaloneResolution({
  configuration,
  piece,
  activeOptionName,
  boreCount,
}: {
  configuration: StandaloneConfiguration;
  piece?: PieceDiagramData;
  activeOptionName?: string | null;
  boreCount: PieceDiagramBoreCount | null | undefined;
}): StandaloneResolution | null {
  const width =
    positiveDimension(piece?.width) ?? positiveDimension(piece?.doorWidth);
  const height =
    positiveDimension(piece?.height) ?? positiveDimension(piece?.doorHeight);

  if (width === null || height === null) return null;

  if (configuration === "O") {
    return {
      kind: "STANDALONE",
      configuration,
      visualTemplate: "ECO_SERIES_600_O_SIDELITE_EXTERIOR",
      piece: { width, height },
    };
  }

  const identity = resolveDoorIdentity({
    doorKind: configuration,
    activeOptionName,
    boreCount,
  });
  if (!identity) return null;

  if (configuration === "X" && "exteriorHingeSide" in identity) {
    return {
      kind: "STANDALONE",
      configuration,
      visualTemplate: "ECO_SERIES_600_X_EXTERIOR",
      piece: { width, height },
      exteriorHingeSide: identity.exteriorHingeSide,
    };
  }

  if (configuration === "XX" && "activeLeaf" in identity) {
    return {
      kind: "STANDALONE",
      configuration,
      visualTemplate: "ECO_SERIES_600_XX_EXTERIOR",
      piece: { width, height },
      activeLeaf: identity.activeLeaf,
      boreCount: identity.boreCount,
    };
  }

  return null;
}

function resolveSideliteWidths({
  totalWidth,
  doorWidth,
  leftSideliteCount,
  rightSideliteCount,
  leftWidthValue,
  rightWidthValue,
}: {
  totalWidth: number;
  doorWidth: number;
  leftSideliteCount: number;
  rightSideliteCount: number;
  leftWidthValue: unknown;
  rightWidthValue: unknown;
}): { left: number | null; right: number | null } | null {
  const sideliteCount = leftSideliteCount + rightSideliteCount;
  const remainingWidth = totalWidth - doorWidth;

  if (sideliteCount < 1 || remainingWidth <= 0) return null;

  let left =
    leftSideliteCount > 0 ? positiveDimension(leftWidthValue) : null;
  let right =
    rightSideliteCount > 0 ? positiveDimension(rightWidthValue) : null;

  if (leftSideliteCount > 0 && rightSideliteCount > 0) {
    if (left !== null && right === null) {
      right =
        (remainingWidth - left * leftSideliteCount) / rightSideliteCount;
    }
    if (right !== null && left === null) {
      left =
        (remainingWidth - right * rightSideliteCount) / leftSideliteCount;
    }
    if (left === null && right === null) {
      left = remainingWidth / sideliteCount;
      right = remainingWidth / sideliteCount;
    }
  } else if (leftSideliteCount > 0) {
    left ??= remainingWidth / leftSideliteCount;
  } else {
    right ??= remainingWidth / rightSideliteCount;
  }

  if (
    (leftSideliteCount > 0 && (left === null || left <= 0)) ||
    (rightSideliteCount > 0 && (right === null || right <= 0))
  ) {
    return null;
  }

  const resolvedTotal =
    doorWidth +
    (left ?? 0) * leftSideliteCount +
    (right ?? 0) * rightSideliteCount;
  if (Math.abs(resolvedTotal - totalWidth) > 0.02) return null;

  return { left, right };
}

function mixedResolution({
  configuration,
  dimensionMode,
  piece,
  activeOptionName,
  boreCount,
}: {
  configuration: PieceDiagramSeries600MixedConfiguration;
  dimensionMode: DimensionMode;
  piece?: PieceDiagramData;
  activeOptionName?: string | null;
  boreCount: PieceDiagramBoreCount | null | undefined;
}): MixedResolution | null {
  let totalWidth = positiveDimension(piece?.width);
  const doorWidth = positiveDimension(piece?.doorWidth);
  const height =
    positiveDimension(piece?.height) ?? positiveDimension(piece?.doorHeight);

  if (doorWidth === null || height === null) return null;

  let pattern = mixedDoorPattern(configuration);
  if (!pattern) return null;
  let doorIndex = pattern.findIndex((pieceKind) => pieceKind !== "O");
  let leftSideliteCount = doorIndex;
  let rightSideliteCount = pattern.length - doorIndex - 1;
  const doorKind = pattern.includes("XX") ? "XX" : "X";

  if (dimensionMode === "ECO_NOVO_DOOR") {
    // Eco Novo recibe el ancho de cada sección y su cantidad de paneles.
    // El ancho total guardado puede faltar o pertenecer al cálculo anterior.
    leftSideliteCount = leftSideliteCount > 0 ? Number(piece?.leftPanels) : 0;
    rightSideliteCount = rightSideliteCount > 0 ? Number(piece?.rightPanels) : 0;
    if (
      !Number.isSafeInteger(leftSideliteCount) ||
      !Number.isSafeInteger(rightSideliteCount) ||
      (doorIndex > 0 && leftSideliteCount < 1) ||
      (doorIndex < pattern.length - 1 && rightSideliteCount < 1) ||
      leftSideliteCount + rightSideliteCount + 1 > MAX_FRENCH_DOOR_RENDER_SECTIONS
    ) {
      return null;
    }

    const leftWidth =
      leftSideliteCount > 0 ? positiveDimension(piece?.leftSideliteWidth) : 0;
    const rightWidth =
      rightSideliteCount > 0 ? positiveDimension(piece?.rightSideliteWidth) : 0;
    if (leftWidth === null || rightWidth === null) return null;

    // Repite la estructura de sidelite según la cantidad real de cada lado.
    configuration = `${"O".repeat(leftSideliteCount)}${doorKind}${"O".repeat(rightSideliteCount)}` as PieceDiagramSeries600MixedConfiguration;
    pattern = mixedDoorPattern(configuration);
    if (!pattern) return null;
    doorIndex = leftSideliteCount;
    totalWidth =
      doorWidth +
      leftWidth * leftSideliteCount +
      rightWidth * rightSideliteCount;
  }

  if (totalWidth === null) return null;

  const identity = resolveDoorIdentity({
    doorKind,
    activeOptionName,
    boreCount,
  });
  if (!identity) return null;

  const sideliteWidths = resolveSideliteWidths({
    totalWidth,
    doorWidth,
    leftSideliteCount,
    rightSideliteCount,
    leftWidthValue: piece?.leftSideliteWidth,
    rightWidthValue: piece?.rightSideliteWidth,
  });
  if (!sideliteWidths) return null;

  const pieces: PieceDiagramSeries600MixedPiece[] = pattern.map(
    (pieceKind, index) => {
      if (pieceKind === "X" && "exteriorHingeSide" in identity) {
        return {
          kind: "X",
          width: doorWidth,
          height,
          exteriorHingeSide: identity.exteriorHingeSide,
        };
      }

      if (pieceKind === "XX" && "activeLeaf" in identity) {
        return {
          kind: "XX",
          width: doorWidth,
          height,
          activeLeaf: identity.activeLeaf,
          boreCount: identity.boreCount,
        };
      }

      return {
        kind: "O",
        width:
          index < doorIndex ? sideliteWidths.left! : sideliteWidths.right!,
        height,
      };
    },
  );

  return { kind: "MIXED", configuration, pieces };
}

export function resolveSharedFrenchDoor({
  systemName,
  hasCatalogArtwork,
  configuration,
  dimensionMode = "STANDARD",
  piece,
  activeOptionName,
  preparationOptionName,
}: {
  systemName?: string | null;
  hasCatalogArtwork?: boolean;
  configuration?: string | null;
  dimensionMode?: DimensionMode;
  piece?: PieceDiagramData;
  activeOptionName?: string | null;
  preparationOptionName?: string | null;
}): Series600DoorResolution | null {
  if (!hasCatalogArtwork && !usesSharedFrenchDoorVisuals(systemName)) return null;
  const series = normalizeWords(systemName).split(" ");
  const leverHardware = resolveLeverHardware(preparationOptionName);
  const hasCHandle = !leverHardware && series.includes("800");
  // Only doors drawn with lock bores need a recognized bore layout.
  const boreCount = hasCHandle || leverHardware ? undefined : xxBoreCount(preparationOptionName);

  const normalizedConfiguration = normalizeConfiguration(configuration);
  if (normalizedConfiguration === "XT" || normalizedConfiguration === "XXT") {
    const width = positiveDimension(piece?.width);
    const height = positiveDimension(piece?.height);
    const doorHeight = positiveDimension(piece?.doorHeight);
    // The catalog supplies the opening height and the lower door height.
    // Its dimension policy requires at least ten inches for the fixed transom.
    if (width === null || height === null || doorHeight === null || height - doorHeight < 10 - 1e-9) return null;
    const identity = resolveDoorIdentity({
      doorKind: normalizedConfiguration === "XT" ? "X" : "XX",
      activeOptionName,
      boreCount,
    });
    return {
      kind: "TRANSOM",
      configuration: normalizedConfiguration,
      integratedTransom: series.includes("800") || series.includes("810"),
      piece: { width, height, doorHeight },
      ...identity,
      hasCHandle,
      leverHardware,
      hideHardware: !identity,
    };
  }
  // A newly configured series may have no handing options or use other hardware.
  // Use the leaf geometry to display its selected artwork, without claiming a hardware layout.
  const hideHardware = hasCatalogArtwork && normalizedConfiguration.includes("X") && (
    !activeSide(activeOptionName) || (normalizedConfiguration.includes("XX") && boreCount === null)
  );
  const options = hideHardware ? { activeOptionName: "Left Active", boreCount: undefined } : { activeOptionName, boreCount };
  let result: StandaloneResolution | MixedResolution | null = null;

  if (
    STANDALONE_CONFIGURATIONS.has(
      normalizedConfiguration as StandaloneConfiguration,
    )
  ) {
    result = standaloneResolution({
      configuration: normalizedConfiguration as StandaloneConfiguration,
      piece,
      ...options,
    });
  } else if (mixedDoorPattern(normalizedConfiguration)) {
    result = mixedResolution({
      configuration:
        normalizedConfiguration as PieceDiagramSeries600MixedConfiguration,
      dimensionMode,
      piece,
      ...options,
    });
  }

  return result && { ...result, hasCHandle, leverHardware, hideHardware };
}
