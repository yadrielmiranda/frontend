/* Pruebas aisladas de estado y eventos del componente real; no sustituyen una
 * prueba en navegador ni ejecutan Stripe. No requieren dependencias adicionales.
 * Ejecutar desde frontend: node scripts/test-public-payment-card.cjs */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const file = path.resolve(__dirname, '../src/components/estimates/public-estimate-payment-card.tsx');
const source = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file, compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
} }).outputText;
const tests = [];
const test = (name, run) => tests.push({ name, run });
const jsx = (type, props) => ({ type, props });
const clone = value => JSON.parse(JSON.stringify(value));

function publicProjectBalance(context) {
  const full = context.schedule?.fullBalance;
  if (!full?.sequences.length) return null;
  const options = full.sequences.map(seq => context.payments?.find(p => p.type === 'INSTALLMENT' && p.sequence === seq));
  return options.every(Boolean) && options.reduce((sum, row) => sum + Math.round(Number(row.baseAmount) * 100), 0)
    === Math.round(Number(full.amount) * 100) ? full : null;
}

// Simulated server response for isolated public, authenticated and manual UI tests.
function mockPaymentQuote(request, { schedule, payments = [], checkouts = [], surchargePercent = 0, amount } = {}) {
  if (!request) return null;
  const cents = value => Math.round(Number(value) * 100);
  const usd = value => (value / 100).toFixed(2);
  if (request.resumeSequence != null) {
    const group = checkouts.find(group => group.items.every(item => item.type === 'INSTALLMENT') &&
      group.items.some(item => item.sequence === request.resumeSequence));
    if (!group) return null;
    request = group.items.length === 1 && cents(group.baseAmount) === cents(schedule?.next?.balance)
      ? { items: group.items } : { customAmount: Number(group.baseAmount) };
  }
  const custom = request.customAmount != null;
  const type = request.type ?? 'INSTALLMENT';
  const full = schedule?.fullBalance;
  let selection = request.items;
  if (custom || request.payFullBalance) {
    if (!full || (custom && (request.customAmount <= 0 || cents(request.customAmount) > cents(full.amount)))) return null;
    const order = ['ORDER', 'RELEASE', 'INSTALL', 'COMPLETE'];
    selection = schedule.rows.filter(row => full.sequences.includes(row.sequence))
      .sort((a, b) => order.indexOf(a.milestone) - order.indexOf(b.milestone) || a.sequence - b.sequence)
      .map(row => ({ type: 'INSTALLMENT', sequence: row.sequence }));
  }
  selection ??= (request.sequences ?? [request.sequence ?? (type === 'INSTALLMENT' ? schedule?.next?.sequence : 1)])
    .map(sequence => ({ type, sequence }));
  const same = (a, b) => a.type === b.type && a.sequence === b.sequence;
  let left = custom ? cents(request.customAmount) : Infinity;
  const items = [];
  for (const selected of selection) {
    if (!left) break;
    const option = payments.find(p => same(p, selected));
    const row = selected.type === 'INSTALLMENT' ? schedule?.rows.find(r => r.sequence === selected.sequence) : null;
    const balance = cents(option?.baseAmount ?? row?.balance ?? amount);
    if (!Number.isSafeInteger(balance) || !selected.sequence) return null;
    const apply = Math.min(left, balance);
    const city = option?.requiresCityFeeAcceptance ? option.cityFeeAmount : row?.kind === 'CITY_FEE' ? row.amount : undefined;
    items.push({ type: selected.type, sequence: selected.sequence, baseAmount: usd(apply), remaining: usd(balance - apply),
      ...(city != null ? { cityFeeAmount: usd(cents(city)) } : {}) });
    left -= apply;
  }
  if (!items.length || (custom && left)) return null;
  const base = items.reduce((sum, item) => sum + cents(item.baseAmount), 0);
  const saved = !request.manual && checkouts.find(group => cents(group.baseAmount) === base &&
    group.items.length === items.length && group.items.every(item => items.some(row => same(item, row))));
  const rate = Number(request.manual ? 0 : saved?.surchargePercent ?? surchargePercent);
  const fee = saved ? cents(saved.surchargeAmount ?? 0) : Math.round(base * rate / 100);
  const cities = items.filter(item => item.cityFeeAmount != null);
  const quote = { items, baseAmount: usd(base), surchargePercent: rate.toFixed(4), surchargeAmount: usd(fee),
    totalAmount: saved?.totalAmount ?? usd(base + fee), checkoutStarted: Boolean(saved),
    ...(cities.length ? { cityFeeAmount: usd(cities.reduce((sum, item) => sum + cents(item.cityFeeAmount), 0)) } : {}) };
  return { ...quote, confirmation: require('node:crypto').createHash('sha256').update(JSON.stringify(quote)).digest('hex') };
}

