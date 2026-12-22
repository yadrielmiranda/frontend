"use client";

import { useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Banknote, RefreshCw, Wallet } from "lucide-react";
import type { BalanceAmounts, BalanceFilters, BalanceRole, BalanceUser } from "@/app/api/user-balances.api";
import { useAuth } from "@/contexts/AuthContext";
import { isAdminRole } from "@/lib/rbac";
import { referralMoney as money, referralRoleLabel } from "@/lib/referrals";
import { Button } from "@/components/ui/button";

const base = "/settings/user-balances";

export function balanceHref(filters: BalanceFilters, id?: number, history = 1) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.role) params.set("role", filters.role);
  if (filters.positive === "true") params.set("positive", "true");
  if (filters.page && filters.page !== "1") params.set("page", filters.page);
  if (history > 1) params.set("history", String(history));
  return base + (id ? "/" + id : "") + (params.size ? "?" + params : "");
}

export const roleLabels = (es: boolean): Record<BalanceRole, string> => es ? {
  CLIENT: "Cliente", DEALER_EXTERNAL: "Dealer externo", DEALER_INTERNAL: "Dealer interno",
  SUBDEALER_EXTERNAL: "Subdealer externo", SUBDEALER_INTERNAL: "Subdealer interno", DISTRIBUTOR: "Distribuidor",
  ADMIN: "Administrador", OPERATOR: "Operador",
} : { ...referralRoleLabel, ADMIN: "Administrator", OPERATOR: "Operator" };

export function AccountLabel({ user, es }: { user: BalanceUser; es: boolean }) {
  return <div className="min-w-0 text-sm [overflow-wrap:anywhere]">
    <span className="font-semibold">{user.firstName} {user.lastName}</span>
    {!user.isActive && <span className="ml-2 text-xs font-medium text-amber-800">{es ? "Inactivo" : "Inactive"}</span>}
    <p className="text-xs text-slate-600">@{user.username}{user.companyName && " · " + user.companyName}</p>
  </div>;
}

export function AdminReport({ adminId, children }: { adminId: number; children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  if (!isAuthenticated || user?.id !== adminId || !isAdminRole(user.role?.name)) return null;
  return <div className="mx-auto max-w-7xl space-y-5 py-2">{children}</div>;
}

export function RefreshBalances({ es }: { es: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <Button type="button" variant="outline" disabled={pending} onClick={() => start(() => router.refresh())}>
    <RefreshCw aria-hidden="true" className={pending ? "animate-spin" : ""} />
    {es ? "Actualizar" : "Refresh"}
  </Button>;
}

export function Summary({ amounts, es }: { amounts: BalanceAmounts; es: boolean }) {
  return <dl className="grid gap-3 tabular-nums [overflow-wrap:anywhere] md:grid-cols-3">
    <div className="rounded-2xl bg-slate-950 p-5 text-white shadow-sm">
      <dt className="text-sm text-slate-200">{es ? "Saldo total" : "Total balance"}</dt>
      <dd className="my-2 text-3xl font-semibold tracking-tight">{money(amounts.total)}</dd>
      <dd className="text-sm text-slate-300">{es ? "Crédito disponible y pagos pendientes" : "Available credit and amounts payable"}</dd>
    </div>
    <div className="rounded-2xl border bg-white p-5 shadow-sm">
      <dt className="flex items-center gap-2 text-sm text-slate-700"><Wallet aria-hidden="true" className="size-4" />
        {es ? "Crédito disponible" : "Available credit"}</dt>
      <dd className="my-2 text-2xl font-semibold text-emerald-800">{money(amounts.credit)}</dd>
      <dd className="text-sm text-slate-600">{es ? "Para compras futuras" : "For future purchases"}</dd>
    </div>
    <div className="rounded-2xl border bg-white p-5 shadow-sm">
      <dt className="flex items-center gap-2 text-sm text-slate-700"><Banknote aria-hidden="true" className="size-4" />
        {es ? "Pendiente de pagar" : "Amount payable"}</dt>
      <dd className="my-2 text-2xl font-semibold">{money(amounts.payable)}</dd>
      <dd className="space-y-1 text-sm text-slate-600">
        <div className="flex flex-wrap justify-between gap-x-2"><span>{es ? "Referidos" : "Referrals"}</span><span>{money(amounts.referrals)}</span></div>
        <div className="flex flex-wrap justify-between gap-x-2"><span>{es ? "Ganancias" : "Earnings"}</span><span>{money(amounts.earnings)}</span></div>
      </dd>
    </div>
  </dl>;
}
