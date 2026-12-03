// YAML の日本語化 (J-2b): エラー表示を利用者が書いた名前にする・入力欄の下の注意書き (打ち間違い・全角)。
// エラー: 同じ誤りの YAML を英語版と日本語版で通し、日本語版のメッセージは、項目名の部分だけが違う (それ以外は 1 文字も同じ) こと。
const { launch } = require('./browser');
const path = require('path');

const H = 'mode: 3d\ndomain: mechanical\nproject: {title: t, drawing_no: E-1, material: SS400, designer: a, drafter: b, date: 2026-11-25, rev: A}\n';
const BOX = '  - box: {name: p, size: [40, 40, 10]}\n';
const FH = H + 'features:\n  - sketch: {id: b, plane: XY, rect: [40, 40]}\n  - extrude: {id: body, sketch: b, depth: 10}\n';
const CASES = {
  'hole-no-diameter': H + 'parts:\n' + BOX + '  - hole: {target: p, at: [10, 10]}\n',
  'hole-bad-at': H + 'parts:\n' + BOX + '  - hole: {target: p, diameter: 4, at: [10]}\n',
  'hole-no-target': H + 'parts:\n' + BOX + '  - hole: {diameter: 4, at: [10, 10]}\n',
  'box-bad-size': H + 'parts:\n  - box: {name: p, size: [40, 40]}\n',
  'cyl-no-height': H + 'parts:\n  - cylinder: {name: c, diameter: 10, at: [5, 5, 0]}\n',
  'slot-short': H + 'parts:\n' + BOX + '  - slot: {target: p, width: 8, length: 6, at: [20, 20]}\n',
  'extrude-no-depth': H + 'features:\n  - sketch: {id: b, plane: XY, rect: [40, 40]}\n  - extrude: {id: body, sketch: b}\n',
  'sketch-two-shapes': H + 'features:\n  - sketch: {id: b, plane: XY, rect: [40, 40], circle: 10}\n  - extrude: {id: body, sketch: b, depth: 10}\n',
  'hole-no-on': FH + '  - hole: {at: [10, 10], diameter: 4}\n',
  'hole-pattern-count': FH + '  - hole: {on: top, at: [10, 10], diameter: 4, pattern: {linear: {count: 1, pitch: [5, 0]}}}\n',
  'fillet-no-edges': FH + '  - fillet: {radius: 2}\n',
  'dim-no-to': FH + 'dim:\n  - {from: body.left}\n',
  'arch-wall-bad': 'domain: architecture\nmode: 2d\nwalls:\n  - {from: [0, 0]}\n',
  'arch-door-range': 'domain: architecture\nmode: 2d\nwalls:\n  - {from: [0, 0], to: [1000, 0]}\ndoors:\n  - {wall: 1, position: 500, width: 900}\n',
  'arch-window-sill': 'domain: architecture\nmode: 2d\nheight: 2400\nwalls:\n  - {from: [0, 0], to: [5000, 0]}\nwindows:\n  - {wall: 1, position: 100, width: 900, sill: 1500, height: 1500}\n',
  'elec-no-id': 'domain: electrical\nmode: 2d\nparts:\n  - {type: resistor, value: 1k}\n',
  'elec-bad-route': 'domain: electrical\nmode: 2d\nparts:\n  - {id: R1, type: resistor}\n  - {id: R2, type: resistor}\nwires:\n  - {from: R1.2, to: R2.1, route: sideways}\n',
};

