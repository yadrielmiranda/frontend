/* Real quote presentation, payment components, handlers and API wrappers with
 * simulated React lifecycle and I/O. No browser, Stripe, network or database.
 * Run: node scripts/test-custom-payments.cjs */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const { fixture: publicFixture, mockPaymentQuote } = require('./test-public-payment-card.cjs');
global.fetch = () => { throw new Error('Network forbidden in payment tests'); };
for (const name of ['node:http', 'node:https']) require(name).request = require(name).get = global.fetch;
global.window = { location: { href: '' } };
const root = path.resolve(__dirname, '../src');
const compile = (code, filename) => ts.transpileModule(code, { fileName: filename, compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
} }).outputText;
const money = value => `$${Number(value).toFixed(2)}`;
const roundMoney = value => Math.round(Number(value) * 100) / 100;
const jsx = (type, props, key) => ({ type, props, key });
function load(relative, mocks = {}, cache = new Map()) {
  if (cache.has(relative)) return cache.get(relative);
  const filename = path.resolve(root, relative);
  assert.ok(filename.startsWith(root + path.sep) && /\.tsx?$/.test(filename));
  const exported = {}; cache.set(relative, exported);
  let source = fs.readFileSync(filename, 'utf8');
  if (relative.endsWith('/estimate-payment-card.tsx')) source += '\nexport { EstimatePaymentCardContent as TestContent };';
  new Function('require', 'exports', compile(source, filename))(name => {
    if (name in mocks) return mocks[name];
    if (name.startsWith('@/components/ui/')) return new Proxy({}, { get: (_, property) => property });
    const target = name.startsWith('@/') ? name.slice(2) : name.startsWith('.')
      ? path.relative(root, path.resolve(path.dirname(filename), name)).replaceAll('\\', '/') : null;
    assert.ok(target, `Unexpected dependency ${name}`);
    const resolved = ['.ts', '.tsx'].map(ext => target + ext).find(file => fs.existsSync(path.resolve(root, file)));
    assert.ok(resolved, name); return load(resolved, mocks, cache);
  }, exported);
  return exported;
}
const { previewCustomPayment } = load('lib/custom-payment.ts');
function quotedPayment(plan, input) {
  return previewCustomPayment(plan, input, mockPaymentQuote({ type: 'INSTALLMENT', customAmount: Number(input) }, { schedule: plan }));
}
const baseApi = load('app/api/_base.ts');
const row = (sequence, milestone, balance, status = 'UPCOMING', extra = {}) => ({ sequence, milestone,
  title: `Payment ${sequence}`, description: '', amount: balance, paid: '0', credit: '0', balance, status, ...extra });
function schedule(rows = [row(1, 'ORDER', '5320.64', 'DUE'), row(2, 'RELEASE', '5320.63')]) {
  const balance = (rows.reduce((sum, row) => sum + Math.round(Number(row.balance) * 100), 0) / 100).toFixed(2);
  return { name: 'Test schedule', rows, fullBalance: { amount: balance, sequences: rows.map(row => row.sequence) },
    next: rows.find(row => row.status === 'DUE') ?? null, total: balance, paid: '0', balance,
    initialSequence: 1, provisional: false, depositPaid: '0', permitPaid: '0', creditBalance: '0' };
}
const tests = []; const test = (name, run) => tests.push({ name, run });
const flush = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };

function fixture(kind, overrides = {}, firstCheckoutError) {
  const state = [], refs = [], effects = [], requests = [], notices = [], routes = [];
  let index, refIndex, effectIndex, pending, dirty;
  let refreshes = 0;
  const router = { refresh() { refreshes++; }, replace(route) { routes.push(route); }, push(route) { routes.push(route); } };
  const defaults = kind === 'manual' ? { estimateId: 17, type: 'INSTALLMENT', sequences: [1], amount: 5320.64, paymentSchedule: schedule() }
    : { estimateId: 17, estimateOwnerId: 2, currentUserId: 2, ownerRole: 'dealer', estimateStatus: 'Active',
      order: null, materialPayments: [], installationJob: null, materialAmount: 10641.27, paymentSchedule: schedule(),
      dealerMode: 'EXTERNAL', serverSurchargePercent: 3, canRecordManualPayment: true };
  let props = { ...defaults, ...overrides };
  let portalLocale = 'en';
  let lastPreview = null, previewRefreshes = 0;
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: {
      useState(initial) { const slot = index++; if (!(slot in state)) state[slot] = typeof initial === 'function' ? initial() : initial;
        return [state[slot], next => { const value = typeof next === 'function' ? next(state[slot]) : next;
          if (!Object.is(value, state[slot])) { state[slot] = value; dirty = true; } }]; },
      useRef(value) { return refs[refIndex++] ??= { current: value }; }, useMemo(fn) { return fn(); },
      useEffect(effect, deps) { const slot = effectIndex++, previous = effects[slot];
        if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
          previous?.cleanup?.(); effects[slot] = { deps }; pending.push(() => { effects[slot].cleanup = effect(); });
        } },
    },
    'next/navigation': { useRouter: () => router, useSearchParams: () => new URLSearchParams('estimateId=17&type=INSTALLMENT&sequence=1') },
    '@/contexts/PortalLanguageContext': { usePortalLanguage: () => ({ locale: portalLocale }) },
    'lucide-react': new Proxy({}, { get: () => 'Icon' }),
    sonner: { toast: { success: value => notices.push(value), error: value => notices.push(value) } },
    '@/lib/formatters': { formatMoney: money, roundMoney },
    '@/components/payments/payment-history': { PaymentHistory: 'History' },
    '@/components/payments/payment-schedule': { PaymentScheduleView: 'Schedule' },
    '@/components/payments/card-fee-breakdown': { CardFeeBreakdown: 'CardBreakdown' },
    '@/components/payments/use-payment-quote': { usePaymentQuote(request) {
      const quote = !request ? null : 'serverQuote' in props ? props.serverQuote : mockPaymentQuote(
        request.type === 'INSTALLATION' && !request.sequence ? { ...request, sequence: props.installationJob.quotes[0].version } : request,
        { schedule: props.paymentSchedule, surchargePercent: props.serverSurchargePercent, checkouts: props.serverCheckouts,
          amount: props.serverAmount ?? (request.type === 'INSTALLATION_DEPOSIT' ? props.installationJob.depositAmountSnapshot : props.materialAmount) });
      if (request) lastPreview = { request, quote };
      return { quote, loading: false, error: null, refresh() { previewRefreshes++; } };
    } },
    '@/components/estimates/estimate-payment-link-actions': { EstimatePaymentLinkActions: 'PaymentLink' },
    './client-delivery-review': { ClientDeliveryReview: 'DeliveryReview' },
    '@/app/api/_base': baseApi,
    '@/app/api/payments.api': {
      createCheckoutSession: async (...args) => {
        requests.push(args);
        if (firstCheckoutError && requests.length === 1) throw firstCheckoutError;
        return { url: '/test-checkout' };
      },
    },
    '@/app/api/estimates.api': { getEstimate: async () => props.estimate },
    '@/app/api/installations.api': { getEstimateInstallation: async () => null },
    '@/app/api/orders.api': { getOrder: async () => null },
  };
  if (kind === 'manual') mocks['@/app/api/payments.api'] = load('app/api/payments.api.ts', { './_base': {
    apiFetch: async (url, { method, body }) => {
      assert.equal(url, '/api/payments/manual'); assert.equal(method, 'POST');
      requests.push(body);
      if (firstCheckoutError && requests.length === 1) throw firstCheckoutError;
      return { id: 1, order: null };
    },
  } });
  const relative = kind === 'manual' ? 'components/payments/manual-payment-dialog.tsx'
    : kind === 'success' ? 'app/checkout/success/checkout-success-content.tsx' : 'components/estimates/estimate-payment-card.tsx';
  const module = load(relative, mocks);
  const Component = kind === 'manual' ? module.ManualPaymentDialog : kind === 'success' ? module.default : module.TestContent;
  const render = () => {
    let tree, count = 0;
    do { assert.ok(count++ < 10, 'Effects settle'); index = refIndex = effectIndex = 0; pending = []; dirty = false;
      if (kind === 'portal') {
        const content = module.EstimatePaymentCard(props).props.children[0];
        tree = content.type(content.props);
      } else {
        tree = Component(props);
      }
      pending.forEach(effect => effect());
    } while (dirty);
    return tree;
  };
  const expand = node => typeof node?.type === 'function' && ['CustomPaymentAmount', 'FullBalanceToggle', 'FullBalancePrompt', 'FullBalanceReview'].includes(node.type.name) ? node.type(node.props) : node;
  const all = (node, match) => !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(n => all(n, match))
    : expand(node) !== node ? all(expand(node), match) : [...(match(node) ? [node] : []), ...all(node.props?.children, match)];
  const text = node => !node ? '' : typeof node !== 'object' ? String(node) : Array.isArray(node) ? node.map(text).join('')
    : expand(node) !== node ? text(expand(node)) : text(node.props?.children);
  const button = label => { const found = all(render(), node => node.type === 'Button').find(node => text(node) === label); assert.ok(found, label); return found; };
  const input = (name, value) => { const found = all(render(), node => node.type === 'Input' && (node.props.id === name || node.props['aria-label'] === name))[0]; assert.ok(found, name); found.props.onChange({ target: { value } }); };
  const open = () => render().props.onOpenChange(true);
  if (kind === 'manual') open();
  return { render, all, text, button, input, requests, notices, routes, props, open, refreshes: () => refreshes,
    preview: () => lastPreview, previewRefreshes: () => previewRefreshes,
    history() { return all(module.EstimatePaymentCard(props), node => node.type === 'History')[0]; },
    setLanguage(locale) { portalLocale = locale; },
    update(next) { props = { ...props, ...next }; },
    verified() { input('manual-reference', 'test-check'); const box = all(render(), node => node.type === 'Checkbox').at(-1); box.props.onCheckedChange(true); },
    close() { effects.forEach(effect => effect.cleanup?.()); } };
}

