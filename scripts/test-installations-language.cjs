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
function detailRenderer(props, api, {
  refresh, onError = assert.fail,
  file = "app/installations/[id]/installation-detail-client.tsx", component = "InstallationDetailClient",
} = {}) {
  const states = [], effects = [];
  let index, pending, dirty;
  const { [component]: Component } = load(path.join(root, file), {
    "@/contexts/PortalLanguageContext": { usePortalLanguage: () => ({ locale: props.locale }) },
    "next/navigation": { useRouter: () => ({ refresh }) },
    sonner: { toast: { success() {}, error: onError } },
    "@/app/api/_base": { isApiError: error => error instanceof Error && typeof error.status === "number" },
    "@/app/api/installations.api": api,
    "@/app/api/payments.api": {},
    "@/lib/use-address-confirmation": { useAddressConfirmation: () => ({}) },
    "./estimate-revision-dialog": ui,
    "./order-payment-section": ui,
    react: {
      useRef(value) { return states[index++] ??= { current: value }; },
      useEffect(run, deps) {
        const key = index++, previous = effects[key];
        if (!previous || deps.some((value, i) => !Object.is(value, previous[i]))) pending.push(run);
        effects[key] = deps;
      },
      useMemo: calculate => calculate(),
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
    let tree, count = 0;
    do {
      assert.ok(++count < 10, "Installation detail effects settle");
      index = 0; pending = []; dirty = false;
      tree = Component({ services: [], returnHref: "/installations", ...props });
      pending.forEach(run => run());
    } while (dirty);
    return descendants(tree);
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
    estimate: {
      idUser: 4, number: "EST-8", user: { role: { name: "client" } },
      status: { name: order ? "Ordered" : "Active" },
      order: order ? { id: 18, status: { name: "Delivered" }, deliveries: [] } : null,
      paymentPlanSnapshot: plan ? { version: 1 } : null,
    },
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
  const closedQuote = "This installation was canceled. Its quote and measurements are read-only.";
  const updatedQuote = "This quote has been updated since you opened it. Please review the latest version before approving or rejecting it.";
  const readOnly = es ? /cotización y las medidas son solo de consulta/ : /quote and measurements are read-only/;
  const reviewMessage = es ? /Revisa la versión actualizada/ : /review the latest version/;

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

  test(locale + " every quote decision is bound to the visible revision and never retries a stale response", async () => {
    for (const view of ["admin", "owner", "estimate", "order"]) {
      const comment = nodes => nodes.find(n => n?.type === "Textarea" &&
        /Approval or rejection comment|Comentario sobre la aprobación|Optional response|Respuesta opcional|Optional comment|Comentario opcional/.test(n.props.placeholder));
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

  test(locale + " canceled revision history distinguishes unapplied proposals from approved changes", () => {
    const { EstimateRevisionDialog } = load(path.join(root, "components/estimates/estimate-revision-dialog.tsx"), { "./estimate-revision-summary": ui });
    const { EstimateRevisionSummary } = load(path.join(root, "components/estimates/estimate-revision-summary.tsx"));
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
    assert.ok(changePermit(render()));
    for (const userRole of ["operator", "dealer", "client", "technician"]) {
      assert.equal(changePermit(render({ userRole })), undefined);
    }
    for (const patch of [{ canChangePermitResponsibility: false }, { canChangePermitResponsibility: undefined },
      { quotes: [] }, { status: "CANCELED" }, { canceledAt: "2026-12-17" }]) {
      assert.equal(changePermit(render({ userRole: "admin", initialJob: { ...permitJob, ...patch } })), undefined);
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
      const initialJob = { ...activeJob, status, appointments: [{ ...proposed, type }] };
      assert.ok(response(render({ initialJob, userRole: "client", userId: 4 })));
      assert.ok(!response(render({ userId: 2 })));
      assert.ok(!start(render({ userRole: "operator" })));
      assert.ok(start(render({ initialJob: { ...initialJob, appointments: [] } })));
    }
    assert.ok(!response(render({ initialJob: { ...activeJob, status: "SCHEDULING" }, userId: 4, userRole: "client" })));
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
