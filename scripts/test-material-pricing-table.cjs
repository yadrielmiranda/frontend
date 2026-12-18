// Render the private material summary with synthetic, already-authorized price columns.
// Run from frontend: node scripts/test-material-pricing-table.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const src = path.resolve(__dirname, '../src');
const cache = new Map();
function load(filename) {
  if (cache.has(filename)) return cache.get(filename);
  const exports = {};
  cache.set(filename, exports);
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new Function('require', 'exports', compiled)(id => {
    if (!id.startsWith('@/') && !id.startsWith('.')) return require(id);
    const local = id.startsWith('@/') ? path.resolve(src, id.slice(2)) : path.resolve(path.dirname(filename), id);
    const resolved = ['.ts', '.tsx'].map(ext => local + ext).find(file => fs.existsSync(file));
    assert.ok(resolved, `Missing local import ${id} in ${filename}`);
    return load(resolved);
  }, exports);
  return exports;
}

const { MaterialPricingTable } = load(path.join(src, 'components/estimates/material-pricing-table.tsx'));
const render = (columns, locale = 'en', pending = false, showYourCost = false) =>
  renderToStaticMarkup(React.createElement(MaterialPricingTable, { columns, locale, pending, showYourCost }));
const text = html => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const rows = html => (html.match(/<tr\b[\s\S]*?<\/tr>/g) ?? []).map(row =>
  [...row.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map(match => text(match[1])));
const row = (tableRows, label) => {
  const result = tableRows.find(cells => cells[0] === label);
  assert.ok(result, `Missing row: ${label}`);
  return result.slice(1);
};
const column = (level, name, subtotal, taxRate, taxAmount, total) =>
  ({ level, name, subtotal, taxRate, taxAmount, total, isYourCost: false });
const full = [
  column('DEALER', 'Dealer Sample', '1000.00', '0', '0.00', '1000.00'),
  column('SUBDEALER', 'Subdealer Sample', '1100.00', '0.065', '71.50', '1171.50'),
  column('DISTRIBUTOR', 'Distributor Sample', '1300.00', '0.07', '91.00', '1391.00'),
  column('CUSTOMER', 'Final Customer', '1500.00', '0.07', '105.00', '1605.00'),
];

const admin = render(full);
const adminRows = rows(admin);
assert.doesNotMatch(text(admin), /Your Cost|Company/i);
assert.deepEqual(adminRows[0], [
  'Material pricing', 'Dealer Dealer Sample', 'Subdealer Subdealer Sample',
  'Distributor Distributor Sample', 'Customer Final Customer',
]);
assert.deepEqual(row(adminRows, 'Material subtotal'), ['$1,000.00', '$1,100.00', '$1,300.00', '$1,500.00']);
assert.deepEqual(row(adminRows, 'Sales Tax'), ['$0.00 0.00%', '$71.50 6.50%', '$91.00 7.00%', '$105.00 7.00%']);
assert.deepEqual(row(adminRows, 'Material total'), ['$1,000.00', '$1,171.50', '$1,391.00', '$1,605.00']);

for (let viewer = 0; viewer < 3; viewer++) {
  const authorized = full.slice(viewer).map((col, index) => ({ ...col, isYourCost: index === 0 }));
  const result = render(authorized);
  assert.deepEqual(rows(result)[0].slice(1), adminRows[0].slice(viewer + 1));
  const participantHeaders = rows(render(authorized, 'en', false, true))[0].slice(1);
  assert.deepEqual(participantHeaders, ['Your Cost', ...adminRows[0].slice(viewer + 2)]);
  for (const ancestor of full.slice(0, viewer)) assert.ok(!text(result).includes(ancestor.name));
}

const historical = { ...full[0], taxRate: null, taxAmount: null, total: null };
const oldRows = rows(render([historical]));
assert.deepEqual(row(oldRows, 'Material subtotal'), ['$1,000.00']);
assert.doesNotMatch(row(oldRows, 'Sales Tax')[0], /\$0\.00|0\.00%/);
assert.match(row(oldRows, 'Material total')[0], /Not recorded/i);

const esRows = rows(render([{ ...full[2], isYourCost: true }, full[3]], 'es'));
assert.deepEqual(esRows[0], ['Precios de materiales', 'Distribuidor final Distributor Sample', 'Cliente Final Customer']);
const esOwner = rows(render([{ ...full[2], isYourCost: true }, full[3]], 'es', false, true));
assert.deepEqual(esOwner[0], ['Precios de materiales', 'Tu costo', 'Cliente Final Customer']);
assert.deepEqual(row(esRows, 'Subtotal de materiales'), ['$1,300.00', '$1,500.00']);
assert.equal(row(esRows, 'Impuesto sobre las ventas').length, 2);
assert.deepEqual(row(esRows, 'Total de materiales'), ['$1,391.00', '$1,605.00']);

const refreshing = text(render(full, 'en', true));
assert.doesNotMatch(refreshing, /\$[\d,]+\.\d\d/);
assert.ok(refreshing.includes('Distributor Sample'));

const discountRows = rows(render([{ ...full[0], beforePromotion: '1300.00', promotionDiscount: '200.00',
  beforeDiscount: '1100.00', discount: '100.00' }, full[1]]));
assert.deepEqual(row(discountRows, 'Promotion discount'), ['−$200.00', '—']);
assert.deepEqual(row(discountRows, 'Additional discount'), ['−$100.00', '—']);
assert.deepEqual(row(discountRows, 'Material subtotal'), ['$1,000.00', '$1,100.00']);

const { ReportFinancialSummary } = load(path.join(src, 'components/estimates/estimate-details/parts/report-financial-summary.tsx'));
const estimate = {
  user: { role: { name: 'dealer' } }, dealerModeSnapshot: 'EXTERNAL', dealerNetwork: { level: 'DISTRIBUTOR', canAssist: true },
  priceT: '1300.00', totalPayable: '1391.00', taxRate: '0.07', taxAmount: '91.00',
  customerPriceT: '1500.00', customerTaxRate: '0.07', customerTaxAmount: '105.00', customerTotalPayable: '1605.00',
  reportAmounts: {
    internal: { subtotal: 1300, taxRate: 0.07, taxAmount: 91, total: 1391 },
    customer: { subtotal: 1500, taxRate: 0.07, taxAmount: 105, total: 1605 },
    internalProjectTotal: 1391, ownerProjectTotal: 1391, customerProjectTotal: 1605,
    profit: { material: 200, services: 0, total: 200 },
  },
  materialPricing: full,
};
const report = props => renderToStaticMarkup(React.createElement(ReportFinancialSummary, { estimate, ...props }));
const projectedTable = /<table\s+aria-label="Material pricing"/;
assert.match(report({ reportKind: 'admin', isAdmin: true }), projectedTable);
assert.match(report({ reportKind: 'dealer', isDealer: true }), projectedTable);
for (const kind of ['client', 'dealer-customer', 'dealer-customer-total']) {
  const customerView = report({ reportKind: kind, isAdmin: true, isDealer: true });
  assert.doesNotMatch(customerView, projectedTable);
  assert.doesNotMatch(customerView, /Subdealer Sample|Dealer Sample/);
}
const legacyView = report({ reportKind: 'dealer', isDealer: true, estimate: { ...estimate, materialPricing: undefined } });
assert.doesNotMatch(legacyView, projectedTable);
assert.match(text(legacyView), /Your Cost/i);

// Dealer Report for an estimate owned by a distributor with an external subdealer payer.
const pricing = [
  column('DEALER', 'Dealer Sample', '12472.93', '0', '0', '12472.93'),
  column('SUBDEALER', 'Subdealer Sample', '12472.93', '0', '0', '12472.93'),
  column('DISTRIBUTOR', 'Raul Sample', '13470.75', '0.07', '942.95', '14413.70'),
  column('CUSTOMER', 'Customer Sample', '14038.53', '0.07', '982.70', '15021.23'),
];
const distributorEstimate = {
  ...estimate,
  priceT: '13470.75', totalPayable: '14413.70', taxAmount: '942.95',
  reportAmounts: {
    internal: { subtotal: 13470.75, taxRate: 0.07, taxAmount: 942.95, total: 14413.70 },
    customer: { subtotal: 14038.53, taxRate: 0.07, taxAmount: 982.70, total: 15021.23 },
    internalProjectTotal: 14413.70, ownerProjectTotal: 14413.70, customerProjectTotal: 15021.23,
    profit: { material: 567.78, services: 0, total: 567.78 },
  },
  customerPriceT: '14038.53', customerTaxAmount: '982.70', customerTotalPayable: '15021.23',
  dealerNetwork: { level: 'DISTRIBUTOR', canAssist: true, viewerIsOwner: true, materialProfit: '567.78' },
  materialPricing: [{ ...pricing[2], isYourCost: true }, pricing[3]],
};
const pendingProfit = { status: 'PENDING_REAL_COST', amount: null };
const adminEstimate = {
  ...distributorEstimate, materialPricing: pricing, dealerEarnings: pendingProfit,
  networkProfitBreakdown: {
    members: [], company: { materialExpected: pendingProfit, installation: { status: 'CALCULATED', amount: '0.00' }, expectedTotal: pendingProfit },
  },
  paymentSchedule: { total: '12472.93', rows: [
    { sequence: 1, title: 'Place order', description: '', amount: '6236.47' },
    { sequence: 2, title: 'Release materials', description: '', amount: '6236.46' },
  ] },
};
const dealerReport = { reportKind: 'dealer', isDealer: true, estimate: distributorEstimate };
const ownerView = report({ ...dealerReport, showYourCost: true });
const ownerRows = rows(ownerView);
assert.deepEqual(ownerRows[0], ['Material pricing', 'Your Cost', 'Customer Customer Sample']);
assert.deepEqual(rows(report(dealerReport))[0], ['Material pricing', 'Distributor Raul Sample', 'Customer Customer Sample']);
assert.deepEqual(row(ownerRows, 'Material subtotal'), ['$13,470.75', '$14,038.53']);
assert.deepEqual(row(ownerRows, 'Sales Tax'), ['$942.95 7.00%', '$982.70 7.00%']);
assert.deepEqual(row(ownerRows, 'Material total'), ['$14,413.70', '$15,021.23']);
assert.match(text(ownerView), /\$567\.78/);
assert.doesNotMatch(text(ownerView), /Dealer Sample|Company|Payment Schedule|Pending real|\$6,236\.4[67]/i);
const fullView = report({ reportKind: 'admin', isAdmin: true, estimate: adminEstimate });
assert.deepEqual(rows(fullView)[0], ['Material pricing', 'Dealer Dealer Sample', 'Subdealer Subdealer Sample', 'Distributor Raul Sample', 'Customer Customer Sample']);
// Printing should use the same private table and total, with no legacy print-only duplicate.
for (const view of [fullView, ownerView, report(dealerReport)]) {
  assert.equal(rows(view).filter(cells => cells[0] === 'Material pricing').length, 1);
  assert.doesNotMatch(view, /print:hidden[^>]*><div[^>]*><table aria-label="Material pricing"/);
}
assert.match(text(fullView), /Project cost · Raul Sample \$14,413\.70/);
assert.doesNotMatch(text(fullView), /Your Project Cost/);
assert.equal((text(ownerView).match(/Your Project Cost/g) ?? []).length, 1);
assert.match(text(fullView), /Company \(estimated\)/);
assert.match(text(fullView), /Payment Schedule/);
assert.match(text(fullView), /\$6,236\.47/);

const { EstimateFinancialSummary } = load(path.join(src, 'components/estimates/estimate-financial-summary.tsx'));
const editor = props => renderToStaticMarkup(React.createElement(EstimateFinancialSummary, {
  ownerRole: 'dealer', dealerMode: 'EXTERNAL', ownerIsTaxExempt: false, dealerNetwork: estimate.dealerNetwork, materialPricing: full,
  pieceSummary: { totalUnits: 1, groups: [{ name: 'Window', qty: 1 }] },
  amounts: {
    proposed: false, internalProjectTotal: 1391, customerProjectTotal: 1605,
    deliveryTotal: 0, installationTotal: 0, installationBase: 0, permitFee: 0, cityFee: null, extras: [],
    retainedDeposit: 0, systemServices: 0, customerServices: 0, serviceDiscount: 0,
    internal: { subtotal: 1300, taxAmount: 91, taxRate: 0.07, total: 1391,
      beforePromotion: 1300, discount: 0, manualNetDiscount: 0, afterDiscount: 1300 },
    customer: { subtotal: 1500, taxAmount: 105, taxRate: 0.07, total: 1605,
      beforePromotion: 1500, discount: 0, manualNetDiscount: 0, afterDiscount: 1500 },
    profit: { material: 200, services: 0, total: 200 }, serviceEarnings: {},
  },
  ...props,
}));
assert.match(editor({ isAdmin: true }), projectedTable);
const scopedEditor = editor({ isDealer: true, materialPricing: full.slice(1).map((col, i) => ({ ...col, isYourCost: i === 0 })) });
assert.deepEqual(rows(scopedEditor)[0], ['Material pricing', 'Your Cost', ...adminRows[0].slice(3)]);
const ownerEditor = editor({ isDealer: true, dealerNetwork: distributorEstimate.dealerNetwork,
  materialPricing: distributorEstimate.materialPricing });
assert.deepEqual(rows(ownerEditor)[0], ownerRows[0]);
const oldEditor = editor({ isDealer: true, materialPricing: undefined });
assert.doesNotMatch(oldEditor, projectedTable);
assert.match(text(oldEditor), /Your Cost/i);

console.log('PASS material pricing columns, viewer labels, bilingual rows, tax, discounts, pending data, estimate edit and private report visibility');
