/* =====================================================================
 * N-3: 命令による YAML の書き換え (docs/命令の文法.md「YAML の書き換えの範囲」)
 *   cyRun(text, 文, ctx)   → { ok: true, text, message, ctx } または { ok: false, code, message }。 失敗のときは、YAML を 1 文字も変えない
 *   書き換えは 1 行ずつ。 値の変更は、その値の文字の範囲だけを置き換える。 触らない行・コメントは 1 文字も変えない
 *   1 行の読み取り (cyScan) は、自分の読み取りと js-yaml の読み取りが一致した行だけを「書き換えてよい行」にする
 *   命令の履歴・取り消しは cmdSession / cmdExec / cmdUndo / cmdRedo (記録は画面の中だけ。 ハッシュにも納品物にも入れない)
 * ===================================================================== */
const CY_ORDER = {
  box: ['name', 'size', 'at', 'finish', 'corner_radius', 'chamfer', 'chamfer_bottom'],
  cylinder: ['name', 'diameter', 'height', 'at', 'tol', 'finish', 'chamfer', 'chamfer_bottom', 'fillet', 'fillet_bottom'],
  hole: ['target', 'diameter', 'thread', 'thread_depth', 'at', 'fit', 'tol', 'depth', 'cbore_d', 'cbore_depth', 'csk_d', 'csk_angle', 'tilt', 'tilt_dir'],
  slot: ['target', 'width', 'length', 'at', 'dir'],
};
const CY_LEN = { 'box.size': 3, 'box.at': 3, 'cylinder.at': 3, 'hole.at': 2, 'slot.at': 2 };
const CY_KIND_JA = { box: '板', cylinder: '円柱', hole: '穴', slot: '長穴' };
const cyKinds = () => { const o = {}; Object.keys(CMD_TABLES).forEach((k) => { o[k] = []; }); return o; };
const CY_MISSING = { // 足りないときの案内 (例つき)
  size: ['大きさ', '大きさ100×50×10'], diameter: ['直径 (またはねじ)', '直径8'], at: ['位置 (x・y)', 'x=20 y=25'], width: ['幅', '幅8'], length: ['長さ', '長さ28'], target: ['どの板か', '板 base'], cyl_d: ['直径', '直径20'], height: ['高さ', '高さ15'],
};
const cyFmt = (n) => { const r = Math.round(n * 1e9) / 1e9; return String(Object.is(r, -0) ? 0 : r); };
const cyRaw = (v) => (Array.isArray(v) ? `[${v.map(cyFmt).join(', ')}]` : typeof v === 'number' ? cyFmt(v) : String(v));
const cyRefuse = (code, message) => ({ ok: false, code, message });
const cyShow = (v) => (Array.isArray(v) ? `(${v.map(cyFmt).join(', ')})` : typeof v === 'number' ? cyFmt(v) : String(v));
const cyJaName = (kind, key) => { const c = CMD_COLS[`${CMD_TABLES[kind]}.${key}`]; return c ? c.cmd[0].n : key; };
function cyKeyEn(kind, key) { const lk = nameLookup(CMD_TABLES[kind], false); const e = lk.en(key); if (e !== null) return e; const f = lk.fromJa(key); return f !== null ? f : key; }
function cyTextOk(v) { try { const o = jsyaml.load(`{k: ${v}}`); return !!o && o.k === v; } catch (e) { return false; } }

