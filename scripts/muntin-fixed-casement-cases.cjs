const assert = require('node:assert/strict');

module.exports = function register(ctx) {
  const {
    test, load, render, panel, resolved, bars, panels, clipFor,
    assertClippedBars, attrs, tags, PieceDiagram, PieceReportCard, reportPiece, saved,
  } = ctx;
  const {
    FixedWindowShapeDiagram, FIXED_WINDOW_SHAPE_KEYS, getFixedWindowShapeSpec,
  } = load('components/piece-diagram/renderers/fixed/fixed-window-shape-diagram.tsx');
  const {
    CasementWindowDiagram, CasementFixedWindowDiagram,
  } = load('components/piece-diagram/renderers/casement/casement-window-diagram.tsx');
  const { HorizontalRollingWindowDiagram } = load('components/piece-diagram/renderers/horizontal-rolling/horizontal-rolling-window-diagram.tsx');
  const { matchMuntinPanels } = load('components/piece-diagram/renderers/muntin-layer.tsx');
  const { resolveMuntinForDiagram } = load('components/piece-diagram/muntin-data.ts');
  const base = {
    frameColorHex: '#443F3B', glassTintHex: '#808080', hasCoating: true,
    hasPrivacy: true, showDimensions: false, idNamespace: 'fixed-casement-fixture',
  };
  const selection = code => [panel(1, 3, 3, 'Center', code)];
  const fullView = code => saved(selection(code), {
    pattern: { name: 'Full View', requiresLites: false },
  });
  const nearly = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
  const geometry = html => bars(html).map(bar => [bar.x, bar.y, bar.width, bar.height]);
  const rect = item => Object.fromEntries(['x', 'y', 'width', 'height'].map(key => [key, Number(item[key])]));
  const fixedProps = shape => ({ ...base, shape, ...getFixedWindowShapeSpec(shape).sampleDimensionsInches });
  const casementComponent = configuration => configuration === 'O' ? CasementFixedWindowDiagram : CasementWindowDiagram;
  const casementProps = configuration => ({ ...base, configuration, width: 36, height: 60, screenEnabled: false });
  const casementConfigurations = ['O', 'XL', 'XR', 'XP'];

  function assertGrid(html) {
    assert.equal(panels(html).length, 1, 'Exactly one physical glass light must receive the grid');
    assert.equal(bars(html).length, 4, 'Colonial 3 by 3 requires two vertical and two horizontal bars');
    assert.equal(bars(html).filter(bar => bar['data-axis'] === 'vertical').length, 2);
    assertClippedBars(html);
    assert.match(html, /data-muntin-profile="flat"/);
    assert.ok(tags(html, 'stop').some(stop => stop['stop-color'].toUpperCase() === base.frameColorHex));
  }

  function fixedPieceData(shape) {
    const { width, height, secondaryHeight } = getFixedWindowShapeSpec(shape).sampleDimensionsInches;
    return { width, height, ...(secondaryHeight === undefined ? {} : { legHeight: secondaryHeight }) };
  }

  test('A right triangle spaces its Colonial grid across the real glass after offsetting the hypotenuse', () => {
    const html = render(PieceDiagram, {
      diagramFamily: 'FIXED_SHAPE', brandName: 'Eco', systemName: 'Serie 300', configuration: 'Triangle 90 Left',
      piece: { width: 30, height: 40 }, muntin: resolved([panel(1, 2, 2, 'Center', 'O')]),
    });
    const face = 14 * 40 / 180; // 14 screen pixels on a 180 px preview of the 40-inch-long side.
    // The 30-40-50 hypotenuse meets the inset jamb at y=3d and the inset sill at x=30-2d.
    const left = face, right = 30 - 2 * face, top = 3 * face, bottom = 40 - face;
    const glass = clipFor(html, panels(html)[0]);
    nearly(glass.x, left);
    nearly(glass.y, top);
    nearly(glass.width, right - left);
    nearly(glass.height, bottom - top);
    const grid = bars(html);
    assert.equal(grid.length, 2);
    const vertical = grid.find(bar => bar['data-axis'] === 'vertical');
    const horizontal = grid.find(bar => bar['data-axis'] === 'horizontal');
    nearly(Number(vertical.x) + Number(vertical.width) / 2, (left + right) / 2);
    nearly(Number(horizontal.y) + Number(horizontal.height) / 2, (top + bottom) / 2);
  });

  // The rectangular picture window follows its real dimensions and has its
  // own geometry regressions in picture-window-dimension-cases.cjs.
  for (const shape of FIXED_WINDOW_SHAPE_KEYS.filter(shape => shape !== 'PICTURE_WINDOW')) {
    test(`Fixed ${shape} clips Colonial to its exact glass mask, preserves O and leaves Full View unchanged`, () => {
      const props = fixedProps(shape);
      const baseline = render(FixedWindowShapeDiagram, props);
      for (const muntin of [null, resolveMuntinForDiagram(fullView('O'))]) {
        assert.equal(render(FixedWindowShapeDiagram, { ...props, muntin }), baseline);
      }
      const html = render(FixedWindowShapeDiagram, { ...props, muntin: resolved(selection('O')) });
      assertGrid(html);
      const maskGroup = tags(html, 'g').find(group => group['data-layer'] === 'MUNTIN_GLASS_MASK');
      assert.ok(maskGroup, 'A rectangular panel clip alone cannot bound a shaped light');
      const maskId = maskGroup.mask.slice(5, -1);
      const mask = [...html.matchAll(/<mask\b([^>]*)>([\s\S]*?)<\/mask>/g)]
        .find(match => attrs(match[1]).id === maskId);
      assert.ok(mask);
      const maskEdge = [...tags(mask[2], 'path'), ...tags(mask[2], 'use')].find(edge =>
        edge['data-part'] === 'fixed-glass-mask-edge');
      assert.ok(maskEdge, 'A native SVG profile defines the exact edge of the shaped lite');
      assert.ok(Number(maskEdge['stroke-width']) > 0);
      assert.doesNotMatch(html, /<image\b|\.png/i);
      assert.ok(html.indexOf('data-layer="MUNTIN_GLASS_MASK"') < html.indexOf('data-part="muntin-layer"'));
      const gridEnd = html.indexOf('data-layer="FIXED_INDICATOR"');
      assert.ok(gridEnd > html.indexOf('data-part="muntin-layer"'), 'Original O label must remain above the bars');
      for (const bar of bars(html)) {
        nearly(Number(bar[bar['data-axis'] === 'vertical' ? 'width' : 'height']), 1);
      }
      const doubleSize = { ...props, width: props.width * 2, height: props.height * 2 };
      if (props.secondaryHeight !== undefined) doubleSize.secondaryHeight = props.secondaryHeight * 2;
      const large = render(FixedWindowShapeDiagram, { ...doubleSize, muntin: resolved(selection('O')) });
      for (const bar of bars(large)) {
        nearly(Number(bar[bar['data-axis'] === 'vertical' ? 'width' : 'height']), 1);
      }
      const largeMaskEdge = [...tags(large, 'path'), ...tags(large, 'use')]
        .find(edge => edge['data-part'] === 'fixed-glass-mask-edge');
      nearly(Number(largeMaskEdge['stroke-width']), 2 * Number(maskEdge['stroke-width']));
      const glass = clipFor(html, panels(html)[0]);
      const largeGlass = clipFor(large, panels(large)[0]);
      for (const dimension of ['width', 'height']) assert.ok(largeGlass[dimension] > glass[dimension]);
    });
  }

  for (const configuration of casementConfigurations) {
    test(`Casement ${configuration} uses the selected solid finish on the frame and sash`, () => {
      for (const frameColorHex of ['#FFFFFF', '#443F3B']) {
        const html = render(casementComponent(configuration), { ...casementProps(configuration), frameColorHex });
        const frameGroup = tags(html, 'g').find(group => group['data-layer'] === 'CASEMENT_VECTOR_FRAME');
        assert.equal(frameGroup.fill, frameColorHex);
        const parts = configuration === 'O' ? ['outer-frame'] : ['outer-frame', 'operable-sash'];
        for (const part of parts) {
          const face = tags(html, 'rect').find(node => node['data-part'] === part);
          assert.equal(face.fill ?? frameGroup.fill, frameColorHex, part);
        }
      }
    });

    test(`Casement ${configuration} renders a clipped one-inch grid below indicators with unchanged Full View`, () => {
      const Component = casementComponent(configuration);
      const code = configuration === 'O' ? 'O' : 'X';
      const props = casementProps(configuration);
      const baseline = render(Component, props);
      if (configuration !== 'O') {
        const withScreen = render(Component, { ...props, screenEnabled: true });
        assert.equal(withScreen, baseline.replace('data-screen-enabled="false"', 'data-screen-enabled="true"'),
          'The interior screen only changes selection metadata in the exterior view');
      }
      for (const muntin of [null, resolveMuntinForDiagram(fullView(code))]) {
        assert.equal(render(Component, { ...props, muntin }), baseline);
      }
      const sizes = [[36, 60], [72, 120], [60, 36]];
      if (configuration !== 'O') sizes.push([12, 60]);
      for (const [width, height] of sizes) {
        const html = render(Component, { ...props, width, height, screenEnabled: true, muntin: resolved(selection(code)) });
        assertGrid(html);
        const structural = tags(html, 'rect').find(item => item['data-part'] === 'outer-frame');
        assert.ok(structural, 'Missing casement frame');
        const scale = Number(structural.width) / width;
        nearly(scale, Number(structural.height) / height);
        for (const bar of bars(html)) nearly(Number(bar[bar['data-axis'] === 'vertical' ? 'width' : 'height']), scale);
        const glass = clipFor(html, panels(html)[0]);
        const actualGlass = rect(tags(html, 'rect').find(item => item['data-glass-effect'] === 'TINT'));
        assert.deepEqual(glass, actualGlass, 'Muntin uses the existing glass appearance geometry');
        if (configuration !== 'O') {
          assert.ok(html.indexOf('data-layer="MOVEMENT_INDICATOR"') > html.indexOf('data-part="muntin-layer"'));
          const side = { XL: 'LEFT', XR: 'RIGHT', XP: 'TOP' }[configuration];
          assert.equal(tags(html, 'svg')[0]['data-hinge-side-exterior'], side);
          const [, markup, content] = html.match(/<g\b([^>]*data-layer="MOVEMENT_INDICATOR"[^>]*)>([\s\S]*?)<\/g>/);
          const indicator = attrs(markup);
          assert.equal(indicator['data-arrow-direction'], side === 'TOP' ? 'UP' : side);
          assert.deepEqual(clipFor(html, indicator), glass);
          const points = tags(content, 'polygon')[0].points.split(' ').map(point => point.split(',').map(Number));
          const axis = side === 'TOP' ? 1 : 0;
          const tip = points[0][axis];
          assert.ok(points.slice(1).every(base => side === 'RIGHT' ? tip > base[axis] : tip < base[axis]),
            'The arrowhead points toward the exterior hinge');
          assert.ok(points.every(([x, y]) => x > glass.x && x < glass.x + glass.width &&
            y > glass.y && y < glass.y + glass.height), 'The complete arrowhead fits inside the glass clip');
        } else {
          assert.equal(tags(html, 'svg')[0]['data-state'], 'FIXED_NON_OPERABLE');
          assert.doesNotMatch(html, /data-layer="MOVEMENT_INDICATOR"|data-arrow-direction=/);
        }
        assert.match(html, /data-screen-rendered="false"/);
        assert.doesNotMatch(html, /data-layer="SCREEN"/);
      }
    });
  }

  function profileDepths(outer, inner, inch) {
    return [inner.x - outer.x, inner.y - outer.y,
      outer.x + outer.width - inner.x - inner.width,
      outer.y + outer.height - inner.y - inner.height].map(distance => distance / inch);
  }

  function readGlazing(html, width) {
    const rects = tags(html, 'rect');
    const frame = rect(rects.find(node => node['data-part'] === 'outer-frame'));
    const glass = rect(rects.find(node => node['data-glass-effect'] === 'TINT'));
    const group = html.match(/<g\b[^>]*data-part="glazing-bead"[^>]*>([\s\S]*?)<\/g>/);
    assert.ok(group, 'Glazing bead is drawn around the glass');
    const beadRects = tags(group[1], 'rect');
    const bead = rect(beadRects[0]);
    const gasket = beadRects.find(node => node['data-part'] === 'rubber-gasket');
    const inch = frame.width / width;
    return { frame, bead, glass, inch, beadDepths: profileDepths(bead, glass, inch),
      gasketDepths: profileDepths(rect(gasket), glass, inch), gasketStroke: Number(gasket['stroke-width']) / inch };
  }

  function assertHorizontalBeadJoints(html, bead, glass, lip) {
    const path = tags(html, 'path').find(node => node['data-part'] === 'bead-corner-joints');
    assert.ok(path, 'The four glazing bead corners have visible seams');
    const joints = [...path.d.matchAll(/M (\S+) (\S+) L (\S+) (\S+)/g)].map(match => {
      const [x1, y1, x2, y2] = match.slice(1).map(Number);
      nearly(y1, y2);
      return [y1, Math.min(x1, x2), Math.max(x1, x2)];
    }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const spans = [glass.y - lip, glass.y + glass.height + lip].flatMap(y => [
      [y, bead.x, glass.x - lip],
      [y, glass.x + glass.width + lip, bead.x + bead.width],
    ]);
    assert.equal(joints.length, spans.length, 'Four horizontal seams must join the side beads to the head and sill');
    spans.forEach((span, index) => span.forEach((value, axis) => nearly(joints[index][axis], value)));
  }

  for (const configuration of casementConfigurations) test(`Casement ${configuration} matches the HR glazing bead and gasket on all four sides`, () => {
    const Component = casementComponent(configuration);
    const hr = readGlazing(render(HorizontalRollingWindowDiagram, {
      ...base, configuration: 'XO', width: 48, height: 42, screenEnabled: false,
    }), 48);
    let reference;
    for (const [width, height] of [[36, 60], [24.125, 60], [60, 35.5], [28, 48]]) {
      const html = render(Component, { ...casementProps(configuration), width, height });
      assert.match(html, /data-layer="CASEMENT_VECTOR_FRAME"/);
      assert.doesNotMatch(html, /<image\b/);
      const { frame, bead, glass, inch, beadDepths, gasketDepths, gasketStroke } = readGlazing(html, width);
      nearly(frame.height / height, inch);
      beadDepths.forEach((depth, i) => {
        nearly(depth, 0.95);
        nearly(depth, hr.beadDepths[i]);
        nearly(gasketDepths[i], hr.gasketDepths[i]);
      });
      nearly(gasketStroke, hr.gasketStroke);
      assertHorizontalBeadJoints(html, bead, glass, gasketStroke * inch);
      const sash = tags(html, 'rect').find(node => node['data-part'] === 'operable-sash');
      assert.equal(Boolean(sash), configuration !== 'O', 'Only an operable casement has a sash');
      const layers = sash ? [frame, rect(sash), bead, glass] : [frame, bead, glass];
      if (configuration === 'XP') {
        const xl = render(CasementWindowDiagram, { ...casementProps('XL'), width, height });
        const xlGlazing = readGlazing(xl, width);
        const xlSash = rect(tags(xl, 'rect').find(node => node['data-part'] === 'operable-sash'));
        assert.deepEqual(layers, [xlGlazing.frame, xlSash, xlGlazing.bead, xlGlazing.glass]);
      }
      const depths = layers.slice(1).flatMap((inside, i) => profileDepths(layers[i], inside, inch));
      assert.ok(depths.every(depth => depth > 0), 'Each profile surrounds the next on all four sides');
      if (reference) depths.forEach((depth, i) => nearly(depth, reference[i]));
      else reference = depths;
    }
  });

  test('Casement XR and fixed O retain explicitly supplied catalog artwork paths', () => {
    for (const configuration of ['XR', 'O']) {
      const html = render(casementComponent(configuration), {
        ...casementProps(configuration), assetBasePath: '/fixture/custom-casements/',
      });
      const image = tags(html, 'image').find(node => node.href?.startsWith('/fixture/custom-casements/'));
      assert.ok(image, `Missing custom artwork for ${configuration}`);
      assert.ok(image.href.includes(`_${configuration}_`));
    }
  });

  test('Fixed and all casement profiles share geometry while preserving distinct Flat and Ogee shading', () => {
    const cases = FIXED_WINDOW_SHAPE_KEYS.map(shape => [FixedWindowShapeDiagram, fixedProps(shape), 'O'])
      .concat(casementConfigurations.map(configuration => [casementComponent(configuration), casementProps(configuration), configuration === 'O' ? 'O' : 'X']));
    for (const [Component, props, code] of cases) {
      const flat = render(Component, { ...props, muntin: resolved(selection(code)) });
      const ogee = render(Component, { ...props, muntin: resolved(selection(code), 'ogee') });
      assert.deepEqual(geometry(flat), geometry(ogee));
      assert.match(ogee, /data-muntin-profile="ogee"/);
      const stops = html => [...html.matchAll(/<linearGradient\b([^>]*)>([\s\S]*?)<\/linearGradient>/g)]
        .filter(match => attrs(match[1]).id?.includes('muntin')).map(match => tags(match[2], 'stop').length);
      assert.deepEqual(stops(flat), [4, 4]);
      assert.deepEqual(stops(ogee), [7, 7]);
    }
  });

  const fixtures = FIXED_WINDOW_SHAPE_KEYS.map(shape => ({
    configuration: shape, family: 'FIXED_SHAPE', renderer: 'FIXED_WINDOW_SHAPE',
    spec: { renderer: 'FIXED_WINDOW_SHAPE', shape }, piece: fixedPieceData(shape), code: 'O',
  })).concat(casementConfigurations.map(configuration => ({
    configuration, family: 'CASEMENT', renderer: 'CASEMENT_WINDOW',
    spec: { renderer: 'CASEMENT_WINDOW', configuration }, piece: { width: 36, height: 60 }, code: configuration === 'O' ? 'O' : 'X',
  })));

  test('Serie 560 and 585 XP at 40 by 60 resolve in the editor and in the saved diagram captured for PDF', () => {
    const family = 'CASEMENT';
    const cases = [
      ['Serie 560', { conf: 'XP (Projected)', diagramSpec: null }],
      ['Serie 585', { conf: 'XP (Projected)', diagramSpec: null }],
      ['Serie 560', { conf: 'XP' }],
      ['Serie 560', { conf: 'XP (Projected)', diagramSpec: { renderer: 'CASEMENT_WINDOW', configuration: 'XP' } }],
    ];
    for (const [systemName, conf] of cases) {
      const piece = { ...reportPiece(), width: '40', height: '60', screen: true, conf,
        prod: { name: 'Casement Window', diagramFamily: family }, bran: { name: 'Eco Windows Systems' },
        syst: { name: systemName }, pieceMuntin: saved(selection('X')) };
      const editor = render(PieceDiagram, { ...base, variant: 'editor', diagramFamily: family, systemName,
        brandName: piece.bran.name, configuration: conf.conf, diagramSpec: conf.diagramSpec, piece,
        screenEnabled: true, muntin: resolved(selection('X')), showDimensions: true });
      const savedReport = render(PieceReportCard, { piece, displayMark: 'XP1', showPrices: false });
      for (const html of [editor, savedReport]) {
        const drawing = tags(html, 'svg').find(node => node['data-family'] === 'CASEMENT_WINDOW');
        assert.equal(drawing?.['data-configuration'], 'XP');
        assert.equal(drawing['data-hinge-side-exterior'], 'TOP');
        assert.equal(drawing['data-screen-enabled'], 'true');
        assert.equal(drawing['data-screen-rendered'], 'false');
        assert.match(html, /data-arrow-direction="UP"/);
        assert.equal(bars(html).length, 4);
        const frame = rect(tags(html, 'rect').find(node => node['data-part'] === 'outer-frame'));
        nearly(frame.width / frame.height, 40 / 60);
      }
      assert.match(savedReport, /data-piece-diagram-id="123"/);
    }
  });

  test('PieceDiagram forwards every fixed shape and casement grid through editor and report dispatch', () => {
    for (const fixture of fixtures) for (const variant of ['editor', 'report']) {
      const props = { ...base, variant, diagramFamily: fixture.family, configuration: fixture.configuration,
        diagramSpec: fixture.spec, piece: fixture.piece, muntin: resolved(selection(fixture.code)) };
      const html = render(PieceDiagram, props);
      assert.equal(bars(html).length, 4, `${fixture.configuration} ${variant}`);
      assert.match(html, new RegExp(`data-diagram-renderer="${fixture.renderer}"`));
      if (fixture.family === 'CASEMENT') assert.match(html, /data-part="glazing-bead"/);
      const cleared = render(PieceDiagram, { ...props,
        piece: { ...fixture.piece, pieceMuntin: saved(selection(fixture.code)) }, muntin: null });
      assert.equal(bars(cleared).length, 0, 'Cleared live selection must not revive a saved grid');
    }
  });

  test('Saved fixed and casement reports retain their grids, Full View and the PDF capture element', () => {
    for (const fixture of fixtures) {
      const piece = { ...reportPiece(), ...fixture.piece,
        prod: { name: fixture.configuration, diagramFamily: fixture.family },
        conf: { conf: fixture.configuration, diagramSpec: fixture.spec },
        pieceMuntin: saved(selection(fixture.code)),
      };
      const before = JSON.stringify(piece);
      const html = render(PieceReportCard, { piece, displayMark: 'F1', showPrices: false });
      assert.equal(bars(html).length, 4, fixture.configuration);
      assert.match(html, /data-piece-diagram-id="123"/);
      if (fixture.family === 'CASEMENT') assert.match(html, /data-part="glazing-bead"/);
      assert.equal(JSON.stringify(piece), before);
      const cleared = render(PieceReportCard, { piece: { ...piece, pieceMuntin: fullView(fixture.code) }, displayMark: 'F1', showPrices: false });
      assert.equal(bars(cleared).length, 0, `${fixture.configuration} saved Full View ignores leftover panels`);
    }
  });

  test('One glass light accepts arbitrary catalog labels but rejects an explicit X/O mismatch', () => {
    for (const code of ['X', 'O']) {
      const glass = [{ panelIndex: 1, panelCode: code, panelLabel: 'Center', rect: { x: 0, y: 0, width: 30, height: 50 } }];
      for (const label of ['Left hinge', 'Right Panel', 'Top Bottom', 'Custom catalog description']) {
        assert.equal(matchMuntinPanels(resolved([panel(7, 3, 3, label, code)]), glass).length, 1);
        assert.equal(matchMuntinPanels(resolved([panel(7, 3, 3, label, code === 'X' ? 'O' : 'X')]), glass).length, 0);
      }
    }
  });
};
