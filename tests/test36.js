// YAML の日本語化 (J-1): サンプル 7 つに日本語コメントが付き、今までどおり読み込めて、図面が出ること。
// コメントは意味に影響しない: コメントを除いた行だけで読み込んだ結果 (JSON) が、コメント付きと同じ。
// 形は、凍結テスト (freeze.js) が、今までのサンプルと同じ出力であることを別に確かめる。
const { launch } = require('./browser');
const path = require('path');

(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });

  const sam = await p.evaluate(() => window.__cad.samples);
  const names = Object.keys(sam);
  check('サンプルは 6 つ (単品・組立・形状・穴・スケッチ・建築。電気は SAMPLES 内)', names.length === 6 && ['single', 'assembly', 'shape', 'holes', 'sketch', 'arch'].every((k) => names.includes(k)), names.join(','));

  for (const [k, t] of Object.entries(sam)) {
    const lines = t.split('\n');
    // コメントなしの形 (行末の " # ..." と、コメントだけの行を取る。 値に " #" を含むサンプルはない)
    const bare = lines.filter((l) => !/^\s*#/.test(l)).map((l) => l.replace(/\s+#.*$/, '')).join('\n');
    const same = await p.evaluate(({ t, bare }) => JSON.stringify(window.__cad.jsyaml.load(t)) === JSON.stringify(window.__cad.jsyaml.load(bare)), { t, bare });
    check(`${k}: コメントを除いても、読み込んだ結果は同じ`, same);
    // 書いてある行 (キーのある行) のうち、コメントの付いた行の割合。 一覧の項目 (- 値) だけの行は数えない
    const keyLines = lines.filter((l) => /^\s*(- )?\{?[A-Za-z_]+:/.test(l) || /^\s*- \[\[/.test(l));
    const withC = keyLines.filter((l) => /\s#\s/.test(l));
    check(`${k}: キーの行の 9 割以上に日本語コメントがある`, withC.length / keyLines.length >= 0.9, `${withC.length}/${keyLines.length}`);
    check(`${k}: コメントに日本語が含まれる`, withC.every((l) => /#.*[぀-ヿ一-鿿]/.test(l)));
  }

  // 各サンプルを読み込んで、エラーなく図面が出る
  const btns = { single: null, assembly: '#load-asm', shape: '#load-feat', holes: '#load-holes', sketch: '#load-sk' };
  for (const [k, btn] of Object.entries(btns)) {
    if (btn) await p.click(btn);
    else { await p.click('#reset-text'); }
    await p.waitForTimeout(1500);
    const err = (await p.textContent('#error').catch(() => '')) || '';
    const txt = await p.inputValue('#editor');
    check(`${k}: 読み込むとエラーが出ない`, !err.trim() && txt === sam[k], err.slice(0, 120));
  }
  // スケッチ形式のサンプル: 板 80×50×12 に、角R 5・座ぐり穴・長穴 (貫通) が入った 1 つの立体
  await p.click('#load-sk'); await p.waitForTimeout(2500);
  const pv = await p.evaluate(async () => { const A = window.__cad; const m = A.repoApi.modelOfText(A.samples.sketch); return (await A.kernel.call('verifyMerge', { base: m, ours: m, theirs: m, merged: m })).parts[0]; });
  const PI = Math.PI;
  const rect = 80 * 50 - (4 - PI) * 25;                 // 角R 5 の長方形の面積
  const slot = 8 * 20 + PI * 16;                       // 長穴: 幅 8 × 直線部 20 + 両端の半円 = π4²
  const hole = PI * 3.3 * 3.3 * 5.5 + PI * 5.5 * 5.5 * 6.5; // 座ぐり穴 (小径 5.5 深さ、座ぐり径 11 深さ 6.5)
  check('スケッチのサンプル: 体積が理論値 (板 − 長穴 − 座ぐり穴) に一致 (面取り 0.5 のぶんを除く近似でなく、体積の下限と上限で確認)', pv && pv.merged > (rect - slot) * 12 - hole - 200 && pv.merged < (rect - slot) * 12, JSON.stringify(pv));

  console.log('ERRORS', errs);
  await b.close();
  process.exit(errs.length ? 1 : 0);
})();
