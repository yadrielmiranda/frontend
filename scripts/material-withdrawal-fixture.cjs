// Synchronous stock responses for render-only harnesses. The async lifecycle
// checks use the production hook and control the timing of the API instead.
function projection(inventory, lines) {
  const limits = [];
  for (const product of inventory.products) {
    const selected = lines.filter(line => line.productId === product.id);
    if (!selected.length) continue;
    const units = selected.reduce((total, line) => total + line.quantity * product.presentations.find(p => p.id === line.presentationId).multiplier, 0);
    for (const p of product.presentations) {
      const quantity = selected.find(line => line.presentationId === p.id)?.quantity ?? 0;
      const baseUnits = quantity * p.multiplier;
      const maximum = Math.max(0, Math.min(p.availableQuantity, Math.floor((product.availableBaseQuantity - units + baseUnits) / p.multiplier)));
      limits.push({ productId: product.id, presentationId: p.id, quantity, baseUnits, maximum, onHand: p.quantity,
        availableQuantity: p.availableQuantity, availableBaseQuantity: product.availableBaseQuantity });
    }
  }
  return { storeId: inventory.store.id, limits, valid: limits.every(row => row.quantity <= row.maximum), opened: [] };
}

function mockPreview(actual, inventory) {
  const resolve = (product, entries) => projection(inventory, product.presentations.flatMap(p => {
    const quantity = Number(entries[product.id + ':' + p.id]);
    return quantity > 0 ? [{ productId: product.id, presentationId: p.id, quantity }] : [];
  }));
  return {
    ...actual,
    useWithdrawalPreview(_storeId, lines) {
      const preview = projection(inventory, lines);
      return { preview, limits: preview, error: '', isCurrent: () => preview.valid, refresh() {}, checkScan: resolve };
    },
  };
}
module.exports = { mockPreview, projection };
