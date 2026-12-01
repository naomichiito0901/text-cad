/* =====================================================================
 * ブランチ (4-1): 版 (コミット) の DAG・ブランチ・変更理由。 ブラウザ内の記録で、外部には送らない。
 *  - 版 (commit): { id, parents: [親の id], text (YAML 全文), reason (変更理由。必須), author, at }
 *  - repo: { v, commits: { id: commit }, order: [id (作った順)], branches: { 名前: 先頭の id }, current: 今のブランチ名 }
 *  - 画面の入力欄 (YAML) が「作業中の内容」。 先頭の版と違えば「未保存の変更あり」。
 * 既存の 6 工程 (検図・承認・納品・改訂) は変えない。 承認・改訂は main のブランチで行う。
 * ===================================================================== */
const MAIN_BRANCH = 'main';
const REPO_VERSION = 1;

// 版の id: 内容と作った順から求める短い文字列 (同じ内容・同じ時刻でも、作った順で区別する)
function repoCommitId(parents, text, reason, at, seq) {
  const str = JSON.stringify([parents, text, reason, at, seq]);
  let h1 = 0x9e3779b9, h2 = 0x85ebca6b;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 'c' + (h2 >>> 0).toString(16).padStart(8, '0').slice(0, 7);
}
// 最初の版 (main) を作る
function repoInit(text, at, author = '') {
  const repo = { v: REPO_VERSION, commits: {}, order: [], branches: {}, current: MAIN_BRANCH, author };
  const id = repoCommitId([], text, '最初の版', at, 0);
  repo.commits[id] = { id, parents: [], text, reason: '最初の版', author, at };
  repo.order.push(id);
  repo.branches[MAIN_BRANCH] = id;
  return repo;
}
// 保存してあった repo の形を確かめる (壊れていれば null)
function repoValid(r) {
  if (!r || typeof r !== 'object' || r.v !== REPO_VERSION || !r.commits || !r.branches || !Array.isArray(r.order)) return null;
  if (!r.branches[r.current] || !r.branches[MAIN_BRANCH]) return null;
  for (const id of r.order) { const c = r.commits[id]; if (!c || typeof c.text !== 'string' || !Array.isArray(c.parents) || c.parents.some((p) => !r.commits[p])) return null; }
  for (const b of Object.values(r.branches)) if (!r.commits[b]) return null;
  return r;
}
const repoHead = (repo, name = repo.current) => repo.commits[repo.branches[name]];
const repoDirty = (repo, text) => repoHead(repo).text !== text;
// ブランチ名の検査 (空でない・40 字まで・空白と / \ : を含まない・. で始まらない・同じ名前がない)。 問題がなければ ''
function branchNameError(repo, name) {
  const n = String(name || '').trim();
  if (!n) return 'ブランチ名を入れてください';
  if (n.length > 40) return 'ブランチ名は 40 字までです';
  if (/[\s/\\:]/.test(n)) return 'ブランチ名に、空白と / \\ : は使えません';
  if (n.startsWith('.')) return 'ブランチ名は . で始められません';
  if (repo.branches[n]) return `ブランチ「${n}」は、もうあります`;
  return '';
}
// 今のブランチに版を足す (変更理由は必須。 内容が先頭の版と同じなら足さない)。 足した版を返す
function repoCommit(repo, text, reason, author, at, extraParents = [], extra = null) {
  const why = String(reason || '').trim();
  if (!why) throw new Error('変更理由を入れてください');
  if (!extraParents.length && !repoDirty(repo, text)) throw new Error('変更がありません (先頭の版と同じ内容です)');
  const parents = [repo.branches[repo.current], ...extraParents];
  const id = repoCommitId(parents, text, why, at, repo.order.length);
  repo.commits[id] = { id, parents, text, reason: why, author: author || '', at };
  if (extra && extra.verify) repo.commits[id].verify = extra.verify; // マージ後の検証の結果 (4-4)
  repo.order.push(id);
  repo.branches[repo.current] = id;
  if (author) repo.author = author;
  return repo.commits[id];
}
// 先頭の版から、新しいブランチを作って、そこに移る (作業中の内容は、そのまま持ち越す)
function repoCreateBranch(repo, name, fromId = repo.branches[repo.current]) {
  const err = branchNameError(repo, name);
  if (err) throw new Error(err);
  if (!repo.commits[fromId]) throw new Error('もとの版が見つかりません');
  const n = String(name).trim();
  repo.branches[n] = fromId;
  repo.current = n;
  return n;
}
// ブランチを切り替える。 作業中の内容 (workText) が先頭の版と違うときは、discard: true でないと切り替えない。 切替先の内容 (YAML) を返す
function repoCheckout(repo, name, workText, discard = false) {
  if (!repo.branches[name]) throw new Error(`ブランチ「${name}」はありません`);
  if (name === repo.current) return workText;
  if (repoDirty(repo, workText) && !discard) throw new Error('未保存の変更があります。 先に「版を保存」するか、「変更を捨てて切り替える」を選んでください');
  repo.current = name;
  return repoHead(repo, name).text;
}
function repoDeleteBranch(repo, name) {
  if (name === MAIN_BRANCH) throw new Error('main は消せません');
  if (name === repo.current) throw new Error('今のブランチは消せません (先に別のブランチへ切り替えてください)');
  if (!repo.branches[name]) throw new Error(`ブランチ「${name}」はありません`);
  delete repo.branches[name];
}
// ある版から、親をたどって届く版すべての id (自分を含む)
function repoAncestors(repo, id) {
  const seen = new Set(), stack = [id];
  while (stack.length) { const x = stack.pop(); if (seen.has(x)) continue; seen.add(x); repo.commits[x].parents.forEach((p) => stack.push(p)); }
  return seen;
}
// ブランチの履歴 (新しい順)。 そのブランチの先頭から届く版を、作った順の逆で並べる
function repoLog(repo, name = repo.current) {
  const reach = repoAncestors(repo, repo.branches[name]);
  return repo.order.filter((id) => reach.has(id)).reverse().map((id) => repo.commits[id]);
}

