import type { CompanyLocale } from "@/components/company/company-content";
import type { MaterialProfitProvisionalReason } from "@/lib/dealer-earnings";

export function MaterialProfitProvisionalLabel({ locale, reason }: {
  locale: CompanyLocale;
  reason?: MaterialProfitProvisionalReason;
}) {
  if (!reason) return null;
  const es = locale === "es";
  const label = reason === "MATERIAL_BALANCE"
    ? es ? "Provisional: saldo de materiales pendiente" : "Provisional: material balance outstanding"
    : reason === "PROCESSING_COST"
      ? es ? "Provisional: comisión de procesamiento pendiente" : "Provisional: processing fee pending"
      : es ? "Provisional: cobro de materiales en revisión" : "Provisional: material payment under review";
  return <span className="block text-xs font-medium text-amber-800">{label}</span>;
}
