// Run: node --test scripts/test-installations-language.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const root = path.resolve(__dirname, "../src");
const jsx = (type, props, key) => ({ type, props, key });
const ui = new Proxy({}, { get: (_, name) => name });

function load(filename, mocks = {}) {
  const code = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    fileName: filename,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  new Function("require", "exports", code)(id => {
    if (id in mocks) return mocks[id];
    if (id === "react/jsx-runtime") return { jsx, jsxs: jsx };
    if (id === "next/link") return { default: "Link" };
    if (id === "@/lib/use-quote-review") return load(path.join(root, "lib/use-quote-review.ts"), mocks);
    if (id === "lucide-react" || id.startsWith("@/components/")) return ui;
    if (id.startsWith("@/lib/")) return load(path.join(root, id.slice(2) + ".ts"));
    if (id.startsWith("./")) return load(path.resolve(path.dirname(filename), id + ".ts"));
    throw new Error("Unexpected dependency: " + id);
  }, exports);
  return exports;
}

function descendants(node) {
  if (Array.isArray(node)) return node.flatMap(descendants);
  if (node && typeof node === "object") return [node, ...descendants(node.props.children)];
  return node == null ? [] : [node];
}

const flow = load(path.join(root, "lib/installation-flow.ts"));
const { EstimateRevisionDialog } = load(path.join(root, "components/estimates/estimate-revision-dialog.tsx"), { "./estimate-revision-summary": ui });
const { EstimateRevisionSummary } = load(path.join(root, "components/estimates/estimate-revision-summary.tsx"));
function detailRenderer(props, api, {
  refresh, onError = assert.fail, renderMeasurement = false,
  file = "app/installations/[id]/installation-detail-client.tsx", component = "InstallationDetailClient",
} = {}) {
  const states = [], effects = [];
  let index, pending, dirty, editorKey;
  const { [component]: Component } = load(path.join(root, file), {
    "@/contexts/PortalLanguageContext": { usePortalLanguage: () => ({ locale: props.locale }) },
    "next/navigation": { useRouter: () => ({ refresh }) },
    sonner: { toast: { success() {}, error: onError } },
    "@/app/api/_base": { isApiError: error => error instanceof Error && typeof error.status === "number" },
    "@/app/api/installations.api": api,
    ...(renderMeasurement ? {
      "@/components/estimates/material-revisions/piece-values": load(path.join(root, "components/estimates/material-revisions/piece-values.ts")),
      "@/components/estimates/estimate-revision-summary": load(path.join(root, "components/estimates/estimate-revision-summary.tsx")),
      "@/components/estimates/piece-dimension-description": load(path.join(root, "components/estimates/piece-dimension-description.ts")),
    } : {}),
    "@/app/api/payments.api": {},
    "@/lib/use-address-confirmation": { useAddressConfirmation: () => ({}) },
    "./estimate-revision-dialog": ui,
    "./order-payment-section": ui,
    react: {
      useRef(value) { return states[index++] ??= { current: value }; },
      useEffect(run, deps) {
        const key = index++, previous = effects[key];
        if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
          pending.push(() => {
            previous?.cleanup?.();
            effects[key] = { deps, cleanup: run() };
          });
        }
      },
      useMemo(calculate, deps) {
        const key = index++, previous = states[key];
        if (!previous || !deps || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
          states[key] = { value: calculate(), deps };
        }
        return states[key].value;
      },
      useCallback(callback, deps) {
        const key = index++, previous = states[key];
        if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) states[key] = { callback, deps };
        return states[key].callback;
      },
      useState(initial) {
        const key = index++;
        if (!(key in states)) states[key] = typeof initial === "function" ? initial() : initial;
        return [states[key], value => {
          const next = typeof value === "function" ? value(states[key]) : value;
          if (!Object.is(next, states[key])) { states[key] = next; dirty = true; }
        }];
      },
    },
  });
  return updates => {
    Object.assign(props, updates);
    let tree, measurement, count = 0;
    do {
      assert.ok(++count < 10, "Installation detail effects settle");
      index = 0; pending = []; dirty = false;
      tree = Component({ services: [], returnHref: "/installations", ...props });
      if (renderMeasurement) {
        const editor = descendants(tree).find(node => node?.type?.name === "MeasurementEditor");
        if (editor?.key !== editorKey) {
          editorKey = editor?.key;
          states.length = index;
        }
        measurement = editor && editor.type(editor.props);
      }
      pending.forEach(run => run());
    } while (dirty);
    const nodes = descendants(tree);
    if (renderMeasurement) nodes.editor = descendants(measurement);
    return nodes;
  };
}

test("switching languages in a job preserves appointment notes and the response sent to the API", () => {
  const calls = [];
  const initialJob = {
    id: 7, estimateId: 12, status: "MEASUREMENT_SCHEDULED", requestedAt: "2026-01-01",
    measurements: [], quotes: [], payments: [], permit: null,
    estimate: { idUser: 4, number: "EST-8", customerFirstName: "April", customerLastName: "Green", user: { role: { name: "client" } } },
    appointments: [{ id: 31, type: "REMEASUREMENT", status: "PROPOSED", startsAt: "2026-02-02T18:00:00Z", note: "Use the side door" }],
  };
  const render = detailRenderer({ initialJob, userId: 4, userRole: "client", locale: "en" }, {
    async respondInstallationAppointment(...args) { calls.push(args); return initialJob; },
  });
  const english = render();
  assert.ok(english.includes("Appointments"));
  const note = "I prefer Friday / después de las tres";
  english.find(node => node?.props?.placeholder === "Optional response").props.onChange({ target: { value: note } });
  const spanish = render({ locale: "es" });
  assert.ok(spanish.includes("Citas"));
  assert.ok(spanish.includes("Use the side door"));
  assert.ok(spanish.includes("April"));
  assert.equal(spanish.find(node => node?.props?.placeholder === "Respuesta opcional").props.value, note);
  spanish.find(node => node?.type === "Button" && node.props.children === "Aceptar la fecha").props.onClick();
  assert.deepEqual(calls, [[31, "ACCEPT", note]]);
});

test("all installation stages and revision reasons have English and Spanish labels", () => {
  for (const status of flow.INSTALLATION_JOB_STATUSES) {
    for (const reason of ["FIELD_CHANGE", "PERMIT_REVISION", "DEALER_MEASUREMENTS", "REMEASUREMENT"]) {
      const english = flow.installationStageLabelFromStatus(status, reason, "en");
      const spanish = flow.installationStageLabelFromStatus(status, reason, "es");
      assert.ok(english && spanish, status);
      assert.notEqual(spanish, english, status);
    }
  }
});

function paidInstallation({ order = false, plan = true, allowed, block = null, status } = {}) {
  return {
    id: 7, estimateId: 12, requestedAt: "2026-01-01", status: status ?? (order ? "SCHEDULED" : "MATERIAL_PAYMENT_PENDING"),
    measurements: [], quotes: [], appointments: [], permit: null,
    payments: [{ type: "INSTALLATION_DEPOSIT", status: "PAID", baseAmount: 250 }],
    depositSummary: { hasDepositCredit: true, hasNetDeposit: true, netDeposit: "250.00",
      depositCredited: "250.00", installationCredited: "0.00" },
    estimate: {
      idUser: 4, number: "EST-8", user: { role: { name: "client" } },
      status: { name: order ? "Ordered" : "Active" },
      order: order ? { id: 18, status: { name: "Delivered" }, deliveries: [] } : null,
      paymentPlanSnapshot: plan ? { version: 1 } : null,
    },
    installationPaymentReadiness: order ? { schedule: true, start: true } : undefined,
    canCancelPaidInstallation: allowed,
    paidInstallationCancellationBlock: block,
  };
}

