const assert = require('node:assert/strict');

module.exports = function register({ test, load, render, tags, PieceDiagram, PieceReportCard, reportPiece }) {
  const { FIXED_WINDOW_SHAPE_KEYS, getFixedWindowShapeSpec } =
    load('components/piece-diagram/renderers/fixed/fixed-window-shape-diagram.tsx');
  const renderFixed = (series, configuration, piece, extra) => render(PieceDiagram, {
    diagramFamily: 'FIXED_SHAPE', brandName: 'Eco', systemName: `Serie ${series}`,
    configuration, piece, showDimensions: false, ...extra,
  });
  const outline = html => {
    const path = tags(html, 'path').find(element => element['data-part'] === 'fixed-outline');
    assert.ok(path?.d, 'The frame uses the measured outer contour');
    assert.doesNotMatch(path.d, /NaN|Infinity/);
    return path.d;
  };
  const frameFacePx = html => {
    const edge = [...tags(html, 'path'), ...tags(html, 'use')].find(element =>
      element['data-part'] === 'fixed-glass-mask-edge');
    const opening = tags(html, 'g').find(group => group['data-panel-count']);
    const longSide = Math.max(Number(opening['data-width']), Number(opening['data-height']));
    const px = Number(edge?.['stroke-width']) / 2 * 180 / longSide;
    assert.ok(px > 0, 'The glass mask must leave a visible frame at the nominal capture size');
    return px;
  };
  const nearly = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-6, `${value} != ${expected}`);
  const targetFacePx = { 70: 10, 300: 14, 350: 14, 375: 11, 620: 16 };

  test('Every Fixed uses its series screen-width profile in all 20 shapes and at different order sizes', () => {
    assert.equal(new Set(FIXED_WINDOW_SHAPE_KEYS).size, 20);
    for (const series of ['300', '350', '375']) {
      for (const shape of FIXED_WINDOW_SHAPE_KEYS) {
        const sample = getFixedWindowShapeSpec(shape).sampleDimensionsInches;
        const props = { diagramSpec: { renderer: 'FIXED_WINDOW_SHAPE', shape } };
        const sizes = [1, 1.25].map(factor => ({
          width: sample.width * factor, height: sample.height * factor,
          ...(sample.secondaryHeight === undefined ? {} : { legHeight: sample.secondaryHeight * factor }),
        }));
        const [original, resized] = sizes.map(piece => renderFixed(series, shape, piece, props));
        for (const html of [original, resized]) {
          assert.doesNotMatch(html, /<image\b|\.png/i, `${series} ${shape} must remain fully vector`);
          nearly(frameFacePx(html), targetFacePx[series]);
        }
        assert.notEqual(outline(original), outline(resized), `${shape} geometry must follow the order dimensions`);
      }
    }
  });

  test('Frame and glazing share the selected finish with a fine joint and a visible rubber lip', async () => {
    const sharp = require('sharp');
    const pixelsPerCssPixel = 4; // Resolve the two subpixel outlines separately.
    const cases = [
      ['Half Eyebrow (Left)', { width: 72, heightLeft: 12, heightRight: 21 }, { variant: 'report' }],
      ['Pentagon (Symmetric)', { width: 40, height: 50, legHeight: 40 }, {}],
      ['Tombstone', { width: 80, height: 100 }, { variant: 'report' }],
      ['O', { width: 120, height: 60, panelCount: 3 }, { dimensionMode: 'WINDOW_WALL' }],
    ];
    for (const series of ['300', '350', '375']) {
      for (const frameColorHex of ['#3A2F29', '#FFFFFF', '#2468AC', '#000000']) {
        const finish = [1, 3, 5].map(start => parseInt(frameColorHex.slice(start, start + 2), 16));
        for (const [configuration, piece, extra] of cases) {
          const html = renderFixed(series, configuration, piece, { ...extra, frameColorHex });
          const { width, panelCount = 1 } = piece;
          const height = piece.height ?? Math.max(piece.heightLeft, piece.heightRight);
          const scale = 180 / Math.max(width, height) * pixelsPerCssPixel;
          const svg = html.match(/<svg\b[\s\S]*<\/svg>/)[0].replace(/viewBox="[^"]+"/,
            `viewBox="0 0 ${width} ${height}" width="${width * scale}" height="${height * scale}"`);
          const { data, info } = await sharp(Buffer.from(svg)).flatten({ background: '#fff' })
            .removeAlpha().raw().toBuffer({ resolveWithObject: true });
          for (let panel = 0; panel < panelCount; panel++) {
            const context = `${series} ${configuration} ${frameColorHex}, panel ${panel + 1}`;
            const jamb = targetFacePx[series] * pixelsPerCssPixel;
            const start = Math.floor(info.height * 0.70) * info.width + panel * info.width / panelCount;
            const pixels = Array.from({ length: jamb + 2 }, (_, x) =>
              data.subarray((start + x) * info.channels, (start + x) * info.channels + 3));
            const isFinish = rgb => rgb.every((channel, i) => Math.abs(channel - finish[i]) <= 2);
            const face = pixels.findIndex(isFinish);
            const joint = pixels.findIndex((rgb, x) => x > face && !isFinish(rgb));
            const bead = pixels.findIndex((rgb, x) => x > joint && isFinish(rgb));
            assert.ok(face >= 0 && face <= pixelsPerCssPixel && joint - face >= 2 * pixelsPerCssPixel, `${context}: main frame uses selected finish`);
            assert.ok(bead > joint && bead - joint <= pixelsPerCssPixel, `${context}: a fine joint separates two areas of the same finish`);
            const rubberRgb = frameColorHex === '#FFFFFF' && extra.dimensionMode !== 'WINDOW_WALL'
              ? [133, 143, 144] : [23, 25, 26];
            const rubber = pixels.slice(bead + 1, jamb).filter(rgb =>
              !isFinish(rgb) && rgb.every((channel, i) => Math.abs(channel - rubberRgb[i]) <= 22));
            assert.ok(rubber.length >= 1 && rubber.length <= pixelsPerCssPixel, `${context}: rubber stays visible within one CSS pixel`);
            assert.ok(pixels[jamb + 1].every(channel => channel > 160), `${context}: glass begins at the series sightline`);
          }
        }
      }
    }
  });

  test('The 70 has a uniform profile and the 620 has visibly deeper rails that leave room for the glass', () => {
    for (const [series, configuration, width, height, railPx] of [
      ['70', 'O', 48, 76, 10],
      ['70', 'Half Circle', 48, 24, 10],
      ['620', 'O', 48, 76, 20],
    ]) {
      const html = renderFixed(series, configuration, { width, height });
      nearly(frameFacePx(html), targetFacePx[series]);
      if (configuration === 'Half Circle') {
        assert.match(outline(html), /A /);
      } else {
        const glass = tags(html, 'rect').find(rect => rect['data-part'] === 'picture-window-glass');
        const unitsPerPixel = Math.max(width, height) / 180;
        const jamb = targetFacePx[series] * unitsPerPixel, rail = railPx * unitsPerPixel;
        nearly(Number(glass.x), jamb); nearly(Number(glass.y), rail);
        nearly(Number(glass.width), width - 2 * jamb); nearly(Number(glass.height), height - 2 * rail);
      }
    }
  });

  test('620 window walls preserve two open lites and validate each panel against the physical frame', () => {
    const wall = (width, height) => renderFixed('620', 'O', { width, height, panelCount: 2 },
      { dimensionMode: 'WINDOW_WALL' });
    for (const height of [35, 50]) {
      const panes = tags(wall(84, height), 'rect').filter(rect => rect['data-part'] === 'picture-window-glass');
      assert.equal(panes.length, 2);
      for (const pane of panes) assert.ok(Number(pane.width) > 0 && Number(pane.height) > 0);
    }
    // Physical limits still use the 2.25-inch jamb and 5.5-inch rail.
    assert.match(wall(9, 50), /data-diagram-state="unavailable"/);
    assert.match(wall(84, 11), /data-diagram-state="unavailable"/);
  });

  test('The manufacturer pentagon has a centered peak and two equal legs whose height follows H2', () => {
    // Coordinates are in physical inches from the upper-left corner of the frame envelope.
    for (const h2 of [40, 35.125]) {
      const props = { width: '40', height: '50', legHeight: h2 };
      for (const variant of ['editor', 'report']) {
        const html = renderFixed('300', 'Pentagon (Symmetric)', props, { variant, showDimensions: true });
        const path = outline(html);
        assert.match(html, /data-shape="PENTAGON_SYMMETRIC"/);
        const numeric = path.match(/-?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi).map(Number);
        const vertices = Array.from({ length: numeric.length / 2 }, (_, i) => numeric.slice(2 * i, 2 * i + 2).join(','));
        assert.deepEqual(new Set(vertices), new Set(['0,50', '40,50', '20,0', `0,${50 - h2}`, `40,${50 - h2}`]));
        nearly(frameFacePx(html), targetFacePx['300']);
        const secondary = html.match(/<g\b[^>]*data-axis="H2"[^>]*>([\s\S]*?)<\/g>/);
        const [leg] = tags(secondary?.[1] ?? '', 'line');
        assert.ok(leg && Number(leg.x1) < 0, 'H2 is measured beside the left leg');
        assert.deepEqual([Number(leg.y1), Number(leg.y2)], [50 - h2, 50]);
      }
    }
    for (const legHeight of [undefined, 0, 50, 51]) {
      assert.match(renderFixed('300', 'Pentagon (Symmetric)', { width: 40, height: 50, legHeight }),
        /data-diagram-state="unavailable"/);
    }
  });

  test('Changing the shorter side reshapes the symmetric eyebrow and each handed trapezoid in the editor', () => {
    for (const shape of ['EYEBROW', 'TRAPEZOID_LEFT', 'TRAPEZOID_RIGHT']) {
      const props = { diagramSpec: { renderer: 'FIXED_WINDOW_SHAPE', shape } };
      const tallSide = shape.endsWith('_RIGHT') ? 'heightRight' : 'heightLeft';
      const shortSide = tallSide === 'heightRight' ? 'heightLeft' : 'heightRight';
      const piece = { width: 42, [tallSide]: 52, [shortSide]: 40 };
      const original = renderFixed('350', shape, piece, props);
      const changed = renderFixed('350', shape, { ...piece, [shortSide]: 31.5 }, props);
      assert.notEqual(outline(original), outline(changed), `${shape} must redraw the short side even at the same width and total height`);
      nearly(frameFacePx(original), frameFacePx(changed));
    }
  });

  test('Each half eyebrow has its shorter side on the named exterior jamb in editor and report', () => {
    for (const side of ['Left', 'Right']) {
      const configuration = `Half Eyebrow (${side})`;
      for (const shortHeight of [12, 24.875]) {
        const heightLeft = side === 'Left' ? shortHeight : 25;
        const heightRight = side === 'Right' ? shortHeight : 25;
        for (const variant of ['editor', 'report']) {
          const html = renderFixed('300', configuration, { width: 70, heightLeft, heightRight },
            { variant, showDimensions: true });
          const arc = outline(html).match(/^M 0 25 L 0 ([\d.]+) A .+? 0 0 1 70 ([\d.]+) L 70 25 Z$/);
          assert.ok(arc, 'The head is an arc across the ordered opening');
          assert.deepEqual(arc.slice(1).map(Number), [25 - heightLeft, 25 - heightRight]);
          const groups = tags(html, 'g');
          assert.equal(groups.find(g => g['data-axis'] === 'H1')['data-side'], side.toUpperCase());
          assert.equal(groups.find(g => g['data-axis'] === 'H2')['data-side'], side === 'Left' ? 'RIGHT' : 'LEFT');
          assert.match(html, /H2\. 25/);
          assert.match(html, shortHeight === 12 ? /H1\. 12/ : /H1\. 24 7\/8/);
        }
      }
    }
  });

  test('Equal and reversed half-eyebrow heights show a correction in the editor and saved report', () => {
    for (const side of ['Left', 'Right']) {
      const configuration = `Half Eyebrow (${side})`;
      for (const namedHeight of [25, 25.125]) {
        const piece = Object.freeze({ ...reportPiece(), width: 70,
          heightLeft: side === 'Left' ? namedHeight : 25, heightRight: side === 'Right' ? namedHeight : 25,
          prod: { name: 'Fixed Window', diagramFamily: 'FIXED_SHAPE' },
          bran: { name: 'Eco' }, syst: { name: 'Serie 300' }, conf: { conf: configuration },
        });
        for (const locale of ['en', 'es']) {
          for (const html of [renderFixed('300', configuration, piece, { locale }),
            render(PieceReportCard, { piece, displayMark: 'F1', showPrices: false, locale })]) {
            assert.match(html, /data-diagram-state="unavailable"/);
            assert.doesNotMatch(html, /data-part="fixed-outline"/);
            assert.match(html, locale === 'es' ? /izquierd/i : /left/i);
            assert.match(html, locale === 'es' ? /derech/i : /right/i);
          }
        }
      }
    }
  });

  test('Eyebrow draws a zero-rise rectangle and leaves older values taller than the crown unillustrated', () => {
    const size = { width: '42', height: '52' };
    for (const variant of ['editor', 'report']) {
      const rectangle = renderFixed('350', 'O', size, { variant });
      const flat = renderFixed('350', 'Eyebrow', { ...size, legHeight: '52' }, { variant });
      assert.match(flat, /data-shape="EYEBROW"/);
      assert.equal(outline(flat), outline(rectangle));
      const legacy = Object.freeze({ ...size, legHeight: '52.125' });
      const unavailable = renderFixed('350', 'Eyebrow', legacy, { variant });
      assert.match(unavailable, /data-diagram-state="unavailable"/);
      assert.doesNotMatch(unavailable, /data-part="fixed-outline"/);
    }
  });

  test('Older pentagon estimates without a diagram spec use the saved series and H2 in the PDF preview', () => {
    const piece = { ...reportPiece(), width: '40', height: '50', legHeight: '40',
      prod: { name: 'Fixed Window', diagramFamily: 'FIXED_SHAPE' },
      bran: { name: 'Eco' }, syst: { name: 'Serie 375' }, conf: { conf: 'Pentagon (Symmetric)' },
    };
    const report = render(PieceReportCard, { piece, displayMark: 'F1', showPrices: false });
    const editor = renderFixed('375', piece.conf.conf, piece);
    assert.match(report, /data-piece-diagram-id="123"/);
    assert.equal(outline(report), outline(editor));
    nearly(frameFacePx(report), targetFacePx['375']);
  });
};
