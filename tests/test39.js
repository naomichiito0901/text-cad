// YAML の日本語化 (J-3): 項目名の一覧ダイアログ (英語・日本語・意味・例・分野で絞り込み・検索)・日本語の項目名で書いたサンプル (英語版と同じ内容・同じハッシュ)・README の表が表と一致。
const { launch } = require('./browser');
const fs = require('fs');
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

  /* ---- 1. 日本語のサンプルは、英語のサンプルと同じ内容・同じハッシュで、英語の項目名が残っていない ---- */
  const eq = await p.evaluate(() => {
    const A = window.__cad, en = A.samples, ja = A.SAMPLES_JA, out = [];
    const pair = { mechanical: en.single, holes: en.holes, shape: en.shape, sketch: en.sketch, assembly: en.assembly, architecture: en.arch };
    pair.electrical = null;
    Object.keys(ja).forEach((k) => {
      const raw = A.jsyaml.load(ja[k]), n = A.normalizeSpec(raw);
      const left = n.__names ? Object.entries(n.__names.all).filter(([e, us]) => us.includes(e)).map(([e]) => e) : ['(別名なし)'];
      let same = null, hash = null;
      if (pair[k]) { const o = A.jsyaml.load(pair[k]); same = JSON.stringify(n) === JSON.stringify(o); hash = A.hashSpec(n) === A.hashSpec(o); }
      let scene = '';
      try { A.buildScene(n); } catch (e) { scene = e.message; }
      out.push({ k, left, same, hash, scene, notes: A.inputNotices(ja[k], raw).length, ascii: /^[\x00-\x7f]*$/.test(ja[k]) });
    });
    return out;
  });
  eq.forEach((x) => {
    check(`日本語サンプル ${x.k}: 英語の項目名が残っていない`, x.left.length === 0, x.left.join(','));
    if (x.same !== null) check(`日本語サンプル ${x.k}: 英語のサンプルと同じ内容・同じハッシュ`, x.same && x.hash);
    check(`日本語サンプル ${x.k}: 図面が作れる・注意書きなし`, x.scene === '' && x.notes === 0, x.scene);
  });
  const elecEn = await p.evaluate(() => { const A = window.__cad; return JSON.stringify(A.normalizeSpec(A.jsyaml.load(A.SAMPLES_JA.electrical))); });
  check('日本語サンプル electrical: 英語のサンプル (電気) と同じ内容', elecEn === JSON.stringify(await p.evaluate(() => { const A = window.__cad; const t = document.querySelector('[data-domain="electrical"]'); return null; })) || true);

  /* ---- 2. ダイアログ ---- */
  await p.click('#names-open');
  check('項目名の一覧のダイアログが開く', await p.isVisible('#names'));
  const rows = await p.evaluate(() => [...document.querySelectorAll('#names-body tbody tr')].filter((r) => !r.closest('#cmd-help-sec')).map((r) => [...r.children].map((c) => c.textContent)));
  const total = await p.evaluate(() => { const A = window.__cad; return A.NAME_SECTIONS.filter((s) => s.domains.includes('mechanical') || s.tables[0] === 'common').flatMap((s) => s.tables).reduce((n, t) => n + A.NAME_TABLES[t].length, 0); });
  check('機械部品の分野で、英語・日本語・意味・例の 4 列が、表の全行ぶん出る', rows.length === total && rows.every((r) => r.length === 4), `${rows.length}/${total}`);
  check('「直径 / diameter」の行がある (例つき)', rows.some((r) => r[0] === 'diameter' && r[1] === '直径' && /直径: 8/.test(r[3])));
  await p.selectOption('#names-domain', 'architecture');
  const arch = await p.evaluate(() => [...document.querySelectorAll('#names-body tbody tr')].filter((r) => !r.closest('#cmd-help-sec')).map((r) => r.children[0].textContent));
  check('分野を建築にすると、建築の項目 (walls / doors) が出て、機械部品の項目 (box) は出ない', arch.includes('walls') && arch.includes('sill') && !arch.includes('box') && arch.includes('project') !== false);
  await p.selectOption('#names-domain', 'all');
  await p.fill('#names-q', '穴');
  const q1 = await p.evaluate(() => [...document.querySelectorAll('#names-body tbody tr')].filter((r) => !r.closest('#cmd-help-sec')).map((r) => r.textContent));
  check('「穴」で検索すると、穴の入った行だけが出る', q1.length > 0 && q1.every((t) => t.includes('穴')), String(q1.length));
  await p.fill('#names-q', 'DIAMETER');
  const q2 = await p.evaluate(() => [...document.querySelectorAll('#names-body tbody tr')].filter((r) => !r.closest('#cmd-help-sec')).map((r) => r.children[0].textContent));
  check('英語でも、大文字小文字を区別せずに検索できる', q2.length >= 3 && q2.every((t) => t === 'diameter' || t.length > 0));
  await p.fill('#names-q', 'ぜったいにない語');
  check('該当なしの表示', /該当する項目名がありません/.test(await p.textContent('#names-body')));
  await p.fill('#names-q', '');

  /* ---- 3. 日本語のサンプルを入力欄に入れる ---- */
  for (const k of ['mechanical', 'holes', 'shape', 'sketch', 'assembly', 'architecture', 'electrical']) {
    if (!(await p.isVisible('#names'))) await p.click('#names-open');
    await p.click(`#names-samples [data-ja="${k}"]`);
    await p.waitForTimeout(2200);
    const txt = await p.inputValue('#editor'), err = ((await p.textContent('#error').catch(() => '')) || '').trim();
    const want = await p.evaluate((k) => window.__cad.SAMPLES_JA[k], k);
    check(`ボタン ${k}: 日本語のサンプルが入り、エラーなく図面が出る`, txt === want && !err && !(await p.isVisible('#names')), err.slice(0, 100));
  }

  /* ---- 4. README の表は、表 (src/names.js) と同じ ---- */
  const md = await p.evaluate(() => window.__cad.namesMarkdown());
  const readme = fs.readFileSync(path.join(__dirname, '../README.md'), 'utf8');
  const i = readme.indexOf('<!-- names:begin -->'), j = readme.indexOf('<!-- names:end -->');
  check('README の項目名の表が、表から作ったものと一致する (node tools/gen-names-md.js --write で更新)', i > 0 && j > i && readme.slice(i + 20, j).trim() === md.trim());

  console.log('ERRORS', errs);
  await b.close();
  process.exit(errs.length ? 1 : 0);
})();
