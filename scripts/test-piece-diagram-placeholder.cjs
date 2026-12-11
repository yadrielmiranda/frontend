/* Real React renderers, isolated from browser, server and database access. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const root = path.resolve(__dirname, '../src');
const cache = new Map();
const failNetwork = () => { throw new Error('Network access is not allowed in diagram tests.'); };
global.fetch = failNetwork;
for (const protocol of ['node:http', 'node:https']) {
  require(protocol).request = failNetwork;
  require(protocol).get = failNetwork;
}
function load(filename) {
  filename = path.resolve(root, filename);
  assert.ok(filename.startsWith(root + path.sep));
  if (cache.has(filename)) return cache.get(filename).exports;
  if (filename.endsWith('.json')) return JSON.parse(fs.readFileSync(filename, 'utf8'));
  if (/\.(png|jpe?g|webp)$/i.test(filename)) return { src: filename };
  assert.match(filename, /\.tsx?$/);
  const module = { exports: {} };
  cache.set(filename, module);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  new Function('require', 'module', 'exports', code)(id => {
    if (id === 'react' || id === 'react/jsx-runtime') return require(id);
    const target = id.startsWith('@/') ? path.resolve(root, id.slice(2))
      : id.startsWith('.') ? path.resolve(path.dirname(filename), id) : null;
    if (!target) throw new Error(`Unexpected dependency: ${id}`);
    const candidates = path.extname(target) ? [target]
      : ['.ts', '.tsx', '.json', '/index.ts', '/index.tsx'].map(extension => target + extension);
    const resolved = candidates.find(file => fs.existsSync(file));
    if (!resolved) throw new Error(`Unresolved dependency: ${id}`);
    return load(resolved);
  }, module, module.exports);
  return module.exports;
}
const { PieceDiagram: Legacy } = load('components/piece-diagram/legacy-piece-diagram.tsx');
const { PieceDiagram } = load('components/piece-diagram.tsx');
const { PieceReportCard } = load('components/estimates/estimate-details/parts/piece-report-card.tsx');
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props));
const garageTemplate = {
  version: 1,
  columns: [0.2, 0.35, 0.45],
  rows: [0.15, 0.25, 0.6],
  cells: [['glass', 'slat', 'glass'], ['slat', 'slat', 'glass'], ['glass', 'slat', 'slat']],
};
const garageSnapshot = {
  version: 1, systemId: 999,
  design: { id: 777, name: 'Courtyard layout <A> & B', imageUrl: '/unused-image.png', template: garageTemplate },
  color: { id: 888, name: 'Custom teal', hexCode: '#218D91' },
};
const assertPlaceholder = html => {
  assert.match(html, /data-diagram-state="unavailable"/);
  assert.match(html, /Complete the piece details to see the preview/);
  assert.doesNotMatch(html, /<svg\b|<rect\b|<image\b/);
};
const frenchDoorCatalog = [
  { systemName: 'Serie 800', singlePreparation: '3P-Lock + C Handle + Push Bar',
    doublePreparation: 'Act:3P-Lock/Inact:2P-Lock + C Handle + Push Bar' },
  { systemName: 'Serie 810', singlePreparation: '3P-Lock + Hardware Valli Bronze',
    doublePreparation: 'Act:3P-Lock/Inact:2P-Lock + Hardware Summit White' },
];
const frenchDoorAppearance = { frameColorHex: '#876543', glassTintHex: '#123456', showDimensions: true };
const frenchDoorTransoms = [
  { configuration: 'XT', width: 36, height: 110, doorHeight: 80, leaves: 1 },
  { configuration: 'XXT', width: 72, height: 110, doorHeight: 90, leaves: 2 },
];
function assertFrenchDoor(html, configuration, width, label) {
  assert.match(html, /<svg\b/, `${label}: a complete door renders its drawing`);
  assert.doesNotMatch(html, /data-diagram-state="unavailable"/);
  assert.match(html, /data-diagram-renderer="SERIES_600_SHARED"/);
  assert.match(html, new RegExp(`aria-label="French Door ${configuration}, ${width} by 80 inches"`));
  assert.match(html, /fill="#876543"/, 'The selected frame color reaches the artwork');
  assert.match(html, /<rect\b[^>]*fill="#123456"[^>]*data-glass-effect="TINT"/, 'The selected tint reaches the glass');
  assert.match(html, new RegExp(`W\\. ${width}&quot;`));
  assert.match(html, /H\. 80&quot;/);
}
function assertFrenchDoorHardware(html, { handles, bores, frameColor = frenchDoorAppearance.frameColorHex }) {
  const pulls = [...html.matchAll(/<g\b([^>]*data-part="c-handle"[^>]*)>(.*?)<\/g>/gs)];
  assert.equal(pulls.length, handles, 'Exterior C handles');
  assert.equal((html.match(/data-part="lock-bore"/g) ?? []).length, bores, 'Visible lock bores');
  if (handles || bores) assert.doesNotMatch(html, /data-part="lever-handle"/);
  if (handles) assert.doesNotMatch(html, /data-bore-count=|data-structure-id="[^"]*BORE/);
  for (const pull of pulls) {
    assert.match(pull[2], new RegExp(`<path\\b[^>]*stroke="${frameColor}"`, 'i'), 'The grip uses the selected frame finish');
  }
  if (handles === 2) {
    const [left, right] = pulls.map(pull => {
      const transform = /transform="translate\(([^ ]+) ([^)]+)\) scale\(([^ ]+) ([^)]+)\)"/.exec(pull[1]);
      assert.ok(transform, 'Each pull has its own mounting position and facing');
      const [x, y, scaleX, scaleY] = transform.slice(1).map(Number);
      return { x, y, scaleX, scaleY };
    }).sort((a, b) => a.x - b.x);
    const stile = html.match(/<rect\b[^>]*data-part="meeting-stile"[^>]*>/)[0];
    const center = Number(stile.match(/\bx="([^"]+)"/)[1]) + Number(stile.match(/\bwidth="([^"]+)"/)[1]) / 2;
    assert.ok(left.x < center && center < right.x, 'One pull mounts on each leaf');
    assert.ok(Math.abs((center - left.x) - (right.x - center)) < 1e-7, 'Both mounts are equally far from the meeting stile');
    assert.equal(left.y, right.y);
    assert.ok(left.scaleX < 0 && left.scaleX === -right.scaleX && left.scaleY === right.scaleY, 'The grips mirror each other toward the glass');
  }
}
function assertLeverSet(html, model, color, keyedFromLeft) {
  const handles = html.match(/<g\b[^>]*data-part="lever-handle"[^>]*>/g) ?? [];
  assert.equal(handles.length, keyedFromLeft.length, 'Installed lever count');
  const mounts = handles.map(tag => {
    assert.ok(tag.includes(`data-model="${model}"`), 'The lever matches Preparation');
    assert.match(tag, new RegExp(`data-finish-color="${color}"`, 'i'), 'The hardware uses its own finish');
    const x = Number(tag.match(/translate\(([^ ,)]+)/)[1]);
    const keyed = tag.match(/data-keyed="(true|false)"/)[1] === 'true';
    return { x, keyed };
  }).sort((a, b) => a.x - b.x);
  assert.deepEqual(mounts.map(m => m.keyed), keyedFromLeft, 'Only the active leaf has a keyed lever');
  assert.equal((html.match(/data-part="lever-cylinder"/g) ?? []).length, 1);
  assert.match(html, new RegExp(`data-part="lever-handle"[^>]*><rect\\b[^>]*fill="${color}"`, 'i'), 'The plate is painted in the hardware finish');
  assertFrenchDoorHardware(html, { handles: 0, bores: 0 });
}
let passed = 0;
function test(name, run) { run(); passed += 1; console.log(`PASS ${name}`); }
test('saved Serie 800 Panic Device doors show a frame-colored C handle on each leaf in the PDF capture target', () => {
  const piece = {
    id: 123, qty: 1, width: '36', height: '80',
    prod: { name: 'French Door', diagramFamily: 'FRENCH_DOOR' },
    bran: { name: 'Eco Windows Systems' }, syst: { name: 'Serie 800' }, conf: { conf: 'X' },
    fColor: { color: 'Clear Anodize', hexCode: '#B7BBBA' }, activeOption: { name: 'Left Active' },
    preparationOption: { name: '3P-Lock + C Handle + Panic Device' },
  };
  const double = { ...piece, width: '72', conf: { conf: 'XX' }, activeOption: { name: 'Right Active' },
    preparationOption: { name: 'Act:3P-Lock/Inact:2P-Lock + C Handle + Panic Device' } };
  for (const [saved, handles] of [[piece, 1], [double, 2]]) {
    const html = render(PieceReportCard, { piece: saved, displayMark: 'FD1', showPrices: false });
    assert.match(html, /data-piece-diagram-id="123"/);
    assertFrenchDoorHardware(html, { handles, bores: 0, frameColor: saved.fColor.hexCode });
  }
});
test('saved lever hardware follows the preparation and active leaf in the PDF capture target', () => {
  const piece = {
    id: 345, qty: 1, width: '72', height: '110', doorHeight: '80',
    prod: { name: 'French Door', diagramFamily: 'FRENCH_DOOR' },
    bran: { name: 'Eco Windows Systems' }, syst: { name: 'Serie 810' }, conf: { conf: 'XXT' },
    fColor: { color: 'Bronze', hexCode: '#45403E' }, activeOption: { name: 'Right Active' },
    preparationOption: { name: 'Act:3P-Lock/Inact:2P-Lock + Hardware Summit White' },
  };
  const html = render(PieceReportCard, { piece, displayMark: 'FD2', showPrices: false });
  assert.match(html, /data-piece-diagram-id="345"/);
  assertLeverSet(html, 'summit', '#FFFFFF', [false, true]);
});
test('the Spanish preview localizes its instructions and preserves the saved garage design name', () => {
  const empty = render(PieceDiagram, { locale: 'es', diagramFamily: 'GARAGE_DOOR' });
  assert.match(empty, /Completa los datos de la pieza para ver la vista previa/);
  const complete = render(PieceDiagram, {
    locale: 'es', diagramFamily: 'GARAGE_DOOR', piece: { width: 123, height: 87, designSnapshot: garageSnapshot },
  });
  assert.match(complete, /<title[^>]*>Courtyard layout &lt;A&gt; &amp; B<\/title>/);
});
for (const variant of ['editor', 'report']) {
  test(`${variant}: unresolved product families never invent a rectangle`, () => {
    for (const diagramFamily of ['FRENCH_DOOR', 'CASEMENT', 'FIXED_SHAPE', 'WINDOW_WALL', 'GENERIC']) {
      assertPlaceholder(render(Legacy, { diagramFamily, configuration: 'Unsupported', piece: { width: 272, height: 116 }, variant }));
    }
  });
  test(`${variant}: incomplete dimensions stay neutral`, () => {
    for (const diagramFamily of ['HORIZONTAL_SLIDER', 'SINGLE_HUNG', 'LINEAR_MATERIAL', 'FIXED_SHAPE']) {
      assertPlaceholder(render(Legacy, { diagramFamily, configuration: 'XO', piece: { height: 80 }, variant }));
    }
  });
  test(`${variant}: known legacy drawings remain available`, () => {
    for (const props of [
      { diagramFamily: 'HORIZONTAL_SLIDER', configuration: 'XO' },
      { diagramFamily: 'SINGLE_HUNG', configuration: 'Equal Lites' },
      { diagramFamily: 'LINEAR_MATERIAL', configuration: 'Mullion' },
      { diagramFamily: 'FIXED_SHAPE', configuration: 'Circle' },
      { diagramFamily: 'FIXED_SHAPE', configuration: 'Half Circle' },
    ]) {
      const html = render(Legacy, { ...props, piece: { width: 40, height: 80 }, variant });
      assert.match(html, /<svg\b/);
      assert.doesNotMatch(html, /data-diagram-state="unavailable"/);
    }
  });
  test(`${variant}: incomplete French Door through dispatcher stays neutral`, () => {
    assertPlaceholder(render(PieceDiagram, {
      diagramFamily: 'FRENCH_DOOR', systemName: 'Serie 675', configuration: 'OXXO', dimensionMode: 'ECO_NOVO_DOOR',
      piece: { width: 272, height: 116, doorWidth: 68, leftSideliteWidth: 34, leftPanels: 3 }, variant,
    }));
  });
  test(`${variant}: Serie 800 and 810 single doors preserve handing, appearance and dimensions`, () => {
    for (const { systemName, singlePreparation } of frenchDoorCatalog) {
      for (const side of ['Left', 'Right']) {
        const html = render(PieceDiagram, {
          diagramFamily: 'FRENCH_DOOR', systemName, configuration: 'X', dimensionMode: 'STANDARD',
          piece: { width: 36, height: 80 }, activeOptionName: `${side} Active`,
          preparationOptionName: singlePreparation, ...frenchDoorAppearance, variant,
        });
        assertFrenchDoor(html, 'X', 36, `${systemName} ${side} Active`);
        assert.match(html, new RegExp(`data-hinge-side="${side.toLowerCase()}"`));
        assertFrenchDoorHardware(html, systemName === 'Serie 800' ? { handles: 1, bores: 0 } : { handles: 0, bores: 2 });
      }
    }
  });
  test(`${variant}: Serie 800 and 810 double doors use their catalog preparation and active leaf`, () => {
    for (const { systemName, doublePreparation } of frenchDoorCatalog) {
      for (const side of ['Left', 'Right']) {
        const html = render(PieceDiagram, {
          diagramFamily: 'FRENCH_DOOR', systemName, configuration: 'XX', dimensionMode: 'STANDARD',
          piece: { width: 72, height: 80 }, activeOptionName: `${side} Active`,
          preparationOptionName: doublePreparation, ...frenchDoorAppearance, variant,
        });
        assertFrenchDoor(html, 'XX', 72, `${systemName} ${side} Active`);
        assert.match(html, new RegExp(`data-active-leaf="${side.toLowerCase()}"`));
        if (systemName === 'Serie 810') {
          assertLeverSet(html, 'summit', '#FFFFFF', [side === 'Left', side === 'Right']);
        } else {
          assertFrenchDoorHardware(html, { handles: 2, bores: 0 });
        }
      }
    }
    const commercial = render(PieceDiagram, { diagramFamily: 'FRENCH_DOOR', systemName: 'Serie 800',
      configuration: 'XX', piece: { width: 72, height: 80 }, activeOptionName: 'Left Active',
      preparationOptionName: 'C Handle + Push Bar', variant });
    assertFrenchDoorHardware(commercial, { handles: 2, bores: 0, frameColor: '#FFFFFF' });
  });
  test(`${variant}: installed hardware follows model, finish and inactive preparation across assemblies`, () => {
    const props = { diagramFamily: 'FRENCH_DOOR', systemName: 'Serie 600', activeOptionName: 'Left Active',
      frameColorHex: '#AABBCD', variant };
    const cases = [
      ['XT', { width: 36, height: 110, doorHeight: 80 }, '3P-Lock + Hardware Aria Bronze', 'aria', '#45403E', [true]],
      ['X', { width: 36, height: 80 }, '3P-Lock + Hardware Acacia White', 'acacia', '#FFFFFF', [true]],
      ['XXT', { width: 72, height: 110, doorHeight: 80 }, 'Act:3P-Lock/Inact:2 Flush-Bolts + Hardware Acacia White', 'acacia', '#FFFFFF', [true]],
      ['OXXO', { width: 96, height: 80, doorWidth: 72 }, 'Act:3P-Lock/Inact:2P-Lock + Hardware Acacia Bronze', 'acacia', '#45403E', [true, false]],
      ['XX', { width: 72, height: 80 }, '3P-Lock + Hardware Summit White', 'summit', '#FFFFFF', [true]],
    ];
    for (const [configuration, piece, preparationOptionName, model, color, keyed] of cases) {
      const html = render(PieceDiagram, { ...props, configuration, piece, preparationOptionName });
      assertLeverSet(html, model, color, keyed);
    }
    for (const side of ['Left', 'Right']) {
      const html = render(PieceDiagram, { ...props, configuration: 'XT', piece: { width: 36, height: 110, doorHeight: 80 },
        activeOptionName: `${side} Active`, preparationOptionName: '3P-Lock + Hardware Aria Bronze' });
      const handle = html.match(/<g\b[^>]*data-part="lever-handle"[^>]*>/)[0];
      const [, x, scaleX] = handle.match(/translate\(([^ ]+) [^)]+\) scale\(([^ ]+)/);
      assert.equal(Number(x) > 18, side === 'Left', 'The handle mounts opposite the hinges');
      assert.equal(Number(scaleX) < 0, side === 'Left', 'The lever points toward its own glass');
    }
    const transom = { ...props, configuration: 'XXT', piece: { width: 72, height: 110, doorHeight: 80 },
      preparationOptionName: 'Act:3P-Lock/Inact:2P-Lock + Hardware Summit White', activeOptionName: null };
    const unhanded = render(PieceDiagram, transom);
    assert.match(unhanded, /data-part="transom-glass"/);
    assert.doesNotMatch(unhanded, /data-part="(?:lever-handle|lock-bore)"/);
  });
  test(`${variant}: prep-only, unknown and deferred hardware preserve the existing bores`, () => {
    const props = { diagramFamily: 'FRENCH_DOOR', systemName: 'Serie 810', configuration: 'X',
      piece: { width: 36, height: 80 }, activeOptionName: 'Right Active', variant };
    for (const preparationOptionName of ['Active Handle + Deadbolt Prep.', '3P-Lock + Hardware Valli Bronze',
      'Hardware Summit White', '3P-Lock + Hardware Summit Unknown']) {
      const html = render(PieceDiagram, { ...props, preparationOptionName });
      assertFrenchDoorHardware(html, { handles: 0, bores: 2 });
    }
  });
  test(`${variant}: similar series names and incomplete Serie 800/810 doors stay neutral`, () => {
    for (const { systemName, singlePreparation } of frenchDoorCatalog) {
      const props = {
        diagramFamily: 'FRENCH_DOOR', systemName, configuration: 'X', dimensionMode: 'STANDARD',
        activeOptionName: 'Left Active', preparationOptionName: singlePreparation, variant,
      };
      assertPlaceholder(render(PieceDiagram, { ...props, systemName: `${systemName}0`, piece: { width: 36, height: 80 } }));
      assertPlaceholder(render(PieceDiagram, { ...props, piece: { height: 80 } }));
    }
  });
  test(`${variant}: French Door transoms preserve lower leaves, a fixed top, finishes and section dimensions`, () => {
    for (const { systemName } of frenchDoorCatalog) {
      for (const { configuration, width, height, doorHeight, leaves } of frenchDoorTransoms) {
        const transomHeight = height - doorHeight;
        const props = { diagramFamily: 'FRENCH_DOOR', systemName, configuration,
          piece: { width, height, doorHeight }, ...frenchDoorAppearance, variant };
        const html = render(PieceDiagram, props);
        assert.match(html, /data-diagram-renderer="FRENCH_DOOR_TRANSOM"/);
        assert.match(html, /<svg\b/);
        assert.doesNotMatch(html, /data-diagram-state="unavailable"/);
        assert.match(html, new RegExp(`data-door-height="${doorHeight}"`));
        assert.match(html, new RegExp(`data-transom-height="${transomHeight}"`));
        assert.equal((html.match(/data-part="(?:single|double)-leaf"/g) ?? []).length, leaves);
        assert.equal((html.match(/data-part="transom-glass"/g) ?? []).length, 1);
        assert.equal((html.match(/data-part="french-door-transom"/g) ?? []).length, 1);
        assert.ok(html.includes(`data-part="french-door-leaves" transform="translate(0 ${transomHeight})"`), 'The door leaves sit below the fixed transom');
        assert.match(html, /data-frame-color="#876543"/);
        const frames = html.match(/<rect\b[^>]*data-part="french-door-transom-frame"[^>]*>/g) ?? [];
        assert.equal(frames.length, 1, `${systemName} ${configuration}: one outer frame surrounds the whole opening`);
        assert.match(frames[0], new RegExp(`x="0" y="0" width="${width}" height="${height}"`));
        assert.match(frames[0], /fill="#876543"/, 'The continuous frame uses the selected finish');
        assert.doesNotMatch(html, /data-part="(?:sidelite-frame|single-frame|double-frame|french-door-transom-divider)"/,
          'Neither section redraws the outer frame or a seam across its jambs');
        const glass = html.match(/<rect\b[^>]*data-part="transom-glass"[^>]*>/)[0];
        const topRail = Number(glass.match(/\by="([^"]+)"/)[1]);
        const glassBottom = topRail + Number(glass.match(/\bheight="([^"]+)"/)[1]);
        for (const [leaf] of html.matchAll(/<rect\b[^>]*data-part="(?:single|double)-leaf"[^>]*>/g)) {
          const leafTop = transomHeight + Number(leaf.match(/\by="([^"]+)"/)[1]);
          const crossRail = leafTop - glassBottom;
          assert.ok(Math.abs(crossRail - topRail) < 1e-8,
            `${systemName} ${configuration}: the cross rail (${crossRail}) must match the top rail (${topRail})`);
        }
        assert.equal((html.match(/<rect\b[^>]*fill="#876543"[^>]*data-part="(?:single|double)-leaf"/g) ?? []).length, leaves);
        assert.equal((html.match(/<rect\b[^>]*fill="#123456"[^>]*data-glass-effect="TINT"/g) ?? []).length, leaves + 1);
        const symmetricPulls = systemName === 'Serie 800' && configuration === 'XXT';
        assertFrenchDoorHardware(html, { handles: symmetricPulls ? 2 : 0, bores: 0 });
        assert.doesNotMatch(html, /data-part="barrel-hinge"|data-hinge-side=|data-active-leaf=|data-indicator-panel="X"/,
          'Hinges and movement arrows need a selected hand');
        for (const dimension of ['width', 'height', 'door-height', 'transom-height']) {
          assert.match(html, new RegExp(`data-dimension="${dimension}"`));
        }
        for (const [axis, value] of [['W', width], ['H', height], ['H', doorHeight], ['H', transomHeight]]) {
          assert.match(html, new RegExp(`${axis}\\.? ${value}(?:&quot;|″)`));
        }
        const hidden = render(PieceDiagram, { ...props, showDimensions: false });
        assert.doesNotMatch(hidden, /data-dimension="(?:width|height|door-height|transom-height)"/);
        assert.equal((hidden.match(/data-part="(?:single|double)-leaf"/g) ?? []).length, leaves);
      }
    }
  });
  test(`${variant}: other shared French Door series keep their separate transom frames`, () => {
    for (const systemName of ['Serie 600', 'Serie 650', 'Serie 675', 'Serie 950']) {
      for (const { configuration, width, height, doorHeight } of frenchDoorTransoms) {
        const html = render(PieceDiagram, { diagramFamily: 'FRENCH_DOOR', systemName, configuration,
          piece: { width, height, doorHeight }, variant });
        assert.match(html, /data-part="sidelite-frame"/);
        assert.match(html, /data-part="french-door-transom-divider"/);
        assert.doesNotMatch(html, /data-part="french-door-transom-frame"/);
      }
    }
  });
  test(`${variant}: French Door transoms require a valid door height and at least ten inches above`, () => {
    for (const { systemName } of frenchDoorCatalog) {
      for (const { configuration, width } of frenchDoorTransoms) {
        const props = { diagramFamily: 'FRENCH_DOOR', systemName, configuration, variant };
        for (const doorHeight of [undefined, 'bad', 0, 100, 101, 90.001]) {
          assertPlaceholder(render(PieceDiagram, { ...props, piece: { width, height: 100, doorHeight } }));
        }
        for (const [height, doorHeight] of [[100, 90], [65.67, 55.67]]) {
          const html = render(PieceDiagram, { ...props, piece: { width, height, doorHeight } });
          assert.match(html, /data-diagram-renderer="FRENCH_DOOR_TRANSOM"/, `${systemName} ${configuration}: a ten-inch transom is valid`);
          assert.match(html, /<svg\b/);
          assert.doesNotMatch(html, /data-diagram-state="unavailable"/);
        }
      }
    }
  });
  test(`${variant}: French Door transom muntins target each pane once using the internal top-first layout`, () => {
    for (const { configuration, width, height, doorHeight, leaves } of frenchDoorTransoms) {
      const positions = leaves === 1 ? ['Top', 'Bottom'] : ['Top', 'Left', 'Right'];
      const panels = Array.from({ length: leaves + 1 }, (_, index) => ({
        panelIndex: index + 1, panelCode: index === 0 ? 'O' : 'X',
        panelLabel: positions[index], horizontalLites: index + 2, verticalLites: 2,
      }));
      const html = render(PieceDiagram, { diagramFamily: 'FRENCH_DOOR', systemName: 'Serie 810', configuration,
        piece: { width, height, doorHeight }, muntin: { profile: 'flat', panels: [...panels].reverse() }, variant });
      assert.match(html, /data-diagram-renderer="FRENCH_DOOR_TRANSOM"/);
      assert.equal((html.match(/data-part="muntin-layer"/g) ?? []).length, 1);
      assert.equal((html.match(/data-part="muntin-panel"/g) ?? []).length, leaves + 1);
      for (const panel of panels) {
        assert.match(html, new RegExp(`data-part="muntin-panel"[^>]*data-panel-index="${panel.panelIndex}"[^>]*data-glass-position="${panel.panelLabel}"[^>]*data-horizontal-lites="${panel.horizontalLites}"`));
      }
    }
  });
  test(`${variant}: real rectangular fixed window is preserved`, () => {
    const html = render(PieceDiagram, { diagramFamily: 'FIXED_SHAPE', configuration: 'Picture Window', piece: { width: 40, height: 80 }, variant });
    assert.match(html, /data-diagram-renderer="FIXED_WINDOW_SHAPE"/);
    assert.match(html, /<svg\b/);
    assert.doesNotMatch(html, /data-diagram-state="unavailable"/);
  });
  test(`${variant}: Serie 875 keeps the existing flat glass and catalog designs`, () => {
    const props = {
      diagramFamily: 'GARAGE_DOOR', brandName: 'Eco Novo Systems', frameColorHex: '#876543',
      piece: { width: 192, height: 84 }, garageMaxSectionHeightIn: 24,
      variant, showDimensions: variant === 'editor',
    };
    for (const designSnapshot of [null, garageSnapshot]) {
      const piece = { ...props.piece, designSnapshot };
      const original = render(PieceDiagram, { ...props, piece });
      const series875 = render(PieceDiagram, { ...props, systemName: 'Serie 875', piece });
      assert.equal(series875, original);
      assert.match(series875, /data-diagram-renderer="GARAGE_DOOR_DYNAMIC"/);
      assert.match(series875, designSnapshot ? /data-material="slat"/ : /data-garage-mode="GF"/);
    }
  });
  test(`${variant}: Serie 870 leaves visible frame between the panes of its glass-only door`, () => {
    const props = {
      diagramFamily: 'GARAGE_DOOR', brandName: 'Eco Novo Systems', systemName: 'Serie 870',
      piece: { width: 192, height: 84 }, garageMaxSectionHeightIn: 24,
      frameColorHex: '#876543', glassTintHex: '#123456', variant, showDimensions: variant === 'editor',
    };
    const html = render(PieceDiagram, props);
    assert.match(html, /data-diagram-renderer="GARAGE_DOOR_870"/);
    assert.match(html, /data-view="EXTERIOR"/);
    assert.match(html, /data-frame-color="#876543"/);
    assert.equal(html.includes('data-dimensions="VISIBLE"'), props.showDimensions);
    assert.equal((html.match(/data-part="section-frame"/g) ?? []).length, 4);
    assert.equal((html.match(/data-part="section-glass"/g) ?? []).length, 8);
    assert.doesNotMatch(html, /data-material="slat"|data-slat-color=/);
    const glass = [...html.matchAll(/<rect\b[^>]*data-glass-effect="TINT"[^>]*>/g)].map(([tag]) =>
      Object.fromEntries(['x', 'y', 'width', 'height'].map(attribute =>
        [attribute, Number(tag.match(new RegExp('\\s' + attribute + '="([^"]+)"'))[1])])));
    assert.equal(glass.length, 8);
    const rows = [...new Set(glass.map(pane => pane.y))].sort((a, b) => a - b);
    assert.equal(rows.length, 4);
    for (const [index, y] of rows.entries()) {
      const [left, right] = glass.filter(pane => pane.y === y).sort((a, b) => a.x - b.x);
      assert.ok(left.x > 0 && right.x + right.width < props.piece.width, 'Both end stiles surround the glass');
      assert.ok(left.x + left.width < right.x, 'The center stile separates the two lites');
      assert.equal(left.width, right.width);
      const nextEdge = rows[index + 1] ?? props.piece.height;
      assert.ok(left.height > 0 && left.y > 0 && left.y + left.height < nextEdge, 'The top and bottom rails surround each lite');
    }
    assert.equal(render(PieceDiagram, { ...props, piece: { ...props.piece, designSnapshot: garageSnapshot } }), html,
      'A saved decorative design cannot turn the glass-only model into a slatted door');
  });
  test(`${variant}: Serie 870 follows section height and the 122-inch single-lite frame limit`, () => {
    const props = { diagramFamily: 'GARAGE_DOOR', systemName: 'Serie 870', brandName: 'Eco Novo Systems', variant };
    for (const [width, height, rows, columns] of [[122, 96, 4, 1], [122.125, 120, 5, 2], [194, 144, 6, 2]]) {
      const html = render(PieceDiagram, { ...props, piece: { width, height }, garageMaxSectionHeightIn: 24 });
      assert.equal((html.match(/data-part="section-frame"/g) ?? []).length, rows);
      assert.equal((html.match(/data-part="section-glass"/g) ?? []).length, rows * columns);
    }
    const size = { width: 122, height: 96 };
    const shorterSections = render(PieceDiagram, { ...props, piece: size, garageMaxSectionHeightIn: 18 });
    assert.equal((shorterSections.match(/data-part="section-frame"/g) ?? []).length, 6);
    const similarName = render(PieceDiagram, { ...props, systemName: 'Serie 8700', piece: size });
    assert.match(similarName, /data-diagram-renderer="GARAGE_DOOR_DYNAMIC"/);
    const otherBrand = render(PieceDiagram, { ...props, brandName: 'Other manufacturer', piece: size });
    assert.match(otherBrand, /data-diagram-renderer="GARAGE_DOOR_DYNAMIC"/);
  });
  test(`${variant}: garage snapshot renders arbitrary stored geometry and its own color`, () => {
    const html = render(PieceDiagram, {
      diagramFamily: 'GARAGE_DOOR', systemName: 'Custom garage series', frameColorHex: '#000000',
      piece: { width: 123, height: 87, designSnapshot: garageSnapshot }, variant,
    });
    assert.match(html, /data-diagram-renderer="GARAGE_DOOR_DYNAMIC"/);
    assert.match(html, /F.W. 123″/);
    assert.match(html, /F.H. 87″/);
    assert.doesNotMatch(html, /src="\/unused-image.png"/);
    const svg = html;
    assert.match(svg, /<title[^>]*>Courtyard layout &lt;A&gt; &amp; B<\/title>/, 'A custom name needs no catalog entry and is escaped');
    assert.match(svg, /data-slat-color="#218D91"/, 'The saved design color determines the slats');
    assert.match(svg, /data-frame-color="#218D91"/, 'The frame follows the design color');
    assert.match(svg, /data-section-count="4"/);
    assert.equal((svg.match(/data-row=/g) ?? []).length, 12);
    assert.match(svg, /data-material="glass"/);
    assert.match(svg, /data-material="slat"/);
    const faces = [...svg.matchAll(/<rect\b[^>]*\swidth="([\d.]+)"[^>]*data-panel-face="true"/g)];
    assert.ok(Math.abs(Number(faces[0][1]) / Number(faces[2][1]) - .2 / .45) < 1e-10, 'The arbitrary column proportions reach the renderer');
    assert.doesNotMatch(svg, /<img|<image/, 'The detailed diagram is native SVG, not an enlarged thumbnail');
  });
  test(`${variant}: explicitly removing a garage design overrides a saved snapshot`, () => {
    const props = { diagramFamily: 'GARAGE_DOOR', systemName: 'Custom garage series', piece: { width: 123, height: 87 }, variant };
    const withoutDesign = render(PieceDiagram, props);
    const removedDesign = render(PieceDiagram, { ...props, piece: { ...props.piece, designSnapshot: garageSnapshot }, garageDesign: null });
    assert.equal(removedDesign, withoutDesign, 'A null current selection takes priority over the persisted snapshot');
    assert.match(removedDesign, /data-garage-mode="GF"/);
    assert.doesNotMatch(removedDesign, /data-material="slat"|data:image\/svg\+xml/);
  });
  test(`${variant}: garage glass options pass through in both modes`, () => {
    for (const designSnapshot of [garageSnapshot, null]) {
      const html = render(PieceDiagram, { diagramFamily: 'GARAGE_DOOR',
        piece: { width: 90, height: 100, designSnapshot }, glassTintHex: '#123456',
        frameColorHex: '#876543', hasPrivacy: true, hasCoating: true, showDimensions: false, variant });
      for (const effect of ['TINT', 'COATING', 'PRIVACY']) assert.match(html, new RegExp(`data-glass-effect="${effect}"`));
      assert.doesNotMatch(html, /data-dimensions="VISIBLE"/);
      assert.match(html, new RegExp(`data-frame-color="${designSnapshot ? '#218D91' : '#876543'}"`));
    }
  });
  test(`${variant}: incomplete garage dimensions stay neutral`, () => {
    assertPlaceholder(render(PieceDiagram, { diagramFamily: 'GARAGE_DOOR',
      piece: { height: 100, designSnapshot: garageSnapshot }, variant }));
  });
  test(`${variant}: garage section count follows height and series setting`, () => {
    for (const designSnapshot of [garageSnapshot, null]) {
      for (const [height, sections] of [[90, 4], [100, 5], [120, 5]]) {
        const html = render(PieceDiagram, { diagramFamily: 'GARAGE_DOOR',
          piece: { width: 120, height, designSnapshot }, garageMaxSectionHeightIn: '24.00', variant });
        assert.match(html, new RegExp(`data-section-count="${sections}"`));
      }
      const html = render(PieceDiagram, { diagramFamily: 'GARAGE_DOOR',
        piece: { width: 120, height: 100, designSnapshot }, garageMaxSectionHeightIn: 18, variant });
      assert.match(html, /data-section-count="6"/);
    }
  });
}
console.log(`${passed} diagram placeholder tests passed.`);
