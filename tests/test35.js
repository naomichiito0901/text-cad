// ブランチ (4-4): マージ後の検証 (形: 期待される形 E = (B∩O∩T) ∪ (O−B) ∪ (T−B) との比較。 検図の件数)・変更理由の記録・改訂内容への連携・平文の書き出し。
// 理論値: 文章としては衝突しない 2 つの変更 (穴径の変更 + 板厚の変更) が、形の上では独立でないこと (貫通穴が、足された層にも効く) を、式 π(3.5²−3.3²)×2 で照合する。
const { launch } = require('./browser');
// 検証の結果が出るまで待つ。 出ないときは、画面の状態を出して失敗にする
const waitVerify = async (p) => { try { await p.waitForSelector('#br-vshape', { timeout: 90000 }); } catch (e) { console.log('   検証の欄:', ((await p.textContent('#br-verify').catch(() => '')) || '(なし)').slice(0, 300), '/ エラー:', (await p.textContent('#error').catch(() => '')) || '', (await p.textContent('#br-error').catch(() => '')) || ''); throw e; } };
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const PI = Math.PI;
const near = (a, b, t = 1e-6) => Math.abs(a - b) <= t * Math.max(1, Math.abs(b));
const HEAD = `mode: 3d
domain: mechanical
project:
  title: 検証テスト
  drawing_no: VF-001
  material: SS400
  designer: 設計者A
  drafter: 作図者A
  date: 2026-11-25
  due: 2026-12-10
  paper: A3
  standard: JIS B 0001
  general_tolerance: JIS B 0405 中級
  finish: Ra 6.3
  rev: A
`;
// 変更の場所の間に、変わらない行 (コメント) をはさむ → 文章としては、離れた変更が競合しない
const text = ({ depth = 10, d = 6.6, extra = '' } = {}) => `${HEAD}features:
  - sketch: {id: base, plane: XY, at: 0, origin: [0, 0], rect: [100, 50]}
  - extrude: {id: body, sketch: base, depth: ${depth}}
  # ---- 穴 ----
  - hole: {id: h1, on: body.top, at: [50, 25], diameter: ${d}, through: true}
  # ---- 追加の穴 ----
${extra}`;
const h2 = '  - hole: {id: h2, on: body.top, at: [20, 25], diameter: 4, through: true}\n';

