// 計算エンジン (OpenCascade WASM + replicad) を動かす Web Worker。
// このファイルは文字列として index.html に埋め込まれ、Blob から Worker として起動される。
// (file:// でも動くよう、別ファイルの Worker は使わない)
// Worker を作れない環境 (Safari の file://) では、この全体を関数として同じスレッドで実行する。
// そのため `self` だけを使い、`self.replicad` のような Worker 固有の参照は避ける。
//
// メッセージ:
//   main → worker  {type:'init', wasm: ArrayBuffer, glue: string, replicad: string}
//   main → worker  {type:'call', id, op, args}
//   worker → main  {type:'progress', stage}
//   worker → main  {type:'ready'} / {type:'fail', error}
//   worker → main  {type:'result', id, ok, result | error}
'use strict';

const post = (m, tr) => self.postMessage(m, tr || []);

// WASM は gzip で配る。 先頭の 2 バイトで見分け、サーバーが既に展開して返した場合 (生の WASM) もそのまま使う
async function gunzipIfNeeded(buf) {
  const h = new Uint8Array(buf, 0, 4);
  if (h[0] === 0x1f && h[1] === 0x8b) {
    const ds = new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip')));
    return new Uint8Array(await ds.arrayBuffer());
  }
  return new Uint8Array(buf);
}

let R = null; // replicad

// ---- 形状の生成 ----------------------------------------------------------------
// main スレッドの kernelModelOf() が作った記述 (箱・円柱・穴・長穴) から、replicad の立体を作る。
const M = 1; // 穴の工具を材料の外へはみ出させる量 (mm)

// STEP は ASCII のみ。 日本語などの名前は \X2\....\X0\ に直す
function stepAscii(text) {
  let out = '', buf = '';
  const flush = () => { if (buf) { out += `\\X2\\${buf}\\X0\\`; buf = ''; } };
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c < 0x80) { flush(); out += ch; } else if (c <= 0xffff) buf += c.toString(16).toUpperCase().padStart(4, '0'); else buf += '003F';
  }
  flush();
  return out;
}

function dedupe(pts) {
  return pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 1e-9);
}

// 止まり・座ぐり・皿穴・貫通の穴: 断面 (半径, 高さ) を Z 軸まわりに回した工具
function revCutter(h, zTop, zBot) {
  const { pts, through } = h;
  const P = [[0, zTop + M], [pts[0].r, zTop + M]];
  pts.forEach((q) => P.push([q.r, q.z]));
  const last = pts[pts.length - 1];
  if (through) P.push([last.r, zBot - M], [0, zBot - M]); else P.push([0, last.z]);
  const q = dedupe(P);
  let pen = R.draw(q[0]);
  for (let i = 1; i < q.length; i++) pen = pen.lineTo(q[i]);
  return pen.close().sketchOnPlane('XZ').revolve([0, 0, 1]).translate(h.x, h.y, 0);
}

// 斜め穴: 上面の中心 (x,y) から下へ向かって dir の向きに angle 度傾く円柱
function tiltCutter(t, zTop, zBot) {
  const th = (t.angle * Math.PI) / 180, H = zTop - zBot, r = t.d / 2;
  const L = H / Math.cos(th) + 2 * (r * Math.tan(th) + 2 * M);
  const zc = (zTop + zBot) / 2, k = (zTop - zc) * Math.tan(th);
  return R.drawCircle(r).sketchOnPlane('XY', -L / 2).extrude(L)
    .rotate(t.angle, [0, 0, 0], [t.dir[1], -t.dir[0], 0])
    .translate(t.x + t.dir[0] * k, t.y + t.dir[1] * k, zc);
}

function makeSolid(m) { // features の部品 (形は、部品全体で 1 つ)
  return placeShape(evalFeatures(m.features), m.placement);
}

// 部品 (組立では inst が同じ立体のまとまり。単品モードは全体で 1 つ) ごとに、立体を 1 つに融合する。
// 面で接しているだけの立体 (板の上面に載せたボスなど) も、つながっているものとして融合する。
// 離れていて融合できない立体が部品にあるとき、融合した結果は複数の立体を持つ (別の立体のまま出力する)。
function partGroups(model) {
  const groups = new Map();
  model.forEach((m, i) => {
    const key = m.inst !== undefined ? 'inst:' + m.inst : 'single';
    if (!groups.has(key)) groups.set(key, { inst: m.inst, idx: [] });
    groups.get(key).idx.push(i);
  });
  return [...groups.values()].map((g) => {
    const names = g.idx.map((i) => model[i].name);
    // 部品の名前: メインスレッドが付けた表示名 (YAML の部品名・title)。 無ければ、組立は配置の id、単品は立体の名前をつなぐ
    const label = model[g.idx[0]].part, stepName = model[g.idx[0]].stepName;
    const name = label || (g.inst !== undefined ? String(g.inst) : names.length <= 3 ? names.join('+') : `${names[0]} 他${names.length - 1}`);
    return { name, stepName: stepName || name, key: g.inst !== undefined ? g.inst : null, idx: g.idx, members: names };
  });
}
// test: テスト用の指定 ({ failFuse: true } で融合を失敗させ、失敗の理由の表示を確かめる)
function fuseParts(model, shapes, test) {
  return partGroups(model).map((g) => {
    let shape = shapes[g.idx[0]];
    try {
      if (test && test.failFuse) throw new Error('テスト用に失敗させました');
      for (const i of g.idx.slice(1)) shape = shape.fuse(shapes[i]);
    } catch (e) {
      throw new Error(`部品「${g.name}」の立体を融合できませんでした (${(e && e.message) || e})`);
    }
    return { name: g.name, stepName: g.stepName, key: g.key, members: g.members, idx: g.idx, shape, solids: shape.solids.length };
  });
}

// STEP の形式。 replicad の書き出しは write.step.schema を 5 (AP242) に固定して設定するので、その設定の値だけ差し替える。
// OpenCascade の値: 4 = AP214 (IS、AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 })、5 = AP242
const STEP_SCHEMA = { AP242: 5, AP214: 4 };
async function exportStepAs(shapes, format) {
  const want = STEP_SCHEMA[format];
  if (!want) throw new Error(`STEP の形式は AP242 か AP214 です (${format})`);
  const IS = R.getOC().Interface_Static, orig = IS.SetIVal;
  // 差し替えた関数の中で、元の関数を一時的に戻して呼ぶ (embind の関数は、自分自身に紐づく情報を使うため)
  const patched = function (k, v) { IS.SetIVal = orig; try { return orig.call(IS, k, k === 'write.step.schema' ? want : v); } finally { IS.SetIVal = patched; } };
  IS.SetIVal = patched;
  try { return await R.exportSTEP(shapes.map(({ shape, name, stepName }) => ({ shape, name: stepName || name }))).text(); } finally { IS.SetIVal = orig; }
}

function isValid(shape) {
  const oc = R.getOC();
  return new oc.BRepCheck_Analyzer(shape.wrapped, true, false).IsValid();
}

