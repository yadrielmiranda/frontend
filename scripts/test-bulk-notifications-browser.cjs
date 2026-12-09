// Called by backend/scripts/test-bulk-notifications.cjs --browser with a loopback-only API.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const puppeteer = require('../../backend/node_modules/puppeteer');

const frontend = path.resolve(__dirname, '..');
function project(root) {
  function write(file, body) {
    const target = path.join(root, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, body);
  }
  const src = path.join(frontend, 'src');
  write('package.json', JSON.stringify({ name: 'bulk-notification-browser-fixture', private: true }));
  write('jsconfig.json', JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '@/*': [path.relative(root, src).replaceAll('\\', '/') + '/*'] } } }));
  write('next.config.js', `module.exports = { devIndicators:false, experimental:{externalDir:true}, webpack(config) { config.cache=false; config.resolve.alias['@']=${JSON.stringify(src)}; return config; } };`);
  fs.copyFileSync(path.join(frontend, 'postcss.config.mjs'), path.join(root, 'postcss.config.mjs'));
  const css = fs.readFileSync(path.join(src, 'app/globals.css'), 'utf8');
  const source = path.relative(path.join(root, 'app'), src).replaceAll('\\', '/');
  const tailwind = '@import "tailwindcss";';
  assert(css.includes(tailwind), 'Expected the portal Tailwind import');
  // Only scan the actual portal sources. Watching .next output would trigger a
  // second compilation while a browser action is in flight.
  write('app/global.css', css.replace(tailwind, '@import "tailwindcss" source(none);') + '\n@source "' + source + '";\n');
  for (const route of ['settings/page', 'settings/layout', 'settings/(write)/layout', 'settings/(write)/bulk-notifications/page']) {
    write('app/' + route + '.jsx', 'export { default } from ' + JSON.stringify('@/app/' + route) + ';');
  }
  write('app/layout.jsx', `
    import './global.css';
    import { cookies } from 'next/headers';
    import { PortalLanguageProvider } from '@/contexts/PortalLanguageContext';
    import { CompanyBrandingProvider } from '@/contexts/CompanyBrandingContext';
    export default async function Layout({ children }) {
      const locale = (await cookies()).get('fixture-language')?.value === 'es' ? 'es' : 'en';
      return <html lang={locale}><body><CompanyBrandingProvider><PortalLanguageProvider initialLocale={locale}>
        {children}</PortalLanguageProvider></CompanyBrandingProvider></body></html>;
    }`);
}

async function serve({ temp, api, sessions }) {
  let handler;
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (!url.pathname.startsWith('/api/')) return await handler(req, res);
      const cookies = (req.headers.cookie || '').split('; ');
      const session = sessions.find(s => cookies.includes('fixture-session=' + s.token));
      if (!session) { res.writeHead(401).end(); return; }
      const json = value => { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(value)); };
      if (url.pathname === '/api/auth/me') return json({ user: session.user });
      if (url.pathname === '/api/brandings/company/public') return json({ name: 'Authentic Evolution' });
      if (!url.pathname.startsWith('/api/bulk-notifications/')) { res.writeHead(404).end(); return; }
      const headers = { 'fixture-actor': session.actor };
      for (const key of ['content-type', 'content-length']) if (req.headers[key]) headers[key] = req.headers[key];
      const proxy = http.request(new URL(url.pathname + url.search, api), { method: req.method, headers }, upstream => {
        res.writeHead(upstream.statusCode, upstream.headers);
        upstream.pipe(res);
      });
      proxy.on('error', () => res.writeHead(502).end());
      req.pipe(proxy);
    } catch { res.writeHead(500).end(); }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const port = server.address().port, origin = 'http://127.0.0.1:' + port;
  Object.assign(process.env, { NEXT_PUBLIC_APP_URL: origin, NEXT_PUBLIC_API_URL: origin, NEXT_TELEMETRY_DISABLED: '1' });
  const app = require('next')({ dev: true, dir: temp, hostname: '127.0.0.1', port });
  process.once('disconnect', async () => { try { await app.close(); } finally { server.closeAllConnections(); process.exit(0); } });
  await app.prepare();
  handler = app.getRequestHandler();
  server.on('upgrade', app.getUpgradeHandler());
  process.send({ origin });
}
if (process.send && process.argv[2] === '--serve') process.once('message', args => serve(args).catch(err => {
  process.send({ error: err.message }, () => process.exit(1));
}));