test('deadline blocks new payments, manual collection and payment links but keeps payment history', () => {
  const past = '2020-01-01T00:00:00Z';
  for (const overrides of [{}, { dealerMode: 'INTERNAL' }, { paymentSchedule: null },
    { installationJob: { status: 'DEPOSIT_PAYMENT_PENDING', depositAmountSnapshot: '250', payments: [] } },
    { ownerRole: 'client', clientOwner: true }, { estimateStatus: 'Expired', firstPaymentExpiresAt: null }]) {
    const f = fixture('portal', { firstPaymentExpiresAt: past, ...overrides });
    assert.match(f.text(f.render()), overrides.clientOwner ? /Ask your dealer/ : /Recalculate it/);
    assert.ok(f.history()); f.setLanguage('es');
    assert.match(f.text(f.render()), overrides.clientOwner ? /Pide a tu distribuidor/ : /Vuelve a calcularla/);
    assert.equal(f.all(f.render(), n => n.type === 'Button' || n.type === 'PaymentLink' || n.type?.name === 'ManualPaymentDialog').length, 0);
    f.update({ firstPaymentExpiresAt: null, estimateStatus: 'Active' });
    assert.equal(f.all(f.render(), n => n.type?.name === 'ManualPaymentDialog').length, 1);
    f.close();
  }
});
test('an open estimate expires at the exact deadline, even if the payment controls were rendered earlier', async () => {
  const deadline = Date.now() + 60000;
  const now = Date.now;
  const f = fixture('authenticated', { firstPaymentExpiresAt: new Date(deadline).toISOString() });
  try {
    const pay = f.button('Pay next installment');
    const manual = f.all(f.render(), n => n.type?.name === 'ManualPaymentDialog')[0];
    Date.now = () => deadline;
    pay.props.onClick(); await flush();
    assert.equal(await manual.props.beforeSubmit(), false);
    assert.equal(f.requests.length, 0);
    assert.match(f.text(f.render()), /Recalculate it/);
  } finally { Date.now = now; f.close(); }
});
test('expired estimates allow resuming an open installment only for its saved amount', async () => {
  for (const baseAmount of ['5320.64', '50.00', '10641.27']) {
    const payment = { type: 'INSTALLMENT', sequence: 1, status: 'PENDING', stripeSessionId: 'test',
      baseAmount, surchargeAmount: '0', amount: baseAmount };
    const materialPayments = baseAmount === '10641.27'
      ? [{ ...payment, baseAmount: '5320.64' }, { ...payment, sequence: 2, baseAmount: '5320.63' }]
      : [payment];
    const serverCheckouts = [{ items: materialPayments.map(({ type, sequence }) => ({ type, sequence })),
      baseAmount, surchargePercent: '0.0000', surchargeAmount: '0.00', totalAmount: baseAmount }];
    const f = fixture('authenticated', { firstPaymentExpiresAt: '2020-01-01T00:00:00Z', materialPayments, serverCheckouts });
    assert.equal(f.all(f.render(), n => n.type === 'Button' || n.type?.name === 'ManualPaymentDialog').length, 1);
    assert.equal(f.button('Resume payment').props.disabled, false);
    f.button('Resume payment').props.onClick(); await flush();
    assert.deepEqual(f.preview().request, { estimateId: 17, type: 'INSTALLMENT', resumeSequence: 1 });
    assert.equal(f.requests[0][10], f.preview().quote.confirmation);
    if (baseAmount === '5320.64') assert.deepEqual(f.requests[0][6], [1]);
    else assert.deepEqual(f.requests[0][8], { customAmount: Number(baseAmount), expectedBalance: 10641.27 });
    f.close();
  }
});
test('a stale first payment reports the server expiration response in the active language', async () => {
  const e = new baseApi.ApiError('Expired', 409, { code: 'ESTIMATE_EXPIRED' });
  const f = fixture('portal', {}, e); f.setLanguage('es');
  f.all(f.render(), n => n.type === 'Button').at(-1).props.onClick(); await flush();
  assert.match(f.notices[0], /Vuelve a calcularla/); f.close();
});
test('history follows the billing account and authorized recorders on estimates and orders', () => {
  const network = { billingAccountId: 7, payerType: 'ACCOUNT_OWNER', canAssist: true, canPay: false };
  for (const order of [null, { id: 19 }]) {
    const f = fixture('portal', { order, currentUserId: 7, dealerNetwork: { ...network, canPay: true }, canRecordManualPayment: false });
    assert.equal(f.history().props.estimateId, 17);
    f.update({ currentUserId: 2, dealerNetwork: network });
    assert.equal(f.history(), undefined, 'creator without billing access');
    f.update({ currentUserId: 9, canRecordManualPayment: true });
    assert.ok(f.history(), 'authorized recorder');
    f.update({ canRecordManualPayment: false, dealerNetwork: null });
    assert.equal(f.history(), undefined);
    f.update({ currentUserId: 2 });
    assert.ok(f.history(), 'owner outside a network');
    f.close();
  }
});

test('a parent can check out the due installment on a child order while a customer-paying dealer can share it', async () => {
  const plan = schedule([row(2, 'RELEASE', '75.00', 'DUE'), row(3, 'INSTALL', '120.00')]);
  const props = { order: { id: 19 }, estimateStatus: 'Ordered', paymentSchedule: plan, canRecordManualPayment: false };
  const parent = fixture('portal', { ...props, currentUserId: 7, dealerNetwork: { billingAccountId: 7, payerType: 'ACCOUNT_OWNER', canPay: true } });
  const button = parent.button('Pay next installment');
  assert.equal(button.props.disabled, false);
  assert.equal(parent.all(parent.render(), node => node.props?.id === 'estimate-payment').length, 1);
  button.props.onClick(); await flush();
  assert.deepEqual(parent.requests, [[17, 'INSTALLMENT', undefined, undefined, undefined, undefined, [2], undefined, undefined,
    undefined, parent.preview().quote.confirmation, undefined]]);
  parent.close();

  const full = fixture('portal', { ...props, currentUserId: 7, dealerNetwork: { billingAccountId: 7, payerType: 'ACCOUNT_OWNER', canPay: true } });
  full.button('Pay full balance').props.onClick();
  full.button('Continue to payment').props.onClick(); await flush();
  assert.deepEqual(full.requests[0][7], { payFullBalance: true, expectedBalance: 195 });
  full.close();

  const owner = fixture('portal', { ...props, paymentSchedule: null, dealerNetwork: { payerType: 'ACCOUNT_OWNER', canPay: false } });
  assert.equal(owner.all(owner.render(), node => node.type === 'Button' || node.type === 'PaymentLink').length, 0);
  owner.close();

  const dealer = fixture('portal', { ...props, dealerMode: 'INTERNAL', dealerNetwork: { payerType: 'CUSTOMER', canPay: false } });
  const tree = dealer.render();
  assert.equal(dealer.all(tree, node => node.type === 'PaymentLink' && node.props.estimateId === 17).length, 1);
  assert.ok(!dealer.text(tree).includes('Pay next installment'));
  dealer.close();
});

test('8000 pays 5320.64 first and 2679.36 next, leaving 2641.27', () => {
  const preview = quotedPayment(schedule(), '8000'); assert.equal(preview.valid, true);
  assert.deepEqual(preview.allocations.map(item => [item.row.sequence, item.amount, item.remaining]), [[1, 5320.64, 0], [2, 2679.36, 2641.27]]);
});

const creditToggle = f => f.all(f.render(), node => node.props?.id === 'apply-account-credit')[0];
const creditPlan = schedule([row(1, 'ORDER', '100.00', 'DUE'), row(2, 'RELEASE', '100.00')]);
const offered = { ...mockPaymentQuote({ sequences: [1] }, { schedule: creditPlan }), accountCreditAvailable: '42.59' };
const applied = { ...offered, amountBeforeCredit: '100.00', accountCreditApplied: '42.59', baseAmount: '57.41',
  surchargePercent: '3.0000', surchargeAmount: '1.72', totalAmount: '59.13', confirmation: 'credit-confirmation' };
