// features (5-4): revolve (回転) と pattern (並べ方: linear / circular)。 理論値 (体積・外形・穴の位置)、エラー表示、図面・STEP までの接続。
const { launch } = require('./browser');
const path = require('path');

(async () => {
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1300, height: 800 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });
  const ft = (items) => p.evaluate(async (list) => {
    const A = window.__cad;
    try { const parsed = A.parseFeatures(list, 'features'); const r = await A.kernel.call('buildFeatures', { parts: [{ key: null, features: parsed, placements: null }] }); return r.parts[0]; } catch (e) { return { error: String(e.message || e) }; }
  }, items);
  const parse = (items) => p.evaluate((list) => { try { return { f: window.__cad.parseFeatures(list, 'features') }; } catch (e) { return { error: String(e.message || e) }; } }, items);
  const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
  const nearV = (a, b, t = 1e-6) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= t);
  const PI = Math.PI;
  const rv = (extra, sk) => [{ sketch: { id: 'p', plane: 'XZ', ...sk } }, { revolve: { id: 'r', sketch: 'p', ...extra } }];

  /* ---- 1. revolve: 理論値 ---- */
  let r = await ft(rv({}, { rect: [10, 30] }));
  check('revolve: rect [10, 30] → 円柱 (半径 10、高さ 30): 体積 π×100×30、立体 1 つ', !r.error && near(r.volume, PI * 100 * 30) && r.solids === 1 && r.valid, r.error || r.volume);
  check('revolve: 外形 x・y = ±10、z = 0〜30', !r.error && nearV(r.bbox[0], [-10, -10, 0]) && nearV(r.bbox[1], [10, 10, 30]), JSON.stringify(r.bbox));
  check('revolve: 表面積 = 2π×10×30 + 2π×100', !r.error && near(r.area, 2 * PI * 10 * 30 + 2 * PI * 100));
  r = await ft(rv({}, { polyline: [[0, 0], [10, 0], [10, 20], [6, 20], [6, 40], [0, 40]] }));
  check('revolve: 段付き軸 (polyline): 体積 π(100×20 + 36×20)', !r.error && near(r.volume, PI * (100 * 20 + 36 * 20)) && r.valid, r.error || r.volume);
  r = await ft(rv({ angle: 180 }, { rect: [10, 30] }));
  check('revolve: angle 180 → 体積は半分', !r.error && near(r.volume, PI * 100 * 30 / 2) && r.valid, r.error || r.volume);
  r = await ft(rv({ angle: 90 }, { rect: [10, 30] }));
  check('revolve: angle 90 → 体積は 1/4、外形は 1 つの象限', !r.error && near(r.volume, PI * 100 * 30 / 4) && nearV(r.bbox[0], [0, 0, 0], 1e-6) && nearV(r.bbox[1], [10, 10, 30], 1e-6), r.error || JSON.stringify(r.bbox));
  r = await ft(rv({ center: [30, 20] }, { rect: [10, 30] }));
  check('revolve: center [30, 20] → 外形 x 20〜40、y 10〜30', !r.error && nearV(r.bbox[0], [20, 10, 0]) && nearV(r.bbox[1], [40, 30, 30]), r.error || JSON.stringify(r.bbox));
  r = await ft(rv({}, { rect: [5, 20], origin: [5, 0] }));
  check('revolve: 円筒 (origin [5, 0] の rect [5, 20]): 体積 π(100 − 25)×20', !r.error && near(r.volume, PI * 75 * 20), r.error || r.volume);
  r = await ft([...rv({ id: 'shaft' }, { rect: [10, 30] }), { hole: { on: 'top', at: [0, 0], diameter: 4, depth: 5 } }]);
  check('revolve のあとの hole (top 面): 体積 − π×4×5', !r.error && near(r.volume, PI * 100 * 30 - PI * 4 * 5), r.error || r.volume);
  r = await ft([...rv({ id: 'shaft' }, { rect: [10, 30] }), { chamfer: { edges: { of: 'top', type: 'circle' }, distance: 1 } }]);
  check('revolve のあとの chamfer 1 (円の辺 R10): 体積 π×100×30 − π×1²×(10 − 1/3)', !r.error && near(r.volume, PI * 100 * 30 - PI * (10 - 1 / 3)) && r.valid, r.error || r.volume);
  // 溝 (mode: cut): 外径 40・高さ 30 の円柱に、半径 15〜21・高さ 10〜15 の溝
  r = await ft([{ sketch: { id: 'c', plane: 'XY', circle: 40 } }, { extrude: { id: 'cyl', sketch: 'c', depth: 30 } }, { sketch: { id: 'g', plane: 'XZ', rect: [6, 5], origin: [15, 10] } }, { revolve: { sketch: 'g', mode: 'cut' } }]);
  check('revolve (mode: cut): 溝の体積 π(20² − 15²)×5 を取り除く', !r.error && near(r.volume, PI * 400 * 30 - PI * (400 - 225) * 5) && r.valid, r.error || r.volume);
  r = await ft([...rv({ id: 'shaft', body: 'new' }, { rect: [10, 30] }), { sketch: { id: 'q', plane: 'XY', at: 30, rect: [20, 20], origin: [30, 0] } }, { extrude: { id: 'blk', sketch: 'q', depth: 5, body: 'new' } }]);
  check('revolve + 別の立体 (body: new): 体積は合計', !r.error && near(r.volume, PI * 100 * 30 + 20 * 20 * 5), r.error || r.volume);

  /* ---- 2. revolve: エラー ---- */
  const e1 = await ft(rv({}, { rect: [10, 30], origin: [-4, 0] }));
  check('エラー: 半径が負 → 最小値と直し方', !!e1.error && /スケッチの x \(回転軸 z からの半径\) が負/.test(e1.error) && /最小 -4/.test(e1.error), e1.error);
  const e2 = await ft([{ sketch: { id: 'p', plane: 'XY', rect: [10, 30] } }, { revolve: { sketch: 'p' } }]);
  check('エラー: plane が XZ 以外', !!e2.error && /plane: XZ/.test(e2.error), e2.error);
  const e3 = await ft(rv({}, { circle: 10 }));
  check('エラー: circle のスケッチ', !!e3.error && /rect か polyline/.test(e3.error), e3.error);
  const e4 = await ft(rv({ axis: 'x' }, { rect: [10, 30] }));
  check('エラー: axis が z 以外', !!e4.error && /axis は z だけ/.test(e4.error), e4.error);
  const e5 = await ft(rv({ angle: 0 }, { rect: [10, 30] }));
  check('エラー: angle 0', !!e5.error && /angle は 0 より大きく 360 以下/.test(e5.error), e5.error);
  const e6 = await ft(rv({ angle: 400 }, { rect: [10, 30] }));
  check('エラー: angle 400', !!e6.error && /angle は 0 より大きく 360 以下/.test(e6.error), e6.error);
  const e7 = await ft(rv({}, { rect: [10, 30], corner_radius: 2 }));
  check('エラー: rect の corner_radius', !!e7.error, e7.error);
  const e8 = await ft([...rv({ id: 'shaft' }, { rect: [10, 30] }), { hole: { on: 'shaft.side.a', at: [0, 0], diameter: 4 } }]);
  check('エラー: revolve の側面の名前は指定できない (候補つき)', !!e8.error && /側面の名前/.test(e8.error), e8.error);
  const e9 = await ft(rv({ foo: 1 }, { rect: [10, 30] }));
  check('エラー: 使えないキー', !!e9.error && /「foo」は使えません/.test(e9.error), e9.error);

  /* ---- 3. pattern (hole): 理論値と位置 ---- */
  const plate = (w, d, h) => [{ sketch: { id: 'b', plane: 'XY', rect: [w, d] } }, { extrude: { id: 'body', sketch: 'b', depth: h } }];
  r = await ft([...plate(100, 50, 10), { hole: { on: 'top', at: [20, 25], diameter: 4, pattern: { linear: { count: 3, pitch: [30, 0] } } } }]);
  check('pattern linear (穴 3 個、ピッチ 30): 体積 50000 − 3×π×4×10', !r.error && near(r.volume, 50000 - 3 * PI * 4 * 10) && r.valid, r.error || r.volume);
  let q = await parse([...plate(100, 50, 10), { hole: { on: 'top', at: [20, 25], diameter: 4, pattern: { linear: { count: 3, pitch: [30, 5] } } } }]);
  check('pattern linear: 位置 (20,25) (50,30) (80,35)', !q.error && JSON.stringify(q.f[2].ats) === '[[20,25],[50,30],[80,35]]', q.error || JSON.stringify(q.f[2].ats));
  // 円周 (center [30, 10]、最初の穴 (55, 10) = 半径 25): 反時計回りなら 2 つ目は (30, 35)
  q = await parse([...plate(60, 40, 10), { hole: { on: 'top', at: [55, 10], diameter: 4, pattern: { circular: { count: 3, center: [30, 10], angle: 180 } } } }]);
  check('pattern circular (angle 180、3 個): (55,10) (30,35) (5,10) ← 反時計回り', !q.error && nearV(q.f[2].ats.flat(), [55, 10, 30, 35, 5, 10], 1e-6), q.error || JSON.stringify(q.f[2].ats));
  r = await ft([...plate(60, 40, 10), { hole: { on: 'top', at: [55, 10], diameter: 4, pattern: { circular: { count: 3, center: [30, 10], angle: 180 } } } }]);
  check('pattern circular: 3 つとも板の中 → 体積 24000 − 3×π×4×10 (向きが逆だと 2 つ目が板の外になり、体積が変わる)', !r.error && near(r.volume, 24000 - 3 * PI * 4 * 10), r.error || r.volume);
  q = await parse([...plate(100, 100, 10), { hole: { on: 'top', at: [70, 50], diameter: 4, pattern: { circular: { count: 6, center: [50, 50] } } } }]);
  const ats6 = q.f && q.f[2].ats;
  check('pattern circular (360 度、6 個): 60 度ごと', !q.error && ats6.length === 6 && ats6.every(([x, y], i) => Math.abs(x - (50 + 20 * Math.cos((PI / 3) * i))) < 1e-6 && Math.abs(y - (50 + 20 * Math.sin((PI / 3) * i))) < 1e-6), q.error || JSON.stringify(ats6));
  r = await ft([...plate(100, 100, 10), { hole: { on: 'top', at: [70, 50], diameter: 4, cbore_d: 8, cbore_depth: 3, pattern: { circular: { count: 6, center: [50, 50] } } } }]);
  check('pattern circular + 座ぐり穴: 体積 = 100000 − 6×(座ぐり π×16×3 + 穴 π×4×7)', !r.error && near(r.volume, 100000 - 6 * (PI * 16 * 3 + PI * 4 * 7)), r.error || r.volume);
  r = await ft([...plate(60, 40, 10), { hole: { on: 'front', at: [10, 5], diameter: 3, depth: 4, pattern: { linear: { count: 3, pitch: [15, 0] } } } }]);
  check('pattern linear: 手前の面 (front) の穴 (面の a・b 座標 = x・z): 3 個', !r.error && near(r.volume, 24000 - 3 * PI * 2.25 * 4), r.error || r.volume);
  // pattern ありと、同じ穴を手で 3 つ書いたものが、同じ形になる
  const manual = await ft([...plate(100, 50, 10), ...[20, 50, 80].map((x) => ({ hole: { on: 'top', at: [x, 25], diameter: 4, cbore_d: 8, cbore_depth: 3, depth: 8 } }))]);
  const patt = await ft([...plate(100, 50, 10), { hole: { on: 'top', at: [20, 25], diameter: 4, cbore_d: 8, cbore_depth: 3, depth: 8, pattern: { linear: { count: 3, pitch: [30, 0] } } } }]);
  check('pattern は、同じ穴を手で 3 つ書いた形と同じ (体積・表面積・面の数)', !manual.error && !patt.error && near(manual.volume, patt.volume, 1e-9) && near(manual.area, patt.area, 1e-9) && manual.faces === patt.faces, `${manual.faces}/${patt.faces}`);

  /* ---- 4. pattern (cut) ---- */
  r = await ft([...plate(100, 50, 10), { cut: { sketch: { plane: 'XY', at: 'top', circle: 6, origin: [20, 25] }, through: true, pattern: { linear: { count: 3, pitch: [30, 0] } } } }]);
  check('cut + pattern linear (円 φ6 を 3 つ): 体積 50000 − 3×π×9×10', !r.error && near(r.volume, 50000 - 3 * PI * 9 * 10), r.error || r.volume);
  r = await ft([...plate(100, 100, 10), { cut: { sketch: { plane: 'XY', at: 'top', circle: 8, origin: [70, 50] }, through: true, pattern: { circular: { count: 5, center: [50, 50] } } } }]);
  check('cut + pattern circular (円 φ8 を 5 つ): 体積 100000 − 5×π×16×10', !r.error && near(r.volume, 100000 - 5 * PI * 16 * 10), r.error || r.volume);
  r = await ft([...plate(100, 50, 10), { cut: { sketch: { plane: 'XY', at: 'top', slot: { width: 6, length: 16 }, origin: [20, 25] }, through: true, pattern: { linear: { count: 3, pitch: [30, 0] } } } }]);
  const slotA = 6 * (16 - 6) + PI * 9;
  check('cut + pattern linear (長穴 6×16 を 3 つ): 体積 50000 − 3×(長穴の面積)×10', !r.error && near(r.volume, 50000 - 3 * slotA * 10), r.error || r.volume);

  /* ---- 5. pattern: エラー ---- */
  const base = plate(100, 50, 10);
  const pe = async (pat, extra = {}) => ft([...base, { hole: { on: 'top', at: [20, 25], diameter: 4, pattern: pat, ...extra } }]);
  let e = await pe({ linear: { count: 1, pitch: [10, 0] } });
  check('エラー: count 1', !!e.error && /count は 2 以上 200 以下/.test(e.error), e.error);
  e = await pe({ linear: { count: 3, pitch: [0, 0] } });
  check('エラー: pitch が 0', !!e.error && /pitch が 0/.test(e.error), e.error);
  e = await pe({ linear: { count: 3, pitch: [10, 0], step: 1 } });
  check('エラー: 使えないキー', !!e.error && /「step」は使えません/.test(e.error), e.error);
  e = await pe({ circular: { count: 3, center: [20, 25] } });
  check('エラー: center が最初の位置と同じ', !!e.error && /center が、最初の位置と同じ/.test(e.error), e.error);
  e = await pe({ circular: { count: 3, center: [50, 25], angle: 0 } });
  check('エラー: angle 0', !!e.error && /angle は 0 より大きく 360 以下/.test(e.error), e.error);
  e = await pe({ spiral: { count: 3 } });
  check('エラー: linear / circular 以外', !!e.error && /linear.*circular/.test(e.error), e.error);
  e = await pe({ circular: { count: 3, center: [50, 25] } }, { tilt: 10 });
  check('エラー: 斜め穴には circular を使えない', !!e.error && /circular は使えません/.test(e.error), e.error);
  e = await ft([...base, { cut: { sketch: { plane: 'XY', at: 'top', rect: [5, 5], origin: [10, 10] }, through: true, pattern: { circular: { count: 3, center: [50, 25] } } } }]);
  check('エラー: rect の cut には circular を使えない (linear を案内)', !!e.error && /circular は使えません.*linear/.test(e.error), e.error);
  e = await ft([...base, { extrude: { id: 'x', sketch: { plane: 'XY', rect: [5, 5] }, depth: 3, pattern: { linear: { count: 2, pitch: [10, 0] } } } }]);
  check('エラー: extrude (add) に pattern は付けられない', !!e.error && /切り取り \(cut\) と hole にだけ/.test(e.error), e.error);
  e = await ft([...base, { pattern: { linear: { count: 2, pitch: [10, 0] } } }]);
  check('エラー: pattern だけの項目 → 書き方を案内', !!e.error && /hole か cut の中に書きます/.test(e.error), e.error);

  /* ---- 6. 図面・STEP まで ---- */
  await p.click('[data-step="2"]');
  const proj = 'project: {title: フランジ, drawing_no: FB-2, material: A5052, designer: a, drafter: b, date: 2026-11-25, rev: A, paper: A3, standard: JIS B 0001, general_tolerance: JIS B 0405 中級, finish: Ra 6.3, due: 2026-12-10}\n';
  const set = async (yaml) => { await p.fill('#editor', yaml); await p.waitForTimeout(1500); await p.evaluate(() => window.__cad.settled()); };
  await set(`mode: 3d\ndomain: mechanical\n${proj}features:
  - sketch: {id: b, plane: XY, rect: [100, 60]}
  - extrude: {id: body, sketch: b, depth: 10}
  - hole: {on: top, at: [20, 30], diameter: 6, through: true, pattern: {linear: {count: 3, pitch: [30, 0]}}}
`);
  const H = await p.evaluate(() => {
    const A = window.__cad, wf = A.wf, dm = wf.drawings[0].d.prims.filter((q) => q.t === 'text' && q.layer === 'DIM').map((q) => q.s);
    return { dims: dm, w24: wf.rules.find((r) => r.id === 'W24'), err: document.getElementById('error').textContent, state: wf.drawings[0].d.state };
  });
  check('pattern の穴 (3 個) の図面: 3 つとも引出し線が入り、W24 は出ない', H.err === '' && H.w24 && H.w24.ok && H.dims.filter((s) => /φ6/.test(s)).length >= 1, `${H.err} ${JSON.stringify(H.dims.slice(0, 12))}`);
  await set(`mode: 3d\ndomain: mechanical\n${proj}features:
  - sketch: {id: p, plane: XZ, polyline: [[0, 0], [20, 0], [20, 10], [12, 10], [12, 40], [0, 40]]}
  - revolve: {id: shaft, sketch: p}
`);
  const R = await p.evaluate(async () => {
    const A = window.__cad, wf = A.wf, dm = wf.drawings[0].d.prims.filter((q) => q.t === 'text' && q.layer === 'DIM').map((q) => q.s);
    const ex = await A.kernelExport(wf, 'x.step');
    return { dims: dm, w24: wf.rules.find((r) => r.id === 'W24'), err: document.getElementById('error').textContent, state: wf.drawings[0].d.state, e02: wf.rules.find((r) => r.id === 'E02').ok, parts: ex.parts };
  });
  check('revolve: 図面ができ、全体の寸法 (40・φ40) と警告 W24 が出る (承認は可能)', R.err === '' && R.w24 && !R.w24.ok && /revolve shaft/.test(R.w24.detail) && R.e02 && R.dims.includes('40'), `${R.err} ${R.w24 && R.w24.detail.slice(0, 100)} ${JSON.stringify(R.dims)}`);
  const vol = PI * (400 * 10 + 144 * 30);
  const st = R.parts && R.parts[0];
  check('revolve: STEP の体積が理論値 π(20²×10 + 12²×30)', !!st && near(st.volume, vol, 1e-4), JSON.stringify(st && { v: st.volume }));

  console.log('ERRORS', errs);
  await b.close();
  process.exit(errs.length ? 1 : 0);
})();
