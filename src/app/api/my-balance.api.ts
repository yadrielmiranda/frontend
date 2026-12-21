import { apiGet } from "./_base";

export type MyBalance = { visible: false } | {
  visible: true;
  total: string;
  credit: { available: string; reserved: string; hasHistory: boolean } | null;
  referrals: { available: string; reserved: string; pending: string; adjustmentDebt: string } | null;
  earnings: { payable: string; carryforward: string } | null;
};

export function getMyBalance() {
  return apiGet<MyBalance>("/api/my-balance", undefined, {
    cache: "no-store", timeoutMs: 15_000, suppressAuthEvent: true,
  });
}
