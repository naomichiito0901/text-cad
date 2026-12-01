// 既存 YAML の出力の凍結。 形状ケース・サンプル・組立 (cases.js の frozen) について、
//   - 部品ごとの体積・表面積・面の数・立体の数 (計算エンジンの出力)
//   - 全図面 (断面図を含む) の DXF と SVG
// を tests/golden/legacy-v1.json.gz に保存し (FREEZE_WRITE=1 node freeze.js)、以後は、変わっていないことを確かめる。
// 毎回変わる部分 (今日の日付) は除いて比べる。 数値は 0.002 mm の違いまで同じとみなす (ブラウザの違いによる丸めの差のため)。
const { launch } = require('./browser');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { frozen } = require('./cases');

const GOLD = path.join(__dirname, 'golden/legacy-v1.json.gz');
const WRITE = !!process.env.FREEZE_WRITE;
const NUM = /-?\d+(?:\.\d+)?(?:e-?\d+)?/g;
// 文章としては同じで、数値だけが許容差内で違うかどうか
function sameText(a, b, tol) {
  if (a === b) return true;
  const ta = a.split(NUM), tb = b.split(NUM);
  if (ta.length !== tb.length || ta.some((x, i) => x !== tb[i])) return false;
  const na = a.match(NUM) || [], nb = b.match(NUM) || [];
  return na.every((x, i) => Math.abs(parseFloat(x) - parseFloat(nb[i])) <= tol);
}
function firstDiff(a, b, tol) { // 食い違う最初の行 (報告用)
  const la = a.split('\n'), lb = b.split('\n');
  for (let i = 0; i < Math.max(la.length, lb.length); i++) if (!sameText(la[i] || '', lb[i] || '', tol)) return `${i + 1} 行目: 保存 「${(la[i] || '').slice(0, 80)}」 / 今 「${(lb[i] || '').slice(0, 80)}」`;
  return '';
}

(async () => {
  const b = await launch();
  const p = await (await b.newContext({ viewport: { width: 1300, height: 800 } })).newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });
  await p.click('[data-step="2"]');
  const initial = await p.inputValue('#editor');

  const now = {};
  for (const [k, c] of Object.entries(frozen)) {
    if (c.yaml) await p.fill('#editor', c.yaml); else if (c.btn) await p.click(c.btn); else await p.fill('#editor', initial);
    await p.waitForTimeout(1200);
    const err = (await p.textContent('#error')) || '';
    if (err) { errs.push(`[${k}] ${err}`); continue; }
    now[k] = await p.evaluate(async () => {
      const A = window.__cad, wf = A.wf, d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const norm = (t) => t.split(today).join('<TODAY>');
      const r = await A.kernelExport(wf, 'f.step');
      return {
        parts: r.parts.map((q) => ({ name: q.name, solids: q.solids, volume: q.volume, volumeBefore: q.volumeBefore, area: q.area, faces: q.faces, valid: q.valid })),
        drawings: wf.drawings.map((dw) => ({ key: dw.key, state: dw.d.state, scale: dw.d.scale, need: dw.d.need, have: dw.d.have, bbox: dw.d.bbox, dxf: norm(A.toDXFText(dw.d.prims)), svg: norm(A.sheetSVG(dw.d)) })),
      };
    });
  }
  if (WRITE) {
    fs.mkdirSync(path.dirname(GOLD), { recursive: true });
    fs.writeFileSync(GOLD, zlib.gzipSync(JSON.stringify(now), { level: 9 }));
    console.log(`保存しました: ${GOLD} (${Object.keys(now).length} ケース, ${(fs.statSync(GOLD).size / 1024).toFixed(0)} KB)`);
  } else {
    const gold = JSON.parse(zlib.gunzipSync(fs.readFileSync(GOLD)).toString('utf8'));
    let nd = 0;
    for (const [k, g] of Object.entries(gold)) {
      const n = now[k];
      if (!n) { errs.push(`[${k}] 出力がありません`); continue; }
      const relOk = (a, c) => Math.abs(a - c) <= 1e-6 * Math.max(1, Math.abs(a));
      const partsOk = g.parts.length === n.parts.length && g.parts.every((q, i) => q.name === n.parts[i].name && q.solids === n.parts[i].solids && q.faces === n.parts[i].faces && q.valid === n.parts[i].valid && relOk(q.volume, n.parts[i].volume) && relOk(q.volumeBefore, n.parts[i].volumeBefore) && relOk(q.area, n.parts[i].area));
      check(`${k}: 部品ごとの体積・表面積・面の数・立体の数が同じ (${g.parts.length} 部品)`, partsOk);
      const dOk = g.drawings.length === n.drawings.length && g.drawings.every((q, i) => {
        const m = n.drawings[i];
        return q.key === m.key && q.state === m.state && JSON.stringify(q.need) === JSON.stringify(m.need) && JSON.stringify(q.have) === JSON.stringify(m.have) && Math.abs(q.scale - m.scale) < 1e-9
          && sameText(q.dxf, m.dxf, 0.002) && sameText(q.svg, m.svg, 0.002);
      });
      if (!dOk) { const i = g.drawings.findIndex((q, j) => !(n.drawings[j] && sameText(q.dxf, n.drawings[j].dxf, 0.002) && sameText(q.svg, n.drawings[j].svg, 0.002))); nd++; console.log(`  差: ${k} ${g.drawings[i] ? g.drawings[i].key : ''} ${i >= 0 && n.drawings[i] ? firstDiff(g.drawings[i].dxf, n.drawings[i].dxf, 0.002) || firstDiff(g.drawings[i].svg, n.drawings[i].svg, 0.002) : ''}`); }
      check(`${k}: 図面 ${g.drawings.length} 枚の DXF・SVG が同じ`, dOk);
    }
    check(`凍結した ${Object.keys(gold).length} ケースすべてが変わっていない`, nd === 0 && Object.keys(gold).length === Object.keys(frozen).length);
  }
  console.log('ERRORS', errs);
  await b.close();
})();
