// Real selection, address-confirmation, state and summary components with synthetic APIs.
// Run: node scripts/test-estimate-fulfillment.cjs. No server, database, maps or payments.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const root = path.resolve(__dirname, '../src');
const jsx = (type, props) => ({ type, props });
const ui = new Proxy({}, { get: (_, name) => name });
global.fetch = () => { throw new Error('No network permitted in fulfillment tests'); };
for (const name of ['node:http', 'node:https']) require(name).request = require(name).get = global.fetch;
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const address = { street: '100 Test Street', addressLine2: 'Unit 7', city: 'Miami', state: 'FL', postalCode: '33101' };
const empty = { street: '', city: '', state: 'FL', postalCode: '' };
const pricing = { basePrice: '80.00', includedMiles: '10', additionalMiles: '5', additionalMilePrice: '4', additionalMileageCharge: '20.00', roadMiles: '15', total: '100.00' };
const initial = { eligible: true, locked: false, choice: null, revision: null, destination: null, pricing: null };
function load(relative, mocks, cache = new Map()) {
  if (cache.has(relative)) return cache.get(relative);
  const filename = path.resolve(root, relative);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const exported = {}; cache.set(relative, exported);
  new Function('require', 'exports', output)(id => {
    if (id in mocks) return mocks[id];
    if (id.startsWith('@/components/ui/')) return ui;
    const target = id.startsWith('@/') ? path.resolve(root, id.slice(2)) : id.startsWith('.') ? path.resolve(path.dirname(filename), id) : null;
    assert.ok(target, `Unexpected dependency ${id}`);
    const file = ['.ts', '.tsx'].map(extension => target + extension).find(candidate => fs.existsSync(candidate));
    assert.ok(file, id);
    return load(path.relative(root, file).replaceAll('\\', '/'), mocks, cache);
  }, exported);
  return exported;
}
const expand = node => typeof node?.type === 'function' && ['EstimateFulfillmentSummary', 'AddressConfirmationPanel'].includes(node.type.name)
  ? expand(node.type(node.props)) : node;
const all = (input, predicate) => {
  const node = expand(input);
  return !node || typeof node !== 'object' ? [] : Array.isArray(node) ? node.flatMap(child => all(child, predicate))
    : [...(predicate(node) ? [node] : []), ...all(node.props?.children, predicate)];
};
const text = input => {
  const node = expand(input);
  return node == null || typeof node === 'boolean' ? '' : typeof node !== 'object' ? String(node)
    : Array.isArray(node) ? node.map(text).join(' ') : text(node.props?.children);
};

