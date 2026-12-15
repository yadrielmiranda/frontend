"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Hammer, Store, Truck } from "lucide-react";
import { toast } from "sonner";
import { isApiError } from "@/app/api/_base";
import {
  quoteEstimateDelivery, type EstimateDeliveryQuote, type EstimateFulfillment,
  type SaveEstimateFulfillment,
} from "@/app/api/estimate-fulfillment.api";
import { AddressAutocomplete } from "@/components/address-autocomplete";
import { AddressConfirmationPanel } from "@/components/address-confirmation-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addressKey, addressText, useAddressConfirmation, withoutLocation } from "@/lib/use-address-confirmation";
import type { FulfillmentState } from "@/lib/estimate-fulfillment-policy";
import type { InstallationAddress } from "@/lib/types";
import { US_STATES } from "@/lib/us-states";
import { formatMoney } from "@/lib/formatters";
import { fulfillmentCopy } from "./estimate-fulfillment-copy";
import { EstimateFulfillmentSummary } from "./estimate-fulfillment-summary";

type Locale = keyof typeof fulfillmentCopy;

export function EstimateFulfillmentPanel({ estimateId, state, suggestedAddress, locale = "en", disabled = false,
  installationActive = false, installationDisabled = false, onInstallation, onSave, onCancel, onRefresh, onReviewStateChange }: {
  estimateId: number;
  state: FulfillmentState;
  suggestedAddress: InstallationAddress;
  locale?: Locale;
  disabled?: boolean;
  installationActive?: boolean;
  installationDisabled?: boolean;
  onInstallation: () => void;
  onSave: (choice: SaveEstimateFulfillment) => Promise<EstimateFulfillment | null>;
  onCancel: () => Promise<EstimateFulfillment | null>;
  onRefresh: () => Promise<void>;
  onReviewStateChange?: (pending: boolean) => void;
}) {
  const copy = fulfillmentCopy[locale];
  const id = useId();
  const data = state.data;
  const [editingRevision, setEditingRevision] = useState<string | null>();
  const editing = editingRevision !== undefined && editingRevision === data?.revision && data.eligible &&
    (!data.choice || data.choice === "DELIVERY") && !data.locked && !installationActive;
  const [address, setAddress] = useState<InstallationAddress>(data?.destination ?? suggestedAddress);
  const [quote, setQuote] = useState<{ context: string; addressKey: string; value: EstimateDeliveryQuote } | null>(null);
  const [checking, setChecking] = useState(false);
  const [failure, setFailure] = useState<"outside" | "quoteError" | "saveError" | "cancelError" | "changed" | null>(null);
  const request = useRef(0);
  const mounted = useRef(true);
  const busy = checking || state.saving;
  const cannotEdit = disabled || busy || state.loading || state.error || Boolean(data?.locked) || installationActive;
  const context = `${estimateId}:${data?.revision ?? "none"}:${data?.locked}:${disabled}:${installationActive}`;
  const latest = useRef({ context, address: addressKey(address) });
  latest.current = { context, address: addressKey(address) };
  const confirmation = useAddressConfirmation({ purpose: "DELIVERY", address, contextKey: context,
    disabled: cannotEdit, onAddressChange: next => { setAddress(next); setQuote(null); } });

  useEffect(() => {
    mounted.current = true;
    const requests = request;
    return () => { mounted.current = false; requests.current++; };
  }, []);
  useEffect(() => {
    onReviewStateChange?.(editing);
    return () => onReviewStateChange?.(false);
  }, [editing, onReviewStateChange]);
  const validQuote = quote && quote.context === context && quote.addressKey === addressKey(address) ? quote.value : null;
  function edit(next: InstallationAddress) {
    request.current++;
    setChecking(false);
    confirmation.invalidate();
    setAddress(withoutLocation(next));
    setQuote(null);
    setFailure(null);
  }
  async function refreshAfterConflict() {
    setEditingRevision(undefined);
    setQuote(null);
    setFailure("changed");
    await onRefresh();
  }
  async function check() {
    if (cannotEdit || !confirmation.isConfirmed) return;
    const version = ++request.current;
    const key = addressKey(address);
    setChecking(true); setFailure(null); setQuote(null);
    try {
      const result = await quoteEstimateDelivery(estimateId, address);
      if (!mounted.current || version !== request.current || latest.current.context !== context || latest.current.address !== key) return;
      setAddress(result.destination);
      setQuote({ context, addressKey: addressKey(result.destination), value: result });
    } catch (error) {
      if (!mounted.current || version !== request.current || latest.current.context !== context || latest.current.address !== key) return;
      if (isApiError(error) && error.status === 409) {
        await refreshAfterConflict();
        return;
      }
      if (!confirmation.handleFinalError(error)) {
        setFailure(isApiError(error) && error.data && typeof error.data === "object" && "code" in error.data
          && error.data.code === "DELIVERY_OUTSIDE_COVERAGE" ? "outside" : "quoteError");
      }
    } finally { if (mounted.current && version === request.current) setChecking(false); }
  }
  async function save(choice: "PICKUP" | "DELIVERY" | null) {
    if (cannotEdit || !data?.eligible || choice === "DELIVERY" && !validQuote) return;
    setFailure(null);
    try {
      const next = choice === null ? await onCancel() : await onSave(
        choice === "PICKUP" ? { choice, revision: data.revision }
          : { choice, address: validQuote!.destination, quoteKey: validQuote!.quoteKey, revision: data.revision },
      );
      if (!mounted.current || !latest.current.context.startsWith(`${estimateId}:`)) return;
      if (next) { setEditingRevision(undefined); setQuote(null); toast.success(choice ? copy.saved : copy.canceled); }
    } catch (error) {
      if (!mounted.current || latest.current.context !== context) return;
      if (choice === "DELIVERY" && confirmation.handleFinalError(error)) { setQuote(null); return; }
      if (isApiError(error) && error.status === 409) await refreshAfterConflict();
      else setFailure(choice ? "saveError" : "cancelError");
    }
  }

  if (state.error) return <section className="rounded-xl border p-5"><p role="alert">{copy.loadError}</p>
    <Button type="button" variant="outline" className="mt-3" onClick={() => void onRefresh()}>{copy.retry}</Button></section>;
  if (installationActive) return null;
  if (state.loading && !data) return <section role="status" className="rounded-xl border p-5">{copy.loading}</section>;
  if (!data?.eligible || (data.locked && !data.choice)) return null;
  const beginDelivery = () => {
    edit(data.destination ?? { ...suggestedAddress, state: suggestedAddress.state || "FL" });
    setEditingRevision(data.revision);
  };
  const options = [
    { label: copy.installation, hint: copy.installationHint, icon: Hammer, action: onInstallation, disabled: installationDisabled },
    { label: copy.delivery, hint: copy.deliveryHint, icon: Truck, action: beginDelivery },
    { label: copy.pickup, hint: copy.pickupHint, icon: Store, action: () => void save("PICKUP") },
  ];
  return <section className="space-y-4 rounded-xl border border-slate-300 bg-white p-4 sm:p-5" lang={locale}>
    {!data.choice && !editing && state.saving && <p role="status" className="text-sm font-semibold">{copy.pickup} · {copy.saving}</p>}
    {!data.choice && !editing && !state.saving && <>
      <div><h3 className="font-semibold">{copy.title}</h3><p className="mt-1 text-sm text-slate-600">{copy.intro}</p></div>
      <div className="grid gap-3 md:grid-cols-3">
        {options.map(({ label, hint, icon: Icon, action, disabled: unavailable }, index) => (
          <Button key={label} type="button" variant="outline" aria-label={label} aria-describedby={`${id}-hint-${index}`}
            className="h-auto min-w-0 items-start justify-start gap-3 whitespace-normal rounded-lg p-4 text-left hover:border-blue-400 hover:bg-blue-50"
            disabled={cannotEdit || unavailable} onClick={action}>
            <Icon aria-hidden="true" className="mt-0.5 size-5 text-blue-700" />
            <span><strong className="block text-base font-semibold">{label}</strong>
              <span id={`${id}-hint-${index}`} className="mt-1 block font-normal text-slate-600">{hint}</span>
            </span>
          </Button>
        ))}
      </div>
    </>}
    {data.choice && !editing && <>
      <EstimateFulfillmentSummary locale={locale} selection={{ choice: data.choice, deliveryTotal: data.pricing?.total ?? null }} />
      {data.destination && data.choice === "DELIVERY" && <p className="break-words text-sm">{addressText(data.destination)}</p>}
      {data.locked && <p className="text-xs text-slate-600">{copy.locked}</p>}
      {!data.locked && data.revision && data.choice !== "INSTALLATION" && <div className="flex flex-wrap gap-2">
        {data.choice === "DELIVERY" && <Button type="button" variant="outline" disabled={cannotEdit} onClick={beginDelivery}>{copy.change}</Button>}
        <Button type="button" variant="outline" className="border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800"
          disabled={cannotEdit} onClick={() => void save(null)}>
          {data.choice === "DELIVERY" ? copy.cancelDelivery : copy.cancelPickup}
        </Button>
      </div>}
    </>}
    {editing && <>
      <h3 className="flex items-center gap-2 font-semibold"><Truck className="size-5" aria-hidden="true" />{copy.delivery}</h3>
      <fieldset disabled={cannotEdit} className="min-w-0 space-y-3 rounded-lg border p-3 sm:p-4">
        <legend className="px-1 font-semibold">{copy.address}</legend>
        <div><Label htmlFor={`${id}-street`}>{copy.street}</Label>
          <AddressAutocomplete id={`${id}-street`} locale={locale} required maxLength={150} value={address.street} disabled={cannotEdit}
            contextKey={[address.city, address.state, address.postalCode].join("|")}
            onChange={event => edit({ ...address, street: event.target.value })}
            onAddressSelect={place => edit({ ...place, addressLine2: place.addressLine2 ?? address.addressLine2 })} /></div>
        <div><Label htmlFor={`${id}-unit`}>{copy.unit}</Label><Input id={`${id}-unit`} autoComplete="address-line2" maxLength={150}
          value={address.addressLine2 ?? ""} onChange={event => edit({ ...address, addressLine2: event.target.value })} /></div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><Label htmlFor={`${id}-city`}>{copy.city}</Label><Input id={`${id}-city`} required maxLength={100} autoComplete="address-level2"
            value={address.city} onChange={event => edit({ ...address, city: event.target.value })} /></div>
          <div><Label htmlFor={`${id}-state`}>{copy.state}</Label><select id={`${id}-state`} className="h-9 w-full rounded-md border px-2" value={address.state}
            onChange={event => edit({ ...address, state: event.target.value })}>{US_STATES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></div>
          <div><Label htmlFor={`${id}-zip`}>{copy.zip}</Label><Input id={`${id}-zip`} required maxLength={10} autoComplete="postal-code" inputMode="numeric"
            value={address.postalCode} onChange={event => edit({ ...address, postalCode: event.target.value })} /></div>
        </div>
        <AddressConfirmationPanel confirmation={confirmation} address={address} purpose="delivery" locale={locale}
          disabled={cannotEdit || confirmation.checking} onEdit={() => edit(address)} />
        {!confirmation.isConfirmed && <Button type="button" variant="outline" disabled={cannotEdit || confirmation.checking}
          onClick={() => void confirmation.review()}>{locale === "es" ? "Verificar dirección" : "Verify address"}</Button>}
        {validQuote && <dl className="space-y-2 rounded-lg bg-slate-50 p-3 text-sm" aria-label={copy.deliveryCharge}>
          <div className="flex justify-between"><dt>{copy.base} ({validQuote.pricing.includedMiles} {copy.miles})</dt><dd>{formatMoney(validQuote.pricing.basePrice)}</dd></div>
          {Number(validQuote.pricing.additionalMiles) > 0 && <div className="flex justify-between"><dt>{copy.extra} ({validQuote.pricing.additionalMiles} {copy.miles})</dt><dd>{formatMoney(validQuote.pricing.additionalMileageCharge)}</dd></div>}
          <div className="flex justify-between border-t pt-2 font-semibold"><dt>{copy.deliveryCharge}</dt><dd>{formatMoney(validQuote.pricing.total)}</dd></div>
          <div className="text-slate-600"><dt className="sr-only">{copy.deliveryCharge}</dt><dd>{copy.chargedLater}</dd></div>
        </dl>}
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => { edit(address); setEditingRevision(undefined); }}>
          {data.choice ? copy.discard : copy.cancel}
        </Button>
        <Button type="button" disabled={cannotEdit || !validQuote && !confirmation.isConfirmed} onClick={() => void (validQuote ? save("DELIVERY") : check())}>
          {checking ? copy.checking : state.saving ? copy.saving : validQuote ? copy.saveDelivery : copy.quote}</Button>
      </div>
    </>}
    {failure && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{copy[failure]}</p>}
  </section>;
}
