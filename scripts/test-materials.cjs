/* Offline material-flow regression checks. No API, database or payment writes. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const root = path.resolve(__dirname, '../src');
const calls = [];
const tests = [];
const test = (name, run) => tests.push({ name, run });
const pass = ({ children }) => React.createElement('div', null, children);
const input = props => React.createElement('input', { ...props, readOnly: true });
const button = ({ children, asChild, ...props }) => asChild ? children : React.createElement('button', props, children);
const customerAccount = { id: 8, username: 'customer', firstName: 'Test', lastName: 'Customer', email: 'customer@example.test', phone: '+13055550111', role: { id: 3, name: 'client' } };
const authenticated = () => ({ user: customerAccount, isAuthenticated: true, isLoading: false, error: null, revalidate: async () => customerAccount });

function loader({ hooks, api = {}, auth = authenticated(), locale = 'en' } = {}) {
  const cache = new Map();
  function load(file) {
    const filename = path.resolve(root, file);
    if (cache.has(filename)) return cache.get(filename);
    const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { fileName: filename, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    const module = { exports: {} };
    const customRequire = id => {
      if (id === './use-material-quote' && !api.materialQuote)
        return { ...load('app/warehouse/materials/use-material-quote.ts'), ...require('./material-quote-fixture.cjs') };
      if (id === 'react') return hooks ? { ...React, ...hooks } : React;
      if (id === 'react/jsx-runtime') return require(id);
      if (id === 'next/link') return { __esModule: true, default: ({ children, href }) => React.createElement('a', { href }, children) };
      if (id === 'next/navigation') return { useRouter: () => ({ push: url => calls.push({ push: url }), refresh() {} }) };
      if (id === '@/contexts/AuthContext') return { useAuth: () => auth };
      if (id === '@/contexts/PortalLanguageContext') return { usePortalLanguage: () => ({ locale }) };
      if (id === '@/components/material-product-image') return { MaterialProductImage: ({ name, imageUrl }) => React.createElement('img', { alt: name, src: imageUrl || '/test-placeholder' }) };
      if (id === 'lucide-react') return new Proxy({}, { get: () => () => null });
      if (id === 'jsbarcode') return require(id);
      if (id === './_base' || id === '@/app/api/_base') return { apiFetch: async (...args) => { calls.push(args); return {}; }, isApiError: error => typeof error?.status === 'number' };
      if (id === '@/app/api/materials.api' && Object.keys(api).length) return new Proxy(api, { get: (target, key) => target[key] || (async body => { calls.push({ key, body }); return {}; }) });
      if (id.startsWith('@/components/ui/')) return new Proxy({}, { get: (_, name) => name === 'Button' ? button : name === 'Input' ? input : pass });
      const base = id.startsWith('@/') ? path.resolve(root, id.slice(2)) : id.startsWith('.') ? path.resolve(path.dirname(filename), id) : null;
      if (!base) return require(id);
      const resolved = ['.ts', '.tsx'].map(ext => base + ext).find(file => fs.existsSync(file));
      if (!resolved) throw new Error(`Unresolved: ${id}`);
      return load(path.relative(root, resolved));
    };
    if (filename.endsWith('use-material-quote.ts') || filename.endsWith('use-withdrawal-preview.ts')) {
      new Function('require', 'module', 'exports', 'setTimeout', 'clearTimeout', compiled)(customRequire, module, module.exports, fn => setImmediate(fn), clearImmediate);
    } else new Function('require', 'module', 'exports', compiled)(customRequire, module, module.exports);
    cache.set(filename, module.exports); return module.exports;
  }
  return load;
}

function controlled(file, name, props, api, auth, options = {}) {
  const states = [], refs = [], effects = []; let stateIndex = 0, refIndex = 0, effectIndex = 0;
  const hooks = {
    useState(initial) { const index = stateIndex++; if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial; return [states[index], value => { states[index] = typeof value === 'function' ? value(states[index]) : value; }]; },
    useRef(initial) { const index = refIndex++; if (!(index in refs)) refs[index] = { current: initial }; return refs[index]; },
    useEffect(callback, dependencies) {
      if (!options.effects) return;
      const index = effectIndex++, previous = effects[index];
      if (!previous || !dependencies || dependencies.some((value, i) => value !== previous.dependencies?.[i])) {
        effects[index] = { dependencies, callback, cleanup: previous?.cleanup, pending: true };
      }
    },
  };
  const load = loader({ hooks, api, auth, locale: options.locale });
  const component = load(file)[name];
  const render = () => {
    stateIndex = 0; refIndex = 0; effectIndex = 0;
    const tree = component(props);
    for (const effect of effects) if (effect.pending) { effect.cleanup?.(); effect.cleanup = effect.callback(); effect.pending = false; }
    return tree;
  };
  return { render, states, refs, load, setProps: value => { props = value; }, dispose: () => { for (const effect of effects) effect.cleanup?.(); }, replayEffects: () => { for (const effect of effects) { effect.cleanup?.(); effect.cleanup = effect.callback(); } } };
}
function nodes(element, predicate, matches = []) {
  if (!element || typeof element !== 'object') return matches;
  if (Array.isArray(element)) { element.forEach(child => nodes(child, predicate, matches)); return matches; }
  if (predicate(element)) matches.push(element);
  nodes(element.props?.children, predicate, matches); return matches;
}
const text = element => typeof element === 'string' || typeof element === 'number' ? String(element) : Array.isArray(element) ? element.map(text).join('') : element?.props ? text(element.props.children) : '';
const field = (tree, label) => nodes(tree, e => e.props?.label === label)[0]?.props.children;
const submit = tree => nodes(tree, e => e.type === 'form')[0].props.onSubmit({ preventDefault() {} });
const tick = () => new Promise(resolve => setImmediate(resolve));
const unit = { id: 1, name: 'Tube', isActive: true }, boxUnit = { id: 2, name: 'Box', isActive: true };
const base = { id: 1, productId: 1, unitId: 1, unit, name: 'Tube', multiplier: 1, barcode: null, isBase: true, isPurchase: false, isSaleEnabled: true, isActive: true, salePrice: 6, version: 0 };
const box = { ...base, id: 2, unitId: 2, unit: boxUnit, name: 'Box of 20', multiplier: 20, barcode: 'MAT-BOX20', isBase: false, isPurchase: true, salePrice: 100 };
const store = { id: 1, name: 'Main store', isActive: true, version: 0, onHand: 0, units: 0 };
const product = { id: 1, code: 'MAT-000001', name: 'White caulking', description: '10 oz', baseUnitId: 1, baseUnit: unit, isActive: true, isSaleEnabled: true, version: 2, presentations: [base, box], inventoryByStore: [{ store, totalBaseQuantity: 60, reservedBaseQuantity: 0, availableBaseQuantity: 60, presentations: [{ id: 1, quantity: 0, reservedQuantity: 0, availableQuantity: 60 }, { id: 2, quantity: 3, reservedQuantity: 0, availableQuantity: 3 }] }] };
const sale = { canPayByCard: true, canCancel: true, canRecordPayment: true, canCancelSale: true, canDeliver: false, id: 1, code: 'MS-000001', customerName: 'Test Customer', status: 'CONFIRMED', storeId: 1, store, subtotal: '24.00', taxRate: '7', taxAmount: '1.68', discountAmount: '0.00', total: '25.68', balance: '25.68', paidAmount: '0.00', paymentStatus: 'UNPAID', createdAt: '2026-01-01T12:00:00Z', publicUrl: '/public/material-sales/test-token', lines: [{ id: 1, productId: 1, presentationId: 1, productName: 'White caulking', productCode: 'MAT-000001', presentationName: 'Tube', multiplier: 1, quantity: 4, unitPrice: '6.00', lineTotal: '24.00', storeId: 1 }], payments: [], expiresAt: null, note: 'PRIVATE STAFF NOTE' };

test('material lookup accepts camera, manual input and keyboard readers without submitting an enclosing form', async () => {
  const codes = []; let release;
  const props = { embedded: true, onScan: async code => { codes.push(code); await new Promise(resolve => release = resolve); } };
  const h = controlled('app/warehouse/materials/materials-shared.tsx', 'MaterialScan', props);
  let tree = h.render();
  assert.equal(nodes(tree, e => e.type === 'form').length, 0);
  const camera = nodes(tree, e => e.type?.name === 'MaterialBarcodeCamera')[0];
  camera.props.onDetected('0035777434642');
  camera.props.onDetected('0035777434642');
  assert.deepEqual(codes, ['0035777434642']);
  assert.equal(nodes(h.render(), e => e.type?.name === 'MaterialBarcodeCamera')[0].props.disabled, true);
  release(); await tick();
  tree = h.render(); let prevented = 0, stopped = 0;
  nodes(tree, e => e.props?.['aria-label'] === 'Scan or enter a material barcode')[0].props.onKeyDown({ key: 'Enter', currentTarget: { value: '10035777434649' }, preventDefault() { prevented++; }, stopPropagation() { stopped++; } });
  assert.equal(prevented, 1); assert.equal(stopped, 1);
  assert.deepEqual(codes, ['0035777434642', '10035777434649']);
  release(); await tick();
  tree = h.render(); nodes(tree, e => e.props?.['aria-label'] === 'Scan or enter a material barcode')[0].props.onChange({ target: { value: '  MANUAL-1  ' } });
  tree = h.render(); const find = nodes(tree, e => text(e) === 'Find material' && e.props?.onClick)[0];
  assert.equal(find.props.type, 'button'); find.props.onClick();
  assert.equal(codes.at(-1), 'MANUAL-1'); release(); await tick();
});

test('lookup errors preserve captured code and disabled scanners never dispatch', async () => {
  let calls = 0;
  const props = { onScan: async () => { calls++; throw new Error('Unknown material'); } };
  const h = controlled('app/warehouse/materials/materials-shared.tsx', 'MaterialScan', props);
  nodes(h.render(), e => e.type?.name === 'MaterialBarcodeCamera')[0].props.onDetected('0000123');
  await tick(); let tree = h.render();
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Scan or enter a material barcode')[0].props.value, '0000123');
  assert.equal(nodes(tree, e => e.type?.name === 'MaterialNotice')[0].props.error, 'Unknown material');
  h.setProps({ ...props, disabled: true }); tree = h.render();
  nodes(tree, e => e.type?.name === 'MaterialBarcodeCamera')[0].props.onDetected('OTHER');
  nodes(tree, e => e.props?.['aria-label'] === 'Scan or enter a material barcode')[0].props.onKeyDown({ key: 'Enter', currentTarget: { value: 'OTHER' }, preventDefault() {}, stopPropagation() {} });
  assert.equal(calls, 1);
});

test('barcode capture fields preserve zeroes, block reader Enter and respect disabled state', () => {
  const values = [];
  const h = controlled('app/warehouse/materials/material-barcode-input.tsx', 'MaterialBarcodeInput', { value: '', label: 'Package barcode', onChange: value => values.push(value) });
  let tree = h.render(); let prevented = 0, stopped = 0;
  nodes(tree, e => e.type?.name === 'MaterialBarcodeCamera')[0].props.onDetected('0035777434642');
  nodes(tree, e => e.props?.['aria-label'] === 'Package barcode')[0].props.onKeyDown({ key: 'Enter', preventDefault() { prevented++; }, stopPropagation() { stopped++; } });
  assert.deepEqual(values, ['0035777434642']); assert.equal(prevented, 1); assert.equal(stopped, 1);
  h.setProps({ value: '', label: 'Package barcode', disabled: true, onChange: value => values.push(value) }); tree = h.render();
  nodes(tree, e => e.type?.name === 'MaterialBarcodeCamera')[0].props.onDetected('OTHER');
  assert.equal(values.length, 1);
});

test('new material cameras fill the intended barcode fields without creating stock or a product', async () => {
  let saved; const writes = [];
  const h = controlled('app/warehouse/materials/materials-client.tsx', 'MaterialsClient', { initial: { items: [], total: 0, page: 1, pageSize: 50 }, initialUnits: [unit, boxUnit], admin: true }, { createMaterialProduct: async body => { writes.push(body); saved = body; return product; } });
  nodes(h.render(), e => text(e) === 'New product' && e.props?.onClick)[0].props.onClick();
  let tree = h.render();
  field(tree, 'Base-unit barcode (optional)').props.onChange('035777434642');
  tree = h.render(); field(tree, 'Purchase-package barcode (optional)').props.onChange('10035777434649');
  tree = h.render();
  assert.equal(field(tree, 'Base-unit barcode (optional)').props.value, '035777434642');
  assert.equal(field(tree, 'Purchase-package barcode (optional)').props.value, '10035777434649');
  assert.equal(writes.length, 0);
  for (const [label, value] of [['Product name', 'Caulking'], ['Base unit', '1'], ['Purchase unit', '2']]) { field(tree, label).props.onChange({ target: { value } }); tree = h.render(); }
  nodes(tree, e => e.props?.label?.startsWith('How many'))[0].props.children.props.onChange({ target: { value: '12' } }); tree = h.render();
  nodes(tree, e => e.type === 'form' && text(e).includes('Create product with zero stock'))[0].props.onSubmit({ preventDefault() {} }); await tick();
  assert.equal(saved.baseBarcode, '035777434642'); assert.equal(saved.purchaseBarcode, '10035777434649');
  assert.equal('quantity' in saved, false); assert.equal(writes.length, 1);
});

test('a delayed barcode search cannot navigate away from a new product or an unmounted list', async () => {
  for (const interrupt of ['create', 'unmount']) {
    let finish;
    const h = controlled('app/warehouse/materials/materials-client.tsx', 'MaterialsClient', { initial: { items: [], total: 0, page: 1, pageSize: 50 }, initialUnits: [unit, boxUnit], admin: true }, { materialBarcode: () => new Promise(resolve => finish = resolve) }, undefined, { effects: true });
    const tree = h.render(); const before = calls.length;
    const pending = nodes(tree, e => e.type?.name === 'MaterialScan')[0].props.onScan('035777434642');
    if (interrupt === 'create') nodes(tree, e => text(e) === 'New product' && e.props?.onClick)[0].props.onClick();
    else h.dispose();
    finish({ product, presentation: base }); await pending;
    assert.equal(calls.length, before);
  }
});

test('presentation camera field only updates the editor until Save presentation', async () => {
  let saved;
  const h = controlled('app/warehouse/materials/material-presentations.tsx', 'MaterialPresentations', { product, units: [unit, boxUnit], admin: true, onSaved: async () => {} }, { updateMaterialPresentation: async (id, body) => { saved = { id, ...body }; } });
  nodes(h.render(), e => text(e) === 'Edit' && e.props?.onClick)[0].props.onClick();
  let tree = h.render(); field(tree, 'Barcode (optional)').props.onChange('0035777434642');
  tree = h.render(); assert.equal(saved, undefined); assert.equal(field(tree, 'Barcode (optional)').props.value, '0035777434642');
  submit(tree); await tick(); assert.equal(saved.barcode, '0035777434642'); assert.equal(saved.id, base.id);
});

test('creating a Box unit works on LAN HTTP without crypto.randomUUID', async () => {
  assert.equal(typeof globalThis.crypto.randomUUID, 'undefined');
  let saved;
  const h = controlled('app/warehouse/materials/materials-client.tsx', 'MaterialsClient', { initial: { items: [], total: 0, page: 1, pageSize: 50 }, initialUnits: [], admin: true }, {
    createMaterialUnit: async body => { saved = body; return boxUnit; },
    materialUnits: async () => [boxUnit],
  });
  let tree = h.render();
  nodes(tree, e => text(e) === 'Units of measure' && e.props?.onClick)[0].props.onClick();
  tree = h.render(); field(tree, 'Unit name').props.onChange({ target: { value: 'Box' } });
  tree = h.render();
  nodes(tree, e => e.type === 'form' && field(e, 'Unit name'))[0].props.onSubmit({ preventDefault() {} });
  await tick();
  assert.equal(saved.name, 'Box');
  assert.match(saved.requestKey, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(field(h.render(), 'Unit name').props.value, '');
});

test('creating a barcode-free product preserves explicit package contents and zero-stock intent', async () => {
  let saved;
  const h = controlled('app/warehouse/materials/materials-client.tsx', 'MaterialsClient', { initial: { items: [], total: 0, page: 1, pageSize: 50 }, initialUnits: [unit, boxUnit], admin: true }, { createMaterialProduct: async body => { saved = body; return product; } });
  let tree = h.render(); nodes(tree, e => text(e) === 'New product' && e.props?.onClick)[0].props.onClick();
  tree = h.render();
  for (const [label, value] of [['Product name', 'White caulking'], ['Base unit', '1'], ['Purchase unit', '2'], ['Base units in each purchase package', '20']]) {
    // Re-render after each field: the content label reflects selected units.
    const node = field(tree, label) || nodes(tree, e => e.props?.label?.startsWith('How many'))[0]?.props.children;
    node.props.onChange({ target: { value } }); tree = h.render();
  }
  const productForm = nodes(tree, e => e.type === 'form' && text(e).includes('Create product with zero stock'))[0];
  productForm.props.onSubmit({ preventDefault() {} }); await tick();
  assert.equal(saved.purchaseMultiplier, 20); assert.equal(saved.baseBarcode, undefined); assert.equal(saved.purchaseBarcode, undefined);
  assert.equal(saved.baseUnitId, 1); assert.equal(saved.purchaseUnitId, 2); assert.equal('quantity' in saved, false); assert.equal('cost' in saved, false);
});

test('purchase hints display only the last server preview without saving inventory', async () => {
  const pending = [];
  const h = controlled('app/warehouse/materials/material-stock-actions.tsx', 'MaterialStockActions',
    { product, stores: [store], action: 'receive', onSaved: async () => {} },
    { previewMaterialReceipt: body => new Promise(resolve => pending.push({ body, resolve })) }, authenticated(), { effects: true });
  const change = (label, value) => field(h.render(), label).props.onChange({ target: { value } });
  const hint = () => nodes(h.render(), e => e.props?.label === 'Cost per received package')[0].props.hint;
  change('Quantity in this presentation', '3');
  change('Cost per received package', '8.15');
  assert.equal(hint(), undefined); await tick();
  change('Quantity in this presentation', '2');
  assert.equal(hint(), undefined); await tick();
  assert.deepEqual(pending.map(p => p.body), [{ quantity: 3, costPerPackage: 8.15 }, { quantity: 2, costPerPackage: 8.15 }]);
  pending[1].resolve({ totalCost: '16.30' }); await tick();
  assert.equal(hint(), 'Purchase total: $16.30');
  pending[0].resolve({ totalCost: '24.45' }); await tick();
  assert.equal(hint(), 'Purchase total: $16.30');
  change('Cost per received package', '');
  assert.equal(hint(), undefined);
  h.dispose();
});

test('receipts send package quantity and cost, never redefine package contents', async () => {
  let saved;
  const h = controlled('app/warehouse/materials/material-stock-actions.tsx', 'MaterialStockActions', { product, stores: [store], action: 'receive', onSaved: async () => {} }, { receiveMaterial: async body => { saved = body; } });
  let tree = h.render();
  for (const [label, value] of [['Store', '1'], ['Presentation', '2'], ['Quantity in this presentation', '3'], ['Cost per received package', '80']]) { field(tree, label).props.onChange({ target: { value } }); tree = h.render(); }
  assert.match(text(tree), /Each box contains/); assert.match(text(tree), /20 tube/);
  submit(tree); await tick(); assert.equal(saved.quantity, 3); assert.equal(saved.costPerPackage, 80); assert.equal('multiplier' in saved, false); assert.equal('purchaseMultiplier' in saved, false);
});

const openingResponse = (quantity, valid = true) => ({
  storeId: 1, valid,
  limits: [{ productId: 1, presentationId: 1, quantity, maximum: 20, baseUnits: quantity, onHand: 0, availableQuantity: 20, availableBaseQuantity: 20 }],
  opened: valid ? [{ productId: 1, presentationId: 2, quantity: 1 }] : [],
});
test('internal use offers automatic opening when loose stock is zero', async () => {
  let saved;
  const h = controlled('app/warehouse/materials/material-stock-actions.tsx', 'MaterialStockActions', { product, stores: [store], action: 'internal', onSaved: async () => {} }, {
    previewMaterialWithdrawal: async (storeId, lines) => {
      assert.equal(storeId, 1);
      assert.deepEqual(lines, [{ productId: 1, presentationId: 1, quantity: 4 }]);
      return openingResponse(4);
    },
    useMaterialInternally: async body => { saved = body; },
  }, authenticated(), { effects: true });
  let tree = h.render();
  for (const [label, value] of [['Store', '1'], ['Presentation', '1'], ['Quantity in this presentation', '4'], ['Received by', 'Worker'], ['Reason / job', 'Installation']]) { field(tree, label).props.onChange({ target: { value } }); tree = h.render(); }
  assert.doesNotMatch(text(tree), /Expected opening/);
  await tick(); tree = h.render();
  assert.match(text(tree), /will open unreserved packages as needed/);
  assert.match(text(tree), /Expected opening: 1 × Box of 20/);
  submit(tree); await tick(); assert.equal(saved.quantity, 4); assert.equal(saved.presentationId, 1); assert.equal(saved.note, 'Installation');
});

test('transfer shows only a feasible server opening and ignores stale or reserved packages', async () => {
  const reservedProduct = structuredClone(product);
  reservedProduct.inventoryByStore[0].availableBaseQuantity = 20;
  reservedProduct.inventoryByStore[0].presentations[1].reservedQuantity = 2;
  const pending = [];
  const h = controlled('app/warehouse/materials/material-stock-actions.tsx', 'MaterialStockActions',
    { product: reservedProduct, stores: [store], action: 'transfer', onSaved: async () => {} },
    { previewMaterialWithdrawal: (storeId, lines) => new Promise(resolve => pending.push({ storeId, lines, resolve })) },
    authenticated(), { effects: true });
  const edit = (label, value) => { field(h.render(), label).props.onChange({ target: { value } }); h.render(); };
  edit('From store', '1'); edit('Presentation', '1'); edit('Quantity in this presentation', '4'); await tick();
  edit('Quantity in this presentation', '21'); await tick();
  assert.equal(pending.length, 2);
  pending[1].resolve(openingResponse(21, false)); await tick();
  pending[0].resolve(openingResponse(4)); await tick();
  assert.doesNotMatch(text(h.render()), /Expected opening|will open unreserved/);
  edit('Quantity in this presentation', '3'); await tick();
  pending[2].resolve(openingResponse(3)); await tick();
  assert.match(text(h.render()), /Expected opening: 1 × Box of 20/);
  edit('Presentation', '2'); await tick();
  assert.doesNotMatch(text(h.render()), /Expected opening|will open unreserved/);
  assert.equal(pending.length, 3);
  h.dispose();
});

test('request lock prevents duplicate clicks and retains idempotency key after an unknown outcome', async () => {
  const h = controlled('app/warehouse/materials/materials-shared.tsx', 'useMaterialAction', undefined, {});
  let api = h.render(), keys = [], release;
  const pending = api.run({ quantity: 3 }, async key => { keys.push(key); await new Promise(resolve => release = resolve); throw new Error('Connection lost'); });
  await api.run({ quantity: 3 }, async key => keys.push(key)); assert.equal(keys.length, 1);
  release(); await pending;
  api = h.render(); await api.read(async () => {});
  api = h.render(); await api.run({ quantity: 9 }, async () => {});
  api = h.render(); await api.run({ quantity: 3 }, async key => keys.push(key)); assert.equal(keys[0], keys[1]);
  api = h.render(); await api.run({ quantity: 4 }, async key => keys.push(key)); assert.notEqual(keys[1], keys[2]);
});

const catalogFixture = () => ({ taxRate: '7', currency: 'usd', total: 1, page: 1, pageSize: 24, categories: [{ id: 1, name: 'Caulking', isActive: true }], brands: ['Sherwin-Williams'], products: [{ id: 1, code: product.code, name: product.name, description: null, brand: 'Sherwin-Williams', imageUrl: '/test-image.webp', category: { id: 1, name: 'Caulking', isActive: true }, baseUnit: unit, presentations: [{ ...base, salePrice: '6.00', availableQuantity: 60 }] }] });
function fillCustomerOrder(h) {
  let tree = h.render(); nodes(tree, e => text(e) === 'Add to cart' && e.props?.onClick)[0].props.onClick(); tree = h.render();
  return tree;
}

test('a changed cart accepts only its latest quote, including the comparison at the edited quantity', async () => {
  const requests = [], saved = [];
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    materialQuote: body => new Promise(resolve => requests.push({ body, resolve })),
    createCustomerMaterialOrder: async body => { saved.push(body); throw new Error('Response lost'); },
  }, authenticated(), { effects: true });
  const change = value => nodes(h.render(), e => e.props?.['aria-label'] === 'Quantity for White caulking Tube')[0].props.onChange({ target: { value } });
  const quote = (quantity, subtotalCents, taxAmountCents, totalCents, previousTotal) => ({
    taxRate: '8', subtotalCents, taxAmountCents, totalCents, previousTotal,
    lines: [{ presentationId: 1, quantity, unitPriceCents: 700, lineTotalCents: subtotalCents }],
  });
  submit(fillCustomerOrder(h)); await tick();
  assert.equal(saved.length, 0);
  assert.deepEqual(requests[0].body, { shownTaxRate: '7', lines: [{ presentationId: 1, quantity: 1, shownUnitPrice: 6 }] });
  change('2'); submit(h.render()); await tick();
  requests[1].resolve(quote(2, 1400, 112, 1512, '12.84')); await tick();
  const review = () => {
    const el = nodes(h.render(), e => e.type?.name === 'MaterialPriceReview')[0];
    return text(el.type(el.props));
  };
  assert.match(review(), /\$12\.84.*\$15\.12/);
  requests[0].resolve(quote(1, 700, 56, 756, '6.42')); await tick();
  assert.match(review(), /\$12\.84.*\$15\.12/);
  const previousForm = h.render();
  change('3'); submit(h.render()); submit(previousForm); await tick();
  assert.equal(saved.length, 0);
  assert.doesNotMatch(text(h.render()), /\$15\.12/);
  assert.deepEqual(requests[2].body, { shownTaxRate: '8', previousTaxRate: '7',
    lines: [{ presentationId: 1, quantity: 3, shownUnitPrice: 7, previousUnitPrice: 6 }] });
  requests[2].resolve(quote(3, 2100, 168, 2268, '19.26')); await tick();
  assert.match(review(), /\$19\.26.*\$22\.68/);
  assert.match(text(h.render()), /Accept and continue to payment/);
  submit(h.render()); await tick();
  assert.equal(saved[0].expectedTotalCents, 2268);
  assert.equal(saved[0].expectedTaxRate, '8');
  assert.deepEqual(saved[0].lines, [{ presentationId: 1, quantity: 3, expectedUnitPriceCents: 700 }]);
  nodes(h.render(), e => e.props?.onClick && text(e) === 'Retry same order')[0].props.onClick(); await tick();
  assert.deepEqual(saved[0], saved[1]);
  assert.equal(requests.length, 3);
  h.dispose();
});

test('account checkout shows existing contact details and sends cart prices without personal data', async () => {
  let saved; const checkoutTokens = [], redirects = [];
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async body => { saved = body; return { ...sale, publicUrl: '/public/material-sales/account-order' }; },
    publicMaterialCheckout: async token => { checkoutTokens.push(token); return { url: 'https://checkout.stripe.test/account-order' }; },
  });
  const tree = fillCustomerOrder(h);
  assert.match(text(tree), /Ordering as Test Customer/);
  assert.match(text(tree), /customer@example\.test/);
  assert.match(text(tree), /\+13055550111/);
  assert.equal(field(tree, 'Your name'), undefined);
  assert.equal(field(tree, 'Email'), undefined);
  assert.equal(field(tree, 'Phone (optional)'), undefined);
  const oldWindow = global.window; global.window = { location: { origin: 'http://localhost:3000', assign: url => redirects.push(url) } };
  try { submit(tree); await tick(); } finally { global.window = oldWindow; }
  assert.deepEqual(Object.keys(saved).sort(), ['expectedTaxRate', 'expectedTotalCents', 'lines', 'requestKey']);
  assert.deepEqual(saved.lines, [{ presentationId: 1, quantity: 1, expectedUnitPriceCents: 600 }]);
  assert.equal(saved.expectedTaxRate, '7');
  assert.equal(saved.expectedTotalCents, 642);
  assert.deepEqual(checkoutTokens, ['account-order']);
  assert.deepEqual(redirects, ['https://checkout.stripe.test/account-order']);
});

test('catalog honors a card restriction from the quote before attempting the combined reservation and checkout', async () => {
  let creates = 0;
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    materialQuote: async () => ({ taxRate: '7', subtotalCents: 600, taxAmountCents: 42, totalCents: 642,
      checkoutError: 'Card checkout unavailable',
      lines: [{ presentationId: 1, quantity: 1, unitPriceCents: 600, lineTotalCents: 600 }] }),
    createCustomerMaterialOrder: async () => { creates++; },
  }, authenticated(), { effects: true });
  fillCustomerOrder(h); await tick();
  const tree = h.render();
  assert.ok(nodes(tree, e => e.props?.error === 'Card checkout unavailable').length);
  submit(tree); await tick();
  assert.equal(creates, 0);
});

test('a replay refreshes customer actions before another checkout or cancellation', async () => {
  let reads = 0, checkouts = 0;
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async () => ({ ...sale, replayed: true }),
    customerMaterialOrder: async () => {
      reads++;
      return { ...sale, canCancel: false, canPayByCard: false, paymentStatus: 'PAID', balance: '0.00' };
    },
    publicMaterialCheckout: async () => { checkouts++; },
  });
  submit(fillCustomerOrder(h)); await tick();
  const tree = h.render();
  assert.equal(reads, 1); assert.equal(checkouts, 0);
  assert.match(text(tree), /Payment received/);
  assert.equal(nodes(tree, e => ['Retry payment', 'Cancel order'].includes(text(e)) && e.props?.onClick).length, 0);
});

test('saved order retries Stripe on the same order after a lost checkout response', async () => {
  const submitted = [], checkoutTokens = [], reads = [], redirects = [];
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async body => { submitted.push(body); return sale; },
    publicMaterialCheckout: async token => { checkoutTokens.push(token); if (checkoutTokens.length === 1) throw new Error('Checkout response lost'); return { url: 'https://checkout.stripe.test/retry' }; },
    customerMaterialOrder: async id => { reads.push(id); const { publicUrl, publicToken, ...snapshot } = sale; return { ...snapshot, canCancel: true }; },
  });
  const oldWindow = global.window; global.window = { location: { assign: url => redirects.push(url) } };
  try {
    const originalTree = fillCustomerOrder(h);
    submit(originalTree); await tick(); let tree = h.render();
    assert.equal(nodes(tree, e => e.type === 'fieldset')[0].props.disabled, true);
    assert.equal(nodes(tree, e => text(e) === 'Retry same order' && e.props?.onClick).length, 0);
    assert.equal(nodes(tree, e => e.props?.href === '/public/material-sales/test-token').length, 1);
    assert.match(nodes(tree, e => e.props?.error)[0].props.error, /Checkout response lost/);
    // Even an old event handler cannot create a second reservation after success.
    submit(originalTree); await tick();
    nodes(tree, e => text(e) === 'Retry payment' && e.props?.onClick)[0].props.onClick(); await tick();
    assert.equal(submitted.length, 1);
    assert.deepEqual(checkoutTokens, ['test-token', 'test-token']);
    assert.deepEqual(reads, [sale.id]);
    assert.deepEqual(redirects, ['https://checkout.stripe.test/retry']);
  } finally { global.window = oldWindow; }
});

test('failed browser redirect keeps the saved order recoverable without reserving again', async () => {
  let creates = 0;
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async () => { creates++; return sale; },
    publicMaterialCheckout: async () => ({ url: 'https://checkout.stripe.test/order' }),
  });
  const oldWindow = global.window; global.window = { location: { assign() { throw new Error('Navigation blocked'); } } };
  try { submit(fillCustomerOrder(h)); await tick(); } finally { global.window = oldWindow; }
  const tree = h.render();
  assert.equal(creates, 1);
  assert.match(nodes(tree, e => e.props?.error)[0].props.error, /Navigation blocked/);
  assert.equal(nodes(tree, e => text(e) === 'Retry same order' && e.props?.onClick).length, 0);
  assert.equal(nodes(tree, e => text(e) === 'Retry payment' && e.props?.onClick).length, 1);
});

test('lost cancellation response is recovered by owner status and a later new order gets a new key', async () => {
  const submitted = [], canceled = [], reads = [];
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async body => { submitted.push(body); return sale; },
    publicMaterialCheckout: async () => { throw new Error('Payment unavailable'); },
    cancelCustomerMaterialOrder: async id => { canceled.push(id); throw new Error('Cancellation response lost'); },
    customerMaterialOrder: async id => { reads.push(id); return { ...sale, status: 'CANCELED', canCancel: false }; },
    materialCatalog: async () => ({ ...catalogFixture(), taxRate: '8' }),
  });
  submit(fillCustomerOrder(h)); await tick(); let tree = h.render();
  nodes(tree, e => text(e) === 'Cancel order' && e.props?.onClick)[0].props.onClick(); await tick(); tree = h.render();
  assert.deepEqual(canceled, [sale.id]); assert.deepEqual(reads, [sale.id]);
  assert.equal(nodes(tree, e => e.type === 'fieldset')[0].props.disabled, false);
  assert.match(nodes(tree, e => e.props?.success)[0].props.success, /canceled/);
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Open cart, 0 items').length, 1);
  submit(fillCustomerOrder(h)); await tick();
  assert.equal(submitted.length, 2);
  assert.deepEqual(submitted[1].lines, submitted[0].lines);
  assert.equal(submitted[1].expectedTaxRate, '8');
  assert.equal(submitted[1].expectedTotalCents, 648);
  assert.notEqual(submitted[1].requestKey, submitted[0].requestKey);
});

test('unknown cancellation keeps cart locked and prevents payment until cancellation is confirmed', async () => {
  let statusReads = 0, checkouts = 0;
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async () => sale,
    publicMaterialCheckout: async () => { checkouts++; throw new Error('Payment unavailable'); },
    cancelCustomerMaterialOrder: async () => { throw new Error('Cancellation response lost'); },
    customerMaterialOrder: async () => { statusReads++; if (statusReads === 1) throw new Error('Status unavailable'); return { ...sale, status: 'CANCELED', canCancel: false }; },
    materialCatalog: async () => catalogFixture(),
  });
  submit(fillCustomerOrder(h)); await tick(); let tree = h.render();
  const oldRetryPayment = nodes(tree, e => text(e) === 'Retry payment' && e.props?.onClick)[0].props.onClick;
  nodes(tree, e => text(e) === 'Cancel order' && e.props?.onClick)[0].props.onClick(); await tick(); tree = h.render();
  assert.equal(nodes(tree, e => e.type === 'fieldset')[0].props.disabled, true);
  assert.equal(nodes(tree, e => text(e) === 'Retry payment' && e.props?.onClick).length, 0);
  assert.equal(nodes(tree, e => text(e) === 'Retry cancellation' && e.props?.onClick).length, 1);
  oldRetryPayment(); await tick(); assert.equal(checkouts, 1); assert.equal(statusReads, 1);
  nodes(tree, e => text(e) === 'Check order status' && e.props?.onClick)[0].props.onClick(); await tick(); tree = h.render();
  assert.equal(nodes(tree, e => e.type === 'fieldset')[0].props.disabled, false);
  assert.equal(checkouts, 1);
});

test('confirmed cancellation stays successful when the separate availability refresh fails', async () => {
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async () => sale,
    publicMaterialCheckout: async () => { throw new Error('Payment unavailable'); },
    cancelCustomerMaterialOrder: async () => ({ ...sale, status: 'CANCELED', canCancel: false }),
    materialCatalog: async () => { throw new Error('Catalog unavailable'); },
  });
  submit(fillCustomerOrder(h)); await tick(); let tree = h.render();
  nodes(tree, e => text(e) === 'Cancel order' && e.props?.onClick)[0].props.onClick(); await tick(); tree = h.render();
  const notice = nodes(tree, e => e.props?.success)[0];
  assert.match(notice.props.success, /order was canceled/);
  assert.match(notice.props.error, /Availability could not be refreshed/);
  assert.equal(nodes(tree, e => e.type === 'fieldset')[0].props.disabled, false);
  assert.equal(nodes(tree, e => text(e) === 'Retry cancellation' && e.props?.onClick).length, 0);
  assert.equal(nodes(tree, e => text(e) === 'Refresh availability' && e.props?.onClick).length, 1);
});

test('known-order payment and cancellation verify the original account before any API call', async () => {
  const auth = authenticated(); let checkouts = 0, reads = 0, cancels = 0;
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async () => sale,
    publicMaterialCheckout: async () => { checkouts++; throw new Error('Payment unavailable'); },
    customerMaterialOrder: async () => { reads++; return sale; },
    cancelCustomerMaterialOrder: async () => { cancels++; return sale; },
  }, auth);
  submit(fillCustomerOrder(h)); await tick();
  const originalTree = h.render();
  const retry = nodes(originalTree, e => text(e) === 'Retry payment' && e.props?.onClick)[0];
  const cancel = nodes(originalTree, e => text(e) === 'Cancel order' && e.props?.onClick)[0];
  auth.user = { ...customerAccount, id: 9 }; auth.revalidate = async () => auth.user;
  let tree = h.render();
  // Account changes hide the cart. Previously rendered handlers must also fail.
  retry.props.onClick(); await tick(); tree = h.render();
  cancel.props.onClick(); await tick(); tree = h.render();
  assert.equal(checkouts, 1); assert.equal(reads, 0); assert.equal(cancels, 0);
  assert.match(nodes(tree, e => e.props?.error)[0].props.error, /account or role changed/);
});

test('payment recovery notices an already-paid order and never opens another checkout', async () => {
  let checkouts = 0;
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async () => sale,
    publicMaterialCheckout: async () => { checkouts++; throw new Error('Payment response lost'); },
    customerMaterialOrder: async () => ({ ...sale, paymentStatus: 'PAID', balance: '0.00', canCancel: false, canPayByCard: false }),
  });
  submit(fillCustomerOrder(h)); await tick(); let tree = h.render();
  nodes(tree, e => text(e) === 'Retry payment' && e.props?.onClick)[0].props.onClick(); await tick(); tree = h.render();
  assert.equal(checkouts, 1);
  assert.match(text(tree), /Payment received/);
  assert.equal(nodes(tree, e => text(e) === 'Retry payment' && e.props?.onClick).length, 0);
  assert.equal(nodes(tree, e => text(e) === 'Cancel order' && e.props?.onClick).length, 0);
});

test('checkout blocks guests, pending verification and unavailable sessions', async () => {
  let attempts = 0;
  for (const override of [{ user: null, isAuthenticated: false }, { isLoading: true }, { error: 'Session unavailable' }]) {
    const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
      createCustomerMaterialOrder: async () => { attempts += 1; },
    }, { ...authenticated(), ...override });
    const tree = fillCustomerOrder(h);
    assert.equal(nodes(tree, e => text(e) === 'Reserve and continue to payment' && 'busy' in e.props)[0].props.disabled, true);
    submit(tree); await tick();
    assert.equal(attempts, 0);
  }
});

test('failed session preflight never creates an order or an uncertain reservation', async () => {
  let attempts = 0;
  for (const revalidate of [async () => { throw new Error('Please sign in again'); }, async () => null, async () => ({ ...customerAccount, id: 9 })]) {
    const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
      createCustomerMaterialOrder: async () => { attempts += 1; },
    }, { ...authenticated(), revalidate });
    submit(fillCustomerOrder(h)); await tick();
    const tree = h.render();
    assert.equal(attempts, 0);
    assert.equal(nodes(tree, e => text(e) === 'Retry same order' && e.props?.onClick).length, 0);
    assert.equal(nodes(tree, e => e.type === 'fieldset')[0].props.disabled, false);
  }
});

test('unknown order recovery survives zero availability and a rate-limited retry', async () => {
  const submitted = [];
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async body => { submitted.push(body); if (submitted.length === 1) throw new Error('Response lost'); if (submitted.length === 2) { const error = new Error('Rate limited'); error.status = 429; throw error; } return { publicUrl: 'http://localhost:3000/public/material-sales/recovered' }; },
  });
  let tree = fillCustomerOrder(h); submit(tree); await tick(); tree = h.render();
  assert.equal(nodes(tree, e => e.type === 'fieldset')[0].props.disabled, true);
  assert.equal(nodes(tree, e => text(e) === 'Refresh availability' && e.props?.onClick).length, 0);
  const cartIndex = h.states.findIndex(value => Array.isArray(value) && value[0]?.presentationId);
  h.states[cartIndex] = h.states[cartIndex].map(line => ({ ...line, availableQuantity: 0, unitPrice: 99 }));
  tree = h.render();
  const retry = nodes(tree, e => text(e) === 'Retry same order' && e.props?.onClick)[0]; assert.equal(retry.props.disabled, false);
  const oldWindow = global.window; global.window = { location: { origin: 'http://localhost:3000' } };
  try {
    retry.props.onClick(); await tick(); tree = h.render();
    assert.equal(nodes(tree, e => e.type === 'fieldset')[0].props.disabled, true);
    assert.equal(nodes(tree, e => text(e) === 'Refresh availability' && e.props?.onClick).length, 0);
    nodes(tree, e => text(e) === 'Retry same order' && e.props?.onClick)[0].props.onClick(); await tick();
  } finally { global.window = oldWindow; }
  assert.equal(submitted.length, 3); assert.deepEqual(submitted[1], submitted[0]); assert.deepEqual(submitted[2], submitted[0]);
  assert.deepEqual(Object.keys(submitted[1]).sort(), ['expectedTaxRate', 'expectedTotalCents', 'lines', 'requestKey']);
  assert.deepEqual(submitted[1].lines, [{ presentationId: 1, quantity: 1, expectedUnitPriceCents: 600 }]);
  assert.equal(submitted[1].expectedTotalCents, 642);
});

for (const priceChanged of [false, true]) test(`catalog availability refresh ${priceChanged ? 'renews' : 'retains'} the order key when the price ${priceChanged ? 'changes' : 'is unchanged'}`, async () => {
  const submitted = [];
  const changedCatalog = catalogFixture(); changedCatalog.products[0].presentations[0].availableQuantity = 30;
  if (priceChanged) changedCatalog.products[0].presentations[0].salePrice = '7.00';
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async body => { submitted.push(body); if (submitted.length === 1) { const error = new Error('Review availability'); error.status = 409; throw error; } return { publicUrl: 'http://localhost:3000/public/material-sales/recovered' }; },
    materialCatalog: async () => changedCatalog,
  });
  submit(fillCustomerOrder(h)); await tick();
  let tree = h.render(); await nodes(tree, e => text(e) === 'Refresh availability' && e.props?.onClick)[0].props.onClick(); tree = h.render();
  const oldWindow = global.window; global.window = { location: { origin: 'http://localhost:3000' } };
  try { submit(tree); await tick(); } finally { global.window = oldWindow; }
  assert.equal(submitted.length, 2);
  if (priceChanged) {
    assert.notEqual(submitted[1].requestKey, submitted[0].requestKey);
    assert.equal(submitted[1].lines[0].expectedUnitPriceCents, 700);
    assert.equal(submitted[1].expectedTotalCents, 749);
  } else assert.deepEqual(submitted[1], submitted[0]);
});

test('catalog package selector and quantity add the chosen presentation at its actual price', () => {
  const initial = catalogFixture();
  initial.products[0].presentations.push({ ...box, salePrice: '100.00', availableQuantity: 3 });
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial }, {});
  let tree = h.render();
  nodes(tree, e => e.props?.['aria-label'] === 'Package for White caulking')[0].props.onChange({ target: { value: '2' } });
  tree = h.render();
  const card = nodes(tree, e => e.type === 'article')[0];
  assert.match(text(card), /\$100\.00/); assert.match(text(card), /\/ box/); assert.match(text(card), /3 available/);
  assert.doesNotMatch(text(card), /\$6\.00/);
  nodes(tree, e => e.props?.['aria-label'] === 'Quantity to add for White caulking')[0].props.onChange({ target: { value: '2' } });
  tree = h.render(); nodes(tree, e => text(e) === 'Add to cart' && e.props?.onClick)[0].props.onClick();
  tree = h.render();
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Quantity for White caulking Box of 20')[0].props.value, 2);
  assert.match(text(tree), /\$200\.00/);
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Open cart, 2 items').length, 1);
  nodes(tree, e => e.props?.['aria-label'] === 'Quantity to add for White caulking')[0].props.onChange({ target: { value: '2' } });
  tree = h.render(); assert.equal(nodes(tree, e => text(e) === 'Add to cart' && e.props?.onClick)[0].props.disabled, true);
});

test('catalog browsing requests server pages and filters while preserving off-page cart lines', async () => {
  const initial = catalogFixture(); initial.total = 25;
  const second = { ...catalogFixture(), page: 2, total: 25, products: [{ ...catalogFixture().products[0], id: 2, name: 'Screws', presentations: [{ ...base, id: 3, salePrice: '8.00', availableQuantity: 10 }] }] };
  const requests = [];
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial }, {
    materialCatalog: async query => { requests.push(query); return { ...second, page: query.page }; },
  });
  let tree = fillCustomerOrder(h);
  nodes(tree, e => text(e) === 'Next' && e.props?.onClick)[0].props.onClick(); await tick(); tree = h.render();
  assert.equal(requests[0].page, 2); assert.equal(requests[0].pageSize, 24);
  assert.equal(nodes(tree, e => e.type === 'article').length, 1);
  assert.match(text(nodes(tree, e => e.type === 'article')[0]), /Screws/);
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Quantity for White caulking Tube')[0].props.value, 1);
  nodes(tree, e => text(e) === 'Add to cart' && e.props?.onClick)[0].props.onClick(); tree = h.render();
  nodes(tree, e => e.props?.['aria-label'] === 'Filter by category')[0].props.onChange({ target: { value: '1' } }); await tick(); tree = h.render();
  assert.equal(requests[1].categoryId, 1); assert.equal(requests[1].page, 1);
  nodes(tree, e => e.props?.['aria-label'] === 'Search the materials catalog')[0].props.onChange({ target: { value: '  sealant  ' } }); tree = h.render();
  nodes(tree, e => e.type === 'form' && e.props['aria-label'] === 'Search materials')[0].props.onSubmit({ preventDefault() {} }); await tick(); tree = h.render();
  assert.equal(requests[2].q, 'sealant'); assert.equal(requests[2].page, 1);
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Open cart, 2 items').length, 1);
  nodes(tree, e => e.props?.['aria-label'] === 'Remove Screws Tube')[0].props.onClick(); tree = h.render();
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Open cart, 1 items').length, 1);
});

test('catalog refresh looks up all cart IDs independently of current filters and keeps off-page stock', async () => {
  const initial = catalogFixture(); initial.total = 25;
  const second = { ...initial, page: 2, products: [{ ...initial.products[0], id: 2, name: 'Screws', presentations: [{ ...base, id: 3, salePrice: '8.00', availableQuantity: 10 }] }] };
  const requests = [];
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial }, {
    createCustomerMaterialOrder: async () => { const error = new Error('Review stock'); error.status = 409; throw error; },
    materialCatalog: async query => { requests.push(query); return query.presentationIds ? { ...initial, products: [...initial.products, ...second.products] } : second; },
  });
  let tree = fillCustomerOrder(h);
  nodes(tree, e => text(e) === 'Next' && e.props?.onClick)[0].props.onClick(); await tick(); tree = h.render();
  nodes(tree, e => text(e) === 'Add to cart' && e.props?.onClick)[0].props.onClick(); tree = h.render();
  submit(tree); await tick(); tree = h.render();
  await nodes(tree, e => text(e) === 'Refresh availability' && e.props?.onClick)[0].props.onClick(); tree = h.render();
  assert.deepEqual(requests.find(query => query.presentationIds), { presentationIds: '1,3', pageSize: 100 });
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Quantity for White caulking Tube')[0].props.max, 60);
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Quantity for Screws Tube')[0].props.max, 10);
  assert.equal(nodes(tree, e => text(e) === 'Reserve and continue to payment' && 'busy' in e.props)[0].props.disabled, false);
});

test('catalog ignores outdated search responses arriving after a newer search', async () => {
  const pending = [];
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    materialCatalog: query => new Promise(resolve => pending.push({ query, resolve })),
  });
  for (const value of ['old search', 'new search']) {
    let tree = h.render(); nodes(tree, e => e.props?.['aria-label'] === 'Search the materials catalog')[0].props.onChange({ target: { value } }); tree = h.render();
    nodes(tree, e => e.type === 'form' && e.props['aria-label'] === 'Search materials')[0].props.onSubmit({ preventDefault() {} });
  }
  const fresh = catalogFixture(); fresh.products[0].name = 'Newest result';
  pending[1].resolve(fresh); await tick();
  pending[0].resolve(catalogFixture()); await tick();
  const card = nodes(h.render(), e => e.type === 'article')[0]; assert.match(text(card), /Newest result/); assert.doesNotMatch(text(card), /White caulking/);
});

test('unknown checkout locks catalog additions and filters until the identical order is recovered', async () => {
  let reads = 0;
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async () => { throw new Error('Lost response'); },
    materialCatalog: async () => { reads++; return catalogFixture(); },
  });
  submit(fillCustomerOrder(h)); await tick(); let tree = h.render();
  assert.equal(nodes(tree, e => text(e) === 'Add to cart' && e.props?.onClick)[0].props.disabled, true);
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Filter by category')[0].props.disabled, true);
  nodes(tree, e => e.props?.['aria-label'] === 'Filter by category')[0].props.onChange({ target: { value: '1' } });
  nodes(tree, e => text(e) === 'Add to cart' && e.props?.onClick)[0].props.onClick(); await tick(); tree = h.render();
  assert.equal(reads, 0);
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Quantity for White caulking Tube')[0].props.value, 1);
});

test('unknown checkout cannot be retried from a different signed-in account', async () => {
  const auth = authenticated(); let attempts = 0;
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async () => { attempts++; throw new Error('Response lost'); },
  }, auth);
  submit(fillCustomerOrder(h)); await tick();
  const retry = nodes(h.render(), e => text(e) === 'Retry same order' && e.props?.onClick)[0];
  auth.user = { ...customerAccount, id: 9 }; auth.revalidate = async () => auth.user;
  let tree = h.render(); retry.props.onClick(); await tick(); tree = h.render();
  assert.equal(attempts, 1);
  assert.match(nodes(tree, e => e.props?.error?.includes('account or role changed'))[0].props.error, /account or role changed/);
  assert.equal(nodes(tree, e => e.type === 'fieldset')[0].props.disabled, true);
});

test('empty cart availability refresh does not send an unrestricted cart lookup', async () => {
  const reads = [];
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalogFixture() }, {
    createCustomerMaterialOrder: async () => { const error = new Error('Review stock'); error.status = 409; throw error; },
    materialCatalog: async query => { reads.push(query); return catalogFixture(); },
  });
  submit(fillCustomerOrder(h)); await tick(); let tree = h.render();
  nodes(tree, e => e.props?.['aria-label'] === 'Remove White caulking Tube')[0].props.onClick(); tree = h.render();
  await nodes(tree, e => text(e) === 'Refresh availability' && e.props?.onClick)[0].props.onClick();
  assert.equal(reads.length, 1); assert.equal('presentationIds' in reads[0], false);
});

test('product details share presentation choice with the card and add without reserving stock', () => {
  const initial = catalogFixture(); initial.products[0].description = 'Long product details'; initial.products[0].presentations.push({ ...box, salePrice: '100.00', availableQuantity: 3 });
  let creates = 0;
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial }, { createCustomerMaterialOrder: async () => { creates++; } });
  let tree = h.render(); nodes(tree, e => e.props?.['aria-label'] === 'View White caulking')[0].props.onClick(); tree = h.render();
  assert.match(text(tree), /Long product details/);
  nodes(tree, e => e.props?.['aria-label'] === 'Package for White caulking in product details')[0].props.onChange({ target: { value: '2' } }); tree = h.render();
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Package for White caulking')[0].props.value, 2);
  const addButtons = nodes(tree, e => text(e) === 'Add to cart' && e.props?.onClick); addButtons[addButtons.length - 1].props.onClick(); tree = h.render();
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Quantity for White caulking Box of 20')[0].props.value, 1);
  assert.equal(creates, 0);
});

test('a small card-ineligible balance still allows the admin to record a manual payment', () => {
  const initial = { ...sale, balance: '0.30', canPayByCard: false, canRecordPayment: true, canDeliver: false, canCancelSale: false };
  const tree = controlled('app/warehouse/materials/material-sale-client.tsx', 'MaterialSaleClient', { initial, admin: true }, {}).render();
  assert.doesNotMatch(text(tree), /with Stripe|Cancel unpaid sale|Record delivery/);
  assert.equal(nodes(tree, e => text(e) === 'Record received payment' && e.props?.onClick)[0].props.disabled, false);
});

const expiredMessage = 'This online reservation has expired. Start a new order after its inventory is released.';
const expiryConflict = () => Object.assign(new Error(expiredMessage), { status: 409, data: { code: 'MATERIAL_RESERVATION_EXPIRED', message: expiredMessage } });
const onlineSale = { ...sale, expiresAt: '2026-01-01T12:30:00Z' };
const expiredSale = { ...onlineSale, canRecordPayment: false, canPayByCard: false, checkoutError: expiredMessage };
const manualButton = tree => nodes(tree, e => text(e) === 'Record received payment' && e.props?.onClick)[0];
function fillManualPayment(h, amount) {
  manualButton(h.render()).props.onClick();
  field(h.render(), 'Amount received').props.onChange({ target: { value: amount } });
  field(h.render(), 'Method').props.onChange({ target: { value: 'CASH' } });
  nodes(h.render(), e => e.type === 'input' && e.props?.type === 'checkbox')[0].props.onChange({ target: { checked: true } });
  return h.render();
}
function assertExpiredPayment(tree) {
  assert.equal(manualButton(tree).props.disabled, true);
  assert.equal(nodes(tree, e => e.type?.name === 'MaterialNotice')[0].props.error, expiredMessage);
  assert.doesNotMatch(text(tree), /Save received payment|Retry same payment|with Stripe/);
}

test('an expired online reservation blocks new manual payments on load', () => {
  assertExpiredPayment(controlled('app/warehouse/materials/material-sale-client.tsx', 'MaterialSaleClient', { initial: expiredSale, admin: true }).render());
});

test('the online deadline requests one server check and only its response can block the open form', async () => {
  const oldWindow = global.window;
  let timer;
  global.window = {
    setTimeout(fn) { timer = fn; return fn; },
    clearTimeout(fn) { if (timer === fn) timer = undefined; },
  };
  try {
    for (const next of [expiredSale, onlineSale]) {
      let reads = 0, writes = 0;
      const h = controlled('app/warehouse/materials/material-sale-client.tsx', 'MaterialSaleClient', { initial: onlineSale, admin: true }, {
        materialSale: async () => { reads++; return next; }, recordMaterialPayment: async () => { writes++; },
      }, undefined, { effects: true });
      const form = fillManualPayment(h, '10.00');
      assert.match(text(form), /Save received payment/);
      timer();
      submit(form); // The expiry check and writes share the same lock.
      await tick();
      const tree = h.render();
      assert.equal(reads, 1);
      assert.equal(writes, 0);
      assert.equal(timer, undefined);
      if (next.canRecordPayment) assert.equal(field(tree, 'Amount received').props.value, '10.00');
      else assertExpiredPayment(tree);
      h.dispose();
    }
  } finally { global.window = oldWindow; }
});

test('a stale partial or full payment rejected at expiry closes the form even if the refresh fails', async () => {
  for (const amount of ['10.00', sale.balance]) {
    const submitted = [];
    let reads = 0;
    const h = controlled('app/warehouse/materials/material-sale-client.tsx', 'MaterialSaleClient', { initial: onlineSale, admin: true }, {
      recordMaterialPayment: async (id, body) => { submitted.push(body); throw expiryConflict(); },
      materialSale: async () => { reads++; if (amount === sale.balance) throw new Error('Offline'); return expiredSale; },
    });
    submit(fillManualPayment(h, amount)); await tick();
    assert.equal(reads, 1);
    assert.deepEqual(submitted.map(body => body.amount), [Number(amount)]);
    assertExpiredPayment(h.render());
  }
});

test('a lost response allows identical retries through generic conflicts until the server confirms expiry', async () => {
  const submitted = [];
  const h = controlled('app/warehouse/materials/material-sale-client.tsx', 'MaterialSaleClient', { initial: onlineSale, admin: true }, {
    recordMaterialPayment: async (id, body) => {
      submitted.push(body);
      if (submitted.length === 1) throw new Error('Response lost');
      if (submitted.length === 2) throw Object.assign(new Error('Conflict'), { status: 409 });
      throw expiryConflict();
    },
    materialSale: async () => expiredSale,
  });
  submit(fillManualPayment(h, '10.00')); await tick();
  await press(h.render(), 'Refresh payment status');
  for (let i = 0; i < 2; i++) {
    press(h.render(), 'Retry same payment');
    await tick();
  }
  assert.ok(submitted[0].requestKey);
  assert.deepEqual(submitted, Array(3).fill(submitted[0]));
  assertExpiredPayment(h.render());
});

test('manual payment retry remains identical after refreshing a partially paid sale', async () => {
  const submitted = [], updated = { ...sale, balance: '15.68', paidAmount: '10.00', paymentStatus: 'PARTIAL' };
  const h = controlled('app/warehouse/materials/material-sale-client.tsx', 'MaterialSaleClient', { initial: sale, admin: true }, {
    recordMaterialPayment: async (id, body) => { submitted.push(body); if (submitted.length === 1) throw new Error('Response lost'); return updated; },
    materialSale: async () => updated,
  });
  submit(fillManualPayment(h, '10.00')); await tick(); let tree = h.render();
  assert.match(text(tree), /Retry same payment/);
  await nodes(tree, e => text(e) === 'Refresh payment status' && e.props?.onClick)[0].props.onClick(); tree = h.render();
  nodes(tree, e => text(e) === 'Retry same payment' && e.props?.onClick)[0].props.onClick(); await tick();
  assert.equal(submitted.length, 2); assert.deepEqual(submitted[1], submitted[0]); assert.equal(submitted[1].amount, 10);
});

test('Code128 labels round-trip through an independent barcode decoder', () => {
  const encode = require('jsbarcode'); const { Code128Reader, BitArray } = require('@zxing/library');
  for (const code of ['MAT-BOX20', 'MAT-A5D132ABC901122ABCD7', '0123456789012']) {
    const target = {}; encode(target, code, { format: 'CODE128', displayValue: false });
    const binary = '0'.repeat(20) + target.encodings.map(e => e.data).join('') + '0'.repeat(20);
    const row = new BitArray(binary.length); [...binary].forEach((bit, index) => { if (bit === '1') row.set(index); });
    assert.equal(new Code128Reader().decodeRow(0, row).getText(), code);
  }
});

test('operators cannot see manual payment controls; admins can', () => {
  const props = { initial: sale, admin: false };
  const operator = controlled('app/warehouse/materials/material-sale-client.tsx', 'MaterialSaleClient', props, {});
  assert.doesNotMatch(text(operator.render()), /Record received payment/);
  const admin = controlled('app/warehouse/materials/material-sale-client.tsx', 'MaterialSaleClient', { ...props, admin: true }, {});
  assert.match(text(admin.render()), /Record received payment/);
});

const refund = { id: 42, receiptCode: 'MR-9', amount: '10.00', refundedAt: sale.createdAt, decision: null, note: null,
  canReview: true, canReduce: true, reducibleAmount: '7.50', reductionAmount: '0.00' };
const refundedSale = {
  ...sale, status: 'DELIVERED', deliveredAt: sale.createdAt, paymentStatus: 'REVIEW', paidAmount: '18.18', balance: '0.00',
  canCancelSale: false, canRecordPayment: false, canPayByCard: false, payments: [{ source: 'STRIPE', status: 'PAID' }],
  refundSummary: { grossPaidAmount: '28.18', refundedAmount: '10.00', reductionAmount: '0.00', adjustedTotal: '25.68',
    pendingAmount: '7.50', reviewPending: true, canCollect: false }, refundReviews: [refund],
};
const staffRefund = (initial, api = {}, admin = true, locale = 'en') =>
  controlled('app/warehouse/materials/material-sale-client.tsx', 'MaterialSaleClient', { initial, admin }, api, undefined, { locale });
const press = (tree, label) => nodes(tree, e => text(e) === label && e.props?.onClick)[0].props.onClick();

for (const decision of ['REDUCE_PRICE', 'KEEP_PRICE']) {
  test(`staff reviews a partially repaid refund using the server's outstanding amount and permissions (${decision})`, async () => {
    const keep = decision === 'KEEP_PRICE', submitted = [];
    const reviewed = { ...refundedSale, paymentStatus: keep ? 'PARTIAL' : 'PAID', balance: keep ? '7.50' : '0.00',
      canPayByCard: keep, canRecordPayment: keep, refundReviews: [{ ...refund, decision, note: 'Client request', canReview: false,
        reviewedAt: sale.createdAt, reviewedById: 4, reductionAmount: keep ? '0.00' : '7.50' }],
      refundSummary: { ...refundedSale.refundSummary, reviewPending: false, pendingAmount: '0.00', canCollect: keep,
        reductionAmount: keep ? '0.00' : '7.50', adjustedTotal: keep ? '25.68' : '18.18' } };
    const h = staffRefund(refundedSale, { reviewMaterialRefund: async (...args) => { submitted.push(args); return reviewed; } });
    assert.doesNotMatch(text(h.render()), /with Stripe|Record received payment|Record delivery|Copy customer payment link/);
    press(h.render(), 'Review balance');
    assert.match(text(h.render()), /Reduce the price by \$7\.50/);
    nodes(h.render(), e => e.props?.value === decision)[0].props.onChange();
    field(h.render(), 'Reason for decision').props.onChange({ target: { value: '  x  ' } });
    submit(h.render()); await tick(); assert.equal(submitted.length, 0);
    field(h.render(), 'Reason for decision').props.onChange({ target: { value: '  Client request  ' } });
    const form = h.render(); submit(form); submit(form); await tick();
    assert.deepEqual(submitted, [[sale.id, refund.id, { decision, note: 'Client request', expectedAmount: '7.50' }]]);
    const result = text(h.render());
    assert.doesNotMatch(result, /Review balance|Record delivery|Cancel unpaid sale/);
    assert.match(result, /Client request/);
    if (keep) {
      assert.match(result, /Pay \$7\.50 with Stripe/);
      press(h.render(), 'Record received payment');
      assert.equal(field(h.render(), 'Amount received').props.max, '7.50');
    } else {
      assert.match(result, /Sale price reduced by \$7\.50/);
      assert.doesNotMatch(result, /with Stripe|Record received payment|Copy customer payment link/);
    }
    assert.doesNotMatch(text(staffRefund(reviewed, {}, false).render()), /Client request|Record received payment|Refund review|Sync Stripe/);
  });
}

test('delivered sales keep checkout recovery and history sync separate from new collections', async () => {
  const pending = { ...refundedSale, payments: [...refundedSale.payments, { status: 'PENDING' }] };
  let synchronized = 0, canceled = 0;
  const h = staffRefund(pending, { cancelMaterialCheckout: async () => { canceled++; }, materialSale: async () => ({ ...refundedSale, refundSyncRequired: true }),
    syncMaterialPayments: async () => { synchronized++; return refundedSale; } });
  assert.doesNotMatch(text(h.render()), /Review balance|with Stripe|Record received payment/);
  assert.match(text(h.render()), /Sync Stripe payments/);
  await press(h.render(), 'Cancel pending checkout');
  assert.equal(canceled, 1);
  assert.doesNotMatch(text(h.render()), /Review balance|Cancel pending checkout/);
  await press(h.render(), 'Sync Stripe payments');
  assert.equal(synchronized, 1);
  assert.match(text(h.render()), /Review balance/);
  assert.doesNotMatch(text(staffRefund(pending, {}, false).render()), /Review balance|Sync Stripe|Cancel pending checkout/);
  const es = staffRefund(refundedSale, {}, true, 'es');
  press(es.render(), 'Revisar saldo');
  assert.match(text(es.render()), /Reducir el precio en \$7\.50/);
});

test('settled refunds and delivered sales without a collectible balance cannot reopen payments', () => {
  const settled = { ...refundedSale, paymentStatus: 'PAID', refundSummary: { ...refundedSale.refundSummary, reviewPending: false, pendingAmount: '0.00' },
    refundReviews: [{ ...refund, canReview: false, canReduce: false, reducibleAmount: '0.00' }] };
  const tree = staffRefund(settled).render();
  assert.match(text(tree), /balance is already covered/);
  assert.doesNotMatch(text(tree), /Review balance|with Stripe|Record received payment/);
  const legacy = { ...sale, status: 'DELIVERED', canCancelSale: false };
  assert.doesNotMatch(text(staffRefund(legacy).render()), /Review balance|with Stripe|Record received payment/);
  const list = controlled('app/warehouse/materials/material-sales-client.tsx', 'MaterialSalesClient',
    { initial: [refundedSale], catalog: catalogFixture(), stores: [store] }, {}, undefined, { locale: 'es' });
  assert.match(text(list.render()), /Reembolso pendiente de revisión.*En revisión · \$7\.50/);
});

test('conflicting refund review keeps collections closed and refresh requires a new decision', async () => {
  let received;
  const h = staffRefund({ ...refundedSale, refundReviews: [{ ...refund, reducibleAmount: undefined }] }, {
    reviewMaterialRefund: async (saleId, refundId, body) => {
      received = body.expectedAmount;
      throw Object.assign(new Error('The refund balance changed. Refresh the sale before reviewing it.'), { status: 409 });
    },
    materialSale: async () => refundedSale,
  }, true, 'es');
  press(h.render(), 'Revisar saldo');
  nodes(h.render(), e => e.props?.value === 'KEEP_PRICE')[0].props.onChange();
  field(h.render(), 'Motivo de la decisión').props.onChange({ target: { value: 'Cobro posterior' } });
  submit(h.render()); await tick();
  assert.equal(received, '10.00');
  assert.ok(nodes(h.render(), e => e.props?.error === 'El saldo del reembolso cambió. Actualiza la venta antes de revisarlo.').length);
  assert.doesNotMatch(text(h.render()), /Registrar pago recibido|Copiar enlace de pago/);
  await press(h.render(), 'Actualizar estado del pago');
  press(h.render(), 'Revisar saldo');
  assert.equal(field(h.render(), 'Motivo de la decisión').props.value, '');
  assert.match(text(h.render()), /Reducir el precio en \$7\.50/);
});

test('staff can retrieve an older material order from the server by its order number', async () => {
  const queries = [];
  const older = { ...sale, id: 97, code: 'MS-OLDER-ORDER', paymentStatus: 'PAID', balance: '0.00' };
  const h = controlled('app/warehouse/materials/material-sales-client.tsx', 'MaterialSalesClient', { initial: [sale], catalog: catalogFixture(), stores: [store] }, {
    materialSales: async query => { queries.push(query); return [older]; },
  });
  let tree = h.render();
  nodes(tree, e => e.props?.['aria-label'] === 'Find a material order')[0].props.onChange({ target: { value: '  MS-OLDER-ORDER  ' } });
  tree = h.render();
  nodes(tree, e => e.type === 'form' && text(e).includes('Find order'))[0].props.onSubmit({ preventDefault() {} });
  await tick(); tree = h.render();
  assert.deepEqual(queries, [{ q: 'MS-OLDER-ORDER' }]);
  assert.match(text(tree), /MS-OLDER-ORDER/); assert.match(text(tree), /Ready for pickup/);
  assert.equal(nodes(tree, e => e.props?.href === '/warehouse/materials/sales/97').length, 1);
  assert.equal(nodes(tree, e => e.props?.href === '/warehouse/materials/sales/1').length, 0);
});

test('staff refresh retains the applied order search and Clear requests the unfiltered server list', async () => {
  const queries = [];
  const h = controlled('app/warehouse/materials/material-sales-client.tsx', 'MaterialSalesClient', { initial: [sale], catalog: catalogFixture(), stores: [store] }, {
    materialSales: async query => { queries.push(query); return [sale]; },
  });
  let tree = h.render();
  nodes(tree, e => e.props?.['aria-label'] === 'Find a material order')[0].props.onChange({ target: { value: 'Test Customer' } }); tree = h.render();
  nodes(tree, e => e.type === 'form' && text(e).includes('Find order'))[0].props.onSubmit({ preventDefault() {} }); await tick(); tree = h.render();
  nodes(tree, e => e.props?.['aria-label'] === 'Find a material order')[0].props.onChange({ target: { value: 'Unsubmitted search' } }); tree = h.render();
  nodes(tree, e => e.props?.onClick && text(e) === 'Refresh')[0].props.onClick(); await tick(); tree = h.render();
  nodes(tree, e => e.props?.onClick && text(e) === 'Clear')[0].props.onClick(); await tick(); tree = h.render();
  assert.deepEqual(queries, [{ q: 'Test Customer' }, { q: 'Test Customer' }, undefined]);
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Find a material order')[0].props.value, '');
});

const registeredCustomer = { id: 18, name: 'Registered Buyer', email: 'registered@example.test', phone: '+13055550222' };
function customerFieldsHarness(api = {}, auth = authenticated()) {
  const { emptyMaterialSaleCustomer } = loader()('app/warehouse/materials/material-sale-customer-fields.tsx');
  const changes = [];
  const props = { value: emptyMaterialSaleCustomer(), disabled: false, onChange(value) { props.value = value; changes.push(value); } };
  const h = controlled('app/warehouse/materials/material-sale-customer-fields.tsx', 'MaterialSaleCustomerFields', props, api, auth, { effects: true });
  return { ...h, props, changes };
}

test('shared customer input keeps account identity separate from trimmed manual details', () => {
  const { emptyMaterialSaleCustomer, materialSaleCustomerInput } = loader()('app/warehouse/materials/material-sale-customer-fields.tsx');
  const empty = emptyMaterialSaleCustomer();
  assert.equal(materialSaleCustomerInput(empty), null);
  assert.deepEqual(materialSaleCustomerInput({ ...empty, customerName: '  Walk-in  ', customerEmail: '  buyer@example.test ', customerPhone: ' 305 ' }), { customerName: 'Walk-in', customerEmail: 'buyer@example.test', customerPhone: '305' });
  assert.deepEqual(materialSaleCustomerInput({ ...empty, customerName: 'Walk-in' }), { customerName: 'Walk-in', customerEmail: undefined, customerPhone: undefined });
  assert.deepEqual(materialSaleCustomerInput({ ...empty, mode: 'registered', customer: registeredCustomer, customerName: 'Wrong name', customerEmail: 'wrong@example.test' }), { customerUserId: registeredCustomer.id });
  assert.equal(materialSaleCustomerInput({ ...empty, mode: 'registered', customer: null, customerName: 'Not a selected account' }), null);
  assert.equal(materialSaleCustomerInput({ ...empty, mode: 'registered', customer: { ...registeredCustomer, id: 0 } }), null);
});

test('shared customer fields remain editable after StrictMode effect replay', () => {
  const h = customerFieldsHarness(); const tree = h.render();
  h.replayEffects();
  field(tree, 'Customer name').props.onChange({ target: { value: 'Buyer after replay' } });
  assert.equal(h.props.value.customerName, 'Buyer after replay');
  assert.equal(h.changes.length, 1);
});

test('shared customer search suppresses pending results after disable and stale field handlers cannot edit', async () => {
  let resolve;
  const h = customerFieldsHarness({ materialSaleCustomers: () => new Promise(done => { resolve = done; }) });
  field(h.render(), 'Customer type').props.onChange({ target: { value: 'registered' } });
  field(h.render(), 'Find registered customer').props.onChange({ target: { value: 'Buyer' } });
  const before = h.render();
  nodes(before, e => e.props?.onClick && text(e) === 'Search customers')[0].props.onClick(); await tick();
  h.props.disabled = true; h.render();
  resolve([registeredCustomer]); await tick();
  field(before, 'Customer type').props.onChange({ target: { value: 'unregistered' } });
  assert.equal(h.props.value.mode, 'registered');
  h.props.disabled = false;
  assert.doesNotMatch(text(h.render()), /Registered Buyer/);
  assert.equal(field(h.render(), 'Find registered customer').props.value, '');
});

test('shared customer search discards a response after account identity changes', async () => {
  let resolve; const auth = authenticated();
  const h = customerFieldsHarness({ materialSaleCustomers: () => new Promise(done => { resolve = done; }) }, auth);
  field(h.render(), 'Customer type').props.onChange({ target: { value: 'registered' } });
  field(h.render(), 'Find registered customer').props.onChange({ target: { value: 'Buyer' } });
  nodes(h.render(), e => e.props?.onClick && text(e) === 'Search customers')[0].props.onClick(); await tick();
  auth.user = { ...customerAccount, id: 91 }; auth.revalidate = async () => auth.user;
  h.render(); resolve([registeredCustomer]); await tick();
  assert.doesNotMatch(text(h.render()), /Registered Buyer/); assert.equal(h.props.value.customer, null);
});

test('shared customer search verifies the session again before displaying returned contact details', async () => {
  let checks = 0; const auth = authenticated();
  auth.revalidate = async () => ++checks === 1 ? customerAccount : { ...customerAccount, id: 91 };
  const h = customerFieldsHarness({ materialSaleCustomers: async () => [registeredCustomer] }, auth);
  field(h.render(), 'Customer type').props.onChange({ target: { value: 'registered' } });
  field(h.render(), 'Find registered customer').props.onChange({ target: { value: 'Buyer' } });
  nodes(h.render(), e => e.props?.onClick && text(e) === 'Search customers')[0].props.onClick(); await tick();
  assert.equal(checks, 2); assert.doesNotMatch(text(h.render()), /registered@example\.test/);
});

test('unmounted customer fields ignore search completion and previously rendered handlers', async () => {
  let resolve;
  const h = customerFieldsHarness({ materialSaleCustomers: () => new Promise(done => { resolve = done; }) });
  field(h.render(), 'Customer type').props.onChange({ target: { value: 'registered' } });
  field(h.render(), 'Find registered customer').props.onChange({ target: { value: 'Buyer' } });
  const before = h.render();
  nodes(before, e => e.props?.onClick && text(e) === 'Search customers')[0].props.onClick(); await tick();
  h.dispose(); resolve([registeredCustomer]); await tick();
  const previousChanges = h.changes.length;
  field(before, 'Customer type').props.onChange({ target: { value: 'unregistered' } });
  assert.equal(h.changes.length, previousChanges); assert.equal(h.states[0].results.length, 0);
});

function directSaleHarness(api, auth = authenticated()) {
  const h = controlled('app/warehouse/materials/material-sales-client.tsx', 'MaterialSalesClient', { initial: [], catalog: catalogFixture(), stores: [store] }, api, auth, { effects: !!api.materialQuote });
  const parentRender = h.render;
  let customerFields;
  // Render the shared controlled child with its own hooks, as React does. The
  // parent remains responsible for the selection and submit/session locks.
  h.render = () => {
    function includeCustomerFields(node) {
      if (!node || typeof node !== 'object') return node;
      if (Array.isArray(node)) return node.map(includeCustomerFields);
      if (node.type?.name === 'MaterialSaleCustomerFields') {
        customerFields ||= controlled('app/warehouse/materials/material-sale-customer-fields.tsx', 'MaterialSaleCustomerFields', node.props, api, auth, { effects: true });
        customerFields.setProps(node.props);
        return customerFields.render();
      }
      return node.props?.children ? React.cloneElement(node, {}, includeCustomerFields(node.props.children)) : node;
    }
    return includeCustomerFields(parentRender());
  };
  nodes(h.render(), e => e.props?.onClick && text(e) === 'New sale')[0].props.onClick();
  field(h.render(), 'Store for fulfillment').props.onChange({ target: { value: '1' } });
  nodes(h.render(), e => e.props?.onClick && text(e) === 'Tube · $6.00')[0].props.onClick();
  return h;
}
function setDirectField(h, label, value) { field(h.render(), label).props.onChange({ target: { value } }); }
function createDirectSale(h) { return nodes(h.render(), e => e.type === 'form' && /create sale for review/i.test(text(e)))[0].props.onSubmit({ preventDefault() {} }); }
async function chooseRegistered(h) {
  setDirectField(h, 'Customer type', 'registered');
  setDirectField(h, 'Find registered customer', 'registered');
  nodes(h.render(), e => e.props?.onClick && text(e) === 'Search customers')[0].props.onClick(); await tick();
  nodes(h.render(), e => e.type === 'button' && text(e).includes(registeredCustomer.email))[0].props.onClick();
}

test('warehouse sale waits for server totals and retries failed or mismatched quotes without creating a draft', async () => {
  let calls = 0;
  const saved = [], staff = { id: 10, role: { name: 'operator' } };
  const h = directSaleHarness({
    materialQuote: async () => {
      if (++calls === 1) throw new Error('Quote unavailable');
      return { taxRate: '7', subtotalCents: 600, taxAmountCents: 42, totalCents: 642,
        lines: [{ presentationId: 1, quantity: calls === 2 ? 2 : 1, unitPriceCents: 600, lineTotalCents: 600 }] };
    },
    createMaterialSale: async body => { saved.push(body); return sale; },
  }, { ...authenticated(), user: staff, revalidate: async () => staff });
  setDirectField(h, 'Customer name', 'Buyer');
  createDirectSale(h); await tick();
  for (let i = 0; i < 2; i++) {
    createDirectSale(h);
    assert.equal(saved.length, 0);
    nodes(h.render(), e => e.props?.onClick && text(e) === 'Refresh')[0].props.onClick();
    createDirectSale(h); await tick();
  }
  assert.equal(saved.length, 0);
  assert.match(text(h.render()), /\$6\.42/);
  createDirectSale(h); await tick();
  assert.equal(saved.length, 1);
  assert.equal(saved[0].expectedTotalCents, 642);
  h.dispose();
});

test('unregistered direct sale accepts manual contact data without creating or requiring an account', async () => {
  let saved;
  const h = directSaleHarness({ createMaterialSale: async body => { saved = body; return sale; } });
  assert.equal(field(h.render(), 'Customer type').props.value, 'unregistered');
  setDirectField(h, 'Customer name', '  Walk-in Buyer  ');
  setDirectField(h, 'Customer email (optional)', '  walkin@example.test  ');
  setDirectField(h, 'Customer phone (optional)', '  3055551000  ');
  createDirectSale(h); await tick();
  assert.equal(saved.customerName, 'Walk-in Buyer'); assert.equal(saved.customerEmail, 'walkin@example.test'); assert.equal(saved.customerPhone, '3055551000');
  assert.equal('customerUserId' in saved, false); assert.deepEqual(saved.lines, [{ presentationId: 1, quantity: 1, expectedUnitPriceCents: 600 }]);
  assert.equal(saved.expectedTaxRate, '7');
  assert.equal(saved.expectedTotalCents, 642);
  assert.match(text(h.render()), /Print invoice/); assert.match(text(h.render()), /No account is required/);
});

test('unregistered direct sale permits no email or phone and still creates an invoice-capable sale', async () => {
  let saved;
  const h = directSaleHarness({ createMaterialSale: async body => { saved = body; return sale; } });
  setDirectField(h, 'Customer name', 'Walk-in Buyer'); createDirectSale(h); await tick();
  assert.equal(saved.customerEmail, undefined); assert.equal(saved.customerPhone, undefined); assert.equal('customerUserId' in saved, false);
  assert.equal(nodes(h.render(), e => e.props?.href === `/warehouse/materials/sales/${sale.id}` && text(e) === 'Open saved sale').length, 1);
});

test('warehouse draft recovers from a lost response and requires price approval without losing the buyer or note', async () => {
  const submitted = [];
  const staff = { id: 10, role: { name: 'operator' } };
  const h = directSaleHarness({ createMaterialSale: async body => {
    submitted.push(body);
    if (submitted.length === 1) throw new Error('Response lost');
    if (submitted.length === 2) throw Object.assign(new Error('Prices changed'), { status: 409, data: {
      code: 'MATERIAL_PRICES_CHANGED', message: 'Prices changed', lines: [{ presentationId: 1, quantity: 1, unitPriceCents: 700 }],
      taxRate: '8', subtotalCents: 700, taxAmountCents: 56, totalCents: 756,
    } });
    return { ...sale, status: 'DRAFT', total: '7.56' };
  } }, { ...authenticated(), user: staff, revalidate: async () => staff });
  setDirectField(h, 'Customer name', 'Buyer');
  setDirectField(h, 'Note (optional)', 'Please call');
  createDirectSale(h); await tick();
  nodes(h.render(), e => e.props?.onClick && text(e) === 'Retry same sale')[0].props.onClick(); await tick();
  assert.equal(submitted.length, 2);
  assert.deepEqual(submitted[1], submitted[0]);
  const tree = h.render();
  assert.match(text(tree), /Accept and create sale for review/);
  assert.match(text(tree), /\$7\.56/);
  assert.match(text(tree), /Tube · \$7\.00/);
  assert.doesNotMatch(text(tree), /Tube · \$6\.00/);
  assert.doesNotMatch(text(tree), /Retry same sale|Open saved sale/);
  createDirectSale(h); await tick();
  assert.equal(submitted.length, 3);
  assert.notEqual(submitted[2].requestKey, submitted[0].requestKey);
  assert.deepEqual(submitted[2], { ...submitted[0], expectedTaxRate: '8', expectedTotalCents: 756,
    lines: [{ presentationId: 1, quantity: 1, expectedUnitPriceCents: 700 }], requestKey: submitted[2].requestKey });
  assert.equal(submitted[2].note, 'Please call');
  assert.equal(submitted[2].customerName, 'Buyer');
  assert.match(text(h.render()), /Open saved sale/);
});

test('registered direct sale sends only the selected account ID and ignores previous manual values', async () => {
  let saved;
  const h = directSaleHarness({ materialSaleCustomers: async () => [registeredCustomer], createMaterialSale: async body => { saved = body; return sale; } });
  setDirectField(h, 'Customer name', 'Old manual name'); setDirectField(h, 'Customer email (optional)', 'old@example.test');
  await chooseRegistered(h);
  const tree = h.render(); assert.match(text(tree), /Registered Buyer/); assert.match(text(tree), /registered@example\.test/); assert.ok(text(tree).includes(registeredCustomer.phone));
  assert.equal(field(tree, 'Customer name'), undefined); assert.equal(field(tree, 'Customer email (optional)'), undefined);
  createDirectSale(h); await tick();
  assert.equal(saved.customerUserId, registeredCustomer.id);
  for (const key of ['customerName', 'customerEmail', 'customerPhone']) assert.equal(key in saved, false);
});

test('switching from a registered account to an unregistered customer never submits that account ID', async () => {
  let saved;
  const h = directSaleHarness({ materialSaleCustomers: async () => [registeredCustomer], createMaterialSale: async body => { saved = body; return sale; } });
  await chooseRegistered(h); setDirectField(h, 'Customer type', 'unregistered'); setDirectField(h, 'Customer name', 'Different Buyer');
  createDirectSale(h); await tick(); assert.equal(saved.customerName, 'Different Buyer'); assert.equal('customerUserId' in saved, false);
});

test('registered mode blocks creation until a result is selected and Change customer clears the selection', async () => {
  let creates = 0;
  const h = directSaleHarness({ materialSaleCustomers: async () => [registeredCustomer], createMaterialSale: async () => { creates++; return sale; } });
  setDirectField(h, 'Customer type', 'registered'); setDirectField(h, 'Find registered customer', 'registered');
  assert.equal(nodes(h.render(), e => text(e) === 'Create sale for review' && 'busy' in e.props)[0].props.disabled, true);
  createDirectSale(h); await tick(); assert.equal(creates, 0);
  assert.match(nodes(h.render(), e => e.props?.error?.includes('Select a registered customer'))[0].props.error, /Select a registered customer/);
  await chooseRegistered(h); nodes(h.render(), e => e.props?.onClick && text(e) === 'Change customer')[0].props.onClick();
  assert.equal(field(h.render(), 'Find registered customer').props.value, ''); createDirectSale(h); await tick(); assert.equal(creates, 0);
});

test('customer search ignores superseded responses, mode changes and stale result handlers', async () => {
  const pending = new Map();
  const h = directSaleHarness({ materialSaleCustomers: query => new Promise(resolve => pending.set(query, resolve)) });
  setDirectField(h, 'Customer type', 'registered'); setDirectField(h, 'Find registered customer', 'Alpha');
  nodes(h.render(), e => e.props?.onClick && text(e) === 'Search customers')[0].props.onClick(); await tick();
  setDirectField(h, 'Find registered customer', 'Beta');
  nodes(h.render(), e => e.props?.onClick && text(e) === 'Search customers')[0].props.onClick(); await tick();
  const beta = { ...registeredCustomer, name: 'Beta Buyer' }; pending.get('Beta')([beta]); await tick();
  pending.get('Alpha')([{ ...registeredCustomer, name: 'Alpha Buyer' }]); await tick();
  assert.match(text(h.render()), /Beta Buyer/); assert.doesNotMatch(text(h.render()), /Alpha Buyer/);
  const obsolete = nodes(h.render(), e => e.type === 'button' && text(e).includes('Beta Buyer'))[0];
  setDirectField(h, 'Find registered customer', 'Gamma'); nodes(h.render(), e => e.props?.onClick && text(e) === 'Search customers')[0].props.onClick(); await tick();
  setDirectField(h, 'Customer type', 'unregistered'); pending.get('Gamma')([{ ...registeredCustomer, name: 'Gamma Buyer' }]); await tick();
  obsolete.props.onClick(); setDirectField(h, 'Customer type', 'registered');
  assert.doesNotMatch(text(h.render()), /Alpha Buyer|Beta Buyer|Gamma Buyer/);
  assert.equal(field(h.render(), 'Find registered customer').props.value, '');
});

test('customer lookup requires two characters and permits retry after a failed search', async () => {
  let queries = [];
  const h = directSaleHarness({ materialSaleCustomers: async query => { queries.push(query); if (queries.length === 1) throw new Error('Search unavailable'); return [registeredCustomer]; } });
  setDirectField(h, 'Customer type', 'registered'); setDirectField(h, 'Find registered customer', 'a');
  nodes(h.render(), e => e.props?.onClick && text(e) === 'Search customers')[0].props.onClick(); await tick(); assert.deepEqual(queries, []);
  setDirectField(h, 'Find registered customer', '  registered  '); nodes(h.render(), e => e.props?.onClick && text(e) === 'Search customers')[0].props.onClick(); await tick();
  assert.match(nodes(h.render(), e => e.props?.error === 'Search unavailable')[0].props.error, /Search unavailable/);
  nodes(h.render(), e => e.props?.onClick && text(e) === 'Search customers')[0].props.onClick(); await tick();
  assert.deepEqual(queries, ['registered', 'registered']); assert.match(text(h.render()), /Registered Buyer/);
});

test('unknown direct sale outcome locks edits and retries the identical customer, lines and request key', async () => {
  const submitted = [];
  const h = directSaleHarness({ createMaterialSale: async body => { submitted.push(body); if (submitted.length === 1) throw new Error('Response lost'); return sale; } });
  setDirectField(h, 'Customer name', 'Walk-in Buyer');
  const before = h.render(); const originalSubmit = nodes(before, e => e.type === 'form' && text(e).includes('Create sale for review'))[0];
  originalSubmit.props.onSubmit({ preventDefault() {} }); await tick();
  assert.equal(nodes(h.render(), e => e.type === 'fieldset')[0].props.disabled, true);
  // Even a stale form event cannot change the pending request or create another draft.
  field(before, 'Customer name').props.onChange({ target: { value: 'Wrong Buyer' } }); originalSubmit.props.onSubmit({ preventDefault() {} }); await tick(); assert.equal(submitted.length, 1);
  nodes(h.render(), e => e.props?.onClick && text(e) === 'Retry same sale')[0].props.onClick(); await tick();
  assert.equal(submitted.length, 2); assert.deepEqual(submitted[1], submitted[0]); assert.equal(submitted[1].customerName, 'Walk-in Buyer');
  originalSubmit.props.onSubmit({ preventDefault() {} }); await tick(); assert.equal(submitted.length, 2);
});

test('an unknown direct sale cannot be retried with a different staff account', async () => {
  const auth = authenticated(); let creates = 0;
  const h = directSaleHarness({ createMaterialSale: async () => { creates++; throw new Error('Response lost'); } }, auth);
  setDirectField(h, 'Customer name', 'Walk-in Buyer'); createDirectSale(h); await tick();
  const otherStaff = { ...customerAccount, id: 19 }; auth.user = otherStaff; auth.revalidate = async () => otherStaff;
  nodes(h.render(), e => e.props?.onClick && text(e) === 'Retry same sale')[0].props.onClick(); await tick();
  assert.equal(creates, 1); assert.match(nodes(h.render(), e => e.props?.error?.includes('staff account'))[0].props.error, /staff account/);
});

test('public sale projection UI hides warehouse locations and internal notes', () => {
  const { MaterialSaleSummary } = loader()('app/warehouse/materials/material-sale-summary.tsx');
  const fixture = { ...sale, lines: sale.lines.map(line => ({ ...line, storeName: 'Main store' })) };
  const markup = renderToStaticMarkup(React.createElement(MaterialSaleSummary, { sale: fixture, publicView: true }));
  assert.doesNotMatch(markup, /PRIVATE STAFF NOTE|Store #1|Main store/);
  assert.match(markup, /25\.68/); assert.match(markup, /Sales tax/);
  const staff = renderToStaticMarkup(React.createElement(MaterialSaleSummary, { sale: fixture }));
  assert.match(staff, /Main store/);
});

test('an unpaid public order does not become paid because checkout returned', () => {
  const h = controlled('app/public/material-sales/[token]/public-material-sale-client.tsx', 'PublicMaterialSaleClient', { initial: sale, token: 'test-token' }, {});
  const content = text(h.render()); assert.match(content, /Complete your payment/); assert.doesNotMatch(content, /Payment received/);
});

test('customer catalog offers loose units inside closed boxes without exposing stores or purchase costs', () => {
  const catalog = catalogFixture(); catalog.products[0].presentations.push({ ...box, salePrice: '100.00', availableQuantity: 3 });
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: catalog }, {});
  const content = text(h.render()); assert.match(content, /60 available/); assert.doesNotMatch(content, /Main store|Cost per/);
});

test('API routes encode barcodes and keep confirmed physical delivery distinct from checkout', async () => {
  calls.length = 0; const api = loader()('app/api/materials.api.ts');
  await api.materialBarcode('ABC/123'); await api.materialSaleAction(2, 'deliver', 'request-id'); await api.publicMaterialCheckout('token/123');
  await api.customerMaterialOrder(3); await api.cancelCustomerMaterialOrder(3);
  await api.customerMaterialOrders({ page: 2, pageSize: 20 }); await api.materialSales({ q: 'MS-OLDER-ORDER' }); await api.materialSaleCustomers('Registered Buyer');
  assert.equal(calls[0][0], '/api/materials/barcode/ABC%2F123');
  assert.equal(calls[1][0], '/api/materials/sales/2/deliver'); assert.deepEqual(calls[1][1].body, { requestKey: 'request-id' });
  assert.equal(calls[2][0], '/api/materials/public/sales/token%2F123/checkout-session'); assert.equal(calls[2][1].suppressAuthEvent, true);
  assert.equal(calls[3][0], '/api/materials/orders/3'); assert.notEqual(calls[3][1].suppressAuthEvent, true); assert.equal(calls[3][1].cache, 'no-store');
  assert.equal(calls[4][0], '/api/materials/orders/3/cancel'); assert.equal(calls[4][1].method, 'POST'); assert.notEqual(calls[4][1].suppressAuthEvent, true);
  assert.equal(calls[5][0], '/api/materials/orders'); assert.deepEqual(calls[5][1].query, { page: 2, pageSize: 20 }); assert.notEqual(calls[5][1].suppressAuthEvent, true); assert.equal(calls[5][1].cache, 'no-store');
  assert.equal(calls[6][0], '/api/materials/sales'); assert.deepEqual(calls[6][1].query, { q: 'MS-OLDER-ORDER' });
  assert.equal(calls[7][0], '/api/materials/sales/customers'); assert.deepEqual(calls[7][1].query, { q: 'Registered Buyer' }); assert.notEqual(calls[7][1].suppressAuthEvent, true); assert.equal(calls[7][1].cache, 'no-store');
  const decision = { decision: 'KEEP_PRICE', note: 'Replacement payment', expectedAmount: '7.50' };
  await api.reviewMaterialRefund(2, 42, decision);
  assert.deepEqual(calls[8], ['/api/materials/sales/2/refunds/42/review', { method: 'POST', body: decision }]);
});

const policyField = tree => nodes(tree, element => element.type?.name === 'MaterialPackagePolicyField')[0];
const packagePolicyProduct = (allowBaseUnitOperations = false) => ({
  ...product, allowBaseUnitOperations,
  presentations: [{ ...base, barcode: 'MAT-LOOSE', isPurchase: true }, box,
    { ...box, id: 3, name: 'Bag of 5', multiplier: 5, barcode: 'MAT-BAG5', salePrice: 25 },
    { ...box, id: 4, name: 'Single-unit alias', multiplier: 1, barcode: 'MAT-ALIAS1', salePrice: 6 }],
  inventoryByStore: [{ store, totalBaseQuantity: 72, reservedBaseQuantity: 0, availableBaseQuantity: 72,
    presentations: [{ id: 1, quantity: 2, reservedQuantity: 0, availableQuantity: 72 },
      { id: 2, quantity: 3, reservedQuantity: 0, availableQuantity: 3 },
      { id: 3, quantity: 2, reservedQuantity: 0, availableQuantity: 2 },
      { id: 4, quantity: 0, reservedQuantity: 0, availableQuantity: 0 }] }],
});
const policyStoreInventory = () => {
  const fixture = packagePolicyProduct();
  return { store, products: [{ ...fixture, ...fixture.inventoryByStore[0],
    presentations: fixture.presentations.map(p => ({ ...p, ...fixture.inventoryByStore[0].presentations.find(s => s.id === p.id) })) }] };
};
const policyCatalogFixture = () => {
  const fixture = packagePolicyProduct();
  return { ...catalogFixture(), products: [{ ...fixture,
    presentations: fixture.presentations.map(p => ({ ...p, salePrice: String(p.salePrice), availableQuantity: fixture.inventoryByStore[0].presentations.find(s => s.id === p.id).availableQuantity })) }] };
};
function setStockFields(h, action, presentationId = '2') {
  const fields = [[action === 'transfer' ? 'From store' : 'Store', '1'], ['Presentation', presentationId],
    [action === 'adjust' ? 'Actual counted quantity in this presentation' : 'Quantity in this presentation', '1']];
  if (action === 'receive') fields.push(['Cost per received package', '80']);
  if (action === 'internal') fields.push(['Received by', 'Installer'], ['Reason / job', 'Installation']);
  if (action === 'transfer') fields.push(['To store', '2']);
  if (action === 'adjust') fields.push(['Reason for adjustment', 'Counted damaged units']);
  for (const [label, value] of fields) field(h.render(), label).props.onChange({ target: { value } });
  return h.render();
}

test('package policy preserves legacy behavior and blocks base-unit aliases without affecting packages', () => {
  const { allowsMaterialDailyOperation } = loader()('app/warehouse/materials/material-operation-policy.ts');
  for (const policy of [undefined, true]) {
    assert.equal(allowsMaterialDailyOperation({ allowBaseUnitOperations: policy }, base), true);
    assert.equal(allowsMaterialDailyOperation({ allowBaseUnitOperations: policy }, { ...box, multiplier: 1 }), true);
  }
  assert.equal(allowsMaterialDailyOperation({ allowBaseUnitOperations: false }, base), false);
  assert.equal(allowsMaterialDailyOperation({ allowBaseUnitOperations: false }, { ...box, multiplier: 1 }), false);
  assert.equal(allowsMaterialDailyOperation({ allowBaseUnitOperations: false }, box), true);
});

test('new-product package policy is opt-in and saves the explicit restriction with the chosen conversion', async () => {
  let saved;
  const h = controlled('app/warehouse/materials/materials-client.tsx', 'MaterialsClient', { initial: { items: [], total: 0, page: 1, pageSize: 50 }, initialUnits: [unit, boxUnit], admin: true }, { createMaterialProduct: async body => { saved = body; return product; } });
  nodes(h.render(), e => text(e) === 'New product' && e.props?.onClick)[0].props.onClick();
  assert.equal(policyField(h.render()).props.checked, false);
  assert.equal(policyField(h.render()).props.canEnable, false);
  for (const [label, value] of [['Product name', 'Screws'], ['Base unit', '1'], ['Purchase unit', '2']]) field(h.render(), label).props.onChange({ target: { value } });
  nodes(h.render(), e => e.props?.label?.startsWith('How many'))[0].props.children.props.onChange({ target: { value: '1000' } });
  assert.equal(policyField(h.render()).props.canEnable, true);
  policyField(h.render()).props.onChange(true);
  const tree = h.render(); assert.equal(policyField(tree).props.checked, true);
  nodes(tree, e => e.type === 'form' && text(e).includes('Create product with zero stock'))[0].props.onSubmit({ preventDefault() {} }); await tick();
  assert.equal(saved.allowBaseUnitOperations, false); assert.equal(saved.purchaseMultiplier, 1000);
  assert.equal(saved.baseUnitId, 1); assert.equal(saved.purchaseUnitId, 2);
});

test('single-unit purchase cannot retain an enabled full-packages-only checkbox', () => {
  const h = controlled('app/warehouse/materials/materials-client.tsx', 'MaterialsClient', { initial: { items: [], total: 0, page: 1, pageSize: 50 }, initialUnits: [unit, boxUnit], admin: true }, {});
  nodes(h.render(), e => text(e) === 'New product' && e.props?.onClick)[0].props.onClick();
  field(h.render(), 'Base units in each purchase package').props.onChange({ target: { value: '20' } });
  policyField(h.render()).props.onChange(true);
  field(h.render(), 'Base units in each purchase package').props.onChange({ target: { value: '1' } });
  const policy = policyField(h.render()); assert.equal(policy.props.checked, false); assert.equal(policy.props.canEnable, false);
  const { MaterialPackagePolicyField } = loader()('app/warehouse/materials/material-package-policy-field.tsx');
  const markup = renderToStaticMarkup(React.createElement(MaterialPackagePolicyField, policy.props));
  assert.match(markup, /disabled/); assert.match(markup, /more than one base unit/);
});

test('material detail uses server totals and still uses physical stock to enable sales', () => {
  for (const total of [0, 100]) {
    const initial = { ...product, isSaleEnabled: false, totalBaseQuantity: total, reservedBaseQuantity: total, availableBaseQuantity: 0 };
    const h = controlled('app/warehouse/materials/material-detail-client.tsx', 'MaterialDetailClient', { initial, units: [unit, boxUnit], stores: [store], admin: true }, {});
    const tree = h.render();
    assert.ok(text(tree).includes(`On hand${total} tubeReserved${total} tubeAvailable0 tube`));
    assert.equal(nodes(tree, n => n.props?.onClick && text(n) === 'Enable sales')[0].props.disabled, total === 0);
  }
});

test('product settings persist the package restriction without changing base units or stock', async () => {
  for (const initialPolicy of [undefined, false]) {
    const initial = { ...product, allowBaseUnitOperations: initialPolicy }; let saved;
    const h = controlled('app/warehouse/materials/material-detail-client.tsx', 'MaterialDetailClient', { initial, units: [unit, boxUnit], stores: [store], admin: true }, { updateMaterialProduct: async (id, body) => { saved = { id, ...body }; return { ...initial, ...body }; } });
    nodes(h.render(), e => e.props?.onClick && text(e) === 'Product settings')[0].props.onClick();
    assert.equal(policyField(h.render()).props.checked, initialPolicy === false);
    policyField(h.render()).props.onChange(initialPolicy !== false);
    submit(h.render()); await tick();
    assert.equal(saved.allowBaseUnitOperations, initialPolicy === false); assert.equal(saved.version, product.version);
    for (const key of ['baseUnitId', 'purchaseMultiplier', 'quantity']) assert.equal(key in saved, false);
  }
  const h = controlled('app/warehouse/materials/material-detail-client.tsx', 'MaterialDetailClient', { initial: product, units: [unit, boxUnit], stores: [store], admin: false }, {});
  assert.equal(nodes(h.render(), e => e.props?.onClick && text(e) === 'Product settings').length, 0);
});

test('daily presentation selectors and preselected barcode IDs exclude base units and 1x aliases', () => {
  for (const action of ['receive', 'internal', 'transfer']) {
    const h = controlled('app/warehouse/materials/material-stock-actions.tsx', 'MaterialStockActions', { product: packagePolicyProduct(), stores: [store], action, initialPresentationId: 1, onSaved: async () => {} }, {});
    const selector = field(h.render(), 'Presentation');
    assert.deepEqual(nodes(selector, e => e.type === 'option').map(e => String(e.props.value)), ['', '2', '3']);
    assert.equal(selector.props.value, '');
  }
});

test('refreshing a changed persisted package policy updates settings before a metadata save', async () => {
  for (const initialPolicy of [undefined, true, false]) {
    const initial = { ...product, allowBaseUnitOperations: initialPolicy };
    const nextPolicy = initialPolicy === false;
    const refreshed = { ...initial, allowBaseUnitOperations: nextPolicy, version: initial.version + 1 };
    let saved;
    const h = controlled('app/warehouse/materials/material-detail-client.tsx', 'MaterialDetailClient', { initial, units: [unit, boxUnit], stores: [store], admin: true }, {
      materialProduct: async () => refreshed,
      updateMaterialProduct: async (id, body) => { saved = { id, ...body }; return { ...refreshed, ...body }; },
    }, undefined, { effects: true });
    nodes(h.render(), e => e.props?.onClick && text(e) === 'Internal use')[0].props.onClick();
    await nodes(h.render(), e => e.type?.name === 'MaterialStockActions')[0].props.onSaved();
    // Commit the product refresh and then read the next render after effects.
    h.render();
    nodes(h.render(), e => e.props?.onClick && text(e) === 'Product settings')[0].props.onClick();
    assert.equal(policyField(h.render()).props.checked, !nextPolicy);
    field(h.render(), 'Product name').props.onChange({ target: { value: 'Updated display name' } });
    submit(h.render()); await tick();
    assert.equal(saved.allowBaseUnitOperations, nextPolicy);
    assert.equal(saved.version, refreshed.version); assert.equal(saved.name, 'Updated display name');
  }
});

test('an unrelated stock refresh preserves an unsaved package-policy choice', async () => {
  for (const initialPolicy of [true, false]) {
    const initial = { ...product, allowBaseUnitOperations: initialPolicy };
    const refreshed = { ...initial, version: initial.version + 1 };
    let saved;
    const h = controlled('app/warehouse/materials/material-detail-client.tsx', 'MaterialDetailClient', { initial, units: [unit, boxUnit], stores: [store], admin: true }, {
      materialProduct: async () => refreshed,
      updateMaterialProduct: async (id, body) => { saved = body; return { ...refreshed, ...body }; },
    }, undefined, { effects: true });
    nodes(h.render(), e => e.props?.onClick && text(e) === 'Product settings')[0].props.onClick();
    policyField(h.render()).props.onChange(initialPolicy);
    nodes(h.render(), e => e.props?.onClick && text(e) === 'Internal use')[0].props.onClick();
    await nodes(h.render(), e => e.type?.name === 'MaterialStockActions')[0].props.onSaved();
    h.render();
    nodes(h.render(), e => e.props?.onClick && text(e) === 'Product settings')[0].props.onClick();
    assert.equal(policyField(h.render()).props.checked, initialPolicy);
    submit(h.render()); await tick();
    assert.equal(saved.allowBaseUnitOperations, !initialPolicy); assert.equal(saved.version, refreshed.version);
  }
});

test('daily forms reject forged and stale base-unit selections before sending inventory requests', async () => {
  for (const action of ['receive', 'internal', 'transfer']) {
    for (const invalidId of ['1', '4']) {
      const writes = [], props = { product: packagePolicyProduct(true), stores: [store, { ...store, id: 2 }], action, onSaved: async () => {} };
      const api = { receiveMaterial: async body => writes.push(body), useMaterialInternally: async body => writes.push(body), transferMaterial: async body => writes.push(body) };
      const h = controlled('app/warehouse/materials/material-stock-actions.tsx', 'MaterialStockActions', props, api);
      setStockFields(h, action, invalidId);
      h.setProps({ ...props, product: packagePolicyProduct(false) });
      submit(h.render()); await tick(); assert.equal(writes.length, 0);
      // Even a forged change event on the current select must not bypass the policy.
      field(h.render(), 'Presentation').props.onChange({ target: { value: invalidId } });
      submit(h.render()); await tick(); assert.equal(writes.length, 0);
    }
  }
});

test('full boxes and bags remain usable in daily operations with the base unit restricted', async () => {
  for (const action of ['receive', 'internal', 'transfer']) {
    for (const presentationId of ['2', '3']) {
      let saved;
      const h = controlled('app/warehouse/materials/material-stock-actions.tsx', 'MaterialStockActions', { product: packagePolicyProduct(), stores: [store, { ...store, id: 2 }], action, onSaved: async () => {} }, {
        receiveMaterial: async body => { saved = body; }, useMaterialInternally: async body => { saved = body; }, transferMaterial: async body => { saved = body; },
      });
      submit(setStockFields(h, action, presentationId)); await tick();
      assert.equal(saved.presentationId, Number(presentationId)); assert.equal(saved.quantity, 1);
    }
  }
});

test('barcode withdrawal rejects loose and 1x codes but accepts a physical package', () => {
  const { findMaterialWithdrawalPresentation } = loader()('app/warehouse/materials/material-stock-actions.tsx');
  const fixture = packagePolicyProduct();
  for (const code of ['MAT-LOOSE', 'MAT-ALIAS1']) assert.throws(() => findMaterialWithdrawalPresentation(fixture, code, 1), /package|base unit/i);
  assert.equal(findMaterialWithdrawalPresentation(fixture, 'MAT-BOX20', 1).id, 2);
  assert.equal(findMaterialWithdrawalPresentation(fixture, 'MAT-BAG5', 1).id, 3);
  assert.equal(findMaterialWithdrawalPresentation({ ...fixture, allowBaseUnitOperations: undefined }, 'MAT-LOOSE', 1).id, 1);
});

test('admin adjustments and explicit package conversions remain available for restricted materials', async () => {
  for (const action of ['adjust', 'repack']) {
    let saved;
    const h = controlled('app/warehouse/materials/material-stock-actions.tsx', 'MaterialStockActions', { product: packagePolicyProduct(), stores: [store], action, onSaved: async () => {} }, {
      adjustMaterial: async body => { saved = body; }, repackMaterial: async body => { saved = body; },
    });
    const selectedId = action === 'adjust' ? '1' : '2';
    const options = nodes(field(h.render(), 'Presentation'), e => e.type === 'option').map(e => String(e.props.value));
    assert.ok(options.includes(selectedId));
    submit(setStockFields(h, action, selectedId)); await tick();
    assert.equal(saved.presentationId, Number(selectedId)); assert.equal(saved.quantity, 1);
    if (action === 'repack') assert.equal(saved.action, 'OPEN');
  }
});

test('store batch withdrawal rejects loose counts and scans while preserving package lines and physical counts', () => {
  const inventory = policyStoreInventory();
  const { buildMaterialStoreWithdrawal, findMaterialStoreWithdrawalBarcode } = loader()('app/warehouse/stores/store-material-internal-use-client.tsx');
  for (const id of [1, 4]) assert.throws(() => buildMaterialStoreWithdrawal(inventory, { [`1:${id}`]: '1' }), /package|base unit/i);
  for (const code of ['MAT-LOOSE', 'MAT-ALIAS1']) assert.throws(() => findMaterialStoreWithdrawalBarcode(inventory, code), /package|base unit/i);
  const result = buildMaterialStoreWithdrawal(inventory, { '1:2': '1', '1:3': '2' });
  assert.deepEqual(result.lines, [{ productId: 1, presentationId: 2, quantity: 1 }, { productId: 1, presentationId: 3, quantity: 2 }]);
  assert.equal(findMaterialStoreWithdrawalBarcode(inventory, 'MAT-BAG5').presentation.id, 3);
  const { buildMaterialStoreCount } = loader()('app/warehouse/stores/material-store-inventory-client.tsx');
  const count = buildMaterialStoreCount(inventory, { '1:1': '1' });
  assert.deepEqual(count.products, [{ productId: 1, version: product.version, counts: [{ presentationId: 1, quantity: 1 }] }]);
});

test('store batch withdrawal does not render selectable loose-unit rows for package-only products', () => {
  const account = { ...customerAccount, role: { id: 2, name: 'operator' } }, auth = { ...authenticated(), user: account, revalidate: async () => account };
  const h = controlled('app/warehouse/stores/store-material-internal-use-client.tsx', 'StoreMaterialInternalUseClient', { initial: policyStoreInventory(), initialIdentity: { id: account.id, role: 'operator' } }, {}, auth);
  const tree = h.render();
  for (const name of ['Tube', 'Single-unit alias']) {
    const matches = nodes(tree, e => e.props?.['aria-label'] === `Withdraw White caulking · ${name}`);
    assert.ok(!matches.length || matches.every(e => e.props.disabled));
  }
  assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Withdraw White caulking · Box of 20')[0].props.disabled, false);
});

test('staff sales hide restricted base choices and reject scanned loose codes without adding a line', async () => {
  let writes = 0;
  const fixture = packagePolicyProduct();
  const h = controlled('app/warehouse/materials/material-sales-client.tsx', 'MaterialSalesClient', { initial: [], catalog: policyCatalogFixture(), stores: [store] }, {
    materialBarcode: async code => ({ product: fixture, presentation: fixture.presentations.find(p => p.barcode === code) }),
    createMaterialSale: async () => { writes++; return sale; },
  });
  nodes(h.render(), e => text(e) === 'New sale' && e.props?.onClick)[0].props.onClick();
  let tree = h.render();
  assert.equal(nodes(tree, e => e.props?.onClick && /^(Tube|Single-unit alias) · \$/.test(text(e))).length, 0);
  assert.equal(nodes(tree, e => e.props?.onClick && text(e) === 'Box of 20 · $100.00').length, 1);
  for (const code of ['MAT-LOOSE', 'MAT-ALIAS1']) await assert.rejects(nodes(h.render(), e => e.type?.name === 'MaterialScan')[0].props.onScan(code), /package|base unit/i);
  assert.equal(nodes(h.render(), e => e.props?.['aria-label']?.startsWith('Quantity of ')).length, 0);
  await nodes(h.render(), e => e.type?.name === 'MaterialScan')[0].props.onScan('MAT-BOX20');
  tree = h.render(); assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Quantity of White caulking Box of 20')[0].props.value, 1);
  assert.equal(writes, 0);
});

test('customer catalog presents only full packages when base operations are disabled', () => {
  const h = controlled('app/materials/materials-catalog-client.tsx', 'MaterialsCatalogClient', { initial: policyCatalogFixture() }, {});
  let tree = h.render();
  const selector = nodes(tree, e => e.props?.['aria-label'] === 'Package for White caulking')[0];
  assert.deepEqual(nodes(selector, e => e.type === 'option').map(e => String(e.props.value)), ['2', '3']);
  nodes(tree, e => e.props?.onClick && text(e) === 'Add to cart')[0].props.onClick();
  tree = h.render(); assert.equal(nodes(tree, e => e.props?.['aria-label'] === 'Quantity for White caulking Box of 20')[0].props.value, 1);
});

(async () => {
  // LAN HTTP exposes getRandomValues, but not the secure-context randomUUID API.
  const originalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  const { webcrypto } = require('node:crypto');
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { getRandomValues: values => webcrypto.getRandomValues(values) } });
  try {
    for (const { name, run } of tests) { await run(); process.stdout.write(`PASS ${name}\n`); }
    process.stdout.write(`${tests.length} material frontend checks passed (LAN HTTP crypto).\n`);
  } finally {
    if (originalCrypto) Object.defineProperty(globalThis, 'crypto', originalCrypto);
    else delete globalThis.crypto;
  }
})().catch(error => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1; });