(async () => {
  const b = await launch();
  const ctx = await b.newContext({ viewport: { width: 1300, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const check = (name, ok, info = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? ' ' + info : ''}`); if (!ok) errs.push(name); };
  await p.goto('file://' + path.resolve(__dirname, '../dist-offline/index.html'));
  await p.waitForFunction(() => window.__cad && window.__cad.kernel.state.phase === 'ready', null, { timeout: 120000 });

  /* ---- 1. 検証の演算 (計算エンジン): 理論値 ---- */
  const verify = (base, ours, theirs, merged) => p.evaluate(async (t) => { const A = window.__cad, m = (x) => A.repoApi.modelOfText(x); return (await A.kernel.call('verifyMerge', { base: m(t.base), ours: m(t.ours), theirs: m(t.theirs), merged: m(t.merged) })).parts; }, { base, ours, theirs, merged });
  // (a) 独立な 2 つの変更 (穴径の変更 + 別の穴の追加) → 形の差 0
  let r = (await verify(text(), text({ d: 7.0 }), text({ extra: h2 }), text({ d: 7.0, extra: h2 })))[0];
  const vIndep = 5000 * 10 - PI * 3.5 * 3.5 * 10 - PI * 2 * 2 * 10;
  check('独立な変更 (穴径 7.0 + 別の穴): 形の差は 0、期待される体積 = 100×50×10 − π3.5²×10 − π2²×10', r.ok && r.diff < 1e-6 && near(r.expected, vIndep, 1e-6) && near(r.merged, vIndep, 1e-6), JSON.stringify(r));
  // (b) 文章としては衝突しないが、形では独立でない: 穴径 7.0 + 板厚 12。 期待される形は、足された層の穴が 6.6 のまま → 結果 (貫通で 7.0) との差 = π(3.5²−3.3²)×2
  r = (await verify(text(), text({ d: 7.0 }), text({ depth: 12 }), text({ d: 7.0, depth: 12 })))[0];
  const ring2 = PI * (3.5 * 3.5 - 3.3 * 3.3) * 2;
  check('意味上の衝突: 穴径 7.0 + 板厚 12 は、形が一致しない。 差 = π(3.5²−3.3²)×2', !r.ok && near(r.diff, ring2, 1e-5), `${r.diff} / ${ring2}`);
  // (c) マージ結果が、片方の変更を落としている → 不一致
  r = (await verify(text(), text({ d: 7.0 }), text({ extra: h2 }), text({ d: 7.0 })))[0];
  check('相手の変更 (追加の穴) を落とした結果は、不一致 (差 = π2²×10)', !r.ok && near(r.diff, PI * 4 * 10, 1e-5), String(r.diff));
  // (d) 変更なし同士
  r = (await verify(text(), text(), text(), text()))[0];
  check('どちらも変更なし: 一致', r.ok && r.diff < 1e-9);
  // (e) 組立: 部品の有無
  const asm = await p.evaluate(() => window.__cad.samples.assembly);
  const noA3 = asm.replace(/\n\s*- \{id: A3, part: pin, at: \[80, 25, -5\]\}/, '');
  const pr = async (o, t, m) => (await verify(asm, o, t, m)).find((x) => x.key === 'A3');
  check('組立: 片方が A3 を削除し、結果にも A3 がない → 一致', (await pr(noA3, asm, noA3)).ok);
  const keep = await pr(noA3, asm, asm);
  check('組立: 片方が A3 を削除したのに、結果に A3 が残る → 不一致', !keep.ok && keep.kind === 'structure');
  check('組立: 両方が触らない部品は「形の検証」の対象 (A1 の差 0)', (await verify(asm, noA3, asm, noA3)).find((x) => x.key === 'A1').ok);

  /* ---- 2. 画面: マージ後の検証と、版の記録 ---- */
  await p.click('[data-step="2"]');
  const open = async () => { if (!(await p.isVisible('#branches'))) await p.click('#branch-open'); };
  const closeDlg = async () => { if (await p.isVisible('#branches')) await p.click('#br-close'); };
  const setText = async (t) => { await p.fill('#editor', t); await p.waitForTimeout(700); };
  const commit = async (reason) => { await open(); await p.fill('#br-reason', reason); await p.click('#br-commit'); };
  await setText(text());
  await open(); await closeDlg();                           // 最初の版
  await open(); await p.fill('#br-new', 'thick'); await p.click('#br-create'); await closeDlg();
  await setText(text({ depth: 12 })); await commit('thick: 板厚を 12 に');
  await p.click('[data-bact="switch"][data-name="main"]'); await closeDlg();
  await setText(text({ d: 7.0 })); await commit('main: 穴径を 7.0 に');
  await p.click('[data-bact="merge"][data-name="thick"]');
  check('文章としては競合なし (離れた変更)', await p.isVisible('#br-noconf'));
  await waitVerify(p);
  const chip = await p.textContent('#br-vshape');
  check('形の検証: 不一致 (意味上の衝突の疑い) と表示される', /不一致/.test(chip), chip);
  const vrow = await p.textContent('#br-vparts tr:nth-child(2)');
  const fv = (v) => (v < 10 ? v.toFixed(3) : v.toFixed(1));
  check('検証の表: 形の差が π(3.5²−3.3²)×2 (表示の桁)', vrow.includes(fv(ring2)), `${fv(ring2)} / ${vrow}`);
  check('検図の件数も表示される', /検図: エラー \d+ \/ 警告 \d+/.test((await p.textContent('#br-verify')) || ''));
  check('不一致でも、確定はできる (警告だけ)', !(await p.isDisabled('#br-commit')));
  await p.fill('#br-reason', 'thick を取り込む (形の不一致を承知で)'); await p.click('#br-commit');
  const vc = await p.evaluate(() => { const r = window.__cad.repos.mechanical, h = r.commits[r.branches.main]; return { parents: h.parents.length, verify: h.verify }; });
  check('確定した版に、形の検証の結果が記録される (shape: mismatch)', vc.parents === 2 && vc.verify && vc.verify.shape === 'mismatch' && typeof vc.verify.errors === 'number', JSON.stringify(vc));
  check('履歴にも、形の検証の結果が出る', /形の検証: mismatch/.test((await p.textContent('#br-log')) || ''));

  // 一致するマージ
  await closeDlg();
  await open(); await p.fill('#br-new', 'hole2'); await p.click('#br-create'); await closeDlg();
  await setText(await p.inputValue('#editor') + h2); await commit('hole2: 穴 h2 を追加');
  await p.click('[data-bact="switch"][data-name="main"]'); await closeDlg();
  await setText((await p.inputValue('#editor')).replace(/rev: A/, 'rev: A').replace('drafter: 作図者A', 'drafter: 作図者B')); await commit('main: 作図者を B に');
  await p.click('[data-bact="merge"][data-name="hole2"]');
  await waitVerify(p);
  check('一致するマージ: 「形の検証: 一致」', /一致/.test(await p.textContent('#br-vshape')) && !/不一致/.test(await p.textContent('#br-vshape')), await p.textContent('#br-vshape'));
  await p.fill('#br-reason', 'hole2 を取り込む'); await p.click('#br-commit');
  const ok2 = await p.evaluate(() => { const r = window.__cad.repos.mechanical, h = r.commits[r.branches.main]; return h.verify && h.verify.shape; });
  check('一致の結果も、版に記録される', ok2 === 'ok', String(ok2));

  /* ---- 3. 改訂内容への連携 (main の変更理由) ---- */
  const rs = await p.evaluate(() => { const r = window.__cad.repos.mechanical, A = window.__cad.repoApi; return { all: A.repoReasonsSince(r, 'main', undefined), since: A.repoReasonsSince(r, 'main', r.branches.main), mid: A.repoReasonsSince(r, 'main', r.order.find((i) => r.commits[i].reason === 'main: 穴径を 7.0 に')) }; });
  check('変更理由の取り出し: 最初の版を除き、作った順 (マージで入った枝の理由も含む)', rs.all.length === 6 && !rs.all.includes('最初の版') && rs.all[0] === 'thick: 板厚を 12 に' && rs.all[rs.all.length - 1] === 'hole2 を取り込む', JSON.stringify(rs.all));
  check('印 (前回の改訂) より後だけ / 先頭が印なら空', rs.since.length === 0 && rs.mid.length === 4 && !rs.mid.includes('main: 穴径を 7.0 に'), JSON.stringify(rs.mid));
  await closeDlg();
  await p.click('[data-step="6"]'); await p.waitForTimeout(500);
  check('工程6に「ブランチの変更理由から入れる」ボタンがある', (await p.$('#rev-from-br')) !== null);
  await p.click('#rev-from-br');
  const note = await p.inputValue('#rev-note');
  check('押すと、改訂内容の欄に main の変更理由が入る', /main: 穴径を 7.0 に/.test(note) && /hole2 を取り込む/.test(note), note);

  /* ---- 4. 平文の書き出し ---- */
  await open();
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#br-export')]);
  const zip = path.join(process.env.CAD_OUT || '/tmp/cad-out', 'branches-export.zip'); fs.mkdirSync(path.dirname(zip), { recursive: true });
  fs.copyFileSync(await dl.path(), zip);
  const names = execFileSync('unzip', ['-Z1', zip]).toString().split('\n').filter(Boolean);
  const changes = execFileSync('unzip', ['-p', zip, 'CHANGES.md']).toString();
  const repoJson = JSON.parse(execFileSync('unzip', ['-p', zip, 'repo.json']).toString());
  check('書き出し: branches/main.yaml・commits/*.yaml・repo.json・CHANGES.md が入る', names.includes('branches/main.yaml') && names.includes('repo.json') && names.includes('CHANGES.md') && names.filter((n) => n.startsWith('commits/')).length === repoJson.commits.length, names.join(','));
  check('CHANGES.md に、変更理由・マージ・形の検証の結果が出る', /thick を取り込む/.test(changes) && /\(マージ\)/.test(changes) && /形の検証: mismatch/.test(changes) && /形の検証: ok/.test(changes));
  check('repo.json は版のつながりと理由だけ (YAML 本文を含まない)', repoJson.commits.every((c) => c.text === undefined) && repoJson.commits.some((c) => c.parents.length === 2));
  const mainYaml = execFileSync('unzip', ['-p', zip, 'branches/main.yaml']).toString();
  check('branches/main.yaml は main の先頭の内容そのもの', mainYaml === (await p.inputValue('#editor')));

  console.log('ERRORS', errs);
  await b.close();
})();
