// Render both routes and submit the real form handlers with fictional accounts and a local API double.
// Add --browser to exercise the native disclosures on the rendered personal page.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const runtime = require('react/jsx-runtime');
const { renderToStaticMarkup } = require('react-dom/server');

const at = '2026-12-07T17:00:00Z';
const dealer = { beneficiary: 'DEALER', userId: 74, earned: '29.40', expenses: '0.00', paid: '10.00', balance: '19.40', carryforward: '0.00' };
const summary = { earned: '29.40', expenses: '0.00', paid: '10.00', payable: '19.40', carryforward: '0.00' };
const payout = { ...dealer, id: 1, createdAt: at, amount: '10.00', reference: 'receipt-10', recordedById: 77 };
const personal = { summary, expensesAvailable: true, expenses: [], balances: [dealer], payouts: [payout], hasMore: true,
  orders: [
    { estimateId: 12, estimateNumber: '191069', orderNumber: null, status: 'PROVISIONAL', amount: '0.00', charges: [] },
    { estimateId: 11, estimateNumber: '191070', orderNumber: 'ORD-1032', status: 'PROVISIONAL', amount: '0.00', charges: [] },
    { estimateId: 10, estimateNumber: '191060', orderNumber: 'ORD-1025', status: 'SETTLED', amount: '29.40', charges: [
      { effectiveAt: '2026-12-07T17:21:00Z', amount: '24.01', movements: [
        { id: 14, kind: 'RECOGNITION', createdAt: '2026-12-07T17:21:00Z', amount: '24.61' },
        { id: 15, kind: 'ADJUSTMENT', createdAt: '2026-12-08T17:00:00Z', amount: '-0.60' },
      ] },
      { effectiveAt: at, amount: '5.39', movements: [{ id: 13, kind: 'RECOGNITION', createdAt: at, amount: '5.39' }] },
    ] },
    { estimateId: 9, estimateNumber: '191050', orderNumber: 'ORD-1024', status: 'SETTLED', amount: '0.00', charges: [
      { effectiveAt: at, amount: '0.00', movements: [
        { id: 11, kind: 'RECOGNITION', createdAt: at, amount: '8.12' },
        { id: 12, kind: 'REFUND', createdAt: '2026-12-08T17:00:00Z', amount: '-8.12' },
      ] },
    ] },
  ] };
const shares = { material: '100.00', installation: '7.00', impactPlus: '57.00', yadriel: '25.00',
  anthony: '25.00', dealer: '29.40', subdealer: '0.00' };
const charge = { ...shares, stripeChargeId: 'ch_example', estimateId: 9, effectiveAt: at, status: 'PROVISIONAL',
  reason: 'REAL_COST_PENDING', order: { planVersion: 1 }, authenticSubtotal: '50.00',
  evidence: { receiptIds: [120], factoryCost: '83.00' } };
const cutoff = '2026-12-07T05:00:00.000Z';
const initialRules = { materialImpactBps: 5000, materialAuthenticBps: 5000, authenticYadrielBps: 5000,
  authenticAnthonyBps: 5000, installationImpactBps: 10000 };
const currentPlan = { id: 1, version: 1, effectiveAt: cutoff, validatedAt: at, enabled: true,
  yadrielUserId: 92, anthonyUserId: 93, displayRules: initialRules,
  materialImpactBps: 5000, authenticYadrielBps: 5000, installationImpactBps: 10000 };
const expense = { id: 23, scope: 'SHARED', date: '2026-12-07', concept: 'Fixture mileage', amount: '20.01', recordedById: 77,
  allocations: [{ beneficiary: 'IMPACT_PLUS', userId: null, amount: '5.00' }, { beneficiary: 'YADRIEL', userId: 92, amount: '7.51' },
    { beneficiary: 'ANTHONY', userId: 93, amount: '7.50' }] };
