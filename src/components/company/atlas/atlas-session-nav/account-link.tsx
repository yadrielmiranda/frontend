"use client";

import { useEffect, useState, type ReactNode } from "react";
import { SESSION_CHANGE_STORAGE_KEY, SESSION_RESET_EVENT } from "@/lib/auth-session";
import { registrationLoginDestination } from "@/lib/dealer-registration-request";
import type { CompanyLocale } from "../../company-content";

// null is a confirmed guest; undefined means the session is still indeterminate.
async function browserDestination(): Promise<string | null | undefined> {
  try {
    const response = await fetch("/api/auth/me", {
      credentials: "same-origin", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
    });
    if (response.status === 401) return null;
    if (response.ok) {
      const session = await response.json();
      if (session?.isAuthenticated === true && typeof session.user?.role?.name === "string" && session.user.role.name) {
        return registrationLoginDestination(session.user.role.name);
      }
    }
  } catch {
    // A transport or decoding failure cannot establish that a session ended.
  }
  return undefined;
}

function changeMarker() {
  try { return window.localStorage.getItem(SESSION_CHANGE_STORAGE_KEY); } catch { return null; }
}

export function AtlasAccountLink({ locale, initialDestination, checkInBrowser, children }: {
  locale: CompanyLocale; initialDestination: string | null; checkInBrowser: boolean; children: ReactNode;
}) {
  const initial = checkInBrowser ? undefined : initialDestination;
  const [destination, setDestination] = useState(initial);
  useEffect(() => {
    let live = true;
    let generation = 0;
    let pending = Promise.resolve();
    let confirmedAccount = initial ?? undefined;
    let marker = changeMarker();
    setDestination(initial);
    function check() {
      const requested = ++generation;
      setDestination(undefined);
      // Renewals run sequentially. An older response cannot repopulate the link
      // after another tab has changed accounts or the component has unmounted.
      pending = pending.then(async () => {
        if (!live || requested !== generation) return;
        const next = await browserDestination();
        if (!live || requested !== generation) return;
        if (next !== undefined) confirmedAccount = next ?? undefined;
        setDestination(next === undefined ? confirmedAccount : next);
      });
    }
    function onAccountChange() {
      confirmedAccount = undefined;
      marker = changeMarker();
      check();
    }
    function onStorage(event: StorageEvent) {
      if (event.key === SESSION_CHANGE_STORAGE_KEY && event.newValue) onAccountChange();
    }
    function onRestore(event: PageTransitionEvent) {
      if (!event.persisted) return;
      if (changeMarker() !== marker) onAccountChange();
      else check();
    }
    if (checkInBrowser) check();
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onRestore);
    window.addEventListener(SESSION_RESET_EVENT, onAccountChange);
    return () => {
      live = false;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onRestore);
      window.removeEventListener(SESSION_RESET_EVENT, onAccountChange);
    };
  }, [initial, checkInBrowser]);

  if (destination === null) return <>{children}</>;
  const es = locale === "es";
  const label = destination === undefined ? (es ? "Cuenta" : "Account") : (es ? "Ir a mi cuenta" : "Go to my account");
  return <a className="outline atlas-sign-in" href={destination ?? "/"}>{label}</a>;
}
