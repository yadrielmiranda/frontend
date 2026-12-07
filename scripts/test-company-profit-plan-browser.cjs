// Run from backend: node scripts/test-company-profits-mysql.cjs --browser
// Mount the original Next routes on loopback with the API and users of that disposable test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const puppeteer = require('../../backend/node_modules/puppeteer');

const frontend = path.resolve(__dirname, '..');
const scratch = path.join(frontend, 'coverage');

function fixtureProject(dir) {
  function write(file, body) {
    const target = path.join(dir, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, body);
  }
  write('package.json', JSON.stringify({ name: 'profit-plan-browser-test', private: true }));
  const source = path.join(frontend, 'src');
  write('jsconfig.json', JSON.stringify({ compilerOptions: { baseUrl: '.', paths: {
    '@/*': [path.relative(dir, source).replaceAll('\\', '/') + '/*'],
  } } }));
  write('next.config.js', `module.exports = { devIndicators: false, experimental: { externalDir: true },
    webpack(config) { config.cache = false; config.resolve.alias['@'] = ${JSON.stringify(source)}; return config; } };`);
  // These wrappers use the same pages, access layouts, API client and controls as the portal.
  for (const route of ['settings/page', 'settings/layout', 'settings/(write)/layout',
    'settings/(write)/company-profits/page', 'my-earnings/page']) {
    write('app/' + route + '.jsx', 'export { default } from ' + JSON.stringify('@/app/' + route) + ';');
  }
  write('app/page.jsx', `
    import { cookies } from 'next/headers';
    import { LoginDialogProvider } from '@/contexts/LoginDialogContext';
    import { AuthProvider } from '@/contexts/AuthContext';
    import { UserDropdown } from '@/components/user-dropdown';
    export default async function AccountMenuPage() {
      const locale = (await cookies()).get('fixture-language')?.value === 'es' ? 'es' : 'en';
      return <LoginDialogProvider><AuthProvider><UserDropdown locale={locale}/></AuthProvider></LoginDialogProvider>;
    }`);
  write('app/ready.jsx', `'use client';
    import { usePathname } from 'next/navigation';
    import { useEffect } from 'react';
    export default function Ready() {
      const route = usePathname();
      useEffect(() => { document.documentElement.dataset.fixtureRoute = route; }, [route]);
      return null;
    }`);
  write('app/layout.jsx', `
    import { cookies } from 'next/headers';
    import Ready from './ready';
    import { PortalLanguageProvider } from '@/contexts/PortalLanguageContext';
    import { CompanyBrandingProvider } from '@/contexts/CompanyBrandingContext';
    export default async function Layout({ children }) {
      const locale = (await cookies()).get('fixture-language')?.value === 'es' ? 'es' : 'en';
      return <html lang={locale}><body><CompanyBrandingProvider>
        <PortalLanguageProvider initialLocale={locale}>{children}<Ready /></PortalLanguageProvider>
      </CompanyBrandingProvider></body></html>;
    }`);
}

async function clickButton(page, name, scope) {
  const root = scope || page;
  const button = await root.waitForSelector('::-p-aria([name="' + name + '"][role="button"])', { visible: true });
  await page.waitForFunction(el => el.isConnected && !el.disabled, {}, button);
  await button.click();
}

async function action(page, button, apiPath, scope) {
  let response;
  try {
    [response] = await Promise.all([page.waitForResponse(r =>
      r.request().method() === 'POST' && new URL(r.url()).pathname === apiPath), clickButton(page, button, scope)]);
  } catch (error) { throw new Error('Browser action "' + button + '" did not reach ' + apiPath, { cause: error }); }
  const body = await response.json();
  assert(response.ok(), JSON.stringify(body));
  return body;
}

