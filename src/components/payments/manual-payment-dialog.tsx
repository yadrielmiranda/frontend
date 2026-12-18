"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote, Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
  recordManualPayment,
  type ManualPaymentItem,
  type ManualPaymentResult,
} from "@/app/api/payments.api";
import { isApiError } from "@/app/api/_base";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/formatters";
import type { PaymentMethod, PaymentType } from "@/lib/types";
import type { CompanyLocale } from "@/components/company/company-content";
import type { PaymentSchedule, PaymentScheduleRow } from "@/lib/payment-plan";
import { previewCustomPayment } from "@/lib/custom-payment";
import { usePaymentQuote } from "@/components/payments/use-payment-quote";
import { checkoutErrorText } from "@/lib/estimate-payment-language";
import { isEstimateExpiredError, paymentExpiryNotice } from "@/lib/first-payment-expiry";
import { CustomPaymentAmount, customPaymentErrorText } from "./custom-payment-amount";

type ManualMethod = Exclude<PaymentMethod, "CARD" | "BANK">;

const cents = (amount: number | string) => Math.round(Number(amount) * 100);

function installmentItem(row: PaymentScheduleRow, amount: number | string): ManualPaymentItem {
  return {
    sequence: row.sequence,
    amountCents: cents(amount),
    ...(row.kind === "CITY_FEE" ? { cityFeeCents: cents(row.amount) } : {}),
  };
}

function paymentChangedNotice(locale: CompanyLocale, confirmed: number, current: unknown) {
  const previous = formatMoney(confirmed / 100);
  const updated = typeof current === "number" && Number.isSafeInteger(current) && current >= 0 && current !== confirmed
    ? formatMoney(current / 100) : null;
  return locale === "es"
    ? `No se registró el pago. Confirmaste ${previous}. ${updated ? `El importe actual es ${updated}.` : "Los detalles del pago cambiaron."} Revisa los datos actualizados y vuelve a verificar los fondos.`
    : `Payment not recorded. You confirmed ${previous}. ${updated ? `The current amount is ${updated}.` : "The payment details changed."} Review the updated details and verify the funds again.`;
}

const manualPaymentErrorsEs = new Map([
  ["This delivery with installation requires staff review before payment.", "Nuestro equipo debe revisar esta entrega con instalación antes del pago."],
  ["Confirm that the funds are already available before recording a manual payment.", "Confirma que los fondos ya están disponibles antes de registrar el pago manual."],
  ["Card and Stripe bank payments must be confirmed through Stripe. Use ACH or WIRE for a verified manual bank payment.", "Confirma en Stripe los pagos procesados por Stripe. Para registrar una transferencia bancaria verificada, selecciona ACH o transferencia bancaria."],
  ["A check number, transfer confirmation, or receipt reference is required.", "Escribe el número del cheque, la confirmación de la transferencia o la referencia del recibo."],
  ["Invalid payment date.", "Escribe una fecha de pago válida."],
  ["Payment date cannot be in the future.", "La fecha de pago debe ser de hoy o anterior."],
  ["Only administrators or the internal dealer who owns this estimate can record a manual payment.", "Solo un administrador o el distribuidor interno titular de esta cotización puede registrar un pago manual."],
  ["Confirm customer acceptance of the City Fee adjustment.", "Confirma que el cliente aceptó el ajuste de la tasa municipal."],
  ["This charge is already paid or requires refund review.", "Este cargo ya está pagado o tiene un reembolso pendiente de revisión."],
  ["This refund is under administrative review. No replacement payment is available yet.", "El reembolso está en revisión. Aún no se puede volver a cobrar este concepto."],
  ["This charge is already covered.", "Este cargo ya está cubierto."],
  ["This installment is not available for payment. Refresh the payment schedule.", "Esta cuota ya no está disponible para pago. Revisa el plan de pagos actualizado."],
  ["This estimate already has an order.", "Esta cotización ya tiene una orden."],
  ["A new checkout was opened. Close it before recording a manual payment.", "Se inició otro pago. Cierra ese pago antes de registrar el pago manual."],
]);

const localDateTimeValue = () => {
  const date = new Date();
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};

