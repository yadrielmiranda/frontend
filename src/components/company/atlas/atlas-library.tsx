import type { CompanyLocale } from "../company-content";
import { readAtlas } from "./atlas-catalog";
import { AtlasSearch } from "./atlas-search";
import { AtlasSyncDate } from "./atlas-sync-date";

export type DirectoryParams = { q?: string | string[]; page?: string | string[] };

export function AtlasLibrary({ locale, query, page }: { locale: CompanyLocale; query: string; page: number }) {
  const es = locale === "es";
  const { catalog: { asOf, summary, publications }, directories, syncedAt } = readAtlas();
  const date = new Intl.DateTimeFormat(es ? "es-US" : "en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(asOf));
  const sourceCount = Object.values(summary.sourceRows).reduce((total, count) => total + count, 0);
  return <>
    <header className="hero">
      <div className="wrap">
        <h1>{es ? "Aprobaciones de productos de Florida" : "Florida Product Approvals"}</h1>
        <p className="lead">{es
          ? "Consulta los expedientes FL y NOA por marca, serie y tipo de producto."
          : "Find Florida approvals and Miami-Dade NOAs by brand, series and product type."}</p>
      </div>
    </header>
    <section className="section atlas-directory" aria-label={es ? "Directorio de productos" : "Product directory"}>
      <div className="wrap">
        <AtlasSearch locale={locale} entries={directories[locale]} initialQuery={query} initialPage={page} />
        <details className="atlas-coverage">
          <summary>{es ? "Fecha y alcance del catálogo" : "Catalog date and coverage"}</summary>
          <p>{es
            ? `Copia de Atlas del ${date}. Incluye ${summary.records} registros agrupados en ${summary.series} fichas de marca y serie. La fuente distingue ${summary.states.current} registros principales, ${summary.states.pending} en trámite, ${summary.states["other-edition"]} de otra edición, ${summary.states.historical} históricos y ${summary.states.unverified} sin correspondencia confirmada.`
            : `Atlas snapshot dated ${date}. Its ${summary.records} records are grouped into ${summary.series} brand and series pages. The source lists ${summary.states.current} current records, ${summary.states.pending} pending, ${summary.states["other-edition"]} for another code edition, ${summary.states.historical} historical and ${summary.states.unverified} with no confirmed match.`}</p>
          <p><AtlasSyncDate locale={locale} syncedAt={syncedAt} /></p>
          <p>{es
            ? "Se contrastó una muestra con BCIS y Miami-Dade. Consulta el expediente oficial para conocer el estado actual y las condiciones de uso de cada producto."
            : "A sample was checked against BCIS and Miami-Dade. Consult the official record for the latest status and the conditions of use for each product."}</p>
          {sourceCount > summary.records && <p>{es
            ? `La validación conservó ${summary.records} de ${sourceCount} filas de origen. El informe de importación registra los duplicados y las excepciones.`
            : `Validation retained ${summary.records} of ${sourceCount} source rows. The import report records duplicates and exceptions.`}</p>}
        </details>
        {publications.length > 0 && <details className="atlas-coverage">
          <summary>{es ? "Documentos complementarios del fabricante" : "Additional manufacturer documents"}</summary>
          <p>{es ? "Documentos de referencia general. Confirma con el fabricante la revisión y la cobertura para tu producto."
            : "General reference documents. Confirm the applicable revision and coverage for your product with the manufacturer."}</p>
          <ul>{publications.map(doc => <li key={doc.url}>
            {doc.publisher} · <a href={doc.url} lang="en">{doc.title} (PDF)</a>
          </li>)}</ul>
        </details>}
      </div>
    </section>
  </>;
}