test('private billing account opts in, sees the server card portion and pays the original installment with the quoted credit', async () => {
  const f = fixture('portal', { currentUserId: 7, dealerNetwork: { billingAccountId: 7, canPay: true, payerType: 'ACCOUNT_OWNER' },
    paymentSchedule: creditPlan, serverQuote: offered, canRecordManualPayment: false, order: { id: 7 }, estimateStatus: 'Ordered' });
  assert.equal(creditToggle(f).props.checked, false);
  assert.match(f.text(f.render()), /Use account creditAvailable credit \$42.59/);
  assert.equal(f.preview().request.applyAccountCredit, undefined);
  creditToggle(f).props.onCheckedChange(true);
  f.update({ serverQuote: null });
  assert.equal(creditToggle(f).props.checked, true);
  assert.equal(f.preview().request.applyAccountCredit, true);
  assert.equal(f.button('Pay next installment').props.disabled, true);
  f.button('Pay next installment').props.onClick(); await flush();
  assert.equal(f.requests.length, 0);
  f.update({ serverQuote: applied });
  assert.match(f.text(f.render()), /Card total\$59.13.*Amount before credit\$100.00.*Account credit applied−\$42.59/);
  assert.equal(f.all(f.render(), n => n.type === 'CardBreakdown')[0].props.breakdown, applied);
  f.setLanguage('es');
  assert.match(f.text(f.render()), /Total a pagar con tarjeta\$59.13.*Crédito de la cuenta aplicado−\$42.59/);
  f.button('Pagar la próxima cuota').props.onClick(); await flush();
  assert.deepEqual(f.requests[0].slice(6), [[1], undefined, undefined, undefined, 'credit-confirmation', true]);
  f.close();
});
test('full credit on legacy material and on installments still requires client acceptance and fulfillment before checkout', async () => {
  for (const legacy of [false, true]) {
    const quote = { ...offered, accountCreditAvailable: legacy ? '120.00' : '100.00',
      items: legacy ? [{ type: 'MATERIAL', sequence: 1, baseAmount: '100.00', remaining: '0.00' }] : offered.items };
    const f = fixture('portal', { ownerRole: 'client', clientOwner: true, canRecordManualPayment: false,
      paymentSchedule: legacy ? null : creditPlan, serverQuote: quote, materialAmount: 100, hasSavedProfileAddress: true,
      fulfillmentState: { data: { eligible: true, choice: 'PICKUP', revision: 'picked' } } });
    creditToggle(f).props.onCheckedChange(true);
    f.update({ serverQuote: { ...quote, confirmation: 'covered', amountBeforeCredit: '100.00',
      accountCreditApplied: '100.00', baseAmount: '0.00', totalAmount: '0.00' } });
    assert.match(f.text(f.render()), /Card total\$0.00.*No card payment required/);
    assert.equal(f.button('Accept terms to continue').props.disabled, true);
    f.button('Accept terms to continue').props.onClick(); await flush();
    assert.equal(f.requests.length, 0);
    f.all(f.render(), node => node.props?.id === 'material-acceptance')[0].props.onCheckedChange(true);
    f.update({ fulfillmentState: { data: { eligible: true, choice: null, revision: 'picked' } } });
    assert.equal(f.button('Pay with account credit').props.disabled, true);
    f.update({ fulfillmentState: { data: { eligible: true, choice: 'PICKUP', revision: 'picked' } } });
    assert.equal(f.button('Pay with account credit').props.disabled, false);
    f.button('Pay with account credit').props.onClick(); await flush();
    assert.equal(f.requests[0][1], legacy ? 'MATERIAL' : 'INSTALLMENT');
    assert.equal(f.requests[0][4], true);
    assert.deepEqual(f.requests[0].slice(9), ['picked', 'covered', true]);
    f.close();
  }
});
test('shows capped credit separately from available credit and leaves the server minimum card charge intact', async () => {
  const f = fixture('portal', { paymentSchedule: creditPlan, serverQuote: { ...offered, accountCreditAvailable: '99.99' } });
  creditToggle(f).props.onCheckedChange(true);
  f.update({ serverQuote: { ...applied, accountCreditAvailable: '99.99', accountCreditApplied: '99.50',
    baseAmount: '0.50', surchargeAmount: '0.02', totalAmount: '0.52' } });
  assert.match(f.text(f.render()), /Card total\$0.52.*Available credit \$99.99.*Account credit applied−\$99.50/);
  creditToggle(f).props.onCheckedChange(false);
  f.update({ serverQuote: { ...offered, accountCreditAvailable: undefined } });
  assert.equal(creditToggle(f), undefined);
  f.button('Pay next installment').props.onClick(); await flush();
  assert.equal(f.requests[0][11], undefined);
  f.close();
});
test('custom payment keeps the gross amount and allocations, clears credit on edits and never discounts the manual dialog', async () => {
  const f = fixture('portal', { paymentSchedule: creditPlan });
  f.button('Pay another amount').props.onClick();
  f.input('Custom payment amount', '125');
  const custom = { ...mockPaymentQuote({ customAmount: 125 }, { schedule: creditPlan }), accountCreditAvailable: '42.59' };
  f.update({ serverQuote: custom });
  creditToggle(f).props.onCheckedChange(true);
  const withCredit = { ...custom, amountBeforeCredit: '125.00', accountCreditApplied: '42.59',
    baseAmount: '82.41', totalAmount: '82.41', confirmation: 'custom-credit' };
  f.update({ serverQuote: withCredit });
  assert.match(f.text(f.render()), /Card total\$82.41.*\$100.00.*\$25.00.*\$75.00/);
  assert.equal(manualProps(f).amount, 125);
  f.input('Custom payment amount', '126');
  f.update({ serverQuote: null }); f.render();
  assert.equal(f.preview().request.applyAccountCredit, undefined);
  f.input('Custom payment amount', '125');
  f.update({ serverQuote: custom });
  assert.equal(creditToggle(f).props.checked, false);
  creditToggle(f).props.onCheckedChange(true);
  f.update({ serverQuote: withCredit });
  f.button('Continue to payment').props.onClick(); await flush();
  assert.deepEqual(f.requests[0].slice(8), [{ customAmount: 125, expectedBalance: 200 }, undefined, 'custom-credit', true]);
  f.close();
});
test('full balance with a City Fee keeps the required acceptance when other installments are covered by credit', async () => {
  const plan = schedule([row(1, 'ORDER', '100.00', 'DUE'), row(101, 'ORDER', '5.00', 'DUE', { kind: 'CITY_FEE' })]);
  const full = { ...mockPaymentQuote({ payFullBalance: true }, { schedule: plan }), accountCreditAvailable: '200.00' };
  const f = fixture('portal', { paymentSchedule: plan, serverQuote: full, canRecordManualPayment: false });
  f.button('Pay full balance').props.onClick();
  creditToggle(f).props.onCheckedChange(true);
  f.update({ serverQuote: { ...full, amountBeforeCredit: '105.00', accountCreditApplied: '100.00',
    baseAmount: '5.00', totalAmount: '5.00', confirmation: 'credit-and-city' } });
  assert.equal(f.button('Continue to payment').props.disabled, true);
  f.all(f.render(), node => node.type === 'Checkbox' && !node.props.id)[0].props.onCheckedChange(true);
  assert.equal(f.button('Continue to payment').props.disabled, false);
  f.button('Continue to payment').props.onClick(); await flush();
  assert.equal(f.requests[0][5], true);
  assert.deepEqual(f.requests[0].slice(7), [{ payFullBalance: true, expectedBalance: 105 }, undefined, undefined, 'credit-and-city', true]);
  f.close();
});
test('active or expired checkout resumes the saved card amount without a second credit request', async () => {
  for (const expired of [false, true]) {
    const f = fixture('portal', { paymentSchedule: creditPlan, serverQuote: { ...applied, checkoutStarted: true },
      firstPaymentExpiresAt: expired ? '2020-01-01T00:00:00Z' : null,
      materialPayments: [{ type: 'INSTALLMENT', sequence: 1, status: 'PENDING', stripeSessionId: 'open' }] });
    assert.equal(creditToggle(f), undefined);
    assert.match(f.text(f.render()), /Card total\$59.13.*Account credit applied−\$42.59/);
    f.button('Resume payment').props.onClick(); await flush();
    assert.deepEqual(f.requests[0].slice(6), [[1], undefined, undefined, undefined, 'credit-confirmation', undefined]);
    f.close();
  }
});
test('no account credit is offered for internal dealer links, manual reviewers, non-paying subdealers, or deposits', () => {
  for (const props of [
    { dealerMode: 'INTERNAL' },
    { currentUserId: 9 },
    { dealerNetwork: { canPay: false, billingAccountId: 9, payerType: 'ACCOUNT_OWNER' } },
    { installationJob: { status: 'DEPOSIT_PAYMENT_PENDING', payments: [], quotes: [] } },
  ]) {
    const f = fixture('portal', { ...props, paymentSchedule: creditPlan, serverQuote: offered });
    assert.equal(creditToggle(f), undefined);
    assert.doesNotMatch(f.text(f.render()), /Available credit|Use account credit|42\.59/);
    assert.equal(f.preview().request.applyAccountCredit, undefined);
    f.close();
  }
});
test('a second payment applies to the remaining balance without counting the first receipt twice', () => {
  const next = schedule([row(1, 'ORDER', '0', 'PAID'), row(2, 'RELEASE', '2641.27')]);
  next.fullBalance.sequences = [2]; // Already-confirmed installments are not eligible again.
  assert.deepEqual(quotedPayment(next, '1000').allocations.map(item => [item.row.sequence, item.amount, item.remaining]), [[2, 1000, 1641.27]]);
  assert.ok(previewCustomPayment(next, '2641.28').error);
});
test('allocation follows milestone then sequence and only approved schedule sequences', () => {
  const plan = schedule([row(2, 'RELEASE', '20'), row(101, 'ORDER', '5'), row(1, 'ORDER', '10'), row(102, 'RELEASE', '30')]);
  plan.rows.push(row(999, 'ORDER', '100')); // not in fullBalance: no allocation
  assert.deepEqual(quotedPayment(plan, '40').allocations.map(item => [item.row.sequence, item.amount]), [[1, 10], [101, 5], [2, 20], [102, 5]]);
});
test('custom previews keep the server allocation and reject missing, stale or ineligible items', () => {
  const plan = schedule();
  const quote = { baseAmount: '10.00', items: [{ type: 'INSTALLMENT', sequence: 2, baseAmount: '10.00', remaining: '82.75' }] };
  assert.deepEqual(previewCustomPayment(plan, '10', quote).allocations, [{ row: plan.rows[1], amount: 10, remaining: 82.75 }]);
  assert.equal(previewCustomPayment(plan, '10').valid, false);
  assert.equal(previewCustomPayment(plan, '11', quote).valid, false);
  plan.fullBalance.sequences = [1];
  assert.equal(previewCustomPayment(plan, '10', quote).valid, false);
});
test('positive cents are permitted; invalid precision, excess amounts and unavailable balances are blocked', () => {
  assert.equal(quotedPayment(schedule(), '0.01').valid, true);
  assert.equal(quotedPayment(schedule(), '.50').amount, .5);
  for (const amount of ['', '0', '-5', '8000.001', 'NaN', 'Infinity', '1e3', '10641.28']) assert.ok(previewCustomPayment(schedule(), amount).error, amount);
  for (const block of [{ fullBalance: null }, { materialRevisionPending: true }, { refundReviewPending: true }, { estimateCanceled: true }])
    assert.equal(previewCustomPayment({ ...schedule(), ...block }, '1').available, false);
});
test('City Fee acceptance is required only when the chronological allocation reaches it', () => {
  const plan = schedule([row(1, 'ORDER', '100', 'DUE'), row(3, 'RELEASE', '10', 'DUE', { kind: 'CITY_FEE' })]);
  assert.equal(quotedPayment(plan, '100').cityFeeKey, '');
  assert.equal(quotedPayment(plan, '101').cityFeeAmount, 10);
  assert.notEqual(quotedPayment(plan, '101').cityFeeKey, '');
});
function customPublic() {
  const f = publicFixture(); const plan = schedule();
  f.context.schedule = plan; f.context.payments = plan.rows.map(row => ({ type: 'INSTALLMENT', sequence: row.sequence,
    title: row.title, baseAmount: row.balance, advanceOnly: row.status === 'UPCOMING', surchargePercent: '0', requiresTerms: false }));
  f.context.payments.push({ type: 'EXTRA', sequence: 1, title: 'Separate extra', baseAmount: '50', surchargePercent: '0' });
  f.context.fullBalance = { amount: '10691.27', items: f.context.payments.map(({ type, sequence }) => ({ type, sequence })) };
  return f;
}
test('public UI previews custom allocations and sends amount, project balance and quote confirmation', async () => {
  const f = customPublic(); f.button('Pay another amount').props.onClick(); f.customInput('8000');
  assert.match(f.text(f.render()), /\$5320.64.*\$2679.36.*\$2641.27/);
  f.button('Continue to payment').props.onClick(); await flush();
  assert.equal(f.checkout()[4], undefined); assert.equal(f.checkout()[5], undefined); assert.equal(f.checkout()[6], undefined);
  assert.deepEqual(f.checkout()[7], { customAmount: 8000, expectedBalance: 10641.27 });
  assert.match(f.checkout()[9], /^[0-9a-f]{64}$/);
});
test('public custom payment retains required signature and rejects above-balance input', () => {
  const f = customPublic(); f.button('Pay another amount').props.onClick(); f.customInput('8000');
  f.context.agreement.satisfied = false; assert.equal(f.button('Continue to payment').props.disabled, true);
  f.button('Continue to payment').props.onClick(); assert.equal(f.checkout(), null);
  f.customInput('10641.28'); assert.equal(f.button('Enter a valid amount').props.disabled, true);
});
test('public schedule changes and revision pauses discard custom input instead of silently reusing it', () => {
  const f = customPublic(); f.button('Pay another amount').props.onClick(); f.customInput('8000');
  f.context.materialRevisionPending = true; f.render(); f.context.materialRevisionPending = false;
  assert.ok(f.button('Pay another amount')); f.button('Pay another amount').props.onClick();
  assert.equal(f.button('Enter a valid amount').props.disabled, true);
});
test('authenticated default pays only the next installment even when several rows are due', async () => {
  const plan = schedule([row(1, 'ORDER', '100', 'DUE'), row(101, 'ORDER', '20', 'DUE'), row(2, 'RELEASE', '100')]);
  const f = fixture('authenticated', { paymentSchedule: plan });
  assert.equal(f.all(f.render(), node => node.type === 'Checkbox').length, 0);
  assert.equal(f.all(f.render(), node => node.type === 'Schedule')[0].props.schedule.rows.length, 3);
  f.button('Pay next installment').props.onClick(); await flush();
  assert.deepEqual(f.requests[0][6], [1]); assert.equal(f.requests[0][7], undefined); assert.equal(f.requests[0][8], undefined); f.close();
});
test('a locked delivery after a partial payment only changes the schedule labels', () => {
  const plan = schedule([row(1, 'ORDER', '1000.00', 'DUE', { paid: '100.00', balance: '900.00' })]);
  const f = fixture('portal', { paymentSchedule: plan, materialPayments: [{ type: 'INSTALLMENT', status: 'PAID' }],
    serverSurchargePercent: 0, separateDelivery: true });
  const view = f.all(f.render(), node => node.type === 'Schedule')[0];
  assert.equal(view.props.separateDelivery, true);
  assert.deepEqual(view.props.schedule, plan);
  assert.match(f.text(f.render()), /Payment today\$900\.00/);
  f.close();
});
test('portal language updates the next payment, keeps checked material terms and sends identical checkout data', async () => {
  const title = 'Place order · 100% material';
  const description = 'Required to place the order with the manufacturer.';
  const plan = schedule([row(1, 'ORDER', '931.05', 'DUE', { title, description })]);
  const props = { ownerRole: 'client', clientOwner: true, materialAmount: 931.05, hasSavedProfileAddress: true, serverSurchargePercent: 0, paymentSchedule: plan };
  const requests = [];
  for (const startInSpanish of [false, true]) {
    const f = fixture('portal', props);
    f.setLanguage(startInSpanish ? 'es' : 'en');
    const read = () => f.text(f.render());
    const findTerms = () => f.all(f.render(), node => node.props?.id === 'material-acceptance')[0];
    const verify = spanish => {
      const rendered = read();
      for (const label of (spanish
        ? ['Próximo pago', 'Realizar la orden · 100% de los materiales', 'Se requiere este pago para realizar la orden con el fabricante.', 'Total del pago$931.05', 'Pago seguro']
        : ['Next payment', title, description, 'Payment total$931.05', 'Secure checkout'])) assert.ok(rendered.includes(label), label);
      assert.equal(f.all(f.render(), node => node.type === 'Schedule')[0].props.locale, spanish ? 'es' : 'en');
    };
    verify(startInSpanish);
    assert.equal(f.button(startInSpanish ? 'Acepta las condiciones para continuar' : 'Accept terms to continue').props.disabled, true);
    findTerms().props.onCheckedChange(true);
    f.setLanguage(startInSpanish ? 'en' : 'es');
    verify(!startInSpanish);
    assert.equal(findTerms().props.checked, true);
    const pay = f.button(startInSpanish ? 'Pay next installment' : 'Pagar la próxima cuota');
    assert.equal(pay.props.disabled, false);
    pay.props.onClick(); await flush();
    assert.equal(f.requests.length, 1); assert.equal(f.requests[0][10], f.preview().quote.confirmation);
    requests.push(f.requests[0]); f.close();
  }
  assert.deepEqual(requests[0], [17, 'INSTALLMENT', undefined, undefined, true, undefined, [1], undefined, undefined,
    undefined, mockPaymentQuote({ sequences: [1] }, { schedule: plan }).confirmation, undefined]);
  assert.deepEqual(requests[1], requests[0]);
  assert.equal(plan.next.title, title); assert.equal(plan.next.description, description);
});
test('Spanish payment selection keeps custom schedule text, entered amounts, and saved deposit terms verbatim', () => {
  const title = 'Entry from office / cuota especial';
  const description = 'Detalle escrito by operator';
  const plan = schedule([row(1, 'ORDER', '931.05', 'DUE', { title, description })]);
  const f = fixture('portal', { paymentSchedule: plan, serverSurchargePercent: 0 });
  f.setLanguage('es');
  for (const label of [title, description, '$931.05']) assert.ok(f.text(f.render()).includes(label), label);
  f.button('Pagar otro importe').props.onClick(); f.input('Importe que deseas pagar', '100.45');
  f.setLanguage('en');
  assert.equal(f.all(f.render(), node => node.type === 'Input' && node.props['aria-label'] === 'Custom payment amount')[0].props.value, '100.45');
  f.setLanguage('es');
  for (const label of [title, '$100.45', '$830.60', 'Saldo restante']) assert.ok(f.text(f.render()).includes(label), label);
  f.close();
  const terms = 'Condiciones especiales / Final signed terms #27';
  const deposit = fixture('portal', { paymentSchedule: null, installationJob: { status: 'DEPOSIT_PAYMENT_PENDING',
    quotes: [], payments: [], depositAmountSnapshot: '100', depositTermsSnapshot: terms } });
  deposit.setLanguage('es');
  assert.ok(deposit.text(deposit.render()).includes(terms));
  assert.ok(deposit.text(deposit.render()).includes('Entiendo y acepto las condiciones del depósito no reembolsable'));
  deposit.close();
});
test('authenticated full balance shows a read-only breakdown and returns to the next installment', async () => {
  const plan = schedule([row(1, 'ORDER', '100', 'DUE'), row(101, 'ORDER', '20', 'DUE')]);
  const f = fixture('authenticated', { paymentSchedule: plan });
  f.button('Pay full balance').props.onClick();
  assert.match(f.text(f.render()), /Included installments.*Payment 1.*Payment 101/);
  assert.equal(f.all(f.render(), node => node.type === 'Checkbox').length, 0);
  f.button('Back to next payment').props.onClick();
  f.button('Pay next installment').props.onClick(); await flush();
  assert.deepEqual(f.requests[0][6], [1]); f.close();
});
test('authenticated full balance sends all project installments through its existing protected request', async () => {
  const f = fixture('authenticated'); f.button('Pay full balance').props.onClick();
  f.button('Continue to payment').props.onClick(); await flush();
  assert.equal(f.requests[0][6], undefined);
  assert.deepEqual(f.requests[0][7], { payFullBalance: true, expectedBalance: 10641.27 }); f.close();
});
test('a pending checkout for a larger selection is not mistaken for the next installment', () => {
  const serverCheckouts = [{ items: [1, 2].map(sequence => ({ type: 'INSTALLMENT', sequence })),
    baseAmount: '10641.27', totalAmount: '10641.27', surchargePercent: '0.0000', surchargeAmount: '0.00' }];
  const f = fixture('authenticated', { serverCheckouts, materialPayments: [1, 2].map(sequence => ({ type: 'INSTALLMENT', sequence,
    status: 'PENDING', stripeSessionId: 'pending-full', baseAmount: sequence === 1 ? '5320.64' : '5320.63', surchargeAmount: '0', amount: '5320.64' })) });
  assert.ok(f.button('Pay next installment')); f.close();
});
test('authenticated checkout sends custom principal separately from its card fee', async () => {
  const f = fixture('authenticated'); f.button('Pay another amount').props.onClick(); f.input('Custom payment amount', '8000');
  assert.match(f.text(f.render()), /\$8240.00/); f.button('Continue to payment').props.onClick(); await flush();
  assert.deepEqual(f.preview().request, { estimateId: 17, type: 'INSTALLMENT', customAmount: 8000, expectedBalance: 10641.27 });
  assert.equal(f.requests[0][10], f.preview().quote.confirmation);
  assert.equal(f.requests[0][1], 'INSTALLMENT'); assert.equal(f.requests[0][2], undefined);
  assert.equal(f.requests[0][6], undefined); assert.equal(f.requests[0][7], undefined);
  assert.deepEqual(f.requests[0][8], { customAmount: 8000, expectedBalance: 10641.27 }); f.close();
});
test('authenticated payments require a quote, display its saved fee and refresh after a conflict without retrying checkout', async () => {
  const error = new baseApi.ApiError('Payment changed', 409, { code: 'PAYMENT_QUOTE_CHANGED' });
  const f = fixture('authenticated', { serverQuote: null }, error);
  const button = f.button('Pay next installment');
  assert.equal(button.props.disabled, true);
  button.props.onClick(); await flush();
  assert.equal(f.requests.length, 0);
  assert.equal(f.all(f.render(), node => node.type?.name === 'ManualPaymentDialog').length, 0);
  const serverQuote = { ...mockPaymentQuote({ sequences: [1] }, { schedule: schedule() }), checkoutStarted: true,
    surchargePercent: '1.5000', surchargeAmount: '79.81', totalAmount: '5400.45', confirmation: 'b'.repeat(64) };
  f.update({ serverQuote });
  assert.match(f.text(f.render()), /Payment total\$5400\.45/);
  assert.deepEqual(f.all(f.render(), node => node.type === 'CardBreakdown')[0].props.breakdown, serverQuote);
  f.button('Resume payment').props.onClick(); await flush();
  assert.equal(f.requests.length, 1);
  assert.equal(f.requests[0][10], serverQuote.confirmation);
  assert.equal(f.previewRefreshes(), 1);
  assert.equal(f.refreshes(), 1);
  f.close();
});
test('authenticated advance payments remain available when nothing is currently due', () => {
  const f = fixture('authenticated', { paymentSchedule: schedule([row(1, 'ORDER', '100')]) });
  f.button('Pay another amount').props.onClick(); f.input('Custom payment amount', '50');
  assert.equal(f.button('Continue to payment').props.disabled, false); f.close();
});
test('authenticated client still must accept material details for a partial first installment', () => {
  const f = fixture('authenticated', { ownerRole: 'client' }); f.button('Pay another amount').props.onClick(); f.input('Custom payment amount', '1');
  assert.equal(f.button('Accept terms to continue').props.disabled, true); f.close();
});
test('clients with no profile address can complete the address step without selecting a fulfillment method', () => {
  const f = fixture('authenticated', { ownerRole: 'client', clientOwner: true });
  const review = () => f.all(f.render(), node => node.type === 'DeliveryReview')[0];
  const terms = f.all(f.render(), node => node.props?.id === 'material-acceptance')[0];
  terms.props.onCheckedChange(true);
  const reviewLink = f.all(f.render(), node => node.type === 'a' && node.props.href === '#delivery-review-17')[0];
  assert.equal(reviewLink.props.children.trim(), 'Add your address or confirm you can pick up in Miami');
  assert.equal(f.button('Pay next installment').props.disabled, true);
  review().props.onAcknowledged();
  assert.equal(f.button('Pay next installment').props.disabled, false);
  f.update({ estimateId: 18 });
  assert.equal(f.button('Pay next installment').props.disabled, true);
  assert.equal(f.requests.length, 0);
  f.close();
});
test('the same address option becomes required when a blank client estimate gains its first payable item', () => {
  const f = fixture('authenticated', { ownerRole: 'client', clientOwner: true, materialAmount: 0, paymentSchedule: null });
  const panel = () => {
    const section = f.render().props.children[1];
    assert.equal(section.type, 'section');
    const slot = [section.props.children].flat().find(node => node?.key === 'profile-address');
    assert.equal(slot.props.children.type, 'DeliveryReview');
    assert.equal(f.all(f.render(), node => node.type === 'DeliveryReview').length, 1);
    return slot.props.children;
  };
  const initial = panel();
  assert.equal(initial.props.requiredForCheckout, false);
  f.update({ materialAmount: 150 });
  const payable = panel();
  assert.equal(payable.key, initial.key);
  assert.equal(payable.props.requiredForCheckout, true);
  f.update({ estimateStatus: 'Expired' });
  assert.equal(panel().props.requiredForCheckout, false);
  f.update({ hasSavedProfileAddress: true });
  assert.equal(f.all(f.render(), node => node.type === 'DeliveryReview').length, 0);
  f.close();
});
test('adding an optional address never holds up an installation or subsequent material installment', async () => {
  for (const previous of [
    { installationJob: { status: 'MATERIAL_PAYMENT_PENDING', payments: [], quotes: [] } },
    { materialPayments: [{ type: 'INSTALLMENT', status: 'PENDING', netPaidBaseAmount: '45' }] },
    { materialPayments: [{ type: 'MATERIAL', status: 'REFUNDED' }] },
  ]) {
    const f = fixture('authenticated', { ownerRole: 'client', clientOwner: true, ...previous,
      paymentSchedule: schedule([row(2, 'RELEASE', '100', 'DUE')]) });
    const review = f.all(f.render(), node => node.type === 'DeliveryReview');
    assert.equal(review.length, 1);
    assert.equal(review[0].props.requiredForCheckout, false);
    assert.equal(f.button('Pay next installment').props.disabled, false);
    f.button('Pay next installment').props.onClick(); await flush();
    assert.equal(f.requests.length, 1);
    f.close();
  }
});
test('a saved profile address skips the panel unless checkout reports that the address is now missing', async () => {
  const missingAddress = new baseApi.ApiError('Address missing', 409, { code: 'CLIENT_DELIVERY_DECISION_REQUIRED' });
  const f = fixture('authenticated', { ownerRole: 'client', clientOwner: true, hasSavedProfileAddress: true }, missingAddress);
  const reviews = () => f.all(f.render(), node => node.type === 'DeliveryReview');
  assert.equal(reviews().length, 0);
  f.all(f.render(), node => node.props?.id === 'material-acceptance')[0].props.onCheckedChange(true);
  assert.equal(f.button('Pay next installment').props.disabled, false);
  f.button('Pay next installment').props.onClick(); await flush();
  assert.equal(f.button('Pay next installment').props.disabled, true);
  assert.equal(f.requests.length, 1);
  f.update({ installationJob: { status: 'MATERIAL_PAYMENT_PENDING', payments: [], quotes: [] } });
  assert.equal(reviews()[0].props.requiredForCheckout, false);
  assert.equal(f.button('Pay next installment').props.disabled, false);
  f.update({ installationJob: null });
  reviews()[0].props.onAcknowledged();
  assert.equal(f.button('Pay next installment').props.disabled, false);
  f.button('Pay next installment').props.onClick(); await flush();
  assert.equal(f.requests.length, 2);
  f.close();
});
test('the staff address reminder appears only for a client owner missing a profile address', () => {
  const f = fixture('authenticated', { currentUserId: 99, ownerRole: 'client', clientOwner: true });
  const reminder = /ask them to add an address/;
  assert.match(f.text(f.render()), reminder);
  f.update({ hasSavedProfileAddress: true });
  assert.doesNotMatch(f.text(f.render()), reminder);
  f.update({ ownerRole: 'dealer', clientOwner: false, hasSavedProfileAddress: false });
  assert.doesNotMatch(f.text(f.render()), reminder);
  assert.equal(f.all(f.render(), node => node.type === 'DeliveryReview').length, 0);
  f.close();
});
test('an initial zero balance covered by credit still preserves its confirmation and material acceptance', () => {
  const plan = schedule([row(1, 'ORDER', '0', 'DUE', { amount: '100', credit: '100' }), row(2, 'RELEASE', '100')]);
  assert.deepEqual(quotedPayment(plan, '1').allocations.map(item => [item.row.sequence, item.amount]), [[1, 0], [2, 1]]);
  const f = fixture('authenticated', { ownerRole: 'client', paymentSchedule: plan });
  f.button('Pay another amount').props.onClick(); f.input('Custom payment amount', '1');
  assert.equal(f.button('Accept terms to continue').props.disabled, true); f.close();
});
test('a credit-covered initial row marked PAID but still awaiting confirmation remains in custom allocation', () => {
  const plan = schedule([row(1, 'ORDER', '0', 'PAID', { amount: '100', credit: '100' }), row(2, 'RELEASE', '100')]);
  plan.next = plan.rows[0];
  assert.deepEqual(quotedPayment(plan, '1').allocations.map(item => [item.row.sequence, item.amount]), [[1, 0], [2, 1]]);
  const f = fixture('authenticated', { ownerRole: 'client', paymentSchedule: plan });
  f.button('Pay another amount').props.onClick(); f.input('Custom payment amount', '1');
  assert.equal(f.button('Accept terms to continue').props.disabled, true); f.close();
});
test('admin and internal dealer can record customer payments while the customer uses the public checkout', () => {
  for (const currentUserId of [1, 2]) {
    const f = fixture('authenticated', { currentUserId, dealerMode: 'INTERNAL',
      dealerNetwork: { payerType: 'CUSTOMER', canPay: false, canRecordManualPayment: true },
      materialPayments: [{ type: 'INSTALLMENT', sequence: 1, status: 'PENDING', stripeSessionId: 'customer-checkout',
        baseAmount: '5320.64', surchargeAmount: '159.62', amount: '5480.26' }] });
    const manual = () => f.all(f.render(), node => node.type?.name === 'ManualPaymentDialog')[0];
    assert.equal(manual().props.amount, 5320.64);
    assert.equal(manual().props.disabled, false);
    assert.deepEqual(manual().props.sequences, [1]);
    assert.equal(f.all(f.render(), node => node.type === 'Button').some(node => f.text(node) === 'Resume payment'), false);
    f.button('Pay another amount').props.onClick(); f.input('Custom payment amount', '8000');
    assert.equal(manual().props.customAmount, 8000);
    assert.equal(manual().props.amount, 8000);
    f.close();
  }
});

