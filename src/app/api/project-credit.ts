import { apiFetch } from "./_base";

export type CreditEntry = {
  id: string;
  kind: "TRANSFER" | "APPLIED" | "RESERVED" | "RELEASED" | "REFUND" | "REFUND_PENDING" | "REFUND_FAILED" | "REFUND_RELEASED" | "REVIEW";
  amount: string;
  estimateNumber: string;
  orderNumber: string | null;
  createdAt: string;
};

export type RefundSource = {
  receiptId: number;
  lotId: string | null;
  available: string;
  method: string;
  manual: boolean;
  paidAt: string;
  paidAmount: string;
  installment: number | null;
};

export type CreditRefundReview = {
  id: string;
  receiptId: number;
  amount: string;
  createdAt: string;
  fromCredit: boolean;
};

export type ProjectCredit = {
  canTransfer: boolean;
  billingAccountName: string | null;
  excess: string;
  transferred: string;
  pending: string;
  review: boolean;
  sources: RefundSource[];
  version: string;
  reviews?: CreditRefundReview[];
  results: Array<{
    receiptId: number;
    amount: string;
    status: "RESERVED" | "PENDING" | "SUCCEEDED" | "FAILED" | "REVIEW" | "RELEASED";
  }>;
};

export type CreditSummary = {
  account: { available: string; reserved: string; entries: CreditEntry[] } | null;
  project: ProjectCredit | null;
};

type Decision = { version: string; reason: string };
export type CreditRefund = Decision & {
  allocations: Array<{ receiptId: number; lotId?: string; amount: number }>;
  manualReference?: string;
  fundsReturned?: boolean;
};

const projectPath = (id: number) => `/api/payments/estimates/${id}/credit`;

export function getCreditSummary(estimateId?: number) {
  return apiFetch<CreditSummary>(estimateId === undefined ? "/api/payments/account-credit" : projectPath(estimateId), {
    cache: "no-store",
  });
}

export function transferProjectCredit(estimateId: number, body: Decision) {
  return apiFetch<CreditSummary>(`${projectPath(estimateId)}/transfer`, { method: "POST", body });
}

export function refundCredit(estimateId: number, body: CreditRefund) {
  return apiFetch<CreditSummary>(`${projectPath(estimateId)}/refund`, { method: "POST", body });
}

export type CreditReviewResult = {
  summary: CreditSummary;
  outcome: "NOT_FOUND" | "PENDING" | "SUCCEEDED" | "FAILED" | "CONFLICT" | "RELEASED";
  verification?: string;
};
export type CreditReviewDecision = { verification: string; reason: string; confirmed: true };

export function reviewCreditRefund(estimateId: number, requestId: string, decision?: CreditReviewDecision) {
  const action = decision ? "resolve" : "check";
  return apiFetch<CreditReviewResult>(`${projectPath(estimateId)}/refunds/${encodeURIComponent(requestId)}/${action}`, {
    method: "POST", body: decision ?? {},
  });
}
