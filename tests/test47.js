// N-6: 命令の範囲に「円柱」を足した。 ブラウザなしの純粋な関数のテスト。
//  - 円柱の 追加 / 変更 / 移動 / 複製 / 削除 (番号・識別名・直前の対象)
//  - 板と円柱で呼び名が違う (「高さ」は、板では大きさの 3 つ目、円柱では高さ)
//  - 円柱は板ではない: 穴・長穴の対象にならず、「直前の板」も変えない
//  - 板・円柱の識別名は、互いに重ならない。 名前のない円柱 (cylinder + 順) も、順が変わる操作は断る
//  - 聞き返し (N-4)・もしかして・取り消し・日本語の項目名の行
const fs = require('fs'), path = require('path'), vm = require('vm');
const rd = (f) => fs.readFileSync(path.resolve(__dirname, '../src', f), 'utf8');
const core = rd('core.js').split('\n').slice(0, 897).join('\n');
const wf = rd('workflow.js'), hashSrc = wf.slice(wf.indexOf('function sstr'), wf.indexOf('function nextRev'));
const ctx = vm.createContext({ jsyaml: require('js-yaml') });
vm.runInContext([core, rd('names.js'), rd('cmd.js'), rd('cmd-yaml.js'), hashSrc].join('\n') + '\nthis.cyRun = cyRun; this.cmdSession = cmdSession; this.cmdExec = cmdExec; this.cmdUndo = cmdUndo; this.cmdRedo = cmdRedo; this.parseMech = parseMech; this.parseCommand = parseCommand; this.cmdHelp = cmdHelp; this.loadSpec = loadSpec;', ctx);
const A = ctx, errs = [];
const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
const J = (x) => JSON.stringify(x);
const run = (text, cmds) => { const S = A.cmdSession(); let t = text, last = null; for (const c of [].concat(cmds)) { last = A.cmdExec(S, t, c); if (!last.ok) return { S, text: t, last, failed: c }; t = last.text; } return { S, text: t, last }; };

const BASE = `# 見出し
domain: mechanical   # 分野
parts:
  - box: {name: base, size: [100, 50, 10], finish: Ra 1.6}   # 板
  - hole: {target: base, diameter: 8, at: [20, 25], fit: H7}
  - cylinder: {name: boss, diameter: 20, height: 15, at: [80, 25, 10]}   # 円柱
# 末尾
`;
const rep = (a, b) => BASE.replace(a, b);