function fixture(legacy = false) {
  let locale = 'en';
  let state = [], index = 0, checkout = null;
  let effects = [], effectIndex = 0, pendingEffects = [], dirty = false;
  const option = (sequence, baseAmount, advanceOnly, title) => ({ type: 'INSTALLMENT', sequence, baseAmount, advanceOnly,
    title, surchargePercent: '0', surchargeAmount: '0', totalAmount: baseAmount, requiresTerms: false });
  let context = { enabled: true, status: 'due', agreement: { required: true, satisfied: true },
    payments: legacy ? [option(2, '59.07', true, 'Original release'), option(101, '196.52', true, 'Old adjustment')]
      : [option(101, '98.26', false, 'Additional initial payment'), option(2, '59.07', true, 'Original release'), option(102, '98.26', true, 'Additional release')],
  };
  context.fullBalance = { amount: '255.59', items: context.payments.map(({ type, sequence }) => ({ type, sequence })) };
  if (!legacy) {
    const rows = context.payments.map(item => ({ sequence: item.sequence, milestone: item.sequence === 101 ? 'ORDER' : 'RELEASE',
      title: item.title, description: `Description for ${item.title}`, amount: item.baseAmount, balance: item.baseAmount,
      paid: '0', credit: '0', status: item.advanceOnly ? 'UPCOMING' : 'DUE' }));
    context.schedule = { name: 'Project installments', rows, next: rows[0], initialSequence: 101,
      fullBalance: { amount: '255.59', sequences: rows.map(row => row.sequence) }, total: '255.59', paid: '0', balance: '255.59' };
    context.payments.forEach((item, index) => { item.description = rows[index].description; });
  }
  let quoteState, lastRequest, checkoutError;
  const quoteFor = request => mockPaymentQuote(request, {
    schedule: context.schedule, payments: context.payments ?? (context.payment ? [context.payment] : []),
    checkouts: context.checkouts,
  });
  const withQuote = payment => payment && ({ ...payment, quote: payment.quote === undefined
    ? quoteFor({ items: [{ type: payment.type, sequence: payment.sequence }] }) : payment.quote });
  const mocks = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    react: { useState(initial) { const slot = index++; if (!(slot in state)) state[slot] = initial;
      return [state[slot], next => { const value = typeof next === 'function' ? next(state[slot]) : next;
        if (!Object.is(value, state[slot])) { state[slot] = value; dirty = true; } }]; },
      useEffect(effect, deps) { const slot = effectIndex++; const previous = effects[slot];
        if (!previous || deps.some((value, i) => !Object.is(value, previous[i]))) {
          effects[slot] = deps; pendingEffects.push(effect);
        }
      } },
    'next/navigation': { useRouter: () => ({ refresh() {} }) },
    'lucide-react': { CheckCircle2: 'Icon', CreditCard: 'Icon', Loader2: 'Icon', ShieldCheck: 'Icon' },
    sonner: { toast: { error(message) { if (!checkoutError) throw new Error(message); } } },
    '@/components/promotions/promotion-banner': { usePromotionExpired: () => false },
    '@/contexts/PortalLanguageContext': { usePortalLanguage: () => ({ locale }) },
    './estimate-fulfillment-summary': { EstimateFulfillmentSummary: 'FulfillmentSummary' },
    '@/components/payments/use-payment-quote': { usePaymentQuote(request) {
      lastRequest = request;
      return { quote: quoteFor(request), loading: false, error: null, refresh() {}, ...quoteState };
    } },
    '@/components/payments/payment-schedule': { PaymentScheduleView: 'Schedule' },
    '@/app/api/payments.api': { createPublicCheckoutSession: async (...args) => {
      checkout = args;
      if (checkoutError) throw checkoutError;
      return { url: '/test-checkout' };
    } },
    '@/components/ui/button': { Button: 'Button' }, '@/components/ui/checkbox': { Checkbox: 'Checkbox' },
    '@/components/ui/input': { Input: 'Input' },
    '@/lib/formatters': { formatMoney: value => `$${Number(value).toFixed(2)}` },
  };
  for (const relative of ['lib/first-payment-expiry.ts', 'lib/custom-payment.ts', 'lib/payment-plan-language.ts',
    'lib/estimate-payment-language.ts', 'components/payments/custom-payment-amount.tsx']) {
    const filename = path.resolve(__dirname, '../src', relative);
    const exported = {};
    const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename, compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
    } }).outputText;
    new Function('require', 'exports', compiled)(name => { assert.ok(name in mocks, name); return mocks[name]; }, exported);
    mocks[`@/${relative.replace(/\.tsx?$/, '')}`] = exported;
  }
  const exported = {};
  new Function('require', 'exports', source)(name => { if (!(name in mocks)) throw new Error(`Missing test dependency: ${name}`); return mocks[name]; }, exported);
  const render = () => {
    let node, renders = 0;
    do {
      assert.ok(renders++ < 10, 'Effects settle without a render loop');
      index = 0; effectIndex = 0; pendingEffects = []; dirty = false;
      node = exported.PublicEstimatePaymentCard({ token: 'test', agreementId: 'agreement',
        context: { projectFullBalance: publicProjectBalance(context), ...context,
          payments: context.payments?.map(withQuote), payment: withQuote(context.payment) } });
      pendingEffects.forEach(effect => effect());
    } while (dirty);
    return node;
  };
  const expand = node => typeof node?.type === 'function' && node.type.name === 'CustomPaymentAmount' ? node.type(node.props) : node;
  const all = (node, predicate) => !node || typeof node !== 'object' ? [] : Array.isArray(node)
    ? node.flatMap(child => all(child, predicate)) : node !== expand(node) ? all(expand(node), predicate)
      : [...(predicate(node) ? [node] : []), ...all(node.props?.children, predicate)];
  const text = node => !node ? '' : typeof node !== 'object' ? String(node) : Array.isArray(node) ? node.map(text).join('')
    : node !== expand(node) ? text(expand(node)) : text(node.props?.children);
  const button = label => { const b = all(render(), n => n.type === 'Button').find(n => text(n) === label); assert.ok(b, `Button ${label} found`); return b; };
  const checkboxes = () => all(render(), n => n.type === 'Checkbox' && n.props['aria-label']?.startsWith('Pay '));
  const toggle = (label, value) => { const box = checkboxes().find(n => n.props['aria-label'] === `Pay ${label}`); assert.ok(box); assert.equal(Boolean(box.props.disabled), false); box.props.onCheckedChange(value); };
  return { render, text, button, checkboxes, toggle, context, all,
    setQuoteState(value) { quoteState = value; }, quoteRequest: () => lastRequest,
    setCheckoutError(value) { checkoutError = value; },
    setLanguage(value) { locale = value; },
    customInput(value) { const input = all(render(), node => node.type === 'Input' && node.props['aria-label'] === 'Custom payment amount')[0]; assert.ok(input); input.props.onChange({ target: { value } }); },
    update(next) { context = next; }, checkout: () => checkout };
}
const flush = async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); };

