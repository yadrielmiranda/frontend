// Real form handlers with simulated UI/API boundaries. No network or business-data writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const tests = [], test = (name, run) => tests.push({ name, run });
const jsx = (type, props) => ({ type, props });
const ui = new Proxy({}, { get: (_, name) => name });
const all = (node, predicate) => Array.isArray(node) ? node.flatMap(child => all(child, predicate))
  : node && typeof node === 'object' ? [...(predicate(node) ? [node] : []), ...all(node.props?.children, predicate)] : [];
const text = node => Array.isArray(node) ? node.map(text).join('') : node && typeof node === 'object'
  ? text(node.props?.children) : node == null || typeof node === 'boolean' ? '' : String(node);
const flush = async () => { for (let i = 0; i < 15; i++) await Promise.resolve(); };
const deferred = () => { let resolve; const promise = new Promise(yes => { resolve = yes; }); return { promise, resolve }; };
const event = () => ({ preventDefault() {} });
function load(relative, mocks = {}) {
  const filename = path.resolve(__dirname, '../src', relative);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const module = { exports: {} };
  new Function('require', 'module', 'exports', output)(id => {
    if (id in mocks) return mocks[id];
    if (id === '@/lib/use-address-confirmation') return load('lib/use-address-confirmation.ts', mocks);
    if (id === '@/lib/use-quote-review') return load('lib/use-quote-review.ts', mocks);
    if (id === '@/lib/estimate-action-language') return load('lib/estimate-action-language.ts');
    if (id === '@/lib/estimate-fulfillment-policy') return load('lib/estimate-fulfillment-policy.ts');
    if (id === '@/lib/order-delivery-language') return load('lib/order-delivery-language.ts');
    if (id === './order-fulfillment-status') return load('components/orders/order-fulfillment-status.tsx');
    if (id === '@/lib/rbac') return load('lib/rbac.ts');
    if (id === '@/lib/estimate-payment-language') return load('lib/estimate-payment-language.ts');
    if (id === '@/app/api/address-confirmations.api') return { reviewAddress: async (_, address) => ({ status: 'VALIDATED', address }) };
    if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
    if (id === 'lucide-react' || id.startsWith('@/components/') || id.startsWith('./')) return ui;
    if (id === 'next/link') return { default: 'Link' };
    if (id === 'next/navigation') return { useRouter: () => ({ refresh() {} }) };
    if (id === '@/lib/us-states') return load('lib/us-states.ts');
    if (id === '@/lib/formatters') return load('lib/formatters.ts');
    if (id === '@/lib/installation-flow') return { hasStartedInstallationPayment: () => false, paidBaseFor: () => 0, canEditInstallationBeforePayment: () => true, titleCase: value => value };
    if (id === '@/lib/installation-additional-service') return {};
    if (id.startsWith('@/app/api/')) return {};
    throw new Error(`Unmocked dependency ${id}`);
  }, module, module.exports);
  return module.exports;
}
function harness(file, name, props, apiMocks = {}) {
  const states = [], refs = [], memos = [], effects = [], errors = [], successes = [];
  let si = 0, ri = 0, mi = 0, ei = 0, pending = [], dirty = false;
  const hooks = {
    useState(initial) { const slot = si++; if (!(slot in states)) states[slot] = typeof initial === 'function' ? initial() : initial;
      return [states[slot], next => { const value = typeof next === 'function' ? next(states[slot]) : next;
        if (!Object.is(value, states[slot])) { states[slot] = value; dirty = true; } }]; },
    useRef(initial) { return refs[ri++] ??= { current: initial }; },
    useMemo(fn, deps) { const slot = mi++, previous = memos[slot];
      if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) memos[slot] = { value: fn(), deps };
      return memos[slot].value; },
    useCallback(fn, deps) { return hooks.useMemo(() => fn, deps); },
    useEffect(fn, deps) { const slot = ei++, previous = effects[slot];
      if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
        previous?.cleanup?.(); effects[slot] = { deps }; pending.push(() => { effects[slot].cleanup = fn(); });
      } },
  };
  const Component = load(file, { ...apiMocks, react: hooks, sonner: { toast: { error: value => errors.push(value), success: value => successes.push(value) } } })[name];
  const render = () => {
    let tree, iterations = 0;
    do { assert.ok(iterations++ < 12, 'Effects settle'); si = ri = mi = ei = 0; pending = []; dirty = false;
      tree = Component(props); pending.forEach(effect => effect());
    } while (dirty);
    return tree;
  };
  const find = predicate => { const result = all(render(), predicate)[0]; assert.ok(result, 'Expected form control'); return result; };
  const control = id => find(node => node.props?.id === id);
  const button = label => find(node => node.type === 'Button' && text(node).trim() === label);
  return { render, find, control, button, errors, successes,
    update(next) { Object.assign(props, next); render(); },
    unmount() { effects.forEach(effect => effect?.cleanup?.()); },
    input(id, value) { control(id).props.onChange({ target: { value } }); },
    select(id, address) { const input = control(id); assert.equal(input.type, 'AddressAutocomplete'); input.props.onAddressSelect({ ...address }); },
    click(label) { return button(label).props.onClick(event()); },
    submit() { return find(node => node.type === 'form').props.onSubmit(event()); },
  };
}
const oldAddress = { street: '10 Existing Street', city: 'Miami', state: 'FL', postalCode: '33138' };
const selected = { street: '100 Example Avenue', city: 'El Portal', state: 'FL', postalCode: '33138-1234' };
const companyAddress = { street: '200 Company Street', city: 'Miami Gardens', state: 'FL', postalCode: '33056' };
const settings = () => ({ configuration: { ...oldAddress, id: 1, revision: 3, maxDeliveryMiles: '100.00' },
  pricing: { basePrice: '150.00', includedMiles: '20', additionalMilePrice: '2.5' } });
const coverage = () => ({ originStreet: oldAddress.street, originCity: oldAddress.city, originState: 'FL', originPostalCode: oldAddress.postalCode,
  revision: 4, maxDistanceMiles: '100', includedMiles: '20', hoursPerDay: '8', ranges: [{ upToMiles: '100', chargeType: 'FIXED', value: '50', dailyCharge: '20' }] });
function warehouse(saveImpl) {
  const calls = [];
  const h = harness('app/settings/(write)/warehouse-delivery/warehouse-delivery-client.tsx', 'WarehouseDeliveryClient',
    { initialSettings: settings(), companyAddress }, { '@/app/api/warehouse-delivery.api': {
      saveWarehouseDeliverySettings(payload) { calls.push(payload); return saveImpl ? saveImpl(payload) : Promise.resolve({ configuration: { ...payload, revision: 4 },
        pricing: { basePrice: String(payload.basePrice), includedMiles: String(payload.includedMiles), additionalMilePrice: String(payload.additionalMilePrice) } }); },
    } });
  return { ...h, calls };
}
function coverageFixture(saveImpl) {
  const calls = [];
  const h = harness('app/settings/(write)/installation-coverage/installation-coverage-client.tsx', 'InstallationCoverageClient',
    { initialCoverage: coverage(), companyAddress }, { '@/app/api/installation-coverage.api': {
      saveInstallationCoverage(payload) { calls.push(payload); return saveImpl ? saveImpl(payload) : Promise.resolve({ ...payload, revision: 5 }); },
    } });
  return { ...h, calls };
}
async function installation(extraProps = {}, requestImpl) {
  const calls = [], editing = [];
  const h = harness('components/estimates/installation-estimate-panel.tsx', 'InstallationEstimatePanel', {
    estimateId: 10, estimateOwnerId: 20, currentUserId: 20, suggestedAddress: oldAddress, estimateStatus: 'Active', order: null,
    estimatePayments: [], pieces: [{ id: 1, mark: 'A', qty: 1 }], initialJob: null, isPrivileged: false,
    allowAdditionalServiceNotes: false, companyName: 'Company', refreshKey: '1', onRequestEditingChange: value => editing.push(value), ...extraProps,
  }, { '@/app/api/installations.api': {
    getEstimateInstallation: async () => null, getInstallationServices: async () => [],
    requestInstallation(id, payload) { calls.push({ id, payload }); return requestImpl ? requestImpl() : Promise.resolve(null); },
  } });
  h.render(); await flush(); h.click('Request installation price'); h.click('Use a different address');
  return { ...h, calls, editing,
    async confirm() { h.click('Use this address'); await flush(); h.render(); },
    permit(value = 'INDEPENDENT') { h.find(node => node.type === 'RadioGroup').props.onValueChange(value); },
  };
}
function delivery(type = 'STANDARD', createImpl, extraProps = {}) {
  const calls = [];
  const order = { id: 11, idEst: 10, user: { ...oldAddress, role: { name: 'dealer' } }, estimate: {
    customerStreet: oldAddress.street, customerCity: oldAddress.city, customerState: 'FL', customerPostalCode: oldAddress.postalCode,
  }, status: { name: type === 'REDELIVERY' ? 'Delivered' : 'Preparing for pickup' }, deliveries: [], fulfillmentMethod: null };
  const h = harness('components/orders/order-delivery-panel.tsx', 'OrderDeliveryPanel', {
    order, installation: ['INSTALLATION_OVERRIDE', 'PRE_DELIVERY'].includes(type) ? { status: 'DEPOSIT_PAYMENT_PENDING' } : null,
    isOwner: true, isPrivileged: true, isAdmin: true, canRecordManualPayment: false, paymentTarget: null, ...extraProps,
  }, { '@/app/api/orders.api': {
    createOrderDelivery(id, payload) { calls.push({ id, payload }); return createImpl ? createImpl() : Promise.reject(new Error('Validation remains on server')); },
  } });
  const labels = { STANDARD: 'Calculate delivery', PRE_DELIVERY: 'Add separate pre-delivery', INSTALLATION_OVERRIDE: 'Charge delivery with installation', REDELIVERY: 'Add redelivery charge' };
  return { ...h, calls, open() { h.click(labels[type]); }, async calculate() { h.click('Use this address'); await flush(); h.render(); h.click('Calculate delivery charge'); await flush(); } };
}

