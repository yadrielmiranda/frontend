// Exercises the real pricing controls and financial summaries with simulated APIs.
// Run: node scripts/test-dealer-customer-charges.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '../src');
const jsx = (type, props) => ({ type, props });
const ui = new Proxy({}, { get: (_, name) => name });
const money = value => `$${Number(value).toFixed(2)}`;
const rounding = value => Math.round((value + Number.EPSILON) * 100) / 100;
const baseMocks = {
  'react/jsx-runtime': { jsx, jsxs: jsx },
  'lucide-react': ui,
  '@/lib/formatters': { formatMoney: money, roundMoney: rounding },
  '@/lib/utils': { cn: (...values) => values.filter(Boolean).join(' ') },
  '@/lib/rbac': { canSetCustomerOnEstimate: role => ['admin', 'operator', 'dealer'].includes(role), isDealerRole: role => role === 'dealer' },
  '@/lib/installation-service-totals': { additionalServiceTotals: () => [] },
  '@/lib/estimate-customer-promotions': { customerCanSeePromotions: () => true },
  '@/components/promotions/promotion-price': { OriginalPrice: 'OriginalPrice' },
  '@/components/payments/payment-schedule': { PaymentScheduleView: 'PaymentScheduleView' },
  './manual-discount-summary': { ManualDiscountSummary: 'ManualDiscountSummary' },
  '../../manual-discount-summary': { ManualDiscountSummary: 'ManualDiscountSummary' },
  './dealer-profit-summary': { DealerProfitSummary: 'DealerProfitSummary' },
  '../../dealer-profit-summary': { DealerProfitSummary: 'DealerProfitSummary' },
  './dealer-earnings-summary': { DealerEarningsSummaryCard: 'DealerEarningsSummaryCard' },
  './network-profit-breakdown-card': { NetworkProfitBreakdownCard: 'NetworkProfitBreakdownCard' },
  '../../network-profit-breakdown-card': { NetworkProfitBreakdownCard: 'NetworkProfitBreakdownCard' },
  '../../dealer-earnings-summary': { DealerEarningsSummaryCard: 'DealerEarningsSummaryCard' },
  '../../material-profit-adjustments': { MaterialProfitAdjustments: 'MaterialProfitAdjustments' },
  './pieces-breakdown-bar': { PiecesBreakdownBar: 'PiecesBreakdownBar' },
};
function load(relative, mocks = {}, extraExports = '') {
  const filename = path.resolve(root, relative);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exported = {};
  new Function('require', 'exports', source + extraExports)(name => {
    if (name.startsWith('@/components/ui/')) return ui;
    assert.ok(name in mocks || name in baseMocks, `Unexpected dependency: ${name}`);
    return mocks[name] ?? baseMocks[name];
  }, exported);
  return exported;
}
const all = (node, match) => !node || typeof node !== 'object' ? [] : Array.isArray(node)
  ? node.flatMap(child => all(child, match))
  : [...(match(node) ? [node] : []), ...all(node.props?.children, match)];
const text = node => node == null || typeof node === 'boolean' ? '' : typeof node !== 'object'
  ? String(node) : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
const expand = node => node == null || typeof node !== 'object' ? node : Array.isArray(node)
  ? node.map(expand) : typeof node.type === 'function' ? expand(node.type(node.props))
    : { ...node, props: { ...node.props, children: expand(node.props?.children) } };

const line = { id: null, origin: 'SYSTEM', source: 'INSTALLATION', sourceKey: 'INSTALLATION',
  sourceRefId: null, description: 'Installation', systemAmount: '1000.00', customerAmount: '1000.00',
  pricingMode: null, pricingValue: null, usedInCustomerQuote: true, needsReview: false, sortOrder: 10 };
const customLine = { ...line, id: 2, origin: 'DEALER', source: 'CUSTOM', sourceKey: null,
  description: 'Remove shutters', systemAmount: null, customerAmount: '150', pricingMode: 'FINAL', pricingValue: '150' };
const summary = { enabled: true, lines: [{ ...line, pricingMode: 'AMOUNT', pricingValue: '200', customerAmount: '1200' }, customLine],
  systemTotal: '1000', customerTotal: '1350', knownSystemMargin: '200', dealerCreatedTotal: '150',
  customerTotalIncomplete: false, systemTotalIncomplete: false };

const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
function fixture(kind, overrides = {}, apiOverrides = {}) {
  const state = [], refs = [], effects = [], memos = [], requests = [], changes = [], notices = [];
  let index = 0, refIndex = 0, effectIndex = 0, memoIndex = 0, pendingEffects = [], dirty;
  const hooks = {
    useState(initial) {
      const slot = index++;
      if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial;
      return [state[slot], next => { const value = typeof next === 'function' ? next(state[slot]) : next;
        if (!Object.is(value, state[slot])) { state[slot] = value; dirty = true; } }];
    },
    useRef(value) { return refs[refIndex++] ??= { current: value }; },
    useMemo(fn, deps) { const slot = memoIndex++, previous = memos[slot];
      if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) memos[slot] = { deps, value: fn() };
      return memos[slot].value;
    },
    useCallback(fn, deps) { return hooks.useMemo(() => fn, deps); },
    useEffect(fn, deps) { const slot = effectIndex++, previous = effects[slot];
      if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
        previous?.cleanup?.(); effects[slot] = { deps };
        pendingEffects.push(() => { effects[slot].cleanup = fn(); });
      }
    },
  };
  const api = Object.fromEntries(['previewSystemCustomerCharge', 'saveSystemCustomerCharge', 'createDealerCustomerCharge',
    'updateDealerCustomerCharge', 'deleteEstimateCustomerCharge', 'getEstimateCustomerCharges'].map(name => [name, async (...args) => {
      requests.push([name, ...args]); return apiOverrides[name] ? apiOverrides[name](...args) : summary;
    }]));
  const components = load('components/estimates/dealer-customer-charges-card.tsx', {
    react: hooks, '@/app/api/estimates.api': api,
    sonner: { toast: { success() {}, error(message) { notices.push(message); } } },
  }, '\nexports.SystemChargeRow = SystemChargeRow;');
  let props = kind === 'SystemChargeRow'
    ? { estimateId: 7, line, editable: true, busy: false, internalDealer: true,
      runMutation: async operation => { changes.push(await operation()); return true; }, ...overrides }
    : { estimateId: 7, initialSummary: summary, dealerMode: 'INTERNAL', editable: true, refreshKey: 'test', onSummaryChange: next => changes.push(next), ...overrides };
  const render = () => {
    let tree, count = 0;
    do { assert.ok(count++ < 12, 'Effects settle'); index = refIndex = effectIndex = memoIndex = 0;
      pendingEffects = []; dirty = false; tree = components[kind](props); pendingEffects.forEach(effect => effect());
    } while (dirty);
    return tree;
  };
  const find = match => { const result = all(render(), match)[0]; assert.ok(result, 'Expected control exists'); return result; };
  const control = id => find(node => node.props?.id === id);
  const input = (id, value) => control(id).props.onChange({ target: { value } });
  const button = label => find(node => node.type === 'Button' && text(node).trim() === label);
  return { render, find, control, input, button, requests, changes, notices,
    update(next) { props = { ...props, ...next }; render(); },
    async ready() { render(); await flush(); render(); },
  };
}

