"use client";

import Link from "next/link";
import { ArrowRight, Banknote, Gift, RefreshCw, Wallet, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { MyBalance } from "@/app/api/my-balance.api";
import { AccountCredit } from "@/components/payments/account-credit";
import { Button } from "@/components/ui/button";
import { useMyBalance } from "@/contexts/MyBalanceContext";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import { referralMoney as dollars } from "@/lib/referrals";

function BalanceRow({ icon: Icon, label, amount, children, href, action }: {
  icon: LucideIcon; label: string; amount: string; children: ReactNode; href: string; action: string;
}) {
  return <section className="flex items-start gap-3 px-4 py-5 sm:px-6">
    <span className="hidden rounded-xl bg-slate-100 p-2 text-slate-600 sm:block"><Icon aria-hidden="true" className="size-5" /></span>
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="font-semibold">{label}</h2>
        <strong className="text-lg font-semibold tabular-nums text-emerald-800">{dollars(amount)}</strong>
      </div>
      <div className="mt-1 space-y-2 text-sm text-slate-600">{children}</div>
      <Link href={href} prefetch={false} className="mt-2 inline-flex items-center gap-1 py-1 text-sm font-medium text-blue-700 hover:underline">
        {action}<ArrowRight aria-hidden="true" className="size-4 shrink-0" />
      </Link>
    </div>
  </section>;
}

function Breakdown({ balance }: { balance: Extract<MyBalance, { visible: true }> }) {
  const es = usePortalLanguage().locale === "es";
  const { credit, referrals, earnings } = balance;
  const showCredit = credit && (credit.hasHistory || Number(credit.available) > 0 || Number(credit.reserved) > 0);
  const adjustments = [
    { amount: credit?.reserved, label: es ? "Crédito reservado para un pago o reembolso" : "Credit reserved for a payment or refund" },
    { amount: referrals?.pending, label: es ? "Recompensas pendientes de pago de materiales o revisión" : "Rewards awaiting material payment or review" },
    { amount: referrals?.adjustmentDebt, label: es ? "Ajuste que se descontará de futuras recompensas" : "Adjustment to be deducted from future rewards" },
    { amount: earnings?.carryforward, label: es ? "Importe que se descontará de futuras ganancias" : "Amount to be deducted from future earnings" },
  ].filter((item): item is { label: string; amount: string } => Number(item.amount) > 0);

  return <>
    <div className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      <div className="bg-slate-950 p-5 text-white sm:p-7">
        <p className="text-sm font-medium text-slate-300">{es ? "Saldo total" : "Total balance"}</p>
        <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-4xl">{dollars(balance.total)}</p>
        {Number(referrals?.reserved) > 0 && <p className="mt-2 text-sm text-slate-300">
          {es ? "El total incluye los retiros en proceso." : "Your total includes withdrawals in progress."}
        </p>}
      </div>
      <div className="divide-y [overflow-wrap:anywhere]">
        {showCredit && <BalanceRow icon={Wallet} label={es ? "Crédito de la cuenta" : "Account credit"} amount={credit.available}
          href="#account-credit" action={es ? "Ver historial de crédito" : "View credit history"}>
          <p>{es ? "Crédito disponible para pagos elegibles de otros estimados." : "Available credit for eligible payments on other estimates."}</p>
        </BalanceRow>}
        {referrals && <BalanceRow icon={Gift} label={es ? "Recompensas por referidos" : "Referral rewards"} amount={referrals.available}
          href="/referrals" action={es ? "Ver historial y retiros" : "View rewards and withdrawals"}>
          <p>{es ? "Disponible para retirar según el mínimo de tu cuenta." : "Available to withdraw, subject to your account minimum."}</p>
          {Number(referrals.reserved) > 0 && <p className="flex flex-wrap justify-between gap-x-4 rounded-lg bg-amber-50 px-3 py-2 font-medium text-amber-900">
            <span>{es ? "Retiros en proceso" : "Withdrawals in progress"}</span>
            <strong className="tabular-nums">{dollars(referrals.reserved)}</strong>
          </p>}
        </BalanceRow>}
        {earnings && <BalanceRow icon={Banknote} label={es ? "Ganancias por cobrar" : "Earnings to receive"} amount={earnings.payable}
          href="/my-earnings" action={es ? "Ver ganancias y pagos" : "View earnings and payments"}>
          <p>{es ? "Ganancias reconocidas después de gastos y pagos registrados." : "Recognized earnings after recorded expenses and payments."}</p>
        </BalanceRow>}
      </div>
    </div>

    {adjustments.length > 0 && <section className="space-y-3 rounded-2xl border bg-slate-50 p-4 text-sm text-slate-700 sm:p-6">
      <h2 className="font-semibold">{es ? "Importes fuera del saldo total" : "Amounts excluded from the total"}</h2>
      <dl className="space-y-2">
        {adjustments.map(item => <div key={item.label} className="flex flex-wrap justify-between gap-x-4">
          <dt>{item.label}</dt><dd className="font-semibold tabular-nums">{dollars(item.amount)}</dd>
        </div>)}
      </dl>
    </section>}

    {showCredit && <AccountCredit credit={credit} />}
  </>;
}

export function MyBalanceClient() {
  const { locale } = usePortalLanguage();
  const es = locale === "es";
  const { balance, loading, error, refresh } = useMyBalance();
  return <div lang={locale} className="mx-auto max-w-3xl space-y-5 py-2">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-bold tracking-tight">{es ? "Mi saldo" : "My Balance"}</h1>
      <Button variant="outline" type="button" disabled={loading} onClick={() => refresh()}>
        <RefreshCw aria-hidden="true" className={loading ? "animate-spin" : ""} />
        {es ? "Actualizar" : "Refresh"}
      </Button>
    </header>
    {error ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
      {es ? "No se pudo consultar tu saldo. Actualiza para volver a intentarlo." : "Could not load your balance. Refresh to try again."}
    </p> : !balance && loading ? <p role="status">{es ? "Cargando saldo…" : "Loading balance…"}</p>
      : balance?.visible ? <Breakdown balance={balance} />
      : <p>{es ? "El saldo no está disponible para esta cuenta." : "Balance is unavailable for this account."}</p>}
  </div>;
}