test('the internal network owner can copy the existing public payment link for an isolated delivery or extra', async () => {
  const requested = [], copied = [];
  const api = load('app/api/estimates.api.ts', {
    './_base': { apiFetch: async (url, options) => {
      requested.push([url, options]);
      return { token: 'existing-fixture-token', enabled: true };
    } },
  });
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const oldNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { origin: 'https://fixture.invalid' } } });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { clipboard: { writeText: async url => copied.push(url) } } });
  try {
    for (const [file, component] of [
      ['order-delivery-panel', 'OrderDeliveryPanel'], ['order-extra-charges-panel', 'OrderExtraChargesPanel'],
    ]) {
      const charge = { id: 8, sequence: 2, total: '28.50', status: 'PAYMENT_DUE', type: 'STANDARD', lines: [] };
      const order = { id: 20, idEst: 17, status: { name: 'Delivered' }, user: { role: { name: 'dealer' } },
        estimate: { number: 'EST-17', dealerNetwork: { payerType: 'CUSTOMER', canPay: false } },
        dealerModeSnapshot: 'INTERNAL', deliveries: [charge], extraCharges: [charge] };
      const props = { order, isOwner: true, isPrivileged: false, isAdmin: false,
        canRecordManualPayment: true, installation: null, paymentTarget: {} };
      const panel = harness('components/orders/' + file + '.tsx', component, props);
      const links = () => all(panel.render(), node => node.type === 'EstimatePaymentLinkActions');
      assert.equal(links().length, 1);
      const section = panel.find(node => node.type === 'OrderPaymentSection');
      assert.equal(section.props.payLabel, undefined);
      assert.ok(section.props.manual);
      const copy = harness('components/estimates/estimate-payment-link-actions.tsx', 'EstimatePaymentLinkActions',
        links()[0].props, { '@/app/api/estimates.api': api });
      copy.click('Copy payment link'); await flush();
      assert.deepEqual(copy.errors, []);
      panel.update({ isOwner: false });
      assert.equal(links().length, 0);
    }
    assert.deepEqual(copied, Array(2).fill('https://fixture.invalid/public/payments/existing-fixture-token'));
    assert.deepEqual(requested, Array(2).fill(['/api/estimates/17/public-token', { method: 'POST', body: { pricingMode: 'detailed' } }]));
  } finally {
    if (oldWindow) Object.defineProperty(globalThis, 'window', oldWindow); else delete globalThis.window;
    if (oldNavigator) Object.defineProperty(globalThis, 'navigator', oldNavigator); else delete globalThis.navigator;
  }
});