// 投影した辺を、図面用のデータにする (直線 / 円 / 円弧 / その他は折れ線)。 曲線が円弧にぴったり合うときは、円弧にする (円筒の丸みの輪郭など)
function edgeData(e) {
  const P = (t) => { const v = e.pointAt(t); return [v.x, v.y]; };
  const a = P(0), b = P(1), m = P(0.5), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const type = e.geomType;
  if (type === 'LINE') return len > 1e-9 ? { k: 'line', a, b } : null;
  const closed = len < 1e-6, three = closed ? [a, P(0.25), m] : [a, m, b];
  const [[x1, y1], [x2, y2], [x3, y3]] = three, d = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2));
  if (Math.abs(d) > 1e-9) {
    const ux = ((x1 * x1 + y1 * y1) * (y2 - y3) + (x2 * x2 + y2 * y2) * (y3 - y1) + (x3 * x3 + y3 * y3) * (y1 - y2)) / d;
    const uy = ((x1 * x1 + y1 * y1) * (x3 - x2) + (x2 * x2 + y2 * y2) * (x1 - x3) + (x3 * x3 + y3 * y3) * (x2 - x1)) / d;
    const r = Math.hypot(x1 - ux, y1 - uy);
    if (r < 1e5 && [0.1, 0.2, 0.35, 0.65, 0.8, 0.9].every((t) => { const q = P(t); return Math.abs(Math.hypot(q[0] - ux, q[1] - uy) - r) < 1e-6 * Math.max(1, r); })) {
      if (closed) return { k: 'circle', c: [ux, uy], r };
      const ang = (p) => Math.atan2(p[1] - uy, p[0] - ux) * 180 / Math.PI, wrap = (x) => ((x + 540) % 360) - 180;
      const A0 = ang(a), Am = ang(m), A1 = ang(b), ccw = wrap(Am - A0) + wrap(A1 - Am) > 0;
      const [s0, s1] = ccw ? [A0, A1] : [A1, A0];
      const sweep = ((s1 - s0) % 360 + 360) % 360 || 360, n0 = wrap(s0); // 始まりの角度は -180〜180 度、終わりは始まりから反時計回りに
      return { k: 'arc', c: [ux, uy], r, a0: n0, a1: n0 + sweep };
    }
  }
  const n = 48;
  return { k: 'poly', type, pts: Array.from({ length: n + 1 }, (_, i) => P(i / n)) };
}

// 投影した線の整理: (1) 真横から見た円などが作る、往復する曲線を 1 本の線にする (2) 重なる直線をまとめる
// (3) 見える線と重なる隠れ線を除く (見える線を優先する。 裏の面の辺が表の辺と重なる場合など)
function normalizeView(v) {
  const R4 = (x) => Math.round(x * 1e4) / 1e4;
  const collapse = (e) => {
    if (e.k !== 'poly') return e;
    const [p0] = e.pts, q = e.pts.find((p) => Math.hypot(p[0] - p0[0], p[1] - p0[1]) > 1e-9);
    if (!q) return null;
    const L = Math.hypot(q[0] - p0[0], q[1] - p0[1]), d = [(q[0] - p0[0]) / L, (q[1] - p0[1]) / L];
    if (!e.pts.every((p) => Math.abs((p[0] - p0[0]) * d[1] - (p[1] - p0[1]) * d[0]) < 1e-6)) return e;
    const ts = e.pts.map((p) => (p[0] - p0[0]) * d[0] + (p[1] - p0[1]) * d[1]), a = Math.min(...ts), b = Math.max(...ts);
    return b - a < 1e-9 ? null : { k: 'line', a: [p0[0] + d[0] * a, p0[1] + d[1] * a], b: [p0[0] + d[0] * b, p0[1] + d[1] * b] };
  };
  const lineKey = (e) => {
    let dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1]; const L = Math.hypot(dx, dy); dx /= L; dy /= L;
    if (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0)) { dx = -dx; dy = -dy; }
    return { key: `${R4(Math.atan2(dy, dx))}:${R4(-dy * e.a[0] + dx * e.a[1])}`, d: [dx, dy], t: [e.a[0] * dx + e.a[1] * dy, e.b[0] * dx + e.b[1] * dy].sort((p, q) => p - q) };
  };
  const mergeIv = (iv) => { iv.sort((p, q) => p[0] - q[0]); const o = []; iv.forEach((q) => { if (o.length && q[0] <= o[o.length - 1][1] + 1e-7) o[o.length - 1][1] = Math.max(o[o.length - 1][1], q[1]); else o.push(q.slice()); }); return o; };
  const subIv = (iv, cut) => { let cur = iv; cut.forEach(([a, b]) => { const nx = []; cur.forEach(([p0, p1]) => { if (b <= p0 + 1e-7 || a >= p1 - 1e-7) nx.push([p0, p1]); else { if (a > p0 + 1e-7) nx.push([p0, a]); if (b < p1 - 1e-7) nx.push([b, p1]); } }); cur = nx; }); return cur; };
  const group = (list) => { // 直線: 同じ直線上の区間にまとめる
    const g = new Map(), rest = [];
    list.map(collapse).filter(Boolean).forEach((e) => {
      if (e.k !== 'line') { rest.push(e); return; }
      const { key, d, t } = lineKey(e);
      if (!g.has(key)) g.set(key, { d, o: e.a, iv: [] });
      g.get(key).iv.push(t);
    });
    g.forEach((x) => { x.iv = mergeIv(x.iv); });
    return { g, rest };
  };
  const vis = group(v.visible), hid = group(v.hidden);
  const lines = (G, cutBy) => {
    const out = [];
    G.g.forEach((x, key) => {
      const cut = cutBy && cutBy.g.get(key) ? cutBy.g.get(key).iv : [];
      subIv(x.iv, cut).forEach(([a, b]) => { if (b - a > 1e-6) { const t0 = x.o[0] * x.d[0] + x.o[1] * x.d[1]; out.push({ k: 'line', a: [x.o[0] + x.d[0] * (a - t0), x.o[1] + x.d[1] * (a - t0)], b: [x.o[0] + x.d[0] * (b - t0), x.o[1] + x.d[1] * (b - t0)] }); } });
    });
    return out;
  };
  const sig = (e) => (e.k === 'circle' ? `c${R4(e.c[0])},${R4(e.c[1])},${R4(e.r)}` : e.k === 'arc' ? `a${R4(e.c[0])},${R4(e.c[1])},${R4(e.r)},${R4(e.a0)},${R4(e.a1)}` : `p${R4(e.pts[0][0])},${R4(e.pts[0][1])},${R4(e.pts[24][0])},${R4(e.pts[24][1])},${R4(e.pts[48][0])},${R4(e.pts[48][1])}`);
  const uniq = (list, drop) => { const seen = new Set(drop || []); return list.filter((e) => { const k = sig(e); if (seen.has(k)) return false; seen.add(k); return true; }); };
  const visCurves = uniq(vis.rest);
  return { visible: [...lines(vis), ...visCurves], hidden: [...lines(hid, vis), ...uniq(hid.rest, visCurves.map(sig))] };
}

