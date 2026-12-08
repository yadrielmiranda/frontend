"use client";

import { useState } from "react";
import { Tag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { createBulkLabel, editBulkLabel, type Label } from "@/app/api/bulk-notifications.api";

export function ManageLabels({ labels, onChange, es }: { labels: Label[]; onChange: (label: Label) => void; es: boolean }) {
  const [editing, setEditing] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const reset = () => { setEditing(null); setName(""); setError(""); };
  async function save(action: () => Promise<Label>) {
    setBusy(true); setError("");
    try { onChange(await action()); reset(); }
    catch { setError(es ? "No se pudo guardar la etiqueta. Comprueba que el nombre sea único." : "Could not save the label. Check that the name is unique."); }
    finally { setBusy(false); }
  }
  return <Dialog onOpenChange={reset}>
    <DialogTrigger asChild><Button variant="outline"><Tag />{es ? "Gestionar etiquetas" : "Manage labels"}</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} closeLabel={es ? "Cerrar" : "Close"} className="max-h-[85vh] overflow-y-auto">
      <DialogHeader><DialogTitle>{es ? "Etiquetas" : "Labels"}</DialogTitle></DialogHeader>
      <form onSubmit={e => { e.preventDefault(); if (name.trim()) void save(() => editing ? editBulkLabel(editing, { name: name.trim() }) : createBulkLabel(name.trim())); }}>
        <label className="grid gap-1.5 text-sm font-medium">{editing ? (es ? "Nombre de la etiqueta" : "Label name") : (es ? "Nueva etiqueta" : "New label")}
          <Input value={name} maxLength={80} onChange={e => setName(e.target.value)} disabled={busy} />
        </label>
        <div className="mt-2 flex gap-2"><Button type="submit" disabled={busy || !name.trim()}>{editing ? (es ? "Guardar cambios" : "Save changes") : (es ? "Crear etiqueta" : "Create label")}</Button>
          {editing && <Button type="button" variant="ghost" disabled={busy} onClick={reset}>{es ? "Cancelar" : "Cancel"}</Button>}</div>
      </form>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {labels.length > 0 && <ul className="divide-y">{labels.map(label => <li key={label.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
        <span className="mr-auto break-all font-medium">{label.name}{!label.active && <small className="ml-2 text-slate-500">{es ? "Archivada" : "Archived"}</small>}</span>
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setName(label.name); setEditing(label.id); setError(""); }}>{es ? "Renombrar" : "Rename"}</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void save(() => editBulkLabel(label.id, { active: !label.active }))}>
          {label.active ? (es ? "Archivar" : "Archive") : (es ? "Restaurar" : "Restore")}
        </Button>
      </li>)}</ul>}
    </DialogContent>
  </Dialog>;
}
