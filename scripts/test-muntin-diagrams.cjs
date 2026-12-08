/* Real TypeScript resolvers and React SSR renderers; no browser, server or database.
 * Run from frontend: node scripts/test-muntin-diagrams.cjs */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const root = path.resolve(__dirname, '../src');
const cache = new Map();
const failNetwork = () => { throw new Error('Network access is not allowed in diagram tests.'); };
global.fetch = failNetwork;
for (const protocol of ['node:http', 'node:https']) {
  const client = require(protocol);
  client.request = failNetwork;
  client.get = failNetwork;
}

function load(filename) {
  filename = path.resolve(root, filename);
  assert.ok(filename.startsWith(root + path.sep), 'Only frontend source modules may be loaded');
  if (cache.has(filename)) return cache.get(filename).exports;
  if (filename.endsWith('.json')) return JSON.parse(fs.readFileSync(filename, 'utf8'));
  if (/\.(png|jpe?g|webp)$/i.test(filename)) return { src: filename };
  assert.match(filename, /\.tsx?$/, 'Unexpected source file type');
  const module = { exports: {} };
  cache.set(filename, module);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    fileName: filename,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
      jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true, resolveJsonModule: true,
    },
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

const { resolveMuntinForDiagram, resolveFormMuntinForDiagram } = load('components/piece-diagram/muntin-data.ts');
const { MuntinLayer } = load('components/piece-diagram/renderers/muntin-layer.tsx');
const { HorizontalRollingWindowDiagram } = load('components/piece-diagram/renderers/horizontal-rolling/horizontal-rolling-window-diagram.tsx');
const { SingleHungWindowDiagram } = load('components/piece-diagram/renderers/single-hung/single-hung-window-diagram.tsx');
const { PieceDiagram } = load('components/piece-diagram.tsx');
const { PieceReportCard } = load('components/estimates/estimate-details/parts/piece-report-card.tsx');
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props));
const patterns = [
  { id: 41, name: 'Full View', requiresLites: false, isActive: true, isDefault: true },
  { id: 73, name: 'Colonial', requiresLites: true, isActive: true, isDefault: false },
];
const types = [
  { id: 56, name: '1 in Flat-Flat', isActive: true, isDefault: false },
  { id: 89, name: '1 in Ogee-Flat', isActive: true, isDefault: false },
];
const panel = (panelIndex, horizontalLites = 2, verticalLites = 3, panelLabel = '', panelCode = '') =>
  ({ panelIndex, horizontalLites, verticalLites, panelLabel, panelCode });
const saved = (panels, overrides = {}) => ({ pattern: patterns[1], type: types[0], panels, ...overrides });
const resolved = (panels, profile = 'flat') => resolveMuntinForDiagram(saved(panels, { type: types[profile === 'flat' ? 0 : 1] }));
const hrPanels = () => [panel(1, 2, 3), panel(2, 4, 2)];
const hrLayouts = [
  ['XO', '1/2-1/2'], ['XO', '1/3-2/3'],
  ['OX', '1/2-1/2'], ['OX', '2/3-1/3'],
  ['XOX', '1/3-1/3-1/3'], ['XOX', '1/4-1/2-1/4'],
];
const hrLayoutPanels = configuration => configuration === 'XOX' ? [...hrPanels(), panel(3, 3, 2)] : hrPanels();
const defaults = { width: 48, height: 60, screenEnabled: false, showDimensions: false, frameColorHex: '#2468AC' };
const hr = (overrides = {}) => render(HorizontalRollingWindowDiagram, { ...defaults, configuration: 'XO', muntin: resolved(hrPanels()), ...overrides });
const sh = (overrides = {}) => render(SingleHungWindowDiagram, { ...defaults, configuration: 'EQUAL_LITES', muntin: resolved(hrPanels()), ...overrides });
const shOverFix = overrides => sh({ seriesCode: '155', configuration: 'SH_OVER_FIX_EQUAL_LITES',
  width: 38, height: 70, windowHeight: 50, ...overrides });
