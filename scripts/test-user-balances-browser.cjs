// node scripts/test-user-balances-browser.cjs
// Run the real list and detail pages with synthetic sessions. No portal or API server is contacted.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const puppeteer = require('../../backend/node_modules/puppeteer');
const webpack = require('next/dist/compiled/webpack/webpack');

const root = path.resolve(__dirname, '..');
fs.mkdirSync(path.join(root, 'coverage'), { recursive: true });
const dir = fs.mkdtempSync(path.join(root, 'coverage/user-balances-'));
const file = (name) => path.join(dir, name);
const write = (name, content) => fs.writeFileSync(file(name), content);

async function bundle() {
  write('session.js', `
    export const getCurrentUser = async () => window.session.user;
    export const useAuth = () => window.session;
    export const usePortalLanguage = () => ({locale: window.locale});
    export const useRouter = () => ({refresh: () => window.goto(location.href)});
    export const notFound = () => { throw Error("NOT_FOUND"); };
  `);
  write('link.tsx', `
    export default function Link({prefetch, ...props}) {
      return <a {...props} onClick={e => {e.preventDefault(); window.goto(props.href)}} />;
    }
  `);
  write('form.tsx', `
    export default function Form({prefetch, ...props}) {
      return <form {...props} onSubmit={e => {
        e.preventDefault();
        window.goto(props.action + "?" + new URLSearchParams(new FormData(e.currentTarget)));
      }} />;
    }
  `);
  write('test.tsx', `
    import {createRoot} from "react-dom/client";
    import {flushSync} from "react-dom";
    import List from "@/app/settings/(write)/user-balances/page";
    import Detail from "@/app/settings/(write)/user-balances/[id]/page";
    import ErrorView from "@/app/settings/(write)/user-balances/error";
    const root = createRoot(document.querySelector("#app"));
    window.signIn = (name, id = 1) => {
      window.session = {isAuthenticated: !!name, user: name ? {id, role: {name}} : null};
    };
    let view;
    window.paint = () => flushSync(() => root.render(<div key={++window.version}>{view}</div>));
    window.version = 0;
    window.goto = async path => {
      history.pushState({}, "", path);
      const id = location.pathname.split("/")[3];
      const params = Promise.resolve({id});
      const query = new URLSearchParams(location.search);
      const searchParams = Promise.resolve(Object.fromEntries([...query.keys()].map(key => {
        const values = query.getAll(key);
        return [key, values.length === 1 ? values[0] : values];
      })));
      try {
        view = await (id ? Detail : List)({params, searchParams});
      } catch (e) {
        if (e.message === "NOT_FOUND") view = <p id="missing">Not found</p>;
        else if (e.status === 500) view = <ErrorView reset={() => window.goto(location.href)} />;
        else throw e;
      }
      window.paint();
    };
  `);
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
            'next/form': file('form.tsx'),
            '@/lib/session': file('session.js'),
            '@/contexts/AuthContext': file('session.js'),
            '@/contexts/PortalLanguageContext': file('session.js'),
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
          '@import "tailwindcss" source(none);\n@source "./settings/(write)/user-balances";\n@source "../components/company-profits";\n@source "../components/payments";\n@source "../components/ui";',
        ),
      { from: css },
    )
  ).css;
}

const base = '/settings/user-balances';
const api = '/api/user-balances';
const zero = { credit: '0.00', referrals: '0.00', earnings: '0.00', payable: '0.00', total: '0.00' };
const external = { ...zero, credit: '42.59', referrals: '100.00', payable: '100.00', total: '142.59' };
const internal = { ...zero, earnings: '350.00', payable: '350.00', total: '350.00' };
const users = [
  { id: 32, username: 'fixture32', firstName: 'Test', lastName: 'External', companyName: 'A & B', role: 'DEALER_EXTERNAL', isActive: true, amounts: external },
  { id: 33, username: 'fixture33', firstName: 'Test', lastName: 'Internal', companyName: null, role: 'DEALER_INTERNAL', isActive: true, amounts: internal },
  { id: 34, username: 'fixture34', firstName: 'Test', lastName: 'Client', companyName: null, role: 'CLIENT', isActive: false, amounts: zero },
];
const totals = { ...external, earnings: '350.00', payable: '450.00', total: '492.59' };
const createdAt = '2026-06-23T12:00:00.000Z';

