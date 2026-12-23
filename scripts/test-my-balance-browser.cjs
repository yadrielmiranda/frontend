// node scripts/test-my-balance-browser.cjs
// Mount the portal header, notification menu and My Balance together with synthetic sessions.
// All requests, including the credit history and the notification read receipt, stay in this fixture.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('../../backend/node_modules/puppeteer');
const webpack = require('next/dist/compiled/webpack/webpack');

const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, 'coverage'), { recursive: true });
const dir = fs.mkdtempSync(path.join(root, 'coverage/balance-'));
const file = (name) => path.join(dir, name);
const write = (name, content) => fs.writeFileSync(file(name), content);

async function bundle() {
  write(
    'session.js',
    [
      'export const useAuth = () => window.session, useLoginDialog = () => ({});',
      'export const usePortalLanguage = () => ({locale: window.locale});',
      'export const useCompanyBranding = () => ({companyName: "Authentic Evolution Co"});',
      'export const usePathname = () => location.pathname;',
      'export const useRouter = () => ({push: window.goto, replace: window.goto, refresh() {}});',
      'export const PortalInstallMenuItem = () => null;',
      'export const PlatformTermsGate = ({children}) => children;',
    ].join('\n'),
  );
  write(
    'link.tsx',
    'export default function Link({prefetch, ...props}) {return <a {...props} onClick={e=>{e.preventDefault();props.onClick?.(e);window.goto(props.href)}}/>}',
  );
  write('image.tsx', 'export default function Image({priority,unoptimized,...props}) {return <img {...props}/> }');
  write(
    'test.tsx',
    [
      'import { createRoot } from "react-dom/client";',
      'import { AppShell } from "@/components/app-shell";',
      'import { MyBalanceClient } from "@/app/my-balance/my-balance-client";',
      'const root = createRoot(document.querySelector("#app"));',
      'window.session = {isAuthenticated: true, user:{id:1, role:{name:"dealer"}, username:"MyAccount"},',
      '  notifications:[], refreshNotifications:()=>{}, setNotifications:fn=>{session.notifications=fn(session.notifications);render()}};',
      'window.locale="en";',
      'window.goto = path=>{history.pushState({}, "", path); render()};',
      'window.render = () => root.render(<AppShell>{location.pathname==="/my-balance" && <MyBalanceClient/>}</AppShell>);render();',
    ].join('\n'),
  );
  write(
    'load.cjs',
    'const ts=require(' +
      JSON.stringify(require.resolve('typescript')) +
      ');' +
      'module.exports=function(s){return ts.transpileModule(s,{fileName:this.resourcePath,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX}}).outputText;}',
  );
  webpack.init();
  await new Promise((resolve, reject) =>
    webpack.webpack(
      {
        mode: 'development',
        context: root,
        entry: file('test.tsx'),
        devtool: false,
        output: { path: dir, filename: 'bundle.js', publicPath: '/' },
        plugins: [
          new webpack.webpack.DefinePlugin({ 'process.env.NEXT_PUBLIC_API_URL': JSON.stringify('https://portal.test') }),
        ],
        resolve: {
          extensions: ['.tsx', '.ts', '.js', '.mjs'],
          modules: [path.join(root, 'node_modules'), 'node_modules'],
          alias: {
            'next/headers': false,
            'next/navigation': file('session.js'),
            'next/link': file('link.tsx'),
            'next/image': file('image.tsx'),
            ...Object.fromEntries(
              [
                'contexts/AuthContext',
                'contexts/PortalLanguageContext',
                'contexts/CompanyBrandingContext',
                'contexts/LoginDialogContext',
                'components/pwa/portal-install-button',
                'components/platform-terms/platform-terms-gate',
              ].map((key) => ['@/' + key, file('session.js')]),
            ),
            '@': path.join(root, 'src'),
          },
        },
        module: {
          rules: [
            { test: /\.png$/, type: 'asset/inline' },
            { test: /\.tsx?$/, exclude: /node_modules/, use: [file('load.cjs')] },
          ],
        },
      },
      (error, stats) =>
        error || stats.hasErrors() ? reject(error || stats.toString({ all: false, errors: true })) : resolve(),
    ),
  );
  const css = path.join(root, 'src/app/globals.css');
  return (
    await require('postcss')([require('@tailwindcss/postcss')()]).process(
      fs
        .readFileSync(css, 'utf8')
        .replace(
          '@import "tailwindcss";',
          '@import "tailwindcss" source(none);\n@source "./my-balance";\n@source "../components/*.tsx";\n@source "../components/ui";',
        ),
      { from: css },
    )
  ).css;
}

