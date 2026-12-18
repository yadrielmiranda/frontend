// Render real profit components and exercise the editor's saved-data refresh callbacks.
// Run: node scripts/test-network-profit-breakdown.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const root = path.resolve(__dirname, '../src');
const childrenOnly = ({ children }) => React.createElement(React.Fragment, null, children);
const blank = () => null;
const ui = new Proxy({}, { get: () => childrenOnly });
const stub = new Proxy({}, { get: () => blank });
const markers = {
  DealerEarningsSummaryCard: () => React.createElement('p', null, 'Legacy earnings'),
  DealerProfitSummary: () => React.createElement('p', null, 'Legacy profit'),
};
const money = value => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value));
const mocks = {
  '@/contexts/PortalLanguageContext': { usePortalLanguage: () => ({ locale: 'en' }) },
  '@/lib/formatters': { formatMoney: money, roundMoney: value => Math.round(value * 100) / 100, formatDateEn: () => 'Today' },
  './formatters': { roundMoney: value => Math.round(value * 100) / 100 },
  '@/lib/installation-flow': { paidBaseFor: () => 0, paidInstallationCredit: () => 0 },
  '@/lib/estimate-customer-promotions': { customerCanSeePromotions: () => true },
  'next/link': { __esModule: true, default: childrenOnly },
  'lucide-react': stub,
};
const actualFiles = new Set([
  'lib/estimate-fulfillment-policy.ts',
  'components/estimates/estimate-fulfillment-summary.tsx', 'components/estimates/estimate-fulfillment-copy.ts',
  'lib/estimate-payment-language.ts',
  'lib/estimate-financial-language.ts', 'lib/rbac.ts',
  'components/estimates/network-profit-breakdown-card.tsx',
  'components/estimates/material-profit-provisional-label.tsx',
]);
const cache = new Map();
function load(relative) {
  const filename = path.resolve(root, relative);
  if (cache.has(filename)) return cache.get(filename);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const exported = {};
  cache.set(filename, exported);
  new Function('require', 'exports', source)(name => {
    if (name in mocks) return mocks[name];
    if (name === 'react' || name === 'react/jsx-runtime') return require(name);
    if (name.startsWith('@/components/ui/')) return ui;
    if (/dealer-(earnings|profit)-summary$/.test(name)) return markers;
    const resolved = name.startsWith('@/') ? path.join(root, name.slice(2)) : path.resolve(path.dirname(filename), name);
    const relativeName = path.relative(root, resolved).split(path.sep).join('/');
    for (const ext of ['.ts', '.tsx']) if (actualFiles.has(relativeName + ext)) return load(relativeName + ext);
    if (name.startsWith('@/components/') || name.startsWith('.')) return stub;
    throw new Error(`Unexpected dependency ${name} in ${relative}`);
  }, exported);
  return exported;
}
const Card = load('components/estimates/network-profit-breakdown-card.tsx').NetworkProfitBreakdownCard;
const Financial = load('components/estimates/estimate-financial-summary.tsx').EstimateFinancialSummary;
const Report = load('components/estimates/estimate-details/parts/report-financial-summary.tsx').ReportFinancialSummary;
const Orders = load('app/orders/[id]/order-details.tsx').OrderDetails;
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props));
const amount = value => ({ amount: String(value), status: 'CALCULATED' });
const pending = { amount: null, status: 'PENDING_REAL_COST' };
const breakdown = {
  version: 1,
  members: [
    { userId: 3, username: 'Distributor Three', level: 'DISTRIBUTOR', mode: 'INTERNAL', material: amount(105), services: amount(30), total: amount(135) },
    { userId: 2, username: 'Subdealer Two', level: 'SUBDEALER', mode: 'INTERNAL', material: amount(72), services: amount(0), total: amount(72) },
    { userId: 1, username: 'Dealer One', level: 'DEALER', mode: 'INTERNAL', material: amount(55), services: amount(0), total: amount(55) },
  ],
  company: { materialExpected: amount(170), materialReal: pending, installation: amount(60), expectedTotal: amount(230) },
};
const earnings = { status: 'CALCULATED', amount: '135', basis: 'AVAILABLE_PROFIT', percent: '100', label: 'Profit' };
const financialProps = {
  ownerRole: 'dealer', dealerMode: 'INTERNAL', ownerIsTaxExempt: false, dealerEarnings: earnings, subdealerEarnings: earnings,
  pieceSummary: { totalUnits: 1, groups: [{ name: 'Window', qty: 1 }] },
  amounts: {
    proposed: false, internalProjectTotal: 1000, customerProjectTotal: 1200,
    deliveryTotal: 0, installationTotal: 0, installationBase: 0, permitFee: 0, cityFee: null, extras: [],
    retainedDeposit: 0, systemServices: 0, customerServices: 0, serviceDiscount: 0,
    internal: { subtotal: 1000, taxAmount: 0, taxRate: 0, total: 1000,
      beforePromotion: 1000, discount: 0, manualNetDiscount: 0, afterDiscount: 1000 },
    customer: { subtotal: 1200, taxAmount: 0, taxRate: 0, total: 1200,
      beforePromotion: 1200, discount: 0, manualNetDiscount: 0, afterDiscount: 1200 },
    profit: { material: 200, services: 0, total: 200 }, serviceEarnings: {},
  },
  installationJob: null, customerChargesSummary: null, networkProfitBreakdown: breakdown,
};
const estimate = {
  id: 10, number: '1000', name: 'Network example', user: { role: { name: 'dealer' } },
  dealerModeSnapshot: 'INTERNAL', dealerEarnings: earnings, subdealerEarnings: earnings,
  priceT: 1000, taxRate: 0, taxAmount: 0, totalPayable: 1000,
  customerPriceT: 1200, customerTaxRate: 0, customerTaxAmount: 0, customerTotalPayable: 1200,
  rateT: 800, networkProfitBreakdown: breakdown,
  reportAmounts: {
    internal: { subtotal: 1000, taxRate: 0, taxAmount: 0, total: 1000 },
    customer: { subtotal: 1200, taxRate: 0, taxAmount: 0, total: 1200 },
    internalProjectTotal: 1000, customerProjectTotal: 1200, ownerProjectTotal: 1000,
    company: { factoryRate: 800, materialSaleSubtotal: 1200, estimatedCompanyProfit: 400 },
  },
};
const orderProps = {
  order: { number: '2000', estimate, user: estimate.user, dealerModeSnapshot: 'INTERNAL',
    dealerEarnings: earnings, subdealerEarnings: earnings, networkProfitBreakdown: breakdown },
  installation: null, isOwner: false, currentUserId: 9, isPrivileged: true, isAdmin: true,
  canEdit: false, canViewFinancials: false, cardSurchargeFraction: 0, canRecordManualPayment: false,
};
const tests = [];
const test = (name, run) => tests.push({ name, run });