async function openProfitSettings(page, origin, locale) {
  await page.setCookie({ name: 'fixture-language', value: locale, url: origin });
  assert.equal((await page.goto(origin + '/settings', { waitUntil: 'domcontentloaded' })).status(), 200);
  await page.waitForFunction(() => document.documentElement.dataset.fixtureRoute === '/settings');
  const link = await page.waitForSelector('a[href="/settings/company-profits"]', { visible: true });
  assert.match(await link.evaluate(a => a.textContent), locale === 'es' ? /Reparto de ganancias/ : /Company profit sharing/i);
  await link.click();
  await page.waitForFunction(() => document.documentElement.dataset.fixtureRoute === '/settings/company-profits');
}

function assertNoDraftUI(visibleText) {
  assert.doesNotMatch(visibleText, /\b(?:drafts?|borrador(?:es)?|new version|nueva versión|review and publish|revisar y publicar|confirm and publish|confirmar y publicar|edit|editar|publish|publicar)\b/i);
}

async function assertReadOnlyPlan(page, locale, users) {
  const heading = locale === 'es' ? 'Plan de reparto' : 'Profit-sharing plan';
  const state = await page.evaluate(title => {
    const section = [...document.querySelectorAll('section')].find(el => el.querySelector('h2')?.textContent === title);
    const disclosure = section.closest('details');
    if (!disclosure.open) disclosure.querySelector('summary').click();
    const row = [...section.querySelectorAll('tr')].find(tr => tr.cells[0]?.textContent === 'v1');
    return {
      text: section.innerText,
      controls: [...section.querySelectorAll('form, button, select, input, textarea, [role="button"]')].map(el => el.outerHTML),
      headers: row ? [...row.closest('table').querySelectorAll('th')].map(th => th.textContent.trim()) : [],
      cells: row ? [...row.cells].map(td => td.innerText) : [],
    };
  }, heading);
  assertNoDraftUI(state.text);
  assert.doesNotMatch(state.text, /79\s*%/); // The old draft's rules are never presented as confirmed terms.
  assert.deepEqual(state.controls, []);
  assert.equal(state.cells[0], 'v1');
  assert.equal(state.cells[state.headers.indexOf(locale === 'es' ? 'Estado' : 'Status')], locale === 'es' ? 'En vigor' : 'In effect');
  for (const [label, account] of [['Yadriel', users.partnerA], ['Anthony', users.partnerB]]) {
    assert.equal(state.cells[state.headers.indexOf(label)], account.firstName + ' ' + account.lastName + ' · #' + account.id);
  }
  const material = state.cells[state.headers.indexOf(locale === 'es' ? 'Regla de material' : 'Material rule')];
  assert.match(material, /Impact Plus 50\s*%.*Authentic 50\s*%/);
  assert.match(material, /Yadriel 50\s*%.*Anthony 50\s*%/);
  assert.match(state.cells[state.headers.indexOf(locale === 'es' ? 'Instalación neta' : 'Net installation')], /Impact Plus 100\s*%/);
}