test('warehouse selection updates all address fields while preserving prices and revision', async () => {
  const h = warehouse(); h.select('warehouse-street', selected);
  assert.equal(h.control('warehouse-city').props.value, selected.city);
  assert.equal(h.control('warehouse-state').props.value, 'FL');
  assert.equal(h.control('warehouse-zip').props.value, selected.postalCode);
  await h.submit();
  assert.deepEqual(h.calls, [{ ...selected, addressLine2: '', revision: 3, maxDeliveryMiles: 100, basePrice: 150, includedMiles: 20, additionalMilePrice: 2.5 }]);
});
test('warehouse manual city survives ZIP changes and invalidates pending autocomplete context', async () => {
  const h = warehouse(); h.select('warehouse-street', selected);
  const context = h.control('warehouse-street').props.contextKey;
  h.input('warehouse-city', 'Corrected Municipality'); h.input('warehouse-zip', '33138');
  assert.notEqual(h.control('warehouse-street').props.contextKey, context);
  await h.submit(); assert.equal(h.calls[0].city, 'Corrected Municipality');
});
test('warehouse company address, discard, ZIP and coverage-price validations remain functional', async () => {
  const h = warehouse(); h.click('Use company address'); assert.equal(h.control('warehouse-city').props.value, companyAddress.city);
  h.click('Discard changes'); assert.equal(h.control('warehouse-city').props.value, oldAddress.city);
  h.select('warehouse-street', selected); h.input('warehouse-zip', 'wrong'); await h.submit();
  assert.match(text(h.render()), /Enter a valid ZIP/); assert.equal(h.calls.length, 0);
  h.input('warehouse-zip', selected.postalCode); h.input('warehouse-included', '101'); await h.submit();
  assert.match(text(h.render()), /Included miles cannot exceed/); assert.equal(h.calls.length, 0);
});
test('warehouse disables suggestions while saving', async () => {
  const pending = deferred(), h = warehouse(() => pending.promise); h.select('warehouse-street', selected);
  const saving = h.submit(); assert.equal(h.control('warehouse-street').props.disabled, true);
  pending.resolve(settings()); await saving; assert.equal(h.control('warehouse-street').props.disabled, false);
});
test('coverage selection and manual city changes preserve ranges and send one complete departure address', async () => {
  const h = coverageFixture(); h.select('coverage-street', selected);
  const context = h.control('coverage-street').props.contextKey;
  h.input('coverage-city', 'Corrected Municipality'); h.input('coverage-zip', '33138');
  assert.notEqual(h.control('coverage-street').props.contextKey, context); await h.submit();
  assert.deepEqual(h.calls[0], { revision: 4, originStreet: selected.street, originAddressLine2: '', originCity: 'Corrected Municipality', originState: 'FL', originPostalCode: '33138',
    maxDistanceMiles: 100, includedMiles: 20, hoursPerDay: 8, ranges: [{ upToMiles: 100, chargeType: 'FIXED', value: 50, dailyCharge: 20 }] });
});
test('coverage keeps company-address reuse and rejects invalid ZIP, missing range coverage and invalid workdays', async () => {
  const h = coverageFixture(); h.click('Use company address'); assert.equal(h.control('coverage-city').props.value, companyAddress.city);
  h.select('coverage-street', selected); h.input('coverage-zip', '1234'); await h.submit(); assert.equal(h.calls.length, 0);
  assert.match(text(h.render()), /valid ZIP/); h.input('coverage-zip', '33138'); h.input('coverage-to-0', '90');
  await h.submit(); assert.match(text(h.render()), /ranges must cover the entire distance/); assert.equal(h.calls.length, 0);
  h.input('coverage-to-0', '100'); h.input('coverage-hours-per-day', '25'); await h.submit();
  assert.match(text(h.render()), /no more than 24/); assert.equal(h.calls.length, 0);
});
test('coverage disables suggestions during save and preserves input limits', async () => {
  const pending = deferred(), h = coverageFixture(() => pending.promise); h.select('coverage-street', selected);
  assert.equal(h.control('coverage-street').props.maxLength, 150); assert.equal(h.control('coverage-city').props.maxLength, 100);
  const saving = h.submit(); assert.equal(h.control('coverage-street').props.disabled, true); pending.resolve(coverage()); await saving;
});
test('installation selections require explicit confirmation and the existing permit decision', async () => {
  const h = await installation(); h.select('installation-street', selected); await h.click('Calculate installation');
  assert.match(h.errors.at(-1), /Confirm a complete installation address/); assert.equal(h.calls.length, 0);
  await h.confirm(); await h.click('Calculate installation'); assert.match(h.errors.at(-1), /permit management/);
  h.permit(); await h.click('Calculate installation');
  assert.deepEqual(h.calls[0], { id: 10, payload: { installationAddress: selected, installationAddressConfirmed: true, permitRequested: false, selectedServices: [] } });
  assert.equal(h.editing.at(-1), false);
});
test('installation rejects non-Florida autocomplete selections without relabeling their state', async () => {
  const h = await installation(); h.select('installation-street', selected); await h.confirm();
  h.select('installation-street', { street: '200 Georgia Avenue', city: 'Atlanta', state: 'GA', postalCode: '30301' });
  assert.match(h.errors.at(-1), /only in Florida/);
  assert.equal(h.control('installation-street').props.value, selected.street);
  assert.equal(h.control('installation-city').props.value, selected.city);
  assert.equal(h.button('Calculate installation').props.disabled, true);
  await h.click('Calculate installation'); assert.equal(h.calls.length, 0);
});
test('installation manual city and ZIP changes reset confirmation and cancel stale selection context', async () => {
  const h = await installation(); h.select('installation-street', selected); await h.confirm();
  const context = h.control('installation-street').props.contextKey;
  h.input('installation-city', 'Corrected Municipality'); h.input('installation-postalCode', '33138');
  assert.equal(h.button('Calculate installation').props.disabled, true);
  assert.notEqual(h.control('installation-street').props.contextKey, context);
  await h.confirm(); h.permit(); await h.click('Calculate installation');
  assert.equal(h.calls[0].payload.installationAddress.city, 'Corrected Municipality');
});
test('installation prevents late suggestions while recalculation is pending and honors the pre-save callback', async () => {
  const pending = deferred(), h = await installation({}, () => pending.promise); h.select('installation-street', selected); await h.confirm(); h.permit();
  const calculation = h.click('Calculate installation'); assert.equal(h.control('installation-street').props.disabled, true);
  pending.resolve(null); await calculation;
  const blocked = await installation({ beforeRequest: async () => false }); blocked.select('installation-street', selected); await blocked.confirm(); blocked.permit();
  await blocked.click('Calculate installation'); assert.equal(blocked.calls.length, 0);
});
for (const type of ['STANDARD', 'PRE_DELIVERY', 'INSTALLATION_OVERRIDE', 'REDELIVERY']) {
  test(`${type} delivery selection and corrected city go through existing verification`, async () => {
    const h = delivery(type); h.open(); h.select('delivery-street', selected);
    const context = h.control('delivery-street').props.contextKey; h.input('delivery-city', 'Corrected Municipality'); h.input('delivery-zip', '33138');
    assert.notEqual(h.control('delivery-street').props.contextKey, context);
    if (type !== 'STANDARD') {
      await h.calculate(); assert.equal(h.calls.length, 0); assert.match(h.errors.at(-1), /internal reason/);
      h.input('delivery-internal-reason', ' Site access requested ');
    }
    await h.calculate();
    assert.deepEqual(h.calls[0], { id: 11, payload: { ...selected, addressLine2: null, city: 'Corrected Municipality', postalCode: '33138', type, taxable: false,
      internalReason: type === 'STANDARD' ? undefined : 'Site access requested' } });
    assert.equal(h.errors.at(-1), 'Validation remains on server');
  });
}
test('delivery retains complete-address, two-letter state and ZIP verification', async () => {
  const h = delivery(); h.open(); h.select('delivery-street', selected);
  h.input('delivery-city', ''); await h.calculate(); assert.match(h.errors.at(-1), /entire delivery address/);
  h.input('delivery-city', selected.city); h.input('delivery-state', 'Florida'); await h.calculate(); assert.match(h.errors.at(-1), /two-letter state/);
  h.input('delivery-state', 'FL'); h.input('delivery-zip', '1234'); await h.calculate(); assert.match(h.errors.at(-1), /5-digit ZIP/);
  assert.equal(h.calls.length, 0);
});
test('switching to Spanish retains the delivery address, confirms the same charge and translates its status', async () => {
  const h = delivery('STANDARD', () => Promise.resolve({
    id: 97, type: 'STANDARD', sequence: 1, status: 'PAYMENT_DUE', pickupAction: 'AVAILABLE', destinationStreet: selected.street,
    destinationAddressLine2: 'Unit at East Gate', destinationCity: selected.city, destinationState: 'FL',
    destinationPostalCode: selected.postalCode, basePriceSnapshot: 120, includedMilesSnapshot: 20,
    roadMiles: 25, additionalMiles: 5, additionalMilePriceSnapshot: 2, total: 130,
  }));
  h.open();
  h.select('delivery-street', selected);
  h.input('delivery-address-line2', 'Unit at East Gate');
  h.update({ locale: 'es' });
  assert.equal(h.control('delivery-street').props.value, selected.street);
  assert.equal(h.control('delivery-address-line2').props.value, 'Unit at East Gate');
  assert.equal(h.control('delivery-street').props.locale, 'es');
  assert.equal(h.button('Calcular cargo de entrega').props.disabled, true);
  await h.click('Usar esta dirección'); await flush();
  assert.equal(h.button('Calcular cargo de entrega').props.disabled, false);
  await h.click('Calcular cargo de entrega'); await flush();
  assert.deepEqual(h.calls, [{ id: 11, payload: { type: 'STANDARD', ...selected, addressLine2: 'Unit at East Gate',
    taxable: false, internalReason: undefined } }]);
  const output = text(h.render());
  for (const label of ['Pendiente de pago', '25.00 millas de ida', '$130.00', 'Unit at East Gate', 'Cambiar a recogida gratuita']) {
    assert.ok(output.includes(label), label);
  }
});
test('delivery disables address editing and suggestions while address verification creates its charge', async () => {
  const pending = deferred(), h = delivery('STANDARD', () => pending.promise); h.open(); h.select('delivery-street', selected);
  h.click('Use this address'); await flush(); h.render(); h.click('Calculate delivery charge');
  for (const id of ['delivery-street', 'delivery-address-line2', 'delivery-city', 'delivery-state', 'delivery-zip']) assert.equal(h.control(id).props.disabled, true);
  pending.resolve({ id: 99, type: 'STANDARD', status: 'CANCELED', amount: '100', destinationStreet: selected.street,
    destinationCity: selected.city, destinationState: 'FL', destinationPostalCode: selected.postalCode }); await flush();
});
test('programmatic warehouse and coverage selections cannot bypass street, city, state or ZIP limits', async () => {
  for (const [fixture, prefix] of [[warehouse, 'warehouse'], [coverageFixture, 'coverage']]) {
    const h = fixture();
    for (const patch of [{ street: 'S'.repeat(151) }, { city: 'C'.repeat(101) }, { state: 'ZZ' }, { postalCode: '33138-12345' }]) {
      h.select(`${prefix}-street`, { ...selected, ...patch }); await h.submit();
      assert.equal(h.calls.length, 0); assert.ok(all(h.render(), node => node.props?.role === 'alert').length);
    }
  }
});
test('programmatic installation selections retain their text but cannot bypass address length or ZIP limits', async () => {
  const h = await installation(); h.permit();
  for (const patch of [{ street: 'S'.repeat(151) }, { city: 'C'.repeat(101) }, { postalCode: '33138-12345' }]) {
    h.select('installation-street', { ...selected, ...patch }); await h.confirm(); await h.click('Calculate installation');
    assert.equal(h.calls.length, 0); assert.match(h.errors.at(-1), /150 characters|valid 5-digit ZIP|Confirm a complete installation address/);
    if (patch.city) assert.equal(h.control('installation-city').props.value.length, 101, 'No silent truncation');
  }
});
for (const [fixture, prefix, property] of [[warehouse, 'warehouse', 'addressLine2'], [coverageFixture, 'coverage', 'originAddressLine2']]) {
  test(`${prefix} saves, preserves and clears optional details separately from the Google address`, async () => {
    const h = fixture(), id = `${prefix}-address-line2`;
    const context = h.control(`${prefix}-street`).props.contextKey;
    h.input(id, '  Suite 200, Building C  ');
    assert.equal(h.control(`${prefix}-street`).props.contextKey, context);
    h.select(`${prefix}-street`, selected);
    assert.equal(h.control(id).props.value, '  Suite 200, Building C  ');
    await h.submit();
    assert.equal(h.calls[0][property], 'Suite 200, Building C');
    assert.equal(h.calls[0][prefix === 'warehouse' ? 'street' : 'originStreet'], selected.street);
    h.input(id, ''); await h.submit();
    assert.equal(h.calls[1][property], '');
    h.select(`${prefix}-street`, { ...selected, addressLine2: '#4B' });
    assert.equal(h.control(id).props.value, '#4B');
    h.click('Use company address');
    assert.equal(h.control(id).props.value, '', 'Company address without a detail clears the previous location detail');
  });
}
test('installation optional details survive Google selection and an empty detail permits calculation', async () => {
  for (const detail of ['', 'Apt 4B']) {
    const h = await installation();
    h.input('installation-addressLine2', detail);
    h.select('installation-street', selected);
    assert.equal(h.control('installation-addressLine2').props.value, detail);
    await h.confirm(); h.permit(); await h.click('Calculate installation');
    assert.equal(h.calls.length, 1);
    assert.deepEqual(h.calls[0].payload.installationAddress, { ...selected, addressLine2: detail });
  }
});
test('delivery sends optional details separately, accepts a Google subpremise and clears explicit empty details', async () => {
  const h = delivery(); h.open();
  const context = h.control('delivery-street').props.contextKey;
  h.input('delivery-address-line2', '  Apt 4B  ');
  assert.equal(h.control('delivery-street').props.contextKey, context);
  h.select('delivery-street', selected); await h.calculate();
  assert.equal(h.calls[0].payload.street, selected.street);
  assert.equal(h.calls[0].payload.addressLine2, 'Apt 4B');
  h.select('delivery-street', { ...selected, addressLine2: '#12' });
  assert.equal(h.control('delivery-address-line2').props.value, '#12');
  h.input('delivery-address-line2', ''); await h.calculate();
  assert.equal(h.calls[1].payload.addressLine2, null);
});
test('programmatic delivery selections cannot bypass address length limits', async () => {
  const h = delivery(); h.open();
  for (const patch of [{ street: 'S'.repeat(151) }, { city: 'C'.repeat(101) }]) {
    h.select('delivery-street', { ...selected, ...patch }); await h.calculate();
    assert.equal(h.calls.length, 0); assert.match(h.errors.at(-1), /150 characters/);
  }
});

function fulfillmentPanel({ selection, method = 'UNDECIDED', status = 'Preparing for pickup', locale = 'en', deliveries = [], createDelivery }) {
  const calls = [];
  const props = {
    order: { id: 41, idEst: 19, user: { ...oldAddress, role: { name: 'client' } }, estimate: { idUser: 7 }, status: { name: status },
      deliveries, fulfillmentMethod: method, estimateFulfillment: selection },
    currentUserId: 7, isOwner: true, isPrivileged: false, isAdmin: false, installation: null, locale,
  };
  const api = load('app/api/orders.api.ts', { './_base': {} });
  const h = harness('components/orders/order-delivery-panel.tsx', 'OrderDeliveryPanel', props, {
    '@/app/api/orders.api': { ...api, createOrderDelivery: async (id, payload) => {
      assert.equal(id, 41); calls.push(payload);
      return createDelivery ? createDelivery(payload) : { id: 1, type: 'STANDARD', status: 'PAYMENT_DUE', total: '195.00' };
    } },
  });
  return { ...h, calls, labels: () => all(h.render(), node => node.type === 'Button').map(node => text(node).trim()) };
}
const acceptedDelivery = { choice: 'DELIVERY', revision: 'fixture-revision', acceptedAt: '2026-09-01T00:00:00Z',
  deliveryQuote: { destination: { ...selected, addressLine2: 'Suite 5', confirmedLocation: { lat: 25.7, lng: -80.2 } },
    roadMiles: '21.5', total: '195.00' } };