test('manual payment remains unavailable without permission or while the estimate is blocked', () => {
  for (const overrides of [{ canRecordManualPayment: false }, { paymentBlockedReason: 'Recalculate to continue.' }]) {
    const f = fixture('authenticated', overrides);
    assert.equal(f.all(f.render(), node => node.type?.name === 'ManualPaymentDialog').length, 0); f.close();
  }
  const f = fixture('authenticated', { networkPaymentBlocked: true });
  assert.equal(f.all(f.render(), node => node.type?.name === 'ManualPaymentDialog')[0].props.disabled, true); f.close();
});

test('internal dealer and admin custom amounts offer manual recording without a misleading generic customer link', () => {
  for (const order of [null, { id: 29 }]) {
    for (const [currentUserId, dealerNetwork] of [
      [2, null], [1, null],
      [2, { payerType: 'CUSTOMER', canPay: false, canRecordManualPayment: true }],
      [1, { payerType: 'CUSTOMER', canPay: false, canRecordManualPayment: true }],
    ]) {
      const f = fixture('authenticated', { order, dealerNetwork, currentUserId, dealerMode: 'INTERNAL',
        paymentSchedule: schedule([row(2, 'RELEASE', '59.05', order ? 'UPCOMING' : 'DUE')]) });
      const links = () => f.all(f.render(), node => node.type === 'PaymentLink');
      const manual = () => f.all(f.render(), node => node.type?.name === 'ManualPaymentDialog');
      f.button('Pay another amount').props.onClick();
      assert.equal(links().length, 0);
      assert.equal(manual().length, 0); // No manual submission before a valid amount.
      f.input('Custom payment amount', '36');
      assert.equal(links().length, 0);
      assert.doesNotMatch(f.text(f.render()), /Send this payment link to the final customer/);
      assert.equal(manual().length, 1);
      assert.equal(manual()[0].props.customAmount, 36);
      assert.equal(manual()[0].props.amount, 36);
      assert.equal(f.requests.length, 0);
      f.button('Back to next payment').props.onClick();
      if (order) f.button('Pay full balance').props.onClick();
      assert.equal(links().length, currentUserId === 2 ? 1 : 0); // Preserve existing sharing permissions.
      f.close();
    }
  }
});