const attrs = source => Object.fromEntries([...source.matchAll(/([\w:-]+)="([^"]*)"/g)].map(match => [match[1], match[2]]));
const tags = (html, tag) => [...html.matchAll(new RegExp(`<${tag}\\b([^>]*)>`, 'g'))].map(match => attrs(match[1]));
const bars = html => tags(html, 'rect').filter(rect => rect['data-part'] === 'muntin-bar');
const panels = html => [...html.matchAll(/<g\b([^>]*data-part="muntin-panel"[^>]*)>([\s\S]*?)<\/g>/g)]
  .map(match => ({ ...attrs(match[1]), bars: bars(match[2]) }));
function clipFor(html, group) {
  const id = group['clip-path'].slice(5, -1);
  const clip = [...html.matchAll(/<clipPath\b([^>]*)>([\s\S]*?)<\/clipPath>/g)]
    .find(match => attrs(match[1]).id === id);
  assert.ok(clip, `Missing glass clip ${id}`);
  const rect = tags(clip[2], 'rect')[0];
  return Object.fromEntries(['x', 'y', 'width', 'height'].map(key => [key, Number(rect[key])]));
}
const nearly = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
function assertPanel(group, position, horizontal, vertical) {
  assert.ok(group, `Missing ${position} panel`);
  assert.equal(group['data-glass-position'], position);
  assert.equal(group['data-horizontal-lites'], String(horizontal));
  assert.equal(group['data-vertical-lites'], String(vertical));
  assert.equal(group.bars.filter(bar => bar['data-axis'] === 'vertical').length, horizontal - 1);
  assert.equal(group.bars.filter(bar => bar['data-axis'] === 'horizontal').length, vertical - 1);
}
function assertClippedBars(html) {
  for (const group of panels(html)) {
    const clip = clipFor(html, group);
    for (const bar of group.bars) {
      const x = Number(bar.x), y = Number(bar.y), width = Number(bar.width), height = Number(bar.height);
      assert.ok(x >= clip.x - 1e-7 && y >= clip.y - 1e-7);
      assert.ok(x + width <= clip.x + clip.width + 1e-7);
      assert.ok(y + height <= clip.y + clip.height + 1e-7);
    }
  }
}
const tests = [];
const test = (name, run) => tests.push({ name, run });

test('Full View, null and missing muntin never draw bars even with leftover panels', () => {
  for (const input of [undefined, null, saved(hrPanels(), { pattern: patterns[0] })]) {
    const value = resolveMuntinForDiagram(input);
    assert.equal(value, null);
    assert.equal(bars(hr({ muntin: value })).length, 0);
    assert.equal(bars(sh({ muntin: value })).length, 0);
  }
});

test('Colonial 2 by 3 means one vertical and two horizontal bars, centered in the glass', () => {
  const html = renderToStaticMarkup(React.createElement('svg', null, React.createElement(MuntinLayer, {
    muntin: resolved([panel(1)]), unitsPerInch: 2, frameColorHex: '#2468AC', idNamespace: 'fixture',
    glassPanels: [{ panelIndex: 1, panelCode: 'X', panelLabel: 'Left', rect: { x: 10, y: 20, width: 100, height: 180 } }],
  })));
  const group = panels(html)[0];
  assertPanel(group, 'Left', 2, 3);
  const vertical = group.bars.find(bar => bar['data-axis'] === 'vertical');
  assert.deepEqual(['x', 'y', 'width', 'height'].map(key => Number(vertical[key])), [59, 20, 2, 180]);
  assert.deepEqual(group.bars.filter(bar => bar['data-axis'] === 'horizontal').map(bar => Number(bar.y)), [79, 139]);
  assertClippedBars(html);
});

test('Flat and Ogee keep the same one-inch geometry but use different profile shading', () => {
  const flat = hr();
  const ogee = hr({ muntin: resolved(hrPanels(), 'ogee') });
  assert.match(flat, /data-muntin-profile="flat"/);
  assert.match(ogee, /data-muntin-profile="ogee"/);
  const geometry = html => bars(html).map(bar => [bar.x, bar.y, bar.width, bar.height]);
  assert.deepEqual(geometry(flat), geometry(ogee));
  const gradientStops = html => [...html.matchAll(/<linearGradient\b([^>]*)>([\s\S]*?)<\/linearGradient>/g)]
    .filter(match => attrs(match[1]).id.includes('muntin')).map(match => tags(match[2], 'stop'));
  assert.deepEqual(gradientStops(flat).map(stops => stops.length), [4, 4]);
  assert.deepEqual(gradientStops(ogee).map(stops => stops.length), [7, 7]);
  assert.ok(gradientStops(flat).flat().some(stop => stop['stop-color'].toLowerCase() === '#2468ac'));
});

test('Unknown patterns or profiles are omitted instead of inventing a grid', () => {
  for (const overrides of [
    { pattern: { name: 'Prairie', requiresLites: true } },
    { type: { name: 'None' } }, { type: { name: '2 in Flat-Flat' } },
    { type: { name: 'Custom Profile' } }, { type: null }, { pattern: null },
  ]) assert.equal(resolveMuntinForDiagram(saved(hrPanels(), overrides)), null);
});

test('Declared grids draw independently of the pattern name; fixed designs never masquerade as grids', () => {
  const declared = resolveMuntinForDiagram(saved(hrPanels(), {
    pattern: { name: 'Custom grid', requiresLites: true, inputMode: 'GRID', requiresType: true },
  }));
  assert.equal(declared.profile, 'flat');
  assert.equal(bars(hr({ muntin: declared })).length, bars(hr()).length);
  for (const inputMode of ['NONE', 'PRESET']) {
    assert.equal(resolveMuntinForDiagram(saved(hrPanels(), {
      pattern: { name: 'Colonial', requiresLites: true, inputMode, requiresType: true },
    })), null);
  }
});

test('Catalog names are normalized without assuming fixed pattern or type IDs', () => {
  const value = resolveMuntinForDiagram(saved(hrPanels(), {
    pattern: { name: ' COLONIAL ', requiresLites: true }, type: { name: ' 1  in Ogee–Flat ' },
  }));
  assert.equal(value.profile, 'ogee');
  assert.equal(resolveFormMuntinForDiagram({ idPattern: 73, idType: 89, panels: hrPanels() }, patterns, types).profile, 'ogee');
  assert.equal(resolveFormMuntinForDiagram({ idPattern: 999, idType: 56, panels: hrPanels() }, patterns, types), null);
});

test('Historical inactive catalog selections still describe the chosen profile', () => {
  assert.equal(resolveFormMuntinForDiagram({ idPattern: 73, idType: 56, panels: hrPanels() },
    patterns.map(item => ({ ...item, isActive: false })), types.map(item => ({ ...item, isActive: false }))).profile, 'flat');
});

for (const [name, invalidPanels] of [
  ['empty', []], ['undefined panel', [undefined]], ['duplicate index', [panel(1), panel(1)]],
  ['zero index', [panel(0)]], ['zero lites', [panel(1, 0)]], ['negative lites', [panel(1, -2)]],
  ['fractional lites', [panel(1, 2.5)]], ['NaN lites', [panel(1, NaN)]],
  ['infinite lites', [panel(1, 2, Infinity)]], ['unsafe integer', [panel(1, Number.MAX_SAFE_INTEGER + 1)]],
]) test(`Invalid ${name} returns no grid and leaves the HR renderer available`, () => {
  const muntin = resolveMuntinForDiagram(saved(invalidPanels));
  assert.equal(muntin, null);
  const html = hr({ muntin });
  assert.match(html, /data-family="HORIZONTAL_ROLLING_WINDOW"/);
  assert.equal(bars(html).length, 0);
});

test('Transient impossible density is omitted without allocating a huge bar array', () => {
  const html = hr({ muntin: resolved([panel(1, Number.MAX_SAFE_INTEGER), panel(2, Number.MAX_SAFE_INTEGER)]) });
  assert.equal(bars(html).length, 0);
  assert.match(html, /data-family="HORIZONTAL_ROLLING_WINDOW"/);
});

test('Mismatched or ambiguous panel layouts omit the overlay and keep the window', () => {
  for (const selection of [[panel(1)], [panel(1, 2, 3, 'Left'), panel(2, 4, 2, 'Left')]]) {
    const html = hr({ muntin: resolved(selection) });
    assert.equal(bars(html).length, 0);
    assert.match(html, /data-family="HORIZONTAL_ROLLING_WINDOW"/);
  }
});

for (const code of ['R', 'O']) test(`HR XO rejects Left with conflicting ${code} code`, () => {
  const html = hr({ muntin: resolved([panel(1, 2, 3, 'Left', code), panel(2, 4, 2, 'Right', 'O')]) });
  assert.equal(bars(html).length, 0);
  assert.match(html, /data-family="HORIZONTAL_ROLLING_WINDOW"/);
});

for (const configuration of ['XO', 'OX']) test(`HR ${configuration} uses exterior panel indices and one product mirror only`, () => {
  const html = hr({ configuration, muntin: resolved(hrPanels().reverse()) });
  const left = panels(html).find(group => group['data-panel-index'] === '1');
  const right = panels(html).find(group => group['data-panel-index'] === '2');
  assertPanel(left, 'Left', 2, 3);
  assertPanel(right, 'Right', 4, 2);
  const leftClip = clipFor(html, left), rightClip = clipFor(html, right);
  if (configuration === 'XO') {
    assert.ok(leftClip.x < rightClip.x);
    assert.equal((html.match(/scale\(-1 1\)/g) ?? []).length, 0);
  } else {
    const mirror = html.match(/transform="translate\(([\d.]+) 0\) scale\(-1 1\)"/);
    assert.ok(mirror);
    assert.equal((html.match(/scale\(-1 1\)/g) ?? []).length, 1);
    assert.ok(Number(mirror[1]) - leftClip.x - leftClip.width < Number(mirror[1]) - rightClip.x - rightClip.width);
  }
  assertClippedBars(html);
});

test('HR unique X/O codes follow the operating panels rather than source array order', () => {
  const selection = [panel(1, 2, 3, '', 'X'), panel(2, 4, 2, '', 'O')];
  for (const configuration of ['XO', 'OX']) {
    const groups = panels(hr({ configuration, muntin: resolved(selection) }));
    assertPanel(groups.find(group => group['data-panel-index'] === '1'), configuration === 'XO' ? 'Left' : 'Right', 2, 3);
    assertPanel(groups.find(group => group['data-panel-index'] === '2'), configuration === 'XO' ? 'Right' : 'Left', 4, 2);
  }
});

for (const split of ['1/3-1/3-1/3', '1/4-1/2-1/4']) test(`HR XOX ${split} keeps three independent colonial grids`, () => {
  const html = hr({ configuration: 'XOX', split, width: 90, muntin: resolved([
    panel(3, 4, 2, 'Right', 'X'), panel(1, 2, 2, 'Left', 'X'), panel(2, 3, 2, 'Center', 'O'),
  ]) });
  for (const [index, position, count] of [[1, 'Left', 2], [2, 'Center', 3], [3, 'Right', 4]]) {
    assertPanel(panels(html).find(group => group['data-panel-index'] === String(index)), position, count, 2);
  }
  assert.equal(bars(html).length, 9);
  assertClippedBars(html);
});

test('HR bars are exactly one inch in product coordinates at different window sizes', () => {
  for (const [width, height] of [[48, 60], [96, 120], [90, 40]]) {
    for (const configuration of ['XO', 'OX']) {
      const html = hr({ width, height, configuration });
      const frame = tags(html, 'rect').find(tag => tag['data-part'] === 'outer-frame');
      assert.ok(frame);
      assert.equal(bars(html).length, 7);
      for (const bar of bars(html)) {
        if (bar['data-axis'] === 'vertical') nearly(Number(bar.width), Number(frame.width) / width);
        else nearly(Number(bar.height), Number(frame.height) / height);
      }
    }
  }
});

for (const configuration of ['XO', 'OX']) test(`HR equal ${configuration} aligns the vector frame, grids, movement and screen`, () => {
  for (const [width, height, frameColorHex, screenEnabled] of [
    [48, 60, '#FFFFFF', false], [72, 36, '#45403E', true],
  ]) {
    const html = hr({ configuration, width, height, frameColorHex, screenEnabled, showDimensions: true,
      glassTintHex: '#99AABB', hasPrivacy: true, hasCoating: true });
    const structure = tags(html, 'g').find(group => group['data-layer'] === 'HORIZONTAL_ROLLING_VECTOR_FRAME');
    assert.equal(structure.fill, frameColorHex);
    assert.equal(tags(html, 'image').length, 0);
    const xOnLeft = configuration === 'XO';
    const indicators = tags(html, 'g').filter(group => group['data-indicator-panel']);
    assert.equal(indicators.map(group => group['data-indicator-panel']).join(''), configuration);
    assert.equal(indicators.find(group => group['data-indicator-panel'] === 'X')['data-panel-side'], xOnLeft ? 'left' : 'right');
    const arrow = tags(html, 'g').find(group => group['data-indicator-arrow']);
    assert.equal(arrow['data-arrow-direction'], xOnLeft ? 'right' : 'left');
    assert.ok(html.includes(`W. ${width}&quot;`));
    assert.ok(html.includes(`H. ${height}&quot;`));
    const grids = panels(html);
    const moving = clipFor(html, grids.find(group => group['data-glass-position'] === (xOnLeft ? 'Left' : 'Right')));
    const fixed = clipFor(html, grids.find(group => group['data-glass-position'] === (xOnLeft ? 'Right' : 'Left')));
    const stile = tags(html, 'rect').find(rect => rect['data-part'] === 'meeting-stile');
    const caps = tags(html, 'g').filter(group => group['data-part'] === 'sill-weep-cap');
    assert.equal(caps.length, 3);
    const centers = caps.map(cap => cap.transform.match(/translate\(([^ ]+) ([^)]+)\)/).slice(1).map(Number));
    const stileCenter = Number(stile.x) + Number(stile.width) / 2;
    nearly(centers[1][0], stileCenter);
    assert.ok(centers[0][0] < Number(stile.x) && centers[2][0] > Number(stile.x) + Number(stile.width));
    for (const [, y] of centers) assert.ok(y > Number(stile.y) + Number(stile.height));
    assert.ok(moving.x + moving.width < Number(stile.x));
    assert.ok(Number(stile.x) + Number(stile.width) < fixed.x);
    assert.ok(moving.y > fixed.y && moving.y + moving.height < fixed.y + fixed.height);
    const beadJoints = tags(html, 'path').filter(part => part['data-part'] === 'bead-corner-joints');
    assert.equal(beadJoints.length, 2);
    for (const joint of beadJoints) {
      const seams = [...joint.d.matchAll(/M (\S+) (\S+) L (\S+) (\S+)/g)];
      assert.equal(seams.length, 4);
      for (const [, x1, y1, x2, y2] of seams) {
        assert.notEqual(Number(x1), Number(x2));
        nearly(Number(y1), Number(y2));
      }
    }
    const glassLayer = html.match(/<g\b[^>]*data-layer="CATALOG_GLASS_BASE"[^>]*>([\s\S]*?)<\/g>/)[1];
    const glass = tags(glassLayer, 'rect');
    assert.equal(glass.length, 2);
    for (const [index, pane] of [moving, fixed].entries()) {
      for (const key of ['x', 'y', 'width', 'height']) nearly(Number(glass[index][key]), pane[key]);
    }
    for (const effect of ['TINT', 'PRIVACY', 'COATING']) {
      assert.equal(tags(html, 'rect').filter(rect => rect['data-glass-effect'] === effect).length, 2);
    }
    const mesh = tags(html, 'rect').filter(rect => rect['data-screen-part'] === 'MESH');
    assert.equal(mesh.length, screenEnabled ? 1 : 0);
    if (screenEnabled) {
      for (const key of ['x', 'y', 'width', 'height']) nearly(Number(mesh[0][key]), moving[key]);
    }
    assertClippedBars(html);
  }
});

