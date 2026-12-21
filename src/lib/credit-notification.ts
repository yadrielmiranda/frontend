import type { Notification } from "@/lib/types";

export function isCreditNotification(notification: Notification): boolean {
  return notification.actionUrl === "/my-balance#account-credit" &&
    notification.dedupeKey?.startsWith("account-credit:") === true;
}

export function localizeCreditNotification(notification: Notification, locale: string): Notification {
  if (locale !== "es" || !isCreditNotification(notification)) return notification;

  // The amount and order number are the same in both languages.
  const [summary, description] = notification.message.split("\n", 2);
  if (!summary || !description) return notification;
  return {
    ...notification,
    message: `${summary}\nAcreditamos este importe a tu cuenta por un ajuste de materiales. Puedes usarlo en futuras órdenes.`,
    actionLabel: "Ver historial de crédito",
  };
}