const manualProps = card => card.all(card.render(), node => node.type?.name === 'ManualPaymentDialog')[0].props;
const boxes = f => f.all(f.render(), node => node.type === 'Checkbox');
const markPaid = async (f, label = 'Mark paid') => {
  const button = f.button(label);
  assert.equal(button.props.disabled, false);
  button.props.onClick(); await flush();
};

for (const locale of ['en', 'es']) {
  test(locale + ' manual installment conflict leaves no success and requires fresh verification for the new balance', async () => {
    const first = schedule([row(1, 'ORDER', '1000.00', 'DUE')]);
    const card = fixture('portal', { paymentSchedule: first });
    card.setLanguage(locale);
    const error = new baseApi.ApiError('Payment changed', 409, {
      code: 'MANUAL_PAYMENT_CHANGED', confirmedAmountCents: 100000, currentAmountCents: 90000,
    });
    const f = fixture('manual', manualProps(card), error);
    const label = locale === 'es' ? 'Marcar como pagado' : 'Mark paid';
    f.input('manual-reference', 'receipt');
    assert.equal(f.button(label).props.disabled, true);
    boxes(f).at(-1).props.onCheckedChange(true);
    await markPaid(f, label);
    assert.equal(f.requests.length, 1);
    assert.equal(f.requests[0].confirmedAmountCents, 100000); // no card surcharge
    assert.deepEqual(f.requests[0].confirmedItems, [{ sequence: 1, amountCents: 100000 }]);
    assert.equal(f.render().props.open, false);
    assert.equal(f.refreshes(), 1);
    assert.deepEqual(card.routes, []);
    assert.equal(f.notices.length, 1);
    assert.match(f.notices[0], locale === 'es' ? /No se registró el pago.*1000\.00.*900\.00/ : /Payment not recorded.*1000\.00.*900\.00/);
    card.update({ paymentSchedule: schedule([row(1, 'ORDER', '900.00', 'DUE', { amount: '1000.00', paid: '100.00' })]) });
    f.update(manualProps(card));
    f.open();
    assert.equal(boxes(f).at(-1).props.checked, false);
    assert.equal(f.button(label).props.disabled, true);
    f.verified(); await markPaid(f, label);
    assert.equal(f.requests.length, 2);
    assert.equal(f.requests[1].confirmedAmountCents, 90000);
    assert.deepEqual(f.requests[1].confirmedItems, [{ sequence: 1, amountCents: 90000 }]);
    assert.deepEqual(card.routes, ['/estimates/17/edit']);
    f.close(); card.close();
  });
}

