/* =====================================================================
 * features 形式の YAML (機械部品): スケッチ → 押し出し → 切り取り・穴・フィレット・面取り
 *   features:                       # parts: の代わりに書く (組立では components.<部品>.features:)
 *     - sketch: {id: base, plane: XY, at: 0, origin: [0, 0], rect: [80, 50]}
 *     - extrude: {id: body, sketch: base, depth: 12}
 *     - hole: {on: body.top, at: [15, 15], diameter: 6.6}
 *     - fillet: {edges: {parallel: z}, radius: 5}
 * ここでは、書き方を読んで確かめ (parseFeatures)、既存の parts: を features に展開する (expandMech)。
 * 形の生成は計算エンジン (kernel-worker.js の buildFeatures) が行う。
 * ===================================================================== */

/* 面の名前。 向きは、第三角法の図面で、その面が見える向きに合わせる:
   front = 正面図で見える面 (-y を向く) / back = 反対 (+y) / right = 右側面図で見える面 (+x) / left = 反対 (-x) / top = 上面図で見える面 (+z) / bottom = 反対 (-z) */
const FACE_NAMES = { top: [0, 0, 1], bottom: [0, 0, -1], front: [0, -1, 0], back: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0] };
const FACE_ALIAS_JA = { 上: 'top', 下: 'bottom', 手前: 'front', 奥: 'back', 左: 'left', 右: 'right' };
const FACE_HELP = 'top / bottom / front / back / left / right (日本語の別名: 上 / 下 / 手前 / 奥 / 左 / 右)';
const FEATURE_KINDS = ['sketch', 'extrude', 'revolve', 'cut', 'hole', 'fillet', 'chamfer'];
const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

function faceName(nm, ww) {
  const n = FACE_NAMES[nm] ? nm : FACE_ALIAS_JA[nm];
  if (!n) fail(`${ww}: 面の名前「${nm}」は ${FACE_HELP} のいずれかです`);
  return n;
}
/* 面の指定を読む: 'top' / 'body.top' / 'body.side.a' (多角形の辺の名前) / {normal: '+z', z: 12} / {face: 'top', which: 1}
   → { id, name, side, normal, at, which }。 which: 同じ向きの面が複数の高さにあるとき、外側から数えた何番目か */