const admin = { expensesAvailable: true, expenses: [expense], cutoffAt: cutoff, recoveryIncomplete: true, pendingCount: 1, pendingCaptures: [{
  stripeChargeId: 'ch_waiting', estimateId: 51, effectiveAt: cutoff, estimate: { number: 'EST51', order: null } }],
  receiptReviews: [{ receiptId: 88, stripeChargeId: null, reason: 'RECEIPT_IDENTITY' }], receiptReviewCount: 1,
  unverifiedPayments: [{ paymentId: 87, estimateId: 52, stripeReference: 'pi_unverified_fixture' }],
  plans: [currentPlan], captures: [charge], balances: [dealer], summary, payouts: [payout],
  entries: [{ ...shares, id: 11, revision: 2, stripeChargeId: charge.stripeChargeId, kind: 'ADJUSTMENT',
    createdAt: at, capture: { estimateId: 9, effectiveAt: at }, evidence: charge.evidence },
    { id: 10, revision: 1, stripeChargeId: charge.stripeChargeId, kind: 'REVIEW', createdAt: at, evidence: {},
      impactPlus: '0.00', yadriel: '0.00', anthony: '0.00', dealer: '0.00', subdealer: '0.00' }], hasMore: true };
const draft = { id: 5, revision: 2, yadrielUserId: 93, anthonyUserId: 92, materialImpactBps: 6000,
  authenticYadrielBps: 2500, installationImpactBps: 10000 };
const editor = { drafts: [draft], initialRules, latestPublishedPlanId: 1, firstConfirmedPlanId: 1, accounts: [
  { id: 92, username: 'first-example', firstName: 'Example', lastName: 'One', role: 'admin' },
  { id: 93, username: 'second-example', firstName: 'Example', lastName: 'Two', role: 'admin' },
] };

function assertNoDraftWorkflow(markup) {
  const text = markup.replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(text, /\b(?:drafts?|borrador(?:es)?|edit|editar|new version|nueva versión|publish|publicar)\b/i);
}