// Synthetic server responses. Keep the editor independent of the pricing implementation.
const clientAmounts = {
  proposed: false, internalProjectTotal: 1000, retainedDeposit: 0, deliveryTotal: 0,
  installationBase: 0, installationTotal: 0, permitFee: 0, cityFee: null, extras: [],
  internal: { subtotal: 1000, taxRate: 0, taxAmount: 0, total: 1000, beforePromotion: 1000,
    discount: 0, afterDiscount: 1000, manualNetDiscount: 0 },
};
const materialsOnly = {
  ...clientAmounts, customerProjectTotal: 1200,
  customer: { subtotal: 1200, taxRate: 0, taxAmount: 0, total: 1200, beforePromotion: 1200,
    discount: 0, afterDiscount: 1200, manualNetDiscount: 0 },
  systemServices: 0, customerServices: 0, serviceDiscount: 0,
  profit: { material: 200, services: 0, total: 200 },
};
const customOnly = {
  ...materialsOnly, customerServices: 150, customerProjectTotal: 1350,
  profit: { material: 200, services: 150, total: 350 }, serviceEarnings: { dealer: 150 },
};
const installed = {
  ...materialsOnly, installationBase: 1000, installationTotal: 1000,
  internalProjectTotal: 2000, customerProjectTotal: 2550, systemServices: 1000, customerServices: 1350,
  profit: { material: 200, services: 350, total: 550 }, serviceEarnings: { dealer: 350 },
};
const customerDiscounted = {
  ...installed, serviceDiscount: 100, installationTotal: 900, customerServices: 1250,
  customerProjectTotal: 2450, profit: { material: 200, services: 250, total: 450 },
};
const ownerDiscounted = {
  ...installed, serviceDiscount: 100, installationTotal: 900, systemServices: 900,
  internalProjectTotal: 1900, profit: { material: 200, services: 450, total: 650 }, serviceEarnings: {},
};
const financialProps = { ownerRole: 'dealer', dealerMode: 'INTERNAL', ownerIsTaxExempt: false, amounts: installed,
  materialSummary: { totalUnits: 1, pieceBreakdown: {} },
  installationJob: { id: 9, status: 'DEPOSIT_PAYMENT_PENDING', depositAmountSnapshot: 100, revisions: [], payments: [],
    estimate: { priceT: 1000, taxRate: 0, taxAmount: 0, totalPayable: 1000,
      customerPriceT: 1200, customerTaxRate: 0, customerTaxAmount: 0, customerTotalPayable: 1200 },
    quotes: [{ id: 1, status: 'APPROVED', total: '1000' }] }, customerChargesSummary: summary };
const discount = { payer: 'CUSTOMER', scope: 'INSTALLATION', discount: '100',
  material: { total: '1200', tax: '0', netDiscount: '0' },
  installation: { total: '900', discount: '100' }, permit: { total: '0', discount: '0' }, city: { total: '0', discount: '0' } };
baseMocks['@/lib/customer-charge-additions'] = load('lib/customer-charge-additions.ts', {
  './formatters': { roundMoney: rounding },
});
baseMocks['@/lib/estimate-financial-language'] = load('lib/estimate-financial-language.ts');
baseMocks['@/components/estimates/material-pricing-table'] = load('components/estimates/material-pricing-table.tsx');
baseMocks['@/lib/payment-accounting'] = load('lib/payment-accounting.ts', { './formatters': baseMocks['@/lib/formatters'] });
baseMocks['@/lib/installation-flow'] = load('lib/installation-flow.ts', {
  './payment-accounting': baseMocks['@/lib/payment-accounting'], './estimate-status': load('lib/estimate-status.ts'),
});
baseMocks['@/lib/estimate-fulfillment-policy'] = load('lib/estimate-fulfillment-policy.ts');
baseMocks['./estimate-fulfillment-copy'] = load('components/estimates/estimate-fulfillment-copy.ts');
baseMocks['./estimate-fulfillment-summary'] = load('components/estimates/estimate-fulfillment-summary.tsx');
baseMocks['../../estimate-fulfillment-summary'] = baseMocks['./estimate-fulfillment-summary'];
const Financial = load('components/estimates/estimate-financial-summary.tsx').EstimateFinancialSummary;
const Report = load('components/estimates/estimate-details/parts/report-financial-summary.tsx').ReportFinancialSummary;
const paymentMocks = {
  react: {}, 'next/navigation': {}, sonner: {},
  '@/lib/first-payment-expiry': load('lib/first-payment-expiry.ts', { react: {} }),
  '@/lib/payment-plan-language': load('lib/payment-plan-language.ts'),
  '@/lib/estimate-payment-language': load('lib/estimate-payment-language.ts'),
  '@/contexts/PortalLanguageContext': { usePortalLanguage: () => ({ locale: 'en' }) },
  '@/components/payments/payment-history': {}, '@/components/payments/installment-selection': {},
  '@/components/payments/custom-payment-amount': {}, '@/app/api/payments.api': {},
  '@/app/api/_base': {}, './client-delivery-review': {},
  '@/components/payments/manual-payment-dialog': {}, '@/components/estimates/estimate-payment-link-actions': {},
  '@/components/payments/card-fee-breakdown': {}, '@/components/payments/use-payment-quote': {},
  '@/lib/custom-payment': load('lib/custom-payment.ts'),
};
const resolvePayment = load('components/estimates/estimate-payment-card.tsx', paymentMocks).resolveEstimatePaymentAction;
const reportEstimate = { ...financialProps.installationJob.estimate, user: { role: { name: 'dealer' } },
  dealerModeSnapshot: 'INTERNAL', customerChargesSummary: summary,
  reportAmounts: { ...installed, ownerProjectTotal: 2000, internalCharges: 1000, customerServiceCharges: 1350,
    company: { factoryRate: 750, materialSaleSubtotal: 1200, estimatedCompanyProfit: 450 } },
  installationSummary: { status: 'DEPOSIT_PAYMENT_PENDING', quoteStatus: 'APPROVED', installationAmount: '1000',
    installationTotal: '1000', additionalServices: [], permitIncluded: false } };