/* ---- 1. ゴールデン ---- */
const G = [
  ['変更: 番号で直径', ['円柱1 直径22'], rep('diameter: 20, height', 'diameter: 22, height'), '円柱 boss の直径を 20 → 22 に変えました'],
  ['変更: 識別名で高さ (板の「高さ」とは別)', ['boss 高さ20'], rep('height: 15', 'height: 20'), '円柱 boss の高さを 15 → 20 に変えました'],
  ['変更: 板の「高さ」は、大きさの 3 つ目のまま', ['base 高さ12'], rep('size: [100, 50, 10]', 'size: [100, 50, 12]'), '板 base の大きさを (100, 50, 10) → (100, 50, 12) に変えました'],
  ['変更: 位置の x と z', ['円柱1 x=90 z=12'], rep('at: [80, 25, 10]', 'at: [90, 25, 12]'), '円柱 boss の位置を (80, 25, 10) → (90, 25, 12) に変えました'],
  ['移動: 相対 (コメントはそのまま)', ['移動 円柱1 x+5 y-5'], rep('at: [80, 25, 10]', 'at: [85, 20, 10]'), '円柱 boss の位置を (80, 25, 10) → (85, 20, 10) に変えました'],
  ['変更: 項目を足す (上丸め)', ['円柱1 上丸め2'], rep('at: [80, 25, 10]}', 'at: [80, 25, 10], fillet: 2}'), '円柱 boss の上丸めを (なし) → 2 に変えました'],
  ['変更: 公差と仕上げ (文字の値)', ['円柱1 公差g6 仕上げ「Ra 0.8」'], rep('at: [80, 25, 10]}', 'at: [80, 25, 10], tol: g6, finish: Ra 0.8}'), '円柱 boss の公差を (なし) → g6、仕上げを (なし) → Ra 0.8 に変えました'],
  ['変更: 項目を消す', ['円柱1 上丸め2', '削除 円柱1 上丸め'], BASE, '円柱 boss の 上丸め 2 を消しました'],
  ['変更: 名前', ['円柱1 名前 pin'], rep('name: boss', 'name: pin'), '円柱 boss の名前を boss → pin に変えました'],
  ['変更: 直前の対象 (種類を書かない文)', ['円柱1 直径22', '高さ18'], rep('diameter: 20, height: 15', 'diameter: 22, height: 18'), '円柱 boss の高さを 15 → 18 に変えました'],
  ['追加: 末尾に足す (名前は cylinder + 順)', ['円柱 直径10 高さ5'], BASE.replace('# 円柱\n', '# 円柱\n  - cylinder: {name: cylinder4, diameter: 10, height: 5}\n'), '円柱 cylinder4 (直径10×高さ5) を追加しました'],
  ['追加: 名前・位置つき', ['円柱 名前 pin 直径6 高さ8 x=10 y=10 z=10'], BASE.replace('# 円柱\n', '# 円柱\n  - cylinder: {name: pin, diameter: 6, height: 8, at: [10, 10, 10]}\n'), '円柱 pin (直径6×高さ8) を追加しました'],
  ['複製: 名前は 元 + 2 (コメントは写さない)', ['複製 円柱1 x=100'], BASE.replace('# 円柱\n', '# 円柱\n  - cylinder: {name: boss2, diameter: 20, height: 15, at: [100, 25, 10]}\n'), '円柱 boss を複製して 円柱 boss2 を追加しました (名前 boss2)'],
  ['削除: 行を消す', ['削除 円柱1'], rep('  - cylinder: {name: boss, diameter: 20, height: 15, at: [80, 25, 10]}   # 円柱\n', ''), '円柱 boss を削除しました'],
  ['円柱は「直前の板」を変えない (穴の対象は板のまま)', ['円柱 直径10 高さ5', '穴 直径5 x=1 y=1'], BASE.replace('# 円柱\n', '# 円柱\n  - cylinder: {name: cylinder4, diameter: 10, height: 5}\n  - hole: {target: base, diameter: 5, at: [1, 1]}\n'), '穴2 (板 base: 直径5, 位置 1・1) を追加しました'],
];
for (const [name, cmds, exp, msg] of G) {
  const r = run(BASE, cmds);
  check(`ゴールデン: ${name}`, r.last.ok && r.text === exp && r.last.message === msg, r.last.ok && r.text === exp ? J(r.last.message) : J({ failed: r.failed, msg: r.last.message, text: r.text }));
}

/* ---- 2. 空の欄から円柱 ---- */
{
  const r = run('', ['円柱 名前 boss 直径20 高さ15 x=80 y=25 z=10']);
  check('空の欄から円柱を追加できる (domain: mechanical と parts: を作る)', r.last.ok && r.text === 'domain: mechanical\nparts:\n  - cylinder: {name: boss, diameter: 20, height: 15, at: [80, 25, 10]}\n', J(r.text));
  const r2 = run('', ['円柱 直径20 高さ15']);
  check('円柱だけでも、板がなくてよい (穴と違い、板は要らない)', r2.last.ok);
}