function parseFaceRef(v, ww, ids) {
  if (typeof v === 'string') {
    const s = v.trim(), parts = s.split('.');
    let id = null, side = null, nm = s;
    if (parts.length === 3 && parts[1] === 'side') { id = parts[0]; side = parts[2]; nm = null; }
    else if (parts.length === 2) { id = parts[0]; nm = parts[1]; }
    else if (parts.length !== 1) fail(`${ww}: 面の指定「${s}」は、top や body.top、body.side.名前 の形式で書いてください`);
    if (id !== null && !ids.has(id)) fail(`${ww}: 面「${s}」の id「${id}」の押し出しがありません (これまでの id: ${[...ids].join(' / ') || 'なし'})`);
    if (side !== null) {
      const names = (ids.sides && ids.sides.get(id)) || new Set();
      if (!names.has(side)) fail(`${ww}: 面「${s}」の側面の名前「${side}」がありません (${names.size ? `${id} の側面の名前: ${[...names].join(' / ')}` : `${id} のスケッチ (polyline) に、側面の名前が付いていません。 点を {p: [x, y], name: 名前} の形式で書くと付けられます`})`);
      return { id, name: null, side, normal: null, at: null, which: null };
    }
    const name = faceName(nm, ww);
    return { id, name, side: null, normal: FACE_NAMES[name].slice(), at: null, which: null };
  }
  if (isObj(v)) {
    let which = null;
    if (v.which !== undefined) { if (!Number.isInteger(v.which) || v.which < 1) fail(`${ww}: which は 1 以上の整数です (外側から数えた何番目か)`); which = v.which; }
    if (v.face !== undefined) {
      const r = parseFaceRef(v.face, ww, ids);
      return { ...r, which };
    }
    const m = /^([+-])([xyz])$/.exec(String(v.normal ?? ''));
    if (!m) fail(`${ww}: 面の指定 {normal: +z, z: 12} の normal は +x / -x / +y / -y / +z / -z のいずれかです`);
    const normal = AXES[m[2]].map((c) => c * (m[1] === '-' ? -1 : 1));
    const at = v[m[2]] === undefined ? null : num(v[m[2]], `${ww} の ${m[2]}`);
    return { id: null, name: null, side: null, normal, at, which };
  }
  fail(`${ww}: 面は 'top' や 'body.top'、または {normal: +z, z: 12}、{face: top, which: 1} の形式で指定してください`);
}
function parseEdgeSel(v, ww, ids, nested) {
  if (typeof v === 'string' || Array.isArray(v)) v = { of: v };
  if (!isObj(v)) fail(`${ww}: edges は {parallel: z} や {of: top} の形式で指定してください`);
  const known = nested ? ['parallel', 'of', 'type', 'radius'] : ['parallel', 'of', 'type', 'radius', 'expect', 'except'];
  Object.keys(v).forEach((k) => { if (!known.includes(k)) fail(`${ww}: edges の「${k}」は使えません (${known.join(' / ')})`); });
  if (v.parallel === undefined && v.of === undefined && v.type === undefined && v.radius === undefined) fail(`${ww}: edges には条件が必要です (parallel / of / type / radius)`);
  const e = { parallel: null, of: null, type: null, radius: null, expect: null, except: null };
  if (v.parallel !== undefined) { if (!AXES[v.parallel]) fail(`${ww}: parallel は x / y / z のいずれかです`); e.parallel = v.parallel; }
  if (v.of !== undefined) e.of = (Array.isArray(v.of) ? v.of : [v.of]).map((r) => parseFaceRef(r, `${ww} の of`, ids));
  if (v.type !== undefined) { if (v.type !== 'line' && v.type !== 'circle') fail(`${ww}: type は line か circle です`); e.type = v.type; }
  if (v.radius !== undefined) e.radius = pos(v.radius, `${ww} の radius`);
  if (v.expect !== undefined) { if (!Number.isInteger(v.expect) || v.expect < 1) fail(`${ww}: expect は 1 以上の整数です`); e.expect = v.expect; }
  if (v.except !== undefined) e.except = parseEdgeSel(v.except, `${ww} の except`, ids, true);
  return e;
}
/* スケッチ (平面・位置・図形 1 つ) を読む */
function parseSketchBody(p, ww, ids) {
  const plane = String(p.plane ?? 'XY').toUpperCase();
  if (!['XY', 'XZ', 'YZ'].includes(plane)) fail(`${ww}: plane は XY / XZ / YZ のいずれかです`);
  let at = 0;
  if (typeof p.at === 'string' || isObj(p.at)) at = { ref: parseFaceRef(p.at, `${ww} の at`, ids) };
  else at = num(p.at, `${ww} の at`, 0);
  const origin = vec(p.origin, 2, `${ww} の origin`, [0, 0]);
  const shapes = ['rect', 'circle', 'slot', 'polyline', 'polygon'].filter((k) => p[k] !== undefined);
  if (shapes.length !== 1) fail(`${ww}: 図形は rect / circle / slot / polyline / polygon のうち 1 つだけ指定してください`);
  const k = shapes[0], v = p[k];
  let shape;
  if (k === 'rect') {
    const sz = vec(v, 2, `${ww} の rect`);
    if (sz.some((x) => x <= 0)) fail(`${ww}: rect の幅・奥行きは 0 より大きくしてください`);
    const r = p.corner_radius === undefined ? 0 : pos(p.corner_radius, `${ww} の corner_radius`);
    if (r && r >= Math.min(sz[0], sz[1]) / 2) fail(`${ww}: corner_radius は幅・奥行きの半分 (${nf(Math.min(sz[0], sz[1]) / 2)}) 未満にしてください`);
    shape = { k: 'rect', w: sz[0], d: sz[1], r };
  } else if (k === 'circle') shape = { k: 'circle', d: pos(v, `${ww} の circle (直径)`) };
  else if (k === 'slot') {
    if (!isObj(v)) fail(`${ww}: slot は {width: 8, length: 28, dir: x} の形式で書いてください`);
    const w = pos(v.width, `${ww} の slot.width`), len = pos(v.length, `${ww} の slot.length`), dir = String(v.dir ?? 'x');
    if (dir !== 'x' && dir !== 'y') fail(`${ww}: slot の dir は x か y です`);
    if (len <= w) fail(`${ww}: slot の length (全長) は width (幅) より大きくしてください`);
    shape = { k: 'slot', w, len, dir };
  } else if (k === 'polyline') {
    if (!Array.isArray(v) || v.length < 3) fail(`${ww}: polyline は [[x, y], ...] (または {p: [x, y], name: 名前}) の形式で、3 点以上を書いてください (最後は自動で最初につながります。 名前は、その点から次の点への辺 = 側面の名前です)`);
    const names = v.map((q) => (isObj(q) && q.name !== undefined ? String(q.name) : null));
    names.forEach((nm, i) => { if (nm !== null && (!/^[A-Za-z_][\w]*$/.test(nm) || names.indexOf(nm) !== i)) fail(`${ww}: polyline の辺の名前「${nm}」は、英数字と _ だけで、重複しないものにしてください`); });
    const pts = v.map((q, i) => vec(isObj(q) ? q.p : q, 2, `${ww} の polyline の ${i + 1} 点目`));
    pts.forEach((q, i) => { const r = pts[(i + 1) % pts.length]; if (Math.hypot(q[0] - r[0], q[1] - r[1]) < 1e-9) fail(`${ww}: polyline の ${i + 1} 点目と次の点が同じ位置です`); });
    shape = { k: 'poly', pts, names };
  } else {
    if (!isObj(v)) fail(`${ww}: polygon は {sides: 6, diameter: 20} の形式で書いてください`);
    if (!Number.isInteger(v.sides) || v.sides < 3) fail(`${ww}: polygon の sides は 3 以上の整数です`);
    shape = { k: 'polygon', n: v.sides, d: pos(v.diameter, `${ww} の polygon.diameter`) };
  }
  if (p.corner_radius !== undefined && k !== 'rect') fail(`${ww}: corner_radius は rect だけに指定できます`);
  return { plane, at, origin, shape };
}

/* 並べ方 (pattern): linear {count, pitch: [a, b]} / circular {count, center: [a, b], angle}。 戻り値: 最初の位置 p0 を、並べた位置 [[a, b], ...] にする関数の結果
   circular の angle は、全体で回す角度 (既定 360 = 1 周を count 等分。 360 未満は両端を含めて count 等分)。 向きは、a 軸 → b 軸の向きを正 (反時計回り) とする */