for (const locale of ["en", "es"]) {
  const es = locale === "es";
  const cancel = es ? "Cancelar instalación" : "Cancel installation";
  const button = nodes => nodes.find(n => n?.type === "Button" && n.props.children === cancel);
  const reason = nodes => nodes.find(n => n?.props?.placeholder === (es ? "Motivo de la cancelación" : "Cancellation reason"));
  const dialog = nodes => nodes.find(n => n?.type === "DeleteConfirmationDialog" && n.props.confirmText === cancel);
  const text = nodes => nodes.filter(n => typeof n === "string").join(" ");
  const notice = nodes => text(nodes.filter(n => n?.props?.role === "status").flatMap(descendants));
  const blockedPrefix = es ? /No se puede cancelar la instalación/i : /Installation cannot be canceled/i;
  const assertNoCancellation = nodes => {
    assert.equal(button(nodes), undefined);
    assert.equal(reason(nodes), undefined);
    assert.equal(dialog(nodes), undefined);
    assert.doesNotMatch(text(nodes), /will continue with materials only|seguirá solo con los materiales/i);
  };

  const permit = { id: 61, status: "SUBMITTED", permitFeeSnapshot: "1500", cityFee: null, notes: "Staff memo" };
  const savePermit = nodes => nodes.find(n => n?.type === "Button" && n.props.children === (es ? "Guardar permiso" : "Save permit"));
  const historyMessage = es ? /permiso son solo de consulta/ : /Permit information is read-only/;

  const proposed = { id: 21, type: "REMEASUREMENT", status: "PROPOSED", startsAt: "2026-02-02T18:00:00Z", note: "Side door" };
  const activeJob = { ...paidInstallation({ status: "MEASUREMENT_SCHEDULING" }), appointments: [proposed] };
  const canceledJob = { ...activeJob, status: "CANCELED", appointments: [{ ...proposed, status: "CANCELED" }] };
  const response = nodes => nodes.find(n => n?.type === "Button" && n.props.children === (es ? "Solicitar otra fecha" : "Request reschedule"));
  const start = nodes => nodes.find(n => n?.props?.id === "installation-appointment-start");
  const conflict = message => Object.assign(new Error(message), { status: 409 });

  const quote = { id: 28, version: 2, lines: [], total: 297, needsRecalculation: true };
  const pending = { ...paidInstallation({ status: "CUSTOMER_APPROVAL_PENDING" }), quoteReviewToken: "review-1",
    quotes: [{ ...quote, status: "PENDING_CUSTOMER_APPROVAL" }] };
  const decisionButton = (nodes, approve = true) => nodes.find(node => node?.type === "Button" &&
    node.props.children === (approve ? (es ? "Aprobar" : "Approve") : (es ? "Rechazar" : "Reject")));
  const comment = nodes => nodes.find(n => n?.type === "Textarea" &&
    /Approval or rejection comment|Comentario sobre la aprobación|Optional response|Respuesta opcional|Optional comment|Comentario opcional/.test(n.props.placeholder));
  const closedQuote = "This installation was canceled. Its quote and measurements are read-only.";
  const updatedQuote = "This quote has been updated since you opened it. Please review the latest version before approving or rejecting it.";
  const readOnly = es ? /cotización y las medidas son solo de consulta/ : /quote and measurements are read-only/;
  const reviewMessage = es ? /Revisa la versión actualizada/ : /review the latest version/;
  const replaceLabel = es ? "Reemplazar pieza" : "Replace Piece";
  const restoreLabel = es ? "Restaurar pieza" : "Restore Piece";
  const updateLabel = es ? "Actualizar pieza medida" : "Update measured Piece";
  const action = (nodes, label) => nodes.find(n => n?.type === "Button" && descendants(n).includes(label));
  function measurementView() {
    const job = paidInstallation({ status: "QUOTE_DRAFT" });
    job.estimate.user.role.name = "dealer";
    job.estimate.pieces = [{
      id: 15, mark: "W1", qty: 2, width: "40", height: "70", idSyst: 100, idConf: 1, idProd: 1,
      prod: { name: "Window" }, syst: { name: "Series 100" },
      conf: { conf: "O", fixedPanelCount: 1, requiresWidth: true, requiresHeight: true },
    }];
    const input = { idProd: 5, idBrand: 9, idSyst: 600, idConf: 12, idFC: 4, mark: "D1", qty: 1, idCryst: 8,
      idDoorDesign: 7, idTint: 3, width: "90", height: "80", doorWidth: "32", panelCount: 3, dealerMarkup: 35 };
    const item = { measurementId: 31, originalPieceId: 15, sourceUnitIndex: 2, action: "REPLACE", proposedPieceInput: input,
      reason: "CUSTOMER_REQUEST", reasonNote: "New glass", calculatedSnapshot: { display: { systemName: "Series 600" }, doorDesignSnapshot: { id: 7 } } };
    job.measurements = [{ id: 31, pieceId: 15, unitIndex: 2, label: "W1", status: "COMPLETED",
      widthIn: 90, heightIn: 80, doorWidthIn: 32, panelCount: 3, notes: "Visit 1" }];
    job.quotes = [{ ...quote, status: "DRAFT" }];
    job.revisions = [{ id: 61, quoteId: quote.id, status: "DRAFT", items: [item] }];
    const sysConf = { idConfig: 12, config: { conf: "OXO", fixedPanelCount: 3 }, dimensionMode: "ECO_WINDOWS_DOOR",
      requiresDoorWidth: true, requiresWidth: true, requiresHeight: true, requiresPanelCount: true };
    const props = { initialJob: job, locale, userId: 1, userRole: "admin",
      productsWithBrands: [{ id: 5, name: "Door", kind: "GLAZED_UNIT" }],
      systemsWithConfigs: [{ id: 100, sysconfs: [] }, { id: 600, sysconfs: [sysConf] }] };
    const errors = [], calls = [], refreshes = [];
    const api = load(path.join(root, "app/api/installations.api.ts"), {
      "./_base": { apiFetch: async (url, options) => { calls.push([url, options]); return job; } },
    });
    const render = detailRenderer(props, api, { renderMeasurement: true,
      onError: message => errors.push(message), refresh: () => refreshes.push(true) });
    return { job, sysConf, input, item, render, errors, calls, props, api, refreshes };
  }

  test(locale + " corrects only replacement measurements and reopens the proposed unit with its original reason", async () => {
    const { render, input, calls, errors } = measurementView();
    const nodes = render().editor;
    assert.match(text(nodes), /Series 600/);
    assert.match(text(nodes), /Series 100/);
    assert.ok(nodes.includes(es ? "Ancho de la puerta" : "Door Width"));
    assert.ok(!nodes.includes(es ? "Cantidad de paneles" : "Panel Count"));
    const width = nodes => nodes.find(node => node?.type === "Input" && node.props.value === "90");
    width(nodes).props.onChange({ target: { value: "" } });
    await action(render().editor, updateLabel).props.onClick();
    assert.equal(errors.length, 1);
    assert.equal(calls.length, 0);
    width(nodes).props.onChange({ target: { value: "91" } });
    await action(render().editor, updateLabel).props.onClick();
    assert.deepEqual(calls.shift(), ["/api/installations/7/measurements/31", { method: "PATCH", body: { widthIn: 91, quoteId: 28 } }]);
    action(render().editor, replaceLabel).props.onClick();
    const modal = render().find(node => node?.type === "PieceModal");
    assert.ok(modal.props.lockQuantity);
    for (const [key, value] of Object.entries(input)) assert.equal(modal.props.initialData[key], value, key);
    assert.equal(modal.props.initialData.doorDesignSnapshot.id, 7);
    await modal.props.onSave(modal.props.initialData);
    const [url, { body }] = calls.shift();
    assert.equal(url, "/api/installations/7/measurements/31/piece");
    assert.equal(body.action, "REPLACE");
    assert.equal(body.reason, "CUSTOMER_REQUEST");
    assert.equal(body.note, "New glass");
    assert.equal(body.quoteId, 28);
    for (const [key, value] of Object.entries(input)) assert.equal(body.piece[key], value, key);
  });

  test(locale + " replacement dimensions follow manual panels and linear products and never revert to missing original fields", async () => {
    const { sysConf, calls, render, props } = measurementView();
    sysConf.dimensionMode = "STANDARD";
    sysConf.config = { requiresWidth: true, requiresHeight: true };
    const nodes = render({ userRole: "operator" }).editor;
    assert.ok(nodes.includes(es ? "Cantidad de paneles" : "Panel Count"));
    assert.ok(!nodes.includes(es ? "Ancho de la puerta" : "Door Width"));
    nodes.find(n => n?.type === "Textarea" && n.props.value === "Visit 1").props.onChange({ target: { value: "Visit 2" } });
    await action(render().editor, updateLabel).props.onClick();
    assert.deepEqual(calls.shift()[1].body, { notes: "Visit 2", quoteId: 28 });
    props.productsWithBrands[0].kind = "LINEAR_MATERIAL";
    const linear = render().editor;
    assert.ok(linear.includes(es ? "Longitud" : "Length"));
    assert.ok(!linear.includes(es ? "Ancho" : "Width"));
    const unavailable = render({ systemsWithConfigs: [] }).editor;
    assert.match(text(unavailable), es ? /configuración del reemplazo no está disponible/ : /replacement configuration is unavailable/);
    assert.equal(action(unavailable, updateLabel), undefined);
    assert.equal(action(unavailable, replaceLabel), undefined);
  });

  test(locale + " a removed unit requires explicit confirmation to restore its original measurements", async () => {
    const { render, item, calls, job } = measurementView();
    item.action = "REMOVE";
    item.proposedPieceInput = null;
    const dialog = () => render().editor.find(n => n?.type === "DeleteConfirmationDialog" && n.props.confirmText === restoreLabel);
    assert.equal(action(render().editor, updateLabel), undefined);
    assert.equal(action(render().editor, replaceLabel), undefined);
    action(render().editor, restoreLabel).props.onClick();
    assert.ok(dialog().props.isOpen);
    assert.match(dialog().props.description, /40 × 70/);
    dialog().props.onClose();
    assert.equal(calls.length, 0);
    action(render().editor, restoreLabel).props.onClick();
    await dialog().props.onConfirm();
    assert.deepEqual(calls, [["/api/installations/7/measurements/31/piece", { method: "PATCH", body: { action: "RESTORE", quoteId: 28 } }]]);
    for (const status of ["REJECTED", "PENDING_ADMIN_APPROVAL", "PENDING_CUSTOMER_APPROVAL"]) {
      job.quotes[0].status = status;
      assert.ok(action(render().editor, restoreLabel));
    }
    job.revisions[0].items.push({ action: "ADD" });
    assert.equal(action(render().editor, restoreLabel), undefined);
    job.revisions[0].items.pop();
    job.quotes[0].status = "APPROVED";
    assert.equal(action(render().editor, restoreLabel), undefined);
    job.quotes[0].status = "DRAFT";
    job.payments.push({ status: "PENDING", type: "MATERIAL", stripeSessionId: "synthetic" });
    assert.equal(action(render().editor, restoreLabel), undefined);
    job.payments.pop();
    assert.equal(action(render({ userRole: "dealer" }).editor, restoreLabel), undefined);
    job.estimate.order = { id: 6 };
    assert.equal(action(render({ userRole: "admin" }).editor, restoreLabel), undefined);
    job.estimate.order = null;
    job.status = "CANCELED";
    assert.equal(action(render().editor, restoreLabel), undefined);
  });

  test(locale + " edits the server-selected revision without reactivating a superseded proposal", async () => {
    const { render, job, item, calls } = measurementView();
    job.revisions[0].status = "REJECTED";
    job.quotes[0].id = 29;
    job.measurementRevisionId = 61;
    assert.match(text(render().editor), /Series 600/);
    item.action = "REMOVE";
    action(render().editor, restoreLabel).props.onClick();
    await render().editor.find(n => n?.type === "DeleteConfirmationDialog").props.onConfirm();
    assert.deepEqual(calls.shift()[1].body, { action: "RESTORE", quoteId: 29 });
    job.quotes[0].id = 28;
    job.quotes[0].status = "REJECTED";
    job.measurementRevisionId = null;
    const nodes = render();
    assert.equal(action(nodes.editor, restoreLabel), undefined);
    assert.ok(action(nodes.editor, updateLabel));
    assert.equal(nodes.find(n => n?.type?.name === "EstimateRevisionSummary").props.revision.id, 61);
  });

  test(locale + " clears the last horizontal height and edits the label without sending other dimensions", async () => {
    const { sysConf, job, calls, render } = measurementView();
    sysConf.requiresHorizontalHeights = true;
    job.measurements[0].horizontalHeights = [18];
    const nodes = render().editor;
    nodes.find(n => n?.props?.["aria-label"] === (es ? "Quitar altura 1" : "Remove height 1")).props.onClick();
    nodes.find(n => n?.type === "Input" && n.props.value === "W1").props.onChange({ target: { value: "Kitchen" } });
    await action(render().editor, updateLabel).props.onClick();
    assert.deepEqual(calls.shift()[1].body, { label: "Kitchen", horizontalHeights: [], quoteId: 28 });
  });

  test(locale + " saves removal against the current quote and refreshes on stale measurement edits", async () => {
    const { render, calls, api, errors, refreshes } = measurementView();
    action(render().editor, es ? "Imposible instalar" : "Unable to install").props.onClick();
    await render().editor.find(n => n?.type === "DeleteConfirmationDialog").props.onConfirm();
    assert.deepEqual(calls.shift()[1].body, { action: "REMOVE", reason: "CUSTOMER_REQUEST", note: "New glass", quoteId: 28 });
    api.updateInstallationMeasurement = async () => { throw conflict("Restore this unit before changing its measurements."); };
    await action(render().editor, updateLabel).props.onClick();
    assert.match(errors.pop(), es ? /Restaura esta unidad/ : /Restore this unit/);
    assert.equal(refreshes.length, 1);
    action(render().editor, replaceLabel).props.onClick();
    const modal = render().find(n => n?.type === "PieceModal");
    api.proposeInstallationMeasurementPiece = async () => { throw conflict("The installation revision changed. Refresh it before saving."); };
    await modal.props.onSave(modal.props.initialData);
    assert.match(errors.pop(), es ? /La revisión de instalación cambió/ : /installation revision changed/);
    assert.equal(refreshes.length, 2);
    assert.ok(!render().some(n => n?.type === "PieceModal"));
    assert.equal(calls.length, 0);
  });

  const pendingFor = view => view === "admin" ? { ...pending, status: "ADMIN_APPROVAL_PENDING",
    quotes: [{ ...quote, status: "PENDING_ADMIN_APPROVAL" }] } : pending;
  function quoteRenderer(view, initialJob, api, options) {
    const panel = view === "estimate" ? {
      file: "components/estimates/installation-estimate-panel.tsx", component: "InstallationEstimatePanel",
    } : view === "order" ? {
      file: "components/orders/order-installation-panel.tsx", component: "OrderInstallationPanel",
    } : {};
    return detailRenderer({
      initialJob, locale, userId: view === "admin" ? 1 : 4, userRole: view === "admin" ? "admin" : "dealer",
      currentUserId: 4, estimateOwnerId: 4, estimateId: 12, isOwner: true, estimateStatus: "Active",
      order: view === "order" ? { idEst: 12, estimate: initialJob.estimate } : null, suggestedAddress: {},
      estimatePayments: [], pieces: [], onQuoteApproved: assert.fail,
    }, { ...api, getInstallationServices: async () => [] }, { ...panel, ...options });
  }

  test(locale + " recalculation and submission identify the piece, unit and service for invalid measurements", async () => {
    const initialJob = { ...paidInstallation({ status: "QUOTE_DRAFT" }), quotes: [{ ...quote, status: "DRAFT" }] };
    const errors = [];
    const fail = message => async () => { throw Object.assign(new Error(message), { status: 400 }); };
    const recalculate = 'Piece "F1", unit 1 (label "Old"). Width for service "Clipped Aluminum Tube Mullion" must be greater than zero.';
    const submit = 'Added piece #123, unit 2. Rectangular area for service "Glass 4x8" must be greater than zero.';
    const render = quoteRenderer("admin", initialJob, {
      recalculateInstallationQuote: fail(recalculate), submitInstallationQuote: fail(submit),
    }, { onError: message => errors.push(message) });
    for (const label of es ? ["Recalcular cotización", "Enviar cotización"] : ["Recalculate quote", "Submit quote"]) {
      const button = action(render(), label);
      assert.equal(button.props.disabled, false);
      await button.props.onClick();
    }
    assert.deepEqual(errors, es ? [
      'Pieza "F1", unidad 1 (etiqueta "Old"). El ancho para el servicio "Clipped Aluminum Tube Mullion" debe ser mayor que cero.',
      'Pieza agregada #123, unidad 2. El área rectangular para el servicio "Glass 4x8" debe ser mayor que cero.',
    ] : [recalculate, submit]);
  });

  test(locale + " localizes only the new piece measurement errors", () => {
    const { installationActionError } = load(path.join(root, "lib/installation-action-language.ts"));
    for (const [dimension, translated] of [["Length", "La longitud"], ["Height", "La altura"], ["Area", "El área"]]) {
      const raw = `Piece #123, unit 3. ${dimension} for service "Full Frame" must be greater than zero.`;
      assert.equal(installationActionError(locale, raw), es
        ? `Pieza #123, unidad 3. ${translated} para el servicio "Full Frame" debe ser mayor que cero.` : raw);
    }
    const original = 'Width for service "Full Frame" must be greater than zero.';
    assert.equal(installationActionError(locale, original), original);
  });

  test(locale + " passes the approved version and the balance after the deposit to legacy order manual payments", () => {
    const initialJob = paidInstallation({ order: true, plan: false, status: "INSTALLATION_PAYMENT_PENDING" });
    const approved = { ...quote, status: "APPROVED", total: "1250.00", needsRecalculation: false };
    initialJob.quotes = [approved];
    const render = quoteRenderer("order", initialJob, {});
    let baseAmount = "1000.00";
    const { OrderPaymentSection } = load(path.join(root, "components/orders/order-payment-section.tsx"), {
      "react-dom": { createPortal: node => node },
      react: { useRef: current => ({ current }), useEffect() {} },
      "next/navigation": { useRouter: () => ({}) },
      sonner: {}, "@/app/api/payments.api": {}, "@/app/api/_base": {},
      "@/components/payments/use-payment-quote": {
        usePaymentQuote: request => {
          assert.equal(request.type, "INSTALLATION");
          assert.equal(request.estimateId, 12);
          return { quote: { baseAmount, totalAmount: baseAmount } };
        },
      },
    });
    const manual = updates => {
      const section = render(updates).find(node => node?.type === "OrderPaymentSection");
      return section && descendants(OrderPaymentSection({ ...section.props, target: {} }))
        .find(node => node?.type === "ManualPaymentDialog")?.props;
    };
    assert.equal(manual({ canRecordManualPayment: false }), undefined);
    const current = manual({ canRecordManualPayment: true });
    assert.equal(current.type, "INSTALLATION");
    assert.equal(current.amount, 1000);
    assert.equal(current.installationQuoteVersion, 2);
    baseAmount = "1300.00";
    const revised = manual({ initialJob: { ...initialJob, quotes: [{ ...approved, version: 3, total: "1550.00" }, approved] } });
    assert.equal(revised.installationQuoteVersion, 3);
    assert.equal(revised.amount, 1300);
    assert.equal(manual({ initialJob: { ...initialJob, paymentSchedule: { rows: [] } } }), undefined);
  });

  test(locale + " keeps canceled installation quotes read-only for staff and owners, including zero-deposit and legacy jobs", () => {
    const render = detailRenderer({ userId: 4, locale, services: [{ id: 8, availableForField: true }] }, {});
    for (const patch of [{ status: "CANCELED" }, { canceledAt: "2026-12-17" }]) {
      for (const status of ["DRAFT", "SUPERSEDED", "PENDING_ADMIN_APPROVAL", "PENDING_CUSTOMER_APPROVAL"]) {
        const initialJob = { ...pending, ...patch, depositAmountSnapshot: 0, canCancelPaidInstallation: true,
          quotes: [{ ...quote, status }, { ...quote, id: 23, version: 1, status: "APPROVED" }] };
        for (const userRole of ["admin", "operator", "dealer", "client"]) {
          const nodes = render({ initialJob, userRole });
          assert.match(text(nodes), readOnly);
          assert.ok(nodes.includes("$297.00"));
          assert.ok(nodes.some(node => node.type === "MaterialRevisionAccess"));
          assert.ok(!decisionButton(nodes) && !decisionButton(nodes, false));
          assertNoCancellation(nodes);
          assert.doesNotMatch(text(nodes), /Add opening|Agregar abertura|Add additional service|Agregar un servicio|Recalculate|Recalcular|Submit quote|Enviar cotización|Add Piece|Agregar pieza/i);
        }
      }
    }
    const draft = { ...pending, status: "QUOTE_DRAFT", quotes: [{ ...quote, status: "DRAFT" }] };
    const active = render({ initialJob: draft, userRole: "admin" });
    assert.ok(active.includes(es ? "Enviar cotización" : "Submit quote"));
    assert.ok(active.includes(es ? "Agregar pieza" : "Add Piece"));
    assert.ok(active.includes(es ? "Agregar un servicio adicional" : "Add additional service"));
  });

  const completedAt = "2026-01-02T12:00:00Z";
  const stageError = code => Object.assign(conflict(code === "INSTALLATION_CLOSED"
    ? "This installation is closed." : "The installation stage changed. Refresh the installation before trying again."), { data: { code } });
  const closedText = es ? /está cerrada/ : /is closed/;
  const stageText = es ? /etapa de instalación cambió/ : /stage changed/;
  const fieldService = { id: 8, name: "Field service", billingUnit: "UNIT", availableForField: true };
  test(locale + " completed work stays read-only with zero deposit or inconsistent stages and keeps permit and payment access", () => {
    const render = detailRenderer({ userId: 4, locale, services: [fieldService] }, {});
    const installed = { ...pending.estimate, order: { id: 1, status: { name: "Installed" } } };
    for (const patch of [{ status: "COMPLETED" }, { status: "IN_PROGRESS", completedAt },
      { status: "QUOTE_DRAFT", estimate: installed }, { status: "MEASUREMENT_SCHEDULING", completedAt }]) {
      for (const status of ["DRAFT", "PENDING_ADMIN_APPROVAL", "PENDING_CUSTOMER_APPROVAL"]) {
        const initialJob = { ...pending, ...patch, appointments: [proposed], paymentSchedule: { balance: "50" },
          depositAmountSnapshot: 0, canCancelPaidInstallation: true, permit: { ...permit, status: "APPROVED", cityFee: 42 },
          quotes: [{ ...quote, status, lines: [{ id: 9, canRemove: true }] }] };
        for (const userRole of ["admin", "operator", "dealer", "client"]) {
          const nodes = render({ initialJob, userRole });
          assertNoCancellation(nodes);
          assert.ok(!decisionButton(nodes) && !decisionButton(nodes, false));
          assert.equal(nodes.find(n => n?.type === "InstallationQuoteTable").props.renderAction, undefined);
          assert.doesNotMatch(text(nodes), /Add opening|Agregar abertura|Add additional service|Agregar un servicio|Recalculate|Recalcular|Submit quote|Enviar cotización|Add Piece|Agregar pieza|Mark Installed|Marcar como instalada/i);
          assert.equal(flow.schedulableAppointmentType(initialJob), null);
          assert.equal(Boolean(savePermit(nodes)), ["admin", "operator"].includes(userRole));
          assert.equal(nodes.some(n => n?.type === "PaymentScheduleView"), userRole === "admin");
          assert.ok(nodes.includes("$297.00"));
        }
      }
    }
  });

  test(locale + " a closed job refresh discards both piece editors across later refreshes", () => {
    for (const editor of ["add", "replace"]) {
      const { job, render, calls } = measurementView();
      const modal = nodes => nodes.some(n => n?.type === "PieceModal");
      if (editor === "add") action(render(), es ? "Agregar pieza" : "Add Piece").props.onClick();
      else action(render().editor, replaceLabel).props.onClick();
      assert.ok(modal(render()));
      assert.ok(!modal(render({ initialJob: { ...job, completedAt } })));
      assert.ok(!modal(render({ initialJob: { ...job } })));
      assert.equal(calls.length, 0);
    }
  });

  test(locale + " an unreviewed quote blocks starting and completing installation while keeping submission and payment details", () => {
    const render = detailRenderer({ userId: 4, userRole: "admin", locale }, {});
    for (const status of ["SCHEDULED", "IN_PROGRESS"]) {
      const job = { ...paidInstallation({ order: true, status }), depositAmountSnapshot: 250, paymentSchedule: { balance: 100 } };
      const advance = status === "SCHEDULED" ? (es ? "Iniciar instalación" : "Start installation")
        : (es ? "Marcar como instalada" : "Mark Installed");
      for (const state of ["DRAFT", "PENDING_ADMIN_APPROVAL", "PENDING_CUSTOMER_APPROVAL", "APPROVED"]) {
        const initialJob = { ...job, quoteReviewToken: "review", quotes: [{ ...quote, status: state }] };
        const nodes = render({ initialJob });
        assert.equal(Boolean(action(nodes, advance)), state === "APPROVED");
        assert.equal(Boolean(action(nodes, es ? "Enviar cotización" : "Submit quote")), state === "DRAFT");
        assert.equal(Boolean(decisionButton(nodes)), state.startsWith("PENDING_"));
        assert.ok(nodes.some(n => n?.type === "PaymentScheduleView"));
      }
    }
  });

  test(locale + " stale field work stops immediately and refreshes once while legitimate in-progress work stays available", async () => {
    const initialJob = { ...paidInstallation({ order: true, status: "IN_PROGRESS" }), quotes: [{ ...quote, status: "APPROVED" }] };
    const add = nodes => action(nodes, es ? "Agregar servicio" : "Add service");
    const complete = nodes => action(nodes, es ? "Marcar como instalada" : "Mark Installed");
    for (const operation of ["service", "complete"]) {
      const errors = [];
      let calls = 0, refreshes = 0;
      const stale = async () => { calls++; throw stageError(operation === "service" ? "INSTALLATION_CLOSED" : "INSTALLATION_STAGE_CHANGED"); };
      const render = detailRenderer({ initialJob, userRole: "admin", userId: 2, locale, services: [fieldService] },
        { addInstallationLine: stale, completeInstallation: stale }, { refresh: () => refreshes++, onError: error => errors.push(error) });
      render().find(n => n?.type === "Select").props.onValueChange("8");
      assert.equal(add(render()).props.disabled, false);
      assert.equal(complete(render()).props.disabled, false);
      await (operation === "service" ? add : complete)(render()).props.onClick();
      assert.deepEqual([calls, refreshes, errors.length], [1, 1, 1]);
      assert.match(errors[0], operation === "service" ? closedText : stageText);
      assert.ok(!add(render()) && !complete(render()));
      assert.ok(!add(render({ initialJob: { ...initialJob, completedAt } })));
    }
  });

  test(locale + " completed work blocks stale decisions in the detail, estimate and order without retrying", async () => {
    for (const view of ["admin", "owner", "estimate", "order"]) {
      const initialJob = pendingFor(view);
      const errors = [];
      let reads = 0, posts = 0, refreshes = 0;
      const stale = async () => { posts++; throw stageError("INSTALLATION_CLOSED"); };
      const render = quoteRenderer(view, initialJob, {
        getEstimateInstallation: async () => ++reads === 1 ? initialJob : { ...initialJob, completedAt },
        decideInstallationQuoteAsAdmin: stale, decideInstallationQuoteAsCustomer: stale,
      }, { refresh: () => refreshes++, onError: message => errors.push(message) });
      render();
      await new Promise(resolve => setImmediate(resolve));
      await decisionButton(render()).props.onClick();
      assert.equal(posts, 1);
      assert.equal(reads + refreshes, view === "estimate" ? 2 : 1);
      assert.match(errors[0], closedText);
      assert.ok(!decisionButton(render()) && !decisionButton(render(), false));
      assert.ok(!decisionButton(render({ initialJob: { ...initialJob, completedAt } })));
    }
    const order = quoteRenderer("order", pending, {});
    assert.ok(!decisionButton(order({ order: { status: { name: "Installed" }, estimate: pending.estimate } })));
  });

  test(locale + " a stage change closes stale cancellation controls and refreshes without another cancellation", async () => {
    const initialJob = paidInstallation({ allowed: true });
    let calls = 0, refreshes = 0;
    const errors = [];
    const render = detailRenderer({ initialJob, userId: 2, userRole: "admin", locale },
      { cancelInstallation: async () => { calls++; throw stageError("INSTALLATION_STAGE_CHANGED"); } },
      { refresh: () => refreshes++, onError: message => errors.push(message) });
    button(render()).props.onClick();
    await dialog(render()).props.onConfirm();
    assert.deepEqual([calls, refreshes, errors.length], [1, 1, 1]);
    assert.match(errors[0], stageText);
    assertNoCancellation(render());
    assertNoCancellation(render({ initialJob: { ...initialJob, completedAt } }));
  });

  test(locale + " stale admin and owner quote decisions refresh once and cannot reopen the installation", async () => {
    for (const view of ["admin", "owner", "estimate", "order"]) {
      const initialJob = pendingFor(view);
      const errors = [];
      let posts = 0, reads = 0, refreshes = 0;
      const stale = async () => { posts++; throw conflict(closedQuote); };
      const render = quoteRenderer(view, initialJob, {
        getEstimateInstallation: async () => ++reads === 1 ? initialJob : { ...initialJob, canceledAt: "2026-12-17" },
        decideInstallationQuoteAsAdmin: stale, decideInstallationQuoteAsCustomer: stale,
      }, { refresh: () => refreshes++, onError: message => errors.push(message) });
      render();
      await new Promise(resolve => setImmediate(resolve));
      assert.ok(decisionButton(render()) && decisionButton(render(), false));
      await decisionButton(render(), view === "admin" || view === "estimate").props.onClick();
      assert.equal(posts, 1);
      assert.equal(reads, view === "estimate" ? 2 : 0);
      assert.equal(refreshes, view === "estimate" ? 0 : 1);
      assert.equal(errors.length, 1);
      assert.match(errors[0], readOnly);
      assert.ok(!decisionButton(render()) && !decisionButton(render(), false));
      assert.ok(!decisionButton(render({ initialJob: { ...initialJob, canceledAt: "2026-12-17" } })));
    }
  });

  test(locale + " keeps the dealer's revision and decision form distinct through refresh, comment and submission", async () => {
    for (const decision of ["APPROVED", "REJECTED"]) {
      const job = {
        ...pending, estimate: { ...pending.estimate, user: { role: { name: "dealer" } } },
        revisions: [{ id: 17, version: 2, quoteId: quote.id, status: "PENDING_CUSTOMER_APPROVAL", items: [] }],
      };
      const calls = [];
      let approved = 0;
      const render = quoteRenderer("estimate", job, {
        getEstimateInstallation: async () => ({ ...job }),
        decideInstallationQuoteAsCustomer: async (...args) => {
          calls.push(args);
          return { ...job, quoteReviewToken: null,
            quotes: [{ ...quote, status: decision }], revisions: [{ ...job.revisions[0], status: decision }] };
        },
      });
      function reviewKeys(nodes) {
        const children = nodes.find(n => n?.type === "CardContent").props.children;
        const revisions = children.filter(n => n?.type === "EstimateRevisionDialog");
        const forms = children.filter(n => n?.type === "div" && decisionButton(descendants(n)));
        assert.equal(revisions.length, 1);
        assert.equal(forms.length, 1);
        // The mock JSX tree does not reconcile siblings. React can retain old
        // summaries on every render if these two siblings share a key.
        assert.notEqual(revisions[0].key, forms[0].key);
        return [revisions[0].key, forms[0].key];
      }
      const keys = reviewKeys(render({ onQuoteApproved: async () => { approved++; } }));
      await new Promise(resolve => setImmediate(resolve));
      const refreshed = render();
      assert.deepEqual(reviewKeys(refreshed), keys);
      comment(refreshed).props.onChange({ target: { value: "Reviewed" } });
      const ready = render();
      assert.deepEqual(reviewKeys(ready), keys);
      assert.ok(!decisionButton(ready).props.disabled && !decisionButton(ready, false).props.disabled);
      const saving = decisionButton(ready, decision === "APPROVED").props.onClick();
      const busy = render();
      assert.deepEqual(reviewKeys(busy), keys);
      assert.ok(decisionButton(busy).props.disabled && decisionButton(busy, false).props.disabled);
      await saving;
      assert.deepEqual(calls, [[job.id, decision, job.quoteReviewToken, "Reviewed"]]);
      assert.equal(approved, decision === "APPROVED" ? 1 : 0);
      const saved = render();
      assert.ok(!decisionButton(saved) && !decisionButton(saved, false));
      assert.equal(saved.filter(n => n?.type === "EstimateRevisionDialog").length, 1);
    }
  });

  test(locale + " every quote decision is bound to the visible revision and never retries a stale response", async () => {
    for (const view of ["admin", "owner", "estimate", "order"]) {
      const revisionDialog = nodes => nodes.find(n => n?.type === "EstimateRevisionDialog");
      const original = { ...pendingFor(view), revisions: [{ id: 17, quoteId: quote.id, items: [], status: "PENDING_CUSTOMER_APPROVAL" }] };
      let current = { ...original, quoteReviewToken: null };
      const posts = [], errors = [];
      let reads = 0, refreshes = 0;
      const api = load(path.join(root, "app/api/installations.api.ts"), {
        "./_base": { apiFetch: async (url, options) => {
          if (url === "/api/estimates/12/installation") { reads++; return current; }
          posts.push([url, options]);
          if (posts.length === 1) throw conflict(updatedQuote);
          return { ...current, quoteReviewToken: null, quotes: [{ ...quote, status: "REJECTED" }] };
        } },
      });
      const render = quoteRenderer(view, current, api, { refresh: () => refreshes++, onError: message => errors.push(message) });
      const refresh = async job => {
        current = job;
        render({ initialJob: current, refreshKey: String(reads) });
        await new Promise(resolve => setImmediate(resolve));
        return render();
      };
      const assertBlocked = async nodes => {
        for (const approve of [true, false]) {
          const button = decisionButton(nodes, approve);
          assert.ok(button.props.disabled, view);
          await button.props.onClick();
        }
        assert.equal(comment(nodes).props.value, "");
        assert.ok(comment(nodes).props.disabled);
      };
      await assertBlocked(await refresh(current));
      assert.equal(posts.length, 0);
      const available = await refresh(original);
      assert.ok(!decisionButton(available).props.disabled);
      comment(available).props.onChange({ target: { value: "First proposal" } });
      assert.equal(comment(await refresh({ ...original })).props.value, "First proposal");
      const firstKey = revisionDialog(available)?.key;
      // An in-place update to the amounts can leave both quote ID and revision ID unchanged.
      const changed = await refresh({ ...original, quoteReviewToken: "review-2", permit: { ...permit, cityFee: "90" } });
      assert.equal(comment(changed).props.value, "");
      assert.match(text(changed), reviewMessage);
      if (view === "estimate") assert.notEqual(revisionDialog(changed).key, firstKey);
      comment(changed).props.onChange({ target: { value: "Second proposal" } });
      const before = reads;
      await decisionButton(render()).props.onClick();
      assert.equal(reads - before, view === "estimate" ? 1 : 0);
      assert.equal(refreshes, view === "estimate" ? 0 : 1);
      assert.equal(errors.length, 1);
      assert.match(errors[0], reviewMessage);
      const stale = render();
      await assertBlocked(stale);
      assert.equal(revisionDialog(stale), undefined);
      const url = "/api/installations/7/" + (view === "admin" ? "admin-decision" : "customer-decision");
      assert.deepEqual(posts, [[url, { method: "POST", body: { decision: "APPROVED", reviewToken: "review-2", comment: "Second proposal" } }]]);
      const fresh = await refresh({ ...original, quoteReviewToken: "review-3", quotes: [{ ...original.quotes[0], id: 31, version: 3 }] });
      assert.ok(!decisionButton(fresh, false).props.disabled);
      assert.match(text(fresh), reviewMessage);
      assert.equal(comment(fresh).props.value, "");
      assert.equal(posts.length, 1);
      await decisionButton(fresh, false).props.onClick();
      assert.equal(posts.length, 2);
      assert.deepEqual(posts[1], [url, { method: "POST", body: { decision: "REJECTED", reviewToken: "review-3", comment: undefined } }]);
      assert.equal(decisionButton(render()), undefined);
    }
  });

  test(locale + " estimate shows piece counts and reserves comparisons for View changes", () => {
    const revision = {
      id: 8, quoteId: quote.id, version: 2, status: "PENDING_CUSTOMER_APPROVAL",
      originalTotals: { units: 5, totalPayable: "1700" }, revisedTotals: { units: 5, totalPayable: "1800" },
      items: ["UPDATE", "UPDATE", "REPLACE", "ADD", "REMOVE", "UNCHANGED"].map((action, i) => ({
        id: i + 1, sourceUnitIndex: i === 1 ? 2 : 1, action, reason: "REMEASUREMENT", reasonNote: "Field note",
        originalSnapshot: { mark: i === 1 ? "F0" : "F" + i, width: 54 },
        proposedPieceInput: { mark: "F" + i, width: 53 },
      })),
    };
    const nodes = descendants(EstimateRevisionDialog({ job: pending, revision, locale }));
    const [preview, full] = nodes.filter(n => n.type === "EstimateRevisionSummary");
    const page = descendants(EstimateRevisionSummary(preview.props));
    assert.ok(action(page, es ? "Ver cambios" : "View changes"));
    assert.ok(page.includes(es ? "Cambios en las piezas (5)" : "Piece changes (5)"));
    assert.ok(page.includes(es ? "2 actualizadas · 1 reemplazada · 1 agregada · 1 eliminada" : "2 updated · 1 replaced · 1 added · 1 removed"));
    assert.doesNotMatch(text(page), /F\d|Field note|\$/);
    assert.ok(descendants(nodes.find(n => n.type === "DialogContent")).includes(full));
    const details = descendants(EstimateRevisionSummary(full.props));
    assert.equal(details.filter(n => n === "F0").length, 2);
    for (const mark of ["F2", "F3", "F4"]) assert.ok(details.includes(mark));
    assert.ok(!details.includes("F5"));
    assert.match(text(details), /54 .*53 .*Field note/);
    assert.ok(details.includes("$1,700.00") && details.includes("$1,800.00"));

    const unchanged = descendants(EstimateRevisionSummary({
      ...preview.props, revision: { ...revision, items: revision.items.filter(item => item.action === "UNCHANGED") },
    }));
    assert.ok(unchanged.includes(es ? "Sin cambios en las piezas." : "No piece changes."));
    assert.ok(action(unchanged, es ? "Ver cambios" : "View changes"));
    assert.ok(!unchanged.includes("F5"));
  });

  function addedPieceReview(internal = false) {
    const revision = {
      id: 17, version: 2, quoteId: quote.id, status: "PENDING_CUSTOMER_APPROVAL", reason: "REMEASUREMENT",
      originalTotals: { units: 4 }, revisedTotals: { units: 5 },
      items: ["UPDATE", "REPLACE", "ADD", "ADD", "REMOVE", "UNCHANGED"].map((action, i) => ({
        id: 10 + i, measurementId: 20 + i, originalPieceId: action === "ADD" ? null : 30 + i,
        sourceUnitIndex: i === 3 ? 2 : 1, action, reason: "REMEASUREMENT", originalSnapshot: { mark: "F" + i },
        proposedPieceInput: { mark: "M1", width: 53, dealerMarkup: 20 },
        calculatedSnapshot: { price: "100.00", customerPrice: "120.00", dealerMarkupDecimal: "0.2000" },
      })),
    };
    const original = { units: 4, projectTotal: "1000.00" };
    return {
      ...pending, canEditAddedPieceMarkups: true,
      estimate: { ...pending.estimate, user: { role: { name: "dealer" }, dealerMode: internal ? "INTERNAL" : "EXTERNAL" } },
      quotes: [{ ...pending.quotes[0], approvalReason: revision.reason }], revisions: [revision],
      revisionComparison: { revisionId: revision.id, originalQuoteId: 26, revisedQuoteId: quote.id,
        accountCost: !internal, original, revised: { units: 5, projectTotal: "1120.00" }, difference: "120.00" },
    };
  }

  const markupFields = nodes => nodes.filter(n => n?.props?.type === "number");
  function revisionDetails(nodes) {
    const dialog = nodes.find(n => n.type === "EstimateRevisionDialog");
    if (dialog) {
      nodes = descendants(EstimateRevisionDialog(dialog.props));
      const page = nodes.find(n => n.type === "EstimateRevisionSummary" && n.props.compact);
      assert.equal(markupFields(descendants(EstimateRevisionSummary(page.props))).length, 0);
    }
    const full = nodes.find(n => n.type === "EstimateRevisionSummary" && !n.props.compact);
    return descendants(EstimateRevisionSummary(full.props));
  }

  test(locale + " dealer edits only added units and approves the latest preview from either review screen", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    for (const view of ["estimate", "owner"]) {
      const job = addedPieceReview(view === "owner"), calls = [], previews = [];
      const api = load(path.join(root, "app/api/installations.api.ts"), {
        "./_base": { apiFetch: async (url, options) => {
          if (url.endsWith("/preview-markups")) return new Promise(resolve => previews.push({ url, options, resolve }));
          calls.push({ url, options });
          return { ...job, quoteReviewToken: null, quotes: [{ ...quote, status: "APPROVED" }] };
        } },
      });
      const render = quoteRenderer(view, job, {
        ...api,
        getEstimateInstallation: async () => job,
      });
      render({ onQuoteApproved: async () => {} });
      await new Promise(resolve => setImmediate(resolve));
      const details = () => revisionDetails(render());
      const edit = value => markupFields(details())[1].props.onChange({ target: { value } });
      assert.deepEqual(markupFields(details()).map(n => Number(n.props.value)), [20, 20]);
      assert.ok(details().includes(es ? "Recargo del distribuidor (%)" : "Dealer Markup (%)"));
      assert.ok(details().includes("$120.00"));
      for (const value of ["", "-1", "5.123"]) {
        edit(value);
        assert.ok(decisionButton(render()).props.disabled);
        assert.ok(!decisionButton(render(), false).props.disabled);
        assert.ok(markupFields(details())[1].props["aria-invalid"]);
        t.mock.timers.tick(500);
      }
      assert.equal(previews.length, 0);

      edit("0");
      assert.ok(decisionButton(render()).props.disabled);
      t.mock.timers.tick(500);
      assert.equal(previews[0].url, "/api/installations/7/revision-pieces/preview-markups");
      assert.deepEqual(previews[0].options, { method: "POST", body: {
        reviewToken: "review-1", addedPieceMarkups: [{ itemId: 13, dealerMarkup: 0 }],
      } });
      edit("35");
      assert.ok(decisionButton(render()).props.disabled);
      t.mock.timers.tick(500);
      const changes = [{ itemId: 13, dealerMarkup: 35 }];
      assert.deepEqual(previews[1].options.body.addedPieceMarkups, changes);
      const result = (customerPrice, projectTotal) => ({
        items: [{ itemId: 13, customerPrice }],
        revisionComparison: job.revisionComparison.accountCost ? job.revisionComparison : {
          ...job.revisionComparison, revised: { units: 5, projectTotal }, difference: customerPrice,
        },
      });
      previews[1].resolve(result("135.00", "1135.00"));
      await new Promise(resolve => setImmediate(resolve));
      assert.ok(details().includes("$135.00"));
      previews[0].resolve(result("100.00", "1100.00"));
      await new Promise(resolve => setImmediate(resolve));
      const latest = details();
      assert.ok(latest.includes("$135.00"));
      const comparison = descendants(latest.find(n => n.type === "table"));
      assert.ok(comparison.includes(job.revisionComparison.accountCost ? "$1,120.00" : "$1,135.00"));
      const increase = latest.find(n => n.type === "p" && descendants(n).includes(es ? "Aumento total" : "Total increase"));
      assert.ok(descendants(increase).includes(job.revisionComparison.accountCost ? "$120.00" : "$135.00"));
      comment(render()).props.onChange({ target: { value: "Reviewed" } });
      assert.ok(!decisionButton(render()).props.disabled);
      await decisionButton(render()).props.onClick();
      assert.deepEqual(calls, [{ url: "/api/installations/7/customer-decision", options: { method: "POST",
        body: { decision: "APPROVED", reviewToken: "review-1", comment: "Reviewed", addedPieceMarkups: changes },
      } }]);
    }
  });

  test(locale + " new quote versions discard draft markups and rejection never submits them", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const job = addedPieceReview(), calls = [];
    let finish;
    const render = quoteRenderer("owner", job, {
      previewAddedPieceMarkups: () => new Promise(resolve => { finish = resolve; }),
      decideInstallationQuoteAsCustomer: async (...args) => { calls.push(args); return job; },
    });
    const field = () => markupFields(revisionDetails(render()))[0];
    field().props.onChange({ target: { value: "35" } });
    render();
    t.mock.timers.tick(500);
    const current = { ...job, quoteReviewToken: "review-2" };
    render({ initialJob: current });
    finish({ items: [{ itemId: 12, customerPrice: "135.00" }], revisionComparison: job.revisionComparison });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(Number(field().props.value), 20);
    assert.ok(!revisionDetails(render()).includes("$135.00"));
    field().props.onChange({ target: { value: "25" } });
    render();
    t.mock.timers.tick(500);
    finish({ items: [{ itemId: 12, customerPrice: "125.00" }], revisionComparison: job.revisionComparison });
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(revisionDetails(render()).includes("$125.00"));
    assert.ok(!decisionButton(render(), false).props.disabled);
    await decisionButton(render(), false).props.onClick();
    assert.deepEqual(calls, [[7, "REJECTED", "review-2", undefined]]);
    for (const hidden of [{ canEditAddedPieceMarkups: false }, { quoteReviewToken: null }]) {
      const nodes = render({ initialJob: { ...current, ...hidden } });
      assert.equal(markupFields(revisionDetails(nodes)).length, 0);
    }
    assert.equal(markupFields(revisionDetails(render({ initialJob: current, userId: 99 }))).length, 0);
  });

  test(locale + " a failed markup preview blocks approval until retry or restoring the offered markup", async t => {
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const job = addedPieceReview(), calls = [];
    let attempts = 0;
    const render = quoteRenderer("owner", job, {
      previewAddedPieceMarkups: async () => {
        if (++attempts === 1) throw new Error("Preview unavailable");
        return { items: [{ itemId: 12, customerPrice: "125.50" }], revisionComparison: job.revisionComparison };
      },
      decideInstallationQuoteAsCustomer: async (...args) => { calls.push(args); return job; },
    });
    const edit = value => markupFields(revisionDetails(render()))[0].props.onChange({ target: { value } });
    edit("25.50");
    render();
    t.mock.timers.tick(500);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(decisionButton(render()).props.disabled);
    await decisionButton(render()).props.onClick();
    assert.equal(calls.length, 0);
    const retry = revisionDetails(render()).find(n => n.type === "button" && n.props.children === (es ? "Reintentar" : "Retry"));
    retry.props.onClick();
    render();
    t.mock.timers.tick(500);
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(revisionDetails(render()).includes("$125.50"));
    assert.ok(!decisionButton(render()).props.disabled);
    edit("20.00");
    assert.ok(!decisionButton(render()).props.disabled);
    await decisionButton(render()).props.onClick();
    assert.deepEqual(calls, [[7, "APPROVED", "review-1", undefined]]);
  });

  test(locale + " canceled revision history distinguishes unapplied proposals from approved changes", () => {
    for (const status of ["PENDING_CUSTOMER_APPROVAL", "SUPERSEDED", "APPROVED", "REJECTED"]) {
      const revision = { id: 8, quoteId: 28, version: 2, status, items: [], originalTotals: { units: 1 }, revisedTotals: { units: 2 } };
      const nodes = descendants(EstimateRevisionDialog({ job: { ...pending, status: "CANCELED" }, revision, locale }));
      assert.doesNotMatch(text(nodes), /approve or reject|aprobar o rechazar/i);
      const summaries = nodes.filter(n => n.type === "EstimateRevisionSummary");
      assert.equal(summaries.length, 2);
      for (const summary of summaries) {
        const history = descendants(EstimateRevisionSummary(summary.props));
        assert.ok(history.includes(status === "APPROVED" ? (es ? "Aprobada" : "Approved") :
          status === "REJECTED" ? (es ? "Rechazada" : "Rejected") : (es ? "Cerrada" : "Closed")));
        assert.doesNotMatch(text(history), /until customer approval|cuando el cliente los apruebe/i);
        if (status === "SUPERSEDED") {
          for (const field of ["approvedAt", "appliedAt"]) {
            const previous = descendants(EstimateRevisionSummary({ ...summary.props, revision: { ...revision, [field]: "2026-12-10" } }));
            assert.ok(previous.includes(es ? "Sustituida" : "Superseded"));
            assert.doesNotMatch(text(previous), /were not applied|no se aplicaron/i);
          }
        }
      }
    }
  });

  test(locale + " canceled estimates retain submitted revision history without exposing unsubmitted drafts", async () => {
    for (const submittedAt of [null, "2026-12-17"]) {
      const initialJob = { ...pending, status: "CANCELED", quotes: [{ ...quote, status: "SUPERSEDED", submittedAt }],
        revisions: [{ quoteId: quote.id, status: "SUPERSEDED", submittedAt }] };
      const render = detailRenderer({ initialJob, locale, currentUserId: 4, estimateOwnerId: 4, estimateId: 12,
        estimateStatus: "Active", order: null, suggestedAddress: {}, estimatePayments: [], pieces: [] },
      { getInstallationServices: async () => [], getEstimateInstallation: async () => initialJob },
      { file: "components/estimates/installation-estimate-panel.tsx", component: "InstallationEstimatePanel" });
      const nodes = render();
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(nodes.some(node => node.type === "EstimateRevisionDialog"), Boolean(submittedAt));
      assert.ok(!decisionButton(render()) && !decisionButton(render(), false));
    }
  });

  const permitJob = {
    ...paidInstallation(), canChangePermitResponsibility: true, paymentSchedule: {},
    permit: { ...permit, status: "PAYMENT_PENDING" },
    quotes: [{ id: 49, status: "APPROVED", version: 1, lines: [], total: 1300 }],
  };
  const changePermit = nodes => nodes.find(n => n?.type === "Dialog" && descendants(n).includes(
    es ? "Cambiar responsable del permiso" : "Change permit responsibility"));
  const permitReason = nodes => nodes.find(n => n?.props?.id === "permit-change-reason");
  const confirmPermit = nodes => nodes.find(n => n?.type === "Button" &&
    n.props.children === (es ? "Confirmar cambio" : "Confirm change"));

  test(locale + " limits the permit responsibility action to eligible administrators with a current quote", () => {
    const render = detailRenderer({ initialJob: permitJob, userId: 1, userRole: "admin", locale }, {});
    assert.match(text(descendants(changePermit(render()))), es ? /medidas aceptadas/ : /accepted measurements/);
    for (const userRole of ["operator", "dealer", "client", "technician"]) {
      assert.equal(changePermit(render({ userRole })), undefined);
    }
    for (const patch of [{ canChangePermitResponsibility: false }, { canChangePermitResponsibility: undefined },
      { quotes: [] }, { status: "CANCELED" }, { canceledAt: "2026-12-17" }]) {
      assert.equal(changePermit(render({ userRole: "admin", initialJob: { ...permitJob, ...patch } })), undefined);
    }
  });

  test(locale + " allows an eligible admin to change permit responsibility while scheduling or recording measurements", async () => {
    const calls = [];
    let job;
    const render = detailRenderer({ userId: 1, userRole: "admin", locale }, {
      async changePermitResponsibility(...args) {
        calls.push(args);
        return { ...job, permit: args[1].permitRequested ? permitJob.permit : null };
      },
    });
    for (const [status, quoteStatus, appointmentStatus] of [
      ["MEASUREMENT_SCHEDULING", "SUPERSEDED", "PROPOSED"],
      ["MEASUREMENT_SCHEDULED", "SUPERSEDED", "ACCEPTED"],
      ["MEASUREMENT_PENDING", "DRAFT"],
      ["QUOTE_DRAFT", "DRAFT"],
    ]) {
      const permitRequested = quoteStatus === "DRAFT";
      job = {
        ...permitJob, status, permit: permitRequested ? null : permitJob.permit,
        quotes: [{ ...quote, status: quoteStatus, needsRecalculation: false }],
        appointments: appointmentStatus ? [{ ...proposed, status: appointmentStatus }] : [],
        measurements: appointmentStatus ? [{ id: 21, status: "PENDING" }] : [],
      };
      assert.ok(!changePermit(render({ initialJob: { ...job, canChangePermitResponsibility: false } })));
      assert.ok(!changePermit(render({ initialJob: job, userRole: "operator" })));
      const dialog = changePermit(render({ userRole: "admin" }));
      assert.match(text(descendants(dialog)), es ? /medidas que ya se hayan registrado/ : /any recorded measurements/);
      dialog.props.onOpenChange(true);
      permitReason(render()).props.onChange({ target: { value: "Owner request" } });
      await confirmPermit(render()).props.onClick();
      assert.deepEqual(calls.splice(0), [[job.id, { expectedQuoteId: quote.id, permitRequested, reason: "Owner request" }]]);
      const updated = render();
      assert.ok(updated.includes(flow.installationStageLabel(job, locale)));
      if (appointmentStatus) assert.ok(updated.includes(proposed.note));
      assert.equal(Boolean(savePermit(updated)), permitRequested);
    }
  });

  test(locale + " requires the updated review token after a permit change during admin or customer approval", async () => {
    for (const view of ["admin", "owner"]) {
      const current = { ...permitJob, ...pendingFor(view), permit: permitJob.permit };
      const updated = { ...current, permit: null, quoteReviewToken: "review-2" };
      const requests = [];
      const api = load(path.join(root, "app/api/installations.api.ts"), {
        "./_base": { apiFetch: async (url, options) => { requests.push([url, options]); return updated; } },
      });
      const admin = quoteRenderer("admin", current, api);
      const reviewer = view === "admin" ? admin : quoteRenderer("owner", current, api);
      comment(reviewer()).props.onChange({ target: { value: "Old comment" } });
      changePermit(admin()).props.onOpenChange(true);
      permitReason(admin()).props.onChange({ target: { value: "Owner request" } });
      await confirmPermit(admin()).props.onClick();
      assert.deepEqual(requests, [["/api/installations/7/permit-responsibility", {
        method: "PATCH", body: { permitRequested: false, expectedQuoteId: quote.id, reason: "Owner request" },
      }]]);
      const fresh = view === "admin" ? reviewer() : reviewer({ initialJob: updated });
      assert.match(text(fresh), reviewMessage);
      assert.equal(comment(fresh).props.value, "");
      await decisionButton(fresh).props.onClick();
      assert.deepEqual(requests[1], ["/api/installations/7/" + (view === "admin" ? "admin-decision" : "customer-decision"),
        { method: "POST", body: { decision: "APPROVED", reviewToken: "review-2", comment: undefined } }]);
    }
  });

  test(locale + " switches permit responsibility in both directions using only the confirmed reason and current quote", async () => {
    const calls = [];
    const api = load(path.join(root, "app/api/installations.api.ts"), {
      "./_base": { apiFetch: async (url, options) => {
        calls.push([url, options]);
        return { ...permitJob, permit: options.body.permitRequested ? permitJob.permit : null };
      } },
    });
    const render = detailRenderer({ initialJob: permitJob, userId: 1, userRole: "admin", locale }, api);
    for (const permitRequested of [false, true]) {
      assert.ok(render().includes(permitRequested
        ? (es ? "El cliente gestiona el permiso." : "The customer manages the permit.")
        : (es ? "La empresa gestiona el permiso." : "The company manages the permit.")));
      changePermit(render()).props.onOpenChange(true);
      assert.equal(permitReason(render()).props.maxLength, 120);
      for (const value of [" ", "x".repeat(121)]) {
        permitReason(render()).props.onChange({ target: { value } });
        assert.ok(confirmPermit(render()).props.disabled);
        await confirmPermit(render()).props.onClick();
      }
      changePermit(render()).props.onOpenChange(false);
      const count = Number(permitRequested);
      assert.equal(calls.length, count);
      changePermit(render()).props.onOpenChange(true);
      assert.equal(permitReason(render()).props.value, "");
      const reason = "Customer request / petición del cliente";
      permitReason(render()).props.onChange({ target: { value: " " + reason + " " } });
      assert.equal(confirmPermit(render()).props.disabled, false);
      const saving = confirmPermit(render()).props.onClick();
      assert.equal(confirmPermit(render()).props.disabled, true);
      await saving;
      assert.equal(calls.length, count + 1);
      assert.deepEqual(calls.at(-1), ["/api/installations/7/permit-responsibility", {
        method: "PATCH", body: { permitRequested, expectedQuoteId: 49, reason },
      }]);
      assert.equal(changePermit(render()).props.open, false);
      assert.equal(Boolean(savePermit(render())), permitRequested);
    }
  });

  test(locale + " closes stale permit confirmations and refreshes on conflict without replaying the action", async () => {
    let refreshes = 0;
    const errors = [];
    const render = detailRenderer({ initialJob: permitJob, userId: 1, userRole: "admin", locale }, {
      async changePermitResponsibility() {
        throw conflict("Permit responsibility cannot be changed at this stage. Refresh the installation.");
      },
    }, { refresh: () => refreshes++, onError: message => errors.push(message) });
    changePermit(render()).props.onOpenChange(true);
    permitReason(render()).props.onChange({ target: { value: "First request" } });
    const next = render({ initialJob: { ...permitJob, quotes: [{ ...permitJob.quotes[0], id: 50 }] } });
    assert.equal(changePermit(next).props.open, false);
    changePermit(next).props.onOpenChange(true);
    permitReason(render()).props.onChange({ target: { value: "Updated request" } });
    await confirmPermit(render()).props.onClick();
    assert.equal(changePermit(render()), undefined);
    assert.equal(refreshes, 1);
    assert.equal(errors.length, 1);
    assert.match(errors[0], es ? /Actualiza la instalación/ : /Refresh the installation/);
  });

  test(locale + " keeps appointment history while limiting responses and proposals to the current stage and role", () => {
    const render = detailRenderer({ userId: 4, userRole: "client", locale }, {});
    for (const initialJob of [
      { ...activeJob, status: "CANCELED" }, { ...activeJob, canceledAt: "2026-02-01" },
      { ...activeJob, status: "COMPLETED" }, { ...activeJob, status: "QUOTE_DRAFT" },
      { ...activeJob, estimate: { ...activeJob.estimate, status: { name: "Canceled" } } },
    ]) {
      const nodes = render({ initialJob, userRole: "client" });
      assert.ok(nodes.includes(proposed.note));
      assert.ok(!response(nodes));
      assert.ok(!start(render({ userRole: "operator", initialJob: { ...initialJob, appointments: [] } })));
    }
    for (const status of ["MEASUREMENT_SCHEDULING", "MEASUREMENT_SCHEDULED", "INSTALLATION_PAID", "SCHEDULING", "SCHEDULED"]) {
      const type = status.startsWith("MEASUREMENT") ? "REMEASUREMENT" : "INSTALLATION";
      const initialJob = { ...activeJob, status, appointments: [{ ...proposed, type }],
        installationPaymentReadiness: type === "INSTALLATION" ? { schedule: true, start: false } : undefined };
      assert.ok(response(render({ initialJob, userRole: "client", userId: 4 })));
      assert.ok(!response(render({ userId: 2 })));
      assert.ok(!start(render({ userRole: "operator" })));
      assert.ok(start(render({ initialJob: { ...initialJob, appointments: [] } })));
    }
    assert.ok(!response(render({ initialJob: { ...activeJob, status: "SCHEDULING" }, userId: 4, userRole: "client" })));
  });

  const dateButton = (nodes, label) => nodes.find(n => n?.type === "Button" && descendants(n).includes(label));
  const replaceDate = nodes => dateButton(nodes, es ? "Proponer otra fecha" : "Propose another date");
  const sendDate = nodes => dateButton(nodes, es ? "Enviar nueva propuesta" : "Send new proposal");
  const nextDate = "2099-03-03T10:00";
  const changedAppointment = { ...proposed, id: 22, startsAt: new Date(nextDate).toISOString(), note: "Tuesday" };
  const changedJob = { ...activeJob, appointments: [changedAppointment, { ...proposed, status: "SUPERSEDED" }] };

  test(locale + " only an admin can replace a pending remeasurement, without altering other scheduling options", () => {
    const render = detailRenderer({ userId: 2, userRole: "admin", initialJob: activeJob, locale }, {});
    assert.ok(replaceDate(render()));
    for (const userRole of ["operator", "dealer", "client", "technician"]) {
      assert.ok(!replaceDate(render({ userRole })));
    }
    for (const initialJob of [
      canceledJob, { ...activeJob, canceledAt: "2026-01-09" },
      { ...activeJob, estimate: { ...activeJob.estimate, status: { name: "Canceled" } } },
      { ...activeJob, status: "MEASUREMENT_SCHEDULED" }, { ...activeJob, status: "COMPLETED" },
      { ...activeJob, appointments: [{ ...proposed, status: "ACCEPTED" }] },
      { ...activeJob, appointments: [proposed, changedAppointment] },
      { ...activeJob, status: "SCHEDULING", appointments: [{ ...proposed, type: "INSTALLATION" }] },
    ]) {
      const nodes = render({ userRole: "admin", initialJob });
      assert.ok(!replaceDate(nodes) && !start(nodes) && !sendDate(nodes));
    }
    for (const userRole of ["admin", "operator"]) {
      const nodes = render({ userRole, initialJob: { ...activeJob, appointments: [{ ...proposed, status: "RESCHEDULE_REQUESTED" }] } });
      assert.ok(start(nodes) && !replaceDate(nodes));
    }
  });

  test(locale + " admin can discard a draft or send one replacement and the owner can respond only to the new date", async () => {
    const proposals = [], responses = [];
    const render = detailRenderer({ initialJob: activeJob, userRole: "admin", userId: 2, locale }, {
      async proposeInstallationAppointment(...args) { proposals.push(args); return changedJob; },
      async respondInstallationAppointment(...args) { responses.push(args); return changedJob; },
    });
    const note = nodes => nodes.find(n => n?.props?.placeholder === (es ? "Nota de la cita" : "Appointment note"));
    const end = nodes => nodes.find(n => n?.props?.id === "installation-appointment-end");
    replaceDate(render()).props.onClick();
    assert.equal(sendDate(render()).props.disabled, true);
    start(render()).props.onChange({ target: { value: nextDate } });
    note(render()).props.onChange({ target: { value: "Discard" } });
    dateButton(render(), es ? "Mantener fecha pendiente" : "Keep pending date").props.onClick();
    assert.ok(replaceDate(render()) && !start(render()));
    assert.equal(proposals.length, 0);
    replaceDate(render()).props.onClick();
    assert.equal(start(render()).props.value, "");
    assert.equal(note(render()).props.value, "");
    start(render()).props.onChange({ target: { value: nextDate } });
    end(render()).props.onChange({ target: { value: "2099-03-03T11:00" } });
    note(render()).props.onChange({ target: { value: changedAppointment.note } });
    const send = sendDate(render());
    await Promise.all([send.props.onClick(), send.props.onClick()]);
    assert.deepEqual(proposals, [[activeJob.id, {
      type: "REMEASUREMENT", replaceAppointmentId: proposed.id, startsAt: changedAppointment.startsAt,
      endsAt: new Date("2099-03-03T11:00").toISOString(), note: changedAppointment.note,
    }]]);
    const history = render();
    assert.ok(!start(history) && !response(history) && replaceDate(history));
    assert.ok(history.includes(es ? "Sustituida" : "Superseded"));
    assert.ok(history.includes(proposed.note) && history.includes(changedAppointment.note));
    const ownerView = render({ userRole: "client", userId: 4 });
    const accept = ownerView.filter(n => n?.type === "Button" && n.props.children === (es ? "Aceptar la fecha" : "Accept schedule"));
    assert.equal(accept.length, 1);
    await accept[0].props.onClick();
    assert.deepEqual(responses, [[changedAppointment.id, "ACCEPT", undefined]]);
  });

  test(locale + " a stale edit cannot override the owner's acceptance or another admin's proposal", async () => {
    const errors = [];
    let posts = 0, refreshes = 0;
    const render = detailRenderer({ initialJob: activeJob, userId: 2, userRole: "admin", locale }, {
      async proposeInstallationAppointment() {
        posts++;
        throw conflict("This appointment proposal is no longer awaiting a response.");
      },
    }, { refresh: () => refreshes++, onError: message => errors.push(message) });
    replaceDate(render()).props.onClick();
    start(render()).props.onChange({ target: { value: nextDate } });
    await sendDate(render()).props.onClick();
    assert.equal(posts, 1);
    assert.equal(refreshes, 1);
    assert.match(errors[0], es ? /pendiente de respuesta/ : /no longer awaiting/);
    assert.ok(!sendDate(render()) && !replaceDate(render()));
    const accepted = { ...activeJob, status: "MEASUREMENT_SCHEDULED", appointments: [{ ...proposed, status: "ACCEPTED" }] };
    assert.ok(!replaceDate(render({ initialJob: accepted })));
    replaceDate(render({ initialJob: activeJob })).props.onClick();
    start(render()).props.onChange({ target: { value: nextDate } });
    assert.ok(!sendDate(render({ initialJob: changedJob })));
    replaceDate(render()).props.onClick();
    assert.equal(start(render()).props.value, "");
    assert.equal(posts, 1);
  });

  test(locale + " refreshes stale proposals and responses once without repeating the action", async () => {
    for (const propose of [false, true]) {
      const errors = [];
      let posts = 0, refreshes = 0;
      const reject = async () => {
        posts++;
        throw conflict(propose ? "This appointment is no longer available at the current installation stage."
          : "This appointment is no longer available because the installation was canceled.");
      };
      const render = detailRenderer({
        initialJob: propose ? { ...activeJob, appointments: [] } : activeJob,
        userId: propose ? 2 : 4, userRole: propose ? "operator" : "client", locale,
      }, { proposeInstallationAppointment: reject, respondInstallationAppointment: reject },
      { refresh: () => refreshes++, onError: message => errors.push(message) });
      if (propose) {
        start(render()).props.onChange({ target: { value: "2026-02-05T10:00" } });
        const save = render().find(n => n?.type === "Button" && descendants(n).includes(
          es ? "Proponer fecha para la nueva medición" : "Propose remeasurement date"));
        await save.props.onClick();
      } else {
        response(render()).props.onClick();
        await new Promise(resolve => setImmediate(resolve));
      }
      assert.ok(!response(render()) && !start(render()));
      assert.ok(render({ initialJob: canceledJob }).includes(proposed.note));
      assert.equal(refreshes, 1);
      assert.equal(posts, 1);
      assert.equal(errors.length, 1);
      assert.match(errors[0], propose ? (es ? /etapa actual/ : /current installation stage/) : (es ? /se canceló/ : /was canceled/));
    }
  });

  test(locale + " estimate and order panels refresh the job after a stale response", async () => {
    for (const order of [false, true]) {
      const initialJob = order ? { ...activeJob, status: "INSTALLATION_PAID", appointments: [{ ...proposed, type: "INSTALLATION" }] } : activeJob;
      const errors = [];
      let posts = 0, refreshes = 0, reads = 0;
      const render = detailRenderer({
        initialJob, locale, currentUserId: 4, estimateOwnerId: 4, estimateId: 12, isOwner: true, estimateStatus: "Active",
        order: order ? { idEst: 12, estimate: initialJob.estimate } : null, suggestedAddress: {}, estimatePayments: [], pieces: [],
      }, {
        getInstallationServices: async () => [],
        getEstimateInstallation: async () => ++reads === 1 ? activeJob : canceledJob,
        async respondInstallationAppointment(id, choice) {
          posts++;
          assert.equal(id, proposed.id);
          assert.equal(choice, "ACCEPT");
          throw conflict("This appointment proposal is no longer awaiting a response.");
        },
      }, {
        file: order ? "components/orders/order-installation-panel.tsx" : "components/estimates/installation-estimate-panel.tsx",
        component: order ? "OrderInstallationPanel" : "InstallationEstimatePanel",
        refresh: () => refreshes++, onError: message => errors.push(message),
      });
      render();
      await new Promise(resolve => setImmediate(resolve));
      const label = es ? (order ? "Aceptar fecha" : "Aceptar fecha y hora") : "Accept schedule";
      await render().find(n => n?.type === "Button" && n.props.children === label).props.onClick();
      assert.ok(!response(render()));
      assert.equal(posts, 1);
      assert.equal(refreshes, order ? 1 : 0);
      assert.equal(reads, order ? 0 : 2);
      if (order) {
        const current = render({ initialJob: canceledJob }).find(n => n?.type === "InstallationQuoteSummary");
        assert.equal(current.props.job.status, "CANCELED");
      } else {
        assert.ok(render().includes(es ? "Instalación cancelada" : "Installation canceled"));
      }
      assert.equal(errors.length, 1);
      assert.match(errors[0], es ? /ya no está pendiente/ : /no longer awaiting/);
    }
  });

  test(locale + " keeps canceled permits read-only, including a legacy job with a recorded cancellation date", () => {
    for (const userRole of ["admin", "operator", "dealer", "client", "technician"]) {
      const initialJob = {
        ...paidInstallation({ status: "CANCELED" }), paymentSchedule: {}, permit,
        manualDiscountSummary: { city: { total: 0 }, permit: { total: 0 } },
      };
      const render = detailRenderer({ initialJob, userId: 4, userRole, locale }, { updateInstallationPermit: assert.fail });
      const nodes = render();
      assert.equal(savePermit(nodes), undefined);
      assert.ok(!nodes.some(node => node?.props?.id?.startsWith?.("permit-")));
      assert.match(text(nodes), historyMessage);
      assert.ok(nodes.includes(es ? "Presentado" : "Submitted"));
      assert.ok(nodes.includes("$1,500.00"));
      assert.ok(nodes.includes(es ? "Sin registrar" : "Not recorded"));
      assert.doesNotMatch(text(nodes), /permit can be submitted|permiso se puede presentar|Included in the project payment|Incluida en el plan de pagos/i);
      assert.equal(nodes.includes(permit.notes), ["admin", "operator"].includes(userRole));
      const pending = render({ initialJob: { ...initialJob, permit: { ...permit, status: "PAYMENT_PENDING" } } });
      assert.ok(pending.includes(es ? "Pendiente" : "Pending"));
      assert.doesNotMatch(text(pending), /payment pending|pago pendiente/i);
      const legacy = render({ initialJob: {
        ...paidInstallation({ plan: false, status: "PERMIT_PROCESSING" }), canceledAt: "2026-11-01T12:00:00Z",
        permit: { ...permit, status: "APPROVED", cityFee: 310 },
      } });
      assert.equal(savePermit(legacy), undefined);
      assert.ok(legacy.includes("$310.00"));
      assert.ok(legacy.includes(es ? "Aprobado" : "Approved"));
    }
  });

  test(locale + " refreshes a permit canceled in another session and shows only saved notes", async () => {
    const initialJob = { ...paidInstallation(), paymentSchedule: {}, permit };
    const errors = [];
    let refreshes = 0;
    const render = detailRenderer({ initialJob, userId: 1, userRole: "admin", locale }, {
      async updateInstallationPermit() {
        throw Object.assign(new Error("This installation was canceled. Permit information is read-only."), { status: 409 });
      },
    }, { refresh: () => refreshes++, onError: error => errors.push(error) });
    render().find(node => node?.props?.id === "permit-notes").props.onChange({ target: { value: "Unsaved" } });
    const save = savePermit(render());
    assert.equal(save.props.disabled, false);
    await save.props.onClick();
    assert.match(errors[0], historyMessage);
    assert.equal(refreshes, 1);
    assert.equal(savePermit(render()), undefined);
    assert.ok(render().includes(permit.notes));
    assert.ok(!render().includes("Unsaved"));
  });

  test(locale + " respects independent server payment checks for scheduling and starting", () => {
    const job = paidInstallation({ order: true });
    const begin = nodes => action(nodes, es ? "Iniciar instalación" : "Start installation");
    for (const userRole of ["admin", "operator", "dealer", "client"]) {
      const staff = ["admin", "operator"].includes(userRole);
      for (const [schedule, beginWork, status] of [
        [false, false, "PAID"], [true, true, "REFUNDED"], [true, false, "PENDING"], [false, true, "PAID"],
      ]) {
        const initialJob = { ...job, installationPaymentReadiness: { schedule, start: beginWork },
          estimate: { ...job.estimate, order: { ...job.estimate.order,
            deliveries: [{ type: "INSTALLATION_OVERRIDE", status: "COMPLETED", payment: { status } }] } } };
        const nodes = detailRenderer({ initialJob, userId: 4, userRole, locale }, {})();
        assert.equal(Boolean(start(nodes)), staff && schedule);
        assert.equal(Boolean(begin(nodes)), staff && beginWork);
      }
    }
    const initialJob = { ...job, installationPaymentReadiness: undefined };
    const nodes = detailRenderer({ initialJob, userId: 1, userRole: "admin", locale }, {})();
    assert.equal(start(nodes), undefined);
    assert.equal(begin(nodes), undefined);
  });

  test(locale + " refreshes a stale installation start after a delivery change without retrying", async () => {
    const begin = nodes => action(nodes, es ? "Iniciar instalación" : "Start installation");
    for (const [userRole, message, translated] of [
      ["admin", "The delivery charge must be paid before installation can start.", "Es necesario pagar la entrega antes de iniciar la instalación."],
      ["operator", "The order must be delivered beforehand or assigned to delivery with installation.", "La orden debe estar entregada o tener asignada la entrega con instalación."],
    ]) {
      const initialJob = paidInstallation({ order: true });
      const order = { id: 18, status: { name: "Ready to pick up" }, fulfillmentMethod: "INSTALLATION_DELIVERY" };
      initialJob.estimate.order = order;
      const errors = [], calls = [];
      let refreshes = 0;
      const render = detailRenderer({ initialJob, userId: 4, userRole, locale }, {
        startInstallation: async id => { calls.push(id); throw Object.assign(new Error(message), { status: 400 }); },
      }, { refresh: () => refreshes++, onError: error => errors.push(error) });
      await begin(render()).props.onClick();
      assert.deepEqual(errors, [es ? translated : message]);
      assert.equal(refreshes, 1);
      assert.equal(begin(render()), undefined);
      const blocked = userRole === "admin" ? { ...initialJob, installationPaymentReadiness: { schedule: false, start: false } }
        : { ...initialJob, estimate: { ...initialJob.estimate, order: { ...order, fulfillmentMethod: "COMPANY_DELIVERY" } } };
      assert.equal(begin(render({ initialJob: blocked })), undefined);
      assert.ok(begin(render({ initialJob: userRole === "admin" ? initialJob : paidInstallation({ order: true }) })));
      assert.deepEqual(calls, [initialJob.id]);
    }
  });

  test(locale + " preserves active permit edits, scheduling and start requirements", async () => {
    const initialJob = { ...paidInstallation({ order: true }), paymentSchedule: {}, permit };
    const calls = [];
    const render = detailRenderer({ initialJob, userId: 1, userRole: "operator", locale }, {
      async updateInstallationPermit(id, data) {
        calls.push({ id, data });
        return { ...initialJob, permit: { ...permit, ...data } };
      },
    });
    const start = nodes => nodes.find(n => n?.type === "Button" &&
      n.props.children === (es ? "Iniciar instalación" : "Start installation"));
    assert.ok(render().includes(es ? "Proponer fecha para la instalación" : "Propose installation date"));
    assert.equal(start(render()).props.disabled, true);
    render().find(node => node?.type === "Select" && descendants(node).includes(es ? "Aprobado" : "Approved"))
      .props.onValueChange("APPROVED");
    render().find(node => node?.props?.id === "permit-city-fee").props.onChange({ target: { value: "310" } });
    const save = savePermit(render());
    assert.equal(save.props.disabled, false);
    await save.props.onClick();
    assert.deepEqual(calls, [{ id: 7, data: { status: "APPROVED", cityFee: 310, notes: permit.notes } }]);
    assert.equal(start(render()).props.disabled, false);
    assert.equal(start(render({ initialJob: { ...initialJob, permit: null } })).props.disabled, false);
  });

  test(locale + " hides direct cancellation for an order with a plan while keeping installation controls", () => {
    const initialJob = paidInstallation({ order: true, allowed: false, block: "ORDER_WITH_PLAN" });
    const render = detailRenderer({ initialJob, userId: 1, userRole: "admin", locale }, { cancelInstallation: assert.fail });
    const nodes = render();
    assertNoCancellation(nodes);
    assert.match(notice(nodes), blockedPrefix);
    assert.match(notice(nodes), es ? /plan de pagos/i : /payment plan/i);
    assert.ok(nodes.includes(es ? "Iniciar instalación" : "Start installation"));
    assert.ok(nodes.some(n => n?.type === "Link" && n.props.href === "/orders/18"));
  });

  test(locale + " explains each cancellation block to staff and never offers a confirmation", () => {
    const render = detailRenderer({ userId: 1, userRole: "admin", locale }, { cancelInstallation: assert.fail });
    for (const [block, detail] of [
      ["OPEN_CHECKOUT", es ? /pago en curso/i : /payment in progress/i],
      ["INSTALLATION_DELIVERY_REVIEW", es ? /entrega asociada/i : /associated delivery/i],
      ["MATERIAL_REVISION", es ? /revisión de materiales/i : /material revision/i],
      ["DEPOSIT_REFUNDED", es ? /reembolsó el depósito/i : /deposit was refunded/i],
      ["INSTALLATION_PAID", es ? /pagó el saldo/i : /balance has been paid/i],
      ["IN_PROGRESS", es ? /trabajo ya comenzó/i : /work has started/i],
      ["COMPLETED", es ? /trabajo ya terminó/i : /work is complete/i],
    ]) {
      const terminal = ["IN_PROGRESS", "COMPLETED"].includes(block);
      const initialJob = paidInstallation({ allowed: false, block, order: terminal, plan: !terminal,
        status: terminal ? block : undefined });
      if (block === "OPEN_CHECKOUT") initialJob.estimate.payments = [
        { type: "INSTALLMENT", status: "PENDING", stripeSessionId: "open" },
      ];
      if (block === "DEPOSIT_REFUNDED") Object.assign(initialJob.payments[0], {
        status: "REFUNDED", netPaidBaseAmount: 0, refundCreditAmount: 250,
      });
      if (block === "INSTALLATION_PAID") initialJob.payments.push({ type: "INSTALLATION", status: "PAID", baseAmount: 0 });
      const nodes = render({ initialJob });
      assertNoCancellation(nodes);
      assert.match(notice(nodes), blockedPrefix, block);
      assert.match(notice(nodes), detail);
    }
  });

  test(locale + " keeps staff cancellation controls and messages private", () => {
    const render = detailRenderer({ userId: 4, locale }, { cancelInstallation: assert.fail });
    for (const userRole of ["client", "dealer"]) {
      for (const initialJob of [paidInstallation({ allowed: true }),
        paidInstallation({ order: true, allowed: false, block: "ORDER_WITH_PLAN" })]) {
        const nodes = render({ userRole, initialJob });
        assertNoCancellation(nodes);
        assert.doesNotMatch(text(nodes), blockedPrefix);
      }
    }
  });

  test(locale + " requires a current permission to confirm paid installation cancellation", () => {
    const render = detailRenderer({ userId: 4, userRole: "operator", locale }, { cancelInstallation: assert.fail });
    assertNoCancellation(render({ initialJob: paidInstallation() }));
    const unpaid = paidInstallation({ allowed: false, status: "DEPOSIT_PAYMENT_PENDING" });
    unpaid.payments = [];
    const estimate = render({ initialJob: unpaid });
    assertNoCancellation(estimate);
    assert.doesNotMatch(text(estimate), blockedPrefix);
    const initialJob = paidInstallation({ allowed: true });
    button(render({ initialJob })).props.onClick();
    assert.equal(dialog(render()).props.isOpen, true);
    const blocked = render({ initialJob: paidInstallation({ allowed: false, block: "OPEN_CHECKOUT" }) });
    assertNoCancellation(blocked);
    assert.match(notice(blocked), blockedPrefix);
    const restored = render({ initialJob });
    assert.ok(button(restored));
    assert.ok(!dialog(restored)?.props.isOpen);
  });

  test(locale + " uses the server's net deposit for cancellation and preserves waiver access", () => {
    const initialJob = paidInstallation({ allowed: true });
    initialJob.depositSummary.netDeposit = "183.45";
    const render = detailRenderer({ initialJob, userId: 1, userRole: "admin", locale }, { cancelInstallation: assert.fail });
    const nodes = render();
    assert.match(dialog(nodes).props.description, /\$183\.45/);
    assert.doesNotMatch(dialog(nodes).props.description, /\$250\.00/);
    assertNoCancellation(render({ initialJob: { ...initialJob, depositSummary: undefined } }));

    const waive = es ? "Aceptar las medidas y omitir el depósito" : "Accept measurements and waive deposit";
    const job = paidInstallation({ allowed: false, status: "DEPOSIT_PAYMENT_PENDING" });
    job.estimate.user = { role: { name: "dealer" }, dealerMode: "INTERNAL" };
    job.payments = [];
    assert.ok(!action(render({ initialJob: job }), waive));
    const unpaid = { ...job, depositSummary: { hasDepositCredit: false, hasNetDeposit: false } };
    assert.ok(action(render({ initialJob: unpaid }), waive));
    assert.ok(action(render({ userRole: "dealer", userId: 4 }), waive));
    assert.ok(!action(render({ userRole: "dealer", userId: 5 }), waive));
    assert.ok(!action(render({ userRole: "operator", userId: 4 }), waive));
  });

  test(locale + " distinguishes credited payments from retained deposits in customer notices", async () => {
    const depositSummary = { hasDepositCredit: true, hasNetDeposit: false };
    const initialJob = { ...activeJob, payments: [], depositSummary };
    const render = detailRenderer({ initialJob, userId: 4, userRole: "client", locale }, {});
    const serviceNotice = es ? /Puedes solicitar servicios adicionales/ : /You can request additional services/;
    assert.match(text(render()), serviceNotice);
    assert.doesNotMatch(text(render({ initialJob: { ...initialJob,
      depositSummary: { ...depositSummary, hasDepositCredit: false } } })), serviceNotice);
    const retainedNotice = es ? /El depósito se retuvo/ : /The deposit was retained/;
    for (const hasNetDeposit of [true, false]) {
      const job = { ...canceledJob, payments: [], depositSummary: { ...depositSummary, hasNetDeposit } };
      const estimate = quoteRenderer("estimate", job, { getEstimateInstallation: async () => job });
      estimate();
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(retainedNotice.test(text(estimate())), hasNetDeposit);
    }
  });

  test(locale + " preserves allowed pre-order and legacy order cancellations, reason and retained deposit", async () => {
    for (const order of [false, true]) {
      const initialJob = paidInstallation({ allowed: true, order, plan: !order });
      const calls = [];
      const render = detailRenderer({ initialJob, userId: 1, userRole: "admin", locale }, {
        async cancelInstallation(...args) {
          calls.push(args);
          return { ...initialJob, status: "CANCELED", canCancelPaidInstallation: false };
        },
      });
      reason(render()).props.onChange({ target: { value: "  Customer request  " } });
      button(render()).props.onClick();
      const confirmation = dialog(render()).props;
      assert.equal(confirmation.isOpen, true);
      assert.match(confirmation.description, /\$250\.00/);
      assert.match(confirmation.description, es ? /no reducirá el saldo de materiales/ : /will not reduce the material balance/);
      assert.deepEqual(calls, []);
      await confirmation.onConfirm();
      assert.deepEqual(calls, [[7, "Customer request"]]);
      assertNoCancellation(render());
    }
  });

  test(locale + " reconfirms the exact unpaid delivery after a conflict on a legacy installation", async () => {
    const charge = { deliveryId: 15, amount: "120.00", updatedAt: "2027-01-01T10:00:00.000Z" };
    const current = { ...charge, amount: "165.00", updatedAt: "2027-01-01T11:00:00.000Z" };
    const initialJob = { ...paidInstallation({ allowed: true, order: true, plan: false }), installationDeliveryCancellation: charge };
    const calls = [], errors = [];
    let refreshes = 0;
    const api = load(path.join(root, "app/api/installations.api.ts"), {
      "./_base": { apiFetch: async (url, options) => {
        calls.push([url, options]);
        if (calls.length === 1) throw Object.assign(new Error("The delivery changed. Refresh the installation and review the cancellation again."), { status: 409 });
        return { ...initialJob, status: "CANCELED", canCancelPaidInstallation: false };
      } },
    });
    const render = detailRenderer({ initialJob, userId: 1, userRole: "operator", locale }, api,
      { refresh: () => refreshes++, onError: message => errors.push(message) });
    assert.match(text(render()), /\$120\.00/);
    reason(render()).props.onChange({ target: { value: "  Customer request  " } });
    button(render()).props.onClick();
    const confirmation = dialog(render()).props;
    assert.match(confirmation.description, /\$250\.00.*\$120\.00/);
    assert.match(confirmation.description, es ? /recogida o entrega/ : /pickup or delivery/);
    await confirmation.onConfirm();
    assertNoCancellation(render());
    assert.equal(refreshes, 1);
    assert.match(errors[0], es ? /La entrega cambió/ : /The delivery changed/);
    const updated = render({ initialJob: { ...initialJob, installationDeliveryCancellation: current } });
    assert.equal(dialog(updated).props.isOpen, false);
    assert.equal(calls.length, 1);
    button(updated).props.onClick();
    assert.match(dialog(render()).props.description, /\$165\.00/);
    await dialog(render()).props.onConfirm();
    assert.deepEqual(calls, [charge, current].map(installationDeliveryCancellation => [
      "/api/installations/7/cancel", { method: "POST", body: { reason: "Customer request", installationDeliveryCancellation } },
    ]));
    assertNoCancellation(render());
    await api.cancelInstallation(7, "Other");
    assert.deepEqual(calls.at(-1)[1].body, { reason: "Other" });
  });

  test(locale + " refreshes the installation if an order was created during confirmation", async () => {
    const initialJob = paidInstallation({ allowed: true });
    const errors = [];
    let refreshes = 0;
    const render = detailRenderer({ initialJob, userId: 1, userRole: "admin", locale }, {
      async cancelInstallation() {
        throw Object.assign(new Error("Installation cannot be canceled because it is part of the payment plan for an existing order."), { status: 400 });
      },
    }, { refresh: () => refreshes++, onError: message => errors.push(message) });
    button(render()).props.onClick();
    await dialog(render()).props.onConfirm();
    assert.equal(refreshes, 1);
    assert.match(errors[0], blockedPrefix);
    assert.equal(dialog(render()).props.isOpen, false);
    const updated = render({ initialJob: paidInstallation({ allowed: false, block: "ORDER_WITH_PLAN", order: true }) });
    assertNoCancellation(updated);
    assert.equal(notice(updated), errors[0]);
  });
}

