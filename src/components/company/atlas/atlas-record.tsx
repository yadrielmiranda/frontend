import type { CompanyLocale } from "../company-content";
import { productName, type AtlasAnnex, type AtlasSeries } from "./atlas-model";
import { approvedOn as verifiedApprovalDate, pendingAfterOfficialApproval } from "./official-review";
import { AtlasSyncDate } from "./atlas-sync-date";

type RecordRow = AtlasSeries["records"][number];

const sections = {
  current: {
    en: ["Current records", "Review the code edition, configuration and limits in each official document for your project."],
    es: ["Expedientes vigentes", "Consulta en cada documento oficial la edición del código, la configuración y los límites aplicables a tu proyecto."],
  },
  "other-edition": {
    en: ["Records for another code edition", "These records belong to the edition shown on each entry. Check which code edition governs your project."],
    es: ["Expedientes de otra edición del código", "A cada expediente le corresponde la edición indicada en su ficha. Consulta qué edición rige tu proyecto."],
  },
  pending: {
    en: ["Pending applications", "These applications were under review on the catalog date. Open the official record for the latest decision."],
    es: ["Solicitudes pendientes", "Estas solicitudes estaban en revisión en la fecha del catálogo. Consulta el expediente oficial para ver la decisión más reciente."],
  },
  historical: {
    en: ["Historical records", "The county record gives the status of each file. A closed file can still show a future expiration date."],
    es: ["Expedientes históricos", "El registro del condado indica el estado de cada expediente. Un expediente cerrado puede conservar una fecha de vencimiento futura."],
  },
  unverified: {
    en: ["Unconfirmed product matches", "Atlas lists these product names for reference. Their correspondence with a current official approval remains unconfirmed."],
    es: ["Productos sin correspondencia confirmada", "Atlas conserva estos nombres de producto como referencia. Su correspondencia con una aprobación oficial vigente sigue sin confirmarse."],
  },
} as const;

const copy = {
  en: {
    series: "Series", catalog: "Catalog date", code: "Code edition", manufacturer: "Manufacturer on record",
    approved: "Approved on", expires: "Expiration", status: "Recorded status", sourceModel: "Model on record",
    registry: "Florida BCIS application", county: "Miami-Dade record", annexes: "Supporting documents by application",
    annexScope: "These documents belong to the application shown. One application can cover several products.",
    rootNote: "A Florida BCIS application can cover several series. Use the complete FL product number and its linked drawings to identify the configuration.",
    unknown: "Unconfirmed product reference", uncited: "The catalog does not identify a manufacturer of record for this entry.",
    manufacturerRef: "Manufacturer reference", historicalRef: "Cited historical document", publicRef: "Cited source",
    eco760: "The catalog points to the manufacturer’s E700-3 page. Equivalence with Series 760 remains unconfirmed.",
    eco1050: "The catalog cites historical NOA 20-0224.03. A current approval for this Series 1050 configuration remains unconfirmed.",
    none: "The source lists no separate document for this entry.",
    revised: "The source catalog lists the application status as",
    check: "BCIS records approval on December 9, 2026, for the 2026 edition.",
  },
  es: {
    series: "Serie", catalog: "Fecha del catálogo", code: "Edición del código", manufacturer: "Fabricante en el expediente",
    approved: "Fecha de aprobación", expires: "Vencimiento", status: "Estado registrado", sourceModel: "Modelo en el expediente",
    registry: "Expediente de Florida BCIS", county: "Expediente de Miami-Dade", annexes: "Anexos por expediente",
    annexScope: "Cada documento corresponde al expediente indicado. Un expediente puede abarcar varios productos.",
    rootNote: "Un expediente de Florida BCIS puede abarcar varias series. Consulta el número FL completo del producto y los planos enlazados para identificar la configuración.",
    unknown: "Referencia de producto sin confirmar", uncited: "El catálogo no indica el fabricante registral de esta entrada.",
    manufacturerRef: "Referencia del fabricante", historicalRef: "Documento histórico citado", publicRef: "Fuente citada",
    eco760: "El catálogo remite a la página E700-3 del fabricante. La equivalencia con la Serie 760 sigue sin confirmarse.",
    eco1050: "El catálogo cita el NOA histórico 20-0224.03. Sigue sin confirmarse una aprobación vigente para esta configuración de la Serie 1050.",
    none: "La fuente no incluye un documento independiente para esta entrada.",
    revised: "El catálogo de origen indica el estado",
    check: "BCIS registra su aprobación el 9 de diciembre de 2026 para la edición 2026.",
  },
} as const;

const documentLabels: Record<string, [string, string]> = {
  installation: ["Installation drawings", "Planos de instalación"],
  evaluation: ["Evaluation report", "Informe de evaluación"],
  noa_complete: ["Complete Notice of Acceptance", "Aviso de aceptación completo"],
  certificate: ["Certificate", "Certificado"],
  independence: ["Certificate of independence", "Certificado de independencia"],
  "standard-equivalence": ["Equivalence of standards", "Equivalencia de normas"],
};

