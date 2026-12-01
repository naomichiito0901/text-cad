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
function repoCommit(repo, text, reason, author, at, extraParents = []) {
  const why = String(reason || '').trim();
  if (!why) throw new Error('変更理由を入れてください');
  if (!extraParents.length && !repoDirty(repo, text)) throw new Error('変更がありません (先頭の版と同じ内容です)');
  const parents = [repo.branches[repo.current], ...extraParents];
  const id = repoCommitId(parents, text, why, at, repo.order.length);
  repo.commits[id] = { id, parents, text, reason: why, author: author || '', at };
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
