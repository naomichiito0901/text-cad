// features (5-3b): 寸法の自動記入。 今の parts: の入力を features に書き換えた入力が、凍結した図面 (tests/golden/legacy-v1.json.gz の DXF・SVG) と同じになること
// (寸法・中心線・引出し線・断面図・部品表・組立図・部品図まで、今の parts: の図面と同じ)。 直せないフィーチャーの警告・追加の寸法 (dim:) も確かめる。
const { launch } = require('./browser');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { frozen } = require('./cases');

const NUM = /-?\d+(?:\.\d+)?(?:e-?\d+)?/g;
function sameText(a, b, tol) {
  if (a === b) return true;
  const ta = a.split(NUM), tb = b.split(NUM);
  if (ta.length !== tb.length || ta.some((x, i) => x !== tb[i])) return false;
  const na = a.match(NUM) || [], nb = b.match(NUM) || [];
  return na.every((x, i) => Math.abs(parseFloat(x) - parseFloat(nb[i])) <= tol);
}
function firstDiff(a, b) {
  const la = a.split('\n'), lb = b.split('\n');
  for (let i = 0; i < Math.max(la.length, lb.length); i++) if (!sameText(la[i] || '', lb[i] || '', 0.002)) return `${i + 1} 行目: 凍結 「${(la[i] || '').slice(0, 70)}」 / features 「${(lb[i] || '').slice(0, 70)}」`;
  return '';
}

