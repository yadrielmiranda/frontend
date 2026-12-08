import type {
  CreatePricingRangeData,
  Crystal,
  PricingRange,
  PricingRangeFilters,
  UpdatePricingRangeData,
} from "@/lib/types";
import { apiFetch } from "./_base";

export const pricingRangeFilterKeys = [
  "id", "productName", "brandName", "systemName", "configConf", "code", "crystalNames", "status",
] as const;

export type PricingRangePageFilters = Partial<Record<typeof pricingRangeFilterKeys[number], string>>;

export type PricingRangeListRow = Pick<PricingRange,
  "id" | "code" | "isActive" |
  "minWidthIn" | "minWidthInclusive" | "maxWidthIn" | "maxWidthInclusive" |
  "minHeightIn" | "minHeightInclusive" | "maxHeightIn" | "maxHeightInclusive"
> & {
  productName: string;
  brandName: string;
  systemName: string;
  configConf: string;
  ruleCount: number;
};

export interface PricingRangePage {
  items: PricingRangeListRow[];
  total: number;
  totalUnfiltered: number;
  page: number;
  pageSize: number;
  totalPages: number;
  facets: Record<"productName" | "brandName" | "configConf" | "status", string[]>;
}

export function getPricingRangePage(page: number, filters: PricingRangePageFilters) {
  return apiFetch<PricingRangePage>("/api/pricing-ranges/page", { query: { page, ...filters } });
}

function buildPricingRangeQuery(filters?: PricingRangeFilters) {
  const params = new URLSearchParams();

  if (filters?.idSystem) {
    params.set("idSystem", String(filters.idSystem));
  }

  if (filters?.idConfig) {
    params.set("idConfig", String(filters.idConfig));
  }

  const query = params.toString();
  return query ? `?${query}` : "";
}

export function getPricingRanges(filters?: PricingRangeFilters) {
  return apiFetch<PricingRange[]>(
    `/api/pricing-ranges${buildPricingRangeQuery(filters)}`,
  );
}

export function getPricingRange(id: number) {
  return apiFetch<PricingRange>(`/api/pricing-ranges/${id}`);
}

export function createPricingRange(data: CreatePricingRangeData) {
  return apiFetch<PricingRange>("/api/pricing-ranges", {
    method: "POST",
    body: data,
  });
}

export function updatePricingRange(id: number, data: UpdatePricingRangeData) {
  return apiFetch<PricingRange>(`/api/pricing-ranges/${id}`, {
    method: "PATCH",
    body: data,
  });
}

export function deletePricingRange(id: number) {
  return apiFetch<{ success: true }>(`/api/pricing-ranges/${id}`, {
    method: "DELETE",
  });
}

export function getAvailablePricingRangeCrystals(
  idSystem: number,
  idConfig: number,
) {
  const params = new URLSearchParams({
    idSystem: String(idSystem),
    idConfig: String(idConfig),
  });

  return apiFetch<Crystal[]>(
    `/api/pricing-ranges/available-crystals?${params.toString()}`
  );
}
