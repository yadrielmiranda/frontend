import type { Notification } from "@/lib/types";

const isCreditOrderReview = (notification: Notification) =>
  /^estimate:[1-9]\d*:order-review:credit:admin$/.test(notification.dedupeKey ?? "");

export function isCreditNotification(notification: Notification): boolean {
  return isCreditOrderReview(notification) ||
    notification.actionUrl?.endsWith("#refund-review") === true ||
    (notification.actionUrl === "/my-balance#account-credit" &&
      notification.dedupeKey?.startsWith("account-credit:") === true);
}

export function localizeCreditNotification(notification: Notification, locale: string): Notification {
  if (locale !== "es" || !isCreditNotification(notification)) return notification;
  if (isCreditOrderReview(notification)) {
    const number = /^Estimate #(.+?) is pending order review\./.exec(notification.message)?.[1];
    if (!number) return notification;
    return {
      ...notification,
      message: `El estimado #${number} está pendiente de revisión para crear la orden. El pago requerido se completó con crédito de la cuenta.`,
      actionLabel: "Revisar orden",
    };
  }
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