const tests = [];
const test = (name, run) => tests.push({ name, run });

test('reviewed refunds skip only installation deliveries without a current charge and installation', () => {
  const payment = { id: 53, sequence: 1, type: 'DELIVERY', deliveryId: 44, status: 'REFUNDED', baseAmount: 125,
    originalBaseAmount: 125, netPaidBaseAmount: 0, refundedAmount: 125, refundCreditAmount: 35, hasReviewedBalance: true };
  const delivery = { id: 44, sequence: 1, type: 'INSTALLATION_OVERRIDE', status: 'PAYMENT_DUE' };
  const active = { status: 'SCHEDULED' };
  const resolve = (item, job, other = []) => resolvePayment({ estimateStatus: 'Ordered', materialAmount: 0,
    order: { deliveries: [item], estimate: { installationJob: job } }, installationJob: null, materialPayments: [payment, ...other] });
  assert.equal(resolve(delivery, active).type, 'DELIVERY');
  assert.equal('amount' in resolve(delivery, active), false);
  assert.equal(resolvePayment({ estimateStatus: 'Ordered', order: { deliveries: [delivery], estimate: { installationJob: active } },
    materialPayments: [{ ...payment, hasReviewedBalance: false }] }), null);
  assert.equal(resolve({ ...delivery, status: 'CANCELED' }, active), null);
  assert.equal(resolve({ ...delivery, canceledAt: '2027-02-02' }, active), null);
  for (const job of [null, { status: 'CANCELED' }, { ...active, canceledAt: '2027-02-02' }]) {
    assert.equal(resolve(delivery, job), null);
    assert.equal(resolve(delivery, job, [{ ...payment, type: 'EXTRA' }]).type, 'EXTRA');
    for (const type of ['STANDARD', 'PRE_DELIVERY', 'REDELIVERY']) assert.equal(resolve({ ...delivery, type }, job).type, 'DELIVERY');
  }
});

test('standard delivery is a separate charge in project totals without creating dealer profit', () => {
  const props = { ...financialProps, installationJob: null, manualDiscount: null, customerChargesSummary: null,
    amounts: { ...materialsOnly, deliveryTotal: 100, customerProjectTotal: 1300, internalProjectTotal: 1100 },
    fulfillment: { choice: 'DELIVERY', deliveryTotal: '100' } };
  const tree = expand(Financial(props));
  const baseline = expand(Financial({ ...props, amounts: materialsOnly, fulfillment: null }));
  assert.match(text(tree), /Standard delivery\s*\$100\.00\s*Delivery will be charged separately when the order is ready for delivery\./);
  assert.match(text(tree), /Customer Project Total Including Delivery\$1300\.00Your Project Cost Including Delivery\$1100\.00/);
  const totals = value => all(value, node => node.type === 'div' && /^(Customer Project Total|Your Project Cost)/.test(text(node)))
    .map(node => text(node)).filter(value => /^([^$]+)\$[\d.]+$/.test(value));
  const amounts = totals(tree), oldAmounts = totals(baseline);
  assert.equal(amounts.length, 2);
  for (let i = 0; i < amounts.length; i++) assert.equal(Number(amounts[i].split('$')[1]) - Number(oldAmounts[i].split('$')[1]), 100);
  const pickup = expand(Financial({ ...props, amounts: materialsOnly, fulfillment: { choice: 'PICKUP', deliveryTotal: null } }));
  assert.deepEqual(totals(pickup), oldAmounts);
  assert.match(text(pickup), /Warehouse pickup\s*No delivery charge/);
});

test('the editor retains accepted delivery after a partial payment but respects cancellation, installation and conversion', () => {
  const { fulfillmentForSummary } = baseMocks['@/lib/estimate-fulfillment-policy'];
  const estimate = { fulfillmentSummary: { choice: 'DELIVERY', deliveryTotal: '100.25' } };
  const props = { ...financialProps, installationJob: null, customerChargesSummary: null };
  const delivered = { ...materialsOnly, deliveryTotal: 100.25, customerProjectTotal: 1300.25, internalProjectTotal: 1100.25 };
  const render = (live, amounts = materialsOnly) => text(expand(Financial({ ...props, amounts, fulfillment: fulfillmentForSummary(estimate, live) })));
  for (const live of [undefined, { eligible: false, choice: null }, { eligible: true, choice: 'DELIVERY', pricing: { total: '100.25' } }]) {
    assert.match(render(live, delivered), /Customer Project Total Including Delivery\$1300\.25Your Project Cost Including Delivery\$1100\.25/);
  }
  assert.doesNotMatch(render({ eligible: true, choice: null }), /Including Delivery|Standard delivery/);
  assert.match(render({ eligible: true, choice: 'PICKUP' }), /Warehouse pickup.*Customer Project Total\$1200\.00/);
  assert.equal(fulfillmentForSummary({ ...estimate, order: { id: 1 } }), null);
  assert.doesNotMatch(text(expand(Financial({ ...financialProps, fulfillment: estimate.fulfillmentSummary }))), /Standard delivery|Including Delivery/);
});

