import { companyDealerRegistrationHref, companyRegistrationHref, type CompanyLocale } from "../company-content";
import { AtlasSessionNav } from "./atlas-session-nav";

export function AtlasAccountLinks({ locale }: { locale: CompanyLocale }) {
  const es = locale === "es";
  return (
    <nav className="atlas-account-nav" aria-label={es ? "Cuenta" : "Account"}>
      <AtlasSessionNav locale={locale}>
        <div className="atlas-account-offers">
          <div className="atlas-homeowner">
            <a className="nav-free" href={companyRegistrationHref(locale, [])} aria-describedby="atlas-homeowner-label">
              {es ? "Crea tu cuenta GRATIS" : "Create Your Free Account"}
            </a>
            <span id="atlas-homeowner-label">{es ? "Para propietarios" : "For homeowners"}</span>
          </div>
          <a className="atlas-dealer-apply" href={companyDealerRegistrationHref(locale, [])}>
            <span>{es ? "¿Eres distribuidor?" : "Are you a dealer?"}</span>{" "}
            <span>{es ? "Solicita una cuenta de distribuidor" : "Apply for a dealer account"}</span>
          </a>
        </div>
        <a className="outline atlas-sign-in" href={`/login?lang=${locale}`}>
          {es ? "Iniciar sesión" : "Sign in"}{" "}
          <svg className="arrow" aria-hidden="true" viewBox="0 0 16 16"><path d="M4 12L12 4m-6 0h6v6" /></svg>
        </a>
      </AtlasSessionNav>
    </nav>
  );
}
