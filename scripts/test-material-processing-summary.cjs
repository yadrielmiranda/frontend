/* Isolated rendering of the real summaries with installed React/ReactDOM.
 * API/payment components are stubs: no browser, database, Stripe or network.
 * Run from frontend: node scripts/test-material-processing-summary.cjs */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const root = path.resolve(__dirname, '../src');
const cache = new Map();
const empty = () => null;
const passthrough = ({ children }) => React.createElement('div', null, children);
let portalLocale = 'en';
const stubs = {
  '@/contexts/PortalLanguageContext': { usePortalLanguage: () => ({ locale: portalLocale }) },
  '@/components/estimates/material-revisions/material-revision-access': { MaterialRevisionAccess: empty },
  'next/link': { __esModule: true, default: passthrough },
  '@/components/ui/button': { Button: passthrough },
  '@/components/estimates/estimate-payment-card': { EstimatePaymentCard: empty },
  '@/components/orders/order-installation-panel': { OrderInstallationPanel: empty },
  '@/components/orders/order-extra-charges-panel': { OrderExtraChargesPanel: empty },
  '@/components/orders/order-delivery-panel': { OrderDeliveryPanel: empty },
  '@/components/payments/payment-schedule': { PaymentScheduleView: empty },
  '../../manual-discount-summary': { ManualDiscountSummary: empty },
  '../../dealer-profit-summary': { DealerProfitSummary: empty },
  '@/components/promotions/promotion-price': { OriginalPrice: empty },
  '@/lib/estimate-customer-promotions': { customerCanSeePromotions: () => true },
};
function load(relativeFile) {
  const filename = path.resolve(root, relativeFile);
  if (cache.has(filename)) return cache.get(filename);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(id => {
    if (id === 'react' || id === 'react/jsx-runtime') return require(id);
    if (Object.hasOwn(stubs, id)) return stubs[id];
    const target = id.startsWith('@/') ? path.resolve(root, id.slice(2))
      : id.startsWith('.') ? path.resolve(path.dirname(filename), id) : null;
    if (!target) throw new Error(`Unexpected dependency: ${id}`);
    const resolved = ['.ts', '.tsx'].map(extension => target + extension).find(file => fs.existsSync(file));
    if (!resolved) throw new Error(`Unresolved dependency: ${id}`);
    return load(path.relative(root, resolved));
  }, module, module.exports);
  cache.set(filename, module.exports);
  return module.exports;
}
const { MaterialProfitAdjustments } = load('components/estimates/material-profit-adjustments.tsx');
const { DealerEarningsSummaryCard } = load('components/estimates/dealer-earnings-summary.tsx');
const { OrderDetails } = load('app/orders/[id]/order-details.tsx');
const { ReportFinancialSummary } = load('components/estimates/estimate-details/parts/report-financial-summary.tsx');
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props));
const profits = { expectedProfit: '180.00', realProfit: '200.00', netProfitD: '80.00',
  processingCost: '5.50', processingCostStatus: 'CONFIRMED', netRealProfit: '194.50',
  authenticExpectedProfit: '140.00', authenticRealProfit: '154.50' };
const earnings = { planId: 1, planName: 'Saved plan', basis: 'REAL_PROFIT', percent: '20',
  label: 'Saved plan', status: 'CALCULATED', amount: '40.00' };
