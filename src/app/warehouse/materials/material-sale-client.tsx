"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { isApiError } from "@/app/api/_base";
import { cancelMaterialCheckout, materialCheckout, materialSale, materialSaleAction, recordMaterialPayment, reviewMaterialRefund, syncMaterialPayments, type MaterialRefundDecision, type MaterialRefundReview, type MaterialSale } from "@/app/api/materials.api";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { MaterialField, MaterialNotice, MaterialSubmit, materialInputClass, materialPanelClass, money, useMaterialAction } from "./materials-shared";
import { MaterialSaleReceipts, MaterialSaleSummary } from "./material-sale-summary";

type PaymentBody = Omit<Parameters<typeof recordMaterialPayment>[1], "requestKey">;
type Review = { id: number; decision: MaterialRefundDecision | ""; note: string };

const refundErrors: Record<string, string> = {
  "Review the delivered sale refund before collecting another payment.": "Revisa el reembolso de la venta entregada antes de cobrar otro pago.",
  "Finish or cancel the active checkout before reviewing a refund.": "Completa o cancela el pago en curso antes de revisar el reembolso.",
  "Sync Stripe payments before reviewing this refund.": "Sincroniza los pagos de Stripe antes de revisar este reembolso.",
  "This refund has already been reviewed.": "Ya se revisó este reembolso.",
  "The refund balance changed. Refresh the sale before reviewing it.": "El saldo del reembolso cambió. Actualiza la venta antes de revisarlo.",
  "This refund no longer has an outstanding amount to review.": "Este reembolso ya no tiene saldo pendiente de revisión.",
  "Explain the refund decision.": "Explica el motivo de la decisión.",
};

