/* Isolated stale-calculation regression tests.
 * Executes PieceForm's actual handler, guard effects, Submit condition and submit
 * callback selected with the TypeScript AST, using real RHF form notifications.
 * React lifecycle is simulated (no DOM renderer); all API requests are deferred
 * mocks. No environment files, network, database or generated application files.
 * Run from frontend: node scripts/test-piece-calculation.cjs */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { createFormControl } = require("react-hook-form");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

const filename = path.resolve(__dirname, "../src/components/estimates/piece-form.tsx");
const source = ts.createSourceFile(filename, fs.readFileSync(filename, "utf8"),
  ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const component = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "PieceForm");
assert.ok(component?.body, "Real PieceForm source exists");
const statements = component.body.statements;
function containsIdentifier(node, name) {
  return (ts.isIdentifier(node) && node.text === name)
    || Boolean(ts.forEachChild(node, child => containsIdentifier(child, name)));
}
function declaration(name, list = statements, file = source) {
  const node = list.find(node => (ts.isFunctionDeclaration(node) && node.name?.text === name)
    || (ts.isVariableStatement(node) && node.declarationList.declarations.some(d => d.name.getText(file) === name)));
  assert.ok(node, `Real declaration ${name} exists`);
  return node.getText(file);
}
function jsxAttribute(tag, attr, predicate = () => true) {
  const found = [];
  function visit(node) {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))
      && node.tagName.getText(source) === tag && predicate(node)) {
      const attribute = node.attributes.properties.find(prop => ts.isJsxAttribute(prop) && prop.name.text === attr);
      if (attribute?.initializer && ts.isJsxExpression(attribute.initializer)) found.push(attribute.initializer.expression.getText(source));
    }
    ts.forEachChild(node, visit);
  }
  visit(component);
  assert.equal(found.length, 1, `Exactly one ${tag}.${attr} selected`);
  return found[0];
}
const submitDisabled = jsxAttribute("Button", "disabled", node => node.attributes.properties.some(prop =>
  ts.isJsxAttribute(prop) && prop.name.text === "type" && prop.initializer?.text === "submit"));
const submitCallback = jsxAttribute("form", "onSubmit");
let calculateLabel;
function findCalculateLabel(node) {
  if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === "Button"
    && node.openingElement.attributes.properties.some(prop => ts.isJsxAttribute(prop)
      && prop.name.text === "onClick" && containsIdentifier(prop.initializer, "handleCalculate"))) {
    calculateLabel = source.text.slice(node.openingElement.end, node.closingElement.getStart(source));
  }
  ts.forEachChild(node, findCalculateLabel);
}
findCalculateLabel(component);
assert.ok(calculateLabel, "Calculate button is present");
const calculateLabelCode = compile(`return (<> ${calculateLabel} </>);`);
const horizontalInput = attribute => jsxAttribute("Input", attribute, node => containsIdentifier(node, "handleHorizontalHeightChange"));
const horizontalInputValue = horizontalInput("value");
const horizontalInputChange = horizontalInput("onChange");
const horizontalInputBlur = horizontalInput("onBlur");
const guardNames = ["latestCalculationRef", "calculationValuesVersionRef"];
// Before the fix these declarations/effects are absent. The same behavioral
// tests therefore execute the original handler and reproduce its stale writes.
const guardStatements = statements.filter(node =>
  (ts.isVariableStatement(node) && node.declarationList.declarations.some(d => guardNames.includes(d.name.getText(source))))
  || (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)
    && ["useEffect", "useLayoutEffect"].includes(node.expression.expression.getText(source))
    && containsIdentifier(node, "calculationValuesVersionRef")));
function compile(code) {
  return ts.transpileModule(code, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
    jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
}
const handlerCode = compile([
  declaration("t"), declaration("languageRef"),
  ...statements.filter(node => ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)
    && node.expression.expression.getText(source) === "useLayoutEffect" && containsIdentifier(node, "languageRef")).map(node => node.getText(source)),
  declaration("withoutInactiveDimensions", source.statements),
  declaration("MIN_HORIZONTAL_HEIGHT_IN", source.statements),
  declaration("hasDoorDesign"), declaration("muntinAllowed"),
  declaration("doorDesignOptions"), declaration("currentDoorDesign"), declaration("doorDesignError"),
  declaration("fixedShape"),
  ...statements.filter(node => ts.isExpressionStatement(node) && containsIdentifier(node, "fixedShape")
    && containsIdentifier(node, "clearErrors")).map(node => node.getText(source)),
  declaration("previousDoorContext"),
  ...statements.filter(node => ts.isExpressionStatement(node) && containsIdentifier(node, "previousDoorContext")).map(node => node.getText(source)),
  ...guardStatements.map(node => node.getText(source)),
  ...statements.filter(node => ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)
    && node.expression.expression.getText(source) === 'useLayoutEffect' && node.getText(source).includes('garageFrameSelection.idFrameColor')).map(node => node.getText(source)),
  declaration("validateFixedShapeHeights"), declaration("handleCalculate"), declaration("handleUnlock"),
  declaration("changeGarageDesign"), declaration("changeDoorDesign"),
  declaration("handleHorizontalHeightChange"), declaration("handleRemoveHorizontalHeight"),
  "return { calculate: handleCalculate, unlock: handleUnlock, changeDesign: changeGarageDesign, changeDoorDesign, doorDesignError, currentDoorDesign, doorDesignOptions, handleHorizontalHeightChange, handleRemoveHorizontalHeight, validateFixedShapeHeights };",
].join("\n"));
const forbiddenNetwork = () => { throw new Error("Network access is forbidden in calculation tests"); };
globalThis.fetch = forbiddenNetwork;
for (const name of ["node:http", "node:https"]) {
  const transport = require(name);
  transport.request = transport.get = forbiddenNetwork;
}
function evaluate(code, scope) {
  const values = { fetch: forbiddenNetwork, process: { env: {} }, ...scope };
  return new Function(...Object.keys(values), code)(...Object.values(values));
}
function loadPureModule(relative) {
  const exports = {};
  evaluate(compile(fs.readFileSync(path.resolve(__dirname, relative), "utf8")), { exports,
    require(name) {
      if (name === "@/lib/garage-design-templates") return loadPureModule("../src/lib/garage-design-templates.ts");
      throw new Error(`Unexpected pure module dependency: ${name}`);
    },
  });
  return exports;
}
const dimensions = loadPureModule("../src/lib/dimensions.ts");
const formatters = loadPureModule("../src/lib/formatters.ts");
const energy = loadPureModule("../src/lib/energy-ratings.ts");
const pieceLanguage = loadPureModule("../src/lib/piece-form-language.ts");
const halfEyebrow = loadPureModule("../src/lib/half-eyebrow.ts");
const windowRenderer = loadPureModule("../src/components/piece-diagram/window-renderer-spec.ts");
const garageDesign = loadPureModule("../src/components/estimates/piece-garage-design.ts");
const frameRestore = loadPureModule("../src/components/estimates/piece-frame-restore.ts");
const doorDesign = loadPureModule("../src/lib/door-designs.ts");
let energyInput;
function findEnergyInput(node) {
  if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === "Input"
    && node.attributes.properties.some(attribute => ts.isJsxAttribute(attribute)
      && attribute.name.text === "id" && attribute.getText(source).includes('energy-${key}-'))) energyInput = node;
  ts.forEachChild(node, findEnergyInput);
}
findEnergyInput(component);
assert.ok(energyInput, "Energy results use the real PieceForm fields");
let energyGrid = energyInput;
while (energyGrid && !(ts.isBinaryExpression(energyGrid)
  && energyGrid.left.getText(source) === "!isLinearMaterial && !hasSolidGarageDesign")) energyGrid = energyGrid.parent;
assert.ok(energyGrid, "Energy results respect linear product applicability");
let resultsSection = energyGrid.parent;
while (resultsSection && !(ts.isJsxElement(resultsSection)
  && resultsSection.openingElement.tagName.getText(source) === "AccordionItem")) resultsSection = resultsSection.parent;
assert.ok(resultsSection?.openingElement.attributes.getText(source).includes('"item-results"'), "Energy fields belong to Results");
assert.ok(source.text.indexOf("Design Pressures", resultsSection.pos) < energyGrid.pos, "Energy fields follow DP");
const energyResultsCode = compile([
  declaration("energySnapshot"), declaration("energySelection"), declaration("hasCurrentEnergyValues"),
  `return (${energyGrid.getText(source)});`,
].join("\n"));
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const flush = async () => { for (let i = 0; i < 3; i++) await new Promise(setImmediate); };
const initial = {
  id: 7, mark: "W1", idProd: 1, idBrand: 2, idSyst: 3, idConf: 4, idFC: 5,
  idCryst: 6, idTint: 7, idCoat: 8, idPrivacy: 9, width: "36", height: "48", qty: 2,
  screen: false, highBottom: false, highBottomPercent: null, idActiveOption: null,
  idPreparationOption: null, idSillOption: null, idReinforcementOption: null,
  muntin: null, panelCount: null, dealerMarkup: 25, price: 0, subtotal: 0,
  netProfitD: 0, customerPrice: 0, customerSubtotal: 0, total: 0,
  dpPosPsf: null, dpNegPsf: null,
  energyRatingId: null, energySnapshot: null,
  idDesign: null, idDesignColor: null, designSnapshot: null, frameColorBeforeDesignId: null, idDoorDesign: null, doorDesignSnapshot: null,
};
const energyResponse = (overrides = {}) => ({ schemaVersion: 1, status: "AVAILABLE", ratingId: 11,
  uFactor: "1.053", shgc: "0.608", vlt: "0.709", capturedAt: "2026-10-18T22:00:00.000Z",
  selection: Object.fromEntries(["idBrand", "idProd", "idSyst", "idConf", "idCryst", "idTint", "idCoat", "idPrivacy"].map(key => [key, initial[key]])),
  ...overrides });