function estimate(overrides = {}) {
  const { serviceEarnings = { dealer: null, dealerTotal: null }, ...rest } = overrides;
  return { id: 1, number: 63, name: 'Fixture', user: { id: 3, username: 'dealer', role: { name: 'dealer' } },
    dealerModeSnapshot: 'INTERNAL', rateT: '120.00', priceT: '220.00', customerPriceT: '300.00',
    totalPayable: '220.00', customerTotalPayable: '300.00', taxRate: '0', customerTaxRate: '0',
    reportAmounts: {
      internal: { subtotal: 220, taxRate: 0, taxAmount: 0, total: 220 },
      customer: { subtotal: 300, taxRate: 0, taxAmount: 0, total: 300 },
      internalProjectTotal: 220, customerProjectTotal: 300, ownerProjectTotal: 220,
      company: { factoryRate: 120, materialSaleSubtotal: 300, estimatedCompanyProfit: 180 },
      internalCharges: 1000, customerServiceCharges: 1600, serviceEarnings,
    },
    dealerEarnings: earnings, materialProfits: profits, payments: [], ...rest };
}
function order(overrides = {}) {
  return { id: 24, idEst: 1, units: 1, userId: 3, user: { username: 'dealer', role: { name: 'dealer' } },
    status: { name: 'Ordered' }, estimate: estimate(), createdAt: '2026-10-01T00:00:00.000Z',
    dealerModeSnapshot: 'INTERNAL', rate: '120.00', rateReal: '100.00', saleSubtotal: '300.00',
    serviceEarnings: overrides.estimate?.reportAmounts.serviceEarnings ?? { dealer: null, dealerTotal: null },
    netProfit: '180.00', netProfitReal: '200.00', dealerEarnings: earnings, materialProfits: profits, ...overrides };
}
function orderView(value, canViewFinancials) {
  return render(OrderDetails, { order: value, installation: null, currentUserId: 3, isOwner: true,
    isPrivileged: canViewFinancials, isAdmin: canViewFinancials, canViewFinancials, canEdit: false,
    cardSurchargeFraction: 0, canRecordManualPayment: false });
}
function reportView(value, reportKind) {
  return render(ReportFinancialSummary, { estimate: value, reportKind, showPaymentSchedule: false });
}
const tests = [];
const test = (name, run) => tests.push({ name, run });
test('staff sees the separate confirmed processing cost, net profit and company remainder supplied by the backend', () => {
  const html = render(MaterialProfitAdjustments, { profits, showDealerEarnings: true });
  for (const text of ['Material processing cost', '$5.50', 'Net real material profit', '$194.50',
    'Company real profit after processing costs and dealer earnings', '$154.50']) assert.ok(html.includes(text), text);
});
test('a confirmed zero processing cost remains an explicit zero', () => {
  const html = render(MaterialProfitAdjustments, { profits: { ...profits, processingCost: '0.00', netRealProfit: '200.00' }, showDealerEarnings: false });
  assert.ok(html.includes('$0.00')); assert.ok(html.includes('$200.00')); assert.ok(!html.includes('Pending'));
});
test('unconfirmed processing costs and net profits stay pending instead of displaying zero', () => {
  const html = render(MaterialProfitAdjustments, { profits: { ...profits, processingCost: null,
    processingCostStatus: 'PENDING', netRealProfit: null, authenticRealProfit: null }, showDealerEarnings: true });
  assert.ok(html.includes('Pending processing cost confirmation')); assert.ok(!html.includes('$0.00'));
  assert.ok(!html.includes('$194.50')); assert.ok(!html.includes('$154.50'));
});
test('a missing factory cost leaves net profit pending after the processing cost is confirmed', () => {
  const html = render(MaterialProfitAdjustments, { profits: { ...profits, realProfit: null,
    netRealProfit: null, authenticRealProfit: null }, showDealerEarnings: true });
  assert.ok(html.includes('$5.50')); assert.ok(html.includes('Pending real factory cost')); assert.ok(!html.includes('$0.00'));
});
test('negative net and company profits are not clamped to zero', () => {
  const html = render(MaterialProfitAdjustments, { profits: { ...profits, netRealProfit: '-5.50', authenticRealProfit: '-10.50' }, showDealerEarnings: true });
  assert.ok(html.includes('-$5.50')); assert.ok(html.includes('-$10.50'));
});
test('older summaries without processing fields keep the existing company presentation', () => {
  const { processingCost, processingCostStatus, netRealProfit, ...legacy } = profits;
  const html = render(MaterialProfitAdjustments, { profits: legacy, showDealerEarnings: true });
  assert.ok(html.includes('Company real profit after dealer earnings')); assert.ok(!html.includes('processing'));
});

test('a direct client order shows referral liability and the supplied company remainder', () => {
  const html = orderView(order({ dealerModeSnapshot: null, dealerEarnings: null,
    referralCosts: { amount: '30.00', status: 'CALCULATED' },
    materialProfits: { ...profits, authenticExpectedProfit: '150.00', authenticRealProfit: '164.50' },
  }), true);
  for (const text of ['Referral reward cost', '$30.00', 'Company expected profit after referral rewards', '$150.00', '$164.50']) assert.ok(html.includes(text), text);
});

test('unknown referral liability keeps company profit pending instead of showing zero', () => {
  const html = render(MaterialProfitAdjustments, { profits: { ...profits, authenticExpectedProfit: null, authenticRealProfit: null },
    showDealerEarnings: false, referralCosts: { amount: null, status: 'PENDING_REAL_COST' } });
  assert.ok(html.includes('Pending final reward calculation'));
  assert.ok(html.includes('Pending referral reward'));
  assert.ok(!html.includes('$0.00'));
});

