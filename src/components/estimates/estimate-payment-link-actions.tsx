"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, Loader2, Share2 } from "lucide-react";
import { toast } from "sonner";

import { getOrCreateEstimatePublicToken } from "@/app/api/estimates.api";
import { getEstimateFulfillment } from "@/app/api/estimate-fulfillment.api";
import { Button } from "@/components/ui/button";
import type { CompanyLocale } from "@/components/company/company-content";
import { estimateActionError, estimateActionText } from "@/lib/estimate-action-language";
import { fulfillmentBlocksPayment } from "@/lib/estimate-fulfillment-policy";

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand("copy");
  textarea.remove();

  if (!copied) throw new Error("Could not copy the payment link.");
}

export function EstimatePaymentLinkActions({
  estimateId,
  estimateNumber,
  showShare = false,
  size = "default",
  beforeAction,
  firstPaymentExpiresAt,
  disabled = false,
  checkFulfillment = false,
  onFulfillmentBlocked,
  locale = "en",
}: {
  estimateId: number;
  estimateNumber?: string;
  showShare?: boolean;
  size?: "default" | "sm";
  beforeAction?: () => Promise<boolean>;
  firstPaymentExpiresAt?: string | null;
  disabled?: boolean;
  checkFulfillment?: boolean;
  onFulfillmentBlocked?: () => void;
  locale?: CompanyLocale;
}) {
  const [busyAction, setBusyAction] = useState<"copy" | "share" | null>(null);
  const inFlight = useRef(false);
  const version = useRef(0);
  const t = estimateActionText.bind(null, locale);

  useEffect(() => {
    const generation = version;
    return () => { generation.current++; };
  }, [estimateId, disabled, checkFulfillment, firstPaymentExpiresAt]);

  const handlePaymentLink = async (action: "copy" | "share") => {
    const expired = () => firstPaymentExpiresAt && Date.parse(firstPaymentExpiresAt) <= Date.now();
    if (disabled || inFlight.current || expired()) return;
    inFlight.current = true;
    const started = version.current;
    setBusyAction(action);
    try {
      if (beforeAction && !(await beforeAction())) return;
      if (started !== version.current || expired()) return;
      // The row or editor may predate a cancellation in another tab. Check before requesting
      // the shared token, which is also used for non-payment estimate links.
      if (checkFulfillment) {
        const data = await getEstimateFulfillment(estimateId).catch(error => {
          if (started === version.current) onFulfillmentBlocked?.();
          throw error;
        });
        if (started !== version.current) return;
        if (!data || typeof data.eligible !== "boolean" ||
            fulfillmentBlocksPayment({ data, loading: false, saving: false, error: false })) {
          onFulfillmentBlocked?.();
          toast.error(t("Confirm installation, delivery or pickup before sharing a payment link."));
          return;
        }
      }
      if (expired()) return;
      const response = await getOrCreateEstimatePublicToken(estimateId, "detailed");
      if (started !== version.current || expired()) return;
      if (!response.token) throw new Error("Could not generate the payment link.");
      const url = `${window.location.origin}/public/payments/${response.token}`;
      if (action === "share" && navigator.share) {
        const label = estimateNumber ? ` #${estimateNumber}` : "";
        await navigator.share({
          title: `Project payment${label}`,
          text: `Use this secure link to pay project charge${label}.`,
          url,
        });
      } else {
        await copyText(url);
        toast.success(t("Payment link copied."));
      }
    } catch (error) {
      if (started === version.current && (error as DOMException)?.name !== "AbortError") {
        toast.error(estimateActionError(locale, error, t(action === "share"
          ? "Could not share the payment link." : "Could not copy the payment link.")));
      }
    } finally {
      inFlight.current = false;
      setBusyAction(null);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <Button
        type="button"
        size={size}
        variant="outline"
        disabled={disabled || busyAction !== null}
        onClick={() => void handlePaymentLink("copy")}
      >
        {busyAction === "copy" ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Copy className="h-4 w-4" />
        )}
        {t(busyAction === "copy" ? "Copying..." : "Copy payment link")}
      </Button>

      {showShare && (
        <Button
          type="button"
          size={size}
          disabled={disabled || busyAction !== null}
          onClick={() => void handlePaymentLink("share")}
        >
          {busyAction === "share" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Share2 className="h-4 w-4" />
          )}
          {t("Share payment link")}
        </Button>
      )}
    </div>
  );
}