export function ManualPaymentDialog({
  locale = "en",
  estimateId,
  type,
  sequence,
  installationQuoteVersion,
  sequences,
  payFullBalance = false,
  amount,
  paymentSchedule,
  customAmount,
  label,
  disabled = false,
  requiresDepositTerms = false,
  requiresCityFeeAcceptance = false,
  cityFeeAmount,
  depositTerms,
  beforeSubmit,
  onRecorded,
  fulfillmentRevision,
  onPaymentError,
}: {
  locale?: CompanyLocale;
  estimateId: number;
  type: PaymentType;
  sequence?: number;
  installationQuoteVersion?: number;
  sequences?: number[];
  payFullBalance?: boolean;
  amount: number;
  paymentSchedule?: PaymentSchedule | null;
  customAmount?: number;
  label?: string;
  disabled?: boolean;
  requiresDepositTerms?: boolean;
  requiresCityFeeAcceptance?: boolean;
  cityFeeAmount?: number;
  depositTerms?: string | null;
  beforeSubmit?: () => Promise<boolean>;
  onRecorded?: (payment: ManualPaymentResult) => void;
  fulfillmentRevision?: string;
  onPaymentError?: (error: unknown) => void;
}) {
  const spanish = locale === "es";
  const router = useRouter();
  const submitting = useRef(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<ManualMethod>("CHECK");
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [paidAt, setPaidAt] = useState(localDateTimeValue);
  const [verifiedKey, setVerifiedKey] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [cityFeeAccepted, setCityFeeAccepted] = useState(false);
  const [manualCustom, setManualCustom] = useState(customAmount !== undefined);
  const [customInput, setCustomInput] = useState(customAmount?.toFixed(2) ?? "");
  const draft = previewCustomPayment(paymentSchedule, customInput);
  const preview = usePaymentQuote(open && manualCustom && !draft.error
    ? { estimateId, type: "INSTALLMENT", manual: true, customAmount: draft.amount, expectedBalance: draft.maximum }
    : null, JSON.stringify([paymentSchedule?.rows, fulfillmentRevision]));
  const custom = previewCustomPayment(paymentSchedule, customInput, preview.quote);
  const acceptsCityFee = manualCustom ? Boolean(custom.cityFeeKey) : requiresCityFeeAcceptance;
  const acceptedCityAmount = manualCustom ? custom.cityFeeAmount : cityFeeAmount ?? amount;

  // Keep the manual receipt tied to the displayed principal and its allocations,
  // including zero-value confirmations. A reviewed refund retains its sequence.
  const confirmedAmountCents = cents(manualCustom ? custom.amount : amount);
  const selected = payFullBalance ? paymentSchedule?.fullBalance?.sequences : sequences ?? (sequence ? [sequence] : []);
  const chargeSequence = sequence ?? (type === "INSTALLATION" ? installationQuoteVersion
    : type === "DELIVERY" || type === "EXTRA" ? undefined : 1);
  const confirmedItems: ManualPaymentItem[] = manualCustom
    ? custom.allocations.map(({ row, amount }) => installmentItem(row, amount))
    : type === "INSTALLMENT"
      ? (paymentSchedule?.rows ?? []).filter(row => selected?.includes(row.sequence)).map(row => installmentItem(row, row.balance))
      : chargeSequence ? [{ sequence: chargeSequence, amountCents: confirmedAmountCents }] : [];
  const validSelection = Number.isSafeInteger(confirmedAmountCents) && confirmedAmountCents > 0 &&
    (manualCustom || type !== "INSTALLMENT" || confirmedItems.length === selected?.length) &&
    confirmedItems.every(item => Number.isSafeInteger(item.sequence) && item.sequence > 0 &&
      Number.isSafeInteger(item.amountCents) && item.amountCents >= 0 &&
      (item.cityFeeCents == null || Number.isSafeInteger(item.cityFeeCents) && item.cityFeeCents >= 0)) &&
    confirmedItems.reduce((sum, item) => sum + item.amountCents, 0) === confirmedAmountCents;
  const selectionKey = JSON.stringify([estimateId, type, manualCustom, payFullBalance, confirmedAmountCents,
    confirmedItems, manualCustom && custom.maximum, fulfillmentRevision, requiresDepositTerms, acceptsCityFee, acceptedCityAmount]);
  const verificationKey = JSON.stringify([selectionKey, method, reference, paidAt]);
  const fundsVerified = verifiedKey === verificationKey;
  const resetConfirmation = () => {
    setVerifiedKey(null);
    setTermsAccepted(false);
    setCityFeeAccepted(false);
  };
  useEffect(resetConfirmation, [selectionKey]);
  const close = () => {
    setOpen(false);
    resetConfirmation();
  };

  const submit = async () => {
    if (disabled || busy || submitting.current) return;
    if (manualCustom && !custom.valid) {
      if (custom.error) toast.error(customPaymentErrorText(locale, custom.error));
      return;
    }
    if (!validSelection) return;
    if (!reference.trim()) {
      toast.error(spanish ? "Escribe la referencia del cheque, la transferencia o el recibo." : "Enter the check, transfer, or receipt reference.");
      return;
    }
    if (!fundsVerified) {
      toast.error(spanish ? "Confirma que ya verificaste los fondos." : "Confirm that the funds are already verified.");
      return;
    }
    if (requiresDepositTerms && !termsAccepted) {
      toast.error(spanish ? "Confirma que el cliente aceptó las condiciones del depósito." : "Confirm acceptance of the deposit terms.");
      return;
    }
    if (acceptsCityFee && !cityFeeAccepted) { toast.error(spanish ? "Confirma que el cliente aceptó el ajuste de la tasa municipal." : "Confirm customer acceptance of the City Fee adjustment."); return; }
    if (!paidAt || Number.isNaN(new Date(paidAt).getTime())) {
      toast.error(spanish ? "Escribe una fecha de pago válida." : "Enter a valid payment date.");
      return;
    }

    submitting.current = true;
    setBusy(true);
    setVerifiedKey(null);
    try {
      if (beforeSubmit && !(await beforeSubmit())) return;
      const payment = await recordManualPayment({
        estimateId,
        type: manualCustom ? "INSTALLMENT" : type,
        confirmedAmountCents,
        confirmedItems,
        sequence: manualCustom ? undefined : sequence,
        sequences: manualCustom ? undefined : sequences,
        ...(manualCustom ? { customAmount: custom.amount, expectedBalance: custom.maximum }
          : payFullBalance ? { payFullBalance: true, expectedBalance: amount } : {}),
        method,
        fundsVerified: true,
        cityFeeAccepted: acceptsCityFee ? cityFeeAccepted : undefined,
        fulfillmentRevision,
        reference: reference.trim(),
        note: note.trim() || undefined,
        paidAt: new Date(paidAt).toISOString(),
        installationDepositTermsAccepted: requiresDepositTerms
          ? termsAccepted
          : undefined,
      });
      toast.success(spanish ? "Pago registrado." : "Payment recorded.");
      close();
      onRecorded?.(payment);
    } catch (error) {
      onPaymentError?.(error);
      if (isEstimateExpiredError(error)) {
        close();
        toast.error(paymentExpiryNotice(locale, false));
        return;
      }
      if (isApiError(error) && error.status === 409) {
        close();
        router.refresh();
        const data = error.data;
        if (data && typeof data === "object" && "code" in data && data.code === "MANUAL_PAYMENT_CHANGED") {
          toast.error(paymentChangedNotice(locale, confirmedAmountCents,
            "currentAmountCents" in data ? data.currentAmountCents : undefined));
          return;
        }
      }
      const message = error instanceof Error ? error.message : "";
      toast.error(spanish
        ? manualPaymentErrorsEs.get(message) ?? "No se pudo registrar el pago. Revisa los datos y el saldo actual."
        : message || "Could not record the payment.");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => {
      if (!busy) {
        if (next) setOpen(true);
        else close();
      }
    }}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" disabled={disabled}>
          <Banknote className="h-4 w-4" /> {label ?? (spanish ? "Registrar pago manual" : "Record manual payment")}
        </Button>
      </DialogTrigger>
      <DialogContent lang={locale} closeLabel={spanish ? "Cerrar" : "Close"} className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{spanish ? "Registrar un pago manual verificado" : "Record confirmed manual payment"}</DialogTitle>
          <DialogDescription>
            {spanish ? "Registra el importe recibido como abono al saldo seleccionado del proyecto. Hazlo después de verificar que los fondos están disponibles." : "This records the confirmed amount against the selected project balance. Use it only after the funds are visible and verified."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {manualCustom ? <CustomPaymentAmount locale={locale} input={customInput} preview={custom} disabled={busy}
            onChange={value => { setCustomInput(value); resetConfirmation(); }} /> : <div className="rounded-lg border bg-slate-50 p-3 text-sm">
            <div className="text-muted-foreground">{spanish ? "Importe recibido" : "Amount received"}</div>
            <div className="text-xl font-semibold">{formatMoney(amount)}</div>
            {!validSelection && <p role="alert" className="mt-2 text-amber-800">{spanish
              ? "No se pudo verificar el concepto o el importe. Actualiza la página antes de registrar el pago."
              : "The charge or amount could not be verified. Refresh before recording the payment."}</p>}
          </div>}
          {manualCustom && preview.error != null && <p role="alert" className="text-sm text-amber-800">{checkoutErrorText(locale, preview.error)}</p>}
          {custom.available && customAmount === undefined && <Button type="button" variant="outline" disabled={busy} onClick={() => {
            setManualCustom(!manualCustom); resetConfirmation();
          }}>{manualCustom
            ? (spanish ? "Usar el importe de la cuota" : "Use scheduled amount")
            : (spanish ? "Pagar otro importe" : "Pay another amount")}</Button>}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label>{spanish ? "Método de pago" : "Payment method"}</Label>
              <Select
                value={method}
                disabled={busy}
                onValueChange={value => { setMethod(value as ManualMethod); setVerifiedKey(null); }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CHECK">{spanish ? "Cheque" : "Check"}</SelectItem>
                  <SelectItem value="ZELLE">Zelle</SelectItem>
                  <SelectItem value="CASH">{spanish ? "Efectivo" : "Cash"}</SelectItem>
                  <SelectItem value="ACH">ACH</SelectItem>
                  <SelectItem value="WIRE">{spanish ? "Transferencia bancaria" : "Wire transfer"}</SelectItem>
                  <SelectItem value="OTHER">{spanish ? "Otro" : "Other"}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="manual-paid-at">{spanish ? "Fecha de pago" : "Payment date"}</Label>
              <Input
                id="manual-paid-at"
                type="datetime-local"
                value={paidAt}
                disabled={busy}
                onChange={event => { setPaidAt(event.target.value); setVerifiedKey(null); }}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="manual-reference">{spanish ? "Referencia" : "Reference"}</Label>
            <Input
              id="manual-reference"
              value={reference}
              disabled={busy}
              maxLength={150}
              onChange={event => { setReference(event.target.value); setVerifiedKey(null); }}
              placeholder={spanish ? "Número de cheque, confirmación o recibo" : "Check number, confirmation, or receipt"}
            />
          </div>

          <div>
            <Label htmlFor="manual-note">{spanish ? "Nota interna (opcional)" : "Internal note (optional)"}</Label>
            <Textarea
              id="manual-note"
              value={note}
              disabled={busy}
              maxLength={1000}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>

          {acceptsCityFee && (
            <label className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
              <Checkbox disabled={busy} checked={cityFeeAccepted} onCheckedChange={value => setCityFeeAccepted(value === true)} />
              <span>{spanish ? "El cliente aceptó el ajuste de la tasa municipal de " : "The customer accepted the City Fee adjustment of "}{formatMoney(acceptedCityAmount)}.</span>
            </label>
          )}
          {requiresDepositTerms && (
            <label className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <Checkbox
                checked={termsAccepted}
                disabled={busy}
                onCheckedChange={(checked) =>
                  setTermsAccepted(Boolean(checked))
                }
                className="mt-0.5"
              />
              <span>
                <strong className="block">
                  {spanish ? "El cliente aceptó las condiciones del depósito no reembolsable" : "Customer accepted the non-refundable deposit terms"}
                </strong>
                {depositTerms && (
                  <span className="mt-1 block text-xs">{depositTerms}</span>
                )}
              </span>
            </label>
          )}

          <label className="flex items-start gap-3 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-950">
            <Checkbox
              checked={fundsVerified}
              disabled={busy || disabled || !validSelection}
              onCheckedChange={checked => setVerifiedKey(checked === true ? verificationKey : null)}
              className="mt-0.5"
            />
            <strong>
              {spanish ? "Verifiqué que estos fondos ya están disponibles en la cuenta de la empresa." : "I verified that these funds are already available in the company account."}
            </strong>
          </label>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            disabled={busy}
            onClick={close}
          >
            {spanish ? "Cancelar" : "Cancel"}
          </Button>
          <Button
            disabled={
              busy ||
              disabled ||
              !validSelection ||
              !reference.trim() ||
              !fundsVerified ||
              (manualCustom && !custom.valid) ||
              (requiresDepositTerms && !termsAccepted) ||
              (acceptsCityFee && !cityFeeAccepted)
            }
            onClick={() => void submit()}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {spanish ? "Marcar como pagado" : "Mark paid"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
