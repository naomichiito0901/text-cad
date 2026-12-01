// ブランチ (4-3): 3D 差分 (計算エンジンの A−B・B−A・A∩B) と、項目の差 (どの feature・project の項目が変わったか)。
// 理論値: 穴径の変更・板厚の変更・穴の移動・組立の部品の移動/削除で、除去・追加の体積を式で求めて照合する。
const { launch } = require('./browser');
const path = require('path');

const PI = Math.PI;
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
const PROJECT = `mode: 3d
domain: mechanical
project:
  title: 差分テスト
  drawing_no: DF-001
  material: SS400
  designer: 設計者A
  drafter: 作図者A
  date: 2026-11-25
  due: 2026-12-10
  paper: A3
  standard: JIS B 0001
  general_tolerance: JIS B 0405 中級
  finish: Ra 6.3
  rev: A
`;
const plate = ({ depth = 10, d = 6.6, at = [50, 25], title = '差分テスト' } = {}) => `${PROJECT.replace('差分テスト', title)}features:
  - sketch: {id: base, plane: XY, at: 0, origin: [0, 0], rect: [100, 50]}
  - extrude: {id: body, sketch: base, depth: ${depth}}
  - hole: {id: h1, on: body.top, at: [${at.join(', ')}], diameter: ${d}, through: true}
`;