function assertWindowScreenPitch(html, mesh, frame) {
  const tile = tags(html, 'pattern').find(pattern => mesh.fill === `url(#${pattern.id})`);
  assert.ok(tile, 'The screen mesh must point to its own weave');
  // Server previews use a 180 CSS pixel longest side until the browser measures the SVG.
  const unitsPerPixel = Math.max(Number(frame.width), Number(frame.height)) / 180;
  nearly(Number(tile.width) / unitsPerPixel, 2.7);
  nearly(Number(tile.height) / unitsPerPixel, 2.7);
  assert.equal(tile.viewBox, '0 0 7 7');
  assert.equal(tile.patternUnits, 'userSpaceOnUse');
  assert.equal(tile.patternTransform, undefined);
}

for (const [configuration, split] of hrLayouts) test(`HR ${configuration} ${split} keeps a fine square screen weave on wide and tall previews`, () => {
  for (const width of [50, 54, 70, 26]) {
    const html = hr({ configuration, split, width, height: 42, screenEnabled: true });
    const meshes = tags(html, 'rect').filter(rect => rect['data-screen-part'] === 'MESH');
    assert.equal(meshes.length, configuration === 'XOX' ? 2 : 1);
    const frame = tags(html, 'rect').find(rect => rect['data-part'] === 'outer-frame');
    meshes.forEach(mesh => assertWindowScreenPitch(html, mesh, frame));
  }
});

for (const [configuration, split] of hrLayouts) test(`HR ${configuration} ${split} has finger pulls at the outer vertical screen corners`, () => {
  const pullSides = configuration === 'XOX' ? ['left', 'right'] : [configuration === 'XO' ? 'left' : 'right'];
  const props = { configuration, split, width: 72, height: 42 };
  const withoutScreen = hr({ ...props, screenEnabled: false });
  assert.doesNotMatch(withoutScreen, /data-screen-part="(?:MESH|PULL_TAB|LATCHES)"/);
  const html = hr({ ...props, screenEnabled: true });
  assert.doesNotMatch(html, /data-screen-part="LATCHES"/);
  const mirror = html.match(/<g transform="translate\(([\d.]+) 0\) scale\(-1 1\)"><g data-part="c148-product-layers"/);
  assert.equal(Boolean(mirror), configuration === 'OX');
  const exteriorX = x => mirror ? Number(mirror[1]) - x : x;
  const meshes = tags(html, 'rect').filter(rect => rect['data-screen-part'] === 'MESH');
  const tabs = tags(html, 'path').filter(path => path['data-screen-part'] === 'PULL_TAB');
  assert.equal(meshes.length, pullSides.length);
  assert.equal(tabs.length, 2 * meshes.length);
  for (const [i, mesh] of meshes.entries()) {
    const edges = [exteriorX(Number(mesh.x)), exteriorX(Number(mesh.x) + Number(mesh.width))];
    const left = pullSides[i] === 'left';
    const jambEdge = left ? Math.min(...edges) : Math.max(...edges);
    for (const [j, tab] of tabs.slice(2 * i, 2 * i + 2).entries()) {
      const transform = tab.transform.match(/^translate\(([^ ]+) ([^)]+)\) scale\(([^ ]+) ([^)]+)\)$/);
      assert.ok(transform, 'Each pull has an anchor and faces into the mesh');
      const [x, y, scaleX, scaleY] = transform.slice(1).map(Number);
      nearly(exteriorX(x), jambEdge);
      nearly(y, Number(mesh.y) + j * Number(mesh.height));
      assert.equal(Math.sign(scaleX) * (mirror ? -1 : 1), left ? 1 : -1);
      assert.equal(Math.sign(scaleY), j === 0 ? 1 : -1);
      assert.equal(tab['fill-rule'], 'evenodd');
    }
  }
});

test('Sliding glass door screens retain their bottom latches', () => {
  const { SlidingGlassDoorDiagram } = load('components/piece-diagram/renderers/sliding-door/sliding-glass-door-diagram.tsx');
  const { resolveSlidingGlassDoorSpec } = load('components/piece-diagram/renderers/sliding-door/sliding-glass-door-spec.ts');
  const spec = resolveSlidingGlassDoorSpec({ configuration: 'OX', brandName: 'ECO' });
  const html = render(SlidingGlassDoorDiagram, { spec, width: 96, height: 84, screenEnabled: true });
  assert.match(html, /data-screen-part="LATCHES"/);
  assert.doesNotMatch(html, /data-screen-part="PULL_TAB"/);
});

for (const [configuration, split] of hrLayouts) test(`HR ${configuration} ${split} draws its nominal widths and exterior operating panels`, () => {
  const fractions = split.split('-').map(fraction => {
    const [numerator, denominator] = fraction.split('/').map(Number);
    return numerator / denominator;
  });
  for (const [width, height] of [[84, 42], [48, 60]]) {
    const selection = hrLayoutPanels(configuration);
    const html = hr({ configuration, split, width, height, screenEnabled: true, muntin: resolved(selection) });
    const groups = tags(html, 'g');
    const rects = tags(html, 'rect');
    assert.match(html, /data-layer="HORIZONTAL_ROLLING_VECTOR_FRAME"/);
    assert.equal(tags(html, 'image').length, 0);
    const frame = rects.find(rect => rect['data-part'] === 'outer-frame');
    const unit = Number(frame.width) / width;
    nearly(Number(frame.height) / height, unit);
    const exteriorInches = x => configuration === 'OX'
      ? width - (x - Number(frame.x)) / unit : (x - Number(frame.x)) / unit;
    const svg = tags(html, 'svg')[0];
    assert.equal(svg['data-split'], split);
    const nominalWidths = svg['data-lite-widths'].split(',').map(Number);
    assert.equal(nominalWidths.length, fractions.length);
    nominalWidths.forEach((value, index) => nearly(value, width * fractions[index]));
    const stiles = rects.filter(rect => rect['data-part'] === 'meeting-stile');
    const centers = stiles.map(stile => exteriorInches(Number(stile.x) + Number(stile.width) / 2)).sort((a, b) => a - b);
    assert.equal(stiles.length, fractions.length - 1);
    let boundary = 0;
    for (const [index, center] of centers.entries()) {
      boundary += width * fractions[index];
      nearly(center, boundary);
    }
    const reference = hr({ width, height });
    const referenceRects = tags(reference, 'rect');
    const referenceFrame = referenceRects.find(rect => rect['data-part'] === 'outer-frame');
    const referenceUnit = Number(referenceFrame.width) / width;
    const referenceStile = referenceRects.find(rect => rect['data-part'] === 'meeting-stile');
    for (const stile of stiles) nearly(Number(stile.width) / unit, Number(referenceStile.width) / referenceUnit);
    const caps = groups.filter(group => group['data-part'] === 'sill-weep-cap').map(cap => {
      const [, x, y, scaleX] = cap.transform.match(/translate\(([^ ]+) ([^)]+)\) scale\(([^ )]+)/);
      assert.ok(Number(y) > Number(stiles[0].y) + Number(stiles[0].height));
      return { x: exteriorInches(Number(x)), scaleX: Number(scaleX) };
    }).sort((a, b) => a.x - b.x);
    assert.equal(caps.length, fractions.length + 1);
    centers.forEach((center, index) => nearly(caps[index + 1].x, center));
    assert.ok(caps[0].x > 0 && caps[0].x < centers[0] && caps.at(-1).x > centers.at(-1) && caps.at(-1).x < width);
    if (fractions.length === 2 && fractions[0] !== fractions[1]) {
      const fixedEndCap = configuration === 'XO' ? caps.at(-1) : caps[0];
      assert.ok(caps.every(cap => cap === fixedEndCap || cap.scaleX < fixedEndCap.scaleX));
    }
    const pullSides = configuration === 'XOX' ? ['left', 'right'] : [configuration === 'XO' ? 'left' : 'right'];
    const indicators = groups.filter(group => group['data-indicator-panel']);
    assert.equal(indicators.map(group => group['data-indicator-panel']).join(''), configuration);
    assert.deepEqual(indicators.filter(group => group['data-indicator-panel'] === 'X').map(group => group['data-panel-side']), pullSides);
    const arrows = groups.filter(group => group['data-indicator-arrow']);
    assert.deepEqual(arrows.map(group => group['data-arrow-direction']), pullSides.map(side => side === 'left' ? 'right' : 'left'));
    const meshes = rects.filter(rect => rect['data-screen-part'] === 'MESH');
    const grids = panels(html);
    assert.equal(grids.length, fractions.length);
    let start = 0;
    selection.forEach(({ panelIndex, horizontalLites, verticalLites }, index) => {
      const position = index === 0 ? 'Left' : index === fractions.length - 1 ? 'Right' : 'Center';
      const grid = grids.find(group => group['data-panel-index'] === String(panelIndex));
      assertPanel(grid, position, horizontalLites, verticalLites);
      const glass = clipFor(html, grid);
      const [left, right] = [exteriorInches(glass.x), exteriorInches(glass.x + glass.width)].sort((a, b) => a - b);
      const end = start + width * fractions[index];
      assert.ok(left > start && right < end && left < right);
      const referencePanel = panels(reference).find(group => group['data-glass-position'] === (configuration[index] === 'X' ? 'Left' : 'Right'));
      const referenceGlass = clipFor(reference, referencePanel);
      nearly((glass.y - Number(frame.y)) / unit, (referenceGlass.y - Number(referenceFrame.y)) / referenceUnit);
      nearly(glass.height / unit, referenceGlass.height / referenceUnit);
      const matchingMesh = meshes.find(mesh => ['x', 'y', 'width', 'height'].every(key => Number(mesh[key]) === glass[key]));
      assert.equal(Boolean(matchingMesh), configuration[index] === 'X');
      start = end;
    });
    assertClippedBars(html);
  }
});

