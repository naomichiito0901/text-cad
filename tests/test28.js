// features (5-3a): features で書いた入力が、3D 表示・STEP/STL・干渉・断面図・三面図・検図・納品 zip につながること。
//  - 手計算できる形状の体積・断面積・干渉の体積
//  - 今の parts: を features に書き換えた入力が、parts: と同じ出力 (STEP の部品ごとの体積・表面積・面・立体、干渉の体積、三面図の線の長さ) になること
//  - features の書き方・形の誤りが、画面のエラー欄に出ること。 計算エンジンが使えないとき
const { launch } = require('./browser');
const path = require('path');
const { frozen, head, boltAsm } = require('./cases');

(async () => {
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1300, height: 800 }, acceptDownloads: true })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });
  await p.click('[data-step="2"]');
  const initial = await p.inputValue('#editor');
  const near = (a, c, t = 1e-6) => Math.abs(a - c) <= t * Math.max(1, Math.abs(c));
  const PI = Math.PI;
  const proj = 'project: {title: ブラケット, drawing_no: FB-1, material: A5052, designer: 設計者A, drafter: 作図者A, date: 2026-11-25, rev: A, paper: A3, standard: JIS B 0001, general_tolerance: JIS B 0405 中級, finish: Ra 6.3, due: 2026-12-10}\n';
  const set = async (yaml) => { await p.fill('#editor', yaml); await p.waitForTimeout(1500); await p.evaluate(() => window.__cad.settled()); };

  /* ---- 1. features の入力 (単品) ---- */
  const y1 = `mode: 3d\ndomain: mechanical\n${proj}features:
  - sketch: {id: base, plane: XY, rect: [80, 50], corner_radius: 5}
  - extrude: {id: body, sketch: base, depth: 12}
  - hole: {on: body.top, at: [15, 15], diameter: 6.6, cbore_d: 11, cbore_depth: 6.5}
  - hole: {on: body.top, at: [65, 35], diameter: 6.6}
  - chamfer: {edges: {of: top, except: {type: circle}}, distance: 0.5}
sections:
  - {plane: y, at: 15}
`;
  await set(y1);
  check('features の入力で、エラーが出ない', ((await p.textContent('#error')) || '') === '', (await p.textContent('#error')) || '');
  const st = await p.evaluate(() => { const A = window.__cad, wf = A.wf; return { states: wf.drawings.map((d) => d.d.state), nSolids: wf.solids.length, bbox: [wf.solids[0].x1, wf.solids[0].y1, wf.solids[0].z1], meshes: A.cur.meshes ? A.cur.meshes.length : 0, hits: wf.interference.state, out: wf.drawings[0].d.prims.filter((q) => q.layer === 'OUTLINE').length, hid: wf.drawings[0].d.prims.filter((q) => q.layer === 'HIDDEN').length }; });
  check('図面 (三面図・断面図) が作られ、外形が 80 × 50 × 12、3D のメッシュがある', st.states.every((x) => x === 'done') && st.nSolids === 1 && st.bbox.join() === '80,50,12' && st.meshes === 1 && st.out > 10 && st.hid > 0 && st.hits === 'done', JSON.stringify(st));
  // 体積: 板 (角 R5) − 穴 φ6.6 貫通 ×2 − 座ぐり (φ11 深さ 6.5 − φ6.6 の分) − 上面の外周の面取り C0.5 (穴の縁は除く)
  const Vplate = (80 * 50 - (4 - PI) * 25) * 12, hole = (d, h) => PI * d * d / 4 * h;
  const per = 2 * (80 - 10) + 2 * (50 - 10) + 2 * PI * (5 - 0.5 / 3), cham = 0.25 / 2 * per; // (c²/2) × 重心の道のり
  const want = Vplate - hole(6.6, 12) * 2 - (hole(11, 6.5) - hole(6.6, 6.5)) - cham;
  const ex = await p.evaluate(async () => { const A = window.__cad; const r = await A.kernelExport(A.wf, 'x.step'); return r.parts; });
  check(`STEP の体積が理論値と一致 (板 − 穴 − 座ぐり − 面取り = ${want.toFixed(3)})`, ex.length === 1 && near(ex[0].volume, want, 1e-6) && ex[0].valid && ex[0].solids === 1, `(${ex[0] && ex[0].volume})`);
  // 断面積 (y=15 の面): 板 80 × 12 から、座ぐり穴 (y=15 は中心) を引く。 面取り C0.5 (x 方向の両端の角) を引く
  const sa = await p.evaluate(async () => { const A = window.__cad; const g = (await A.kernel.call('section', { model: A.kernelModelOf(A.wf.solids), plane: 'y', at: 15 })).groups; return g.reduce((t, q) => t + q.area, 0); });
  const wantS = 80 * 12 - 6.6 * 12 - (11 - 6.6) * 6.5 - 2 * (0.25 / 2); // 面取りの断面積 = c²/2 が 2 か所 (左右の上の角)
  check(`断面図 (y=15) の断面積が理論値と一致 (${wantS.toFixed(3)})`, near(sa, wantS, 1e-6), `(${sa})`);
  // 検図 → 承認 → 納品 zip (features でも、今までと同じ流れで進める)
  await p.click('[data-step="5"]'); await p.waitForTimeout(500);
  await p.fill('#appr-name', '検図者A'); if (await p.$('#appr-ack')) await p.check('#appr-ack');
  check('検図: 承認できる (エラーなし)', !(await p.isDisabled('[data-act="approve"]')));
  await p.click('[data-act="approve"]'); await p.waitForTimeout(400);
  check('検図: 承認済みになる', /承認済み/.test((await p.textContent('#panel')) || ''));
  await p.click('[data-step="6"]'); await p.waitForTimeout(400);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click('[data-act="zip"]')]);
  const zip = require('fs').readFileSync(await dl.path()).toString('latin1');
  check('納品 zip: 図面 (DXF・SVG・断面図)・STEP・STL・検図レポートが入る', ['.dxf', '.svg', '_secA', '_model.step', '_model.stl', '_inspection-report.md'].every((n) => zip.includes(n)));
  // features を書き換えると承認が失効する
  await p.fill('#editor', y1.replace('depth: 12', 'depth: 14')); await p.waitForTimeout(1500); await p.evaluate(() => window.__cad.settled());
  await p.click('[data-step="5"]'); await p.waitForTimeout(400);
  check('features を変えると承認が失効する', !/承認済み/.test((await p.textContent('#panel')) || ''));

  /* ---- 2. 組立 (components.<部品>.features) ---- */
  const asm = `mode: 3d\ndomain: mechanical\n${proj}components:
  plate:
    title: プレート
    material: SS400
    features:
      - sketch: {id: s, plane: XY, rect: [40, 40]}
      - extrude: {id: body, sketch: s, depth: 12}
      - hole: {on: body.top, at: [20, 20], diameter: 8}
  pin:
    title: ピン
    material: S45C
    features:
      - sketch: {id: s, plane: XY, circle: DIA}
      - extrude: {id: shaft, sketch: s, depth: 20}
assembly:
  - {id: P1, part: plate}
  - {id: A1, part: pin, at: [20, 20, -4]}
`;
  await set(asm.replace('DIA', '7.9'));
  const a1 = await p.evaluate(() => { const A = window.__cad, wf = A.wf; return { err: document.getElementById('error').textContent, drawings: wf.drawings.map((d) => d.label), states: wf.drawings.map((d) => d.d.state), bom: wf.bom && wf.bom.map((r) => r.title), hits: wf.interference.hits.length, state: wf.interference.state, labels: wf.solids.map((s) => s.partLabel) }; });
  check('組立: 組立図・部品図 2 枚・部品表ができ、すきまのあるピンは干渉しない', a1.err === '' && a1.drawings.length === 3 && a1.states.every((x) => x === 'done') && a1.bom.join() === 'プレート,ピン' && a1.hits === 0 && a1.state === 'done', JSON.stringify(a1));
  check('組立: 部品の表示名は「title (配置の id)」', a1.labels.join() === 'プレート (P1),ピン (A1)', a1.labels.join());
  await set(asm.replace('DIA', '10'));
  const a2 = await p.evaluate(() => { const wf = window.__cad.wf; return wf.interference.hits.map((h) => ({ a: h.a, b: h.b, v: h.volume })); });
  check(`組立: ピン φ10 を穴 φ8 に通すと干渉する (重なり π(25−16)×12 = ${(PI * 9 * 12).toFixed(2)})`, a2.length === 1 && near(a2[0].v, PI * 9 * 12, 1e-6) && a2[0].a === 'P1' && a2[0].b === 'A1', JSON.stringify(a2));

  /* ---- 3. 今の parts: と、features に書き換えた入力が、同じ出力になる ---- */
  let cnt = 0;
  for (const [k, c] of Object.entries(frozen)) {
    if (c.yaml) await set(c.yaml); else if (c.btn) { await p.click(c.btn); await p.waitForTimeout(900); await p.evaluate(() => window.__cad.settled()); } else await set(initial);
    const legacy = await p.evaluate(async () => {
      const A = window.__cad, wf = A.wf, r = await A.kernelExport(wf, 'x.step');
      const view = await A.kernel.call('views', { model: A.kernelModelOf(wf.solids) });
      const len = (l) => l.reduce((t, e) => t + (e.k === 'line' ? Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) : e.k === 'circle' ? 2 * Math.PI * e.r : 0), 0);
      return {
        parts: r.parts.map((q) => ({ solids: q.solids, volume: q.volume, area: q.area, faces: q.faces })),
        hits: wf.interference.hits.map((h) => h.volume).sort((x, y) => x - y),
        views: Object.fromEntries(Object.entries(view).map(([n, v]) => [n, [len(v.visible), len(v.hidden)]])),
        text: A.jsyaml.load(document.getElementById('editor').value),
      };
    });
    // features に書き換える (parts: / 各部品の parts: を、展開した features に置き換える)
    const yaml2 = await p.evaluate((spec) => {
      const A = window.__cad, items = (m) => A.expandMech(m).filter((x) => !x.comment), s2 = JSON.parse(JSON.stringify(spec));
      const mech = A.parseMech(spec);
      if (mech.assembly) { mech.assembly.defs.forEach((d) => { delete s2.components[d.key].parts; s2.components[d.key].features = items(d.mech); }); } else { delete s2.parts; s2.features = items(mech); }
      return A.jsyaml.dump(s2, { flowLevel: 3, lineWidth: 200 });
    }, legacy.text);
    await set(yaml2);
    const err = (await p.textContent('#error')) || '';
    if (err) { check(`${k}: features に書き換えた入力が読める`, false, `(${err.slice(0, 120)})`); continue; }
    const feat = await p.evaluate(async () => {
      const A = window.__cad, wf = A.wf, r = await A.kernelExport(wf, 'x.step');
      const view = await A.kernel.call('views', { model: A.kernelModelOf(wf.solids) });
      const len = (l) => l.reduce((t, e) => t + (e.k === 'line' ? Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) : e.k === 'circle' ? 2 * Math.PI * e.r : 0), 0);
      return {
        parts: r.parts.map((q) => ({ solids: q.solids, volume: q.volume, area: q.area, faces: q.faces })),
        hits: wf.interference.hits.map((h) => h.volume).sort((x, y) => x - y),
        views: Object.fromEntries(Object.entries(view).map(([n, v]) => [n, [len(v.visible), len(v.hidden)]])),
        states: wf.drawings.map((d) => d.d.state),
      };
    });
    const bad = [];
    if (legacy.parts.length !== feat.parts.length) bad.push(`部品の数 ${legacy.parts.length}/${feat.parts.length}`);
    else legacy.parts.forEach((q, i) => { const f = feat.parts[i]; if (q.solids !== f.solids || q.faces !== f.faces || !near(q.volume, f.volume, 1e-6) || !near(q.area, f.area, 1e-6)) bad.push(`部品 ${i + 1}: ${q.volume}/${f.volume}`); });
    if (legacy.hits.length !== feat.hits.length || legacy.hits.some((v, i) => !near(v, feat.hits[i], 1e-6))) bad.push(`干渉 ${legacy.hits}/${feat.hits}`);
    Object.keys(legacy.views).forEach((n) => { if (!near(legacy.views[n][0], feat.views[n][0], 1e-6) || !near(legacy.views[n][1], feat.views[n][1], 1e-6)) bad.push(`三面図 ${n} ${legacy.views[n]}/${feat.views[n]}`); });
    if (!feat.states.every((x) => x === 'done')) bad.push('図面が作られていない');
    cnt++;
    check(`${k}: features に書き換えても、STEP・干渉・三面図が parts: と同じ`, bad.length === 0, bad.length ? `(${bad.slice(0, 2).join(' / ')})` : '');
  }
  check(`書き換えて比べたケース: ${Object.keys(frozen).length} 件すべて`, cnt === Object.keys(frozen).length);

  /* ---- 4. エラー表示 ---- */
  const errOf = async (yaml) => { await p.fill('#editor', yaml); await p.waitForTimeout(1500); return (await p.textContent('#error')) || ''; };
  let e = await errOf(y1.replace('radius: 5', 'radius: 5').replace('corner_radius: 5', 'corner_radius: 5').replace('- chamfer: {edges: {of: top, except: {type: circle}}, distance: 0.5}', '- fillet: {edges: {parallel: z}, radius: 30}'));
  check('形が作れないとき (フィレットが大きすぎる): 理由が、features の何番目かつきで出る', /features の 5 番目 \(fillet\): フィレットを付けられませんでした/.test(e), e.slice(0, 100));
  e = await errOf(y1.replace('on: body.top, at: [15, 15]', 'on: body.up, at: [15, 15]'));
  check('書き方の誤り (面の名前): 画面のエラー欄に出る', /面の名前「up」は top \/ bottom/.test(e), e.slice(0, 100));
  e = await errOf(y1.replace('features:', 'parts:\n  - box: {name: p, size: [10, 10, 10]}\nfeatures:'));
  check('parts: と features: を同時に書くとエラー', /parts: と features: は同時に書けません/.test(e), e.slice(0, 100));
  e = await errOf(asm.replace('DIA', '8').replace('    features:\n      - sketch: {id: s, plane: XY, circle: 8}\n      - extrude: {id: shaft, sketch: s, depth: 20}', '    parts:\n      - cylinder: {name: c, diameter: 8, height: 20}'));
  check('組立で、parts: の部品と features: の部品を混ぜるとエラー', /すべての部品を parts: か features: のどちらかにそろえてください/.test(e), e.slice(0, 100));

  /* ---- 5. 計算エンジンが使えないとき (Web 版を file:// で開く) ---- */
  const q = await (await b.newContext({ viewport: { width: 1300, height: 800 } })).newPage();
  const qerrs = [];
  q.on('pageerror', (x) => qerrs.push(x.message));
  await q.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await q.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'error', null, { timeout: 30000 });
  await q.fill('#editor', y1); await q.waitForTimeout(800);
  const ue = (await q.textContent('#error')) || '';
  check('計算エンジンなし: features は使えないことを、理由つきで知らせる', /features の形は、計算エンジンで作ります/.test(ue), ue.slice(0, 100));
  check('計算エンジンなし: ページのエラーなし', qerrs.length === 0, qerrs.join(' / '));

  console.log('ERRORS', errs);
  await b.close();
})();
