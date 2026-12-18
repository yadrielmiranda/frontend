// Render the order route, summary, delivery and extras against in-memory responses.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const root = path.resolve(__dirname, '../src');
const empty = () => null;
const ui = new Proxy({}, { get: () => ({ children }) => React.createElement('div', null, children) });
let actor, order, locale, readOrder, readInstallation, paymentProps;
const mocks = {
  'next/navigation': { notFound: () => { throw Error('NOT_FOUND'); }, useRouter: () => ({}) },
  'next/link': { __esModule: true, default: ({ href, children }) => React.createElement('a', { href }, children) },
  '@/contexts/PortalLanguageContext': { usePortalLanguage: () => ({ locale }) },
  '@/lib/session': { getCurrentUser: async () => actor },
  '@/app/api/orders.api': { getOrder: id => readOrder(id) },
  '@/app/api/_base': { isApiError: error => Boolean(error.status) },
  '@/app/api/installations.api': { getEstimateInstallation: id => readInstallation(id) },
  '@/app/api/global-parameters.api': { getGlobalParameters: () => assert.fail('The order must not fetch global card rates') },
  '@/components/payments/use-payment-quote': { usePaymentQuote: request => ({
    quote: null, loading: Boolean(request), error: null, refresh() {},
  }) },
  '@/components/estimates/estimate-payment-card': { EstimatePaymentCard: props => {
    paymentProps = props;
    const { EstimatePaymentCard } = load(path.join(root, 'components/estimates/estimate-payment-card.tsx'));
    return React.createElement(EstimatePaymentCard, props);
  } },
  './client-delivery-review': { ClientDeliveryReview: empty },
  '@/components/orders/order-installation-panel': { OrderInstallationPanel: ({ initialJob }) => initialJob.marker },
};
const cache = new Map();
function load(file) {
  if (cache.has(file)) return cache.get(file);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const out = {};
  cache.set(file, out);
  new Function('require', 'exports', code)(id => {
    if (id in mocks) return mocks[id];
    if (id.startsWith('@/app/api/')) return {};
    if (id.startsWith('@/components/ui/')) return ui;
    if (id.startsWith('@/components/') && !id.startsWith('@/components/orders/') && id !== '@/components/promotions/promotion-price' &&
        !['@/components/payments/payment-schedule', '@/components/payments/installment-selection',
          '@/components/payments/custom-payment-amount'].includes(id)) return new Proxy({}, { get: () => empty });
    if (!id.startsWith('@/') && !id.startsWith('.')) return require(id);
    const base = id.startsWith('@/') ? path.join(root, id.slice(2)) : path.resolve(path.dirname(file), id);
    return load(fs.existsSync(base + '.ts') ? base + '.ts' : base + '.tsx');
  }, out);
  return out;
}

const page = load(path.join(root, 'app/orders/[id]/page.tsx')).default;
const render = async () => renderToStaticMarkup(await page({ params: Promise.resolve({ id: '43' }) }));
const operator = { id: 5, role: { name: 'operator' } };
const summary = { status: 'SCHEDULED', quoteStatus: 'APPROVED', installationTotal: '1500',
  permitIncluded: true, permitFee: '450', cityFee: null,
  amounts: { installationTotal: '1500.00', permitFee: '450.00', cityFee: null } };
const job = { id: 54, status: summary.status };
const schedule = { rows: [], total: '3000', paid: '2900', balance: '100', canRelease: true };