function parsePattern(v, ww, p0, allowCircular) {
  if (!isObj(v) || Object.keys(v).length !== 1 || !['linear', 'circular'].includes(Object.keys(v)[0])) fail(`${ww}: pattern は {linear: {count: 3, pitch: [20, 0]}} か {circular: {count: 6, center: [40, 25]}} の形式で書いてください`);
  const kind = Object.keys(v)[0], q = v[kind];
  if (!isObj(q)) fail(`${ww}: pattern.${kind} は {count: ..., ...} の形式で書いてください`);
  const ok = kind === 'linear' ? ['count', 'pitch'] : ['count', 'center', 'angle'];
  Object.keys(q).forEach((k) => { if (!ok.includes(k)) fail(`${ww}: pattern.${kind} の「${k}」は使えません (${ok.join(' / ')})`); });
  if (!Number.isInteger(q.count) || q.count < 2 || q.count > 200) fail(`${ww}: pattern.${kind} の count は 2 以上 200 以下の整数です (最初の 1 つを含めた個数)`);
  if (kind === 'linear') {
    const pitch = vec(q.pitch, 2, `${ww} の pattern.linear.pitch`);
    if (Math.hypot(pitch[0], pitch[1]) < 1e-9) fail(`${ww}: pattern.linear の pitch が 0 です`);
    return Array.from({ length: q.count }, (_, i) => [p0[0] + pitch[0] * i, p0[1] + pitch[1] * i]);
  }
  if (!allowCircular) fail(`${ww}: この形には circular は使えません (circle のスケッチの cut か、斜めでない穴なら使えます。 そのほかは linear を使ってください)`);
  const c = vec(q.center, 2, `${ww} の pattern.circular.center`);
  const ang = q.angle === undefined ? 360 : num(q.angle, `${ww} の pattern.circular.angle`);
  if (!(ang > 0 && ang <= 360)) fail(`${ww}: pattern.circular の angle は 0 より大きく 360 以下です`);
  const step = ang === 360 ? 360 / q.count : ang / (q.count - 1), r = Math.hypot(p0[0] - c[0], p0[1] - c[1]);
  if (r < 1e-9) fail(`${ww}: pattern.circular の center が、最初の位置と同じです (円の中心から離れた位置に置いてください)`);
  const a0 = Math.atan2(p0[1] - c[1], p0[0] - c[0]);
  return Array.from({ length: q.count }, (_, i) => { const t = a0 + (step * i * Math.PI) / 180; return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)].map((x) => Math.round(x * 1e9) / 1e9); });
}

