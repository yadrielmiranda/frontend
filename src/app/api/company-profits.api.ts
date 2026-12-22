import { apiGet, apiPost } from "./_base";

export type Beneficiary = "IMPACT_PLUS" | "YADRIEL" | "ANTHONY" | "DEALER";
export type ProfitAccount = { beneficiary: Beneficiary; userId?: number | null };
export type ProfitBalance = ProfitAccount & { earned: string; expenses: string; paid: string; balance: string; carryforward: string };
export type ProfitSummary = { earned: string; expenses: string; paid: string; payable: string; carryforward: string };
export type ExpenseScope = "AUTHENTIC" | "IMPACT_PLUS" | "SHARED";
export type ExpenseInput = {
  date: string; concept: string; amount: string; scope: ExpenseScope; authenticAmount?: string; impactPlusAmount?: string;
};
export type ExpensePreview = ExpenseInput & {
  authenticAmount: string; impactPlusAmount: string; allocations: (ProfitAccount & { amount: string })[];
  oddCentBeneficiary?: "YADRIEL" | "ANTHONY";
};
export type AdminExpense = ExpensePreview & { id: number; recordedById: number; createdAt: string };
export type AccountExpense = { id: number; date: string; concept: string; beneficiary: Beneficiary; amount: string };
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
export type PersonalOrderEarnings = {
  estimateId: number; estimateNumber: string; orderNumber: string | null;
  amount: string; status: "SETTLED" | "PROVISIONAL";
  charges: {
    effectiveAt: string; amount: string;
    movements: { id: number; createdAt: string; kind: "RECOGNITION" | "ADJUSTMENT" | "REFUND"; amount: string }[];
  }[];
};
export type AdminEntry = Shares & {
  id: number; stripeChargeId: string; revision: number; kind: string; createdAt: string;
  capture: { estimateId: number; effectiveAt: string }; evidence: ProfitEvidence;
};
type Statement = { balances: ProfitBalance[]; summary: ProfitSummary | null; payouts: Payout[]; hasMore: boolean; schemaPending?: boolean; expensesAvailable?: boolean };
export type PersonalStatement = Statement & { orders: PersonalOrderEarnings[]; expenses?: AccountExpense[] };
export type ProfitRules = {
  materialImpactBps: number; authenticYadrielBps: number; installationImpactBps: number;
};
export type ProfitDisplayRules = ProfitRules & { materialAuthenticBps: number; authenticAnthonyBps: number };
export type PublishedProfitPlan = ProfitRules & {
  id: number; version: number; effectiveAt: string; retiredAt?: string | null; validatedAt: string | null;
  enabled: boolean; yadrielUserId: number | null; anthonyUserId: number | null;
};
export type ProfitPlanAccount = { id: number; username: string; firstName: string; lastName: string; role: string };
export type ProfitPlanEditorData = {
  accounts: ProfitPlanAccount[]; firstConfirmedPlanId?: number | null; schemaPending?: boolean;
  initialRules?: ProfitDisplayRules;
};
export type PendingProfitCapture = {
  stripeChargeId: string; estimateId: number; effectiveAt: string; estimate: { number: string; order: { number: string } | null };
};
export type AdminStatement = Statement & {
  expenses?: AdminExpense[];
  plans: (PublishedProfitPlan & { displayRules: ProfitDisplayRules })[];
  cutoffAt: string | null; recoveryIncomplete?: boolean; pendingCount: number; pendingCaptures: PendingProfitCapture[];
  receiptReviewCount: number; receiptReviews: { receiptId: number; stripeChargeId: string | null; reason: string }[];
  unverifiedPayments: { paymentId: number; estimateId: number; stripeReference: string }[];
  captures: ProfitCapture[]; entries: AdminEntry[];
};
export const getProfitAdmin = (page: number) => apiGet<AdminStatement>("/api/company-profits/admin", { page });
export type PayoutHistory = Statement & { expenses?: AccountExpense[];
  account: ProfitAccount; owner: { firstName: string | null; lastName: string | null; username: string } | null;
};
export const getProfitPayoutHistory = (beneficiary: Beneficiary, userId: string | undefined, page: number) =>
  apiGet<PayoutHistory>("/api/company-profits/admin/payouts", { beneficiary, ...(userId ? { userId } : {}), page });
const planBase = "/api/company-profits/plans";
export async function getProfitPlanEditor(): Promise<ProfitPlanEditorData> {
  const { accounts, firstConfirmedPlanId, schemaPending, initialRules } = await apiGet<ProfitPlanEditorData>(planBase + "/editor");
  return { accounts, firstConfirmedPlanId, schemaPending, initialRules };
}
export const saveProfitAccounts = (data: { yadrielUserId: number; anthonyUserId: number; requestKey: string }) =>
  apiPost<PublishedProfitPlan>(planBase + "/accounts", data);
export const getMyEarningsAccess = () =>
  apiGet<{ canViewMyEarnings: boolean }>("/api/company-profits/me/access", undefined, { suppressAuthEvent: true });
export const getMyEarnings = (page: number) => apiGet<PersonalStatement>("/api/company-profits/me", { page });
export const refreshProfitReview = (estimateId: number) => apiPost("/api/company-profits/review/" + estimateId);
export const recordProfitPayout = (data: ProfitAccount & { amount: string; reference: string; requestKey: string }) =>
  apiPost<Payout>("/api/company-profits/payouts", data);
export const previewProfitExpense = (data: ExpenseInput) =>
  apiPost<ExpensePreview>("/api/company-profits/expenses/preview", data);
export const recordProfitExpense = (data: ExpenseInput & { requestKey: string; expectedYadrielUserId?: number;
  expectedAnthonyUserId?: number; expectedOddCentBeneficiary?: ExpensePreview["oddCentBeneficiary"] }) =>
  apiPost<AdminExpense>("/api/company-profits/expenses", data);