// 面どうしの境目の線のうち、図面に描かない線を集める: (1) 円筒などの継ぎ目 (seam: 1 つの面の両側になる辺) と
// (2) なめらかにつながる面の境目 (接線の辺。 スロットの端の円筒と平らな壁の境目など)。
// ただし、その位置の面が視線と直角 (= 輪郭線になる) ときは、その線は輪郭として必要なので除かない。
// 戻り値: 視線方向 (dir) ごとの、線 (3 次元の折れ線) の一覧
function interiorEdges(shapes, dirs) {
  const buckets = new Map();
  shapes.forEach((sh) => sh.faces.forEach((f) => f.edges.forEach((e) => {
    const h = e.hashCode; if (!buckets.has(h)) buckets.set(h, []);
    const b = buckets.get(h); let rec = b.find((r) => r.edge.isSame(e));
    if (!rec) { rec = { edge: e, faces: [] }; b.push(rec); }
    rec.faces.push(f);
  })));
  const out = {};
  Object.keys(dirs).forEach((k) => { out[k] = []; });
  buckets.forEach((b) => b.forEach(({ edge, faces }) => {
    if (faces.length > 2) return;
    const m = edge.pointAt(0.5), unit = (v) => { const L = Math.hypot(v.x, v.y, v.z) || 1; return { x: v.x / L, y: v.y / L, z: v.z / L }; };
    const n1 = unit(faces[0].normalAt([m.x, m.y, m.z]));
    let smooth = faces.length === 1 || faces[0].isSame(faces[1]); // 同じ面が両側にある = 継ぎ目
    if (!smooth) { const n2 = unit(faces[1].normalAt([m.x, m.y, m.z])); smooth = Math.abs(n1.x * n2.x + n1.y * n2.y + n1.z * n2.z) > 0.9995; }
    if (globalThis.__dbgEdges) (globalThis.__dbgEdges.push({ n: faces.length, smooth, m: [m.x, m.y, m.z].map((x) => +x.toFixed(2)), n1: [n1.x, n1.y, n1.z].map((x) => +x.toFixed(2)), t: faces.map((f) => f.geomType) }));
    if (!smooth) return;
    const pts = Array.from({ length: 129 }, (_, i) => { const v = edge.pointAt(i / 128); return [v.x, v.y, v.z]; });
    // 線に沿って面の向きが変わる (円の境目など) ので、いくつかの点で調べ、どこか 1 点でも視線と直角でなければ、線は輪郭ではない
    const ns = [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => { const q = edge.pointAt(t); return unit(faces[0].normalAt([q.x, q.y, q.z])); });
    Object.entries(dirs).forEach(([k, d]) => { if (ns.some((n) => Math.abs(n.x * d[0] + n.y * d[1] + n.z * d[2]) > 0.05)) out[k].push(pts); });
  }));
  return out;
}
// 投影した線のうち、interiorEdges と重なる線 (輪郭線として出たものは除く) を取り除く。 proj: 3 次元の点 → 図面の座標
function dropInterior(raw, polys) {
  const near = (p, q0, q1) => { const dx = q1[0] - q0[0], dy = q1[1] - q0[1], L2 = dx * dx + dy * dy; let t = L2 ? ((p[0] - q0[0]) * dx + (p[1] - q0[1]) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - q0[0] - dx * t, p[1] - q0[1] - dy * t) < 0.01; };
  const onPoly = (pl, p) => pl.some((q, i) => i && near(p, pl[i - 1], q));
  const onArc = (e, t) => { // 円・円弧の上の点 (t: 0〜1)
    let a1 = e.k === 'circle' ? 360 : e.a1, a0 = e.k === 'circle' ? 0 : e.a0; while (a1 <= a0) a1 += 360;
    const ang = (a0 + (a1 - a0) * t) * Math.PI / 180; return [e.c[0] + e.r * Math.cos(ang), e.c[1] + e.r * Math.sin(ang)];
  };
  const samples = (e) => (e.k === 'line' ? [0, 0.25, 0.5, 0.75, 1].map((t) => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t]) : e.k === 'poly' ? [0, 12, 24, 36, 48].map((i) => e.pts[i]) : [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => onArc(e, t)));
  const keep = (e) => { if (e.s === 'O') return true; const sm = samples(e); return !sm || !polys.some((pl) => sm.every((p) => onPoly(pl, p))); }; // 全部の点が、1 本の線の上にあるときだけ除く
  return { visible: raw.visible.filter(keep), hidden: raw.hidden.filter(keep), __filtered: true };
}

// ---- features の評価 ----------------------------------------------------------
// main スレッドの parseFeatures() が確かめた features (スケッチ・押し出し・切り取り・穴・フィレット・面取り) から、部品の形を作る。
// 立体は「ボディ」の集まり。 押し出し (add) は、今のボディにつなげる (merge) か、別のボディにする (new)。 部品の最後に、全ボディを融合する (今の parts: と同じ)。
const AX_INDEX = (n) => (Math.abs(n[0]) > 0.5 ? 0 : Math.abs(n[1]) > 0.5 ? 1 : 2);
const unitV = (v) => { const L = Math.hypot(v.x, v.y, v.z) || 1; return [v.x / L, v.y / L, v.z / L]; };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const EPS_F = 1e-6;
const boundsOf = (shape) => shape.boundingBox.bounds;
const rd = (x) => +x.toFixed(4);
const FACE_BY_NORMAL = [['top', [0, 0, 1]], ['bottom', [0, 0, -1]], ['front', [0, -1, 0]], ['back', [0, 1, 0]], ['left', [-1, 0, 0]], ['right', [1, 0, 0]]];

