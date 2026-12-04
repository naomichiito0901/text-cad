// N-3: 命令欄の画面テスト。
//  - 命令を実行すると YAML の欄が書き換わり、変えた行に色がつく (次の命令・直接の編集まで)
//  - 応答の 1 行が履歴に出る。 取り消し・やり直しは、ボタンと命令欄の Ctrl+Z / Ctrl+Shift+Z の両方で動く
//  - YAML を直接直したあとは、取り消しを断り、YAML を変えない
//  - 承認済みの図面が命令で外れたら、応答に「承認が外れました」と出る
//  - 命令の履歴は、保存・納品物 (YAML) に入らない
const { launch } = require('./browser');
const path = require('path');

(async () => {
  const b = await launch();
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });

  const ed = () => p.$eval('#editor', (e) => e.value);
  const hist = () => p.$$eval('#cmd-hist > div', (ds) => ds.map((d) => d.textContent));
  const hl = () => p.$$eval('#ed-hl .ln.hl', (ls) => ls.map((l) => l.textContent));
  const cmd = async (t) => { await p.fill('#cmd-in', t); await p.press('#cmd-in', 'Enter'); await p.waitForTimeout(150); };
  const setText = async (t) => { await p.fill('#editor', t); await p.waitForTimeout(400); };

  /* ---- 1. 空の欄から ---- */
  await setText('');
  check('初期: 取り消し・やり直しは押せない', (await p.$eval('#cmd-undo', (e) => e.disabled)) && (await p.$eval('#cmd-redo', (e) => e.disabled)));
  await cmd('板 名前 base 大きさ 100×50×10 仕上げ「Ra 1.6」');
  check('命令で YAML の欄が書き換わる', (await ed()) === 'domain: mechanical\nparts:\n  - box: {name: base, size: [100, 50, 10], finish: Ra 1.6}\n', JSON.stringify(await ed()));
  check('応答が履歴に出る', (await hist()).some((h) => h.includes('板 base (100×50×10) を追加しました')), JSON.stringify(await hist()));
  check('変えた行に色がつく (空の欄からは、足した 3 行すべて)', JSON.stringify(await hl()) === JSON.stringify(['domain: mechanical', 'parts:', '  - box: {name: base, size: [100, 50, 10], finish: Ra 1.6}']), JSON.stringify(await hl()));
  check('命令欄は空になる', (await p.$eval('#cmd-in', (e) => e.value)) === '');
  check('プレビューが更新される (エラーなし)', (await p.$eval('#error', (e) => e.hidden)) === true, await p.textContent('#error'));
  await cmd('穴 直径8 x=20 y=25 H7');
  check('2 つ目の命令: 色は次の命令の行に移る', JSON.stringify(await hl()) === JSON.stringify(['  - hole: {target: base, diameter: 8, at: [20, 25], fit: H7}']), JSON.stringify(await hl()));
  await cmd('直径12');
  check('直前の対象 (種類を書かない文) に当たる', (await ed()).includes('diameter: 12, at: [20, 25], fit: H7'), await ed());
  const afterThree = await ed();

  /* ---- 2. 読めない文・聞き返し: YAML は変わらず、色も変わらない ---- */
  await cmd('穴1 経 12');
  check('読めない文: YAML は変わらず、応答に「読めませんでした」', (await ed()) === afterThree && (await hist()).pop().includes('読めませんでした'));
  check('読めない文: 命令欄の文は残る (直せる)', (await p.$eval('#cmd-in', (e) => e.value)) === '穴1 経 12');
  await p.fill('#cmd-in', '');

  /* ---- 3. 取り消し・やり直し ---- */
  await p.click('#cmd-undo'); await p.waitForTimeout(200);
  check('取り消しボタン: 直前の命令だけが戻る', (await ed()).includes('diameter: 8, at: [20, 25], fit: H7'), await ed());
  await p.focus('#cmd-in'); await p.keyboard.press('Control+z'); await p.waitForTimeout(200);
  check('命令欄の Ctrl+Z: もう 1 段戻る', (await ed()) === 'domain: mechanical\nparts:\n  - box: {name: base, size: [100, 50, 10], finish: Ra 1.6}\n', JSON.stringify(await ed()));
  await p.keyboard.press('Control+Shift+z'); await p.waitForTimeout(200);
  check('命令欄の Ctrl+Shift+Z: やり直す', (await ed()).includes('fit: H7}') && (await ed()).includes('diameter: 8'), await ed());
  await p.click('#cmd-redo'); await p.waitForTimeout(200);
  check('やり直しボタン: 取り消し前と同じ', (await ed()) === afterThree);
  check('やり直したあと、やり直しは押せない', await p.$eval('#cmd-redo', (e) => e.disabled));
  await p.fill('#cmd-in', '穴1 直径9'); await p.keyboard.press('Control+z'); await p.waitForTimeout(150);
  check('文を入力している間の Ctrl+Z は、命令の取り消しにしない', (await ed()) === afterThree);
  await p.fill('#cmd-in', '');

  /* ---- 4. 直接直したあとの取り消しは断る ---- */
  await p.click('#editor'); await p.keyboard.press('End'); await p.keyboard.type(' # 直した'); await p.waitForTimeout(400);
  check('YAML を直接直すと、色づけは外れる', (await hl()).length === 0);
  const edited = await ed();
  await p.click('#cmd-undo'); await p.waitForTimeout(200);
  check('直接直したあとの取り消しは断り、YAML は変えない', (await ed()) === edited && (await hist()).pop().includes('YAML が直接直されているため、命令の取り消しはできません。 YAML の欄で戻してください'), (await hist()).pop());

  /* ---- 5. 標準サンプル: 承認が外れる ---- */
  await p.click('#reset-text'); await p.waitForTimeout(500);
  await p.click('[data-step="5"]'); await p.waitForTimeout(400);
  await p.fill('#appr-name', '検図者A'); if (await p.$('#appr-ack')) await p.check('#appr-ack');
  await p.click('[data-act="approve"]'); await p.waitForTimeout(300);
  check('準備: 承認済み', (await p.textContent('.approve')).includes('承認済み'));
  const sample = await ed();
  await cmd('穴1 直径9');
  const h = (await hist()).pop();
  check('承認済みの図面に命令を当てると、応答に「承認が外れました」', h.includes('穴1 の直径を 8 → 9 に変えました') && h.includes('承認が外れました'), h);
  const lines = sample.split('\n'), now = (await ed()).split('\n');
  check('標準サンプル: 変わるのは 1 行だけ。 コメントも案件もそのまま', lines.length === now.length && lines.filter((l, i) => l !== now[i]).length === 1 && now.some((l) => l.includes('diameter: 9, at: [20, 25], fit: H7}') && l.includes('# 穴: 対象の直方体')));
  await p.click('#cmd-undo'); await p.waitForTimeout(300);
  check('標準サンプル: 取り消すと、元とバイト単位で同じ', (await ed()) === sample);

  /* ---- 6. 命令の履歴は保存・書き出しに入らない ---- */
  const stored = await p.evaluate(() => localStorage.getItem('cadtext.project.v2') || '');
  check('保存 (ブラウザ内) に、命令の文・応答が入らない', !stored.includes('直径9') && !stored.includes('取り消しました') && !stored.includes('cmd'));
  const yamlExport = await p.evaluate(() => document.getElementById('editor').value);
  check('YAML (納品物の元) に、命令の履歴が入らない', !yamlExport.includes('取り消し') && !yamlExport.includes('命令'));

  check('ページのエラーなし', errs.filter((e) => e.startsWith('pageerror')).length === 0, JSON.stringify(errs));
  await b.close();
  console.log('ERRORS', errs);
  process.exit(errs.length ? 1 : 0);
})();