async function exercise(page, origin, { db, users, createOrder, makeCharge, cutoff, run: reconcile }, tokens) {
  assert.equal(cutoff.toISOString(), '2026-12-07T05:00:00.000Z');
  const order = await createOrder('SPLIT-BROWSER');
  assert(order.order.date < cutoff);
  const old = await makeCharge(order, 'browser-before', new Date(+cutoff - 1000), [{ parts: { material: '21.40' } }]);
  const first = await makeCharge(order, 'browser-at', cutoff, [{ parts: { material: '42.80' } }]);
  const second = await makeCharge(order, 'browser-after', new Date(+cutoff + 1000), [{ parts: { material: '42.80' } }]);
  await reconcile(order, old);
  await Promise.all([reconcile(order, second), reconcile(order, second)]);
  // The earlier handler persisted the first receipt without notifying the ledger.
  const previousDraft = await db.companyProfitPlanDraft.create({ data: { yadrielUserId: users.partnerB.id,
    anthonyUserId: users.partnerA.id, materialImpactBps: 7900, authenticYadrielBps: 800 } });
  const { checkEarningsAccess } = require('./test-company-profit-access-browser.cjs');
  await checkEarningsAccess(page, origin, users.partnerA, tokens.partnerA, 'es', false);
  await page.setCookie({ name: 'fixture-session', value: tokens.admin, url: origin, httpOnly: true });
  const posts = [];
  page.on('request', req => {
    if (req.method() === 'POST' && new URL(req.url()).pathname.startsWith('/api/company-profits/plans/'))
      posts.push({ route: new URL(req.url()).pathname, payload: JSON.parse(req.postData()) });
  });
  let form;
  for (const locale of ['en', 'es']) {
    await openProfitSettings(page, origin, locale);
    form = await page.waitForSelector('form:has(select[name="yadrielUserId"])', { visible: true });
    const initial = await form.evaluate(el => {
      const section = el.closest('section');
      return { selects: [...section.querySelectorAll('select')].map(s => [s.name, s.value]),
        buttons: [...section.querySelectorAll('button')].map(b => b.textContent.trim()),
        inputs: section.querySelectorAll('input:not([type="hidden"])').length, text: section.innerText };
    });
    assert.deepEqual(initial.selects, [['yadrielUserId', ''], ['anthonyUserId', '']]);
    assert.deepEqual(initial.buttons, [locale === 'es' ? 'Guardar cuentas' : 'Save accounts']);
    assert.equal(initial.inputs, 0);
    assertNoDraftUI(initial.text);
    assert.match(initial.text, /50\s*%/);
    assert.match(initial.text, /100\s*%/);
  }
  await page.waitForFunction((ids, start) => ids.every(id => document.body.innerText.includes(id)) &&
    document.body.innerText.includes(start),
    {}, [first.charge.id, second.charge.id], cutoff.toISOString());
  assert(!await page.evaluate(id => document.body.innerText.includes(id), old.charge.id));
  assert.equal(await db.companyProfitCapture.count(), 0);
  await (await form.$('select[name="yadrielUserId"]')).select(String(users.partnerA.id));
  await (await form.$('select[name="anthonyUserId"]')).select(String(users.partnerB.id));
  assert.deepEqual(posts, []);
  const accountsPath = '/api/company-profits/plans/accounts';
  const plan = await action(page, 'Guardar cuentas', accountsPath, form);
  await page.waitForFunction(version => [...document.querySelectorAll('[role="status"]')].some(el =>
    el.textContent.trim() === 'Cuentas guardadas.') && [...document.querySelectorAll('td')].some(el =>
      el.textContent.trim() === 'v' + version) && !document.querySelector('form:has(select[name="yadrielUserId"])'), {}, plan.version);
  assert.deepEqual(posts.map(p => p.route), [accountsPath]);
  assert.deepEqual(Object.keys(posts[0].payload).sort(), ['anthonyUserId', 'requestKey', 'yadrielUserId']);
  assert.deepEqual([plan.materialImpactBps, plan.authenticYadrielBps, plan.installationImpactBps], [5000, 5000, 10000]);
  assert.equal(plan.effectiveAt, cutoff.toISOString());
  assert.equal(plan.yadrielUserId, users.partnerA.id);
  assert.equal(plan.anthonyUserId, users.partnerB.id);
  assert.equal(plan.version, 1);
  const savedPlan = await db.companyProfitPlan.findUniqueOrThrow({ where: { id: plan.id } });
  const savedPlanActions = await db.companyProfitPlanAction.findMany({ orderBy: { id: 'asc' } });
  await assertReadOnlyPlan(page, 'es', users);
  assert.deepEqual(await db.companyProfitPlanDraft.findUnique({ where: { id: previousDraft.id } }), previousDraft);
  assert.equal(await db.companyProfitPlanAction.count({ where: { action: 'ACCOUNTS_SAVED' } }), 1);
  assert.equal(await db.companyProfitPendingCapture.count(), 0);
  assert.equal(await db.companyProfitEntry.count(), 2);
  await Promise.all([reconcile(order, first), reconcile(order, second), reconcile(order, old)]);
  assert.equal(await db.companyProfitPendingCapture.count(), 0);
  assert.equal(await db.companyProfitCapture.count(), 2);
  assert.equal(await db.companyProfitEntry.count(), 2);
  await openProfitSettings(page, origin, 'en');
  await assertReadOnlyPlan(page, 'en', users);
  assert.deepEqual(await page.$$eval('main dl dt', rows => rows.map(row => row.textContent)), ['Earned', 'Expenses', 'Paid', 'To pay']);
  const payout = await page.waitForSelector('form:has(select option[value="YADRIEL/' + users.partnerA.id + '"])', { visible: true });
  await (await payout.$('select')).select('YADRIEL/' + users.partnerA.id);
  const amountInput = await payout.waitForSelector('input[type="number"][max]');
  const previousCents = Math.round(100 * Number(await amountInput.evaluate(el => el.max)));
  assert(previousCents > 123, 'The fixture payment must be partial.');
  await amountInput.type('1.23');
  const reference = 'Browser fixture partial settlement';
  await (await payout.waitForSelector('input[maxlength="150"]')).type(reference);
  assert(await payout.evaluate(el => el.checkValidity()), 'The partial payment fields must be valid before submitting.');
  const paid = await action(page, 'Record payment', '/api/company-profits/payouts', payout);
  assert.equal(Number(paid.amount), 1.23);
  assert.equal(paid.userId, users.partnerA.id);
  await page.waitForFunction(ref => Array.from(document.querySelectorAll('td')).some(c => c.textContent === ref), {}, reference);
  const remaining = ((previousCents - 123) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  await page.waitForFunction((accountId, balance) => Array.from(document.querySelectorAll('tr')).some(r =>
    r.cells[0]?.textContent === 'Yadriel · #' + accountId && r.cells[4]?.textContent === balance), {}, users.partnerA.id, remaining);
  await openProfitSettings(page, origin, 'es');
  await assertReadOnlyPlan(page, 'es', users);
  await page.waitForFunction(() => document.body.innerText.includes('Planes y liquidaciones de Company'));
  await page.evaluate(() => {
    const summary = [...document.querySelectorAll('summary')].find(el => el.textContent.includes('Detalle de cobros y movimientos'));
    if (!summary.parentElement.open) summary.click();
  });
  await page.waitForFunction(ref => document.body.innerText.includes(ref), {}, reference);
  for (const [actor, allowed, locale] of [
    ['admin', false, 'en'], ['client', false, 'es'], ['externalDealer', false, 'en'],
    ['externalSubdealer', false, 'es'], ['distributor', false, 'en'], ['operator', false, 'es'],
    ['tech', false, 'en'], ['partnerA', true, 'es'], ['partnerB', true, 'en'], ['dealer', true, 'es'],
    ['internalDealerZero', true, 'en'], ['internalSubdealer', true, 'es'],
  ]) {
    try {
      await checkEarningsAccess(page, origin, users[actor], tokens[actor], locale, allowed,
        ['internalDealerZero', 'internalSubdealer'].includes(actor));
    } catch (error) {
      throw new Error('Chrome access check failed for ' + actor + ' at ' + new URL(page.url()).pathname, { cause: error });
    }
  }
  console.log('PASS Chrome authenticated account menu, direct personal page, zero-balance participants, role exclusions and independent My referrals link in EN/ES');
  await page.setCookie({ name: 'fixture-session', value: tokens.admin, url: origin, httpOnly: true });
  await openProfitSettings(page, origin, 'en');
  const accountUrl = '/settings/company-profits?beneficiary=YADRIEL&userId=' + users.partnerA.id;
  const accountLink = await page.waitForSelector('a[href="' + accountUrl + '"]', { visible: true });
  await accountLink.click();
  await page.waitForFunction(ref => document.querySelector('main h1')?.textContent === 'Account history' &&
    document.body.innerText.includes(ref), {}, reference);
  for (const [beneficiary, userId] of [['ANTHONY', users.partnerB.id], ['IMPACT_PLUS', null], ['DEALER', users.dealer.id]]) {
    await page.goto(origin + '/settings/company-profits?' + new URLSearchParams({ beneficiary, ...(userId ? { userId } : {}) }));
    assert.equal(await page.$eval('main h1', el => el.textContent), 'Account history');
    assert(!await page.evaluate(ref => document.body.innerText.includes(ref), reference));
  }
  const fixtureKey = require('node:crypto').randomUUID;
  await db.companyProfitPayout.createMany({ data: Array.from({length: 41}, (_, i) => ({ beneficiary: 'YADRIEL',
    userId: users.partnerA.id, amount: '0.01', reference: 'Paged payment ' + i, recordedById: users.admin.id, requestKey: fixtureKey() })) });
  await page.goto(origin + accountUrl);
  assert.equal(await page.$$eval('main tbody tr', rows => rows.length), 40);
  const nextPage = await page.waitForSelector('a[href="' + accountUrl + '&page=2"]', { visible: true });
  await nextPage.click();
  await page.waitForFunction(ref => document.body.innerText.includes(ref) &&
    document.body.innerText.includes('Paged payment 0') && !document.body.innerText.includes('Paged payment 40'), {}, reference);
  assert.equal(await page.$$eval('main tbody tr', rows => rows.length), 2);
  await require('./test-company-profit-expenses-browser.cjs').run({ page, origin, db, users,
    partnerToken: tokens.partnerA, openProfitSettings, action });
  assert.deepEqual(posts.map(p => p.route), [accountsPath]);
  assert.deepEqual(await db.companyProfitPlanAction.findMany({ orderBy: { id: 'asc' } }), savedPlanActions);
  assert.deepEqual(await db.companyProfitPlan.findMany(), [savedPlan]);
  assert.deepEqual(await db.companyProfitPlanDraft.findUniqueOrThrow({ where: { id: previousDraft.id } }), previousDraft);
  console.log('PASS Chrome Settings EN/ES, initial account selection, read-only v1 on fresh visits with a previous draft, matching accounts and rules, one account save and partial settlement');
}

// Keep Next's compilers and watchers out of the API process. On Windows they can
// retain cache files beyond next.close(); cleanup follows the child's exit.
async function serve({ temp, sessions, api }) {
  let handler;
  const web = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (!url.pathname.startsWith('/api/')) return await handler(req, res);
        const cookie = (req.headers.cookie || '').split('; ').find(item => item.startsWith('fixture-session='));
        const session = sessions.find(s => cookie === 'fixture-session=' + s.token);
        if (!session) {
          res.writeHead(401).end(); return;
        }
        const json = data => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(data)); };
        if (url.pathname === '/api/auth/me') return json({ user: session.user });
        if (url.pathname === '/api/auth/profile') return json(session.user);
        if (url.pathname === '/api/notifications') return json([]);
        if (url.pathname === '/api/brandings/company/public') return json({ name: 'Test company' });
        if (!url.pathname.startsWith('/api/company-profits/')) { res.writeHead(404).end(); return; }
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const actual = await fetch(new URL(url.pathname.slice(4) + url.search, api), {
          method: req.method, headers: { 'fixture-actor': session.actor, 'content-type': 'application/json' },
          ...(chunks.length ? { body: Buffer.concat(chunks) } : {}),
        });
        res.writeHead(actual.status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end(await actual.text());
      } catch (error) { res.writeHead(500).end(String(error.message)); }
  });
  await new Promise((resolve, reject) => { web.once('error', reject); web.listen(0, '127.0.0.1', resolve); });
  const port = web.address().port;
  const origin = 'http://127.0.0.1:' + port;
  Object.assign(process.env, { NEXT_PUBLIC_APP_URL: origin, NEXT_PUBLIC_API_URL: origin, NEXT_TELEMETRY_DISABLED: '1' });
  const nextApp = require('next')({ dev: true, dir: temp, hostname: '127.0.0.1', port });
  process.once('disconnect', async () => {
    try { await nextApp.close(); }
    finally { web.closeAllConnections(); process.exit(0); }
  });
  await nextApp.prepare();
  handler = nextApp.getRequestHandler();
  web.on('upgrade', nextApp.getUpgradeHandler());
  process.send({ origin });
}