test('admin card shows each saved participant in server order and separate company margin', () => {
  const html = render(Card, { breakdown, isAdmin: true });
  for (const expected of ['Profit by participant', 'Distributor Three', 'Subdealer Two', 'Dealer One', 'Company', '$135.00', '$72.00', '$55.00', '$230.00']) assert.ok(html.includes(expected), expected);
  assert.ok(html.indexOf('Distributor Three') < html.indexOf('Subdealer Two'));
  assert.ok(html.indexOf('Subdealer Two') < html.indexOf('Dealer One'));
  assert.match(html, /before card processing fees/);
  assert.match(html, /other service margins are not included/);
});

test('the order network report marks only the affected material rows provisional', () => {
  const value = structuredClone(breakdown);
  value.members[1].materialProvisionalReason = 'MATERIAL_BALANCE';
  value.company.expectedMaterialProvisionalReason = 'MATERIAL_BALANCE';
  const html = render(Orders, { ...orderProps, order: { ...orderProps.order, networkProfitBreakdown: value } });
  const rows = html.split('<tr');
  const notice = /Provisional: material balance outstanding/;
  assert.match(rows.find(row => row.includes('Subdealer Two')), notice);
  assert.match(rows.find(row => row.includes('Company')), notice);
  assert.doesNotMatch(rows.find(row => row.includes('Dealer One')), notice);
  assert.doesNotMatch(rows.find(row => row.includes('Distributor Three')), notice);
});

