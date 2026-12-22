const assert = require('node:assert/strict');

const usd = cents => '$' + (cents / 100).toFixed(2);
const cents = dollars => Math.round(Number(dollars.replace(/[$,]/g, '')) * 100);

async function balances(page) {
  return page.evaluate(() => {
    const section = [...document.querySelectorAll('section')].find(s => ['Account balances', 'Saldos por cuenta'].includes(s.querySelector('h2')?.textContent));
    return Object.fromEntries([...section.querySelectorAll('tbody tr')].map(row => {
      const [account, ...values] = [...row.cells].map(c => c.textContent.trim());
      return [account, values];
    }));
  });
}

async function register({ page, db, action, users }, input, expected, es) {
  const submit = es ? 'Registrar gasto' : 'Record expense';
  const form = await page.waitForSelector('form[aria-label="' + submit + '"]', { visible: true });
  await (await form.$('[name="scope"]')).select(input.scope);
  for (const name of ['concept', 'amount', 'authenticAmount', 'impactPlusAmount']) {
    if (input[name]) await (await form.waitForSelector('[name="' + name + '"]')).type(input[name]);
  }
  const date = await form.$eval('[name="date"]', el => el.value);
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  const count = await db.companyProfitExpense.count();
  const path = '/api/company-profits/expenses';
  const preview = await action(page, es ? 'Vista previa del gasto' : 'Preview expense', path + '/preview', form);
  assert.deepEqual(Object.fromEntries(preview.allocations.map(a => [a.beneficiary, a.amount])), expected);
  assert.equal(preview.date, date);
  assert.equal(await db.companyProfitExpense.count(), count);
  await form.waitForSelector('dl');
  const visible = await form.$$eval('dl > div', rows => Object.fromEntries(rows.map(row => [row.querySelector('dt').textContent, row.querySelector('dd').textContent])));
  const labels = { IMPACT_PLUS: 'Impact Plus', YADRIEL: 'Yadriel · #' + users.partnerA.id, ANTHONY: 'Anthony · #' + users.partnerB.id };
  assert.deepEqual(visible, Object.fromEntries(Object.entries(expected).map(([key, value]) => [labels[key], '$' + value])));
  const saved = await action(page, submit, path, form);
  assert.equal(saved.recordedById, users.admin.id);
  assert.equal(saved.concept, input.concept);
  assert.deepEqual(saved.allocations, preview.allocations);
  await page.waitForFunction(concept => Array.from(document.querySelectorAll('tbody td')).some(td => td.textContent === concept), {}, input.concept);
  assert.equal(await db.companyProfitExpense.count(), count + 1);
}

async function stalePreview(context) {
  const { page, db, origin, action, openProfitSettings } = context;
  const other = await page.browserContext().newPage();
  const path = '/api/company-profits/expenses';
  const before = await db.companyProfitExpense.count();
  try {
    await other.setRequestInterception(true);
    other.on('request', request => new URL(request.url()).origin === origin ? request.continue() : request.abort());
    await page.bringToFront();
    const form = await page.waitForSelector('form[aria-label="Registrar gasto"]');
    await (await form.$('[name="scope"]')).select('AUTHENTIC');
    await (await form.$('[name="concept"]')).type('Browser expense requiring reconfirmation');
    await (await form.$('[name="amount"]')).type('0.01');
    const original = await action(page, 'Vista previa del gasto', path + '/preview', form);
    assert.equal(original.oddCentBeneficiary, 'YADRIEL');
    await other.bringToFront();
    await openProfitSettings(other, origin, 'es');
    await register({ ...context, page: other }, { concept: 'Browser intervening expense', amount: '0.01', scope: 'AUTHENTIC' },
      { YADRIEL: '0.01', ANTHONY: '0.00' }, true);
    await page.bringToFront();
    const [rejected] = await Promise.all([page.waitForResponse(r => new URL(r.url()).pathname === path),
      (await form.waitForSelector('button[type="submit"]')).click()]);
    assert.equal(rejected.status(), 409);
    await page.waitForFunction(() => document.querySelector('form[aria-label="Registrar gasto"] [role="alert"]')?.textContent.includes('centavo'));
    assert.equal(await db.companyProfitExpense.count(), before + 1);
    const updated = await action(page, 'Vista previa del gasto', path + '/preview', form);
    assert.equal(updated.oddCentBeneficiary, 'ANTHONY');
    const saved = await action(page, 'Registrar gasto', path, form);
    assert.deepEqual(saved.allocations, updated.allocations);
    assert.equal(await db.companyProfitExpense.count(), before + 2);
    console.log('PASS Chrome concurrent expense in a second tab blocks stale confirmation and requires a new preview');
  } finally { await other.close(); }
}