test('detail, preview and live public totals include the accepted price once without disclosing costs', () => {
  const delivered = { ...materialsOnly, internalProjectTotal: 1100.25, customerProjectTotal: 1300.25, ownerProjectTotal: 1100.25 };
  const estimate = { ...reportEstimate, installationSummary: null, customerChargesSummary: null,
    reportAmounts: delivered,
    fulfillmentSummary: { choice: 'DELIVERY', deliveryTotal: '100.25' } };
  const render = (reportKind, override = {}, locale = 'en') => text(expand(Report({
    estimate: { ...estimate, ...override }, reportKind, locale, isDealer: reportKind === 'dealer' })));
  const scheduleCount = reportKind => all(expand(Report({ reportKind, estimate: { ...estimate,
    paymentSchedule: { total: '1200' } } })), node => node.type === 'PaymentScheduleView').length;
  assert.equal(scheduleCount('dealer-customer'), 1);
  assert.equal(scheduleCount('dealer-customer-total'), 0);
  assert.match(render('dealer'), /Customer Project Total Including Delivery\$1300\.25Your Project Cost Including Delivery\$1100\.25/);
  assert.match(render('dealer', { materialPricing: [{ level: 'DEALER', name: 'Acme', total: '850' }],
    reportAmounts: { ...delivered, ownerProjectTotal: 950.25 } }),
    /Project Cost Including Delivery · Acme\$950\.25/);
  assert.match(render('client', { user: { role: { name: 'client' } } }), /Project Total Including Delivery\$1100\.25/);
  for (const dealerModeSnapshot of ['INTERNAL', 'EXTERNAL']) {
    const detailed = render('dealer-customer', { dealerModeSnapshot }, 'es');
    assert.match(detailed, /Entrega estándar\$100\.25La entrega se cobrará por separado.*Total del proyecto con entrega\$1300\.25/);
    assert.doesNotMatch(detailed, /\$1100\.25|Tu costo/);
    for (const total of [render('dealer-customer-total', { dealerModeSnapshot }),
      render('dealer-customer-total', { dealerModeSnapshot, publicProjectTotal: 1300.25, reportAmounts: undefined,
        fulfillmentSummary: { choice: 'DELIVERY', deliveryTotal: null } })]) {
      assert.match(total, /Delivery will be charged separately.*Project Total Including Delivery\$1300\.25/);
      assert.doesNotMatch(total, /\$100\.25|\$1100\.25|\$1200\.00|Standard delivery/);
    }
  }
  assert.match(render('dealer-customer', { reportAmounts: materialsOnly, fulfillmentSummary: { choice: 'PICKUP' } }), /No delivery charge.*Project Total\$1200\.00/);
  assert.match(render('dealer-customer', { ...reportEstimate, fulfillmentSummary: { choice: 'INSTALLATION' } }),
    /Delivery included with installation.*Project Total\$2550\.00/);
  assert.doesNotMatch(render('dealer', { order: { id: 1 }, reportAmounts: { ...materialsOnly, ownerProjectTotal: 1000 } }), /Standard delivery|Including Delivery/);
  // No locally calculated prices even if old raw fields are inconsistent.
  assert.match(render('dealer-customer', { customerTotalPayable: 56, reportAmounts: {
    customer: materialsOnly.customer, customerProjectTotal: 1300.25,
  } }), /Project Total Including Delivery\$1300\.25/);
});

test('payment status labels separate the plan total, paid amount and remaining balance in both languages', () => {
  const { PaymentScheduleView } = load('components/payments/payment-schedule.tsx', paymentMocks);
  const schedule = { total: '1000', paid: '100', balance: '900', rows: [] };
  const render = locale => text(expand(PaymentScheduleView({ schedule, locale, separateDelivery: true })));
  assert.match(text(expand(PaymentScheduleView({ schedule }))), /Project total\s*\$1000\.00Paid\s*\$100\.00Balance\s*\$900\.00/);
  assert.match(render('en'), /Payment Plan Total\s*\$1000\.00Paid\s*\$100\.00Remaining Balance\s*\$900\.00/);
  assert.match(render('es'), /Total del plan de pagos\s*\$1000\.00Pagado\s*\$100\.00Saldo pendiente\s*\$900\.00/);
  schedule.rows.push({ sequence: 1, amount: '1000.00', title: 'Order', description: '', milestone: 'ORDER', status: 'DUE',
    paidAndCredited: '100.00', balance: '900.00' });
  assert.match(render('en'), /\$1000\.00\$100\.00\$900\.00/);
});

