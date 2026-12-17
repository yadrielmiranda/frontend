/* Pruebas aisladas de los componentes reales con React y API simulados.
 * No ejecutan navegador, firma ni cobros. Desde frontend:
 * node scripts/test-change-order-summary.cjs */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const jsx = (type, props) => ({ type, props });
const tests = [];
const test = (name, run) => tests.push({ name, run });
const base = path.resolve(__dirname, '../src/components/estimates/agreements');
function load(name, mocks) {
  const file = path.join(base, name);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { fileName: file, compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', code)(id => {
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
    if (id === '@/lib/formatters') return { formatMoney: value => `$${Number(value).toFixed(2)}` };
    if (id in mocks) return mocks[id];
    throw new Error(`Missing explicit mock: ${id}`);
  }, module, module.exports);
  return module.exports;
}
const nodes = value => Array.isArray(value) ? value.flatMap(nodes)
  : value && typeof value === 'object' ? [value, ...nodes(value.props?.children)] : [];
const text = value => Array.isArray(value) ? value.map(text).join('')
  : value && typeof value === 'object' ? text(value.props?.children)
  : value == null || typeof value === 'boolean' ? '' : String(value);
const change = { number: 1, previousTotal: '1200.00', newTotal: '1400.00', difference: '200.00',
  previousIncomplete: false, newIncomplete: false, changedCharges: ['Installation'], items: [] };
