import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { isAdminRole } from "@/lib/rbac";
import { getUserBalance, type BalanceFilters } from "@/app/api/user-balances.api";
import { isApiError } from "@/app/api/_base";
import { BalanceDetail } from "../balance-detail";

export default async function UserBalancePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<BalanceFilters & { history?: string }>;
}) {
  const admin = await getCurrentUser();
  if (!admin || !isAdminRole(admin.role?.name)) notFound();
  const { id } = await params;
  if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) notFound();
  const { q, role, positive, page, history = "1" } = await searchParams;
  if ([q, role, positive, page, history].some(Array.isArray)) notFound();
  const data = await getUserBalance(Number(id), history).catch(error => {
    if (isApiError(error) && [400, 401, 403, 404].includes(error.status)) notFound();
    throw error;
  });
  return <BalanceDetail adminId={admin.id} data={data} filters={{ q, role, positive, page }} />;
}
