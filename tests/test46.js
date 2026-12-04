// N-5: 「書き方」ボタンの画面テスト。 ヘルプは項目の表から自動で作った内容と一致し、検索で絞れる。
const { launch } = require('./browser');
const path = require('path');
(async () => {
  const b = await launch(), ctx = await b.newContext(), p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });
  const before = await p.$eval('#editor', (e) => e.value);
  await p.click('#cmd-help'); await p.waitForTimeout(200);
  check('「書き方」で一覧が開く', await p.$eval('#names', (d) => d.open));
  const total = await p.evaluate(() => window.__cad.cmdHelp().kinds.reduce((n, k) => n + k.rows.length, 0));
  const shown = await p.$$eval('#cmd-help-sec tbody tr', (rs) => rs.length);
  const verbs = await p.evaluate(() => window.__cad.cmdHelp().verbs.length + window.__cad.cmdHelp().words.length);
  check('画面の行数 = 表から作ったヘルプの行数 (項目 + 動作・言葉)', shown === total + verbs && total > 20, `${shown} / ${total}+${verbs}`);
  const txt = await p.$eval('#cmd-help-sec', (e) => e.textContent);
  check('直径・はめあい・貫通・複製が載っている', ['直径', 'はめあい', '貫通', '複製', '長さ'].every((w) => txt.includes(w)));
  check('書き方の例が載っている (穴1 直径6)', /穴1 直径6/.test(txt) && /板1 大きさ100×50×10/.test(txt), '');
  await p.fill('#names-q', '座ぐり'); await p.waitForTimeout(150);
  const rows = await p.$$eval('#cmd-help-sec tbody tr', (rs) => rs.map((r) => r.textContent));
  check('検索で絞れる (座ぐり)', rows.length >= 2 && rows.every((r) => /座ぐり/.test(r)), String(rows.length));
  await p.selectOption('#names-domain', 'architecture'); await p.waitForTimeout(150);
  check('建築・電気の絞り込みでは、機械の命令の書き方は出ない', (await p.$('#cmd-help-sec')) === null);
  await p.keyboard.press('Escape');
  check('一覧を開いても閉じても、YAML は変わらない', (await p.$eval('#editor', (e) => e.value)) === before);
  console.log('ERRORS', errs); await b.close(); process.exit(errs.length ? 1 : 0);
})();
