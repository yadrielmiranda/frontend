import type { Notification } from "@/lib/types";

export function isCreditNotification(notification: Notification): boolean {
  return notification.actionUrl?.endsWith("#refund-review") === true ||
    (notification.actionUrl === "/my-balance#account-credit" &&
      notification.dedupeKey?.startsWith("account-credit:") === true);
}

export function localizeCreditNotification(notification: Notification, locale: string): Notification {
  if (locale !== "es" || !isCreditNotification(notification)) return notification;
  if (notification.actionUrl?.endsWith("#refund-review")) {
    const match = /^Refund of (\$[\d,.]+) for Estimate #(.+) requires review\.$/.exec(notification.message);
    if (match) return {
      ...notification,
      message: `El reembolso de ${match[1]} del estimado #${match[2]} requiere revisión.`,
      actionLabel: "Revisar reembolso",
    };
    return notification;
  }

  // The amount and order number are the same in both languages.
  const [summary, description] = notification.message.split("\n", 2);
  if (!summary || !description) return notification;
  return {
    ...notification,
    message: `${summary}\nAcreditamos este importe a tu cuenta por un ajuste de materiales. Puedes usarlo en futuras órdenes.`,
    actionLabel: "Ver historial de crédito",
  };
}
