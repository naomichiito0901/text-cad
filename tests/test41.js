// N-2: 命令の読み取り (parseCommand)。 ブラウザなしの純粋な関数のテスト。
//  - 命令ごとに「文 → 期待する読み取り結果」のゴールデン
//  - 表記の揺れ (全角・×・x・X・*・mm・助詞なしの語順) で同じ結果
//  - 読めない文は、理由と該当の言葉を返し、推測しない
//  - 同じ文は、何回読んでも同じ結果
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = ['names.js', 'cmd.js'].map((f) => fs.readFileSync(path.resolve(__dirname, '../src', f), 'utf8')).join('\n');
const ctx = vm.createContext({});
vm.runInContext(src + '\nthis.parseCommand = parseCommand; this.CMD_NAMES = CMD_NAMES;', ctx);
const parse = (t, c) => JSON.parse(JSON.stringify(ctx.parseCommand(t, c)));
const errs = [];
const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
const S = (key, value, extra) => ({ key, op: 'set', value, ...(extra || {}) });
const Si = (key, i, value) => ({ key, i, op: 'set', value });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* ---- 1. ゴールデン ---- */
const G = [
  // 追加
  ['板 100×50×10', null, { ok: true, verb: '追加', implicit: true, target: { kind: 'box' }, specs: [S('size', [100, 50, 10])] }],
  ['板 名前 base 大きさ 100×50×10', null, { ok: true, verb: '追加', implicit: true, target: { kind: 'box' }, specs: [S('name', 'base'), S('size', [100, 50, 10])] }],
  ['追加 板 名前=base 大きさ=100×50×10 仕上げ Ra1.6', null, { ok: true, verb: '追加', implicit: false, target: { kind: 'box' }, specs: [S('name', 'base'), S('size', [100, 50, 10]), S('finish', 'Ra1.6')] }],
  ['直方体 幅100 奥行50 高さ10', null, { ok: true, verb: '追加', implicit: true, target: { kind: 'box' }, specs: [Si('size', 0, 100), Si('size', 1, 50), Si('size', 2, 10)] }],
  ['穴 直径8 x=20 y=25 H7', null, { ok: true, verb: '追加', implicit: true, target: { kind: 'hole' }, specs: [S('diameter', 8), Si('at', 0, 20), Si('at', 1, 25), S('fit', 'H7')] }],
  ['穴 板 base 直径8 位置20,25', null, { ok: true, verb: '追加', implicit: true, target: { kind: 'hole' }, specs: [S('target', 'base'), S('diameter', 8), S('at', [20, 25])] }],
  ['穴 M6 x=15 y=15 上面', null, { ok: true, verb: '追加', implicit: true, target: { kind: 'hole' }, specs: [S('thread', 'M6'), Si('at', 0, 15), Si('at', 1, 15), { op: 'noop', word: '上面' }] }],
  ['穴 直径6 x=50 y=15 傾き30 傾き向き+x', null, { ok: true, verb: '追加', implicit: true, target: { kind: 'hole' }, specs: [S('diameter', 6), Si('at', 0, 50), Si('at', 1, 15), S('tilt', 30), S('tilt_dir', '+x')] }],
  ['長穴 幅8 長さ28 x=78 y=30 向きy', null, { ok: true, verb: '追加', implicit: true, target: { kind: 'slot' }, specs: [S('width', 8), S('length', 28), Si('at', 0, 78), Si('at', 1, 30), S('dir', 'y')] }],
  // 変更
  ['穴1 直径12', null, { ok: true, verb: '変更', implicit: true, target: { kind: 'hole', index: 1 }, specs: [S('diameter', 12)] }],
  ['変更 穴1 直径=12', null, { ok: true, verb: '変更', implicit: false, target: { kind: 'hole', index: 1 }, specs: [S('diameter', 12)] }],
  ['変更 穴1 直径 12mm', null, { ok: true, verb: '変更', implicit: false, target: { kind: 'hole', index: 1 }, specs: [S('diameter', 12)] }],
  ['base 高さ12', null, { ok: true, verb: '変更', implicit: true, target: { kind: 'box', name: 'base' }, specs: [Si('size', 2, 12)] }],
  ['直径12', { lastKind: 'hole' }, { ok: true, verb: '変更', implicit: true, target: { last: true, kind: 'hole' }, specs: [S('diameter', 12)] }],
  ['x=30 y=20', { lastKind: 'slot' }, { ok: true, verb: '変更', implicit: true, target: { last: true, kind: 'slot' }, specs: [Si('at', 0, 30), Si('at', 1, 20)] }],
  ['H8', { lastKind: 'hole' }, { ok: true, verb: '変更', implicit: true, target: { last: true, kind: 'hole' }, specs: [S('fit', 'H8')] }],
  ['穴1 貫通', null, { ok: true, verb: '変更', implicit: true, target: { kind: 'hole', index: 1 }, specs: [{ key: 'depth', op: 'clear' }] }],
  ['板1 位置 0,0,5', null, { ok: true, verb: '変更', implicit: true, target: { kind: 'box', index: 1 }, specs: [S('at', [0, 0, 5])] }],
  ['長穴1 向き x', null, { ok: true, verb: '変更', implicit: true, target: { kind: 'slot', index: 1 }, specs: [S('dir', 'x')] }],
  // 削除・複製・移動
  ['削除 穴2', null, { ok: true, verb: '削除', implicit: false, target: { kind: 'hole', index: 2 }, specs: [] }],
  ['削除 穴1 深さ', null, { ok: true, verb: '削除', implicit: false, target: { kind: 'hole', index: 1 }, specs: [{ key: 'depth', op: 'clear' }] }],
  ['削除 板 base', null, null],
  ['複製 穴1 x=50', null, { ok: true, verb: '複製', implicit: false, target: { kind: 'hole', index: 1 }, specs: [Si('at', 0, 50)] }],
  ['複製 穴1', null, { ok: true, verb: '複製', implicit: false, target: { kind: 'hole', index: 1 }, specs: [] }],
  ['移動 穴2 x+5', null, { ok: true, verb: '移動', implicit: false, target: { kind: 'hole', index: 2 }, specs: [{ key: 'at', i: 0, op: 'add', value: 5 }] }],
  ['移動 穴2 x-3 y+2.5', null, { ok: true, verb: '移動', implicit: false, target: { kind: 'hole', index: 2 }, specs: [{ key: 'at', i: 0, op: 'add', value: -3 }, { key: 'at', i: 1, op: 'add', value: 2.5 }] }],
  ['移動 穴2 x=-3 y=0', null, { ok: true, verb: '移動', implicit: false, target: { kind: 'hole', index: 2 }, specs: [Si('at', 0, -3), Si('at', 1, 0)] }],
  ['移動 x=20', { lastKind: 'hole' }, { ok: true, verb: '移動', implicit: false, target: { last: true, kind: 'hole' }, specs: [Si('at', 0, 20)] }],
];
let gi = 0;
G.forEach(([text, c, want]) => {
  gi++;
  if (want === null) return;
  const got = parse(text, c || {});
  check(`読み取り: ${text}${c ? ' (直前: ' + c.lastKind + ')' : ''}`, same(got, want), same(got, want) ? '' : JSON.stringify(got));
});