(async () => {
  const gold = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'golden/legacy-v1.json.gz'))).toString('utf8'));
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1300, height: 800 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });
  await p.click('[data-step="2"]');
  const initial = await p.inputValue('#editor');
  const set = async (yaml) => { await p.fill('#editor', yaml); await p.waitForTimeout(1500); await p.evaluate(() => window.__cad.settled()); };

  /* ---- 1. parts: → features に書き換えた入力の図面が、凍結した図面と同じ ---- */
  let total = 0;
  for (const [k, c] of Object.entries(frozen)) {
    if (c.yaml) await set(c.yaml); else if (c.btn) { await p.click(c.btn); await p.waitForTimeout(900); await p.evaluate(() => window.__cad.settled()); } else await set(initial);
    const spec = await p.evaluate(() => window.__cad.jsyaml.load(document.getElementById('editor').value, { schema: window.__cad.jsyaml.JSON_SCHEMA }));
    const yaml2 = await p.evaluate((sp) => {
      const A = window.__cad, items = (m) => A.expandMech(m).filter((x) => !x.comment), s2 = JSON.parse(JSON.stringify(sp)), mech = A.parseMech(sp);
      if (mech.assembly) mech.assembly.defs.forEach((d) => { delete s2.components[d.key].parts; s2.components[d.key].features = items(d.mech); }); else { delete s2.parts; s2.features = items(mech); }
      return A.jsyaml.dump(s2, { flowLevel: 3, lineWidth: 200 });
    }, spec);
    await set(yaml2);
    const err = (await p.textContent('#error')) || '';
    if (err) { check(`${k}: features に書き換えた入力が読める`, false, `(${err.slice(0, 100)})`); continue; }
    const now = await p.evaluate(() => {
      const A = window.__cad, wf = A.wf, d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const norm = (t) => t.split(today).join('<TODAY>');
      return { drawings: wf.drawings.map((dw) => ({ key: dw.key, state: dw.d.state, need: dw.d.need, have: dw.d.have, scale: dw.d.scale, dxf: norm(A.toDXFText(dw.d.prims)), svg: norm(A.sheetSVG(dw.d)) })), w24: wf.rules.find((r) => r.id === 'W24') };
    });
    const g = gold[k], bad = [];
    if (g.drawings.length !== now.drawings.length) bad.push(`図面の数 ${g.drawings.length}/${now.drawings.length}`);
    else g.drawings.forEach((q, i) => {
      const m = now.drawings[i];
      if (q.key !== m.key) bad.push(`図面の名前 ${q.key}/${m.key}`);
      else if (!sameText(q.dxf, m.dxf, 0.002)) bad.push(`${q.key} の DXF: ${firstDiff(q.dxf, m.dxf)}`);
      else if (!sameText(q.svg, m.svg, 0.002)) bad.push(`${q.key} の SVG`);
      else if (JSON.stringify(q.need) !== JSON.stringify(m.need) || JSON.stringify(q.have) !== JSON.stringify(m.have)) bad.push(`${q.key} の寸法の記入 (need/have)`);
    });
    if (!now.w24 || !now.w24.ok) bad.push('寸法を自動で記入できないという警告 (W24) が出ている');
    total += g.drawings.length;
    check(`${k}: features の図面 (${g.drawings.length} 枚) が、parts: の図面と同じ (DXF・SVG・寸法)`, bad.length === 0, bad.length ? `(${bad[0]})` : '');
  }
  console.log(`比べた図面: ${total} 枚`);

  /* ---- 2. 直せないフィーチャー: 全体の寸法だけを記入し、警告を出す ---- */
  const proj = 'project: {title: ブラケット, drawing_no: FB-1, material: A5052, designer: a, drafter: b, date: 2026-11-25, rev: A, paper: A3, standard: JIS B 0001, general_tolerance: JIS B 0405 中級, finish: Ra 6.3, due: 2026-12-10}\n';
  await set(`mode: 3d\ndomain: mechanical\n${proj}features:
  - sketch: {id: l, plane: XY, polyline: [[0, 0], [60, 0], [60, 10], [10, 10], [10, 40], [0, 40]]}
  - extrude: {id: body, sketch: l, depth: 20}
`);
  const L = await p.evaluate(() => {
    const A = window.__cad, wf = A.wf, dm = wf.drawings[0].d.prims.filter((q) => q.t === 'text' && q.layer === 'DIM').map((q) => q.s);
    return { dims: dm, w24: wf.rules.find((r) => r.id === 'W24'), err: document.getElementById('error').textContent, e02: wf.rules.find((r) => r.id === 'E02').ok };
  });
  check('L 字 (polyline): 全体の寸法 (60・40・20) が自動で記入される', L.err === '' && ['60', '40', '20'].every((v) => L.dims.includes(v)), JSON.stringify(L.dims));
  check('L 字 (polyline): 自動で寸法を記入できないフィーチャーの警告 (W24) が出る (承認は可能)', L.w24 && !L.w24.ok && /extrude body/.test(L.w24.detail) && L.e02, L.w24 && L.w24.detail.slice(0, 120));

  /* ---- 3. 追加の寸法 (dim:) ---- */
  const dimYaml = (dimText) => `mode: 3d\ndomain: mechanical\n${proj}features:
  - sketch: {id: l, plane: XY, polyline: [[0, 0], [60, 0], [60, 10], [10, 10], [10, 40], [0, 40]]}
  - extrude: {id: body, sketch: l, depth: 20}
  - sketch: {id: rib, plane: XY, at: top, origin: [30, 0], rect: [10, 10]}
  - extrude: {id: boss, sketch: rib, depth: 5}
dim:
${dimText}`;
  await set(dimYaml("  - {from: body.left, to: boss.left}\n  - {from: body.top, to: boss.top, tol: '±0.1'}\n  - {from: front, to: back, ref: true}\n"));
  const D = await p.evaluate(() => { const wf = window.__cad.wf; return { err: document.getElementById('error').textContent, dims: wf ? wf.drawings[0].d.prims.filter((q) => q.t === 'text' && q.layer === 'DIM').map((q) => q.s) : [] }; });
  check('dim: 面と面の距離が、図面に記入される (x 方向 30、z 方向 5 ±0.1、参考寸法 (40))', D.err === '' && D.dims.includes('30') && D.dims.includes('5 ±0.1') && D.dims.includes('(40)'), D.err || JSON.stringify(D.dims));
  await set(dimYaml("  - {from: body.left, to: boss.top}\n"));
  check('dim: 向きの違う面の間はエラー', /向きが違います/.test((await p.textContent('#error')) || ''), ((await p.textContent('#error')) || '').slice(0, 100));
  await set(dimYaml("  - {from: body.left}\n"));
  check('dim: to がないとエラー', /from と to \(面の指定\) が必要です/.test((await p.textContent('#error')) || ''), ((await p.textContent('#error')) || '').slice(0, 100));
  await set(dimYaml("  - {from: body.left, to: nothing.right}\n"));
  check('dim: 存在しない id はエラー', /id「nothing」の押し出しがありません/.test((await p.textContent('#error')) || ''), ((await p.textContent('#error')) || '').slice(0, 100));

  console.log('ERRORS', errs);
  await b.close();
})();