test('View Details shows the company amounts and settlement notice selected by the API', () => {
  const value = structuredClone(breakdown);
  value.company.materialExpected = amount(-74.54);
  value.company.expectedTotal = amount(-14.54);
  value.company.expectedMaterialProvisionalReason = 'MATERIAL_BALANCE';
  value.members[2].materialProvisionalReason = 'MATERIAL_BALANCE';
  for (const [material, total, reason, notice] of [
    [74.53, 134.53, 'MATERIAL_BALANCE', 'Provisional: material balance outstanding'],
    [-80, -20, 'PROCESSING_COST', 'Provisional: processing fee pending'],
    [0, 60, null, null],
  ]) {
    Object.assign(value.company, { material: amount(material), total: amount(total), materialProvisionalReason: reason });
    const html = render(Report, { estimate: { ...estimate, networkProfitBreakdown: value }, reportKind: 'admin', isAdmin: true });
    const section = html.split('aria-label="Profit by participant"')[1].split('</section>')[0];
    const rows = section.match(/<tr\b[\s\S]*?<\/tr>/g);
    const companyRow = rows.find(row => row.includes('Company'));
    const cells = [...companyRow.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(match => match[1].replace(/<[^>]+>/g, ''));
    assert.deepEqual(cells, [money(material) + (notice ?? ''), money(60), money(total)]);
    assert.match(rows.find(row => row.includes('Dealer One')), /Provisional: material balance outstanding/);
    assert.doesNotMatch(rows.find(row => row.includes('Subdealer Two')), /Provisional:/);
  }
});

test('pending amount is distinct from a calculated zero and cannot display a stale value', () => {
  const value = structuredClone(breakdown);
  value.members[0].material = { amount: '999', status: 'PENDING_REAL_COST' };
  value.members[0].total = pending;
  const html = render(Card, { breakdown: value, isAdmin: true });
  assert.match(html, /Pending real cost/);
  assert.match(html, /\$0\.00/);
  assert.doesNotMatch(html, /\$999\.00/);
  const dirty = render(Card, { breakdown, isAdmin: true, pendingChanges: true });
  assert.match(dirty, /Pending update/);
  assert.doesNotMatch(dirty, /\$[\d,]+\.\d\d/);
});

test('user names remain escaped text and invalid numbers never appear as money', () => {
  const value = structuredClone(breakdown);
  value.members[0].username = '<script>alert("secret")</script>';
  value.members[0].total = amount('invalid');
  const html = render(Card, { breakdown: value, isAdmin: true });
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>|NaN/);
  assert.match(html, /Pending confirmation/);
});

test('card denies all nonadmin callers even when the full payload is present', () => {
  assert.equal(render(Card, { breakdown, isAdmin: false }), '');
  assert.equal(render(Card, { breakdown }), '');
  assert.equal(render(Card, { isAdmin: true, breakdown: null }), '');
});

test('estimate edit replaces legacy cards only for admin with a saved breakdown', () => {
  const admin = render(Financial, { ...financialProps, isAdmin: true });
  assert.match(admin, /Profit by participant/);
  assert.doesNotMatch(admin, /Legacy earnings|Legacy profit/);
  for (const props of [{ isAdmin: false }, { isAdmin: true, networkProfitBreakdown: null }]) {
    const html = render(Financial, { ...financialProps, ...props });
    assert.doesNotMatch(html, /Profit by participant|Distributor Three/);
    assert.match(html, /Legacy earnings/);
  }
});

test('material and service edits both hide stale participant amounts until refresh', () => {
  for (const pendingProp of ['earningsPending', 'serviceEarningsPending']) {
    const html = render(Financial, { ...financialProps, isAdmin: true, [pendingProp]: true });
    const participantSection = html.slice(html.indexOf('aria-label="Profit by participant"'));
    assert.match(participantSection, /Pending update/);
    assert.doesNotMatch(participantSection, /\$135\.00|\$230\.00/);
  }
});

test('View Details requires an admin viewer and admin report selection', () => {
  const admin = render(Report, { estimate, reportKind: 'admin', isAdmin: true });
  assert.match(admin, /Profit by participant/);
  assert.doesNotMatch(admin, /Legacy earnings|Legacy profit/);
  for (const reportKind of ['dealer', 'dealer-customer', 'dealer-customer-total', 'client']) {
    assert.doesNotMatch(render(Report, { estimate, reportKind, isAdmin: true }), /Profit by participant|Distributor Three/);
  }
  const operator = render(Report, { estimate, reportKind: 'admin', isAdmin: false });
  assert.doesNotMatch(operator, /Profit by participant|Distributor Three/);
  assert.match(operator, /Legacy earnings/);
});

test('order details require admin; privileged operators preserve their prior cards', () => {
  assert.match(render(Orders, orderProps), /Profit by participant/);
  assert.doesNotMatch(render(Orders, orderProps), /Legacy earnings/);
  const operator = render(Orders, { ...orderProps, isAdmin: false });
  assert.doesNotMatch(operator, /Profit by participant|Distributor Three/);
  assert.match(operator, /Legacy earnings/);
});