for (const configuration of ['EQUAL_LITES', 'UNEQUAL_LITES']) test(`SH ${configuration} maps upper and lower glass independently`, () => {
  const html = sh({ configuration, sashHeight: 22, muntin: resolved([
    panel(2, 4, 2, 'Bottom', 'X'), panel(1, 2, 3, 'Top', 'O'),
  ]) });
  const top = panels(html).find(group => group['data-glass-position'] === 'Top');
  const bottom = panels(html).find(group => group['data-glass-position'] === 'Bottom');
  assertPanel(top, 'Top', 2, 3);
  assertPanel(bottom, 'Bottom', 4, 2);
  assert.ok(clipFor(html, top).y < clipFor(html, bottom).y);
  assertClippedBars(html);
});

test('SH over fixed distinguishes the extra fixed light from the upper fixed sash', () => {
  const html = shOverFix({ height: 90, windowHeight: 60,
    muntin: resolved([panel(3, 4, 4, 'Fixed', 'O'), panel(1, 2, 3, 'Top', 'O'), panel(2, 3, 2, 'Bottom', 'X')]),
  });
  const groups = panels(html);
  assert.equal(groups.length, 3);
  for (const [position, h, v] of [['Top', 2, 3], ['Bottom', 3, 2], ['Fixed', 4, 4]]) {
    assertPanel(groups.find(group => group['data-glass-position'] === position), position, h, v);
  }
  const y = position => clipFor(html, groups.find(group => group['data-glass-position'] === position)).y;
  assert.ok(y('Top') < y('Bottom') && y('Bottom') < y('Fixed'));
  assertClippedBars(html);
});

test('SH doubles physical size with the same proportion and halves its one-inch bars', () => {
  const normal = bars(sh());
  const large = bars(sh({ width: 96, height: 120 }));
  assert.equal(normal.length, large.length);
  normal.forEach((bar, index) => {
    const thickness = bar['data-axis'] === 'vertical' ? 'width' : 'height';
    nearly(Number(large[index][thickness]), Number(bar[thickness]) / 2);
  });
});

function glazingBeads(html) {
  return [...html.matchAll(/<g data-part="glazing-bead">([\s\S]*?)<\/g>/g)].map(match => match[1]);
}

function assertSingleHungBeadWidths(html, width, height, glasses) {
  const reference = hr({ width, height });
  const hrFrame = tags(reference, 'rect').find(node => node['data-part'] === 'outer-frame');
  const [hrBead, hrGasket] = tags(glazingBeads(reference)[0], 'rect');
  const hrGlass = clipFor(reference, panels(reference)[0]);
  const frame = tags(html, 'rect').find(node => node['data-part'] === 'outer-frame');
  const scale = Number(frame.width) / Number(hrFrame.width);
  const depth = (hrGlass.x - Number(hrBead.x)) * scale;
  const lip = Number(hrGasket['stroke-width']) * scale;
  const beads = glazingBeads(html);
  assert.equal(beads.length, glasses.length);
  beads.forEach((bead, index) => {
    const [face, gasket] = tags(bead, 'rect');
    const glass = glasses[index];
    const joints = tags(bead, 'path').find(path => path['data-part'] === 'bead-corner-joints');
    const segments = [...joints.d.matchAll(/M ([\d.e+-]+) ([\d.e+-]+) L ([\d.e+-]+) ([\d.e+-]+)/g)];
    assert.equal(segments.length, 4, 'Each bead has four square end joints');
    segments.forEach((segment, corner) => {
      const [x1, y1, x2, y2] = segment.slice(1).map(Number);
      const onLeft = corner % 2 === 0;
      nearly(x1, Number(face.x) + (onLeft ? 0 : Number(face.width)));
      nearly(x2, onLeft ? glass.x - lip : glass.x + glass.width + lip);
      nearly(y1, y2);
      nearly(y2, corner < 2 ? glass.y - lip : glass.y + glass.height + lip);
    });
    nearly(Number(gasket['stroke-width']), lip);
    nearly(glass.x - Number(face.x), depth);
    nearly(glass.y - Number(face.y), depth);
    nearly(Number(face.x) + Number(face.width) - glass.x - glass.width, depth);
    nearly(Number(face.y) + Number(face.height) - glass.y - glass.height, depth);
  });
}

function assertSingleHungPocket(html, screenEnabled) {
  const rectangles = tags(html, 'rect');
  const part = name => rectangles.find(rect => rect['data-part'] === name);
  const rail = part('meeting-rail');
  const sash = part('operable-sash');
  const frame = part('outer-frame');
  const pixel = Math.max(Number(frame.width), Number(frame.height)) / 180;
  const tracks = html.match(/<g\b[^>]*data-part="sash-tracks"[^>]*>([\s\S]*?)<\/g>/)[1];
  const [left, right] = tags(tracks, 'rect');
  const reveal = Number(sash.x) - Number(rail.x);
  assert.ok(reveal > 0 && reveal <= 1.25 * pixel + 1e-7, 'Only a fine jamb line separates the moving sash from the opening');
  nearly(reveal, Number(left.width));
  nearly(Number(rail.x) + Number(rail.width) - Number(sash.x) - Number(sash.width), Number(right.width));
  nearly(Number(right.width), reveal);
  const sill = Number(left.y) + Number(left.height);
  nearly(sill, Number(sash.y) + Number(sash.height));
  nearly(sill, Number(right.y) + Number(right.height));
  const beads = glazingBeads(html);
  const lowerBead = beads[1];
  const face = tags(lowerBead, 'rect')[0];
  const outline = tags(lowerBead, 'path').find(path => !path['data-part']);
  const divider = part('fixed-panel-divider');
  const bottomRail = tags(html, 'path').find(path => path['data-part'] === 'sash-bottom-rail');
  assert.ok(bottomRail, 'The sash has a separate solid bottom rail below its glazing bead');
  assert.notEqual(bottomRail.fill, 'none');
  const edges = bottomRail.d.match(/^M (\S+) (\S+) V (\S+) H (\S+) V (\S+)( Z)?$/);
  assert.ok(edges, 'The bottom rail spans the sash from its glazing bead to the sill');
  const [railLeft, leftSeat, railTop, railRight, rightSeat] = edges.slice(1, 6).map(Number);
  nearly(railLeft, Number(sash.x));
  nearly(railRight, Number(sash.x) + Number(sash.width));
  nearly(railTop, Number(face.y) + Number(face.height));
  nearly(leftSeat, sill);
  nearly(rightSeat, sill);
  assert.equal(outline.d.endsWith('Z'), false, 'The lower bead shares its bottom seam with the rail');
  assert.equal(Boolean(edges[6]), !divider, 'The divider supplies the contact seam when a fixed lite is below');
  const headBead = tags(beads[0], 'rect')[0];
  const headFlange = Number(headBead.y) - Number(frame.y);
  const windowSvg = tags(html, 'svg').find(node => node['data-authentic-evolution-family'] === 'SINGLE_HUNG_WINDOW');
  const unitsPerInch = Number(frame.width) / Number(windowSvg['data-width']);
  nearly(sill - railTop, Math.min(1.5 * unitsPerInch, headFlange));
  const fixedBead = divider && tags(beads.at(-1), 'rect')[0];
  const flangeTop = fixedBead ? Number(fixedBead.y) + Number(fixedBead.height) : sill;
  const sillFlange = Number(frame.y) + Number(frame.height) - flangeTop;
  nearly(sillFlange, headFlange);
  if (divider) {
    nearly(Number(divider.y), sill);
    nearly(Number(divider.height), Number(rail.x) - Number(frame.x));
  }
  assert.doesNotMatch(html, /data-part="bottom-flange-bevel"/);
  const railBottom = Number(rail.y) + Number(rail.height);
  assert.ok(Number(sash.y) <= railBottom, 'The sash reaches the meeting rail');

  const mesh = rectangles.find(rect => rect['data-screen-part'] === 'MESH');
  assert.equal(Boolean(mesh), screenEnabled);
  if (!screenEnabled) return;
  const screen = clipFor(html, tags(html, 'g').find(group => group['data-screen-style']));
  nearly(screen.x, Number(rail.x));
  nearly(screen.width, Number(rail.width));
  nearly(screen.y, railBottom);
  nearly(screen.y + screen.height, sill);
  const side = Number(mesh.x) - screen.x;
  const head = Number(mesh.y) - screen.y;
  assert.ok(side > 0 && head > 0, 'The mesh sits inside its screen rails');
  nearly(screen.x + screen.width - Number(mesh.x) - Number(mesh.width), side);
  nearly(sill - Number(mesh.y) - Number(mesh.height), head);
  const glass = clipFor(html, tags(html, 'g').find(group => group['data-indicator-panel'] === 'X'));
  assert.ok(Number(mesh.x) < glass.x && Number(mesh.x) + Number(mesh.width) > glass.x + glass.width);
  assert.ok(Number(mesh.y) < glass.y && Number(mesh.y) + Number(mesh.height) >= glass.y + glass.height - 1e-7);
}

