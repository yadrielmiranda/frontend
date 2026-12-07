// Render both routes and submit the real form handlers with fictional accounts and a local API double.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const runtime = require('react/jsx-runtime');
const { renderToStaticMarkup } = require('react-dom/server');

const at = '2026-12-07T17:00:00Z';
const dealer = { beneficiary: 'DEALER', userId: 74, earned: '29.40', paid: '10.00', balance: '19.40' };
const payout = { ...dealer, id: 1, createdAt: at, amount: '10.00', reference: 'receipt-10', recordedById: 77 };
const personal = { balances: [dealer], entries: [{ ...dealer, id: 11, kind: 'REFUND', amount: '-0.60',
  status: 'SETTLED', estimateId: 9, createdAt: at, effectiveAt: at }], payouts: [payout], hasMore: false };
const shares = { material: '100.00', installation: '7.00', impactPlus: '57.00', yadriel: '25.00',
  anthony: '25.00', dealer: '29.40', subdealer: '0.00' };
const charge = { ...shares, stripeChargeId: 'ch_example', estimateId: 9, effectiveAt: at, status: 'PROVISIONAL',
  reason: 'REAL_COST_PENDING', order: { planVersion: 1 }, authenticSubtotal: '50.00',
  evidence: { receiptIds: [120], factoryCost: '83.00' } };
const cutoff = '2026-12-07T05:00:00.000Z';
const currentPlan = { id: 1, version: 1, effectiveAt: cutoff, validatedAt: at, enabled: true,
  yadrielUserId: 92, anthonyUserId: 93, materialImpactBps: 5000, authenticYadrielBps: 5000, installationImpactBps: 10000 };
const admin = { cutoffAt: cutoff, recoveryIncomplete: true, pendingCount: 1, pendingCaptures: [{
  stripeChargeId: 'ch_waiting', estimateId: 51, effectiveAt: cutoff, estimate: { number: 'EST51', order: null } }],
  receiptReviews: [{ receiptId: 88, stripeChargeId: null, reason: 'RECEIPT_IDENTITY' }], receiptReviewCount: 1,
  unverifiedPayments: [{ paymentId: 87, estimateId: 52, stripeReference: 'pi_unverified_fixture' }],
  plans: [currentPlan], captures: [charge], balances: [dealer], payouts: [payout],
  entries: [{ ...shares, id: 11, revision: 2, stripeChargeId: charge.stripeChargeId, kind: 'ADJUSTMENT',
    createdAt: at, capture: { estimateId: 9, effectiveAt: at }, evidence: charge.evidence }], hasMore: true };
const draft = { id: 5, revision: 2, yadrielUserId: 93, anthonyUserId: 92, materialImpactBps: 6000,
  authenticYadrielBps: 2500, installationImpactBps: 10000 };
const editor = { drafts: [draft], latestPublishedPlanId: 1, firstConfirmedPlanId: 1, accounts: [
  { id: 92, username: 'first-example', firstName: 'Example', lastName: 'One', role: 'admin' },
  { id: 93, username: 'second-example', firstName: 'Example', lastName: 'Two', role: 'admin' },
] };

function assertNoDraftWorkflow(markup) {
  const text = markup.replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(text, /\b(?:drafts?|borrador(?:es)?|edit|editar|new version|nueva versión|publish|publicar)\b/i);
}