async function verify(page, css) {
  const errors = [],
    calls = [];
  const credit = { available: '42.59', reserved: '0.00', hasHistory: true };
  const referrals = { available: '60.00', reserved: '40.00', pending: '30.00', adjustmentDebt: '0.00' };
  const initial = {
    visible: true,
    total: '0.00',
    credit: null,
    referrals: { ...referrals, available: '0.00', reserved: '0.00' },
    earnings: null,
  };
  const full = { ...initial, total: '142.59', credit, referrals };
  const hiddenByAccount = new Map();
  const preferencePath = '/api/my-balance/visibility';
  let sessionId = 1, failSave = false;
  let balance = initial,
    holdRequest;
  page.setDefaultTimeout(6000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const u = new URL(req.url());
    const json = (body, status = 200) =>
      req.respond({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (u.protocol === 'data:') return req.continue();
    if (u.origin !== 'https://portal.test') {
      errors.push(req.url());
      return req.abort();
    }
    if (u.pathname === '/public/demo')
      return req.respond({
        contentType: 'text/html',
        body: '<!doctype html><html><head><meta charset="utf-8"></head><body><div id="app"></div></body></html>',
      });
    if (u.pathname === '/favicon.ico') return req.respond({ status: 204 });
    if (/^\/country-flags\/(ES|US)\.svg$/.test(u.pathname))
      return req.respond({ contentType: 'image/svg+xml', body: fs.readFileSync(path.join(root, 'public', u.pathname)) });
    calls.push(req.method() + ' ' + u.pathname + u.search);
    if (u.pathname === preferencePath && !u.search && req.method() === 'PATCH') {
      const { hidden } = JSON.parse(req.postData());
      if (failSave) return json({}, 500);
      hiddenByAccount.set(sessionId, hidden);
      return json({ hidden });
    }
    if (u.pathname === '/api/my-balance' && !u.search && req.method() === 'GET') {
      const data = balance?.visible ? { ...balance, hidden: hiddenByAccount.get(sessionId) ?? false } : balance;
      if (holdRequest) {
        holdRequest(() => json(data));
        holdRequest = undefined;
        return;
      }
      return json(data, balance ? 200 : 500);
    }
    if (u.pathname === '/api/company-profits/me/access') return json({ canViewMyEarnings: false });
    if (/^\/api\/notifications\/(8|9)\/read$/.test(u.pathname) && req.method() === 'PATCH') return json({});
    if (u.pathname === '/api/payments/account-credit')
      return json({
        account: {
          ...credit,
          entries: [
            {
              kind: 'TRANSFER',
              id: '1',
              amount: '42.59',
              orderNumber: 'ORD-1032',
              estimateNumber: '191229',
              createdAt: '2026-12-21T18:00:00Z',
            },
          ],
        },
      });
    errors.push(req.url());
    return req.abort();
  });
  const badge = '[data-my-balance]';
  const visibility = '[data-balance-visibility]';
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const expectText = (selector, text) =>
    page.waitForFunction((s, t) => document.querySelector(s)?.innerText.includes(t), {}, selector, text);
  const noOverflow = async () => {
    const { width, viewport } = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth }));
    assert(width <= viewport, 'Content width ' + width + ' exceeds viewport ' + viewport);
  };
  const view = (width) => page.setViewport({ width, height: 780 });
  const account = (id, name) => {
    sessionId = id;
    return page.evaluate(
      (id, name) => {
        session.user = { ...session.user, id, role: { name } };
        session.notifications = [];
        render();
      },
      id,
      name,
    );
  };
  const mount = async () => {
    sessionId = 1;
    await page.goto('https://portal.test/public/demo');
    await page.addStyleTag({ content: css });
    await page.addScriptTag({ path: file('bundle.js') });
  };
  const save = async (selector, hidden) => {
    await page.waitForSelector(selector + ':not(:disabled)', { visible: true });
    const [reply] = await Promise.all([
      page.waitForResponse(r => new URL(r.url()).pathname === preferencePath && r.request().method() === 'PATCH'),
      page.click(selector),
    ]);
    assert.deepEqual(JSON.parse(reply.request().postData()), { hidden });
    assert.equal(reply.status(), failSave ? 500 : 200);
    await page.waitForSelector(visibility + ':not(:disabled)', { visible: true });
    await expectText(badge, hidden || failSave ? '****' : '$142.59');
  };
  const toggle = async (action, hidden) => {
    const url = page.url();
    await save(visibility + '[aria-label="' + action + '"]', hidden);
    assert.equal(page.url(), url);
    assert.equal(await page.$('[role=dialog]'), null);
    await noOverflow();
  };
  const openMasked = async (show, activity) => {
    await expectText(badge, '****');
    await page.waitForSelector(visibility + '[aria-label="' + show + '"]', { visible: true });
    await page.click(badge);
    await expectText('[role=dialog]', activity);
    // Include title, ARIA labels and visually hidden content in the privacy check.
    for (const selector of [badge, visibility, '[role=dialog]']) {
      const html = await page.$eval(selector, (node) => node.outerHTML);
      assert.doesNotMatch(html, /142\.59|42\.59|60\.00|40\.00|30\.00/);
    }
    await noOverflow();
  };
  await mount();
  await wait(220);
  assert.deepEqual(calls, []);
  await page.evaluate(() => goto('/estimates'));
  await page.waitForSelector('button[aria-label^="Account menu"]');
  await page.click('button[aria-label^="Account menu"]');
  await expectText('[role=menu] a[href="/my-balance"]', 'My Balance');
  assert.equal(await page.$(badge), null);
  assert.equal(await page.$(visibility), null);
  await page.click('[role=menu] a[href="/my-balance"]');
  await expectText('main', '$0.00');
  assert.equal(await page.$('#account-credit'), null);
  await page.evaluate(() => goto('/orders'));
  balance = full;
  await page.evaluate(() => {
    session.notifications = [
      {
        id: 8,
        actionUrl: '/my-balance#account-credit',
        dedupeKey: 'account-credit:fake',
        message: '+$42.59 · #ORD-1032\nWe added this credit to your account.',
        actionLabel: 'View credit history',
        createdAt: new Date().toISOString(),
      },
    ];
    session.unreadCount = 1;
    render();
  });
  await expectText(badge, '$142.59');
  const captureHeader = async name => {
    if (process.argv.includes('--screenshots')) await page.screenshot({
      path: path.join(root, 'coverage', 'balance-' + name + '.png'), clip: { x: 0, y: 0, width: page.viewport().width, height: 92 },
    });
  };
  for (const width of [320, 390, 420, 768, 1280, 1536]) {
    await view(width);
    await captureHeader('shown-' + width);
    await noOverflow();
  }
  await toggle('Hide balance', true);
  await captureHeader('hidden');
  await openMasked('Show balance', 'View activity');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role=dialog]', { hidden: true });
  await toggle('Show balance', false);
  await page.click(badge);
  await expectText('[role=dialog]', 'View activity');
  const detail = await page.$eval('[role=dialog]', (el) => el.innerText);
  for (const t of ['$142.59', '$42.59', '$60.00', '$40.00', 'Withdrawals in progress']) assert(detail.includes(t));
  assert(!detail.includes('$30.00'));
  await page.click('[role=dialog] a[href="/my-balance"]');
  await expectText('main', 'Amounts excluded from the total');
  await expectText('#account-credit', 'ORD-1032');
  assert.equal(calls.filter((call) => call === 'GET /api/payments/account-credit').length, 1);
  await view(360);
  await page.evaluate(() => {
    window.locale = 'es';
    goto('/orders');
  });
  await expectText(badge, '$142.59');
  await page.click(badge);
  await expectText('[role=dialog]', 'Ver movimientos');
  await noOverflow();
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role=dialog]', { hidden: true });
  await toggle('Ocultar saldo', true);
  await openMasked('Mostrar saldo', 'Ver movimientos');
  await page.click('[role=dialog] a[href="/my-balance"]');
  await expectText('main', '$142.59');
  await expectText('#account-credit', '$42.59');
  await expectText(badge, '****');
  await page.evaluate(() => goto('/orders'));
  await page.waitForSelector('[role=dialog]', { hidden: true });
  await toggle('Mostrar saldo', false);
  await toggle('Ocultar saldo', true);
  await page.click('button[aria-label="Notificaciones"]');
  await expectText('[role=menu]', 'Ver historial de crédito');
  await page.click('[role=menuitem] p');
  await expectText('#account-credit', 'Crédito recibido');
  assert.equal(new URL(page.url()).hash, '#account-credit');
  assert(calls.includes('PATCH /api/notifications/8/read'));
  await noOverflow();
  // The previous account's delayed response may arrive after a different user signs in.
  let release;
  holdRequest = (respond) => {
    release = respond;
  };
  const pending = page.waitForRequest((req) => new URL(req.url()).pathname === '/api/my-balance');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await pending;
  balance = { visible: false };
  await account(2, 'operator');
  await expectText('main', 'no está disponible');
  await release();
  await wait(150);
  assert.equal(await page.$(badge), null);
  assert.equal(await page.$(visibility), null);
  assert.equal(await page.$('#account-credit'), null);
  balance = { ...initial, total: '53.00', referrals: null, earnings: { payable: '53.00', carryforward: '0.00' } };
  await account(3, 'admin');
  await expectText(badge, '$53.00');
  await page.waitForSelector(visibility + '[aria-label="Ocultar saldo"]', { visible: true });
  await expectText('main', 'Ganancias por cobrar');
  assert.equal(await page.$('main a[href="/referrals"]'), null);
  await view(1536);
  await noOverflow();
  balance = {
    ...balance,
    total: '9999999999999999.99',
    earnings: { payable: '9999999999999999.99', carryforward: '0.00' },
  };
  await page.evaluate(() => {
    session.user.username = 'LongAccountNameForTesting';
    render();
    window.dispatchEvent(new Event('focus'));
  });
  await expectText('main', '$9,999,999,999,999,999.99');
  for (const width of [320, 360, 640, 1280, 1536]) {
    await view(width);
    await captureHeader('long-' + width);
    await noOverflow();
  }
  await view(320);
  await page.click(badge);
  await expectText('[role=dialog]', '$9,999,999,999,999,999.99');
  assert(await page.$eval('[role=dialog]', (node) => node.scrollWidth <= node.clientWidth));
  await page.keyboard.press('Escape');
  balance = null;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expectText('main', 'No se pudo consultar');
  assert.equal(await page.$(badge), null);
  balance = initial;
  await page.click('main header button');
  await expectText('main', '$0.00');
  assert.equal(await page.$(badge), null);
  assert.equal(await page.$(visibility), null);
  await account(4, 'technician');
  await page.waitForFunction(() => location.pathname === '/technician');
  const before = calls.length;
  await wait(150);
  assert.equal(calls.length, before);
  assert.equal(await page.$('[data-app-header]'), null);
  // A fresh document with no local preference restores account 1's choice from the API.
  balance = full;
  await page.evaluate(() => localStorage.clear());
  await mount();
  await page.evaluate(() => goto('/orders'));
  await openMasked('Show balance', 'View activity');
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role=dialog]', { hidden: true });
  await toggle('Show balance', false);
  await mount();
  await page.evaluate(() => goto('/orders'));
  await expectText(badge, '$142.59');
  // Another device changed the preference. Returning to this tab must read it without writing it back.
  const savesBeforeFocus = calls.filter(call => call === 'PATCH ' + preferencePath).length;
  for (const hidden of [true, false]) {
    hiddenByAccount.set(1, hidden);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expectText(badge, hidden ? '****' : '$142.59');
  }
  assert.equal(calls.filter(call => call === 'PATCH ' + preferencePath).length, savesBeforeFocus);
  // A response issued just before hiding must not put the visible amount back on screen.
  const reading = new Promise(resolve => { holdRequest = resolve; });
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  const stale = await reading;
  await toggle('Hide balance', true);
  await stale();
  await wait(250);
  await expectText(badge, '****');
  await toggle('Show balance', false);
  // Neither a failed hide nor a failed reveal should expose the balance.
  failSave = true;
  await toggle('Hide balance', true);
  assert.equal(hiddenByAccount.get(1), false);
  await page.waitForSelector(visibility + '[aria-label="Retry hiding balance"]', { visible: true });
  await expectText(badge, '****');
  failSave = false;
  await toggle('Retry hiding balance', true);
  assert.equal(hiddenByAccount.get(1), true);
  await page.evaluate(() => { window.locale = 'es'; render(); });
  failSave = true;
  await toggle('Mostrar saldo', false);
  assert.equal(hiddenByAccount.get(1), true);
  failSave = false;
  await toggle('Mostrar saldo', false);
  assert.equal(hiddenByAccount.get(1), false);
  await account(5, 'admin');
  for (const [lang, label, action, width] of [
    ['en', 'Notifications', 'Review order', 1280],
    ['es', 'Notificaciones', 'Revisar orden', 360],
  ]) {
    await view(width);
    await page.evaluate(lang => {
      window.locale = lang;
      session.notifications = [{
        id: 9, actionUrl: '/estimates/104/edit', dedupeKey: 'estimate:104:order-review:credit:admin',
        message: 'Estimate #191013 is pending order review. The required payment was completed using account credit.',
        actionLabel: 'Review order', createdAt: new Date().toISOString(), isRead: false,
      }];
      session.unreadCount = 1;
      goto('/estimates');
    }, lang);
    const bell = 'button[aria-label="' + label + '"]';
    await expectText(badge, '$142.59');
    await page.waitForSelector(bell, { visible: true });
    await page.click(bell);
    await expectText('[role=menu][data-state=open]', action);
    const reviewText = await page.$eval('[role=menuitem] p', p => p.innerText);
    assert.match(reviewText, /#191013/);
    assert.match(reviewText, lang === 'es' ? /crédito de la cuenta/ : /account credit/);
    await noOverflow();
    await page.click('[role=menuitem] p');
    await page.waitForFunction(() => location.pathname === '/estimates/104/edit');
    await page.waitForFunction(() => !document.querySelector('[role=menu]'));
  }
  assert.equal(calls.filter(call => call === 'PATCH /api/notifications/9/read').length, 2);
  assert.deepEqual(errors, []);
  console.log(
    'PASS My Balance in EN/ES, server visibility, reload, cross-session updates, save retry, zero, notice refresh, breakdown, navigation, history, permissions, error/retry, admin credit review and phone/desktop widths',
  );
}

async function main() {
  const css = await bundle();
  const browser = await puppeteer.launch({ headless: 'shell', pipe: true, args: ['--disable-background-networking'] });
  try {
    await verify(await browser.newPage(), css);
  } finally {
    await browser.close();
  }
}
main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const name of fs.readdirSync(dir)) fs.unlinkSync(file(name));
    fs.rmdirSync(dir);
  });