async function fixture(options = {}) {
  const states = [], refs = [], memos = [], effects = [], calls = [], notices = [], reviewStates = [];
  let si, ri, mi, ei, pending, dirty, alive = true;
  let props = { estimateId: 12, locale: 'en', suggestedAddress: address, ...options.props };
  let server = structuredClone(options.server ?? initial);
  let controller;
  const onReviewStateChange = value => reviewStates.push(value);
  const hooks = {
    useId: () => 'fulfillment-address',
    useState(initial) { const slot = si++; if (!(slot in states)) states[slot] = typeof initial === 'function' ? initial() : initial;
      return [states[slot], next => { const value = typeof next === 'function' ? next(states[slot]) : next;
        if (!Object.is(value, states[slot])) { states[slot] = value; dirty = true; } }]; },
    useRef(initial) { return refs[ri++] ??= { current: initial }; },
    useMemo(fn, deps) { const slot = mi++, previous = memos[slot];
      if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) memos[slot] = { deps, value: fn() };
      return memos[slot].value; },
    useCallback(fn, deps) { return hooks.useMemo(() => fn, deps); },
    useEffect(fn, deps) { const slot = ei++, previous = effects[slot];
      if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
        previous?.cleanup?.(); effects[slot] = { deps }; pending.push(() => { effects[slot].cleanup = fn(); });
      } },
  };
  const mocks = {
    react: hooks, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'lucide-react': ui,
    sonner: { toast: { success: message => notices.push(message) } },
    '@/lib/formatters': { formatMoney: value => `$${Number(value).toFixed(2)}` },
    '@/components/address-autocomplete': { AddressAutocomplete: 'AddressAutocomplete' },
    './address-location-map': { AddressLocationMap: 'AddressLocationMap' },
    '@/app/api/_base': { isApiError: error => Boolean(error && typeof error.status === 'number') },
    '@/app/api/address-confirmations.api': { reviewAddress: async (purpose, candidate) => {
      calls.push({ action: 'review', purpose, address: structuredClone(candidate) });
      return options.review ? options.review(candidate) : { status: 'VALIDATED', address: candidate };
    } },
    '@/app/api/estimate-fulfillment.api': {
      getEstimateFulfillment: async id => { calls.push({ action: 'get', id }); return options.get ? options.get(id) : structuredClone(server); },
      quoteEstimateDelivery: async (id, candidate) => {
        calls.push({ action: 'quote', id, address: structuredClone(candidate) });
        return options.quote ? options.quote(candidate) : { destination: candidate, pricing, quoteKey: 'verified-quote' };
      },
      saveEstimateFulfillment: async (id, choice) => {
        calls.push({ action: 'save', id, choice: structuredClone(choice) });
        if (options.save) return options.save(choice);
        server = { ...server, choice: choice.choice, revision: 'revision-1',
          destination: choice.choice === 'DELIVERY' ? choice.address : null, pricing: choice.choice === 'DELIVERY' ? pricing : null };
        return server;
      },
      cancelEstimateFulfillment: async (id, revision) => {
        calls.push({ action: 'cancel', id, revision });
        if (options.cancel) return options.cancel(revision);
        assert.equal(revision, server.revision);
        server = { ...initial };
        return server;
      },
    },
  };
  const cache = new Map();
  const { useEstimateFulfillment } = load('lib/estimate-fulfillment.ts', mocks, cache);
  const { EstimateFulfillmentPanel } = load('components/estimates/estimate-fulfillment-panel.tsx', mocks, cache);
  const policy = load('lib/estimate-fulfillment-policy.ts', mocks, cache);
  function render() {
    let result, loops = 0;
    do {
      assert.ok(loops++ < 15, 'Effects settle'); si = ri = mi = ei = 0; pending = []; dirty = false;
      controller = useEstimateFulfillment(props.estimateId, props.refreshKey ?? 'initial');
      result = EstimateFulfillmentPanel({ ...props, state: controller.state,
        onReviewStateChange,
        onCancel: controller.cancel, onSave: controller.save, onRefresh: controller.refresh, onInstallation: () => calls.push({ action: 'installation' }) });
      pending.forEach(fn => fn());
    } while (dirty && alive);
    return result;
  }
  const button = label => { const result = all(render(), node => node.type === 'Button' && (node.props['aria-label'] ?? text(node)) === label)[0]; assert.ok(result, `Button ${label}`); return result; };
  const f = { render, button, calls, notices, policy, reviewStates,
    state: () => controller.state,
    options: () => all(render(), node => node.type === 'Button' && node.props['aria-describedby']).map(node => node.props['aria-label']),
    async reload() { await controller.refresh(); return render(); },
    update(next) { props = { ...props, ...next }; },
    async click(label) { const target = button(label); assert.ok(!target.props.disabled, label); target.props.onClick(); render(); await flush(); return render(); },
    input(suffix, value) { const target = all(render(), node => node.props?.id === `fulfillment-address-${suffix}`)[0]; assert.ok(target, suffix);
      target.props.onChange({ target: { value } }); return render(); },
    close() { alive = false; effects.forEach(effect => effect.cleanup?.()); },
  };
  render(); await flush(); render(); return f;
}
const tests = [], test = (name, run) => tests.push({ name, run });

test('pickup saves without collecting an address or calling address/coverage services', async () => {
  const f = await fixture({ props: { suggestedAddress: empty } });
  assert.equal(f.policy.fulfillmentBlocksPayment(f.state()), true);
  assert.equal(all(f.render(), node => node.type === 'Input' || node.type === 'AddressAutocomplete').length, 0);
  await f.click('Warehouse pickup');
  assert.deepEqual(f.calls.filter(call => call.action === 'save')[0].choice, { choice: 'PICKUP', revision: null });
  assert.equal(f.calls.some(call => ['quote', 'review'].includes(call.action)), false);
  assert.equal(f.policy.fulfillmentBlocksPayment(f.state()), false);
  assert.match(text(f.render()), /No delivery charge/); f.close();
});