function fixture(locale) {
  let role = 'admin', access = false, cursor = 0, fail = false, refreshes = 0, keys = 0;
  const state = [], requests = [], submitted = [], controls = new Map(), cache = new Map();
  const remember = fn => (type, props, key) => {
    if (['form', 'select', 'input'].includes(type)) controls.set(type + (props.type ?? ''), props);
    if (type === 'form' && props['aria-label']) controls.set(props['aria-label'], props);
    if (type === 'fieldset' && props.onChange) controls.set('expenseFields', props);
    if (props?.name) controls.set(props.type === 'radio' ? props.value : props.name, props);
    return fn(type, props, key);
  };
  const mocks = {
    react: {
      useState(initial) {
        const i = cursor++;
        if (!(i in state)) state[i] = initial;
        return [state[i], next => { state[i] = next; }];
      },
      useRef(initial) { const i = cursor++; return state[i] ??= { current: initial }; },
    },
    'react/jsx-runtime': { ...runtime, jsx: remember(runtime.jsx), jsxs: remember(runtime.jsxs) },
    'lucide-react': require('lucide-react'),
    'next/link': ({ prefetch, ...props }) => React.createElement('a', props),
    'next/navigation': { notFound() { throw Error('not found'); }, useRouter: () => ({ refresh() { refreshes++; } }) },
    '@/contexts/PortalLanguageContext': { usePortalLanguage: () => ({ locale }) },
    '@/components/ui/input': { Input: 'input' },
    '@/components/ui/button': { Button: props => {
      if (typeof props.children === 'string') controls.set(props.children, props);
      return React.createElement('button', { disabled: props.disabled, type: props.type }, props.children);
    } },
    '@/components/ui/table': { Table: 'table', TableHeader: 'thead', TableHead: 'th', TableBody: 'tbody', TableRow: 'tr', TableCell: 'td' },
    '@/lib/session': { getCurrentUser: async () => role && { id: 74, role: { name: role } } },
    '@/lib/factory-payments': { newFactoryPaymentRequestId: () => 'fixture-' + (++keys) },
    '@/app/api/_base': { isApiError: error => Boolean(error?.status) },
    '@/app/api/company-profits.api': {
      getMyEarningsAccess: async () => { requests.push(['access']); return { canViewMyEarnings: access }; },
      getMyEarnings: async page => {
        requests.push(['me', page]);
        if (fail) throw fail;
        return personal;
      },
      getProfitAdmin: async page => { requests.push(['admin', page]); return admin; },
      getProfitPayoutHistory: async (beneficiary, userId, page) => {
        requests.push(['account', beneficiary, userId, page]);
        return { account: { beneficiary, userId: Number(userId) }, owner: { firstName: 'Example', lastName: 'One' },
          balances: [{ beneficiary, userId: Number(userId), earned: '10.00', expenses: '7.51', paid: '0.00', balance: '2.49', carryforward: '0.00' }],
          summary: { earned: '10.00', expenses: '7.51', paid: '0.00', payable: '2.49', carryforward: '0.00' },
          expensesAvailable: true, expenses: [{ id: 23, beneficiary, date: expense.date, concept: expense.concept, amount: '7.51' }],
          payouts: [], hasMore: false };
      },
      getProfitPlanEditor: async () => { requests.push(['editor']); return editor; },
      saveProfitAccounts: async data => {
        submitted.push(['accounts', data]);
        if (fail) throw fail === true ? Error('simulated timeout') : fail;
        return { ...currentPlan, ...data };
      },
      previewProfitExpense: async data => {
        submitted.push(['preview', data]);
        if (fail) throw fail;
        return { ...data, allocations: expense.allocations, oddCentBeneficiary: 'YADRIEL' };
      },
      recordProfitExpense: async data => {
        submitted.push(['expense', data]);
        if (fail) throw fail;
        return expense;
      },
      recordProfitPayout: async data => { submitted.push(data); if (fail) throw Error('simulated timeout'); },
    },
  };
  const src = path.resolve(__dirname, '../src');
  function load(file) {
    if (cache.has(file)) return cache.get(file);
    const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
    }).outputText;
    const exports = {};
    new Function('exports', 'require', compiled)(exports, id => {
      if (id in mocks) return mocks[id];
      const base = id.startsWith('@/') ? path.join(src, id.slice(2)) : path.resolve(path.dirname(file), id);
      return load(base + '.tsx');
    });
    cache.set(file, exports);
    return exports;
  }
  const adminPage = load(path.join(src, 'app/settings/(write)/company-profits/page.tsx')).default;
  const ownPage = load(path.join(src, 'app/my-earnings/page.tsx')).default;
  const { PlanPanel } = load(path.join(src, 'components/company-profits/plan-panel.tsx'));
  const { EarningsSummary, MyEarnings } = load(path.join(src, 'components/company-profits/statement.tsx'));
  const { RecordExpense } = load(path.join(src, 'components/company-profits/expenses.tsx'));
  return { requests, submitted, controls, PlanPanel, EarningsSummary, MyEarnings, RecordExpense,
    session(next, allowed = false) { role = next; access = allowed; }, fail(next) { fail = next; }, refreshes: () => refreshes,
    page(which, page = '1', filter = {}) { return (which === 'admin' ? adminPage : ownPage)({ searchParams: Promise.resolve({ page, ...filter }) }); },
    render(element) { cursor = 0; controls.clear(); return renderToStaticMarkup(element); },
    change(name, value) { controls.get(name).onChange({ target: { value } }); },
    submit(label = 'form') { return controls.get(label).onSubmit({ preventDefault() {} }); },
  };
}

