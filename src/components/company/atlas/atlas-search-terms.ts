const fold = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const words = (text: string): string[] => fold(text).match(/[a-z]+|\d+/g) ?? [];

// These are search equivalents, not mappings between products or approvals.
const equivalents = [
  ["window", "windows", "ventana", "ventanas"],
  ["door", "doors", "puerta", "puertas"],
  ["fixed", "fijo", "fija", "fijos", "fijas"],
  ["sliding", "slider", "sliders", "rolling", "roller", "corrediza", "corredizas", "corredizo", "corredizos",
    "corredera", "correderas", "corredero", "correderos", "deslizante", "deslizantes"],
  ["glass", "vidrio", "vidrios", "cristal", "cristales"],
  ["aluminum", "aluminium", "aluminio"],
  ["french", "francesa", "francesas"], ["pivot", "pivotante", "pivotantes"],
  ["guillotine", "guillotina", "guillotinas"], ["abatible", "abatibles"],
  ["proyectante", "proyectantes"], ["horizontal", "horizontales"],
  ["garage", "garaje"], ["series", "serie"],
];
const canonical = new Map(equivalents.flatMap(group => group.map(word => [word, group[0]] as const)));
const connectors = new Set(["a", "an", "the", "of", "for", "and", "de", "del", "el", "la", "los", "las", "un", "una", "para", "y"]);
const normalizeWord = (word: string) => canonical.get(word) ?? word;

export function queryWords(text: string): string[] {
  const normalized = fold(text)
    .replace(/\be[.\s]+s\b/g, "es")
    .replace(/\b(?:mr|mister)[.\s-]*glass\s+doors\s*(?:&|and)\s*windows\s+manufacturing\b/g, "mrglass manufacturing");
  const tokens = words(normalized);
  // Recognize a named brand even when the visitor reorders the words. Consume
  // one "glass" from the name; a separate material term still filters products.
  function replaceName(parts: string[], name: string) {
    if (parts.every(part => tokens.includes(part))) {
      for (const part of parts) tokens.splice(tokens.indexOf(part), 1);
      tokens.push(name);
    }
  }
  for (const title of ["mister", "mr"]) {
    replaceName([title, "glass"], "mrglass");
    replaceName([title], "mrglass");
  }
  for (const title of ["senor", "sr"]) replaceName([title, "glass"], "mrglass");
  replaceName(["misterglass"], "mrglass");
  replaceName(["eco", "window", "systems"], "ecowindowsystems");
  replaceName(["eco", "windows", "systems"], "ecowindowsystems");
  replaceName(["es", "windows"], "eswindows");
  return tokens.filter(word => !connectors.has(word)).map(normalizeWord);
}

export function productField(labels: string[]): string {
  const tokens = words(labels.join(" ")).filter(word => !connectors.has(word));
  return [...new Set([...tokens, ...tokens.map(normalizeWord)])].join(" ");
}

const brandNames: Record<string, string> = {
  "ECO Window Systems": "eco ecowindowsystems",
  "ECO NOVO": "eco novo econovo",
  "Mr. Glass": "mrglass",
  ESWindows: "eswindows es",
};

export function brandTerms(brand: string): string[] {
  return words(brandNames[brand] ?? brand);
}

export function explicitSeries(entries: { series: string }[], text: string) {
  // A written model such as "ES-P251" takes precedence over a different catalog
  // label with the same tokens ("ES P251"). Bare numbers still span brands.
  const phrase = " " + fold(text).replace(/[^a-z0-9-]+/g, " ").trim() + " ";
  return new Set(entries.map(entry => entry.series).filter(series => /[a-z]/i.test(series) && /\d/.test(series)
    && phrase.includes(" " + fold(series) + " ")));
}