/* ---------- 4-2: マージ (行単位の 3-way マージ = diff3) ---------- */
// 2 つの版の「共通の祖先」のうち、いちばん新しいもの。 なければ null
function repoMergeBase(repo, a, b) {
  const A = repoAncestors(repo, a), B = repoAncestors(repo, b);
  const common = [...A].filter((x) => B.has(x));
  if (!common.length) return null;
  // ほかの共通の祖先の祖先になっているものは除く (残ったものが「最も近い共通の祖先」)
  const covered = new Set();
  common.forEach((c) => repoAncestors(repo, c).forEach((x) => { if (x !== c) covered.add(x); }));
  const best = common.filter((c) => !covered.has(c));
  return best.sort((x, y) => repo.order.indexOf(y) - repo.order.indexOf(x))[0];
}
// 2 つの行の列の、一致する行の組 [[i, j], ...] (最長共通部分列)。 前後の同じ行を先に除き、残りが大きすぎるときは「全部違う」とみなす (競合が増えるだけで、誤った統合にはならない)
function lcsPairs(a, b) {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length, eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const pairs = [];
  for (let i = 0; i < s; i++) pairs.push([i, i]);
  const n = ea - s, m = eb - s;
  if (n > 0 && m > 0 && n * m <= 6e6) {
    const w = m + 1, dp = new Int32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i * w + j] = a[s + i] === b[s + j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[s + i] === b[s + j]) { pairs.push([s + i, s + j]); i++; j++; } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) i++; else j++;
    }
  }
  for (let k = 0; k < a.length - ea; k++) pairs.push([ea + k, eb + k]);
  return pairs;
}
// もと (base) から相手 (other) への変更のまとまり: [{ a0, a1 (base の範囲), b0, b1 (other の範囲) }]
function diffHunks(base, other) {
  const out = [];
  let i = 0, j = 0;
  for (const [pi, pj] of [...lcsPairs(base, other), [base.length, other.length]]) {
    if (pi > i || pj > j) out.push({ a0: i, a1: pi, b0: j, b1: pj });
    i = pi + 1; j = pj + 1;
  }
  return out;
}
// 3-way マージ: parts = [{ type: 'ok', lines }, { type: 'conflict', ours, theirs, base }]。 隣り合う変更 (接する・重なる) で、内容が違うものは競合
function diff3Merge(baseText, oursText, theirsText) {
  const base = baseText.split('\n'), ours = oursText.split('\n'), theirs = theirsText.split('\n');
  const hO = diffHunks(base, ours), hT = diffHunks(base, theirs), parts = [];
  const push = (lines) => { if (lines.length) { const last = parts[parts.length - 1]; if (last && last.type === 'ok') last.lines.push(...lines); else parts.push({ type: 'ok', lines: [...lines] }); } };
  const apply = (hunks, other, start, end) => { const out = []; let cur = start; hunks.forEach((h) => { out.push(...base.slice(cur, h.a0), ...other.slice(h.b0, h.b1)); cur = h.a1; }); out.push(...base.slice(cur, end)); return out; };
  let pos = 0, i = 0, j = 0;
  while (i < hO.length || j < hT.length) {
    const start = Math.min(i < hO.length ? hO[i].a0 : Infinity, j < hT.length ? hT[j].a0 : Infinity);
    let end = start; const gO = [], gT = [];
    for (let moved = true; moved;) {
      moved = false;
      while (i < hO.length && hO[i].a0 <= end) { gO.push(hO[i]); end = Math.max(end, hO[i].a1); i++; moved = true; }
      while (j < hT.length && hT[j].a0 <= end) { gT.push(hT[j]); end = Math.max(end, hT[j].a1); j++; moved = true; }
    }
    push(base.slice(pos, start));
    const o = apply(gO, ours, start, end), t = apply(gT, theirs, start, end);
    if (!gT.length) push(o); else if (!gO.length) push(t); else if (o.join('\n') === t.join('\n')) push(o);
    else parts.push({ type: 'conflict', ours: o, theirs: t, base: base.slice(start, end) });
    pos = end;
  }
  push(base.slice(pos));
  return { parts, conflicts: parts.filter((p) => p.type === 'conflict').length };
}
// 競合の目印つきの文章 (labels: { ours, theirs })
function mergeMarked(parts, labels = {}) {
  const out = [];
  parts.forEach((p) => {
    if (p.type === 'ok') out.push(...p.lines);
    else out.push(`<<<<<<< 自分 (${labels.ours || 'ours'})`, ...p.ours, '||||||| 共通の祖先', ...p.base, '=======', ...p.theirs, `>>>>>>> 相手 (${labels.theirs || 'theirs'})`);
  });
  return out.join('\n');
}
// 文章の中の競合の目印の場所: [{ from, to (行番号。to は閉じの行), ours, base, theirs }]
function findConflicts(text) {
  const L = text.split('\n'), out = [];
  for (let i = 0; i < L.length; i++) {
    if (!/^<<<<<<< /.test(L[i])) continue;
    const c = { from: i, ours: [], base: [], theirs: [], to: -1 };
    let mode = 'ours', k = i + 1;
    for (; k < L.length; k++) {
      if (/^\|\|\|\|\|\|\| /.test(L[k]) && mode === 'ours') mode = 'base';
      else if (L[k] === '=======' && mode !== 'theirs') mode = 'theirs';
      else if (/^>>>>>>> /.test(L[k]) && mode === 'theirs') { c.to = k; break; } else c[mode].push(L[k]);
    }
    if (c.to < 0) break;
    out.push(c); i = c.to;
  }
  return out;
}
// n 番目の競合を、how ('ours' | 'theirs' | 'both' | 'both-rev' | 'base') で解決した文章
function resolveConflict(text, n, how) {
  const L = text.split('\n'), c = findConflicts(text)[n];
  if (!c) throw new Error('その競合はありません');
  const pick = { ours: c.ours, theirs: c.theirs, both: [...c.ours, ...c.theirs], 'both-rev': [...c.theirs, ...c.ours], base: c.base }[how];
  if (!pick) throw new Error('解決の方法が違います');
  return [...L.slice(0, c.from), ...pick, ...L.slice(c.to + 1)].join('\n');
}
// マージの準備: 'same' (すでに取り込み済み) / 'ff' (早送り: そのまま相手の版へ) / 'merge' (3-way)。 merge は、競合の目印つきの text も返す
function repoMergePlan(repo, theirsName) {
  const ours = repo.branches[repo.current], theirs = repo.branches[theirsName];
  if (!theirs) throw new Error(`ブランチ「${theirsName}」はありません`);
  if (theirsName === repo.current) throw new Error('自分自身にはマージできません');
  if (repoAncestors(repo, ours).has(theirs)) return { kind: 'same' };
  if (repoAncestors(repo, theirs).has(ours)) return { kind: 'ff', theirs, text: repo.commits[theirs].text };
  const baseId = repoMergeBase(repo, ours, theirs);
  const baseText = baseId ? repo.commits[baseId].text : '';
  const r = diff3Merge(baseText, repo.commits[ours].text, repo.commits[theirs].text);
  return { kind: 'merge', theirs, base: baseId, conflicts: r.conflicts, text: mergeMarked(r.parts, { ours: repo.current, theirs: theirsName }) };
}