/* ---- 3. 断る・聞き返す → YAML は 1 文字も変えない ---- */
{
  const S = A.cmdSession();
  const dup = `domain: mechanical\nparts:\n  - box: {name: x, size: [10, 10, 10]}\n  - cylinder: {name: x, diameter: 5, height: 5}\n`;
  const nameless = `domain: mechanical\nparts:\n  - box: {name: base, size: [100, 50, 10]}\n  - cylinder: {diameter: 20, height: 15}\n`;
  const cases = [
    ['存在しない番号', BASE, '円柱9 直径5'], ['板の項目は円柱に使えない', BASE, '円柱1 大きさ10×10×10'], ['円柱の項目は板に使えない', BASE, '板1 直径10'], ['穴の項目は円柱に使えない', BASE, '円柱1 深さ5'],
    ['名前の重複 (追加: 板と)', BASE, '円柱 名前 base 直径1 高さ1'], ['名前の重複 (変更: 板と)', BASE, '円柱1 名前 base'], ['名前の重複 (板を円柱の名前に)', BASE, 'base 名前 boss'],
    ['足りない値 (高さ)', BASE, '円柱 直径10'], ['足りない値 (直径)', BASE, '円柱 高さ10'], ['必須を消す (直径)', BASE, '削除 円柱1 直径'], ['0 以下', BASE, '円柱1 直径0'],
    ['穴の対象に円柱は使えない', BASE, '穴 直径5 x=1 y=1 板 boss'], ['同じ名前が板と円柱にある → どちらか決められない', dup, 'x 高さ5'],
    ['名前のない円柱が後ろにあるとき、前を消すと名前が変わる → 断る', nameless, '削除 板1'], ['単位 (cm)', BASE, '円柱1 直径2cm'],
  ];
  for (const [name, text, cmd] of cases) {
    const r = A.cmdExec(S, text, cmd);
    check(`変えない: ${name}`, !r.ok && r.text === undefined && !!r.message, `${cmd} → ${r.message}`);
  }
  check('変えない: 失敗した命令は、取り消しの段に入らない', S.steps.length === 0);
  const amb = A.cyRun(dup, '板1 高さ5');
  check('番号なら、同じ名前でも指せる', amb.ok && amb.text.includes('size: [10, 10, 5]'), J(amb.message));
}

/* ---- 4. 聞き返し・もしかして (N-4) ---- */
{
  const S = A.cmdSession();
  const q = A.cmdExec(S, BASE, '円柱 直径10');
  check('追加で高さがない → 聞き返す (高さの例つき)', !q.ok && q.code === 'ASK' && /高さ/.test(q.message) && /高さ15/.test(q.message) && S.pending, q.message);
  const a = A.cmdExec(S, BASE, '高さ5');
  check('答え「高さ5」で、元の文と合わせて追加される', a.ok && a.text.includes('{name: cylinder4, diameter: 10, height: 5}') && !S.pending, J(a.message));
  const h = A.cmdExec(A.cmdSession(), BASE, '円柱1 経 12');
  check('もしかして: 径 → 直径 (円柱の例つき)', !h.ok && /もしかして: 直径 \(例: 円柱1 直径12\)/.test(h.message), h.message);
  const h2 = A.cmdExec(A.cmdSession(), BASE, '円柱1 まるまる');
  check('もしかして: 近いものがなければ、円柱の書き方の例', !h2.ok && /書き方の例: 円柱 直径20 高さ15/.test(h2.message), h2.message);
  const nt = A.cmdExec(A.cmdSession(), BASE, '直径12');
  check('対象を書かない最初の文 (直前の対象なし): 円柱も案内に出る', !nt.ok && /板・円柱・穴・長穴/.test(nt.message), nt.message);
}

/* ---- 5. 名前のない円柱・日本語の項目名の行 ---- */
{
  const nl = `domain: mechanical\nparts:\n  - box: {name: base, size: [100, 50, 10]}\n  - cylinder: {diameter: 20, height: 15}\n`;
  const r = run(nl, ['円柱1 直径22', 'cylinder2 高さ18']);
  check('名前のない円柱は、既定の名前 (cylinder + 順) でも指せる', r.last.ok && r.text === nl.replace('diameter: 20, height: 15', 'diameter: 22, height: 18'), J(r.last.message));
  const r2 = run(nl, ['円柱 直径5 高さ5']);
  check('追加する円柱の名前は、既定の名前と重ならない', r2.last.ok && r2.text.endsWith('  - cylinder: {name: cylinder3, diameter: 5, height: 5}\n'), J(r2.text));
  const ja = `分野: mechanical\n部品:\n  - 直方体: {名前: base, 大きさ: [100, 50, 10]}\n  - 円柱: {名前: boss, 直径: 20, 高さ: 15}   # 円柱\n`;
  const j = run(ja, ['円柱1 直径22', '円柱1 上丸め2']);
  check('日本語の項目名の行: 値は元の名前のまま書き換え、足す項目も日本語名', j.last.ok && j.text === ja.replace('直径: 20, 高さ: 15}', '直径: 22, 高さ: 15, 上丸め: 2}'), J(j.text || j.last.message));
}

