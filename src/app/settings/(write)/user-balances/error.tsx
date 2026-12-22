"use client";

import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { Button } from "@/components/ui/button";

export default function BalancesError({ reset }: { reset: () => void }) {
  const es = usePortalLanguage().locale === "es";
  return <div role="alert" className="mx-auto max-w-3xl space-y-4 rounded-xl border bg-white p-6">
    <p>{es ? "No se pudieron consultar los saldos." : "Could not load user balances."}</p>
    <Button variant="outline" onClick={reset}>{es ? "Volver a intentar" : "Try again"}</Button>
  </div>;
}
