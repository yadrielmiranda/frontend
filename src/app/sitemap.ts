import type { MetadataRoute } from "next";
import { COMPANY_PUBLIC_ROUTES, publicAlternates } from "@/lib/company-public-routes";
import { atlasAlternates } from "@/lib/atlas-routes";
import { readAtlasSnapshot } from "../../atlas-runtime/store.cjs";

export const dynamic = "force-dynamic";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = COMPANY_PUBLIC_ROUTES.map(path => {
    const languages = publicAlternates(path.replace(/^\/es\//, "/"));
    return { url: languages[path.startsWith("/es/") ? "es" : "en"], alternates: { languages } };
  });
  const { catalog } = readAtlasSnapshot();
  const translations = [atlasAlternates(), ...catalog.series.map(({ brandSlug, seriesSlug }) =>
    atlasAlternates(`${brandSlug}/${seriesSlug}`))];
  for (const languages of translations) {
    pages.push({ url: languages.en, alternates: { languages } }, { url: languages.es, alternates: { languages } });
  }
  return pages;
}