for (const configuration of ['Equal Lites', 'Unequal Lites']) test(`Serie 150 ${configuration} preview uses the approved vector profiles, grids and optional screen`, () => {
  for (const [width, height, screenEnabled] of [[36, 60, false], [36, 60, true], [30, 50, false], [48, 60, true], [40, 40, false]]) {
    const html = render(PieceDiagram, {
      diagramFamily: 'SINGLE_HUNG', brandName: 'Eco Windows Systems', systemName: 'Serie 150',
      configuration, piece: { width, height, sashHeight: height / 4 }, frameColorHex: '#45403E',
      muntin: resolved(hrPanels()), glassTintHex: '#99AABB', screenEnabled, showDimensions: true,
    });
    assert.match(html, /data-layer="SINGLE_HUNG_VECTOR_FRAME"/);
    assert.equal(tags(html, 'image').length, 0);
    const structure = tags(html, 'g').find(group => group['data-layer'] === 'SINGLE_HUNG_VECTOR_FRAME');
    assert.equal(structure.fill, '#45403E');
    assert.match(html, /data-arrow-direction="up"/);
    assert.match(html, /data-glass-effect="TINT"/);
    assert.ok(html.includes('data-dimensions="VISIBLE"'));
    assert.equal(html.includes('data-screen="ON"'), screenEnabled);
    const groups = panels(html);
    const top = groups.find(group => group['data-glass-position'] === 'Top');
    const bottom = groups.find(group => group['data-glass-position'] === 'Bottom');
    assertPanel(top, 'Top', 2, 3);
    assertPanel(bottom, 'Bottom', 4, 2);
    const topGlass = clipFor(html, top), bottomGlass = clipFor(html, bottom);
    assert.ok(topGlass.y + topGlass.height < bottomGlass.y);
    if (configuration === 'Equal Lites') nearly(topGlass.height, bottomGlass.height);
    else assert.ok(topGlass.height > bottomGlass.height);
    assertSingleHungBeadWidths(html, width, height, [topGlass, bottomGlass]);
    assertClippedBars(html);

    const beads = glazingBeads(html);
    assert.equal(beads.length, 2);
    for (const [i, bead] of beads.entries()) {
      const glass = [topGlass, bottomGlass][i];
      const [face, gasket] = tags(bead, 'rect');
      assert.equal(gasket['data-part'], 'rubber-gasket');
      const lip = Number(gasket['stroke-width']);
      assert.ok(Number(face.x) < Number(gasket.x) - lip / 2);
      nearly(Number(gasket.x) + lip / 2, glass.x);
      nearly(Number(gasket.y) + lip / 2, glass.y);
      nearly(Number(gasket.width) - lip, glass.width);
      nearly(Number(gasket.height) - lip, glass.height);
    }

    const rectangles = tags(html, 'rect');
    const frame = rectangles.find(rect => rect['data-part'] === 'outer-frame');
    const rail = rectangles.find(rect => rect['data-part'] === 'meeting-rail');
    const sash = rectangles.find(rect => rect['data-part'] === 'operable-sash');
    const railShadow = rectangles.find(rect => rect['data-part'] === 'meeting-rail-shadow');
    const fixedBead = tags(beads[0], 'rect')[0];
    const drawingPixel = Math.max(Number(frame.width), Number(frame.height)) / 180;
    nearly(Number(rail.height), 9.5 * drawingPixel);
    const sashInset = Number(sash.x) - Number(rail.x);
    nearly(bottomGlass.x - topGlass.x, sashInset);
    nearly(topGlass.width - bottomGlass.width, 2 * sashInset);
    nearly(Number(rail.y), Number(fixedBead.y) + Number(fixedBead.height));
    nearly(Number(rail.x), Number(fixedBead.x));
    nearly(Number(rail.width), Number(fixedBead.width));
    assert.notEqual(rail.stroke ?? structure.stroke, 'none');
    assert.ok(Number(rail.x) < Number(sash.x));
    assert.ok(Number(rail.x) + Number(rail.width) > Number(sash.x) + Number(sash.width));
    assert.ok(html.indexOf('data-part="meeting-rail"') > html.indexOf('data-part="operable-sash"'));
    nearly(Number(railShadow.y), Number(rail.y) + Number(rail.height));
    assert.ok(Number(railShadow.y) + Number(railShadow.height) <= bottomGlass.y);
    assert.doesNotMatch(html, /data-part="sash-sill-gap"/);
    assert.equal(sash.stroke, 'none');
    const sideFlange = Number(fixedBead.x) - Number(frame.x);
    nearly(sideFlange, 9 * drawingPixel);
    nearly(Number(fixedBead.y) - Number(frame.y), 10 * drawingPixel);
    assertSingleHungPocket(html, screenEnabled);
  }
});

test('Serie 150 Unequal Lites follows Sash Height continuously and preserves the half-height fallback', () => {
  const dimensions = (configuration, sashHeight) => {
    const html = render(PieceDiagram, {
      diagramFamily: 'SINGLE_HUNG', systemName: 'Serie 150', brandName: 'Eco Windows Systems',
      configuration, piece: { width: 36, height: 60, sashHeight }, muntin: resolved(hrPanels()),
    });
    const groups = panels(html);
    const top = clipFor(html, groups.find(group => group['data-glass-position'] === 'Top'));
    const bottom = clipFor(html, groups.find(group => group['data-glass-position'] === 'Bottom'));
    const rail = tags(html, 'rect').find(rect => rect['data-part'] === 'meeting-rail');
    assert.ok(rail);
    return { top, bottom, rail };
  };
  const equal = dimensions('Equal Lites');
  const daylight = equal.bottom.height + equal.top.height;
  for (const sashHeight of [15, 20, 20.125, 24, 29.875]) {
    const { top, bottom, rail } = dimensions('Unequal Lites', sashHeight);
    nearly(bottom.height, daylight * sashHeight / 60);
    nearly(top.height, daylight - bottom.height);
    nearly(top.y, equal.top.y);
    nearly(bottom.y + bottom.height, equal.bottom.y + equal.bottom.height);
    nearly(Number(rail.y) - Number(equal.rail.y), top.height - equal.top.height);
    nearly(Number(rail.height), Number(equal.rail.height));
  }
  for (const sashHeight of [30, undefined, 31]) {
    assert.deepEqual(dimensions('Unequal Lites', sashHeight), equal);
  }
});

