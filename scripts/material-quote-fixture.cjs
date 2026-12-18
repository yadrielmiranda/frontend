// Synchronous server responses for the existing render-only test harnesses.
// Quote lifecycle tests instead supply an async API and use the real hook.
function useMaterialQuote(request) {
  if (!request) return { quote: null, error: '', refresh() {} };
  const lines = request.lines.map(({ presentationId, quantity, shownUnitPrice }) => ({
    presentationId, quantity, unitPriceCents: Math.round(shownUnitPrice * 100), lineTotalCents: Math.round(shownUnitPrice * 100) * quantity,
  }));
  const subtotalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  const taxAmountCents = Math.round(subtotalCents * Number(request.shownTaxRate) / 100);
  const quote = { lines, subtotalCents, taxAmountCents, totalCents: subtotalCents + taxAmountCents, taxRate: request.shownTaxRate };
  if (request.previousTaxRate) {
    const before = request.lines.reduce((sum, l) => sum + Math.round((l.previousUnitPrice ?? l.shownUnitPrice) * 100) * l.quantity, 0);
    quote.previousTotal = ((before + Math.round(before * Number(request.previousTaxRate) / 100)) / 100).toFixed(2);
  }
  return { quote, error: '', refresh() {} };
}
module.exports = { useMaterialQuote };
