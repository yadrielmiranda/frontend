import { brandTerms, explicitSeries, queryWords, words } from "./atlas-search-terms";

export type DirectoryEntry = {
  path: string; brand: string; series: string; types: string[]; count: number;
  products: { terms: string; ids: string[] }[];
};

// Match components of a regulator's identifier, never a numeric prefix of
// another product, revision, or NOA. A root may legitimately cover several series.
function matchesId(id: string, query: string) {
  if (id === query) return true;
  const fl = /^FL(\d+)(?:\.(\d+))?(?:-R(\d+))?$/;
  const requested = fl.exec(query);
  const candidate = fl.exec(id);
  return !!requested && !!candidate && requested[1] === candidate[1]
    && (!requested[2] || requested[2] === candidate[2])
    && (!requested[3] || requested[3] === candidate[3] || (requested[3] === "0" && !candidate[3]));
}

export function searchDirectory(entries: DirectoryEntry[], query: string) {
  const ids: string[] = [];
  const text = query.toUpperCase().replace(
    /\b(?:FL[\s-]*\d+(?:\.\d+)?(?:\s*-?\s*R\d+)?|\d{4,6}(?:\.\d+(?:-R\d+)?|-R\d+)|(?:NOA\s*#?\s*)?(?:\d{2}-\d{4}\.\d{2}|\d{8}))\b/g,
    match => {
      const id = match.replace(/^NOA\s*#?\s*/, "").replace(/\s+/g, "").replace(/^FL-/, "FL").replace(/(\d)-?R(\d+)$/, "$1-R$2");
      if (/^\d{8}$/.test(id)) ids.push(id.slice(0, 2) + "-" + id.slice(2, 6) + "." + id.slice(6));
      else ids.push(/^\d{4,6}(?:\.|-R)/.test(id) ? "FL" + id : id);
      return " ";
    });
  const terms = queryWords(text);
  if (!ids.length && !terms.length) return query.trim() ? [] : entries;
  // Only try a punctuation-free FL number when no literal root can satisfy it.
  const compactNumbers = new Set(ids.filter(id => /^FL\d{5,}-R\d+$/.test(id)
    && !entries.some(entry => entry.products.some(product => product.ids.some(candidate => matchesId(candidate, id))))));
  const bareRoot = /^\d{4,6}$/.test(query.trim()) ? "FL" + query.trim() : undefined;
  const namedSeries = terms.some(term => /^\d+$/.test(term)) ? explicitSeries(entries, text) : new Set<string>();
  return entries.filter(entry => {
    if (bareRoot && entry.products.some(product => product.ids.some(id => matchesId(id, bareRoot)))) return true;
    if (namedSeries.size && !namedSeries.has(entry.series)) return false;
    const identity = ["series", ...words(entry.series), ...brandTerms(entry.brand)];
    const remaining = terms.filter(term => !identity.includes(term));
    if (remaining.some(term => /^\d+$/.test(term))) return false;
    // All product words must describe a single type within this brand and series.
    const products = remaining.length ? entry.products.filter(product => {
      const fields = product.terms.split(" ");
      return remaining.every(term => fields.some(word => word === term || (term.length > 1 && word.startsWith(term))));
    }) : entry.products;
    return products.length > 0 && ids.every(id => products.some(product =>
      product.ids.some(candidate => matchesId(candidate, id) || (compactNumbers.has(id) && candidate.replace(".", "") === id))));
  });
}

export const pageSize = 12;
export function directoryHref(base: string, query: string, page: number) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (page > 1) params.set("page", String(page));
  return params.size ? base + "?" + params : base;
}