const preview = { dueAfterSigning: '100.00', remainingScheduled: '200.00', paid: '1100.00', balance: '300.00' };
const { ChangeOrderDetails } = load('change-order-details.tsx', {});
const { MaterialChangeDetails } = load('material-change-details.tsx', {});
const { CustomerChangesDialog } = load('customer-changes-dialog.tsx', {
  'lucide-react': { Eye: 'Eye' },
  '@/components/ui/button': { Button: 'Button' },
  '@/components/ui/dialog': Object.fromEntries([
    'Dialog', 'DialogTrigger', 'DialogContent', 'DialogHeader', 'DialogTitle',
    'DialogDescription', 'DialogFooter', 'DialogClose',
  ].map(name => [name, name])),
});
// Render the actual comparison and summary, keeping all portal primitives inert.
function renderChanges(value) {
  if (Array.isArray(value)) return value.map(renderChanges);
  if (!value || typeof value !== 'object') return value;
  if (value.type === 'MaterialChangeDetails') return renderChanges(MaterialChangeDetails(value.props));
  if (value.type === 'ChangeOrderDetails') return renderChanges(ChangeOrderDetails(value.props));
  if (typeof value.type === 'function') return renderChanges(value.type(value.props));
  return { ...value, props: { ...value.props, children: renderChanges(value.props?.children) } };
}
function panel({ signed = false, external = false, acceptedElsewhere = false, material = false,
  invalidated = false, canceled = false, customerChanges, contract = material, pricingMode = 'detailed',
  reportMode = pricingMode, preparing = false } = {}) {
  const mocks = {
    react: { useState: v => [v, () => {}], useCallback: fn => fn, useEffect() {}, useMemo: fn => fn() },
    'next/navigation': { useRouter: () => ({ refresh() {} }) },
    '@/components/ui/button': { Button: 'Button' }, '@/components/ui/input': { Input: 'Input' },
    '@/components/ui/label': { Label: 'Label' },
    '@/app/api/contracts.api': { publicAgreementPdfUrl: () => '/test.pdf' },
    '@/app/api/payments.api': {},
    './signature-pad': { SignaturePad: 'SignaturePad' }, './contract-pages': { ContractPages: 'ContractPages' },
    './change-order-details': { ChangeOrderDetails: 'ChangeOrderDetails' },
    './material-change-details': { MaterialChangeDetails: 'MaterialChangeDetails' },
    './customer-changes-dialog': { CustomerChangesDialog },
    '@/components/estimates/public-estimate-payment-card': { PublicEstimatePaymentCard: 'PaymentCard' },
    '../estimate-details/views/estimate-view-dealer-public': { EstimateViewDealerPublic: 'Report' },
    '@/components/promotions/promotion-banner': { usePromotionExpired: () => false },
  };
  const { PublicAgreementPanel } = load('public-agreement-panel.tsx', mocks);
  return PublicAgreementPanel({ token: 'test', estimate: { publicPricingMode: reportMode },
    initialStatus: { customerChanges, current: { id: 'agreement', pricingMode, kind: contract ? 'AGREEMENT' : 'CHANGE_ORDER',
      changeOrderNumber: 1, materialRevisionId: material ? 10 : null, state: signed ? 'SIGNED' : preparing ? 'PREPARING' : 'AWAITING_SIGNATURE',
      signedAt: signed ? '2026-09-26T12:00:00Z' : null, invalidatedAt: invalidated ? '2026-09-26' : null },
      estimateCanceled: canceled, history: [], paymentsEnabled: !external, changeOrder: contract ? null : change,
      changeOrderPaymentPreview: external ? null : preview,
      materialChange: material ? { ...change, incomplete: false, paymentPreview: external ? null : preview } : null,
    },
    paymentContext: external ? null : { enabled: true, status: 'due', schedule: {},
      agreement: { required: true, satisfied: signed || acceptedElsewhere } },
  });
}
test('shows the change total and its initial and scheduled balances before signature', () => {
  const output = text(ChangeOrderDetails({ change, paymentPreview: preview, paymentsEnabled: true }));
  for (const expected of ['$200.00', '$1400.00', 'Amount payable after signing$100.00', 'Remaining scheduled balance$200.00', 'Payments already made$1100.00'])
    assert.ok(output.includes(expected), expected);
});
test('explains when installation is not due immediately after signature', () => {
  const output = text(ChangeOrderDetails({ change, paymentsEnabled: true, paymentPreview: { ...preview, dueAfterSigning: '0.00' } }));
  assert.ok(output.includes('No payment becomes due immediately after signing'));
});
test('does not display a private payment preview when none was supplied', () => {
  const output = text(ChangeOrderDetails({ change }));
  assert.ok(!output.includes('Amount payable after signing'));
  assert.ok(!output.includes('$1100.00'));
});
test('keeps payment controls hidden for an unsigned installation-only Change Order', () => {
  const output = nodes(panel());
  assert.ok(!output.some(n => n.type === 'PaymentCard'));
  assert.equal(output.find(n => n.type === 'Report').props.showPaymentSchedule, false);
  assert.deepEqual(output.find(n => n.type === 'ChangeOrderDetails').props.paymentPreview, preview);
});
test('restores independent payments after the Change Order is signed', () => {
  const output = nodes(panel({ signed: true }));
  assert.ok(output.some(n => n.type === 'PaymentCard'));
  assert.equal(output.find(n => n.type === 'ChangeOrderDetails').props.paymentPreview, null);
});
test('accepts a current signature supplied through the other authorized view', () => {
  assert.ok(nodes(panel({ acceptedElsewhere: true })).some(n => n.type === 'PaymentCard'));
});
test('does not enable payments for external-dealer customer links', () => {
  const output = nodes(panel({ external: true }));
  assert.ok(!output.some(n => n.type === 'PaymentCard'));
  assert.equal(output.find(n => n.type === 'ChangeOrderDetails').props.paymentPreview, null);
  for (const html of [
    text(ChangeOrderDetails({ change, paymentPreview: preview, paymentsEnabled: false })),
    text(MaterialChangeDetails({ change: { ...change, paymentPreview: preview }, awaitingSignature: true, paymentsEnabled: false })),
  ]) {
    assert.doesNotMatch(html, /remain credited|Payments already made|Amount payable after signing|\$1100\.00/);
  }
});
test('keeps the material-revision pre-signature behavior', () => {
  const output = nodes(panel({ material: true }));
  assert.ok(!output.some(n => n.type === 'PaymentCard'));
  assert.equal(output.find(n => n.type === 'MaterialChangeDetails').props.awaitingSignature, true);
});
test('does not show payment controls for an invalidated signed document', () => {
  assert.ok(!nodes(panel({ signed: true, invalidated: true })).some(n => n.type === 'PaymentCard'));
});
test('hides signature and payment actions for a canceled unsigned agreement', () => {
  const output = nodes(panel({ canceled: true }));
  assert.ok(!output.some(n => ['PaymentCard', 'SignaturePad', 'form'].includes(n.type)));
  assert.equal(output.find(n => n.type === 'ChangeOrderDetails').props.paymentPreview, null);
});
test('retains the signed PDF download on canceled agreements while payments stay hidden', () => {
  const output = panel({ signed: true, canceled: true });
  assert.ok(text(output).includes('Download signed Change Order'));
  assert.ok(!nodes(output).some(n => n.type === 'PaymentCard'));
});
const windowBefore = { name: 'Single Hung', qty: 1, specs: ['Size 40 × 60 in', 'Frame color · White'], unitPrice: '282' };
const customerChanges = {
  basis: 'SIGNED', details: true, previousTotal: '1200.00', newTotal: '1400.00', difference: '200.00',
  previousQty: 4, newQty: 6,
  previousIncomplete: false, newIncomplete: false,
  pieces: [
    { action: 'ADD', before: null, after: { name: 'Mullion', qty: 3, specs: ['Length 65 in'], unitPrice: '49.95' } },
    { action: 'UPDATE', before: windowBefore, after: { ...windowBefore, specs: ['Size 42 × 60 in'] } },
    { action: 'REMOVE', before: windowBefore, after: null },
    { action: 'REPLACE', before: windowBefore, after: { name: 'Picture Window', qty: 1, specs: ['Grid · Colonial'] } },
  ],
  charges: [{ description: 'Permit management', before: { amount: '1500' }, after: null }],
};
const view = options => renderChanges(panel({ contract: true, customerChanges, ...options }));
test('shows one public comparison before signing an updated agreement and leaves signing intact', () => {
  const output = view();
  assert.equal(nodes(output).filter(n => n.type === 'DialogTrigger').length, 1);
  assert.equal(nodes(output).find(n => n.type === 'DialogTrigger').props.children.props.type, 'button');
  assert.ok(nodes(output).some(n => n.type === 'SignaturePad'));
  const contents = text(output);
  for (const fragment of ['View changes', 'last signed agreement', 'Added', 'Updated', 'Removed', 'Replaced',
    'Size 40 × 60 in', 'Size 42 × 60 in', 'Qty 3', 'Length 65 in', 'Grid · Colonial', '$49.95 each',
    'Pieces46', 'Permit management$1500.00Not included', 'Total increase', '$200.00']) {
    assert.ok(contents.includes(fragment), fragment);
  }
  assert.doesNotMatch(contents, /Permit responsibility|By customer|Permit Fee/);
});
test('compares a first agreement with the installation deposit when a public basis is provided', () => {
  const output = text(view({ customerChanges: { ...customerChanges, basis: 'DEPOSIT', difference: '-120.00',
    newTotal: '1080.00', previousIncomplete: true } }));
  assert.match(output, /when you paid your installation deposit/);
  assert.ok(!output.includes('last signed agreement'));
  assert.match(output, /Total decrease.*\$120.00/);
  assert.match(output, /previous total excludes charges that were pending/);
  const external = text(view({ external: true, customerChanges: { ...customerChanges, basis: 'DEPOSIT' } }));
  assert.doesNotMatch(external, /View changes|installation deposit|Mullion/);
  assert.match(text(view({ external: true })), /View changes.*last signed agreement/);
});
test('keeps total-only reports and comparisons free of individual amounts', () => {
  for (const options of [{ pricingMode: 'total' }, { reportMode: 'total' }, { customerChanges: { ...customerChanges, details: false } }]) {
    const output = text(view({ external: true, ...options }));
    assert.ok(output.includes('Length 65 in') && output.includes('$1400.00'));
    assert.ok(output.includes('Permit managementIncludedNot included'));
    assert.doesNotMatch(output, /\$(49\.95|282|1500)|Pending|Payments already made/);
  }
});
test('distinguishes a pending fee from an included one even on a total-only contract', () => {
  const output = text(view({ pricingMode: 'total', customerChanges: { ...customerChanges, details: false,
    previousIncomplete: true, charges: [
      { description: 'City Fee', before: { amount: null, pending: true }, after: { amount: null } },
      { description: 'Installation', before: { amount: '425' }, after: { amount: '525' } },
    ] } }));
  assert.match(output, /City FeePendingIncluded/);
  assert.doesNotMatch(output, /InstallationIncludedIncluded|\$425|\$525/);
});
test('preserves the material and payment summary outside the comparison dialog', () => {
  const output = view({ material: true });
  const html = text(output);
  assert.equal(html.split('View changes').length, 2);
  const dialog = text(nodes(output).find(n => n.type === 'DialogContent'));
  assert.match(dialog, /Project total\$1200\.00\$1400\.00/);
  assert.doesNotMatch(dialog, /Payments already made|Amount payable after signing/);
  assert.ok(!nodes(output).some(n => n.type === 'PaymentCard'));
  const outsideDialog = html.replace(dialog, '');
  assert.match(outsideDialog, /Material change summary.*Payments already made\$1100.00.*Amount payable after signing\$100.00/);
  assert.match(outsideDialog, /Signing does not charge your payment method/);
  assert.match(outsideDialog, /Payment processing fees/);
  assert.doesNotMatch(text(view({ material: true, external: true })), /Payments already made|Amount payable after signing/);
});
test('keeps the signed baseline when the material revision starts at a different total', () => {
  const output = text(view({ material: true, customerChanges: { ...customerChanges, previousTotal: '900.00', difference: '500.00' } }));
  assert.ok(output.includes('$900.00') && output.includes('$1200.00'));
});
test('hides incomplete or unchanged comparisons and never invents zero totals', () => {
  for (const partial of [{ previousTotal: null }, { newTotal: '' }, { difference: 'NaN' },
    { pieces: [], charges: [], newQty: 4, newTotal: '1200.00', difference: '0.00' }]) {
    const output = text(view({ customerChanges: { ...customerChanges, ...partial } }));
    assert.doesNotMatch(output, /View changes|Mullion|\$0\.00|Total unchanged|Total increase/);
  }
});
test('keeps a changed specification visible when the price and quantity are unchanged', () => {
  const output = text(view({ customerChanges: { ...customerChanges, pieces: [customerChanges.pieces[1]],
    charges: [], newQty: 4, newTotal: '1200.00', difference: '0.00' } }));
  assert.match(output, /View changes.*Total unchanged.*Size 40 × 60 in.*Size 42 × 60 in/);
  assert.ok(!output.includes('Pieces44'));
});
test('skips the comparison on first contracts without a baseline, superseded links and Change Orders', () => {
  for (const options of [{ customerChanges: undefined }, { customerChanges: null }, { signed: true }, { canceled: true },
    { invalidated: true }, { acceptedElsewhere: true }, { preparing: true }, { contract: false }]) {
    assert.ok(!text(view(options)).includes('View changes'));
  }
  assert.match(text(view({ contract: false })), /Adjustment to known total/);
});
let failures = 0;
for (const { name, run } of tests) {
  try { run(); console.log(`PASS ${name}`); }
  catch (error) { failures++; console.error(`FAIL ${name}`, error); }
}
console.log(`${tests.length - failures}/${tests.length} isolated summary tests passed (simulated React and API).`);
if (failures) process.exitCode = 1;