test('the private editor, report and order use only the dealer rows selected by the server', () => {
  const participantProfits = [
    { ...breakdown.members[0], mode: 'EXTERNAL', material: pending, total: pending },
    { ...breakdown.members[1], materialProvisionalReason: 'MATERIAL_BALANCE' },
  ];
  const dealerNetwork = { participantProfits };
  const dealerEstimate = { ...estimate, dealerNetwork };
  const dealerOrder = { ...orderProps.order, estimate, dealerNetwork };
  const views = [
    render(Financial, { ...financialProps, isDealer: true, dealerNetwork }),
    render(Report, { estimate: dealerEstimate, isDealer: true, reportKind: 'dealer' }),
    render(Orders, { ...orderProps, isAdmin: false, isDealer: true, isPrivileged: false, order: dealerOrder }),
  ];
  for (const html of views) {
    const section = html.split('aria-label="Profit by participant"')[1]?.split('</section>')[0];
    assert.ok(section);
    assert.match(section, /Distributor Three/);
    assert.match(section, /Subdealer Two/);
    assert.match(section, /\$72\.00/);
    assert.match(section, /Provisional: material balance outstanding/);
    assert.match(section, /Pending confirmation/);
    assert.doesNotMatch(section, /Dealer One|Company|other service margins|Pending real cost/);
  }
  const dirty = render(Financial, { ...financialProps, isDealer: true, dealerNetwork, serviceEarningsPending: true });
  const section = dirty.split('aria-label="Profit by participant"')[1].split('</section>')[0];
  assert.match(section, /Pending update/);
  assert.doesNotMatch(section, /\$72\.00|Provisional:/);
  for (const reportKind of ['client', 'dealer-customer', 'dealer-customer-total']) {
    const html = render(Report, { estimate: dealerEstimate, isDealer: true, reportKind });
    assert.doesNotMatch(html, /Profit by participant|Distributor Three|Subdealer Two/);
  }
  assert.doesNotMatch(render(Financial, { ...financialProps, isDealer: false, dealerNetwork }), /Profit by participant/);
  assert.doesNotMatch(render(Orders, { ...orderProps, isAdmin: false, isDealer: false, order: dealerOrder }), /Profit by participant/);
  assert.doesNotMatch(render(Report, { estimate: dealerEstimate, reportKind: 'dealer' }), /Profit by participant/);
});

test('one participating account keeps the personal summary or sees its own external margin in Orders', () => {
  const dealerNetwork = { participantProfits: [breakdown.members[0]] };
  const dealerEstimate = { ...estimate, dealerNetwork };
  const props = { ...orderProps, isAdmin: false, isDealer: true, isPrivileged: false };
  const order = { ...orderProps.order, dealerNetwork };
  for (const html of [
    render(Financial, { ...financialProps, dealerNetwork, isDealer: true }),
    render(Report, { estimate: dealerEstimate, isDealer: true, reportKind: 'dealer' }),
    render(Orders, { ...props, order }),
  ]) {
    assert.match(html, /Legacy earnings/);
    assert.doesNotMatch(html, /Profit by participant/);
  }
  const external = render(Orders, { ...props, order: { ...order, dealerEarnings: null } });
  assert.match(external, /Distributor Three/);
  assert.doesNotMatch(external, /Subdealer Two|Dealer One|other service margins/);
});

test('an ancestor outside the saved participants never sees the owner margin as their own', () => {
  const dealerNetwork = { canAssist: false, viewerIsOwner: false, materialProfit: null };
  const dealerEstimate = { ...estimate, dealerModeSnapshot: 'EXTERNAL', dealerEarnings: null, dealerNetwork };
  for (const html of [
    render(Financial, { ...financialProps, isDealer: true, dealerMode: 'EXTERNAL', dealerEarnings: null, dealerNetwork }),
    render(Report, { estimate: dealerEstimate, isDealer: true, reportKind: 'dealer' }),
    render(Orders, { ...orderProps, isAdmin: false, isDealer: true, isPrivileged: false, order: { ...orderProps.order, dealerNetwork } }),
  ]) assert.doesNotMatch(html, /Legacy profit|Legacy earnings|Profit by participant/);
});