test('new and saved deliveries show the accepted mileage charge without multiplying by a rounded rate', async () => {
  const row = { id: 1, type: 'STANDARD', sequence: 1, status: 'PAYMENT_DUE', roadMiles: '74.56',
    includedMilesSnapshot: '60', basePriceSnapshot: '600.00', additionalMiles: '14.56',
    additionalMilePriceSnapshot: '5.00', additionalMileageCharge: '72.82', total: '672.82' };
  for (const locale of ['en', 'es']) {
    const existing = fulfillmentPanel({ method: 'COMPANY_DELIVERY', deliveries: [row], locale });
    const created = fulfillmentPanel({ selection: acceptedDelivery, locale, createDelivery: async () => row });
    created.click(locale === 'es' ? 'Usar la entrega aceptada' : 'Use accepted delivery');
    await flush();
    for (const panel of [existing, created]) {
      const output = text(panel.render());
      assert.ok(output.includes(locale === 'es' ? 'Precio base (incluye 60 millas)' : 'Base price · first 60 miles'));
      assert.ok(output.includes(locale === 'es' ? 'Millas adicionales (14.56)$72.82' : 'Additional miles (14.56)$72.82'));
      assert.doesNotMatch(output, /×|\$5\.00/);
      assert.doesNotMatch(output, /\$72\.80/);
      assert.match(output, /\$672\.82/);
    }
  }
});

test('the delivery breakdown omits only an inconsistent included distance and preserves the saved amounts', () => {
  for (const locale of ['en', 'es']) {
    const es = locale === 'es';
    const display = overrides => {
      const row = { id: 1, type: 'STANDARD', sequence: 1, status: 'PAYMENT_DUE',
        roadMiles: '74.56', includedMilesSnapshot: '60.01', additionalMiles: '14.56',
        basePriceSnapshot: '600.00', additionalMileageCharge: '72.82', tollAmount: '3.00',
        taxAmount: '47.31', total: '723.13', ...overrides };
      return text(fulfillmentPanel({ method: 'COMPANY_DELIVERY', deliveries: [row], locale }).render());
    };
    // 60.005 included miles and 14.555 extra miles were rounded independently.
    const rounded = display({});
    assert.ok(rounded.includes(es ? '74.56 millas de ida' : '74.56 one-way miles'));
    assert.ok(rounded.includes(es ? 'Precio base$600.00' : 'Base price$600.00'));
    assert.doesNotMatch(rounded, /60\.01/);
    assert.ok(rounded.includes(es ? 'Millas adicionales (14.56)$72.82' : 'Additional miles (14.56)$72.82'));
    assert.ok(rounded.includes(es ? 'Peajes$3.00' : 'Tolls$3.00'));
    assert.ok(rounded.includes(es ? 'Impuesto sobre las ventas$47.31' : 'Sales Tax$47.31'));
    assert.ok(rounded.includes(es ? 'Total de la entrega$723.13' : 'Delivery total$723.13'));

    const short = display({ roadMiles: 25, additionalMiles: 0, additionalMileageCharge: '0.00',
      tollAmount: '0.00', taxAmount: '0.00', total: '600.00' });
    assert.ok(short.includes(es ? 'Precio base (incluye 60.01 millas)' : 'Base price · first 60.01 miles'));
    assert.ok(short.includes(es ? 'Millas adicionales (0.00)$0.00' : 'Additional miles (0.00)$0.00'));
    const legacy = display({ additionalMileageCharge: null });
    assert.ok(legacy.includes(es ? 'Millas adicionales (14.56)—' : 'Additional miles (14.56)—'));
  }
});

test('the order displays the agreed destination and price before release and enables the accepted charge at fulfillment', async () => {
  const early = fulfillmentPanel({ selection: acceptedDelivery, status: 'In production' });
  assert.match(text(early.render()), /Delivery accepted on the estimate.*\$195.00/);
  assert.match(text(early.render()), /Suite 5/); assert.ok(!early.labels().includes('Use accepted delivery'));
  const h = fulfillmentPanel({ selection: acceptedDelivery, locale: 'es' });
  assert.match(text(h.render()), /Entrega aceptada en el estimado/);
  h.click('Usar la entrega aceptada'); await flush();
  assert.equal(h.calls.length, 1);
  assert.equal(h.calls[0].acceptedFulfillmentRevision, acceptedDelivery.revision);
  assert.equal(h.calls[0].street, selected.street);
  assert.equal(h.calls[0].addressLine2, 'Suite 5');
  assert.deepEqual(h.calls[0].confirmedLocation, acceptedDelivery.deliveryQuote.destination.confirmedLocation);
  assert.ok(!('total' in h.calls[0])); assert.ok(!('confirmedQuoteKey' in h.calls[0]));
});

test('a changed or previously dropped delivery requires accepting the server quote for the current address', async () => {
  for (const fromPickup of [true, false]) {
    const h = fulfillmentPanel({ selection: fromPickup ? { ...acceptedDelivery, choice: 'PICKUP', deliveryQuote: null } : acceptedDelivery,
      method: fromPickup ? 'CUSTOMER_PICKUP' : 'UNDECIDED', createDelivery: async payload => {
        if (payload.confirmedQuoteKey) return { id: 4, type: 'STANDARD', status: 'PAYMENT_DUE', total: '224.00' };
        throw Object.assign(new Error('Review the delivery price'), { status: 400, data: {
          code: 'DELIVERY_QUOTE_CONFIRMATION_REQUIRED', confirmationKey: 'quote-' + payload.addressLine2,
          quote: { destination: payload, total: '224.00' },
        } });
      } });
    h.click(fromPickup ? 'Change to delivery' : 'Use a different delivery address');
    h.select('delivery-street', selected);
    h.click('Use this address'); await flush(); h.click('Calculate delivery charge'); await flush();
    assert.equal(h.calls.length, 1); assert.ok(!h.calls[0].confirmedQuoteKey);
    assert.match(text(h.render()), /Delivery quote.*\$224.00/);
    h.input('delivery-address-line2', 'Unit 8'); assert.ok(!h.labels().includes('Accept delivery quote'));
    h.click('Use this address'); await flush(); h.click('Calculate delivery charge'); await flush();
    h.click('Accept delivery quote'); await flush();
    assert.equal(h.calls.length, 3);
    assert.equal(h.calls[2].confirmedQuoteKey, 'quote-Unit 8'); assert.equal(h.calls[2].addressLine2, 'Unit 8');
  }
});

function paymentSection(props, state) {
  const requests = [], checkouts = [], refreshes = [];
  const panel = harness('components/orders/order-payment-section.tsx', 'OrderPaymentSection', props, {
    'react-dom': { createPortal: node => node },
    '@/app/api/_base': load('app/api/_base.ts'),
    '@/components/payments/use-payment-quote': { usePaymentQuote: request => {
      requests.push(request);
      return { ...state, refresh: () => refreshes.push('preview') };
    } },
    '@/app/api/payments.api': { createCheckoutSession: async (...args) => {
      checkouts.push(args);
      if (state.checkout) return state.checkout.promise;
      throw new Error('Payment changed');
    } },
  });
  return { ...panel, requests, checkouts, refreshes };
}

for (const locale of ['en', 'es']) {
  for (const [file, component, type] of [
    ['order-delivery-panel', 'OrderDeliveryPanel', 'DELIVERY'],
    ['order-extra-charges-panel', 'OrderExtraChargesPanel', 'EXTRA'],
  ]) {
    test(type + ' uses only the quoted total, including on retries (' + locale + ')', async () => {
      const charge = { id: 81, sequence: 2, total: '195.00', type: 'STANDARD', status: 'PAYMENT_DUE', lines: [] };
      const order = { id: 41, idEst: 19, user: { role: { name: 'dealer' } }, estimate: { idUser: 7 },
        dealerModeSnapshot: 'EXTERNAL', status: { name: 'Delivered' }, deliveries: [charge], extraCharges: [charge] };
      const owner = harness('components/orders/' + file + '.tsx', component, {
        order, locale, isOwner: true, currentUserId: 7, paymentTarget: {},
      });
      const props = owner.find(node => node.type === 'OrderPaymentSection').props;
      assert.match(text(owner.render()), /\$195\.00/);
      const quote = { confirmation: 'same-selection', baseAmount: '100.50', surchargeAmount: '3.02',
        surchargePercent: '3.0000', totalAmount: '103.52', checkoutStarted: false };
      const state = { loading: true, error: null, quote };
      const h = paymentSection(props, state);
      const pay = () => h.find(n => n.type === 'Button' && text(n).includes(props.payLabel));
      assert.equal(pay().props.disabled, true);
      assert.deepEqual(h.requests[0], { estimateId: 19, type, sequence: 2 });
      assert.doesNotMatch(text(h.render()), /\$/);
      await pay().props.onClick();
      state.loading = false;
      state.error = new Error('Rate unavailable');
      assert.equal(pay().props.disabled, true);
      await pay().props.onClick();
      assert.deepEqual(h.checkouts, []);
      h.find(n => n.type === 'Button' && n.props['aria-label'] === (locale === 'es' ? 'Reintentar' : 'Retry')).props.onClick();
      state.error = null;
      assert.equal(pay().props.disabled, false);
      assert.match(text(h.render()), /\$100\.50.*\$103\.52/);
      assert.equal(h.find(n => n.type === 'CardFeeBreakdown').props.breakdown, quote);
      const click = pay().props.onClick;
      await Promise.all([click(), click()]);
      assert.equal(h.checkouts.length, 1);
      assert.deepEqual(h.checkouts[0].slice(0, 3), [19, type, 2]);
      assert.equal(h.checkouts[0][10], 'same-selection');
      assert.deepEqual(h.refreshes, ['preview', 'preview']);
      assert.equal(h.errors.length, 1);
      owner.update({ isOwner: false });
      assert.equal(all(owner.render(), n => n.type === 'OrderPaymentSection').length, 0);
    });
  }
}