test('verification never transfers to changed payment details, custom amounts or a reopened dialog', () => {
  const f = fixture('manual');
  const unverified = () => {
    assert.equal(boxes(f).at(-1).props.checked, false);
    assert.equal(f.button('Mark paid').props.disabled, true);
  };
  f.verified();
  f.input('manual-reference', 'another check'); unverified();
  f.verified();
  f.all(f.render(), n => n.type === 'Select')[0].props.onValueChange('ACH'); unverified();
  f.verified();
  f.button('Pay another amount').props.onClick();
  f.input('Custom payment amount', '500'); unverified();
  f.verified(); f.input('Custom payment amount', '400'); unverified();
  f.verified(); f.button('Use scheduled amount').props.onClick(); unverified();
  f.verified(); f.button('Cancel').props.onClick(); f.open(); unverified();
  assert.equal(f.requests.length, 0);
  f.close();
});

test('two quick confirmations post once and a same-total conflict still requires review', async () => {
  const conflict = new baseApi.ApiError('Changed assignment', 409, {
    code: 'MANUAL_PAYMENT_CHANGED', confirmedAmountCents: 532064, currentAmountCents: 532064,
  });
  const f = fixture('manual', { beforeSubmit: async () => true, onRecorded: assert.fail }, conflict);
  f.verified();
  const confirm = f.button('Mark paid').props.onClick;
  confirm(); confirm(); await flush();
  assert.equal(f.requests.length, 1);
  assert.match(f.notices[0], /payment details changed/);
  assert.equal(f.render().props.open, false);
  f.open(); assert.equal(boxes(f).at(-1).props.checked, false);
  f.close();
});

test('a missing installment, installation quote version or charge sequence cannot be verified', async () => {
  for (const type of ['INSTALLMENT', 'INSTALLATION', 'DELIVERY', 'EXTRA']) {
    const f = fixture('manual', { type, amount: 100, sequences: type === 'INSTALLMENT' ? [77] : undefined, paymentSchedule: null });
    f.input('manual-reference', 'test');
    assert.equal(boxes(f).at(-1).props.disabled, true);
    const button = f.button('Mark paid');
    assert.equal(button.props.disabled, true);
    button.props.onClick(); await flush();
    assert.equal(f.requests.length, 0);
    f.close();
  }
});

test('manual full balance verifies every allocation even when their combined amount is unchanged', async () => {
  const plan = schedule([row(1, 'ORDER', '90.00', 'DUE'), row(2, 'RELEASE', '10.00')]);
  const card = fixture('authenticated', { paymentSchedule: plan });
  card.button('Pay full balance').props.onClick();
  const f = fixture('manual', manualProps(card));
  f.verified();
  f.update({ paymentSchedule: schedule([row(1, 'ORDER', '80.95', 'DUE'), row(2, 'RELEASE', '19.05')]) });
  assert.equal(boxes(f).at(-1).props.checked, false);
  assert.equal(f.button('Mark paid').props.disabled, true);
  f.verified(); await markPaid(f);
  const [request] = f.requests;
  assert.equal(request.payFullBalance, true);
  assert.equal(request.expectedBalance, 100);
  assert.equal(request.confirmedAmountCents, 10000);
  assert.deepEqual(request.confirmedItems, [{ sequence: 1, amountCents: 8095 }, { sequence: 2, amountCents: 1905 }]);
  f.close(); card.close();
});