const response = (price = 100) => ({ idFC: initial.idFC, price, subtotal: price * 2, netProfitD: price / 2,
  customerPrice: price * 1.25, customerSubtotal: price * 2.5,
  regularPrice: price + 10, regularCustomerPrice: (price + 10) * 1.25,
  regularSubtotal: ((price + 10) * 2).toFixed(2), regularCustomerSubtotal: ((price + 10) * 2.5).toFixed(2),
  promotionSnapshot: { label: "Test promotion" }, highBottom: false,
  highBottomPercent: null, muntin: null, panelCount: 2, dpPosPsf: "70", dpNegPsf: "-80",
  energyRatingId: 11, energySnapshot: energyResponse() });

function fixture(options = {}) {
  const form = createFormControl({ defaultValues: structuredClone({ ...initial, ...options.values }) });
  const stopForm = form.subscribe({ formState: { values: true }, callback() {} });
  const registered = new Map();
  const field = name => { if (!registered.has(name)) registered.set(name, form.register(name,
    options.requireGlassOptions && ["idTint", "idCoat", "idPrivacy"].includes(name) ? { required: true, min: 1 } : undefined)); return registered.get(name); };
  Object.keys(form.getValues()).forEach(field);
  const requests = [], prechecks = [], validations = [], validatedFields = [], writes = [], errors = [], successes = [], notices = [], submissions = [];
  const refs = [], effects = [];
  let refIndex = 0, effectIndex = 0, subscriptions = 0, mounted = true;
  const state = { isLocked: options.locked ?? false, hasPendingDealerMarkup: options.pendingMarkup ?? false,
    activeAccordionItems: [], isSubmitting: false, designEnabled: Boolean(options.values?.idDesign || options.values?.idDesignColor), designSelectionError: null };
  const requirements = { requiresWidth: true, requiresHeight: !options.linear, ...options.requirements };
  const calculateMock = kind => (dto, ...context) => {
    const pending = deferred();
    requests.push({ kind, dto: structuredClone(dto), context, ...pending });
    return pending.promise;
  };
  const props = { estimateId: 41, canUseCustomerPricing: true,
    locale: options.locale ?? "en",
    estimateFrameColorId: options.estimateFrameColorId,
    onCalculate: options.revision ? calculateMock("revision") : undefined };
  const scope = {
    ...dimensions, ...formatters, ...frameRestore, ...doorDesign, ...pieceLanguage, ...halfEyebrow, ...windowRenderer,
    props, initialData: { ...initial, ...options.values },
    selectedSystem: options.designSystem ?? { systemFrameColors: [{ idFrameColor: 5, isDefault: true }] },
    availableFrameColors: options.frameColors ?? [{ id: 5, color: "Original" }, { id: 37, color: "Walnut" }],
    selectedConfigUnavailable: false, selectedCrystalUnavailable: false,
    selectedConfig: { id: 4, conf: options.configuration, diagramSpec: options.diagramSpec }, isLinearMaterial: Boolean(options.linear),
    selectedProduct: { allowMuntin: options.allowMuntin, diagramFamily: options.diagramFamily },
    reinforcementRequired: false, dimensionRequirements: requirements,
    widthLabel: "Width", heightLabel: "Height", fixedPanelCount: undefined,
    requiresManualPanelCount: false, highBottomAllowed: true,
    getValues: form.getValues,
    getFieldState: form.getFieldState, clearErrors: form.clearErrors,
    setError: form.setError,
    setValue(name, value, flags) { writes.push({ name, value: structuredClone(value), flags }); form.setValue(name, value, flags); },
    watch(callback) {
      subscriptions++;
      const subscription = form.watch(callback);
      return { unsubscribe() { subscriptions--; subscription.unsubscribe(); } };
    },
    trigger: async names => {
      validatedFields.push([...names]);
      const result = await form.trigger(names);
      if (!options.deferValidation) return result;
      const pending = deferred(); validations.push(pending); return pending.promise;
    },
    validatePiece(dto) {
      const pending = deferred(); prechecks.push({ dto: structuredClone(dto), ...pending });
      if (!options.deferPrecheck) pending.resolve({ ok: true });
      return pending.promise;
    },
    calculatePiece: calculateMock("estimate"),
    toast: { error: message => errors.push(message), success: message => successes.push(message), info: message => notices.push(message) },
    setIsLocked: value => { state.isLocked = value; },
    setDesignEnabled: value => { state.designEnabled = value; },
    setResultsScrollRequest: value => { state.resultsScrollRequest = value; },
    setHasPendingDealerMarkup: value => { state.hasPendingDealerMarkup = value; },
    setActiveAccordionItems: update => { state.activeAccordionItems = typeof update === "function" ? update(state.activeAccordionItems) : update; },
    useRef(initialValue) { const index = refIndex++; return refs[index] ??= { current: initialValue }; },
    useMemo: callback => callback(),
    useLayoutEffect(callback, deps) {
      const index = effectIndex++, previous = effects[index];
      if (previous && deps.every((value, i) => Object.is(value, previous.deps[i]))) return;
      previous?.cleanup?.(); effects[index] = { deps, cleanup: callback() };
    },
  };
  let handlers;
  const render = () => {
    refIndex = 0; effectIndex = 0;
    state.designSelectionError = garageDesign.garageDesignSelectionError({ enabled: state.designEnabled,
      piece: form.getValues(), initial: { ...initial, ...options.values, ...(options.duplicate ? { id: undefined } : {}) },
      diagramFamily: options.diagramFamily ?? 'GARAGE_DOOR', system: options.designSystem });
    const garageFrameSelection = garageDesign.garageDesignFrameSelection({ enabled: state.designEnabled,
      piece: form.getValues(), system: options.designSystem, frameColors: options.frameColors ?? [{ id: 5 }, { id: 37 }] });
    state.designSelectionError ??= garageFrameSelection.error;
    const pieceValues = form.getValues();
    handlers = evaluate(handlerCode, { ...scope, ...state, useEffect: scope.useLayoutEffect, locale: props.locale, garageFrameSelection, pieceValues,
      idProd: pieceValues.idProd, brandId: pieceValues.idBrand, systemId: pieceValues.idSyst, idConf: pieceValues.idConf,
      selectedSysConf: options.configs?.[pieceValues.idConf],
      hasSolidGarageDesign: state.designEnabled && garageDesign.pieceHasSolidGarageDesign(form.getValues(), options.designSystem),
    });
  };
  function languageScope() {
    return { ...pieceLanguage, locale: props.locale, t: text => pieceLanguage.pieceFormText(props.locale, text),
      languageRef: { current: props.locale } };
  }
  render();
  return {
    form, state, requests, prechecks, validations, validatedFields, writes, errors, successes, notices, submissions, props,
    calculate() { return handlers.calculate(); }, render,
    calculateLabel() {
      return renderToStaticMarkup(evaluate(calculateLabelCode, { ...languageScope(), require, exports: {}, Calculator: () => null })).trim();
    },
    changeDesign(enabled, idDesign, idDesignColor, resetContext = false) { handlers.changeDesign(enabled, idDesign, idDesignColor, resetContext); render(); },
    changeDoorDesign(id) { handlers.changeDoorDesign(id); render(); },
    horizontalValue(index) { return evaluate(`return (${horizontalInputValue});`, { value: form.getValues("horizontalHeights")[index] }); },
    changeHorizontal(index, raw) {
      evaluate(compile(`return (${horizontalInputChange});`), { heightIndex: index, handleHorizontalHeightChange: handlers.handleHorizontalHeightChange })({ target: { value: raw } });
      render();
    },
    blurHorizontal(index) {
      evaluate(compile(`return (${horizontalInputBlur});`), { ...dimensions, ...languageScope(), heightIndex: index,
        handleHorizontalHeightChange: handlers.handleHorizontalHeightChange, MIN_HORIZONTAL_HEIGHT_IN: 18, toast: scope.toast,
      })({ target: { value: this.horizontalValue(index) } });
      render();
    },
    removeHorizontal(index) { handlers.handleRemoveHorizontalHeight(index); render(); },
    horizontalPreview() {
      return evaluate(compile([declaration("currentHorizontalHeights"), declaration("horizontalHeightsForPreview"), "return horizontalHeightsForPreview;"].join("\n")),
        { ...dimensions, pieceValues: form.getValues(), useMemo: callback => callback() });
    },
    unlock() { handlers.unlock(); render(); },
    previewArtwork() { return handlers.currentDoorDesign?.artworkKey ?? null; },
    offeredDesigns() { return handlers.doorDesignOptions; },
    async start() { const done = handlers.calculate(); await flush(); return { done }; },
    async change(name, value) { await field(name).onChange({ target: { name, value }, type: "change" }); },
    async blur(name) { await field(name).onBlur({ target: { name, value: form.getValues(name) }, type: "blur" }); },
    async resolve(index, value = response()) { requests[index].resolve(value); await flush(); },
    async reject(index) { requests[index].reject(new Error("Simulated calculation failure")); await flush(); },
    resultsHtml() {
      return renderToStaticMarkup(evaluate(energyResultsCode, {
        ...languageScope(),
        pieceValues: form.getValues(), isLinearMaterial: Boolean(options.linear), index: 0,
        hasSolidGarageDesign: state.designEnabled && garageDesign.pieceHasSolidGarageDesign(form.getValues(), options.designSystem),
        formatEnergyValue: energy.formatEnergyValue, require, exports: {},
        Label: props => React.createElement("label", props), Input: props => React.createElement("input", props),
      }));
    },
    disabled() { return evaluate(`return (${submitDisabled});`, state); },
    async submit() {
      assert.equal(this.disabled(), false, "Submit must be enabled before clicking it");
      const callback = evaluate(compile(declaration("withoutInactiveDimensions", source.statements) + `\nreturn (${submitCallback});`),
        { ...dimensions, ...languageScope(), handleSubmit: form.handleSubmit, onSubmit: values => submissions.push(structuredClone(values)), dimensionRequirements: requirements,
          designSelectionError: state.designSelectionError, doorDesignError: handlers.doorDesignError, toast: scope.toast,
          validateFixedShapeHeights: handlers.validateFixedShapeHeights });
      await callback();
    },
    unmount() {
      if (!mounted) return;
      mounted = false; effects.forEach(effect => effect.cleanup?.()); stopForm();
    },
    subscriptions: () => subscriptions,
  };
}