async function checkOrderDetails() {
  const css = path.resolve(__dirname, '../src/app/globals.css');
  const styles = await require('postcss')([require('@tailwindcss/postcss')()]).process(
    fs.readFileSync(css, 'utf8').replace('@import "tailwindcss";',
      '@import "tailwindcss" source(none);\n@source "../components/company-profits";\n@source "../components/ui";'), { from: css });
  const puppeteer = require('../../backend/node_modules/puppeteer');
  const browser = await puppeteer.launch({ headless: 'shell', pipe: true, args: ['--disable-background-networking'] });
  try {
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on('request', request => request.abort());
    for (const locale of ['en', 'es']) {
      const f = fixture(locale), es = locale === 'es';
      f.session('dealer', true);
      const html = f.render(await f.page('own'));
      for (const width of [375, 1280]) {
        await page.setViewport({ width, height: 900 });
        await page.setContent('<!doctype html><html lang="' + locale + '"><body>' + html + '</body></html>');
        await page.addStyleTag({ content: styles.css });
        const rows = await page.$$eval('main > section > ul > li', items => items.map(item => item.innerText));
        assert.equal(rows.length, 4);
        assert.equal(await page.$('main details[open]'), null);
        assert(rows[0].includes(es ? 'Estimado #191069' : 'Estimate #191069'));
        assert(rows[1].includes('ORD-1032'));
        for (const row of rows.slice(0, 2)) {
          assert(row.includes(es ? 'Pendiente' : 'Pending'));
          assert(row.includes('—') && !row.includes('$0.00'));
        }
        assert.match(rows[2], /ORD-1025[\s\S]*\$29\.40/);
        assert.match(rows[3], /ORD-1024[\s\S]*\$0\.00/);
        const buttons = await page.$$('main > section summary');
        assert.equal(buttons.length, 2);
        await buttons[0].click();
        const details = 'main > section details[open]';
        const charges = await page.$$eval(details + ' > ul > li', items => items.map(item => item.innerText));
        assert.equal(charges.length, 2);
        assert(charges.every(label => label.includes(es ? 'Cobro' : 'Charge')));
        for (const label of ['$24.01', '$24.61', '-$0.60', es ? 'Ajuste' : 'Adjustment']) assert(charges[0].includes(label), label);
        assert(charges[1].includes('$5.39'));
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (process.argv.includes('--screenshots')) {
          const dir = path.resolve(__dirname, '../coverage');
          fs.mkdirSync(dir, { recursive: true });
          await page.screenshot({ path: path.join(dir, 'my-earnings-' + locale + '-' + width + '.png'), fullPage: true });
        }
        await buttons[0].focus();
        await page.keyboard.press('Enter');
        assert.equal(await page.$(details), null);
        await buttons[1].click();
        const reversal = await page.$eval(details, el => el.innerText);
        assert(reversal.includes(es ? 'Reembolso' : 'Refund') && reversal.includes('-$8.12'));
      }
    }
    console.log('PASS My Earnings EN/ES, phone and desktop, pending orders, two charges, adjustments and refunds');
  } finally {
    await browser.close();
  }
}

