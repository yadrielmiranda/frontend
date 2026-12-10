import "server-only";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { API_URL } from "@/app/api/_base";
import { registrationLoginDestination } from "@/lib/dealer-registration-request";
import type { CompanyLocale } from "../../company-content";
import { AtlasAccountLink } from "./account-link";

export async function AtlasSessionNav({ locale, children }: { locale: CompanyLocale; children: ReactNode }) {
  const jar = await cookies();
  const access = jar.get("access_token")?.value;
  const canRefresh = jar.has("refresh_token");
  let destination: string | null = null;
  let checkInBrowser = !access && canRefresh;

  if (access) {
    try {
      // A server component cannot return refreshed cookies to the browser. Only
      // verify the current access cookie here, leaving renewal to the portal route.
      const response = await fetch(`${API_URL}/api/auth/profile`, {
        headers: { Cookie: `access_token=${encodeURIComponent(access)}` },
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(1500),
      });
      if (response.ok) {
        const profile = await response.json();
        if (typeof profile?.role?.name === "string" && profile.role.name) {
          destination = registrationLoginDestination(profile.role.name);
        } else {
          checkInBrowser = true;
        }
      } else {
        checkInBrowser = response.status !== 401 || canRefresh;
      }
    } catch {
      checkInBrowser = true;
    }
  }

  return <AtlasAccountLink locale={locale} initialDestination={destination} checkInBrowser={checkInBrowser}>
    {children}
  </AtlasAccountLink>;
}
