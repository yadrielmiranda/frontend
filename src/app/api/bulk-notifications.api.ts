import { API_URL, apiDelete, apiGet, apiPatch, apiPost } from "./_base";

const path = "/api/bulk-notifications";
export const audienceRoles = ["CLIENT", "DEALER", "SUBDEALER", "DISTRIBUTOR"] as const;
export type AudienceRole = typeof audienceRoles[number];
export type AudienceSelection = { mode: "NONE" | "ALL" | "SELECTED"; userIds: number[] };
export type Audience = Record<AudienceRole, AudienceSelection>;
export type RecipientOption = { id: number; name: string; username: string };
export type Purpose = "SERVICE" | "PROMOTION";
export type MessageText = { text: string; link: string | null };
export type BulkContent = {
  email: (MessageText & { subject: string }) | null;
  sms: MessageText | null;
  photoId: string | null;
  photoForPhone?: true;
};
export type BulkDraft = { title: string; labelId: number | null; purpose: Purpose | null; audience: Audience; content: BulkContent };
export type Label = { id: number; name: string; active: boolean };
export type ChannelStats = { eligible: number; excluded: number; reasons: Record<string, number> };
export type BulkSummary = {
  selected: number; eligibleUsers: number; excludedUsers: number; overlap: number;
  channels: { EMAIL?: ChannelStats; SMS?: ChannelStats };
};
export type DraftInfo = { id: string; revision: number; title: string; purpose: Purpose | null; labelId: number | null; updatedAt: string };
export type HistoryItem = { id: string; title: string; purpose: Purpose; labelId: number | null; confirmedAt: string; summary: BulkSummary; channels: string[]; simulated: boolean };
export type BulkDeliveryCount = { channel: "EMAIL" | "SMS"; status: string; count: number };
export type BulkOverview = { simulation: boolean; labels: Label[]; drafts: DraftInfo[]; history: HistoryItem[]; hasMoreHistory: boolean; hasMoreDrafts: boolean; self: { email: string | null; phone: string | null; phoneAvailable: Record<Purpose, boolean> } };
export type DraftDocument = { id: string; revision: number; draft: BulkDraft; selectedUsers: RecipientOption[]; confirmedAt?: string | null };
export type Review = { reviewId: string; revision: number; summary: BulkSummary };
export const getBulkOverview = (historyPage = 1, draftPage = 1) => apiGet<BulkOverview>(path + "/overview", { historyPage, draftPage });
export const createBulkLabel = (name: string) => apiPost<Label>(path + "/labels", { name });
export const editBulkLabel = (id: number, data: { name?: string; active?: boolean }) => apiPatch<Label>(path + "/labels/" + id, data);
export const searchAudience = (role: AudienceRole, q: string, after = 0) =>
  apiPost<{ users: RecipientOption[]; nextCursor: number | null }>(path + "/users/search", { role, q, ...(after ? { after } : {}) });
export const getBulkDraft = (id: string) => apiGet<DraftDocument>(path + "/drafts/" + id);
export const deleteBulkDraft = (id: string, revision: number) => apiDelete<void>(path + "/drafts/" + id, { body: { revision } });
export const getBulkHistoryContent = (id: string) => apiGet<{ content: BulkContent; delivery?: BulkDeliveryCount[] }>(path + "/history/" + id);
export const saveBulkDraft = (id: string, revision: number, draft: BulkDraft) =>
  apiPost<DraftDocument>(path + "/drafts", { id, revision, draft });
export const previewBulkDraft = (draft: BulkDraft) => apiPost<BulkSummary>(path + "/preview", { draft });
export const reviewBulkDraft = (id: string, revision: number) => apiPost<Review>(path + "/drafts/" + id + "/review", { revision });
export const confirmBulkDraft = (id: string, review: Review, simulation: boolean) =>
  apiPost<{ id: string; confirmedAt: string; summary: BulkSummary; simulated: boolean }>(path + "/drafts/" + id + "/confirm",
    { reviewId: review.reviewId, revision: review.revision, confirmed: true, simulation });
export const simulateSelfTest = (requestKey: string, purpose: Purpose, content: BulkContent) =>
  apiPost<{ simulated: true; content: BulkContent; channels: string[] }>(path + "/test", { requestKey, purpose, content, confirmed: true });
export const uploadBulkPhoto = (file: File) => {
  const body = new FormData();
  body.set("file", file);
  return apiPost<{ id: string }>(path + "/media", body);
};
export const bulkPhotoSrc = (id: string) => /^[a-f\d-]{36}$/i.test(id) ? API_URL.replace(/\/$/, "") + path + "/media/" + id : undefined;
