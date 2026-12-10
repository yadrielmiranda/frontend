import type { Metadata } from "next";
import { requestPortalLanguage } from "@/lib/public-language-server";
import HomePage from "./home-client";

type HomePageProps = { searchParams: Promise<{ lang?: string | string[] }> };

const homeDescriptions = {
  en: "Professional quoting system for impact windows and doors in South Florida. Create a free customer account or apply to become a dealer.",
  es: "Sistema profesional de cotización para ventanas y puertas de impacto en el sur de Florida. Crea una cuenta gratis como cliente o solicita ser distribuidor.",
};

export async function generateMetadata({ searchParams }: HomePageProps): Promise<Metadata> {
  const { lang } = await searchParams;
  return { description: homeDescriptions[lang === "es" ? "es" : "en"] };
}

export default async function Page({ searchParams }: HomePageProps) {
  const { lang } = await searchParams;
  return <HomePage initialLocale={await requestPortalLanguage(lang)} />;
}
