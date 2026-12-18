type OrderPoSummary = {
  poNumber?: string | null;
};

export function hasFactoryPo(order: OrderPoSummary) {
  return Boolean(order.poNumber?.trim());
}