/* features の一覧を読んで確かめる。 戻り値: 正規化した一覧 (計算エンジンへ渡す。 JSON にできる形) */
function parseFeatures(items, label, dimItems) {
  if (!Array.isArray(items) || !items.length) fail(`${label} は「- sketch: {...}」の形式の一覧で書いてください`);
  const out = [], ids = new Set(), sketches = new Map(), used = new Set();
  const claim = (id, ww) => { if (used.has(id)) fail(`${ww}: id「${id}」が重複しています`); used.add(id); };
  let bodies = 0;
  items.forEach((it, i) => {
    const w = `${label} の ${i + 1} 番目`;
    if (!isObj(it) || Object.keys(it).length !== 1) fail(`${w}: 「- sketch: {...}」の形式で書いてください (1 項目に 1 種類)`);
    const type = Object.keys(it)[0], p = it[type], ww = `${w} (${type})`;
    if (type === 'pattern') fail(`${ww}: pattern は単独の項目ではありません。 hole か cut の中に書きます (例: - hole: {on: top, at: [10, 10], diameter: 5, pattern: {linear: {count: 3, pitch: [20, 0]}}})`);
    if (!FEATURE_KINDS.includes(type)) fail(`${ww}: 未対応の種類です (使えるのは ${FEATURE_KINDS.join(' / ')})`);
    if (!isObj(p)) fail(`${ww}: 値は {キー: 値, ...} の形式にしてください`);
    const getSketch = () => {
      if (typeof p.sketch === 'string') {
        if (!sketches.has(p.sketch)) fail(`${ww}: スケッチ「${p.sketch}」がありません (これまでのスケッチ: ${[...sketches.keys()].join(' / ') || 'なし'})`);
        return sketches.get(p.sketch);
      }
      if (isObj(p.sketch)) return parseSketchBody(p.sketch, `${ww} の sketch`, ids);
      return fail(`${ww}: sketch にはスケッチの id か、{plane: XY, rect: [..]} の形式を書いてください`);
    };
    if (type === 'sketch') {
      const id = String(p.id ?? '');
      if (!id) fail(`${ww}: id が必要です (押し出しから sketch: <id> で参照します)`);
      claim(id, ww);
      const sk = parseSketchBody(p, ww, ids);
      sketches.set(id, sk);
      out.push({ t: 'sketch', id, ...sk });
    } else if (type === 'extrude' || type === 'cut') {
      const mode = type === 'cut' ? 'cut' : String(p.mode ?? 'add');
      if (mode !== 'add' && mode !== 'cut') fail(`${ww}: mode は add か cut です`);
      const sk = getSketch();
      const through = p.through === true;
      if (p.through !== undefined && typeof p.through !== 'boolean') fail(`${ww}: through は true か false です`);
      if (through && p.depth !== undefined) fail(`${ww}: through と depth は同時に指定できません`);
      if (through && mode === 'add') fail(`${ww}: through は切り取り (cut) だけに指定できます`);
      if (!through && p.depth === undefined) fail(`${ww}: depth ${mode === 'cut' ? '(または through: true)' : ''}が必要です`);
      const dir = String(p.direction ?? 'up');
      if (!['up', 'down', 'both'].includes(dir)) fail(`${ww}: direction は up / down / both のいずれかです`);
      let body = String(p.body ?? 'merge'), target = null;
      if (mode === 'add') {
        if (body !== 'merge' && body !== 'new') fail(`${ww}: body は merge (今の形につなげる) か new (別の立体として作り、部品の最後に融合する) です`);
      } else if (p.target !== undefined) {
        target = String(p.target);
        if (target !== 'all' && !ids.has(target)) fail(`${ww}: target「${target}」の押し出しがありません (これまでの id: ${[...ids].join(' / ') || 'なし'} / all)`);
      }
      let id = p.id === undefined ? null : String(p.id);
      if (id !== null) claim(id, ww);
      if (mode === 'add') {
        if (id === null) id = `body${++bodies}`, claim(id, ww);
        ids.add(id);
        ids.sides = ids.sides || new Map();
        ids.sides.set(id, new Set(sk.shape.k === 'poly' ? sk.shape.names.filter(Boolean) : []));
      }
      if (p.pattern !== undefined && mode !== 'cut') fail(`${ww}: pattern は、切り取り (cut) と hole にだけ付けられます`);
      const origins = p.pattern === undefined ? null : parsePattern(p.pattern, ww, sk.origin, sk.shape.k === 'circle');
      out.push({ t: 'extrude', id, mode, sk, depth: through ? null : pos(p.depth, `${ww} の depth`), through, dir, body, target, origins, tol: p.tol === undefined ? '' : String(p.tol), finish: p.finish === undefined ? '' : String(p.finish) });
    } else if (type === 'revolve') {
      Object.keys(p).forEach((k) => { if (!['id', 'sketch', 'axis', 'angle', 'center', 'mode', 'body', 'target', 'tol', 'finish'].includes(k)) fail(`${ww}: 「${k}」は使えません (id / sketch / axis / angle / center / mode / body / target / tol / finish)`); });
      const mode = String(p.mode ?? 'add');
      if (mode !== 'add' && mode !== 'cut') fail(`${ww}: mode は add か cut です`);
      const axis = String(p.axis ?? 'z');
      if (axis !== 'z') fail(`${ww}: axis は z だけです (z 軸のまわりに回します。 部品の中心を変えるときは center: [x, y])`);
      const sk = getSketch();
      if (sk.plane !== 'XZ') fail(`${ww}: revolve のスケッチは plane: XZ で書きます (x が回転軸 z からの半径、y 方向の値が高さ z になります)`);
      if (sk.shape.k !== 'rect' && sk.shape.k !== 'poly') fail(`${ww}: revolve のスケッチは rect か polyline で書きます (断面の形)`);
      if (sk.shape.k === 'rect' && sk.shape.r) fail(`${ww}: revolve のスケッチの rect には corner_radius を付けられません (polyline で書くか、回したあとに fillet を使ってください)`);
      const xs = (sk.shape.k === 'rect' ? [0, sk.shape.w] : sk.shape.pts.map((q) => q[0])).map((x) => x + sk.origin[0]);
      if (Math.min(...xs) < -1e-9) fail(`${ww}: スケッチの x (回転軸 z からの半径) が負になっています (最小 ${+Math.min(...xs).toFixed(6)})。 x が 0 以上になるように、origin や点を直してください`);
      if (Math.max(...xs) < 1e-9) fail(`${ww}: スケッチが回転軸の上にあり、体積ができません`);
      const angle = p.angle === undefined ? 360 : num(p.angle, `${ww} の angle`);
      if (!(angle > 0 && angle <= 360)) fail(`${ww}: angle は 0 より大きく 360 以下です (度)`);
      const center = vec(p.center, 2, `${ww} の center`, [0, 0]);
      let body = String(p.body ?? 'merge'), target = null;
      if (mode === 'add') {
        if (body !== 'merge' && body !== 'new') fail(`${ww}: body は merge (今の形につなげる) か new (別の立体として作り、部品の最後に融合する) です`);
      } else if (p.target !== undefined) {
        target = String(p.target);
        if (target !== 'all' && !ids.has(target)) fail(`${ww}: target「${target}」の押し出しがありません (これまでの id: ${[...ids].join(' / ') || 'なし'} / all)`);
      }
      let id = p.id === undefined ? null : String(p.id);
      if (id !== null) claim(id, ww);
      if (mode === 'add') {
        if (id === null) id = `body${++bodies}`, claim(id, ww);
        ids.add(id);
        ids.sides = ids.sides || new Map();
        ids.sides.set(id, new Set());
      }
      out.push({ t: 'revolve', id, mode, sk, angle, center, body, target, tol: p.tol === undefined ? '' : String(p.tol), finish: p.finish === undefined ? '' : String(p.finish) });
    } else if (type === 'hole') {
      if (p.on === undefined) fail(`${ww}: on (穴をあける面) が必要です。 例: on: top`);
      const on = parseFaceRef(p.on, `${ww} の on`, ids);
      if (p.through !== undefined && typeof p.through !== 'boolean') fail(`${ww}: through は true か false です`);
      if (p.through === true && p.depth !== undefined) fail(`${ww}: through と depth は同時に指定できません`);
      const h = parseHoleBase(p, ww, Infinity);
      const { pts, through } = holeSteps(h, 0, -1);
      const ats = p.pattern === undefined ? null : parsePattern(p.pattern, ww, h.at, !h.tilt);
      out.push({
        t: 'hole', on, at: h.at, ats, d: h.d, fit: h.fit, tol: h.tol, kind: h.kind, depth: h.depth, thread: h.thread, tilt: h.tilt, tdir: h.tdir || null,
        cbD: h.cbD || 0, cbDepth: h.cbDepth || 0, cskD: h.cskD || 0, cskAngle: h.cskAngle || 0,
        steps: pts.map((q) => ({ r: q.r, dz: -q.z })), through,
      });
    } else { // fillet / chamfer
      const key = type === 'fillet' ? 'radius' : 'distance';
      if (p.edges === undefined) fail(`${ww}: edges (辺の選び方) が必要です。 例: edges: {parallel: z}`);
      const edges = parseEdgeSel(p.edges, `${ww} の edges`, ids);
      const val = pos(p[key], `${ww} の ${key}`);
      let body = null;
      if (p.body !== undefined) { body = String(p.body); if (!ids.has(body)) fail(`${ww}: body「${body}」の押し出しがありません (これまでの id: ${[...ids].join(' / ') || 'なし'})`); }
      out.push({ t: type, edges, value: val, body });
    }
  });
  if (!out.some((f) => (f.t === 'extrude' || f.t === 'revolve') && f.mode === 'add')) fail(`${label} には、押し出し (extrude) か回転 (revolve) が 1 つ以上必要です`);
  // 追加の寸法 (dim:): 2 つの面の間の距離。 features の最後に並べる (形は変えない)
  if (dimItems !== undefined) {
    if (!Array.isArray(dimItems)) fail(`${label} の dim: は「- {from: ..., to: ...}」の形式の一覧で書いてください`);
    dimItems.forEach((d, i) => {
      const w = `dim の ${i + 1} 番目`;
      if (!isObj(d)) fail(`${w}: {from: body.left, to: body.right} の形式で書いてください`);
      Object.keys(d).forEach((k) => { if (!['from', 'to', 'text', 'tol', 'ref'].includes(k)) fail(`${w}: 「${k}」は使えません (from / to / text / tol / ref)`); });
      if (d.from === undefined || d.to === undefined) fail(`${w}: from と to (面の指定) が必要です`);
      out.push({ t: 'dim', from: parseFaceRef(d.from, `${w} の from`, ids), to: parseFaceRef(d.to, `${w} の to`, ids), text: d.text === undefined ? null : String(d.text), tol: sstr(d.tol), ref: d.ref === true });
    });
  }
  return out;
}