/* ---- 2. 表記の揺れ ---- */
const eq = (a, b, c) => { const x = parse(a, c || {}), y = parse(b, c || {}); delete x.implicit; delete y.implicit; check(`同じ結果: ${a}  =  ${b}`, x.ok === true && same(x, y), JSON.stringify(x)); };
eq('穴 直径８ ｘ=２０ ｙ＝２５', '穴 直径8 x=20 y=25');
eq('穴　直径8　x=20　y=25', '穴 直径8 x=20 y=25');
eq('板 100×50×10', '板 100x50x10'); eq('板 100×50×10', '板 100X50X10'); eq('板 100×50×10', '板 100*50*10'); eq('板 100×50×10', '板 100,50,10'); eq('板 100×50×10', '板 １００×５０×１０'); eq('板 100×50×10', '板 100×50×10mm');
eq('穴 直径8', '穴 直径=8'); eq('穴 直径8', '穴 直径 8'); eq('穴 直径8', '穴 直径8mm'); eq('穴 直径8', '穴 直径８ｍｍ'); eq('穴 直径8', '穴 直径8.0');
eq('穴 X=20 Y=25', '穴 x=20 y=25');
eq('直方体 100×50×10', '板 100×50×10');
eq('穴1 直径12', '変更 穴1 直径12'); eq('穴１ 直径12', '穴1 直径12');
eq('穴 直径「8」', '穴 直径8');

