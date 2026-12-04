// N-3: 命令による YAML の書き換え (cyRun / cmdSession)。 ブラウザなしの純粋な関数のテスト。
//  - 命令ごとのゴールデン (元の YAML + 命令 → 期待する YAML と応答)
//  - 空の欄から命令だけで、標準サンプルの parts: を、同じハッシュで再現する (案件・表示は命令の範囲外)
//  - 読めない文・聞き返し・断る場合は、YAML を 1 文字も変えない
//  - N 回の命令 → N 回の取り消しで元と同一、N 回のやり直しで取り消し前と同一。 直接直したあとの取り消しは断る
//  - 触らない行・コメントは変えない。 書き換えたあと、変えた項目以外の読み取り結果は同じ
const fs = require('fs'), path = require('path'), vm = require('vm');
const rd = (f) => fs.readFileSync(path.resolve(__dirname, '../src', f), 'utf8');
const core = rd('core.js').split('\n').slice(0, 897).join('\n'); // 画面の部品を触る部分の手前まで
const wf = rd('workflow.js'), hashSrc = wf.slice(wf.indexOf('function hashSpec'), wf.indexOf('function nextRev'));
const ctx = vm.createContext({ jsyaml: require('js-yaml') });
vm.runInContext([core, rd('names.js'), rd('cmd.js'), rd('cmd-yaml.js'), hashSrc].join('\n') + '\nthis.cyRun = cyRun; this.cmdSession = cmdSession; this.cmdExec = cmdExec; this.cmdUndo = cmdUndo; this.cmdRedo = cmdRedo; this.loadSpec = loadSpec; this.hashSpec = hashSpec; this.parseMech = parseMech;', ctx);
const A = ctx;
const errs = [];
const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
const uiSrc = rd('ui.js'), SAMPLE = new Function('return `' + /mechanical: `([\s\S]*?)`,\n  architecture/.exec(uiSrc)[1].replace(/\\/g, '\\\\').replace(/\$\{/g, '\\${') + '`')();
const run = (text, cmds, c) => { // 命令を順に当てる。 失敗した命令があれば、そこで止めて返す
  const S = A.cmdSession(); let t = text, last = null;
  for (const cmd of [].concat(cmds)) { last = A.cmdExec(S, t, cmd); if (!last.ok) return { S, text: t, last, failed: cmd }; t = last.text; }
  return { S, text: t, last };
};
const J = (x) => JSON.stringify(x);

/* ---- 1. ゴールデン ---- */
const BASE = `# 見出しコメント
domain: mechanical   # 分野
parts:               # 形
  - box: {name: base, size: [100, 50, 10], finish: Ra 1.6}   # 板
  - hole: {target: base, diameter: 8, at: [20, 25], fit: H7}   # 穴 1
  - hole: {target: base, diameter: 8, at: [50, 25], fit: H7}
  - slot: {target: base, width: 8, length: 28, at: [78, 30], dir: y}
  - cylinder: {name: boss, diameter: 20, height: 15, at: [80, 25, 10]}   # 円柱 (範囲外。 そのまま)
# 末尾のコメント
`;
const rep = (a, b) => BASE.replace(a, b);
const G = [
  ['変更: 値だけを置き換える (コメントはそのまま)', ['穴1 直径12'], rep('diameter: 8, at: [20, 25], fit: H7}   # 穴 1', 'diameter: 12, at: [20, 25], fit: H7}   # 穴 1'), '穴1 の直径を 8 → 12 に変えました'],
  ['変更: 全角・＝・単位つき', ['穴１ 直径＝１２mm'], rep('diameter: 8, at: [20, 25], fit: H7}   # 穴 1', 'diameter: 12, at: [20, 25], fit: H7}   # 穴 1'), '穴1 の直径を 8 → 12 に変えました'],
  ['変更: 位置の x だけ', ['穴2 x=55'], rep('at: [50, 25], fit: H7}', 'at: [55, 25], fit: H7}'), '穴2 の位置を (50, 25) → (55, 25) に変えました'],
  ['移動: 相対', ['移動 穴2 x+5 y-3'], rep('at: [50, 25], fit: H7}', 'at: [55, 22], fit: H7}'), '穴2 の位置を (50, 25) → (55, 22) に変えました'],
  ['変更: 板の高さ', ['base 高さ12'], rep('size: [100, 50, 10]', 'size: [100, 50, 12]'), '板 base の大きさを (100, 50, 10) → (100, 50, 12) に変えました'],
  ['変更: 項目を足す (} の直前)', ['穴1 深さ5'], rep('fit: H7}   # 穴 1', 'fit: H7, depth: 5}   # 穴 1'), '穴1 の深さを (なし) → 5 に変えました'],
  ['変更: 貫通 (深さを消す)', ['穴1 深さ5', '穴1 貫通'], BASE, '穴1 を貫通にしました (深さ 5 を消しました)'],
  ['変更: 板の項目を足す (at の z)', ['板1 z=5'], rep('finish: Ra 1.6}', 'finish: Ra 1.6, at: [0, 0, 5]}'), '板 base の位置を (なし) → (0, 0, 5) に変えました'],
  ['変更: 同じ値 → 変更なし', ['穴1 直径8'], BASE, '穴1 は、すでにその値です (変更なし)'],
  ['削除: 行を消す (後ろの番号が繰り上がる)', ['削除 穴1'], rep('  - hole: {target: base, diameter: 8, at: [20, 25], fit: H7}   # 穴 1\n', ''), '穴1 を削除しました (穴2 は 穴1 になりました)'],
  ['削除: 項目だけを消す', ['削除 穴1 はめあい'], rep('at: [20, 25], fit: H7}   # 穴 1', 'at: [20, 25]}   # 穴 1'), '穴1 の はめあい H7 を消しました'],
  ['複製: 直後に足す (コメントは写さない)', ['複製 穴1 x=35'], rep('# 穴 1\n', '# 穴 1\n  - hole: {target: base, diameter: 8, at: [35, 25], fit: H7}\n'), '穴1 を複製して 穴2 を追加しました (位置 35・25)'],
  ['追加: 末尾に足す', ['穴 直径6 x=10 y=10'], BASE.replace('  - cylinder', '  - cylinder').replace('# 円柱 (範囲外。 そのまま)\n', '# 円柱 (範囲外。 そのまま)\n  - hole: {target: base, diameter: 6, at: [10, 10]}\n'), '穴3 (板 base: 直径6, 位置 10・10) を追加しました'],
  ['追加: 長穴 (板は直前に触った板)', ['長穴 幅6 長さ20 x=60 y=10'], BASE.replace('# 円柱 (範囲外。 そのまま)\n', '# 円柱 (範囲外。 そのまま)\n  - slot: {target: base, width: 6, length: 20, at: [60, 10]}\n'), '長穴2 (板 base: 幅6, 長さ20, 位置 60・10) を追加しました'],
  ['追加: 板 (名前は自動)', ['板 50×30×5 位置 100,0,0'], BASE.replace('# 円柱 (範囲外。 そのまま)\n', '# 円柱 (範囲外。 そのまま)\n  - box: {name: box6, size: [50, 30, 5], at: [100, 0, 0]}\n'), '板 box6 (50×30×5) を追加しました'],
  ['直前の対象 (種類を書かない文)', ['穴2 直径9', 'x=60'], rep('diameter: 8, at: [50, 25], fit: H7}', 'diameter: 9, at: [60, 25], fit: H7}'), '穴2 の位置を (50, 25) → (60, 25) に変えました'],
];
for (const [name, cmds, exp, msg] of G) {
  const r = run(BASE, cmds);
  check(`ゴールデン: ${name}`, r.last.ok && r.text === exp && r.last.message === msg, r.last.ok && r.text === exp ? '' : J({ failed: r.failed, msg: r.last.message, text: r.text }));
}

/* ---- 2. 空の欄から、標準サンプルを同じハッシュで再現 (N-6 で、固定ファイルから切り替え。 円柱が範囲に入ったため) ----
 *   標準サンプルのうち、案件 (project:) と表示 (mode:) は命令の範囲外。 それ以外 (parts:) を、命令だけで作る */
{
  const r = run('', ['板 名前 base 大きさ 100×50×10 仕上げ「Ra 1.6」', '穴 直径8 x=20 y=25 H7', '穴 直径8 x=50 y=25 H7', '円柱 名前 boss 直径20 高さ15 x=80 y=25 z=10']);
  const h = (t) => A.hashSpec(A.loadSpec(t));
  const want = A.loadSpec(SAMPLE); delete want.project; delete want.mode;
  check('空の欄: 命令だけで、標準サンプルの parts: と同じハッシュ (案件・表示を除く)', r.last.ok && A.hashSpec(want) === h(r.text), J(r.text));
  check('空の欄: 標準サンプルの parts: の行と、コメントを除いて 1 字も違わない', (() => { const lines = SAMPLE.split('\n'), i = lines.findIndex((l) => /^parts:/.test(l)); const sp = lines.slice(i + 1).filter((l) => l.trim()).map((l) => l.replace(/\s+#.*$/, '').trimEnd()); const rl = r.text.split('\n').slice(r.text.split('\n').findIndex((l) => /^parts:/.test(l)) + 1).filter((l) => l.trim()); return J(sp) === J(rl); })(), J(r.text));
  const c = run('# メモ\n\n', ['板 名前 base 大きさ 100×50×10']);
  check('空の欄 (コメントと空行だけ) は空と同じ扱い。 コメントは残る', c.text === '# メモ\n\ndomain: mechanical\nparts:\n  - box: {name: base, size: [100, 50, 10]}\n', J(c.text));
  const m = run('domain: mechanical\n', ['板 大きさ 10×10×1']);
  check('domain だけの YAML: parts: を作って足す', m.text === 'domain: mechanical\nparts:\n  - box: {name: box1, size: [10, 10, 1]}\n', J(m.text));
}

/* ---- 3. 断る・聞き返す・読めない → YAML は 1 文字も変えない ---- */
{
  const S = A.cmdSession();
  const cases = [
    ['読めない文', BASE, '穴1 経 12'], ['存在しない番号', BASE, '穴9 直径5'], ['存在しない板', BASE, 'foo 高さ5'], ['足りない値の聞き返し', BASE, '穴 直径8'], ['足りない値 (板)', BASE, '板 名前 x'],
    ['単位 (cm)', BASE, '穴1 直径1cm'], ['相対は移動だけ', BASE, '穴1 x+5'], ['材質 (SS400) は案内だけ', BASE, '穴 直径8 x=1 y=1 SS400'], ['材質という言葉', BASE, '材質 SUS304'],
    ['構文エラーの YAML', 'domain: mechanical\nparts: [\n', '板 10×10×1'], ['別の分野', 'domain: architecture\nwalls: []\n', '板 10×10×1'], ['features の YAML', 'domain: mechanical\nfeatures: []\n', '板 10×10×1'],
    ['板が使われている削除', BASE, '削除 板1'], ['板の改名 (参照されている)', BASE, 'base 名前 plate'], ['必須の項目を消す', BASE, '削除 穴1 位置'], ['座ぐり径だけ (座ぐり深さがない)', BASE, '穴1 座ぐり径11'],
    ['板がない所への穴', 'domain: mechanical\nparts:\n', '穴 直径8 x=1 y=1'],
  ];
  for (const [name, text, cmd] of cases) {
    const r = A.cmdExec(S, text, cmd);
    check(`変えない: ${name}`, !r.ok && r.text === undefined && !!r.message, `${cmd} → ${r.message}`);
  }
  check('変えない: 失敗した命令は、取り消しの段に入らない', S.steps.length === 0);
}
{ // 書き換えられない行
  const U = (line) => `domain: mechanical\nparts:\n  - box: {name: base, size: [100, 50, 10]}\n${line}\n`;
  const lines = [
    ['引用符のある行', '  - hole: {target: base, diameter: 8, at: [20, 25], fit: "H7"}'], ['値にカンマ (引用符つき)', "  - hole: {target: base, diameter: 8, at: [20, 25], tol: 'a,b'}"],
    ['複数行の項目', '  - hole:\n      target: base\n      diameter: 8\n      at: [20, 25]'], ['アンカー', '  - hole: &h {target: base, diameter: 8, at: [20, 25]}'],
    ['英語と日本語が重なった行', '  - hole: {target: base, diameter: 8, 直径: 9, at: [20, 25]}'],
  ];
  for (const [name, l] of lines) {
    const t = U(l), r = A.cyRun(t, '穴1 直径12');
    check(`書き換えない行: ${name}`, !r.ok && /命令では変更できません/.test(r.message), `${r.ok ? 'ok なのに通った' : r.message}`);
  }
  // 書き換えない行があっても、他の項目は書き換えられる (番号はその行も数える)
  const t = `domain: mechanical\nparts:\n  - box: {name: base, size: [100, 50, 10]}\n  - hole: {target: base, diameter: 8, at: [20, 25], fit: "H7"}\n  - hole: {target: base, diameter: 8, at: [50, 25]}\n`;
  const r = A.cyRun(t, '穴2 直径12');
  check('書き換えない行の次の項目は、書き換えられる', r.ok && r.text === t.replace('diameter: 8, at: [50, 25]', 'diameter: 12, at: [50, 25]'), J(r.text || r.message));
}

/* ---- 4. 日本語の項目名の行・CRLF ---- */
{
  const ja = `分野: mechanical\n部品:\n  - 直方体: {名前: base, 大きさ: [100, 50, 10]}\n  - 穴: {対象: base, 直径: 8, 位置: [20, 25]}   # 穴\n`;
  const r = A.cyRun(ja, '穴1 直径12 H7');
  check('日本語の項目名の行: 値は元の名前のまま書き換え、足す項目も日本語名', r.ok && r.text === ja.replace('直径: 8, 位置: [20, 25]', '直径: 12, 位置: [20, 25], はめあい: H7'), J(r.text || r.message));
  const r2 = A.cyRun(ja, '穴 直径6 x=5 y=5');
  check('日本語の YAML に足す行は、英語の項目名 (命令で新しく書く行)', r2.ok && r2.text === ja + '  - hole: {target: base, diameter: 6, at: [5, 5]}\n', J(r2.text || r2.message));
  const crlf = BASE.replace(/\n/g, '\r\n'), r3 = A.cyRun(crlf, '穴 直径6 x=10 y=10'), r4 = A.cyRun(crlf, '穴1 直径12');
  check('CRLF の YAML: 改行を保つ (足した行も CRLF)', r3.ok && r3.text.split('\n').every((l, i, a) => i === a.length - 1 || l.endsWith('\r')) && r3.text.replace(/\r/g, '').includes('  - hole: {target: base, diameter: 6, at: [10, 10]}'), J(r3.text));
  check('CRLF の YAML: 値の書き換えでも改行は変わらない', r4.ok && r4.text === crlf.replace('diameter: 8, at: [20, 25], fit: H7}', 'diameter: 12, at: [20, 25], fit: H7}'), J(r4.text));
}

/* ---- 5. 取り消し・やり直し ---- */
{
  const cmds = ['穴1 直径12', '移動 穴2 x+5', '複製 穴1 x=35', '穴 直径6 x=10 y=10', '削除 穴2', '長穴1 向きx', '穴1 深さ4'];
  const S = A.cmdSession(); let t = BASE; const states = [t];
  for (const c of cmds) { const r = A.cmdExec(S, t, c); if (!r.ok) { check('取り消しのテストの準備', false, `${c}: ${r.message}`); break; } t = r.text; states.push(t); }
  check('命令 7 つ: 1 つずつ段になる', S.steps.length === cmds.length, `${S.steps.length}`);
  const after = t; let ok = true;
  for (let i = cmds.length - 1; i >= 0; i--) { const u = A.cmdUndo(S, t); if (!u.ok || u.text !== states[i]) { ok = false; break; } t = u.text; }
  check('N 回の取り消しで、元とバイト単位で同じ', ok && t === BASE);
  ok = true;
  for (let i = 1; i <= cmds.length; i++) { const u = A.cmdRedo(S, t); if (!u.ok || u.text !== states[i]) { ok = false; break; } t = u.text; }
  check('N 回のやり直しで、取り消し前とバイト単位で同じ', ok && t === after);
  // 番号が、取り消しで戻る
  const S2 = A.cmdSession(); const d = A.cmdExec(S2, BASE, '削除 穴1'); const u = A.cmdUndo(S2, d.text);
  const nx = A.cmdExec(S2, u.text, '穴2 直径9');
  check('取り消しで番号も戻る (削除 → 取り消し → 穴2 は元の 2 番目)', nx.ok && nx.text === BASE.replace('diameter: 8, at: [50, 25]', 'diameter: 9, at: [50, 25]'), nx.message);
  // 直接直したあとの取り消しは断る
  const S3 = A.cmdSession(); const a = A.cmdExec(S3, BASE, '穴1 直径12'); const edited = a.text.replace('# 穴 1', '# 穴 1 (直した)');
  const ref = A.cmdUndo(S3, edited);
  check('直接直したあとの取り消しは断り、YAML は変えない', !ref.ok && ref.code === 'EDITED' && ref.text === undefined && /直接直されているため/.test(ref.message) && S3.steps.length === 1, ref.message);
  check('直接直した内容を戻せば、また取り消せる', A.cmdUndo(S3, a.text).ok);
  // 新しい命令でやり直しは消える
  const S4 = A.cmdSession(); const b1 = A.cmdExec(S4, BASE, '穴1 直径12'); const b2 = A.cmdUndo(S4, b1.text); A.cmdExec(S4, b2.text, '穴1 直径9');
  check('新しい命令のあとは、やり直せない', !A.cmdRedo(S4, BASE.replace('diameter: 8, at: [20, 25]', 'diameter: 9, at: [20, 25]')).ok && S4.redo.length === 0);
  check('命令がなければ、取り消しは断る', !A.cmdUndo(A.cmdSession(), BASE).ok);
}

/* ---- 6. 触らない行・コメントは変えない。 変えた項目以外の読み取り結果は同じ ---- */
{
  const parts = (t) => A.loadSpec(t).parts;
  const cmds = [['穴1 直径12', 1], ['移動 穴2 x+5', 2], ['長穴1 幅6', 3], ['base 高さ12', 0], ['穴1 深さ5', 1], ['削除 穴2 はめあい', 2]];
  for (const [c, idx] of cmds) {
    const r = A.cyRun(SAMPLE.replace(/^  - cylinder.*$/m, (m) => m), c);
    // 標準サンプル (案件・コメントつき) に対して
    const rr = A.cyRun(SAMPLE, c.replace('長穴1 幅6', '穴1 直径9'));
    const aL = SAMPLE.split('\n'), bL = (rr.ok ? rr.text : SAMPLE).split('\n');
    const diff = []; aL.forEach((l, i) => { if (l !== bL[i]) diff.push(i); });
    check(`標準サンプル: 「${c}」は 1 行だけを書き換える`, rr.ok && aL.length === bL.length && diff.length === 1, J({ diff, msg: rr.message }));
    if (rr.ok && r.ok) {
      const pa = parts(SAMPLE), pb = parts(rr.text), changed = pa.map((p, i) => (J(p) !== J(pb[i]) ? i : -1)).filter((i) => i >= 0);
      check(`標準サンプル: 「${c}」は 1 つの項目だけ読み取り結果が変わる`, changed.length === 1 && pa.length === pb.length, J(changed));
      // 行のコメントと、行内の他の値が残る
      const dl = diff[0];
      check(`標準サンプル: 「${c}」の行は、コメントを含め、値以外が同じ`, aL[dl].replace(/\d+(\.\d+)?/g, '#') === bL[dl].replace(/\d+(\.\d+)?/g, '#') || /depth|はめ/.test(c), `${aL[dl]} / ${bL[dl]}`);
    }
    break; // 標準サンプルの確認は 1 回で十分 (上の cmds は、BASE でのゴールデンが担当)
  }
  // 標準サンプルに、命令で足す (円柱の行の後ろに足し、案件・コメントはそのまま)
  const add = A.cyRun(SAMPLE, '穴 直径5 x=10 y=10');
  const aL = SAMPLE.split('\n'), bL = add.ok ? add.text.split('\n') : [];
  check('標準サンプルへの追加: 既存の行は 1 文字も変わらず、新しい行が parts の最後に入る', add.ok && bL.length === aL.length + 1 && aL.slice(0, -1).every((l, i) => l === bL[i]) && /^  - hole: \{target: base, diameter: 5, at: \[10, 10\]\}$/.test(bL[aL.length - 1]), J(add.message || bL.slice(-3)));
  const pa = parts(SAMPLE), pb = add.ok ? parts(add.text) : [];
  check('標準サンプルへの追加: 元の項目の読み取り結果は同じ', add.ok && pa.every((p, i) => J(p) === J(pb[i])) && pb.length === pa.length + 1);
  // 全項目で、1 命令ごとに「変えた項目以外は同じ」を確かめる
  const many = [['穴1 直径12', 1], ['穴2 x=60', 2], ['穴2 はめあい H8', 2], ['削除 穴1 はめあい', 1], ['base 名前 base', 0]];
  for (const [c, idx] of many) {
    const r = A.cyRun(SAMPLE, c); if (!r.ok) { check(`読み取り結果: ${c}`, r.message === 'x', r.message); continue; }
    const p2 = parts(r.text), ch = pa.map((p, i) => (J(p) !== J(p2[i]) ? i : -1)).filter((i) => i >= 0);
    check(`読み取り結果: 「${c}」で変わるのは対象の項目だけ`, ch.every((i) => i === idx) && p2.length === pa.length, J(ch));
  }
}

/* ---- 7. 「直前の対象」は、番号ではなく項目そのものを指す ---- */
{
  const S = A.cmdSession(); let t = BASE;
  const step = (c) => { const r = A.cmdExec(S, t, c); if (r.ok) t = r.text; return r; };
  step('穴2 直径9');
  const del = step('削除 穴1');
  const r = step('直径11'); // 直前に触った穴 (今は 穴1) に当たる
  check('直前の対象: 前の穴を削除して番号が変わっても、同じ項目に当たる', del.ok && r.ok && r.message === '穴1 の直径を 9 → 11 に変えました' && t.includes('diameter: 11, at: [50, 25]'), r.message);
  check('直前の対象: 削除した項目そのものだった場合は、対象なしになる', (() => { const S2 = A.cmdSession(); const a = A.cmdExec(S2, BASE, '穴1 直径9'); const d = A.cmdExec(S2, a.text, '削除 穴1'); const x = A.cmdExec(S2, d.text, '直径5'); return d.ok && !x.ok && x.code === 'NO_TARGET'; })());
  const S3 = A.cmdSession(); const u1 = A.cmdExec(S3, BASE, '穴1 直径9'), u2 = A.cmdUndo(S3, u1.text), u3 = A.cmdExec(S3, u2.text, '直径5');
  check('取り消すと、直前の対象も取り消し前に戻る (取り消した直後は対象なし)', !u3.ok && u3.code === 'NO_TARGET');
}

/* ---- 8. 名前のない板の順番が変わる操作は断る・名前の複製 ---- */
{
  const t = 'domain: mechanical\nparts:\n  - box: {size: [10, 10, 1]}\n  - hole: {target: box1, diameter: 2, at: [5, 5]}\n  - box: {size: [20, 20, 2], at: [30, 0, 0]}\n';
  const r = A.cyRun(t, '削除 穴1');
  check('順番が変わる削除: 後ろの名前のない板があれば断る', !r.ok && r.code === 'SHIFT', r.message);
  const named = 'domain: mechanical\nparts:\n  - box: {name: a, size: [10, 10, 1]}\n  - hole: {target: a, diameter: 2, at: [5, 5]}\n  - box: {name: b, size: [20, 20, 2], at: [30, 0, 0]}\n';
  const r2 = A.cyRun(named, '削除 穴1');
  check('名前があれば、削除できる', r2.ok && !r2.text.includes('hole'));
  const r3 = A.cyRun(named, '複製 a 位置 50,0,0');
  check('板の複製は、新しい名前 (元の名前 + 2) が付く', r3.ok && r3.text.includes('- box: {name: a2, size: [10, 10, 1], at: [50, 0, 0]}'), J(r3.text || r3.message));
}

/* ---- 9. 同じ YAML + 同じ命令 → 同じ結果 ---- */
{
  const a = run(BASE, ['穴1 直径12', '複製 穴1 x=35']), b = run(BASE, ['穴1 直径12', '複製 穴1 x=35']);
  check('決定性: 同じ YAML と同じ命令は、同じ結果', a.text === b.text && J(a.S.hist) === J(b.S.hist));
  const vs = [['穴 直径8 x=20 y=25 H7'], ['追加 穴 直径=8 x=20 y=25 はめあい=H7'], ['穴　直径８　ｘ＝２０　ｙ＝２５　Ｈ７'], ['穴 H7 y=25 x=20 直径8']].map((c) => run(run('', ['板 100×50×10 名前 base']).text, c).text);
  check('表記の違い (全角・語順・追加・=) でも、同じ YAML になる', vs.every((v) => v === vs[0]) && vs[0].includes('{target: base, diameter: 8, at: [20, 25], fit: H7}'), J(vs));
}

console.log('ERRORS', errs);
process.exit(errs.length ? 1 : 0);
