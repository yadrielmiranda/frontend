import { apiGet, apiPost } from "./_base";

export type Beneficiary = "IMPACT_PLUS" | "YADRIEL" | "ANTHONY" | "DEALER";
export type ProfitAccount = { beneficiary: Beneficiary; userId?: number | null };
export type ProfitBalance = ProfitAccount & { earned: string; paid: string; balance: string };
type Shares = {
  material: string; installation: string; impactPlus: string; yadriel: string; anthony: string;
  dealer: string; subdealer: string;
};
export type ProfitEvidence = {
  status?: string; reason?: string | null; receiptIds?: number[];
  refunds?: { id: string; status: string; amount: string; requestedAmount?: string }[];
  components?: Record<string, string>; materialPrincipal?: string; materialProcessingCost?: string;
  expectedCompanyMaterial?: string | null; factoryCost?: string | null;
  installationProvider?: { netCollected?: string }; installationDealer?: { netCollected?: string };
};
export type ProfitCapture = Shares & {
  stripeChargeId: string; estimateId: number; effectiveAt: string; status: string; reason: string | null;
  authenticSubtotal: string; order: { planVersion: number; estimate: { number: string; order: { id: number; number: string } | null } }; evidence: ProfitEvidence | null;
};
type Payout = ProfitAccount & { id: number; reference: string; createdAt: string; amount: string; recordedById?: number };
export type PersonalEntry = {
  id: number; beneficiary: Beneficiary; amount: string; kind: string; status: string; estimateId: number;
  effectiveAt: string; createdAt: string; estimateNumber: string; orderNumber?: string; servicesUnderReview?: boolean;
};
export type AdminEntry = Shares & {
  id: number; stripeChargeId: string; revision: number; kind: string; createdAt: string;
  capture: { estimateId: number; effectiveAt: string }; evidence: ProfitEvidence;
};
type Statement = { balances: ProfitBalance[]; payouts: Payout[]; hasMore: boolean; schemaPending?: boolean };
export type PersonalStatement = Statement & { entries: PersonalEntry[] };
export type ProfitRules = {
  materialImpactBps: number; authenticYadrielBps: number; installationImpactBps: number;
};
export type PublishedProfitPlan = ProfitRules & {
  id: number; version: number; effectiveAt: string; retiredAt?: string | null; validatedAt: string | null;
  enabled: boolean; yadrielUserId: number | null; anthonyUserId: number | null;
};
export type ProfitPlanAccount = { id: number; username: string; firstName: string; lastName: string; role: string };
export type ProfitPlanEditorData = {
  accounts: ProfitPlanAccount[]; firstConfirmedPlanId?: number | null; schemaPending?: boolean;
};
export type PendingProfitCapture = {
  stripeChargeId: string; estimateId: number; effectiveAt: string; estimate: { number: string; order: { number: string } | null };
};
export type AdminStatement = Statement & {
  plans: PublishedProfitPlan[];
  cutoffAt: string | null; recoveryIncomplete?: boolean; pendingCount: number; pendingCaptures: PendingProfitCapture[];
  receiptReviewCount: number; receiptReviews: { receiptId: number; stripeChargeId: string | null; reason: string }[];
  unverifiedPayments: { paymentId: number; estimateId: number; stripeReference: string }[];
  captures: ProfitCapture[]; entries: AdminEntry[];
};
export const getProfitAdmin = (page: number) => apiGet<AdminStatement>("/api/company-profits/admin", { page });
export type PayoutHistory = Pick<AdminStatement, "balances" | "payouts" | "hasMore" | "schemaPending"> & {
  account: ProfitAccount; owner: { firstName: string | null; lastName: string | null; username: string } | null;
};
export const getProfitPayoutHistory = (beneficiary: Beneficiary, userId: string | undefined, page: number) =>
  apiGet<PayoutHistory>("/api/company-profits/admin/payouts", { beneficiary, ...(userId ? { userId } : {}), page });
const planBase = "/api/company-profits/plans";
export async function getProfitPlanEditor(): Promise<ProfitPlanEditorData> {
  const { accounts, firstConfirmedPlanId, schemaPending } = await apiGet<ProfitPlanEditorData>(planBase + "/editor");
  return { accounts, firstConfirmedPlanId, schemaPending };
}
export const saveProfitAccounts = (data: { yadrielUserId: number; anthonyUserId: number; requestKey: string }) =>
  apiPost<PublishedProfitPlan>(planBase + "/accounts", data);
export const getMyEarnings = (page: number) => apiGet<PersonalStatement>("/api/company-profits/me", { page });
export const refreshProfitReview = (estimateId: number) => apiPost("/api/company-profits/review/" + estimateId);
export const recordProfitPayout = (data: ProfitAccount & { amount: string; reference: string; requestKey: string }) =>
  apiPost<Payout>("/api/company-profits/payouts", data);
