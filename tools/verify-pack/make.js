// 実 CAD での確認用パックを作る: node tools/verify-pack/make.js <出力フォルダ> [dist-offline/index.html のパス]
//   出力フォルダに、ケースごとの STEP (AP242・AP214)・DXF・IFC (建築)・YAML と、expected.json・手順書.md を書く。 zip にするのは zip.py。
// アプリを (計算エンジンつきで) ブラウザで開き、アプリ自身の出力の関数で書き出す。 期待値は計算エンジンを使わない解析式 (expected.py)。
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { CASES } = require('./cases');
const { procedure } = require('./procedure');

async function build(outDir, indexHtml) {
  const expected = JSON.parse(fs.readFileSync(path.join(__dirname, 'expected.json'), 'utf8'));
  const browser = await chromium.launch();
  try {
  const page = await (await browser.newContext({ viewport: { width: 1300, height: 800 } })).newPage();
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e.message || e)));
  await page.goto('file://' + path.resolve(indexHtml));
  await page.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 180000 });
  fs.mkdirSync(outDir, { recursive: true });
  const measured = {};
  for (const c of CASES) {
    const res = await page.evaluate(async ({ c }) => {
      const A = window.__cad, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const yaml = c.yaml || A.samples[c.sample];
      const spec = A.jsyaml.load(yaml), scene = A.buildScene(spec);
      let w;
      for (let i = 0; i < 4000; i++) {
        w = A.buildWorkflow(spec, scene);
        if (!((w.interference && w.interference.state === 'pending') || w.drawings.some((x) => x.d.state === 'pending'))) break;
        await sleep(30);
      }
      if (w.drawings.some((x) => x.d.state !== 'done' && x.d.state !== undefined && x.d.state !== 'ok')) { /* 状態の名前は図面ごと。 下で notReady を確かめる */ }
      const files = [{ name: `${c.id}.yaml`, text: yaml }], base = c.id, info = { project: w.project.title };
      info.drawings = w.drawings.map((dw) => ({ key: dw.key, label: dw.label, file: `${base}_${dw.key}.dxf`, fileR12: `${base}_${dw.key}_R12.dxf`, scale: dw.d.scale, paper: dw.d.paper, texts: dw.d.prims.filter((q) => q.t === 'text' && !q.view).map((q) => q.s) }));
      const bad = w.drawings.filter((x) => x.d.state === 'pending' || x.d.state === 'unavailable').map((x) => x.key);
      if (bad.length) throw new Error(`${c.id}: 図面が完成していません (${bad.join(', ')})`);
      const b64 = (u8) => { let t = ''; for (let i = 0; i < u8.length; i += 8192) t += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(t); };
      // DXF は 2 形式: 標準の R2010 (UTF-8) と、旧 CAD 互換の R12 (Shift_JIS)
      w.drawings.forEach((dw) => {
        files.push({ name: `${base}_${dw.key}.dxf`, b64: b64(A.toDXF(dw.d.prims, 'R2010')) });
        files.push({ name: `${base}_${dw.key}_R12.dxf`, b64: b64(A.toDXF(dw.d.prims, 'R12')) });
      });
      if (w.domain === 'mechanical') {
        const model = A.kernelModelOf(w.solids);
        info.parts = {};
        for (const fmt of ['AP242', 'AP214']) {
          const out = await A.kernel.call('buildModel', { model, format: fmt });
          files.push({ name: `${base}_${fmt}.step`, text: A.stepHeader(out.step, w.project, `${base}_${fmt}.step`) });
          if (fmt === 'AP242') info.parts = out.parts.map((p) => ({ key: p.key, inst: p.inst, volume: p.volume, area: p.area, solids: p.solids, faces: p.faces, valid: p.valid, bbox: p.bbox }));
        }
        info.interference = { state: w.interference.state, hits: w.interference.hits.map((h) => ({ a: h.a, b: h.b, volume: h.volume })) };
      } else {
        const ifc = w.exports.find((e) => e.id === 'ifc');
        files.push({ name: `${base}.ifc`, text: ifc.data() });
      }
      return { files, info };
    }, { c });
    const dir = path.join(outDir, c.id);
    fs.mkdirSync(dir, { recursive: true });
    for (const f of res.files) fs.writeFileSync(path.join(dir, f.name), f.b64 !== undefined ? Buffer.from(f.b64, 'base64') : f.text);
    measured[c.id] = res.info;
    console.log(`ok ${c.id}: ${res.files.map((f) => f.name).join(' ')}`);
  }
  if (pageErrors.length) throw new Error('ページのエラー: ' + pageErrors.join(' / '));
  fs.writeFileSync(path.join(outDir, 'expected.json'), JSON.stringify(expected, null, 2));
  fs.writeFileSync(path.join(outDir, 'measured-by-app.json'), JSON.stringify(measured, null, 2));
  fs.writeFileSync(path.join(outDir, '手順書.md'), procedure(expected, measured));
  return measured;
  } finally { await browser.close(); } // 失敗しても、ブラウザを閉じて終わる (閉じないと、node が終わらず CI が止まったままになる)
}
if (require.main === module) {
  const out = process.argv[2];
  if (!out) { console.error('使い方: node tools/verify-pack/make.js <出力フォルダ> [index.html]'); process.exit(2); }
  build(out, process.argv[3] || path.join(__dirname, '../../dist-offline/index.html')).catch((e) => { console.error(e); process.exit(1); });
}
module.exports = { build };
