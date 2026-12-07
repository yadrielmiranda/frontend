import { notFound } from "next/navigation";
import { getMyEarnings } from "@/app/api/company-profits.api";
import { MyEarnings } from "@/components/company-profits/statement";
import { getCurrentUser } from "@/lib/session";

export default async function MyEarningsPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role.name === "technician") notFound();
  const page = Number((await searchParams).page ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000) notFound();
  return <MyEarnings data={await getMyEarnings(page)} page={page} />;
}