test('internal dealer only offers percentage/amount and always includes calculated charges', async () => {
  const f = fixture('SystemChargeRow');
  assert.deepEqual(all(f.render(), node => node.type === 'SelectItem').map(node => node.props.value), ['PERCENTAGE', 'AMOUNT']);
  assert.equal(all(f.render(), node => node.type === 'Switch').length, 0);
  assert.equal(f.control('customer-charge-INSTALLATION').props.value, '0');
  assert.match(text(f.render()), /Customer price\$1000\.00/);
  await f.button('Save').props.onClick();
  assert.deepEqual(f.requests[0], ['saveSystemCustomerCharge', 7, { source: 'INSTALLATION', sourceRefId: null,
    pricingMode: 'AMOUNT', value: 0, usedInCustomerQuote: true }]);
});
const waitForPreview = () => new Promise(resolve => setTimeout(resolve, 350));
test('both markup modes display the server preview and save the same input', async () => {
  for (const [mode, value] of [['PERCENTAGE', '20'], ['AMOUNT', '200']]) {
    const f = fixture('SystemChargeRow', {}, {
      previewSystemCustomerCharge: async () => ({ customerAmount: '1200.01' }),
    });
    f.find(node => node.type === 'Select').props.onValueChange(mode);
    f.input('customer-charge-INSTALLATION', value);
    assert.match(text(f.render()), /Customer pricePending/);
    await waitForPreview();
    assert.match(text(f.render()), /Customer price\$1200\.01/);
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0][0], 'previewSystemCustomerCharge');
    assert.equal(f.changes.length, 0);
    await f.button('Save').props.onClick();
    assert.equal(f.requests[0][2].value, Number(value));
    assert.equal(f.requests[0][2].pricingMode, mode);
    assert.deepEqual(f.requests[1], ['saveSystemCustomerCharge', 7, f.requests[0][2]]);
  }
});
test('previews debounce, ignore stale results, and revert to the saved price without writing', async () => {
  const earlier = deferred();
  const f = fixture('SystemChargeRow', { internalDealer: false }, {
    previewSystemCustomerCharge: (_, data) => data.value === 200 ? earlier.promise : { customerAmount: '0.00' },
  });
  f.find(node => node.type === 'Select').props.onValueChange('FINAL');
  f.input('customer-charge-INSTALLATION', '2');
  f.input('customer-charge-INSTALLATION', '200');
  f.render(); await waitForPreview();
  assert.equal(f.requests.length, 1);
  f.input('customer-charge-INSTALLATION', '0');
  f.render(); await waitForPreview();
  assert.equal(f.requests.length, 2);
  earlier.resolve({ customerAmount: '200.00' }); await flush();
  assert.match(text(f.render()), /Customer price\$0\.00/);
  assert.match(text(f.render()), /below your cost/);
  f.find(node => node.type === 'Select').props.onValueChange('SAME');
  assert.match(text(f.render()), /Customer price\$1000\.00/);
  assert.equal(f.changes.length, 0);
});
test('internal pending prices and negative additions cannot be saved', () => {
  const pending = fixture('SystemChargeRow', { line: { ...line, systemAmount: null, customerAmount: null } });
  assert.equal(pending.button('Save').props.disabled, true);
  assert.match(text(pending.render()), /Customer pricePending/);
  const negative = fixture('SystemChargeRow'); negative.input('customer-charge-INSTALLATION', '-20');
  assert.equal(negative.button('Save').props.disabled, true);
});
test('external dealer retains all four pricing modes and can omit a calculated charge', async () => {
  const f = fixture('SystemChargeRow', { internalDealer: false });
  assert.deepEqual(all(f.render(), node => node.type === 'SelectItem').map(node => node.props.value), ['SAME', 'PERCENTAGE', 'AMOUNT', 'FINAL']);
  await f.find(node => node.type === 'Switch').props.onCheckedChange(false);
  assert.equal(f.requests[0][2].usedInCustomerQuote, false);
  assert.match(text(f.render()), /Not used/);
});
test('internal dealer creates a custom charge payable to the company', async () => {
  const f = fixture('DealerCustomerChargesCard');
  await f.ready();
  assert.match(text(f.render()), /total the customer pays us/);
  assert.doesNotMatch(text(f.render()), /never change what you owe us/);
  f.input('new-customer-charge-description', '  Remove shutters  ');
  f.input('new-customer-charge-amount', '150.50');
  await f.button('Add charge').props.onClick();
  assert.deepEqual(f.requests.find(request => request[0] === 'createDealerCustomerCharge'), ['createDealerCustomerCharge', 7, { description: 'Remove shutters', amount: 150.5 }]);
  assert.equal(f.changes[0], summary);
  assert.equal(f.control('new-customer-charge-amount').props.value, '');
});
test('read-only pricing exposes no controls while preserving displayed prices', () => {
  const f = fixture('SystemChargeRow', { editable: false });
  assert.equal(all(f.render(), node => node.type === 'Button' || node.type === 'Select' || node.type === 'Switch').length, 0);
  assert.match(text(f.render()), /Customer price\$1000\.00/);
  const card = fixture('DealerCustomerChargesCard', { editable: false });
  assert.equal(all(card.render(), node => node.props?.id === 'new-customer-charge-amount').length, 0);
});
test('internal estimate total includes markup and custom charges once, after base discounts', () => {
  const plain = text(expand(Financial(financialProps)));
  assert.match(plain, /Customer Project Total\$2550\.00Your Project Cost\$2000\.00/);
  const discounted = text(expand(Financial({ ...financialProps, amounts: customerDiscounted, manualDiscount: discount })));
  assert.match(discounted, /Customer Project Total\$2450\.00Your Project Cost\$2000\.00/);
  assert.match(discounted, /Services total\$1000\.00\$1250\.00/);
});
test('restricted installation keeps both dealer totals, promotions and discounts without exposing job payments', () => {
  for (const dealerMode of ['INTERNAL', 'EXTERNAL']) {
    const props = { ...financialProps, dealerMode, installationJob: null,
      restrictedInstallation: { status: 'DEPOSIT_PAYMENT_PENDING', summary: reportEstimate.installationSummary,
        estimate: { ...reportEstimate, discountAmount: 50, customerDiscountAmount: 75 } },
      amounts: {
        ...(dealerMode === 'INTERNAL' ? customerDiscounted : ownerDiscounted),
        internal: { ...materialsOnly.internal, discount: 50, beforePromotion: 1050 },
        customer: { ...materialsOnly.customer, discount: 75, beforePromotion: 1275 },
      },
      manualDiscount: dealerMode === 'INTERNAL' ? discount : { ...discount, payer: 'ACCOUNT_OWNER',
        material: { ...discount.material, total: '1000' } },
      fulfillment: { choice: 'DELIVERY', deliveryTotal: '80' } };
    const result = text(expand(Financial(props)));
    assert.match(result, /Promotion discount−\$50\.00−\$75\.00/);
    assert.match(result, /Installation is proposed/);
    assert.match(result, /Remove shutters/);
    assert.doesNotMatch(result, /Not included|Standard delivery|Installation deposit due now|Payment status/);
    assert.match(result, dealerMode === 'INTERNAL'
      ? /Customer Project Total\$2450\.00Your Project Cost\$2000\.00/
      : /Customer Project Total\$2550\.00Your Project Cost\$1900\.00/);
    const spanish = text(expand(Financial({ ...props, locale: 'es' })));
    assert.match(spanish, /La instalación se confirma al pagar el depósito/);
    assert.deepEqual(spanish.match(/\$[\d,.]+/g), result.match(/\$[\d,.]+/g));
  }
});
test('restricted client estimate counts surcharge, services and permit once and preserves pending labels', () => {
  const installation = { ...reportEstimate.installationSummary, status: 'QUOTE_DRAFT', quoteStatus: 'DRAFT',
    installationAmount: '900', installationSurcharge: '80', additionalServices: [{ serviceId: 5, name: 'Removal', amount: '100' }],
    permitIncluded: true, permitFee: '150', cityFee: null };
  const withPermit = { ...clientAmounts, installationBase: 820, installationTotal: 1000, permitFee: 150, internalProjectTotal: 2150,
    extras: installation.additionalServices };
  const render = (summary, amounts = clientAmounts) => text(expand(Financial({ ...financialProps, ownerRole: 'client', dealerMode: null, amounts,
    installationJob: null, restrictedInstallation: { status: summary?.status ?? 'REQUESTED', summary, estimate: reportEstimate },
    customerChargesSummary: null })));
  const draft = render(installation, withPermit);
  assert.match(draft, /Installation\$820\.00Installation surcharge\$80\.00Additional servicesRemoval\$100\.00/);
  assert.match(draft, /Permit Fee\$150\.00City FeePendingProject Total\$2150\.00Final total pending City Fee/);
  assert.match(draft, /Installation amounts remain preliminary/);
  const approved = render({ ...installation, status: 'APPROVED', quoteStatus: 'APPROVED', cityFee: '25' },
    { ...withPermit, cityFee: 25, internalProjectTotal: 2175 });
  assert.match(approved, /Project Total\$2175\.00/);
  assert.doesNotMatch(approved, /pending City Fee|remain preliminary/);
  const clientPermit = render({ ...installation, permitIncluded: false, permitFee: null },
    { ...withPermit, permitFee: 0, internalProjectTotal: 2000 });
  assert.match(clientPermit, /Permit managementNot includedProject Total\$2000\.00/);
  assert.doesNotMatch(clientPermit, /City Fee|Permit Fee/);
  assert.match(render(null), /InstallationPendingProject TotalPending/);
  const noQuote = { ...installation, quoteStatus: null, installationAmount: null, installationTotal: null,
    installationSurcharge: null, additionalServices: [], permitIncluded: false, permitFee: null };
  assert.match(render(noQuote), /InstallationPendingProject TotalPending/);
  const free = render({ ...noQuote, quoteStatus: 'APPROVED', installationTotal: '0', installationAmount: '0' });
  assert.match(free, /Installation\$0\.00.*Project Total\$1000\.00/);
  assert.doesNotMatch(free, /Pending|remain preliminary/);
});
test('customer tax labels retain exemption and use the server tax amount and project total', () => {
  const view = (locale, ownerIsTaxExempt, amounts) => text(expand(Financial({
    ...financialProps, ownerRole: 'client', dealerMode: null, locale, ownerIsTaxExempt,
    amounts, installationJob: null, customerChargesSummary: null,
  })));
  assert.match(view('en', true, clientAmounts), /Sales Tax \(0\.00%\) · Exempt\$0\.00/);
  assert.match(view('es', true, clientAmounts), /\(0\.00%\) · Exento\$0\.00/);
  const amounts = { ...clientAmounts, internal: { ...clientAmounts.internal,
    subtotal: 100.60, beforePromotion: 100.60, afterDiscount: 100.60, taxRate: 0.075, taxAmount: 7.55, total: 108.15 },
    internalProjectTotal: 108.15 };
  assert.match(view('en', false, amounts), /Sales Tax \(7\.50%\)\$7\.55.*Project Total\$108\.15/);
});
test('restricted canceled installation displays only the net retained deposit separate from materials', () => {
  const payments = [{ type: 'INSTALLATION_DEPOSIT', status: 'PAID', baseAmount: 250,
    amount: 257.50, netPaidBaseAmount: 200, refundCreditAmount: 50 }, { type: 'MATERIAL', status: 'PAID', baseAmount: 1000 }];
  const render = (payments, retainedDeposit) => text(expand(Financial({ ...financialProps, installationJob: null, manualDiscount: discount,
    amounts: { ...customOnly, retainedDeposit },
    restrictedInstallation: { status: 'CANCELED', summary: null, estimate: { ...reportEstimate, payments } } })));
  assert.match(render(payments, 200), /Customer Project Total\$1350\.00Your Project Cost\$1000\.00Deposit retained for remeasurement\$200\.00/);
  assert.doesNotMatch(render([{ ...payments[0], netPaidBaseAmount: 0 }], 0), /Deposit retained/);
});
test('Spanish summary keeps the written charge description and every amount', () => {
  const written = 'Customer Price / Cocina';
  const props = { ...financialProps, customerChargesSummary: {
    ...summary, lines: summary.lines.map(row => row.origin === 'DEALER' ? { ...row, description: written } : row),
  } };
  const english = text(expand(Financial({ ...props, locale: 'en' })));
  const spanish = text(expand(Financial({ ...props, locale: 'es' })));
  assert.ok(english.includes(written) && spanish.includes(written));
  assert.match(spanish, /Total del proyecto para el cliente\$2550\.00Tu costo del proyecto\$2000\.00/);
  assert.deepEqual(spanish.match(/\$[\d,.]+/g), english.match(/\$[\d,.]+/g));
});
test('report languages preserve financial visibility, amounts and custom descriptions in every view', () => {
  const charges = { ...summary, lines: [line, { ...customLine, description: 'City Fee' }] };
  const estimate = { ...reportEstimate, customerChargesSummary: charges };
  for (const reportKind of ['admin', 'dealer', 'client', 'dealer-customer', 'dealer-customer-total']) {
    const options = { estimate, reportKind, isAdmin: reportKind === 'admin' };
    const en = text(expand(Report({ ...options, locale: 'en' })));
    const es = text(expand(Report({ ...options, locale: 'es' })));
    assert.ok(en.includes('Project Summary') && es.includes('Resumen del proyecto'), reportKind);
    assert.deepEqual(es.match(/\$[\d,.]+/g), en.match(/\$[\d,.]+/g), reportKind);
    assert.ok(es.includes('Instalación'), reportKind);
    assert.ok(es.includes('City Fee'), 'a dealer-written charge must stay literal');
    assert.equal(es.includes('Resumen financiero de materiales'), reportKind === 'admin');
    assert.equal(es.includes('Alcance del proyecto'), reportKind === 'dealer-customer-total');
  }
});
test('removing installation drops its markup but preserves custom charges', () => {
  assert.match(text(expand(Financial({ ...financialProps, installationJob: null, amounts: customOnly }))), /Customer Project Total\$1350\.00Your Project Cost\$1000\.00/);
  const canceled = { ...financialProps.installationJob, status: 'CANCELED',
    payments: [{ type: 'INSTALLATION_DEPOSIT', status: 'PAID', baseAmount: 250, amount: 257.5 }] };
  for (const dealerMode of ['INTERNAL', 'EXTERNAL']) {
    const props = { ...financialProps, dealerMode, installationJob: canceled, amounts: { ...customOnly, retainedDeposit: 250 } };
    const tree = expand(Financial(props));
    assert.match(text(tree), /Customer Project Total\$1350\.00Your Project Cost\$1000\.00/);
    assert.match(text(tree), /Deposit retained for remeasurement\$250\.00/);
    const profit = node => all(node, n => ['DealerProfitSummary', 'DealerEarningsSummaryCard'].includes(n.type))[0].props.serviceProfit;
    assert.equal(profit(tree), profit(expand(Financial({ ...props, installationJob: null, amounts: customOnly }))));
  }
});
test('canceled installation shows only the net deposit paid for remeasurement, outside material totals', () => {
  const deposit = { type: 'INSTALLATION_DEPOSIT', status: 'PAID', baseAmount: 250,
    amount: 257.50, netPaidBaseAmount: 200, refundCreditAmount: 50, refundedAmount: 50 };
  const render = (locale, payment, retainedDeposit = 0) => text(expand(Financial({ ...financialProps, locale, ownerRole: 'client',
    amounts: { ...clientAmounts, retainedDeposit },
    customerChargesSummary: null, installationJob: { ...financialProps.installationJob,
      status: 'CANCELED', payments: [payment], paymentSchedule: { installationCanceled: true, depositPaid: '0.00' } } })));
  assert.match(render('en', deposit, 200), /Project Total\$1000\.00.*Deposit retained for remeasurement\$200\.00/);
  assert.match(render('es', deposit, 200), /Total del proyecto\$1000\.00.*Depósito retenido por la nueva medición\$200\.00/);
  for (const payment of [{ ...deposit, status: 'REFUNDED', netPaidBaseAmount: 0, refundCreditAmount: 250 },
    { type: 'INSTALLATION_DEPOSIT', status: 'PAID' }, { ...deposit, status: 'CANCELED', netPaidBaseAmount: null }]) {
    assert.doesNotMatch(render('en', payment), /Deposit retained|NaN/);
  }
});
test('after cancellation a deposit refund cannot replace the material payment, including after a zero-dollar confirmation', () => {
  const deposit = { type: 'INSTALLATION_DEPOSIT', status: 'PAID', baseAmount: 250, netPaidBaseAmount: 200, refundedAmount: 50, hasReviewedBalance: true };
  const props = { estimateStatus: 'Active', materialAmount: 1000, order: null, materialPayments: [deposit],
    installationJob: { ...financialProps.installationJob, status: 'CANCELED', payments: [deposit] } };
  assert.equal(resolvePayment(props).type, 'MATERIAL');
  const action = resolvePayment({ ...props, estimateStatus: 'Pending order review',
    materialPayments: [deposit, { type: 'INSTALLMENT', status: 'PAID', sequence: 1, baseAmount: 0 }],
    paymentSchedule: { installationCanceled: true, next: { sequence: 1, status: 'DUE', amount: '500', balance: '500' } } });
  assert.deepEqual([action.type, action.sequence], ['INSTALLMENT', 1]);
});
test('legacy deposit and remaining installation principal use the server summary without adding charges a second time', () => {
  const charges = { ...summary, lines: [...summary.lines,
    { ...line, source: 'PERMIT', sourceKey: 'PERMIT', customerAmount: '200', systemAmount: '100' },
    { ...line, source: 'CITY_FEE', sourceKey: 'CITY_FEE', customerAmount: '100', systemAmount: '50' }] };
  const result = text(expand(Financial({ ...financialProps, manualDiscount: discount, amounts: customerDiscounted,
    customerChargesSummary: charges,
    installationJob: { ...financialProps.installationJob, status: 'INSTALLATION_PAYMENT_PENDING',
      legacyPaymentSummary: { depositCredited: '100.00', installationBalance: '1150.00' } } })));
  assert.match(result, /Remaining installation balance\$1150\.00/);
  assert.match(result, /Installation deposit paid · credited\$100\.00/);
  const deposit = text(expand(Financial({ ...financialProps, installationJob: { ...financialProps.installationJob,
    legacyPaymentSummary: { depositCredited: '0.00', depositDue: '89.50' } } })));
  assert.match(deposit, /Installation deposit due now\$89\.50/);
});
test('internal customer and comparison reports include additions and base discount', () => {
  const estimate = { ...reportEstimate, manualDiscountSummary: discount,
    reportAmounts: { ...customerDiscounted, ownerProjectTotal: 2000, internalCharges: 1000, customerServiceCharges: 1250 } };
  assert.match(text(expand(Report({ estimate, reportKind: 'dealer-customer' }))), /Project Total\$2450\.00/);
  const comparison = text(expand(Report({ estimate, reportKind: 'dealer' })));
  assert.match(comparison, /Services total\$1000\.00\$1250\.00/);
  assert.match(comparison, /Customer Project Total\$2450\.00Your Project Cost\$2000\.00/);
});
test('external estimate retains company cost independently from customer charges', () => {
  const externalDiscount = { ...discount, payer: 'ACCOUNT_OWNER', material: { total: '1000', tax: '0', netDiscount: '0' } };
  const result = text(expand(Financial({ ...financialProps, dealerMode: 'EXTERNAL', manualDiscount: externalDiscount, amounts: ownerDiscounted })));
  assert.match(result, /Customer Project Total\$2550\.00Your Project Cost\$1900\.00/);
  assert.match(result, /Services total\$900\.00\$1350\.00/);
});
test('legacy actions select the corresponding server charge without adding dealer amounts locally', () => {
  const charges = { ...summary, lines: [...summary.lines,
    { ...line, source: 'PERMIT', sourceKey: 'PERMIT', customerAmount: '200', systemAmount: '100' },
    { ...line, source: 'CITY_FEE', sourceKey: 'CITY_FEE', customerAmount: '100', systemAmount: '50' }] };
  const props = { estimateStatus: 'Active', order: null, materialPayments: [], materialAmount: 1200,
    dealerMode: 'INTERNAL', customerChargesSummary: charges, installationJob: null };
  assert.equal(resolvePayment(props).type, 'MATERIAL');
  assert.match(resolvePayment(props).description, /additional charges/);
  assert.equal('amount' in resolvePayment(props), false);
  const job = { ...financialProps.installationJob, permit: { permitFeeSnapshot: 100, cityFee: 50 } };
  assert.equal(resolvePayment({ ...props, installationJob: job }).type, 'INSTALLATION_DEPOSIT');
  assert.equal(resolvePayment({ ...props, installationJob: { ...job, status: 'PERMIT_PAYMENT_PENDING' } }).type, 'PERMIT');
  assert.equal(resolvePayment({ ...props, installationJob: { ...job, status: 'MATERIAL_PAYMENT_PENDING' } }).type, 'MATERIAL');
  assert.equal(resolvePayment({ ...props, manualDiscount: discount, order: { id: 2 },
    installationJob: { ...job, status: 'INSTALLATION_PAYMENT_PENDING' } }).type, 'INSTALLATION');
  assert.doesNotMatch(resolvePayment({ ...props, dealerMode: 'EXTERNAL' }).description, /additional charges/);
  const scheduled = resolvePayment({ ...props, paymentSchedule: { next: { sequence: 1, balance: '600', amount: '600' } } });
  assert.deepEqual([scheduled.type, scheduled.sequence], ['INSTALLMENT', 1]);
});
test('initial loads block edits and superseded reads cannot replace current charges', async () => {
  const first = deferred(), second = deferred(), busy = [];
  let reads = 0, attemptedWrites = 0;
  const current = { ...summary, customerTotal: '1550' };
  const f = fixture('DealerCustomerChargesCard', { onBusyChange: value => busy.push(value) }, {
    getEstimateCustomerCharges: () => (++reads === 1 ? first.promise : second.promise),
  });
  f.render(); await flush();
  assert.equal(f.button('Add charge').props.disabled, true);
  const row = f.find(node => node.type?.name === 'SystemChargeRow');
  assert.equal(row.props.busy, true);
  assert.equal(await row.props.runMutation(async () => { attemptedWrites++; return summary; }), false);
  assert.equal(attemptedWrites, 0);
  f.update({ refreshKey: 'new-calculation' });
  assert.equal(reads, 1, 'reads remain serialized');
  first.resolve(summary); await flush();
  assert.equal(f.changes.length, 0, 'old summary never reaches the parent');
  assert.equal(reads, 2);
  assert.equal(busy.includes(false), false);
  second.resolve(current); await flush();
  assert.deepEqual(f.changes, [current]);
  assert.equal(f.button('Add charge').props.disabled, false);
  assert.equal(busy.at(-1), false);
});
test('a save blocks all other mutations and remains busy until payment totals finish refreshing', async () => {
  const mutation = deferred(), calendar = deferred(), busy = [], committed = [];
  const savedSummary = { ...summary, customerTotal: '1600' };
  let extraWrites = 0;
  const f = fixture('DealerCustomerChargesCard', {
    onBusyChange: value => busy.push(value),
    onSummaryChange: async next => { committed.push(next); if (next === savedSummary) await calendar.promise; },
  });
  await f.ready(); busy.length = 0;
  const run = f.find(node => node.type?.name === 'SystemChargeRow').props.runMutation;
  const save = run(() => mutation.promise);
  assert.equal(await run(async () => { extraWrites++; return summary; }), false);
  assert.equal(extraWrites, 0, 'ref lock protects same-tick events before React rerenders');
  assert.equal(f.control('new-customer-charge-description').props.disabled, true);
  assert.equal(f.find(node => node.type?.name === 'DealerChargeRow').props.busy, true);
  mutation.resolve(savedSummary); await flush();
  assert.equal(committed.at(-1), savedSummary);
  assert.equal(f.button('Add charge').props.disabled, true);
  assert.equal(busy.includes(false), false, 'payment actions stay blocked across save and schedule refresh');
  calendar.resolve(); assert.equal(await save, true); await flush();
  assert.equal(f.button('Add charge').props.disabled, false);
  assert.equal(busy.at(-1), false);
});
test('recalculation arriving during a save reads afterward and never publishes the obsolete mutation snapshot', async () => {
  const mutation = deferred(), busy = [];
  const oldSaved = { ...summary, customerTotal: '1450' };
  const recalculated = { ...summary, customerTotal: '1850' };
  let reads = 0;
  const f = fixture('DealerCustomerChargesCard', { onBusyChange: value => busy.push(value) }, {
    getEstimateCustomerCharges: async () => (++reads === 1 ? summary : recalculated),
  });
  await f.ready(); busy.length = 0;
  const save = f.find(node => node.type?.name === 'SystemChargeRow').props.runMutation(() => mutation.promise);
  await flush(); f.update({ refreshKey: 'recalculated-installation' }); await flush();
  assert.equal(reads, 1);
  mutation.resolve(oldSaved); await save; await flush();
  assert.deepEqual(f.changes, [summary, recalculated]);
  assert.equal(reads, 2);
  assert.deepEqual(busy.filter(value => !value), [false]);
});
test('failed payment-total refresh reports the error to the parent before clearing busy', async () => {
  const events = [];
  const failed = { ...summary, customerTotal: '1600' };
  const f = fixture('DealerCustomerChargesCard', {
    onBusyChange: value => events.push(value ? 'busy' : 'idle'),
    onError: () => events.push('error'),
    onSummaryChange: async next => { if (next === failed) throw new Error('Calendar unavailable'); },
  });
  await f.ready(); events.length = 0;
  const saved = await f.find(node => node.type?.name === 'SystemChargeRow').props.runMutation(async () => failed);
  assert.equal(saved, false);
  assert.deepEqual(events, ['busy', 'error', 'idle']);
  assert.deepEqual(f.notices, ['Calendar unavailable']);
});
test('revision comparison displays custom charges included in the project total', () => {
  const Revision = load('components/estimates/estimate-revision-summary.tsx').EstimateRevisionSummary;
  const amounts = { units: 1, materialSubtotal: '1000', materialTax: '0', materialTotal: '1000',
    installationTotal: '1200', additionalCharges: '150', projectTotal: '2350' };
  const props = { revision: { id: 1, version: 2, status: 'DRAFT', items: [], originalTotals: {}, revisedTotals: {} },
    comparison: { revisionId: 1, original: amounts, revised: { ...amounts, installationTotal: '1300', projectTotal: '2450' }, difference: '100' } };
  const output = text(Revision(props));
  assert.match(output, /Additional charges\$150\.00\$150\.00/);
  assert.match(output, /Project total\$2,350\.00\$2,450\.00/);
});