const standardShCatalog = [
  { label: 'Equal Lites', configuration: 'EQUAL_LITES', series: [50, 100, 150, 175] },
  { label: 'Unequal Lites', configuration: 'UNEQUAL_LITES', series: [100, 150, 175] },
];
function assertSingleHungScreen(html, frame = tags(html, 'rect').find(rect => rect['data-part'] === 'outer-frame')) {
  const meshes = tags(html, 'rect').filter(rect => rect['data-screen-part'] === 'MESH');
  assert.equal(meshes.length, 1, 'Only the moving sash has a screen');
  const mesh = meshes[0];
  assertWindowScreenPitch(html, mesh, frame);
  assert.doesNotMatch(html, /data-screen-part="(?:SIDE_PULL_TABS|LATCHES)"/);
  assert.match(html, /data-screen-part="BOTTOM_PULL_TABS"/);
  const tabs = tags(html, 'path').filter(part => part['data-screen-part'] === 'PULL_TAB');
  assert.equal(tabs.length, 2);
  const handles = tabs.map(tab => {
    assert.equal(tab['fill-rule'], 'evenodd', 'Each pull must have an open loop');
    const placement = tab.transform.match(/^translate\(([^ ]+) ([^)]+)\) scale\(([^ ]+) ([^)]+)\) rotate\((-?[\d.]+)\)$/);
    assert.ok(placement, 'Missing bottom rail pull placement');
    return placement.slice(1).map(Number);
  }).sort(([left], [right]) => left - right);
  for (const [index, [x, y, scaleX, scaleY, degrees]] of handles.entries()) {
    nearly(x, Number(mesh.x) + index * Number(mesh.width));
    nearly(y, Number(mesh.y) + Number(mesh.height));
    nearly(degrees, -90);
    assert.ok(scaleY > 0 && (index === 0 ? scaleX > 0 : scaleX < 0), 'Each loop faces up and into the mesh');
  }
}

test('Single Hung uses catalog beads without a series and preserves legacy image sources and screens', () => {
  for (const [width, height] of [[54, 42], [36, 72]]) {
    for (const configuration of ['EQUAL_LITES', 'UNEQUAL_LITES', 'SH_OVER_FIX_EQUAL_LITES']) {
      const seriesCode = configuration === 'SH_OVER_FIX_EQUAL_LITES' ? '155' : '150';
      const props = { configuration, width, height, sashHeight: 15, windowHeight: 35, screenEnabled: true };
      const vector = sh({ ...props, seriesCode });
      const frame = tags(vector, 'rect').find(rect => rect['data-part'] === 'outer-frame');
      assert.equal(sh(props), vector);
      assertSingleHungScreen(vector, frame);
      for (const [legacyProps, path] of [
        [{ assetBasePath: '/custom/sh' }, '/custom/sh/'],
        [{ seriesCode: 'unknown' }, '/product-visuals/single-hung-window/c065/'],
      ]) {
        const html = sh({ ...props, ...legacyProps });
        const source = tags(html, 'g').find(group => group['data-layer'] === 'STRUCTURAL_BASE');
        assert.ok(source['data-structural-source'].endsWith('.png'));
        const images = tags(html, 'image');
        assert.ok(images.length > 0);
        assert.ok(images.every(image => image.href === path + source['data-structural-source']));
        assertSingleHungScreen(html, frame);
      }
      const withoutScreen = sh({ ...props, seriesCode, screenEnabled: false });
      assert.doesNotMatch(withoutScreen, /data-screen-part="(?:MESH|BOTTOM_PULL_TABS|PULL_TAB)"/);
    }
  }
});

for (const { label, configuration, series } of standardShCatalog) test(`Catalog SH ${label} shares the approved vector drawing and screen support`, () => {
  for (const [width, height, screenEnabled] of [[38, 50, true], [48, 60, false]]) {
    const props = {
      diagramFamily: 'SINGLE_HUNG', configuration: label,
      piece: { width, height, sashHeight: 20 }, frameColorHex: '#45403E', screenEnabled,
      muntin: resolved(hrPanels()),
    };
    const html = render(PieceDiagram, { ...props, systemName: 'Serie 150' });
    const svg = markup => markup.match(/<svg\b[\s\S]*<\/svg>/)[0];
    for (const number of series.filter(number => number !== 150)) {
      const preview = render(PieceDiagram, { ...props, systemName: `Serie ${number}`,
        brandName: number === 175 ? 'Eco Novo Systems' : 'Eco Windows Systems' });
      assert.equal(svg(preview), svg(html), `Serie ${number} ${label}`);
    }
    assert.match(html, /data-layer="SINGLE_HUNG_VECTOR_FRAME"/);
    assert.equal(tags(html, 'image').length, 0);
    const [top, bottom] = panels(html);
    assertPanel(top, 'Top', 2, 3);
    assertPanel(bottom, 'Bottom', 4, 2);
    const fixed = clipFor(html, top);
    const operable = clipFor(html, bottom);
    const lowerFraction = configuration === 'EQUAL_LITES' ? 0.5 : props.piece.sashHeight / height;
    nearly(operable.height, (fixed.height + operable.height) * lowerFraction);
    assert.ok(operable.width > 0);
    assert.ok(operable.width < fixed.width);
    nearly(operable.x + operable.width / 2, fixed.x + fixed.width / 2);
    const glassLayer = html.match(/<g\b[^>]*data-layer="CATALOG_GLASS_BASE"[^>]*>([\s\S]*?)<\/g>/)[1];
    const glassRects = tags(glassLayer, 'rect');
    assert.equal(glassRects.length, 2);
    [fixed, operable].forEach((glass, index) => {
      for (const key of Object.keys(glass)) nearly(Number(glassRects[index][key]), glass[key]);
    });
    assertClippedBars(html);
    const groups = tags(html, 'g');
    const indicator = groups.find(group => group['data-indicator-panel'] === 'X');
    assert.deepEqual(clipFor(html, indicator), operable);
    assertSingleHungPocket(html, screenEnabled);
  }
});

const diagramProps = {
  diagramFamily: 'HORIZONTAL_SLIDER', configuration: 'XO',
  diagramSpec: { renderer: 'HORIZONTAL_ROLLING_WINDOW', configuration: 'XO', split: '1/2-1/2' },
  piece: { width: '48', height: '60' }, frameColorHex: '#2468AC', showDimensions: false,
};
for (const [configuration, split] of hrLayouts) test(`PieceDiagram forwards the live ${configuration} ${split} grids in editor and report`, () => {
  for (const variant of ['editor', 'report']) {
    const html = render(PieceDiagram, { ...diagramProps, configuration, diagramSpec: { ...diagramProps.diagramSpec, configuration, split },
      variant, muntin: resolved(hrLayoutPanels(configuration)) });
    assert.equal(bars(html).length, configuration === 'XOX' ? 10 : 7);
    assert.equal(tags(html, 'svg').find(svg => svg['data-family'] === 'HORIZONTAL_ROLLING_WINDOW')['data-split'], split);
    assert.match(html, /data-diagram-renderer="HORIZONTAL_ROLLING_WINDOW"/);
    assert.match(html, /data-layer="HORIZONTAL_ROLLING_VECTOR_FRAME"/);
  }
});

test('Live null or Full View never falls back to an old saved pieceMuntin', () => {
  const piece = { ...diagramProps.piece, pieceMuntin: saved(hrPanels()) };
  for (const live of [null, { idPattern: 41, idType: 56, panels: hrPanels() }]) {
    const html = render(PieceDiagram, { ...diagramProps, piece: { ...piece, muntin: live },
      muntin: resolveFormMuntinForDiagram(live, patterns, types) });
    assert.equal(bars(html).length, 0);
  }
});

test('Changing live panel counts and profile ignores stale saved relations without mutating either', () => {
  const live = { idPattern: 73, idType: 89, panels: [panel(1, 3, 2), panel(2, 2, 2)] };
  const piece = { ...diagramProps.piece, pieceMuntin: saved(hrPanels()), muntin: live };
  const before = JSON.stringify(piece);
  const html = render(PieceDiagram, { ...diagramProps, piece, muntin: resolveFormMuntinForDiagram(live, patterns, types) });
  assert.match(html, /data-muntin-profile="ogee"/);
  assert.equal(bars(html).length, 5);
  assert.equal(JSON.stringify(piece), before);
});

const reportPiece = (configuration = 'XO', split = '1/2-1/2') => ({
  id: 123, qty: 1, width: '48', height: '60', screen: false,
  prod: { name: 'Horizontal Roller', diagramFamily: 'HORIZONTAL_SLIDER' },
  syst: { name: 'HR' }, bran: { name: 'Fixture' },
  conf: { conf: configuration, diagramSpec: { ...diagramProps.diagramSpec, configuration, split } },
  fColor: { color: 'Fixture Color', hexCode: '#2468AC' },
  diagramMetadata: { dimensionMode: 'STANDARD', hasCoating: false, hasPrivacy: false },
  pieceMuntin: saved(hrLayoutPanels(configuration)),
});
test('Fixed designs retain their pattern and profile in the report without an invented drawing', () => {
  const piece = { ...reportPiece(), pieceMuntin: {
    pattern: { name: '8L', inputMode: 'PRESET', requiresLites: false, requiresType: true },
    type: { name: '1 in Flat-Flat' }, panels: [],
  } };
  const html = render(PieceReportCard, { piece, displayMark: 'F1', showPrices: false });
  assert.match(html, /Grid: 8L · 1 in Flat-Flat/);
  assert.equal(bars(html).length, 0);
});

for (const [configuration, split] of hrLayouts) test(`Saved ${configuration} ${split} report preserves the vector drawing for PDF capture`, () => {
  const html = render(PieceReportCard, { piece: reportPiece(configuration, split), displayMark: 'A1', showPrices: false });
  assert.equal(bars(html).length, configuration === 'XOX' ? 10 : 7);
  assert.equal(tags(html, 'svg').find(svg => svg['data-family'] === 'HORIZONTAL_ROLLING_WINDOW')['data-split'], split);
  assert.match(html, /data-piece-diagram-id="123"/);
  assert.match(html, /data-layer="HORIZONTAL_ROLLING_VECTOR_FRAME"/);
  assert.match(html, /Colonial/);
  assert.doesNotMatch(html, /Unit Price/);
});

