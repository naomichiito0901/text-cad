// ブランチ (4-1): 版 (変更理由つきのコミット)・ブランチの作成/切替/削除・履歴・保存 (リロード/案件ファイル)・承認は main だけ。
const { launch } = require('./browser');
const fs = require('fs');
const path = require('path');

(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  const url = 'file://' + path.resolve(__dirname, '../dist-offline/index.html');
  const ready = (pg) => pg.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });
  await p.goto(url);
  await ready(p);
  await p.click('[data-step="2"]');
  const initial = await p.inputValue('#editor');
  const btn = async () => (await p.textContent('#branch-open')).trim();
  const err = async () => (await p.textContent('#br-error')) || '';
  const edit = async (from, to) => { await p.fill('#editor', (await p.inputValue('#editor')).replace(from, to)); await p.waitForTimeout(700); };
  const open = async () => { if (!(await p.isVisible('#branches'))) await p.click('#branch-open'); };
  const closeDlg = async () => { if (await p.isVisible('#branches')) await p.click('#br-close'); };
  const logRows = async () => p.$$eval('#br-log tr:not(:first-child)', (rs) => rs.map((r) => r.textContent));
  const nBranches = async () => (await p.$$('#br-list tr[data-br]')).length;

  /* ---- 1. はじめ: 最初の版 (main) ---- */
  check('はじめは「ブランチ: main」', (await btn()) === 'ブランチ: main', await btn());
  await open();
  check('開くと、main に最初の版が 1 つできる', (await p.textContent('#br-cur')) === 'main' && (await logRows()).length === 1 && /最初の版/.test((await logRows())[0]));
  check('変更がないので、「版を保存」は押せない', await p.isDisabled('#br-commit'));
  check('「変更なし」と表示される', await p.isVisible('#br-clean'));
  await closeDlg();

  /* ---- 2. 版を保存: 変更理由は必須 ---- */
  await edit('title: ベースプレート', 'title: ベースプレートB');
  check('編集すると、ボタンに * (未保存) が付く', /\*$/.test(await btn()), await btn());
  await open();
  check('「未保存の変更あり」と表示される', await p.isVisible('#br-dirty'));
  await p.click('#br-commit');
  check('変更理由が空だと、保存できない (エラー)', /変更理由を入れてください/.test(await err()), await err());
  await p.fill('#br-reason', '図名を B にする (テスト用の理由)'); await p.fill('#br-author', 'テスト太郎');
  await p.click('#br-commit');
  const rows = await logRows();
  check('理由つきで保存すると、履歴が 2 つになり、新しい版が先頭に出る', rows.length === 2 && /図名を B にする/.test(rows[0]) && /テスト太郎/.test(rows[0]), JSON.stringify(rows));
  check('保存後は「変更なし」で、* が消える', (await p.isVisible('#br-clean')) && !/\*$/.test(await btn()));
  const ids = await p.evaluate(() => Object.keys(window.__cad.repos.mechanical.commits));
  check('版の id がすべて違う', new Set(ids).size === ids.length && ids.length === 2, ids.join());

  /* ---- 3. ブランチの作成・切替・削除 ---- */
  await p.fill('#br-new', '案 B'); await p.click('#br-create');
  check('空白を含むブランチ名はエラー', /空白/.test(await err()), await err());
  await p.fill('#br-new', 'main'); await p.click('#br-create');
  check('同じ名前のブランチはエラー', /もうあります/.test(await err()), await err());
  await p.fill('#br-new', 'plan-b'); await p.click('#br-create');
  check('ブランチ plan-b ができて、そこに移る', (await p.textContent('#br-cur')) === 'plan-b' && (await btn()) === 'ブランチ: plan-b');
  await closeDlg();
  await edit('title: ベースプレートB', 'title: ベースプレートC');
  await open();
  await p.fill('#br-reason', '案 B: 図名を C にして試す'); await p.click('#br-commit');
  check('plan-b に版が足される (履歴 3 つ)', (await logRows()).length === 3);
  await closeDlg(); await edit('title: ベースプレートC', 'title: ベースプレートD'); await open();
  await p.click('[data-bact="switch"][data-name="main"]');
  check('未保存の変更があると、切り替えは止まる (エラー)', /未保存の変更/.test(await err()) && (await p.textContent('#br-cur')) === 'plan-b', await err());
  await p.check('#br-discard'); await p.click('[data-bact="switch"][data-name="main"]');
  const mainText = await p.inputValue('#editor');
  check('「捨てて切り替える」で main に移り、入力欄は main の内容 (図名 B) になる', (await p.textContent('#br-cur')) === 'main' && /title: ベースプレートB/.test(mainText) && !/ベースプレートD/.test(mainText));
  await p.click('[data-bact="switch"][data-name="plan-b"]');
  check('plan-b に戻ると、plan-b で保存した内容 (図名 C) になる', /title: ベースプレートC/.test(await p.inputValue('#editor')));
  check('今のブランチと main には、削除ボタンがない', (await p.$('[data-bact="delete"][data-name="plan-b"]')) === null && (await p.$('[data-bact="delete"][data-name="main"]')) === null);
  await p.click('[data-bact="switch"][data-name="main"]');
  await p.click('[data-bact="delete"][data-name="plan-b"]');
  check('plan-b を削除できる (main だけになる)', (await nBranches()) === 1);

  /* ---- 4. 履歴の版から新しいブランチ ---- */
  await p.fill('#br-new', 'from-old');
  const rowsNow = await p.$$('#br-log tr:not(:first-child)');
  await rowsNow[rowsNow.length - 1].$eval('[data-bact="from"]', (x) => x.click());
  check('最初の版から作ったブランチは、最初の内容になる', (await p.textContent('#br-cur')) === 'from-old' && (await p.inputValue('#editor')) === initial);
  await p.click('[data-bact="switch"][data-name="main"]');

  /* ---- 5. 承認・改訂 (納品) は main だけ ---- */
  await closeDlg();
  await p.click('[data-step="5"]'); await p.waitForTimeout(500);
  check('main では「検図OK(承認)」が押せる', !(await p.isDisabled('[data-act="approve"]')));
  await p.click('#branch-open'); await p.click('[data-bact="switch"][data-name="from-old"]'); await p.waitForTimeout(300); await closeDlg();
  await p.click('[data-step="5"]'); await p.waitForTimeout(500);
  check('別のブランチでは、承認は押せず、理由が表示される', (await p.isDisabled('[data-act="approve"]')) && /承認・改訂は main で行います/.test((await p.textContent('#panel')) || ''));
  await p.click('#branch-open'); await p.click('[data-bact="switch"][data-name="main"]'); await closeDlg();

  /* ---- 6. 保存: リロードしても残る / 案件ファイルに入る ---- */
  await p.reload();
  await ready(p);
  check('リロード後もブランチ名がボタンに出る', (await btn()) === 'ブランチ: main', await btn());
  await open();
  check('リロード後も、履歴 (2 つ) とブランチ (from-old・main) が残る', (await logRows()).length === 2 && (await nBranches()) === 2);
  await closeDlg();
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#proj-save')]);
  const saved = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  check('案件ファイルに repos が入る', saved.repos && saved.repos.mechanical && Object.keys(saved.repos.mechanical.branches).length === 2);
  const p2 = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  await p2.goto(url);
  await ready(p2);
  const tmp = path.join(process.env.CAD_OUT || '/tmp/cad-out', 'branch-proj.json');
  fs.mkdirSync(path.dirname(tmp), { recursive: true }); fs.writeFileSync(tmp, JSON.stringify(saved));
  await p2.setInputFiles('#proj-file', tmp); await p2.waitForTimeout(800);
  const got = await p2.evaluate(() => { const r = window.__cad.repos.mechanical; return r && { n: r.order.length, branches: Object.keys(r.branches).sort(), reasons: r.order.map((i) => r.commits[i].reason) }; });
  check('案件ファイルを開くと、版とブランチが戻る', got && got.n === 3 && got.branches.join() === 'from-old,main' && got.reasons.some((x) => /図名を B にする/.test(x)), JSON.stringify(got));
  await p2.close();

  /* ---- 7. 純粋な関数: 同じ内容でも id が違う / 壊れた記録を受け付けない / 履歴の並び ---- */
  const r = await p.evaluate(() => {
    const A = window.__cad.repoApi, repo = A.repoInit('a: 1\n', '2026-01-01T00:00:00.000Z', 'x');
    A.repoCommit(repo, 'a: 2\n', '理由 1', 'x', '2026-01-01T00:00:00.000Z');
    A.repoCommit(repo, 'a: 1\n', '理由 2 (戻す)', 'x', '2026-01-01T00:00:00.000Z');
    const ids = repo.order.slice();
    let e1 = '', e2 = '', e3 = '';
    try { A.repoCommit(repo, 'a: 1\n', '同じ内容', 'x', 't'); } catch (e) { e1 = e.message; }
    try { A.repoCommit(repo, 'a: 3\n', '   ', 'x', 't'); } catch (e) { e2 = e.message; }
    try { A.repoCheckout(repo, 'nashi', 'a: 1\n'); } catch (e) { e3 = e.message; }
    const broken = JSON.parse(JSON.stringify(repo)); broken.commits[ids[2]].parents = ['zzz'];
    return { ids, e1, e2, e3, okValid: !!A.repoValid(JSON.parse(JSON.stringify(repo))), brokenValid: !!A.repoValid(broken), log: A.repoLog(repo).map((c) => c.reason), nameOk: A.branchNameError(repo, 'feature-1') === '', nameBad: A.branchNameError(repo, 'a b') !== '' && A.branchNameError(repo, '.x') !== '' && A.branchNameError(repo, '') !== '' };
  });
  check('同じ内容・同じ時刻でも、版の id は違う', new Set(r.ids).size === 3, r.ids.join());
  check('内容が同じ版・理由が空の版は作れない', /変更がありません/.test(r.e1) && /変更理由/.test(r.e2) && /ありません/.test(r.e3), `${r.e1} / ${r.e2} / ${r.e3}`);
  check('履歴は新しい順', r.log.join('|') === '理由 2 (戻す)|理由 1|最初の版', r.log.join('|'));
  check('壊れた記録 (存在しない親) は受け付けない / 正しい記録は受け付ける', r.okValid && !r.brokenValid);
  check('ブランチ名の検査', r.nameOk && r.nameBad);

  console.log('ERRORS', errs);
  await b.close();
})();