test('manual payment accepts a reviewed custom amount without marking entire selected installments paid', async () => {
  const f = fixture('manual'); f.button('Pay another amount').props.onClick(); f.input('Custom payment amount', '8000'); f.verified();
  assert.deepEqual(f.preview().request, { estimateId: 17, type: 'INSTALLMENT', manual: true, customAmount: 8000, expectedBalance: 10641.27 });
  assert.equal(f.button('Mark paid').props.disabled, false); f.button('Mark paid').props.onClick(); await flush();
  assert.equal(f.requests[0].customAmount, 8000); assert.equal(f.requests[0].expectedBalance, 10641.27);
  assert.equal(f.requests[0].confirmedAmountCents, 800000);
  assert.deepEqual(f.requests[0].confirmedItems, [{ sequence: 1, amountCents: 532064 }, { sequence: 2, amountCents: 267936 }]);
  assert.equal(f.requests[0].sequences, undefined); assert.equal(f.requests[0].sequence, undefined);
  assert.equal(f.requests[0].payFullBalance, undefined); assert.equal(f.requests[0].type, 'INSTALLMENT'); f.close();
});
test('manual verification is tied to the allocations returned by the server even if the requested total stays the same', async () => {
  const f = fixture('manual', { amount: 8000, customAmount: 8000, sequences: undefined });
  f.verified();
  const serverQuote = { ...f.preview().quote, confirmation: 'c'.repeat(64), items: [
    { type: 'INSTALLMENT', sequence: 1, baseAmount: '5300.00', remaining: '0.00' },
    { type: 'INSTALLMENT', sequence: 2, baseAmount: '2700.00', remaining: '2641.27' },
  ] };
  f.update({ serverQuote });
  assert.equal(boxes(f).at(-1).props.checked, false);
  assert.equal(f.button('Mark paid').props.disabled, true);
  f.verified(); await markPaid(f);
  assert.deepEqual(f.requests[0].confirmedItems, [{ sequence: 1, amountCents: 530000 }, { sequence: 2, amountCents: 270000 }]);
  f.close();
});
test('manual custom mode inherited from the card cannot fall back to a mismatched default amount', () => {
  const f = fixture('manual', { amount: 8000, customAmount: 8000, sequences: undefined });
  assert.equal(f.all(f.render(), node => node.type === 'Button').some(node => f.text(node) === 'Use scheduled amount'), false);
  f.input('Custom payment amount', '10641.28'); f.verified(); assert.equal(f.button('Mark paid').props.disabled, true); f.close();
});
test('manual City Fee requires acceptance only after input reaches that installment', async () => {
  const f = fixture('manual', { amount: 100, paymentSchedule: schedule([row(1, 'ORDER', '100', 'DUE'), row(2, 'RELEASE', '10', 'DUE', { kind: 'CITY_FEE' })]) });
  f.button('Pay another amount').props.onClick(); f.input('Custom payment amount', '101'); f.verified();
  assert.equal(f.button('Mark paid').props.disabled, true);
  f.all(f.render(), node => node.type === 'Checkbox')[0].props.onCheckedChange(true);
  assert.equal(f.button('Mark paid').props.disabled, false); f.button('Mark paid').props.onClick(); await flush();
  assert.equal(f.requests[0].cityFeeAccepted, true);
  assert.equal(f.requests[0].confirmedAmountCents, 10100);
  assert.deepEqual(f.requests[0].confirmedItems, [{ sequence: 1, amountCents: 10000 }, { sequence: 2, amountCents: 100, cityFeeCents: 1000 }]);
  f.close();
});
test('manual advance includes a zero initial confirmation and keeps the reviewed City Fee separate from its balance', async () => {
  const plan = schedule([row(1, 'ORDER', '0', 'PAID', { amount: '100', credit: '100' }),
    row(101, 'RELEASE', '3.15', 'DUE', { kind: 'CITY_FEE', amount: '12.50', paid: '9.35' })]);
  plan.next = plan.rows[0];
  const f = fixture('manual', { paymentSchedule: plan, amount: 3.15, customAmount: 3.15, sequences: undefined });
  f.verified(); boxes(f)[0].props.onCheckedChange(true); await markPaid(f);
  assert.deepEqual(f.requests[0].confirmedItems, [{ sequence: 1, amountCents: 0 }, { sequence: 101, amountCents: 315, cityFeeCents: 1250 }]);
  assert.equal(f.requests[0].confirmedAmountCents, 315);
  f.close();
});
test('manual deposit still needs the original acceptance separately from verification', async () => {
  const terms = 'Saved deposit terms';
  const card = fixture('authenticated', { installationJob: { status: 'DEPOSIT_PAYMENT_PENDING',
    payments: [], quotes: [], depositAmountSnapshot: '250', depositTermsSnapshot: terms } });
  const f = fixture('manual', manualProps(card));
  assert.ok(f.text(f.render()).includes(terms));
  assert.equal(f.all(f.render(), n => n.type === 'Button' && f.text(n) === 'Pay another amount').length, 0);
  f.verified(); assert.equal(f.button('Mark paid').props.disabled, true);
  boxes(f)[0].props.onCheckedChange(true);
  await markPaid(f);
  const [request] = f.requests;
  assert.equal(request.type, 'INSTALLATION_DEPOSIT');
  assert.equal(request.installationDepositTermsAccepted, true);
  assert.equal(request.confirmedAmountCents, 25000);
  assert.deepEqual(request.confirmedItems, [{ sequence: 1, amountCents: 25000 }]);
  f.close(); card.close();
});
test('legacy installation checks the approved quote version and keeps the original sequence for a reviewed refund', async () => {
  const job = { status: 'INSTALLATION_PAYMENT_PENDING',
    payments: [{ type: 'INSTALLATION_DEPOSIT', status: 'PAID', baseAmount: '250' }],
    quotes: [{ version: 4, total: '709.07', status: 'APPROVED' }] };
  const card = fixture('authenticated', { paymentSchedule: null, estimateStatus: 'Ordered', order: { id: 18 }, installationJob: job,
    serverAmount: '459.07' });
  for (const sequence of [undefined, 2]) {
    if (sequence) card.update({ serverAmount: '49.99', installationJob: { ...job, payments: [...job.payments, {
      type: 'INSTALLATION', sequence, status: 'PAID', originalBaseAmount: '200', netPaidBaseAmount: '150.01',
      refundedAmount: '49.99', refundReviewPending: false, hasReviewedBalance: true,
    }] } });
    const props = manualProps(card);
    assert.equal(props.installationQuoteVersion, 4);
    assert.equal(props.sequence, sequence);
    const f = fixture('manual', props);
    f.verified(); await markPaid(f);
    const [request] = f.requests;
    assert.equal(request.type, 'INSTALLATION');
    assert.equal(request.sequence, sequence);
    const amountCents = sequence ? 4999 : 45907;
    assert.equal(request.confirmedAmountCents, amountCents);
    assert.deepEqual(request.confirmedItems, [{ sequence: sequence ?? 4, amountCents }]);
    f.close();
  }
  card.close();
});
test('fixed manual charges confirm cents for their own concept and sequence without installment selection', async () => {
  for (const [type, sequence] of [['MATERIAL'], ['PERMIT'], ['DELIVERY', 3], ['EXTRA', 4]]) {
    const f = fixture('manual', { type, sequence, amount: 100.10 + 0.20, sequences: undefined, paymentSchedule: null });
    f.verified(); await markPaid(f);
    assert.equal(f.preview(), null);
    const [request] = f.requests;
    assert.equal(request.type, type);
    assert.equal(request.sequence, sequence);
    assert.equal(request.confirmedAmountCents, 10030);
    assert.deepEqual(request.confirmedItems, [{ sequence: sequence ?? 1, amountCents: 10030 }]);
    assert.equal(request.customAmount, undefined);
    assert.equal(request.sequences, undefined);
    assert.equal(request.payFullBalance, undefined);
    f.close();
  }
});
test('preview requests use the correct uncached endpoint and keep the public token out of the body', async () => {
  const calls = [];
  const api = load('app/api/payments.api.ts', { './_base': { apiFetch: async (url, request) => { calls.push([url, request]); return {}; } } });
  const custom = { customAmount: 8000, expectedBalance: 10641.27 };
  const manual = { estimateId: 17, type: 'INSTALLMENT', manual: true, ...custom };
  await api.previewPayment(manual);
  await api.previewPayment({ token: 'test/only', ...custom });
  for (const [, request] of calls) {
    assert.equal(request.method, 'POST');
    assert.equal(request.cache, 'no-store');
  }
  assert.equal(calls[0][0], '/api/payments/preview');
  assert.deepEqual(calls[0][1].body, manual);
  assert.equal(calls[1][0], '/api/payments/public/test%2Fonly/preview');
  assert.equal(calls[1][1].suppressAuthEvent, true);
  assert.deepEqual(calls[1][1].body, custom);
});
test('API wrappers carry the new request through authenticated, public and manual paths', async () => {
  const calls = []; const api = load('app/api/payments.api.ts', { './_base': { apiFetch: async (url, request) => { calls.push([url, request.body]); return {}; } } });
  const custom = { customAmount: 8000, expectedBalance: 10641.27 };
  const cardConfirmation = 'a'.repeat(64);
  await api.createCheckoutSession(17, 'INSTALLMENT', undefined, undefined, undefined, undefined, undefined, undefined, custom, undefined, cardConfirmation);
  await api.createPublicCheckoutSession('test', undefined, undefined, undefined, undefined, undefined, undefined, custom, undefined, cardConfirmation);
  const confirmation = { confirmedAmountCents: 800000,
    confirmedItems: [{ sequence: 1, amountCents: 532064 }, { sequence: 2, amountCents: 267936 }] };
  await api.recordManualPayment({ estimateId: 17, type: 'INSTALLMENT', method: 'CHECK', fundsVerified: true, reference: 'test', ...custom, ...confirmation });
  for (const [url, body] of calls) {
    assert.equal('applyAccountCredit' in body, false);
    const manual = url === '/api/payments/manual';
    assert.equal(body.confirmation, manual ? undefined : cardConfirmation);
    assert.equal(body.confirmedAmountCents, manual ? confirmation.confirmedAmountCents : undefined);
    assert.deepEqual(body.confirmedItems, manual ? confirmation.confirmedItems : undefined);
  }
  for (const [, body] of calls) { assert.equal(body.customAmount, 8000); assert.equal(body.expectedBalance, 10641.27);
    for (const field of ['sequence', 'sequences', 'items', 'payFullBalance']) assert.equal(body[field], undefined); }
  await api.createCheckoutSession(17, 'INSTALLMENT', undefined, undefined, undefined, undefined, undefined, undefined, custom, undefined, cardConfirmation, true);
  assert.equal(calls.at(-1)[0], '/api/payments/checkout-session');
  assert.equal(calls.at(-1)[1].applyAccountCredit, true);
  assert.equal(calls.at(-1)[1].confirmation, cardConfirmation);
});
test('a captured initial partial payment completes success UI without waiting for an order', async () => {
  const oldInterval = global.setInterval, oldTimeout = global.setTimeout;
  global.setInterval = global.setTimeout = () => 0;
  try {
    const f = fixture('success', { estimate: { order: null, status: { name: 'Active' }, payments: [{ type: 'INSTALLMENT', sequence: 1, status: 'PAID' }] } });
    f.render(); await flush(); assert.deepEqual(f.routes, ['/estimates/17/edit']);
    assert.deepEqual(f.notices, ['Payment confirmed. Applied toward your project balance.']); f.close();
  } finally { global.setInterval = oldInterval; global.setTimeout = oldTimeout; }
});