const tests = [];
const test = (name, run) => tests.push({ name, run });

test("the piece dialog and its form use the portal's language without a language control of their own", () => {
  const pathToDialog = path.join(path.dirname(filename), "piece-modal.tsx");
  const dialog = ts.createSourceFile(pathToDialog, fs.readFileSync(pathToDialog, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  for (const file of [dialog, source]) {
    assert.equal(containsIdentifier(file, "PortalLanguageSwitch"), false);
    assert.equal(containsIdentifier(file, "changeLanguage"), false);
  }
});

// Exercise the editor handlers that actually open the modal and the props it passes to it.
function editorDialogFixture(locale) {
  const editorPath = path.join(path.dirname(filename), "estimate-form.tsx");
  const editor = ts.createSourceFile(editorPath, fs.readFileSync(editorPath, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const body = editor.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === "EstimateForm").body;
  let modal;
  function visit(n) {
    if (ts.isJsxSelfClosingElement(n) && n.tagName.getText(editor) === "PieceModal") modal = n;
    ts.forEachChild(n, visit);
  }
  visit(body);
  assert.ok(modal);
  assert.ok(!modal.attributes.properties.some(p => p.name?.text === "languageSwitch"), "The piece dialog has no language selector");
  const actions = ["handleAddNewPiece", "handleEditPiece", "handleDuplicatePiece"];
  const props = ["open", "locale", "title", "pieceKey", "onCancel", "onOpenChange"];
  const code = compile([
    ...["spanish", "pieceKey", "modalTitle", "closePieceModal", ...actions].map(name => declaration(name, body.statements, editor)),
    `return { ${actions.join(", ")}, ${props.map(name => {
      const attr = modal.attributes.properties.find(p => p.name?.text === name);
      return `${name}: ${attr.initializer.expression.getText(editor)}`;
    }).join(", ")} };`,
  ].join("\n"));
  const scope = {
    locale, pieceModalOpen: false, editingPieceIndex: null, editingPieceData: { mark: "New Piece" },
    setPieceModalOpen: value => { scope.pieceModalOpen = value; },
    setEditingPieceIndex: value => { scope.editingPieceIndex = value; },
    setDuplicatingPieceData() {}, getValues: () => initial,
    toast: { info() {} }, editorNotice: () => "",
  };
  return {
    render: () => evaluate(code, scope),
    changePortalLanguage(value) { scope.locale = value; },
  };
}

for (const [action, id] of [["handleAddNewPiece", undefined], ["handleEditPiece", 7], ["handleDuplicatePiece", undefined]]) {
  test(`${action} follows the portal language while open and preserves the draft and pending calculation`, async () => {
    const dialog = editorDialogFixture("es");
    dialog.render()[action](0);
    const opened = dialog.render();
    assert.equal(opened.open, true);
    assert.equal(opened.locale, "es");
    assert.equal(opened.title, id ? "Editar pieza - New Piece" : "Nueva pieza");
    const f = fixture({ locale: opened.locale, values: { id, price: id ? 200 : 0 }, locked: Boolean(id) });
    if (id) f.unlock();
    await f.change("mark", id == null ? "W1 Cocina / My Door" : "Calculate");
    await f.change("width", "38 1/8");
    await f.change("height", "50 3/4");
    const entered = structuredClone(f.form.getValues());
    assert.equal(f.calculateLabel(), "Calcular");
    assert.deepEqual(f.form.getValues(), entered);

    const { done } = await f.start();
    assert.deepEqual([f.requests[0].dto.width, f.requests[0].dto.height], ["38.125", "50.75"]);
    const pendingDraft = structuredClone(f.form.getValues());
    dialog.changePortalLanguage("en");
    const stillOpen = dialog.render();
    assert.equal(stillOpen.open, true);
    assert.equal(stillOpen.pieceKey, opened.pieceKey);
    assert.equal(stillOpen.title, id ? "Edit Piece - New Piece" : "New Piece");
    assert.equal(stillOpen.locale, "en");
    f.props.locale = stillOpen.locale; f.render();
    assert.deepEqual(f.form.getValues(), pendingDraft);
    await f.resolve(0, response(243.25)); await done;
    assert.equal(f.successes.at(-1), "Piece calculated successfully.");
    const calculated = structuredClone(f.form.getValues());
    assert.equal(calculated.price, 243.25);
    assert.equal(calculated.energySnapshot.uFactor, "1.053");
    assert.equal(f.requests.length, 1);
    assert.equal(f.disabled(), false);
    assert.deepEqual(f.form.getValues(), calculated);
    await f.submit();
    assert.equal(f.submissions.length, 1);
    for (const name of ["mark", "idProd", "idBrand", "idSyst", "idConf", "idCryst", "width", "height", "price", "energySnapshot"]) {
      assert.deepEqual(f.submissions[0][name], calculated[name], name);
    }
    assert.equal(f.submissions[0].mark, entered.mark);
    f.unmount();
    if (id) stillOpen.onOpenChange(false);
    else stillOpen.onCancel();
    assert.equal(dialog.render().open, false);
    dialog.render()[action](0);
    const reopened = dialog.render();
    assert.equal(reopened.open, true);
    assert.equal(reopened.locale, "en");
    assert.equal(reopened.title, id ? "Edit Piece - New Piece" : "New Piece");
  });
}
function assertNotApplied(f) {
  assert.equal(f.form.getValues("price"), 0, "Obsolete result must not set price");
  assert.equal(f.form.getValues("customerPrice"), 0, "Obsolete result must not set customer price");
  assert.equal(f.form.getValues("energySnapshot"), null, "Obsolete result must not set energy values");
  assert.equal(f.form.getValues("energyRatingId"), null, "Obsolete result must not set the energy rating ID");
  assert.equal(f.state.isLocked, false, "Obsolete result must not lock fields");
  assert.equal(f.disabled(), true, "Obsolete result must not enable Submit");
  assert.deepEqual(f.successes, [], "Obsolete result must not announce success");
}

for (const revision of [false, true]) {
  const route = revision ? "material revision" : "estimate";
  for (const [artworkKey, kind] of [["SD01", "SINGLE"], ["DD01", "DOUBLE"]]) {
    test(`${route}: ${artworkKey} replaces a muntin, calculates, saves its snapshot and can be removed`, async () => {
      const design = { id: 52, code: "CUSTOM-01", artworkKey, kind };
      const snap = { ...design, version: 1, systemId: 3, configId: 4 };
      const muntin = { idPattern: 8, idType: 9, panels: [] };
      const f = fixture({ revision, diagramFamily: "FRENCH_DOOR", designSystem: { allowDesign: true, doorDesigns: [design] },
        configs: { 4: { doorDesignKind: kind } }, values: { muntin } });
      assert.equal(f.previewArtwork(), null);
      assert.deepEqual(f.offeredDesigns(), [design]);
      const old = await f.start();
      f.changeDoorDesign(design.id);
      assert.equal(f.previewArtwork(), artworkKey);
      assert.equal(f.form.getValues("muntin"), null);
      await f.resolve(0); await old.done;
      assertNotApplied(f);
      const current = await f.start();
      assert.equal(f.requests[1].dto.idDoorDesign, design.id);
      assert.equal(f.requests[1].dto.muntin, null);
      await f.resolve(1, { ...response(120), idDoorDesign: design.id, doorDesignSnapshot: snap }); await current.done;
      f.render(); await f.submit();
      assert.equal(f.submissions[0].idDoorDesign, design.id);
      assert.deepEqual(f.submissions[0].doorDesignSnapshot, snap);
      assert.equal(f.submissions[0].muntin, null);
      f.unlock(); f.changeDoorDesign(null);
      assert.equal(f.previewArtwork(), null);
      const removed = await f.start();
      assert.equal(f.requests[2].dto.idDoorDesign, null);
      await f.resolve(2); await removed.done; f.render(); await f.submit();
      assert.equal(f.submissions[1].doorDesignSnapshot, null);
      f.unmount();
    });
  }
  for (const allowMuntin of [false, true]) {
    test(`${route}: a product with muntin ${allowMuntin ? "enabled" : "disabled"} sends and saves the permitted selection`, async () => {
      const muntin = { idPattern: 1, idType: 2, panels: [{ panelIndex: 1, horizontalLites: 2, verticalLites: 3 }] };
      const expected = allowMuntin ? muntin : null;
      const f = fixture({ revision, allowMuntin, values: { muntin } });
      const { done } = await f.start();
      assert.equal(f.requests.length, 1); assert.deepEqual(f.requests[0].dto.muntin, expected);
      await f.resolve(0, { ...response(), muntin: expected }); await done;
      assert.deepEqual(f.form.getValues("muntin"), expected); assert.equal(f.disabled(), false);
      await f.submit(); assert.deepEqual(f.submissions[0].muntin, expected);
      assert.deepEqual(muntin.panels, [{ panelIndex: 1, horizontalLites: 2, verticalLites: 3 }]); f.unmount();
    });
  }
  test(`${route}: unchanged calculation applies results, locks and submits normally`, async () => {
    const f = fixture({ revision }); const { done } = await f.start();
    assert.equal(f.state.isLocked, false, "Fields remain editable while calculating");
    assert.equal(f.disabled(), true);
    assert.equal(f.requests.length, 1); assert.equal(f.prechecks.length, 1);
    assert.equal(f.requests[0].kind, revision ? "revision" : "estimate");
    assert.equal(f.requests[0].dto.width, "36"); assert.equal(f.requests[0].dto.qty, 2);
    if (!revision) assert.deepEqual(f.requests[0].context, [41, 7]);
    await f.resolve(0); await done;
    assert.equal(f.form.getValues("price"), 100); assert.equal(f.form.getValues("subtotal"), 200);
    assert.equal(f.form.getValues("customerPrice"), 125); assert.equal(f.form.getValues("total"), 250);
    assert.equal(f.form.getValues("regularSubtotal"), "220.00");
    assert.equal(f.form.getValues("regularCustomerSubtotal"), "275.00");
    assert.equal(f.form.getValues("dpPosPsf"), 70); assert.equal(f.form.getValues("dpNegPsf"), -80);
    const results = f.resultsHtml();
    for (const [key, value] of [["uFactor", "1.053"], ["shgc", "0.608"], ["vlt", "0.709"]]) {
      assert.match(results, new RegExp(`id="energy-${key}-0"[^>]*readOnly=""[^>]*value="${value}"`), `${key} is a read-only calculated result`);
    }
    for (const label of ["U-factor", "SHGC", "VLT"]) assert.ok(results.includes(`>${label}</label>`));
    assert.ok(!results.includes("Btu"));
    assert.equal(f.submissions.length, 0, "Energy values are visible before Submit");
    assert.equal(f.state.isLocked, true); assert.equal(f.disabled(), false);
    assert.equal(f.successes.length, 1); assert.deepEqual(f.errors, []);
    await f.submit(); assert.equal(f.submissions.length, 1); assert.equal(f.submissions[0].price, 100);
    assert.equal(f.submissions[0].width, "36"); f.unmount();
  });
  for (const [name, value] of [["width", "40"], ["height", "60"], ["idTint", 12], ["qty", 3], ["dealerMarkup", 40]]) {
    test(`${route}: changing ${name} while pending cannot apply or unlock Submit`, async () => {
      const f = fixture({ revision }); const { done } = await f.start();
      await f.change(name, value); await f.resolve(0); await done;
      assertNotApplied(f); assert.equal(f.form.getValues(name), value); f.unmount();
    });
  }
  test(`${route}: reversed responses retain only the newest calculation`, async () => {
    const f = fixture({ revision }); const a = await f.start();
    await f.change("width", "40"); f.render(); const b = await f.start();
    assert.equal(f.requests[0].dto.width, "36"); assert.equal(f.requests[1].dto.width, "40");
    await f.resolve(1, { ...response(300), energySnapshot: energyResponse({ uFactor: "0.800", shgc: "0.200", vlt: "0.500" }) }); await b.done;
    const newest = structuredClone(f.form.getValues()); const writeCount = f.writes.length;
    await f.resolve(0, response(100)); await a.done;
    assert.deepEqual(f.form.getValues(), newest); assert.equal(f.writes.length, writeCount);
    assert.equal(f.form.getValues("energySnapshot.uFactor"), "0.800", "An older response cannot replace newer energy values");
    assert.equal(f.form.getValues("price"), 300); assert.equal(f.state.isLocked, true);
    assert.equal(f.disabled(), false); assert.equal(f.successes.length, 1); f.unmount();
  });
}

test("enabled French door series offer designs by leaf count and preserve withdrawn artwork on saved pieces", async () => {
  const snapshot = { version: 1, id: 56, code: "ORIGINAL", kind: "SINGLE", artworkKey: "SD01", systemId: 3, configId: 4 };
  const double = { id: 57, kind: "DOUBLE", artworkKey: "DD01", code: "NEW" };
  const designSystem = { allowDesign: true, doorDesigns: [double] };
  const configs = { 4: { doorDesignKind: "SINGLE" }, 5: { doorDesignKind: "DOUBLE" }, 6: { doorDesignKind: null } };
  const f = fixture({ diagramFamily: "FRENCH_DOOR", designSystem, configs, values: { idDoorDesign: 56, doorDesignSnapshot: snapshot } });
  assert.deepEqual(f.offeredDesigns(), []);
  assert.equal(f.previewArtwork(), "SD01");
  const kept = await f.start();
  assert.equal(f.requests[0].dto.idDoorDesign, 56);
  await f.resolve(0, { ...response(), idDoorDesign: 56, doorDesignSnapshot: snapshot }); await kept.done; f.render();
  await f.submit(); assert.deepEqual(f.submissions[0].doorDesignSnapshot, snapshot);
  f.unlock(); await f.change("idConf", 5); f.render(); f.render();
  assert.equal(f.form.getValues("idDoorDesign"), null);
  assert.equal(f.form.getValues("doorDesignSnapshot"), null);
  assert.deepEqual(f.offeredDesigns(), [double]);
  await f.change("idConf", 6); f.render();
  assert.deepEqual(f.offeredDesigns(), [], "standalone sidelites have no door design");
  f.unmount();
  const otherProduct = fixture({ diagramFamily: "GARAGE_DOOR", designSystem, configs, values: { idConf:5 } });
  assert.deepEqual(otherProduct.offeredDesigns(), []);
  otherProduct.unmount();
  const disabled = fixture({ diagramFamily: "FRENCH_DOOR", designSystem: { ...designSystem, allowDesign: false },
    configs, values: { idConf: 5, idDoorDesign: double.id, doorDesignSnapshot: { ...double, version: 1, systemId: 3, configId: 5 } } });
  assert.deepEqual(disabled.offeredDesigns(), []);
  assert.equal(disabled.previewArtwork(), "DD01");
  disabled.unmount();
});

test("changing glass options hides old values and Calculate displays the new combination", async () => {
  const f = fixture(); const first = await f.start(); await f.resolve(0); await first.done;
  await f.change("idTint", 12);
  assert.equal((f.resultsHtml().match(/value="—"/g) ?? []).length, 3, "Do not show old numbers for changed glass options");
  const next = await f.start();
  const snapshot = energyResponse({ uFactor: "1.012345", shgc: "0.345678", vlt: "0.456789",
    selection: { ...energyResponse().selection, idTint: 12 } });
  await f.resolve(1, { ...response(150), energySnapshot: snapshot }); await next.done;
  for (const value of ["1.012", "0.346", "0.457"]) assert.ok(f.resultsHtml().includes(`value="${value}"`));
  assert.deepEqual(f.form.getValues("energySnapshot"), snapshot, "Display rounding never changes stored calculation precision");
  assert.equal(f.form.getValues("price"), 150); assert.equal(f.form.getValues("dpPosPsf"), 70);
  assert.equal(f.form.getValues("dpNegPsf"), -80); assert.equal(f.submissions.length, 0); f.unmount();
});
for (const status of ["UNAVAILABLE", "AMBIGUOUS"]) {
  test(`${status} calculation clears visible old energy values without substituting zero`, async () => {
    const f = fixture({ values: { energySnapshot: energyResponse() } }); const { done } = await f.start();
    await f.resolve(0, { ...response(), energyRatingId: null, energySnapshot: energyResponse({ status, uFactor: null, shgc: null, vlt: null, ratingId: null }) }); await done;
    assert.equal((f.resultsHtml().match(/value="—"/g) ?? []).length, 3);
    assert.ok(!f.resultsHtml().includes('value="0.000"'));
    assert.equal(f.form.getValues("energyRatingId"), null); assert.equal(f.form.getValues("price"), 100); f.unmount();
  });
}
test("missing energy response removes a previous snapshot instead of reusing it", async () => {
  const f = fixture({ values: { energySnapshot: energyResponse(), energyRatingId: 11 } }); const { done } = await f.start();
  const calculated = response(); delete calculated.energySnapshot; delete calculated.energyRatingId;
  await f.resolve(0, calculated); await done;
  assert.equal(f.form.getValues("energySnapshot"), null); assert.equal(f.form.getValues("energyRatingId"), null);
  assert.equal((f.resultsHtml().match(/value="—"/g) ?? []).length, 3); f.unmount();
});
test("valid zero SHGC and VLT values remain visible as zero", async () => {
  const f = fixture(); const { done } = await f.start();
  await f.resolve(0, { ...response(), energySnapshot: energyResponse({ shgc: "0", vlt: "0" }) }); await done;
  assert.equal((f.resultsHtml().match(/value="0\.000"/g) ?? []).length, 2); f.unmount();
});

test("older response arriving first leaves fields editable until the latest succeeds", async () => {
  const f = fixture(); const a = await f.start(); await f.change("height", "60"); const b = await f.start();
  await f.resolve(0); await a.done; assertNotApplied(f);
  await f.resolve(1, response(200)); await b.done;
  assert.equal(f.form.getValues("price"), 200); assert.equal(f.disabled(), false); f.unmount();
});
test("two calculations with identical inputs still accept only the latest request", async () => {
  const f = fixture(); const a = await f.start(); const b = await f.start();
  await f.resolve(1, response(200)); await b.done; await f.resolve(0, response(100)); await a.done;
  assert.equal(f.form.getValues("price"), 200); assert.equal(f.successes.length, 1); f.unmount();
});
test("change then revert before rerender still discards the pending response", async () => {
  const f = fixture(); const { done } = await f.start();
  await f.change("width", "40"); await f.change("width", "36");
  await f.resolve(0); await done; assertNotApplied(f); f.unmount();
});
test("programmatic option change (setValue) invalidates the pending result", async () => {
  const f = fixture(); const { done } = await f.start();
  f.form.setValue("screen", true, { shouldDirty: true });
  await f.resolve(0); await done; assertNotApplied(f); assert.equal(f.form.getValues("screen"), true); f.unmount();
});
test("nested muntin edit invalidates the pending result", async () => {
  const f = fixture({ values: { muntin: { idPattern: 1, idType: 2, panels: [{ panelIndex: 1, horizontalLites: 2, verticalLites: 2 }] } } });
  const { done } = await f.start(); f.form.setValue("muntin.panels.0.horizontalLites", 3);
  await f.resolve(0); await done; assertNotApplied(f);
  assert.equal(f.form.getValues("muntin.panels.0.horizontalLites"), 3); f.unmount();
});
test("horizontal heights edited through setValue invalidate the pending result", async () => {
  const f = fixture({ values: { height: "72", horizontalHeights: [24] }, requirements: { requiresHorizontalHeights: true } });
  const { done } = await f.start();
  assert.deepEqual(f.requests[0].dto.horizontalHeights, [24]);
  f.form.setValue("horizontalHeights", [36], { shouldDirty: true, shouldValidate: true });
  await f.resolve(0); await done; assertNotApplied(f);
  assert.deepEqual(f.form.getValues("horizontalHeights"), [36]); f.unmount();
});

for (const revision of [false, true]) {
  for (const [raw, normalized] of [["33 1/4", 33.25], ["33.25", 33.25], ["33 1/8", 33.125], ["33.125", 33.125]]) {
    test(`${revision ? "revision" : "estimate"}: horizontal ${raw} preserves typing and sends numeric eighths`, async () => {
      const f = fixture({ revision, values: { height: "80", horizontalHeights: [18] }, requirements: { requiresHorizontalHeights: true } });
      for (let length = 0; length <= raw.length; length++) {
        f.changeHorizontal(0, raw.slice(0, length));
        assert.equal(f.horizontalValue(0), raw.slice(0, length), "Do not coerce partial decimals or fractions during typing");
      }
      assert.deepEqual(f.horizontalPreview(), [normalized]);
      const { done } = await f.start();
      assert.deepEqual(f.requests[0].dto.horizontalHeights, [normalized]);
      if (!revision) assert.deepEqual(f.prechecks[0].dto.horizontalHeights, [normalized]);
      await f.resolve(0); await done; f.render(); await f.submit();
      assert.deepEqual(f.submissions[0].horizontalHeights, [normalized]);
      f.unmount();
    });
  }
}

test("horizontal blur normalizes both formats, and removal preserves the other drafts", () => {
  const f = fixture({ values: { height: "100", horizontalHeights: [18, 40, 60] }, requirements: { requiresHorizontalHeights: true } });
  f.changeHorizontal(0, "33 1/4"); f.blurHorizontal(0);
  assert.equal(f.horizontalValue(0), "33.25");
  f.changeHorizontal(1, "55.125"); f.blurHorizontal(1);
  assert.equal(f.horizontalValue(1), "55.125");
  f.changeHorizontal(2, "77 3/"); f.removeHorizontal(0);
  assert.deepEqual(f.form.getValues("horizontalHeights"), ["55.125", "77 3/"]);
  assert.deepEqual(f.horizontalPreview(), [55.125]);
  f.unmount();
});

for (const [values, expectedError] of [
  [["33.1"], /1\/8/],
  [["33 1/16"], /denominator/],
  [["33 1/"], /invalid value/],
  [[""], /greater than 0/],
  [["17 7/8"], /less than 18/],
  [["33 1/4", "51.125"], /less than 18/],
  [["33 1/4", "33.25"], /duplicate/],
  [["62.125"], /less than 18/],
  [["80"], /less than Height/],
]) {
  test(`invalid horizontal positions ${JSON.stringify(values)} block calculation`, async () => {
    const f = fixture({ values: { height: "80", horizontalHeights: values.map(() => 18) }, requirements: { requiresHorizontalHeights: true } });
    values.forEach((value, index) => f.changeHorizontal(index, value));
    await f.calculate();
    assert.equal(f.requests.length, 0); assert.equal(f.prechecks.length, 0);
    assert.match(f.errors.at(-1), expectedError); assert.equal(f.disabled(), true);
    f.unmount();
  });
}

test("horizontal eighth edits invalidate a pending calculation even before blur", async () => {
  const f = fixture({ values: { height: "80", horizontalHeights: [33] }, requirements: { requiresHorizontalHeights: true } });
  const { done } = await f.start();
  f.changeHorizontal(0, "33.");
  await f.resolve(0); await done; assertNotApplied(f);
  assert.equal(f.horizontalValue(0), "33.");
  f.changeHorizontal(0, "33.25");
  const next = await f.start(); assert.deepEqual(f.requests[1].dto.horizontalHeights, [33.25]);
  await f.resolve(1); await next.done; f.render(); await f.submit();
  assert.deepEqual(f.submissions[0].horizontalHeights, [33.25]);
  f.unmount();
});
test("change during form validation stops the obsolete flow before any API call", async () => {
  const f = fixture({ deferValidation: true }); const done = f.calculate(); await flush();
  await f.change("width", "40"); f.validations[0].resolve(true); await flush();
  assert.equal(f.requests.length, 0); assert.equal(f.prechecks.length, 0); await done; assertNotApplied(f); f.unmount();
});
test("change during dimensional precheck stops the obsolete flow before calculation", async () => {
  const f = fixture({ deferPrecheck: true }); const { done } = await f.start();
  await f.change("height", "60"); f.prechecks[0].resolve({ ok: true }); await flush();
  assert.equal(f.requests.length, 0); await done; assertNotApplied(f); f.unmount();
});
test("stale dimensional precheck failure does not show an error for old inputs", async () => {
  const f = fixture({ deferPrecheck: true }); const { done } = await f.start();
  await f.change("height", "60"); f.prechecks[0].resolve({ ok: false, reason: "NOT_RATED" }); await done;
  assert.deepEqual(f.errors, []); assertNotApplied(f); f.unmount();
});
test("current dimensional rejection keeps its existing error and does not calculate", async () => {
  const f = fixture({ deferPrecheck: true }); const { done } = await f.start();
  f.prechecks[0].resolve({ ok: false, reason: "NOT_RATED", note: "Test policy rejection" }); await done;
  assert.equal(f.requests.length, 0); assert.deepEqual(f.errors, ["Test policy rejection"]);
  assertNotApplied(f); f.unmount();
});
test("a second attempt supersedes the first even while form validation is pending", async () => {
  const f = fixture({ deferValidation: true }); const a = await f.start(); const b = await f.start();
  f.validations[1].resolve(true); await flush(); assert.equal(f.requests.length, 1);
  await f.resolve(0, response(300)); await b.done;
  f.validations[0].resolve(true); await flush();
  assert.equal(f.requests.length, 1); await a.done;
  assert.equal(f.form.getValues("price"), 300); assert.equal(f.disabled(), false); f.unmount();
});
test("normalization, blur and validation notifications do not discard a valid calculation", async () => {
  const f = fixture({ values: { width: "36 3/8" } }); const { done } = await f.start();
  assert.equal(f.requests[0].dto.width, "36.375"); assert.equal(f.form.getValues("width"), "36.375");
  await f.blur("width"); await f.form.trigger(); f.form.setValue("width", "36.375");
  await f.resolve(0); await done;
  assert.equal(f.form.getValues("price"), 100); assert.equal(f.disabled(), false); f.unmount();
});
test("linear material retains its normal calculation without dimensional precheck", async () => {
  const f = fixture({ linear: true }); const { done } = await f.start();
  assert.equal(f.prechecks.length, 0); assert.equal(f.requests[0].dto.idCryst, null);
  await f.resolve(0); await done; assert.equal(f.disabled(), false);
  assert.equal(f.resultsHtml(), "", "Linear material does not show irrelevant energy fields"); f.unmount();
});
test("current server failure preserves inputs and a retry can succeed", async () => {
  const f = fixture(); const a = await f.start(); await f.reject(0); await a.done;
  assertNotApplied(f); assert.deepEqual(f.errors, ["Simulated calculation failure"]);
  const b = await f.start(); await f.resolve(1); await b.done;
  assert.equal(f.form.getValues("price"), 100); assert.equal(f.disabled(), false); f.unmount();
});
test("old rejection cannot disturb a newer successful calculation", async () => {
  const f = fixture(); const a = await f.start(); await f.change("width", "40"); const b = await f.start();
  await f.resolve(1, response(300)); await b.done; await f.reject(0); await a.done;
  assert.deepEqual(f.errors, []); assert.equal(f.form.getValues("price"), 300); assert.equal(f.disabled(), false); f.unmount();
});
test("pending dealer markup edit remains pending when an old calculation resolves", async () => {
  const f = fixture({ locked: true, pendingMarkup: true }); const { done } = await f.start();
  await f.change("dealerMarkup", 40); await f.resolve(0); await done;
  assert.equal(f.form.getValues("dealerMarkup"), 40); assert.equal(f.form.getValues("price"), 0);
  assert.equal(f.state.hasPendingDealerMarkup, true); assert.equal(f.disabled(), true); f.unmount();
});
for (const outcome of ["success", "failure"]) {
  test(`unmount suppresses pending ${outcome} and cleans up subscriptions`, async () => {
    const f = fixture(); const { done } = await f.start(); const writes = f.writes.length;
    f.unmount(); assert.equal(f.subscriptions(), 0);
    if (outcome === "success") await f.resolve(0); else await f.reject(0);
    await done; assert.equal(f.writes.length, writes); assert.deepEqual(f.errors, []); assert.deepEqual(f.successes, []);
  });
}
test("switching estimate context discards the old response", async () => {
  const f = fixture(); const { done } = await f.start(); f.props.estimateId = 99; f.render();
  await f.resolve(0); await done; assertNotApplied(f); f.unmount();
});
test("a replacement calculation callback discards the old response and permits a new attempt", async () => {
  const f = fixture({ revision: true }); const a = await f.start();
  const next = deferred();
  f.props.onCalculate = () => next.promise; f.render();
  await f.resolve(0); await a.done; assertNotApplied(f);
  const b = await f.start(); next.resolve(response(300)); await b.done;
  assert.equal(f.form.getValues("price"), 300); assert.equal(f.disabled(), false);
  assert.equal(f.subscriptions(), 1); f.unmount(); assert.equal(f.subscriptions(), 0);
});
test("replacing the configuration catalog discards results for the old context", async () => {
  const f = fixture(); const { done } = await f.start();
  f.props.systemsWithConfigs = [{ id: 3, sysconfs: [] }]; f.render();
  await f.resolve(0); await done; assertNotApplied(f); f.unmount();
});
test("ordinary rerenders with unchanged context keep a pending calculation valid", async () => {
  const f = fixture({ revision: true }); const { done } = await f.start();
  f.render(); f.render(); await f.resolve(0); await done;
  assert.equal(f.form.getValues("price"), 100); assert.equal(f.disabled(), false);
  assert.equal(f.subscriptions(), 1); f.unmount();
});

const designSnapshot = { version: 1, systemId: 3,
  design: { id: 21, name: "Horizontal", imageUrl: null },
  color: { id: 31, name: "Walnut", hexCode: "#614126", idFrameColor: 37 } };

const restorationColors = [
  { id: 5, color: "Session choice", isActive: true },
  { id: 8, color: "Series choice", isActive: true },
  { id: 12, color: "Piece choice", isActive: true },
  { id: 37, color: "Design finish", isActive: true },
  { id: 38, color: "Other finish", isActive: true },
];
const restorationSystem = { id: 3, allowDesign: true,
  systemFrameColors: [{ idFrameColor: 8, isDefault: true }],
  designOptions: [31, 32].map((id, index) => ({ idSystem: 3, idDesign: 21, idDesignColor: id,
    design: { id: 21, name: "Any pattern", isActive: true },
    color: { id, name: `Finish ${id}`, hexCode: "#614126", isActive: true, idFrameColor: 37 + index },
  })),
};

test("design activation remembers the manual frame once, through finish changes and repeated toggles", async () => {
  const f = fixture({ values: { idFC: 12 }, estimateFrameColorId: 5,
    designSystem: restorationSystem, frameColors: restorationColors });
  f.changeDesign(true, 21, 31);
  assert.equal(f.form.getValues("frameColorBeforeDesignId"), 12);
  assert.equal(f.form.getValues("idFC"), 37);
  f.changeDesign(true, 21, 32);
  assert.equal(f.form.getValues("idFC"), 38);
  assert.equal(f.form.getValues("frameColorBeforeDesignId"), 12);
  f.props.estimateFrameColorId = 8; f.render();
  assert.equal(f.form.getValues("idFC"), 38, "Global defaults never override an enabled design");
  f.changeDesign(false, null, null);
  assert.equal(f.form.getValues("idFC"), 12, "The manual piece choice wins over a newer global default");
  assert.equal(f.form.getValues("frameColorBeforeDesignId"), null);
  assert.match(f.notices[0], /Piece choice/);
  assert.equal(f.state.isLocked, false);
  await f.change("idFC", 5); f.render();
  f.changeDesign(true, 21, 31);
  assert.equal(f.form.getValues("frameColorBeforeDesignId"), 5);
  f.changeDesign(false, null, null);
  assert.equal(f.form.getValues("idFC"), 5);
  f.unmount();
});

for (const item of [
  { name: "saved previous choice", previous: 12, global: 5, expected: 12 },
  { name: "removed previous choice", previous: 999, global: 5, expected: 5 },
  { name: "inactive previous choice", previous: 12, global: 5, inactive: 12, expected: 5 },
  { name: "unavailable global choice", previous: 999, global: 999, expected: 8 },
  { name: "legacy saved design", previous: null, global: 5, expected: 5 },
  { name: "reopened estimate without a session global", previous: null, global: undefined, expected: 8 },
  { name: "inactive global choice", previous: null, global: 5, inactive: 5, expected: 8 },
  { name: "no usable candidates", previous: null, global: 999, inactive: 8, expected: 0 },
  { name: "ordinary frame matching the design finish", previous: 37, global: 5, expected: 37 },
]) {
  test(`removing a design restores the correct frame for ${item.name}`, () => {
    const f = fixture({ values: { idFC: 37, idDesign: 21, idDesignColor: 31, designSnapshot,
      frameColorBeforeDesignId: item.previous }, estimateFrameColorId: item.global,
      designSystem: restorationSystem,
      frameColors: restorationColors.map(color => ({ ...color, isActive: color.id !== item.inactive })),
    });
    f.changeDesign(false, null, null);
    assert.equal(f.form.getValues("idFC"), item.expected);
    assert.equal(f.form.getValues("frameColorBeforeDesignId"), null);
    assert.equal(f.form.getValues("designSnapshot"), null);
    assert.equal(f.state.designEnabled, false);
    assert.equal(f.notices.length, 1);
    assert.match(f.notices[0], item.expected ? /Frame color is now/ : /Select a frame color/);
    f.unmount();
  });
}

test("changing product, brand or series clears design context without applying its old remembered frame", () => {
  const f = fixture({ values: { idFC: 37, idDesign: 21, idDesignColor: 31, designSnapshot,
    frameColorBeforeDesignId: 12 }, designSystem: restorationSystem, frameColors: restorationColors });
  f.changeDesign(false, null, null, true);
  assert.equal(f.form.getValues("idFC"), 0);
  assert.equal(f.form.getValues("frameColorBeforeDesignId"), null);
  assert.equal(f.form.getValues("idDesign"), null);
  assert.deepEqual(f.notices, []);
  assert.equal((source.text.match(/changeGarageDesign\(false, null, null, true\)/g) ?? []).length, 5);
  f.unmount();
});

test("automatic catalog fallback clears a design before changing its brand or series", () => {
  for (const marker of ["const currentBrandId", "const currentSystemId"]) {
    const effect = statements.find(node => ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)
      && node.expression.expression.getText(source) === "useEffect" && node.getText(source).includes(marker));
    assert.ok(effect);
    for (const enabled of [false, true]) {
      const calls = [], values = {};
      evaluate(compile(effect.getText(source)), {
        isLocked: false, retainedGarageDesign: false, designEnabled: enabled, idProd: 1, brandId: 2, systemId: 3,
        selectedProduct: { brandProducts: [{ isDefault: true, brand: { id: 9, isActive: true } }] },
        availableBrands: [{ id: 9 }], availableSystems: [{ id: 10, isDefault: true }],
        changeGarageDesign: (...args) => calls.push(args), setValue: (key, value) => { values[key] = value; },
        useEffect: callback => callback(),
      });
      assert.deepEqual(calls, enabled ? [[false, null, null, true]] : []);
      assert.equal(values[marker.includes("Brand") ? "idBrand" : "idSyst"], marker.includes("Brand") ? 9 : 10);
    }
  }
});

test("ordinary frame defaults use the session global, never the saved design frame, and preserve a valid manual choice", () => {
  const defaultEffect = statements.find(node => ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)
    && node.expression.expression.getText(source) === "useEffect"
    && node.getText(source).includes("const currentFrameColorId"));
  assert.ok(defaultEffect);
  const run = (current, global) => {
    let value = current;
    evaluate(compile(defaultEffect.getText(source)), { ...frameRestore, isLocked: false, designEnabled: false,
      selectedSystem: restorationSystem, availableFrameColors: restorationColors,
      props: { estimateFrameColorId: global }, initialData: { idFC: 37 },
      getValues: () => value, setValue: (_, next) => { value = next; }, useEffect: callback => callback(),
    });
    return value;
  };
  assert.equal(run(0, 5), 5);
  assert.equal(run(0, undefined), 8);
  assert.equal(run(12, 5), 12);
});

test("a saved design is sent as IDs and receives its snapshot only from calculation", async () => {
  const f = fixture({ values: { idDesign: 21, idDesignColor: 31, designSnapshot, frameColorBeforeDesignId: 5 } });
  const { done } = await f.start();
  assert.equal(f.requests[0].dto.idDesign, 21); assert.equal(f.requests[0].dto.idDesignColor, 31);
  assert.equal(f.requests[0].dto.idFC, 37, 'The actual linked frame reaches pricing');
  assert.equal(f.requests[0].dto.frameColorBeforeDesignId, 5);
  assert.equal(Object.hasOwn(f.requests[0].dto, "designSnapshot"), false, "Snapshots must not authorize calculation");
  const serverSnapshot = { ...designSnapshot, design: { ...designSnapshot.design, name: "Captured original" } };
  await f.resolve(0, { ...response(), idFC: 37, idDesign: 21, idDesignColor: 31, designSnapshot: serverSnapshot, frameColorBeforeDesignId: 5 }); await done;
  assert.deepEqual(f.form.getValues("designSnapshot"), serverSnapshot);
  await f.submit(); assert.deepEqual(f.submissions[0].designSnapshot, serverSnapshot);
  assert.equal(f.submissions[0].frameColorBeforeDesignId, 5, "Remembered frame survives server calculation and saving");
  const reopened = fixture({ values: f.submissions[0] });
  reopened.changeDesign(false, null, null);
  assert.equal(reopened.form.getValues("idFC"), 5);
  reopened.unmount();
  assert.equal(f.submissions[0].idFC, 37, 'The server-confirmed frame is persisted with the price'); f.unmount();
});

test("unlinked design blocks calculation instead of using an unrelated frame", async () => {
  const unlinked = { ...designSnapshot, color: { ...designSnapshot.color, idFrameColor: null } };
  const f = fixture({ values: { idDesign: 21, idDesignColor: 31, designSnapshot: unlinked } });
  await f.calculate(); assert.equal(f.requests.length, 0);
  assert.equal(f.form.getValues('idFC'), 0); assert.equal(f.disabled(), true);
  assert.match(f.errors[0], /Link this Design Color to a Frame Color/); f.unmount();
});

test("turning design on without an available default invalidates a pending calculation and blocks calculate/submit", async () => {
  const f = fixture(); const { done } = await f.start();
  f.changeDesign(true, null, null);
  await f.resolve(0); await done; assertNotApplied(f);
  await f.calculate(); assert.equal(f.requests.length, 1);
  assert.match(f.errors[0], /both a design and a design color/); f.unmount();
});

test("removing design while calculation is pending cannot restore the old server snapshot", async () => {
  const f = fixture({ values: { idDesign: 21, idDesignColor: 31, designSnapshot } });
  const { done } = await f.start(); f.changeDesign(false, null, null);
  await f.resolve(0, { ...response(), idDesign: 21, idDesignColor: 31, designSnapshot }); await done;
  assertNotApplied(f); assert.equal(f.form.getValues("idDesign"), null);
  assert.equal(f.form.getValues("idDesignColor"), null); assert.equal(f.form.getValues("designSnapshot"), null);
  const next = await f.start(); assert.equal(f.requests[1].dto.idDesign, null);
  await f.resolve(1); await next.done; assert.equal(f.disabled(), false); f.unmount();
});

test("a duplicated retired design cannot calculate just because it carries an old snapshot", async () => {
  const f = fixture({ duplicate: true, values: { idDesign: 21, idDesignColor: 31, designSnapshot } });
  await f.calculate(); assert.equal(f.requests.length, 0); assert.equal(f.disabled(), true);
  assert.match(f.errors[0], /not available/); f.unmount();
});

const solidSnapshot = { ...designSnapshot, design: { ...designSnapshot.design, name: "Any solid pattern",
  template: { version: 1, columns: [1], rows: [0.5, 0.5], cells: [["slat"], ["slat"]] } } };

test("solid designs preserve base crystal and omit validation for missing glass options", async () => {
  const f = fixture({ requireGlassOptions: true, values: {
    idDesign: 21, idDesignColor: 31, designSnapshot: solidSnapshot, idTint: 0, idCoat: null, idPrivacy: 0,
  } });
  const { done } = await f.start();
  assert.equal(f.requests.length, 1);
  assert.equal(f.requests[0].dto.idCryst, initial.idCryst);
  assert.equal(f.prechecks[0].dto.idCryst, initial.idCryst);
  assert.ok(f.validatedFields[0].includes("idCryst"));
  for (const key of ["idTint", "idCoat", "idPrivacy"]) {
    assert.ok(!f.validatedFields[0].includes(key));
    assert.equal(f.requests[0].dto[key], null);
  }
  assert.equal(f.form.getValues("idTint"), 0, "Hidden choices are retained locally");
  assert.equal(f.resultsHtml(), "", "Internal glass energy properties are not displayed");
  await f.resolve(0, { ...response(), idFC: 37, idDesign: 21, idDesignColor: 31, designSnapshot: solidSnapshot });
  await done;
  assert.equal(f.disabled(), false); assert.deepEqual(f.errors, []);
  f.changeDesign(false, null, null);
  await f.calculate();
  assert.equal(f.requests.length, 1, "Removing design restores required glass-option validation");
  for (const key of ["idTint", "idCoat", "idPrivacy"]) assert.ok(f.validatedFields[1].includes(key));
  f.unmount();
});

test("solid designs retain existing glass selections and still require the internal base crystal", async () => {
  const f = fixture({ values: { idDesign: 21, idDesignColor: 31, designSnapshot: solidSnapshot } });
  const { done } = await f.start();
  for (const key of ["idTint", "idCoat", "idPrivacy"]) assert.equal(f.requests[0].dto[key], initial[key]);
  await f.resolve(0, { ...response(), idFC: 37, idDesign: 21, idDesignColor: 31, designSnapshot: solidSnapshot }); await done;
  f.changeDesign(false, null, null);
  for (const key of ["idTint", "idCoat", "idPrivacy", "idCryst"]) assert.equal(f.form.getValues(key), initial[key]);
  f.unmount();
  const missing = fixture({ values: { idDesign: 21, idDesignColor: 31, designSnapshot: solidSnapshot, idCryst: 0 } });
  await missing.calculate(); assert.equal(missing.requests.length, 0); assert.match(missing.errors[0], /base pricing selection/i); missing.unmount();
});

test("glass controls are hidden only for confirmed solid templates", () => {
  for (const name of ["idTint", "idCoat", "idPrivacy", "idCryst"]) {
    let controller;
    function visit(node) {
      if (ts.isJsxSelfClosingElement(node) && node.tagName.getText(source) === "Controller"
        && node.attributes.properties.some(prop => ts.isJsxAttribute(prop) && prop.name.text === "name" && prop.initializer?.text === name)) controller = node;
      ts.forEachChild(node, visit);
    }
    visit(component); assert.ok(controller);
    let condition = controller.parent;
    while (condition && !(ts.isBinaryExpression(condition) && condition.left.getText(source).includes("hasSolidGarageDesign"))) condition = condition.parent;
    assert.ok(condition, `${name} must be controlled by template applicability`);
    const visibility = condition.left.getText(source);
    assert.equal(evaluate(`return (${visibility});`, { isLinearMaterial: false, hasSolidGarageDesign: true }), false);
    assert.equal(evaluate(`return (${visibility});`, { isLinearMaterial: false, hasSolidGarageDesign: false }), true);
  }
});

test("hidden glass options are retained while the internal base crystal still gets its default", () => {
  const glassDefaults = statements.find(node => ts.isExpressionStatement(node) && node.getText(source).includes("const currentTintId"));
  const crystalDefaults = statements.find(node => ts.isExpressionStatement(node) && node.getText(source).includes("const defaultCrystalId"));
  assert.ok(glassDefaults && crystalDefaults);
  const values = { idTint: 81, idCoat: 82, idPrivacy: 83, idCryst: 0 };
  const scope = { brandId: 2, isLinearMaterial: false, hasSolidGarageDesign: true, systemId: 3, idConf: 4,
    isLocked: false, isLoadingDimensionPolicies: false, reinforcementRequired: false, selectedReinforcementOptionId: null,
    availableTints: [], availableCoatings: [], availablePrivacies: [], availableCrystals: [{ id: 6 }], selectedSystem: { defaultCrystalId: 6 },
    getValues: key => values[key], setValue: (key, value) => { values[key] = value; }, useEffect: callback => callback(),
  };
  evaluate(compile(glassDefaults.getText(source)), scope);
  evaluate(compile(crystalDefaults.getText(source)), scope);
  assert.deepEqual(values, { idTint: 81, idCoat: 82, idPrivacy: 83, idCryst: 6 });
});

for (const revision of [false, true]) {
  for (const legHeight of ["60", "60 1/8", "72"]) {
    test(`symmetric pentagon ${revision ? "revision" : "estimate"} rejects Leg Height ${legHeight} at Height 60 before any request`, async () => {
      const f = fixture({ revision, configuration: "Pentagon (Symmetric)", requirements: { requiresLegHeight: true },
        values: { width: "48", height: "60", legHeight } });
      await f.calculate();
      assert.equal(f.prechecks.length, 0);
      assert.equal(f.requests.length, 0);
      assert.equal(f.disabled(), true);
      assert.equal(f.form.getFieldState("legHeight").error?.message, "Leg Height must be less than Height.");
      assert.deepEqual(f.errors, ["Leg Height must be less than Height."]);
      f.unmount();
    });
  }
}

test("symmetric pentagon accepts fractional legs below Height, revalidates lowered Height and recovers after correction", async () => {
  const f = fixture({ configuration: "  PENTAGON (SYMMETRIC)  ", requirements: { requiresLegHeight: true },
    values: { width: "48", height: "60", legHeight: "59 7/8" } });
  const first = await f.start();
  assert.equal(f.requests[0].dto.legHeight, "59.875");
  await f.resolve(0); await first.done;
  f.unlock();
  await f.change("height", "59 7/8");
  await f.calculate();
  assert.equal(f.requests.length, 1, "Lowering total height to the leg blocks another request");
  assert.equal(f.disabled(), true);
  await f.change("legHeight", "59 3/4");
  const corrected = await f.start();
  assert.equal(f.requests[1].dto.legHeight, "59.75");
  assert.equal(f.form.getFieldState("legHeight").error, undefined);
  await f.resolve(1); await corrected.done; f.render();
  assert.equal(f.disabled(), false);
  await f.submit();
  assert.equal(f.submissions.length, 1);
  f.unmount();
});

test("an already calculated symmetric pentagon with invalid legs cannot bypass validation through Save", async () => {
  const f = fixture({ locked: true, configuration: "Pentagon (Symmetric)", requirements: { requiresLegHeight: true },
    values: { width: "48", height: "60", legHeight: "60", price: 684 } });
  await f.submit();
  assert.equal(f.submissions.length, 0);
  assert.equal(f.disabled(), true);
  assert.equal(f.form.getFieldState("legHeight").error?.message, "Leg Height must be less than Height.");
  f.unmount();
});

for (const revision of [false, true]) {
  for (const side of ["Left", "Right"]) {
    test(`half eyebrow ${side} protects calculation and direct save in ${revision ? "revisions" : "estimates"}`, async () => {
      const shortField = side === "Left" ? "heightLeft" : "heightRight";
      const tallField = side === "Left" ? "heightRight" : "heightLeft";
      const configuration = `Half Eyebrow (${side})`;
      const requiresSides = { requiresHeight: false, requiresHeightLeft: true, requiresHeightRight: true };
      for (const locale of ["en", "es"]) {
        // One fixture obtains its handedness from the configured shape, the other from the legacy display name.
        const config = locale === "en" ? { configuration } : { configuration: "Catalog Item",
          diagramSpec: { renderer: "FIXED_WINDOW_SHAPE", shape: `HALF_EYEBROW_${side.toUpperCase()}` } };
        const f = fixture({ revision, locale, locked: true, diagramFamily: "FIXED_SHAPE",
          requirements: requiresSides, ...config, values: { width: "70", height: null, price: 684,
            [shortField]: "25", [tallField]: "24 7/8" } });
        await f.submit();
        assert.equal(f.submissions.length, 0, "A previously calculated piece with reversed sides cannot be saved");
        const error = f.form.getFieldState(shortField).error;
        assert.equal(error?.type, "halfEyebrow");
        const direction = side === "Left" ? /Height Left must be less than Height Right/ : /Height Right must be less than Height Left/;
        const directionEs = side === "Left" ? /izquierda debe ser menor que la derecha/ : /derecha debe ser menor que la izquierda/;
        assert.match(error.message, direction);
        assert.match(f.errors.at(-1), locale === "es" ? directionEs : direction);
        assert.equal(f.disabled(), true);

        await f.change(tallField, "25"); f.render();
        await f.calculate();
        assert.equal(f.prechecks.length, 0, "Equal heights must be rejected before any preview request");
        assert.equal(f.requests.length, 0);
        assert.match(f.errors.at(-1), locale === "es" ? directionEs : direction);

        await f.change(tallField, "25 1/8"); f.render();
        assert.equal(f.form.getFieldState(shortField).error, undefined, "Editing the opposite side clears its cross-field error");
        const corrected = await f.start();
        assert.equal(f.requests[0].kind, revision ? "revision" : "estimate");
        assert.equal(f.requests[0].dto[shortField], "25");
        assert.equal(f.requests[0].dto[tallField], "25.125");
        await f.resolve(0); await corrected.done; f.render();
        await f.submit();
        assert.equal(f.submissions.length, 1);
        assert.equal(f.submissions[0][tallField], "25.125");
        f.unmount();
      }
    });
  }
}

  for (const [side, left, right] of [["Left", 12, 21], ["Right", 21, 12]]) {
    test(`Half Eyebrow (${side}) sends its taller side to the dimensional precheck and preserves both inputs for pricing`, async () => {
      const f = fixture({ configuration: `Half Eyebrow (${side})`, diagramFamily: "FIXED_SHAPE",
        requirements: { requiresHeight: false, requiresHeightLeft: true, requiresHeightRight: true },
        values: { width: "72", height: null, heightLeft: String(left), heightRight: String(right) } });
      const calculation = await f.start();
      const precheck = f.prechecks[0].dto;
      assert.deepEqual([precheck.width, precheck.height, precheck.heightLeft, precheck.heightRight], [72, 21, left, right]);
      const price = JSON.parse(JSON.stringify(f.requests[0].dto));
      assert.equal(Object.hasOwn(price, "height"), false);
      assert.deepEqual([price.width, price.heightLeft, price.heightRight].map(Number), [72, left, right]);
      await f.resolve(0); await calculation.done;
      f.unmount();
    });
  }

  test("other shapes retain their existing leg-height behavior", async () => {
  const f = fixture({ configuration: "Eyebrow", requirements: { requiresLegHeight: true },
    values: { width: "48", height: "12", legHeight: "36" } });
  const calculation = await f.start();
  assert.equal(f.requests.length, 1);
  await f.resolve(0); await calculation.done;
  assert.deepEqual(f.errors, []);
  f.unmount();
});

(async () => {
  let failures = 0;
  for (const { name, run } of tests) {
    try { await run(); console.log(`PASS ${name}`); }
    catch (error) { failures++; console.error(`FAIL ${name}: ${error.message}`); }
  }
  console.log(`${tests.length - failures}/${tests.length} calculation tests passed (real handler/RHF; simulated lifecycle and I/O).`);
  if (failures) process.exitCode = 1;
})().catch(error => { console.error(error); process.exitCode = 1; });