function fixture(url) {
  const page = Number(url.searchParams.get('page') || '1');
  if (url.pathname === api) {
    if (url.searchParams.get('q') === 'empty') return { count: 0, page, pages: 1, users: [], totals: zero };
    if (url.searchParams.get('role')) return { count: 1, page, pages: 1, users: [users[0]], totals: external };
    return { count: users.length, page, pages: 2, users: page === 1 ? users.slice(0, 2) : users.slice(2), totals };
  }
  const user = users.find(u => url.pathname === api + '/' + u.id);
  if (!user) return null;
  const detail = {
    user, page, hasMore: false, amounts: user.amounts,
    credit: { available: '0.00', reserved: '0.00' }, creditEntries: [],
    referrals: null, referralHistory: null, earnings: null, earningsHistory: null,
  };
  if (user.id === 32) return {
    ...detail, hasMore: page === 1, credit: { available: '42.59', reserved: '5.00' },
    creditEntries: [{ id: String(page), kind: 'TRANSFER', amount: '42.59', estimateNumber: '1234', orderNumber: 'ORD-C' + page, createdAt }],
    referrals: { available: '60.00', reserved: '40.00', pending: '30.00', adjustmentDebt: '0.00' },
    referralHistory: page > 1 ? null : {
      rewards: [{ id: 1, createdAt, orderNumber: 'ORD-R', reason: 'AVAILABLE', amount: '100.00', available: '100.00' }],
      payouts: [{ id: 2, requestedAt: createdAt, amount: '40.00', status: 'PROCESSING' }],
    },
  };
  if (user.id === 33) return {
    ...detail, credit: null, earnings: { payable: '350.00', carryforward: '0.00' },
    earningsHistory: {
      entries: [{ id: 1, beneficiary: 'DEALER', kind: 'RECOGNITION', status: 'PROVISIONAL', amount: '400.00',
        createdAt, effectiveAt: createdAt, orderNumber: 'ORD-E', estimateId: 42, estimateNumber: '1242' }],
      payouts: [{ id: 2, beneficiary: 'DEALER', reference: 'REF-1', amount: '50.00', createdAt }],
      expenses: [],
    },
  };
  return detail;
}

