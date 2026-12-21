import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { MyBalanceClient } from "./my-balance-client";

export default async function MyBalancePage() {
  const user = await getCurrentUser();
  if (!user) notFound();
  return <MyBalanceClient key={user.id} />;
}