function fixture(locale) {
  let role = 'admin', cursor = 0, fail = false, refreshes = 0, keys = 0;
  const state = [], requests = [], submitted = [], controls = new Map(), cache = new Map();
  const remember = fn => (type, props, key) => {
    if (['form', 'select', 'input'].includes(type)) controls.set(type + (props.type ?? ''), props);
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
    'next/link': 'a',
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
      getMyEarnings: async page => { requests.push(['me', page]); return personal; },
      getProfitAdmin: async page => { requests.push(['admin', page]); return admin; },
      getProfitPlanEditor: async () => { requests.push(['editor']); return editor; },
      saveProfitAccounts: async data => {
        submitted.push(['accounts', data]);
        if (fail) throw fail === true ? Error('simulated timeout') : fail;
        return { ...currentPlan, ...data };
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
  const { EarningsSummary } = load(path.join(src, 'components/company-profits/statement.tsx'));
  return { requests, submitted, controls, PlanPanel, EarningsSummary,
    session(next) { role = next; }, fail(next) { fail = next; }, refreshes: () => refreshes,
    page(which, page = '1') { return (which === 'admin' ? adminPage : ownPage)({ searchParams: Promise.resolve({ page }) }); },
    render(element) { cursor = 0; controls.clear(); return renderToStaticMarkup(element); },
    change(name, value) { controls.get(name).onChange({ target: { value } }); },
    submit() { return controls.get('form').onSubmit({ preventDefault() {} }); },
  };
}

(async () => {
  for (const locale of ['en', 'es']) {
    const es = locale === 'es', f = fixture(locale);
    const zeroSummary = f.render(React.createElement(f.EarningsSummary, { rows: [], locale }));
    assert.equal((zeroSummary.match(/\$0\.00/g) ?? []).length, 3);
    assert(zeroSummary.includes(es ? 'Por recibir' : 'To receive'));
    const payableSummary = f.render(React.createElement(f.EarningsSummary, { admin: true, locale, rows: [
      dealer, { beneficiary: 'ANTHONY', earned: '-4.00', balance: '-4.00', paid: '0.00' },
    ] }));
    assert(payableSummary.includes(es ? 'Por pagar' : 'To pay'));
    for (const amount of ['$25.40', '$19.40', '$10.00']) assert(payableSummary.includes(amount), amount);
    assert.doesNotMatch(payableSummary, /bank fees|withdraw/i);
    for (const role of [null, 'technician', 'operator', 'dealer', 'client']) {
      f.session(role);
      await assert.rejects(f.page('admin'), /not found/);
      if (!role || role === 'technician') await assert.rejects(f.page('own'), /not found/);
    }
    assert.deepEqual(f.requests, []);
    f.session('dealer');
    const own = f.render(await f.page('own'));
    assert.deepEqual(f.requests, [['me', 1]]);
    for (const label of [es ? 'Mis ganancias' : 'My earnings', es ? 'Reembolso' : 'Refund', '19.40', 'receipt-10']) assert(own.includes(label));
    assert.doesNotMatch(own, /ch_example|Yadriel|Anthony|Impact Plus|83\.00|#77|<form/);

    f.session('admin');
    await assert.rejects(f.page('admin', '-1'), /not found/);
    const page = await f.page('admin', '2'), html = f.render(page);
    assert.deepEqual(f.requests, [['me', 1], ['admin', 2], ['editor']]);
    assertNoDraftWorkflow(html);
    assert(html.includes(cutoff));
    assert(html.includes(es ? 'La conciliación de recibos se volverá a intentar.' : 'Receipt reconciliation will be retried.'));
    assert(!html.includes('datetime-local'));
    for (const expected of ['ch_waiting', 'EST51', '#88', '#87', 'pi_unverified_fixture', es ? 'Falta verificar la identidad' : 'Charge identity needs verification'])
      assert(html.includes(expected), expected);
    for (const label of [es ? 'Plan de reparto' : 'Profit-sharing plan', es ? 'Ajuste' : 'Adjustment', 'ch_example',
      es ? 'Falta el costo real de fábrica' : 'Awaiting actual factory cost', 'Authentic (subtotal)', 'Yadriel', 'Anthony', '?page=3']) {
      assert(html.includes(label), label);
    }
    f.change('select', 'DEALER/74');
    f.change('inputnumber', '3.20');
    f.change('input', ' receipt-320 ');
    f.render(page);
    f.fail(true);
    await f.submit();
    assert(f.render(page).includes(es ? 'Reintenta con los mismos datos' : 'Retry with the same details'));
    f.fail(false);
    await f.submit();
    assert(f.render(page).includes(es ? 'Pago registrado.' : 'Payment recorded.'));
    assert.deepEqual(f.submitted, Array(2).fill({ beneficiary: 'DEALER', userId: 74, amount: '3.20', reference: 'receipt-320', requestKey: 'fixture-1' }));
    assert.equal(f.refreshes(), 1);
    console.log('PASS ' + locale + ' route access, personal privacy, admin ledger and manual payment retry');

    const a = fixture(locale);
    const setupEditor = { ...editor, firstConfirmedPlanId: null, latestPublishedPlanId: null };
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
        { ...currentPlan, id: 2, version: 2, effectiveAt: at, materialImpactBps: 6200 }, { ...currentPlan, retiredAt: at },
      ] } }));
    assertNoDraftWorkflow(oldAndNew);
    assert.doesNotMatch(oldAndNew, /<(?:form|button|select|input|textarea)\b/);
    for (const required of ['v1', 'v2', es ? 'Histórico' : 'Historical', es ? 'En vigor' : 'In effect', 'Impact Plus 62%'])
      assert(oldAndNew.includes(required), required);
    assert.deepEqual(v.submitted, []);
    console.log('PASS ' + locale + ' confirmed v1, account IDs and rules are read-only despite an existing draft');
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
