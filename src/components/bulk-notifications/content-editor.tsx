"use client";

import { useState } from "react";
import { ImagePlus, Mail, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { type BulkContent } from "@/app/api/bulk-notifications.api";

type SharedMessage = { text: string; link: string | null };
const emptyMessage: SharedMessage = { text: "", link: null };

export function hasSeparateMessages({ email, sms }: BulkContent) {
  return !!(email && sms && (email.text !== sms.text || (email.link || null) !== (sms.link || null)));
}

export function ContentEditor({ content, internalTitle, es, change, upload }: {
  content: BulkContent; internalTitle: string; es: boolean; change: (next: BulkContent) => void; upload: (file: File) => void;
}) {
  const [retainedMessage, setRetainedMessage] = useState<SharedMessage>(emptyMessage);
  const [retainedSubject, setRetainedSubject] = useState("");
  const { email, sms } = content;
  const current = email ?? sms ?? retainedMessage;
  const hasChannel = !!(email || sms);
  const split = hasSeparateMessages(content);
  const smsTooLong = !!sms && sms.text.length > 1600;

  function selectChannel(channel: "email" | "sms", enabled: boolean) {
    const shared = { text: current.text, link: current.link };
    setRetainedMessage(shared);
    if (email) setRetainedSubject(email.subject);
    const nextEmail = channel === "email" ? (enabled ? { ...shared, subject: retainedSubject } : null) : email;
    const nextSms = channel === "sms" ? (enabled ? shared : null) : sms;
    const phonePhoto = !!(nextSms && content.photoId && content.photoForPhone);
    change({ email: nextEmail, sms: nextSms, photoId: nextEmail || phonePhoto ? content.photoId : null,
      ...(phonePhoto ? { photoForPhone: true } : {}) });
  }

  function updateShared({ text, link }: SharedMessage) {
    const next = { text, link };
    change({ ...content, email: email ? { ...email, ...next } : null, sms: sms ? next : null });
  }

  return <section className="rounded-2xl border bg-white p-5 shadow-sm">
    <h2 className="text-lg font-semibold">{es ? "Canales y contenido" : "Channels and content"}</h2>
    <div className="mt-4 grid gap-4">
      <div className="grid gap-2 sm:grid-cols-2">
        {(["email", "sms"] as const).map(channel => (
          <label key={channel} className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 p-4 text-sm font-semibold">
            <input type="checkbox" name={channel + "Enabled"} checked={!!content[channel]} disabled={split}
              onChange={e => selectChannel(channel, e.target.checked)} />
            {channel === "email" ? <Mail size={16} /> : <MessageSquare size={16} />}
            {channel === "email" ? (es ? "Correo electrónico" : "Email") : "SMS / MMS"}
          </label>
        ))}
      </div>
      {email && <div className="grid gap-1.5"><label className="grid gap-1 text-sm font-medium">{es ? "Asunto del correo" : "Email subject"}
        <Input name="emailSubject" maxLength={180} value={email.subject}
          onChange={e => change({ ...content, email: { ...email, subject: e.target.value } })} />
      </label>
        {internalTitle.trim() && internalTitle.trim() !== email.subject && <Button type="button" variant="ghost" size="sm" className="justify-self-start px-0"
          onClick={() => change({ ...content, email: { ...email, subject: internalTitle.trim() } })}>
          {es ? "Usar el título interno como asunto" : "Use internal title as subject"}
        </Button>}
      </div>}
      {split && email && sms ? <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
        <p>{es ? "Este borrador tiene mensajes distintos guardados. Compáralos en la vista previa y elige cuál usar en los dos canales (texto y enlace)." :
          "This draft has different saved messages. Compare them in the preview and choose which text and link to use in both channels."}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => updateShared(email)}>{es ? "Usar contenido del correo" : "Use email content"}</Button>
          <Button type="button" variant="outline" size="sm" onClick={() => updateShared(sms)}>{es ? "Usar contenido del SMS" : "Use SMS content"}</Button>
        </div>
      </div> : hasChannel && <>
        <label className="grid gap-1 text-sm font-medium">{es ? "Mensaje" : "Message"}
          <Textarea name="messageText" rows={5} maxLength={sms && !smsTooLong ? 1600 : 8000} value={current.text}
            aria-invalid={smsTooLong} aria-describedby={smsTooLong ? "bulk-sms-length" : undefined}
            onChange={e => updateShared({ text: e.target.value, link: current.link })} />
        </label>
        {smsTooLong && <p id="bulk-sms-length" role="alert" className="text-sm text-red-700">
          {es ? "Acorta el mensaje a 1,600 caracteres para SMS o desmarca ese canal. No se recortó el texto." :
            "Shorten the message to 1,600 characters for SMS or uncheck that channel. Your text has not been cut."}
        </p>}
        <label className="grid gap-1 text-sm font-medium">{es ? "Enlace HTTPS (opcional)" : "HTTPS link (optional)"}
          <Input name="messageLink" type="url" maxLength={2048} placeholder="https://…" value={current.link ?? ""}
            onChange={e => updateShared({ text: current.text, link: e.target.value || null })} />
        </label>
      </>}
      {hasChannel && <div>
        <label className="grid gap-2 text-sm font-medium"><span className="flex items-center gap-2"><ImagePlus size={17} />{es ? "Foto adjunta (opcional)" : "Attached photo (optional)"}</span>
          <Input name="photo" type="file" accept="image/jpeg,image/png,image/webp" onChange={e => {
            const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file) upload(file);
          }} />
        </label>
        <p className="mt-1 text-xs text-slate-600">{es ? "JPEG, PNG o WebP, hasta 5 MB. Si incluyes la foto en el celular, se enviará junto con el texto en un solo MMS." :
          "JPEG, PNG or WebP, up to 5 MB. A photo sent to mobile goes with the text in one MMS."}</p>
        {email && sms && content.photoId && <label className="mt-2 flex items-center gap-2 text-sm">
          <input name="photoForPhone" type="checkbox" checked={!!content.photoForPhone}
            onChange={e => change({ email, sms, photoId: content.photoId, ...(e.target.checked ? { photoForPhone: true } : {}) })} />
          {es ? "Incluir la foto también en el MMS" : "Also include the photo in the MMS"}
        </label>}
        {content.photoId && <Button type="button" variant="ghost" size="sm" onClick={() => change({ email, sms, photoId: null })}>{es ? "Quitar foto" : "Remove photo"}</Button>}
      </div>}
    </div>
  </section>;
}