/* ---- 1 行 (「- box: {…}」の形) を読む。 戻り値: { indent, kindKey, open, close, entries: [{key, ks, ke, vs, ve, elems, raw}], tail } または { bad: 理由 } ---- */
function cyScan(line) {
  const L = line.replace(/\r$/, '');
  const m = /^(\s*)-\s+([^\s:{}\[\],#'"&*!|>%@`]+):\s*\{/.exec(L);
  if (!m) return { bad: '「- 種類: {…}」の 1 行の形ではありません' };
  const n = L.length, open = m[0].length - 1, entries = [], bad = (why) => ({ bad: why });
  let i = open + 1, close = -1;
  const skip = () => { while (i < n && L[i] === ' ') i++; };
  skip();
  if (L[i] === '}') close = i;
  while (close < 0) {
    const ks = i;
    while (i < n && !/[\s:,{}\[\]'"#&*!|>%@`]/.test(L[i])) i++;
    if (i === ks) return bad('項目名を読めません');
    const ke = i;
    if (L[i] !== ':' || L[i + 1] !== ' ') return bad('「項目名: 値」の形ではありません');
    i++; skip();
    const vs = i; let elems = null;
    if (L[i] === '[') {
      let j = i + 1, es = j; elems = [];
      for (;;) {
        if (j >= n) return bad('「]」が閉じていません');
        const c = L[j];
        if (/['"{\[#&*!|>`]/.test(c)) return bad('並びの中に、扱えない文字があります');
        if (c === ',' || c === ']') {
          let s = es, e = j; while (s < e && L[s] === ' ') s++; while (e > s && L[e - 1] === ' ') e--;
          if (s === e) return bad('並びの中が空です');
          elems.push({ s, e, raw: L.slice(s, e) });
          if (c === ']') break;
          es = j + 1;
        }
        j++;
      }
      i = j + 1;
    } else {
      if (i >= n || /['"{\]#&*!|>%@`]/.test(L[i])) return bad('値を読めません');
      while (i < n && L[i] !== ',' && L[i] !== '}') { if (/['"{\[\]#`]/.test(L[i])) return bad('値に、扱えない文字があります (引用符・括弧など)'); i++; }
    }
    let ve = i; while (ve > vs && L[ve - 1] === ' ') ve--;
    if (ve === vs) return bad('値がありません');
    entries.push({ key: L.slice(ks, ke), ks, ke, vs, ve, elems, raw: L.slice(vs, ve) });
    i = ve; skip();
    if (L[i] === ',') { i++; skip(); if (L[i] === '}') return bad('末尾にカンマがあります'); continue; }
    if (L[i] === '}') { close = i; break; }
    return bad('値のあとが読めません');
  }
  const tail = L.slice(close + 1);
  if (!/^\s*(#.*)?$/.test(tail)) return bad('閉じの } のあとに文字があります');
  let parsed;
  try { parsed = jsyaml.load(L.slice(open, close + 1)); } catch (e) { return bad('YAML として読めません'); }
  if (!parsed || typeof parsed !== 'object' || Object.keys(parsed).length !== entries.length
    || entries.some((e) => JSON.stringify(parsed[e.key]) !== JSON.stringify(jsyaml.load(e.raw)))) return bad('値の読み取りが一致しません (値の中にカンマなどがあります)');
  return { indent: m[1], kindKey: m[2], open, close, entries, tail };
}
const cyVal = (e) => jsyaml.load(e.raw);

/* ---- YAML 全体を読み、parts: の項目の位置を出す ---- */
const cyIndent = (t) => t.length - t.trimStart().length;
const cyBlank = (t) => !t.trim() || /^\s*#/.test(t);
function cyDoc(text) {
  const lines = text.split('\n'), cr = /\r\n/.test(text);
  if (lines.every((l) => cyBlank(l.replace(/\r$/, '')))) return { empty: true, lines, cr, items: [], byKind: cyKinds(), partsLine: -1 };
  let spec;
  try { spec = jsyaml.load(text); } catch (e) { return { err: `YAML に書式エラーがあるため、命令は受け付けられません${e.mark ? ` (${e.mark.line + 1} 行目)` : ''}。 YAML の欄で直してください` }; }
  if (!isObj(spec)) return { err: 'YAML の最上位が「項目: 値」の形ではないため、命令では変更できません。 YAML を直接直してください' };
  const dom = spec.domain !== undefined ? spec.domain : spec['分野'];
  if (dom !== undefined && dom !== 'mechanical') return { err: `機械部品 (domain: mechanical) 以外の YAML は、まだ命令では変更できません (domain: ${dom})` };
  const lk = nameLookup('mech_top', true), tops = {};
  for (const k of Object.keys(spec)) { const en = lk.en(k) !== null ? lk.en(k) : lk.fromJa(k); if (en !== null) { if (tops[en] !== undefined) return { err: `「${tops[en]}」と「${k}」が重なっています。 YAML を直接直してください` }; tops[en] = k; } }
  if (tops.features || tops.components || tops.assembly) return { err: 'features: / components: / assembly: の書き方の YAML は、まだ命令では変更できません。 parts: の書き方だけが対象です' };
  const doc = { lines, cr, items: [], byKind: cyKinds(), spec, partsLine: -1 };
  if (!tops.parts) { doc.lastEnd = -1; return doc; }
  const re = new RegExp(`^${tops.parts.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[ \\t]*:[ \\t]*(#.*)?$`);
  doc.partsLine = lines.findIndex((l) => re.test(l.replace(/\r$/, '')));
  if (doc.partsLine < 0 || !Array.isArray(spec[tops.parts])) return { err: 'parts: の書き方が「- 項目」の並びではないため、命令では変更できません。 YAML を直接直してください' };
  let k = doc.partsLine + 1; doc.lastEnd = doc.partsLine;
  const kl = nameLookup('part_kinds', false);
  while (k < lines.length) {
    const t = lines[k].replace(/\r$/, '');
    if (cyBlank(t)) { k++; continue; }
    const ind = cyIndent(t);
    if (ind === 0 && !/^-/.test(t)) break;
    if (!/^\s*-/.test(t)) return { err: `${k + 1} 行目: parts: の中の形が読めないため、命令では変更できません` };
    let end = k, j = k + 1;
    while (j < lines.length) { const u = lines[j].replace(/\r$/, ''); if (cyBlank(u)) { j++; continue; } if (cyIndent(u) > ind) { end = j; j++; continue; } break; }
    const km = /^\s*-\s+([^\s:]+):/.exec(t), kindKey = km ? km[1] : '';
    const kindEn = kl.en(kindKey) !== null ? kl.en(kindKey) : (kl.fromJa(kindKey) !== null ? kl.fromJa(kindKey) : kindKey);
    const it = { line: k, end, kind: kindEn, kindKey, pi: doc.items.length, scan: end === k ? cyScan(t) : { bad: '複数行の項目です' }, safe: false };
    if (CMD_TABLES[kindEn]) {
      const list = doc.byKind[kindEn]; list.push(it); it.n = list.length;
      if (!it.scan.bad) { const ks = it.scan.entries.map((e) => cyKeyEn(kindEn, e.key)); it.safe = new Set(ks).size === ks.length; if (!it.safe) it.scan = { bad: '同じ項目が、英語と日本語の名前で重ねて書かれています' }; }
    }
    doc.items.push(it); doc.lastEnd = end; k = end + 1;
  }
  if (doc.items.length !== spec[tops.parts].length) return { err: 'parts: の項目の数を、行から数えた結果と合わせられないため、命令では変更できません。 YAML を直接直してください' };
  return doc;
}
const cyEntry = (it, key) => (it.scan && !it.scan.bad ? it.scan.entries.find((e) => cyKeyEn(it.kind, e.key) === key) : null);
/* 板・円柱の識別名。 書いてなければ、parts の中の順番 (box + 順 / cylinder + 順) で決まる (core.js と同じ) */
const cyBoxName = (it) => { const e = cyEntry(it, 'name'); return e ? String(cyVal(e)) : `${it.kind}${it.pi + 1}`; };
const cyIsSolid = (kind) => kind === 'box' || kind === 'cylinder';
const cySolid = (it) => cyIsSolid(it.kind);
const cyLabel = (it) => (cySolid(it) ? `${CY_KIND_JA[it.kind]} ${cyBoxName(it)}` : `${CY_KIND_JA[it.kind]}${it.n}`);
const cyNameTaken = (doc, name, except) => doc.items.some((x) => cySolid(x) && x !== except && cyBoxName(x) === name); // 板・円柱の識別名は、どちらの種類とも重ならない
const cyLineText = (doc, it) => doc.lines[it.line].replace(/\r$/, '');
function cyResolveLast(doc, last) {
  if (!last || doc.empty) return null;
  const same = (it) => it.kind === last.kind && cyLineText(doc, it) === last.text;
  const at = doc.items.find((it) => it.line === last.line && same(it));
  if (at) return at;
  const all = doc.items.filter(same);
  return all.length === 1 ? all[0] : null;
}
const cyMakeLast = (doc, it) => ({ kind: it.kind, line: it.line, text: cyLineText(doc, it) });
function cyBoxOfItem(doc, it) { // 穴・長穴が指す板の名前 (円柱は板ではないので undefined = 「直前の板」を変えない)
  if (it.kind === 'cylinder') return undefined;
  if (it.kind === 'box') return cyBoxName(it);
  const e = cyEntry(it, 'target'); return e ? String(cyVal(e)) : null;
}

/* ---- 1 行を書き換える。 op: { t: 'set', key, raw } / { t: 'elem', key, i, raw, def } / { t: 'clear', key }。 戻り値: { line } または { err } ---- */
function cyEditLine(line, kind, op) {
  const cr = /\r$/.test(line) ? '\r' : '', L = line.replace(/\r$/, ''), sc = cyScan(L);
  if (sc.bad) return { err: sc.bad };
  const idx = sc.entries.findIndex((x) => cyKeyEn(kind, x.key) === op.key), e = idx >= 0 ? sc.entries[idx] : null;
  const ja = sc.entries.length > 0 && sc.entries.every((x) => nameLookup(CMD_TABLES[kind], false).en(x.key) === null);
  const keyName = () => (ja ? (nameLookup(CMD_TABLES[kind], false).toJa(op.key) || op.key) : op.key);
  const insert = (raw) => {
    const at = sc.entries.length ? sc.entries[sc.entries.length - 1].ve : sc.open + 1;
    return { line: L.slice(0, at) + (sc.entries.length ? ', ' : '') + `${keyName()}: ${raw}` + L.slice(at) + cr };
  };
  if (op.t === 'clear') {
    if (!e) return { line };
    let a, b;
    if (sc.entries.length === 1) { a = e.ks; b = e.ve; } else if (idx > 0) { a = sc.entries[idx - 1].ve; b = e.ve; } else { a = e.ks; b = sc.entries[1].ks; }
    return { line: L.slice(0, a) + L.slice(b) + cr };
  }
  if (op.t === 'set') return e ? { line: L.slice(0, e.vs) + op.raw + L.slice(e.ve) + cr } : insert(op.raw);
  // 並びの 1 要素
  const len = CY_LEN[`${kind}.${op.key}`] || 3;
  if (e) {
    if (!e.elems) return { err: `「${op.key}」の値が並び ([a, b]) ではありません` };
    if (op.i < e.elems.length) { const el = e.elems[op.i]; return { line: L.slice(0, el.s) + op.raw + L.slice(el.e) + cr }; }
    const arr = e.elems.map((x) => parseFloat(x.raw)); while (arr.length < len) arr.push((op.def || [])[arr.length] || 0);
    arr[op.i] = parseFloat(op.raw);
    return { line: L.slice(0, e.vs) + cyRaw(arr) + L.slice(e.ve) + cr };
  }
  if (!op.def) return { err: `「${op.key}」が行にないため、要素だけは書き換えられません` };
  const arr = op.def.slice(); arr[op.i] = parseFloat(op.raw);
  return insert(cyRaw(arr));
}

/* 指定 (specs) を 1 行に当てる。 戻り値: { line, changes: [{ key, before, after }], clears: [{ key, before }] } または { err: 結果 } */
function cyApplySpecs(doc, it, line, specs, cmd) {
  const kind = it.kind, table = CMD_TABLES[kind], touched = [], clears = [];
  const valueOf = (ln, key) => { const sc = cyScan(ln); const e = sc.bad ? null : sc.entries.find((x) => cyKeyEn(kind, x.key) === key); return e ? cyVal(e) : undefined; };
  const defOf = (key) => { const c = CMD_COLS[`${table}.${key}`]; return c && Array.isArray(c.def) ? c.def : null; };
  const before = {}; let ln = line;
  for (const sp of specs) {
    if (sp.op === 'noop') continue;
    const col = CMD_COLS[`${table}.${sp.key}`];
    if (!(sp.key in before)) before[sp.key] = valueOf(ln, sp.key);
    if (!touched.includes(sp.key)) touched.push(sp.key);
    let r;
    if (sp.op === 'clear') {
      if (before[sp.key] !== undefined && !clears.some((c) => c.key === sp.key)) clears.push({ key: sp.key, before: before[sp.key] });
      r = cyEditLine(ln, kind, { t: 'clear', key: sp.key });
    } else if (sp.i !== undefined) {
      let v = sp.value;
      if (sp.op === 'add') {
        const cur = valueOf(ln, sp.key), d = defOf(sp.key);
        const base = Array.isArray(cur) ? cur[sp.i] : (d ? d[sp.i] : undefined);
        if (typeof base !== 'number') return { err: cyRefuse('NO_VALUE', `「${cyJaName(kind, sp.key)}」の今の値がないため、「${v >= 0 ? '+' : ''}${v}」の相対指定はできません。 数を = で指定してください`) };
        v = base + v;
      }
      if (col.elem === 'pos' && !(v > 0)) return { err: cyRefuse('VALUE', `「${cyJaName(kind, sp.key)}」は 0 より大きい数にしてください (${cyFmt(v)})`) };
      r = cyEditLine(ln, kind, { t: 'elem', key: sp.key, i: sp.i, raw: cyFmt(v), def: defOf(sp.key) });
    } else {
      let v = sp.value;
      if (col.type === 'ref') {
        const boxes = doc.byKind.box;
        if (/^\d+$/.test(String(v))) { const b = boxes[parseInt(v, 10) - 1]; if (!b) return { err: cyRefuse('INDEX', `板${v} はありません (板は ${boxes.length} 個です)`) }; v = cyBoxName(b); }
        else if (!boxes.some((b) => cyBoxName(b) === v)) return { err: cyRefuse('NO_BOX', `「${v}」という板はありません`) };
      }
      if (col.type === 'text' || col.type === 'ref' || col.type === 'name') { if (!cyTextOk(String(v))) return { err: cyRefuse('TEXT', `「${v}」は、命令では書けない値です (引用符が必要・数に見える・記号を含む)。 YAML を直接直してください`) }; }
      r = cyEditLine(ln, kind, { t: 'set', key: sp.key, raw: cyRaw(v) });
    }
    if (r.err) return { err: cyRefuse('UNSAFE', `この項目は命令では変更できません。 YAML を直接直してください (${r.err})`) };
    ln = r.line;
  }
  const changes = [];
  for (const key of touched) {
    const after = valueOf(ln, key);
    if (clears.some((c) => c.key === key)) continue;
    if (JSON.stringify(before[key]) !== JSON.stringify(after)) changes.push({ key, before: before[key], after });
  }
  // 一緒に指定が要る項目
  const sc = cyScan(ln);
  if (!sc.bad) {
    const keys = new Set(sc.entries.map((x) => cyKeyEn(kind, x.key)));
    for (const x of keys) { const c = CMD_COLS[`${table}.${x}`]; const miss = c && c.need ? c.need.filter((nk) => !keys.has(nk)) : []; if (miss.length) return { err: cyRefuse('NEED', `「${cyJaName(kind, x)}」には「${miss.map((nk) => cyJaName(kind, nk)).join('・')}」も必要です。 続けて指定してください`) }; }
  }
  return { line: ln, changes, clears };
}
const cyChangeText = (kind, changes) => changes.map((c) => `${cyJaName(kind, c.key)}を ${c.before === undefined ? '(なし)' : cyShow(c.before)} → ${cyShow(c.after)}`).join('、');

/* 順番が変わると、名前のない板 (box + 順番) の名前が変わる。 その前に、断る */
function cyShiftGuard(doc, pi) {
  const bad = doc.items.filter((b) => cySolid(b) && b.pi > pi && !cyEntry(b, 'name'));
  return bad.length ? cyRefuse('SHIFT', `後ろに名前のない${bad.some((b) => b.kind === 'cylinder') ? '板・円柱' : '板'} (${bad.map(cyBoxName).join('・')}) があり、項目の順が変わると、その名前が変わってしまいます。 先に「名前」を付けてください (例: ${CY_KIND_JA[bad[0].kind]} ${cyBoxName(bad[0])} 名前 plate)`) : null;
}
function cyRefs(doc, name) { return doc.items.filter((x) => (x.kind === 'hole' || x.kind === 'slot') && cyBoxOfItem(doc, x) === name); }
const cySplice = (doc, at, del, add) => { const ls = doc.lines.slice(); ls.splice(at, del, ...add.map((s) => s + (doc.cr ? '\r' : ''))); return ls.join('\n'); };
function cyChangedLines(a, b) { // b の中で、a と違う行の番号 (0 から)
  const x = a.split('\n'), y = b.split('\n'); let p = 0;
  while (p < x.length && p < y.length && x[p] === y[p]) p++;
  let s = 0; while (s < x.length - p && s < y.length - p && x[x.length - 1 - s] === y[y.length - 1 - s]) s++;
  const out = []; for (let i = p; i < y.length - s; i++) out.push(i);
  return out;
}

/* ---- 命令 1 文を YAML に適用する ---- */
function cyRun(text, cmdText, ctx) {
  ctx = ctx || {};
  if (/材質|(^|\s)(SS\d{3}|SUS\d{3}[A-Z]?|S\d{2}C|A\d{4}|FC\d{3})(\s|$)/.test(cmdNormalize(cmdText))) return cyRefuse('PROJECT', '材質は案件の項目なので、命令では変えられません。 YAML の project: の下 (material:) を直接直してください');
  const doc = cyDoc(text);
  if (doc.err) return cyRefuse('YAML', doc.err);
  const lastItem = cyResolveLast(doc, ctx.last);
  const nameKinds = {}; doc.items.forEach((x) => { if (cySolid(x) && !(cyBoxName(x) in nameKinds)) nameKinds[cyBoxName(x)] = x.kind; });
  const cmd = parseCommand(cmdText, { lastKind: lastItem ? lastItem.kind : null, nameKinds });
  if (!cmd.ok) { const h = cmdHint(cmd); return { ok: false, code: h.code, message: h.message }; }
  const { verb, target, specs } = cmd, kind = target.kind;
  const done = (newText, message, touchedLine, lastBox, lastKeep) => {
    let nd; try { nd = cyDoc(newText); } catch (e) { nd = { err: String(e) }; }
    if (nd.err) return cyRefuse('INTERNAL', `書き換えた結果を読み直せませんでした。 YAML は変えていません (${nd.err})`);
    const it = touchedLine === null ? null : nd.items.find((x) => x.line === touchedLine);
    return { ok: true, text: newText, message, ctx: { last: it ? cyMakeLast(nd, it) : (lastKeep || null), lastBox: lastBox === undefined ? (ctx.lastBox || null) : lastBox } };
  };
  const real = specs.filter((x) => x.op !== 'noop');

  /* ---------- 追加 ---------- */
  if (verb === '追加') {
    if (real.some((x) => x.op === 'clear')) return cyRefuse('VERB_SPEC', '「追加」では、値を消す指定 (貫通など) は使えません');
    const vals = {}, elems = {};
    for (const sp of real) { if (sp.i === undefined) vals[sp.key] = sp.value; else (elems[sp.key] = elems[sp.key] || {})[sp.i] = sp.value; }
    for (const key of Object.keys(elems)) {
      if (vals[key] !== undefined) return cyRefuse('DUP', `「${cyJaName(kind, key)}」が、全体の指定と要素の指定で重なっています`);
      const len = CY_LEN[`${kind}.${key}`], d = CMD_COLS[`${CMD_TABLES[kind]}.${key}`].def, arr = [];
      for (let i = 0; i < len; i++) { const v = elems[key][i] !== undefined ? elems[key][i] : (d ? d[i] : undefined); if (v === undefined) { arr.length = 0; break; } arr.push(v); }
      if (arr.length === len) vals[key] = arr;
    }
    const missing = [];
    if (kind === 'box' && !vals.size) missing.push('size');
    if (kind === 'cylinder') { if (vals.diameter === undefined) missing.push('cyl_d'); if (vals.height === undefined) missing.push('height'); }
    if (kind === 'hole' && vals.diameter === undefined && vals.thread === undefined) missing.push('diameter');
    if (kind === 'slot') { if (vals.width === undefined) missing.push('width'); if (vals.length === undefined) missing.push('length'); }
    if ((kind === 'hole' || kind === 'slot') && !vals.at) missing.push('at');
    if (cyIsSolid(kind) && vals.name === undefined) { let k = doc.items.length + 1; while (cyNameTaken(doc, `${kind}${k}`)) k++; vals.name = `${kind}${k}`; }
    if (cyIsSolid(kind) && cyNameTaken(doc, String(vals.name))) return cyRefuse('DUP', `「${vals.name}」という名前の${CY_KIND_JA[doc.items.find((x) => cySolid(x) && cyBoxName(x) === String(vals.name)).kind]}は、すでにあります`);
    if (!cyIsSolid(kind) && vals.target === undefined) {
      const boxes = doc.byKind.box, lb = ctx.lastBox && boxes.find((b) => cyBoxName(b) === ctx.lastBox);
      if (lb) vals.target = cyBoxName(lb);
      else if (boxes.length === 1) vals.target = cyBoxName(boxes[0]);
      else if (!boxes.length) return cyRefuse('NO_BOX', `先に板を追加してください (例: 板 大きさ100×50×10)。 YAML は変えていません`);
      else missing.push('target');
    } else if (!cyIsSolid(kind)) {
      const t = String(vals.target), boxes = doc.byKind.box;
      if (/^\d+$/.test(t)) { const b = boxes[parseInt(t, 10) - 1]; if (!b) return cyRefuse('INDEX', `板${t} はありません (板は ${boxes.length} 個です)`); vals.target = cyBoxName(b); }
      else if (!boxes.some((b) => cyBoxName(b) === t)) return cyRefuse('NO_BOX', `「${t}」という板はありません`);
    }
    if (missing.length) {
      let suggest = null, hint = `値だけを答えてください (例: ${missing.map((k) => CY_MISSING[k][1]).join(' ')})`;
      if (missing.includes('target')) { const boxes = doc.byKind.box, nm = cyBoxName(boxes[boxes.length - 1]); suggest = `板 ${nm}`; hint = `板は ${boxes.map(cyBoxName).join('・')} があります。 板の名前を答えてください (「はい」なら ${nm})`; }
      return Object.assign(cyRefuse('ASK', `${CY_KIND_JA[kind]}を追加するには、${missing.map((k) => CY_MISSING[k][0]).join('・')}が必要です。 ${hint}。 YAML は変えていません`), { ask: { cmd: cmdText.trim(), suggest, target: missing.includes('target') } });
    }
    const parts = [];
    for (const key of CY_ORDER[kind]) {
      if (vals[key] === undefined) continue;
      const col = CMD_COLS[`${CMD_TABLES[kind]}.${key}`];
      if ((col.type === 'text' || col.type === 'ref' || col.type === 'name') && !cyTextOk(String(vals[key]))) return cyRefuse('TEXT', `「${vals[key]}」は、命令では書けない値です (引用符が必要・数に見える・記号を含む)。 YAML を直接直してください`);
      parts.push(`${key}: ${cyRaw(vals[key])}`);
    }
    const indent = doc.items.length ? /^(\s*)-/.exec(doc.lines[doc.items[0].line])[1] : '  ';
    const itemLine = `${indent}- ${kind}: {${parts.join(', ')}}`;
    let newText, line;
    if (doc.empty) {
      const base = text.trim() ? (text.endsWith('\n') ? text : text + '\n') : '';
      const nl = base ? base.split('\n').length - 1 : 0;
      newText = `${base}domain: mechanical\nparts:\n${itemLine}\n`; line = nl + 2;
    } else if (doc.partsLine < 0) {
      const base = text.replace(/\s*$/, '');
      newText = `${base}\nparts:\n${itemLine}\n`; line = base.split('\n').length + 1;
    } else { line = doc.lastEnd + 1; newText = cySplice(doc, line, 0, [itemLine]); }
    const nd = cyDoc(newText);
    if (nd.err) return cyRefuse('INTERNAL', `書き換えた結果を読み直せませんでした (${nd.err})。 YAML は変えていません`);
    const it = nd.items.find((x) => x.line === line);
    let desc;
    if (kind === 'box') desc = `板 ${vals.name} (${vals.size.map(cyFmt).join('×')}) を追加しました`;
    else if (kind === 'cylinder') desc = `円柱 ${vals.name} (直径${cyFmt(vals.diameter)}×高さ${cyFmt(vals.height)}) を追加しました`;
    else {
      const bits = [`板 ${vals.target}:`, CY_ORDER[kind].filter((k) => k !== 'target' && vals[k] !== undefined).map((k) => (k === 'at' ? `位置 ${vals.at.map(cyFmt).join('・')}` : k === 'fit' || k === 'thread' ? vals[k] : `${cyJaName(kind, k)}${cyShow(vals[k])}`)).join(', ')];
      desc = `${cyLabel(it)} (${bits.join(' ')}) を追加しました`;
    }
    return done(newText, desc, line, kind === 'box' ? vals.name : kind === 'cylinder' ? undefined : vals.target);
  }

  /* ---------- 以降は、今ある項目が対象 ---------- */
  let it;
  if (target.last) it = lastItem;
  else if (target.index) { it = doc.byKind[kind][target.index - 1]; if (!it) return cyRefuse('INDEX', `${CY_KIND_JA[kind]}${target.index} はありません (${CY_KIND_JA[kind]}は ${doc.byKind[kind].length} 個です)`); }
  else {
    const hits = doc.items.filter((x) => cySolid(x) && cyBoxName(x) === target.name);
    if (hits.length > 1) return cyRefuse('AMBIGUOUS', `「${target.name}」は、${hits.map(cyLabel).join('・')} のどちらにも使われています。 番号 (板1・円柱1) で指してください`);
    it = hits[0];
    if (!it) { const all = doc.items.filter(cySolid); return cyRefuse('NO_TARGET', `「${target.name}」という板・円柱はありません (${all.map(cyLabel).join('・') || 'まだありません'})`); }
  }
  const lab = cyLabel(it), lastBox = cyBoxOfItem(doc, it);
  const refuseUnsafe = () => cyRefuse('UNSAFE', `この項目 (${lab}、${it.line + 1} 行目) は命令では変更できません。 YAML を直接直してください (${it.scan.bad || '読めない形です'})`);

  if (verb === '削除' && !specs.length) {
    if (it.end !== it.line) return cyRefuse('UNSAFE', `この項目 (${lab}、${it.line + 1} 行目) は複数行のため、命令では削除できません。 YAML を直接直してください`);
    if (it.kind === 'box') { const r = cyRefs(doc, cyBoxName(it)); if (r.length) return cyRefuse('REF', `${lab} は ${r.slice(0, 3).map(cyLabel).join('・')}${r.length > 3 ? ' など' : ''} が使っています。 先にそちらを削除してください`); }
    const g = cyShiftGuard(doc, it.pi); if (g) return g;
    const later = doc.byKind[kind].filter((x) => x.n > it.n);
    const note = later.length && !cyIsSolid(kind) ? ` (${later.slice(0, 3).map((x) => `${CY_KIND_JA[kind]}${x.n} は ${CY_KIND_JA[kind]}${x.n - 1}`).join('、')}${later.length > 3 ? ' ほか' : ''} になりました)` : '';
    const keep = lastItem && lastItem !== it ? Object.assign({}, ctx.last, { line: lastItem.line > it.line ? lastItem.line - 1 : lastItem.line }) : null; // 「直前の対象」は、番号ではなく項目そのものを指し続ける
    return done(cySplice(doc, it.line, 1, []), `${lab} を削除しました${note}`, null, it.kind === 'box' && ctx.lastBox === cyBoxName(it) ? null : undefined, keep);
  }

  if (!it.safe) return refuseUnsafe();
  const curLine = doc.lines[it.line];

  if (verb === '複製') {
    const g = cyShiftGuard(doc, it.pi); if (g) return g;
    let copy = curLine.replace(/\r$/, '').slice(0, it.scan.close + 1);
    const sp2 = specs.slice();
    if (cySolid(it) && !sp2.some((x) => x.key === 'name')) {
      let nm = `${cyBoxName(it)}2`, k = 2; while (cyNameTaken(doc, nm)) nm = `${cyBoxName(it)}${++k}`;
      sp2.push({ key: 'name', op: 'set', value: nm });
    }
    const r = cyApplySpecs(doc, it, copy, sp2, cmd); if (r.err) return r.err;
    copy = r.line;
    if (cySolid(it) && cyNameTaken(doc, String(cyVal(cyScan(copy).entries.find((e) => cyKeyEn(it.kind, e.key) === 'name'))))) return cyRefuse('DUP', `その名前の${CY_KIND_JA[it.kind]}は、すでにあります`);
    const newText = cySplice(doc, it.line + 1, 0, [copy]);
    const nd = cyDoc(newText); if (nd.err) return cyRefuse('INTERNAL', `書き換えた結果を読み直せませんでした (${nd.err})。 YAML は変えていません`);
    const ni = nd.items.find((x) => x.line === it.line + 1), at = cyEntry(ni, 'at');
    const extra = cySolid(it) ? `名前 ${cyBoxName(ni)}` : `位置 ${at ? cyVal(at).map(cyFmt).join('・') : '-'}`;
    return done(newText, `${lab} を複製して ${cyLabel(ni)} を追加しました (${extra})`, it.line + 1, cyBoxOfItem(nd, ni));
  }

  // 変更 / 移動 / 削除 (指定つき = 項目を消す)
  if (verb === '変更' && cySolid(it)) {
    const nm = real.find((x) => x.key === 'name' && x.op === 'set');
    if (nm && nm.value !== cyBoxName(it) && cyNameTaken(doc, String(nm.value), it)) return cyRefuse('DUP', `「${nm.value}」という名前は、すでに使われています`);
    if (nm && it.kind === 'box') { const r = cyRefs(doc, cyBoxName(it)); if (r.length && nm.value !== cyBoxName(it)) return cyRefuse('REF', `${lab} は ${r.slice(0, 3).map(cyLabel).join('・')}${r.length > 3 ? ' など' : ''} が名前で使っています。 名前は変えられません (先に参照を直してください)`); }
  }
  const r = cyApplySpecs(doc, it, curLine, specs, cmd); if (r.err) return r.err;
  const nameOf = (ln) => { const sc = cyScan(ln), e = sc.bad ? null : sc.entries.find((x) => cyKeyEn(it.kind, x.key) === 'name'); return e ? String(cyVal(e)) : null; };
  const lastB = it.kind === 'box' ? (nameOf(r.line) || cyBoxName(it)) : lastBox; // 円柱・穴・長穴: 円柱は undefined (直前の板を変えない)
  if (r.line === curLine && !r.clears.length) return { ok: true, text, message: `${lab} は、すでにその値です (変更なし)`, ctx: { last: cyMakeLast(doc, it), lastBox: lastB === undefined ? (ctx.lastBox || null) : lastB } };
  const newText = cySplice(doc, it.line, 1, [r.line.replace(/\r$/, '')]);
  const sets = r.changes.length ? cyChangeText(it.kind, r.changes) : '';
  let msg;
  const dClear = r.clears.find((c) => c.key === 'depth');
  if (r.clears.length && !r.changes.length) {
    msg = dClear && r.clears.length === 1 ? `${lab} を貫通にしました (深さ ${cyShow(dClear.before)} を消しました)` : `${lab} の ${r.clears.map((c) => `${cyJaName(it.kind, c.key)} ${cyShow(c.before)}`).join('、')} を消しました`;
  } else msg = `${lab} の${sets} に変えました${r.clears.length ? `。 ${r.clears.map((c) => `${cyJaName(it.kind, c.key)} ${cyShow(c.before)}`).join('、')} を消しました` : ''}`;
  return done(newText, msg, it.line, lastB);
}

/* =====================================================================
 * 命令の履歴・取り消し・やり直し (画面の中だけ。 YAML・ハッシュ・納品物には入れない)
 *   取り消しは「命令の前の YAML 全体」に戻す。 命令のあとに YAML が直接直されていたら、断る (直した内容を黙って消さない)
 * ===================================================================== */
function cmdSession() { return { steps: [], redo: [], hist: [], pending: null, ctx: { last: null, lastBox: null } }; }
function cmdPush(S, cmd, msg, ok) { S.hist.push({ cmd, msg, ok }); if (S.hist.length > 6) S.hist.shift(); }
/* 聞き返しの答え: 「はい」(案があるとき) か、値だけ。 新しい文 (動作か 板・穴・長穴 で始まる) なら、聞き返しはやめて、新しい命令として読む */
function cmdAnswer(S, cmdText) {
  const p = S.pending, ans = cmdNormalize(cmdText), first = ans.split(' ')[0];
  if (!p) return { cmd: cmdText };
  if (p.target && ans.split(' ').length === 1 && !CMD_KIND_RE.test(first) && !CMD_VERBS.includes(first) && !/^(はい|yes|y|ok)$/i.test(first)) return { cmd: `${p.cmd} 板 ${ans}` }; // 板の名前だけの答え
  if (CMD_VERBS.includes(first) || (CMD_KIND_RE.test(first) && !(p.target && first === '板'))) { S.pending = null; return { cmd: cmdText }; }
  if (/^(はい|yes|y|ok)$/i.test(ans)) {
    if (!p.suggest) return { ask: '「はい」で答えられる案がありません。 足りない値を書いてください' };
    return { cmd: `${p.cmd} ${p.suggest}` };
  }
  return { cmd: `${p.cmd} ${ans}` };
}
function cmdExec(S, text, cmdText) {
  const a = cmdAnswer(S, cmdText);
  if (a.ask) { const r = cyRefuse('ASK', a.ask); cmdPush(S, cmdText, r.message, false); return r; }
  const was = S.pending, run = a.cmd;
  const r = cyRun(text, run, S.ctx);
  if (!r.ok) {
    if (r.code === 'ASK' && r.ask) S.pending = r.ask;
    else if (!was || run === cmdText) S.pending = null; // 答えが読めなかったときは、聞き返しを残す (言い直せる)
    cmdPush(S, cmdText, r.message, false); return r;
  }
  S.pending = null;
  if (r.text !== text) { S.steps.push({ cmd: run, before: text, after: r.text, msg: r.message, ctxBefore: S.ctx, ctxAfter: r.ctx }); S.redo.length = 0; }
  S.ctx = r.ctx; r.changed = cyChangedLines(text, r.text); cmdPush(S, cmdText, r.message, true);
  return r;
}
function cmdUndo(S, text) {
  const st = S.steps[S.steps.length - 1];
  if (!st) { const r = cyRefuse('NONE', '取り消せる命令がありません'); cmdPush(S, '(取り消し)', r.message, false); return r; }
  if (text !== st.after) { const r = cyRefuse('EDITED', 'YAML が直接直されているため、命令の取り消しはできません。 YAML の欄で戻してください'); cmdPush(S, '(取り消し)', r.message, false); return r; }
  S.steps.pop(); S.redo.push(st); S.ctx = st.ctxBefore; S.pending = null;
  const message = `命令「${st.cmd}」を取り消しました`; cmdPush(S, '(取り消し)', message, true);
  return { ok: true, text: st.before, message, changed: cyChangedLines(st.after, st.before) };
}
function cmdRedo(S, text) {
  const st = S.redo[S.redo.length - 1];
  if (!st) { const r = cyRefuse('NONE', 'やり直せる命令がありません'); cmdPush(S, '(やり直し)', r.message, false); return r; }
  if (text !== st.before) { const r = cyRefuse('EDITED', 'YAML が直接直されているため、やり直しはできません'); cmdPush(S, '(やり直し)', r.message, false); return r; }
  S.redo.pop(); S.steps.push(st); S.ctx = st.ctxAfter; S.pending = null;
  const message = `命令「${st.cmd}」をやり直しました`; cmdPush(S, '(やり直し)', message, true);
  return { ok: true, text: st.after, message, changed: cyChangedLines(st.before, st.after) };
}
