"use client";

import { useState } from "react";
import type { CompanyLocale } from "@/components/company/company-content";
import type { InstallationJob } from "./types";
import { updatedQuoteMessage } from "@/lib/estimate-action-language";

export function useQuoteReview(job: InstallationJob | null, locale: CompanyLocale) {
  const token = job?.quoteReviewToken?.trim() || null;
  const [staleToken, setStaleToken] = useState<string | null>(null);
  const [draft, setDraft] = useState({ token, comment: "", updated: false });

  // A refresh can change prices even when the quote ID stays the same.
  if (draft.token !== token) {
    setDraft({ token, comment: "", updated: Boolean(draft.token && token) });
  }

  const stale = Boolean(token && token === staleToken);
  const available = token && !stale;
  return {
    token: available ? token : null,
    stale,
    comment: available && draft.token === token ? draft.comment : "",
    setComment: (comment: string) => setDraft({ ...draft, comment }),
    invalidate: () => {
      setStaleToken(token);
      setDraft(current => current.token === token ? { ...current, comment: "" } : current);
    },
    notice: !available
      ? (locale === "es"
        ? "Recarga la página para consultar la cotización vigente antes de responder."
        : "Reload the page to see the current quote before responding.")
      : draft.updated ? updatedQuoteMessage[locale] : null,
  };
}