test('order payment previews are scoped to the visible action and manual amounts exclude fees', () => {
  const h = paymentSection({ estimateId: 17, type: 'EXTRA', sequence: 1, chargeAmount: '110.00', target: null,
    manual: { label: 'Record extra charge payment' } },
    { quote: { baseAmount: '100.50', surchargeAmount: '3.02', totalAmount: '103.52' } });
  assert.equal(h.render(), null);
  assert.deepEqual(h.requests, [null]);
  h.update({ target: {} });
  assert.deepEqual(h.requests.at(-1), { estimateId: 17, type: 'EXTRA', sequence: 1, manual: true });
  assert.equal(h.find(n => n.type === 'ManualPaymentDialog').props.amount, 100.5);
  assert.equal(all(h.render(), n => n.type === 'CardFeeBreakdown').length, 0);
  assert.doesNotMatch(text(h.render()), /103\.52/);
  h.update({ manual: undefined });
  assert.equal(h.requests.at(-1), null);
  assert.match(text(h.render()), /\$110\.00/);
});

test('a late checkout cannot redirect a different order, but the current selection can still resume', async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { href: '' } } });
  try {
    const state = { checkout: deferred(),
      quote: { baseAmount: '20.00', totalAmount: '20.60', checkoutStarted: true, confirmation: 'first' } };
    const h = paymentSection({ estimateId: 11, type: 'DELIVERY', sequence: 1, target: {}, busy: false,
      payLabel: 'Pay delivery', resumeLabel: 'Resume delivery payment', setBusy: () => {} }, state);
    const first = h.click('Resume delivery payment · $20.60');
    h.update({ busy: true });
    const old = state.checkout;
    state.checkout = deferred();
    state.quote.confirmation = 'next';
    h.update({ estimateId: 12, busy: false });
    const second = h.click('Resume delivery payment · $20.60');
    h.update({ busy: true });
    old.resolve({ url: 'https://fixture.invalid/first' });
    await first;
    assert.equal(window.location.href, '');
    state.checkout.resolve({ url: 'https://fixture.invalid/next' });
    await second;
    assert.equal(window.location.href, 'https://fixture.invalid/next');
    assert.equal(h.checkouts[1][10], 'next');
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous); else delete globalThis.window;
  }
});

test('only the billing account can cancel a delivery checkout, without gaining pickup permission', async () => {
  const calls = [];
  function panel(currentUserId, { customer = false, locale = 'en', active = true } = {}) {
    const dealerNetwork = { billingAccountId: customer ? 7 : 6, canPay: !customer && currentUserId === 6,
      payerType: customer ? 'CUSTOMER' : 'ACCOUNT_OWNER', canAssist: true };
    const charge = { id: 8, sequence: 2, total: '195.00', status: 'PAYMENT_DUE', type: 'STANDARD',
      pickupAction: currentUserId === 6 ? null : active ? 'CANCEL_CHECKOUT' : 'AVAILABLE',
      payment: { status: active ? 'PENDING' : 'CANCELED', stripeSessionId: active ? 'fixture' : null } };
    const order = { id: 41, idEst: 19, status: { name: 'Ready to pick up' }, user: { role: { name: 'dealer' } },
      estimate: { idUser: 7, dealerNetwork }, dealerModeSnapshot: customer ? 'INTERNAL' : 'EXTERNAL',
      deliveries: [charge], fulfillmentMethod: 'COMPANY_DELIVERY' };
    return harness('components/orders/order-delivery-panel.tsx', 'OrderDeliveryPanel', {
      order, locale, currentUserId, isOwner: currentUserId === 7, isPrivileged: currentUserId === 1,
      isAdmin: currentUserId === 1, canRecordManualPayment: customer || currentUserId === 1, paymentTarget: {},
    }, { '@/app/api/payments.api': { cancelCheckoutSession: async (...args) => { calls.push(args); return { status: 'canceled' }; } } });
  }
  const payer = panel(6);
  const section = payer.find(node => node.type === 'OrderPaymentSection').props;
  const checkout = paymentSection(section, { quote: { checkoutStarted: true, confirmation: 'active', baseAmount: '195.00', totalAmount: '200.85' } });
  assert.match(text(checkout.render()), /Resume delivery payment.*\$200\.85/);
  for (const viewer of [7, 1]) {
    assert.doesNotMatch(text(panel(viewer).render()), /Cancel payment attempt|Change to free pickup/);
  }
  assert.match(text(panel(7, { locale: 'es' }).render()), /El responsable del pago/);
  payer.click('Cancel payment attempt'); await flush();
  assert.deepEqual(calls, [[19, 'DELIVERY', 2]]);
  assert.notEqual(payer.find(node => node.type === 'OrderPaymentSection').props.revisionKey, section.revisionKey);
  assert.deepEqual(payer.errors, []);
  assert.doesNotMatch(text(payer.render()), /Cancel payment attempt|Change to free pickup/);
  assert.ok(panel(7, { active: false }).button('Change to free pickup'));
  assert.ok(panel(7, { customer: true, locale: 'es' }).button('Cancelar intento de pago'));
  assert.doesNotMatch(text(panel(6, { customer: true }).render()), /Cancel payment attempt/);
});

test('existing orders keep their fulfillment actions and new paid or scheduled deliveries require team review', () => {
  const old = fulfillmentPanel({});
  assert.ok(old.labels().includes('Calculate delivery'));
  assert.ok(!old.labels().includes('Use accepted delivery'));
  for (const status of ['PAYMENT_DUE', 'SCHEDULED']) {
    const delivery = { id: 3, sequence: 1, status, type: 'STANDARD', paidAt: status === 'SCHEDULED' ? '2026-09-03' : null,
      total: '195.00', payment: status === 'PAYMENT_DUE' ? { status: 'PENDING', stripeSessionId: 'fixture' } : {status: 'PAID'} };
    const managed = fulfillmentPanel({ selection: acceptedDelivery, method: 'COMPANY_DELIVERY',
      deliveries: [{ ...delivery, pickupAction: status === 'PAYMENT_DUE' ? 'CANCEL_CHECKOUT' : 'TEAM_REVIEW' }] });
    assert.ok(!managed.labels().includes('Change to free pickup'));
    if (status === 'PAYMENT_DUE') assert.ok(managed.labels().includes('Cancel payment attempt'));
    else assert.match(text(managed.render()), /Contact our team/);
    const legacy = fulfillmentPanel({ method: 'COMPANY_DELIVERY', deliveries: [delivery] });
    assert.doesNotMatch(text(legacy.render()), /Contact our team/);
  }
  const partial = { id: 6, sequence: 1, type: 'STANDARD', status: 'PAYMENT_DUE',
    total: '195.00', payment: { status: 'PENDING', netPaidBaseAmount: '75.00' } };
  const managed = fulfillmentPanel({ selection: acceptedDelivery, method: 'COMPANY_DELIVERY',
    deliveries: [{ ...partial, payment: null, pickupAction: 'TEAM_REVIEW' }] });
  assert.match(text(managed.render()), /Contact our team/); assert.ok(!managed.labels().includes('Change to free pickup'));
  assert.ok(fulfillmentPanel({ method: 'COMPANY_DELIVERY', deliveries: [{ ...partial, pickupAction: 'AVAILABLE' }] }).labels().includes('Change to free pickup'));
  assert.ok(!fulfillmentPanel({ method: 'COMPANY_DELIVERY', deliveries: [partial] }).labels().includes('Change to free pickup'));
});

test('only requests release payment from the payer and separates review from operational holds', () => {
  for (const locale of ['en', 'es']) {
    const pay = locale === 'es' ? 'Paga las cuotas necesarias' : 'Pay the installments required';
    const pending = locale === 'es' ? 'Pago pendiente' : 'Payment pending';
    const review = locale === 'es' ? 'Pago en revisión' : 'Payment under review';
    const order = { id: 41, idEst: 19, user: { role: { name: 'dealer' } }, estimate: { idUser: 7 },
      fulfillmentMethod: 'UNDECIDED', status: { name: 'Awaiting release' },
      paymentSchedule: { canRelease: false }, materialReleasePaymentStatus: 'DUE' };
    const h = harness('components/orders/order-delivery-panel.tsx', 'OrderDeliveryPanel', {
      order, locale, currentUserId: 7, isOwner: true, installation: null,
    });
    assert.ok(text(h.render()).includes(pay));
    for (const changes of [
      { dealerModeSnapshot: 'INTERNAL' }, { paymentSchedule: null },
      { estimate: { idUser: 7, dealerNetwork: { canPay: false } } },
    ]) {
      h.update({ order: { ...order, ...changes } });
      assert.ok(!text(h.render()).includes(pay));
      assert.ok(text(h.render()).includes(pending));
    }
    h.update({ order, isOwner: false, isPrivileged: true, currentUserId: 1 });
    assert.ok(text(h.render()).includes(pending));
    assert.ok(!text(h.render()).includes(pay));
    h.update({ order: { ...order, materialReleasePaymentStatus: 'REVIEW' }, isOwner: true, isPrivileged: false, currentUserId: 7 });
    assert.ok(text(h.render()).includes(review));
    assert.ok(!text(h.render()).includes(pay));
    h.update({ order: { ...order, materialReleasePaymentStatus: null, paymentAnchor: 'estimate-payment' } });
    for (const message of [pay, review, pending]) assert.ok(!text(h.render()).includes(message));
  }
});