test('payment quote hook debounces custom amounts, discards stale results, retries and resets', async () => {
  const filename = path.resolve(__dirname, '../src/components/payments/use-payment-quote.ts');
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  let index, deps, cleanup, timer;
  const state = [], calls = [];
  const react = {
    useState(initial) {
      const i = index++;
      if (!(i in state)) state[i] = initial;
      return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next; }];
    },
    useEffect(effect, next) {
      if (!deps || deps.some((value, i) => !Object.is(value, next[i]))) {
        cleanup?.(); cleanup = effect(); deps = next;
      }
    },
  };
  const mocks = { react, '@/app/api/payments.api': {
    previewPayment: input => new Promise((resolve, reject) => calls.push({ input, resolve, reject })),
  } };
  const exported = {};
  new Function('require', 'exports', 'setTimeout', 'clearTimeout', compiled)(name => mocks[name], exported,
    (fire, delay) => { assert.ok(!timer); return timer = { fire, delay }; },
    id => { if (id === timer) timer = null; });
  const render = (input, revision) => { index = 0; return exported.usePaymentQuote(input, revision); };
  const advance = delay => {
    assert.equal(timer.delay, delay);
    const { fire } = timer; timer = null; void fire();
  };
  const custom = { token: 'public-test', customAmount: 40, expectedBalance: 150 };
  const privateRequest = { estimateId: 1, type: 'INSTALLMENT', sequences: [1] };
  assert.equal(render(null).loading, false);
  assert.equal(render({ ...custom, customAmount: 4 }).loading, true);
  assert.equal(render(custom).quote, null);
  assert.equal(calls.length, 0);
  advance(300);
  assert.deepEqual(calls[0].input, custom);
  assert.equal(render(privateRequest).loading, true);
  advance(0);
  assert.deepEqual(calls[1].input, privateRequest);
  const current = mockPaymentQuote(privateRequest, { amount: 50 });
  calls[1].resolve(current); await flush();
  calls[0].resolve(mockPaymentQuote(privateRequest, { amount: 40 })); await flush();
  assert.equal(render({ ...privateRequest }).quote, current);
  assert.equal(render(privateRequest, 'new').quote, null);
  advance(0);
  const error = new Error('Preview unavailable');
  calls[2].reject(error); await flush();
  const failed = render(privateRequest, 'new');
  assert.equal(failed.error, error); assert.equal(failed.quote, null);
  failed.refresh(); assert.equal(render(privateRequest, 'new').loading, true);
  advance(0); calls[3].resolve(current); await flush();
  assert.equal(render(privateRequest, 'new').quote, current);
  const malformed = { ...current, totalAmount: 'NaN' };
  assert.equal(render(privateRequest, 'invalid').loading, true);
  advance(0); calls[4].resolve(malformed); await flush();
  assert.equal(render(privateRequest, 'invalid').quote, null);
  assert.ok(render(privateRequest, 'invalid').error);
  const creditRequest = { ...privateRequest, applyAccountCredit: true };
  const applied = { ...current, accountCreditApplied: '42.59', amountBeforeCredit: '50.00',
    baseAmount: '7.41', totalAmount: '7.41' };
  for (const [request, quote, valid] of [
    [creditRequest, current, false], // Never silently fall back to charging the full amount.
    [privateRequest, applied, false],
    [creditRequest, { ...applied, accountCreditApplied: 'NaN' }, false],
    [creditRequest, { ...applied, amountBeforeCredit: undefined }, false],
    [creditRequest, applied, true],
    [privateRequest, { ...applied, checkoutStarted: true }, true],
    [{ ...privateRequest, manual: true }, { ...applied, checkoutStarted: true }, false],
    [{ token: 'public-test' }, { ...applied, checkoutStarted: true }, false],
  ]) {
    const revision = String(calls.length);
    assert.equal(render(request, revision).quote, null);
    advance(0);
    calls.at(-1).resolve(quote); await flush();
    assert.equal(render(request, revision).quote, valid ? quote : null);
    assert.equal(Boolean(render(request, revision).error), !valid);
  }
  assert.equal(render(null).quote, null);
  assert.equal(render(privateRequest, 'new').quote, null);
  cleanup?.();
  assert.equal(timer, null);
});
const acceptances = f => f.all(f.render(), n => n.type === 'Checkbox' && !n.props['aria-label']);
function addIndependent(f, type = 'EXTRA', title = 'Separate extra') {
  const item = { ...f.context.payments[0], type, sequence: 1, title, description: 'Independent charge description', baseAmount: '20.00' };
  f.context.payments.push(item);
  f.context.fullBalance.amount = '275.59'; f.context.fullBalance.items.push({ type, sequence: 1 });
  return item;
}
test('default shows only schedule.next title, description and amount without installment checkboxes', () => {
  const f = fixture(); const text = f.text(f.render());
  assert.equal(f.checkboxes().length, 0); assert.match(text, /Next paymentAdditional initial paymentDescription for Additional initial payment/);
  assert.match(text, /Payment total\$98.26/); assert.doesNotMatch(text, /Original release|Additional release/);
  assert.equal(f.button('Pay next installment').props.disabled, false);
});
test('the public card renders the server cent and submits its confirmation without using a local fee formula', async () => {
  const f = fixture();
  const item = { type: 'INSTALLMENT', sequence: 101 };
  const quote = { items: [{ ...item, baseAmount: '100.50', remaining: '0.00' }],
    baseAmount: '100.50', surchargePercent: '3.0000', surchargeAmount: '3.02', totalAmount: '103.52',
    confirmation: 'a'.repeat(64), checkoutStarted: false };
  Object.assign(f.context.payments[0], { ...quote, quote });
  f.context.schedule.next.balance = '100.50';
  const text = f.text(f.render());
  assert.match(text, /Payment total\$103\.52/);
  assert.match(text, /\$100\.50.*\$3\.02/);
  assert.ok(!f.quoteRequest());
  f.button('Pay next installment').props.onClick(); await flush();
  assert.deepEqual(f.checkout()[6], { items: [item], expectedBalance: 100.5 });
  assert.equal(f.checkout()[9], quote.confirmation);
});
test('a stale public quote is replaced even if the agreement retains its original context', async () => {
  const f = fixture();
  f.setCheckoutError({ status: 409, code: 'PAYMENT_QUOTE_CHANGED' });
  await f.button('Pay next installment').props.onClick();
  const quote = { items: [{ type: 'INSTALLMENT', sequence: 101, baseAmount: '98.26', remaining: '0.00' }],
    baseAmount: '98.26', surchargePercent: '3.0000', surchargeAmount: '2.95', totalAmount: '101.21',
    confirmation: 'b'.repeat(64), checkoutStarted: false };
  f.setQuoteState({ quote });
  assert.match(f.text(f.render()), /Payment total\$101\.21/);
  assert.equal(f.quoteRequest().token, 'test');
  f.setCheckoutError(null);
  await f.button('Pay next installment').props.onClick();
  assert.equal(f.checkout()[9], quote.confirmation);
});
test('a public payment option without an embedded quote requests just the authorized token and selection', async () => {
  const f = fixture();
  f.context.payments[0].quote = null;
  const expected = { items: [{ type: 'INSTALLMENT', sequence: 101 }], expectedBalance: 98.26 };
  f.button('Pay next installment').props.onClick(); await flush();
  assert.deepEqual(f.quoteRequest(), { token: 'test', ...expected });
  assert.deepEqual(f.checkout()[6], expected);
  assert.equal(f.checkout()[9], mockPaymentQuote(expected, f.context).confirmation);
});
test('no late, partial or failed public preview can fall back to an unconfirmed total', async () => {
  const f = fixture();
  f.button('Pay full balance').props.onClick();
  assert.match(f.text(f.render()), /Payment total\$255\.59/);
  for (const state of [{ loading: true }, { error: new Error('Preview unavailable') }]) {
    f.setQuoteState({ quote: null, ...state });
    const rendered = f.render();
    assert.doesNotMatch(f.text(rendered), /Payment total\$/);
    const button = f.all(rendered, node => node.type === 'Button').at(-1);
    assert.equal(button.props.disabled, true);
    button.props.onClick(); await flush();
    assert.equal(f.checkout(), null);
  }
});
test('a custom quote uses the server allocation, total, and confirmation for this amount', async () => {
  const f = fixture();
  const request = { token: 'test', customAmount: 150, expectedBalance: 255.59 };
  const quote = mockPaymentQuote(request, { ...f.context, surchargePercent: 3 });
  f.setQuoteState({ quote });
  f.button('Pay another amount').props.onClick();
  f.customInput('150');
  const text = f.text(f.render());
  assert.match(text, /Payment total\$154\.50/);
  assert.match(text, /\$98\.26.*\$51\.74.*\$7\.33/);
  assert.deepEqual(f.quoteRequest(), request);
  f.button('Continue to payment').props.onClick(); await flush();
  assert.equal(f.checkout()[9], quote.confirmation);
  assert.deepEqual(f.checkout()[7], { customAmount: 150, expectedBalance: 255.59 });
});
test('a public checkout in progress keeps the saved processing fee and total', async () => {
  const f = fixture();
  f.context.checkouts = [{ items: [{ type: 'INSTALLMENT', sequence: 101 }], baseAmount: '98.26',
    surchargePercent: '3.0000', surchargeAmount: '2.95', totalAmount: '101.21' }];
  assert.match(f.text(f.render()), /Payment total\$101\.21/);
  f.button('Resume payment').props.onClick(); await flush();
  assert.equal(f.checkout()[9], mockPaymentQuote(f.checkout()[6], f.context).confirmation);
});
test('several due rows still pay only schedule.next rather than the first option or all due rows', async () => {
  const f = fixture(); f.context.payments[1].advanceOnly = false;
  f.context.schedule.next = { ...f.context.schedule.rows[1], status: 'DUE' };
  f.button('Pay next installment').props.onClick(); await flush();
  assert.deepEqual(f.checkout()[6], { items: [{ type: 'INSTALLMENT', sequence: 2 }], expectedBalance: 59.07 });
  assert.equal(f.checkout()[5], undefined); assert.equal(f.checkout()[7], undefined);
});
test('full project review includes future installments read-only and returns to the next payment', () => {
  const f = fixture(); f.button('Pay full balance').props.onClick();
  const text = f.text(f.render()); assert.match(text, /Full project balance/);
  assert.match(text, /Included project installments.*Additional initial payment.*Original release.*Additional release/);
  assert.match(text, /Payment total\$255.59/); assert.equal(f.checkboxes().length, 0);
  f.button('Back to next payment').props.onClick();
  assert.match(f.text(f.render()), /Payment total\$98.26/); assert.ok(f.button('Pay next installment'));
});
test('full project sends the protected approved balance, excluding public delivery and extra totals', async () => {
  const f = fixture(); addIndependent(f); addIndependent(f, 'DELIVERY', 'Delivery');
  f.button('Pay full balance').props.onClick(); f.button('Continue to payment').props.onClick(); await flush();
  assert.equal(f.checkout()[4], undefined); assert.equal(f.checkout()[5], undefined); assert.equal(f.checkout()[6], undefined);
  assert.deepEqual(f.checkout()[7], { customAmount: 255.59, expectedBalance: 255.59 });
  assert.deepEqual(f.quoteRequest(), { token: 'test', customAmount: 255.59, expectedBalance: 255.59 });
  assert.equal(f.checkout()[9], mockPaymentQuote(f.quoteRequest(), f.context).confirmation);
});
test('missing project options do not produce an incomplete full balance review', () => {
  const f = fixture(); f.context.payments.pop();
  assert.equal(f.all(f.render(), n => n.type === 'Button').some(n => f.text(n) === 'Pay full balance'), false);
});
test('a changed schedule discards the previous full review instead of charging stale amounts', () => {
  const f = fixture(); f.button('Pay full balance').props.onClick();
  const updated = clone(f.context); updated.schedule.fullBalance.amount = '256.59'; updated.payments[0].baseAmount = '99.26';
  updated.schedule.next.balance = '99.26'; f.update(updated);
  assert.doesNotMatch(f.text(f.render()), /Included project installments/); assert.match(f.text(f.render()), /Payment total\$99.26/);
  assert.ok(f.button('Pay next installment'));
});
test('future payments cannot be selected individually when no installment is currently due', () => {
  const f = fixture(); f.context.schedule.next = null; f.context.payments.forEach(item => { item.advanceOnly = true; });
  assert.match(f.text(f.render()), /No project payment is currently due/); assert.equal(f.checkboxes().length, 0);
  assert.equal(f.all(f.render(), n => n.type === 'Button').some(n => f.text(n) === 'Pay next installment'), false);
  assert.ok(f.button('Pay full balance')); assert.ok(f.button('Pay another amount'));
});
test('legacy upcoming options are not selectable one by one or mistaken for a due payment', () => {
  const f = fixture(true); assert.equal(f.checkboxes().length, 0);
  assert.equal(f.all(f.render(), n => n.type === 'Button').length, 0);
});
for (const type of ['MATERIAL', 'INSTALLATION', 'PERMIT']) {
  test(`legacy ${type} uses the first due option and retains revision blocking`, async () => {
    const f = fixture(); const payment = { ...f.context.payments[0], type };
    const context = { enabled: true, status: 'due', payment, materialRevisionPending: true };
    f.update(context); assert.equal(f.button('Continue to payment').props.disabled, true);
    f.button('Continue to payment').props.onClick(); assert.equal(f.checkout(), null);
    context.materialRevisionPending = false; f.button('Continue to payment').props.onClick(); await flush();
    assert.deepEqual(f.checkout()[6], { items: [{ type, sequence: 101 }], expectedBalance: 98.26 });
  });
}
test('legacy deposit preserves its signature exemption and explicit deposit acceptance', async () => {
  const f = fixture(); const payment = { ...f.context.payments[0], type: 'INSTALLATION_DEPOSIT', requiresTerms: true, terms: 'Deposit is non-refundable.' };
  f.update({ enabled: true, status: 'due', payment, agreement: { required: true, satisfied: false } });
  assert.equal(f.button('Continue to payment').props.disabled, true); acceptances(f)[0].props.onCheckedChange(true);
  assert.equal(f.button('Continue to payment').props.disabled, false); f.button('Continue to payment').props.onClick(); await flush();
  assert.equal(f.checkout()[1], true); assert.equal(f.checkout()[6].items[0].type, 'INSTALLATION_DEPOSIT');
});
test('a required deposit remains payable when a schedule exists but its next installment is not yet offered', async () => {
  const f = fixture(); f.context.payments = [{ ...f.context.payments[0], type: 'INSTALLATION_DEPOSIT', title: 'Installation deposit', requiresTerms: true, terms: 'Deposit terms.' }];
  f.context.agreement.satisfied = false;
  assert.match(f.text(f.render()), /Next paymentInstallation deposit/);
  assert.equal(f.button('Continue to payment').props.disabled, true); acceptances(f)[0].props.onCheckedChange(true);
  f.button('Continue to payment').props.onClick(); await flush();
  assert.equal(f.checkout()[6].items[0].type, 'INSTALLATION_DEPOSIT'); assert.equal(f.checkout()[1], true);
});
test('required agreement blocks next, full and custom project payments', () => {
  const f = fixture(); f.context.agreement.satisfied = false;
  assert.equal(f.button('Pay next installment').props.disabled, true); f.button('Pay next installment').props.onClick();
  f.button('Pay full balance').props.onClick(); assert.equal(f.button('Continue to payment').props.disabled, true);
  f.button('Continue to payment').props.onClick(); f.button('Pay another amount').props.onClick(); f.customInput('1');
  assert.equal(f.button('Continue to payment').props.disabled, true); f.button('Continue to payment').props.onClick(); assert.equal(f.checkout(), null);
});
for (const source of ['context', 'schedule']) {
  test(`revision from ${source} blocks next and full and clears a previous full choice`, () => {
    const f = fixture(); f.button('Pay full balance').props.onClick();
    const target = source === 'context' ? f.context : f.context.schedule; target.materialRevisionPending = true;
    assert.equal(f.button('Pay next installment').props.disabled, true); assert.equal(f.button('Pay full balance').props.disabled, true);
    f.button('Pay next installment').props.onClick(); f.button('Pay full balance').props.onClick(); assert.equal(f.checkout(), null);
    target.materialRevisionPending = false; assert.equal(f.button('Pay next installment').props.disabled, false);
    assert.doesNotMatch(f.text(f.render()), /Included project installments/);
  });
}
test('next zero balance remains confirmable and keeps order-review and revision guards', async () => {
  const f = fixture(); f.context.payments[0].baseAmount = '0.00'; f.context.schedule.next.balance = '0.00';
  assert.equal(f.button('Confirm order').props.disabled, false); f.context.schedule.requiresOrderReview = true;
  assert.ok(f.button('Submit for order review')); f.context.materialRevisionPending = true;
  assert.equal(f.button('Submit for order review').props.disabled, true); f.button('Submit for order review').props.onClick(); assert.equal(f.checkout(), null);
  f.context.materialRevisionPending = false; f.button('Submit for order review').props.onClick(); await flush();
  assert.deepEqual(f.checkout()[6], { items: [{ type: 'INSTALLMENT', sequence: 101 }], expectedBalance: 0 });
});
test('pending checkout must match both amount and exact items before resuming', () => {
  const f = fixture(); f.context.checkouts = [{ items: [{ type: 'INSTALLMENT', sequence: 101 }, { type: 'INSTALLMENT', sequence: 2 }], baseAmount: '157.33', totalAmount: '157.33', surchargeAmount: '0' }];
  assert.ok(f.button('Pay next installment'));
  f.context.checkouts.push({ items: [{ type: 'INSTALLMENT', sequence: 101 }], baseAmount: '98.26', totalAmount: '98.26', surchargeAmount: '0' });
  assert.ok(f.button('Resume payment')); f.context.materialRevisionPending = true;
  assert.equal(f.button('Resume payment').props.disabled, true); f.button('Resume payment').props.onClick(); assert.equal(f.checkout(), null);
});
test('City Fee consent is required, disabled by revision and invalidated when the fee changes', () => {
  const f = fixture(); f.context.payments[0].requiresCityFeeAcceptance = true; f.context.payments[0].cityFeeAmount = '10.00';
  f.context.materialRevisionPending = true; assert.equal(acceptances(f)[0].props.disabled, true);
  acceptances(f)[0].props.onCheckedChange(true); assert.equal(acceptances(f)[0].props.checked, false);
  f.context.materialRevisionPending = false; assert.equal(f.button('Pay next installment').props.disabled, true);
  acceptances(f)[0].props.onCheckedChange(true); assert.equal(f.button('Pay next installment').props.disabled, false);
  f.context.payments[0].cityFeeAmount = '11.00'; assert.equal(f.button('Pay next installment').props.disabled, true);
});
test('full review retains City Fee acceptance for included project installments', async () => {
  const f = fixture(); f.context.payments[2].requiresCityFeeAcceptance = true; f.context.payments[2].cityFeeAmount = '98.26';
  f.button('Pay full balance').props.onClick(); assert.equal(f.button('Continue to payment').props.disabled, true);
  acceptances(f)[0].props.onCheckedChange(true); f.button('Continue to payment').props.onClick(); await flush();
  assert.equal(f.checkout()[3], true); assert.equal(f.checkout()[7].customAmount, 255.59);
});
for (const type of ['DELIVERY', 'EXTRA']) {
  test(`${type} is a separate action and never silently replaces a paused next installment`, async () => {
    const f = fixture(); addIndependent(f, type, 'Independent charge'); f.context.materialRevisionPending = true;
    assert.equal(f.button('Pay next installment').props.disabled, true);
    f.button('Pay Independent charge').props.onClick(); assert.equal(f.button('Continue to payment').props.disabled, false);
    assert.match(f.text(f.render()), /Payment total\$20.00/); f.button('Continue to payment').props.onClick(); await flush();
    assert.deepEqual(f.checkout()[6], { items: [{ type, sequence: 1 }], expectedBalance: 20 });
    assert.equal(f.checkout()[5], undefined); assert.equal(f.checkout()[7], undefined);
  });
}
test('returning from a separate charge restores the next installment and refresh drops a stale charge choice', () => {
  const f = fixture(); addIndependent(f); f.button('Pay Separate extra').props.onClick(); f.button('Back to next payment').props.onClick();
  assert.ok(f.button('Pay next installment')); f.button('Pay Separate extra').props.onClick();
  const updated = clone(f.context); updated.payments.at(-1).baseAmount = '25.00'; f.update(updated);
  assert.ok(f.button('Pay next installment')); assert.match(f.text(f.render()), /Payment total\$98.26/);
});
test('when next is null a delivery charge is not mislabeled as the next project installment', () => {
  const f = fixture(); f.context.schedule.next = null; addIndependent(f, 'DELIVERY', 'Delivery');
  f.context.payment = f.context.payments.at(-1);
  assert.match(f.text(f.render()), /No project payment is currently due/); assert.ok(f.button('Pay Delivery'));
  assert.equal(f.all(f.render(), n => n.type === 'Button').some(n => f.text(n) === 'Pay next installment'), false);
});
test('custom payment maximum and allocation exclude separate charges and reset when returning', async () => {
  const f = fixture(); addIndependent(f); f.button('Pay another amount').props.onClick(); f.customInput('260');
  assert.equal(f.button('Enter a valid amount').props.disabled, true); f.customInput('150');
  assert.match(f.text(f.render()), /How this payment will be applied.*Additional initial payment.*Original release/);
  f.button('Back to next payment').props.onClick(); assert.ok(f.button('Pay next installment'));
  f.button('Pay another amount').props.onClick(); assert.equal(f.button('Enter a valid amount').props.disabled, true);
  f.customInput('150'); f.button('Continue to payment').props.onClick(); await flush();
  assert.deepEqual(f.checkout()[7], { customAmount: 150, expectedBalance: 255.59 }); assert.equal(f.checkout()[6], undefined);
});
test('refund-review context without payable options shows no payment controls', () => {
  const f = fixture(); const context = clone(f.context); context.status = 'review'; context.payments = []; context.payment = null;
  context.schedule.refundReviewPending = true; context.schedule.fullBalance = null; f.update(context);
  assert.match(f.text(f.render()), /A refund is under review/); assert.equal(f.all(f.render(), n => n.type === 'Button').length, 0);
});
test('cancellation removes all payment controls including independent charges', () => {
  const f = fixture(); addIndependent(f); f.button('Pay full balance').props.onClick();
  f.update({ ...f.context, status: 'canceled', payment: null }); assert.match(f.text(f.render()), /This estimate has been canceled/);
  assert.equal(f.all(f.render(), n => n.type === 'Button' || n.type === 'Checkbox').length, 0); assert.equal(f.checkout(), null);
});
test('new public links require a dealer fulfillment choice while existing links continue unchanged', async () => {
  const f = fixture(); f.context.fulfillmentRequired = true;
  assert.equal(f.button('Pay next installment').props.disabled, true);
  f.button('Pay next installment').props.onClick(); await flush(); assert.equal(f.checkout(), null);
  assert.match(f.text(f.render()), /Contact your dealer/);
  f.setLanguage('es'); assert.match(f.text(f.render()), /Contacta a tu distribuidor/);
  f.context.fulfillment = { choice: 'PICKUP', deliveryTotal: null, revision: 'pickup-r1' };
  assert.equal(f.button('Pay next installment').props.disabled, false);
  f.button('Pay next installment').props.onClick(); await flush(); assert.equal(f.checkout()[8], 'pickup-r1');
});