for (const { label, configuration, series } of standardShCatalog) {
  for (const number of series) test(`Saved Serie ${number} ${label} report uses its vector profile and persisted grids`, () => {
    const piece = { ...reportPiece(), prod: { name: 'Single Hung', diagramFamily: 'SINGLE_HUNG' },
      syst: { name: `Serie ${number}` }, bran: { name: number === 175 ? 'Eco Novo Systems' : 'Eco Windows Systems' },
      screen: true, sashHeight: '20.125',
      conf: { conf: label, diagramSpec: { renderer: 'SINGLE_HUNG_WINDOW', configuration } },
      pieceMuntin: saved([panel(1, 2, 3, 'Top', 'O'), panel(2, 4, 2, 'Bottom', 'X')]),
    };
    const html = render(PieceReportCard, { piece, displayMark: 'S1', showPrices: false });
    assertSingleHungScreen(html);
    assertSingleHungPocket(html, true);
    assert.match(html, /data-layer="SINGLE_HUNG_VECTOR_FRAME"/);
    assert.equal(tags(html, 'image').length, 0);
    assert.equal(bars(html).length, 7);
    const top = panels(html).find(group => group['data-glass-position'] === 'Top');
    const bottom = panels(html).find(group => group['data-glass-position'] === 'Bottom');
    assertPanel(top, 'Top', 2, 3);
    assertPanel(bottom, 'Bottom', 4, 2);
    assertSingleHungBeadWidths(html, Number(piece.width), Number(piece.height), [clipFor(html, top), clipFor(html, bottom)]);
    if (configuration === 'UNEQUAL_LITES') {
      assert.match(html, /data-sash-height="20\.125"/);
      assert.ok(clipFor(html, top).height > clipFor(html, bottom).height);
    }
    assert.match(html, /data-piece-diagram-id="123"/);
  });
}

test('Saved report Full View or no grid remains unobstructed for public and PDF rendering', () => {
  for (const pieceMuntin of [null, saved(hrPanels(), { pattern: patterns[0] })]) {
    const html = render(PieceReportCard, { piece: { ...reportPiece(), pieceMuntin }, displayMark: 'A1', showPrices: false });
    assert.equal(bars(html).length, 0);
    assert.match(html, /data-piece-diagram-id="123"/);
  }
});

test('Screen and movement indicators remain after the muntin layer in HR and SH', () => {
  for (const html of [hr({ screenEnabled: true }), sh({ screenEnabled: true })]) {
    assert.equal(bars(html).length, 7);
    const grid = html.indexOf('data-part="muntin-layer"');
    const indicator = html.indexOf('data-indicator-panel=', grid);
    assert.ok(grid >= 0 && indicator > grid);
    assert.match(html.slice(grid), /data-screen(?:-part|-layer-order|-style|=)/);
  }
});

// Regression: Serie 155 SH/FIX uses whole-assembly Top/Center/Bottom labels.
// These fixtures exercise both supported code conventions without assuming DB IDs.
const shFixPanels = (codes, counts = [[2, 2], [2, 2], [2, 2]]) =>
  ['Top Panel', 'Center Panel', 'Bottom Panel'].map((label, index) =>
    panel(index + 1, counts[index][0], counts[index][1], label, codes[index]));
