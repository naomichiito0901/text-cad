/* =====================================================================
 * N-2: 命令の読み取り (docs/命令の文法.md)
 *   parseCommand(text, ctx) → { ok: true, verb, implicit, target, specs } または { ok: false, code, message, word? }
 *   YAML は触らない。 同じ文なら、必ず同じ結果 (AI は使わない)。 読めない文は、推測せず、理由を返す。
 *   ctx.lastKind: 直前に触った対象の種類 ('box' / 'cylinder' / 'hole' / 'slot')。 対象を書かない文で使う
 *   ctx.nameKinds: 識別名 → 種類 ('box' / 'cylinder') (識別名で対象を指す文で使う。 なければ box)
 *   target: { kind, index } (穴1) / { kind, name } (識別名) / { kind } (追加) / { last: true, kind } (直前の対象)
 *   specs : [{ key, i?, op: 'set' | 'add' | 'clear' | 'noop', value? }]  key は英語の項目名。 i は並びの何番目か
 * ===================================================================== */
function cmdNormalize(text) {
  return String(text).normalize('NFKC').replace(/−/g, '-').replace(/[　\t\r\n]+/g, ' ').trim();
}
function cmdTokens(s) { return s.match(/(?:[^\s「"]|「[^」]*」|"[^"]*")+/g) || []; }
function cmdUnquote(v) { return v.replace(/^「([^」]*)」$/, '$1').replace(/^"([^"]*)"$/, '$1'); }
const cmdFail = (code, message, extra) => Object.assign({ ok: false, code, message: `読めませんでした。 ${message}` }, extra || {});

/* 種類ごとの、項目の呼び名の一覧 (長い名前を先に) */
const CMD_NAMES = (() => {
  const out = {};
  Object.keys(CMD_TABLES).forEach((kind) => {
    const list = [];
    cmdColsOf(kind).forEach((k) => CMD_COLS[k].cmd.forEach((m) => list.push({ n: m.n, key: k.split('.')[1], i: m.i, clear: !!m.clear, col: CMD_COLS[k] })));
    if (kind === 'hole' || kind === 'slot') list.push({ n: '上面', word: true });
    list.sort((a, b) => b.n.length - a.n.length);
    out[kind] = list;
  });
  return out;
})();
const CMD_KIND_OF = (() => { const m = {}; Object.keys(CMD_KIND).forEach((k) => CMD_KIND[k].forEach((n) => { m[n] = k; })); return m; })();
const CMD_NUM = '\\d+(?:\\.\\d+)?';
const CMD_KIND_ALT = Object.keys(CMD_KIND_OF).sort((a, b) => b.length - a.length).join('|'); // 種類の呼び名 (長いものを先に)
const CMD_KIND_RE = new RegExp(`^(${CMD_KIND_ALT})(\\d+)?$`);

/* 数 (単位つきも可)。 失敗は { err } */
function cmdNumber(s, unit, what, rule) {
  const m = new RegExp(`^([+-]?${CMD_NUM})(mm|度|[a-zA-Z]+)?$`).exec(s);
  if (!m) return { err: cmdFail('VALUE', `${what} の値「${s}」は数ではありません`, { word: s }) };
  const u = m[2];
  if (u && u !== unit) {
    if (unit === 'mm' && /^(cm|m|inch|in)$/.test(u)) return { err: cmdFail('UNIT', `${what} の単位「${u}」は使えません。 mm で指定してください`, { word: s }) };
    return { err: cmdFail('UNIT', `${what} の単位「${u}」は使えません${unit ? ` (${unit} で指定してください)` : ''}`, { word: s }) };
  }
  const v = parseFloat(m[1]);
  if (rule === 'pos' && !(v > 0)) return { err: cmdFail('VALUE', `${what} は 0 より大きい数にしてください`, { word: s }) };
  return { v };
}

function parseCommand(text, ctx) {
  ctx = ctx || {};
  const s = cmdNormalize(text);
  if (!s) return cmdFail('EMPTY', '文が空です');
  const tokens = cmdTokens(s);
  let verb = null, pos = 0;
  if (CMD_VERBS.includes(tokens[0])) { verb = tokens[0]; pos = 1; }
  if (pos >= tokens.length) return cmdFail('NO_TARGET', `「${verb}」のあとに、対象 (板・円柱・穴・長穴) を書いてください`);

  /* ---- 対象 ---- */
  let target = null, implicitVerb = null;
  const t0 = tokens[pos], nm = CMD_KIND_RE.exec(t0);
  const nameStart = (kind, t) => (CMD_NAMES[kind] || []).some((e) => t.startsWith(e.n) || (/^[xyzXYZ]([=+\-\d.]|$)/.test(t) && e.n === t[0].toLowerCase()));
  const valueOnly = (kind, t) => (kind === 'hole' && (/^M\d+(?:\.\d+)?$/.test(t) || /^[A-Za-z]{1,2}\d{1,2}$/.test(t))) || (kind === 'box' && new RegExp(`^${CMD_NUM}(?:[×xX*,]${CMD_NUM})+(?:mm)?$`).test(t));
  const isSpec = (kind, t) => nameStart(kind, t) || valueOnly(kind, t);
  if (nm) {
    const kind = CMD_KIND_OF[nm[1]], index = nm[2] ? parseInt(nm[2], 10) : null;
    if (index === 0) return cmdFail('INDEX', `番号は 1 から始まります (${t0})`, { word: t0 });
    target = index ? { kind, index } : { kind };
    implicitVerb = index ? '変更' : '追加';
    pos++;
  } else if (ctx.lastKind && isSpec(ctx.lastKind, t0)) {
    target = { last: true, kind: ctx.lastKind }; implicitVerb = '変更';
  } else if (!ctx.lastKind && Object.keys(CMD_NAMES).some((k) => isSpec(k, t0))) {
    return cmdFail('NO_TARGET', '対象がありません。 先に 板・円柱・穴・長穴 のどれかを書いてください (例: 穴1 直径12)', { word: t0 });
  } else if (/^[^\s=+\-*×,.\d][^\s=,]*$/.test(t0) && !CMD_VERBS.includes(t0) && tokens.slice(pos + 1).some((t) => CMD_KIND_RE.test(t))) {
    return cmdFail('UNKNOWN', `「${t0}」が読めません (動作の書き間違いかもしれません)`, { word: t0 });
  } else if (/^[^\s=+\-*×,.\d][^\s=,]*$/.test(t0) && !CMD_VERBS.includes(t0) && !CMD_VERBS.includes(t0)) {
    target = { kind: (ctx.nameKinds && ctx.nameKinds[t0]) || 'box', name: t0 }; implicitVerb = '変更'; pos++;
  } else {
    return cmdFail('UNKNOWN', `「${t0}」が読めません`, { word: t0 });
  }
  if (!verb) verb = implicitVerb;
  const implicit = !CMD_VERBS.includes(tokens[0]);
  const kind = target.kind;
  if (verb === '追加' && (target.index || target.name || target.last)) return cmdFail('VERB_TARGET', '「追加」は、種類だけで指定します (例: 穴 直径8 x=20 y=25)');
  if (verb !== '追加' && !target.index && !target.name && !target.last) return cmdFail('VERB_TARGET', `「${verb}」は、番号か識別名で対象を指します (例: ${verb} ${CMD_KIND_JA[kind]}1)`);

  /* ---- 指定 ---- */
  const names = CMD_NAMES[kind], specs = [], rest = tokens.slice(pos);
  const seen = new Map();
  const put = (sp, word) => {
    const id = sp.key + (sp.i === undefined ? '' : '#' + sp.i), whole = sp.key + '#all';
    const clash = sp.i === undefined ? [...seen.keys()].some((k) => k === whole || k.startsWith(sp.key + '#')) : seen.has(id) || seen.has(whole);
    if (clash) return cmdFail('DUP', `「${word}」が、同じ項目の指定と重なっています`, { word });
    seen.set(sp.i === undefined ? whole : id, 1); specs.push(sp); return null;
  };
  for (let k = 0; k < rest.length; k++) {
    let t = rest[k];
    let e = null;
    const xyz = /^([xyzXYZ])([=+\-\d.].*)?$/.exec(t);
    if (xyz) e = names.find((x) => x.n === xyz[1].toLowerCase());
    if (!e) e = names.find((x) => t.startsWith(x.n));
    if (e && e.word) { if (t !== e.n) return cmdFail('UNKNOWN', `「${t}」が読めません`, { word: t }); if (verb === '削除' || verb === '移動') return cmdFail('VERB_SPEC', `「${verb}」では「${t}」は使えません`, { word: t }); specs.push({ op: 'noop', word: e.n }); continue; }
    if (!e) {
      // 値だけの書き方: 大きさ (板) / はめあい・ねじ (穴)
      if (verb !== '削除' && verb !== '移動') {
        if (kind === 'box' && new RegExp(`^${CMD_NUM}(?:[×xX*,]${CMD_NUM})+$`).test(t.replace(/mm$/, ''))) { const a = cmdSpecValue(names.find((x) => x.key === 'size' && x.i === undefined), t.replace(/mm$/, ''), verb, false); if (a.err) return a.err; const er = put({ key: 'size', op: 'set', value: a.value }, t); if (er) return er; continue; }
        if (kind === 'hole' && /^M\d+(?:\.\d+)?$/.test(t)) { const er = put({ key: 'thread', op: 'set', value: t }, t); if (er) return er; continue; }
        if (kind === 'hole' && /^[A-Za-z]{1,2}\d{1,2}$/.test(t)) { const er = put({ key: 'fit', op: 'set', value: t }, t); if (er) return er; continue; }
      }
      return cmdFail('UNKNOWN', `「${t}」が読めません`, { word: t, kind });
    }
    let r = xyz && e.n === xyz[1].toLowerCase() ? (xyz[2] || '') : t.slice(e.n.length);
    if (verb === '削除') {
      if (r) return cmdFail('VALUE', `「削除」では、項目名だけを書きます (「${t}」)`, { word: t });
      if (e.i !== undefined) return cmdFail('VERB_SPEC', `「${e.n}」だけを消すことはできません (「位置」のように、まとめて指定してください)`, { word: t });
      if (e.col.req !== false) return cmdFail('REQUIRED', `「${e.n}」は必須の項目なので、削除できません`, { word: t });
      const er = put({ key: e.key, op: 'clear' }, t); if (er) return er; continue;
    }
    if (e.clear) { if (r) return cmdFail('VALUE', `「${e.n}」には値がありません`, { word: t }); const er = put({ key: e.key, op: 'clear' }, t); if (er) return er; continue; }
    let explicit = false;
    if (r.startsWith('=')) { explicit = true; r = r.slice(1); }
    if (r === '') { if (k + 1 >= rest.length) return cmdFail('VALUE_MISSING', `「${e.n}」の値がありません`, { word: t }); r = rest[++k]; explicit = true; }
    const sv = cmdSpecValue(e, r, verb, explicit);
    if (sv.err) return sv.err;
    const er = put({ key: e.key, i: e.i, op: sv.rel ? 'add' : 'set', value: sv.value }, t); if (er) return er;
  }
  /* ---- 動作ごとの決まり ---- */
  const real = specs.filter((x) => x.op !== 'noop');
  if (verb === '変更' && !specs.length) return cmdFail('NEEDS_SPEC', '何を変えるかを書いてください (例: 直径12)');
  if (verb === '削除' && !specs.length) { /* 項目ごと削除 */ }
  if (verb === '移動') {
    if (!real.length) return cmdFail('NEEDS_SPEC', '移動先を書いてください (例: x=20 y=10 / x+5)');
    const bad = real.find((x) => x.key !== 'at');
    if (bad) return cmdFail('VERB_SPEC', '「移動」で使えるのは、位置・x・y・z だけです');
  }
  if (verb === '追加' && !real.length && !specs.length) { /* 必須の聞き返しは N-4 */ }
  if (verb !== '移動' && real.some((x) => x.op === 'add')) return cmdFail('REL_ONLY_MOVE', '「x+5」のような相対の指定は、「移動」でだけ使えます。 数を決めるときは x=20 のように = で書いてください');
  return { ok: true, verb, implicit, target, specs };
}

/* 項目 1 つの値を読む。 e: CMD_NAMES の行。 rel: 符号つきなら相対 */
function cmdSpecValue(e, raw, verb, explicit) {
  const c = e.col, what = e.n;
  const v = cmdUnquote(raw);
  if (c.type === 'enum') { if (!c.values.includes(v)) return { err: cmdFail('VALUE', `「${what}」は ${c.values.join(' / ')} のどれかです (「${v}」)`, { word: raw }) }; return { value: v }; }
  if (c.type === 'text' || c.type === 'ref' || c.type === 'name') { if (!v) return { err: cmdFail('VALUE_MISSING', `「${what}」の値がありません`) }; return { value: v }; }
  if (c.type === 'pos') { const n = cmdNumber(v, c.unit, what, 'pos'); return n.err ? { err: n.err } : { value: n.v }; }
  // vec: 全体 (i なし) か、要素 (x・y・z・幅・奥行・高さ)
  if (e.i !== undefined) {
    const rel = !explicit && /^[+-]/.test(v);
    const n = cmdNumber(v, c.unit, what, rel || c.elem === 'coord' ? '' : 'pos');
    if (n.err) return { err: n.err };
    return { value: n.v, rel };
  }
  const len = c.type === 'vec2' ? 2 : 3, parts = v.replace(/mm$/, '').split(/[×xX*,]/);
  if (parts.length !== len) return { err: cmdFail('VALUE', `「${what}」は ${len} つの数を 「×」か「,」で区切って書きます (例: ${len === 3 ? '100×50×10' : '20,25'})`, { word: raw }) };
  const out = [];
  for (const p of parts) { const n = cmdNumber(p, c.unit, what, c.elem === 'pos' ? 'pos' : ''); if (n.err) return { err: n.err }; out.push(n.v); }
  return { value: out };
}

/* ---- N-4: 読めなかった言葉への「もしかして」 (近さの決め方は決まっている。 AI は使わない) ----
 *   共通する文字の数が多い順 → 長さの差が小さい順 → 一覧の順。 英字は、1 文字違いまでを近いとみなす */
function cmdLev(a, b) {
  const d = []; for (let i = 0; i <= a.length; i++) { d[i] = [i]; } for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
function cmdSample(e) {
  if (!e || !e.col) return '';
  const c = e.col;
  if (e.clear) return '';
  if (c.type === 'enum') return c.values[0];
  if (c.type === 'vec3' && e.i === undefined) return '100×50×10';
  if (c.type === 'vec2' && e.i === undefined) return '20,25';
  if (c.type === 'text' || c.type === 'ref' || c.type === 'name') return e.key === 'fit' ? 'H7' : 'abc';
  return '12';
}
function cmdSuggest(word, kind) {
  const w = String(word || '').replace(/[\d=+\-.×*,]/g, '').replace(/[経巾]/g, (c) => ({ 経: '径', 巾: '幅' }[c])); // 字体の違い (経→径・巾→幅)
  if (!w) return null;
  let cands = [];
  if (kind && CMD_NAMES[kind]) CMD_NAMES[kind].forEach((e) => { if (!e.word && e.n.length > 1) cands.push({ n: e.n, e }); });
  else { CMD_VERBS.forEach((n) => cands.push({ n })); Object.keys(CMD_KIND_OF).forEach((n) => cands.push({ n })); }
  let best = null;
  cands.forEach((c, idx) => {
    let common = 0; new Set(w).forEach((ch) => { if (c.n.includes(ch)) common++; });
    if (!common && w.length >= 2 && /^[\x00-\x7f]+$/.test(w) && cmdLev(w.toLowerCase(), c.n.toLowerCase()) <= 1) common = w.length;
    const dist = new Set(w).size;
    if (!(common * 2 > dist || (dist <= 2 && common >= 1))) return;
    const sc = [common, -Math.abs(c.n.length - w.length), -idx];
    if (!best || sc[0] > best.sc[0] || (sc[0] === best.sc[0] && (sc[1] > best.sc[1] || (sc[1] === best.sc[1] && sc[2] > best.sc[2])))) best = { c, sc };
  });
  return best ? best.c : null;
}
const CMD_KIND_JA = { box: '板', cylinder: '円柱', hole: '穴', slot: '長穴' };
function cmdHint(fail) {
  if (fail.code !== 'UNKNOWN' || !fail.word) return fail;
  const k = fail.kind, s = cmdSuggest(fail.word, k), head = k ? `${CMD_KIND_JA[k]}${k === 'box' ? '' : '1'}` : '';
  let msg;
  if (s && s.e) msg = `もしかして: ${s.n} (例: ${head}${head ? ' ' : ''}${s.n}${cmdSample(s.e)})`;
  else if (s) msg = `もしかして: ${s.n} (例: ${CMD_VERBS.includes(s.n) ? `${s.n} 穴1` : `${s.n} 直径8 x=20 y=25`})`;
  else msg = k === 'hole' ? '書き方の例: 穴1 直径12 / 穴 直径8 x=20 y=25' : k === 'slot' ? '書き方の例: 長穴1 幅8 / 長穴 幅8 長さ28 x=78 y=30' : k === 'box' ? '書き方の例: 板 100×50×10 / 板1 高さ12' : k === 'cylinder' ? '書き方の例: 円柱 直径20 高さ15 / 円柱1 直径22' : '書き方の例: 穴1 直径12 / 板 100×50×10 / 削除 穴2';
  return Object.assign({}, fail, { message: `${fail.message} ${msg}` });
}

/* ---- N-5: 項目名のヘルプ (対応表・列から自動で作る。 手で書き足さない) ----
 *   cmdHelp() → { verbs: [{n, text}], words: [{n, text}], kinds: [{kind, ja, rows: [{key, names, type, rule, example}]}] }
 *   rows は、CMD_COLS の順。 example は、実際に読める文 (テストで、読めること・同じ値になることを確かめる) */
const CMD_VERB_HELP = {
  '追加': 'その種類の項目を作る (例: 穴 直径8 x=20 y=25)', '変更': '指定した項目の値を変える (例: 穴1 直径12)', '削除': '項目を消す。 値だけを消すときは項目名をつける (例: 削除 穴1 深さ)',
  '複製': '同じ内容の項目を作る。 変えたい値があれば書く (例: 複製 穴1 x=50)', '移動': '位置だけを変える。 x=20 y=10 (その位置) か x+5 y-3 (今の位置から) (例: 移動 穴2 x+5)',
};
const cmdEgText = (c, v) => {
  if (Array.isArray(v)) return v.join(c.type === 'vec3' ? '×' : ',');
  const t = String(v); return /\s/.test(t) ? `「${t}」` : t;
};
function cmdHelpType(c, e) {
  const u = c.unit ? ` (${c.unit})` : '';
  if (c.type === 'enum') return `${c.values.join(' / ')} のどれか`;
  if (c.type === 'pos') return `0 より大きい数${u}`;
  if (c.type === 'vec3') return `3 つの数${u} (${e.cmd.filter((m) => m.i !== undefined).map((m) => m.n).join('・')} を 1 つずつでも指定できる)`;
  if (c.type === 'vec2') return `2 つの数${u} (${e.cmd.filter((m) => m.i !== undefined).map((m) => m.n).join('・')} を 1 つずつでも指定できる)`;
  if (c.type === 'ref') return '板の名前';
  if (c.type === 'name') return '識別名';
  return '文字';
}
function cmdHelp() {
  const kinds = Object.keys(CMD_TABLES).map((kind) => {
    const t = CMD_TABLES[kind], ja = CMD_KIND[kind][0], rows = [];
    cmdColsOf(kind).forEach((k) => {
      const c = CMD_COLS[k], key = k.split('.')[1], names = c.cmd.map((m) => m.n);
      const main = c.cmd.find((m) => m.i === undefined && !m.clear) || c.cmd[0];
      const need = c.need ? `。 ${c.need.map((n) => { const m = CMD_COLS[`${t}.${n}`]; return m ? m.cmd[0].n : n; }).join('・')} と一緒に指定します` : '';
      const rule = (c.req === true ? '必須 (追加するとき)' : c.req === 'unlessThread' ? 'ねじを指定しないときは必須' : c.def !== null && c.def !== undefined ? `省略できる (既定 ${Array.isArray(c.def) ? c.def.join(',') : c.def})` : '省略できる') + need;
      const num = typeof c.eg === 'number' || Array.isArray(c.eg);
      const example = `${ja}1 ${main.n}${/^[\x00-\x7f]+$/.test(main.n) ? '=' : (num ? '' : '=')}${cmdEgText(c, c.eg)}`;
      rows.push({ key, names, type: cmdHelpType(c, { cmd: c.cmd }), rule, example, clear: c.cmd.filter((m) => m.clear).map((m) => m.n) });
    });
    return { kind, ja, rows };
  });
  return { verbs: CMD_VERBS.map((n) => ({ n, text: CMD_VERB_HELP[n] || '' })), words: Object.keys(CMD_WORDS).map((n) => ({ n, text: CMD_WORDS[n] })), kinds };
}
