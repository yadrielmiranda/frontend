"use client";

import Link from "next/link";
import Form from "next/form";
import { ArrowRight, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePortalLanguage } from "@/contexts/PortalLanguageContext";
import type { BalanceFilters, UserBalanceList } from "@/app/api/user-balances.api";
import { referralMoney as money } from "@/lib/referrals";
import { AccountLabel, AdminReport, balanceHref, RefreshBalances, roleLabels, Summary } from "./balance-common";

export function BalanceList({ adminId, data, filters }: {
  adminId: number; data: UserBalanceList; filters: BalanceFilters;
}) {
  const es = usePortalLanguage().locale === "es";
  const roles = roleLabels(es);
  const selected = Boolean(filters.q || filters.role || filters.positive === "true");
  const labels = {
    credit: es ? "Crédito" : "Credit", referrals: es ? "Referidos" : "Referrals",
    earnings: es ? "Ganancias pendientes" : "Unpaid earnings", total: es ? "Saldo total" : "Total balance",
  };
  const columns = ["credit", "referrals", "earnings", "total"] as const;
  const href = (page: number) => balanceHref({ ...filters, page: String(page) });
  return <AdminReport adminId={adminId}>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{es ? "Saldos de usuarios" : "User Balances"}</h1>
        <p className="mt-1 text-sm text-slate-600">
          {selected
            ? (es ? "Los totales incluyen todos los resultados filtrados." : "Totals cover all matching users across all pages.")
            : (es ? "Totales de todas las cuentas del listado." : "Totals for all listed accounts across all pages.")}
          {" "}{es ? "Los importes por referidos incluyen los retiros en proceso." : "Referrals include withdrawals in progress."}
        </p>
      </div>
      <RefreshBalances es={es} />
    </header>
    <Summary amounts={data.totals} es={es} />
    <section className="overflow-hidden rounded-2xl border bg-white shadow-sm">
      <Form key={balanceHref(filters)} action="/settings/user-balances" role="search" prefetch={false}
        className="flex flex-wrap items-end gap-3 border-b p-4 sm:p-5">
        <label className="min-w-0 basis-full space-y-1 text-sm font-medium sm:min-w-56 sm:flex-1">
          <span>{es ? "Buscar usuario" : "Find user"}</span>
          <Input type="search" name="q" defaultValue={filters.q} maxLength={120}
            placeholder={es ? "Nombre, usuario o empresa" : "Name, username or company"} />
        </label>
        <label className="w-full space-y-1 text-sm font-medium sm:w-auto">
          <span>{es ? "Rol" : "Role"}</span>
          <select name="role" defaultValue={filters.role ?? ""} className="block h-9 w-full rounded-md border bg-white px-2 font-normal">
            <option value="">{es ? "Todos los roles" : "All roles"}</option>
            {Object.entries(roles).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
          </select>
        </label>
        <label className="flex h-9 cursor-pointer items-center gap-2 text-sm">
          <input className="size-4 accent-slate-950" type="checkbox" name="positive" value="true" defaultChecked={filters.positive === "true"} />
          {es ? "Solo con saldo positivo" : "Positive balances only"}
        </label>
        <Button type="submit"><Search aria-hidden="true" />{es ? "Buscar" : "Search"}</Button>
        {selected && <Button asChild variant="ghost"><Link href="/settings/user-balances" prefetch={false}>{es ? "Limpiar" : "Clear"}</Link></Button>}
      </Form>
      <div className="border-b bg-slate-50 px-4 py-3 text-sm font-medium text-slate-600 sm:px-5">
        {data.count} {es ? (data.count === 1 ? "usuario" : "usuarios") : (data.count === 1 ? "user" : "users")}
      </div>
      {data.users.length === 0 ? <p role="status" className="p-8 text-center text-sm text-slate-600">
        {es ? "No se encontraron usuarios con estos filtros." : "No users match these filters."}
      </p> : <div className="overflow-x-auto">
        <table className="block w-full text-sm lg:table">
          <thead className="hidden text-xs font-semibold uppercase tracking-wide text-slate-600 lg:table-header-group">
            <tr className="border-b">
              <th scope="col" className="px-5 py-4 text-left">{es ? "Usuario" : "User"}</th>
              <th scope="col" className="p-3 text-left">{es ? "Rol" : "Role"}</th>
              {columns.map(key => <th key={key} scope="col" className="p-3 text-right">{labels[key]}</th>)}
              <th scope="col"><span className="sr-only">{es ? "Historial" : "History"}</span></th>
            </tr>
          </thead>
          <tbody className="block divide-y lg:table-row-group">
            {data.users.map(user => {
              const detail = balanceHref({ ...filters, page: String(data.page) }, user.id);
              return <tr key={user.id} className="block space-y-1 p-4 hover:bg-slate-50 lg:table-row lg:space-y-0 lg:p-0">
                <th scope="row" className="block text-left font-normal lg:table-cell lg:max-w-72 lg:px-5 lg:py-4">
                  <Link href={detail} prefetch={false} className="block text-blue-800 hover:underline"><AccountLabel user={user} es={es} /></Link>
                </th>
                <td className="block pb-2 text-slate-600 lg:table-cell lg:p-3">{roles[user.role]}</td>
                {columns.map(key => <td key={key} className={"flex flex-wrap justify-between gap-x-2 text-right tabular-nums lg:table-cell lg:p-3 " +
                  (key === "total" ? "font-bold text-emerald-800" : "text-slate-800")}>
                  <span className="lg:hidden">{labels[key]}</span><span>{money(user.amounts[key])}</span>
                </td>)}
                <td className="block pt-2 text-right lg:table-cell lg:p-3 lg:pr-5">
                  <Link href={detail} prefetch={false} className="inline-flex items-center gap-1 py-1 font-medium text-blue-700 hover:underline">
                    {es ? "Ver detalle" : "Details"}<span className="sr-only"> {user.username}</span><ArrowRight aria-hidden="true" className="size-4" />
                  </Link>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>}
      {data.pages > 1 && <nav aria-label={es ? "Paginación" : "Pagination"} className="flex flex-wrap items-center justify-center gap-3 border-t p-4 text-sm sm:justify-end">
        {data.page > 1 && <Button asChild variant="outline"><Link prefetch={false} href={href(data.page - 1)}>{es ? "Anterior" : "Previous"}</Link></Button>}
        <span>{es ? "Página" : "Page"} {data.page} {es ? "de" : "of"} {data.pages}</span>
        {data.page < data.pages && <Button asChild variant="outline"><Link prefetch={false} href={href(data.page + 1)}>{es ? "Siguiente" : "Next"}</Link></Button>}
      </nav>}
    </section>
  </AdminReport>;
}