test('only staff can switch factory pickup to warehouse pickup during preparation and when ready', async () => {
  const { canEditOrders, isAdminRole } = load('lib/rbac.ts');
  const roleProps = role => ({ isAdmin: isAdminRole(role), isPrivileged: canEditOrders(role) });
  for (const [locale, change, complete, reverse] of [
    ['en', 'Change to pickup', 'Complete pickup', 'Change to factory pickup'],
    ['es', 'Cambiar a recogida en almacén', 'Completar recogida', 'Cambiar a recogida en fábrica'],
  ]) {
    const requests = [];
    const api = load('app/api/orders.api.ts', { './_base': { apiFetch: async (url, options) => {
      requests.push([url, options.method]);
      return { canceledDelivery: null };
    } } });
    const order = { id: 41, idEst: 19, user: { role: { name: 'client' } }, estimate: { idUser: 7 },
      fulfillmentMethod: 'FACTORY_PICKUP', status: { name: 'Ready to pick up' } };
    const h = harness('components/orders/order-delivery-panel.tsx', 'OrderDeliveryPanel', {
      order, locale, currentUserId: 7, isOwner: true, ...roleProps('client'), installation: null,
    }, { '@/app/api/orders.api': api });
    const has = label => all(h.render(), n => n.type === 'Button' && text(n).trim() === label).length > 0;
    for (const role of ['client', 'dealer']) {
      h.update(roleProps(role));
      assert.equal(has(change), false);
    }
    h.update({ ...roleProps('admin'), isOwner: false, currentUserId: 1, installation: { status: 'SCHEDULED' } });
    assert.equal(has(change), false);
    h.update({ installation: null, order: { ...order, deliveries: [
      { id: 8, type: 'STANDARD', status: 'SCHEDULED', total: '195.00', sequence: 1 },
    ] } });
    assert.equal(has(change), false);
    for (const name of ['In production', 'Picked up', 'Delivered']) {
      h.update({ order: { ...order, status: { name } } });
      assert.equal(has(change), false);
    }
    assert.deepEqual(requests, []);
    for (const [name, role, canRelease] of [
      ['Preparing for pickup', 'admin', true], ['Preparing for pickup', 'operator', true],
      ['Ready to pick up', 'operator', false], ['Ready to pick up', 'admin', true],
    ]) {
      h.update({ ...roleProps(role), order: { ...order, status: { name }, deliveries: [], paymentSchedule: { canRelease } } });
      assert.ok(has(change), `${locale}: ${role} in ${name}`);
      assert.equal(h.button(change).props.disabled, false);
      assert.equal(has(complete), name === 'Ready to pick up');
      if (has(complete)) assert.equal(h.button(complete).props.disabled, !canRelease);
      h.click(change); await flush();
      assert.deepEqual(requests.splice(0), [['/api/orders/41/fulfillment/pickup', 'POST']]);
      assert.equal(has(change), false);
      assert.equal(has(reverse), name === 'Preparing for pickup' && role === 'admin');
    }
    assert.deepEqual(h.errors, []);
  }
});

test('installation delivery requires an active installation to collect, share or promise an appointment', () => {
  const { fulfillmentStatus } = load('components/orders/order-fulfillment-status.tsx');
  const delivery = { id: 15, sequence: 1, total: '195.00', type: 'INSTALLATION_OVERRIDE', status: 'PAYMENT_DUE' };
  const order = { id: 41, idEst: 19, user: { role: { name: 'dealer' } }, estimate: { idUser: 7 }, dealerModeSnapshot: 'INTERNAL',
    fulfillmentMethod: 'INSTALLATION_DELIVERY', status: { name: 'Ready to pick up' }, deliveries: [delivery] };
  for (const locale of ['en', 'es']) {
    const active = { status: 'SCHEDULED' };
    const review = locale === 'es' ? /Entrega por revisar/ : /Delivery needs review/;
    const appointment = locale === 'es' ? /cita de instalación acordada/ : /accepted installation appointment/;
    const h = harness('components/orders/order-delivery-panel.tsx', 'OrderDeliveryPanel', {
      order, locale, installation: active, currentUserId: 7, isOwner: true, isAdmin: true, isPrivileged: true, canRecordManualPayment: true,
    });
    const actions = () => all(h.render(), n => n.type === 'OrderPaymentSection').length;
    assert.equal(actions(), 1);
    assert.doesNotMatch(text(h.render()), review);
    const paid = { ...delivery, status: 'READY_TO_SCHEDULE' };
    h.update({ order: { ...order, deliveries: [paid] } });
    assert.match(text(h.render()), appointment);
    for (const installation of [null, { status: 'CANCELED' }, { ...active, canceledAt: '2027-02-02T17:00:00Z' }]) {
      for (const item of [delivery, paid, { ...paid, status: 'SCHEDULED', scheduledFor: '2027-02-03T17:00:00Z' }]) {
        const legacy = { ...order, estimate: { ...order.estimate, installationJob: installation }, deliveries: [item] };
        h.update({ installation, order: legacy });
        assert.equal(actions(), 0);
        assert.match(text(h.render()), review);
        assert.doesNotMatch(text(h.render()), appointment);
        assert.equal(all(h.render(), n => n.type === 'time').length, 0);
        assert.deepEqual(fulfillmentStatus(legacy), { label: 'Delivery needs review' });
        assert.deepEqual(fulfillmentStatus({ ...legacy, fulfillmentMethod: 'UNDECIDED' }), { label: 'Delivery needs review' });
      }
    }
    assert.deepEqual(fulfillmentStatus({ ...order, deliveries: [] }), { label: 'Awaiting selection' });
    assert.deepEqual(fulfillmentStatus({ ...order, status: { name: 'Delivered' }, deliveries: [] }), { label: '—' });
    assert.deepEqual(fulfillmentStatus({ ...order, deliveries: [{ ...delivery, status: 'COMPLETED' }] }),
      { label: 'Delivery completed' });
    for (const type of ['STANDARD', 'PRE_DELIVERY', 'REDELIVERY']) {
      h.update({ order: { ...order, deliveries: [{ ...delivery, type }] } });
      assert.equal(actions(), 1);
      assert.doesNotMatch(text(h.render()), review);
    }
    const canceled = { ...order, fulfillmentMethod: 'UNDECIDED', estimateFulfillment: { choice: 'INSTALLATION' },
      deliveries: [{ ...delivery, status: 'CANCELED' }] };
    h.update({ order: canceled });
    assert.deepEqual(fulfillmentStatus(canceled), { label: 'Awaiting selection' });
    assert.equal(actions(), 0);
    assert.match(text(h.render()), locale === 'es' ? /La recogida es gratuita/ : /Pickup is free/);
    assert.doesNotMatch(text(h.render()), review);
  }
});

test('closed deliveries stay closed, while a separate redelivery can still be scheduled', () => {
  const { fulfillmentStatus } = load('components/orders/order-fulfillment-status.tsx');
  const delivery = { id: 15, sequence: 1, total: '195.00', type: 'STANDARD', status: 'SCHEDULED',
    scheduledFor: '2027-02-02T17:00:00Z', completedAt: '2027-02-01T15:00:00Z' };
  const redelivery = { ...delivery, id: 16, sequence: 2, type: 'REDELIVERY', status: 'READY_TO_SCHEDULE', completedAt: null };
  const order = { id: 41, idEst: 19, user: { role: { name: 'client' } }, estimate: { idUser: 7 },
    fulfillmentMethod: 'COMPANY_DELIVERY', status: { name: 'Delivered' }, deliveries: [delivery, redelivery] };
  assert.deepEqual(fulfillmentStatus(order), { label: 'Delivery completed' });
  for (const locale of ['en', 'es']) {
    const h = harness('components/orders/order-delivery-panel.tsx', 'OrderDeliveryPanel', { order, locale, isPrivileged: true });
    const controls = () => all(h.render(), node => node.props?.type === 'datetime-local').map(node => node.props.id);
    assert.deepEqual(controls(), ['delivery-date-16']);
    assert.match(text(h.render()), locale === 'es' ? /Completada.*Estaba programada para/ : /COMPLETED.*Previously scheduled for/);
    assert.equal(all(h.render(), n => n.type === 'time')[0].props.dateTime, delivery.scheduledFor);
    h.update({ isPrivileged: false });
    assert.deepEqual(controls(), []);
    for (const change of [{ status: 'COMPLETED' }, { status: 'CANCELED' }, { canceledAt: delivery.completedAt }, { type: 'INSTALLATION_OVERRIDE' }]) {
      h.update({ isPrivileged: true, order: { ...order, deliveries: [{ ...redelivery, ...change }] } });
      assert.deepEqual(controls(), []);
    }
  }
});

test('a stale special installation delivery closes and refreshes the order without retrying the charge', async () => {
  const base = load('app/api/_base.ts');
  const order = { id: 41, idEst: 19, user: { ...oldAddress, role: { name: 'client' } }, estimate: { idUser: 7 },
    fulfillmentMethod: 'INSTALLATION_DELIVERY', status: { name: 'Preparing for pickup' }, deliveries: [] };
  for (const locale of ['en', 'es']) {
    const es = locale === 'es';
    for (const [type, button] of [
      ['INSTALLATION_OVERRIDE', es ? 'Cobrar entrega con instalación' : 'Charge delivery with installation'],
      ['PRE_DELIVERY', es ? 'Agregar entrega anticipada por separado' : 'Add separate pre-delivery'],
    ]) {
      for (const [status, message, translated] of [
        [409, 'The order delivery selection changed. Refresh the order and review delivery again.', 'La opción de entrega de la orden cambió. Actualiza la orden y vuelve a revisarla.'],
        [400, 'This delivery type requires an active installation order that has reached Preparing for pickup.', 'Este tipo de entrega requiere una instalación activa y una orden en preparación para la recogida.'],
      ]) {
        let refreshes = 0;
        const requests = [];
        const api = load('app/api/orders.api.ts', { './_base': { apiFetch: async (url, init) => {
          requests.push([url, init.body.type]); throw new base.ApiError(message, status);
        } } });
        const h = harness('components/orders/order-delivery-panel.tsx', 'OrderDeliveryPanel',
          { order, locale, installation: { status: 'SCHEDULED' }, isAdmin: true, isPrivileged: true }, {
            '@/app/api/orders.api': api,
            'next/navigation': { useRouter: () => ({ refresh() { refreshes++; } }) },
          });
        h.click(button);
        h.input('delivery-internal-reason', 'Site access');
        h.click(es ? 'Usar esta dirección' : 'Use this address'); await flush();
        h.click(es ? 'Calcular cargo de entrega' : 'Calculate delivery charge'); await flush();
        assert.deepEqual(h.errors, [es ? translated : message]);
        assert.equal(refreshes, 1);
        assert.equal(all(h.render(), n => n.props?.id === 'delivery-street').length, 0);
        h.update({ order: { ...order, status: { name: 'Installation in progress' } }, installation: { status: 'IN_PROGRESS' } });
        assert.ok(!text(h.render()).includes(button));
        assert.deepEqual(requests, [['/api/orders/41/deliveries', type]]);
      }
    }
  }
});