async function exercise(page, origin, sessions, artifacts, beforeConfirm, enableMockLive) {
  const pageUrl = origin + '/settings/bulk-notifications';
  const asActor = async (actor, locale) => {
    await page.setCookie({ name: 'fixture-session', value: sessions.find(s => s.actor === actor).token, url: origin, httpOnly: true },
      { name: 'fixture-language', value: locale, url: origin });
  };
  const button = name => page.locator('::-p-aria([name="' + name + '"][role="button"])').click();
  async function check(name, value) {
    const input = await page.waitForSelector('input[name="' + name + '"]' + (value ? '[value="' + value + '"]' : ''));
    // Styled native inputs may be covered by their label; use the native click action.
    await input.evaluate(el => el.click());
  }
  function apiAction(route, run) {
    console.log('Checking bulk notification action ' + route);
    return Promise.all([page.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).pathname.endsWith(route)),
      run()]).then(async ([res]) => { assert(res.ok(), route + ' returned ' + res.status()); return res.json(); });
  }
  await asActor('operator', 'en');
  await page.goto(origin + '/settings');
  assert.equal(await page.$('a[href="/settings/bulk-notifications"]'), null);
  await page.goto(pageUrl);
  await page.waitForSelector('h1.next-error-h1');
  await asActor('admin', 'es');
  await page.goto(origin + '/settings');
  const adminLink = await page.waitForSelector('a[href="/settings/bulk-notifications"]', { visible: true });
  assert.match(await adminLink.evaluate(el => el.textContent), /Comunicados/i);
  await adminLink.click();
  await page.waitForFunction(() => document.querySelector('main h1')?.textContent === 'Comunicados');
  await page.waitForFunction(() => document.body.innerText.includes('Nueva notificación'));
  await asActor('admin', 'en');
  await page.goto(pageUrl);
  assert.equal(await page.$eval('main h1', el => el.textContent), 'Announcements');
  assert.equal(await page.evaluate(() => typeof crypto.randomUUID), 'undefined');
  assert.equal(await page.$('main > div p.text-red-700'), null);
  await button('New notification');
  assert.equal(await page.$('main > header p.text-red-700'), null);
  assert.equal(await page.$eval('select[name=purpose]', el => el.value), '');
  const placeholderColor = await page.$eval('select[name=purpose]', el => getComputedStyle(el).color);
  assert.equal(await page.$eval('select[name=purpose]', el => el.classList.contains('text-slate-500')), true);
  assert.equal(await page.$eval('select[name=purpose]', el => getComputedStyle(el).fontStyle), 'italic');
  assert.equal(await page.$eval('select[name=purpose]', el => getComputedStyle(el).fontWeight), '400');
  assert.deepEqual(await page.$eval('select[name=purpose]', el => [...el.options]
    .filter(option => !option.hidden && !option.disabled).map(option => option.value)), ['SERVICE', 'PROMOTION']);
  assert.equal(await page.$eval('select[name=purpose]', el => el.options[0].hidden && el.options[0].disabled), true);
  await button('Manage labels');
  const labelsDialog = await page.waitForSelector('[role=dialog]', { visible: true });
  assert.match(await labelsDialog.evaluate(el => el.innerText), /New label/);
  assert.equal(await labelsDialog.$('[data-slot=dialog-description]'), null);
  await page.keyboard.press('Escape');
  await page.waitForSelector('[role=dialog]', { hidden: true });
  await page.type('input[name=title]', 'Browser fixture');
  await page.select('select[name=purpose]', 'SERVICE');
  await page.waitForFunction(previous => getComputedStyle(document.querySelector('select[name=purpose]')).color !== previous, {}, placeholderColor);
  assert.equal(await page.$eval('select[name=purpose]', el => el.classList.contains('text-slate-900')), true);
  assert.equal(await page.$eval('select[name=purpose]', el => getComputedStyle(el).fontStyle), 'normal');
  await check('audience-CLIENT', 'ALL');
  await check('audience-DEALER', 'SELECTED');
  await page.type('input[type=search]', 'fixture-dealer');
  await page.waitForFunction(() => [...document.querySelectorAll('fieldset label')].some(label =>
    label.textContent.includes('fixture-dealer') && label.querySelector('input[type=checkbox]')));
  await page.evaluate(() => [...document.querySelectorAll('fieldset label')].find(label =>
    label.textContent.includes('fixture-dealer') && label.querySelector('input[type=checkbox]')).click());
  await check('smsEnabled');
  assert.equal(await page.$('input[name=emailSubject]'), null);
  assert.ok(await page.$('input[name=photo]'), 'Mobile-only announcements can attach a photo');
  await page.type('textarea[name=messageText]', 'Monday hours.');
  await page.type('input[name=messageLink]', 'https://example.org/hours');
  await check('smsEnabled');
  await check('emailEnabled');
  assert.equal(await page.$eval('input[name=emailSubject]', el => el.value), '');
  await button('Use internal title as subject');
  assert.equal(await page.$eval('input[name=emailSubject]', el => el.value), 'Browser fixture');
  await page.$eval('input[name=emailSubject]', el => el.select());
  await page.type('input[name=emailSubject]', 'Schedule update');
  await check('smsEnabled');
  assert.equal((await page.$$ ('textarea[name=messageText]')).length, 1);
  assert.equal((await page.$$ ('input[name=messageLink]')).length, 1);
  assert.equal(await page.$eval('textarea[name=messageText]', el => el.value), 'Monday hours.');
  const photoPath = path.join(artifacts, 'fixture-image.png');
  await require('../../backend/node_modules/sharp')({ create: { width: 64, height: 32, channels: 3, background: '#829eb9' } }).png().toFile(photoPath);
  const file = await page.waitForSelector('input[name=photo]');
  await apiAction('/media', () => file.uploadFile(photoPath));
  assert.equal((await page.$$('main article')).length, 0, 'Normal drafts have no duplicate preview');
  assert.equal(await page.$('section[aria-label="Audience summary"]'), null);
  await page.setViewport({ width: 390, height: 844 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'Mobile interface overflows');
  await page.evaluate(() => window.scrollTo(0, 0));
  assert(await page.$eval('[data-testid=bulk-draft-actions]', el => getComputedStyle(el).position === 'sticky' && el.getBoundingClientRect().bottom <= window.innerHeight));
  await page.setViewport({ width: 1320, height: 900 });
  assert.equal(await page.$eval('select[name=purpose]', el => el.value), 'SERVICE');
  assert.equal(await page.$eval('input[name=emailSubject]', el => el.value), 'Schedule update');
  assert.equal(await page.$eval('input[name=messageLink]', el => el.value), 'https://example.org/hours');
  // The live audience summary can move the footer after a pointer action scrolls into view.
  const saveButton = await page.waitForSelector('::-p-aria([name="Save draft"][role="button"])', { visible: true });
  const saved = await apiAction('/drafts', () => saveButton.evaluate(el => {
    if (el.disabled) throw new Error('Save draft is disabled');
    el.click();
  }));
  assert.match(saved.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  await button('Send a test');
  const test = await apiAction('/test', () => button('Confirm test'));
  assert.match(test.content.sms.text, /^\[PRUEBA\]/);
  assert.deepEqual(test.channels, ['EMAIL', 'MMS']);
  assert.equal(test.content.photoForPhone, true);
  assert.equal(test.content.email.text, test.content.sms.text);
  assert.equal(test.content.email.link, test.content.sms.link);
  assert.ok(test.content.photoId);
  const review = await apiAction('/review', () => button('Review delivery'));
  const reviewDialog = await page.waitForSelector('[role=dialog]', { visible: true });
  assert.match(await reviewDialog.evaluate(el => el.innerText), /Delivery review/);
  assert.equal(await reviewDialog.$('[data-slot=dialog-description]'), null);
  assert.equal((await reviewDialog.$$('[role=tab]')).length, 2);
  await page.waitForFunction(() => [...document.querySelectorAll('[role=tabpanel]:not([hidden]) img')].some(img => img.complete && img.naturalWidth === 64));
  await page.locator('::-p-aria([name="MMS"][role="tab"])').click();
  const smsPreview = await page.waitForSelector('[role=tabpanel]:not([hidden]) article', { visible: true });
  assert.match(await smsPreview.evaluate(el => el.innerText), /Monday hours/);
  assert.equal(await smsPreview.$$eval('img', images => images.length), 1);
  await page.waitForFunction(() => {
    const preview = document.querySelector('[role=tabpanel]:not([hidden]) article');
    const img = preview?.querySelector('img');
    const text = preview?.querySelector(':scope > div > p');
    return img?.complete && img.naturalWidth === 64 && text &&
      img.getBoundingClientRect().bottom <= text.getBoundingClientRect().top;
  }, { timeout: 5000 });
  await page.setViewport({ width: 390, height: 650 });
  await page.$eval('[data-testid=bulk-review-body]', el => { el.scrollTop = el.scrollHeight; });
  await page.waitForFunction(() => {
    const el = document.querySelector('[role=dialog] [data-slot=dialog-footer]');
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= window.innerHeight;
  }, { timeout: 5000 }).catch(async err => { console.log(await page.$eval('[role=dialog]', el => ({ viewport: window.innerHeight, modal: el.getBoundingClientRect().toJSON(), layout: getComputedStyle(el).display, maxHeight: getComputedStyle(el).maxHeight, footer: el.querySelector('[data-slot=dialog-footer]').getBoundingClientRect().toJSON() }))); throw err; });
  await page.setViewport({ width: 1320, height: 900 });
  assert.equal(review.summary.channels.SMS.eligible, 3);
  assert.equal(review.summary.channels.EMAIL.eligible, 5);
  assert.equal(review.summary.overlap, 3);
  await beforeConfirm();
  const result = await apiAction('/confirm', () => button('Confirm simulation'));
  assert.equal(result.id, saved.id);
  assert.equal(result.simulated, true);
  assert.equal(result.summary.channels.SMS.eligible, 2);
  assert.equal(result.summary.channels.EMAIL.eligible, 5);
  assert.equal(result.summary.overlap, 2);
  await page.goto(pageUrl);
  await page.waitForFunction(() => document.body.innerText.includes('Browser fixture'));
  const [history] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'GET' && new URL(r.url()).pathname === '/api/bulk-notifications/history/' + saved.id),
    page.evaluate(() => [...document.querySelectorAll('summary')].find(el => el.textContent.includes('Browser fixture')).click()),
  ]);
  assert(history.ok());
  assert.deepEqual(Object.keys(await history.json()), ['content']);
  await page.waitForFunction(() => {
    const detail = [...document.querySelectorAll('main details[open]')].find(el => el.querySelector('summary')?.textContent.includes('Browser fixture'));
    const articles = [...(detail?.querySelectorAll('article') ?? [])];
    return articles.length === 2 && articles.some(a => a.innerText.includes('Schedule update') && a.innerText.includes('Monday hours.') && a.innerText.includes('https://example.org/hours') && !!a.querySelector('img')) &&
      articles.some(a => a.innerText.includes('MMS') && !!a.querySelector('img') && a.innerText.includes('Monday hours.') && a.innerText.includes('https://example.org/hours')) &&
      !detail.querySelector('input, textarea, select');
  });
  await button('New notification');
  await page.type('input[name=title]', 'Draft to delete');
  const disposable = await apiAction('/drafts', () => button('Save draft'));
  await button('Announcements');
  await page.waitForFunction(() => [...document.querySelectorAll('li h3')].some(el => el.textContent === 'Draft to delete'));
  await button('Delete draft');
  const deleteDialog = await page.waitForSelector('[role=alertdialog]', { visible: true });
  assert.match(await deleteDialog.evaluate(el => el.innerText), /Draft to delete/);
  await button('Cancel');
  await page.waitForSelector('[role=alertdialog]', { hidden: true });
  assert(await page.evaluate(() => [...document.querySelectorAll('li h3')].some(el => el.textContent === 'Draft to delete')));
  await button('Delete draft');
  const [deleted] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'DELETE' && new URL(r.url()).pathname === '/api/bulk-notifications/drafts/' + disposable.id),
    button('Delete'),
  ]);
  assert.equal(deleted.status(), 204);
  await page.waitForFunction(() => ![...document.querySelectorAll('li h3')].some(el => el.textContent === 'Draft to delete') && document.body.innerText.includes('Draft deleted.'));
  await page.reload();
  assert.match(await page.$eval('main', el => el.innerText), /Browser fixture/);
  assert.equal(await page.$('::-p-aria([name="Delete draft"][role="button"])'), null);
  console.log('PASS Chrome saved draft can be canceled or deleted; confirmed history remains after reload');
  await enableMockLive();
  await page.reload();
  await page.waitForFunction(() => document.body.innerText.includes('Delivery history'));
  await button('New notification');
  await page.type('input[name=title]', 'Browser promotional email fixture');
  await page.select('select[name=purpose]', 'PROMOTION');
  await check('audience-CLIENT', 'ALL');
  await check('emailEnabled');
  await page.type('input[name=emailSubject]', 'Fixture email subject');
  await page.type('textarea[name=messageText]', 'This stays inside the browser fixture.');
  await apiAction('/review', () => button('Review delivery'));
  const live = await apiAction('/confirm', () => button('Confirm real delivery'));
  assert.equal(live.simulated, false);
  assert(live.summary.channels.EMAIL.eligible > 0);
  await page.waitForFunction(() => document.body.innerText.includes('Queued:'));
  const latest = await page.waitForFunction(() => [...document.querySelectorAll('summary')].find(el => el.textContent.includes('Browser promotional email fixture')));
  await latest.evaluate(el => el.click());
  await page.waitForFunction(() => document.body.innerText.includes('EMAIL: Queued'));
  console.log('PASS Chrome live confirmation queues a promotional email against a fake transport, with no email preference lookup');
  console.log('PASS Chrome Settings EN/ES: admin-only entry, mixed roles, email photo, editable subject, photo above text in MMS preview, personal test, opt-out after review and read-only confirmed content');
}