/* ---------- 4-3: 版の比較 (どの項目が変わったか) ---------- */
// features の項目の一覧: [{ group, ref, kind, sig }]。 id があれば id、なければ「種類#n 番目」で対応づける
function featureItems(spec) {
  const out = [];
  const take = (group, list) => {
    if (!Array.isArray(list)) return;
    const seen = {};
    list.forEach((it) => {
      if (!it || typeof it !== 'object') return;
      const kind = Object.keys(it)[0], body = it[kind];
      seen[kind] = (seen[kind] || 0) + 1;
      const id = body && typeof body === 'object' && body.id !== undefined ? String(body.id) : null;
      out.push({ group, ref: id ? id : `${kind}#${seen[kind]}`, kind, sig: JSON.stringify(it) });
    });
  };
  if (spec && typeof spec === 'object') {
    take('本体', spec.features);
    if (spec.components && typeof spec.components === 'object') Object.keys(spec.components).forEach((k) => take(k, spec.components[k] && spec.components[k].features));
  }
  return out;
}
// 2 つの案件 (YAML を読んだもの) の違い: { project: [{ key, from, to }], features: [{ group, ref, kind, change: 'added' | 'removed' | 'changed' }] }
function specChanges(a, b) {
  const pa = (a && a.project) || {}, pb = (b && b.project) || {}, project = [];
  [...new Set([...Object.keys(pa), ...Object.keys(pb)])].forEach((k) => { if (JSON.stringify(pa[k]) !== JSON.stringify(pb[k])) project.push({ key: k, from: pa[k], to: pb[k] }); });
  const fa = new Map(featureItems(a).map((x) => [x.group + '\u0000' + x.ref, x])), fb = new Map(featureItems(b).map((x) => [x.group + '\u0000' + x.ref, x]));
  const features = [];
  fa.forEach((x, k) => { const y = fb.get(k); if (!y) features.push({ group: x.group, ref: x.ref, kind: x.kind, change: 'removed' }); else if (x.sig !== y.sig) features.push({ group: x.group, ref: x.ref, kind: x.kind, change: 'changed' }); });
  fb.forEach((y, k) => { if (!fa.has(k)) features.push({ group: y.group, ref: y.ref, kind: y.kind, change: 'added' }); });
  return { project, features };
}
// 行の違いの数: { added, removed }
function lineDiffStat(aText, bText) {
  const a = aText.split('\n'), b = bText.split('\n'), h = diffHunks(a, b);
  return { added: h.reduce((t, x) => t + (x.b1 - x.b0), 0), removed: h.reduce((t, x) => t + (x.a1 - x.a0), 0) };
}

