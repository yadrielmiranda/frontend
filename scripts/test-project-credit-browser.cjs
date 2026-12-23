// node scripts/test-project-credit-browser.cjs
// Real order/estimate payment card, account credit, API client and dialogs.
// All browser traffic is intercepted. No running portal, database or Stripe required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('../../backend/node_modules/puppeteer');
const webpack = require('next/dist/compiled/webpack/webpack');

const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, 'coverage'), { recursive: true });
const folder = fs.mkdtempSync(path.join(root, 'coverage/project-credit-'));
const file = name => path.join(folder, name);
const apiPath = '/api/payments/estimates/32/credit';
const paidAt = '2026-01-01T18:00:00Z';
const lotId = '127c1fad-fc06-4424-883f-895fb2043981';
const source = (receiptId, overrides = {}) => ({
  receiptId, paidAt, paidAmount: '1958.58', installment: receiptId - 10,
  available: '42.59', method: 'Card', manual: false, lotId: null, ...overrides,
});
const project = {
  version: '1'.repeat(64), canTransfer: true, billingAccountName: 'Payer', excess: '42.59', transferred: '0',
  pending: '0', review: false, results: [], sources: [source(11), source(12), source(13, { method: 'CHECK', manual: true })],
};
const account = { available: '0', reserved: '0', entries: [] };
const transferred = {
  project: { ...project, version: '2'.repeat(64), canTransfer: false, excess: '0', transferred: '42.59',
    sources: [source(11, { lotId, available: '12.59' })] },
  account: { available: '12.59', reserved: '10', entries: [
    { id: 'e1', createdAt: paidAt, amount: '42.59', kind: 'TRANSFER', estimateNumber: '123', orderNumber: '32' },
    { id: 'e2', createdAt: paidAt, amount: '10', kind: 'RESERVED', estimateNumber: '456', orderNumber: null },
    { id: 'e3', createdAt: paidAt, amount: '20', kind: 'APPLIED', estimateNumber: '789', orderNumber: '33' },
  ] },
};

async function bundle() {
  fs.writeFileSync(file('test.tsx'), [
    "import { createRoot } from 'react-dom/client';",
    "import { EstimatePaymentCard } from '@/components/estimates/estimate-payment-card';",
    "import { MyBalanceClient } from '@/app/my-balance/my-balance-client';",
    "import { localizeCreditNotification, isCreditNotification } from '@/lib/credit-notification';",
    "Object.assign(window, { localizeCreditNotification, isCreditNotification });",
    "const props = { estimateId: 32, estimateOwnerId: 2, currentUserId: 1, ownerRole: 'dealer', isAdmin: true,",
    "  canRecordManualPayment: true, materialPayments: [], installationJob: null, dealerMode: 'EXTERNAL',",
    "  materialAmount: 0, estimateStatus: 'Ordered', order: { id: 32 },",
    "  paymentSchedule: { rows: [], total: '3874.57', paid: '3917.16', balance: '0', creditBalance: '42.59' } };",
    "const root = createRoot(document.getElementById('app'));",
    "window.renderCard = () => root.render(window.balance ? <MyBalanceClient /> :",
    "  <EstimatePaymentCard {...props} {...window.overrides} />); window.renderCard();",
  ].join('\n'));
  fs.writeFileSync(file('balance.js'), "export const useMyBalance = () => ({balance:window.balance, loading:false, error:window.balanceError, refresh:()=>{window.refreshed++; window.balance = {...window.balance, credit:{...window.balance.credit}}; window.renderCard();}});");
  fs.writeFileSync(file('link.tsx'), 'export default function Link({ href, children, className }) { return <a href={href} className={className}>{children}</a>; }');
  fs.writeFileSync(file('stub.js'), "export const usePortalLanguage=()=>({locale:window.locale});export const useRouter=()=>({refresh(){ window.refreshed++; if(window.afterRefresh){Object.assign(window.overrides, window.afterRefresh);window.renderCard();} }});");
  fs.writeFileSync(file('loader.cjs'), 'const ts=require(' + JSON.stringify(require.resolve('typescript')) + ');' +
    'module.exports=function(source){return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;}');
  webpack.init();
  await new Promise((resolve, reject) => webpack.webpack({
    mode: 'development', context: root, entry: file('test.tsx'), devtool: false,
    output: { path: folder, filename: 'bundle.js', publicPath: '/' },
    plugins: [new webpack.webpack.DefinePlugin({ 'process.env.NEXT_PUBLIC_API_URL': JSON.stringify('https://portal.test') })],
    resolve: {
      extensions: ['.tsx', '.ts', '.js', '.mjs'], modules: [path.join(root, 'node_modules'), 'node_modules'],
      alias: { 'next/headers': false, 'next/navigation': file('stub.js'), '@/contexts/PortalLanguageContext': file('stub.js'),
        'next/link': file('link.tsx'), '@/contexts/MyBalanceContext': file('balance.js'), '@': path.join(root, 'src') },
    },
    module: { rules: [{ test: /\.tsx?$/, exclude: /node_modules/, use: [file('loader.cjs')] }] },
  }, (error, stats) => error || stats.hasErrors() ? reject(error || stats.toString({ all: false, errors: true })) : resolve()));
  const css = path.join(root, 'src/app/globals.css');
  return (await require('postcss')([require('@tailwindcss/postcss')()]).process(
    fs.readFileSync(css, 'utf8').replace('@import "tailwindcss";',
      '@import "tailwindcss" source(none);\n@source "./my-balance";\n@source "../components/payments";\n@source "../components/ui";'), { from: css })).css;
}