(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });

  /* ---- 1. エラーの対応 ---- */
  const r = await p.evaluate((CASES) => {
    const A = window.__cad, T = A.NAME_TABLES;
    const toJa = (n, v, top) => {
      if (!n) return v;
      if (n.t === 'list') return Array.isArray(v) ? v.map((x) => toJa(n.item, x, false)) : v;
      if (n.t === 'map') { if (!v || typeof v !== 'object') return v; const o = {}; Object.keys(v).forEach((k) => { o[k] = toJa(n.val, v[k], false); }); return o; }
      if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
      const m = new Map(T[n.names].concat(top ? T.common : []).map((x) => [x[0], x[1]])), o = {};
      Object.keys(v).forEach((k) => { o[m.has(k) ? m.get(k) : k] = toJa(n.t === 'kinds' ? n.kinds[k] : (n.kids || {})[k], v[k], false); });
      return o;
    };
    const err = (spec) => { try { const sc = A.buildScene(spec); A.buildWorkflow(spec, sc); return ''; } catch (e) { return e.message; } };
    const allJa = new Set(), allEn = new Set();
    Object.keys(T).forEach((t) => T[t].forEach((x) => { allJa.add(x[1]); allEn.add(x[0]); }));
    const jaRe = new RegExp([...allJa].sort((a, b) => b.length - a.length).join('|'), 'g');
    const chain = /(?<![\w.])[A-Za-z_][A-Za-z_0-9]*(?:\.[A-Za-z_][A-Za-z_0-9]*)*(?![\w])/g;
    const strip = (s, en) => (en ? s.replace(chain, (t) => (t.split('.').every((x) => allEn.has(x)) ? '' : t)) : s).replace(jaRe, '').replace(/[.\s]/g, '');
    const res = [];
    Object.entries(CASES).forEach(([name, text]) => {
      const o = A.jsyaml.load(text), root = A.NAME_GRAPH[String(o.domain)];
      const E = err(A.normalizeSpec(o));
      const ja = A.loadSpec(A.jsyaml.dump(toJa(root, o, true), { lineWidth: -1 }));
      const raw = err(ja), T2 = A.translateNames(raw, ja);
      res.push({ name, E, raw, T: T2, same: strip(E, true) === strip(T2, false), changed: T2 !== E, rawEnglish: raw === E });
    });
    return res;
  }, CASES);
  r.forEach((x) => check(`${x.name}: 英語版にはエラーが出る`, x.E !== '', x.E.slice(0, 70)));
  r.forEach((x) => check(`${x.name}: 日本語版のメッセージは、項目名の部分だけが違う`, x.same, `\n   英: ${x.E}\n   日: ${x.T}`));
  const withKey = r.filter((x) => x.changed).length;
  check('項目名を含むエラーの大半 (14 件以上) は、日本語の項目名で表示される', withKey >= 14, `${withKey}/${r.length}`);
  check('置き換え前 (内部のメッセージ) は英語のまま (置き換えは表示のときだけ)', r.every((x) => x.rawEnglish || x.raw !== x.T));

  /* ---- 2. 混在: 場所ごとに書いた名前で出す。 場所のないメッセージは、両方の名前 ---- */
  const mix = await p.evaluate(() => {
    const A = window.__cad;
    const sp = A.loadSpec('domain: mechanical\nparts:\n  - box: {name: p, size: [40, 40, 10]}\n  - 穴: {対象: p, 直径: 4, at: [5, 5]}\n  - hole: {target: p, diameter: 4, at: [9, 9]}\n');
    return { a: A.translateNames('parts の 2 番目 (hole): diameter が必要です', sp), b: A.translateNames('parts の 3 番目 (hole): diameter が必要です', sp), c: A.translateNames('diameter が必要です', sp), e: A.translateNames('parts の 3 番目 (hole): diameter が必要です', A.loadSpec('domain: mechanical\nparts:\n  - box: {name: p, size: [1, 1, 1]}\n')) };
  });
  check('混在: 日本語で書いた項目は 直径・穴、英語で書いた項目は diameter・hole', /穴/.test(mix.a) && /直径/.test(mix.a) && !/diameter/.test(mix.a) && /hole/.test(mix.b) && /diameter/.test(mix.b) && !/直径/.test(mix.b), `${mix.a} / ${mix.b}`);
  check('場所のないメッセージは、書かれた両方の名前を出す: diameter(直径)', /diameter\(直径\)/.test(mix.c), mix.c);
  check('英語だけの書類は、メッセージを変えない', mix.e === 'parts の 3 番目 (hole): diameter が必要です', mix.e);

  /* ---- 3. 注意書き ---- */
  const notes = await p.evaluate(() => {
    const A = window.__cad, n = (t) => { let o = {}; try { o = A.jsyaml.load(t); } catch (e) { /* 書式エラーのときは、行の注意書きだけ */ } return A.inputNotices(t, o); };
    const base = 'domain: mechanical\nparts:\n  - box: {name: p, size: [40, 40, 10]}\n';
    return {
      typo: n(base + '  - 穴: {対象: p, 直経: 4, 位置: [5, 5]}\n'),
      typoEn: n(base + '  - hole: {target: p, diamter: 4, at: [5, 5]}\n'),
      unknown: n(base + '  - hole: {target: p, zzzzzzzz: 4, at: [5, 5]}\n'),
      colon: n('domain： mechanical\n'),
      colon2: n('domain: mechanical\nproject：\n  title: t\n'),
      indent: n('domain: mechanical\nproject:\n　　title: t\n'.replace('　　', '  ')) .concat(A.inputNotices('project:\n　title: t\n', {})),
      digit: n(base + '  - hole: {target: p, diameter: 4, at: [5, 5]}\ndimensions: １０\n'),
      comment: n('domain: mechanical # 分野：機械\nparts:\n  - box: {name: p, size: [40, 40, 10]}   # 直径：10\n'),
      none: n(base),
    };
  });
  check('打ち間違い (直経) に、もしかして: 直径 が出る', notes.typo.some((s) => /直経/.test(s) && /もしかして: 直径/.test(s)), notes.typo.join(' / '));
  check('英語の打ち間違い (diamter) に、もしかして: diameter が出る', notes.typoEn.some((s) => /diamter/.test(s) && /もしかして: diameter/.test(s)), notes.typoEn.join(' / '));
  check('似ていない知らない項目名は、候補なしで知らせる', notes.unknown.some((s) => /zzzzzzzz/.test(s) && !/もしかして/.test(s)), notes.unknown.join(' / '));
  check('全角のコロン (行頭の項目名の直後) を知らせる', notes.colon.some((s) => /全角のコロン/.test(s)) && notes.colon2.some((s) => /全角のコロン/.test(s)), notes.colon.join('/'));
  check('行頭の全角スペースを知らせる', notes.indent.some((s) => /全角スペース/.test(s)), notes.indent.join('/'));
  check('全角数字の値を知らせる', notes.digit.some((s) => /全角の数字/.test(s)), notes.digit.join('/'));
  check('コメントの中の全角コロン・正しい書類は、何も知らせない', notes.comment.length === 0 && notes.none.length === 0, notes.comment.join('/') + notes.none.join('/'));
  const fp = await p.evaluate(() => { const A = window.__cad; return Object.values(A.samples).concat(['mechanical', 'architecture', 'electrical'].length ? [] : []).filter((t) => A.inputNotices(t, A.jsyaml.load(t)).length).length; });
  check('サンプルには、注意書きが出ない', fp === 0, String(fp));

  /* ---- 4. 画面: エラーは日本語の項目名、注意書きは入力欄の下 ---- */
  await p.fill('#editor', 'mode: 3d\n分野: mechanical\n部品:\n  - 直方体: {名前: p, 大きさ: [40, 40, 10]}\n  - 穴: {対象: p, 位置: [10, 10]}\n');
  await p.waitForTimeout(1500);
  const ue = (await p.textContent('#error')) || '';
  check('画面のエラーが、日本語の項目名で出る (穴・直径)', /穴/.test(ue) && /直径/.test(ue) && !/diameter|hole/.test(ue), ue.slice(0, 120));
  await p.fill('#editor', 'mode: 3d\n分野: mechanical\n部品:\n  - 直方体: {名前: p, 大きさ: [40, 40, 10]}\n  - 穴: {対象: p, 直経: 4, 位置: [10, 10]}\n');
  await p.waitForTimeout(1500);
  const nt = (await p.textContent('#ed-notes')) || '', vis = await p.isVisible('#ed-notes');
  check('入力欄の下に、もしかして: 直径 が出る', vis && /もしかして: 直径/.test(nt), nt.slice(0, 120));
  await p.fill('#editor', 'mode: 3d\n分野: mechanical\n部品:\n  - 直方体: {名前: p, 大きさ: [40, 40, 10]}\n  - 穴: {対象: p, 直径: 4, 位置: [10, 10]}\n');
  await p.waitForTimeout(1500);
  check('正しい書類では、注意書きが消える', !(await p.isVisible('#ed-notes')));

  console.log('ERRORS', errs);
  await b.close();
  process.exit(errs.length ? 1 : 0);
})();