export function MaterialSaleClient({ initial, admin }: { initial: MaterialSale; admin: boolean }) {
  const { locale } = usePortalLanguage();
  const [sale, setSale] = useState(initial), [manual, setManual] = useState(false), [confirmDelivery, setConfirmDelivery] = useState(false), [confirmCancel, setConfirmCancel] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [payment, setPayment] = useState({ amount: "", paymentMethod: "", reference: "", note: "", paidAt: "", fundsVerified: false });
  const [unconfirmedPayment, setUnconfirmedPayment] = useState<PaymentBody | null>(null);
  const task = useMaterialAction();
  const pending = sale.payments.some(p => p.status === "PENDING");
  const confirmed = sale.status === "CONFIRMED";
  const delivered = sale.status === "DELIVERED";
  const es = delivered && locale === "es";
  const canCollect = delivered && sale.refundSummary?.canCollect && !sale.refundSummary.reviewPending &&
    !sale.refundSyncRequired && sale.paymentStatus !== "REVIEW" && sale.paymentStatus !== "PAID";
  const canRecordPayment = admin && sale.canRecordPayment && (confirmed || (canCollect && !pending));
  const canReview = (refund: MaterialRefundReview) => admin && delivered && refund.canReview && !refund.decision &&
    !sale.refundSyncRequired && !pending && !unconfirmedPayment;
  const error = task.error || sale.checkoutError || "";
  function updateSale(next: MaterialSale) {
    setSale(next);
    setReview(null);
    if (next.status === "DELIVERED" || !next.canRecordPayment) setManual(false);
  }
  async function refresh() { updateSale(await materialSale(sale.id)); }

  // The deadline only schedules a read. The server decides whether payment is still allowed.
  const checkedExpiry = useRef<string | null>(null);
  const expiresAt = confirmed && canRecordPayment && !unconfirmedPayment && sale.paymentStatus === "UNPAID" ? sale.expiresAt : null;
  const { busy, read } = task;
  useEffect(() => {
    if (!expiresAt || busy || checkedExpiry.current === expiresAt) return;
    const delay = Date.parse(expiresAt) - Date.now();
    if (!Number.isFinite(delay)) return;
    const timer = window.setTimeout(() => {
      void read(async () => {
        checkedExpiry.current = expiresAt;
        updateSale(await materialSale(sale.id));
      });
    }, Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [busy, expiresAt, read, sale.id]);

  function saveReview(refund: MaterialRefundReview) {
    if (!review || review.id !== refund.id || !canReview(refund)) return;
    const { decision } = review;
    const note = review.note.trim();
    if (!decision || (decision === "REDUCE_PRICE" && !refund.canReduce) || note.length < 3 || note.length > 1000) return;
    const expectedAmount = refund.reducibleAmount ?? refund.amount;
    void task.run({ saleId: sale.id, refundId: refund.id, decision, note, expectedAmount }, async () => {
      updateSale(await reviewMaterialRefund(sale.id, refund.id, { decision, note, expectedAmount }));
    }, es ? "Revisión guardada." : "Refund review saved.");
  }
  function savePayment(body: PaymentBody) {
    void task.run({ saleId: sale.id, ...body }, async requestKey => {
      try {
        await recordMaterialPayment(sale.id, { requestKey, ...body }); await refresh();
        setUnconfirmedPayment(null); setManual(false);
        setPayment({ amount: "", paymentMethod: "", reference: "", note: "", paidAt: "", fundsVerified: false });
      } catch (error) {
        if (isApiError(error) && error.status === 409 &&
          (error.data as { code?: string } | undefined)?.code === "MATERIAL_RESERVATION_EXPIRED") {
          setUnconfirmedPayment(null);
          // Close immediately and preserve the rejection if the follow-up read fails.
          updateSale({ ...sale, canRecordPayment: false, canPayByCard: false, checkoutError: error.message });
          await refresh().catch(() => undefined);
          throw error;
        }
        const uncertain = !isApiError(error) || error.status >= 500 || error.status === 408;
        setUnconfirmedPayment(current => current ?? (uncertain ? body : null));
        throw error;
      }
    }, es ? "Pago registrado." : "Payment recorded.");
  }
  async function action(kind: "confirm" | "cancel" | "deliver") {
    if ((kind === "deliver" && !sale.canDeliver) || (kind === "cancel" && !sale.canCancelSale)) return;
    await task.run({ id: sale.id, kind }, async key => {
      const next = await materialSaleAction(sale.id, kind, key);
      if (next.replayed) await refresh();
      else setSale(next);
      setConfirmDelivery(false);
      setConfirmCancel(false);
    }, kind === "deliver" ? "Delivery recorded and stock updated." : kind === "confirm" ? "Sale confirmed. Stock is now reserved." : "Sale canceled and reservations released.");
  }
  const syncButton = admin && <Button variant="outline" size="sm" disabled={task.busy} onClick={() =>
    task.run("sync-payments", async () => updateSale(await syncMaterialPayments(sale.id)), es ? "Pagos sincronizados con Stripe." : "Stripe payments synchronized.")}>
    {es ? "Sincronizar pagos de Stripe" : "Sync Stripe payments"}
  </Button>;
  return <div className="space-y-5">
    <div className="flex flex-wrap justify-between gap-3">
      <Button asChild variant="outline"><Link href="/warehouse/materials/sales">{es ? "Ventas de materiales" : "All material sales"}</Link></Button>
      <Button variant="outline" disabled={task.busy} onClick={() => task.read(refresh)}>{es ? "Actualizar estado del pago" : "Refresh payment status"}</Button>
    </div>
    <MaterialSaleSummary sale={sale} />
    <MaterialNotice error={es ? refundErrors[error] ?? error : error} success={task.success} />
    {admin && delivered && (sale.refundSyncRequired || !!sale.refundReviews?.length) && <section className={materialPanelClass}>
      <h3 className="font-semibold">{es ? "Revisión de reembolsos" : "Refund review"}</h3>
      {sale.refundSyncRequired && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
        {es ? "Sincroniza los pagos de Stripe para identificar los reembolsos anteriores antes de revisar el saldo."
          : "Sync Stripe payments to identify previous refunds before reviewing the balance."}
      </p>}
      {sale.refundReviews?.map(refund => {
        const amount = money(refund.reducibleAmount ?? refund.amount);
        return <article key={refund.id} className="space-y-3 border-t pt-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">{money(refund.amount)} · {refund.receiptCode} · {new Date(refund.refundedAt).toLocaleDateString(locale)}</p>
            {canReview(refund) && review?.id !== refund.id &&
              <Button variant="outline" size="sm" disabled={task.busy || !!review} onClick={() => {
                task.clear();
                setReview({ id: refund.id, decision: "", note: "" });
              }}>{es ? "Revisar saldo" : "Review balance"}</Button>}
          </div>
          {refund.decision ? <div className="space-y-1">
            <p>{refund.decision === "KEEP_PRICE"
              ? (es ? "Se mantuvo el precio de venta." : "Sale price kept.")
              : (es ? `Precio reducido en ${money(refund.reductionAmount)}.` : `Sale price reduced by ${money(refund.reductionAmount)}.`)}
              {refund.reviewedAt && <span className="text-muted-foreground"> · {new Date(refund.reviewedAt).toLocaleString(locale)}
                {refund.reviewedById != null && <> · {es ? "Administrador" : "Admin"} #{refund.reviewedById}</>}
              </span>}
            </p>
            <p className="whitespace-pre-wrap break-words text-muted-foreground">{refund.note}</p>
          </div> : !refund.canReview && !sale.refundSyncRequired && refund.reducibleAmount === "0.00" &&
            <p className="text-muted-foreground">{es ? "El saldo ya está cubierto." : "The balance is already covered."}</p>}
          {review?.id === refund.id && canReview(refund) && <form className="space-y-3" onSubmit={event => { event.preventDefault(); saveReview(refund); }}>
            <fieldset className="space-y-3" disabled={task.busy}>
              <legend className="font-medium">{es ? `¿Qué sucede con los ${amount} pendientes?` : `How should the outstanding ${amount} be handled?`}</legend>
              <label className="flex items-start gap-2">
                <input type="radio" name="decision" className="mt-1" value="KEEP_PRICE" required checked={review.decision === "KEEP_PRICE"} onChange={() => setReview({ ...review, decision: "KEEP_PRICE" })} />
                {es ? `Mantener el precio. El cliente aún debe ${amount}.` : `Keep the price. The customer still owes ${amount}.`}
              </label>
              {refund.canReduce && <label className="flex items-start gap-2">
                <input type="radio" name="decision" className="mt-1" value="REDUCE_PRICE" checked={review.decision === "REDUCE_PRICE"} onChange={() => setReview({ ...review, decision: "REDUCE_PRICE" })} />
                {es ? `Reducir el precio en ${amount}. El cliente ya no debe ese importe.` : `Reduce the price by ${amount}. The customer no longer owes this amount.`}
              </label>}
              <MaterialField label={es ? "Motivo de la decisión" : "Reason for decision"}>
                <textarea required minLength={3} maxLength={1000} className={materialInputClass + " h-20"} value={review.note} onChange={event => setReview({ ...review, note: event.target.value })} />
              </MaterialField>
              <p className="text-muted-foreground">{es ? "La decisión es definitiva. Guardarla no genera otro reembolso ni cobra al cliente."
                : "This decision is final. Saving it will neither issue another refund nor charge the customer."}</p>
              <div className="flex flex-wrap gap-2">
                <MaterialSubmit busy={task.busy} disabled={!review.decision || review.note.trim().length < 3}>{es ? "Guardar revisión" : "Save review"}</MaterialSubmit>
                <Button type="button" variant="outline" onClick={() => setReview(null)}>{es ? "Cancelar" : "Cancel"}</Button>
              </div>
            </fieldset>
          </form>}
        </article>;
      })}
    </section>}
    <section className={materialPanelClass}><h3 className="font-semibold">{es ? "Acciones de la venta" : "Sale actions"}</h3>
      {sale.status === "DRAFT" && <><p className="text-sm text-muted-foreground">Review the products and prices above. Confirming reserves their quantities without changing physical stock.</p><Button disabled={task.busy} onClick={() => action("confirm")}>Confirm sale and reserve stock</Button></>}
      {confirmed && <p className="text-sm text-muted-foreground">Stock remains reserved until delivery. Full payment is required before handing over the materials.</p>}
      {delivered && <p className="text-sm text-emerald-800">{es ? "Entrega registrada el" : "Delivered on"} {new Date(sale.deliveredAt ?? sale.createdAt).toLocaleString()}. {es ? "El inventario ya se descontó." : "Physical stock has been deducted."}</p>}
      {(confirmed || canCollect) && <div className="flex flex-wrap gap-2">
        {(confirmed || sale.canPayByCard) && <Button variant="outline" disabled={task.busy} onClick={() => task.read(async () => navigator.clipboard.writeText(sale.publicUrl), es ? "Enlace de pago copiado." : "Payment link copied.")}>{es ? "Copiar enlace de pago" : "Copy customer payment link"}</Button>}
        <Button asChild variant="outline"><Link href={sale.publicUrl} target="_blank">{es ? "Ver página del cliente" : "View customer page"}</Link></Button>
        {sale.canPayByCard && <Button disabled={task.busy} onClick={() => task.run("checkout", async () => { const checkout = await materialCheckout(sale.id); window.location.assign(checkout.url); }, "")}>{es ? `Pagar ${money(sale.balance)} con Stripe` : `Pay ${money(sale.balance)} with Stripe`}</Button>}
        {admin && sale.paymentStatus !== "PAID" && (confirmed || canRecordPayment) && <Button variant="outline" disabled={task.busy || !canRecordPayment || Boolean(unconfirmedPayment)} onClick={() => { setManual(!manual); setPayment(current => ({ ...current, amount: sale.balance })); }}>{es ? "Registrar pago recibido" : "Record received payment"}</Button>}
      </div>}
      {(confirmed || delivered) && pending ? <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
        <p>{delivered && sale.refundSummary?.reviewPending
          ? (es ? "Completa o cancela el pago en curso antes de revisar el reembolso." : "Finish or cancel the active checkout before reviewing a refund.")
          : (es ? "Hay un pago de Stripe pendiente. Actualiza su estado o cancélalo antes de registrar otro pago." : "A Stripe checkout is pending. Refresh its status, or cancel that checkout before recording a different payment.")}</p>
        {admin && <Button variant="outline" size="sm" disabled={task.busy} onClick={() => task.run("cancel-checkout", async () => { await cancelMaterialCheckout(sale.id); await refresh(); }, es ? "Estado de pago actualizado." : "Checkout status updated.")}>{es ? "Cancelar pago pendiente" : "Cancel pending checkout"}</Button>} {syncButton}
      </div> : delivered && (sale.refundSyncRequired || sale.payments.some(p => p.source === "STRIPE" && p.status === "PAID")) && syncButton}
      {confirmed && <>
        {sale.canDeliver && !confirmDelivery && <Button disabled={task.busy} onClick={() => setConfirmDelivery(true)}>Record delivery</Button>}
        {sale.canDeliver && confirmDelivery && <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm"><p>Confirm that all listed materials are being handed over. Stock will be deducted now; closed packages will be opened automatically when loose units are needed.</p><div className="flex gap-2"><Button disabled={task.busy} onClick={() => action("deliver")}>Confirm physical delivery</Button><Button variant="outline" disabled={task.busy} onClick={() => setConfirmDelivery(false)}>Back</Button></div></div>}
      </>}
      {sale.status === "CANCELED" && <p className="text-sm text-muted-foreground">This sale is canceled. Its stock is no longer reserved.</p>}
      {sale.canCancelSale && <div className="border-t pt-4">{!confirmCancel ? <Button variant="outline" size="sm" disabled={task.busy} onClick={() => setConfirmCancel(true)}>Cancel unpaid sale</Button> : <div className="flex flex-wrap items-center gap-3"><p className="text-sm">Cancel this sale and release its reserved stock?</p><Button variant="destructive" size="sm" disabled={task.busy} onClick={() => action("cancel")}>Confirm cancellation</Button><Button variant="outline" size="sm" disabled={task.busy} onClick={() => setConfirmCancel(false)}>Keep sale</Button></div>}</div>}
    </section>
    {manual && canRecordPayment && !unconfirmedPayment && <form className={materialPanelClass} onSubmit={event => {
      event.preventDefault();
      if (!payment.fundsVerified) return;
      savePayment({ amount: Number(payment.amount), paymentMethod: payment.paymentMethod, reference: payment.reference.trim() || undefined,
        note: payment.note.trim() || undefined, paidAt: payment.paidAt ? new Date(payment.paidAt).toISOString() : undefined, fundsVerified: true });
    }}>
      <h3 className="font-semibold">{es ? "Registrar un pago ya recibido" : "Record a payment already received"}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <MaterialField label={es ? "Importe recibido" : "Amount received"}>
          <Input required type="number" min="0.01" max={sale.balance} step="0.01" value={payment.amount} onChange={event => setPayment(p => ({ ...p, amount: event.target.value }))} />
        </MaterialField>
        <MaterialField label={es ? "Método" : "Method"}>
          <select required className={materialInputClass} value={payment.paymentMethod} onChange={event => setPayment(p => ({ ...p, paymentMethod: event.target.value }))}>
            <option value="">{es ? "Selecciona un método" : "Select a method"}</option>
            {["CASH", "ZELLE", "CHECK", "BANK", "WIRE", "ACH", "OTHER"].map(method => <option key={method} value={method}>{method}</option>)}
          </select>
        </MaterialField>
        <MaterialField label={es ? "Fecha de recepción (opcional)" : "Received on (optional)"}>
          <Input type="datetime-local" value={payment.paidAt} onChange={event => setPayment(p => ({ ...p, paidAt: event.target.value }))} />
        </MaterialField>
        <MaterialField label={es ? "Referencia (opcional)" : "Reference (optional)"}>
          <Input maxLength={200} value={payment.reference} onChange={event => setPayment(p => ({ ...p, reference: event.target.value }))} />
        </MaterialField>
      </div>
      <MaterialField label={es ? "Nota (opcional)" : "Note (optional)"}>
        <textarea className={materialInputClass + " h-20"} maxLength={1000} value={payment.note} onChange={event => setPayment(p => ({ ...p, note: event.target.value }))} />
      </MaterialField>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={payment.fundsVerified} onChange={event => setPayment(p => ({ ...p, fundsVerified: event.target.checked }))} />
        {es ? "He verificado que se recibieron estos fondos." : "I verified that these funds were received."}
      </label>
      <MaterialSubmit busy={task.busy} disabled={!payment.fundsVerified}>{es ? "Guardar pago recibido" : "Save received payment"}</MaterialSubmit>
    </form>}
    {admin && unconfirmedPayment && <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
      <p>{es ? "Se interrumpió la respuesta. Reintenta el mismo pago para confirmar que se guardó sin registrarlo dos veces." : "The response for this payment was interrupted. Retry the same payment to confirm its saved status without recording it twice."}</p>
      <Button disabled={task.busy} onClick={() => savePayment(unconfirmedPayment)}>{es ? "Reintentar el mismo pago" : "Retry same payment"}</Button>
    </div>}
    <MaterialSaleReceipts sale={sale} />
  </div>;
}
