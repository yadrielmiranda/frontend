"use client";

import Image from "next/image";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { CompanyLocale } from "@/components/company/company-content";

const languages = {
  en: { name: "English", flag: "/country-flags/US.svg" },
  es: { name: "Español", flag: "/country-flags/ES.svg" },
};

function Flag({ locale }: { locale: keyof typeof languages }) {
  return (
    <Image src={languages[locale].flag} width={21} height={14} alt="" unoptimized
      className="shrink-0 rounded-[2px] ring-1 ring-current/15" />
  );
}

type LanguageSwitchProps = { locale: CompanyLocale; saving?: boolean } & (
  | { onChange: (locale: CompanyLocale) => void; hrefForLanguage?: never; onFollowLanguage?: never; linkRel?: never }
  | { hrefForLanguage: (locale: CompanyLocale) => string; onChange?: never; onFollowLanguage?: (locale: CompanyLocale) => void; linkRel?: "nofollow" | "alternate" }
);

function switchLabel(locale: CompanyLocale) {
  return locale === "es" ? "Cambiar idioma (español)" : "Change language (English)";
}

export function PortalLanguageSwitch({ locale, saving = false, onChange, hrefForLanguage, onFollowLanguage, linkRel = "nofollow" }: LanguageSwitchProps) {
  const label = switchLabel(locale);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        title={label}
        aria-busy={saving}
        className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-1.5 text-xs font-semibold text-white/90 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white data-[state=open]:bg-white/10 sm:px-2"
      >
        <Flag locale={locale} />
        {locale.toUpperCase()}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" lang={locale} aria-label={locale === "es" ? "Idioma" : "Language"}>
        <DropdownMenuRadioGroup value={locale}>
          {(["en", "es"] as const).map(code => {
            const href = code !== locale ? hrefForLanguage?.(code) : undefined;
            const option = <>
              <Flag locale={code} />
              <span lang={code}>{languages[code].name}</span>
              <span aria-hidden="true" className="ml-auto text-xs text-muted-foreground">{code.toUpperCase()}</span>
            </>;
            return (
              <DropdownMenuRadioItem key={code} value={code} textValue={languages[code].name} disabled={saving}
                asChild={Boolean(href)} className="min-h-11 gap-2.5"
                onSelect={() => { if (!saving && code !== locale) onChange?.(code); }}>
                {href ? <a href={href} hrefLang={code} rel={linkRel} onClick={event => {
                  if (!event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) onFollowLanguage?.(code);
                }}>{option}</a> : option}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Switch between two public translations with ordinary page URLs. */
export function PublicPageLanguageSwitch({ locale, alternateHref }: { locale: CompanyLocale; alternateHref: string }) {
  const alternate = locale === "es" ? "en" : "es";
  return <>
    <PortalLanguageSwitch locale={locale} hrefForLanguage={() => alternateHref} linkRel="alternate" />
    <noscript>
      <details className="relative">
        <summary aria-label={switchLabel(locale)} title={switchLabel(locale)}
          className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-white/90 hover:bg-white/10 [&::-webkit-details-marker]:hidden">
          <Flag locale={locale} />{locale.toUpperCase()}
        </summary>
        <div className="absolute right-0 z-50 mt-1 min-w-32 rounded-md border bg-popover p-1 text-sm text-popover-foreground shadow-md">
          {(["en", "es"] as const).map(code => code === locale
            ? <span key={code} lang={code} aria-current="true" className="flex min-h-11 items-center gap-2.5 px-2 font-semibold">
                <Flag locale={code} />{languages[code].name}
              </span>
            : <a key={code} href={alternateHref} lang={alternate} hrefLang={alternate} rel="alternate"
                className="flex min-h-11 items-center gap-2.5 rounded-sm px-2 hover:bg-accent">
                <Flag locale={code} />{languages[code].name}
              </a>)}
        </div>
      </details>
    </noscript>
  </>;
}
