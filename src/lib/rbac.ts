import type { EstimateDealerNetwork } from "./types";

export type RoleName = "admin" | "operator" | "dealer" | "client" | "technician";

export const canAccessSettings = (role?: RoleName | string | null) =>
  role === "admin" || role === "operator";

export const canEditOrders = (role?: RoleName | string | null) =>
  role === "admin" || role === "operator";

export const canViewOrderFinancials = (role?: RoleName | string | null) =>
  role === "admin" || role === "operator";

export const canEditSettings = (role?: RoleName | string | null) =>
  role === "admin"; // operator solo lectura

export const canSetCustomerOnEstimate = (role?: RoleName | string | null) =>
  role === "admin" || role === "operator" || role === "dealer";

export const canCreateEstimate = (role?: RoleName | string | null) =>
  role === "client" || role === "dealer";

// The billing account also manages checkout attempts when the customer pays by link.
export const isEstimateBillingAccount = (
  currentUserId: number,
  estimateOwnerId: number,
  dealerNetwork?: Pick<EstimateDealerNetwork, "billingAccountId"> | null,
) => Number.isInteger(currentUserId) && currentUserId === (dealerNetwork ? dealerNetwork.billingAccountId : estimateOwnerId);

export const canViewDealerEstimateProfit = (
  role?: RoleName | string | null,
) => role === "admin" || role === "operator" || role === "dealer";

export const canViewInternalEstimateProfit = (
  role?: RoleName | string | null,
) => role === "admin" || role === "operator";

export const isAdminRole = (role?: RoleName | string | null) => role === "admin";
export const isOperatorRole = (role?: RoleName | string | null) => role === "operator";
export const isDealerRole = (role?: RoleName | string | null) => role === "dealer";
export const isClientRole = (role?: RoleName | string | null) => role === "client";

// Only for an estimate or order already authorized by the server, including its dealer hierarchy.
export const canAccessInstallationDetails = (
  role: RoleName | string | null | undefined,
  currentUserId: number,
  estimateOwnerId: number,
) => isAdminRole(role) || isDealerRole(role) ||
  (Number.isInteger(currentUserId) && currentUserId === estimateOwnerId);

export const canAccessWarehouse = (role?: RoleName | string | null) =>
  role === "admin" || role === "operator";
