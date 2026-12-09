import { Mail, MessageSquare } from "lucide-react";
import Image from "next/image";
import { bulkPhotoSrc, type BulkContent, type BulkSummary } from "@/app/api/bulk-notifications.api";

const reasons: Record<string, [string, string]> = {
  INACTIVE: ["Inactive account", "Cuenta inactiva"], ROLE_CHANGED: ["Role changed", "Cambió de rol"],
  INVALID_DESTINATION: ["Missing or invalid contact", "Contacto ausente o inválido"],
  SMS_STOP: ["Text opt-out", "Baja de mensajes de texto"],
  NO_SERVICE_CONSENT: ["Missing service consent", "Falta consentimiento para avisos de servicio"],
  NO_PROMOTION_CONSENT: ["Missing promotional opt-in", "Falta consentimiento para promociones"],
  DUPLICATE: ["Duplicate destination", "Destino duplicado"], NOT_REVIEWED: ["Outside the reviewed audience", "Fuera de la audiencia revisada"],
};

export function DeliveryCounts({ summary, es, mms = false }: { summary: BulkSummary; es: boolean; mms?: boolean }) {
  return <div className="space-y-3">
    <p className="text-sm font-medium">
      {es ? "Personas seleccionadas" : "Selected people"} <strong>{summary.selected}</strong>
      <span className="mx-2 text-slate-300">·</span>{es ? "Con algún canal" : "Reachable"} <strong>{summary.eligibleUsers}</strong>
      <span className="mx-2 text-slate-300">·</span>{es ? "Sin canal elegible" : "Unreachable"} <strong>{summary.excludedUsers}</strong>
    </p>
    <div className="grid gap-2 sm:grid-cols-2">
      {(["EMAIL", "SMS"] as const).map(channel => {
        const counts = summary.channels[channel];
        if (!counts) return null;
        const name = channel === "EMAIL" ? (es ? "Correo" : "Email") : (mms ? "MMS" : "SMS");
        return <div key={channel} className="rounded-xl border bg-white p-3 text-sm">
          <p className="font-semibold text-slate-900">{name}</p>
          <p>{es ? "Destinos únicos" : "Unique destinations"} <strong>{counts.eligible}</strong></p>
          <p>{es ? "Excluidos" : "Excluded"} <strong>{counts.excluded}</strong></p>
          {counts.excluded > 0 && <details className="mt-2 text-xs text-slate-600">
            <summary className="cursor-pointer font-medium">{es ? "Ver motivos" : "View reasons"}</summary>
            <ul className="mt-2 space-y-1">{Object.entries(counts.reasons).filter(([, n]) => n > 0).map(([reason, n]) =>
              <li key={reason}>{(reasons[reason] ?? ["Other exclusion", "Otra exclusión"])[Number(es)]} · {n}</li>)}</ul>
          </details>}
        </div>;
      })}
    </div>
    {summary.channels.EMAIL && summary.channels.SMS && <p className="text-xs text-slate-600">
      {es ? `Personas elegibles en ambos canales: ${summary.overlap}. Cada destino se cuenta una vez por canal.` :
        `People eligible for both channels: ${summary.overlap}. Each destination is counted once per channel.`}
    </p>}
  </div>;
}

export function MessagePreview({ content, es, test = false, archivedMms = false }: { content: BulkContent; es: boolean; test?: boolean; archivedMms?: boolean }) {
  const prefix = test ? "[PRUEBA] " : "";
  const mms = !!(content.sms && content.photoId && (archivedMms || content.photoForPhone));
  const src = content.photoId && (content.email || mms) ? bulkPhotoSrc(content.photoId) : undefined;
  const photo = src && <Image unoptimized loading="eager" src={src} width={480} height={192}
    alt={es ? "Foto adjunta" : "Attached photo"} className="mt-3 h-auto max-h-48 w-auto max-w-full rounded-lg object-contain" />;
  return <div className="grid gap-3">
    {content.email && <article className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-center gap-2 border-b bg-slate-50 px-4 py-2 text-xs font-medium text-slate-600"><Mail size={15} />{es ? "Correo electrónico" : "Email"}</div>
      <div className="p-4"><p className="text-xs font-medium text-red-700">Authentic Evolution</p>
        <h4 className="mt-1 break-words font-semibold">{prefix}{content.email.subject || (es ? "Asunto del correo" : "Email subject")}</h4>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm">{prefix}{content.email.text || (es ? "Texto del correo" : "Email message")}</p>
        {content.email.link && <p className="mt-2 break-all text-sm text-blue-700 underline">{content.email.link}</p>}{photo}
      </div>
    </article>}
    {content.sms && <article className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <p className="mb-2 flex items-center gap-2 text-xs font-medium text-slate-600"><MessageSquare size={15} />Authentic Evolution · {mms ? "MMS" : "SMS"}</p>
      {mms && photo}
      <div className="mt-2 w-fit max-w-full rounded-2xl rounded-bl-sm bg-white px-4 py-3 shadow-sm">
        <p className="whitespace-pre-wrap break-words text-sm">{prefix}{content.sms.text || (es ? "Mensaje de texto" : "Text message")}</p>
        {content.sms.link && <p className="mt-1 break-all text-sm text-blue-700 underline">{content.sms.link}</p>}
      </div>
      {mms && <p className="mt-2 text-xs text-slate-600">{es ? "La posición de la foto puede variar según la app de mensajes." : "Photo placement may vary by messaging app."}</p>}
    </article>}
  </div>;
}
