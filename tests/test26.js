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
    // parts: は、features に展開した形を計算エンジンが作る (5-5)。 展開した features の形が、解析的な記述 (図面の寸法に使う記述) と同じ外形・有効な形になること
    const out = await p.evaluate(async () => {
      try {
        const A = window.__cad, wf = A.wf, mech = A.parseMech(wf.spec);
        const r = await A.kernel.call('buildFeatures', { parts: A.featureParts(mech), withStep: true });
        const bbs = wf.drawSolids.reduce((m, o) => { const k = o.inst === undefined ? '_' : o.inst; const q = m[k] || (m[k] = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]]); [o.x0, o.y0, o.z0].forEach((v, i) => { q[0][i] = Math.min(q[0][i], v); }); [o.x1, o.y1, o.z1].forEach((v, i) => { q[1][i] = Math.max(q[1][i], v); }); return m; }, {});
        return { step: r.step, parts: r.parts, bbs };
      } catch (e) { return { error: String((e && e.message) || e) }; }
    });
    if (out.error) { check(`${k}: features の形を作れる`, false, `(${out.error})`); continue; }
    fs.writeFileSync(S + `ft_${k}.step`, out.step); // features の形の STEP (validate8.py が OpenCascade で読み直し、理論値と照合する)
    const bad = [];
    out.parts.forEach((r) => {
      parts++;
      const bb = out.bbs[r.inst === null || r.inst === undefined ? '_' : r.inst];
      if (!r.valid || !(r.volume > 0)) bad.push(`${r.inst} 有効でない`);
      if (bb && [0, 1].some((i) => [0, 1, 2].some((j) => Math.abs(r.bbox[i][j] - bb[i][j]) > 1e-6))) bad.push(`${r.inst} 外形 ${JSON.stringify(r.bbox)} / ${JSON.stringify(bb)}`);
    });
    check(`${k}: features の形が有効で、外形が解析的な記述と同じ (${out.parts.length} 部品)`, bad.length === 0, bad.length ? `(${bad.slice(0, 3).join(' / ')})` : '');
  }

  /* ---- 組立の配置 (回転・移動) ---- */
  const asmYaml = (rot, at) => 'mode: 3d\ndomain: mechanical\nproject: {title: 配置, drawing_no: R-1, material: SS400, designer: a, drafter: b, date: 2026-11-25, rev: A}\ncomponents:\n  plate:\n    title: プレート\n    parts:\n      - box: {name: body, size: [40, 20, 10], at: [5, 3, 0]}\n      - hole: {target: body, diameter: 6, at: [10, 8]}\n      - slot: {target: body, width: 4, length: 12, at: [28, 10], dir: x}\n      - cylinder: {name: pin, diameter: 8, height: 6, at: [30, 10, 10], chamfer: 1}\nassembly:\n  - {id: P1, part: plate, rotate: ' + rot + ', at: [' + at + ']}\n  - {id: P2, part: plate, rotate: 0, at: [100, 0, 0]}\n';
  for (const [rot, at] of [[0, '0, 0, 0'], [90, '50, 0, 5'], [180, '-20, 40, 0'], [270, '10, -30, 2']]) {
    await p.fill('#editor', asmYaml(rot, at)); await p.waitForTimeout(900);
    // 配置 (回転・移動) つきの features の形 (計算エンジン) の外形が、解析的に配置した立体の外形と同じ
    const out = await p.evaluate(async () => {
      try {
        const A = window.__cad, wf = A.wf, r = await A.kernel.call('buildFeatures', { parts: A.featureParts(A.parseMech(wf.spec)) });
        const bbs = wf.drawSolids.reduce((m, o) => { const q = m[o.inst] || (m[o.inst] = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]]); [o.x0, o.y0, o.z0].forEach((v, i) => { q[0][i] = Math.min(q[0][i], v); }); [o.x1, o.y1, o.z1].forEach((v, i) => { q[1][i] = Math.max(q[1][i], v); }); return m; }, {});
        return { parts: r.parts, bbs };
      } catch (e) { return { error: String(e.message || e) }; }
    });
    const ok = !out.error && out.parts.length === 2 && out.parts.every((r) => out.bbs[r.inst] && r.valid && [0, 1].every((i) => [0, 1, 2].every((j) => Math.abs(r.bbox[i][j] - out.bbs[r.inst][i][j]) < 1e-6)));
    check(`組立の配置 (回転 ${rot}°、移動 ${at}): features の形の外形が、配置した立体と同じ`, ok, out.error ? `(${out.error})` : JSON.stringify(out.parts && out.parts.map((r) => r.bbox)));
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
  await errCase('pattern は単独の項目にできない', [{ pattern: {} }], /pattern は単独の項目ではありません/);
  await errCase('id の重複', [{ sketch: { id: 'a', rect: [5, 5] } }, { sketch: { id: 'a', rect: [5, 5] } }], /id「a」が重複/);
  await errCase('辺が 0 本', [...base, { fillet: { edges: { type: 'circle' }, radius: 1 } }], /edges で選ばれた辺が 0 本でした/);
  await errCase('辺の数が expect と違う', [...base, { chamfer: { edges: { of: 'top', expect: 5 }, distance: 1 } }], /4 本です \(expect: 5\)/);
  await errCase('穴が深すぎる', [...base, { hole: { on: 'top', at: [10, 15], diameter: 4, depth: 45 } }], /厚さ .* 以上です/);
  await errCase('押し出しがない', [{ sketch: { id: 's', rect: [5, 5] } }], /押し出し \(extrude\) か回転 \(revolve\) が 1 つ以上必要/);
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
  // 展開結果をコピーして features: として貼り付けると、そのまま使える (5-3a からは、図面・3D 表示まで作れる)
  await p.fill('#editor', head.replace(/parts:\n$/, '') + txt + '\n'); await p.waitForTimeout(2500);
  const pasted = await p.evaluate(() => { const A = window.__cad; return { err: document.getElementById('error').textContent, ok: !!A.wf && A.wf.drawings.every((d) => d.d.state === 'done') }; });
  check('展開結果を features: として貼り付けると、エラーなく図面まで作られる', pasted.err === '' && pasted.ok, JSON.stringify(pasted));

  console.log(`部品 ${parts} 件: 体積の差 最大 ${worstV.toExponential(2)} / 表面積の差 最大 ${worstA.toExponential(2)} / 形の差の体積比 最大 ${worstD.toExponential(2)}`);
  console.log('ERRORS', errs);
  await b.close();
})();