class FeatureCtx {
  constructor() { this.bodies = []; this.byId = new Map(); this.ext = new Map(); this.feat = new Map(); }
  get current() { return this.bodies[this.bodies.length - 1] || null; }
  bodyOf(id) {
    const b = id ? this.byId.get(id) : this.current;
    if (!b) throw new Error(id ? `id「${id}」のボディがありません` : 'まだボディ (押し出し) がありません');
    return b;
  }
}
// ボディの平らな面の一覧: [{ face, n (外向きの法線), d (n·p = d の平面), c (中心), area, name (軸に合う面は top など) }]
function planarFaces(body) {
  const out = [];
  body.shape.faces.forEach((f) => {
    if (f.geomType !== 'PLANE') return;
    const n = unitV(f.normalAt()), c = f.center, cc = [c.x, c.y, c.z], hit = FACE_BY_NORMAL.find(([, v]) => dot3(n, v) > 0.9999);
    out.push({ face: f, n, d: dot3(n, cc), c: cc, area: R.measureArea(f), name: hit ? hit[0] : null });
  });
  return out;
}
// 面の一覧を文章にする (見つからなかったときの案内)
function inventory(faces) {
  const seen = new Set(), out = [], order = (q) => (q.name ? FACE_BY_NORMAL.findIndex(([nm]) => nm === q.name) : 9);
  faces.slice().sort((p, q) => order(p) - order(q)).forEach((q) => {
    const k = q.name ? `${q.name} (${'xyz'[AX_INDEX(q.n)]}=${rd(q.c[AX_INDEX(q.n)])})` : `斜めの面 (向き ${q.n.map(rd)})`;
    if (!seen.has(k)) { seen.add(k); out.push(k); }
  });
  return out.join(' / ') || 'なし';
}
const describeRef = (r) => (r.side ? `${r.id}.side.${r.side}` : r.name ? `${r.id ? r.id + '.' : ''}${r.name}` : `{normal: ${r.normal.map((c, i) => (c ? (c > 0 ? '+' : '-') + 'xyz'[i] : '')).join('')}${r.at !== null ? `, ${'xyz'[AX_INDEX(r.normal)]}: ${r.at}` : ''}}`) + (r.which ? ` (which: ${r.which})` : '');
// 向きと高さごとのまとまり (外側から順に)
function groupByCoord(list, n) {
  const ax = AX_INDEX(n), sg = n[ax] > 0 ? 1 : -1, groups = [];
  list.forEach((q) => { const co = q.c[ax]; let g = groups.find((x) => Math.abs(x.coord - co) < EPS_F); if (!g) { g = { coord: co, items: [], area: 0 }; groups.push(g); } g.items.push(q); g.area += q.area; });
  groups.sort((p, q) => (q.coord - p.coord) * sg);
  return groups;
}
// 面の指定 ref に当てはまる面: { body, items: [{ face, n, d, c }] }。 当てはまる面が 0 のときは例外 (候補つき)
function selectFaces(ctx, ref) {
  const body = ctx.bodyOf(ref.id), all = planarFaces(body);
  let items = [];
  if (ref.side) {
    const ft = ctx.feat.get(ref.id), sh = ft.sk.shape, k = sh.names.indexOf(ref.side);
    const a = sh.pts[k], b = sh.pts[(k + 1) % sh.pts.length], mid = (ft.lo + ft.hi) / 2, [ox, oy] = ft.sk.origin;
    const loc = (u, v) => (ft.sk.plane === 'XY' ? [u + ox, v + oy, mid] : ft.sk.plane === 'XZ' ? [u + ox, mid, v + oy] : [mid, u + ox, v + oy]);
    const M = loc((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    items = all.filter((q) => Math.abs(dot3(q.n, M) - q.d) < EPS_F && Math.abs(dot3(q.n, [ft.dir[0], ft.dir[1], ft.dir[2]])) < 1e-6 && q.face.boundingBox.bounds.every((bb, i) => (i === 0 ? M.every((m, j) => m >= bb[j] - 1e-6) : M.every((m, j) => m <= bb[j] + 1e-6))));
  } else {
    const n = ref.normal, ax = AX_INDEX(n), sg = n[ax] > 0 ? 1 : -1;
    const cand = all.filter((q) => dot3(q.n, n) > 0.9999);
    if (ref.which !== null) {
      const groups = groupByCoord(cand, n);
      if (ref.which > groups.length) throw new Error(`面「${describeRef(ref)}」: which: ${ref.which} に当てはまる高さがありません (高さは ${groups.length} 通り: ${groups.map((g) => `${'xyz'[ax]}=${rd(g.coord)}`).join(' / ') || 'なし'})`);
      items = groups[ref.which - 1].items;
    } else if (ref.at !== null) items = cand.filter((q) => Math.abs(q.c[ax] - ref.at) < EPS_F);
    else if (ref.name === null) items = cand; // {normal: +z} だけ: その向きの面すべて (高さは問わない)
    else {
      const bb = ref.id ? ctx.ext.get(ref.id) : boundsOf(body.shape), want = sg > 0 ? bb[1][ax] : bb[0][ax];
      items = cand.filter((q) => Math.abs(q.c[ax] - want) < EPS_F);
    }
  }
  if (!items.length) {
    const where = ref.id ? `ボディ「${ref.id}」` : '今のボディ';
    throw new Error(`面「${describeRef(ref)}」が見つかりません。 ${where}にある平らな面: ${inventory(all)}`);
  }
  return { body, items };
}
// 1 つの高さに決まる面 (穴をあける面・スケッチを置く面)。 複数の高さにあるときは候補を示す
function selectOneLevel(ctx, ref) {
  const { body, items } = selectFaces(ctx, ref), n = items[0].n, ax = AX_INDEX(n), groups = groupByCoord(items, n);
  if (groups.length > 1) {
    throw new Error(`面「${describeRef(ref)}」が複数の高さにあります: ${groups.map((g, i) => `${i + 1}. ${'xyz'[ax]}=${rd(g.coord)} (面積 ${rd(g.area)})`).join(' / ')}。 {face: ${describeRef({ ...ref, which: null })}, which: 1} (外側から数えた番号) か、{normal: ${n[ax] > 0 ? '+' : '-'}${'xyz'[ax]}, ${'xyz'[ax]}: 高さ} で 1 つに決めてください`);
  }
  return { body, items, n, ax, coord: groups[0].coord };
}
const edgeKinds = (edges) => { const c = { LINE: 0, CIRCLE: 0, other: 0 }; edges.forEach((e) => { const t = e.geomType; c[t === 'LINE' || t === 'CIRCLE' ? t : 'other']++; }); return `直線 ${c.LINE} / 円 ${c.CIRCLE}${c.other ? ` / その他 ${c.other}` : ''}`; };
// 辺の条件 (edges) を、条件ごとの判定に分ける。 [{ label, test(edge) }]
function edgeStages(ctx, sel) {
  const P = (e, t) => { const v = e.pointAt(t); return [v.x, v.y, v.z]; };
  const stages = [];
  if (sel.of) {
    const planes = [];
    sel.of.forEach((r) => selectFaces(ctx, r).items.forEach((q) => planes.push({ n: q.n, d: q.d })));
    stages.push({ label: `of: ${sel.of.map(describeRef).join(', ')}`, test: (e) => planes.some((pl) => [0, 0.5, 1].every((t) => Math.abs(dot3(pl.n, P(e, t)) - pl.d) < EPS_F)) });
  }
  if (sel.parallel) {
    const ax = { x: 0, y: 1, z: 2 }[sel.parallel];
    stages.push({ label: `parallel: ${sel.parallel}`, test: (e) => { if (e.geomType !== 'LINE') return false; const a = P(e, 0), b = P(e, 1), L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); return Math.abs(Math.abs(b[ax] - a[ax]) / L - 1) <= 1e-6; } });
  }
  if (sel.type) stages.push({ label: `type: ${sel.type}`, test: (e) => e.geomType === (sel.type === 'line' ? 'LINE' : 'CIRCLE') });
  if (sel.radius !== null) {
    stages.push({ label: `radius: ${sel.radius}`, test: (e) => {
      if (e.geomType !== 'CIRCLE') return false;
      const [p1, p2, p3] = [P(e, 0.1), P(e, 0.4), P(e, 0.7)], a = Math.hypot(...p2.map((v, i) => v - p3[i])), b = Math.hypot(...p1.map((v, i) => v - p3[i])), c = Math.hypot(...p1.map((v, i) => v - p2[i]));
      const s2 = (a + b + c) / 2, area = Math.sqrt(Math.max(s2 * (s2 - a) * (s2 - b) * (s2 - c), 0)), r = area > 0 ? (a * b * c) / (4 * area) : Infinity;
      return Math.abs(r - sel.radius) <= 1e-4;
    } });
  }
  if (sel.except) {
    const ex = edgeStages(ctx, sel.except);
    stages.push({ label: 'except', test: (e) => !ex.every((st) => st.test(e)) });
  }
  return stages;
}
// 辺を選ぶ。 戻り値: 当てはまる辺の本数と、判定関数。 0 本・本数違い (expect) のときは、条件ごとの本数を示す例外
function selectEdges(ctx, body, sel) {
  const stages = edgeStages(ctx, sel), edges = body.shape.edges;
  let cur = edges;
  const trail = [];
  stages.forEach((st) => { cur = cur.filter(st.test); trail.push(`${st.label}: ${cur.length} 本`); });
  const chain = `条件ごとの本数 (ボディの辺 ${edges.length} 本 → ${trail.join(' → ')})`;
  if (!cur.length) {
    const hint = sel.of ? ` / その面の辺だけでは ${edges.filter(stages[0].test).length} 本 (${edgeKinds(edges.filter(stages[0].test))})` : ` / ボディの辺: ${edgeKinds(edges)}`;
    throw new Error(`edges で選ばれた辺が 0 本でした。 ${chain}${hint}`);
  }
  if (sel.expect !== null && cur.length !== sel.expect) throw new Error(`edges で選ばれた辺が ${cur.length} 本です (expect: ${sel.expect})。 選ばれた辺: ${edgeKinds(cur)}。 ${chain}`);
  return { count: cur.length, test: (e) => stages.every((st) => st.test(e)) };
}
function sketchSolid(sk, lo, hi) {
  // スケッチの図形を、軸方向 (XY は +z、XZ は +y、YZ は +x) の範囲 [lo, hi] に押し出した立体
  const L = hi - lo, [ox, oy] = sk.origin, sh = sk.shape;
  let drawing, dx = 0, dy = 0;
  if (sh.k === 'rect') { drawing = sh.r ? R.drawRoundedRectangle(sh.w, sh.d, sh.r) : R.drawRectangle(sh.w, sh.d); dx = sh.w / 2; dy = sh.d / 2; }
  else if (sh.k === 'circle') drawing = R.drawCircle(sh.d / 2);
  else if (sh.k === 'slot') { drawing = R.drawRoundedRectangle(sh.len, sh.w, sh.w / 2); if (sh.dir === 'y') drawing = drawing.rotate(90); }
  else if (sh.k === 'polygon') drawing = R.drawPolysides(sh.d / 2, sh.n);
  else { let pen = R.draw(sh.pts[0]); for (let i = 1; i < sh.pts.length; i++) pen = pen.lineTo(sh.pts[i]); drawing = pen.close(); }
  let plane, loc;
  if (sk.plane === 'XY') { plane = new R.Plane([0, 0, lo], [1, 0, 0], [0, 0, 1]); loc = (a, b) => [a, b, 0]; }
  else if (sk.plane === 'XZ') { plane = new R.Plane([0, hi, 0], [1, 0, 0], [0, -1, 0]); loc = (a, b) => [a, 0, b]; } // 面の法線は -y。 +y 向きに押し出すため、終わりの側から押し出す
  else { plane = new R.Plane([lo, 0, 0], [0, 1, 0], [1, 0, 0]); loc = (a, b) => [0, a, b]; }
  return drawing.sketchOnPlane(plane).extrude(L).translate(...loc(dx + ox, dy + oy));
}
function sketchAxis(sk) { return sk.plane === 'XY' ? 2 : sk.plane === 'XZ' ? 1 : 0; }
function measureShape(shape) {
  const b = boundsOf(shape);
  return { volume: R.measureVolume(shape), area: R.measureArea(shape), faces: shape.faces.length, solids: shape.solids.length, valid: isValid(shape), bbox: [b[0].slice(), b[1].slice()] };
}
// 面の上の位置 at (面に垂直な軸以外の 2 軸を、x → y → z の順に並べた [a, b]。 部品の座標) → 部品の座標の点
function pointOnFace(ax, coord, at) { const p = [0, 0, 0]; p[ax] = coord; const o = [0, 1, 2].filter((i) => i !== ax); p[o[0]] = at[0]; p[o[1]] = at[1]; return p; }
// 面の外向き法線 n に合わせて、上向き (+z) の穴の工具を回す
const TOOL_ROT = { '0,0,1': null, '0,0,-1': [180, [1, 0, 0]], '1,0,0': [90, [0, 1, 0]], '-1,0,0': [-90, [0, 1, 0]], '0,1,0': [-90, [1, 0, 0]], '0,-1,0': [90, [1, 0, 0]] };

// 部品 1 つ分の features から形を作る (部品の座標)
function evalFeatures(features, report) {
  const ctx = new FeatureCtx();
  if (report) { report.ext = {}; report.holes = {}; report.dims = []; }
  features.forEach((f, i) => {
    const what = `features の ${i + 1} 番目 (${f.t === 'extrude' ? (f.mode === 'cut' ? 'cut' : 'extrude') : f.t}${f.id ? ' ' + f.id : ''})`;
    try {
      if (f.t === 'sketch') return;
      if (f.t === 'dim') { // 追加の寸法: 2 つの面 (軸に垂直な平面) の間の距離
        const A = selectOneLevel(ctx, f.from), B = selectOneLevel(ctx, f.to);
        if (A.ax !== B.ax) throw new Error(`面「${describeRef(f.from)}」と「${describeRef(f.to)}」は、向きが違います (距離の寸法は、平行な面の間だけです)`);
        if (report) report.dims.push({ axis: 'xyz'[A.ax], a: A.coord, b: B.coord, text: f.text, tol: f.tol, ref: f.ref });
        return;
      }
      if (f.t === 'extrude') {
        const sk = f.sk, ax = sketchAxis(sk), M = 1;
        let at = sk.at;
        if (typeof at === 'object') {
          const sel = selectOneLevel(ctx, at.ref);
          if (sel.ax !== ax) throw new Error(`スケッチの位置「${describeRef(at.ref)}」の面が、スケッチの平面 ${sk.plane} と平行ではありません`);
          at = sel.coord;
        }
        if (f.mode === 'add') {
          const L = f.depth, lo = f.dir === 'up' ? at : f.dir === 'down' ? at - L : at - L / 2;
          const solid = sketchSolid(sk, lo, lo + L);
          const bb = boundsOf(solid);
          ctx.ext.set(f.id, [bb[0].slice(), bb[1].slice()]);
          if (report) report.ext[f.id] = [bb[0].slice(), bb[1].slice()];
          ctx.feat.set(f.id, { sk, lo, hi: lo + L, dir: AXES_UNIT[ax] });
          if (f.body === 'new' || !ctx.current) { const body = { shape: solid, ids: [f.id] }; ctx.bodies.push(body); ctx.byId.set(f.id, body); } else { const cur = ctx.current; cur.shape = cur.shape.fuse(solid); cur.ids.push(f.id); ctx.byId.set(f.id, cur); }
        } else {
          const targets = f.target === 'all' ? ctx.bodies : [ctx.bodyOf(f.target)];
          targets.forEach((body) => {
            const bb = boundsOf(body.shape);
            let lo, hi;
            if (f.through) { lo = bb[0][ax] - M; hi = bb[1][ax] + M; }
            else if (f.dir === 'up') { lo = at - M; hi = at + f.depth; } else if (f.dir === 'down') { lo = at - f.depth; hi = at + M; } else { lo = at - f.depth / 2 - M; hi = at + f.depth / 2 + M; }
            (f.origins || [sk.origin]).forEach((og) => { body.shape = body.shape.cut(sketchSolid({ ...sk, origin: og }, lo, hi)); });
          });
        }
      } else if (f.t === 'revolve') { // 断面 (XZ 平面の rect / polyline。 x が半径) を z 軸のまわりに回す
        const sk = f.sk, sh = sk.shape, [ox, oy] = sk.origin;
        const pts = (sh.k === 'rect' ? [[0, 0], [sh.w, 0], [sh.w, sh.d], [0, sh.d]] : sh.pts).map(([x, y]) => [x + ox, y + oy]);
        const make = () => {
          let pen = R.draw(pts[0]);
          for (let k = 1; k < pts.length; k++) pen = pen.lineTo(pts[k]);
          return pen.close().sketchOnPlane('XZ').revolve([0, 0, 1], f.angle < 360 ? { angle: f.angle } : {}).translate(f.center[0], f.center[1], 0);
        };
        if (f.mode === 'add') {
          const solid = make(), bb = boundsOf(solid);
          ctx.ext.set(f.id, [bb[0].slice(), bb[1].slice()]);
          if (report) report.ext[f.id] = [bb[0].slice(), bb[1].slice()];
          ctx.feat.set(f.id, { sk, lo: bb[0][2], hi: bb[1][2], dir: [0, 0, 1] });
          if (f.body === 'new' || !ctx.current) { const body = { shape: solid, ids: [f.id] }; ctx.bodies.push(body); ctx.byId.set(f.id, body); } else { const cur = ctx.current; cur.shape = cur.shape.fuse(solid); cur.ids.push(f.id); ctx.byId.set(f.id, cur); }
        } else {
          const targets = f.target === 'all' ? ctx.bodies : [ctx.bodyOf(f.target)];
          targets.forEach((body) => { body.shape = body.shape.cut(make()); });
        }
      } else if (f.t === 'hole') {
        const sel = selectOneLevel(ctx, f.on), body = sel.body, n = sel.n, ax = sel.ax, zc = sel.coord;
        if (f.tilt && !(n[2] === 1)) throw new Error('斜め穴 (tilt) は、上向き (top など、法線が +z) の面にだけあけられます');
        if (report) report.holes[i] = { zTop: n[2] === 1 ? zc : null, ids: body.ids.slice() };
        const bb = boundsOf(body.shape), T = n[ax] > 0 ? zc - bb[0][ax] : bb[1][ax] - zc;
        if ((f.depth != null && f.depth >= T - 1e-9) || (f.kind === 'counterbore' && f.cbDepth >= T - 1e-9)) throw new Error(`穴の深さが、面から先のボディの厚さ (${+T.toFixed(6)}) 以上です`);
        for (const at of (f.ats || [f.at])) {
        if (n[2] === 1) {
          const zTop = zc, zBot = bb[0][2];
          let cutter;
          if (f.tilt) cutter = tiltCutter({ x: at[0], y: at[1], d: f.d, angle: f.tilt, dir: f.tdir }, zTop, zBot);
          else {
            const pts = f.steps.map((q, k) => ({ r: q.r, z: f.through && k === f.steps.length - 1 ? zBot : zTop - q.dz }));
            cutter = revCutter({ x: at[0], y: at[1], pts, through: f.through }, zTop, zBot);
          }
          body.shape = body.shape.cut(cutter);
        } else { // 上向きではない面: 穴の工具を、面の中心 (0, 0, 0) に上向きで作り、面の向きに合わせて回してから動かす
          const pts = f.steps.map((q, k) => ({ r: q.r, z: f.through && k === f.steps.length - 1 ? -T : -q.dz }));
          let cutter = revCutter({ x: 0, y: 0, pts, through: f.through }, 0, -T);
          const rot = TOOL_ROT[n.map((c) => Math.round(c)).join(',')];
          if (rot) cutter = cutter.rotate(rot[0], [0, 0, 0], rot[1]);
          const P0 = pointOnFace(ax, zc, at);
          body.shape = body.shape.cut(cutter.translate(P0[0], P0[1], P0[2]));
        }
        }
      } else { // fillet / chamfer
        const refId = f.body || (f.edges.of && f.edges.of[0].id) || null, body = ctx.bodyOf(refId);
        const test = selectEdges(ctx, body, f.edges).test; // 0 本・本数違いは、ここで例外
        const finder = (e) => e.when(({ element }) => test(element));
        body.shape = f.t === 'fillet' ? body.shape.fillet(f.value, finder) : body.shape.chamfer(f.value, finder);
      }
    } catch (e) {
      // OpenCascade の例外 (WebAssembly.Exception) には文章がない。 種類ごとに、見直す点を示す
      const hint = { fillet: 'フィレットを付けられませんでした (radius が、その辺のまわりの形に対して大きすぎる可能性があります。 小さくしてください)', chamfer: '面取りを付けられませんでした (distance が、その辺のまわりの形に対して大きすぎる可能性があります。 小さくしてください)', hole: '穴を作れませんでした (位置・大きさ・深さを見直してください)', extrude: '形を作れませんでした (大きさ・位置・図形を見直してください)' }[f.t] || '形を作れませんでした';
      throw new Error(`${what}: ${e instanceof Error && e.message ? e.message : hint}`);
    }
  });
  let shape = ctx.bodies[0].shape;
  for (const b of ctx.bodies.slice(1)) shape = shape.fuse(b.shape);
  return shape;
}
const AXES_UNIT = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
// 配置 (組立: 回転 0/90/180/270 度のあと、移動) を付けた形
function placeShape(shape, pl) {
  let s = shape.clone();
  if (pl && pl.rotate) s = s.rotate(pl.rotate, [0, 0, 0], [0, 0, 1]);
  if (pl) s = s.translate(pl.at[0], pl.at[1], pl.at[2]);
  return s;
}
function featureShapes(parts) {
  const out = [];
  parts.forEach((p) => {
    const base = evalFeatures(p.features);
    (p.placements || [null]).forEach((pl) => out.push({ key: p.key, inst: pl ? pl.id : null, shape: placeShape(base, pl) }));
  });
  return out;
}

// ---- 操作 (ops) ----------------------------------------------------------------
const ops = {
  // 干渉: 部品どうしの共通部分の体積。 同じ部品 (inst が同じ) の立体どうしは調べない。
  // 面で接するだけ (体積 0) は干渉ではない。 戻り値の i, j は model の番号、 dz は共通部分の高さ
  async interfere({ model, byPart = false }) {
    let shapes = model.map(makeSolid), items = model;
    // 部品ごとの情報 (離れた立体があるかの確認に使う)。 融合できなくても干渉の確認は続ける
    let parts = null, fusedParts = null;
    try {
      fusedParts = fuseParts(model, shapes);
      parts = fusedParts.map((p) => ({ name: p.name, solids: p.solids }));
    } catch (e) { parts = null; }
    if (byPart && fusedParts) { // 部品ごと (融合した形) の干渉。 確認用
      shapes = fusedParts.map((p) => p.shape);
      items = fusedParts.map((p) => ({ name: p.name, inst: p.name }));
    }
    const bb = shapes.map((s) => s.boundingBox.bounds);
    const hits = [];
    for (let i = 0; i < shapes.length; i++) {
      for (let j = i + 1; j < shapes.length; j++) {
        if (items[i].inst !== undefined && items[i].inst === items[j].inst) continue;
        const [a, b] = [bb[i], bb[j]];
        if ([0, 1, 2].some((k) => Math.min(a[1][k], b[1][k]) - Math.max(a[0][k], b[0][k]) <= 1e-7)) continue; // 外形が重ならない
        let volume = 0, dz = 0;
        try {
          const c = shapes[i].intersect(shapes[j]);
          volume = R.measureVolume(c);
          if (volume > 1e-3) { const cb = c.boundingBox.bounds; dz = cb[1][2] - cb[0][2]; }
        } catch (e) { volume = 0; } // 共通部分が空のときなど
        if (volume > 1e-3) hits.push({ i, j, volume, dz, a: items[i].name, b: items[j].name });
      }
    }
    return { hits, parts };
  },
  // 断面: 面 (plane: 'y' → y=at、'x' → x=at) で部品ごと (融合した形) に切った断面の輪郭。
  // 座標は図面の向き (y 面: 横 x・縦 z / x 面: 横 y・縦 z)。 戻り値: 切れた部品ごとの { key, name, faces: [{ outer, holes, area }], area }
  async section({ model, plane, at }) {
    const shapes = model.map(makeSolid);
    const fused = fuseParts(model, shapes);
    const B = 100000;
    const pt = (u, v) => (plane === 'y' ? [u, at, v] : [at, u, v]);
    const makeCutter = () => R.makePolygon([pt(-B, -B), pt(B, -B), pt(B, B), pt(-B, B)]); // 演算で使い切られるので、部品ごとに作る
    const uv = (v) => (plane === 'y' ? [v.x, v.z] : [v.y, v.z]);
    const loopOf = (wire) => { // 辺を端点でつないで、1 周の点列にする (曲線は 48 分割)
      const segs = wire.edges.map((e) => {
        const n = e.geomType === 'LINE' ? 1 : 48;
        return Array.from({ length: n + 1 }, (_, k) => uv(e.pointAt(k / n)));
      });
      const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6;
      const loop = segs.shift().slice();
      while (segs.length) {
        const end = loop[loop.length - 1];
        let k = segs.findIndex((q) => near(q[0], end)), rev = false;
        if (k < 0) { k = segs.findIndex((q) => near(q[q.length - 1], end)); rev = true; }
        if (k < 0) throw new Error('断面の輪郭がつながりません');
        const q = segs.splice(k, 1)[0];
        loop.push(...(rev ? q.slice(0, -1).reverse() : q.slice(1)));
      }
      if (near(loop[0], loop[loop.length - 1])) loop.pop();
      return loop;
    };
    const groups = [];
    for (const p of fused) {
      let c;
      try { c = p.shape.intersect(makeCutter()); } catch (e) { continue; } // 切れないとき
      const faces = c.faces;
      if (!faces.length) continue;
      // outerWire()・innerWires() は面を使い切るので、複製して呼ぶ
      const out = faces.map((f) => ({ area: R.measureArea(f), holes: f.clone().innerWires().map(loopOf), outer: loopOf(f.clone().outerWire()) }));
      groups.push({ key: p.key, name: p.name, faces: out, area: out.reduce((t, f) => t + f.area, 0) });
    }
    return { groups };
  },
  // 三面図 (隠れ線処理): 全部品 (融合した形) をまとめて、正面 (-y 側から) / 上面 (+z 側から) / 右側面 (+x 側から) の
  // 見える線と隠れ線を求める。 座標は図面の向き (正面: 横 x・縦 z / 上面: 横 x・縦 y / 右側面: 横 y・縦 z)。
  // 各線: { k: 'line'|'circle'|'arc'|'poly', ... }。 接線の線 (面取りでない丸みの境目) は含めない。
  async views({ model }) {
    const shapes = model.map(makeSolid);
    const fused = fuseParts(model, shapes);
    const cams = { front: [[0, -1, 0], [1, 0, 0]], top: [[0, 0, 1], [1, 0, 0]], right: [[1, 0, 0], [0, 1, 0]] };
    const out = {};
    const to2 = { front: (v) => [v[0], v[2]], top: (v) => [v[0], v[1]], right: (v) => [v[1], v[2]] };
    if (model.dbg) globalThis.__dbgEdges = [];
    const di = interiorEdges(fused.map((p) => p.shape), Object.fromEntries(Object.entries(cams).map(([k, [d]]) => [k, d])));
    const drops = Object.fromEntries(Object.entries(di).map(([k, list]) => [k, list.map((pl) => pl.map(to2[k]))]));
    for (const [name, [dir, xAxis]] of Object.entries(cams)) {
      const camera = new R.ProjectionCamera([0, 0, 0], dir, xAxis);
      // HLR は渡した形を使い切らないが、念のため部品ごとに複製してまとめる
      const compound = R.compoundShapes(fused.map((p) => p.shape.clone()));
      const oc = R.getOC(), res = new oc.HLRBRep_Algo();
      res.Add(compound.wrapped, 0);
      const proj = new oc.HLRAlgo_Projector(camera.wrapped);
      res.Projector(proj); res.Update(); res.Hide();
      const h = new oc.HLRBRep_HLRToShape(res);
      const edgesOf = (sh) => (sh.IsNull() ? [] : R.cast(sh).edges);
      const lists = { visible: [...edgesOf(h.VCompound()).map((e) => ((e.__s = 'V'), e)), ...edgesOf(h.Rg1LineVCompound()).map((e) => ((e.__s = 'R'), e)), ...edgesOf(h.OutLineVCompound()).map((e) => ((e.__s = 'O'), e))], hidden: [...edgesOf(h.HCompound()).map((e) => ((e.__s = 'V'), e)), ...edgesOf(h.Rg1LineHCompound()).map((e) => ((e.__s = 'R'), e)), ...edgesOf(h.OutLineHCompound()).map((e) => ((e.__s = 'O'), e))] };
      const raw = {};
      for (const [cls, edges] of Object.entries(lists)) {
        edges.forEach((e) => oc.BRepLib.BuildCurves3d(e.wrapped));
        raw[cls] = edges.map((e) => { const d = edgeData(e); if (d) d.s = e.__s; return d; }).filter(Boolean);
      }
      out[name] = normalizeView(raw.__filtered ? raw : dropInterior(raw, drops[name]));
    }
    if (model.dbg) { out.__drops = drops; out.__edges = globalThis.__dbgEdges; }
    return out;
  },
  // features から部品ごとの形を作り、体積・表面積・面の数・立体の数・外形・有効性を返す (withStep: STEP も返す)
  async buildFeatures({ parts, withStep, format = 'AP242', local, mesh }) {
    const out = {};
    if (local || mesh) { // 部品の座標での形 (外形) と、メッシュ
      out.locals = parts.map((p) => { const report = {}; const sh = evalFeatures(p.features, report); const b = boundsOf(sh); return { key: p.key, bbox: [b[0].slice(), b[1].slice()], report }; });
    }
    const shapes = featureShapes(parts);
    out.parts = shapes.map((x) => ({ key: x.key, inst: x.inst, ...measureShape(x.shape) }));
    if (mesh) {
      out.meshes = shapes.map((x) => { const m = x.shape.mesh({ tolerance: 0.05, angularTolerance: 0.15 }); return { name: x.inst || x.key || 'part', vertices: Array.from(m.vertices), normals: Array.from(m.normals), triangles: Array.from(m.triangles) }; });
    }
    if (withStep) out.step = stepAscii(await exportStepAs(shapes.map((x) => ({ name: x.inst || x.key || 'part', shape: x.shape })), format));
    return out;
  },
  // 立体の記述から、部品ごとに融合した STEP / STL と、部品ごとの体積・表面積・面の数・有効性を返す。
  // format: STEP の形式 (AP242 | AP214)。 融合の前の体積 (volumeBefore) も返す
  // 3D 差分 (ブランチの比較): 2 つの版の立体 (a: もと / b: 新しい方) を部品ごとに比べる。
  // 除去 = a − b (あったのに無くなった部分)、追加 = b − a、共通 = a ∩ b。 体積が tol (mm³) 未満の差は「差なし」。 部品は、配置の id (単品は 'single') で対応づける
  async diffModels({ a, b, tol = 1e-6, mesh = true }) {
    const build = (model) => { const fused = fuseParts(model, model.map(makeSolid)); const out = new Map(); fused.forEach((p) => out.set(p.key === null ? 'single' : String(p.key), p)); return out; };
    const A = build(a), B = build(b), keys = [...new Set([...A.keys(), ...B.keys()])];
    const meshOf = (shape) => { const m = shape.mesh({ tolerance: 0.05, angularTolerance: 0.15 }); return { vertices: Array.from(m.vertices), normals: Array.from(m.normals), triangles: Array.from(m.triangles) }; };
    const piece = (shape) => { const volume = R.measureVolume(shape); return volume > tol ? { volume, mesh: mesh ? meshOf(shape) : null } : null; };
    const parts = keys.map((key) => {
      const pa = A.get(key), pb = B.get(key);
      const info = (p) => (p ? { name: p.name, volume: R.measureVolume(p.shape), area: R.measureArea(p.shape), faces: p.shape.faces.length, solids: p.shape.solids.length, bbox: boundsOf(p.shape).map((v) => v.slice()) } : null);
      const ia = info(pa), ib = info(pb);
      if (!pa || !pb) {
        const only = pa || pb;
        return { key, name: (pa || pb).name, status: pa ? 'removed' : 'added', a: ia, b: ib, removed: pa ? piece(only.shape) : null, added: pb ? piece(only.shape) : null, common: null };
      }
      const removed = piece(pa.shape.cut(pb.shape)), added = piece(pb.shape.cut(pa.shape));
      const common = piece(pa.shape.intersect(pb.shape));
      return { key, name: pb.name, status: removed || added ? 'changed' : 'same', a: ia, b: ib, removed, added, common };
    });
    return { parts };
  },
  // マージ後の形の検証 (4-4): 部品ごとに、期待される形 E = (B∩O∩T) ∪ (O−B) ∪ (T−B) (もと B のうち両方が残した部分 + 各自が足した部分) と、
  // 文章でマージした結果 M を比べる。 差 (M−E と E−M の体積の和) が 0 なら、2 つの変更は形の上でも独立している。 部品が一方にしかないときは、あるべき有無だけを確かめる
  async verifyMerge({ base, ours, theirs, merged, tol = 1e-6 }) {
    const build = (model) => { const out = new Map(); fuseParts(model, model.map(makeSolid)).forEach((p) => out.set(p.key === null ? 'single' : String(p.key), p)); return out; };
    const B = build(base), O = build(ours), T = build(theirs), M = build(merged);
    const vol = (s) => R.measureVolume(s), has = (s) => vol(s) > 1e-9;
    const uni = (x, y) => (!has(x) ? y : !has(y) ? x : x.fuse(y));
    const parts = [...new Set([...B.keys(), ...O.keys(), ...T.keys(), ...M.keys()])].map((key) => {
      const b = B.get(key), o = O.get(key), t = T.get(key), m = M.get(key), name = (m || o || t || b).name;
      if (!(b && o && t && m)) {
        const expectExists = b ? !!(o && t) : !!(o || t);
        return { key, name, kind: 'structure', ok: expectExists === !!m, note: b ? (!o && t) || (o && !t) ? '片方が部品を削除し、もう片方が残しています' : '' : '', expected: null, merged: m ? vol(m.shape) : 0, diff: 0, valid: m ? isValid(m.shape) : true };
      }
      const keep = b.shape.intersect(o.shape).intersect(t.shape);
      const E = uni(uni(keep, o.shape.cut(b.shape)), t.shape.cut(b.shape));
      const d = (has(m.shape) && has(E) ? vol(m.shape.cut(E)) + vol(E.cut(m.shape)) : vol(m.shape) + vol(E));
      const ev = vol(E), mv = vol(m.shape);
      return { key, name, kind: 'checked', ok: d <= tol + 1e-8 * Math.max(ev, mv), expected: ev, merged: mv, diff: d, valid: isValid(m.shape), note: '' };
    });
    return { parts };
  },
  async buildModel({ model, format = 'AP242', test }) {
    const shapes = model.map(makeSolid);
    const before = shapes.map((s) => R.measureVolume(s));
    const fused = fuseParts(model, shapes, test);
    const parts = fused.map((p) => ({
      name: p.name, members: p.members, solids: p.solids,
      volumeBefore: p.idx.reduce((t, i) => t + before[i], 0), volume: R.measureVolume(p.shape), area: R.measureArea(p.shape),
      faces: p.shape.faces.length, valid: isValid(p.shape),
    }));
    const step = stepAscii(await exportStepAs(fused, format));
    const stl = await R.compoundShapes(fused.map((x) => x.shape)).blobSTL({ binary: false, tolerance: 0.01, angularTolerance: 0.1 }).text();
    return { step, stl, parts };
  },
  // 動作確認: 体積を理論値と比較できる 2 つの立体を作り、STEP / STL / 体積を返す
  async selfTest() {
    const out = {};
    // 60 x 40 x 20 の箱 (XY は中心が原点) に φ8 の貫通穴
    const box = R.makeBaseBox(60, 40, 20);
    const hole = R.drawCircle(4).sketchOnPlane('XY', -1).extrude(22);
    const plate = box.cut(hole);
    // φ20 x 30 の円柱の上端に R3 のフィレット
    const cyl = R.drawCircle(10).sketchOnPlane('XY').extrude(30);
    const knob = cyl.fillet(3, (e) => e.inPlane('XY', 30));
    for (const [name, shape] of [['plate', plate], ['knob', knob]]) {
      out[name] = {
        volume: R.measureVolume(shape),
        step: await shape.blobSTEP().text(),
        stl: await shape.blobSTL({ binary: false, tolerance: 0.01, angularTolerance: 0.1 }).text(),
      };
    }
    out.hlr = typeof R.makeProjectedEdges; // 隠線処理 (HLR) が使えること
    return out;
  },
  async ping() { return 'pong'; },
};

async function init({ wasm, glue, replicad }) {
  post({ type: 'progress', stage: '展開中' });
  const bin = await gunzipIfNeeded(wasm);
  post({ type: 'progress', stage: '初期化中' });
  (0, eval)(glue); // 起動用 JS (補正済み)。 globalThis.__OCModule を定義する
  // WASM の読み込み・初期化に失敗 (壊れたファイル・古いブラウザ・メモリ不足など) したときは、待ち続けずに失敗として知らせる
  let failInit;
  const failed = new Promise((_, rej) => { failInit = rej; });
  const OC = await Promise.race([globalThis.__OCModule({
    // WASM は同梱のバイナリを使い、外部への取得は一切行わない
    instantiateWasm(imports, done) {
      try { WebAssembly.instantiate(bin, imports).then((r) => done(r.instance, r.module), (err) => failInit(err)); } catch (err) { failInit(err); }
      return {};
    },
  }), failed]);
  (0, eval)(replicad); // UMD。 self.replicad を定義する
  R = globalThis.replicad;
  R.setOC(OC);
}

self.onmessage = async (e) => {
  const m = e.data;
  if (m.type === 'init') {
    try { await init(m); post({ type: 'ready' }); } catch (err) { post({ type: 'fail', error: String((err && err.message) || err) }); }
  } else if (m.type === 'call') {
    try {
      if (!ops[m.op]) throw new Error('未対応の操作: ' + m.op);
      post({ type: 'result', id: m.id, ok: true, result: await ops[m.op](m.args) });
    } catch (err) {
      post({ type: 'result', id: m.id, ok: false, error: String((err && err.message) || err) });
    }
  }
};