test('eligible fulfillment blocks card and manual payment until a choice is saved without requiring profile address', async () => {
  const data = { eligible: true, locked: false, choice: null, revision: null, destination: null, pricing: null };
  const state = { data, loading: false, saving: false, error: false };
  const f = fixture('authenticated', { fulfillmentState: state, clientOwner: true, ownerRole: 'client' });
  f.all(f.render(), node => node.props?.id === 'material-acceptance')[0].props.onCheckedChange(true);
  assert.equal(f.button('Pay next installment').props.disabled, true);
  assert.equal(f.all(f.render(), node => node.type === 'DeliveryReview').length, 0);
  assert.equal(f.all(f.render(), node => node.type?.name === 'ManualPaymentDialog')[0].props.disabled, true);
  f.button('Pay next installment').props.onClick(); await flush(); assert.equal(f.requests.length, 0);
  f.update({ fulfillmentState: { ...state, data: { ...data, choice: 'PICKUP', revision: 'pickup-r1' } } });
  assert.equal(f.button('Pay next installment').props.disabled, false);
  assert.equal(f.all(f.render(), node => node.type?.name === 'ManualPaymentDialog')[0].props.fulfillmentRevision, 'pickup-r1');
  f.button('Pay next installment').props.onClick(); await flush(); assert.equal(f.requests[0][9], 'pickup-r1'); f.close();
});

test('internal dealer link actions follow confirmation, edits, cancellation and the existing network block', () => {
  const empty = { eligible: true, locked: false, choice: null, revision: null, destination: null, pricing: null };
  const state = { data: empty, loading: false, saving: false, error: false };
  for (const dealerNetwork of [null, { payerType: 'CUSTOMER', canPay: false, canRecordManualPayment: true }]) {
    const f = fixture('authenticated', { dealerMode: 'INTERNAL', dealerNetwork, fulfillmentState: state });
    const links = () => f.all(f.render(), node => node.type === 'PaymentLink')[0].props;
    assert.equal(links().showShare, true); assert.equal(links().disabled, true);
    assert.doesNotMatch(f.text(f.render()), /Send this payment link/);
    for (const choice of ['PICKUP', 'DELIVERY', 'INSTALLATION']) {
      const confirmed = { ...state, data: { ...empty, choice, revision: choice === 'INSTALLATION' ? null : 'r1' } };
      f.update({ fulfillmentState: confirmed });
      assert.equal(links().disabled, false); assert.equal(links().checkFulfillment, true);
      for (const flag of ['loading', 'saving', 'error']) {
        f.update({ fulfillmentState: { ...confirmed, [flag]: true } });
        assert.equal(links().disabled, true, flag);
      }
      f.update({ fulfillmentState: confirmed, networkPaymentBlocked: true });
      assert.equal(links().disabled, true);
      f.update({ fulfillmentState: state, networkPaymentBlocked: false });
      assert.equal(links().disabled, true, 'cancellation immediately blocks links again');
    }
    for (const data of [null, { ...empty, choice: 'PICKUP' }, { ...empty, choice: 'DELIVERY' }]) {
      f.update({ fulfillmentState: { ...state, data } });
      assert.equal(links().disabled, true);
    }
    f.close();
  }
});

test('existing checkouts, previous payments and orders keep their payment link access', () => {
  for (const props of [
    { fulfillmentState: { data: { eligible: true, locked: true, choice: null }, loading: false, saving: false, error: false } },
    { fulfillmentState: { data: { eligible: false, locked: false, choice: null }, loading: false, saving: false, error: false } },
    { materialPayments: [{ type: 'INSTALLMENT', status: 'PAID', sequence: 1 }] },
    { order: { id: 8 }, estimateStatus: 'Ordered' },
  ]) {
    const f = fixture('authenticated', { dealerMode: 'INTERNAL', ...props });
    const links = f.all(f.render(), node => node.type === 'PaymentLink')[0].props;
    assert.equal(links.disabled, false); assert.equal(links.checkFulfillment, false);
    f.close();
  }
});

test('legacy locked checkout keeps its original address review without demanding a new fulfillment choice', async () => {
  const f = fixture('authenticated', { clientOwner: true, ownerRole: 'client',
    materialPayments: [{ type: 'INSTALLMENT', sequence: 1, status: 'PENDING', stripeSessionId: 'legacy-session', baseAmount: '5320.64' }],
    fulfillmentState: { data: { eligible: true, locked: true, choice: null, revision: null }, loading: false, saving: false, error: false } });
  f.all(f.render(), node => node.props?.id === 'material-acceptance')[0].props.onCheckedChange(true);
  const review = f.all(f.render(), node => node.type === 'DeliveryReview')[0];
  assert.equal(review.props.requiredForCheckout, true);
  review.props.onAcknowledged();
  const pay = f.all(f.render(), node => node.type === 'Button' && ['Pay next installment', 'Resume payment'].includes(f.text(node)))[0];
  assert.equal(pay.props.disabled, false); pay.props.onClick(); await flush();
  assert.equal(f.requests.length, 1); assert.equal(f.requests[0][9], undefined); f.close();
});

test('a client can add a missing profile address after pickup without another review or changes to payment', async () => {
  const data = { eligible: true, locked: false, choice: 'PICKUP', revision: 'pickup-r1', destination: null, pricing: null };
  const saved = [];
  const f = fixture('authenticated', { ownerRole: 'client', clientOwner: true, canRecordManualPayment: false,
    onProfileAddressSaved: address => saved.push(address),
    fulfillmentState: { data, loading: false, saving: false, error: false } });
  const review = () => f.all(f.render(), node => node.type === 'DeliveryReview');
  const pay = () => f.button('Pay next installment');
  assert.equal(review().length, 1);
  assert.equal(review()[0].props.requiredForCheckout, false);
  assert.equal(f.button('Accept terms to continue').props.disabled, true, 'material acceptance is still required');
  f.all(f.render(), node => node.props?.id === 'material-acceptance')[0].props.onCheckedChange(true);
  assert.equal(pay().props.disabled, false);
  const before = f.text(f.render());
  const address = { street: '100 Example St', city: 'Miami', state: 'FL', postalCode: '33101' };
  review()[0].props.onProfileAddressSaved(address);
  assert.deepEqual(saved, [address]);
  f.update({ hasSavedProfileAddress: true });
  assert.equal(review().length, 0);
  assert.equal(f.text(f.render()), before);
  assert.equal(pay().props.disabled, false);
  pay().props.onClick(); await flush();
  assert.equal(f.requests.length, 1);
  assert.equal(f.requests[0][9], 'pickup-r1');
  assert.equal(data.choice, 'PICKUP');
  f.close();
});

test('optional pickup profile entry stays limited to the client owner with a missing address', () => {
  for (const overrides of [{ currentUserId: 99 }, { clientOwner: false, ownerRole: 'dealer' },
    { order: { id: 3 } }, { hasSavedProfileAddress: true }, { choice: 'DELIVERY' }, { choice: 'INSTALLATION' }, { choice: null }]) {
    const { choice = 'PICKUP', ...props } = overrides;
    const f = fixture('authenticated', { ownerRole: 'client', clientOwner: true, ...props, fulfillmentState: {
      data: { eligible: true, locked: false, choice, revision: 'selection-r1' }, loading: false, saving: false, error: false } });
    assert.equal(f.all(f.render(), node => node.type === 'DeliveryReview').length, 0);
    f.close();
  }
});

test('manual payment and all API wrappers carry the reviewed fulfillment revision', async () => {
  const f = fixture('manual', { fulfillmentRevision: 'delivery-r2' }); f.verified();
  f.button('Mark paid').props.onClick(); await flush(); assert.equal(f.requests[0].fulfillmentRevision, 'delivery-r2'); f.close();
  const calls = []; const api = load('app/api/payments.api.ts', { './_base': { apiFetch: async (url, request) => { calls.push(request.body); return {}; } } });
  await api.createCheckoutSession(17, 'MATERIAL', undefined, undefined, undefined, undefined, undefined, undefined, undefined, 'r1');
  await api.createPublicCheckoutSession('token', undefined, undefined, undefined, undefined, undefined, undefined, undefined, 'r1');
  await api.recordManualPayment({ estimateId: 17, type: 'MATERIAL', method: 'CHECK', reference: 'ref', fundsVerified: true, fulfillmentRevision: 'r1',
    confirmedAmountCents: 2000, confirmedItems: [{ sequence: 1, amountCents: 2000 }] });
  assert.deepEqual(calls.map(body => body.fulfillmentRevision), ['r1', 'r1', 'r1']);
});

(async () => {
  let failures = 0;
  for (const { name, run } of tests) { try { await run(); console.log(`PASS ${name}`); }
    catch (error) { failures++; console.error(`FAIL ${name}\n${error.stack}`); } }
  console.log(`${tests.length - failures}/${tests.length} custom payment tests passed`);
  if (failures) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
