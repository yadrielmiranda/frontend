import type { CompanyLocale } from "../company-content";

export function AtlasSyncDate({ locale, syncedAt }: { locale: CompanyLocale; syncedAt: string | null }) {
  const es = locale === "es";
  if (syncedAt === null) return <>{es ? "Origen de la copia · Catálogo incluido con Atlas" : "Snapshot source · Catalog bundled with Atlas"}</>;
  const date = new Intl.DateTimeFormat(es ? "es-US" : "en-US", {
    timeZone: "America/New_York", year: "numeric", month: "short", day: "numeric",
    hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(new Date(syncedAt));
  return <>{es ? "Última sincronización local" : "Last local sync"} · <time dateTime={syncedAt}>{date}</time></>;
}