/* ---- 3. 読めない文 (理由の符号と、該当の言葉) ---- */
const E = [
  ['', null, 'EMPTY'],
  ['追加', null, 'NO_TARGET'],
  ['直径12', null, 'NO_TARGET'],
  ['穴1 経 12', null, 'UNKNOWN', '経'],
  ['穴1 直径', null, 'VALUE_MISSING'],
  ['穴1 直径abc', null, 'VALUE', 'abc'],
  ['穴1 直径0', null, 'VALUE'],
  ['穴1 直径-3', null, 'VALUE'],
  ['穴1 直径12cm', null, 'UNIT', '12cm'],
  ['穴1 直径12m', null, 'UNIT'],
  ['穴1 直径12inch', null, 'UNIT'],
  ['穴1 傾き30mm', null, 'UNIT'],
  ['穴1 傾き向き z', null, 'VALUE'],
  ['長穴1 向き z', null, 'VALUE'],
  ['板 100×50', null, 'VALUE'],
  ['板 100×0×10', null, 'VALUE'],
  ['板 100×50×10×2', null, 'VALUE'],
  ['穴0 直径8', null, 'INDEX', '穴0'],
  ['追加 穴1 直径8', null, 'VERB_TARGET'],
  ['削除 穴', null, 'VERB_TARGET'],
  ['複製 穴 x=3', null, 'VERB_TARGET'],
  ['穴1', null, 'NEEDS_SPEC'],
  ['変更 穴1', null, 'NEEDS_SPEC'],
  ['削除 穴1 直径', null, 'REQUIRED'],
  ['削除 穴1 x', null, 'VERB_SPEC'],
  ['削除 穴1 深さ=5', null, 'VALUE'],
  ['移動 穴1', null, 'NEEDS_SPEC'],
  ['移動 穴1 直径12', null, 'VERB_SPEC'],
  ['移動 穴1 上面', null, 'VERB_SPEC'],
  ['穴1 x+5', null, 'REL_ONLY_MOVE'],
  ['穴 直径8 直径9', null, 'DUP'],
  ['穴 x=1 位置2,3', null, 'DUP'],
  ['板 100×50×10 幅3', null, 'DUP'],
  ['穴 z=3', null, 'UNKNOWN', 'z=3'],
  ['長穴 直径8', null, 'UNKNOWN'],
  ['板 SS400', null, 'UNKNOWN', 'SS400'],
  ['穴 H7 H8', null, 'DUP'],
  ['穴1 貫通=1', null, 'VALUE'],
  ['穴1 上面あ', null, 'UNKNOWN'],
];
E.forEach(([text, c, code, word]) => {
  const got = parse(text, c || {});
  const ok = got.ok === false && got.code === code && (word === undefined || got.word === word) && /^読めませんでした。/.test(got.message);
  check(`読めない: 「${text}」→ ${code}${word ? ' (' + word + ')' : ''}`, ok, ok ? '' : JSON.stringify(got));
});

/* ---- 4. 決定性と、入力を変えないこと ---- */
const text = '穴 直径8 x=20 y=25 H7', a = parse(text, {}), b = parse(text, {});
check('同じ文は、何回読んでも同じ結果', same(a, b));
const c0 = { lastKind: 'hole' }, c1 = JSON.stringify(c0); parse('直径12', c0);
check('文脈 (ctx) を書き換えない', JSON.stringify(c0) === c1);
check('読めない文は、結果に specs を持たない (反映できない)', ['穴1 経 12', '穴 直径abc'].every((t) => { const r = parse(t, {}); return r.ok === false && !('specs' in r); }));
// 全角の空白だけ・コメントのような文
check('空白だけの文は、読めない', parse('　 ', {}).code === 'EMPTY');
// 表のすべての呼び名が、実際に読める (1 つずつ、種類ごと)
const T = { box: '板', cylinder: '円柱', hole: '穴', slot: '長穴' }, eg = (c) => (Array.isArray(c.eg) ? c.eg.join(',') : /\s/.test(String(c.eg)) ? `「${c.eg}」` : String(c.eg));
const all = [];
Object.keys(ctx.CMD_NAMES).forEach((kind) => ctx.CMD_NAMES[kind].forEach((e) => {
  if (e.word) return;
  const v = e.clear ? '' : e.i !== undefined ? String(e.col.eg[e.i]) : eg(e.col);
  const r = parse(`${T[kind]}1 ${e.n}${e.clear ? '' : '=' + v}`, {});
  if (!(r.ok === true && r.specs.length === 1 && r.specs[0].key === e.key)) all.push(`${kind}:${e.n} → ${JSON.stringify(r)}`);
}));
check('表のすべての呼び名 (種類ごと) が、「種類1 呼び名=例の値」で読める', all.length === 0, all.join(' | '));

console.log('ERRORS', errs);
process.exit(errs.length ? 1 : 0);
