import type { CompanyLocale } from "@/components/company/company-content";

const atlasRoot = "/company/florida-product-approvals";

export function atlasPath(locale: CompanyLocale, seriesPath?: string) {
  const base = (locale === "es" ? "/es" : "") + atlasRoot;
  return seriesPath ? base + "/" + seriesPath : base;
}

// Unknown Atlas URLs also receive a public 404, outside portal providers.
// The sitemap has its own allowlist of published Company pages.
export function isAtlasRoute(pathname: string) {
  const path = pathname.replace(/^\/es\//, "/");
  return path === atlasRoot || path.startsWith(atlasRoot + "/");
}
