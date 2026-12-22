import { apiGet } from "./_base";
import type { PersonalEntry, PersonalStatement } from "./company-profits.api";
import type { MyBalance } from "./my-balance.api";
import type { CreditEntry } from "./project-credit";
import type { PayoutStatus, ReferralRole } from "@/lib/referrals";

type PersonalBalance = Extract<MyBalance, { visible: true }>;
export type BalanceRole = ReferralRole | "ADMIN" | "OPERATOR";
export type BalanceUser = {
  id: number;
  username: string;
  firstName: string;
  lastName: string;
  companyName: string | null;
  role: BalanceRole;
  isActive: boolean;
};
export type BalanceAmounts = { credit: string; referrals: string; earnings: string; payable: string; total: string };
export type UserBalanceList = {
  count: number; page: number; pages: number;
  users: (BalanceUser & { amounts: BalanceAmounts })[];
  totals: BalanceAmounts;
};
export type UserBalanceDetail = {
  user: BalanceUser;
  amounts: BalanceAmounts;
  credit: { available: string; reserved: string } | null;
  referrals: PersonalBalance["referrals"];
  earnings: PersonalBalance["earnings"];
  creditEntries: CreditEntry[];
  referralHistory: {
    rewards: { id: number; createdAt: string; orderNumber: string; reason: string; amount: string; available: string }[];
    payouts: { id: number; requestedAt: string; amount: string; status: PayoutStatus }[];
  } | null;
  earningsHistory: (Pick<PersonalStatement, "payouts" | "expenses"> & { entries: PersonalEntry[] }) | null;
  page: number;
  hasMore: boolean;
};
export type BalanceFilters = { q?: string; role?: string; positive?: string; page?: string };
const read = { cache: "no-store", timeoutMs: 35000 } as const;
export const getUserBalances = (filters: BalanceFilters) =>
  apiGet<UserBalanceList>("/api/user-balances", filters, read);
export const getUserBalance = (id: number, page: string) =>
  apiGet<UserBalanceDetail>(`/api/user-balances/${id}`, { page }, read);