test('delivery requires verified address, reviews separate charge and saves the quote key', async () => {
  const f = await fixture();
  await f.click('Standard delivery');
  assert.equal(f.button('Check coverage and price').props.disabled, true);
  await f.click('Verify address'); await f.click('Check coverage and price');
  assert.match(text(f.render()), /Base delivery.*\$80\.00.*Extra mileage.*\$20\.00.*Delivery charge.*\$100\.00/);
  assert.equal(f.policy.fulfillmentBlocksPayment(f.state()), true, 'Quote alone is not a saved choice');
  await f.click('Confirm delivery');
  assert.deepEqual(f.calls.find(call => call.action === 'save').choice, { choice: 'DELIVERY', address, quoteKey: 'verified-quote', revision: null });
  assert.match(text(f.render()), /Delivery will be charged separately later\. It is not included in today's payment\./);
  f.update({ locale: 'es' });
  assert.match(text(f.render()), /La entrega se cobrará por separado más adelante\. No está incluida en el pago de hoy\./);
  assert.equal(f.policy.fulfillmentDeliveryTotal(f.state().data), 100); f.close();
});

test('editing the destination invalidates its old quote and language changes retain entered fields', async () => {
  const f = await fixture(); await f.click('Standard delivery'); await f.click('Verify address'); await f.click('Check coverage and price');
  f.input('unit', 'Unit 8'); f.update({ locale: 'es' });
  assert.equal(all(f.render(), node => node.props?.id === 'fulfillment-address-unit')[0].props.value, 'Unit 8');
  assert.equal(all(f.render(), node => node.type === 'Button' && text(node) === 'Confirmar entrega').length, 0);
  assert.equal(f.button('Consultar cobertura y precio').props.disabled, true);
  assert.deepEqual(f.options(), []);
  await f.click('Cancelar');
  assert.deepEqual(f.options(), ['Instalación', 'Entrega estándar', 'Recogida en almacén']); f.close();
});

test('changing the profile does not reprice accepted delivery until the estimate destination is explicitly edited', async () => {
  const accepted = { ...initial, choice: 'DELIVERY', revision: 'delivery-r1', destination: address, pricing };
  const profile = { ...address, street: '200 New Profile Street' };
  const newPricing = { ...pricing, basePrice: '105.00', total: '125.00' };
  const f = await fixture({ server: accepted,
    quote: async candidate => ({ destination: candidate, pricing: newPricing, quoteKey: 'quote-B' }),
    save: async selection => ({ ...accepted, revision: 'delivery-r2', destination: selection.address, pricing: newPricing }) });
  f.update({ suggestedAddress: profile });
  assert.match(text(f.render()), /100 Test Street/);
  assert.deepEqual(f.state().data, accepted);
  assert.equal(f.policy.fulfillmentBlocksPayment(f.state()), false);
  assert.deepEqual(f.calls.map(call => call.action), ['get']);
  await f.click('Edit delivery address');
  assert.equal(all(f.render(), node => node.type === 'AddressAutocomplete')[0].props.value, address.street);
  f.input('street', profile.street);
  await f.click('Verify address'); await f.click('Check coverage and price');
  assert.deepEqual(f.calls.find(call => call.action === 'quote').address, profile);
  assert.match(text(f.render()), /Delivery charge.*\$125\.00/);
  assert.deepEqual(f.state().data, accepted);
  assert.equal(f.reviewStates.at(-1), true);
  await f.click('Confirm delivery');
  assert.deepEqual(f.calls.find(call => call.action === 'save').choice,
    { choice: 'DELIVERY', revision: 'delivery-r1', address: profile, quoteKey: 'quote-B' });
  assert.deepEqual(f.state().data.destination, profile);
  assert.equal(f.policy.fulfillmentDeliveryTotal(f.state().data), 125);
  assert.equal(f.reviewStates.at(-1), false);
  f.close();
});

test('discarding an address edit keeps the accepted price and does not reopen alternatives', async () => {
  const accepted = { ...initial, choice: 'DELIVERY', revision: 'delivery-r1', destination: address, pricing };
  const f = await fixture({ server: accepted });
  assert.equal(f.reviewStates.at(-1), false);
  await f.click('Edit delivery address'); assert.equal(f.reviewStates.at(-1), true);
  f.input('unit', 'A different unit');
  await f.click('Discard changes'); assert.equal(f.reviewStates.at(-1), false);
  assert.deepEqual(f.state().data, accepted);
  assert.deepEqual(f.options(), []); assert.deepEqual(f.calls.map(x => x.action), ['get']); f.close();
});

test('only a successful revision-checked cancellation restores all three options after reload', async () => {
  for (const choice of ['DELIVERY', 'PICKUP']) {
    const f = await fixture();
    const options = ['Installation', 'Standard delivery', 'Warehouse pickup'];
    assert.deepEqual(f.options(), options);
    if (choice === 'DELIVERY') {
      await f.click('Standard delivery'); assert.deepEqual(f.options(), []);
      await f.click('Verify address'); await f.click('Check coverage and price'); await f.click('Confirm delivery');
    } else await f.click('Warehouse pickup');
    assert.deepEqual(f.options(), []); await f.reload();
    assert.deepEqual(f.options(), []); assert.equal(f.state().data.choice, choice);
    f.update({ locale: 'es' }); await f.click(choice === 'DELIVERY' ? 'Cancelar entrega' : 'Cancelar recogida');
    assert.deepEqual(f.calls.at(-1), { action: 'cancel', id: 12, revision: 'revision-1' });
    assert.deepEqual(f.state().data, initial);
    assert.equal(f.policy.fulfillmentBlocksPayment(f.state()), true);
    f.update({ locale: 'en' }); assert.deepEqual(f.options(), options);
    await f.reload(); assert.deepEqual(f.options(), options); f.close();
  }
});

test('cancellation is single flight and a failed request preserves the accepted choice', async () => {
  const pending = deferred();
  const accepted = { ...initial, choice: 'PICKUP', revision: 'pickup-r1' };
  const f = await fixture({ server: accepted, cancel: () => pending.promise });
  const cancel = f.button('Cancel pickup').props.onClick;
  cancel(); cancel(); f.render();
  assert.equal(f.calls.filter(c => c.action === 'cancel').length, 1);
  assert.equal(f.policy.fulfillmentBlocksPayment(f.state()), true);
  assert.equal(f.button('Cancel pickup').props.disabled, true);
  pending.reject(new Error('not saved')); await flush();
  assert.match(text(f.render()), /Could not cancel/);
  assert.deepEqual(f.state().data, accepted); assert.deepEqual(f.options(), []); f.close();
});

test('a checkout opened elsewhere locks cancellation after a conflict and never clears the price', async () => {
  const accepted = { ...initial, choice: 'DELIVERY', revision: 'r1', destination: address, pricing };
  let locked = false;
  const f = await fixture({ get: () => ({ ...accepted, locked }), cancel: () => {
    locked = true; throw Object.assign(new Error('checkout'), { status: 409 });
  } });
  await f.click('Cancel delivery');
  assert.deepEqual(f.state().data, { ...accepted, locked: true });
  assert.equal(all(f.render(), node => node.type === 'Button').length, 0); f.close();
});

test('the cancellation API only deletes the estimate selection with its required revision', async () => {
  const api = load('app/api/estimate-fulfillment.api.ts', { './_base': { apiFetch: (...args) => args } });
  assert.deepEqual(await api.cancelEstimateFulfillment(12, 'revision-1'),
    ['/api/estimates/12/fulfillment', { method: 'DELETE', query: { revision: 'revision-1' } }]);
});

test('outside coverage is actionable and never confirms delivery', async () => {
  const f = await fixture({ quote: async () => { throw Object.assign(new Error('outside'), { status: 400, data: { code: 'DELIVERY_OUTSIDE_COVERAGE' } }); } });
  await f.click('Standard delivery'); await f.click('Verify address'); await f.click('Check coverage and price');
  assert.match(text(f.render()), /outside our delivery area/);
  assert.equal(f.calls.some(call => call.action === 'save'), false);
  assert.deepEqual(f.options(), []); await f.click('Cancel');
  await f.click('Warehouse pickup'); assert.equal(f.state().data.choice, 'PICKUP'); f.close();
});

test('existing address suggestions require acceptance and preserve the optional unit', async () => {
  let attempts = 0;
  const suggested = { ...address, city: 'Corrected city' };
  const f = await fixture({ review: candidate => ++attempts === 1
    ? { status: 'CONFIRM_SUGGESTION', suggestedAddress: suggested } : { status: 'VALIDATED', address: candidate } });
  await f.click('Standard delivery'); await f.click('Verify address');
  assert.match(text(f.render()), /Confirm the suggested address/);
  assert.equal(f.button('Check coverage and price').props.disabled, true);
  await f.click('Use suggested address'); await f.click('Check coverage and price'); await f.click('Confirm delivery');
  assert.equal(f.calls.find(call => call.action === 'save').choice.address.city, 'Corrected city');
  assert.equal(f.calls.find(call => call.action === 'save').choice.address.addressLine2, 'Unit 7'); f.close();
});

test('installation delegates to the existing request flow without posting a fulfillment choice', async () => {
  const f = await fixture(); await f.click('Installation');
  assert.equal(f.calls.filter(call => call.action === 'installation').length, 1);
  assert.equal(f.calls.some(call => call.action === 'save'), false);
  f.update({ installationActive: true });
  assert.equal(f.render(), null);
  f.update({ installationActive: false }); assert.equal(f.options().length, 3); f.close();
  const saved = await fixture({ server: { ...initial, choice: 'INSTALLATION', revision: 'install-r1' } });
  assert.equal(all(saved.render(), node => node.type === 'Button').length, 0); saved.close();
});

test('locked choices are read only and legacy locked checkout without a choice remains usable', async () => {
  for (const choice of [null, 'DELIVERY']) {
    const f = await fixture({ server: { ...initial, locked: true, choice, revision: choice ? 'saved' : null,
      destination: choice ? address : null, pricing: choice ? pricing : null } });
    assert.equal(all(f.render(), node => node.type === 'Button' || node.type === 'Input').length, 0);
    assert.equal(f.policy.fulfillmentBlocksPayment(f.state()), false); f.close();
  }
});

test('stale and unmounted quote responses cannot replace a newer estimate or save an old price', async () => {
  const pending = deferred(); const f = await fixture({ quote: () => pending.promise });
  await f.click('Standard delivery'); await f.click('Verify address'); f.button('Check coverage and price').props.onClick(); f.render();
  f.update({ estimateId: 99 }); f.render(); await flush(); f.render();
  pending.resolve({ destination: address, pricing, quoteKey: 'old-quote' }); await flush();
  assert.equal(all(f.render(), node => node.type === 'Button' && text(node) === 'Confirm delivery').length, 0);
  assert.equal(f.calls.some(call => call.action === 'save'), false); f.close();
});

test('save conflicts refresh authoritative options and require a new review', async () => {
  const f = await fixture({ save: async () => { throw Object.assign(new Error('stale'), { status: 409 }); } });
  await f.click('Warehouse pickup');
  assert.match(text(f.render()), /estimate or delivery price changed/);
  assert.equal(f.calls.filter(call => call.action === 'get').length, 2);
  assert.equal(f.policy.fulfillmentBlocksPayment(f.state()), true); f.close();
});

test('a conflict while checking coverage refreshes the installation selected elsewhere', async () => {
  let server = initial;
  const f = await fixture({ get: () => server, quote: () => {
    server = { ...initial, choice: 'INSTALLATION', revision: 'installed' };
    throw Object.assign(new Error('changed'), { status: 409, data: { code: 'FULFILLMENT_CHANGED' } });
  } });
  await f.click('Standard delivery'); await f.click('Verify address'); await f.click('Check coverage and price');
  assert.equal(f.state().data.choice, 'INSTALLATION');
  assert.equal(f.reviewStates.at(-1), false); assert.deepEqual(f.options(), []);
  assert.equal(all(f.render(), node => node.type === 'Button' || node.type === 'Input').length, 0);
  f.close();
});

test('access stays limited to owner, administrator, billing account and existing manual-payment permission', async () => {
  const f = await fixture(); const can = f.policy.canManageEstimateFulfillment;
  assert.equal(can({ currentUserId: 2, estimateOwnerId: 2 }), true);
  for (const permission of ['isAdmin', 'canPay', 'canRecordManualPayment']) assert.equal(can({ currentUserId: 3, estimateOwnerId: 2, [permission]: true }), true);
  assert.equal(can({ currentUserId: 3, estimateOwnerId: 2 }), false);
  assert.equal(can({ currentUserId: undefined, estimateOwnerId: undefined, isAdmin: true }), false); f.close();
});

test('any paid, credited, refunded or receipted estimate bypasses the new panel', async () => {
  const f = await fixture();
  const paid = f.policy.hasFulfillmentPaymentHistory;
  assert.equal(paid([{ status: 'PENDING', stripeSessionId: 'cs_open' }]), false);
  for (const history of [{ status: 'PAID' }, { status: 'REFUNDED' }, { paidAt: '2025-01-01' },
    { receipts: [{ id: 1 }] }, { netPaidBaseAmount: '0.01' }, { refundedAmount: '10' },
    { refundCreditAmount: '10' }, { refundReviewPending: true }]) {
    assert.equal(paid([{ status: 'CANCELED' }, history]), true);
  }
  f.close();
});

test('eligible=false preserves prior checkout while loading, saving and errors fail closed', async () => {
  const f = await fixture({ server: { ...initial, eligible: false } });
  assert.equal(f.render(), null); assert.equal(f.policy.fulfillmentBlocksPayment(f.state()), false);
  for (const flag of ['loading', 'saving', 'error']) assert.equal(f.policy.fulfillmentBlocksPayment({ ...f.state(), [flag]: true }), true);
  assert.equal(f.policy.fulfillmentBlocksPayment(undefined), false); f.close();
});

(async () => {
  let failures = 0;
  for (const { name, run } of tests) { try { await run(); console.log(`PASS ${name}`); }
    catch (error) { failures++; console.error(`FAIL ${name}\n${error.stack}`); } }
  console.log(`${tests.length - failures}/${tests.length} estimate fulfillment tests passed`);
  if (failures) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
