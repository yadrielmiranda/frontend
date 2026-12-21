import type { MaterialSale } from "@/app/api/materials.api";

export function materialPublicSaleStatus(sale: MaterialSale) {
  if (sale.status === "CANCELED") return "Canceled";
  if (sale.status === "DELIVERED") return "Delivered";
  if (sale.status === "DRAFT") return "Draft";
  if (sale.status === "CONFIRMED") {
    return sale.paymentStatus === "PAID"
      ? "Ready for pickup" : "Pending payment";
  }
  return "Awaiting confirmation";
}

export function materialDocumentTitle(sale: MaterialSale) {
  return sale.status === "CONFIRMED" || sale.status === "DELIVERED" ? "Invoice" : "Order summary";
}

// Use the same sale-level figures on screen, on the invoice and on each receipt.
// A refund on a payment is distinct from an approved change to the sale price.
export function materialRefundDetails(sale: MaterialSale, locale: "en" | "es" = "en") {
  const refund = sale.refundSummary;
  if (sale.status !== "DELIVERED" || !refund) return null;
  const es = locale === "es";
  const reviewing = refund.reviewPending || sale.paymentStatus === "REVIEW";
  const status = reviewing ? (es ? "Saldo en revisión" : "Balance under review")
    : sale.paymentStatus === "PAID" ? (es ? "Sin saldo pendiente" : "No balance due")
      : (es ? "Saldo pendiente" : "Balance due");
  const rows: { label: string; amount: string }[] = [
    { label: es ? "Total original" : "Original total", amount: sale.total },
    { label: es ? "Reducción aprobada" : "Approved reduction", amount: refund.reductionAmount },
    { label: es ? "Total ajustado" : "Adjusted total", amount: refund.adjustedTotal },
    { label: es ? "Pagos recibidos" : "Payments received", amount: refund.grossPaidAmount },
    { label: es ? "Total reembolsado" : "Total refunded", amount: refund.refundedAmount },
    { label: es ? "Pago neto" : "Net paid", amount: sale.paidAmount },
  ];
  if (reviewing) {
    if (Number(sale.balance) > 0) rows.push({ label: es ? "Saldo anterior en espera" : "Existing balance on hold", amount: sale.balance });
    rows.push({ label: es ? "Importe en revisión" : "Amount under review", amount: refund.pendingAmount });
  } else {
    rows.push({ label: es ? "Saldo" : "Balance", amount: sale.balance });
  }
  return { ...refund, rows, status, reviewing };
}