test('approved material refunds and referral rewards reconcile to the supplied company net', () => {
  const value = order({ dealerModeSnapshot: null, dealerEarnings: null, saleSubtotal: '1500.00', rate: '1000.00', netProfit: '500.00',
    referralCosts: { amount: '80.00', status: 'CALCULATED' },
    materialProfits: { ...profits, expectedProfit: '500.00', materialRefundCredit: '100.00', authenticExpectedProfit: '320.00' },
  });
  const html = orderView(value, true);
  for (const text of ['Approved material refund credit', '$100.00', 'Referral reward cost', '$80.00', '$320.00']) assert.ok(html.includes(text), text);
  assert.ok(!html.includes('$420.00'));
  const privateHtml = orderView(value, false);
  assert.ok(!privateHtml.includes('Approved material refund credit'));
  assert.ok(!privateHtml.includes('$320.00'));
});

test('zero refund credit does not clutter the financial summary', () => {
  const html = render(MaterialProfitAdjustments, { profits: { ...profits, materialRefundCredit: '0.00' }, showDealerEarnings: true });
  assert.ok(!html.includes('Approved material refund credit'));
});

test('referral costs remain private on customer reports and orders', () => {
  const referralCosts = { amount: '37.13', status: 'CALCULATED' };
  for (const reportKind of ['dealer', 'client', 'dealer-customer', 'dealer-customer-total']) {
    const html = reportView(estimate({ referralCosts }), reportKind);
    assert.ok(!html.includes('Referral reward cost'));
    assert.ok(!html.includes('$37.13'));
  }
  const html = orderView(order({ referralCosts }), false);
  assert.ok(!html.includes('Referral reward cost'));
  assert.ok(!html.includes('$37.13'));
});
test('the shared dealer card uses only a generic pending message for unconfirmed costs', () => {
  const html = render(DealerEarningsSummaryCard, { earnings: { ...earnings, status: 'PENDING_COST', amount: null } });
  assert.ok(html.includes('Dealer material earnings')); assert.ok(html.includes('Earnings pending confirmation'));
  assert.ok(!/Stripe|processing|factory|card cost/i.test(html)); assert.ok(!html.includes('$0.00'));
});
test('the dealer card continues showing the supplied confirmed earnings without processing details', () => {
  const html = render(DealerEarningsSummaryCard, { earnings });
  assert.ok(html.includes('$40.00')); assert.ok(!/Stripe|processing|Net real/i.test(html));
});
test('an authorized order view distinguishes gross and net real material profits', () => {
  const html = orderView(order(), true);
  for (const text of ['Gross real material profit', '$200.00', 'Material processing cost', '$5.50', 'Net real material profit', '$194.50']) assert.ok(html.includes(text), text);
});
test('the client order uses the selected language and preserves the project name, PO visibility and amounts', () => {
  const record = order({ number: '3207', date: '2026-11-27T15:00:00Z', status: { name: 'Ready to pick up' },
    orderMaterialAmounts: { customer: false, beforePromotion: '300.00', promotionDiscount: '0.00',
      beforeDiscount: '300.00', manualNetDiscount: '0.00', subtotal: '300.00',
      taxPercent: '6.50', taxAmount: '19.50', total: '319.50' },
    estimate: estimate({ name: 'Single Hung - North Wing' }), poNumber: 'FACTORY-PRIVATE', dealerModeSnapshot: null, dealerEarnings: null });
  const english = orderView(record, false);
  portalLocale = 'es';
  try {
    const spanish = orderView(record, false);
    for (const label of ['Orden #3207', 'Lista para recoger', 'Ver cotización', 'Subtotal de materiales', 'Impuesto sobre las ventas', 'No incluida']) {
      assert.ok(spanish.includes(label), label);
    }
    for (const html of [english, spanish]) {
      assert.ok(html.includes('Single Hung - North Wing'));
      for (const amount of ['$300.00', '6.50%', '$19.50', '$319.50']) assert.ok(html.includes(amount), amount);
      assert.ok(!html.includes('FACTORY-PRIVATE'));
    }
    assert.deepEqual(spanish.match(/\$[\d,.]+/g), english.match(/\$[\d,.]+/g));
    assert.match(english, /Ready to pick up/);
    assert.doesNotMatch(spanish, /Ready to pick up|Back to Orders/);
  } finally { portalLocale = 'en'; }
});
test('an order without financial permission never renders processing details, even with a staff-shaped payload', () => {
  const html = orderView(order(), false);
  assert.ok(html.includes('Dealer Profit')); assert.ok(html.includes('$40.00'));
  assert.ok(!/Material processing cost|Gross real|Net real|Company real/i.test(html)); assert.ok(!html.includes('$5.50'));
});
for (const mode of ['EXTERNAL', null]) {
  test(`an authorized ${mode ?? 'DIRECT CLIENT'} order shows costs without inventing dealer earnings`, () => {
    const html = orderView(order({ dealerModeSnapshot: mode, dealerEarnings: null }), true);
    assert.ok(html.includes('Material processing cost')); assert.ok(html.includes('Net real material profit'));
    assert.ok(!html.includes('after dealer earnings')); assert.ok(!html.includes('and dealer earnings')); assert.ok(!html.includes('Dealer material earnings'));
  });
}
test('the administrative estimate report shows processing adjustments', () => {
  const html = reportView(estimate(), 'admin');
  for (const text of ['Gross real material profit', 'Material processing cost', '$5.50', 'Net real material profit', '$194.50']) assert.ok(html.includes(text), text);
});
for (const reportKind of ['dealer', 'client', 'dealer-customer', 'dealer-customer-total']) {
  test(`${reportKind} reports never show staff processing fields even if supplied`, () => {
    const html = reportView(estimate(), reportKind);
    assert.ok(!/Material processing cost|Gross real|Net real|Company real/i.test(html)); assert.ok(!html.includes('$5.50'));
  });
}
for (const mode of ['EXTERNAL', null]) {
  test(`the administrative ${mode ?? 'DIRECT CLIENT'} estimate report shows costs without inventing earnings`, () => {
    const html = reportView(estimate({ dealerModeSnapshot: mode, dealerEarnings: null,
      user: { role: { name: mode ? 'dealer' : 'client' } } }), 'admin');
    assert.ok(html.includes('Material processing cost')); assert.ok(html.includes('Net real material profit'));
    assert.ok(!html.includes('after dealer earnings')); assert.ok(!html.includes('and dealer earnings')); assert.ok(!html.includes('Dealer material earnings'));
  });
}
const serviceLine = { id: 1, origin: 'SYSTEM', source: 'INSTALLATION', sourceKey: 'INSTALLATION', description: 'Installation',
  systemAmount: '1000', customerAmount: '1600', usedInCustomerQuote: true, needsReview: false, sortOrder: 0 };
