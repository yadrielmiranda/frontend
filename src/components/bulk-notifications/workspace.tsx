"use client";

import { useRef, useState } from "react";
import { MailPlus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { ApiError } from "@/app/api/_base";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { deleteBulkDraft, getBulkDraft, getBulkHistoryContent, getBulkOverview, type Audience, type BulkContent, type BulkDeliveryCount, type BulkDraft, type BulkOverview, type DraftDocument, type DraftInfo, type HistoryItem, type Label } from "@/app/api/bulk-notifications.api";
import { ManageLabels } from "./labels";
import { newBulkRequestId } from "./request-id";
import { DeliveryCounts, MessagePreview } from "./preview";
import { BulkComposer } from "./composer";

const emptyAudience = (): Audience => ({
  CLIENT: { mode: "NONE", userIds: [] }, DEALER: { mode: "NONE", userIds: [] },
  SUBDEALER: { mode: "NONE", userIds: [] }, DISTRIBUTOR: { mode: "NONE", userIds: [] },
});
const emptyDraft = (): BulkDraft => ({
  title: "", labelId: null, purpose: null, audience: emptyAudience(), content: { email: null, sms: null, photoId: null },
});

function HistoryDetail({ item, details, es }: { item: HistoryItem; details: string; es: boolean }) {
  const [content, setContent] = useState<BulkContent | null>(null);
  const [error, setError] = useState(false);
  const [delivery, setDelivery] = useState<BulkDeliveryCount[] | null>(null);
  const loading = useRef(false);
  async function load(force = false) {
    if (loading.current || (content && !force && item.simulated)) return;
    loading.current = true; setError(false);
    try {
      const result = await getBulkHistoryContent(item.id);
      setContent(result.content); setDelivery(result.delivery ?? null);
    }
    catch { setError(true); }
    finally { loading.current = false; }
  }
  return <details className="mt-3 rounded-xl border p-3" onToggle={event => { if (event.currentTarget.open) void load(); }}>
    <summary className="cursor-pointer break-words text-sm"><strong>{item.title}</strong>{item.simulated && <span className="ml-2 rounded bg-slate-100 px-2 py-1">{es ? "Simulado" : "Simulated"}</span>}<span className="ml-2 text-slate-600">{details}</span></summary>
    <div className="mt-3 grid gap-4">
      {!item.simulated && <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <strong className="text-sm">{es ? "Resultado del envío" : "Delivery status"}</strong>
          <Button size="sm" variant="outline" onClick={() => void load(true)}>{es ? "Actualizar estado" : "Refresh status"}</Button>
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{es ? "No se pudo consultar el estado." : "Could not refresh delivery status."}</p>}
        {delivery?.map(row => {
          const names: Record<string, [string, string]> = {
            PENDING: ["Queued", "En cola"], SENDING: ["Processing", "Procesando"], ACCEPTED: ["Accepted by provider", "Aceptado por el proveedor"],
            DELIVERED: ["Delivered", "Entregado"], FAILED: ["Failed", "Fallido"], UNKNOWN: ["Not confirmed", "Sin confirmar"], SKIPPED: ["Skipped", "Omitido"],
          };
          return <p className="text-sm" key={row.channel + row.status}>{row.channel === "SMS" && item.channels.includes("MMS") ? "MMS" : row.channel === "EMAIL" && es ? "Correo" : row.channel}: {names[row.status]?.[es ? 1 : 0] ?? row.status} <strong>{row.count}</strong></p>;
        })}
      </div>}
      <DeliveryCounts summary={item.summary} es={es} mms={item.channels.includes("MMS")} />
      {content ? <MessagePreview content={content} es={es} archivedMms={item.channels.includes("MMS")} /> : error ?
        <Button size="sm" variant="outline" onClick={() => void load()}>{es ? "Volver a cargar el contenido" : "Retry loading content"}</Button> :
        <p className="text-sm text-slate-600">{es ? "Cargando contenido…" : "Loading content…"}</p>}
    </div>
  </details>;
}

