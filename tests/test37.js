// YAML の日本語化 (J-2a): 項目名の日本語の別名。 表の整合・英語だけの YAML は何も変わらない・英語を日本語に機械的に直しても同じ内容 (同じハッシュ)・
// 英語と日本語の乱数の混在 (シード固定)・同じ項目の二重指定のエラー・画面 (2D/3D ボタン・日本語のサンプルで図面が出る)。
const { launch } = require('./browser');
const { cases } = require('./cases');
const path = require('path');

const FEAT_RICH = `mode: 3d
domain: mechanical
project: {title: 検証, drawing_no: J-1, material: SS400, designer: a, drafter: b, date: 2026-11-25, rev: A, paper: A3, scale: auto, standard: JIS B 0001, notes: [a, b]}
features:
  - sketch: {id: b, plane: XY, at: 0, origin: [0, 0], rect: [100, 100], corner_radius: 5}
  - extrude: {id: body, sketch: b, depth: 10}
  - hole: {on: top, at: [70, 50], diameter: 6, through: true, pattern: {circular: {count: 6, center: [50, 50]}}}
  - hole: {on: body.top, at: [10, 10], diameter: 5, depth: 4, pattern: {linear: {count: 2, pitch: [10, 0]}}}
  - cut: {sketch: {plane: XY, at: top, origin: [40, 25], slot: {width: 8, length: 28, dir: x}}, direction: down, through: true}
  - cut: {sketch: {plane: XY, at: top, origin: [20, 80], polygon: {sides: 6, diameter: 12}}, depth: 3, target: all}
  - extrude: {sketch: {plane: XY, at: top, origin: [60, 60], polyline: [[0, 0], [10, 0], {p: [10, 10], name: e}]}, depth: 5, mode: add, body: merge, tol: h7, finish: Ra 1.6}
  - fillet: {edges: {parallel: z, except: {of: top}, expect: 4}, radius: 2}
  - chamfer: {edges: {of: [top, {face: bottom, which: 1}], type: line}, distance: 0.5}
  - sketch: {id: p, plane: XZ, polyline: [[0, 0], [20, 0], [20, 10], [12, 10], [12, 40], [0, 40]]}
  - revolve: {id: shaft, sketch: p, body: new, center: [50, 50], axis: z, angle: 360}
dim:
  - {from: body.left, to: body.right, text: "100 ±0.1", tol: x, ref: true}
`;
const ARCH = `mode: 2d
domain: architecture
project: {title: 建築, drawing_no: A-1, material: 木造, rev: A}
thickness: 200
height: 2400
floor: true
text_height: 250
walls:
  - [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]
  - {from: [3000, 0], to: [3000, 4000], thickness: 100}
  - wall: {from: [0, 2000], to: [1000, 2000]}
doors:
  - {wall: 1, position: 1000, width: 900, height: 2000, hinge: end, swing: right}
windows:
  - {wall: 3, position: 300, width: 2400, sill: 900, height: 1200}
rooms:
  - {name: リビング, at: [1500, 2000]}
`;
const ELEC = `mode: 2d
domain: electrical
text_height: 10
parts:
  - {id: V1, type: battery, value: 5V, at: [0, 0]}
  - {id: R1, type: resistor, value: 330}
  - {id: D1, type: led, value: Red}
wires:
  - [V1.+, R1.1]
  - {from: R1.2, to: D1.A, route: top}
  - [D1.K, V1.-]
`;
const ASM = (s) => s.assembly;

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

  /* ---- 1. 表の整合 ---- */
  const integ = await p.evaluate(() => {
    const A = window.__cad, T = A.NAME_TABLES, bad = [];
    const ja = (s) => /[^\x00-\x7f]/.test(s);
    Object.keys(T).forEach((t) => {
      const en = new Set(), jp = new Set();
      T[t].forEach((r) => {
        if (r.length !== 4) bad.push(`${t}: 行の形が違う ${r[0]}`);
        if (en.has(r[0])) bad.push(`${t}: 英語名の重複 ${r[0]}`); en.add(r[0]);
        if (jp.has(r[1])) bad.push(`${t}: 日本語名の重複 ${r[1]}`); jp.add(r[1]);
        if (!ja(r[1])) bad.push(`${t}: ${r[1]} に日本語が含まれない`);
        if (/[:#\[\]{},\s]/.test(r[1])) bad.push(`${t}: ${r[1]} に YAML の記号か空白が含まれる`);
      });
      T[t].forEach((r) => { if (en.has(r[1])) bad.push(`${t}: 日本語名 ${r[1]} が、同じ場所の英語名と同じ`); });
    });
    // 最上位の表は、共通 (mode / domain / project / dimensions) と合わせて重ならない
    ['mech_top', 'arch_top', 'elec_top'].forEach((t) => T[t].forEach((r) => T.common.forEach((c) => { if (r[0] === c[0] || r[1] === c[1]) bad.push(`${t} と common が重なる: ${r[0]}/${r[1]}`); })));
    // グラフが使う表は、すべて存在する。 表は、すべてどこかで使われる
    const used = new Set(['common']);
    const seen = new Set();
    const visit = (n) => { if (!n || seen.has(n)) return; seen.add(n); if (n.names) { if (!T[n.names]) bad.push(`表がない: ${n.names}`); used.add(n.names); } Object.values(n.kids || {}).forEach(visit); Object.values(n.kinds || {}).forEach(visit); visit(n.item); visit(n.val); };
    Object.values(A.NAME_GRAPH).forEach(visit);
    Object.keys(T).forEach((t) => { if (!used.has(t)) bad.push(`使われていない表: ${t}`); });
    // 種類の表 (kinds) の英語名は、すべて子の指定を持つ
    seen.forEach((n) => { if (n.t === 'kinds') T[n.names].forEach((r) => { if (!n.kinds[r[0]]) bad.push(`${n.names}: ${r[0]} の中身の指定がない`); }); });
    return bad;
  });
  check('表の整合: 重複なし・日本語を含む・同じ場所の英語名と別・最上位が共通と重ならない・グラフの表がすべてあり、使われている', integ.length === 0, integ.join(' | '));

  /* ---- 2. 英語だけの YAML は、読み替えで何も変わらない (同じオブジェクト) ---- */
  const base = await p.evaluate(() => window.__cad.samples);
  const all = { ...cases, ...Object.fromEntries(Object.entries(base).map(([k, v]) => [`sample-${k}`, v])), feat: FEAT_RICH, arch: ARCH, elec: ELEC };
  const sam2 = await p.evaluate(() => { const S = window.__cad.samples; return { elecSample: null }; });
  const ident = await p.evaluate((all) => Object.entries(all).filter(([k, t]) => { const A = window.__cad, o = A.jsyaml.load(t); return A.normalizeSpec(o) !== o; }).map(([k]) => k), all);
  check(`英語だけの YAML (${Object.keys(all).length} 例) は、読み替えで同じオブジェクトのまま`, ident.length === 0, ident.join(','));

  /* ---- 3. 表にない項目名がない (使われているすべての項目名が表にある) ---- */
  const unknown = await p.evaluate((all) => {
    const A = window.__cad, out = [];
    // 英語名を、表にある英語名かどうか確かめる。 表にない名前を集める (値の中の自由なキー・map のキーは対象外)
    const T = A.NAME_TABLES;
    const tbl = (n, top) => { const s = new Set(T[n.names].map((r) => r[0])); if (top) T.common.forEach((r) => s.add(r[0])); return s; };
    const walk = (n, v, path, top) => {
      if (!n) return;
      if (n.t === 'list') { if (Array.isArray(v)) v.forEach((x, i) => walk(n.item, x, `${path}[${i}]`)); return; }
      if (n.t === 'map') { if (v && typeof v === 'object') Object.keys(v).forEach((k) => walk(n.val, v[k], `${path}.${k}`)); return; }
      if (!v || typeof v !== 'object' || Array.isArray(v)) return;
      const s = tbl(n, top);
      Object.keys(v).forEach((k) => {
        if (!s.has(k)) out.push(`${path}.${k}`);
        else if (n.t === 'kinds') walk(n.kinds[k], v[k], `${path}.${k}`);
        else if (n.kids[k]) walk(n.kids[k], v[k], `${path}.${k}`);
      });
    };
    Object.entries(all).forEach(([k, t]) => { const o = A.jsyaml.load(t); walk(A.NAME_GRAPH[String(o.domain)] || A.NAME_GRAPH.mechanical, o, k, true); });
    return out;
  }, all);
  check('使われているすべての項目名が、場所ごとの表にある', unknown.length === 0, unknown.slice(0, 8).join(' | '));

  /* ---- 4. 機械的に日本語へ直した YAML は、元と同じ内容・同じハッシュ。 英語と日本語の乱数の混在 300 通り (シード固定) ---- */
  const conv = await p.evaluate((all) => {
    const A = window.__cad, T = A.NAME_TABLES;
    const mul = (a) => () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const toJa = (n, v, top, rnd) => {
      if (!n) return v;
      if (n.t === 'list') return Array.isArray(v) ? v.map((x) => toJa(n.item, x, false, rnd)) : v;
      if (n.t === 'map') { if (!v || typeof v !== 'object') return v; const o = {}; Object.keys(v).forEach((k) => { o[k] = toJa(n.val, v[k], false, rnd); }); return o; }
      if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
      const rows = T[n.names].concat(top ? T.common : []), m = new Map(rows.map((r) => [r[0], r[1]]));
      const o = {};
      Object.keys(v).forEach((k) => {
        const nk = m.has(k) && rnd() < 1 ? m.get(k) : k;
        const sub = n.t === 'kinds' ? n.kinds[k] : (n.kids || {})[k];
        o[nk] = toJa(sub, v[k], false, rnd);
      });
      return o;
    };
    const res = { n: 0, bad: [], hashBad: [], err: [] };
    const run = (name, t, rate, seed) => {
      const rr = mul(seed), o = A.jsyaml.load(t), root = A.NAME_GRAPH[String(o.domain)] || A.NAME_GRAPH.mechanical;
      const ja = toJa(root, o, true, () => (rr() < rate ? 0 : 2));  // rnd() < 1 → 変換する。 変換しない場合は 2
      const txt = A.jsyaml.dump(ja, { lineWidth: -1 });
      let n;
      try { n = A.loadSpec(txt); } catch (e) { res.err.push(`${name}: ${e.message}`); return; }
      res.n++;
      if (JSON.stringify(n) !== JSON.stringify(o)) res.bad.push(`${name}(seed ${seed})`);
      else if (A.hashSpec(n) !== A.hashSpec(o)) res.hashBad.push(name);
      if (rate === 1 && !/[^\x00-\x7f]/.test(Object.keys(ja).join(''))) res.err.push(`${name}: 日本語に直っていない`);
    };
    Object.entries(all).forEach(([k, t]) => { run(k, t, 1, 1); });
    let seed = 20261203;
    const names = Object.keys(all);
    for (let i = 0; i < 300; i++) { const k = names[i % names.length]; run(k, all[k], 0.5, seed++); }
    return res;
  }, all);
  check(`すべて日本語に直した YAML (${Object.keys(all).length} 例) と、英日の混在 300 通り (シード 20261203〜) が、元と同じ内容`, conv.bad.length === 0 && conv.err.length === 0 && conv.n === Object.keys(all).length + 300, `読めた ${conv.n} / 違い ${conv.bad.join(',')} / エラー ${conv.err.slice(0, 3).join(' | ')}`);
  check('ハッシュも、元と同じ (項目名の言語に依存しない)', conv.hashBad.length === 0, conv.hashBad.join(','));

  /* ---- 5. 同じ項目の二重指定はエラー ---- */
  const dup = await p.evaluate(() => {
    const A = window.__cad, r = {};
    const t = (s) => { try { A.loadSpec(s); return ''; } catch (e) { return e.message; } };
    r.hole = t('domain: mechanical\nparts:\n  - box: {name: p, size: [10, 10, 10]}\n  - hole: {target: p, 直径: 4, diameter: 4, at: [5, 5]}\n');
    r.top = t('domain: mechanical\n分野: mechanical\n');
    r.yamlDup = t('domain: mechanical\nparts:\n  - box: {name: p, size: [10, 10, 10]}\n  - 穴: {対象: p, 直径: 4, 直径: 5, at: [5, 5]}\n');
    return r;
  });
  check('同じ場所に 直径 と diameter を書くとエラー (両方の名前が出る)', /直径/.test(dup.hole) && /diameter/.test(dup.hole) && /parts の 2 番目/.test(dup.hole), dup.hole);
  check('最上位の 分野 と domain の二重指定もエラー', /分野/.test(dup.top) && /domain/.test(dup.top), dup.top);
  check('同じ名前を 2 回書く (直径 を 2 つ) は、YAML の読み込みの段階でエラーになる (あとの値で黙って上書きしない)', dup.yamlDup !== '', dup.yamlDup.slice(0, 80));

  /* ---- 6. 画面: 日本語の項目名で書いた YAML が図面になる。 2D/3D ボタン (表示:) ---- */
  const jaDoc = `表示: 3d
分野: mechanical
案件:
  図名: 日本語の項目名
  図番: J-001
  材質: SS400
  設計者: 設計者A
  作図者: 作図者A
  作成日: 2026-11-25
  納期: 2026-12-10
  用紙: A3
  図面規格: JIS B 0001
  普通公差: JIS B 0405 中級
  表面粗さ: Ra 6.3
  版: A
部品:
  - 直方体: {名前: base, 大きさ: [100, 50, 10], 仕上げ: Ra 1.6}
  - 穴: {対象: base, 直径: 8, 位置: [20, 25], はめあい: H7}
`;
  await p.fill('#editor', jaDoc); await p.waitForTimeout(3000);
  const err1 = (await p.textContent('#error').catch(() => '')) || '';
  const hasScene = await p.evaluate(() => !!(window.__cad.cur && window.__cad.cur.mode));
  check('日本語の項目名の YAML (表示: 3d / 分野 / 案件 / 部品 / 直方体 / 穴) で、エラーなく図面が出る', !err1.trim() && hasScene, err1.slice(0, 120));
  await p.evaluate(() => document.querySelector('[data-mode="2d"]').click()); await p.waitForTimeout(1500);
  const txt2 = await p.inputValue('#editor');
  check('2D ボタンは、「表示:」の行を書き換える (mode: の行を足さない)', /^表示: 2d$/m.test(txt2) && !/^mode:/m.test(txt2), txt2.slice(0, 30));
  const mode2 = await p.evaluate(() => window.__cad.cur.mode);
  check('書き換えたあと、2D で表示される', mode2 === '2d');
  await p.fill('#editor', jaDoc.replace('表示: 3d\n', '')); await p.waitForTimeout(800);
  await p.evaluate(() => document.querySelector('[data-mode="3d"]').click()); await p.waitForTimeout(1500);
  check('表示の行がないとき、日本語の文書には「表示:」の行を足す', /^表示: 3d\n/.test(await p.inputValue('#editor')));

  console.log('ERRORS', errs);
  await b.close();
  process.exit(errs.length ? 1 : 0);
})();
