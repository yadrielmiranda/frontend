import type {
  InstallationPriceProfile,
  InstallationProfileAdjustment,
} from "./types";

export type ProfileAdjustmentDraft = Omit<
  InstallationProfileAdjustment,
  "value" | "legacyLineRounding"
> & { value: string };
export type ProfileAdjustmentDrafts = Record<string, ProfileAdjustmentDraft>;

export const profileAdjustmentKey = (
  serviceId: number,
  ruleId: number | null,
) => `${serviceId}:${ruleId ?? "base"}`;

export function profileAdjustmentDrafts(
  profile: InstallationPriceProfile,
): ProfileAdjustmentDrafts {
  return Object.fromEntries(
    (profile.adjustments ?? []).map(({ serviceId, ruleId, type, value }) => [
      profileAdjustmentKey(serviceId, ruleId),
      { serviceId, ruleId, type, value: String(Number(value)) },
    ]),
  );
}

export function profileAdjustmentError(
  drafts: ProfileAdjustmentDrafts,
  original?: InstallationPriceProfile,
) {
  for (const draft of Object.values(drafts)) {
    const value = Number(draft.value);
    const saved = original?.adjustments?.find(
      (item) =>
        item.serviceId === draft.serviceId && item.ruleId === draft.ruleId,
    );
    const unchangedLegacy =
      saved?.legacyLineRounding &&
      draft.type === "PERCENT" &&
      value > -100 &&
      saved.type === draft.type &&
      Number(saved.value) === value;
    if (
      !/^-?\d+(?:\.\d{1,4})?$/.test(draft.value) ||
      !Number.isFinite(value) ||
      (value < 0 && !unchangedLegacy)
    ) {
      return "Enter a valid increase: zero or a positive number with up to four decimal places.";
    }
    if (value > (draft.type === "PERCENT" ? 999999.9999 : 99999999.9999)) {
      return draft.type === "PERCENT"
        ? "Percentage increases cannot exceed 999,999.9999%."
        : "Amount increases cannot exceed $99,999,999.9999.";
    }
  }
  return null;
}
