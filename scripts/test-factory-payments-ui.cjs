// Exercise the real page guards and rendered financial controls without a database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { createTable, getCoreRowModel, getFilteredRowModel } = require('@tanstack/react-table');
const sourceRoot = path.resolve(__dirname, '../src');
let currentUser = null;
let financialReads = 0;
let locale = 'en';
let renderedTable;
const orderList = [{ number: 'ORD-1', poNumber: 'PO-12', status: { name: 'Pending' }, estimate: { name: 'Project East' }, user: { username: 'Pending' } }];
const manufacturers = [{ id: 4, name: 'Example manufacturer', active: true, isDefault: true }];
const baseOrder = {
  orderId: 1, orderNumber: 'ORD-1', orderDate: '2026-11-09T00:00:00.000Z', projectName: 'Sample project',
  poNumber: '294137', imported: true, manufacturer: null, accountId: null, version: null,
  factoryTotal: '40000.00', importedTotal: '40000.00', sourceCostChanged: false,
  paid: '41001.27', remaining: '-1001.27', status: 'CREDIT',
};
const list = {
  rows: [baseOrder, { ...baseOrder, orderId: 2, orderNumber: 'ORD-2', projectName: 'Awaiting import',
    imported: false, factoryTotal: null, importedTotal: null, paid: '0.00', remaining: null, status: 'PENDING_IMPORT' }],
  total: 2, page: 1, pageSize: 25,
  summary: { factoryTotal: '40000.00', paid: '41001.27', remaining: '0.00', credit: '1001.27' },
};
const children = ({ children }) => React.createElement(React.Fragment, null, children);
const Button = ({ children, asChild, variant, size, ...props }) => asChild ? children : React.createElement('button', props, children);
const Dialog = ({ open, children }) => open ? React.createElement(React.Fragment, null, children) : null;
const ui = {
  Button, Input: props => React.createElement('input', props), Dialog,
  DialogContent: children, DialogTitle: children, DialogDescription: children, DialogFooter: children, DialogHeader: children,
};
const api = new Proxy({
  getFactoryManufacturers: async () => { financialReads++; return manufacturers; },
  getFactoryPaymentOrders: async () => { financialReads++; return list; },
}, { get(target, key) { return key in target ? target[key] : () => { throw new Error(`Unexpected API call: ${String(key)}`); }; } });
const mocks = {
  'next/navigation': { notFound: () => { throw new Error('NOT_FOUND'); } },
  'next/link': { __esModule: true, default: ({ children, href }) => React.createElement('a', { href }, children) },
  'lucide-react': new Proxy({}, { get: () => () => null }),
  sonner: { toast: {} },
  '@/lib/session': { getCurrentUser: async () => currentUser },
  '@/app/api/factory-payments.api': api,
  '@/app/api/orders.api': { getOrders: async () => orderList },
  '@/contexts/PortalLanguageContext': { usePortalLanguage: () => ({ locale }) },
  '@/components/data-table': { DataTable: props => { renderedTable = props; return null; } },
};
const cache = new Map();
function load(relative) {
  const filename = path.resolve(sourceRoot, relative);
  if (cache.has(filename)) return cache.get(filename);
  const output = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const exported = {};
  cache.set(filename, exported);
  new Function('require', 'exports', output)(id => {
    if (id in mocks) return mocks[id];
    if (id === 'react' || id === 'react/jsx-runtime' || id === '@tanstack/react-table') return require(id);
    if (id.startsWith('@/components/ui/')) return ui;
    const resolved = id.startsWith('@/') ? path.join(sourceRoot, id.slice(2)) : path.resolve(path.dirname(filename), id);
    for (const extension of ['.ts', '.tsx']) if (fs.existsSync(resolved + extension)) return load(path.relative(sourceRoot, resolved + extension));
    throw new Error(`Unexpected dependency: ${id}`);
  }, exported);
  return exported;
}
function checkOrderStatuses() {
  const { OrdersClient } = load('app/orders/orders-client.tsx');
  const appointment = '2026-12-18T15:00:00.000Z';
  const delivery = { type: 'STANDARD', status: 'SCHEDULED', scheduledFor: appointment };
  const ready = { ...orderList[0], estimate: { number: 'EST-1', name: 'Test' },
    status: { name: 'Ready to pick up' }, fulfillmentMethod: 'COMPANY_DELIVERY' };
  const canceled = { ...delivery, status: 'CANCELED' };
  const early = (name, choice, extra = {}) => ({
    ...ready, status: { name }, fulfillmentMethod: 'UNDECIDED',
    estimateFulfillment: choice ? { choice } : null, ...extra,
  });
  const pickup = early('Pending', 'PICKUP');
  const shipping = early('In production', 'DELIVERY');
  const installation = early('In production', 'INSTALLATION', { estimate: { installationJob: { status: 'MATERIAL_PAID' } } });
  const releaseDue = early('Awaiting release', 'PICKUP', { materialReleasePaymentStatus: 'DUE' });
  const releaseReview = early('Awaiting release', 'DELIVERY', { materialReleasePaymentStatus: 'REVIEW' });
  const data = [
    { ...ready, deliveries: [canceled, delivery] },
    { ...ready, fulfillmentMethod: 'CUSTOMER_PICKUP', deliveries: [canceled] },
    { ...ready, deliveries: [{ ...delivery, status: 'PAYMENT_DUE' }] },
    { ...ready, deliveries: [{ ...delivery, type: 'PRE_DELIVERY', status: 'READY_TO_SCHEDULE' }] },
    { ...ready, fulfillmentMethod: 'FACTORY_PICKUP' },
    { ...ready, estimate: { ...ready.estimate, installationJob: { status: 'SCHEDULED' } },
      fulfillmentMethod: 'INSTALLATION_DELIVERY', deliveries: [{ type: 'INSTALLATION_OVERRIDE', status: 'READY_TO_SCHEDULE' }] },
    { ...ready, status: { name: 'Delivered' }, deliveries: [{ ...delivery, status: 'COMPLETED' }, { ...delivery, type: 'REDELIVERY' }] },
    { ...ready, fulfillmentMethod: 'UNDECIDED', estimateFulfillment: { choice: 'DELIVERY' } },
    { ...ready, status: { name: 'Awaiting release' }, paymentAnchor: 'estimate-payment', materialReleasePaymentStatus: 'DUE' },
    { ...ready, status: { name: 'In production' } },
    { ...ready, fulfillmentMethod: 'INSTALLATION_DELIVERY', deliveries: [{ type: 'INSTALLATION_OVERRIDE', status: 'PAYMENT_DUE' }] },
    { ...ready, status: { name: 'Awaiting release' }, paymentAnchor: 'estimate-payment', materialReleasePaymentStatus: null },
    { ...ready, status: { name: 'Awaiting release' }, paymentAnchor: null, materialReleasePaymentStatus: 'REVIEW' },
    { ...ready, status: { name: 'Awaiting release' }, paymentSchedule: { canRelease: false, refundReviewPending: true } },
    pickup, shipping, installation, releaseDue, releaseReview,
  ];
  const original = JSON.stringify(data);
  for (const role of ['admin', 'operator', 'dealer', 'client']) {
    const staff = role === 'admin' || role === 'operator';
    for (const language of ['en', 'es']) {
      locale = language;
      renderToStaticMarkup(React.createElement(OrdersClient, {
        initialOrders: data, currentUserRole: role, currentUserId: 1, canEdit: staff, canViewFinancials: staff,
      }));
      const { columns, filters } = renderedTable;
      const option = (id, value) => filters.find(f => f.columnId === id).options.find(o => o.value === value)?.label;
      const status = staff ? 'Ready to pick up' : 'Materials ready';
      const badge = locale === 'en' ? status : staff ? 'Lista para recoger' : 'Materiales listos';
      const scheduled = locale === 'en' ? 'Delivery scheduled' : 'Entrega programada';
      assert.equal(option('status_name', status), badge);
      assert.equal(option('pickupDelivery', 'Delivery scheduled'), scheduled);
      assert.equal(option('pickupDelivery', 'Delivery needs review'), locale === 'en' ? 'Delivery needs review' : 'Entrega por revisar');
      const filtered = columnFilters => createTable({
        columns, data, state: { columnFilters }, getCoreRowModel: getCoreRowModel(), getFilteredRowModel: getFilteredRowModel(),
      }).getFilteredRowModel().rows.map(r => r.original);
      assert.deepEqual(filtered([{ id: 'status_name', value: status }, { id: 'pickupDelivery', value: 'Delivery scheduled' }]), [data[0]]);
      assert.equal(filtered([{ id: 'status_name', value: 'Ready to pick up' }]).includes(data[0]), staff);
      const fulfillment = columns.find(c => c.id === 'pickupDelivery');
      const cell = (column, original) => renderToStaticMarkup(React.createElement(column.cell, { row: { original } }));
      assert.ok(cell(columns.find(c => c.accessorKey === 'status.name'), data[0]).includes(badge));
      assert.ok(cell(fulfillment, data[0]).includes(scheduled));
      assert.ok(cell(fulfillment, data[0]).includes(appointment));
      for (const row of data.slice(1)) assert.doesNotMatch(cell(fulfillment, row), /<time/);
      assert.deepEqual(data.map(fulfillment.accessorFn), [
        'Delivery scheduled', 'Customer pickup', 'Delivery payment pending', 'Delivery awaiting scheduling', 'Factory pickup',
        'Delivery with installation', 'Delivery completed', 'Delivery selected on estimate', 'Payment pending', '—',
        'Delivery needs review', '—', 'Payment under review', '—',
        'Pickup selected on estimate', 'Delivery selected on estimate', 'Delivery with installation', 'Payment pending', 'Payment under review',
      ]);
      assert.deepEqual(filtered([{ id: 'pickupDelivery', value: 'Payment pending' }]), [data[8], releaseDue]);
      assert.deepEqual(filtered([{ id: 'pickupDelivery', value: 'Payment under review' }]), [data[12], releaseReview]);
      assert.ok(cell(fulfillment, data[12]).includes(locale === 'es' ? 'Pago en revisión' : 'Payment under review'));
      for (const [choice, label, translated, rows] of [
        ['PICKUP', 'Pickup selected on estimate', 'Recogida elegida en el estimado', [pickup, releaseDue]],
        ['DELIVERY', 'Delivery selected on estimate', 'Entrega elegida en el estimado', [data[7], shipping, releaseReview]],
        ['INSTALLATION', 'Delivery with installation', 'Entrega con instalación', [data[5], installation]],
      ]) {
        const localized = locale === 'es' ? translated : label;
        assert.equal(option('pickupDelivery', label), localized);
        assert.deepEqual(filtered([{ id: 'pickupDelivery', value: label }]), rows);
        for (const row of rows) assert.ok(cell(fulfillment, row).includes(localized));
        for (const stage of ['Pending', 'In production', 'Awaiting release']) {
          assert.equal(fulfillment.accessorFn(early(stage, choice)), label);
        }
        assert.equal(fulfillment.accessorFn(early('Canceled', choice)), '—');
      }
      assert.ok(cell(fulfillment, releaseDue).includes(locale === 'es' ? 'Pago pendiente' : 'Payment pending'));
      assert.ok(cell(fulfillment, releaseReview).includes(locale === 'es' ? 'Pago en revisión' : 'Payment under review'));
      assert.equal(fulfillment.accessorFn(early('In production', null)), '—');
      assert.equal(fulfillment.accessorFn(early('Pending', null, { estimate: { installationSummary: { status: 'APPROVED' } } })),
        'Delivery with installation');
      for (const installationJob of [{ status: 'CANCELED' }, { status: 'APPROVED', canceledAt: appointment }]) {
        assert.equal(fulfillment.accessorFn({ ...installation, estimate: { installationJob } }), '—');
      }
      assert.equal(fulfillment.accessorFn({ ...data[0], estimateFulfillment: { choice: 'PICKUP' } }), 'Delivery scheduled');
    }
  }
  assert.equal(JSON.stringify(data), original);
  locale = 'en';
  console.log('PASS: independent order and delivery columns and filters across four roles and both languages.');
}
async function main() {
  checkOrderStatuses();
  const page = load('app/orders/factory-payments/page.tsx').default;
  const ordersPage = load('app/orders/page.tsx').default;
  for (const role of [null, 'client', 'dealer', 'operator', 'technician']) {
    currentUser = role ? { id: 1, role: { name: role } } : null;
    financialReads = 0;
    await assert.rejects(page, /NOT_FOUND/);
    assert.equal(financialReads, 0, `${role} must not read manufacturer balances`);
    if (role) assert.doesNotMatch(renderToStaticMarkup(await ordersPage({ searchParams: Promise.resolve({}) })), /factory-payments/);
  }
  currentUser = { id: 1, role: { name: 'admin' } };
  financialReads = 0;
  const html = renderToStaticMarkup(await page());
  assert.equal(financialReads, 2);
  assert.match(renderToStaticMarkup(await ordersPage({ searchParams: Promise.resolve({}) })), /href="\/orders\/factory-payments"/);
  const englishColumns = renderedTable.columns.map(col => col.id ?? col.accessorKey);
  locale = 'es';
  const orderHtml = renderToStaticMarkup(await ordersPage({ searchParams: Promise.resolve({ po: 'pending' }) }));
  assert.match(orderHtml, /Órdenes/);
  assert.match(orderHtml, /Pagos a fábrica/);
  assert.equal(renderedTable.locale, 'es');
  assert.deepEqual(renderedTable.columns.map(col => col.id ?? col.accessorKey), englishColumns);
  const getFilter = id => renderedTable.filters.find(filter => filter.columnId === id);
  assert.deepEqual(getFilter('status_name').options, [{ label: 'Pendiente', value: 'Pending' }]);
  assert.deepEqual(getFilter('user_username').options, [{ label: 'Pending', value: 'Pending' }]);
  assert.deepEqual(renderedTable.initialColumnFilters, [{ id: 'poNumber', value: 'pending' }]);
  assert.equal(renderedTable.data[0].estimate.name, 'Project East');
  currentUser = { id: 4, role: { name: 'client' } };
  const customerHtml = renderToStaticMarkup(await ordersPage({ searchParams: Promise.resolve({ po: 'pending' }) }));
  assert.doesNotMatch(customerHtml, /factory-payments/);
  assert.equal(getFilter('poNumber'), undefined);
  assert.equal(getFilter('user_username'), undefined);
  assert.deepEqual(renderedTable.initialColumnFilters, []);
  locale = 'en';
  assert.match(html, /Credit balance/);
  assert.match(html, /-\$1,001\.27/, 'Credit must not be clamped to zero');
  assert.match(html, /Pending PO import/);
  const awaiting = html.slice(html.indexOf('ORD-2'), html.indexOf('</tr>', html.indexOf('ORD-2')));
  assert.match(awaiting, /—/, 'Unknown factory cost and balance must remain unknown');
  assert.doesNotMatch(html, /type="file"|surcharge|total amount|add po/i);
  const { PaymentDialog } = load('app/orders/factory-payments/payment-dialog.tsx');
  const form = order => renderToStaticMarkup(React.createElement(PaymentDialog, { order, manufacturers, onClose() {}, onSaved() {} }));
  const eligible = { ...baseOrder, paid: '0.00', remaining: '40000.00', status: 'UNPAID' };
  const enabled = form(eligible);
  assert.match(enabled, /Amount \(USD\)/);
  assert.match(enabled, /Invoice number/);
  assert.doesNotMatch(enabled, /type="file"|surcharge|total amount/i);
  assert.match(enabled, /<button type="submit">Record payment<\/button>/);
  for (const blocked of [{ ...eligible, imported: false }, { ...eligible, sourceCostChanged: true }]) {
    assert.match(form(blocked), /<button type="submit" disabled="">Record payment<\/button>/);
  }
  const { factoryMoney, factoryDate, newFactoryPaymentRequestId } = load('lib/factory-payments.ts');
  assert.equal(factoryMoney(null), '—');
  assert.equal(factoryMoney('0.00'), '$0.00');
  assert.equal(factoryDate('2026-11-09'), '11/09/2026');
  const fallbackId = newFactoryPaymentRequestId({ getRandomValues: bytes => { bytes.fill(255); return bytes; } });
  assert.match(fallbackId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    'HTTP local installations without randomUUID must still generate UUIDv4 payment IDs');
  assert.equal(newFactoryPaymentRequestId({ randomUUID: () => 'provided-id' }), 'provided-id');
  assert.throws(() => newFactoryPaymentRequestId({}), /Could not prepare the payment/);
  console.log('PASS: Factory Payments is admin-only; unknown balances and credit render correctly; payment fields are data-only; unimported or changed PO totals block registration.');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