/* ---- 6. 取り消し・やり直し ---- */
{
  const cmds = ['円柱1 直径22', '移動 円柱1 x+5', '複製 円柱1 y=40', '円柱 直径6 高さ6', '削除 円柱2', '円柱1 上丸め2'];
  const S = A.cmdSession(); let t = BASE; const states = [t];
  for (const c of cmds) { const r = A.cmdExec(S, t, c); if (!r.ok) { check('取り消しのテストの準備', false, `${c}: ${r.message}`); break; } t = r.text; states.push(t); }
  const after = t; let ok = true;
  for (let i = cmds.length - 1; i >= 0; i--) { const u = A.cmdUndo(S, t); if (!u.ok || u.text !== states[i]) { ok = false; break; } t = u.text; }
  check('N 回の取り消しで、元とバイト単位で同じ', ok && t === BASE);
  ok = true;
  for (let i = 1; i <= cmds.length; i++) { const u = A.cmdRedo(S, t); if (!u.ok || u.text !== states[i]) { ok = false; break; } t = u.text; }
  check('N 回のやり直しで、取り消し前とバイト単位で同じ', ok && t === after);
}

/* ---- 7. 書き換えたあと、変えた項目以外の読み取り結果は同じ ---- */
{
  const p0 = A.parseMech(A.loadSpec(BASE));
  const strip = (m, f) => { const c = JSON.parse(JSON.stringify(m)); f(c); return J(c); };
  const r = A.cyRun(BASE, '円柱1 直径22');
  const p1 = A.parseMech(A.loadSpec(r.text));
  check('円柱の直径だけ変えると、読み取り結果で変わるのは、その円柱の直径だけ', J(p0.cyls.map((c) => ({ ...c, d: 0 }))) === J(p1.cyls.map((c) => ({ ...c, d: 0 }))) && p1.cyls[0].d === 22 && J([...p0.boxes.values()]) === J([...p1.boxes.values()]));
  const r2 = A.cyRun(BASE, '円柱 名前 pin 直径6 高さ8');
  const p2 = A.parseMech(A.loadSpec(r2.text));
  check('円柱を追加すると、円柱が 1 つ増え、板・穴は同じ', p2.cyls.length === p0.cyls.length + 1 && J([...p0.boxes.values()]) === J([...p2.boxes.values()]));
}

/* ---- 8. ヘルプ (N-5) に円柱が出る ---- */
{
  const H = A.cmdHelp(), c = H.kinds.find((k) => k.kind === 'cylinder');
  check('ヘルプに円柱がある。 項目は、板専用の「大きさ」「角R」を含まず、円柱専用の「直径」「高さ」「上丸め」を含む', !!c && c.ja === '円柱' && c.rows.some((r) => r.key === 'diameter') && c.rows.some((r) => r.key === 'fillet') && !c.rows.some((r) => r.key === 'size' || r.key === 'corner_radius'), c && c.rows.map((r) => r.key).join());
  const b = H.kinds.find((k) => k.kind === 'box');
  check('板のヘルプは、円柱専用の項目を含まない', !b.rows.some((r) => ['diameter', 'height', 'fillet', 'fillet_bottom', 'tol'].includes(r.key)));
}

console.log('ERRORS', errs);
process.exit(errs.length ? 1 : 0);
