// 項目名の表 (src/names.js の NAME_TABLES) から、README の「項目名の一覧」の Markdown を作る。
// 使い方: node tools/gen-names-md.js        (標準出力へ)   /   node tools/gen-names-md.js --write  (README.md の目印の間を書き換える)
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const code = fs.readFileSync(path.join(root, 'src/names.js'), 'utf8');
const md = new Function('isObj', 'fail', 'jsyaml', `${code}; return namesMarkdown();`)(() => false, (m) => { throw new Error(m); }, null);
const B = '<!-- names:begin -->', E = '<!-- names:end -->';
if (process.argv.includes('--write')) {
  const p = path.join(root, 'README.md'); let s = fs.readFileSync(p, 'utf8');
  const i = s.indexOf(B), j = s.indexOf(E);
  if (i < 0 || j < 0) throw new Error('README.md に目印がありません');
  s = s.slice(0, i + B.length) + '\n\n' + md + '\n' + s.slice(j);
  fs.writeFileSync(p, s);
} else process.stdout.write(md + '\n');
