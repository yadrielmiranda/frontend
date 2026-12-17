import { paidPrincipal } from "./payment-accounting";
import { estimateStatusLabel } from "./estimate-status";
import type { CompanyLocale } from "@/components/company/company-content";
import type {
  EstimatePayment,
  InstallationAppointmentStatus,
  InstallationAppointmentType,
  InstallationJob,
  InstallationJobStatus,
  InstallationPermitStatus,
  InstallationQuoteStatus,
  PaymentType,
} from "@/lib/types";

export const titleCase = (value: string) =>
  value
    .toLowerCase()
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

export const INSTALLATION_JOB_STATUSES: InstallationJobStatus[] = [
  "REQUESTED",
  "DEPOSIT_PAYMENT_PENDING",
  "MEASUREMENT_SCHEDULING",
  "MEASUREMENT_SCHEDULED",
  "MEASUREMENT_PENDING",
  "QUOTE_DRAFT",
  "ADMIN_APPROVAL_PENDING",
  "CUSTOMER_APPROVAL_PENDING",
  "APPROVED",
  "PERMIT_PAYMENT_PENDING",
  "PERMIT_PROCESSING",
  "MATERIAL_PAYMENT_PENDING",
  "MATERIAL_PAID",
  "INSTALLATION_PAYMENT_PENDING",
  "INSTALLATION_PAID",
  "SCHEDULING",
  "SCHEDULED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELED",
];

export function installationStageLabelFromStatus(
  status: InstallationJobStatus,
  approvalReason?: InstallationJob["quotes"][number]["approvalReason"],
  locale: CompanyLocale = "en",
  context?: { estimateStatus?: string; paymentSchedule?: InstallationJob["paymentSchedule"] },
): string {
  if (context?.estimateStatus === "Canceled") return estimateStatusLabel("Estimate canceled", locale);
  if (status !== "CANCELED" && context?.estimateStatus === "Pending order review") return estimateStatusLabel("Pending order review", locale);
  if (context?.paymentSchedule) {
    if (["MATERIAL_PAYMENT_PENDING", "PERMIT_PAYMENT_PENDING", "PERMIT_PROCESSING"].includes(status)) return estimateStatusLabel("Awaiting first order installment", locale);
    if (status === "INSTALLATION_PAYMENT_PENDING") return estimateStatusLabel("Awaiting required installments", locale);
    if (status === "COMPLETED" && Number(context.paymentSchedule.balance) > 0) return estimateStatusLabel("Installed · Balance due", locale);
  }
  const labels: Record<InstallationJobStatus, string> = {
    REQUESTED: "Installation requested",
    DEPOSIT_PAYMENT_PENDING: "Awaiting installation deposit",
    MEASUREMENT_SCHEDULING: "Awaiting remeasurement schedule",
    MEASUREMENT_SCHEDULED: "Remeasurement scheduled",
    MEASUREMENT_PENDING: "Awaiting remeasurement",
    QUOTE_DRAFT:
      approvalReason === "PERMIT_REVISION"
        ? "Permit revision in progress"
        : approvalReason === "DEALER_MEASUREMENTS"
          ? "Installation quote under review"
        : "Remeasurement quote in progress",
    ADMIN_APPROVAL_PENDING: "Awaiting internal approval",
    CUSTOMER_APPROVAL_PENDING:
      approvalReason === "PERMIT_REVISION"
        ? "Awaiting permit revision approval"
        : approvalReason === "FIELD_CHANGE"
          ? "Awaiting extra-work approval"
          : "Awaiting customer approval",
    APPROVED: "Approved",
    PERMIT_PAYMENT_PENDING: "Awaiting permit payment",
    PERMIT_PROCESSING: "Permit processing",
    MATERIAL_PAYMENT_PENDING: "Awaiting order payment",
    MATERIAL_PAID: "Order placed",
    INSTALLATION_PAYMENT_PENDING: "Awaiting required payment",
    INSTALLATION_PAID: "Ready to schedule installation",
    SCHEDULING: "Scheduling",
    SCHEDULED: "Installation scheduled",
    IN_PROGRESS: "Installation in progress",
    COMPLETED: "Installed",
    CANCELED: "Installation canceled",
  };
  return estimateStatusLabel(labels[status], locale);
}

const appointmentStatusesEs: Record<InstallationAppointmentStatus, string> = {
  PROPOSED: "Propuesta",
  ACCEPTED: "Aceptada",
  RESCHEDULE_REQUESTED: "Cambio de fecha solicitado",
  SUPERSEDED: "Sustituida",
  CANCELED: "Cancelada",
  COMPLETED: "Completada",
};

const permitStatusesEs: Record<InstallationPermitStatus, string> = {
  PAYMENT_PENDING: "Pago pendiente",
  PAID: "Pagado",
  SUBMITTED: "Presentado",
  CHANGES_REQUIRED: "Requiere cambios",
  APPROVED: "Aprobado",
  REJECTED: "Rechazado",
};

