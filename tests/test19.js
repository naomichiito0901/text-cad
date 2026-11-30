// 計算エンジン (OpenCascade) の STEP・STL の出力。 形状のケース (cases.js) とアプリのサンプルについて、
// k_<ケース>.{step,stl,json} に書き出す。 体積・表面積・面数・有効性の一覧と理論値の照合は validate6.py が行う。
// あわせて、画面の STEP・STL ダウンロードがカーネルの出力であること、
// 計算エンジンが使えないとき (Web 版を file:// で開いた場合) の挙動 (STEP は作れない・STL は旧方式・干渉を確認できず承認できない) を確認する。
const { launch } = require('./browser');
const fs = require('fs');
const path = require('path');
const { cases, samples } = require('./cases');

const S = path.join(process.env.CAD_OUT || '/tmp/cad-out', '/');
fs.mkdirSync(S, { recursive: true });

(async () => {
  const b = await launch();
  const errs = [];
  const mkPage = async () => {
    const p = await (await b.newContext({ viewport: { width: 1300, height: 800 }, acceptDownloads: true })).newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    return p;
  };

  /* ---- 1. 計算エンジンの出力 (オフライン版) ---- */
  const p = await mkPage();
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });
  await p.click('[data-step="2"]');
  const initial = await p.inputValue('#editor');

  const all = { ...Object.fromEntries(Object.entries(cases).map(([k, y]) => [k, { yaml: y }])), ...Object.fromEntries(Object.entries(samples).map(([k, btn]) => [k, { btn }])) };
  const summary = [];
  for (const [k, c] of Object.entries(all)) {
    if (c.yaml) await p.fill('#editor', c.yaml);
    else if (c.btn) await p.click(c.btn);
    else await p.fill('#editor', initial);
    await p.waitForTimeout(900);
    const err = (await p.textContent('#error')) || '';
    if (err) { errs.push(`[${k}] ${err}`); continue; }
    const out = await p.evaluate(async () => {
      try {
        const wf = window.__cad.wf;
        const t0 = performance.now();
        const nw = await window.__cad.kernelExport(wf, 'k.step');
        // 同じ立体を AP214 でも出す (案件情報の step_format: AP214 と同じ指定)
        const n214 = await window.__cad.kernelExport({ ...wf, project: { ...wf.project, step_format: 'AP214' } }, 'k.step');
        return { nw, n214: n214.step, ms: Math.round(performance.now() - t0), n: wf.solids.length };
      } catch (e) { return { error: String(e.message || e) }; }
    });
    if (out.error) { errs.push(`[${k}] 計算エンジンの出力に失敗: ${out.error}`); continue; }
    fs.writeFileSync(S + `k_${k}.step`, out.nw.step);
    fs.writeFileSync(S + `k_${k}_214.step`, out.n214);
    fs.writeFileSync(S + `k_${k}.stl`, out.nw.stl);
    fs.writeFileSync(S + `k_${k}.json`, JSON.stringify(out.nw.parts));
    summary.push(`${k}: ${out.n} 立体 → ${out.nw.parts.length} 部品 / ${out.ms} ms / valid=${out.nw.parts.every((x) => x.valid)}`);
  }
  console.log(summary.join('\n'));

  // 画面の操作でも、計算エンジンの STEP / STL が出ること。
  // ヘッダのボタンが無い (WebGL が使えず 3D 表示が中止される) ときは、工程 6 のパネルの同じ出力ボタンを使う
  await p.fill('#editor', cases.cbore); await p.waitForTimeout(900);
  let stepBtn = '#dl-step', stlBtn = '#dl-stl';
  if (!(await p.isVisible('#dl-step'))) {
    await p.click('[data-step="6"]'); await p.waitForTimeout(500);
    stepBtn = '[data-act="f-exp"][data-id="step"]'; stlBtn = '[data-act="f-exp"][data-id="stl"]';
  }
  const [d1] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click(stepBtn)]);
  const [d2] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click(stlBtn)]);
  const stepTxt = fs.readFileSync(await d1.path(), 'utf8'), stlTxt = fs.readFileSync(await d2.path(), 'utf8');
  const ui = { stepKernel: /FILE_NAME\('[^']*','[^']*',\('[^']*'\),\(''\),'cad-text','cad-text \(OpenCascade\)'/.test(stepTxt), stepAscii: !/[^\x00-\x7f]/.test(stepTxt), stlSolid: /^solid /.test(stlTxt) };
  console.log('ui download:', JSON.stringify(ui));
  if (!ui.stepKernel || !ui.stepAscii || !ui.stlSolid) errs.push('ダウンロードの STEP / STL が想定と違います');

  /* ---- 2. 計算エンジンが使えないとき (Web 版を file:// で開く) ---- */
  const q = await mkPage();
  await q.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await q.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'error', null, { timeout: 30000 });
  // 形は計算エンジンだけで作る (5-5)。 使えないときは、案件を読み込めない理由を表示し、STEP / STL / 検図・納品には進まない
  await q.waitForTimeout(500);
  const errMsg = (await q.textContent('#error')) || '';
  let gotFile = false;
  q.on('download', () => { gotFile = true; });
  for (const id of ['dl-step', 'dl-stl']) { try { await q.click('#' + id, { timeout: 1500 }); } catch (e) { /* 押せない */ } }
  await q.waitForTimeout(500);
  const fb = { errShown: /計算エンジン/.test(errMsg) && /使えません/.test(errMsg), noFile: !gotFile };
  console.log('kernel unavailable:', JSON.stringify(fb), JSON.stringify({ errMsg: errMsg.slice(0, 80) }));
  if (!fb.errShown || !fb.noFile) errs.push('計算エンジンが使えないときの挙動が想定と違います');

  console.log('ERRORS', errs);
  await b.close();
})();
