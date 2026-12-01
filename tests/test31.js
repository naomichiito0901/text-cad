// DXF の形式 (dxf_format): R2010 (標準。UTF-8) / R12 (旧 CAD 互換。Shift_JIS)。
//  1. 指定 (既定 R2010 / R12 / 不正な値のエラー / 工程 1 の表示 / 形式を変えると承認が失効する)
//  2. R2010: UTF-8 で日本語がそのまま入る / R12: $DWGCODEPAGE ANSI_932 で、\U+ を使わず Shift_JIS のバイトで書く (読み直すと同じ文字)
//  3. 「—」は「－」(全角ハイフン U+FF0D) に置き換える / Shift_JIS に書けない文字は ? にして、検図 W25 で警告する (R2010 では警告なし)
//  4. ダウンロードしたファイルのバイト列が、指定した形式になっている
const { launch } = require('./browser');
const fs = require('fs');
const path = require('path');

(async () => {
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1300, height: 800 }, acceptDownloads: true })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  const dlBytes = async (sel) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click(sel)]); return fs.readFileSync(await d.path()); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });
  await p.click('[data-step="2"]');
  const initial = await p.inputValue('#editor');
  const withFmt = (v, y = initial) => (v === null ? y.replace(/^  dxf_format:.*\n/m, '') : y.replace(/^(  dxf_format:).*$/m, `$1 ${v}`));
  const set = async (y) => { await p.fill('#editor', y); await p.waitForTimeout(1500); await p.evaluate(() => window.__cad.settled()); };
  const info = () => p.evaluate(() => { const w = window.__cad.wf; return { fmt: w.project.dxf_format, w25: (w.rules.find((r) => r.id === 'W25') || null) && { ok: w.rules.find((r) => r.id === 'W25').ok, detail: w.rules.find((r) => r.id === 'W25').detail } }; });

  /* ---- 1. 指定 ---- */
  check('サンプルに dxf_format の行がある', /^  dxf_format: R2010/m.test(initial));
  await set(withFmt(null));
  check('dxf_format を省略すると R2010', (await info()).fmt === 'R2010');
  await set(withFmt('R12'));
  check('dxf_format: R12 の指定', (await info()).fmt === 'R12');
  await p.fill('#editor', withFmt('R14')); await p.waitForTimeout(900);
  const bad = (await p.textContent('#error')) || '';
  check('不正な dxf_format はエラー', /dxf_format は R2010 または R12/.test(bad), `(${bad.slice(0, 60)})`);
  await set(withFmt('R2010'));
  await p.click('[data-step="1"]'); await p.waitForTimeout(400);
  check('工程1: DXF の形式が表示される', /DXF の形式/.test((await p.textContent('#panel')) || '') && /R2010/.test((await p.textContent('#panel')) || ''));
  await p.click('[data-step="5"]'); await p.waitForTimeout(400);
  await p.fill('#appr-name', '検図者A'); if (await p.$('#appr-ack')) await p.check('#appr-ack');
  await p.click('[data-act="approve"]'); await p.waitForTimeout(400);
  check('承認できる', /承認済み/.test((await p.textContent('#panel')) || ''));
  await p.click('[data-step="2"]');
  await set(withFmt('R12'));
  await p.click('[data-step="5"]'); await p.waitForTimeout(400);
  check('dxf_format を変えると承認が失効する', !/承認済み/.test((await p.textContent('#panel')) || ''));

  /* ---- 2・3. 出力の中身 ---- */
  const prims = [
    { t: 'line', a: [0, 0], b: [100, 0], layer: 'OUTLINE' },
    { t: 'text', p: [5, 5], h: 3.5, s: 'ベースプレート φ8 ㎡ 表 ソ 能 ± ° ×', layer: 'TEXT', anchor: 'start', rot: 0 },
    { t: 'text', p: [5, 15], h: 3.5, s: '長さ — 10 〜 20 − 5', layer: 'TEXT', anchor: 'middle', rot: 0 },
    { t: 'text', p: [5, 25], h: 3.5, s: '星☆と絵😀', layer: 'TEXT', anchor: 'end', rot: 90 },
  ];
  const r = await p.evaluate((prims) => {
    const A = window.__cad, dec = (u8, enc) => new TextDecoder(enc).decode(u8), has = (u8, s) => dec(u8, 'latin1').includes(s);
    const r12 = A.toDXF(prims, 'R12'), r10 = A.toDXF(prims, 'R2010');
    const txt = (t) => { const L = t.split('\r\n'), o = []; let ent = false; for (let i = 0; i + 1 < L.length; i += 2) { if (L[i] === '2' && L[i + 1] === 'ENTITIES') ent = true; if (ent && L[i].trim() === '1') o.push(L[i + 1]); } return o; };
    return {
      r12text: txt(dec(r12, 'shift_jis')), r10text: txt(dec(r10, 'utf-8')),
      r12head: dec(r12, 'latin1').slice(0, 120), r10head: dec(r10, 'latin1').slice(0, 60),
      r12hasU: has(r12, '\\U+'), r10hasU: has(r10, '\\U+'), r12Cr: has(r12, '\r\n'),
      bad: A.dxfUnencodable(prims), subst: A.dxfSjisText('a—b〜c−d').text,
      sjisBytes: Array.from(r12.slice(r12.length - 20)),
    };
  }, prims);
  console.log('   R12 の先頭:', JSON.stringify(r.r12head));
  check('R2010: ACADVER が AC1024', /AC1024/.test(r.r10head));
  check('R2010: 日本語がそのまま (UTF-8) で入る', r.r10text[0] === 'ベースプレート φ8 ㎡ 表 ソ 能 ± ° ×' && r.r10text[2] === '星☆と絵😀', JSON.stringify(r.r10text));
  check('R12: ACADVER が AC1009、$DWGCODEPAGE が ANSI_932', /AC1009/.test(r.r12head) && /\$DWGCODEPAGE\r\n  3\r\nANSI_932|\$DWGCODEPAGE\r\n3\r\nANSI_932/.test(r.r12head.replace(/\r\n/g, '\r\n')) || /\$DWGCODEPAGE[\s\S]{0,12}ANSI_932/.test(r.r12head));
  check('R12・R2010 とも、\\U+XXXX の書き方を使わない', !r.r12hasU && !r.r10hasU);
  check('R12: Shift_JIS で読み直すと、日本語・φ・㎡・表・ソ・能・±・°・× が元に戻る', r.r12text[0] === 'ベースプレート φ8 ㎡ 表 ソ 能 ± ° ×', JSON.stringify(r.r12text[0]));
  check('R12: 「—」→「－」、「〜」→「～」、「−」→「－」に置き換える', r.r12text[1] === '長さ － 10 ～ 20 － 5' && r.subst === 'a－b～c－d', JSON.stringify([r.r12text[1], r.subst]));
  check('R12: 書けない文字 (☆ は書ける、絵文字は書けない) → ? にする / 一覧に出る', r.r12text[2] === '星☆と絵?' && r.bad.length === 1 && r.bad[0] === '😀', JSON.stringify([r.r12text[2], r.bad]));

  /* ---- 3'. 検図 W25 ---- */
  const withNote = (v, extra) => withFmt(v).replace(/^(  notes:)/m, `$1`).replace(/^(  rev: .*)$/m, `$1\n  notes:\n    - ${extra}`);
  let y = withFmt('R12'); y = /^  notes:/m.test(y) ? y.replace(/^  notes:.*$/m, (m) => m + '\n    - 絵😀') : y.replace(/^(  rev: .*)$/m, '$1\n  notes:\n    - 絵😀');
  await set(y);
  const w1 = await info();
  check('R12 で書けない文字があると、W25 の警告が出る (文字を示す)', w1.w25 && w1.w25.ok === false && /😀/.test(w1.w25.detail), JSON.stringify(w1.w25));
  await set(withFmt('R2010', y));
  const w2 = await info();
  check('R2010 なら W25 は出ない (UTF-8 はすべて書ける)', !w2.w25);
  await set(withFmt('R12'));
  const w3 = await info();
  check('「—」「〜」だけなら W25 は OK (置き換えで書ける)', !w3.w25 || w3.w25.ok === true, JSON.stringify(w3.w25));

  /* ---- 4. ダウンロード ---- */
  await set(withFmt('R12'));
  await p.click('[data-step="4"]'); await p.waitForTimeout(500);
  const bytes12 = await dlBytes('#dl-dxf');
  const head12 = bytes12.slice(0, 300).toString('latin1');
  check('ダウンロードした DXF (R12): AC1009 + ANSI_932、中の日本語は Shift_JIS のバイト', /AC1009/.test(head12) && /ANSI_932/.test(head12) && !bytes12.toString('latin1').includes('\\U+') && bytes12.some((x) => x >= 0x81), `${bytes12.length} bytes`);
  await set(withFmt('R2010'));
  await p.click('[data-step="4"]'); await p.waitForTimeout(500);
  const bytes10 = await dlBytes('#dl-dxf');
  const t10 = bytes10.toString('utf8');
  check('ダウンロードした DXF (R2010): AC1024、UTF-8 の日本語 (図名など)', /AC1024/.test(t10) && /[ぁ-ん゠-ヿ一-龥]/.test(t10) && !t10.includes('\\U+'));

  console.log('ERRORS', errs);
  await b.close();
})();