test('private network views show the authorized company material share without company service margins', () => {
  const dealerNetwork = { participantProfits: breakdown.members.slice(1) };
  const dealerCompanyMaterialProfit = { material: amount(74.53), materialProvisionalReason: 'MATERIAL_BALANCE' };
  const record = { ...estimate, dealerNetwork, dealerCompanyMaterialProfit };
  for (const html of [
    render(Financial, { ...financialProps, isDealer: true, dealerNetwork, dealerCompanyMaterialProfit }),
    render(Report, { estimate: record, reportKind: 'dealer', isDealer: true }),
    render(Orders, { ...orderProps, isAdmin: false, isPrivileged: false, isDealer: true, order: {
      ...orderProps.order, dealerNetwork, dealerCompanyMaterialProfit,
    } }),
  ]) {
    const section = html.split('aria-label="Profit by participant"')[1].split('</section>')[0];
    const row = section.match(/<tr\b[^>]*>(?:(?!<\/tr>)[\s\S])*?Company \(material\)[\s\S]*?<\/tr>/)[0];
    assert.deepEqual([...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(match => match[1].replace(/<[^>]+>/g, '')),
      ['$74.53Provisional: material balance outstanding', '—', '$74.53']);
    assert.doesNotMatch(section, /other service margins|\$60\.00|\$230\.00/);
  }
  for (const reportKind of ['client', 'dealer-customer', 'dealer-customer-total']) {
    assert.doesNotMatch(render(Report, { estimate: record, reportKind, isDealer: true }), /Company \(material\)|Company material profit|\$74\.53/);
  }
  assert.doesNotMatch(render(Report, { estimate: record, reportKind: 'dealer', isDealer: false }), /Company \(material\)|Company material profit/);
});

test('direct real-profit sales show the company material share beside personal earnings, including pending and zero', () => {
  const dealerCompanyMaterialProfit = { material: amount(74.53) };
  const record = { ...estimate, dealerCompanyMaterialProfit };
  for (const html of [
    render(Financial, { ...financialProps, isDealer: true, dealerCompanyMaterialProfit }),
    render(Report, { estimate: record, isDealer: true, reportKind: 'dealer' }),
    render(Orders, { ...orderProps, isAdmin: false, isDealer: true, isPrivileged: false, order: { ...orderProps.order, dealerCompanyMaterialProfit } }),
  ]) {
    assert.match(html, /Legacy earnings/);
    assert.match(html, /Company material profit/);
    assert.match(html, /\$74\.53/);
    assert.doesNotMatch(html, /Profit by participant/);
  }
  const direct = material => render(Report, { estimate: { ...estimate, dealerCompanyMaterialProfit: { material } }, isDealer: true, reportKind: 'dealer', locale: 'es' });
  assert.match(direct(amount(0)), /Ganancia de la empresa por materiales[\s\S]+?\$0\.00/);
  assert.match(direct(pending), /Ganancia de la empresa por materiales[\s\S]+?Pendiente de confirmación/);
  const dirty = render(Financial, { ...financialProps, isDealer: true, earningsPending: true, dealerCompanyMaterialProfit });
  assert.doesNotMatch(dirty, /\$74\.53/);
  for (const isDealer of [true, false]) {
    assert.doesNotMatch(render(Report, { estimate: record, isDealer, reportKind: 'dealer-customer' }), /Company material profit/);
  }
  const old = render(Report, { estimate, isDealer: true, reportKind: 'dealer' });
  assert.match(old, /Legacy earnings/);
  assert.doesNotMatch(old, /Company material profit/);
});

// Execute the actual editor callbacks with API stubs; assertions concern user-visible saved state.
const editorFile = path.join(root, 'components/estimates/estimate-form.tsx');
const editorAst = ts.createSourceFile(editorFile, fs.readFileSync(editorFile, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function expression(name) {
  let found;
  function visit(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(editorAst) === name) found = node.initializer.getText(editorAst);
    ts.forEachChild(node, visit);
  }
  visit(editorAst);
  assert.ok(found, name);
  return found;
}
function callback(name, scope) {
  const code = ts.transpileModule(`const callback = ${expression(name)};`, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  return new Function(...Object.keys(scope), code + '\nreturn callback;')(...Object.values(scope));
}
test('saving a discount and approving an installation quote replace the complete profit snapshot', async () => {
  for (const name of ['onDiscountSaved', 'refreshAfterQuoteApproval']) {
    let state, pieces, pieceSummary;
    const updated = { ...estimate, networkProfitBreakdown: { ...breakdown, company: { ...breakdown.company, expectedTotal: amount(999) } },
      dealerCompanyMaterialProfit: { material: amount(66.73) }, editorAmounts: financialProps.amounts,
      pieces: [{ qty: 4 }], pieceSummary: { totalUnits: 4, groups: [{ name: 'Mullion', qty: 4 }] } };
    const scope = { estimate, getEstimate: async () => updated, replace: rows => { pieces = rows; }, mapEstimatePieceToForm: x => x,
      setPieceSummary: next => { pieceSummary = next; },
      setPromotionEstimate() {}, setCustomerChargesSummary() {}, setDiscountDirty() {}, router: { refresh() {} },
      setDiscountData: value => { state = value; } };
    scope.replaceSavedPieces = callback('replaceSavedPieces', scope);
    await callback(name, scope)(updated);
    assert.deepEqual(pieces, name === 'refreshAfterQuoteApproval' ? updated.pieces : undefined);
    assert.equal(pieceSummary, name === 'refreshAfterQuoteApproval' ? updated.pieceSummary : undefined);
    assert.equal(state.networkProfitBreakdown.company.expectedTotal.amount, '999');
    assert.equal(state.dealerCompanyMaterialProfit, updated.dealerCompanyMaterialProfit);
    assert.equal(state.dealerEarnings, updated.dealerEarnings);
    assert.equal(state.editorAmounts, updated.editorAmounts);
  }
});

test('the editor replaces the saved quantities with the rows after add, edit and delete, and preserves both after rejection', async () => {
  const added = { pieces: [{ id: 12, qty: 4 }], pieceSummary: { totalUnits: 4, groups: [{ name: 'Mullion', qty: 4 }] } };
  const edited = { pieces: [{ id: 12, qty: 2 }], pieceSummary: { totalUnits: 2, groups: [{ name: 'Mullion', qty: 2 }] } };
  const empty = { pieces: [], pieceSummary: { totalUnits: 0, groups: [] } };
  let rows, summary, errors = 0;
  const scope = {
    estimate: { id: 14 }, activeLocale: { current: 'en' }, isDeletingPieceRef: { current: false },
    getValues: () => rows[0], mapPieceForPersistence: x => x, mapEstimatePieceToForm: x => x,
    replace: next => { rows = next; }, setPieceSummary: next => { summary = next; }, setPromotionEstimate() {},
    editorNotice: (_, s) => s, toast: { success() {}, error() { errors++; } }, closePieceModal() {},
    addEstimatePiece: async () => added, updateEstimatePiece: async () => edited, deleteEstimatePiece: async () => empty,
  };
  scope.replaceSavedPieces = callback('replaceSavedPieces', scope);
  const assertDisplayed = saved => { assert.deepEqual(rows, saved.pieces); assert.equal(summary, saved.pieceSummary); };
  await callback('handleSavePiece', { ...scope, editingPieceIndex: null })({ qty: 4 });
  assertDisplayed(added);
  await callback('handleSavePiece', { ...scope, editingPieceIndex: 0 })({ qty: 2 });
  assertDisplayed(edited);
  await callback('handleRemovePiece', { ...scope, deleteEstimatePiece: async () => { throw new Error('Rejected'); } })(0);
  assertDisplayed(edited);
  await callback('handleRemovePiece', scope)(0);
  assertDisplayed(empty);
  assert.equal(errors, 1);
});

test('discount refresh uses only the latest server reply and removes unavailable breakdown data', async () => {
  let state = { networkProfitBreakdown: breakdown }, resolveFirst;
  const first = new Promise(resolve => { resolveFirst = resolve; });
  const calls = [];
  const current = { ...financialProps.amounts, customerProjectTotal: 1290,
    customer: { ...financialProps.amounts.customer, taxRate: 0.075, taxAmount: 90, total: 1290 } };
  const scope = { estimate, useCallback: fn => fn, discountRequestGeneration: { current: 0 },
    setDiscountLoading() {}, setDiscountError() {}, setDiscountData: value => { state = value; },
    getEstimateDiscount: (id, tax) => {
      calls.push([id, tax]);
      return calls.length === 1 ? first : Promise.resolve({ networkProfitBreakdown: null, editorAmounts: current });
    } };
  const refresh = callback('refreshDiscountData', scope);
  const earlier = refresh();
  await refresh(7.5);
  resolveFirst({ networkProfitBreakdown: breakdown, editorAmounts: financialProps.amounts });
  await earlier;
  assert.deepEqual(calls, [[estimate.id, undefined], [estimate.id, 7.5]]);
  assert.equal(state.networkProfitBreakdown, null);
  assert.equal(state.editorAmounts, current);
});

(async () => {
  for (const { name, run } of tests) { await run(); console.log(`PASS ${name}`); }
  console.log(`${tests.length} network profit UI tests passed.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
