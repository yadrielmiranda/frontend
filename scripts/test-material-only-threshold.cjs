// Offline checks of the real settings handlers and schedule rendering. No API or database calls.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const jsx = (type, props) => ({ type, props });
const ui = new Proxy({}, { get: (_, name) => name });
let states = [], cursor = 0, calls = [], errors = [], refreshes = 0;
let updateResult;
const mocks = {
  'react/jsx-runtime': { jsx, jsxs: jsx },
  react: {
    useState(initial) { const index = cursor++; if (!(index in states)) states[index] = initial;
      return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }]; },
    useEffect(effect, deps) {
      const index = cursor++;
      if (!states[index] || deps.some((value, i) => value !== states[index][i])) effect();
      states[index] = deps;
    },
    useRef(initial) { return states[cursor++] ??= { current: initial }; },
  },
  'next/navigation': { useRouter: () => ({ refresh() { refreshes++; } }) },
  'lucide-react': ui,
  sonner: { toast: { success() {}, error(value) { errors.push(value); } } },
  '@/app/api/global-parameters.api': { async updateGlobalParameter(key, data) {
    calls.push({ key, data });
    return updateResult ? updateResult() : { key, ...data };
  } },
};
function load(relative) {
  const filename = path.resolve(__dirname, '../src', relative);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  new Function('require', 'exports', code)(id => {
    if (id === '@/lib/formatters') return load('lib/formatters.ts');
    if (id === '@/lib/payment-plan-language') return load('lib/payment-plan-language.ts');
    if (id.startsWith('@/components/ui/')) return ui;
    assert.ok(id in mocks, `Unexpected dependency: ${id}`);
    return mocks[id];
  }, exports);
  return exports;
}
const { columns } = load('app/settings/(write)/global-parameters/columns-global-parameters.tsx');
const { PaymentScheduleView } = load('components/payments/payment-schedule.tsx');
const expand = node => !node || typeof node !== 'object' ? node : Array.isArray(node) ? node.map(expand)
  : typeof node.type === 'function' ? expand(node.type(node.props)) : { ...node, props: { ...node.props, children: expand(node.props?.children) } };
const all = (node, predicate) => !node || typeof node !== 'object' ? [] : Array.isArray(node)
  ? node.flatMap(child => all(child, predicate)) : [...(predicate(node) ? [node] : []), ...all(node.props?.children, predicate)];