exports.run = async function run(context) {
  const { page, origin, db, users, partnerToken, openProfitSettings } = context;
  await openProfitSettings(page, origin, 'en');
  const starting = await balances(page);
  const originalPayouts = await db.companyProfitPayout.findMany({ orderBy: { id: 'asc' } });
  const originalEarnings = await db.companyProfitEntry.findMany({ orderBy: { id: 'asc' } });
  const shared = 'Browser shared expense';
  const impact = 'Browser Impact expense';
  const authentic = 'Browser Authentic expense';
  const uneven = 'Browser unequal split';
  await register(context, { concept: shared, amount: '100.00', scope: 'SHARED', impactPlusAmount: '50.00', authenticAmount: '50.00' },
    { IMPACT_PLUS: '50.00', YADRIEL: '25.00', ANTHONY: '25.00' }, false);
  await register(context, { concept: impact, amount: '0.23', scope: 'IMPACT_PLUS' }, { IMPACT_PLUS: '0.23' }, false);
  await openProfitSettings(page, origin, 'es');
  await register(context, { concept: authentic, amount: '0.03', scope: 'AUTHENTIC' }, { YADRIEL: '0.02', ANTHONY: '0.01' }, true);
  await register(context, { concept: uneven, amount: '1.00', scope: 'SHARED', authenticAmount: '0.33', impactPlusAmount: '0.67' },
    { IMPACT_PLUS: '0.67', YADRIEL: '0.16', ANTHONY: '0.17' }, true);
  const ending = await balances(page);
  for (const [account, charge] of [['Impact Plus', 5090], ['Yadriel · #' + users.partnerA.id, 2518], ['Anthony · #' + users.partnerB.id, 2518]]) {
    const [earned, , paid] = starting[account];
    const net = cents(earned) - cents(paid) - charge;
    assert.deepEqual(ending[account], [earned, usd(charge), paid, usd(Math.max(0, net)), usd(Math.max(0, -net))]);
  }
  await stalePreview(context);
  assert.deepEqual(await db.companyProfitPayout.findMany({ orderBy: { id: 'asc' } }), originalPayouts);
  assert.deepEqual(await db.companyProfitEntry.findMany({ orderBy: { id: 'asc' } }), originalEarnings);
  const account = '/settings/company-profits?beneficiary=YADRIEL&userId=' + users.partnerA.id;
  await (await page.waitForSelector('a[href="' + account + '"]', { visible: true })).click();
  await page.waitForFunction(s => document.querySelector('main h1')?.textContent === 'Historial de la cuenta' && document.body.innerText.includes(s), {}, shared);
  assert(!await page.evaluate(label => document.body.innerText.includes(label), impact));
  await page.setCookie({ name: 'fixture-session', value: partnerToken, url: origin, httpOnly: true });
  await page.goto(origin + '/my-earnings', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.documentElement.dataset.fixtureRoute === '/my-earnings');
  await page.evaluate(() => {
    const activity = [...document.querySelectorAll('main summary')].find(el => el.textContent.includes('Mis movimientos'));
    if (!activity.parentElement.open) activity.click();
  });
  await page.waitForFunction(c => document.body.innerText.includes(c), {}, shared);
  const personalText = await page.$eval('main', main => main.innerText);
  for (const expected of [authentic, uneven, '$25.19', '$25.00', 'Arrastre']) assert(personalText.includes(expected));
  for (const privateValue of [impact, 'Anthony', 'Impact Plus', '$100.00', '$50.00']) assert(!personalText.includes(privateValue));
  console.log('PASS Chrome expense preview, all scopes EN/ES, cash-free carryforward, account history and linked personal privacy');
};
