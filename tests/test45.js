// N-5: 命令の書き方のヘルプ (cmdHelp)。 項目の表 (CMD_COLS など) から自動で作ることを確かめる (ブラウザなし)。
//  - 表のすべての項目が、ヘルプに 1 回ずつ出る (手で書き足したものが混ざらない)
//  - ヘルプの「書き方の例」は、実際に読め、その項目に例の値が入る
//  - 動作・言葉の説明が、すべて書かれている
//  - 表を変えると、ヘルプも変わる (表に項目を足すと、ヘルプに出る)
const fs = require('fs'), path = require('path'), vm = require('vm');
const rd = (f) => fs.readFileSync(path.resolve(__dirname, '../src', f), 'utf8');
const core = rd('core.js').split('\n').slice(0, 897).join('\n');
const ctx = vm.createContext({ jsyaml: require('js-yaml') });
vm.runInContext([core, rd('names.js'), rd('cmd.js'), rd('cmd-yaml.js')].join('\n') + '\nthis.cmdHelp = cmdHelp; this.parseCommand = parseCommand; this.CMD_COLS = CMD_COLS; this.CMD_TABLES = CMD_TABLES; this.CMD_VERBS = CMD_VERBS; this.CMD_WORDS = CMD_WORDS;', ctx);
const A = ctx, errs = [];
const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
const H = A.cmdHelp();

/* 1. 表と 1 対 1 */
for (const k of H.kinds) {
  const t = A.CMD_TABLES[k.kind], keys = Object.keys(A.CMD_COLS).filter((x) => x.startsWith(t + '.')).map((x) => x.split('.')[1]);
  check(`${k.ja}: 表の項目 ${keys.length} 個がヘルプに 1 回ずつ`, JSON.stringify(k.rows.map((r) => r.key)) === JSON.stringify(keys));
}
/* 2. 例が読めて、その項目に例の値が入る */
let bad = [];
for (const k of H.kinds) for (const r of k.rows) {
  const c = A.CMD_COLS[`${A.CMD_TABLES[k.kind]}.${r.key}`], p = A.parseCommand(r.example, {});
  const sp = p.ok && p.specs.find((s) => s.key === r.key);
  const main = c.cmd.find((m) => m.i === undefined && !m.clear) || c.cmd[0];
  if (!sp || JSON.stringify(sp.value) !== JSON.stringify(c.eg)) bad.push(`${k.ja}.${r.key}: ${r.example} → ${JSON.stringify(p)}`);
  if (!r.example.includes(main.n)) bad.push(`${r.key}: 例に呼び名がない`);
}
check('すべての書き方の例が、読めて、例の値になる', !bad.length, bad.join(' | '));
/* 3. 呼び名・型・必須の表示 */
const hole = H.kinds.find((k) => k.kind === 'hole').rows;
const row = (k) => hole.find((r) => r.key === k);
check('穴: 直径は「必須」、はめあいは「省略できる」', /必須/.test(row('diameter').rule) && /省略できる/.test(row('fit').rule) && /ねじを指定しないときは必須/.test(row('diameter').rule));
check('穴: 位置は x・y の呼び名と 2 つの数', row('at').names.join() === '位置,x,y' && /2 つの数/.test(row('at').type) && /x・y/.test(row('at').type));
check('穴: 深さには「貫通」(消す言葉) がある', row('depth').clear.join() === '貫通');
check('穴: 組で指定する項目に「と一緒に」', /座ぐり深さ と一緒/.test(row('cbore_d').rule) && /ねじ と一緒/.test(row('thread_depth').rule));
check('穴: 傾き向きは選ぶ値と既定を出す', /\+x \/ -x \/ \+y \/ -y のどれか/.test(row('tilt_dir').type) && /既定 \+x/.test(row('tilt_dir').rule));
check('板: 大きさは 3 つの数・必須', /3 つの数/.test(H.kinds[0].rows.find((r) => r.key === 'size').type));
check('板: 位置の既定 0,0,0', /既定 0,0,0/.test(H.kinds[0].rows.find((r) => r.key === 'at').rule));
/* 4. 動作・言葉 */
check('動作 5 つの説明がすべてある', H.verbs.length === A.CMD_VERBS.length && H.verbs.every((v) => v.text.length > 5));
check('値を持たない言葉 (貫通・上面) の説明がある', H.words.map((w) => w.n).join() === Object.keys(A.CMD_WORDS).join() && H.words.every((w) => w.text));
/* 5. 表を変えると、ヘルプも変わる */
{
  const c2 = vm.createContext({ jsyaml: require('js-yaml') });
  vm.runInContext([core, rd('names.js').replace("'hole_p.tilt_dir':", "'hole_p.zzz_new': { type: 'pos', unit: 'mm', req: false, def: null, eg: 3, cmd: [{ n: '新項目' }] },\n  'hole_p.tilt_dir':"), rd('cmd.js')].join('\n') + '\nthis.h = cmdHelp();', c2);
  const r = c2.h.kinds.find((k) => k.kind === 'hole').rows.find((x) => x.key === 'zzz_new');
  check('表に項目を足すと、ヘルプに出る (手で足さなくてよい)', !!r && r.example === '穴1 新項目3' && r.names.join() === '新項目');
}
console.log('ERRORS', errs);
process.exit(errs.length ? 1 : 0);