const impactLabels: Record<string, [string, string]> = {
  LMI: ["Large missile impact (LMI)", "Impacto de proyectil grande (LMI)"],
  SMI: ["Small missile impact (SMI)", "Impacto de proyectil pequeño (SMI)"],
  "LMI + SMI": ["Large and small missile impact (LMI + SMI)", "Impacto de proyectiles grandes y pequeños (LMI + SMI)"],
  "LMI / SMI": ["LMI / SMI · see configuration", "LMI / SMI · consultar la configuración"],
  NI: ["Non-impact (NI)", "Sin clasificación de resistencia al impacto (NI)"],
  "NI — SIN IMPACTO": ["Non-impact (NI)", "Sin clasificación de resistencia al impacto (NI)"],
  "Impact resistant — see documents": ["Impact resistant · see documents", "Resistente al impacto · consultar documentos"],
  "Revisar impacto en expediente": ["See official record for impact rating", "Consultar la clasificación de impacto en el expediente"],
  "N/A (según portada)": ["Not applicable per cover sheet", "No aplica según la portada"],
  "Componente; ver plano": ["Component · see drawing", "Componente · consultar el plano"],
  "Denominación comercial / histórica": ["Commercial or historical product name", "Denominación comercial o histórica"],
};

const spanishStatuses: Record<string, string> = {
  "Approved": "Aprobado", "File Approved": "Expediente aprobado", "File Closed": "Expediente cerrado",
  "File Expired": "Expediente vencido", "Superseded": "Sustituido", "Validated": "Validado",
  "Pending FBC Approval": "Pendiente de aprobación de la Comisión de Construcción de Florida", "Applied For": "Solicitud presentada",
};

function officialStatus(value: string, locale: CompanyLocale) {
  if (value === "SIN CORRESPONDENCIA ACTUAL CONFIRMADA") {
    return locale === "es" ? "Sin correspondencia vigente confirmada" : "Current product match unconfirmed";
  }
  if (locale === "es" && spanishStatuses[value]) return <>{spanishStatuses[value]} (<span lang="en">{value}</span>)</>;
  return <span lang="en">{value}</span>;
}

function edition(value: string, locale: CompanyLocale) {
  if (value === "Ver expediente histórico") return locale === "es" ? "Consultar el expediente histórico" : "See historical record";
  return value.replace("(8.ª edición)", locale === "es" ? "(8.ª edición)" : "(8th edition)")
    .replace("(9th edition)", locale === "es" ? "(9.ª edición)" : "(9th edition)");
}

function dateLabel(value: string, locale: CompanyLocale) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return <time dateTime={value}>{new Intl.DateTimeFormat(locale === "es" ? "es-US" : "en-US", {
    dateStyle: "long", timeZone: "UTC",
  }).format(date)}</time>;
}

function documentLinks(documents: RecordRow["documents"], locale: CompanyLocale, context: string) {
  if (!documents.length) return null;
  const labels = documents.map(doc => documentLabels[doc.type]?.[locale === "es" ? 1 : 0]
    ?? (locale === "es" ? "Documento oficial" : "Official document"));
  return <ul className="atlas-document-links">
    {documents.map((doc, index) => (
      <li key={doc.url}>
        <a href={doc.url}>
          {labels[index]}{labels.indexOf(labels[index]) !== labels.lastIndexOf(labels[index]) &&
            ` ${labels.slice(0, index + 1).filter(label => label === labels[index]).length}`} (PDF)
          <span className="sr"> · {context}</span>
        </a>
      </li>
    ))}
  </ul>;
}

function ReferenceSource({ group, href, locale, product }: {
  group: AtlasSeries; href: string; locale: CompanyLocale; product: string;
}) {
  const t = copy[locale];
  const { hostname, pathname } = new URL(href);
  const manufacturer = hostname === "ecowindowsystems.com" || hostname === "www.ecowindowsystems.com";
  const countyPdf = hostname === "www.miamidade.gov" && pathname.startsWith("/building/library/productcontrol/noa/") && pathname.endsWith(".pdf");
  const label = manufacturer ? t.manufacturerRef : countyPdf ? t.historicalRef : t.publicRef;
  const eco = group.brand === "ECO Window Systems";
  return <>
    {eco && group.series === "760" && manufacturer && pathname === "/product/sliding-doors-series-e700-3/" &&
      <p className="fine">{t.eco760}</p>}
    {eco && group.series === "1050" && countyPdf && pathname.endsWith("/20022403.pdf") &&
      <p className="fine">{t.eco1050}</p>}
    <a className="link" href={href}>{label}{countyPdf && " (PDF)"}<span className="sr"> · {product}</span></a>
  </>;
}