(async () => {
  for (const locale of ['en', 'es']) {
    const es = locale === 'es', f = fixture(locale);
    const zeroSummary = f.render(React.createElement(f.EarningsSummary, { locale, summary: {
      earned: '0.00', expenses: '0.00', paid: '0.00', payable: '0.00', carryforward: '0.00',
    } }));
    assert.equal((zeroSummary.match(/\$0\.00/g) ?? []).length, 4);
    assert(zeroSummary.includes(es ? 'Por recibir' : 'To receive'));
    const payableSummary = f.render(React.createElement(f.EarningsSummary, { admin: true, locale, summary: {
      ...summary, earned: '25.40', carryforward: '4.00',
    } }));
    assert.equal(f.render(React.createElement(f.EarningsSummary, { locale, rows: [dealer], summary: null })), '');
    assert(payableSummary.includes(es ? 'Por pagar' : 'To pay'));
    for (const amount of ['$25.40', '$19.40', '$10.00', '$4.00']) assert(payableSummary.includes(amount), amount);
    assert.doesNotMatch(payableSummary, /bank fees|withdraw/i);
    for (const role of [null, 'technician', 'operator', 'dealer', 'client']) {
      f.session(role);
      await assert.rejects(f.page('admin'), /not found/);
      await assert.rejects(f.page('own'), /not found/);
    }
    assert.deepEqual(f.requests, Array.from({ length: 4 }, () => ['access']));
    f.requests.length = 0;
    f.session('dealer', true);
    const own = f.render(await f.page('own'));
    assert.deepEqual(f.requests, [['access'], ['me', 1]]);
    for (const label of [es ? 'Mis ganancias' : 'My earnings', es ? 'Reembolso' : 'Refund', es ? 'Ajuste' : 'Adjustment',
      es ? 'Pendiente' : 'Pending', '19.40', 'receipt-10', '?page=2']) assert(own.includes(label), label);
    for (const source of ['ORD-1032', 'ORD-1025', 'ORD-1024', '191069']) assert.equal(own.split(source).length, 2, source);
    assert.doesNotMatch(own, /ch_example|Yadriel|Anthony|Impact Plus|83\.00|#77|<form|Review|Revisión|Provisional/);
    const empty = fixture(locale);
    const noActivity = empty.render(React.createElement(empty.MyEarnings, { page: 1, data: {
      orders: [], balances: [], payouts: [], expenses: [], hasMore: false, summary: null,
    } }));
    assert(noActivity.includes(es ? 'Tus ganancias aparecerán aquí' : 'Your earnings will appear here'));
    assert.doesNotMatch(noActivity, /<details|<table/);
    const revoked = fixture(locale);
    revoked.session('dealer', true);
    revoked.fail({ status: 403 });
    await assert.rejects(revoked.page('own'), /not found/);
    assert.deepEqual(revoked.requests, [['access'], ['me', 1]]);

    f.session('admin');
    await assert.rejects(f.page('admin', '-1'), /not found/);
    const page = await f.page('admin', '2'), html = f.render(page);
    assert.deepEqual(f.requests, [['access'], ['me', 1], ['admin', 2], ['editor']]);
    assertNoDraftWorkflow(html);
    const review = html.match(/<tr\b[^>]*>.*?<\/tr>/gs).find(row => row.includes('ch_example · r1'));
    assert(review?.includes(es ? 'Revisión' : 'Review'));
    assert.equal(review.match(/\$0\.00/g).length, 5);
    assert(html.includes(cutoff));
    assert(html.includes(es ? 'La conciliación de recibos se volverá a intentar.' : 'Receipt reconciliation will be retried.'));
    assert(!html.includes('datetime-local'));
    for (const expected of ['ch_waiting', 'EST51', '#88', '#87', 'pi_unverified_fixture', es ? 'Falta verificar la identidad' : 'Charge identity needs verification'])
      assert(html.includes(expected), expected);
    for (const label of [es ? 'Plan de reparto' : 'Profit-sharing plan', es ? 'Ajuste' : 'Adjustment', 'ch_example',
      es ? 'Falta el costo real de fábrica' : 'Awaiting actual factory cost', 'Authentic (subtotal)', 'Yadriel', 'Anthony', '?page=3']) {
      assert(html.includes(label), label);
    }
    f.change('payoutAccount', 'DEALER/74');
    f.change('payoutAmount', '3.20');
    f.change('payoutReference', ' receipt-320 ');
    f.render(page);
    f.fail(true);
    const paymentForm = es ? 'Registrar un pago manual' : 'Record a manual payment';
    await f.submit(paymentForm);
    assert(f.render(page).includes(es ? 'Reintenta con los mismos datos' : 'Retry with the same details'));
    f.fail(false);
    await f.submit(paymentForm);
    assert(f.render(page).includes(es ? 'Pago registrado.' : 'Payment recorded.'));
    assert.deepEqual(f.submitted, Array(2).fill({ beneficiary: 'DEALER', userId: 74, amount: '3.20', reference: 'receipt-320', requestKey: 'fixture-1' }));
    assert.equal(f.refreshes(), 1);
    console.log('PASS ' + locale + ' route access, personal privacy, admin ledger and manual payment retry');

    for (const required of [expense.concept, '#23', '#77', '$20.01', '$7.51', '$7.50',
      es ? 'Historial de gastos' : 'Expense history', es ? 'Registrar gasto' : 'Record expense']) assert(html.includes(required), required);
    const expenseFixture = fixture(locale);
    const form = React.createElement(expenseFixture.RecordExpense, { locale, asOf: Date.parse(at), missingAccounts: false });
    const previewLabel = es ? 'Vista previa del gasto' : 'Preview expense';
    expenseFixture.render(form);
    expenseFixture.change('scope', 'SHARED'); expenseFixture.change('concept', '  Fixture mileage  ');
    expenseFixture.change('amount', '20.01'); expenseFixture.render(form);
    expenseFixture.change('authenticAmount', '15.01'); expenseFixture.change('impactPlusAmount', '6');
    expenseFixture.render(form); assert(expenseFixture.controls.get(previewLabel).disabled);
    await expenseFixture.submit(); assert.deepEqual(expenseFixture.submitted, []);
    expenseFixture.change('impactPlusAmount', '5'); expenseFixture.render(form);
    await expenseFixture.submit();
    let preview = expenseFixture.render(form);
    for (const part of ['#92', '#93', '$5.00', '$7.51', '$7.50']) assert(preview.includes(part), part);
    // The parent fieldset receives input changes in Chrome. An edit invalidates the prior preview.
    expenseFixture.change('concept', 'Updated mileage'); expenseFixture.controls.get('expenseFields').onChange();
    preview = expenseFixture.render(form); assert(!preview.includes('$7.51'));
    await expenseFixture.submit(); expenseFixture.render(form);
    expenseFixture.fail({ status: 409, data: { code: 'EXPENSE_PREVIEW_CHANGED' } }); await expenseFixture.submit();
    const stale = expenseFixture.render(form);
    assert(stale.includes(es ? 'Vuelve a calcular la vista previa' : 'Preview the expense again'));
    assert(!stale.includes('$7.51') && expenseFixture.controls.has(previewLabel));
    expenseFixture.fail(false); await expenseFixture.submit(); expenseFixture.render(form);
    expenseFixture.fail(Error('lost response')); await expenseFixture.submit();
    assert(expenseFixture.render(form).includes(es ? 'Reintenta con los mismos datos.' : 'Retry with the same details.'));
    expenseFixture.fail(false); await Promise.all([expenseFixture.submit(), expenseFixture.submit()]);
    assert(expenseFixture.render(form).includes((es ? 'Gasto registrado' : 'Expense recorded') + ' · #23'));
    assert.deepEqual(expenseFixture.submitted.map(row => row[0]), ['preview', 'preview', 'expense', 'preview', 'expense', 'expense']);
    const body = expenseFixture.submitted[4][1];
    assert.deepEqual(expenseFixture.submitted[5][1], body);
    assert.deepEqual(body, { scope: 'SHARED', date: '2026-12-07', amount: '20.01', concept: 'Updated mileage', authenticAmount: '15.01',
      impactPlusAmount: '5', expectedYadrielUserId: 92, expectedAnthonyUserId: 93, expectedOddCentBeneficiary: 'YADRIEL', requestKey: 'fixture-2' });
    assert.equal(expenseFixture.refreshes(), 2);
    const blocked = fixture(locale);
    const blockedForm = React.createElement(blocked.RecordExpense, { locale, asOf: Date.parse(at), missingAccounts: true });
    blocked.render(blockedForm); blocked.change('scope', 'AUTHENTIC'); blocked.change('amount', '10'); blocked.change('concept', 'Fixture cost');
    assert(blocked.render(blockedForm).includes(es ? 'Vincula las cuentas' : 'Link Yadriel'));
    assert(blocked.controls.get(previewLabel).disabled); await blocked.submit(); assert.equal(blocked.submitted.length, 0);
    blocked.change('scope', 'IMPACT_PLUS'); blocked.render(blockedForm); assert(!blocked.controls.get(previewLabel).disabled);
    const person = fixture(locale);
    const personalExpense = { id: 23, date: expense.date, concept: expense.concept, beneficiary: 'YADRIEL', amount: '7.51' };
    const statement = person.render(React.createElement(person.MyEarnings, { page: 1, data: { orders: [], payouts: [], hasMore: false,
      summary: { earned: '5.00', expenses: '7.51', paid: '0.00', payable: '0.00', carryforward: '2.51' },
      expensesAvailable: true, expenses: [personalExpense], balances: [{ beneficiary: 'YADRIEL', userId: 92, expenses: '7.51',
        earned: '5.00', paid: '0.00', balance: '0.00', carryforward: '2.51' }] } }));
    for (const own of ['Fixture mileage', '$7.51', '$2.51', es ? 'Arrastre pendiente' : 'Carryforward']) assert(statement.includes(own), own);
    assert.doesNotMatch(statement, /Impact Plus|Anthony|#93|#77|20\.01|7\.50|beneficiary accounts/i);
    const historyFixture = fixture(locale);
    const accountHistory = historyFixture.render(await historyFixture.page('admin', '1', { beneficiary: 'YADRIEL', userId: '92' }));
    assert.deepEqual(historyFixture.requests, [['account', 'YADRIEL', '92', 1]]);
    for (const term of [es ? 'Historial de la cuenta' : 'Account history', expense.concept, '$7.51', '$2.49']) assert(accountHistory.includes(term), term);
    assert.doesNotMatch(accountHistory, /Impact Plus|Anthony|#93|20\.01|7\.50/);
    console.log('PASS ' + locale + ' expense preview, stale deductions, invalid splits, missing accounts, retries, post-save, personal history and carryforward');

    const a = fixture(locale);
    const setupEditor = { ...editor, firstConfirmedPlanId: null, latestPublishedPlanId: null };
    const incomplete = fixture(locale);
    const missingRules = incomplete.render(React.createElement(incomplete.PlanPanel, { locale, asOf: Date.parse(at),
      editor: { ...setupEditor, initialRules: undefined }, data: { ...admin, plans: [] } }));
    assert.doesNotMatch(missingRules, /<form|50%/);
    const serverTerms = incomplete.render(React.createElement(incomplete.PlanPanel, { locale, asOf: Date.parse(at),
      editor: { ...setupEditor, initialRules: { ...initialRules, materialImpactBps: 7000, materialAuthenticBps: 3000 } },
      data: { ...admin, plans: [] } }));
    assert.match(serverTerms, /Impact Plus 70%.*Authentic 30%/);
    const setup = React.createElement(a.PlanPanel, { data: { ...admin, plans: [] }, editor: setupEditor, asOf: Date.parse(at), locale });
    const initial = a.render(setup);
    const saveAccounts = es ? 'Guardar cuentas' : 'Save accounts';
    assert.equal((initial.match(/<select\b/g) ?? []).length, 2);
    assert.equal((initial.match(/<button\b/g) ?? []).length, 1);
    assert.doesNotMatch(initial, /<input\b|<a\b|<summary\b|60%|25%/);
    assertNoDraftWorkflow(initial);
    for (const required of [cutoff, 'Impact Plus 50%', 'Authentic 50%', 'Yadriel 50%', 'Anthony 50%', 'Impact Plus 100%'])
      assert(initial.includes(required), required);
    assert.equal(a.controls.get('yadrielUserId').value, '', 'A prior draft must not silently link a user');
    assert.equal(a.controls.get('anthonyUserId').value, '');
    assert(a.controls.get(saveAccounts).disabled);
    a.change('yadrielUserId', '92'); a.change('anthonyUserId', '92');
    a.render(setup); await a.submit();
    assert(a.controls.get(saveAccounts).disabled);
    a.change('anthonyUserId', '999'); a.render(setup); await a.submit();
    assert.deepEqual(a.submitted, []);
    a.change('anthonyUserId', '93'); a.render(setup);
    assert(!a.controls.get(saveAccounts).disabled);
    a.fail(true); await a.submit();
    assert(a.render(setup).includes(es ? 'Vuelve a intentarlo con los mismos datos.' : 'Retry with the same details.'));
    a.fail(false); await Promise.all([a.submit(), a.submit()]);
    assert.deepEqual(a.submitted, Array(2).fill(['accounts', { yadrielUserId: 92, anthonyUserId: 93, requestKey: 'fixture-1' }]));
    const saved = a.render(setup);
    assert(saved.includes(es ? 'Cuentas guardadas.' : 'Accounts saved.'));
    assertNoDraftWorkflow(saved);
    assert(!a.controls.has(saveAccounts));
    assert.equal(a.refreshes(), 1);

    const c = fixture(locale);
    const competing = React.createElement(c.PlanPanel, { data: { ...admin, plans: [] }, editor: setupEditor, asOf: Date.parse(at), locale });
    c.render(competing); c.change('yadrielUserId', '92'); c.change('anthonyUserId', '93'); c.render(competing);
    c.fail({ status: 409, data: { code: 'PLAN_ACCOUNTS_ALREADY_SAVED' } }); await c.submit();
    assert(c.render(competing).includes(es ? 'Las cuentas ya se guardaron.' : 'The accounts have already been saved.'));
    assert(!c.controls.has(saveAccounts));
    assert.equal(c.refreshes(), 1);
    console.log('PASS ' + locale + ' first setup has two empty selectors, fixed rules, one action, idempotent retry and contested save');

    const v = fixture(locale);
    const versions = React.createElement(v.PlanPanel, { data: admin, editor, asOf: Date.parse(at), locale });
    const history = v.render(versions);
    assertNoDraftWorkflow(history);
    assert.doesNotMatch(history, /<(?:form|button|select|input|textarea)\b|60%|25%/);
    for (const required of ['v1', es ? 'En vigor' : 'In effect', 'Example One · #92', 'Example Two · #93',
      'Impact Plus 50%', 'Authentic 50%', 'Yadriel 50%', 'Anthony 50%', 'Impact Plus 100%', cutoff])
      assert(history.includes(required), required);
    const oldAndNew = v.render(React.createElement(v.PlanPanel, { locale, asOf: Date.parse(at),
      editor: { ...editor, latestPublishedPlanId: 2 }, data: { ...admin, plans: [
        { ...currentPlan, id: 2, version: 2, effectiveAt: at, materialImpactBps: 6200,
          displayRules: { ...initialRules, materialImpactBps: 6200, materialAuthenticBps: 3800,
            authenticYadrielBps: 0, authenticAnthonyBps: 10000 } }, { ...currentPlan, retiredAt: at },
      ] } }));
    assertNoDraftWorkflow(oldAndNew);
    assert.doesNotMatch(oldAndNew, /<(?:form|button|select|input|textarea)\b/);
    for (const required of ['v1', 'v2', es ? 'Histórico' : 'Historical', es ? 'En vigor' : 'In effect',
      'Impact Plus 62%', 'Authentic 38%', 'Yadriel 0%', 'Anthony 100%', 'Authentic 50%'])
      assert(oldAndNew.includes(required), required);
    assert.deepEqual(v.submitted, []);
    console.log('PASS ' + locale + ' confirmed v1, account IDs and rules are read-only despite an existing draft');
  }
  if (process.argv.includes('--browser')) await checkOrderDetails();
})().catch(error => { console.error(error); process.exitCode = 1; });
