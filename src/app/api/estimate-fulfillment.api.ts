import { apiFetch } from "./_base";
import type { InstallationAddress } from "@/lib/types";

export type EstimateFulfillmentChoice = "INSTALLATION" | "DELIVERY" | "PICKUP";
export type EstimateDeliveryPricing = {
  basePrice: string;
  includedMiles: string;
  additionalMiles: string;
  additionalMilePrice: string;
  additionalMileageCharge: string;
  roadMiles: string;
  total: string;
};
export type EstimateFulfillment = {
  eligible: boolean;
  locked: boolean;
  choice: EstimateFulfillmentChoice | null;
  revision: string | null;
  destination: InstallationAddress | null;
  pricing: EstimateDeliveryPricing | null;
};
export type EstimateDeliveryQuote = {
  destination: InstallationAddress;
  pricing: EstimateDeliveryPricing;
  quoteKey: string;
};
export type SaveEstimateFulfillment =
  | { choice: "PICKUP"; revision: string | null }
  | { choice: "DELIVERY"; address: InstallationAddress; quoteKey: string; revision: string | null };

export function getEstimateFulfillment(estimateId: number) {
  return apiFetch<EstimateFulfillment>(`/api/estimates/${estimateId}/fulfillment`, { cache: "no-store" });
}
export function quoteEstimateDelivery(estimateId: number, address: InstallationAddress) {
  return apiFetch<EstimateDeliveryQuote>(`/api/estimates/${estimateId}/fulfillment/quote`, { method: "POST", body: address });
}
export function saveEstimateFulfillment(estimateId: number, selection: SaveEstimateFulfillment) {
  return apiFetch<EstimateFulfillment>(`/api/estimates/${estimateId}/fulfillment`, { method: "POST", body: selection });
}
export function cancelEstimateFulfillment(estimateId: number, revision: string) {
  return apiFetch<EstimateFulfillment>(`/api/estimates/${estimateId}/fulfillment`, { method: "DELETE", query: { revision } });
}