const text = node => node == null || node === false ? '' : typeof node !== 'object' ? String(node) : Array.isArray(node) ? node.map(text).join('') : text(node.props?.children);
const key = 'MATERIAL_ONLY_UPFRONT_THRESHOLD';
let parameter;
const reset = (overrides = {}) => {
  states = []; calls = []; errors = []; refreshes = 0; updateResult = null;
  parameter = { key, value: 0, unit: 'USD', description: 'An explanation from the API', ...overrides };
};
const cell = (name) => {
  cursor = 0;
  const column = columns.find(column => column.accessorKey === name);
  return expand(column.cell ? column.cell({ row: { original: parameter } }) : parameter[column.accessorKey]);
};
const change = value => all(cell('value'), node => node.type === 'Input')[0].props.onChange({ target: { value } });
const displayed = () => all(cell('value'), node => node.type === 'Input')[0].props.value;
const save = () => all(cell('value'), node => node.type === 'Button')[0].props.onClick();
let checks = 0;
async function test(name, run) { await run(); checks++; console.log(`PASS ${name}`); }
(async () => {
  await test('shows the parameter key, API description and USD input', () => {
    reset();
    assert.equal(text(cell('key')), key);
    assert.equal(cell('description'), parameter.description);
    const input = all(cell('value'), node => node.type === 'Input')[0];
    assert.equal(input.props.value, '0');
    assert.equal(input.props.min, '0');
    assert.equal(input.props.max, '999999.99');
    assert.equal(input.props['aria-label'], key);
    assert.match(text(cell('value')), /USD/);
  });
  for (const amount of ['0', '1250.50', '999999.99']) {
    await test(`saves configured amount ${amount} instead of a hardcoded amount`, async () => {
      reset(); change(amount); await save();
      assert.deepEqual(calls, [{ key, data: { value: String(Number(amount)) } }]);
      assert.equal(errors.length, 0); assert.equal(refreshes, 1);
    });
  }
  for (const amount of ['', ' ', '-1', '1.001', '1000000', 'Infinity', 'NaN', '1e2', '12abc']) {
    await test(`rejects ${JSON.stringify(amount)} before attempting a save`, async () => {
      reset(); change(amount); await save();
      assert.equal(calls.length, 0); assert.equal(errors.length, 1); assert.equal(refreshes, 0);
    });
  }
  await test('preserves percentage descriptions and sends the exact percentage', async () => {
    reset({ key: 'SALES_TAX', value: 0.07, percent: '7.00', unit: '%', description: 'Existing tax description' });
    assert.equal(text(cell('description')), 'Existing tax description');
    assert.equal(displayed(), '7.00');
    change('7.14'); await save();
    assert.deepEqual(calls, [{ key: 'SALES_TAX', data: { percent: '7.14' } }]);
  });
  await test('displays zero and waits for the saved card rate before rounding', async () => {
    reset({ key: 'CARD_SURCHARGE_PERCENT', percent: '0.00', unit: '%' });
    assert.equal(displayed(), '0.00');
    updateResult = () => ({ ...parameter, value: '0.0268', percent: '2.68' });
    change('2.675');
    const request = save();
    assert.equal(displayed(), '2.675');
    await save();
    await request;
    assert.deepEqual(calls, [{ key: 'CARD_SURCHARGE_PERCENT', data: { percent: '2.675' } }]);
    assert.equal(displayed(), '2.68');
    assert.equal(refreshes, 1);
  });
  await test('retains newer edits across a successful save and refresh', async () => {
    reset({ key: 'SALES_TAX', value: '0.07', percent: '7.00', unit: '%' });
    updateResult = () => ({ ...parameter, value: '0.0268', percent: '2.68' });
    change('2.675');
    const request = save();
    change('7.00');
    await request;
    parameter = updateResult();
    cell('value');
    assert.equal(displayed(), '7.00');
  });
  await test('keeps the input unchanged when the percentage save fails', async () => {
    reset({ key: 'CARD_SURCHARGE_PERCENT', percent: '0.00', unit: '%' });
    updateResult = () => { throw new Error('Save failed'); };
    change('2.675'); await save();
    assert.equal(displayed(), '2.675');
    assert.deepEqual(errors, ['Save failed']);
    assert.equal(refreshes, 0);
  });
  await test('never treats a missing display percentage as a fraction to overwrite', async () => {
    reset({ key: 'SALES_TAX', value: 0.07, unit: '%' });
    assert.equal(displayed(), '');
    await save();
    assert.equal(calls.length, 0);
  });
  await test('schedule displays supplied installments without exposing the internal rule', () => {
    const schedule = { name: 'Plan', provisional: false, total: '400', paid: '0', balance: '400',
      depositPaid: '0', permitPaid: '0', creditBalance: '0', rows: [{ sequence: 1, title: 'Place order',
        description: '100% materials', amount: '400', paid: '0', credit: '0', balance: '400', status: 'DUE' }] };
    const rendered = PaymentScheduleView({ schedule });
    assert.match(text(rendered), /\$400\.00/);
    assert.doesNotMatch(text(rendered), /threshold|limit saved|at or below|material-only/);
  });
  await test('active installation deposit notes disappear from canceled schedules and detail views', () => {
    const schedule = { total: '1000', paid: '0', balance: '1000', rows: [], depositPaid: '0.00' };
    for (const locale of ['en', 'es']) {
      const depositNote = locale === 'es' ? /se abona a la primera cuota/ : /credited toward the first order installment/;
      assert.match(text(PaymentScheduleView({ schedule, locale })), depositNote);
      for (const termsOnly of [true, false]) {
        const copy = text(PaymentScheduleView({ schedule: { ...schedule, installationCanceled: true }, locale, termsOnly }));
        assert.doesNotMatch(copy, /depósito|deposit/i);
        assert.match(copy, locale === 'es' ? /excluye la entrega/ : /Delivery and separate extra charges/);
      }
    }
  });
  await test('separate plans credit only installation installments in both payment status and terms', () => {
    const schedule = { total: '20000', paid: '250', balance: '19750', rows: [], depositPaid: '250.00', depositAppliesToInstallation: true };
    for (const locale of ['en', 'es']) {
      for (const termsOnly of [true, false]) {
        const copy = text(PaymentScheduleView({ schedule, locale, termsOnly }));
        assert.match(copy, locale === 'es' ? /primera cuota de instalación/ : /first installation installment/);
        assert.match(copy, locale === 'es' ? /solo a las siguientes cuotas de instalación/ : /only to later installation installments/);
        assert.doesNotMatch(copy, /primera cuota de la orden|first order installment/);
        const canceled = text(PaymentScheduleView({ schedule: { ...schedule, installationCanceled: true }, locale, termsOnly }));
        assert.doesNotMatch(canceled, /depósito|deposit/i);
      }
    }
  });
  await test('the same $931.05 material schedule shows its stage, status and unchanged dollar amounts in English and Spanish', () => {
    const schedule = { provisional: false, total: '931.05', paid: '0', balance: '931.05', rows: [{
      sequence: 1, milestone: 'ORDER', title: 'Place order · 100% material', description: 'Required to place the order with the manufacturer.',
      amount: '931.05', paid: '0', credit: '0', balance: '931.05', status: 'DUE',
    }] };
    const en = text(PaymentScheduleView({ schedule, locale: 'en' }));
    const es = text(PaymentScheduleView({ schedule, locale: 'es' }));
    for (const label of ['Payment Status', 'Place order · 100% material', schedule.rows[0].description, 'Due']) assert.ok(en.includes(label), label);
    for (const label of ['Estado de los pagos', 'Realizar la orden · 100% de los materiales', 'Se requiere este pago para realizar la orden con el fabricante.', 'Por pagar']) {
      assert.ok(es.includes(label), label);
    }
    assert.deepEqual(es.match(/\$[\d,.]+/g), en.match(/\$[\d,.]+/g));
    assert.equal(en.split('$931.05').length - 1, 4);
  });
  await test('generated milestone and amendment labels translate while custom row text stays exactly as saved', () => {
    const labels = [
      ['Place order · 12.5% material + permit / City Fee + 25% installation', 'Realizar la orden · 12.5% de los materiales + permiso / tasa municipal + 25% de la instalación'],
      ['Material change #17 · Release materials · 50% material', 'Cambio de materiales #17 · Liberar los materiales · 50% de los materiales'],
      ['Change order adjustment #23 · No additional payment', 'Ajuste por cambio de orden #23 · Sin pago adicional'],
      ['City Fee adjustment', 'Ajuste de la tasa municipal'],
      ['Place order · Bespoke name by office', 'Place order · Bespoke name by office'],
    ];
    const description = 'Custom project description / según conversación';
    const rows = labels.map(([title], index) => ({ sequence: index + 1, title, description, amount: '1', paid: '0', credit: '0', balance: '1', status: 'UPCOMING' }));
    const schedule = { rows, total: '5', paid: '0', balance: '5' };
    for (const [locale, index] of [['en', 0], ['es', 1]]) {
      const rendered = text(PaymentScheduleView({ schedule, locale }));
      for (const pair of labels) assert.ok(rendered.includes(pair[index]), pair[index]);
      assert.equal(rendered.split(description).length - 1, labels.length);
    }
  });
  console.log(`${checks} material-only threshold UI checks passed.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