test('schedule and complete refresh once on conflict, keep other dates, and never replay', async () => {
  const base = load('app/api/_base.ts');
  const delivery = { id: 15, sequence: 1, type: 'PRE_DELIVERY', status: 'SCHEDULED', total: '195.00',
    scheduledFor: '2027-02-02T17:00:00Z', updatedAt: '2027-02-01T15:00:00.123Z' };
  const other = { ...delivery, id: 16, sequence: 2, type: 'REDELIVERY' };
  const order = { id: 41, idEst: 19, user: { role: { name: 'client' } }, estimate: { idUser: 7 },
    fulfillmentMethod: 'COMPANY_DELIVERY', status: { name: 'Ready to pick up' }, deliveries: [delivery, other] };
  const date = '2027-02-03T12:30';
  for (const locale of ['en', 'es']) {
    const es = locale === 'es';
    for (const [schedule, message, translated] of [
      [true, 'This delivery has already been completed.', 'Esta entrega ya se completó.'],
      [false, 'This delivery has been canceled.', 'Esta entrega se canceló.'],
      [true, 'This delivery changed. Refresh the order and try again.', 'Esta entrega cambió. Actualiza la orden y vuelve a intentarlo.'],
    ]) {
      let refreshes = 0;
      const requests = [];
      const api = load('app/api/orders.api.ts', { './_base': { apiFetch: async (url, init) => {
        requests.push([url, init]); throw new base.ApiError(message, 409);
      } } });
      const h = harness('components/orders/order-delivery-panel.tsx', 'OrderDeliveryPanel',
        { order, locale, isPrivileged: true }, {
          '@/app/api/_base': base, '@/app/api/orders.api': api,
          'next/navigation': { useRouter: () => ({ refresh() { refreshes++; } }) },
        });
      h.input('delivery-date-16', date);
      if (schedule) h.input('delivery-date-15', date);
      h.click(schedule ? (es ? 'Programar' : 'Schedule') : (es ? 'Completar entrega' : 'Complete delivery'));
      await flush();
      assert.deepEqual(requests, [schedule
        ? ['/api/orders/deliveries/15/schedule', { method: 'PATCH', body: { scheduledFor: new Date(date).toISOString(), expectedUpdatedAt: delivery.updatedAt } }]
        : ['/api/orders/deliveries/15/complete', { method: 'POST' }]]);
      assert.deepEqual(h.errors, [es ? translated : message]);
      assert.equal(refreshes, 1);
      assert.equal(all(h.render(), n => n.props?.id === 'delivery-date-15').length, 0);
      const latest = { ...delivery, updatedAt: '2027-02-01T15:00:00.456Z' };
      if (message.includes('completed')) latest.completedAt = latest.updatedAt;
      if (message.includes('canceled')) latest.status = 'CANCELED';
      h.update({ order: { ...order, deliveries: [latest, other] } });
      if (message.includes('changed')) assert.equal(h.control('delivery-date-15').props.value, '');
      else assert.equal(all(h.render(), n => n.props?.id === 'delivery-date-15').length, 0);
      assert.equal(h.control('delivery-date-16').props.value, date);
      assert.equal(requests.length, 1);
    }
  }
});

// Exercise the actual order form and API wrappers with a controllable debounce.
async function extraChargeDraft(locale, preview, run) {
  const es = locale === 'es';
  const order = { id: 4, estimate: {}, status: { name: 'Delivered' }, extraCharges: [] };
  const requests = [], drafts = [];
  const api = load('app/api/orders.api.ts', { './_base': { apiFetch: async (url, options) => {
    requests.push([url, options.method, options.body]);
    if (url === '/api/orders/extra-charges/preview-subtotals') return preview(options.body.lines);
    assert.equal(url, '/api/orders/4/extra-charges');
    drafts.push(options.body);
    return { id: 31, sequence: 1, status: 'PENDING_CUSTOMER_APPROVAL', lines: [], total: '1.36' };
  } } });
  const timers = new Map();
  let id = 0;
  const originalSet = global.setTimeout, originalClear = global.clearTimeout, originalWindow = global.window;
  const h = harness('components/orders/order-extra-charges-panel.tsx', 'OrderExtraChargesPanel',
    { locale, order, isPrivileged: true, isOwner: false },
    { '@/app/api/_base': load('app/api/_base.ts'), '@/app/api/orders.api': api });
  const edit = (placeholder, value, index = 0) => {
    const field = all(h.render(), node => node.props?.placeholder === placeholder)[index];
    assert.ok(field, 'Missing ' + placeholder);
    field.props.onChange({ target: { value } });
    h.render();
  };
  const send = es ? 'Enviar para aprobación' : 'Send for approval';
  try {
    global.setTimeout = (callback, delay) => { timers.set(++id, { callback, delay }); return id; };
    global.clearTimeout = key => timers.delete(key);
    global.window = { setTimeout: global.setTimeout, clearTimeout: global.clearTimeout };
    h.click(es ? 'Agregar cargo adicional' : 'Add extra charge');
    await run({
      ...h, requests, drafts, edit,
      describe: (value, i) => edit(es ? 'Descripción' : 'Description', value, i),
      amounts: (qty, price, i) => { edit(es ? 'Cantidad' : 'Qty', qty, i); edit(es ? 'Precio unitario' : 'Unit price', price, i); },
      add: () => h.click(es ? 'Agregar concepto' : 'Add line'),
      send: () => h.click(send), disabled: () => h.button(send).props.disabled,
      async advance() {
        h.render();
        for (const [key, timer] of [...timers]) {
          assert.equal(timer.delay, 300);
          timers.delete(key);
          timer.callback();
        }
        await flush();
        h.render();
      },
    });
  } finally {
    h.unmount();
    global.setTimeout = originalSet; global.clearTimeout = originalClear;
    if (originalWindow === undefined) delete global.window; else global.window = originalWindow;
  }
}

for (const locale of ['en', 'es']) {
  const es = locale === 'es';
  test(`extra charge batches valid amounts and sends only the original inputs for approval (${locale})`, async () => {
    await extraChargeDraft(locale, () => ({ lines: [{ subtotal: '1.35' }, { subtotal: '0.01' }] }), async h => {
      h.amounts('1.12500', '1.200');
      h.add(); h.amounts('0.0001', '50.00', 1);
      assert.equal(h.requests.length, 0);
      await h.advance();
      assert.deepEqual(h.requests, [['/api/orders/extra-charges/preview-subtotals', 'POST', { lines: [
        { quantity: 1.125, unitPrice: 1.2 }, { quantity: 0.0001, unitPrice: 50 },
      ] }]]);
      assert.equal(h.disabled(), true, 'Descriptions are still required for approval');
      assert.match(text(h.render()), es ? /Subtotal antes de impuestos/ : /Subtotal before tax/);
      assert.match(text(h.render()), /\$1\.35/);
      assert.match(text(h.render()), /\$0\.01/);
      h.describe('  Labor  '); h.describe('Part', 1);
      h.find(node => node.type === 'Checkbox').props.onCheckedChange(true);
      h.edit(es ? 'Notas opcionales' : 'Optional notes', '  Extra work  ');
      await h.advance();
      assert.equal(h.requests.length, 1);
      assert.equal(h.disabled(), false);
      await h.send();
      assert.deepEqual(h.requests[1], ['/api/orders/4/extra-charges', 'POST', { lines: [
        { description: 'Labor', quantity: 1.125, unitPrice: 1.2, taxable: true },
        { description: 'Part', quantity: 0.0001, unitPrice: 50, taxable: false },
      ], notes: 'Extra work' }]);
      assert.equal(h.successes.length, 1);
      assert.deepEqual(h.errors, []);
    });
  });

  test(`extra charge blocks excess precision and storage limits before preview or approval (${locale})`, async () => {
    await extraChargeDraft(locale, () => ({ lines: [{ subtotal: '5.00' }] }), async h => {
      h.describe('Work');
      for (const [qty, price] of [['3', '1.005'], ['1.00005', '1000'], ['0', '5'], ['1', '0'],
        ['0.00001', '1'], ['1', '0.009'], ['1', '1.00000000000000001'],
        ['1.00000000000000001', '1'], ['100000000', '1'], ['1', '10000000000']]) {
        h.amounts(qty, price);
        await h.advance();
        assert.equal(h.disabled(), true, `Invalid ${qty} × ${price}`);
        assert.match(text(h.render()), es ? /hasta [24] decimales/ : /up to [24] decimal places/);
        await h.send();
      }
      assert.deepEqual(h.requests, []);
      h.add(); h.describe('Part', 1); h.amounts('1', '5', 1);
      await h.advance();
      assert.deepEqual(h.requests, [['/api/orders/extra-charges/preview-subtotals', 'POST',
        { lines: [{ quantity: 1, unitPrice: 5 }] }]]);
      assert.match(text(h.render()), /\$5\.00/);
      assert.equal(h.disabled(), true);
    });
  });

  test(`extra charge respects zero and overflow results for individual lines, even in a positive group (${locale})`, async () => {
    await extraChargeDraft(locale, lines => ({ lines: [{ subtotal: '12.00' },
      lines[1].quantity === 0.0001 ? { error: 'ZERO_SUBTOTAL' } : { error: 'AMOUNT_TOO_LARGE' }] }), async h => {
      h.describe('Work'); h.amounts('2', '6');
      h.add(); h.describe('Part', 1); h.amounts('0.0001', '0.01', 1);
      await h.advance();
      assert.match(text(h.render()), /\$12\.00/);
      assert.match(text(h.render()), es ? /al menos \$0\.01/ : /at least \$0\.01/);
      assert.equal(h.disabled(), true);
      await h.send();
      h.amounts('99999999.9999', '9999999999.99', 1);
      await h.advance();
      assert.match(text(h.render()), es ? /supera el máximo/ : /exceeds the/);
      assert.equal(h.disabled(), true);
      await h.send();
      assert.equal(h.requests.length, 2);
      assert.deepEqual(h.requests[1][2].lines[1], { quantity: 99999999.9999, unitPrice: 9999999999.99 });
      assert.deepEqual(h.drafts, []);
    });
  });

  test(`extra charge ignores obsolete previews and allows server validation when disconnected (${locale})`, async () => {
    const first = deferred();
    await extraChargeDraft(locale, ([line]) => {
      if (line.unitPrice === 1) return first.promise;
      if (line.unitPrice === 2) return { lines: [{ subtotal: '2.00' }] };
      throw new Error('Preview unavailable');
    }, async h => {
      h.describe('Part'); h.amounts('1', '1');
      await h.advance();
      assert.doesNotMatch(text(h.render()), /\$1\.00/);
      assert.equal(h.disabled(), true);
      assert.match(text(h.render()), es ? /Calculando subtotales/ : /Calculating subtotals/);
      h.amounts('1', '2'); await h.advance();
      first.resolve({ lines: [{ error: 'ZERO_SUBTOTAL' }] }); await flush();
      assert.match(text(h.render()), /\$2\.00/);
      assert.equal(h.disabled(), false);
      h.amounts('1', '3'); await h.advance();
      assert.doesNotMatch(text(h.render()), /\$2\.00/);
      assert.match(text(h.render()), es ? /Vista previa no disponible/ : /Preview unavailable/);
      assert.equal(h.disabled(), false);
      await h.send();
      assert.equal(h.requests.length, 4);
      assert.equal(h.drafts.length, 1);
      assert.equal(h.drafts[0].lines[0].unitPrice, 3);
    });
  });
}

