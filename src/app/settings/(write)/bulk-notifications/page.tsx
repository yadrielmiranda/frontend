import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { isApiError } from "@/app/api/_base";
import { getBulkOverview } from "@/app/api/bulk-notifications.api";
import { BulkNotifications } from "@/components/bulk-notifications/workspace";

export default async function BulkNotificationsPage() {
  if ((await getCurrentUser())?.role.name !== "admin") notFound();
  const data = await getBulkOverview().catch(error => {
    if (isApiError(error) && [401, 403].includes(error.status)) notFound();
    throw error;
  });
  return <BulkNotifications initial={data} />;
}
