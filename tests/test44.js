// N-4: 聞き返し (答え方)・読めない文の「もしかして」・直前の対象の追跡。 ブラウザなしの純粋な関数のテスト。
const fs = require('fs'), path = require('path'), vm = require('vm');
const rd = (f) => fs.readFileSync(path.resolve(__dirname, '../src', f), 'utf8');
const core = rd('core.js').split('\n').slice(0, 897).join('\n');
const ctx = vm.createContext({ jsyaml: require('js-yaml') });
vm.runInContext([core, rd('names.js'), rd('cmd.js'), rd('cmd-yaml.js')].join('\n') + '\nthis.cmdSession = cmdSession; this.cmdExec = cmdExec; this.cmdUndo = cmdUndo; this.cmdRedo = cmdRedo; this.cyRun = cyRun; this.parseCommand = parseCommand; this.cmdHint = cmdHint;', ctx);
const A = ctx, errs = [];
const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
const BASE = `domain: mechanical
parts:
  - box: {name: base, size: [100, 50, 10]}
`;
const TWO = BASE + `  - box: {name: plate, size: [60, 40, 5]}\n`;
const ex = (S, t, c) => A.cmdExec(S, t, c);

/* 1. 足りない → 聞き返し → 値だけで答える */
{
  const S = A.cmdSession(); let r = ex(S, BASE, '穴 直径8');
  check('聞き返し: YAML は変わらず、案内が出る', !r.ok && r.code === 'ASK' && /位置/.test(r.message) && /x=20 y=25/.test(r.message) && !r.text && S.steps.length === 0, r.message);
  const r2 = ex(S, BASE, 'x=20 y=25');
  check('答え: 値だけで追加される', r2.ok && /hole: \{target: base, diameter: 8, at: \[20, 25\]\}/.test(r2.text), r2.message);
  check('答えのあと、聞き返しは終わる', S.pending === null && S.steps.length === 1 && S.steps[0].cmd === '穴 直径8 x=20 y=25');
  const u = A.cmdUndo(S, r2.text);
  check('答えて追加した命令も 1 手で取り消せる', u.ok && u.text === BASE);
}
/* 2. 答えが足りない → もう一度聞く / 読めない答え → 聞き返しが残る */
{
  const S = A.cmdSession(); ex(S, BASE, '長穴 幅8');
  let r = ex(S, BASE, '長さ28');
  check('2 回に分けて答える: まだ足りなければ続けて聞く', !r.ok && r.code === 'ASK' && /位置/.test(r.message) && !/長さ/.test(r.message.split('必要です')[0].replace('長穴を追加するには、', '')), r.message);
  r = ex(S, BASE, 'x=78 y=30');
  check('2 回目の答えで追加される (向きは既定の x)', r.ok && /slot: \{target: base, width: 8, length: 28, at: \[78, 30\]\}/.test(r.text), r.message);
  const S2 = A.cmdSession(); ex(S2, BASE, '穴 直径8');
  r = ex(S2, BASE, 'x=あ');
  check('読めない答え: YAML は変えず、聞き返しは残る', !r.ok && S2.pending && S2.pending.cmd === '穴 直径8');
  r = ex(S2, BASE, 'x=20 y=25');
  check('言い直せば続きから追加される', r.ok);
}
/* 3. 「はい」: 案があるときだけ (板が複数で、どの板か) */
{
  const S = A.cmdSession(); let r = ex(S, TWO, '穴 直径8 x=10 y=10');
  check('板が複数: どの板かを聞く (案は最後の板)', !r.ok && r.code === 'ASK' && /plate/.test(r.message) && /はい/.test(r.message), r.message);
  r = ex(S, TWO, 'はい');
  check('「はい」で案の板に追加される', r.ok && /hole: \{target: plate, diameter: 8, at: \[10, 10\]\}/.test(r.text), r.message);
  const S2 = A.cmdSession(); ex(S2, TWO, '穴 直径8 x=10 y=10'); r = ex(S2, TWO, '板 base');
  check('板の名前で答える', r.ok && /target: base/.test(r.text), r.message);
  const S3 = A.cmdSession(); ex(S3, BASE, '穴 直径8'); r = ex(S3, BASE, 'はい');
  check('案がないときの「はい」: 変えず、値を求める', !r.ok && /案がありません/.test(r.message) && S3.pending);
  r = ex(S3, BASE, 'y=5 x=6');
  check('「はい」のあとでも、値で答えられる', r.ok && /at: \[6, 5\]/.test(r.text), r.message);
}
/* 4. 聞き返しの途中で新しい文を入れると、聞き返しはやめる */
{
  const S = A.cmdSession(); ex(S, BASE, '穴 直径8');
  const r = ex(S, BASE, '板 名前 b2 大きさ 10×10×10');
  check('新しい命令が優先される', r.ok && /name: b2/.test(r.text) && S.pending === null && S.steps[0].cmd.startsWith('板'), r.message);
  const r2 = ex(S, r.text, 'x=20 y=25');
  check('聞き返しが終わったあとの値だけの文は、通常どおり直前の対象への変更', S.pending === null && (r2.ok || r2.code !== 'ASK'));
}
/* 5. 取り消し/やり直しで聞き返しは消える。 YAML が変わっていても答えは今の YAML に対して読む */
{
  const S = A.cmdSession(); let r = ex(S, BASE, '穴 直径8 x=1 y=1'); const t1 = r.text;
  ex(S, t1, '穴 直径9'); A.cmdUndo(S, t1);
  check('取り消しで聞き返しは消える', S.pending === null);
  ex(S, t1, '長穴 幅8');
  r = ex(S, t1, 'dir');
  check('読めない答えは YAML を変えず、聞き返しを残す', !r.ok && S.steps.length === 0 && S.pending && S.pending.cmd === '長穴 幅8');
}
/* 6. 読めない: もしかして + 例 */
{
  const HOLE = BASE + '  - hole: {target: base, diameter: 8, at: [20, 25]}\n';
  const S = A.cmdSession(); let r = ex(S, HOLE, '穴1 経 12');
  check('「経」→ もしかして 直径 (例つき)', !r.ok && /読めませんでした/.test(r.message) && /もしかして: 直径 \(例: 穴1 直径12\)/.test(r.message), r.message);
  r = ex(S, HOLE, '穴1 ふぁいあ 3');
  check('近い言葉がなければ、書き方の例だけ', !r.ok && /書き方の例: 穴1 直径12/.test(r.message) && !/もしかして/.test(r.message), r.message);
  r = ex(S, HOLE, '追可 穴 直径8');
  check('動作の書き間違い → もしかして', !r.ok && /もしかして: 追加/.test(r.message), r.message);
  r = ex(S, HOLE, '板1 巾 5');
  check('板: 「巾」は近い言葉なし → 例', !r.ok && /板/.test(r.message), r.message);
  check('読めない文は YAML も聞き返しも変えない', S.steps.length === 0 && S.pending === null);
  const a = A.cyRun(HOLE, '穴1 経 12', {}), b = A.cyRun(HOLE, '穴1 経 12', {});
  check('同じ文は同じ答え (決まった手順)', JSON.stringify(a) === JSON.stringify(b));
}
/* 7. 直前の対象 */
{
  const S = A.cmdSession(); let t = BASE, r;
  r = ex(S, t, '穴 直径8 x=20 y=25'); t = r.text;
  r = ex(S, t, '穴 直径6 x=30 y=25'); t = r.text;
  r = ex(S, t, '直径7');
  check('直前の対象 = 最後に触った項目 (穴2)', r.ok && /穴2/.test(r.message) && /diameter: 7, at: \[30, 25\]/.test(r.text), r.message); t = r.text;
  r = ex(S, t, '削除 穴1'); t = r.text;
  r = ex(S, t, '直径5');
  check('前の穴を削除しても、直前の対象は同じ項目を指す (番号は 1 に変わる)', r.ok && /穴1/.test(r.message) && /diameter: 5, at: \[30, 25\]/.test(r.text), r.message); t = r.text;
  r = ex(S, t, '削除 穴1'); t = r.text;
  r = ex(S, t, '直径4');
  check('直前の対象を削除したあとは、対象なし (推測しない)', !r.ok && /対象/.test(r.message) && !r.text, r.message);
}
console.log('ERRORS', errs);
process.exit(errs.length ? 1 : 0);