(async () => {
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });
  const diff = (a, bb) => p.evaluate(async ({ a, bb }) => { const A = window.__cad; return (await A.kernel.call('diffModels', { a: A.repoApi.modelOfText(a), b: A.repoApi.modelOfText(bb), mesh: false })).parts; }, { a, bb });
  const sum = (x) => (x ? x.volume : 0);

  /* ---- 1. 同じ内容 → 差なし ---- */
  let r = await diff(plate(), plate());
  check('同じ内容: 差なし (除去・追加・体積の差がない)', r.length === 1 && r[0].status === 'same' && !r[0].removed && !r[0].added, JSON.stringify(r.map((x) => x.status)));

  /* ---- 2. 穴径 6.6 → 7.0 (貫通): 除去 = π(3.5²−3.3²)×10、追加 = 0 ---- */
  r = (await diff(plate(), plate({ d: 7.0 })))[0];
  const ring = PI * (3.5 * 3.5 - 3.3 * 3.3) * 10;
  check('穴径 6.6→7.0: 除去 = π(3.5²−3.3²)×10、追加なし', r.status === 'changed' && near(sum(r.removed), ring, 1e-5) && !r.added, `${sum(r.removed)} / ${ring}`);
  const vA = 5000 * 10 - PI * 3.3 * 3.3 * 10, vB = 5000 * 10 - PI * 3.5 * 3.5 * 10;
  check('もと・新しい方の体積が、式 (100×50×10 − π r² ×10) と一致', near(r.a.volume, vA, 1e-6) && near(r.b.volume, vB, 1e-6), `${r.a.volume} / ${vA}`);
  check('恒等式: もとの体積 = 共通 + 除去、新しい体積 = 共通 + 追加', near(r.a.volume, sum(r.common) + sum(r.removed), 1e-6) && near(r.b.volume, sum(r.common) + sum(r.added), 1e-6));
  // 逆向き (7.0 → 6.6) は、除去と追加が入れ替わる
  const rev = (await diff(plate({ d: 7.0 }), plate()))[0];
  check('逆向き (7.0→6.6): 追加 = 同じ体積、除去なし', near(sum(rev.added), ring, 1e-5) && !rev.removed);

  /* ---- 3. 板厚 10 → 12: 追加 = 100×50×2 − π×3.3²×2 (貫通穴の分を引く) ---- */
  r = (await diff(plate(), plate({ depth: 12 })))[0];
  const layer = 5000 * 2 - PI * 3.3 * 3.3 * 2;
  check('板厚 10→12: 追加 = 100×50×2 − π×3.3²×2、除去なし', near(sum(r.added), layer, 1e-6) && !r.removed, `${sum(r.added)} / ${layer}`);
  check('外形の変化: 高さ 10 → 12 (bbox)', near(r.a.bbox[1][2] - r.a.bbox[0][2], 10) && near(r.b.bbox[1][2] - r.b.bbox[0][2], 12));

  /* ---- 4. 穴を [50,25] → [60,25] (間隔 10 > 直径 6.6 で重ならない): 除去 = 追加 = π×3.3²×10 ---- */
  r = (await diff(plate(), plate({ at: [60, 25] })))[0];
  const hole = PI * 3.3 * 3.3 * 10;
  check('穴の移動 (重ならない): 除去 = 追加 = π×3.3²×10', near(sum(r.removed), hole, 1e-6) && near(sum(r.added), hole, 1e-6) && near(r.a.volume, r.b.volume, 1e-9), `${sum(r.removed)} / ${sum(r.added)} / ${hole}`);
  // 重なる移動 [50,25] → [53,25] (間隔 3 < 6.6): 重なりは円の交わり (レンズ) の面積 × 10
  r = (await diff(plate(), plate({ at: [53, 25] })))[0];
  const R = 3.3, dd = 3, lens = 2 * R * R * Math.acos(dd / (2 * R)) - (dd / 2) * Math.sqrt(4 * R * R - dd * dd);
  const expectMoved = (PI * R * R - lens) * 10;
  check('穴の移動 (重なる): 除去 = 追加 = (円の面積 − レンズ) ×10', near(sum(r.removed), expectMoved, 1e-4) && near(sum(r.added), expectMoved, 1e-4), `${sum(r.removed)} / ${expectMoved}`);

  /* ---- 5. 組立: 部品の移動・削除 ---- */
  const asm = await p.evaluate(() => window.__cad.samples.assembly);
  const moved = asm.replace('- {id: A2, part: pin, at: [20, 25, -5]}', '- {id: A2, part: pin, at: [20, 25, 5]}');
  const deleted = asm.replace(/\n\s*- \{id: A3, part: pin, at: \[80, 25, -5\]\}/, '');
  check('組立のサンプルを編集できた', moved !== asm && deleted !== asm && !/id: A3/.test(deleted));
  let ra = await diff(asm, moved);
  const pinR = 7.99 / 2, pinPart = (x) => x.find((q) => q.key === 'A2');
  check('組立: ピン A2 を 10 mm 動かす → A2 だけが「変更」、ほかは差なし', ra.filter((x) => x.status === 'changed').map((x) => x.key).join() === 'A2' && ra.filter((x) => x.status === 'same').length === ra.length - 1, ra.map((x) => x.key + ':' + x.status).join());
  check('組立: A2 の除去 = 追加 = π×(7.99/2)²×10', near(sum(pinPart(ra).removed), PI * pinR * pinR * 10, 1e-6) && near(sum(pinPart(ra).added), PI * pinR * pinR * 10, 1e-6));
  ra = await diff(asm, deleted);
  const a3 = ra.find((x) => x.key === 'A3');
  check('組立: A3 を消す → A3 が「削除された部品」、除去 = π×(7.99/2)²×20 (全体)', a3 && a3.status === 'removed' && near(sum(a3.removed), PI * pinR * pinR * 20, 1e-6) && ra.filter((x) => x.status === 'same').length === ra.length - 1);
  ra = await diff(deleted, asm);
  check('組立: A3 を足す → 「追加された部品」', ra.find((x) => x.key === 'A3').status === 'added');

  /* ---- 6. 項目の差 (YAML): どの feature・project の項目が変わったか ---- */
  const sc = await p.evaluate(({ a, bb }) => { const A = window.__cad; return A.repoApi.specChanges(A.jsyaml.load(a), A.jsyaml.load(bb)); }, { a: plate(), bb: plate({ d: 7, title: '差分テスト改' }) });
  check('項目の差: project.title と hole「h1」の変更だけが出る', sc.project.length === 1 && sc.project[0].key === 'title' && sc.features.length === 1 && sc.features[0].ref === 'h1' && sc.features[0].change === 'changed', JSON.stringify(sc));
  const sc2 = await p.evaluate(({ a, bb }) => { const A = window.__cad; return A.repoApi.specChanges(A.jsyaml.load(a), A.jsyaml.load(bb)); }, { a: plate(), bb: plate() + '  - chamfer: {edges: {of: top}, distance: 0.5}\n' });
  check('項目の差: 追加された面取り (id なし) は「chamfer#1 が追加」', sc2.features.length === 1 && sc2.features[0].ref === 'chamfer#1' && sc2.features[0].change === 'added', JSON.stringify(sc2));

  /* ---- 7. 画面: 履歴の版との差分・ブランチとの差分・3D 表示 ---- */
  await p.click('[data-step="2"]');
  await p.fill('#editor', plate()); await p.waitForTimeout(800);
  await p.click('#branch-open');          // ここで、最初の版 (穴径 6.6) ができる
  await p.click('#br-close');
  await p.fill('#editor', plate({ d: 7.4 })); await p.waitForTimeout(800);
  await p.click('#branch-open');
  await p.click('#br-log tr:nth-child(2) [data-bact="diff"]');
  await p.waitForSelector('#br-diff-parts', { timeout: 60000 });
  const row = await p.textContent('#br-diff-parts tr[data-part]');
  const items = await p.textContent('#br-diff-items');
  check('履歴の版との差分: 部品の表が出る (状態「変更」)', /変更/.test(row), row.slice(0, 120));
  check('履歴の版との差分: 項目の表に hole「h1」が出る', /hole/.test(items) && /h1/.test(items) && /変更/.test(items), items.slice(0, 120));
  const ring2 = PI * (3.7 * 3.7 - 3.3 * 3.3) * 10;
  check('画面の除去の体積は、式 π(3.7²−3.3²)×10', row.includes(ring2.toFixed(1)), `${ring2.toFixed(1)} / ${row}`);
  await p.click('#br-diff3d');
  await p.waitForTimeout(800);
  check('「3D で見る」でダイアログが閉じる', !(await p.isVisible('#branches')));

  console.log('ERRORS', errs);
  await b.close();
})();