const job = {
  id: 54, status: "QUOTE_DRAFT", updatedAt: "2026-01-29T20:45:00Z",
  estimate: { number: "EST999", order: { number: "ORD999" }, user: {
    firstName: "Real", lastName: "Name", username: "PrivateUser", role: { name: "dealer" },
  } },
  unitCount: 3,
  latestQuote: { version: 3, total: "130.85", approvalReason: "PERMIT_REVISION" },
  nextAppointment: { type: "REMEASUREMENT", status: "ACCEPTED", startsAt: "2026-01-29T20:45:00Z" },
};

for (const locale of ["en", "es"]) {
  test("installation list in " + locale + " preserves customer data, visibility and filter URLs", () => {
    let target;
    const { InstallationsHeader, InstallationsTable } = load(path.join(root, "app/installations/installations-table.tsx"), {
      "@/contexts/PortalLanguageContext": { usePortalLanguage: () => ({ locale }) },
      "next/navigation": { useRouter: () => ({ push: href => { target = href; } }) },
      react: { useEffect() {}, useState: initial => [initial, () => {}], useTransition: () => [false, fn => fn()] },
    });
    const query = { scope: "active", page: 2, pageSize: 25, search: "Client 9" };
    const result = { items: [job], total: 44, page: 2, pageSize: 25, totalPages: 2 };
    const render = isAdmin => descendants(InstallationsTable({ result, query, isAdmin }));
    const spanish = locale === "es";
    const nodes = render(true);
    const copy = nodes.filter(value => typeof value === "string").join("");
    for (const label of ["Real Name", "PrivateUser", "$130.85", spanish ? "Orden #ORD999" : "Order #ORD999",
      spanish ? "Nueva medición" : "Remeasurement", spanish ? "Aceptada" : "Accepted",
      spanish ? "Revisión por cambios del permiso en curso" : "Permit revision in progress"]) {
      assert.ok(copy.includes(label), label);
    }
    assert.ok(descendants(InstallationsHeader({ isAdmin: false })).includes(spanish ? "Instalaciones" : "Installations"));
    assert.ok(!render(false).includes("PrivateUser"));
    const link = nodes.find(node => node?.type === "Link");
    assert.deepEqual(link.props.href, { pathname: "/installations/54", query: { returnTo: "/installations?page=2&search=Client+9" } });
    const stage = nodes.find(node => node?.type === "Select" && node.props.value === "ALL");
    stage.props.onValueChange("COMPLETED");
    assert.equal(target, "/installations?scope=completed&status=COMPLETED&search=Client+9");
  });
}