async function verify(page, styles) {
  const calls = [], errors = [];
  let data, result, status;
  page.setDefaultTimeout(5000);
  page.on('pageerror', err => errors.push(err.message));
  await page.setRequestInterception(true);
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin !== 'https://portal.test') { errors.push(request.url()); return request.abort(); }
    if (url.pathname === '/') return request.respond({ contentType: 'text/html', body:
      '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="app"></div></body></html>' });
    if (url.pathname === '/favicon.ico') return request.respond({ status: 204 });
    const post = request.method() === 'POST';
    calls.push({ path: url.pathname, body: post ? JSON.parse(request.postData()) : null });
    if (url.pathname.endsWith('/history')) {
      return request.respond({ contentType: 'application/json', body: JSON.stringify(data.history ?? {
        canReview: true, reviewPending: false, refunds: [],
        receipts: [{ id: 11, title: 'Project installment #1', amount: '1958.58', fee: '0', method: 'Card', paidAt,
          refunded: data.project?.results?.[0]?.amount ?? '0' }],
      }) });
    }
    if (url.pathname === '/api/payments/preview') {
      const applied = calls.at(-1).body.applyAccountCredit;
      const baseAmount = applied ? '57.41' : '100.00';
      return request.respond({ contentType: 'application/json', body: JSON.stringify({
        baseAmount, totalAmount: baseAmount, confirmation: 'a'.repeat(64), accountCreditAvailable: '42.59',
        items: [{ type: 'MATERIAL', sequence: 1, baseAmount, remaining: '0.00' }],
        surchargeAmount: '0.00', surchargePercent: '0.0000', checkoutStarted: false,
        ...(applied && { accountCreditApplied: '42.59', amountBeforeCredit: '100.00' }),
      }) });
    }
    if (post && status === 200) data = result.summary ?? result;
    return request.respond({ status: post ? status : 200, contentType: 'application/json',
      body: JSON.stringify(post ? result : data) });
  });

  const visible = text => page.waitForFunction(t => document.body.innerText.includes(t), {}, text);
  const click = async label => {
    const btn = await page.waitForFunction(name => [...document.querySelectorAll('button')]
      .find(el => !el.disabled && el.innerText.trim() === name), {}, label);
    await btn.click();
  };
  const input = number => 'input[aria-label$="#' + number + '"]';
  const content = () => page.evaluate(() => document.body.innerText);
  const fresh = async (options = {}) => {
    calls.length = 0;
    data = options.data ?? { project, account };
    result = options.result ?? { project: null, account: null };
    status = options.status ?? 200;
    await page.goto('https://portal.test/' + (options.hash ?? ''));
    await page.addStyleTag({ content: styles });
    await page.evaluate(opts => { Object.assign(window, { locale: 'en', refreshed: 0, overrides: {}, ...opts }); }, options);
    await page.addScriptTag({ path: file('bundle.js') });
    await page.waitForSelector('#app > *');
  };
  const checkWidth = async () => assert.equal(await page.evaluate(() =>
    [...document.querySelectorAll('html, [role="dialog"]')].every(el => el.scrollWidth <= el.clientWidth + 1)), true);
  const submitted = async () => {
    await page.waitForFunction(() => window.refreshed > 0);
    assert.equal(calls.filter(c => c.body).length, 1);
    return calls.find(c => c.body);
  };

  try {
    await page.setViewport({ width: 1280, height: 820 });
    await fresh({ result: transferred });
    await visible('Save as account credit');
    assert.match(await content(), /Payment Status/);
    assert.deepEqual(calls, [{ path: apiPath, body: null }]);
    await click('Save as account credit');
    await visible('Credit $42.59');
    await page.type('textarea', '  Approved reduction  ');
    await page.evaluate(() => {
      const button = [...document.querySelectorAll('button')].find(el => el.innerText.includes('Credit $42.59'));
      button.click(); button.click();
    });
    assert.deepEqual(await submitted(), { path: apiPath + '/transfer', body: { version: project.version, reason: 'Approved reduction' } });
    await visible('Refund unused credit');
    await click('Refund unused credit');
    await page.type(input(11), '12.60');
    await visible('Enter a positive amount');
    await page.click(input(11), { clickCount: 3 });
    await page.type(input(11), '12.59');
    await page.type('textarea', 'Return unused amount');
    result = { project: null, account: null };
    await page.evaluate(() => { window.refreshed = 0; });
    calls.length = 0;
    await click('Refund via Stripe $12.59');
    assert.deepEqual(await submitted(), { path: apiPath + '/refund', body: { version: transferred.project.version, reason: 'Return unused amount',
      allocations: [{ receiptId: 11, lotId, amount: 12.59 }] } });
    console.log('PASS full transfer, duplicate click guard, unused credit partial refund');

    await fresh({ data: { project: { ...project, canTransfer: false, billingAccountName: null }, account: null },
      result: { project: { ...project, results: [{ receiptId: 11, amount: '21.30', status: 'SUCCEEDED' },
        { receiptId: 12, amount: '21.29', status: 'FAILED' }] }, account } });
    await visible('Refund overpayment');
    assert.doesNotMatch(await content(), /Save as account credit|Payer|Credit history/);
    await click('Refund overpayment');
    await visible('Receipt #11 · Installment #1');
    await visible('Receipt #12 · Installment #2');
    assert.match(await content(), /Card · \$1,958.58/);
    await page.type(input(11), '21.30');
    await page.type(input(12), '21.30');
    await page.type('textarea', 'Approved adjustment');
    await visible('The total exceeds');
    await page.click(input(12), { clickCount: 3 });
    await page.type(input(12), '21.29');
    await click('Refund via Stripe $42.59');
    assert.deepEqual((await submitted()).body.allocations, [{ receiptId: 11, amount: 21.3 }, { receiptId: 12, amount: 21.29 }]);
    await visible('Refund failed');
    assert.match(await content(), /Refunded/);
    console.log('PASS customer-paid order has refund only, split Stripe amounts and mixed results');

    await fresh({ data: { project: { ...project, canTransfer: false, billingAccountName: null }, account: null },
      result: { project: { ...project, sources: [], canTransfer: false, excess: '0.00', billingAccountName: null,
        results: [{ receiptId: 11, amount: '42.59', status: 'SUCCEEDED' }] }, account: null },
      afterRefresh: { paymentSchedule: { rows: [], total: '3874.57', paid: '3874.57', balance: '0', creditBalance: '0', refunded: '42.59' } } });
    await visible('Refund overpayment');
    await click('Payment history');
    await visible('Receipt #11');
    await click('Refund overpayment');
    await page.type(input(11), '42.59');
    await page.type('textarea', 'Revised material');
    await click('Refund via Stripe $42.59');
    await submitted();
    await visible('Refunded receipts: $42.59');
    assert.match(await content(), /Receipt #11 · \$42.59/);
    await page.waitForFunction(() => document.querySelector('#payment-history')?.innerText.includes('$42.59'));
    assert.equal(calls.filter(c => c.path.endsWith('/history')).length, 2);
    assert.doesNotMatch(await content(), /Save as account credit|Refund overpayment|Project overpayment|Credit balance|\$3,917.16/);
    console.log('PASS full refund keeps receipt result, clears project overpayment and refreshes paid amount');

    await fresh({ data: { ...transferred, project: { ...transferred.project,
      sources: [source(11, { lotId, available: '7.59' }), source(11, { lotId: '1535031b-01bd-40db-825a-c3f05f4a7ef1', available: '5.00' })] } } });
    await click('Refund unused credit');
    await page.type('input[aria-label^="Credit 1"]', '1');
    await page.type('input[aria-label^="Credit 2"]', '1');
    await visible('Select only one credit per payment');
    await click('Cancel');
    assert.equal(calls.filter(c => c.body).length, 0);
    console.log('PASS duplicate original receipt across credits is rejected without a write');

    await page.setViewport({ width: 360, height: 760 });
    await fresh({ locale: 'es', overrides: { order: null } });
    await click('Reembolsar saldo a favor');
    await click('Pago manual');
    await checkWidth();
    await page.type(input(13), '8,05');
    await page.type('input:not([aria-label]):not([type="checkbox"])', 'CHECK-007');
    await page.type('textarea', 'Ajuste');
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('button')]
      .find(b => b.innerText.includes('Registrar reembolso')).disabled), true);
    await page.click('input[type="checkbox"]');
    await click('Registrar reembolso $8.05');
    assert.deepEqual((await submitted()).body, { version: project.version, reason: 'Ajuste',
      allocations: [{ receiptId: 13, amount: 8.05 }], fundsReturned: true, manualReference: 'CHECK-007' });
    console.log('PASS Spanish, mobile estimate, manual reference and explicit confirmation');

    await fresh({ result: { message: 'Conflict' }, status: 409 });
    await click('Save as account credit');
    await page.type('textarea', 'Stale');
    data = { project: { ...project, pending: '42.59', review: true }, account };
    await click('Credit $42.59');
    await submitted();
    await visible('The balance changed');
    await visible('Pending refund');
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('button')]
      .filter(el => /Save as account credit|Refund overpayment/.test(el.innerText)).every(el => el.disabled)), true);
    assert.equal(calls.filter(call => !call.body).length, 2);
    console.log('PASS stale version reload, no retry and pending/review lock');

    const review = { id: lotId, receiptId: 11, amount: '12.59', createdAt: paidAt, fromCredit: true };
    const other = { id: '5bd682bd-7eee-443b-91ca-e9fd27f608af', receiptId: 12, amount: '30.00', createdAt: paidAt, fromCredit: false };
    const held = { project: { ...project, review: true, pending: '42.59', reviews: [review, other],
      results: [review, other].map(({ receiptId, amount }) => ({ receiptId, amount, status: 'REVIEW' })) }, account };
    const verification = '1800000000000.' + 'a'.repeat(64);
    const checked = { summary: held, outcome: 'NOT_FOUND', verification };
    const followup = (receipt, outcome, summary) => ({ outcome, summary: {
      ...summary, project: { ...summary.project, results: [{ receiptId: receipt.receiptId, amount: receipt.amount, status: outcome }] },
    } });
    const reviewPath = id => apiPath + '/refunds/' + id;
    const doubleClick = label => page.evaluate(text => {
      const button = [...document.querySelectorAll('button')].find(b => b.innerText.trim() === text);
      button.click(); button.click();
    }, label);
    const releaseDisabled = () => page.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')]
      .find(b => /Liberar reserva|Release reservation/.test(b.innerText)).disabled);
    await fresh({ data: held, locale: 'es', hash: '#refund-review', result: checked });
    await visible('Consultar Stripe');
    assert.ok(await page.$eval('#refund-review', el => el.getBoundingClientRect().top < innerHeight));
    assert.doesNotMatch(await content(), /Resolver revisión/);
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('button')]
      .find(b => b.innerText === 'Reembolsar saldo a favor').disabled), true);
    assert.equal(await page.evaluate(() => {
      const notice = { message: 'Refund of $42.59 for Estimate #191229 requires review.',
        actionLabel: 'Review refund', actionUrl: '/orders/32#refund-review' };
      const es = window.localizeCreditNotification(notice, 'es');
      return window.isCreditNotification(notice) && es.actionLabel === 'Revisar reembolso' &&
        es.message.includes('$42.59') && es.message.includes('#191229');
    }), true);
    await doubleClick('Consultar Stripe');
    await visible('Resolver revisión');
    assert.deepEqual(await submitted(), { path: reviewPath(review.id) + '/check', body: {} });
    await click('Resolver revisión');
    await visible('No se enviará ningún reembolso');
    assert.match(await content(), /volverán al crédito disponible/);
    await checkWidth();
    await page.type('textarea', '  ab  ');
    await page.click('[role="dialog"] input[type="checkbox"]');
    assert.equal(await releaseDisabled(), true);
    await page.click('[role="dialog"] input[type="checkbox"]');
    await page.click('textarea', { clickCount: 3 });
    assert.equal(await page.$eval('textarea', el => el.maxLength), 120);
    await page.type('textarea', '  Verificado en Stripe  ');
    assert.equal(await releaseDisabled(), true);
    await page.click('[role="dialog"] input[type="checkbox"]');
    result = followup(review, 'RELEASED', {
      project: { ...held.project, pending: '30.00', reviews: [other] },
      account: { ...transferred.account, entries: [{ ...transferred.account.entries[0], kind: 'REFUND_RELEASED', amount: '12.59' }] },
    });
    await doubleClick('Liberar reserva');
    await visible('Reserva liberada sin reembolso');
    assert.deepEqual(calls.filter(c => c.path.endsWith('/resolve')), [
      { path: reviewPath(review.id) + '/resolve', body: { verification, reason: 'Verificado en Stripe', confirmed: true } },
    ]);
    await page.click('#refund-review summary');
    await visible('Reserva de reembolso liberada');
    assert.equal(await page.$$eval('#refund-review li button', items => items.length), 1);
    await checkWidth();
    console.log('PASS Spanish refund review, notification, verified unused credit release, mobile and duplicate guard');

    await page.setViewport({ width: 1280, height: 820 });
    const direct = { ...held, project: { ...held.project, pending: '30.00', reviews: [other] } };
    await fresh({ data: held, result: checked });
    await click('Check with Stripe');
    await visible('Resolve review');
    await click('Refresh');
    await visible('Check with Stripe');
    assert.doesNotMatch(await content(), /Resolve review/);
    await page.evaluate(() => document.querySelectorAll('#refund-review li button')[1].click());
    await click('Resolve review');
    await visible('available again as a project overpayment');
    await page.type('textarea', 'Stripe checked');
    await page.click('[role="dialog"] input[type="checkbox"]');
    result = followup(other, 'SUCCEEDED', { ...held, project: { ...held.project, reviews: [review], pending: '12.59' } });
    await click('Release reservation');
    await visible('Stripe confirmed the refund');
    assert.doesNotMatch(await content(), /Reservation released|Resolve review/);
    assert.deepEqual(calls.filter(c => c.body).map(c => c.path), [
      reviewPath(review.id) + '/check', reviewPath(other.id) + '/check', reviewPath(other.id) + '/resolve',
    ]);
    assert.equal(await page.$$eval('#refund-review li button', items => items.length), 1);
    console.log('PASS refresh invalidates confirmation, independent receipts, refund detected on final Stripe check');

    for (const [response, label] of [
      [{ ...checked, outcome: 'CONFLICT' }, 'cannot be released'],
      [{ ...checked, verification: undefined }, 'cannot be released'],
      [{ ...checked, summary: direct }, 'cannot be released'],
      [followup(review, 'PENDING', direct), 'Stripe is processing the refund'],
      [followup(review, 'FAILED', direct), 'refund failed or was canceled'],
    ]) {
      await fresh({ data: held, result: response });
      await click('Check with Stripe');
      await visible(label);
      assert.doesNotMatch(await content(), /Resolve review/);
      assert.deepEqual(await submitted(), { path: reviewPath(review.id) + '/check', body: {} });
    }
    await fresh({ data: held, result: checked });
    await click('Check with Stripe');
    await click('Resolve review');
    await page.type('textarea', 'Verified');
    await page.click('[role="dialog"] input[type="checkbox"]');
    result = { message: 'Stale' };
    status = 409;
    await click('Release reservation');
    await visible('The balance changed');
    await visible('Check with Stripe');
    assert.doesNotMatch(await content(), /Resolve review/);
    assert.equal(calls.filter(c => !c.body).length, 2);
    assert.equal(calls.filter(c => c.path.endsWith('/resolve')).length, 1);
    console.log('PASS ambiguous, mismatched, pending, failed and stale results cannot release a reservation');

    await fresh({ data: direct, result: { ...checked, summary: direct } });
    await click('Check with Stripe');
    await click('Resolve review');
    await page.type('textarea', 'Checked in Stripe');
    await page.click('[role="dialog"] input[type="checkbox"]');
    result = followup(other, 'RELEASED', { project: { ...project, excess: '30.00' }, account });
    await click('Release reservation');
    await visible('Reservation released without a refund');
    assert.match(await content(), /Project overpayment\s+\$30\.00/);
    assert.doesNotMatch(await content(), /Resolve review|Check with Stripe/);
    assert.deepEqual(calls.filter(c => c.body).map(c => c.path), [reviewPath(other.id) + '/check', reviewPath(other.id) + '/resolve']);
    await fresh({ data: held, result: { message: 'Unavailable' }, status: 503 });
    await click('Check with Stripe');
    await visible('Could not confirm the result');
    await visible('Check with Stripe');
    assert.doesNotMatch(await content(), /Resolve review/);
    assert.deepEqual(calls.map(c => c.path), [apiPath, reviewPath(review.id) + '/check', apiPath]);
    console.log('PASS direct overpayment restored without refund, unavailable Stripe check reloads without retry');

    await page.setViewport({ width: 360, height: 760 });
    for (const overrides of [{ currentUserId: 2, canRecordManualPayment: true, dealerMode: 'INTERNAL' },
      { currentUserId: 2, canRecordManualPayment: false }, { currentUserId: 3, canRecordManualPayment: false }]) {
      await fresh({ data: held, overrides: { ...overrides, isAdmin: false } });
      await visible('Payment Status');
      assert.doesNotMatch(await content(), /Save as account credit|Refund overpayment|Check with Stripe|Resolve review/);
      assert.deepEqual(calls, []);
    }
    const balance = { visible: true, total: '112.59',
      credit: { hasHistory: true, available: '12.59', reserved: '10.00' },
      referrals: { available: '75.00', reserved: '25.00', adjustmentDebt: '0.00', pending: '15.00' },
      earnings: null };
    await fresh({ balance, locale: 'es', data: transferred, hash: '#account-credit' });
    await visible('Crédito utilizado');
    assert.match(await content(), /Mi saldo[\s\S]*\$112\.59[\s\S]*Crédito de la cuenta[\s\S]*\$12\.59/);
    assert.match(await content(), /Recompensas por referidos[\s\S]*\$75\.00[\s\S]*Retiros en proceso[\s\S]*\$25\.00/);
    assert.match(await content(), /Importes fuera del saldo total[\s\S]*\$10\.00[\s\S]*\$15\.00/);
    assert.ok(await page.$eval('#account-credit', el => el.getBoundingClientRect().top < window.innerHeight));
    assert.ok(await page.$('a[href="/referrals"]'));
    assert.equal(await page.$('a[href="/my-earnings"]'), null);
    assert.match(await content(), /Crédito recibido/);
    assert.match(await content(), /Cotización #789 · Orden #33/);
    assert.doesNotMatch(await content(), /Reembolsar|Guardar como crédito/);
    assert.deepEqual(calls, [{ path: '/api/payments/account-credit', body: null }]);
    await checkWidth();
    data = { account: null };
    await click('Actualizar');
    await page.waitForFunction(() => window.refreshed === 1);
    await visible('No se pudo cargar el historial');
    assert.doesNotMatch(await content(), /Crédito utilizado/);
    data = transferred;
    await click('Reintentar');
    await visible('Crédito utilizado');
    assert.deepEqual(calls.map(c => c.path), Array(3).fill('/api/payments/account-credit'));
    await page.evaluate(() => { window.balance = { visible: false }; window.renderCard(); });
    await visible('El saldo no está disponible');
    assert.doesNotMatch(await content(), /Crédito utilizado|\$|Recompensas/);
    await fresh({ balance: { ...balance, total: '0.00', credit: { ...balance.credit, available: '0.00', reserved: '0.00' },
      referrals: null }, data: { account: { ...transferred.account, available: '0.00', reserved: '0.00' } } });
    await visible('Credit used');
    assert.match(await content(), /Account credit[\s\S]*\$0\.00/);
    assert.equal(await page.$('a[href="/referrals"]'), null);
    console.log('PASS non-admin isolation, balance drill-down, refresh and credit history at zero on mobile');

    await page.setViewport({ width: 1280, height: 820 });
    await fresh({ balance: { ...balance, total: '275.00', credit: { available: '0.00', reserved: '0.00', hasHistory: false },
      earnings: { payable: '175.00', carryforward: '4.50' } } });
    await visible('Earnings to receive');
    assert.match(await content(), /My Balance[\s\S]*\$275\.00[\s\S]*\$175\.00[\s\S]*\$4\.50/);
    assert.ok(await page.$('a[href="/my-earnings"]'));
    assert.equal(await page.$('#account-credit'), null);
    assert.deepEqual(calls, []);
    await checkWidth();
    await fresh({ balance, balanceError: true });
    await visible('Could not load your balance');
    assert.doesNotMatch(await content(), /Credit history|\$/);
    assert.deepEqual(calls, []);
    console.log('PASS personal earnings only when authorized, no unrelated history reads or stale balance on error');

    await page.setViewport({ width: 360, height: 760 });
    await fresh({ locale: 'es', overrides: { currentUserId: 2, isAdmin: false, canRecordManualPayment: false },
      data: { history: { canReview: false, creditApplied: '42.59', reviewPending: false, receipts: [], refunds: [] } } });
    await click('Historial de pagos');
    await visible('Crédito de la cuenta aplicado al proyecto');
    assert.match(await page.$eval('#payment-history', el => el.innerText), /\$42.59/);
    assert.doesNotMatch(await content(), /Aún no se han registrado pagos|Guardar como crédito|Reembolsar/);
    console.log('PASS credit-only payment history shows applied account credit without a cash receipt');

    await fresh({ overrides: { canRecordManualPayment: false, currentUserId: 2, isAdmin: false, estimateId: 64,
      order: null, estimateStatus: 'Active', materialAmount: 100, paymentSchedule: null } });
    await visible('Use account credit');
    await page.click('#apply-account-credit');
    await visible('Account credit applied');
    assert.match(await content(), /\$57.41/);
    assert.match(await content(), /Card total/);
    assert.deepEqual(calls.map(c => [c.path, c.body.estimateId, c.body.applyAccountCredit]), [
      ['/api/payments/preview', 64, undefined], ['/api/payments/preview', 64, true],
    ]);
    assert.deepEqual(errors, []);
    console.log('PASS eligible payer opts into account credit at checkout on a different estimate');
  } catch (error) {
    console.error(await content(), errors, calls);
    throw error;
  }
}

async function main() {
  const styles = await bundle();
  const browser = await puppeteer.launch({ headless: 'shell', pipe: true, args: ['--disable-background-networking'] });
  try { await verify(await browser.newPage(), styles); } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => {
    for (const name of fs.readdirSync(folder)) {
      if (fs.existsSync(file(name))) fs.unlinkSync(file(name));
    }
    fs.rmdirSync(folder);
  });
