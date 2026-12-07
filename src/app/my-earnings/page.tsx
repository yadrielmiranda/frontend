import { notFound } from "next/navigation";
import { isApiError } from "@/app/api/_base";
import { getMyEarnings, getMyEarningsAccess } from "@/app/api/company-profits.api";
import { MyEarnings } from "@/components/company-profits/statement";
import { getCurrentUser } from "@/lib/session";

export default async function MyEarningsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  if (!await getCurrentUser()) notFound();
  const page = Number((await searchParams).page ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) notFound();
  try {
    const access = await getMyEarningsAccess();
    if (access.canViewMyEarnings !== true) notFound();
    return <MyEarnings data={await getMyEarnings(page)} page={page} />;
  } catch (error) {
    if (isApiError(error) && [401, 403, 404].includes(error.status)) notFound();
    throw error;
  }
}