export function BulkNotifications({ initial }: { initial: BulkOverview }) {
  const es = usePortalLanguage().locale === "es";
  const [overview, setOverview] = useState(initial);
  const [document, setDocument] = useState<DraftDocument | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [pages, setPages] = useState({ drafts: 1, history: 1 });
  const load = useRef(0);
  async function loadList(next = pages) {
    const key = ++load.current;
    setBusy(true); setError("");
    try {
      const response = await getBulkOverview(next.history, next.drafts);
      if (load.current === key) { setOverview(response); setPages(next); }
    } catch { if (load.current === key) setError(es ? "No se pudo actualizar la lista." : "Could not refresh the list."); }
    finally { if (load.current === key) setBusy(false); }
  }
  async function openDraft(id: string) {
    setBusy(true); setMessage(""); setError("");
    try {
      const row = await getBulkDraft(id);
      if (row.confirmedAt) { setMessage(es ? "Esta notificación ya está en el historial." : "This notification is already in the history."); await loadList(); }
      else setDocument(row);
    }
    catch { setError(es ? "No se pudo abrir el borrador. Actualiza la lista." : "Could not open this draft. Refresh the list."); }
    finally { setBusy(false); }
  }
  async function removeDraft(item: DraftInfo) {
    if (busy) return;
    setBusy(true); setError(""); setMessage(""); setDeleteError("");
    try {
      await deleteBulkDraft(item.id, item.revision);
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 409)) {
        setDeleting(null);
        await loadList();
        setError(es ? "El borrador cambió o ya no está disponible. Revisa la lista." : "This draft changed or is no longer available. Check the list.");
      } else {
        setDeleteError(es ? "No se pudo eliminar el borrador. Intenta de nuevo." : "Could not delete the draft. Try again.");
      }
      setBusy(false);
      return;
    }
    setDeleting(null);
    setOverview(old => ({ ...old, drafts: old.drafts.filter(draft => draft.id !== item.id) }));
    setMessage(es ? "Borrador eliminado." : "Draft deleted.");
    await loadList(overview.drafts.length === 1 && pages.drafts > 1 ? { ...pages, drafts: pages.drafts - 1 } : pages);
  }
  function changedLabel(label: Label) {
    setOverview(old => ({ ...old, labels: [...old.labels.filter(l => l.id !== label.id), label].sort((a,b) => a.name.localeCompare(b.name)) }));
  }
  const labelFor = (id: number | null) => overview.labels.find(l => l.id === id)?.name;
  const timestamp = (v: string) => new Date(v).toLocaleString(es ? "es-US" : "en-US", { dateStyle: "medium", timeStyle: "short" });
  const purposeText = (p: string | null) => p === "SERVICE" ? (es ? "Aviso de servicio" : "Service notice") : p === "PROMOTION" ? (es ? "Promoción" : "Promotion") : null;
  function pagination(which: keyof typeof pages, more: boolean) {
    const n = pages[which];
    return (n > 1 || more) && <nav aria-label={which} className="mt-3 flex items-center gap-3">
      <Button size="sm" variant="outline" disabled={busy || n <= 1} onClick={() => void loadList({ ...pages, [which]: n - 1 })}>{es ? "Anterior" : "Previous"}</Button>
      <span className="text-sm">{es ? "Página" : "Page"} {n}</span>
      <Button size="sm" variant="outline" disabled={busy || !more} onClick={() => void loadList({ ...pages, [which]: n + 1 })}>{es ? "Siguiente" : "Next"}</Button>
    </nav>;
  }
  if (document) return <BulkComposer key={document.id} original={document} labels={overview.labels} self={overview.self} simulation={overview.simulation} es={es}
    onLabelChange={changedLabel} leave={notice => { setDocument(null); setMessage(notice); void loadList({ drafts: 1, history: 1 }); }} />;
  return <main className="mx-auto w-full max-w-6xl space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{es ? "Comunicados" : "Announcements"}</h1>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <ManageLabels labels={overview.labels} onChange={changedLabel} es={es} />
        <Button disabled={busy} onClick={() => { setMessage(""); setError(""); setDocument({ id: newBulkRequestId(), revision: 0, draft: emptyDraft(), selectedUsers: [] }); }}>
          <MailPlus />{es ? "Nueva notificación" : "New notification"}
        </Button>
      </div>
    </div>
    {message && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-900">{message}</p>}
    {error && <div role="alert" className="text-sm text-red-700">{error} <Button size="sm" variant="ghost" onClick={() => void loadList()}>{es ? "Actualizar" : "Refresh"}</Button></div>}
    <section className="rounded-2xl border bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">{es ? "Borradores" : "Drafts"}</h2>
      {!overview.drafts.length && <p className="mt-3 text-sm text-slate-600">{es ? "Aún no hay borradores." : "No saved drafts yet."}</p>}
      <ul className="mt-2 divide-y">{overview.drafts.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div className="min-w-0"><h3 className="break-words font-semibold">{item.title || (es ? "Sin título" : "Untitled")}</h3>
          <p className="text-sm text-slate-600">{[purposeText(item.purpose), labelFor(item.labelId), timestamp(item.updatedAt)].filter(Boolean).join(" · ")}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void openDraft(item.id)}><Pencil />{es ? "Abrir borrador" : "Open draft"}</Button>
          <AlertDialog open={deleting === item.id} onOpenChange={open => { if (!busy) { setDeleting(open ? item.id : null); setDeleteError(""); } }}>
            <AlertDialogTrigger asChild>
              <Button size="sm" variant="outline" className="text-destructive" disabled={busy}>
                <Trash2 />{es ? "Eliminar borrador" : "Delete draft"}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{es ? "¿Eliminar borrador?" : "Delete this draft?"}</AlertDialogTitle>
                <AlertDialogDescription className="break-words">
                  {es ? "Se eliminará este borrador de forma permanente:" : "This draft will be permanently deleted:"}{" "}
                  <strong>{item.title || (es ? "Sin título" : "Untitled")}</strong>
                </AlertDialogDescription>
              </AlertDialogHeader>
              {deleteError && <p role="alert" className="text-sm text-red-700">{deleteError}</p>}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={busy}>{es ? "Cancelar" : "Cancel"}</AlertDialogCancel>
                <Button variant="destructive" disabled={busy} onClick={() => void removeDraft(item)}>
                  {busy ? (es ? "Eliminando..." : "Deleting...") : (es ? "Eliminar" : "Delete")}
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </li>)}</ul>{pagination("drafts", overview.hasMoreDrafts)}
    </section>
    <section className="rounded-2xl border bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">{overview.simulation ? (es ? "Historial de simulaciones" : "Simulation history") : (es ? "Historial de envíos" : "Delivery history")}</h2>
      {!overview.history.length && <p className="mt-3 text-sm text-slate-600">{es ? "Aún no hay notificaciones confirmadas." : "No confirmed notifications yet."}</p>}
      {overview.history.map(item => <HistoryDetail key={item.id} es={es} item={item}
        details={[purposeText(item.purpose), labelFor(item.labelId), item.channels.map(c => c === "EMAIL" ? (es ? "Correo" : "Email") : c).join(" + "),
          timestamp(item.confirmedAt)].filter(Boolean).join(" · ")} />)}{pagination("history", overview.hasMoreHistory)}
    </section>
  </main>;
}
