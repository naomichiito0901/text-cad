// features (5-1): 既存の parts: を features に展開した形が、今の形 (parts: の経路) と同じになること。
//  - 体積・表面積・面の数・立体の数・外形・有効性が一致し、2 つの形の差 (A−B と B−A の体積) が 0 であること
//  - 凍結したケースとサンプル (組立を含む) のすべて
const { launch } = require('./browser');
const path = require('path');
const { frozen, head } = require('./cases');
const fs = require('fs');
const S = path.join(process.env.CAD_OUT || '/tmp/cad-out', '/');
fs.mkdirSync(S, { recursive: true });

(async () => {
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1300, height: 800 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });
  await p.click('[data-step="2"]');
  const initial = await p.inputValue('#editor');

  let parts = 0, worstV = 0, worstA = 0, worstD = 0;
  for (const [k, c] of Object.entries(frozen)) {
    if (c.yaml) await p.fill('#editor', c.yaml); else if (c.btn) await p.click(c.btn); else await p.fill('#editor', initial);
    await p.waitForTimeout(1000);
    const err = (await p.textContent('#error')) || '';
    if (err) { errs.push(`[${k}] ${err}`); continue; }
    const out = await p.evaluate(async () => {
      try {
        const A = window.__cad, wf = A.wf, mech = A.parseMech(wf.spec);
        return await A.kernel.call('compareFeatures', { model: A.kernelModelOf(wf.solids), parts: A.featureParts(mech) });
      } catch (e) { return { error: String((e && e.message) || e) }; }
    });
    if (out.error) { check(`${k}: features の形を作れる`, false, `(${out.error})`); continue; }
    // features の形の STEP (validate8.py が OpenCascade で読み直し、理論値と照合する)
    const st = await p.evaluate(async () => { const A = window.__cad; return (await A.kernel.call('buildFeatures', { parts: A.featureParts(A.parseMech(A.wf.spec)), withStep: true })).step; });
    fs.writeFileSync(S + `ft_${k}.step`, st);
    const bad = [];
    out.rows.forEach((r) => {
      parts++;
      if (r.error) { bad.push(`${r.inst}: ${r.error}`); return; }
      const L = r.legacy, F = r.feat, rel = (a, c) => Math.abs(a - c) / Math.max(Math.abs(a), 1e-9);
      worstV = Math.max(worstV, rel(L.volume, F.volume)); worstA = Math.max(worstA, rel(L.area, F.area)); worstD = Math.max(worstD, (r.aMinusB + r.bMinusA) / L.volume);
      if (rel(L.volume, F.volume) > 1e-6) bad.push(`${r.inst} 体積 ${L.volume} / ${F.volume}`);
      if (rel(L.area, F.area) > 1e-6) bad.push(`${r.inst} 表面積 ${L.area} / ${F.area}`);
      if (L.faces !== F.faces) bad.push(`${r.inst} 面の数 ${L.faces} / ${F.faces}`);
      if (L.solids !== F.solids) bad.push(`${r.inst} 立体の数 ${L.solids} / ${F.solids}`);
      if (!F.valid || !L.valid) bad.push(`${r.inst} 有効でない`);
      if ([0, 1].some((i) => [0, 1, 2].some((j) => Math.abs(L.bbox[i][j] - F.bbox[i][j]) > 1e-6))) bad.push(`${r.inst} 外形`);
      if ((r.aMinusB + r.bMinusA) > 1e-6 * L.volume) bad.push(`${r.inst} 形の差 ${r.aMinusB} + ${r.bMinusA}`);
    });
    if (out.unmatched.length) bad.push(`対応のない部品 ${out.unmatched}`);
    check(`${k}: features の形が今の形と同じ (${out.rows.length} 部品)`, bad.length === 0, bad.length ? `(${bad.slice(0, 3).join(' / ')})` : '');
  }

  /* ---- 負の確認: 形を変えると、比較が失敗すること (比較が空振りでないことの確認) ---- */
  await p.fill('#editor', frozen.sample.yaml || initial); await p.click('#reset-text'); await p.waitForTimeout(900);
  const neg = await p.evaluate(async () => {
    const A = window.__cad, wf = A.wf, mech = A.parseMech(wf.spec), parts = A.featureParts(mech);
    parts[0].features.find((f) => f.t === 'extrude').depth += 1; // 板の厚みを 1 変える
    const r = await A.kernel.call('compareFeatures', { model: A.kernelModelOf(wf.solids), parts });
    return r.rows[0];
  });
  check('負の確認: 厚みを 1 変えると、体積と形の差が検出される', Math.abs(neg.legacy.volume - neg.feat.volume) > 1 && neg.aMinusB + neg.bMinusA > 1);

  /* ---- 組立の配置 (回転・移動) ---- */
  const asmYaml = (rot, at) => 'mode: 3d\ndomain: mechanical\nproject: {title: 配置, drawing_no: R-1, material: SS400, designer: a, drafter: b, date: 2026-11-25, rev: A}\ncomponents:\n  plate:\n    title: プレート\n    parts:\n      - box: {name: body, size: [40, 20, 10], at: [5, 3, 0]}\n      - hole: {target: body, diameter: 6, at: [10, 8]}\n      - slot: {target: body, width: 4, length: 12, at: [28, 10], dir: x}\n      - cylinder: {name: pin, diameter: 8, height: 6, at: [30, 10, 10], chamfer: 1}\nassembly:\n  - {id: P1, part: plate, rotate: ' + rot + ', at: [' + at + ']}\n  - {id: P2, part: plate, rotate: 0, at: [100, 0, 0]}\n';
  for (const [rot, at] of [[0, '0, 0, 0'], [90, '50, 0, 5'], [180, '-20, 40, 0'], [270, '10, -30, 2']]) {
    await p.fill('#editor', asmYaml(rot, at)); await p.waitForTimeout(900);
    const out = await p.evaluate(async () => {
      try { const A = window.__cad, wf = A.wf; return await A.kernel.call('compareFeatures', { model: A.kernelModelOf(wf.solids), parts: A.featureParts(A.parseMech(wf.spec)) }); } catch (e) { return { error: String(e.message || e) }; }
    });
    const ok = !out.error && out.rows.length === 2 && out.rows.every((r) => !r.error && Math.abs(r.legacy.volume - r.feat.volume) < 1e-6 * r.legacy.volume && r.legacy.faces === r.feat.faces && r.aMinusB + r.bMinusA < 1e-6 * r.legacy.volume && [0, 1].every((i) => [0, 1, 2].every((j) => Math.abs(r.legacy.bbox[i][j] - r.feat.bbox[i][j]) < 1e-6)));
    check(`組立の配置 (回転 ${rot}°、移動 ${at}): features の形が同じ`, ok, out.error ? `(${out.error})` : '');
  }

  /* ---- features を直接書く (書き方・面の名前・平面の向き・理論値) ---- */
  const ft = (items) => p.evaluate(async (list) => {
    const A = window.__cad;
    try { const parsed = A.parseFeatures(list, 'features'); const r = await A.kernel.call('buildFeatures', { parts: [{ key: null, features: parsed, placements: null }] }); return r.parts[0]; } catch (e) { return { error: String(e.message || e) }; }
  }, items);
  const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
  // 板 20 × 30 × 40 を作り、6 つの面の名前それぞれから、内側へ深さ 3 だけ切り取る: 切り取った体積が、その面の面積 × 3 になる (面の名前が正しい向きを指す)
  const base = [{ sketch: { id: 'b', plane: 'XY', rect: [20, 30] } }, { extrude: { id: 'body', sketch: 'b', depth: 40 } }];
  const big = (plane, o) => ({ plane, origin: o, rect: [200, 200] });
  const faceCut = {
    top: { sketch: { ...big('XY', [-90, -90]), at: 'top' }, depth: 3, direction: 'down' },
    bottom: { sketch: { ...big('XY', [-90, -90]), at: 'bottom' }, depth: 3, direction: 'up' },
    front: { sketch: { ...big('XZ', [-90, -90]), at: 'front' }, depth: 3, direction: 'up' },
    back: { sketch: { ...big('XZ', [-90, -90]), at: 'back' }, depth: 3, direction: 'down' },
    left: { sketch: { ...big('YZ', [-90, -90]), at: 'left' }, depth: 3, direction: 'up' },
    right: { sketch: { ...big('YZ', [-90, -90]), at: 'right' }, depth: 3, direction: 'down' },
  };
  const faceArea = { top: 600, bottom: 600, front: 800, back: 800, left: 1200, right: 1200 };
  const jaName = { top: '上', bottom: '下', front: '手前', back: '奥', left: '左', right: '右' };
  for (const nm of Object.keys(faceCut)) {
    for (const [lang, alias] of [['英語', nm], ['日本語', jaName[nm]]]) {
      const cut = JSON.parse(JSON.stringify(faceCut[nm])); cut.sketch.at = alias;
      const r = await ft([...base, { cut: { ...cut, through: undefined } }]);
      check(`面の名前 ${alias} (${lang}): ${nm} の面から深さ 3 を切り取ると、体積が ${faceArea[nm] * 3} 減る`, !r.error && near(r.volume, 24000 - faceArea[nm] * 3), r.error ? `(${r.error})` : `(体積 ${r.volume})`);
    }
  }
  // 平面の向き: XZ は +y へ、YZ は +x へ押し出す (スケッチの縦は z)
  let r = await ft([{ sketch: { id: 's', plane: 'XZ', at: 5, rect: [30, 20] } }, { extrude: { id: 'e', sketch: 's', depth: 10 } }]);
  check('XZ 平面: 幅 30 × 高さ 20 を y=5 から +y へ 10 押し出す → 外形 [0,5,0]〜[30,15,20]', !r.error && JSON.stringify(r.bbox.map((v) => v.map((x) => +x.toFixed(6)))) === '[[0,5,0],[30,15,20]]', r.error || JSON.stringify(r.bbox));
  r = await ft([{ sketch: { id: 's', plane: 'YZ', at: 7, rect: [20, 30] } }, { extrude: { id: 'e', sketch: 's', depth: 10 } }]);
  check('YZ 平面: 幅 20 × 高さ 30 を x=7 から +x へ 10 押し出す → 外形 [7,0,0]〜[17,20,30]', !r.error && JSON.stringify(r.bbox.map((v) => v.map((x) => +x.toFixed(6)))) === '[[7,0,0],[17,20,30]]', r.error || JSON.stringify(r.bbox));
  // 理論値: L 字の断面 (polyline) を 20 押し出し、縦の辺 6 本のうち凸の 5 本と凹の 1 本に R1
  const L = [{ sketch: { id: 'l', plane: 'XY', polyline: [[0, 0], [60, 0], [60, 10], [10, 10], [10, 40], [0, 40]] } }, { extrude: { id: 'e', sketch: 'l', depth: 20 } }];
  r = await ft(L);
  check('L 字 (polyline) を 20 押し出す: 体積 (60×10 + 10×30) × 20 = 18000', !r.error && near(r.volume, 18000), r.error || r.volume);
  r = await ft([...L, { fillet: { edges: { parallel: 'z', expect: 6 }, radius: 1 } }]);
  const dv = (1 - Math.PI / 4) * 20; // 凸の角 1 つあたりの減り (R1・高さ 20)。 凹の角は同じ量だけ増える
  check('L 字の縦の辺 6 本に R1: 体積 18000 − (5 − 1) × (1 − π/4) × 20', !r.error && near(r.volume, 18000 - 4 * dv, 1e-6), r.error || `${r.volume} / 期待 ${18000 - 4 * dv}`);
  // つなげる (merge) と別のボディ (new): 重ならない 2 つ → merge でも融合できず 2 立体 / 重なる 2 つ → 1 立体
  const two = (mode, at2) => [{ sketch: { id: 'a', plane: 'XY', rect: [20, 20] } }, { extrude: { id: 'ea', sketch: 'a', depth: 10 } }, { sketch: { id: 'c', plane: 'XY', at: at2, origin: [5, 5], circle: 8 } }, { extrude: { id: 'ec', sketch: 'c', depth: 6, body: mode } }];
  for (const mode of ['merge', 'new']) {
    r = await ft(two(mode, 10));
    check(`円柱を板の上に載せる (body: ${mode}): 融合して 1 立体、体積 4000 + π×16×6`, !r.error && r.solids === 1 && near(r.volume, 4000 + Math.PI * 16 * 6), r.error || `${r.solids} 立体 / ${r.volume}`);
  }
  // 穴: 面の高さの指定 {normal: +z, z: 10}、座標は部品の座標
  r = await ft([...base, { hole: { on: { normal: '+z', z: 40 }, at: [10, 15], diameter: 8 } }]);
  check('穴 φ8 を {normal: +z, z: 40} の面にあける: 体積 24000 − π×16×40', !r.error && near(r.volume, 24000 - Math.PI * 16 * 40), r.error || r.volume);

  // README の例
  const readme = await p.evaluate(async () => {
    const A = window.__cad;
    const spec = A.jsyaml.load(`features:
  - sketch: {id: base, plane: XY, at: 0, origin: [0, 0], rect: [80, 50], corner_radius: 5}
  - extrude: {id: body, sketch: base, depth: 12}
  - hole: {on: body.top, at: [15, 15], diameter: 6.6, cbore_d: 11, cbore_depth: 6.5}
  - chamfer: {edges: {of: top}, distance: 0.5}
  - cut: {sketch: {plane: XY, at: top, origin: [40, 25], slot: {width: 8, length: 28}}, direction: down, through: true}
`);
    try { const r = await A.kernel.call('buildFeatures', { parts: [{ key: null, features: A.parseFeatures(spec.features, 'features'), placements: null }] }); return r.parts[0]; } catch (e) { return { error: String(e.message || e) }; }
  });
  const slotV = ((28 - 8) * 8 + Math.PI * 16) * 12; // 長穴 (全長 28・幅 8) の貫通
  check('README の例が作れる: 外形 80 × 50 × 12、有効な 1 立体', !readme.error && readme.valid && readme.solids === 1 && near(readme.bbox[1][0], 80) && near(readme.bbox[1][2], 12), readme.error || '');
  check('README の例: 体積が、板 − 座ぐり穴 − 長穴 − 面取りの分だけ少ない', !readme.error && readme.volume < (80 * 50 - (4 - Math.PI) * 25) * 12 - slotV && readme.volume > (80 * 50 - (4 - Math.PI) * 25) * 12 - slotV - 1500, readme.error || readme.volume);

  /* ---- 書き方の誤り (エラー表示) ---- */
  const errCase = async (name, items, re) => { const x = await ft(items); check(`エラー: ${name}`, !!x.error && re.test(x.error), `(${(x.error || '成功してしまった').slice(0, 110)})`); };
  await errCase('面の名前が違う', [...base, { hole: { on: 'ue', at: [5, 5], diameter: 3 } }], /面の名前「ue」は top \/ bottom \/ front \/ back \/ left \/ right/);
  await errCase('id がない面', [...base, { hole: { on: 'x.top', at: [5, 5], diameter: 3 } }], /id「x」の押し出しがありません/);
  await errCase('スケッチがない', [{ extrude: { id: 'e', sketch: 'nothing', depth: 5 } }], /スケッチ「nothing」がありません/);
  await errCase('revolve はまだ使えない', [{ revolve: { id: 'r' } }], /revolve は、まだ使えません/);
  await errCase('id の重複', [{ sketch: { id: 'a', rect: [5, 5] } }, { sketch: { id: 'a', rect: [5, 5] } }], /id「a」が重複/);
  await errCase('辺が 0 本', [...base, { fillet: { edges: { type: 'circle' }, radius: 1 } }], /edges で選ばれた辺が 0 本でした/);
  await errCase('辺の数が expect と違う', [...base, { chamfer: { edges: { of: 'top', expect: 5 }, distance: 1 } }], /4 本です \(expect: 5\)/);
  await errCase('穴が下向きの面', [...base, { hole: { on: 'bottom', at: [5, 5], diameter: 3 } }], /上向き \(top など/);
  await errCase('穴が深すぎる', [...base, { hole: { on: 'top', at: [10, 15], diameter: 4, depth: 45 } }], /厚さ .* 以上です/);
  await errCase('押し出しがない', [{ sketch: { id: 's', rect: [5, 5] } }], /押し出し \(extrude\) が 1 つ以上必要/);
  await errCase('図形が 2 つ', [{ sketch: { id: 's', rect: [5, 5], circle: 3 } }], /図形は rect \/ circle \/ slot \/ polyline \/ polygon のうち 1 つだけ/);
  await errCase('フィレットが大きすぎる', [...base, { fillet: { edges: { parallel: 'z' }, radius: 50 } }], /features の 3 番目 \(fillet\): フィレットを付けられませんでした/);

  /* ---- 工程 1: 展開結果の表示 (読み取り専用) とコピー ---- */
  await p.click('#reset-text'); await p.waitForTimeout(900);
  await p.click('[data-step="1"]'); await p.waitForTimeout(500);
  check('工程1: features に展開した結果の欄がある (最初は閉じている)', (await p.isVisible('#ft-details > summary')) && !(await p.getAttribute('#ft-details', 'open') !== null));
  await p.click('#ft-details > summary'); await p.waitForTimeout(200);
  const txt = (await p.textContent('#ft-text')) || '';
  check('工程1: 展開結果が features: で始まり、sketch・extrude・hole を含む', /^features:\n/.test(txt) && /- sketch: \{id: base_sk/.test(txt) && /- extrude: \{id: base,/.test(txt) && /- hole: \{on: base\.top/.test(txt), `(${txt.slice(0, 60).replace(/\n/g, '/')})`);
  check('工程1: 面の向きの説明が出る', /front = 正面図で見える面 \(-y 側\)/.test((await p.textContent('#ft-details')) || ''));
  check('工程1: 読み取り専用 (入力欄ではない)', (await p.$('#ft-details textarea, #ft-details input')) === null);
  await p.click('[data-act="copy-features"]'); await p.waitForTimeout(300);
  check('工程1: コピーボタンで、展開結果がコピーされる', (await p.evaluate(() => window.__cad.lastCopied)) === txt && /コピーしました|コピーできませんでした/.test((await p.textContent('[data-act="copy-features"]')) || ''));
  // 展開結果をそのまま features: として読める (書き方の確認) → 今は図面につなげていないので、その旨のメッセージが出る
  await p.evaluate(async (t) => { const A = window.__cad; const spec = A.jsyaml.load(t); A.parseFeatures(spec.features, 'features'); }, txt);
  await p.fill('#editor', head.replace(/parts:\n$/, '') + txt + '\n'); await p.waitForTimeout(700);
  check('features: だけを書くと、書き方を確認したうえで、まだ図面につなげていないことを知らせる', /の書き方を確認しました/.test((await p.textContent('#error')) || '') && /parts: をお使いください/.test((await p.textContent('#error')) || ''), `(${((await p.textContent('#error')) || '').slice(0, 80)})`);

  console.log(`部品 ${parts} 件: 体積の差 最大 ${worstV.toExponential(2)} / 表面積の差 最大 ${worstA.toExponential(2)} / 形の差の体積比 最大 ${worstD.toExponential(2)}`);
  console.log('ERRORS', errs);
  await b.close();
})();
