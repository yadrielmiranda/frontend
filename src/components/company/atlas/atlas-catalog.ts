import "server-only";
import { cache } from "react";
import { readAtlasSnapshot } from "../../../../atlas-runtime/store.cjs";
import { productName, type AtlasSeries } from "./atlas-model";
import type { DirectoryEntry } from "./atlas-directory";
import { productField, queryWords } from "./atlas-search-terms";
import type { CompanyLocale } from "../company-content";

const unique = (items: string[]) => Array.from(new Set(items));
function directory(groups: AtlasSeries[], locale: CompanyLocale): DirectoryEntry[] {
  return groups.map(group => {
    const types = unique(group.records.map(record => productName(record.product, locale)));
    // Share terms only when type, impact and manufacturer of record agree.
    // A sibling approval in the same series may describe a different product.
    const products = new Map<string, Set<string>>();
    for (const record of group.records) {
      const labels = [productName(record.product, "en"), productName(record.product, "es"), record.variant];
      if (record.manufacturer) labels.push(queryWords(record.manufacturer).join(" "));
      if (record.kind === "FL") labels.push("FL Florida product approval aprobación");
      if (record.kind === "NOA") labels.push("NOA Miami Dade");
      if (group.brandSlug === "eco-window-systems" && group.series === "350" && record.product === "Fixed Window") {
        labels.push("Aluminum fixed window", "Ventana fija de aluminio");
      }
      const terms = productField(labels);
      const identifiers = products.get(terms) ?? new Set<string>();
      if (record.id) identifiers.add(record.id);
      if (record.applicationId) identifiers.add(record.applicationId);
      products.set(terms, identifiers);
    }
    return {
      path: group.brandSlug + "/" + group.seriesSlug,
      brand: group.brand, series: group.series, types, count: group.records.length,
      products: Array.from(products, ([terms, ids]) => ({ terms, ids: [...ids] })),
    };
  }).sort((a, b) => a.brand.localeCompare(b.brand, "en") || a.series.localeCompare(b.series, "en", { numeric: true }) || a.path.localeCompare(b.path));
}

function indexSeries(groups: AtlasSeries[]) {
  return {
    byPath: new Map(groups.map(group => [group.brandSlug + "/" + group.seriesSlug, group])),
    directories: { en: directory(groups, "en"), es: directory(groups, "es") },
  };
}

let lastIndex: { revision: string; index: ReturnType<typeof indexSeries> } | undefined;

// React shares this snapshot between generateMetadata and the page during a request.
// Each new request consults the store. Only the derived search and route indexes are
// reused across requests, and only while the validated catalog revision matches.
export const readAtlas = cache(() => {
  const snapshot = readAtlasSnapshot();
  if (lastIndex?.revision !== snapshot.revision) {
    lastIndex = { revision: snapshot.revision, index: indexSeries(snapshot.catalog.series) };
  }
  return { ...snapshot, ...lastIndex.index };
});