async function main() {
  actor = operator;
  order = { id: 43, idEst: 37, userId: 7, user: { role: { name: 'client' } }, date: '2026-03-06',
    status: { name: 'Preparing for pickup' }, fulfillmentMethod: 'UNDECIDED', paymentSchedule: schedule,
    orderMaterialAmounts: {
      customer: false, beforePromotion: '1234.56', promotionDiscount: '34.56', beforeDiscount: '1200.00',
      manualNetDiscount: '100.00', subtotal: '1100.00', taxPercent: '6.50', taxAmount: '71.50', total: '1171.50',
    },
    estimate: { id: 37, idUser: 7, taxRate: '0', taxAmount: '0', installationJob: job, installationSummary: summary } };
  readOrder = async () => order;
  readInstallation = () => assert.fail('An operator must not request another account’s installation');
  for (locale of ['en', 'es']) {
    const html = await render();
    assert.match(html, locale === 'en' ? /Installation scheduled/ : /Instalación programada/);
    assert.match(html, /\$1,234\.56.*\$34\.56.*\$100\.00.*\$1,100\.00/);
    assert.match(html, locale === 'en' ? /Sales Tax \(6\.50%\)/ : /Impuesto sobre las ventas \(6\.50%\)/);
    assert.match(html, /\$71\.50.*\$1,171\.50/);
    assert.match(html, /\$1,500\.00/);
    assert.match(html, /\$450\.00/);
    assert.match(html, locale === 'en' ? /City Fee.*Pending/ : /Tasa municipal.*Pendiente/);
    assert.match(html, locale === 'en' ? /Delivery included with installation/ : /Entrega incluida con la instalación/);
    assert.match(html, locale === 'en' ? /Payment Status/ : /Estado de los pagos/);
    assert.match(html, /\$100\.00/);
    assert.match(html, /href="\/orders\/43\/edit"/);
    assert.match(html, /href="\/estimates\/37"/);
    assert.doesNotMatch(html, /\/installations\/|Calculate delivery|Calcular entrega|Choose how to receive/);
    assert.equal(paymentProps.installationJob, null);
    assert.equal('cardSurchargeFraction' in paymentProps, false);
    assert.equal(paymentProps.paymentSchedule, schedule);
    assert.equal(paymentProps.canRecordManualPayment, false);
  }
  locale = 'en';
  order.estimate.installationJob = { ...job, status: 'COMPLETED' };
  assert.match(await render(), /Installed · Balance due/);
  order.estimate.installationJob = { ...job, status: 'INSTALLATION_PAYMENT_PENDING' };
  assert.match(await render(), /Awaiting required installments/);
  order.estimate.installationJob = job;
  order.estimate.installationSummary = { ...summary,
    amounts: { installationTotal: '1300.00', permitFee: '425.00', cityFee: null } };
  const discounted = await render();
  assert.match(discounted, /\$1,300\.00.*\$425\.00.*City Fee.*Pending/);
  assert.doesNotMatch(discounted, /\$1,500\.00|\$450\.00/);
  order.estimate.installationSummary = { ...summary, installationTotal: null, quoteStatus: null,
    amounts: { ...summary.amounts, installationTotal: null } };
  assert.match(await render(), /Installation total.*Pending/);
  order.status.name = 'Delivered';
  assert.match(await render(), /Add extra charge/);
  order.status.name = 'Preparing for pickup';
  order.estimate.installationSummary = null;
  assert.match(await render(), /Delivery included with installation/);
  order.estimate.installationJob = { ...job, status: 'CANCELED' };
  assert.match(await render(), /Installation canceled.*Calculate delivery/);
  order.status.name = 'Delivered';
  assert.doesNotMatch(await render(), /Add extra charge/);
  order.status.name = 'Preparing for pickup';
  order.estimate.installationJob = null;
  assert.match(await render(), /Not included.*Calculate delivery/);
  order.estimate.installationSummary = summary;
  assert.match(await render(), /Delivery included with installation/);
  order.estimate.installationJob = job;

  const full = { ...job, marker: 'full installation panel', payments: [], quotes: [] };
  readInstallation = async id => { assert.equal(id, 37); return full; };
  for (actor of [{ id: 1, role: { name: 'admin' } }, { id: 7, role: { name: 'client' } },
    { id: 8, role: { name: 'dealer' } }, operator]) {
    order.estimate.idUser = actor === operator ? operator.id : 7;
    const html = await render();
    assert.match(html, /full installation panel.*Delivery included with installation/);
    assert.doesNotMatch(html, /Calculate delivery|Choose how to receive/);
    assert.equal(paymentProps.installationJob, full);
  }
  readInstallation = async () => { throw Error('installation failed'); };
  await assert.rejects(render, /installation failed/);
  readOrder = async () => { throw Object.assign(Error('private order'), { status: 403 }); };
  await assert.rejects(render, /NOT_FOUND/);
  console.log('PASS order installation access, commercial summary, delivery, extra charges and retained payment plan');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
