import type { CompanyLocale } from "../company-content";

export type AtlasState = "current" | "historical" | "pending" | "other-edition" | "unverified";
export type AtlasEntry = {
  key: string;
  kind: "FL" | "NOA" | "reference";
  id: string | null;
  applicationId: string | null;
  manufacturer: string | null;
  model: string | null;
  product: string;
  variant: string;
  state: AtlasState;
  sourceStatus: string;
  code: string | null;
  approvedOn: string | null;
  expiresOn: string | null;
  registryUrl: string | null;
  documents: { type: string; url: string }[];
};
export type AtlasSeries = {
  brand: string; brandSlug: string; series: string; seriesSlug: string; records: AtlasEntry[];
};
export type AtlasAnnex = { applicationId: string; registryUrl: string; type: string; url: string };
export type AtlasCatalog = {
  asOf: string;
  summary: {
    floridaCode?: string;
    sourceRows: { approvals: number; pending: number; excluded: number };
    records: number; series: number; states: Record<AtlasState, number>;
    sourceAnnexes: number; annexes: number; exceptions: number;
  };
  series: AtlasSeries[];
  annexes: AtlasAnnex[];
  exceptions: { section: string; row: number; reason: string }[];
  publications: { title: string; publisher: string; url: string }[];
};

const spanishTypes: Record<string, string> = {
  "single hung": "Ventana de guillotina", "horizontal roller": "Ventana corrediza horizontal",
  "horizontal slider": "Ventana corrediza horizontal", "fixed window": "Ventana fija", fixed: "Ventana fija",
  "window wall": "Muro de ventanas", "window wall with single hung": "Muro de ventanas con ventana de guillotina",
  storefront: "Fachada comercial", storefronts: "Fachadas comerciales", "storefront door": "Puerta de fachada comercial",
  casement: "Ventana abatible", awning: "Ventana proyectante", "fixed casement": "Ventana abatible de paño fijo",
  "awning / fixed window": "Ventana proyectante o fija", "projected window": "Ventana proyectante", projected: "Ventana proyectante",
  "sliding glass door": "Puerta corrediza de vidrio", "sliding door": "Puerta corrediza",
  "sliding glass door pocket option": "Puerta corrediza de vidrio con opción empotrada",
  "bi-fold": "Puerta plegable", louver: "Celosía", "french door": "Puerta francesa",
  "french door y sidelite": "Puerta francesa y panel lateral", "french / outswing door": "Puerta francesa de apertura exterior",
  "curtain wall": "Muro cortina", "curtain walls": "Muros cortina", "outswing door": "Puerta de apertura exterior",
  "inswing door": "Puerta de apertura interior", "lift and slide": "Puerta corrediza elevable",
  mullion: "Montante", "pivot door": "Puerta pivotante", skylight: "Tragaluz",
  "sectional exterior door assemblies": "Conjuntos de puertas seccionales exteriores",
  "swinging exterior door assemblies": "Conjuntos de puertas abatibles exteriores",
  "glass and aluminum sectional garage door upto12 feet wide": "Puerta seccional de garaje de aluminio y vidrio de hasta 12 pies",
  "outswing entrance doors w/wo reinforcements and sidelites": "Puertas de entrada de apertura exterior con o sin refuerzos y paneles laterales",
  "mg-2530 glass railing system": "Sistema de baranda de vidrio MG-2530",
  'series "mg-500" aluminum outswing french door w/wo transom -- l.m.i.': "Puerta francesa MG-500 de aluminio con apertura exterior, con o sin fijo superior (LMI)",
  'series "mg-5000" aluminum window wall system - l.m.i.': "Muro de ventanas de aluminio MG-5000 (LMI)",
  'series "mg-7000" aluminum curtain wall system - l.m.i.': "Muro cortina de aluminio MG-7000 (LMI)",
  'series"mg-275" outswing aluminum (narrow stile) door w/wo transom - ni': "Puerta de aluminio MG-275 de montante estrecho, con o sin fijo superior (NI)",
  'series "mg-4500" aluminum storefront system - n.i.': "Fachada comercial de aluminio MG-4500 (NI)",
};
const englishTypes: Record<string, string> = {
  "puerta abatible hacia afuera": "Outswing door", "puerta seccional de garaje": "Sectional garage door",
  "baranda de aluminio y vidrio": "Aluminum and glass railing", "puerta pivot": "Pivot door",
  "mullion de tubo con clips": "Clipped tube mullion", "french door y sidelite": "French door and sidelite",
};

export function productName(raw: string, locale: CompanyLocale): string {
  const key = raw.toLowerCase();
  return (locale === "es" ? spanishTypes[key] : englishTypes[key]) ?? raw;
}
