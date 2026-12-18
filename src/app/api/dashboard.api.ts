import { apiFetch } from "./_base";

export type DashboardSummary = {
  activeEstimatesCount: number;
  ordersCount: number;
  pendingPoCount?: number;
  estimatesValue?: string;
};

export async function getDashboardSummary() {
  const data = await apiFetch<DashboardSummary>("/api/dashboard/summary", { cache: "no-store" });
  const count = (value: number) => Number.isSafeInteger(value) && value >= 0;
  if (!data || !count(data.activeEstimatesCount) || !count(data.ordersCount)
      || (data.pendingPoCount !== undefined && !count(data.pendingPoCount))
      || (data.estimatesValue !== undefined && !/^-?\d+\.\d{2}$/.test(data.estimatesValue))) {
    throw new Error("Invalid dashboard summary");
  }
  return data;
}