/* ---- 既存の parts: (box / cylinder / hole / slot) を features に展開する ---- */
const TDIR_NAMES = { '1,0': '+x', '-1,0': '-x', '0,1': '+y', '0,-1': '-y' };
const rnd = (v) => Math.round(v * 1e9) / 1e9;
// 解析済みの 1 つの部品 ({boxes, cyls}、部品の座標) から、features の一覧 (YAML に書く形) を作る
function expandMech(mech) {
  const items = [], cm = (s) => items.push({ comment: s });
  mech.boxes.forEach((b) => {
    const [x0, y0, z0] = b.at, [w, d, h] = b.size;
    cm(`box「${b.name}」${b.size.map(rnd).join(' × ')}`);
    items.push({ sketch: { id: `${b.name}_sk`, plane: 'XY', at: rnd(z0), origin: [rnd(x0), rnd(y0)], rect: [w, d], ...(b.cr ? { corner_radius: b.cr } : {}) } });
    items.push({ extrude: { id: b.name, sketch: `${b.name}_sk`, depth: h, body: 'new', ...(b.tol ? { tol: b.tol } : {}), ...(b.finish ? { finish: b.finish } : {}) } });
    if (b.ct) items.push({ chamfer: { edges: { of: `${b.name}.top` }, distance: b.ct, body: b.name } });
    if (b.cb) items.push({ chamfer: { edges: { of: `${b.name}.bottom` }, distance: b.cb, body: b.name } });
    b.holes.forEach((hh) => {
      const o = { on: `${b.name}.top`, at: [rnd(x0 + hh.at[0]), rnd(y0 + hh.at[1])] };
      if (!(hh.thread && Math.abs(hh.d - hh.thread.drill) < 1e-12)) o.diameter = hh.d;
      if (hh.thread) { o.thread = hh.thread.name; if (hh.thread.depth != null) o.thread_depth = hh.thread.depth; }
      if (hh.kind === 'counterbore') { o.cbore_d = hh.cbD; o.cbore_depth = hh.cbDepth; }
      if (hh.kind === 'countersink') { o.csk_d = hh.cskD; o.csk_angle = hh.cskAngle; }
      if (hh.depth != null) o.depth = hh.depth;
      if (hh.tilt) { o.tilt = hh.tilt; o.tilt_dir = TDIR_NAMES[hh.tdir.join(',')]; }
      if (hh.fit) o.fit = hh.fit;
      if (hh.tol) o.tol = hh.tol;
      items.push({ hole: o });
    });
    b.slots.forEach((sl) => items.push({ cut: { sketch: { plane: 'XY', at: rnd(z0 + h), origin: [rnd(x0 + sl.cx), rnd(y0 + sl.cy)], slot: { width: sl.w, length: sl.len, dir: sl.dir } }, through: true, target: b.name } }));
  });
  mech.cyls.forEach((c) => {
    cm(`cylinder「${c.name}」φ${rnd(c.d)} × ${rnd(c.h)}`);
    items.push({ sketch: { id: `${c.name}_sk`, plane: 'XY', at: rnd(c.at[2]), origin: [rnd(c.at[0]), rnd(c.at[1])], circle: c.d } });
    items.push({ extrude: { id: c.name, sketch: `${c.name}_sk`, depth: c.h, body: 'new', ...(c.tol ? { tol: c.tol } : {}), ...(c.finish ? { finish: c.finish } : {}) } });
    if (c.ft) items.push({ fillet: { edges: { of: `${c.name}.top` }, radius: c.ft, body: c.name } });
    else if (c.ct) items.push({ chamfer: { edges: { of: `${c.name}.top` }, distance: c.ct, body: c.name } });
    if (c.fb) items.push({ fillet: { edges: { of: `${c.name}.bottom` }, radius: c.fb, body: c.name } });
    else if (c.cb) items.push({ chamfer: { edges: { of: `${c.name}.bottom` }, distance: c.cb, body: c.name } });
  });
  return items;
}
/* YAML の 1 行 (flow 形式) に書く */
function yflow(v) {
  if (typeof v === 'number') return String(rnd(v));
  if (typeof v === 'boolean') return String(v);
  if (typeof v === 'string') return /^[A-Za-z_][\w.]*$/.test(v) ? v : `'${v.replace(/'/g, "''")}'`;
  if (Array.isArray(v)) return `[${v.map(yflow).join(', ')}]`;
  return `{${Object.entries(v).map(([k, x]) => `${k}: ${yflow(x)}`).join(', ')}}`;
}
function featuresYAML(items, indent) {
  const pad = ' '.repeat(indent);
  return items.map((it) => (it.comment ? `${pad}# ${it.comment}` : `${pad}- ${Object.keys(it)[0]}: ${yflow(Object.values(it)[0])}`)).join('\n');
}
/* 展開した features の全体 (読み取り専用の表示用)。 単品は features:、組立は components.<部品>.features: */
function expandedText(mech) {
  if (mech.features) return ''; // features で書かれた入力は、展開するものがない
  if (mech.assembly) {
    const lines = ['components:'];
    mech.assembly.defs.forEach((def) => {
      lines.push(`  ${def.key}:${def.title && def.title !== def.key ? `        # ${def.title}` : ''}`, '    features:', featuresYAML(expandMech(def.mech), 6));
    });
    lines.push('# assembly: (配置) は、今までと同じ書き方のまま変わりません');
    return lines.join('\n');
  }
  return ['features:', featuresYAML(expandMech(mech), 2)].join('\n');
}
/* 計算エンジンへ渡す部品の一覧: [{ key (組立の部品キー。単品は null), features (正規化済み), placements (組立の配置。単品は null) }] */
function featureParts(mech) {
  if (mech.assembly) {
    return mech.assembly.defs.map((def) => ({
      key: def.key, features: parseFeatures(expandMech(def.mech).filter((x) => !x.comment), `components.${def.key}.features`),
      placements: mech.assembly.insts.filter((i) => i.part === def.key).map((i) => ({ id: i.id, rotate: i.rotate, at: i.at })),
    }));
  }
  return [{ key: null, features: parseFeatures(expandMech(mech).filter((x) => !x.comment), 'features'), placements: null }];
}

/* ---- parts: の入力を、features に展開した形にして、計算エンジンの経路に乗せる (5-5) ----
   形 (3D 表示・STEP・干渉・断面・三面図) は、parts: の立体 (箱・円柱) を 1 つずつ features に展開した形から、計算エンジンが作る。
   立体ごとに作るのは、今までと同じ単位で干渉 (同じ部品どうしは除く) を調べ、部品ごとに融合するため。
   図面の寸法・中心線・引出し線は、今の parts: の記述 (legacy) をそのまま使う (test29 で、features に書き換えても同じ図面になることを確かめている)。
   legacy: parseMech(spec) の結果 (parts: / components + parts:。 組立は配置ずみの立体)。 戻り値は parseFeatureMech の仲間 */
function featuresFromLegacy(legacy) {
  const one = (o) => ({ boxes: o.at && o.size ? [o] : [], cyls: o.at && o.d ? [o] : [] });
  const items = [...legacy.boxes, ...legacy.cyls];
  const featParts = items.map((o) => ({
    key: o.name, inst: o.inst,
    features: parseFeatures(expandMech(one(o)).filter((x) => !x.comment), `parts の ${o.name}`),
    placements: null,
  }));
  const entry = featureInfoFor(featParts.map((p) => ({ key: p.key, features: p.features, placements: null }))); // 計算エンジンで形を求める (非同期)
  if (entry.state === 'error') fail(entry.error);
  if (entry.state === 'unavailable') fail('形は計算エンジンで作ります。 計算エンジンを読み込めなかったため、使えません (ページを読み込み直してください)');
  const info = entry.state === 'done' ? entry.info : null;
  const defMechs = legacy.assembly ? legacy.assembly.defs.map((d) => d.mech) : [legacy];
  return {
    features: true, single: true, legacy: true, boxes: [], cyls: [], featParts, featInfo: info, featState: entry.state,
    assembly: legacy.assembly || null,
    ann: { complete: true, unmapped: [], extraDims: defMechs.map(() => []), mech: legacy, defMechs },
  };
}

/* ---- features: で書かれた入力 (単品: features: / 組立: components.<部品>.features:) を、部品の一覧にする ----
   戻り値は parseMech の結果の仲間: { features: true, boxes: [], cyls: [], featParts, featInfo, featState, assembly }
   featParts: 計算エンジンへ渡す [{ key, features (正規化済み), placements ([{id, rotate, at}] 組立の配置。単品は null) }] */
function parseFeatureMech(spec) {
  let defs = null, insts = null, featParts;
  if (spec.components !== undefined || spec.assembly !== undefined) {
    if (spec.parts !== undefined || spec.features !== undefined) fail('組立 (components) と、最上位の parts: / features: は同時に書けません');
    const comps = spec.components;
    if (!isObj(comps) || !Object.keys(comps).length) fail('components: は「部品キー: {title, material, features}」の形式で書いてください');
    const hasParts = Object.values(comps).some((c) => isObj(c) && c.parts !== undefined);
    if (hasParts) fail('組立では、すべての部品を parts: か features: のどちらかにそろえてください (parts: と features: の部品は、まだ 1 つの組立に混ぜられません)');
    defs = new Map();
    Object.keys(comps).forEach((key, i) => {
      const c = comps[key];
      if (!isObj(c) || !Array.isArray(c.features)) fail(`components の「${key}」に features: の一覧が必要です`);
      defs.set(key, { key, n: i + 1, title: sstr(c.title) || key, material: sstr(c.material), drawing_no: sstr(c.drawing_no), features: parseFeatures(c.features, `components.${key}.features`, c.dim) });
    });
    insts = parseInsts(spec, defs);
    featParts = [...defs.values()].map((d) => ({ key: d.key, features: d.features, placements: insts.filter((i) => i.part === d.key).map((i) => ({ id: i.id, rotate: i.rotate, at: i.at })) }));
  } else {
    if (spec.parts !== undefined) fail('parts: と features: は同時に書けません');
    featParts = [{ key: null, features: parseFeatures(spec.features, 'features', spec.dim), placements: null }];
  }
  const entry = featureInfoFor(featParts); // 計算エンジンで形を求める (非同期)。 求まるまでは featState: 'pending'
  if (entry.state === 'error') fail(entry.error);
  if (entry.state === 'unavailable') fail('features の形は、計算エンジンで作ります。 計算エンジンを読み込めなかったため、使えません (ページを読み込み直してください。 Web 版を file:// で開いている場合は、オフライン版を使ってください)');
  const info = entry.state === 'done' ? entry.info : null;
  const mech = { features: true, boxes: [], cyls: [], featParts, featInfo: info, featState: entry.state, ann: null };
  if (info) { // 寸法の自動記入のための、形の記述 (box / cylinder / 穴 / 長穴) に直す
    const anns = featParts.map((fp) => annotate(fp, info.locals.find((q) => q.key === fp.key)));
    const complete = anns.every((a) => a.complete);
    mech.ann = { complete, unmapped: anns.flatMap((a, i) => a.unmapped.map((u) => (defs ? `${featParts[i].key}: ${u}` : u))), extraDims: anns.map((a) => a.dims) };
    if (complete) {
      if (defs) { const dm = new Map([...defs.values()].map((d, i) => [d.key, { ...d, mech: anns[i].mech }])); mech.ann.mech = placeInsts(dm, insts); mech.ann.defMechs = anns.map((a) => a.mech); }
      else { mech.ann.mech = anns[0].mech; mech.ann.defMechs = [anns[0].mech]; }
    }
  }
  if (defs) {
    mech.assembly = {
      defs: [...defs.values()].map((d) => ({
        key: d.key, n: d.n, title: d.title, material: d.material, drawing_no: d.drawing_no,
        mech: { features: true, boxes: [], cyls: [], featParts: [{ key: d.key, features: d.features, placements: null }], featInfo: info, featState: entry.state, single: true, ann: mech.ann, annIndex: [...defs.keys()].indexOf(d.key) },
      })),
      insts,
    };
  }
  return mech;
}

/* ---- features を、寸法の自動記入に使う「箱・円柱・穴・長穴」の記述に直す ----
   今の parts: と同じ形の記述に直せるフィーチャー (XY 平面の rect / circle の押し出し、上の面の穴、貫通の長穴の切り取り、上下の面取り・フィレット) は、
   今の寸法・中心線・引出し線の処理にそのまま渡す。 直せないものが 1 つでもあれば complete: false (全体の寸法だけを自動で記入し、警告を出す)。
   part: { key, features }  loc: 計算エンジンが求めた { bbox, report } */
function annotate(part, loc) {
  const fs = part.features, rep = (loc && loc.report) || { ext: {}, holes: {}, dims: [] };
  const boxes = new Map(), cyls = new Map(), unmapped = [], dims = [];
  const nm = (i, f) => `${i + 1} 番目 (${f.t === 'extrude' ? (f.mode === 'cut' ? 'cut' : 'extrude') : f.t}${f.id ? ' ' + f.id : ''})`;
  const eq = (a, b) => Math.abs(a - b) < 1e-6;
  fs.forEach((f, i) => {
    if (f.t === 'sketch') return;
    if (f.t === 'dim') return;
    if (f.t === 'revolve') { unmapped.push(nm(i, f)); return; }
    if (f.t === 'extrude' && f.mode === 'add') {
      const sk = f.sk, bb = rep.ext[f.id], sh = sk.shape;
      if (sk.plane === 'XY' && bb && sh.k === 'rect') {
        boxes.set(f.id, { name: f.id, size: [bb[1][0] - bb[0][0], bb[1][1] - bb[0][1], bb[1][2] - bb[0][2]], at: bb[0].slice(), holes: [], slots: [], tol: f.tol || '', finish: f.finish || '', cr: sh.r || 0, ct: 0, cb: 0 });
      } else if (sk.plane === 'XY' && bb && sh.k === 'circle') {
        cyls.set(f.id, { name: f.id, d: sh.d, h: bb[1][2] - bb[0][2], at: [(bb[0][0] + bb[1][0]) / 2, (bb[0][1] + bb[1][1]) / 2, bb[0][2]], tol: f.tol || '', finish: f.finish || '', ct: 0, cb: 0, ft: 0, fb: 0 });
      } else unmapped.push(nm(i, f));
    } else if (f.t === 'extrude') { // cut: 貫通の長穴 (XY 平面) だけ
      const sk = f.sk, box = boxes.get(f.target);
      if (f.through && sk.plane === 'XY' && sk.shape.k === 'slot' && box) {
        const sh = sk.shape;
        (f.origins || [sk.origin]).forEach((og) => box.slots.push({ w: sh.w, len: sh.len, dir: sh.dir, at: [og[0] - box.at[0], og[1] - box.at[1]], cx: og[0] - box.at[0], cy: og[1] - box.at[1], fit: '', tol: '' }));
      } else unmapped.push(nm(i, f));
    } else if (f.t === 'hole') {
      const info = rep.holes[i];
      const inBox = (b, q) => eq(b.at[2] + b.size[2], info.zTop) && q[0] >= b.at[0] - 1e-9 && q[0] <= b.at[0] + b.size[0] + 1e-9 && q[1] >= b.at[1] - 1e-9 && q[1] <= b.at[1] + b.size[1] + 1e-9;
      const list = (f.ats || [f.at]).map((q) => ({ q, box: info && info.zTop !== null ? info.ids.map((id) => boxes.get(id)).find((b) => b && inBox(b, q)) : null }));
      if (list.every((x) => x.box)) {
        list.forEach(({ q, box }) => {
          const h = { d: f.d, at: [q[0] - box.at[0], q[1] - box.at[1]], fit: f.fit, tol: f.tol, kind: f.kind, depth: f.depth, thread: f.thread, tilt: f.tilt };
          if (f.tdir) h.tdir = f.tdir;
          if (f.kind === 'counterbore') { h.cbD = f.cbD; h.cbDepth = f.cbDepth; }
          if (f.kind === 'countersink') { h.cskD = f.cskD; h.cskAngle = f.cskAngle; }
          box.holes.push(h);
        });
      } else unmapped.push(nm(i, f));
    } else { // fillet / chamfer: 1 つの押し出しの、上または下の面の外周だけ
      const ed = f.edges, of = ed.of && ed.of.length === 1 ? ed.of[0] : null;
      const id = f.body || (of && of.id), tgt = boxes.get(id) || cyls.get(id);
      if (of && of.id === id && (of.name === 'top' || of.name === 'bottom') && ed.parallel === null && ed.type === null && ed.radius === null && ed.except === null && tgt) {
        const top = of.name === 'top';
        if (f.t === 'chamfer') tgt[top ? 'ct' : 'cb'] = f.value;
        else if (cyls.has(id)) tgt[top ? 'ft' : 'fb'] = f.value;
        else unmapped.push(nm(i, f));
      } else unmapped.push(nm(i, f));
    }
  });
  // 追加の寸法 (dim:)
  (rep.dims || []).forEach((d) => dims.push(d));
  const mech = { boxes: [...boxes.values()], cyls: [...cyls.values()] };
  // 直した記述の外形が、実際の形の外形と同じこと (切り取りなどで外形が変わっていれば、直せていない)
  let complete = unmapped.length === 0 && (mech.boxes.length + mech.cyls.length) > 0;
  if (complete && loc) {
    const all = [...mech.boxes.map((b) => [b.at, b.at.map((v, k) => v + b.size[k])]), ...mech.cyls.map((c) => [[c.at[0] - c.d / 2, c.at[1] - c.d / 2, c.at[2]], [c.at[0] + c.d / 2, c.at[1] + c.d / 2, c.at[2] + c.h]])];
    const mn = [0, 1, 2].map((k) => Math.min(...all.map((q) => q[0][k]))), mx = [0, 1, 2].map((k) => Math.max(...all.map((q) => q[1][k])));
    if ([0, 1, 2].some((k) => !eq(mn[k], loc.bbox[0][k]) || !eq(mx[k], loc.bbox[1][k]))) { complete = false; unmapped.push('外形が、押し出しの合計と違います (切り取りなどで外形が変わっています)'); }
  }
  return { complete, unmapped, mech, dims };
}
