"use client";

import { useMemo, useState } from "react";
import type { CompanyLocale } from "../company-content";
import { atlasPath } from "@/lib/atlas-routes";
import { directoryHref, pageSize, searchDirectory, type DirectoryEntry } from "./atlas-directory";

export function AtlasSearch({ locale, entries, initialPage, initialQuery }: {
  locale: CompanyLocale; entries: DirectoryEntry[]; initialPage: number; initialQuery: string;
}) {
  const es = locale === "es";
  const base = atlasPath(locale);
  const [query, setQuery] = useState(initialQuery);
  const matches = useMemo(() => searchDirectory(entries, query), [entries, query]);
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const page = query === initialQuery && Number.isSafeInteger(initialPage) ? Math.max(1, Math.min(initialPage, pages)) : 1;
  const first = (page - 1) * pageSize;
  const visible = matches.slice(first, first + pageSize);
  return <>
    <form className="atlas-search" method="get" action={base} role="search" aria-labelledby="atlas-search-label">
      <label id="atlas-search-label" htmlFor="atlas-query">{es ? "Buscar en Atlas" : "Search Atlas"}</label>
      <div className="atlas-search-field">
        <input name="q" id="atlas-query" type="search" value={query} aria-describedby="atlas-help"
          placeholder={es ? "Ej. serie 350 mister" : "e.g. Mister Glass 350"}
          onChange={event => setQuery(event.target.value)} />
        <button type="submit">{es ? "Buscar" : "Search"}</button>
      </div>
      <p id="atlas-help">{es ? "Prueba «ventana fija ECO» o «puerta corrediza». También puedes buscar por número FL o NOA."
        : "Try “ECO fixed window” or “sliding door”. You can also search by FL or NOA number."}</p>
    </form>
    <div className="atlas-result-summary">
      <p className="atlas-status" role="status">{matches.length
        ? `${matches.length} ${es && matches.length === 1 ? "serie" : "series"}${pages > 1 ? ` · ${first + 1}–${first + visible.length}` : ""}`
        : es ? "Sin resultados" : "No results"}</p>
      {query && <a href={base}>{es ? "Borrar búsqueda" : "Clear search"}</a>}
    </div>
    {visible.length ? <div className="atlas-results">{visible.map(entry =>
      <article className="atlas-result" key={entry.path}>
        <p className="tag">{entry.brand}</p>
        <h2><a href={atlasPath(locale, entry.path)}>{es ? "Serie" : "Series"} {entry.series}</a></h2>
        <p>{entry.types.join(" · ")}</p>
        <small>{es ? `${entry.count} ${entry.count === 1 ? "registro" : "registros"}` : `${entry.count} ${entry.count === 1 ? "record" : "records"}`}</small>
      </article>)}</div>
      : <p className="atlas-empty">{es ? "Comprueba el identificador y su revisión, o busca por fabricante y serie."
        : "Check the number and revision, or search by manufacturer and series."}</p>}
    {pages > 1 && <nav className="atlas-pagination" aria-label={es ? "Páginas de resultados" : "Result pages"}>
      {page > 1 && <a rel="prev" href={directoryHref(base, query, page - 1)}>{es ? "Anterior" : "Previous"}</a>}
      <span>{es ? `Página ${page} de ${pages}` : `Page ${page} of ${pages}`}</span>
      {page < pages && <a rel="next" href={directoryHref(base, query, page + 1)}>{es ? "Siguiente" : "Next"}</a>}
    </nav>}
  </>;
}
