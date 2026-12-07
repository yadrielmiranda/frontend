import { notFound } from "next/navigation";
import { isApiError } from "@/app/api/_base";
import { getProfitAdmin, getProfitPayoutHistory, getProfitPlanEditor } from "@/app/api/company-profits.api";
import { AdminProfits, BeneficiaryPayments } from "@/components/company-profits/admin-statement";
import { getCurrentUser } from "@/lib/session";

export default async function CompanyProfitsPage({ searchParams }: { searchParams: Promise<{ page?: string; beneficiary?: string; userId?: string }> }) {
  if ((await getCurrentUser())?.role.name !== "admin") notFound();
  const filter = await searchParams;
  const page = Number(filter.page ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) notFound();
  if (filter.beneficiary !== undefined || filter.userId !== undefined) {
    const { beneficiary, userId } = filter;
    const match = (["IMPACT_PLUS", "YADRIEL", "ANTHONY", "DEALER"] as const).find(value => value === beneficiary);
    if (!match || (match === "IMPACT_PLUS") !== (userId === undefined) ||
      (userId !== undefined && (typeof userId !== "string" || !/^[1-9]\d{0,9}$/.test(userId) || Number(userId) > 2147483647))) notFound();
    const data = await getProfitPayoutHistory(match, userId, page);
    return <BeneficiaryPayments data={data} page={page} />;
  }
  const data = await getProfitAdmin(page);
  const editor = data.schemaPending ? null : await getProfitPlanEditor().catch(error => {
    if (error instanceof TypeError || (isApiError(error) && (error.status >= 500 || error.status === 404))) return null;
    throw error;
  });
  return <AdminProfits data={data} editor={editor} page={page} asOf={Date.now()} />;
}
