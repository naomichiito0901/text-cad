// ブランチ (4-2): 行単位の 3-way マージ (diff3)・共通の祖先・競合の目印と解決・マージの画面 (早送り・競合なし・競合あり・やめる)。
const { launch } = require('./browser');
const path = require('path');

(async () => {
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });

  /* ---- 1. diff3 の基本ケース (純粋な関数) ---- */
  const T = await p.evaluate(() => {
    const A = window.__cad.repoApi;
    const m = (b, o, t) => { const r = A.diff3Merge(b, o, t); return { clean: r.conflicts === 0, text: r.conflicts ? null : A.mergeMarked(r.parts), n: r.conflicts, parts: r.parts }; };
    const base = 'a\nb\nc\nd\ne\nf\ng';
    const out = {};
    out.same = m(base, base, base).text;
    out.oursOnly = m(base, base.replace('c', 'C'), base).text;
    out.theirsOnly = m(base, base, base.replace('e', 'E')).text;
    out.disjoint = m(base, base.replace('b', 'B'), base.replace('f', 'F')).text;
    out.identical = m(base, base.replace('c', 'X'), base.replace('c', 'X')).text;
    const cf = m(base, base.replace('c', 'O'), base.replace('c', 'T'));
    out.conflict = { n: cf.n, p: cf.parts.find((x) => x.type === 'conflict') };
    out.adjacent = m(base, base.replace('c', 'O'), base.replace('d', 'T')).n; // 接する変更は競合 (git と同じ)
    out.delEdit = m(base, base.replace('c\n', ''), base.replace('c', 'T')).n; // 片方が消し、片方が直す → 競合
    out.insDiff = m(base, base.replace('b\n', 'b\nNEW1\n'), base.replace('f\n', 'f\nNEW2\n')).text;
    out.insSame = m(base, base.replace('b\n', 'b\nNEW\n'), base.replace('b\n', 'b\nNEW\n')).text;
    out.insBoth = m(base, base.replace('b\n', 'b\nA\n'), base.replace('b\n', 'b\nB\n')).n; // 同じ場所への別の挿入 → 競合
    out.empty = m('', 'x', '').text;
    return out;
  });
  const base = 'a\nb\nc\nd\ne\nf\ng';
  check('diff3: 変更なし → そのまま', T.same === base);
  check('diff3: 自分だけが変更 → 自分の変更', T.oursOnly === base.replace('c', 'C'));
  check('diff3: 相手だけが変更 → 相手の変更', T.theirsOnly === base.replace('e', 'E'));
  check('diff3: 離れた場所の変更は、両方入る (競合なし)', T.disjoint === 'a\nB\nc\nd\ne\nF\ng', JSON.stringify(T.disjoint));
  check('diff3: 同じ変更は 1 つにまとまる', T.identical === base.replace('c', 'X'));
  check('diff3: 同じ行を別々に変更 → 競合 1 件 (自分・相手・共通の祖先が正しい)', T.conflict.n === 1 && T.conflict.p.ours.join() === 'O' && T.conflict.p.theirs.join() === 'T' && T.conflict.p.base.join() === 'c', JSON.stringify(T.conflict));
  check('diff3: 隣の行の変更は競合になる', T.adjacent === 1);
  check('diff3: 片方が行を消し、片方が同じ行を直す → 競合', T.delEdit === 1);
  check('diff3: 離れた場所への挿入は、両方入る', T.insDiff === 'a\nb\nNEW1\nc\nd\ne\nf\nNEW2\ng', JSON.stringify(T.insDiff));
  check('diff3: 同じ挿入は 1 つ', T.insSame === 'a\nb\nNEW\nc\nd\ne\nf\ng');
  check('diff3: 同じ場所への別の挿入は競合', T.insBoth === 1);
  check('diff3: 空のもとから片方だけ追加', T.empty === 'x');

  /* ---- 2. 性質 (乱数で多数のケース): 独立に作った正解と照合 ---- */
  const prop = await p.evaluate(() => {
    const A = window.__cad.repoApi;
    let seed = 12345; const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const merge = (b, o, t) => { const r = A.diff3Merge(b.join('\n'), o.join('\n'), t.join('\n')); return { n: r.conflicts, text: r.conflicts ? null : A.mergeMarked(r.parts) }; };
    let bad = [], cases = 0;
    for (let k = 0; k < 300; k++) {
      // ブロック (3 行ずつ) に分け、自分と相手が別々のブロックを変更する → 競合なしで、両方の変更が入る
      const nb = 6 + Math.floor(rnd() * 5), blocks = Array.from({ length: nb }, (_, i) => [`b${i}-1`, `b${i}-2`, `b${i}-3`]);
      const pick = () => Math.floor(rnd() * nb);
      let i1 = pick(), i2 = pick(); while (Math.abs(i1 - i2) < 2) i2 = pick(); // 離す (隣は競合になるため)
      const edit = (bl, i, tag) => bl.map((x, j) => (j === i ? [x[0], `${tag}${i}`, x[2]] : x));
      const ours = edit(blocks, i1, 'O'), theirs = edit(blocks, i2, 'T');
      const expect = blocks.map((x, j) => (j === i1 ? ours[j] : j === i2 ? theirs[j] : x)).flat();
      const flat = (bl) => bl.flat();
      const r1 = merge(flat(blocks), flat(ours), flat(theirs)), r2 = merge(flat(blocks), flat(theirs), flat(ours));
      cases++;
      if (r1.n || r1.text !== expect.join('\n')) bad.push(['expected', k]);
      if (r2.n || r2.text !== r1.text) bad.push(['commute', k]); // 競合なしのマージは、自分と相手を入れ替えても同じ
      const x = flat(ours).join('\n'), b0 = flat(blocks).join('\n');
      const a1 = A.diff3Merge(b0, x, x), a2 = A.diff3Merge(b0, x, b0), a3 = A.diff3Merge(b0, b0, x);
      if (a1.conflicts || A.mergeMarked(a1.parts) !== x) bad.push(['x,x', k]);
      if (a2.conflicts || A.mergeMarked(a2.parts) !== x) bad.push(['x,base', k]);
      if (a3.conflicts || A.mergeMarked(a3.parts) !== x) bad.push(['base,x', k]);
      // 同じブロックを両方が違うように変更 → 必ず競合
      const o2 = edit(blocks, i1, 'P'), c = merge(flat(blocks), flat(ours), flat(o2));
      if (c.n !== 1) bad.push(['conflict', k]);
    }
    return { bad: bad.slice(0, 5), cases };
  });
  check(`diff3: 乱数 ${prop.cases} ケース (離れた変更は両方入る・順序を入れ替えても同じ・マージ(x,x)=x・マージ(base,x)=x・同じ所の別の変更は競合)`, prop.bad.length === 0, JSON.stringify(prop.bad));

  /* ---- 3. 競合の目印と解決 ---- */
  const R = await p.evaluate(() => {
    const A = window.__cad.repoApi;
    const r = A.diff3Merge('a\nb\nc', 'a\nO\nc', 'a\nT\nc'), marked = A.mergeMarked(r.parts, { ours: 'main', theirs: 'x' });
    const f = A.findConflicts(marked);
    const two = A.mergeMarked(A.diff3Merge('1\n2\n3\n4\n5', '1\nO2\n3\n4\nO5', '1\nT2\n3\n4\nT5').parts);
    return { marked, f, ours: A.resolveConflict(marked, 0, 'ours'), theirs: A.resolveConflict(marked, 0, 'theirs'), both: A.resolveConflict(marked, 0, 'both'), rev: A.resolveConflict(marked, 0, 'both-rev'), base: A.resolveConflict(marked, 0, 'base'),
      twoN: A.findConflicts(two).length, twoSecond: A.resolveConflict(A.resolveConflict(two, 0, 'ours'), 0, 'theirs'), noMarks: A.findConflicts('a\nb').length };
  });
  check('競合の目印: 1 件見つかり、自分・祖先・相手の内容が取れる', R.f.length === 1 && R.f[0].ours.join() === 'O' && R.f[0].theirs.join() === 'T' && R.f[0].base.join() === 'b', JSON.stringify(R.f));
  check('競合の解決: 自分 / 相手 / 両方 / 両方(逆) / 祖先', R.ours === 'a\nO\nc' && R.theirs === 'a\nT\nc' && R.both === 'a\nO\nT\nc' && R.rev === 'a\nT\nO\nc' && R.base === 'a\nb\nc');
  check('競合が 2 件ある文章を、1 件ずつ解決できる', R.twoN === 2 && R.twoSecond === '1\nO2\n3\n4\nT5', JSON.stringify(R.twoSecond));
  check('目印のない文章は、競合なし', R.noMarks === 0);

  /* ---- 4. 共通の祖先 (版の DAG) ---- */
  const D = await p.evaluate(() => {
    const A = window.__cad.repoApi, at = '2026-01-01T00:00:00.000Z';
    const repo = A.repoInit('0', at); const root = repo.branches.main;
    A.repoCommit(repo, '1', 'm1', '', at); const m1 = repo.branches.main;
    A.repoCreateBranch(repo, 'x'); A.repoCommit(repo, '1x', 'x1', '', at); const x1 = repo.branches.x;
    A.repoCheckout(repo, 'main', '1x', true); A.repoCommit(repo, '2', 'm2', '', at); const m2 = repo.branches.main;
    const base1 = A.repoMergeBase(repo, m2, x1);
    // マージの版を作る (親が 2 つ)
    A.repoCommit(repo, '12x', 'merge', '', at, [x1]); const mm = repo.branches.main;
    A.repoCheckout(repo, 'x', '1x', true); A.repoCommit(repo, '1xx', 'x2', '', at); const x2 = repo.branches.x;
    const base2 = A.repoMergeBase(repo, mm, x2), base3 = A.repoMergeBase(repo, root, m2);
    return { root, m1, x1, m2, base1, base2, base3, mm, plan: (() => { A.repoCheckout(repo, 'main', '12x', true); return A.repoMergePlan(repo, 'x').kind; })() };
  });
  check('共通の祖先: 枝分かれした 2 つの版 → 分かれた所 (m1)', D.base1 === D.m1);
  check('共通の祖先: マージの版と、その後に伸びた枝 → 取り込み済みの x1', D.base2 === D.x1);
  check('共通の祖先: 祖先と子孫 → 祖先そのもの', D.base3 === D.root);
  check('マージの計画: 取り込み済みの先に進んだ枝は、競合のない 3-way ではなく merge になる', D.plan === 'merge');

  /* ---- 5. 画面: 早送り・競合なし・競合あり・やめる ---- */
  await p.click('[data-step="2"]');
  const initial = await p.inputValue('#editor');
  const btn = '#branch-open';
  const err = async () => (await p.textContent('#br-error')) || '';
  const yaml = () => p.inputValue('#editor');
  const setText = async (t) => { await p.fill('#editor', t); await p.waitForTimeout(500); };
  const open = async () => { if (!(await p.isVisible('#branches'))) await p.click(btn); };
  const closeDlg = async () => { if (await p.isVisible('#branches')) await p.click('#br-close'); };
  const commit = async (reason) => { await open(); await p.fill('#br-reason', reason); await p.click('#br-commit'); };
  const sw = async (n) => { await open(); await p.check('#br-discard').catch(() => {}); await p.click(`[data-bact="switch"][data-name="${n}"]`); };
  const logN = async () => (await p.$$('#br-log tr:not(:first-child)')).length;

  await open(); await closeDlg();
  // main に版を 1 つ (designer を変更)
  await setText(initial.replace(/designer: .*/, 'designer: 設計者M'));
  await commit('main: 設計者を M に');
  // 早送り: 枝 ff は main の先を進めたもの → main に取り込む
  await p.fill('#br-new', 'ff'); await p.click('#br-create'); await closeDlg();
  await setText((await yaml()).replace(/drafter: .*/, 'drafter: 作図者F'));
  await commit('ff: 作図者を F に');
  await sw('main');
  await p.click('[data-bact="merge"][data-name="ff"]');
  check('早送り: main が ff の先頭に進み、入力欄が ff の内容になる (マージの版は作られない)', /drafter: 作図者F/.test(await yaml()) && (await logN()) === 3 && !(await p.isVisible('#br-merging')), String(await logN()));
  check('すでに取り込み済みのブランチをもう一度マージするとメッセージが出る', await (async () => { await p.click('[data-bact="merge"][data-name="ff"]'); return /すでに/.test(await err()); })());

  // 競合なしのマージ: main と b1 が別の項目を変更
  await p.fill('#br-new', 'b1'); await p.click('#br-create'); await closeDlg();
  await setText((await yaml()).replace(/material: .*/, 'material: S45C'));
  await commit('b1: 材質を S45C に');
  await sw('main'); await closeDlg();
  await setText((await yaml()).replace(/date: .*/, 'date: 2026-11-30'));
  await commit('main: 作成日を変更');
  await open();
  await p.click('[data-bact="merge"][data-name="b1"]');
  const merged = await yaml();
  check('競合なしのマージ: 両方の変更が入力欄に入り、「競合なし」と出る', /material: S45C/.test(merged) && /date: 2026-11-30/.test(merged) && /drafter: 作図者F/.test(merged) && (await p.isVisible('#br-noconf')));
  check('マージ中は、ほかのブランチへの切り替えができない', await (async () => { await p.click('[data-bact="switch"][data-name="b1"]').catch(() => {}); return (await p.$('[data-bact="switch"][data-name="b1"]')) === null || /マージ中/.test(await err()); })());
  const before = await logN();
  await p.fill('#br-reason', '');
  await p.click('#br-commit');
  check('マージの確定にも、変更理由は必須', /変更理由/.test(await err()));
  await p.fill('#br-reason', 'b1 を取り込む (材質 S45C)'); await p.click('#br-commit');
  const mc = await p.evaluate(() => { const r = window.__cad.repos.mechanical, h = r.commits[r.branches.main]; return { parents: h.parents.length, merging: !!r.merging, reason: h.reason }; });
  check('確定すると、親が 2 つのマージの版ができ、マージ中の状態が終わる', mc.parents === 2 && !mc.merging && /b1 を取り込む/.test(mc.reason) && (await logN()) > before, JSON.stringify(mc));
  check('履歴に「マージ」の印が付く', /マージ/.test((await p.textContent('#br-log')) || ''));

  // 競合あり: 同じ行 (title) を別々に変更
  await p.fill('#br-new', 'c1'); await p.click('#br-create'); await closeDlg();
  await setText((await yaml()).replace(/title: .*/, 'title: 図名C1'));
  await commit('c1: 図名を C1 に');
  await sw('main'); await closeDlg();
  await setText((await yaml()).replace(/title: .*/, 'title: 図名M2'));
  await commit('main: 図名を M2 に');
  await open();
  await p.click('[data-bact="merge"][data-name="c1"]');
  check('競合あり: 競合 1 件が表示され、入力欄に目印が入る', /競合 1 件/.test((await p.textContent('#br-nconf')) || '') && /<<<<<<< 自分 \(main\)/.test(await yaml()) && /図名C1/.test(await yaml()) && /図名M2/.test(await yaml()));
  check('競合が残っていると、確定のボタンは押せない', await p.isDisabled('#br-commit'));
  await p.click('[data-bact="resolve"][data-i="0"][data-how="theirs"]');
  const resolved = await yaml();
  check('「相手の側にする」で目印が消え、相手 (c1) の図名になる', !/<<<<<<<|>>>>>>>/.test(resolved) && /title: 図名C1/.test(resolved) && !/図名M2/.test(resolved));
  check('解決すると、確定のボタンが押せる', !(await p.isDisabled('#br-commit')));
  await p.fill('#br-reason', 'c1 の図名を採用'); await p.click('#br-commit');
  check('競合を解決したマージが確定できる (親 2 つ)', (await p.evaluate(() => { const r = window.__cad.repos.mechanical; return r.commits[r.branches.main].parents.length === 2 && !r.merging; })));

  // やめる
  await p.fill('#br-new', 'd1'); await p.click('#br-create'); await closeDlg();
  await setText((await yaml()).replace(/title: .*/, 'title: 図名D1'));
  await commit('d1: 図名を D1 に');
  await sw('main'); await closeDlg();
  await setText((await yaml()).replace(/title: .*/, 'title: 図名M3'));
  await commit('main: 図名を M3 に');
  await open();
  const headText = await yaml();
  await p.click('[data-bact="merge"][data-name="d1"]');
  await p.click('[data-bact="abort"]');
  check('「マージをやめる」で、入力欄がマージ前 (main の先頭) に戻る', (await yaml()) === headText && !(await p.isVisible('#br-merging')));
  // 未保存の変更があると、マージできない
  await closeDlg(); await setText((await yaml()) + '\n# メモ'); await open();
  await p.click('[data-bact="merge"][data-name="d1"]');
  check('未保存の変更があると、マージは止まる', /先に「版を保存」/.test(await err()));
  await p.check('#br-discard'); await p.click('[data-bact="switch"][data-name="d1"]').catch(() => {});

  console.log('ERRORS', errs);
  await b.close();
})();