function assertShFixGrid(html, counts) {
  const groups = panels(html);
  assert.equal(groups.length, 3, 'Top, center and bottom must each receive their grid');
  const ordered = [1, 2, 3].map(index => groups.find(group => group['data-panel-index'] === String(index)));
  ordered.forEach((group, index) => {
    assert.ok(group, `Missing assembly panel ${index + 1}`);
    assert.equal(group['data-horizontal-lites'], String(counts[index][0]));
    assert.equal(group['data-vertical-lites'], String(counts[index][1]));
    assert.equal(group.bars.filter(bar => bar['data-axis'] === 'vertical').length, counts[index][0] - 1);
    assert.equal(group.bars.filter(bar => bar['data-axis'] === 'horizontal').length, counts[index][1] - 1);
  });
  const clips = ordered.map(group => clipFor(html, group));
  assert.ok(clips[0].y + clips[0].height <= clips[1].y + 1e-7, 'Top grid must precede center glass');
  assert.ok(clips[1].y + clips[1].height <= clips[2].y + 1e-7, 'Center grid must precede bottom fixed glass');
  assertClippedBars(html);
}
test('Serie 155 vectors keep the center sash and both rails between three framed lights as Window Height changes', () => {
  for (const [windowHeight, upperModuleHeight] of [[50, 50], ['52 1/8', 52.125], [undefined, 70 * 2 / 3], [70, 70 * 2 / 3]]) {
    const html = render(PieceDiagram, {
      diagramFamily: 'SINGLE_HUNG', brandName: 'Eco Windows Systems', systemName: 'Serie 155',
      configuration: 'SH/FIX Equal Lites', piece: { width: 38, height: 70, windowHeight },
      frameColorHex: '#FFFFFF', muntin: resolved(shFixPanels(['T', 'C', 'B'])), screenEnabled: false,
    });
    assert.match(html, /data-layer="SINGLE_HUNG_VECTOR_FRAME"/);
    assert.equal(tags(html, 'image').length, 0);
    assert.doesNotMatch(html, /data-screen="ON"/);
    const groups = tags(html, 'g');
    const rects = tags(html, 'rect');
    const part = name => rects.find(rect => rect['data-part'] === name);
    const frame = part('outer-frame');
    const [top, center, bottom] = panels(html).map(group => clipFor(html, group));
    const lights = [top, center, bottom];
    assertSingleHungBeadWidths(html, 38, 70, lights);
    const daylight = lights.reduce((sum, glass) => sum + glass.height, 0);
    nearly(top.height, daylight * upperModuleHeight / 70 / 2);
    nearly(center.height, top.height);
    nearly(bottom.height, daylight * (1 - upperModuleHeight / 70));
    const gaskets = rects.filter(rect => rect['data-part'] === 'rubber-gasket');
    assert.equal(gaskets.length, 3);
    for (const [index, glass] of lights.entries()) {
      assert.ok(glass.height > 0 && glass.width > 0);
      const gasket = gaskets.find(rect => Math.abs(Number(rect.y) + Number(rect['stroke-width']) / 2 - glass.y) < 1e-7);
      assert.ok(gasket, 'Each light must meet its own rubber gasket');
      nearly(Number(gasket.width) - Number(gasket['stroke-width']), glass.width);
      nearly(Number(gasket.height) - Number(gasket['stroke-width']), glass.height);
      const label = ['O', 'X', 'O_FIXED_LOWER'][index];
      const indicator = groups.find(group => group['data-indicator-panel'] === label);
      assert.deepEqual(clipFor(html, indicator), glass);
      if (label === 'X') assert.equal(indicator['data-arrow-direction'], 'up');
    }
    const fixedBottom = bottom.y + bottom.height;
    assert.ok(Number(frame.y) < top.y && fixedBottom < Number(frame.y) + Number(frame.height));
    assert.ok(Number(frame.x) < bottom.x && bottom.x + bottom.width < Number(frame.x) + Number(frame.width));
    const meeting = part('meeting-rail');
    const divider = part('fixed-panel-divider');
    for (const [rail, above, below] of [[meeting, top, center], [divider, center, bottom]]) {
      assert.ok(rail && Number(rail.height) > 0);
      assert.ok(Number(rail.y) >= above.y + above.height - 1e-7);
      assert.ok(Number(rail.y) + Number(rail.height) <= below.y + 1e-7);
    }
    const sash = part('operable-sash');
    const sashEnd = Number(sash.y) + Number(sash.height);
    assert.ok(Number(sash.y) <= center.y && sashEnd >= center.y + center.height);
    assert.ok(sashEnd <= bottom.y);
    assertSingleHungPocket(html, false);
  }
});
test('SH/FIX confines an explicitly requested screen to the center sash and its support', () => {
  const html = shOverFix({ screenEnabled: true, muntin: resolved(shFixPanels(['O', 'X', 'O'])) });
  const [, , fixed] = panels(html).map(group => clipFor(html, group));
  const rects = tags(html, 'rect');
  const divider = rects.find(rect => rect['data-part'] === 'fixed-panel-divider');
  const screen = clipFor(html, tags(html, 'g').find(group => group['data-screen-style']));
  assertSingleHungPocket(html, true);
  nearly(screen.y + screen.height, Number(divider.y));
  assert.ok(screen.y + screen.height < fixed.y);
});
for (const codes of [['T', 'C', 'B'], ['O', 'X', 'O']]) {
  test(`SH/FIX 38x70 windowHeight50 draws Top/Center/Bottom Panel 2x2 with ${codes.join('/')}`, () => {
    const html = shOverFix({
      muntin: resolved(shFixPanels(codes)),
    });
    assertShFixGrid(html, [[2, 2], [2, 2], [2, 2]]);
    assert.equal(bars(html).length, 6);
  });
}
test('SH/FIX Top/Center/Bottom keeps distinct counts in physical order despite shuffled data', () => {
  const counts = [[2, 3], [3, 2], [4, 4]];
  const selection = shFixPanels(['T', 'C', 'B'], counts);
  const html = shOverFix({
    muntin: resolved([selection[2], selection[0], selection[1]], 'ogee'),
  });
  assertShFixGrid(html, counts);
  assert.equal(bars(html).length, 12);
  assert.match(html, /data-muntin-profile="ogee"/);
});
test('SH/FIX Top Fixed and Bottom Fixed keep their qualified positions around Center Panel', () => {
  const counts = [[2, 3], [3, 2], [4, 4]];
  const selection = [panel(1, 2, 3, 'Top Fixed', 'O'), panel(2, 3, 2, 'Center Panel', 'X'), panel(3, 4, 4, 'Bottom Fixed', 'O')];
  const html = shOverFix({
    muntin: resolved(selection),
  });
  assertShFixGrid(html, counts);
});
const shFixReportPiece = (pieceMuntin) => ({
  ...reportPiece(), width: '38', height: '70', windowHeight: '50',
  prod: { name: 'Single Hung', diagramFamily: 'SINGLE_HUNG' }, syst: { name: 'Serie 155' },
  conf: { conf: 'SH/FIX Equal Lites', diagramSpec: { renderer: 'SINGLE_HUNG_WINDOW', configuration: 'SH_OVER_FIX_EQUAL_LITES' } },
  pieceMuntin,
});
function serie155PreviewAndReport(conf, diagramSpec, fColor = { color: 'White', hexCode: '#FFFFFF' }) {
  const piece = { ...shFixReportPiece(null), width: '36', bran: { name: 'Eco Windows Systems' },
    conf: { conf, diagramSpec }, fColor };
  const preview = render(PieceDiagram, {
    diagramFamily: piece.prod.diagramFamily, brandName: piece.bran.name, systemName: piece.syst.name,
    configuration: conf, diagramSpec, dimensionMode: 'STANDARD', screenEnabled: false,
    piece: { width: 36, height: 70, windowHeight: 50 }, frameColorHex: fColor.hexCode,
  });
  const report = render(PieceReportCard, { piece, displayMark: 'SH1', showPrices: false });
  assert.match(report, /data-piece-diagram-id="123"/);
  return [preview, report];
}
test('Catalog SH/FX Equal Lites resolves three vector lights and the chosen finish in preview and report', () => {
  for (const [color, hexCode] of [['White', '#FFFFFF'], ['Bronze', '#45403E']]) {
    for (const html of serie155PreviewAndReport('SH/FX Equal Lites', null, { color, hexCode })) {
      const groups = tags(html, 'g');
      const frame = groups.find(group => group['data-layer'] === 'SINGLE_HUNG_VECTOR_FRAME');
      assert.equal(frame?.fill, hexCode);
      assert.equal(tags(html, 'image').length, 0);
      assert.match(html, /data-window-height="50"/);
      const lights = groups.filter(group => group['data-indicator-panel']).map(group => ({
        code: group['data-indicator-panel'], glass: clipFor(html, group),
      })).sort((top, bottom) => top.glass.y - bottom.glass.y);
      assert.deepEqual(lights.map(light => light.code), ['O', 'X', 'O_FIXED_LOWER']);
      assert.ok(tags(html, 'rect').some(rect => rect['data-part'] === 'fixed-panel-divider'));
      assertSingleHungPocket(html, false);
    }
  }
});
test('Serie 155 leaves unrecognized catalog configurations without a drawing unless they identify the fixed lite layout explicitly', () => {
  for (const label of ['SH/OT Equal Lites', 'Custom Design', 'SH/FX Custom Equal Lites']) {
    for (const html of serie155PreviewAndReport(label, null)) {
      assert.ok(html.includes('data-diagram-state="unavailable"'), `Unexpected drawing for ${label}`);
      assert.doesNotMatch(html, /<(?:svg|image|img)\b/i);
    }
  }
  const metadata = { renderer: 'SINGLE_HUNG_WINDOW', configuration: 'SH_OVER_FIX_EQUAL_LITES' };
  for (const html of serie155PreviewAndReport('Custom Design', metadata)) {
    assert.match(html, /data-layer="SINGLE_HUNG_VECTOR_FRAME"/);
    assert.match(html, /data-indicator-panel="O_FIXED_LOWER"/);
  }
});
test('Saved Serie155 SH/FIX report renders Top/Center/Bottom grids and preserves PDF capture', () => {
  const counts = [[2, 2], [3, 2], [2, 4]];
  const piece = { ...shFixReportPiece(saved(shFixPanels(['O', 'X', 'O'], counts))), screen: true };
  const html = render(PieceReportCard, { piece, displayMark: 'SH1', showPrices: false });
  assertSingleHungScreen(html);
  assertSingleHungPocket(html, true);
  assert.match(html, /data-layer="SINGLE_HUNG_VECTOR_FRAME"/);
  assert.equal(tags(html, 'image').length, 0);
  assertShFixGrid(html, counts);
  assert.equal(bars(html).length, 9);
  assert.match(html, /data-piece-diagram-id="123"/);
});
test('SH/FIX Full View ignores leftover Top/Center/Bottom panels in preview and saved report', () => {
  const selection = shFixPanels(['T', 'C', 'B']);
  const fullView = saved(selection, { pattern: patterns[0] });
  const preview = shOverFix({
    muntin: resolveFormMuntinForDiagram({ idPattern: 41, idType: 56, panels: selection }, patterns, types),
  });
  const report = render(PieceReportCard, { piece: shFixReportPiece(fullView), displayMark: 'SH1', showPrices: false });
  for (const html of [preview, report]) {
    assert.equal(bars(html).length, 0);
    assert.match(html, /data-authentic-evolution-family="SINGLE_HUNG_WINDOW"/);
  }
});

const rendererTestContext = { test, load, render, panel, resolved, bars, panels,
  clipFor, assertClippedBars, attrs, tags, PieceDiagram, PieceReportCard, reportPiece, saved };
test('Fixed and French report diagrams use the same catalog frame and clear glass', () => {
  function glassGradient(html, paint) {
    assert.match(paint, /^url\(#.+\)$/);
    const id = paint.slice(5, -1);
    const match = [...html.matchAll(/<linearGradient\b([^>]*)>([\s\S]*?)<\/linearGradient>/g)]
      .find(entry => attrs(entry[1]).id === id);
    assert.ok(match, `Missing glass gradient ${id}`);
    const gradient = attrs(match[1]);
    return { direction: [gradient.x1, gradient.y1, gradient.x2, gradient.y2], stops: tags(match[2], 'stop') };
  }
  for (const frameColorHex of ['#FFFFFF', '#45403E']) {
    const options = { frameColorHex, glassTintHex: '#F7FBFF', variant: 'report', showDimensions: false };
    const fixed = render(PieceDiagram, { ...options, diagramFamily: 'FIXED_SHAPE', systemName: 'Serie 350',
      configuration: 'Half Eyebrow (Left)', piece: { width: 72, heightLeft: 12, heightRight: 21 } });
    const door = render(PieceDiagram, { ...options, diagramFamily: 'FRENCH_DOOR', systemName: 'Serie 600',
      configuration: 'OX', piece: { width: 70, height: 80, doorWidth: 36 }, activeOptionName: 'Left Active',
      preparationOptionName: '2 Flush-Bolts + Active Handle + Deadbolt Prep.' });
    assert.equal(tags(fixed, 'use').find(part => part['data-part'] === 'fixed-frame-face')?.stroke, frameColorHex);
    const doorRects = tags(door, 'rect');
    for (const part of ['single-frame', 'single-leaf', 'sidelite-profile']) {
      assert.equal(doorRects.find(rect => rect['data-part'] === part)?.fill, frameColorHex, part);
    }
    const fixedGlass = tags(fixed, 'rect').find(rect => rect.fill?.endsWith('-glass)'));
    const expectedGlass = glassGradient(fixed, fixedGlass.fill);
    for (const part of ['single-glass', 'sidelite-glass']) {
      assert.deepEqual(glassGradient(door, doorRects.find(rect => rect['data-part'] === part).fill), expectedGlass);
    }
  }
});

require('./muntin-french-door-cases.cjs')(rendererTestContext);
require('./french-door-design-cases.cjs')(rendererTestContext);
require('./french-door-panel-count-cases.cjs')(rendererTestContext);
require('./muntin-fixed-casement-cases.cjs')(rendererTestContext);
require('./picture-window-dimension-cases.cjs')(rendererTestContext);
require('./fixed-window-shape-cases.cjs')(rendererTestContext);
require('./muntin-sliding-window-wall-cases.cjs')(rendererTestContext);
require('./vertical-dimension-cases.cjs')(rendererTestContext);

async function runTests() {
  let failures = 0;
  for (const { name, run } of tests) {
    try { await run(); console.log(`PASS ${name}`); }
    catch (error) { failures++; console.error(`FAIL ${name}\n${error.stack}`); }
  }
  console.log(`${tests.length - failures}/${tests.length} muntin diagram tests passed`);
  if (failures) process.exitCode = 1;
}
runTests();