function RecordCard({ row, group, locale, updated }: { row: RecordRow; group: AtlasSeries; locale: CompanyLocale; updated: boolean }) {
  const t = copy[locale];
  const product = productName(row.product, locale);
  const identifier = row.id && row.kind === "NOA" ? `NOA ${row.id}` : row.id;
  const approvedOn = updated ? verifiedApprovalDate : row.approvedOn;
  const status = updated ? "Approved" : row.sourceStatus;
  const rating = impactLabels[row.variant]?.[locale === "es" ? 1 : 0] ?? row.variant;
  return <article>
    <p className="tag">{product}</p>
    <h3>{identifier ?? t.unknown}</h3>
    {row.model && <p><strong>{t.sourceModel}</strong> · <span lang="en">{row.model}</span></p>}
    {rating && <p>{rating}</p>}
    <p><strong>{t.status}</strong> · {officialStatus(status, locale)}</p>
    {row.code && <p><strong>{t.code}</strong> · {edition(row.code, locale)}</p>}
    {row.manufacturer ? <p><strong>{t.manufacturer}</strong> · {row.manufacturer}</p>
      : <p className="fine">{t.uncited}</p>}
    {approvedOn && <p><strong>{t.approved}</strong> · {dateLabel(approvedOn, locale)}</p>}
    {row.expiresOn && <p><strong>{t.expires}</strong> · {dateLabel(row.expiresOn, locale)}</p>}
    {row.kind === "reference" ? row.registryUrl && <ReferenceSource group={group} href={row.registryUrl} locale={locale} product={product} /> : <>
      {documentLinks(row.documents, locale, identifier ?? product)}
      {!row.documents.length && <p className="fine">{t.none}</p>}
      {row.registryUrl && <a className="link" href={row.registryUrl}>
        {row.kind === "NOA" ? t.county : t.registry} · {row.applicationId ?? row.id}
      </a>}
    </>}
    {updated && row.registryUrl && <p className="fine">{t.revised} <q><span lang="en">{row.sourceStatus}</span></q>. <a href={row.registryUrl}>{t.check}</a></p>}
  </article>;
}

export function AtlasRecord({ locale, group, annexes, asOf, syncedAt, floridaCode }: {
  locale: CompanyLocale; group: AtlasSeries; annexes: AtlasAnnex[]; asOf: string; syncedAt: string | null; floridaCode: string;
}) {
  const t = copy[locale];
  const products = [...new Set(group.records.map(row => productName(row.product, locale)))];
  const records = group.records.map(row => {
    const updated = pendingAfterOfficialApproval(group, row);
    const reviewedState = floridaCode === "2026" ? "current" : "other-edition";
    return { row, updated, state: updated ? reviewedState : row.state };
  });
  const attachments = new Map<string, AtlasAnnex[]>();
  for (const annex of annexes) {
    const key = `${annex.applicationId}|${annex.registryUrl}`;
    const list = attachments.get(key);
    if (list) list.push(annex);
    else attachments.set(key, [annex]);
  }

  return <>
    <header className="hero">
      <div className="wrap">
        <p className="kicker"><i />{group.brand}</p>
        <h1>{t.series} <em>{group.series}</em></h1>
        <p className="lead">{products.join(" · ")}</p>
        <p className="hero-note">{t.catalog} · {dateLabel(asOf, locale)}</p>
        <p className="hero-note"><AtlasSyncDate locale={locale} syncedAt={syncedAt} /></p>
      </div>
    </header>
    {(Object.keys(sections) as (keyof typeof sections)[]).map(state => {
      const entries = records.filter(record => record.state === state);
      if (!entries.length) return null;
      const [heading, description] = sections[state][locale];
      return <section key={state} className="section" aria-labelledby={`atlas-${state}`}>
        <div className="wrap">
          <h2 id={`atlas-${state}`}>{heading} ({entries.length})</h2>
          <p>{description}</p>
          <div className="answer-grid">
            {entries.map(({ row, updated }) => <RecordCard key={row.key} row={row} group={group} locale={locale} updated={updated} />)}
          </div>
        </div>
      </section>;
    })}
    {attachments.size > 0 && <section className="section" aria-labelledby="atlas-annexes">
      <div className="wrap">
        <h2 id="atlas-annexes">{t.annexes}</h2>
        <p>{t.annexScope}</p>
        <div className="answer-grid">
          {Array.from(attachments, ([key, docs]) => <article key={key}>
            <h3>{docs[0].registryUrl
              ? <a href={docs[0].registryUrl}>{docs[0].applicationId}</a> : docs[0].applicationId}</h3>
            {documentLinks(docs, locale, docs[0].applicationId)}
          </article>)}
        </div>
      </div>
    </section>}
    {group.records.some(row => row.kind === "FL") && <div className="wrap"><p className="fine">{t.rootNote}</p></div>}
  </>;
}
