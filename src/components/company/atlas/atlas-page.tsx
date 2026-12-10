import type { Metadata } from "next";
import type { CompanyLocale } from "../company-content";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { atlasPath } from "@/lib/atlas-routes";
import { PublicPageLanguageSwitch } from "@/components/portal-language-switch";
import { readAtlas } from "./atlas-catalog";
import { directoryHref } from "./atlas-directory";
import { AtlasAccountLinks } from "./atlas-account-links";
import { AtlasLibrary, type DirectoryParams } from "./atlas-library";
import { AtlasRecord } from "./atlas-record";
import type { AtlasSeries } from "./atlas-model";
import "../company.css";
import "./atlas.css";

export function atlasMetadata(locale: CompanyLocale, group?: AtlasSeries): Metadata {
  const spanish = locale === "es";
  const title = group ? `${group.brand} ${spanish ? "Serie" : "Series"} ${group.series}`
    : spanish ? "Aprobaciones de productos de Florida" : "Florida Product Approvals";
  const description = group ? (spanish ? `Consulta los expedientes y documentos de ${title}.` : `Browse records and documents for ${title}.`)
    : spanish ? "Biblioteca pública de documentos de Florida BCIS y Miami-Dade por marca y serie." : "Public document library for Florida BCIS and Miami-Dade records by brand and series.";
  const origin = "https://www.authenticevolutionco.com";
  const path = group && group.brandSlug + "/" + group.seriesSlug;
  const en = origin + atlasPath("en", path);
  const es = origin + atlasPath("es", path);
  return {
    title: `${title} | Authentic Evolution Atlas`,
    description,
    alternates: { canonical: locale === "es" ? es : en, languages: { en, es, "x-default": en } },
    robots: { index: false, follow: true },
  };
}

function AtlasShell({ locale, group, alternateHref, children }: {
  locale: CompanyLocale; group?: AtlasSeries; alternateHref?: string; children: ReactNode;
}) {
  const spanish = locale === "es";
  const company = spanish ? "/es/company" : "/company";
  const other = spanish ? "en" : "es";
  return (
    <div className={group ? "company atlas" : "company atlas atlas-library"} lang={locale}>
      <a className="skip" href="#main">{spanish ? "Saltar al contenido" : "Skip to content"}</a>
      <header className="mast">
        <div className="wrap bar">
          <a href={company} className="logo" aria-label="Authentic Evolution Co.">
            {/* The same public brand asset and dimensions used on Company. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="brand-image" src="/company/authentic-brand.webp" alt="" width="56" height="56" />
            <span>AUTHENTIC<br /><small>EVOLUTION CO.</small></span>
          </a>
          <AtlasAccountLinks locale={locale} />
          <div className="company-language">
            <PublicPageLanguageSwitch locale={locale} alternateHref={alternateHref ?? atlasPath(other, group && group.brandSlug + "/" + group.seriesSlug)} />
          </div>
        </div>
      </header>
      <nav className="atlas-crumbs" aria-label={spanish ? "Ruta de navegación" : "Breadcrumb"}>
        <ol className="wrap">
          <li><a href={company}>{spanish ? "Empresa" : "Company"}</a></li>
          {group ? <>
            <li><a href={atlasPath(locale)}>Atlas</a></li>
            <li aria-current="page">{group.brand} · {group.series}</li>
          </> : <li aria-current="page">Atlas</li>}
        </ol>
      </nav>
      <main id="main" className="editorial">
        {children}
      </main>
      <footer>
        <div className="wrap foot">
          <p>© Authentic Evolution Co.</p>
          <a href={company}>{spanish ? "Volver a la página de la empresa" : "Back to Company"}</a>
        </div>
      </footer>
    </div>
  );
}

export function AtlasDirectoryPage({ locale, params }: { locale: CompanyLocale; params: DirectoryParams }) {
  const query = typeof params.q === "string" ? params.q : "";
  const page = typeof params.page === "string" && /^\d+$/.test(params.page) ? Number(params.page) : 1;
  const alternateHref = directoryHref(atlasPath(locale === "es" ? "en" : "es"), query, page);
  return <AtlasShell locale={locale} alternateHref={alternateHref}><AtlasLibrary locale={locale} query={query} page={page} /></AtlasShell>;
}

export function resolveSeries(parts: string[]) {
  if (parts.length !== 2) notFound();
  const { catalog, byPath, syncedAt } = readAtlas();
  const group = byPath.get(parts.join("/")) ?? notFound();
  const annexes = catalog.annexes.filter(annex => group.records.some(row =>
    row.applicationId === annex.applicationId && row.registryUrl === annex.registryUrl));
  return { group, annexes, asOf: catalog.asOf, syncedAt, floridaCode: catalog.summary.floridaCode ?? "2023" };
}

export function AtlasSeriesPage({ locale, detail }: { locale: CompanyLocale; detail: ReturnType<typeof resolveSeries> }) {
  return <AtlasShell locale={locale} group={detail.group}>
    <AtlasRecord locale={locale} {...detail} />
  </AtlasShell>;
}

export function AtlasNotFound({ locale }: { locale: CompanyLocale }) {
  const es = locale === "es";
  return <AtlasShell locale={locale}><header className="hero"><div className="wrap">
    <h1>{es ? "Ficha no encontrada" : "Series not found"}</h1>
    <p className="lead"><a href={atlasPath(locale)}>{es ? "Buscar una serie en Atlas" : "Find a series in Atlas"}</a></p>
  </div></header></AtlasShell>;
}