test('estimate editor adds the owner service increases to the material plan without subtracting company discounts', () => {
  const earnings = { status: 'CALCULATED', amount: '40' };
  const tree = Financial({ ...financialProps, dealerEarnings: earnings, manualDiscount: discount,
    amounts: { ...customerDiscounted, serviceEarnings: { dealer: 350, dealerTotal: 390 } } });
  const card = all(tree, node => node.type === 'DealerEarningsSummaryCard')[0];
  assert.equal(card.props.earnings, earnings);
  assert.equal(card.props.serviceProfit, 350);
  const loading = Financial({ ...financialProps, dealerEarnings: earnings, serviceEarningsPending: true });
  assert.equal(all(loading, node => node.type === 'DealerEarningsSummaryCard')[0].props.serviceProfit, null);
});

test('estimate editor assigns internal subdealer increases only to the owner card', () => {
  const earnings = { status: 'CALCULATED', amount: '40' }, sub = { ...earnings, amount: '17' };
  const network = { level: 'SUBDEALER', viewerIsOwner: false };
  const tree = Financial({ ...financialProps, dealerEarnings: earnings, subdealerEarnings: sub, dealerNetwork: network,
    amounts: { ...installed, serviceEarnings: { subdealer: 350, subdealerTotal: 367 } } });
  const cards = all(tree, node => node.type === 'DealerEarningsSummaryCard');
  assert.equal(cards[0].props.serviceProfit, undefined);
  assert.equal(cards[1].props.serviceProfit, 350);
  assert.equal(cards[1].props.label, 'Subdealer Profit');
  const owner = Financial({ ...financialProps, dealerEarnings: sub, dealerNetwork: { ...network, viewerIsOwner: true },
    amounts: { ...installed, serviceEarnings: { dealer: 350, dealerTotal: 367 } } });
  assert.equal(all(owner, node => node.type === 'DealerEarningsSummaryCard')[0].props.serviceProfit, 350);
});

test('promotion visibility keeps saved client and dealer terms after account role changes', () => {
  const { customerCanSeePromotions } = load('lib/estimate-customer-promotions.ts');
  const quote = { status: { name: 'Active' }, order: null, dealerModeSnapshot: null,
    user: { role: { name: 'dealer' }, dealerMode: 'EXTERNAL' } };
  assert.equal(customerCanSeePromotions(quote), true);
  assert.equal(customerCanSeePromotions({ ...quote, dealerModeSnapshot: 'INTERNAL' }), true);
  assert.equal(customerCanSeePromotions({ ...quote, dealerModeSnapshot: 'EXTERNAL',
    user: { role: { name: 'client' }, dealerMode: null } }), false);
  assert.equal(customerCanSeePromotions({ ...quote, dealerModeSnapshot: 'EXTERNAL',
    user: { role: { name: 'dealer' }, dealerMode: 'INTERNAL' } }), false);
  assert.equal(customerCanSeePromotions({ ...quote, customerPromotionsVisible: false }), false);
});

(async () => {
  for (const { name, run } of tests) { await run(); console.log(`PASS ${name}`); }
  console.log(`${tests.length}/${tests.length} customer charge tests passed`);
})().catch(error => { console.error(error); process.exitCode = 1; });
