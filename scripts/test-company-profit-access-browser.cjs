const assert = require('node:assert/strict');

// Change only the synthetic session cookie. Both the menu and the server-rendered page
// reach the real Nest permission check with the signed-in fixture actor.
exports.checkEarningsAccess = async function checkEarningsAccess(page, origin, user, token, locale, allowed, zero = false) {
  const es = locale === 'es';
  await page.setCookie({ name: 'fixture-session', value: token, url: origin, httpOnly: true },
    { name: 'fixture-language', value: locale, url: origin });
  assert.equal((await page.goto(origin, { waitUntil: 'domcontentloaded' })).status(), 200);
  const trigger = await page.waitForSelector('button[aria-label="' +
    (es ? 'Menú de cuenta' : 'Account menu') + ', ' + user.username + '"]', { visible: true });
  const [access] = await Promise.all([page.waitForResponse(r => new URL(r.url()).pathname === '/api/company-profits/me/access'),
    trigger.click()]);
  assert.equal(access.status(), 200, user.username);
  assert.deepEqual(await access.json(), { canViewMyEarnings: allowed }, user.username);
  const menu = await page.waitForSelector('[role="menu"][data-state="open"]', { visible: true });
  assert.equal(await menu.$('a[href="/referrals"]'), null, user.username + ' referrals moved out of account menu');
  const labels = await menu.$$eval('[role="menuitem"]', items => items.map(item => item.textContent.trim()));
  assert(!labels.some(label => ['My referrals', 'Mis referidos', 'Customer referrals', 'Referidos de clientes'].includes(label)));
  if (allowed) {
    const link = await menu.waitForSelector('a[href="/my-earnings"]', { visible: true });
    assert.equal(await link.evaluate(el => el.textContent), es ? 'Mis ganancias' : 'My earnings');
    await link.click();
    await page.waitForFunction(() => document.documentElement.dataset.fixtureRoute === '/my-earnings' &&
      !!document.querySelector('main dl'));
  } else {
    assert.equal(await menu.$('a[href="/my-earnings"]'), null, user.username + ' earnings link');
  }
  const response = await page.goto(origin + '/my-earnings', { waitUntil: 'domcontentloaded' });
  if (allowed) {
    assert.equal(response.status(), 200, user.username);
    const labels = await page.$$eval('main dl dt', items => items.map(item => item.textContent));
    assert.deepEqual(labels, es ? ['Ganado', 'Gastos', 'Pagado a ti', 'Por recibir'] : ['Earned', 'Expenses', 'Paid to you', 'To receive']);
    assert.equal(await page.$('main section details[open]'), null);
    if (zero) {
      assert.deepEqual(await page.$$eval('main dl dd', items => items.map(item => item.textContent)), Array(4).fill('$0.00'));
      assert.equal(await page.$('main section details'), null);
    } else {
      const rows = await page.$$('main > section summary');
      assert.equal(rows.length, 1);
      const earned = await page.$eval('main dl dd', el => el.textContent);
      assert.equal(await rows[0].$eval('strong', el => el.textContent), earned);
      assert((await rows[0].evaluate(el => el.textContent)).includes('SPLIT-BROWSER'));
      await rows[0].click();
      assert.equal((await page.$$('main section details[open] > ul > li')).length, 2);
    }
  } else {
    // Next can stream a notFound page after the HTTP headers have been sent.
    assert([404, 200].includes(response.status()), user.username + ' direct URL status ' + response.status());
    await page.waitForSelector('h1.next-error-h1', { visible: true });
    assert.equal(await page.$eval('h1.next-error-h1', el => el.textContent), '404');
    assert.equal(await page.$('main dl, main table'), null, user.username + ' financial content');
  }
};