test('an order owner without staff privileges cannot open extra charge creation or start a preview', () => {
  const order = { id: 4, estimate: {}, status: { name: 'Delivered' }, extraCharges: [] };
  const h = harness('components/orders/order-extra-charges-panel.tsx', 'OrderExtraChargesPanel',
    { order, isPrivileged: false, isOwner: true });
  assert.equal(h.render(), null);
  h.update({ isPrivileged: true, order: { ...order, status: { name: 'Ready to pick up' } } });
  assert.equal(h.render(), null);
  h.unmount();
});

function extraChargePanel(locale, reply) {
  const charge = { id: 31, sequence: 1, status: 'PENDING_CUSTOMER_APPROVAL', total: '80.00', lines: [] };
  const order = { id: 4, estimate: {}, status: { name: 'Delivered' }, dealerModeSnapshot: 'EXTERNAL',
    extraCharges: [charge, { ...charge, id: 32, sequence: 2 }] };
  const base = load('app/api/_base.ts');
  const requests = [], refreshes = [];
  const api = load('app/api/orders.api.ts', { './_base': { apiFetch: async (url, options) => {
    requests.push([url, options]);
    return reply(base, charge, options.body);
  } } });
  const h = harness('components/orders/order-extra-charges-panel.tsx', 'OrderExtraChargesPanel',
    { locale, order, isOwner: true }, {
      '@/app/api/_base': base, '@/app/api/orders.api': api,
      'next/navigation': { useRouter: () => ({ refresh: () => refreshes.push(order.id) }) },
    });
  const update = status => h.update({ order: { ...order, extraCharges: [{ ...charge, status }, order.extraCharges[1]] } });
  return { ...h, requests, refreshes, updateFirst: update, inputs: () => all(h.render(), node => node.type === 'Textarea') };
}

test('conflicts hide only the outdated response and refresh without replaying its decision or charging', async () => {
  for (const locale of ['en', 'es']) {
    const es = locale === 'es';
    for (const [decision, status, code] of [
      ['APPROVE', 'REJECTED', 409], ['REJECT', 'PAYMENT_DUE', 409], ['APPROVE', 'PAID', 409], ['REJECT', 'CANCELED', 400],
    ]) {
      const h = extraChargePanel(locale, base => {
        throw new base.ApiError(code === 400 ? 'This extra charge is not awaiting customer approval.' : 'Conflict', code);
      });
      h.inputs()[0].props.onChange({ target: { value: '  First comment  ' } });
      h.inputs()[1].props.onChange({ target: { value: 'Keep this draft' } });
      await h.click(decision === 'APPROVE' ? (es ? 'Aprobar' : 'Approve') : (es ? 'Rechazar' : 'Reject'));
      assert.deepEqual(h.errors, [code === 409
        ? (es ? 'Este cargo adicional ya tiene una respuesta.' : 'This extra charge has already been answered.')
        : (es ? 'Este cargo adicional ya no está pendiente de aprobación.' : 'This extra charge is no longer awaiting approval.')]);
      assert.deepEqual(h.successes, []);
      assert.deepEqual(h.refreshes, [4]);
      h.updateFirst('PENDING_CUSTOMER_APPROVAL');
      assert.deepEqual(h.inputs().map(input => input.props.value), ['Keep this draft']);
      assert.equal(all(h.render(), n => n.type === 'OrderPaymentSection').length, 0);
      h.click(es ? 'Actualizar orden' : 'Refresh order');
      assert.deepEqual(h.refreshes, [4, 4]);
      h.updateFirst(status);
      assert.deepEqual(h.inputs().map(input => input.props.value), ['Keep this draft']);
      assert.equal(all(h.render(), n => n.type === 'OrderPaymentSection').length, Number(status === 'PAYMENT_DUE'));
      assert.doesNotMatch(text(h.render()), /Refresh required|Actualización pendiente/);
      assert.deepEqual(h.requests, [['/api/orders/extra-charges/31/respond', {
        method: 'POST', body: { decision, comment: 'First comment' },
      }]]);
    }
  }
});

test('extra charges keep permissions, block rapid duplicate responses and allow retry on ordinary errors', async () => {
  const pending = deferred();
  let retry = false;
  const h = extraChargePanel('en', async (base, charge) => {
    if (!retry) throw new base.ApiError('Invalid comment', 400);
    await pending.promise;
    return { ...charge, status: 'PAYMENT_DUE' };
  });
  h.update({ isOwner: false, isPrivileged: true });
  assert.equal(h.inputs().length, 0);
  h.update({ isOwner: true, isPrivileged: false });
  await h.click('Reject');
  assert.deepEqual(h.errors, ['Invalid comment']);
  retry = true;
  const reject = h.button('Reject').props.onClick;
  const saving = h.click('Approve');
  assert.equal(h.button('Reject').props.disabled, true);
  await reject();
  pending.resolve();
  await saving;
  assert.deepEqual(h.requests.map(([, init]) => init.body.decision), ['REJECT', 'APPROVE']);
  assert.deepEqual(h.refreshes, []);
  assert.deepEqual(h.successes, ['Extra charge approved.']);
  assert.equal(all(h.render(), n => n.type === 'OrderPaymentSection').length, 1);
});

test('a legacy order refresh replaces pickup instructions with its live delivery and back', () => {
  const h = fulfillmentPanel({ method: 'CUSTOMER_PICKUP', status: 'Ready to pick up' });
  assert.match(text(h.render()), /This order is ready for pickup/);
  const order = { id: 41, idEst: 19, status: { name: 'Ready to pick up' }, user: { role: { name: 'client' } },
    estimate: { idUser: 7 }, fulfillmentMethod: 'COMPANY_DELIVERY' };
  const delivery = { id: 81, sequence: 1, type: 'STANDARD', total: '190.00', status: 'SCHEDULED',
    scheduledFor: '2026-12-18T15:00:00Z', payment: { status: 'PAID' } };
  h.update({ order: { ...order, deliveries: [delivery] } });
  assert.match(text(h.render()), /Scheduled for/);
  assert.doesNotMatch(text(h.render()), /This order is ready for pickup|Pickup is free/);
  h.update({ order: { ...order, fulfillmentMethod: 'CUSTOMER_PICKUP', deliveries: [{ ...delivery, status: 'CANCELED' }] } });
  assert.match(text(h.render()), /This order is ready for pickup/);
  assert.doesNotMatch(text(h.render()), /Scheduled for/);
  assert.deepEqual(h.calls, []);
});

test('pickup and installation remain choices on the estimate until the order becomes eligible', () => {
  const selection = { choice: 'PICKUP', revision: 'fixture-revision', acceptedAt: '2026-09-01T00:00:00Z' };
  const early = fulfillmentPanel({ selection, status: 'In production' });
  assert.match(text(early.render()), /Warehouse pickup selected on the estimate/);
  assert.ok(!early.labels().includes('Confirm warehouse pickup'));
  assert.ok(fulfillmentPanel({ selection }).labels().includes('Confirm warehouse pickup'));
  const installation = fulfillmentPanel({ selection: { ...selection, choice: 'INSTALLATION' }, status: 'In production', locale: 'es' });
  assert.match(text(installation.render()), /Instalación seleccionada en el estimado/);
  assert.deepEqual(installation.calls, []);
});

(async () => {
  for (const { name, run } of tests) { await run(); console.log(`PASS ${name}`); }
  console.log(`${tests.length} address operations tests passed.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