const quoteStatusesEs: Record<InstallationQuoteStatus, string> = {
  DRAFT: "Borrador",
  PENDING_ADMIN_APPROVAL: "Pendiente de aprobación interna",
  PENDING_CUSTOMER_APPROVAL: "Pendiente de aprobación del cliente",
  APPROVED: "Aprobada",
  REJECTED: "Rechazada",
  SUPERSEDED: "Sustituida",
};

export function isInstallationCanceled(job: Pick<InstallationJob, "status" | "canceledAt">): boolean {
  return job.status === "CANCELED" || job.canceledAt != null;
}

export function schedulableAppointmentType(job: InstallationJob, estimateStatus?: string): InstallationAppointmentType | null {
  if (isInstallationCanceled(job) || estimateStatus === "Canceled" || job.estimate.status?.name === "Canceled") return null;
  switch (job.status) {
    case "MEASUREMENT_SCHEDULING":
    case "MEASUREMENT_SCHEDULED":
      return "REMEASUREMENT";
    case "INSTALLATION_PAID":
    case "SCHEDULING":
    case "SCHEDULED":
      return "INSTALLATION";
    default:
      return null;
  }
}

export function installationAppointmentTypeLabel(type: InstallationAppointmentType, locale: CompanyLocale) {
  if (locale === "en") return titleCase(type);
  return type === "REMEASUREMENT" ? "Nueva medición" : "Instalación";
}

export function installationAppointmentStatusLabel(status: InstallationAppointmentStatus, locale: CompanyLocale) {
  return locale === "es" ? appointmentStatusesEs[status] : titleCase(status);
}

export function installationPermitStatusLabel(status: InstallationPermitStatus, locale: CompanyLocale) {
  return locale === "es" ? permitStatusesEs[status] : titleCase(status);
}

export function installationQuoteStatusLabel(status: InstallationQuoteStatus, locale: CompanyLocale) {
  return locale === "es" ? quoteStatusesEs[status] : titleCase(status);
}

export function installationStageLabel(job: InstallationJob, locale: CompanyLocale = "en"): string {
  return installationStageLabelFromStatus(
    isInstallationCanceled(job) ? "CANCELED" : job.status,
    job.quotes[0]?.approvalReason,
    locale,
    { estimateStatus: job.estimate.status?.name, paymentSchedule: job.paymentSchedule },
  );
}

export function paymentTypeLabel(type: PaymentType): string {
  if (type === "INSTALLMENT") return "Project installment";
  if (type === "INSTALLATION_DEPOSIT") {
    return "Installation deposit (non-refundable)";
  }
  if (type === "PERMIT") return "Permit";
  if (type === "MATERIAL") return "Material + City Fee";
  if (type === "INSTALLATION") return "Installation";
  if (type === "DELIVERY") return "Delivery";
  return "Extra charge";
}

export function paidInstallationCredit(job: InstallationJob): number {
  return job.payments
    .filter(
      (payment) =>
        (payment.type === "INSTALLATION_DEPOSIT" ||
          payment.type === "INSTALLATION") &&
        (payment.status === "PAID" || payment.netPaidBaseAmount != null),
    )
    .reduce((sum, payment) => sum + paidPrincipal(payment) + Number(payment.refundCreditAmount ?? 0), 0);
}

export function paidBaseFor(job: InstallationJob, type: PaymentType): number {
  return job.payments
    .filter((payment) => payment.type === type && (payment.status === "PAID" || payment.netPaidBaseAmount != null))
    .reduce((sum, payment) => sum + paidPrincipal(payment) + Number(payment.refundCreditAmount ?? 0), 0);
}

// El importe retenido excluye los recargos y las reducciones aprobadas tras un reembolso.
export function netInstallationDeposit(job: Pick<InstallationJob, "payments">): number {
  const net = job.payments
    .filter(payment => payment.type === "INSTALLATION_DEPOSIT")
    .reduce((sum, payment) => sum + paidPrincipal(payment), 0);
  return Number.isFinite(net) ? Math.max(0, net) : 0;
}

export function hasStartedInstallationPayment(payments: EstimatePayment[]): boolean {
  return payments.some((payment) =>
    payment.status === "PAID" || payment.status === "REFUNDED" ||
    Boolean(payment.paidAt) || Boolean(payment.stripeSessionId));
}

export function canEditInstallationBeforePayment(
  job: InstallationJob | null | undefined,
  estimatePayments: EstimatePayment[] = [],
): boolean {
  if (!job || job.status === "CANCELED") return true;
  if (hasStartedInstallationPayment([...estimatePayments, ...job.payments])) return false;
  if (job.status === "DEPOSIT_PAYMENT_PENDING") return true;
  const quote = job.quotes[0];
  return Boolean(job.dealerMeasurementsAcceptedAt &&
    (job.status === "MATERIAL_PAYMENT_PENDING" || job.status === "PERMIT_PAYMENT_PENDING") &&
    quote?.status === "APPROVED" && quote.approvalReason === "DEALER_MEASUREMENTS" &&
    !quote.submittedAt);
}
