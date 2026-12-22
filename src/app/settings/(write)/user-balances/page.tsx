import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { isAdminRole } from "@/lib/rbac";
import { getUserBalances, type BalanceFilters } from "@/app/api/user-balances.api";
import { isApiError } from "@/app/api/_base";
import { BalanceList } from "./balance-list";

export default async function UserBalancesPage({ searchParams }: { searchParams: Promise<BalanceFilters> }) {
  const admin = await getCurrentUser();
  if (!admin || !isAdminRole(admin.role?.name)) notFound();
  const { q, role, positive, page } = await searchParams;
  const filters = { q, role, positive, page };
  if (Object.values(filters).some(Array.isArray)) notFound();
  const data = await getUserBalances(filters).catch(error => {
    if (isApiError(error) && [400, 401, 403, 404].includes(error.status)) notFound();
    throw error;
  });
  return <BalanceList adminId={admin.id} data={data} filters={filters} />;
}
