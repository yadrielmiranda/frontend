"use client";

import { useRef, useState } from "react";
import { Tabs } from "radix-ui";
import { ArrowLeft, Eye, FlaskConical, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { isApiError } from "@/app/api/_base";
import {
  confirmBulkDraft, reviewBulkDraft, saveBulkDraft, simulateSelfTest, uploadBulkPhoto,
  type BulkContent, type BulkDraft, type BulkOverview, type DraftDocument, type Label,
  type Purpose, type RecipientOption, type Review,
} from "@/app/api/bulk-notifications.api";
import { AudiencePanel } from "./audience";
import { ContentEditor, hasSeparateMessages } from "./content-editor";
import { ManageLabels } from "./labels";
import { newBulkRequestId } from "./request-id";
import { DeliveryCounts, MessagePreview } from "./preview";

const selectStyle = "h-10 w-full rounded-md border border-input bg-white px-3 text-sm shadow-xs";
const panel = "rounded-2xl border bg-white p-5 shadow-sm";

export function BulkComposer({ original, labels, self, simulation, es, onLabelChange, leave }: {
  original: DraftDocument; labels: Label[]; self: BulkOverview["self"]; simulation: boolean; es: boolean;
  onLabelChange: (label: Label) => void; leave: (message: string) => void;
}) {
  const [draft, setDraft] = useState(original.draft);
  const [saved, setSaved] = useState(original);
  const [known, setKnown] = useState<Record<number, RecipientOption>>(() => Object.fromEntries(original.selectedUsers.map(u => [u.id, u])));
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [modal, setModal] = useState<"review" | "test" | "discard" | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const testAttempt = useRef<{ payload: string; key: string } | null>(null);
  const [testChannels, setTestChannels] = useState({ email: false, sms: false });
  const [reviewRequired, setReviewRequired] = useState(false);
  const { content } = draft;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved.draft);
  const hasChannel = !!content.email || !!content.sms;
  const { purpose } = draft;
  const ownPhone = purpose && self.phoneAvailable?.[purpose] ? self.phone : null;
  const hasAudience = Object.values(draft.audience).some(v => v.mode === "ALL" || (v.mode === "SELECTED" && v.userIds.length > 0));
  const smsTooLong = (content.sms?.text.length ?? 0) > 1600;
  const readyContent = !hasSeparateMessages(content) && !smsTooLong && !!draft.purpose && hasChannel && (!content.email || !!(content.email.subject.trim() && content.email.text.trim())) &&
    (!content.sms || !!content.sms.text.trim());
  const mms = !!(content.sms && content.photoId && content.photoForPhone);
  const testMms = testChannels.sms && mms;
  const testContent: BulkContent = {
    email: testChannels.email ? content.email : null, sms: testChannels.sms ? content.sms : null,
    photoId: (testChannels.email && content.email) || testMms ? content.photoId : null,
    ...(testMms ? { photoForPhone: true } : {}),
  };
  const label = labels.find(l => l.id === draft.labelId);

  function update(next: BulkDraft) {
    setDraft(next); setMessage(""); setError(""); setReview(null); setReviewRequired(false);
  }
  function dismiss() {
    if (!working.current) { setModal(null); setError(""); }
  }
  function requestError(e: unknown) {
    const code = isApiError(e) && e.data && typeof e.data === "object" && "code" in e.data ? e.data.code : null;
    if (code === "TEST_DESTINATION_UNAVAILABLE") return es ? "Tu contacto dejó de estar disponible para este propósito. Comprueba tu perfil y abre de nuevo la notificación." : "Your contact is unavailable for this purpose. Check your profile and reopen the notification.";
    if (code === "BULK_PROMO_ADDRESS_REQUIRED") return es ? "Completa la dirección postal de la empresa antes de enviar promociones." : "Add the company mailing address in branding settings before sending promotions.";
    if (code === "BULK_EMAIL_UNAVAILABLE") return es ? "El correo masivo no está configurado o está desactivado. No se encoló nada." : "Bulk email is not configured or is disabled. Nothing was queued.";
    if (code === "BULK_SMS_UNAVAILABLE") return es ? "El SMS masivo no está configurado o está desactivado. No se encoló nada." : "Bulk SMS is not configured or is disabled. Nothing was queued.";
    if (code === "BULK_NO_RECIPIENTS") return es ? "Ya no quedan destinatarios elegibles. Revisa la audiencia otra vez." : "No eligible destinations remain. Review the audience again.";
    if (code === "BULK_SMS_TOO_LONG") return es ? "Acorta el SMS: el texto, el enlace y la indicación STOP juntos superan el límite." : "Shorten the SMS: the message, link and STOP instruction exceed the limit together.";
    if (code === "BULK_MMS_UNAVAILABLE") return es ? "El envío de fotos por MMS no está configurado. No se encoló nada." : "MMS photo delivery is not configured. Nothing was queued.";
    if (code === "BULK_MMS_TOO_LARGE") return es ? "El texto y la foto juntos superan el límite del MMS. Adjunta una foto más pequeña." : "The text and photo exceed the MMS limit together. Attach a smaller photo.";
    if (code === "PHOTO_UNAVAILABLE") return es ? "La foto dejó de estar disponible. Vuelve a adjuntarla." : "The photo is unavailable. Attach it again.";
    if (code === "LABEL_UNAVAILABLE") return es ? "Selecciona una etiqueta vigente o deja el campo vacío." : "Choose an active label or leave the field empty.";
    if (isApiError(e) && e.status === 409) return es ? "La versión o la revisión ha cambiado. Abre de nuevo el borrador y vuelve a revisar." : "The draft version or review changed. Reopen the draft and review it again.";
    if (isApiError(e) && e.status === 403) return es ? "Se requiere acceso de administrador." : "Administrator access is required.";
    if (isApiError(e) && [400, 422].includes(e.status)) return es ? "Revisa la selección, el contenido y los enlaces HTTPS públicos." : "Check the audience, message content and public HTTPS links.";
    return es ? "No se pudo completar la operación. Vuelve a intentarlo." : "Could not complete this action. Please retry.";
  }
  async function run(action: () => Promise<void>) {
    if (working.current) return;
    working.current = true; setBusy(true); setMessage(""); setError("");
    try { await action(); }
    catch (e) { setError(requestError(e)); }
    finally { working.current = false; setBusy(false); }
  }
  async function persist() {
    if (saved.revision && !dirty) return saved;
    const current = await saveBulkDraft(original.id, saved.revision, draft);
    setSaved(current); setDraft(current.draft);
    return current;
  }
  function openTest() {
    setError(""); setMessage("");
    setTestChannels({ email: !!content.email && !!self.email, sms: !!content.sms && !!ownPhone });
    setModal("test");
  }
  function upload(file: File) {
    if (!hasChannel) return;
    if (file.size > 5_000_000 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError(es ? "Elige una foto JPEG, PNG o WebP de hasta 5 MB." : "Choose a JPEG, PNG or WebP photo up to 5 MB."); return;
    }
    void run(async () => {
      const photo = await uploadBulkPhoto(file);
      update({ ...draft, content: { email: content.email, sms: content.sms, photoId: photo.id,
        ...(content.sms ? { photoForPhone: true } : {}) } });
    });
  }
  return <main className="mx-auto w-full max-w-6xl space-y-5" aria-busy={busy}>
    <Button disabled={busy} variant="ghost" className="px-0" onClick={() => dirty ? setModal("discard") : leave("")}>
      <ArrowLeft />{es ? "Comunicados" : "Announcements"}
    </Button>
    <header>
      <h1 className="text-3xl font-bold tracking-tight">{saved.revision ? (es ? "Editar borrador" : "Edit draft") : (es ? "Nueva notificación" : "New notification")}</h1>
      {simulation && <p className="mt-1 text-sm text-slate-600">{es ? "Entorno de simulación. No se envían mensajes." : "Simulation environment. No messages are sent."}</p>}
    </header>
    <fieldset disabled={busy} className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(270px,0.8fr)_minmax(0,1.8fr)]">
      <AudiencePanel es={es} audience={draft.audience} known={known} onSelection={(role, selection, users) => {
        if (users) setKnown(prev => ({ ...prev, ...Object.fromEntries(users.map(u => [u.id, u])) }));
        update({ ...draft, audience: { ...draft.audience, [role]: selection } });
      }} />
      <div className="min-w-0 space-y-5">
        <section className={panel}><h2 className="text-lg font-semibold">{es ? "Detalles de la notificación" : "Notification details"}</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-medium sm:col-span-2">{es ? "Título interno" : "Internal title"}
              <Input name="title" maxLength={160} value={draft.title} onChange={e => update({ ...draft, title: e.target.value })} />
            </label>
            <label className="grid gap-1 text-sm font-medium">{es ? "Propósito (obligatorio)" : "Purpose (required)"}
              <select className={selectStyle + (draft.purpose ? " text-slate-900 not-italic" : " text-slate-500 font-normal italic")} name="purpose" aria-required="true" value={draft.purpose ?? ""} onChange={e => update({ ...draft, purpose: (e.target.value || null) as Purpose | null })}>
                <option value="" disabled hidden>{es ? "Selecciona el propósito" : "Choose a purpose"}</option><option value="SERVICE" className="text-slate-900 not-italic">{es ? "Aviso de servicio" : "Service notice"}</option><option value="PROMOTION" className="text-slate-900 not-italic">{es ? "Promoción" : "Promotion"}</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">{es ? "Etiqueta (opcional)" : "Label (optional)"}
              <select className={selectStyle} name="labelId" value={draft.labelId ?? ""} onChange={e => update({ ...draft, labelId: e.target.value ? Number(e.target.value) : null })}>
                <option value="">{es ? "Sin etiqueta" : "No label"}</option>{labels.filter(l => l.active || l.id === draft.labelId).map(l =>
                  <option key={l.id} value={l.id} disabled={!l.active}>{l.name}{!l.active && (es ? " (archivada)" : " (archived)")}</option>)}
              </select>
            </label>
          </div>
          <div className="mt-3"><ManageLabels labels={labels} onChange={onLabelChange} es={es} /></div>
        </section>
        <ContentEditor content={content} internalTitle={draft.title} es={es} change={next => update({ ...draft, content: next })} upload={upload} />
        {hasSeparateMessages(content) && <section className={panel}>
          <h2 className="mb-3 text-lg font-semibold">{es ? "Vista previa del borrador anterior" : "Previous draft preview"}</h2>
          <MessagePreview content={content} es={es} />
        </section>}
      </div>
    </fieldset>
    {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-900">{message}</p>}
    {error && !modal && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <div data-testid="bulk-draft-actions" className="sticky bottom-2 z-10 flex flex-wrap justify-end gap-2 rounded-xl border bg-white p-3 shadow-sm">
      <Button variant="outline" disabled={busy || smsTooLong || (!dirty && !saved.revision)} onClick={() => void run(async () => {
        await persist(); setMessage(es ? "Borrador guardado." : "Draft saved.");
      })}><Save />{es ? "Guardar borrador" : "Save draft"}</Button>
      <Button variant="outline" disabled={busy || !readyContent} onClick={openTest}><FlaskConical />{simulation ? (es ? "Enviar una prueba" : "Send a test") : (es ? "Simular prueba personal" : "Simulate personal test")}</Button>
      <Button disabled={busy || !readyContent || !hasAudience || !draft.title.trim()} onClick={() => void run(async () => {
        const current = await persist();
        const result = await reviewBulkDraft(current.id, current.revision);
        setReview(result); setReviewRequired(false); setModal("review");
      })}><Eye />{es ? "Revisar envío" : "Review delivery"}</Button>
    </div>
    <Dialog open={modal !== null} onOpenChange={open => { if (!open) dismiss(); }}>
      <DialogContent {...(modal === "review" ? { "aria-describedby": undefined } : {})} closeLabel={es ? "Cerrar" : "Close"} className={modal === "review" ? "flex max-h-[88dvh] flex-col overflow-hidden sm:max-w-xl" : "max-h-[88vh] overflow-y-auto sm:max-w-xl"}>
        {modal === "discard" && <><DialogHeader><DialogTitle>{es ? "¿Salir sin guardar?" : "Leave without saving?"}</DialogTitle>
          <DialogDescription>{es ? "Los cambios pendientes en este borrador se perderán." : "Unsaved changes to this draft will be lost."}</DialogDescription></DialogHeader>
          <DialogFooter><Button variant="outline" onClick={dismiss}>{es ? "Seguir editando" : "Keep editing"}</Button>
          <Button onClick={() => leave("")}>{es ? "Salir sin guardar" : "Leave without saving"}</Button></DialogFooter></>}
        {modal === "test" && <><DialogHeader><DialogTitle>{es ? "Confirmar prueba personal" : "Confirm personal test"}</DialogTitle>
          <DialogDescription>{es ? "Simulación con tus datos de contacto. La audiencia y el historial de notificaciones se conservan." : "Simulate a test using your own contact details. The audience and notification history stay unchanged."}</DialogDescription>
        </DialogHeader>
          <fieldset disabled={busy} className="grid gap-2 text-sm">{(["email", "sms"] as const).filter(c => content[c]).map(c => {
            const dest = c === "email" ? self.email : ownPhone;
            return <label key={c} className="flex items-center gap-2"><input type="checkbox" checked={testChannels[c]} disabled={!dest}
              onChange={e => setTestChannels({ ...testChannels, [c]: e.target.checked })} />
              {c === "email" ? (es ? "Mi correo" : "My email") : (es ? "Mi celular" : "My mobile")} · {dest || (es ? "Sin destino disponible para este propósito" : "No destination available for this purpose")}</label>;
          })}</fieldset>
          <MessagePreview content={testContent} es={es} test />
          <DialogFooter><Button variant="outline" disabled={busy} onClick={dismiss}>{es ? "Cancelar" : "Cancel"}</Button>
            <Button disabled={busy || !draft.purpose || (!testContent.email && !testContent.sms)} onClick={() => void run(async () => {
              const payload = JSON.stringify([draft.purpose, testContent]);
              if (testAttempt.current?.payload !== payload) testAttempt.current = { payload, key: newBulkRequestId() };
              await simulateSelfTest(testAttempt.current.key, draft.purpose!, testContent);
              testAttempt.current = null;
              setModal(null); setMessage(es ? "Prueba personal simulada. No se envió ningún mensaje." : "Personal test simulated. No messages were sent.");
            })}>{es ? "Confirmar prueba" : "Confirm test"}</Button></DialogFooter>
        </>}
        {modal === "review" && review && <><DialogHeader className="shrink-0 pr-6"><DialogTitle>{es ? "Revisión del envío" : "Delivery review"}</DialogTitle>
        </DialogHeader>
          <div data-testid="bulk-review-body" className="min-h-0 flex-auto space-y-4 overflow-y-auto overscroll-contain pr-1">
          <p className="break-words font-semibold">{draft.title} <span className="text-sm font-normal text-slate-600">· {draft.purpose === "SERVICE" ? (es ? "Aviso de servicio" : "Service notice") : (es ? "Promoción" : "Promotion")}{label && " · " + label.name}</span></p>
          {!simulation && content.email && draft.purpose === "SERVICE" && <p className="text-sm text-slate-600">
            {es ? "Avisos de servicio: solo información de cuentas, pedidos o servicios existentes. Usa Promoción si el mensaje incluye ofertas o publicidad." :
              "Service notices are for existing accounts, orders or services only. Choose Promotion if this message includes offers or advertising."}
          </p>}
          <DeliveryCounts summary={review.summary} es={es} mms={mms} />
          {content.email && content.sms ? <Tabs.Root defaultValue="email">
            <Tabs.List aria-label={es ? "Vista previa por canal" : "Preview by channel"} className="mb-3 flex gap-1 rounded-lg bg-slate-100 p-1">
              <Tabs.Trigger value="email" className="flex-1 rounded-md px-3 py-2 text-sm font-medium data-[state=active]:bg-white data-[state=active]:shadow-sm">{es ? "Correo" : "Email"}</Tabs.Trigger>
              <Tabs.Trigger value="sms" className="flex-1 rounded-md px-3 py-2 text-sm font-medium data-[state=active]:bg-white data-[state=active]:shadow-sm">{mms ? "MMS" : "SMS"}</Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content value="email"><MessagePreview content={{ ...content, sms: null }} es={es} /></Tabs.Content>
            <Tabs.Content value="sms"><MessagePreview content={{ ...content, email: null }} es={es} /></Tabs.Content>
          </Tabs.Root> : <MessagePreview content={content} es={es} />}
          </div>
          {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
          <DialogFooter className="shrink-0 border-t pt-3"><Button variant="outline" disabled={busy} onClick={dismiss}>{es ? "Volver al borrador" : "Back to draft"}</Button>
            <Button disabled={busy || reviewRequired} onClick={() => void run(async () => {
              try {
                const result = await confirmBulkDraft(original.id, review, simulation);
                const n = (result.summary.channels.EMAIL?.eligible ?? 0) + (result.summary.channels.SMS?.eligible ?? 0);
                leave(result.simulated
                  ? (es ? `Simulación confirmada. Destinos por canal: ${n}.` : `Simulation confirmed. Destinations across channels: ${n}.`)
                  : (es ? `En cola: ${n} destinos. Consulta el resultado en el historial.` : `Queued: ${n} destinations. Check the result in delivery history.`));
              } catch (e) { if (isApiError(e) && e.status === 409) setReviewRequired(true); throw e; }
            })}>{simulation ? (es ? "Confirmar simulación" : "Confirm simulation") : (es ? "Confirmar envío real" : "Confirm real delivery")}</Button></DialogFooter>
        </>}
        {error && modal && modal !== "review" && <p role="alert" className="text-sm text-red-800">{error}</p>}
      </DialogContent>
    </Dialog>
  </main>;
}