async function verify(page, css) {
  const errors = [], calls = [];
  let status = 200;
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  await page.setRequestInterception(true);
  page.on('request', req => {
    const url = new URL(req.url());
    if (url.origin === 'https://portal.test' && req.method() === 'GET') {
      if (url.pathname === base) return req.respond({
        contentType: 'text/html',
        body: '<!doctype html><meta name="viewport" content="width=device-width"><main id="app" class="p-4"></main>',
      });
      if (url.pathname === '/favicon.ico') return req.respond({ status: 204 });
      const data = fixture(url);
      if (data) {
        calls.push(url.pathname + url.search);
        return req.respond({ status, contentType: 'application/json', body: JSON.stringify(status === 200 ? data : {}) });
      }
    }
    errors.push('Unexpected request ' + req.method() + ' ' + req.url());
    return req.abort();
  });
  await page.goto('https://portal.test' + base);
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ path: file('bundle.js') });

  const goto = (path, role = 'admin') => page.evaluate(async (path, role) => {
    window.signIn(role);
    await window.goto(path);
  }, path, role);
  const click = async selector => {
    const version = await page.evaluate(() => window.version);
    await page.click(selector);
    await page.waitForFunction(previous => window.version > previous, {}, version);
  };
  const expectPage = async (path, ...labels) => {
    assert.equal(page.url(), 'https://portal.test' + path);
    const text = await page.$eval('#app', el => el.innerText);
    for (const label of labels) assert.ok(text.includes(label), 'Missing ' + label + ' in ' + text);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Page overflow at ' + path);
    assert.equal(await page.$$eval('[data-slot="table-container"]', tables =>
      tables.every(t => t.scrollWidth <= t.clientWidth)), true, 'History columns overflow at ' + path);
  };
  const capture = async name => {
    if (process.argv.includes('--screenshots')) await page.screenshot({
      path: path.join(root, 'coverage', 'user-balances-' + name + '.png'), fullPage: true,
    });
  };
  const cachedGuard = async () => {
    for (const [role, id] of [['dealer', 1], [null, 1], ['admin', 7]]) {
      const text = await page.evaluate((role, id) => {
        window.signIn(role, id);
        window.paint();
        return document.querySelector('#app').textContent;
      }, role, id);
      assert.equal(text, '');
    }
  };
  for (const path of [base, base + '/32']) {
    for (const role of [null, 'dealer', 'client', 'operator', 'technician']) {
      await goto(path, role);
      await expectPage(path, 'Not found');
    }
  }
  for (const path of ['/0', '/2147483648', '?role=ADMIN&role=CLIENT', '/32?history=1&history=2']) {
    await goto(base + path);
    await expectPage(base + path, 'Not found');
  }
  assert.deepEqual(calls, []);

  for (const locale of ['en', 'es']) {
    await page.evaluate(locale => { window.locale = locale; }, locale);
    const es = locale === 'es';
    for (const width of [375, 1440]) {
      await page.setViewport({ width, height: 880 });
      await goto(base);
      await expectPage(base, es ? 'Saldos de usuarios' : 'User Balances', '$492.59', '$450.00', '$42.59', '$100.00', '$350.00', '@fixture33');
      assert.equal(await page.$eval('tbody tr', row => getComputedStyle(row).display), width < 500 ? 'block' : 'table-row');
      await capture('list-' + locale + '-' + width);
      await page.type('[name=q]', 'A & B');
      await page.select('[name=role]', 'DEALER_EXTERNAL');
      await page.click('[name=positive]');
      await click('form button[type=submit]');
      const query = '?q=A+%26+B&role=DEALER_EXTERNAL&positive=true';
      assert.equal(calls.at(-1), api + query);
      await expectPage(base + query, '$142.59', es ? 'Dealer externo' : 'External dealer');
      assert.equal(await page.$$eval('tbody tr', rows => rows.length), 1);
      const detail = base + '/32' + query;
      await click('tbody td a');
      assert.equal(calls.at(-1), api + '/32?page=1');
      await expectPage(detail, 'Test External', '$142.59', '$60.00', '$40.00', '$30.00', '$5.00', 'ORD-C1', 'ORD-R',
        es ? 'Crédito recibido' : 'Credit added', es ? 'Fuera del saldo total' : 'Excluded from total balance',
        es ? 'En proceso' : 'Processing');
      await capture('detail-' + locale + '-' + width);
      await click('nav a');
      assert.equal(calls.at(-1), api + '/32?page=2');
      await expectPage(detail + '&history=2', 'ORD-C2');
      await click('a[href^="' + base + '?"]');
      await expectPage(base + query, '$142.59');
      assert.deepEqual(await page.$eval('form', form => Object.fromEntries(new FormData(form))),
        { q: 'A & B', role: 'DEALER_EXTERNAL', positive: 'true' });
      await click('form a');
      await expectPage(base, '$492.59');
      await click('tbody tr:nth-child(2) th a');
      await expectPage(base + '/33', 'Test Internal', '$350.00', 'ORD-E', 'REF-1', es ? 'Historial de ganancias' : 'Earnings history');
      await click('a[href="' + base + '"]');
      await click('nav a');
      await expectPage(base + '?page=2', es ? 'Inactivo' : 'Inactive', '@fixture34', '$492.59');
      await click('tbody th a');
      await expectPage(base + '/34?page=2', 'Test Client', '$0.00', es ? 'Esta cuenta aún no tiene movimientos.' : 'This account has no activity yet.');
      await click('a[href="' + base + '?page=2"]');
      await expectPage(base + '?page=2', '@fixture34');
    }
  }

  await cachedGuard();
  await goto(base + '/32');
  await cachedGuard();
  await goto(base + '?q=empty');
  await expectPage(base + '?q=empty', 'No se encontraron usuarios con estos filtros.');
  for (const path of [base, base + '/32']) {
    status = 403;
    await goto(path);
    await expectPage(path, 'Not found');
    status = 500;
    await goto(path);
    await expectPage(path, 'No se pudieron consultar los saldos.');
    status = 200;
    await click('[role=alert] button');
    await expectPage(path, '@fixture32');
    const before = calls.length;
    await click('header button');
    assert.equal(calls.length, before + 1);
    await expectPage(path, '@fixture32');
  }
  assert.deepEqual(errors, []);
  console.log('PASS User Balances list/detail EN/ES, phone/desktop, filtering, pagination, histories, back, guards and retry');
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
