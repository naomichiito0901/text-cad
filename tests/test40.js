// N-1: 命令用の列 (型・単位・必須・既定値・命令での呼び名) の整合。
//  - 表のすべての行 (part_kinds / solid / hole_p / slot_p) が、CMD_COLS か CMD_OUT のどちらか一方にある
//  - 型・単位・必須・既定値・例の値の形が正しい
//  - 命令での呼び名が、種類ごとに重ならず、動作の言葉・値なしの言葉とも重ならない
//  - 実際の読み取り (parseMech) と合う: 必須だけで読める / 必須を抜くとエラー / 省略できる項目は単独で読める /
//    既定値を書いても省いても同じ結果 / 列挙の外の値はエラー
//  - 文書 (docs/命令の文法.md) に、すべての呼び名が載っている
const { launch } = require('./browser');
const path = require('path');
const fs = require('fs');

(async () => {
  const b = await launch();
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });

  const r = await p.evaluate(() => {
    const A = window.__cad, T = A.NAME_TABLES, C = A.CMD_COLS, O = A.CMD_OUT, bad = { cover: [], shape: [], names: [], parse: [] };
    /* ---- 1. 表の行との対応 ---- */
    const rows = [];
    ['part_kinds', 'solid', 'hole_p', 'slot_p'].forEach((t) => T[t].forEach((row) => rows.push(`${t}.${row[0]}`)));
    const kindKeys = Object.keys(A.CMD_KIND_TABLE);
    rows.forEach((k) => {
      const inC = k in C || kindKeys.includes(k), inO = k in O;
      if (inC && inO) bad.cover.push(`${k}: CMD_COLS と CMD_OUT の両方にある`);
      if (!inC && !inO) bad.cover.push(`${k}: CMD_COLS にも CMD_OUT にもない`);
    });
    Object.keys(C).concat(Object.keys(O), kindKeys).forEach((k) => { if (!rows.includes(k)) bad.cover.push(`${k}: 表に行がない`); });
    Object.keys(O).forEach((k) => { if (!O[k]) bad.cover.push(`${k}: 理由がない`); });
    // 種類の呼び名は、種類ごとに、表の種類と合う
    Object.entries(A.CMD_KIND).forEach(([kind, names]) => { if (!T.part_kinds.some((x) => x[0] === kind)) bad.cover.push(`CMD_KIND ${kind}: 表にない`); if (!names.length) bad.cover.push(`CMD_KIND ${kind}: 呼び名がない`); });

    /* ---- 2. 形 ---- */
    const TYPES = ['pos', 'vec2', 'vec3', 'text', 'ref', 'name', 'enum'], UNITS = ['mm', '度', ''];
    const okEg = (c) => ({ pos: typeof c.eg === 'number' && c.eg > 0, vec2: Array.isArray(c.eg) && c.eg.length === 2 && c.eg.every(Number.isFinite), vec3: Array.isArray(c.eg) && c.eg.length === 3 && c.eg.every(Number.isFinite), text: typeof c.eg === 'string' && c.eg, ref: typeof c.eg === 'string' && c.eg, name: typeof c.eg === 'string' && c.eg, enum: (c.values || []).includes(c.eg) }[c.type]);
    Object.entries(C).forEach(([k, c]) => {
      const [t, key] = k.split('.');
      if (!TYPES.includes(c.type)) bad.shape.push(`${k}: 型 ${c.type}`);
      if (!UNITS.includes(c.unit)) bad.shape.push(`${k}: 単位 ${c.unit}`);
      if (![true, false, 'unlessThread'].includes(c.req)) bad.shape.push(`${k}: 必須 ${c.req}`);
      if (c.req === true && c.def !== null) bad.shape.push(`${k}: 必須なのに既定値がある`);
      if (c.def !== null && c.def !== undefined && !okEg({ ...c, eg: c.def })) bad.shape.push(`${k}: 既定値 ${JSON.stringify(c.def)} が型に合わない`);
      if (!okEg(c)) bad.shape.push(`${k}: 例の値 ${JSON.stringify(c.eg)} が型に合わない`);
      if (['pos', 'vec2', 'vec3'].includes(c.type) !== (c.unit !== '')) bad.shape.push(`${k}: 単位と型が合わない`);
      if ((c.type === 'vec2' || c.type === 'vec3') && !['pos', 'coord'].includes(c.elem)) bad.shape.push(`${k}: elem が pos か coord でない`);
      if (c.elem === 'pos' && Array.isArray(c.eg) && c.eg.some((v) => !(v > 0))) bad.shape.push(`${k}: elem が pos なのに例の値に 0 以下がある`);
      if (c.type === 'enum' && !(c.values && c.values.length)) bad.shape.push(`${k}: values がない`);
      (c.need || []).forEach((n) => { if (!T[t].some((x) => x[0] === n)) bad.shape.push(`${k}: need の ${n} が表にない`); });
      if (!c.cmd || !c.cmd.length) bad.shape.push(`${k}: 呼び名がない`);
      const isVec = c.type === 'vec2' || c.type === 'vec3', n = c.type === 'vec2' ? 2 : 3;
      (c.cmd || []).forEach((m) => {
        if (!m.n || /[\s:=,{}\[\]#]/.test(m.n)) bad.shape.push(`${k}: 呼び名 ${m.n} が空か、記号・空白を含む`);
        if (m.i !== undefined && (!isVec || !(m.i >= 0 && m.i < n))) bad.shape.push(`${k}: 呼び名 ${m.n} の i が合わない`);
        if (m.clear && c.req !== false) bad.shape.push(`${k}: 消す言葉 ${m.n} は、省略できる項目にだけ付けられる`);
      });
      if (isVec && !c.cmd.some((m) => m.i === undefined)) bad.shape.push(`${k}: 並び全体の呼び名がない`);
    });

    /* ---- 3. 呼び名の重なり ---- */
    const verbs = A.CMD_VERBS, words = Object.keys(A.CMD_WORDS), kindNouns = Object.values(A.CMD_KIND).flat();
    Object.entries(A.CMD_TABLES).forEach(([kind, t]) => {
      const seen = new Map();
      Object.keys(C).filter((k) => k.startsWith(t + '.')).forEach((k) => (C[k].cmd || []).forEach((m) => {
        const full = m.n;
        if (seen.has(full)) bad.names.push(`${kind}: 呼び名 ${full} が ${seen.get(full)} と ${k} で重なる`); seen.set(full, k);
        if (verbs.includes(full)) bad.names.push(`${k}: 呼び名 ${full} が動作の言葉と同じ`);
        if (words.includes(full) && !m.clear) bad.names.push(`${k}: 呼び名 ${full} が値なしの言葉と同じ`);
        // 種類の名前と同じ呼び名は、対象 (target) だけが「板」を使える
        if (kindNouns.includes(full) && !(k.endsWith('.target') && full === '板')) bad.names.push(`${k}: 呼び名 ${full} が種類の名前と同じ`);
      }));
      // 値なしの言葉 (貫通) は、clear の指定と、CMD_WORDS の両方にあるものだけが許される
    });
    words.forEach((w) => { if (verbs.includes(w) || kindNouns.includes(w)) bad.names.push(`値なしの言葉 ${w} が、動作・種類と同じ`); });
    new Set(verbs.concat(words, kindNouns)).forEach(() => {});
    // 種類の名前どうし (板・直方体・穴・長穴) が重ならない
    const kn = new Map(); Object.entries(A.CMD_KIND).forEach(([kind, names]) => names.forEach((n) => { if (kn.has(n)) bad.names.push(`種類の名前 ${n} が重なる`); kn.set(n, kind); }));

    /* ---- 4. 実際の読み取りと合う ---- */
    const base = { box: { name: 'base', size: [100, 50, 10] } };
    const mk = (kind, body) => {
      const items = [{ box: { ...base.box } }];
      if (kind === 'box') { items[0] = { box: body }; }
      else items.push({ [kind]: body });
      return { domain: 'mechanical', parts: items };
    };
    const parse = (kind, body) => { try { return JSON.stringify(A.parseMech(mk(kind, body))); } catch (e) { return 'ERR:' + e.message; } };
    const tableOf = (kind) => A.CMD_TABLES[kind];
    const only = (kind) => Object.entries(C).filter(([k]) => k.startsWith(tableOf(kind) + '.')).map(([k, c]) => [k.split('.')[1], c]);
    const withNeeds = (kind, key, c, body) => { body = { ...body, [key]: c.eg }; (c.need || []).forEach((n) => { body[n] = C[tableOf(kind) + '.' + n].eg; }); return body; };
    Object.keys(A.CMD_TABLES).forEach((kind) => {
      const cols = only(kind);
      const required = {}; cols.forEach(([key, c]) => { if (c.req === true) required[key] = c.eg; if (c.req === 'unlessThread') required[key] = c.eg; });
      if (kind === 'box') required.name = 'base'; // 板の識別名は、穴の対象に使う
      // 必須だけで読める。 穴は、板が要る対象 (target) に、板の名前を使う
      const fixRef = (b) => { if ('target' in b) b.target = 'base'; return b; };
      const r0 = parse(kind, fixRef({ ...required }));
      if (r0.startsWith('ERR:')) bad.parse.push(`${kind}: 必須だけでは読めない ${r0}`);
      // 必須を 1 つずつ抜くとエラー (ねじで直径を代えられる穴の直径は、ねじを足すと読める)
      cols.forEach(([key, c]) => {
        if (c.req === true) { const b = { ...required }; delete b[key]; if (!parse(kind, fixRef(b)).startsWith('ERR:')) bad.parse.push(`${kind}.${key}: 必須なのに、抜いても読める`); }
        if (c.req === 'unlessThread') {
          const b = { ...required }; delete b[key];
          if (!parse(kind, fixRef(b)).startsWith('ERR:')) bad.parse.push(`${kind}.${key}: 抜いても読める (ねじなし)`);
          if (parse(kind, fixRef({ ...b, thread: 'M6' })).startsWith('ERR:')) bad.parse.push(`${kind}.${key}: ねじがあれば抜いても読めるはず`);
        }
      });
      // 省略できる項目は、単独 (と、必要な組) で読める
      cols.forEach(([key, c]) => {
        if (c.req === true) return;
        let body = fixRef({ ...required });
        if (key === 'thread') delete body.diameter;
        if (key === 'thread_depth') { delete body.diameter; body.thread = 'M6'; }
        if (key === 'tilt_dir' || key === 'tilt') body = fixRef({ ...required });
        body = withNeeds(kind, key, c, body);
        if (c.need && c.need.includes('thread')) delete body.diameter;
        if (c.req === 'unlessThread' && key === 'diameter') return;
        const rr = parse(kind, body);
        if (rr.startsWith('ERR:')) bad.parse.push(`${kind}.${key}: 例の値で読めない ${rr}`);
        // 既定値を書いても、省いても、同じ結果
        if (c.def !== null && c.def !== undefined) {
          const b1 = { ...body }, b2 = { ...body }; delete b1[key]; b2[key] = c.def;
          (c.need || []).forEach((n) => { b1[n] = C[tableOf(kind) + '.' + n].eg; b2[n] = C[tableOf(kind) + '.' + n].eg; });
          const x = parse(kind, b1), y = parse(kind, b2);
          if (x.startsWith('ERR:') || x !== y) bad.parse.push(`${kind}.${key}: 既定値 ${JSON.stringify(c.def)} を書いても省いても同じにならない`);
        }
        // 列挙の外の値は、エラー
        if (c.type === 'enum') { const b = { ...body, [key]: 'q' }; if (!parse(kind, b).startsWith('ERR:')) bad.parse.push(`${kind}.${key}: 列挙の外の値が読めてしまう`); }
        // 正の数でない値は、エラー
        if (c.type === 'pos') { const b = { ...body, [key]: -1 }; if (!parse(kind, b).startsWith('ERR:')) bad.parse.push(`${kind}.${key}: 負の値が読めてしまう`); }
      });
    });
    return { bad, rows: rows.length, cols: Object.keys(C).length, names: Object.keys(C).reduce((a, k) => a.concat(C[k].cmd.map((m) => m.n)), []), kindNames: Object.values(A.CMD_KIND).flat(), words: Object.keys(A.CMD_WORDS), verbs: A.CMD_VERBS };
  });
  check('表のすべての行が、CMD_COLS か CMD_OUT のどちらか一方にある (表にない行・理由のない除外もない)', r.bad.cover.length === 0, r.bad.cover.join(' | '));
  check(`型・単位・必須・既定値・例の値の形が正しい (${r.cols} 行)`, r.bad.shape.length === 0, r.bad.shape.join(' | '));
  check('命令での呼び名が、種類ごとに重ならず、動作・値なしの言葉・種類の名前とも重ならない', r.bad.names.length === 0, r.bad.names.join(' | '));
  check('実際の読み取りと合う: 必須だけで読める・必須を抜くとエラー・省略できる項目は単独で読める・既定値は書いても省いても同じ・列挙の外と負の値はエラー', r.bad.parse.length === 0, r.bad.parse.join(' | '));
  const doc = fs.readFileSync(path.resolve(__dirname, '../docs/命令の文法.md'), 'utf8');
  const missing = [...new Set(r.names.concat(r.kindNames, r.words, r.verbs))].filter((n) => !/^[xyz]$/.test(n) && !doc.includes(n));
  check('文書 (docs/命令の文法.md) に、すべての呼び名・種類の名前・動作の言葉が載っている', missing.length === 0, missing.join(','));

  await b.close();
  console.log('ERRORS', errs);
  process.exit(errs.length ? 1 : 0);
})();