exports.run = async ({ api, actors, beforeConfirm, enableMockLive }) => {
  assert.equal(new URL(api).hostname, '127.0.0.1');
  assert.equal(typeof beforeConfirm, 'function', 'The disposable fixture must withdraw one SMS consent after review');
  const scratch = path.join(frontend, 'coverage');
  fs.mkdirSync(scratch, { recursive: true });
  const directory = fs.mkdtempSync(path.join(scratch, 'bulk-notification-'));
  let child, browser, artifacts;
  try {
    artifacts = fs.mkdtempSync(path.join(os.tmpdir(), 'authentic-bulk-chrome-'));
    project(directory);
    const sessions = ['admin', 'operator'].map(actor => ({ actor, token: randomUUID(),
      user: { id: actors[actor].id, username: actors[actor].username, role: { name: actors[actor].role.name } } }));
    child = fork(__filename, ['--serve'], { cwd: directory, execArgv: [], windowsHide: true });
    const startup = Promise.race([once(child, 'message'), once(child, 'exit').then(() => { throw new Error('Next fixture stopped before startup.'); })]);
    child.send({ temp: directory, sessions, api });
    const [{ origin, error }] = await startup;
    if (error) throw new Error(error);
    browser = await puppeteer.launch({ headless: true, pipe: true, userDataDir: path.join(artifacts, 'chrome-profile'),
      ...(process.env.PUPPETEER_EXECUTABLE_PATH ? { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH } : {}) });
    const page = await browser.newPage();
    page.setDefaultTimeout(30000);
    // Match LAN HTTP: getRandomValues is available, but randomUUID is not.
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined });
    });
    await page.setRequestInterception(true);
    page.on('request', req => (req.url().startsWith('blob:') || new URL(req.url()).origin === origin) ? req.continue() : req.abort());
    await exercise(page, origin, sessions, artifacts, beforeConfirm, enableMockLive);
  } finally {
    try { if (browser) await browser.close(); } finally {
      if (child && child.exitCode == null && child.signalCode == null) {
        const stopped = once(child, 'exit'); if (child.connected) child.disconnect();
        const timer = setTimeout(() => child.kill(), 7000);
        try { await stopped; } finally { clearTimeout(timer); }
      }
      try {
        if (path.dirname(path.resolve(directory)) === scratch && path.basename(directory).startsWith('bulk-notification-'))
          fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 });
      } finally {
        if (artifacts && path.dirname(path.resolve(artifacts)) === path.resolve(os.tmpdir()) && path.basename(artifacts).startsWith('authentic-bulk-chrome-'))
          fs.rmSync(artifacts, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 });
      }
    }
  }
};