test('public delivery summary uses the supplied saved charge without changing installment balances', () => {
  const f = fixture(); f.context.fulfillment = { choice: 'DELIVERY', deliveryTotal: '100.00', revision: 'delivery-r1' };
  f.context.projectTotalWithDelivery = '355.59';
  const summary = f.all(f.render(), node => node.type === 'FulfillmentSummary')[0];
  assert.equal(f.all(f.render(), node => node.type === 'Schedule')[0].props.separateDelivery, true);
  assert.deepEqual(summary.props.selection, f.context.fulfillment);
  assert.match(f.text(f.render()), /Payment today\$98\.26/);
  assert.match(f.text(f.render()), /Project total including delivery\$355\.59/);
  f.context.projectTotalWithDelivery = '355.60';
  assert.match(f.text(f.render()), /Project total including delivery\$355\.60/);
  f.context.projectTotalWithDelivery = '355.59';
  f.setLanguage('es'); assert.match(f.text(f.render()), /Pago de hoy\$98\.26/);
  assert.match(f.text(f.render()), /Total del proyecto con entrega\$355\.59/);
});

test('preexisting public installation accepts a null revision without blocking checkout', async () => {
  const f = fixture(); f.context.fulfillment = { choice: 'INSTALLATION', deliveryTotal: null, revision: null };
  assert.equal(f.button('Pay next installment').props.disabled, false);
  f.button('Pay next installment').props.onClick(); await flush();
  assert.equal(f.checkout()[8], undefined);
});