if (require.main === module && process.send && process.argv[2] === '--serve') {
  process.once('message', args => serve(args).catch(error => {
    process.send({ error: error.message }, () => process.exit(1));
  }));
}

exports.run = async function runBrowser(context) {
  const { app, db, users } = context;
  const [target] = await db.$queryRawUnsafe('SELECT DATABASE() AS name');
  assert.match(target.name, /^impact_split_test_[a-f0-9]{32}$/);
  fs.mkdirSync(scratch, { recursive: true });
  const temp = fs.mkdtempSync(path.join(scratch, 'profit-plan-browser-'));
  const tokens = Object.fromEntries(Object.keys(users).map(actor => [actor, randomUUID()]));
  let server, browser;
  try {
    fixtureProject(temp);
    if (!app.getHttpServer().listening) await app.listen(0, '127.0.0.1');
    const api = new URL(await app.getUrl());
    assert.equal(api.hostname, '127.0.0.1');
    server = fork(__filename, ['--serve'], { cwd: temp, execArgv: [], windowsHide: true });
    const startup = Promise.race([once(server, 'message'), once(server, 'exit').then(() => {
      throw new Error('The Next fixture stopped during startup.');
    })]);
    const sessions = Object.entries(tokens).map(([actor, sessionToken]) => ({ actor, token: sessionToken,
      user: { id: users[actor].id, username: users[actor].username, role: { name: users[actor].role.name } } }));
    server.send({ api: api.origin, temp, sessions });
    const [{ origin, error }] = await startup;
    if (error) throw new Error(error);
    browser = await puppeteer.launch({ headless: true, pipe: true, userDataDir: path.join(temp, 'browser-profile'),
      ...(process.env.PUPPETEER_EXECUTABLE_PATH ? { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH } : {}) });
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', r => errors.push(new URL(r.url()).pathname + ': ' + r.failure()?.errorText));
    await page.setRequestInterception(true);
    page.on('request', request => new URL(request.url()).origin === origin ? request.continue() : request.abort());
    page.setDefaultTimeout(45000);
    await page.setCookie({ name: 'fixture-session', value: tokens.admin, url: origin, httpOnly: true });
    try { await exercise(page, origin, context, tokens); }
    catch (error) {
      const excerpt = await page.evaluate(() => Array.from(document.querySelectorAll('form')).map(form => ({
        controls: Array.from(form.elements, el => ({ tag: el.tagName, type: el.type,
          value: el.value, disabled: el.disabled, valid: el.validity?.valid })),
        alerts: form.parentElement?.querySelector('[role="status"],[role="alert"]')?.textContent,
      }))).catch(() => []);
      throw new Error(error.message + '\n' + JSON.stringify(excerpt) + '\n' + errors.slice(-8).join('\n'), { cause: error });
    }
  } finally {
    try { if (browser) await browser.close(); }
    finally {
      if (server && server.exitCode == null && server.signalCode == null) {
        const stopped = once(server, 'exit');
        if (server.connected) server.disconnect();
        const timer = setTimeout(() => server.kill(), 5000);
        try { await stopped; } finally { clearTimeout(timer); }
      }
      if (path.dirname(path.resolve(temp)) === scratch && path.basename(temp).startsWith('profit-plan-browser-'))
        fs.rmSync(temp, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 });
    }
  }
};
