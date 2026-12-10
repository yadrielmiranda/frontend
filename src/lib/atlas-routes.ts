import type { CompanyLocale } from "@/components/company/company-content";
import { publicAlternates } from "./company-public-routes";

const atlasRoot = "/company/florida-product-approvals";

export function atlasPath(locale: CompanyLocale, seriesPath?: string) {
  const base = (locale === "es" ? "/es" : "") + atlasRoot;
  return seriesPath ? base + "/" + seriesPath : base;
}

export function atlasAlternates(seriesPath?: string) {
  return publicAlternates(atlasPath("en", seriesPath));
}

// Unknown Atlas URLs also receive a public 404, outside portal providers.
export function isAtlasRoute(pathname: string) {
  const path = pathname.replace(/^\/es\//, "/");
  return path === atlasRoot || path.startsWith(atlasRoot + "/");
}