test('expired first payments show the update notice in both languages and never expose payment controls', () => {
  const f = fixture();
  const stale = '2020-01-01T00:00:00Z';
  for (const context of [
    { ...f.context, firstPaymentExpiresAt: stale },
    { ...f.context, firstPaymentExpiresAt: stale, payments: [{ ...f.context.payments[0], type: 'INSTALLATION_DEPOSIT', requiresTerms: true }] },
    { enabled: true, status: 'expired', payment: null, expirationReason: 'estimate' },
  ]) {
    f.update(context); f.setLanguage('en');
    assert.match(f.text(f.render()), /Ask your dealer for an updated estimate/);
    f.setLanguage('es'); assert.match(f.text(f.render()), /Pide a tu distribuidor/);
    assert.equal(f.all(f.render(), n => n.type === 'Button' || n.type === 'Checkbox').length, 0);
  }
  f.update({ enabled: true, status: 'expired', payment: null });
  assert.match(f.text(f.render()), /promoción venció/);
  f.update({ ...f.context, expiresAt: stale, firstPaymentExpiresAt: null });
  assert.equal(f.button('Pay next installment').props.disabled, false);
  assert.equal(f.checkout(), null);
});
test('a failed preview of a pending partial payment can retry after expiration without losing the session', () => {
  const f = fixture();
  f.context.firstPaymentExpiresAt = '2020-01-01T00:00:00Z';
  f.context.checkouts = [{ items: [{ type: 'INSTALLMENT', sequence: 101 }], baseAmount: '40.00', totalAmount: '40.00', surchargeAmount: '0' }];
  let attempts = 0;
  f.setQuoteState({ quote: null, error: new Error('Preview unavailable'), refresh() { attempts++; f.setQuoteState(undefined); } });
  const tree = f.render();
  assert.equal(f.all(tree, n => n.type === 'Button').length, 0);
  f.all(tree, n => n.props?.['aria-label'] === 'Retry')[0].props.onClick();
  assert.equal(attempts, 1);
  assert.equal(f.button('Resume payment').props.disabled, false);
});
test('after expiration only the exact public checkout can resume, including a partial amount', async () => {
  for (const baseAmount of ['98.26', '40.00', '255.59']) {
    const f = fixture();
    const items = (baseAmount === '255.59' ? f.context.payments : f.context.payments.slice(0, 1)).map(({ type, sequence }) => ({ type, sequence }));
    f.context.firstPaymentExpiresAt = '2020-01-01T00:00:00Z';
    f.context.checkouts = [{ items, baseAmount, totalAmount: baseAmount, surchargeAmount: '0' }];
    assert.match(f.text(f.render()), /already in progress/);
    assert.equal(f.all(f.render(), n => n.type === 'Button').length, 1);
    f.button('Resume payment').props.onClick(); await flush();
    if (baseAmount === '98.26') assert.deepEqual(f.checkout()[6], { items, expectedBalance: 98.26 });
    else assert.deepEqual(f.checkout()[7], { customAmount: Number(baseAmount), expectedBalance: 255.59 });
  }
});
test('the public deposit keeps its own terms and signature exemption when resumed', async () => {
  const f = fixture();
  const payment = { ...f.context.payments[0], type: 'INSTALLATION_DEPOSIT', requiresTerms: true, terms: 'Terms' };
  f.update({ enabled: true, status: 'due', payment, firstPaymentExpiresAt: '2020-01-01T00:00:00Z',
    agreement: { required: true, satisfied: false },
    checkouts: [{ items: [{ type: payment.type, sequence: payment.sequence }], baseAmount: payment.baseAmount, totalAmount: payment.baseAmount }] });
  assert.equal(f.button('Resume payment').props.disabled, true);
  acceptances(f)[0].props.onCheckedChange(true);
  f.button('Resume payment').props.onClick(); await flush();
  assert.equal(f.checkout()[1], true);
});
module.exports = { fixture, mockPaymentQuote };
if (require.main === module) (async () => {
  global.window = { location: { href: '' } };
  global.fetch = () => { throw new Error('Network forbidden in public payment tests'); };
  let failures = 0;
  for (const { name, run } of tests) {
    try { await run(); console.log(`PASS ${name}`); } catch (error) { failures++; console.error(`FAIL ${name}`, error); }
  }
  console.log(`${tests.length - failures}/${tests.length} isolated component tests passed (simulated React and API).`);
  if (failures) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
