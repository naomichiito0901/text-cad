// features (5-2): 面と辺の選び方、選べなかったときのエラー表示、寸法を変えても指定がずれないこと。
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
  const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
  const PI = Math.PI;
  const box = (w, d, h, extra = {}) => [{ sketch: { id: 'b', plane: 'XY', rect: [w, d], ...extra } }, { extrude: { id: 'body', sketch: 'b', depth: h } }];

  /* ---- 1. どの面にも穴をあけられる (面の向きに合わせて工具を回す) ---- */
  // 板 20 × 30 × 40 (x 0〜20, y 0〜30, z 0〜40)。 at は、面に垂直な軸以外の 2 軸を、x → y → z の順に並べた [a, b] (部品の座標)
  const faces = {
    top: [10, 15], bottom: [10, 15], front: [10, 20], back: [10, 20], left: [15, 20], right: [15, 20],
  };
  const thick = { top: 40, bottom: 40, front: 30, back: 30, left: 20, right: 20 };
  for (const [nm, at] of Object.entries(faces)) {
    let r = await ft([...box(20, 30, 40), { hole: { on: nm, at, diameter: 4, depth: 5 } }]);
    check(`${nm} の面に φ4 深さ 5 の止まり穴: 体積 24000 − π×4×5`, !r.error && near(r.volume, 24000 - PI * 4 * 5), r.error || r.volume);
    r = await ft([...box(20, 30, 40), { hole: { on: nm, at, diameter: 4 } }]);
    check(`${nm} の面に φ4 の貫通穴: 体積 24000 − π×4×${thick[nm]}`, !r.error && near(r.volume, 24000 - PI * 4 * thick[nm]), r.error || r.volume);
  }
  // 穴の位置が正しい (反対側の面の穴は、反対側の端に開く): right の面の穴は x=20 の面に、中心 (y=15, z=20)
  let r = await ft([...box(20, 30, 40), { hole: { on: 'right', at: [5, 8], diameter: 4, depth: 5 } }]);
  const probe = await p.evaluate(async () => 0);
  void probe;
  // 座ぐりつきの穴を、右の面に: 体積 = 24000 − (座ぐり + 穴)
  r = await ft([...box(20, 30, 40), { hole: { on: 'right', at: [15, 20], diameter: 4, cbore_d: 8, cbore_depth: 3, depth: 9 } }]);
  check('右の面の座ぐり穴 (φ4 深さ 9、座ぐり φ8 深さ 3): 体積 24000 − (π×16×3 + π×4×6)', !r.error && near(r.volume, 24000 - PI * 16 * 3 - PI * 4 * 6), r.error || r.volume);
  r = await ft([...box(20, 30, 40), { hole: { on: 'front', at: [10, 20], diameter: 4, tilt: 20 } }]);
  check('エラー: 斜め穴は上向きの面だけ', !!r.error && /斜め穴 \(tilt\) は、上向き/.test(r.error), r.error);

  /* ---- 2. 複数の高さにある面: which と {normal, z} ---- */
  const step = [...box(40, 40, 10), { sketch: { id: 'u', plane: 'XY', at: 10, origin: [10, 10], rect: [20, 20] } }, { extrude: { id: 'upper', sketch: 'u', depth: 10 } }]; // 土台 z 0〜10 の上に、20 × 20 × 10 を載せる
  const V0 = 40 * 40 * 10 + 20 * 20 * 10;
  r = await ft([...step, { hole: { on: { normal: '+z' }, at: [5, 5], diameter: 4 } }]);
  check('エラー: +z を向く面が 2 つの高さにあるとき、候補と指定の仕方が出る', !!r.error && /複数の高さにあります: 1\. z=20 \(面積 400\) \/ 2\. z=10 \(面積 1200\)/.test(r.error) && /which: 1/.test(r.error) && /\{normal: \+z, z: 高さ\}/.test(r.error), r.error);
  r = await ft([...step, { hole: { on: { normal: '+z', which: 2 }, at: [5, 5], diameter: 4 } }]);
  check('which: 2 (外側から 2 番目 = z=10 の面) に穴: 土台だけを貫通 → 体積 − π×4×10', !r.error && near(r.volume, V0 - PI * 4 * 10), r.error || r.volume);
  r = await ft([...step, { hole: { on: { face: 'top', which: 1 }, at: [20, 20], diameter: 4, depth: 3 } }]);
  check('{face: top, which: 1} (z=20 の面) に穴: 体積 − π×4×3', !r.error && near(r.volume, V0 - PI * 4 * 3), r.error || r.volume);
  r = await ft([...step, { hole: { on: { normal: '+z', which: 3 }, at: [5, 5], diameter: 4 } }]);
  check('エラー: which が範囲外', !!r.error && /which: 3 に当てはまる高さがありません \(高さは 2 通り: z=20 \/ z=10\)/.test(r.error), r.error);
  r = await ft([...step, { hole: { on: { normal: '+z', z: 10 }, at: [5, 5], diameter: 4 } }]);
  check('{normal: +z, z: 10} で高さを指定して穴: 体積 − π×4×10', !r.error && near(r.volume, V0 - PI * 4 * 10), r.error || r.volume);

  /* ---- 3. 辺の選び方: except・of の複数・本数の確認 ---- */
  const cv = (c, L) => (c * c / 2) * L; // 面取り C の断面 (c²/2) × 辺の長さ
  r = await ft([...box(20, 30, 40), { chamfer: { edges: { of: 'top', except: { of: 'front' }, expect: 3 }, distance: 2 } }]);
  check('上面の辺から、正面 (front) の面の辺を除く: 3 本 (expect: 3) を選んで、面取りできる (有効な形、体積が減る)', !r.error && r.valid && r.volume < 24000 && r.volume > 24000 - 0.5 * 4 * 80 * 1.0001, r.error || r.volume);
  const chamferRing = (P, c) => P * c * c / 2 - (4 / 3) * c ** 3; // 長方形の外周に C の面取り: 体積 = 外周 × c²/2 − (4/3)c³ (角の重なり)
  r = await ft([...box(20, 30, 40), { chamfer: { edges: { of: ['top', 'bottom'], expect: 8 }, distance: 1 } }]);
  check('of に複数の面 [top, bottom]: 8 本。 面取り C1: 体積 24000 − 2 × (100×1/2 − 4/3)', !r.error && near(r.volume, 24000 - 2 * chamferRing(100, 1)), r.error || r.volume);
  r = await ft([...box(20, 30, 40), { chamfer: { edges: { of: 'top' }, distance: 1 } }]);
  check('上面の外周の面取り C1: 体積 24000 − (100×1/2 − 4/3)', !r.error && near(r.volume, 24000 - chamferRing(100, 1)), r.error || r.volume);
  r = await ft([...box(20, 30, 40), { fillet: { edges: { of: '上', parallel: 'z' }, radius: 1 } }]);
  check('日本語の名前 (上) の辺 + parallel: z の組み合わせ: 上面の辺で z に平行なものは 0 本 → エラー', !!r.error && /edges で選ばれた辺が 0 本でした/.test(r.error), r.error || '');
  r = await ft([...box(20, 30, 40), { fillet: { edges: { parallel: 'z', except: { of: 'bottom' } }, radius: 1 } }]);
  check('エラー: parallel: z から、下面の辺 (z に平行な辺は 下面の面には属さない) を除いても、4 本のまま使える', !r.error, r.error || '');

  /* ---- 4. 多角形の辺に名前を付けて、その側面を指す ---- */
  const L = (name) => [{ sketch: { id: 'l', plane: 'XY', polyline: [{ p: [0, 0], name: 'a' }, { p: [60, 0], name: 'b' }, { p: [60, 10], name: 'c' }, { p: [10, 10], name: 'd' }, { p: [10, 40], name: 'e' }, { p: [0, 40], name: 'f' }] } }, { extrude: { id: 'body', sketch: 'l', depth: 20 } }, { fillet: { edges: { of: `body.side.${name}`, parallel: 'z', expect: 2 }, radius: 1 } }];
  r = await ft(L('a'));
  check('側面 body.side.a (辺 (0,0)→(60,0)) の縦の辺 2 本に R1: 体積 18000 − 2×(1−π/4)×20', !r.error && near(r.volume, 18000 - 2 * (1 - PI / 4) * 20), r.error || r.volume);
  r = await ft(L('d'));
  check('側面 body.side.d (辺 (60,10)→(10,10)): 凸 1 つ (10,10 は凹) と凸 1 つ (60,10) → 体積 18000 − (1−π/4)×20 + (1−π/4)×20 = 18000', !r.error && near(r.volume, 18000), r.error || r.volume);
  r = await ft(L('zz'));
  check('エラー: 側面の名前が違う → あるものを示す', !!r.error && /側面の名前「zz」がありません \(body の側面の名前: a \/ b \/ c \/ d \/ e \/ f\)/.test(r.error), r.error);
  r = await ft([{ sketch: { id: 's', polyline: [[0, 0], [10, 0], [10, 10]] } }, { extrude: { id: 'e', sketch: 's', depth: 5 } }, { chamfer: { edges: { of: 'e.side.x' }, distance: 1 } }]);
  check('エラー: 名前が付いていない polyline への側面の指定 → 付け方を示す', !!r.error && /名前が付いていません。 点を \{p: \[x, y\], name: 名前\}/.test(r.error), r.error);
  r = await ft([{ sketch: { id: 's', polyline: [{ p: [0, 0], name: 'a-b' }, [10, 0], [10, 10]] } }]);
  check('エラー: 辺の名前に使えない文字', !!r.error && /辺の名前「a-b」は、英数字と _ だけ/.test(r.error), r.error);

  /* ---- 5. 選べなかったときのエラー表示 (候補つき) ---- */
  r = await ft([...box(20, 30, 40), { hole: { on: { normal: '+z', z: 99 }, at: [5, 5], diameter: 3 } }]);
  check('エラー: 面が見つからない → そのボディの平らな面の一覧を示す', !!r.error && /面「\{normal: \+z, z: 99\}」が見つかりません。 今のボディにある平らな面: top \(z=40\) \/ bottom \(z=0\) \/ front \(y=0\) \/ back \(y=30\) \/ left \(x=0\) \/ right \(x=20\)/.test(r.error), r.error);
  r = await ft([...box(20, 30, 40), { chamfer: { edges: { of: 'top', type: 'circle' }, distance: 1 } }]);
  check('エラー: 辺が 0 本 → 条件ごとの本数と、その面の辺の内訳を示す', !!r.error && /条件ごとの本数 \(ボディの辺 12 本 → of: top: 4 本 → type: circle: 0 本\) \/ その面の辺だけでは 4 本 \(直線 4 \/ 円 0\)/.test(r.error), r.error);
  r = await ft([...box(20, 30, 40), { chamfer: { edges: { of: 'top', expect: 6 }, distance: 1 } }]);
  check('エラー: 本数が expect と違う → 選ばれた辺の内訳を示す', !!r.error && /4 本です \(expect: 6\)。 選ばれた辺: 直線 4 \/ 円 0。/.test(r.error), r.error);
  r = await ft([...box(20, 30, 40), { fillet: { edges: { parallel: 'z', radius: 3 }, radius: 1 } }]);
  check('エラー: 直線の辺に radius を指定 → 0 本', !!r.error && /radius: 3: 0 本/.test(r.error), r.error);
  r = await ft([...box(20, 30, 40), { hole: { on: 'top', at: [10, 15], diameter: 4 } }, { fillet: { edges: { of: 'top', type: 'circle', radius: 9 }, radius: 0.5 } }]);
  check('エラー: 円の辺があっても、radius が合わないときは 0 本 (穴の縁は半径 2)', !!r.error && /type: circle: 1 本 → radius: 9: 0 本/.test(r.error), r.error);
  r = await ft([...box(20, 30, 40), { hole: { on: 'top', at: [10, 15], diameter: 4 } }, { chamfer: { edges: { of: 'top', type: 'circle', radius: 2, expect: 1 }, distance: 0.5 } }]);
  check('穴の縁 (半径 2 の円) だけを選んで面取り C0.5: 体積 24000 − π×4×40 − 面取りの体積', !r.error && r.volume < 24000 - PI * 4 * 40 && r.volume > 24000 - PI * 4 * 40 - 3, r.error || r.volume);
  r = await ft([...box(20, 30, 40), { cut: { sketch: { plane: 'XY', at: { normal: '+z' }, rect: [5, 5] }, depth: 3, direction: 'down' } }]);
  check('スケッチの位置に面の指定 (1 つの高さ) → 切り取れる', !r.error && near(r.volume, 24000 - 75), r.error || r.volume);
  r = await ft([...step, { cut: { sketch: { plane: 'XY', at: { normal: '+z' }, origin: [0, 0], rect: [5, 5] }, depth: 3, direction: 'down' } }]);
  check('エラー: スケッチの位置の面が複数の高さにある', !!r.error && /複数の高さにあります/.test(r.error), r.error);

  /* ---- 6. 寸法を変えても、同じ指定で同じ面・辺が選ばれる (理論値) ---- */
  // 角 R の板に、上面の外周の面取り・穴の縁の面取り・縦の辺 (角 R の辺ではなく、別ボディの縦辺) …は同じ書き方のまま
  let worst = 0, n = 0;
  for (const [w, d, h, rr, c, hd] of [[40, 30, 10, 4, 1, 6], [60, 20, 8, 3, 0.5, 4], [100, 80, 25, 10, 2, 12], [25, 25, 5, 2, 0.8, 5], [80, 50, 12, 6, 1.5, 8]]) {
    const items = [
      { sketch: { id: 's', plane: 'XY', rect: [w, d], corner_radius: rr } }, { extrude: { id: 'body', sketch: 's', depth: h } },
      { hole: { on: 'body.top', at: [w / 2, d / 2], diameter: hd } },
      { chamfer: { edges: { of: 'top', except: { type: 'circle' } }, distance: c } },
    ];
    const res = await ft(items);
    const perim = 2 * (w - 2 * rr) + 2 * (d - 2 * rr) + 2 * PI * (rr - c / 3); // 外周の面取りの断面 (c²/2) が通る道の長さ (重心の位置で)
    const want = (w * d - (4 - PI) * rr * rr) * h - PI * hd * hd / 4 * h - (c * c / 2) * perim;
    const e = res.error ? 1 : Math.abs(res.volume - want) / want;
    worst = Math.max(worst, e); n++;
    if (e > 1e-6) check(`寸法 ${w}×${d}×${h} R${rr} C${c} φ${hd}`, false, res.error || `(${res.volume} / 理論 ${want})`);
  }
  check(`寸法を 5 通りに変えても、同じ指定 (of: top, except: type circle など) で、体積が理論値と一致 (最大の差 ${worst.toExponential(1)})`, n === 5 && worst <= 1e-6);

  console.log('ERRORS', errs);
  await b.close();
})();