/* ---------- 4-4: 改訂内容への連携と、平文の書き出し ---------- */
// ブランチの履歴から、印 (mark = 前回の改訂のときの先頭の版) より新しい版の変更理由 (古い順)。 最初の版は含めない
function repoReasonsSince(repo, name, mark) {
  const log = repoLog(repo, name), out = [];
  for (const c of log) { if (c.id === mark) break; if (c.parents.length) out.push(c.reason); }
  return out.reverse();
}
const safeFile = (n) => String(n).replace(/[\\/:*?"<>|\s]+/g, '_');
// 書き出すファイル (平文): branches/<名前>.yaml (各ブランチの先頭)・commits/<id>.yaml (全部の版)・repo.json (版のつながりと理由。 YAML 本文なし)・CHANGES.md (履歴)
function repoExportFiles(repo) {
  const files = [];
  Object.keys(repo.branches).forEach((n) => files.push({ name: `branches/${safeFile(n)}.yaml`, data: repo.commits[repo.branches[n]].text }));
  repo.order.forEach((id) => files.push({ name: `commits/${id}.yaml`, data: repo.commits[id].text }));
  files.push({ name: 'repo.json', data: JSON.stringify({ v: repo.v, current: repo.current, branches: repo.branches, commits: repo.order.map((id) => { const c = repo.commits[id]; return { id, parents: c.parents, reason: c.reason, author: c.author, at: c.at, verify: c.verify || undefined }; }) }, null, 2) });
  const md = ['# 変更の履歴', '', `ブランチ: ${Object.keys(repo.branches).map((n) => `${n} (${repo.branches[n]})`).join(' / ')}`, ''];
  Object.keys(repo.branches).forEach((n) => {
    md.push(`## ${n}`, '');
    repoLog(repo, n).forEach((c) => md.push(`- \`${c.id}\` ${String(c.at).replace('T', ' ').slice(0, 16)} ${c.author ? `[${c.author}] ` : ''}${c.reason}${c.parents.length > 1 ? ' (マージ)' : ''}${c.verify ? ` — 形の検証: ${c.verify.shape}${c.verify.errors !== undefined ? ` / 検図 エラー ${c.verify.errors} 警告 ${c.verify.warns}` : ''}` : ''}`));
    md.push('');
  });
  files.push({ name: 'CHANGES.md', data: md.join('\n') });
  return files;
}