const serviceCharges = { enabled: true, lines: [serviceLine], systemTotal: '1000', customerTotal: '1600',
  knownSystemMargin: '600', dealerCreatedTotal: '0', customerTotalIncomplete: false, systemTotalIncomplete: false };
const profitSection = (html, label = 'Dealer Profit') => html.match(new RegExp(`<section aria-label="${label}"[^>]*>[\\s\\S]*?</section>`))?.[0] ?? '';
const network = { level: 'SUBDEALER', viewerIsOwner: false, rootMode: 'INTERNAL', payerType: 'CUSTOMER' };
test('internal reports and orders add only the dealer increase to the supplied material earnings plan', () => {
  const value = estimate({ customerChargesSummary: serviceCharges, serviceEarnings: { dealer: 600, dealerTotal: 640 } });
  for (const html of [reportView(value, 'dealer'), orderView(order({ estimate: value }), false)]) {
    const card = profitSection(html);
    for (const expected of ['$640.00', 'Material:', '$40.00', 'Installation &amp; services:', '$600.00', 'before card processing fees']) assert.ok(card.includes(expected), expected);
    assert.ok(!card.includes('$680.00'), 'Does not replace material plan with gross resale margin');
    assert.ok(!card.includes('$1,640.00'), 'Company installation price is not dealer profit');
  }
});
test('a company-funded installation discount does not reduce the dealer increase', () => {
  const value = estimate({ customerChargesSummary: serviceCharges, serviceEarnings: { dealer: 600, dealerTotal: 640 },
    manualDiscountSummary: { payer: 'CUSTOMER', scope: 'INSTALLATION', discount: '100',
    material: { tax: '0', total: '300', netDiscount: '0' }, installation: { discount: '100', total: '900' }, permit: { discount: '0', total: '0' }, city: { discount: '0', total: '0' } } });
  const card = profitSection(reportView(value, 'dealer'));
  assert.ok(card.includes('$640.00')); assert.ok(card.includes('$600.00')); assert.ok(!card.includes('$540.00'));
});
test('pending material keeps the known service increase visible without inventing a total', () => {
  const card = profitSection(reportView(estimate({ customerChargesSummary: serviceCharges,
    serviceEarnings: { dealer: 600, dealerTotal: null },
    dealerEarnings: { ...earnings, status: 'PENDING_REAL_COST', amount: null } }), 'dealer'));
  assert.ok(card.includes('Profit pending confirmation')); assert.ok(card.includes('$600.00'));
  assert.ok(!card.includes('$640.00')); assert.ok(!card.includes('$0.00'));
});
test('missing or incomplete service charges remain pending, while a confirmed empty summary means zero', () => {
  for (const summary of [null, { ...serviceCharges, customerTotalIncomplete: true }, { ...serviceCharges, systemTotalIncomplete: true },
    { ...serviceCharges, lines: [{ ...serviceLine, needsReview: true }] }]) {
    const card = profitSection(reportView(estimate({ customerChargesSummary: summary }), 'dealer'));
    assert.ok(card.includes('Profit pending confirmation')); assert.ok(card.includes('$40.00')); assert.ok(!card.includes('$600.00')); assert.ok(!card.includes('$0.00'));
  }
  const card = profitSection(reportView(estimate({ serviceEarnings: { dealer: 0, dealerTotal: 40 },
    customerChargesSummary: { ...serviceCharges, lines: [], customerTotal: '0', systemTotal: '0' } }), 'dealer'));
  assert.ok(card.includes('$40.00')); assert.ok(card.includes('$0.00')); assert.ok(!card.includes('Pending'));
});
test('network parent keeps its material plan and does not acquire the owning subdealer service increase', () => {
  const value = estimate({ dealerNetwork: network, customerChargesSummary: serviceCharges, serviceEarnings: {} });
  for (const html of [reportView(value, 'dealer'), orderView(order({ estimate: value }), false)]) {
    assert.ok(profitSection(html, 'Dealer material earnings').includes('$40.00'));
    assert.equal(profitSection(html), '');
  }
});
test('admin attributes service increases once, to the owning internal subdealer card', () => {
  const subdealerEarnings = { ...earnings, amount: '17' };
  const value = estimate({ dealerNetwork: network, customerChargesSummary: serviceCharges, subdealerEarnings,
    serviceEarnings: { subdealer: 600, subdealerTotal: 617 } });
  for (const html of [reportView(value, 'admin'), orderView(order({ estimate: value, subdealerEarnings }), true)]) {
    assert.ok(profitSection(html, 'Dealer material earnings').includes('$40.00'));
    const card = profitSection(html, 'Subdealer Profit');
    assert.ok(card.includes('$617.00')); assert.ok(card.includes('$600.00')); assert.equal(profitSection(html), '');
  }
});
test('owning subdealer sees its mapped material plan plus its service increases', () => {
  const value = estimate({ dealerNetwork: { ...network, viewerIsOwner: true }, customerChargesSummary: serviceCharges,
    serviceEarnings: { dealer: 600, dealerTotal: 617 }, dealerEarnings: { ...earnings, amount: '17' } });
  assert.ok(profitSection(reportView(value, 'dealer')).includes('$617.00'));
});
test('external distributor increases are never assigned to the internal upstream material plans', () => {
  const subdealerEarnings = { ...earnings, amount: '17' };
  const value = estimate({ dealerModeSnapshot: 'EXTERNAL', dealerNetwork: { ...network, level: 'DISTRIBUTOR' }, customerChargesSummary: serviceCharges, subdealerEarnings, serviceEarnings: {} });
  for (const html of [reportView(value, 'admin'), orderView(order({ dealerModeSnapshot: 'INTERNAL', estimate: value, subdealerEarnings }), true)]) {
    assert.equal(profitSection(html), ''); assert.equal(profitSection(html, 'Subdealer Profit'), '');
    assert.ok(profitSection(html, 'Subdealer material earnings').includes('$17.00'));
  }
});
test('customer-facing reports never render dealer earnings or service-profit cards', () => {
  for (const kind of ['client', 'dealer-customer', 'dealer-customer-total']) {
    const html = reportView(estimate({ customerChargesSummary: serviceCharges }), kind);
    assert.equal(profitSection(html), ''); assert.equal(profitSection(html, 'Dealer material earnings'), '');
  }
});
let failures = 0;
for (const { name, run } of tests) {
  try { run(); console.log(`PASS ${name}`); }
  catch (error) { failures++; console.error(`FAIL ${name}`, error); }
}
console.log(`${tests.length - failures}/${tests.length} isolated material processing summary tests passed (real React SSR, stubbed external components).`);
if (failures) process.exitCode = 1;
