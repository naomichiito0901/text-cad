/* =====================================================================
 * サンプル入力とUI
 * ===================================================================== */
const SAMPLES = {
  mechanical: `# 機械部品: 穴あきベースプレートと円柱ボス (単位 mm)
mode: 3d            # 工程2の表示: 2d (上面図) / 3d
domain: mechanical  # 分野: mechanical (機械部品) / architecture (建築) / electrical (電気回路)
project:            # 工程1: 案件情報
  title: ベースプレート      # 図名
  drawing_no: BP-001         # 図番
  material: SS400            # 材質
  designer: 設計者A          # 設計者
  drafter: 作図者A           # 作図者
  date: 2026-11-25           # 作成日
  due: 2026-12-10            # 納期
  paper: A3         # 用紙: A3 / A4
  scale: auto       # 尺度: auto または 1:2 など
  standard: JIS B 0001       # 図面規格
  general_tolerance: JIS B 0405 中級   # 普通公差
  finish: Ra 6.3    # 指示のない面の表面粗さ
  step_format: AP242  # 3D の STEP の形式: AP242 (標準) / AP214
  dxf_format: R2010   # DXF の形式: R2010 (標準。UTF-8) / R12 (旧 CAD 互換。日本語環境向け。Shift_JIS)
  rev: A                     # 版
  notes:                     # 注記 (一覧)
    - 指示なきC面取りは C0.5
    - バリ取りのこと
parts:              # 工程2: 形状 (上から順に作る)
  - box: {name: base, size: [100, 50, 10], finish: Ra 1.6}              # 直方体: 名前 / 大きさ [幅, 奥行, 高さ] / 仕上げ (表面粗さ)
  - hole: {target: base, diameter: 8, at: [20, 25], fit: H7}            # 穴: 対象の直方体 / 直径 / 位置 [x, y] / はめあい
  - hole: {target: base, diameter: 8, at: [50, 25], fit: H7}            # 穴 (2 つ目)
  - cylinder: {name: boss, diameter: 20, height: 15, at: [80, 25, 10]}  # 円柱: 名前 / 直径 / 高さ / 位置 [x, y, z]
`,
  architecture: `# 建築: 6m x 4m の2室 (単位 mm)
mode: 2d            # 工程2の表示: 2d (平面図) / 3d
domain: architecture   # 分野: 建築
project:            # 工程1: 案件情報
  title: 小住宅 平面計画     # 図名
  drawing_no: AR-001         # 図番
  material: 木造     # 構造
  designer: 設計者A          # 設計者
  drafter: 作図者A           # 作図者
  date: 2026-11-25           # 作成日
  due: 2026-12-10            # 納期
  paper: A3          # 用紙: A4 / A3 / A2 / A1
  scale: auto        # 尺度: auto または 1:100 など
  standard: JIS A 0150       # 図面規格
  rev: A                     # 版
  notes:                     # 注記 (一覧)
    - 寸法は壁芯 (mm)
    - 壁厚 200、天井高 2400
thickness: 200      # 壁厚 (既定 200)
height: 2400        # 壁高さ (既定 2400)
floor: true         # 3D / IFC で床を出力
walls:              # 壁1〜4: 外壁 (南→東→北→西), 壁5: 間仕切り
  - [[0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]]    # 折れ線で書く外壁 (点を順に結ぶ。最後に始点へ戻して閉じる)
  - {from: [3000, 0], to: [3000, 4000]}                     # 壁 1 本: 始点 / 終点
doors:              # 戸: wall=壁番号, position=壁の始点からの距離
  - {wall: 1, position: 1000, width: 900}                   # 壁 1 の 1000 の位置に幅 900 の戸
  - {wall: 5, position: 1500, width: 800, swing: right}     # 開き方: right (右開き)
windows:            # 窓: 項目は戸と同じ
  - {wall: 3, position: 300, width: 2400}                   # 壁 3 に幅 2400 の窓
  - {wall: 3, position: 3300, width: 1800}
  - {wall: 2, position: 1200, width: 1600}
rooms:              # 室名と位置 (面積・採光の確認に使います)
  - {name: リビング, at: [1500, 2000]}                      # 室名 / 室の中の 1 点
  - {name: 洋室, at: [4500, 2000]}
`,
  electrical: `# 電気回路: 電池 + 抵抗 + LED
mode: 2d            # 電気回路は 2d のみ
domain: electrical  # 分野: 電気回路
parts:              # 部品の一覧。at を省略すると左から順に並ぶ
  - {id: V1, type: battery, value: 5V}      # 記号 V1 / 種類: 電池 / 値
  - {id: R1, type: resistor, value: 330}    # 記号 R1 / 種類: 抵抗 / 値 (Ω)
  - {id: D1, type: led, value: Red}         # 記号 D1 / 種類: LED / 色
wires:              # 配線: 部品ID.ピン名 (battery: + -, led: A K, 他: 1 2)
  - [V1.+, R1.1]    # 電池の + → 抵抗の 1
  - [R1.2, D1.A]    # 抵抗の 2 → LED のアノード
  - [D1.K, V1.-]    # LED のカソード → 電池の -
`,
};
const SAMPLE_ASM = `# 機械部品(組立): ベースプレートに位置決めピン2本を挿入 (単位 mm)
mode: 3d            # 工程2の表示
domain: mechanical  # 分野: 機械部品
project:            # 工程1: 案件情報
  title: ピン付きプレート組立   # 図名
  drawing_no: AS-001            # 図番
  designer: 設計者A             # 設計者
  drafter: 作図者A              # 作図者
  date: 2026-11-25              # 作成日
  due: 2026-12-10               # 納期
  paper: A3                     # 用紙
  standard: JIS B 0001          # 図面規格
  general_tolerance: JIS B 0405 中級   # 普通公差
  finish: Ra 6.3                # 指示のない面の表面粗さ
  rev: A                        # 版
  notes:                        # 注記 (一覧)
    - ピンは軽く圧入すること
components:         # 部品定義 (品番は上から 1, 2, ...)
  plate:            # 部品のキー (assembly の part から参照する名前)
    title: ベースプレート        # 品名
    material: SS400              # 材質
    parts:                       # この部品の形状
      - box: {name: body, size: [100, 50, 10], finish: Ra 1.6}          # 直方体
      - hole: {target: body, diameter: 8, at: [20, 25], fit: H7}        # 穴 (ピンが入る)
      - hole: {target: body, diameter: 8, at: [80, 25], fit: H7}
  pin:
    title: 位置決めピン          # 品名
    material: S45C               # 材質
    parts:
      - cylinder: {name: shaft, diameter: 7.99, height: 20, tol: g6}    # 円柱: 直径 / 高さ / 軸の公差 (g6)
assembly:           # 配置: id / part / at: [x, y, z] / rotate: 0|90|180|270 (Z軸まわり)
  - {id: A1, part: plate}                  # 記号 A1: ベースプレートを原点に置く
  - {id: A2, part: pin, at: [20, 25, -5]}  # 記号 A2: ピンを 1 本目の穴の位置に置く
  - {id: A3, part: pin, at: [80, 25, -5]}  # 記号 A3: ピンを 2 本目の穴の位置に置く
sections:           # 断面図: ピンと穴の組み合わせ (部品ごとにハッチの向きが変わります)
  - {plane: y, at: 25}    # 断面の面: y = 25 で切る
`;
const SAMPLE_FEAT = `# 機械部品(形状): 角R・座ぐり・皿穴・止まり穴・面取り (単位 mm)
mode: 3d            # 工程2の表示
domain: mechanical  # 分野: 機械部品
project:            # 工程1: 案件情報
  title: 取付ブラケット     # 図名
  drawing_no: BK-001        # 図番
  material: A5052           # 材質
  designer: 設計者A         # 設計者
  drafter: 作図者A          # 作図者
  date: 2026-11-25          # 作成日
  due: 2026-12-10           # 納期
  paper: A3                 # 用紙
  standard: JIS B 0001      # 図面規格
  general_tolerance: JIS B 0405 中級   # 普通公差
  finish: Ra 6.3            # 指示のない面の表面粗さ
  rev: A                    # 版
  notes:                    # 注記 (一覧)
    - 指示なきC面取りは C0.5
    - 角R は 4 箇所とも同寸
parts:              # 工程2: 形状
  - box: {name: plate, size: [120, 60, 12], corner_radius: 6, finish: Ra 1.6}     # 直方体: 角R (フィレット) 6
  - hole: {target: plate, diameter: 6.6, at: [14, 14], cbore_d: 11, cbore_depth: 6.5}     # 座ぐり: 座ぐり径 11 / 座ぐり深さ 6.5
  - hole: {target: plate, diameter: 6.6, at: [106, 14], cbore_d: 11, cbore_depth: 6.5}    # 座ぐり (2 つ目)
  - hole: {target: plate, diameter: 5.5, at: [14, 46], csk_d: 10.4, csk_angle: 90}        # 皿穴: 皿径 10.4 / 皿角度 90
  - hole: {target: plate, diameter: 5.5, at: [106, 46], csk_d: 10.4, csk_angle: 90}       # 皿穴 (2 つ目)
  - hole: {target: plate, diameter: 8, at: [45, 30], depth: 8, fit: H7}                   # 止まり穴: 深さ 8 / はめあい H7
  - cylinder: {name: boss, diameter: 20, height: 22, at: [80, 30, 12], chamfer: 2}        # 円柱: 端面の面取り C2
  - cylinder: {name: knob, diameter: 10, height: 14, at: [60, 30, 12], fillet: 2.5}       # 円柱: 端面のフィレット R2.5
sections:           # 断面図: y=14 (座ぐり穴を通る) と y=30 (止まり穴・ボスを通る)
  - {plane: y, at: 14}    # 断面の面: y = 14
  - {plane: y, at: 30}    # 断面の面: y = 30
`;
const SAMPLE_HOLES = `# 機械部品(穴): ねじ穴・斜め穴・長穴 (単位 mm)
mode: 3d            # 工程2の表示
domain: mechanical  # 分野: 機械部品
project:            # 工程1: 案件情報
  title: 取付プレート       # 図名
  drawing_no: HP-001        # 図番
  material: SS400           # 材質
  designer: 設計者A         # 設計者
  drafter: 作図者A          # 作図者
  date: 2026-11-25          # 作成日
  due: 2026-12-10           # 納期
  paper: A3                 # 用紙
  standard: JIS B 0001      # 図面規格
  general_tolerance: JIS B 0405 中級   # 普通公差
  finish: Ra 6.3            # 指示のない面の表面粗さ
  rev: A                    # 版
  notes:                    # 注記 (一覧)
    - ねじは並目ねじ。下穴は表の値
parts:              # 工程2: 形状
  - box: {name: plate, size: [100, 60, 14], finish: Ra 1.6}                          # 直方体
  - hole: {target: plate, thread: M6, at: [15, 15]}                                   # ねじ穴 (貫通・下穴は自動)
  - hole: {target: plate, thread: M8, thread_depth: 8, depth: 13, at: [15, 45]}      # ねじ穴 (止まり): ねじ深さ 8 / 穴の深さ 13
  - hole: {target: plate, diameter: 6, at: [50, 15], tilt: 30, tilt_dir: '+x', fit: H8}   # 斜め穴: 傾き 30 度 / 傾く向き +x
  - hole: {target: plate, diameter: 5, at: [50, 45], tilt: 20, tilt_dir: '+y'}            # 斜め穴 (2 つ目)
  - slot: {target: plate, width: 8, length: 28, at: [78, 30], dir: y}                 # 長穴: 幅 8 / 長さ 28 / 長手の向き y
sections:           # y=15 (ねじ穴と斜め穴を通る) / x=78 (長穴を長手方向に切る)
  - {plane: y, at: 15}    # 断面の面: y = 15
  - {plane: x, at: 78}    # 断面の面: x = 78
`;
const SAMPLE_SK = `# 機械部品(スケッチ): スケッチを押し出して板を作り、穴・面取り・長穴を足す (単位 mm)
mode: 3d            # 工程2の表示
domain: mechanical  # 分野: 機械部品
project:            # 工程1: 案件情報
  title: スケッチ形式の板   # 図名
  drawing_no: SK-001        # 図番
  material: SS400           # 材質
  designer: 設計者A         # 設計者
  drafter: 作図者A          # 作図者
  date: 2026-11-25          # 作成日
  due: 2026-12-10           # 納期
  paper: A3                 # 用紙
  standard: JIS B 0001      # 図面規格
  rev: A                    # 版
features:           # parts: の代わりに書く作り方の一覧 (上から順に作る)
  - sketch: {id: base, plane: XY, at: 0, origin: [0, 0], rect: [80, 50], corner_radius: 5}   # スケッチ: 識別名 / 平面 XY / 位置 0 / 原点 / 長方形 [幅, 奥行] / 角R 5
  - extrude: {id: body, sketch: base, depth: 12}                    # 押し出し: スケッチ base を +z へ 12
  - hole: {on: body.top, at: [15, 15], diameter: 6.6, cbore_d: 11, cbore_depth: 6.5}   # 穴: 面 (body の上面) / 位置 / 直径 / 座ぐり径 / 座ぐり深さ
  - chamfer: {edges: {of: top}, distance: 0.5}                      # 面取り: 辺 (上面の辺) / 距離 0.5
  - cut: {sketch: {plane: XY, at: top, origin: [40, 25], slot: {width: 8, length: 28}}, direction: down, through: true}   # 切り取り: 上面に長穴 (幅 8 / 長さ 28) を貫通で
`;
const HELP = {
  mechanical: `project:  title / drawing_no / material / designer / drafter / date / due
          paper(A3|A4) / scale(auto|1:2) / standard / general_tolerance
          finish / rev / notes(- 注記)
          step_format(AP242|AP214。3D の STEP の形式。省略は AP242) / dxf_format(R2010|R12。DXF の形式。省略は R2010。R12 は旧 CAD 互換で、日本語は Shift_JIS)
box:      {name, size: [幅, 奥行, 高さ], at: [x, y, z], tol, finish,
           corner_radius: 角R, chamfer: 上面外周のC, chamfer_bottom: 下面のC}
cylinder: {name, diameter, height, at: [x, y, z], tol, finish,
           chamfer: 上端のC, chamfer_bottom: 下端のC,
           fillet: 上端のR, fillet_bottom: 下端のR}  (at は底面中心。同じ端に C と R は併用不可)
hole:     {target: box名, diameter, at: [x, y], fit: H7, tol}   (上面から。box 左下基準)
          depth: 止まり穴の深さ / cbore_d + cbore_depth: 座ぐり
          csk_d + csk_angle(既定90): 皿穴  (省略時は貫通穴)
          thread: M6 (+ thread_depth): ねじ穴 (diameter 省略で下穴径)
          tilt: 角度(60以下) + tilt_dir: +x|-x|+y|-y : 斜め穴(貫通のみ)
slot:     {target: box名, width: 幅, length: 全長, at: [中心x, 中心y], dir: x|y}  (貫通の長穴)
sections: auto または [{plane: y, at: 30}]  (A-A断面図。y=at で切り手前から / x=at で切り右から)
dimensions: none で寸法記入を止められます (検図でエラーになります)
組立: parts: の代わりに components:(部品定義: title/material/parts)と
      assembly:(配置: id/part/at/rotate)を書くと、組立図・部品図・部品表を作ります。`,
  architecture: `project:  title / drawing_no / material(構造) / designer / drafter / date / due
          paper(A4|A3|A2|A1) / scale(auto|1:100) / standard / rev / notes
walls:    [[x,y],[x,y],...] (連続した壁) / {from, to, thickness}
doors:    {wall, position, width, height, hinge: start|end, swing: left|right}
windows:  {wall, position, width, sill, height}
rooms:    {name, at: [x, y]}    (面積・採光・出入口を確認)
thickness / height / floor / text_height / dimensions: none
elevations: [S, N, E, W] (立面図を作る向き。false で作らない。既定: すべて)`,
  electrical: `type: resistor / capacitor / battery / led / switch / lamp
parts:  {id, type, value, at: [x, y]}   (at 省略可)
wires:  [A, B] または {from, to, route: top|bottom|direct}
ピン名: battery は + -、led は A K、その他は 1 2。例: R1.1`,
};
const STEPS = [
  { n: 1, name: '要件確認' }, { n: 2, name: 'モデリング' }, { n: 3, name: '干渉チェック' },
  { n: 4, name: '図面化' }, { n: 5, name: '検図' }, { n: 6, name: '納品・改訂' },
];

const $ = (id) => document.getElementById(id);
const ed = $('editor'), errBox = $('error'), statusEl = $('status'), helpEl = $('help');
const panel = $('panel'), resultbar = $('resultbar'), stepsEl = $('steps');
const texts = Object.assign({}, SAMPLES);
const store = { history: [], approval: null, pendingNote: '', repos: {} }; // repos: 分野 (slot) ごとのブランチの記録 (src/branch.js)
let featuresOpen = false, lastCopied = ''; // features の展開結果の表示 (開閉・コピーした内容。 後者はテスト用)
let slot = 'mechanical', cur = null, wf = null, dwgIdx = 0, step = 1, lastView = '', fitNext = true, timer = 0, flash = '';
let curDomain = 'mechanical', curMode = '3d';

/* ---------- 保存 (ブラウザ内 localStorage / 案件ファイル) ---------- */
const KEY = 'cadtext.project.v2';
const snapshot = () => ({ format: 'cadtext-project', version: 2, slot, texts, history: store.history, approval: store.approval, pendingNote: store.pendingNote, repos: store.repos });
function persist() { try { localStorage.setItem(KEY, JSON.stringify(snapshot())); } catch (e) { /* 保存できない環境では無視 */ } }
function restore(d) {
  if (!d || d.format !== 'cadtext-project') return false;
  Object.keys(SAMPLES).forEach((k) => { if (typeof d.texts?.[k] === 'string') texts[k] = d.texts[k]; });
  store.history = Array.isArray(d.history) ? d.history : [];
  store.approval = d.approval || null;
  store.pendingNote = d.pendingNote || '';
  store.repos = {};
  Object.keys(SAMPLES).forEach((k) => { const r = d.repos && repoValid(d.repos[k]); if (r) store.repos[k] = r; });
  if (SAMPLES[d.slot]) slot = d.slot;
  return true;
}
try { const raw = localStorage.getItem(KEY); if (raw) restore(JSON.parse(raw)); } catch (e) { /* 無視 */ }

/* ---------- ワークフロー計算 (分野ごとのアダプタ) ---------- */
const WF_DOMAINS = new Set(['mechanical', 'architecture']);
const LICENSES = ($('licenses-text') ? $('licenses-text').textContent : '').trim();
/* 項目名の一覧 (J-3): 表 (NAME_TABLES) から作る。 分野で絞り込み・検索ができる */
const JA_SAMPLE_BUTTONS = [['mechanical', '機械部品 (標準)'], ['holes', '穴'], ['shape', '形状'], ['sketch', 'スケッチ'], ['assembly', '組立'], ['architecture', '建築'], ['electrical', '電気回路']];
function renderNames() {
  const dom = $('names-domain').value, q = $('names-q').value.trim().toLowerCase();
  let html = '';
  NAME_SECTIONS.forEach((sec) => {
    if (dom !== 'all' && !sec.domains.includes(dom) && sec.tables[0] !== 'common') return;
    let inner = '';
    sec.tables.forEach((t) => {
      const rows = NAME_TABLES[t].filter((r) => !q || r.join(' ').toLowerCase().includes(q));
      if (!rows.length) return;
      inner += `<h4>${E(NAME_TITLES[t])}</h4><table><thead><tr><th>英語</th><th>日本語</th><th>意味</th><th>例</th></tr></thead><tbody>${rows.map((r) => `<tr><td><code>${E(r[0])}</code></td><td>${E(r[1])}</td><td>${E(r[2])}</td><td>${r[3] ? `<code>${E(r[3])}</code>` : ''}</td></tr>`).join('')}</tbody></table>`;
    });
    if (inner) html += `<h3>${E(sec.label)}</h3>${inner}`;
  });
  const ch = (dom === 'all' || dom === 'mechanical') ? cmdHelpHtml(q) : '';
  $('names-body').innerHTML = (ch + html) || '<p class="muted">該当する項目名がありません。</p>';
}
/* 命令の書き方 (N-5): 命令用の列 (CMD_COLS など) から自動で作る */
function cmdHelpHtml(q) {
  const h = cmdHelp(), has = (t) => !q || t.toLowerCase().includes(q);
  let out = '';
  const verbs = h.verbs.filter((v) => has(`${v.n} ${v.text}`)), words = h.words.filter((w) => has(`${w.n} ${w.text}`));
  if (verbs.length || words.length) out += `<h4>動作と言葉</h4><table><thead><tr><th>言葉</th><th>意味</th></tr></thead><tbody>${verbs.concat(words).map((v) => `<tr><td>${E(v.n)}</td><td>${E(v.text)}</td></tr>`).join('')}</tbody></table>`;
  h.kinds.forEach((k) => {
    const rows = k.rows.filter((r) => has(`${k.ja} ${r.names.join(' ')} ${r.key} ${r.type} ${r.rule} ${r.example}`));
    if (rows.length) out += `<h4>${E(k.ja)}の項目 (命令での呼び名)</h4><table><thead><tr><th>項目名</th><th>値</th><th>必須・既定</th><th>書き方の例</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${E(r.names.join(' / '))}</td><td>${E(r.type)}</td><td>${E(r.rule)}</td><td><code>${E(r.example)}</code></td></tr>`).join('')}</tbody></table>`;
  });
  return out ? `<section id="cmd-help-sec"><h3>命令の書き方 (日本語の 1 文)</h3><p class="muted">「動作 対象 指定」の形です (動作は省略できます)。 全角の数字・＝も使えます。 大きさは 100×50×10 のように × か x か * で区切り、単位は mm です。 このページは、項目の表から自動で作っています。</p>${out}</section>` : '';
}
$('names-open').addEventListener('click', () => {
  $('names-domain').value = curDomain; $('names-q').value = '';
  $('names-samples').innerHTML = JA_SAMPLE_BUTTONS.map(([k, l]) => `<button type="button" data-ja="${k}">${E(l)}</button>`).join(' ');
  renderNames(); $('names').showModal();
});
$('cmd-help').addEventListener('click', () => { $('names-domain').value = 'mechanical'; $('names-q').value = ''; $('names-samples').innerHTML = JA_SAMPLE_BUTTONS.map(([k, l]) => `<button type="button" data-ja="${k}">${E(l)}</button>`).join(' '); renderNames(); $('names').showModal(); const sec = $('cmd-help-sec'); if (sec) sec.scrollIntoView(); });
$('names-domain').addEventListener('change', renderNames);
$('names-q').addEventListener('input', renderNames);
$('names-samples').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ja]'); if (!b) return;
  const k = b.dataset.ja, d = k === 'architecture' || k === 'electrical' ? k : 'mechanical';
  texts[slot] = ed.value; slot = d; ed.value = SAMPLES_JA[k]; dwgIdx = 0; fitNext = true; flash = ''; $('names').close(); run();
});
$('about-open').addEventListener('click', () => { $('about-text').textContent = LICENSES; $('about-offline').hidden = Kernel.mode !== 'web'; $('about').showModal(); });
// 体積の表示 (mm³): 10 未満は小数 1 桁、それ以上は整数
const fmtVol = (v) => (v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString('ja-JP'));
const baseOf = (project) => `${(project.drawing_no || 'drawing').replace(/[^\w.-]+/g, '_')}_Rev${project.rev || 'X'}`;
function revRowsOf(project) {
  const rows = store.history.map((h) => ({ rev: h.rev, date: h.date, note: h.note }));
  if (!store.history.some((h) => h.rev === project.rev)) rows.push({ rev: project.rev || '-', date: todayStr(), note: store.pendingNote || '初版' });
  return rows;
}
const mkExports = (base, project, rules, drawing, extra, bom, scale3d) => [
  ...extra,
  { id: 'report', label: '検図レポート', name: `${base}_inspection-report.md`, mime: 'text/markdown', data: () => checkReport({ project, rules, drawing, bom, noProj: scale3d }, store.approval, store.history) },
  { id: 'yaml', label: '案件 YAML', name: `${base}_project.yaml`, mime: 'text/yaml', data: () => ed.value },
];
// STEP の部品名: 「ASCII の識別名 + 日本語名」(例: A1_plate ベースプレート (A1))。 FreeCAD などは \X2\ の日本語を戻さないため、識別名だけは ASCII で読めるようにする。
// 識別名は「配置の id_部品の定義 id」(ASCII でない部分は捨てる。 何も残らなければ part)。 表示名がすべて ASCII なら、そのまま使う
function stepPartName(defKey, inst, title, label) {
  if (!label) return undefined;
  if (/^[\x20-\x7e]*$/.test(label)) return label;
  const a = (v) => String(v === null || v === undefined ? '' : v).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const id = [a(inst), a(defKey)].filter(Boolean).join('_') || 'part';
  return `${id} ${label}`;
}
function buildMechWF(spec, scene) {
  let mech = parseMech(spec), legacy = null;
  // parts: の入力も、features に展開した形を計算エンジンが作る (図面の寸法は、今の parts: の記述をそのまま使う)
  if (!mech.features) { legacy = mech; mech = featuresFromLegacy(legacy); }
  const project = parseProject(spec), solids = solidsOf(mech);
  const feat = true, featWait = feat && mech.featState !== 'done'; // features の部品は、計算エンジンが形を求めるまで、図面・干渉を「計算中」にする
  // features の寸法の自動記入: 今の parts: と同じ形の記述に直せるときは、その記述 (箱・円柱・穴・長穴) を図面に使う。 直せないときは、全体の寸法だけ
  const ann = feat && mech.ann && mech.ann.complete ? mech.ann : null;
  const drawS = ann ? solidsOf(ann.mech) : solids;
  const extraOf = (i) => (feat && mech.ann ? mech.ann.extraDims[i] || [] : []);
  const asm = mech.assembly || null;
  // 部品の表示名 (検図の警告や STEP の部品名に使う): 組立は部品の title と配置の id、単品は案件の title
  solids.forEach((o) => {
    const ins = asm && asm.insts.find((i) => i.id === o.inst), def = ins && asm.defs.find((d) => d.key === ins.part);
    o.partLabel = def ? `${def.title} (${o.inst})` : project.title || undefined;
    o.stepName = stepPartName(def ? def.key : null, o.inst, def ? def.title : project.title, o.partLabel);
  });
  // 干渉は計算エンジンで調べる (非同期)。 求まるまでは state: 'pending' で、求まったら再描画する
  const ikey = interferenceKey(solids);
  const interference = featWait ? { state: 'pending', hits: [], parts: null, floating: [] } : interferenceFor(solids, () => { if (wf && wf.ikey === ikey) run(); });
  const revRows = revRowsOf(project);
  const secs = parseSections(spec, drawS);
  const onViews = () => { if (wf && wf.ikey === ikey) run(); };
  const onSection = () => { if (wf && wf.ikey === ikey) run(); };
  let drawings, bom = null, mechs;
  if (asm) {
    bom = buildBOM(asm);
    const balloons = asm.defs.map((d) => ({ n: d.n, names: drawS.filter((o) => asm.insts.some((i) => i.part === d.key && i.id === o.inst)).map((o) => o.name) }));
    drawings = [{ key: 'asm', label: '組立図', suffix: '_asm', d: buildDrawing(drawS, project, revRows, { bom, balloons, cuts: secs, views: featWait ? { state: 'pending' } : viewsFor(solids, onViews) }) }];
    asm.defs.forEach((def) => {
      const pj = { ...project, title: def.title, material: def.material, drawing_no: def.drawing_no || `${project.drawing_no}-${def.n}` };
      drawings.push({ key: def.key, label: `部品図 ${def.n}: ${def.title}`, suffix: `_part${def.n}-${def.key}`, d: buildDrawing(ann ? solidsOf(ann.defMechs[asm.defs.indexOf(def)]) : solidsOf(def.mech), pj, revRows, { views: featWait ? { state: 'pending' } : viewsFor(solidsOf(def.mech.features ? def.mech : featuresFromLegacy(def.mech)), onViews), extraDims: extraOf(asm.defs.indexOf(def)) }) });
    });
    mechs = asm.defs.map((d) => d.mech);
  } else {
    drawings = [{ key: 'main', label: '図面', suffix: '', d: buildDrawing(drawS, project, revRows, { cuts: secs, views: featWait ? { state: 'pending' } : viewsFor(solids, onViews), extraDims: extraOf(0) }) }];
    mechs = [mech];
  }
  secs.forEach((sec) => drawings.push({ key: `sec${sec.label}`, label: `断面図 ${sec.label}-${sec.label}`, suffix: `_sec${sec.label}`, d: buildSectionDrawing(drawS, project, revRows, sec, !!asm, featWait ? { state: 'pending', groups: [] } : sectionFor(solids, sec, onSection)) }));
  const rules = runChecks({ project, mechs: feat ? (ann ? (asm ? ann.defMechs : [ann.mech]) : []) : mechs, solids: drawS, interference, drawings, asmInfo: asm, featUnmapped: feat && mech.ann ? mech.ann.unmapped : null });
  const meshes = scene.kind === '3d' ? scene.meshes : build3dMech(spec).meshes;
  const hot = new Set();
  interference.hits.forEach((h) => { hot.add(h.a); hot.add(h.b); });
  const base = baseOf(project), d0 = drawings[0].d;
  const kind = asm ? 'asm' : 'single';
  const holes = drawS.reduce((n, o) => n + (o.holes ? o.holes.length : 0), 0);
  return {
    domain: 'mechanical', ikey, drawSolids: drawS, interference, featuresText: (() => { try { return expandedText(legacy || mech); } catch (err) { return ''; } })(), spec, project, solids, drawings, drawing: d0, rules, meshes, hash: hashSpec(spec), asm, bom,
    reqKind: kind, projText: ' / 第三角法',
    info1ok: requiredKeys(kind).every((k) => project[k]) && (!asm || asm.defs.every((x) => x.material)),
    btn: { m3: ['dl-step', 'dl-stl'], m2: ['dl-dxf', 'dl-svg', 'dl-step'] },
    status2d: (b) => `上面図 / 範囲 ${fmt(b.x1 - b.x0)} × ${fmt(b.y1 - b.y0)}`,
    status3d: `立体 / 部品 ${solids.length} 個 / 範囲 ${fmt(d0.bbox.W)} × ${fmt(d0.bbox.D)} × ${fmt(d0.bbox.H)}`,
    step3: {
      label: '干渉', hot, okText: `全部品の組み合わせ(${solids.length} 部品)を確認しました`,
      note: '※ 干渉は形状の重なり(体積)で判定します。面が接しているだけの場合は干渉になりません。動作確認・CAE 解析は対象外です。',
      items: [
        ...(interference.state === 'pending' ? [{ sev: 'wait', text: '計算エンジンで確認中です (読み込み中は、完了までお待ちください)' }] : []),
        ...(interference.state === 'unavailable' ? [{ sev: 'error', text: `計算エンジンが使えないため、干渉を確認できません。 ${Kernel.guide()}` }] : []),
        ...interference.hits.map((h) => ({ sev: 'error', text: `${h.a} × ${h.b} (重なり ${fmtVol(h.volume)} mm³ / 厚み ${fmt(h.dz)} mm)` })),
        ...(interference.floating.length ? [{ sev: 'warn', text: `他の部品と接していない: ${interference.floating.join('、')}` }] : []),
      ],
    },
    summaryHTML: () => `${asm ? `<h3>部品表(組立)</h3><table class="grid"><thead><tr><th>品番</th><th>部品名</th><th>材質</th><th>図番</th><th>数量</th></tr></thead><tbody>${bom.map((r) => `<tr><td>${r.no}</td><td>${E(r.title)}</td><td>${r.material ? E(r.material) : '<span class="chip ng">未記入</span>'}</td><td>${E(r.drawing_no || `${project.drawing_no || '?'}-${r.no}`)}</td><td>${r.qty}</td></tr>`).join('')}</tbody></table>
      <p class="muted">配置: ${asm.insts.map((i) => `${E(i.id)}=${E(i.part)}${i.rotate ? ` (${i.rotate}°)` : ''}`).join(' / ')}</p>` : ''}
      <h3>形状サマリ</h3><p>${legacy ? `直方体 ${legacy.boxes.length} / 円柱 ${legacy.cyls.length} / 穴 ${holes}` : `features の部品 ${solids.length} 個`} ／ 外形 ${fmt(d0.bbox.W)} × ${fmt(d0.bbox.D)} × ${fmt(d0.bbox.H)} mm</p>
      ${wf.featuresText ? `<details id="ft-details" class="ft"${featuresOpen ? ' open' : ''}><summary>features に展開した結果 (読み取り専用)</summary>
        <p class="muted">今の入力 (parts:) を features の書き方に直した例です。 書き方の参考にしてください (3D 表示・STEP・干渉・断面・三面図の形は、この内容から作っています。 図面の寸法は、今の parts: の記述から記入します)。 面の向き: front = 正面図で見える面 (-y 側) / back = +y 側 / right = 右側面図で見える面 (+x 側) / left = -x 側 / top = +z 側 / bottom = -z 側</p>
        <pre id="ft-text" class="code">${E(wf.featuresText)}</pre><button data-act="copy-features">コピー</button></details>` : ''}`,
    exports: mkExports(base, project, rules, d0, [
      { id: 'step', label: '3D STEP', name: `${base}_model.step`, mime: 'model/step', kernel: 'step', data: null }, // STEP は計算エンジンだけで作る
      { id: 'stl', label: '3D STL', name: `${base}_model.stl`, mime: 'model/stl', kernel: 'stl', data: null },
      ...(bom ? [{ id: 'bom', label: '部品表 CSV', name: `${base}_bom.csv`, mime: 'text/csv', data: () => bomCSV(bom, project) }] : []),
    ], bom, false),
    zipDesc: `全図面の DXF / SVG(印刷してPDF化可) / 3D モデル STEP・STL${bom ? ' / 部品表 CSV' : ''} / 検図レポート / 案件ファイル(YAML) / 改訂履歴`,
    readme: `- .dxf  : 図面 (用紙サイズ=1:1, 単位 mm / 案件の dxf_format: R2010 (標準。UTF-8) または R12 (旧 CAD 互換。日本語環境向け。Shift_JIS))。組立の場合は _asm=組立図, _partN=部品図\n- .svg  : 図面 (ブラウザで開いて印刷→PDF保存できます)\n${bom ? '- _bom.csv : 部品表\n' : ''}- _model.step : 3D モデル (STEP (AP242 または AP214。案件の step_format) / 他の CAD・CAM に取り込めます)\n- _model.stl : 3D モデル (メッシュ)\n- _inspection-report.md : 検図レポート\n- _project.yaml : 案件ファイル (再生成用)\n`,
    revHint: '例: 穴径 φ8 → φ9',
  };
}
function buildArchWF(spec, scene) {
  const a = parseArch(spec), project = parseProject(spec);
  const sched = buildSchedule(a), an = analyzeArch(a), revRows = revRowsOf(project);
  const drawings = archDrawings(spec, a, an, sched, project, revRows);
  const rules = runArchChecks({ project, a, an, drawings, sched });
  const meshes = scene.kind === '3d' ? scene.meshes : build3dArch(spec).meshes;
  const integ = archIntegrity(a, an, rules), csv = archCSVs(sched, an);
  const base = baseOf(project), d0 = drawings[0].d;
  const nDoor = a.walls.reduce((t, w) => t + w.open.filter((o) => o.kind === 'door').length, 0), nWin = a.walls.reduce((t, w) => t + w.open.filter((o) => o.kind === 'window').length, 0);
  const roomRows = an.rooms.map((r) => `<tr><td>${E(r.name || '-')}</td><td>${r.enclosed ? `${r.area.toFixed(2)} ㎡${r.exact ? '' : ' (概算)'}` : '<span class="chip ng">囲まれていません</span>'}</td><td>${r.enclosed ? r.window.toFixed(2) + ' ㎡' : '—'}</td><td>${r.enclosed && isHabitable(r.name) ? (r.lighting >= 1 / 7 ? `<span class="chip ok">✓ 1/${r.lighting ? (1 / r.lighting).toFixed(1) : '—'}</span>` : `<span class="chip warn">不足 1/${r.lighting ? (1 / r.lighting).toFixed(1) : '∞'}</span>`) : '<span class="muted">対象外</span>'}</td><td>${r.enclosed ? r.doors : '—'}</td></tr>`).join('');
  return {
    domain: 'architecture', spec, project, drawings, drawing: d0, rules, meshes, hash: hashSpec(spec), asm: null, bom: null,
    reqKind: 'arch', projText: '',
    info1ok: requiredKeys('arch').every((k) => project[k]),
    btn: { m3: ['dl-ifc', 'dl-stl'], m2: ['dl-dxf', 'dl-svg', 'dl-ifc'] },
    status2d: (b) => `平面図 / 範囲 ${fmt(b.x1 - b.x0)} × ${fmt(b.y1 - b.y0)} / 床面積 ${an.totalArea.toFixed(2)} ㎡`,
    status3d: `立体 / 壁 ${a.walls.length} / 扉 ${nDoor} / 窓 ${nWin} / 室 ${an.rooms.length}`,
    step3: { label: '不整合', hot: integ.hot, okText: integ.okText, note: '※ 壁の重複・室の囲い・扉の開き領域・採光などの整合を確認します。構造・防火・避難などの法規適合は対象外です。', items: integ.items },
    summaryHTML: () => `<h3>室と面積</h3>${an.rooms.length ? `<table class="grid"><thead><tr><th>室名</th><th>面積</th><th>窓面積</th><th>採光(1/7以上)</th><th>扉</th></tr></thead><tbody>${roomRows}</tbody></table><p class="muted">延べの室面積 ${an.totalArea.toFixed(2)} ㎡ (壁の内法)。居室: 洋室・和室・リビング・寝室など</p>` : '<p class="muted">rooms: に {name, at: [x, y]} を書くと面積・採光を確認できます。</p>'}
      <h3>建具</h3><p>扉 ${nDoor} / 窓 ${nWin} ／ 記号: ${sched.map((r) => `${r.mark}(${nf(r.width)}×${nf(r.height)}) ×${r.qty}`).join(' / ') || '—'}</p>`,
    exports: mkExports(base, project, rules, d0, [
      { id: 'ifc', label: 'IFC (BIM)', name: `${base}_model.ifc`, mime: 'application/x-step', data: () => toIFC(a, an, project, `${base}_model.ifc`) },
      { id: 'stl', label: '3D STL', name: `${base}_model.stl`, mime: 'model/stl', data: () => toSTL(meshes) },
      { id: 'schedule', label: '建具表 CSV', name: `${base}_schedule.csv`, mime: 'text/csv', data: () => csv.schedule },
      { id: 'rooms', label: '室面積表 CSV', name: `${base}_rooms.csv`, mime: 'text/csv', data: () => csv.rooms },
    ], null, true),
    zipDesc: '平面図・立面図の DXF / SVG(印刷してPDF化可) / IFC(BIM) / 3D STL / 建具表・室面積表 CSV / 検図レポート / 案件ファイル(YAML) / 改訂履歴',
    readme: '- _plan / _elevN,S,E,W : 平面図・立面図 (.dxf=用紙サイズ1:1 mm, .svg=印刷してPDF保存可)\n- _model.ifc : BIM モデル (IFC4。壁・開口・扉・窓・室・床)\n- _model.stl : 3D モデル (メッシュ)\n- _schedule.csv / _rooms.csv : 建具表・室面積表\n- _inspection-report.md : 検図レポート\n- _project.yaml : 案件ファイル (再生成用)\n',
    revHint: '例: 窓W1の幅 1800 → 2400',
  };
}
function buildWorkflow(spec, scene) { return scene.domain === 'architecture' ? buildArchWF(spec, scene) : buildMechWF(spec, scene); }
// 承認・改訂 (版の確定) は main のブランチで行う。 別のブランチは下書きの置き場
const offMain = () => { const r = store.repos[slot]; return r && r.current !== MAIN_BRANCH ? r.current : ''; };
const approvalValid = () => !!(wf && store.approval && store.approval.hash === wf.hash);
const delivered = () => wf && store.history.find((h) => h.rev === wf.project.rev);
const errorsOf = () => wf.rules.filter((r) => !r.ok && r.sev === 'error');
const warnsOf = () => wf.rules.filter((r) => !r.ok && r.sev === 'warn');
const reqKeys = () => requiredKeys(wf ? wf.reqKind : 'single');
function stepStatus(n) {
  if (!wf) return '';
  if (n === 1) return wf.info1ok ? 'ok' : 'ng';
  if (n === 2) return 'ok';
  if (n === 3) return wf.step3.items.some((i) => i.sev === 'error') ? 'ng' : wf.step3.items.some((i) => i.sev === 'wait') ? 'wait' : 'ok';
  if (n === 4) return wf.rules.filter((r) => ['E02', 'E04'].includes(r.id)).every((r) => r.ok) ? 'ok' : 'ng';
  if (n === 5) return approvalValid() ? 'ok' : (errorsOf().length ? 'ng' : 'wait');
  if (n === 6) { const d = delivered(); return d && d.hash === wf.hash ? 'ok' : 'wait'; }
  return '';
}

/* ---------- 画面の切り替え ---------- */
function showPanels(which) {
  $('wrap2d').hidden = which !== '2d';
  $('wrap3d').hidden = which !== '3d';
  panel.hidden = which !== 'panel';
  if (which === '3d') resize3d();
}
function setButtons(list) {
  ['dl-dxf', 'dl-svg', 'dl-print', 'dl-step', 'dl-ifc', 'dl-stl'].forEach((id) => { $(id).hidden = !list.includes(id); });
}
function setTabs() {
  document.querySelectorAll('[data-domain]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.domain === curDomain)));
  document.querySelectorAll('[data-mode]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === curMode)));
  const flow = WF_DOMAINS.has(curDomain);
  stepsEl.hidden = !flow;
  $('load-asm').hidden = curDomain !== 'mechanical';
  $('load-feat').hidden = curDomain !== 'mechanical';
  $('load-holes').hidden = curDomain !== 'mechanical';
  $('load-sk').hidden = curDomain !== 'mechanical';
  $('mode-group').hidden = flow && step !== 2;
  stepsEl.querySelectorAll('[data-step]').forEach((b) => {
    const n = +b.dataset.step, st = stepStatus(n);
    b.setAttribute('aria-current', String(n === step));
    b.dataset.st = st;
    b.querySelector('.mark').textContent = st === 'ok' ? '✓' : st === 'ng' ? '!' : st === 'wait' ? '…' : '';
  });
}
const fmt = (n) => (Math.round(n * 100) / 100).toLocaleString('ja-JP');
const notesBox = $('ed-notes');
function setNotes(list) {
  notesBox.innerHTML = list.slice(0, 5).map((t) => `<div>${E(t)}</div>`).join('') + (list.length > 5 ? `<div>ほか ${list.length - 5} 件</div>` : '');
  notesBox.hidden = !list.length;
}
function setError(msg) {
  errBox.textContent = msg || '';
  errBox.hidden = !msg;
  document.querySelector('.preview').classList.toggle('stale', !!msg);
}
function view2d(prims, id) {
  showPanels('2d');
  svg.innerHTML = svgBody(prims);
  if (fitNext || lastView !== id) fit2d(prims);
  lastView = id;
}
function view3d(meshes, id, hot) {
  if (!V.ok && !init3d()) {
    // WebGL が使えない環境。 3D の表示だけができない (それ以外は使える) ことを、案内として出す
    showPanels('panel');
    panel.innerHTML = `<div class="notice"><h3>この環境では 3D 表示ができません</h3>
      <p>WebGL が使えないため、<b>3D の表示だけ</b>できません。 それ以外は、そのまま使えます:</p>
      <ul><li>図面・寸法の確認 (工程 4)、検図と承認 (工程 5)、納品 zip (工程 6)</li>
      <li>STEP / STL / DXF / IFC の出力 (上のボタン、または工程 6)</li>
      <li>干渉チェックの結果 (工程 3 の下の欄)、2D 表示 (<code>mode: 2d</code>)</li></ul>
      <p><button data-goto="4">図面を見る (工程 4)</button> <button data-goto="5">検図へ (工程 5)</button> <button data-goto="6">納品へ (工程 6)</button></p></div>`;
    return false;
  }
  showPanels('3d');
  show3d(meshes, fitNext || lastView !== id, hot);
  lastView = id;
  return true;
}

/* ---------- 各工程パネル ---------- */
const E = esc;
const chip = (ok, okText, ngText, cls = 'ng') => (ok ? `<span class="chip ok">✓ ${E(okText)}</span>` : `<span class="chip ${cls}">${E(ngText)}</span>`);
function panel1() {
  const P = wf.project, d = wf.drawing;
  const rows = PROJECT_FIELDS.filter(([k]) => !(wf.domain === 'architecture' && ['general_tolerance', 'finish', 'step_format'].includes(k))).map(([k, label]) => {
    const req = reqKeys().includes(k), v = P[k];
    const lab = wf.domain === 'architecture' && k === 'material' ? '構造' : label;
    return `<tr><th>${E(lab)}</th><td>${v ? E(v) : '<span class="muted">—</span>'}</td><td>${(k === 'step_format' || k === 'dxf_format') ? '<span class="tag soft">任意</span>' : req ? '<span class="tag">必須</span>' : '<span class="tag soft">推奨</span>'}</td><td>${v ? '<span class="chip ok">✓</span>' : `<span class="chip ${req ? 'ng' : 'warn'}">未記入</span>`}</td></tr>`;
  }).join('');
  return `<h2>工程1 要件・案件情報の確認</h2>
  <p class="muted">指示書の内容を、左の入力欄の <code>project:</code> に記入します。必須項目が揃うと次工程へ進めます。</p>
  <table class="grid"><thead><tr><th>項目</th><th>内容</th><th></th><th>状態</th></tr></thead><tbody>${rows}
  <tr><th>用紙 / 尺度</th><td>${E(P.paper)} / ${E(scaleText(d.scale))}${P.scale === 'auto' ? ' (自動)' : ''}</td><td></td><td></td></tr>
  <tr><th>注記</th><td>${P.notes.length ? P.notes.map(E).join('<br>') : '<span class="muted">—</span>'}</td><td><span class="tag soft">推奨</span></td><td>${P.notes.length ? '<span class="chip ok">✓</span>' : '<span class="chip warn">未記入</span>'}</td></tr></tbody></table>
  ${wf.summaryHTML()}
  <p><button class="primary" data-goto="2">次へ: モデリング</button></p>`;
}
function panel5() {
  const rules = wf.rules, errs = errorsOf(), warns = warnsOf();
  const group = (title, sev) => {
    const rs = rules.filter((r) => r.sev === sev);
    return `<h3>${title}</h3><table class="grid">${rs.map((r) => `<tr class="${r.ok ? '' : 'row-' + sev}"><td class="c">${r.ok ? '<span class="chip ok">✓</span>' : `<span class="chip ${sev === 'error' ? 'ng' : sev === 'warn' ? 'warn' : 'info'}">${sev === 'error' ? 'NG' : sev === 'warn' ? '警告' : '指摘'}</span>`}</td><td class="id">${r.id}</td><td>${E(r.name)}${!r.ok && r.detail ? `<div class="detail">${E(translateNames(r.detail, wf.spec))}</div>` : ''}</td></tr>`).join('')}</table>`;
  };
  const ap = store.approval, valid = approvalValid();
  let box;
  if (valid) {
    box = `<div class="approve ok"><b>承認済み</b>: ${E(ap.by)} (${E(ap.at)})${ap.warnAck ? ' / 警告確認済み' : ''}<br><button data-act="revoke">承認を取り消す</button></div>`;
  } else {
    box = `<div class="approve">${ap ? '<p class="warn-text">内容が変更されたため、前回の承認は無効になりました。再度検図してください。</p>' : ''}
      <label>検図者 <input id="appr-name" type="text" placeholder="氏名" value="${E(ap ? ap.by : '')}"></label>
      ${warns.length ? `<label class="chk"><input id="appr-ack" type="checkbox"> 警告 ${warns.length} 件を確認した</label>` : ''}
      <button class="primary" data-act="approve" ${errs.length || offMain() ? 'disabled' : ''}>検図OK(承認)</button>
      ${offMain() ? `<p class="warn-text">ブランチ「${E(offMain())}」の途中です。 承認・改訂は main で行います (ブランチ画面で main に切り替えるか、main にマージしてください)。</p>` : ''}
      ${errs.length ? `<p class="warn-text">エラー ${errs.length} 件が残っているため承認できません。修正してください。</p>` : ''}</div>`;
  }
  return `<h2>工程5 検図(チェック)</h2>
  <p class="muted">機械的に判定できる項目を自動チェックします。最終的な判断と承認は検図者が行います。</p>
  ${group('エラー(承認前に必ず修正)', 'error')}${group('警告(確認が必要)', 'warn')}${group('情報', 'info')}${box}`;
}
function panel6() {
  const P = wf.project, d = delivered(), valid = approvalValid();
  const changed = d && d.hash !== wf.hash;
  const can = valid && !changed;
  const hist = store.history.length ? store.history.map((h) => `<tr><td>${E(h.rev)}</td><td>${E(h.date)}</td><td>${E(h.note)}</td><td>${E(h.by || '-')}</td></tr>`).join('') : '<tr><td colspan="4" class="muted">まだ納品されていません</td></tr>';
  const msg = !valid ? '検図(工程5)の承認が必要です。' : changed ? `納品済みの版 ${E(P.rev)} から内容が変更されています。改訂してください。` : d ? `版 ${E(P.rev)} は納品済みです。` : '納品できます。';
  return `<h2>工程6 データ変換・納品・改訂</h2>
  <p class="${can ? '' : 'warn-text'}">${msg}${flash ? ` <b>${E(flash)}</b>` : ''}</p>
  <div class="actions">
    <button class="primary" data-act="zip" ${can ? '' : 'disabled'}>納品パッケージ(zip)を作成</button>
  </div>
  <p class="muted">zip の内容: ${wf.zipDesc}</p>
  <div class="actions">
    ${wf.exports.map((x) => `<button data-act="f-exp" data-id="${x.id}">${E(x.label)}</button>`).join('')}
  </div>
  <h3>図面ファイル</h3>
  <table class="grid"><tbody>${wf.drawings.map((dw, i) => `<tr><th>${E(dw.label)}</th><td>${E(dw.d.drawing_no || '')}</td><td class="actions"><button data-act="f-dxf" data-i="${i}">DXF</button><button data-act="f-svg" data-i="${i}">SVG</button><button data-act="f-print" data-i="${i}">印刷 / PDF</button></td></tr>`).join('')}</tbody></table>
  <h3>改訂履歴</h3>
  <table class="grid"><thead><tr><th>版</th><th>日付</th><th>内容</th><th>検図者</th></tr></thead><tbody>${hist}</tbody></table>
  <h3>改訂する(次の版へ)</h3>
  <p class="muted">納品後に変更が必要になったら、改訂内容を書いて「改訂」を押します。版が ${E(nextRev(P.rev))} に上がり、承認は取り消されます。改訂内容は図面の改訂欄に入ります。</p>
  <div class="actions"><input id="rev-note" type="text" placeholder="改訂内容 (${E(wf.revHint)})" ${d ? '' : 'disabled'}>
  <button data-act="revise" ${d && !changed ? '' : 'disabled'}>改訂 (→ ${E(nextRev(P.rev))})</button>
  ${store.repos[slot] ? '<button data-act="rev-from-br" id="rev-from-br" title="前回の改訂のあとに main へ保存した版の、変更理由を入れます">ブランチの変更理由から入れる</button>' : ''}</div>
  ${d ? '' : '<p class="muted">※ 最初の納品後に改訂できます。</p>'}`;
}
const nameBase = () => baseOf(wf.project);

/* ---------- 画面更新 ---------- */
function present() {
  if (!cur) return;
  curDomain = cur.domain; curMode = cur.mode;
  helpEl.textContent = HELP[curDomain];
  resultbar.hidden = true;
  if (!WF_DOMAINS.has(curDomain) || !wf) {
    if (cur.kind === '2d') {
      view2d(cur.prims, 'x2d');
      const b = bounds2d(cur.prims);
      statusEl.textContent = `${cur.note} / 図形 ${cur.prims.length} 個 / 範囲 ${fmt(b.x1 - b.x0)} × ${fmt(b.y1 - b.y0)}`;
      setButtons(['dl-dxf', 'dl-svg']);
    } else {
      if (view3d(cur.meshes, 'x3d')) {
        const s = bbox3.getSize(new THREE.Vector3());
        statusEl.textContent = `立体 / 部品 ${cur.meshes.length} 個 / 範囲 ${fmt(s.x)} × ${fmt(s.y)} × ${fmt(s.z)}`;
      } else statusEl.textContent = `立体 / 部品 ${cur.meshes.length} 個 / 3D 表示なし (WebGL が使えません)`;
      setButtons(['dl-stl']);
    }
    setTabs(); fitNext = false;
    return;
  }
  if (step === 2) {
    if (cur.kind === '2d') { view2d(cur.prims, 'plan2d'); statusEl.textContent = wf.status2d(bounds2d(cur.prims)); setButtons(wf.btn.m2); }
    else { const gl = view3d(wf.meshes, 'model'); statusEl.textContent = wf.status3d + (gl ? '' : ' / 3D 表示なし (WebGL が使えません)'); setButtons(wf.btn.m3); }
  } else if (step === 3) {
    const S3 = wf.step3, bad = S3.items.filter((i) => i.sev === 'error').length, wait = S3.items.some((i) => i.sev === 'wait');
    const warns = S3.items.filter((i) => i.sev === 'warn').length;
    const gl = view3d(wf.meshes, 'model', S3.hot); // WebGL が使えなくても、結果 (下の欄) とボタンは出す
    statusEl.textContent = (bad ? `${S3.label} ${bad} 件${gl ? ' (赤で表示)' : ''}` : wait ? `${S3.label} 確認中…` : warns ? `警告 ${warns} 件` : `${S3.label}なし`) + (gl ? '' : ' / 3D 表示なし (WebGL が使えません)');
    setButtons(wf.btn.m3);
    resultbar.hidden = false;
    const chip = (i) => (i.sev === 'error' ? `<span class="chip ng">${S3.label}</span>` : i.sev === 'wait' ? '<span class="chip warn">確認中</span>' : '<span class="chip warn">警告</span>');
    resultbar.innerHTML = S3.items.map((i) => `<div class="res">${chip(i)} ${E(i.text)}</div>`).join('')
      + (!bad && !wait ? `<div class="res"><span class="chip ok">✓ ${S3.label}なし</span> ${E(S3.okText)}</div>` : '')
      + `<div class="res muted">${E(S3.note)}</div>`;
  } else if (step === 4) {
    if (dwgIdx >= wf.drawings.length) dwgIdx = 0;
    const dw = wf.drawings[dwgIdx], dd = dw.d;
    cur = { kind: '2d', prims: dd.prims, domain: curDomain, mode: '2d', note: '図面', dw };
    view2d(dd.prims, 'drawing:' + dw.key);
    statusEl.textContent = `${dw.label} / ${dd.paper} 横 / 尺度 ${scaleText(dd.scale)}${wf.projText} / 寸法 ${dd.have.length}/${dd.need.length} 項目${dd.fits ? '' : ' / 用紙に収まりません'}`;
    setButtons(['dl-dxf', 'dl-svg', 'dl-print']);
    if (wf.drawings.length > 1) {
      resultbar.hidden = false;
      resultbar.innerHTML = '<div class="group">' + wf.drawings.map((x, i) => `<button data-dwg="${i}" aria-pressed="${i === dwgIdx}">${E(x.label)}</button>`).join('') + '</div>';
    }
  } else {
    showPanels('panel');
    panel.innerHTML = step === 1 ? panel1() : step === 5 ? panel5() : panel6();
    statusEl.textContent = step === 1 ? '工程1: 要件・案件情報' : step === 5 ? `工程5: 検図 (エラー ${errorsOf().length} / 警告 ${warnsOf().length})` : '工程6: 納品・改訂';
    setButtons([]);
  }
  setTabs();
  fitNext = false;
}
function run() {
  timer = 0;
  texts[slot] = ed.value;
  persist();
  let spec;
  let raw;
  try { raw = jsyaml.load(ed.value); spec = normalizeSpec(raw); }
  catch (e) {
    setNotes([]);
    setError(e instanceof SpecError ? e.message : `YAML の書式エラー${e.mark ? ` (${e.mark.line + 1} 行目)` : ''}: ${e.reason || e.message}`);
    return;
  }
  setNotes(inputNotices(ed.value, raw));
  let scene, w = null;
  try {
    scene = buildScene(spec);
    if (WF_DOMAINS.has(scene.domain)) w = buildWorkflow(spec, scene);
  } catch (e) {
    if (e instanceof SpecError) {
      setError(translateNames(e.message, spec));
      if (isObj(spec) && DOMAINS[spec.domain]) { curDomain = spec.domain; curMode = String(spec.mode ?? '2d').toLowerCase(); setTabs(); }
      return;
    }
    console.error(e); setError('内部エラー: ' + e.message); return;
  }
  setError('');
  wf = w; cur = scene;
  present();
}
const schedule = () => { clearTimeout(timer); timer = setTimeout(run, 250); };
function goStep(n) { step = n; fitNext = true; flash = ''; run(); }

/* ---------- イベント ---------- */
ed.addEventListener('input', schedule);
ed.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') { e.preventDefault(); ed.setRangeText('  ', ed.selectionStart, ed.selectionEnd, 'end'); schedule(); }
});
document.querySelectorAll('[data-domain]').forEach((b) => b.addEventListener('click', () => {
  texts[slot] = ed.value; slot = b.dataset.domain; ed.value = texts[slot]; fitNext = true; flash = ''; run();
}));
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
  const m = b.dataset.mode;
  if (/^(mode|表示):[ \t]*\S+/m.test(ed.value)) ed.value = ed.value.replace(/^(mode|表示):[ \t]*\S+/m, (m0, k) => `${k}: ${m}`);
  else ed.value = `${/^(分野|案件):/m.test(ed.value) ? '表示' : 'mode'}: ${m}\n` + ed.value;
  fitNext = true; run();
}));
stepsEl.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => goStep(+b.dataset.step)));
$('reset-view').addEventListener('click', () => { fitNext = true; if (cur) present(); });
/* ---------- N-3: 命令欄 (docs/命令の文法.md)。 YAML が正本。 命令は書き換えの手段で、履歴は画面の中だけ ---------- */
const cmdS = cmdSession(), cmdIn = $('cmd-in'), cmdHist = $('cmd-hist'), hlBox = $('ed-hl');
const LINE_PX = 13 * 1.6;
function hlSet(lines) {
  const pre = hlBox.firstElementChild, on = new Set(lines || []);
  pre.innerHTML = lines && lines.length ? ed.value.split('\n').map((l, i) => `<span class="ln${on.has(i) ? ' hl' : ''}">${E(l) || ' '}</span>`).join('') : '';
  hlSync();
}
function hlSync() { hlBox.firstElementChild.style.transform = `translate(${-ed.scrollLeft}px, ${-ed.scrollTop}px)`; }
function cmdDraw() {
  cmdHist.innerHTML = cmdS.hist.slice(-4).map((h) => `<div><span class="q">› ${E(h.cmd)}</span> <span class="a ${h.ok ? 'ok' : 'ng'}">${E(h.msg)}</span></div>`).join('');
  cmdHist.scrollTop = cmdHist.scrollHeight;
  $('cmd-undo').disabled = !cmdS.steps.length; $('cmd-redo').disabled = !cmdS.redo.length;
}
function cmdApplied(r, was) { // 結果を YAML の欄に反映する
  ed.value = r.text; fitNext = true; run();
  hlSet(r.changed);
  if (r.changed && r.changed.length) { const y = r.changed[0] * LINE_PX + 10; if (y < ed.scrollTop || y > ed.scrollTop + ed.clientHeight - 2 * LINE_PX) ed.scrollTop = Math.max(0, y - 3 * LINE_PX); }
  if (was && !approvalValid()) { const h = cmdS.hist[cmdS.hist.length - 1]; h.msg += ' (承認が外れました。 再度検図してください)'; }
}
function cmdDo(fn) {
  const was = approvalValid(), before = ed.value, r = fn(before);
  if (r.ok && r.text !== before) cmdApplied(r, was);
  cmdDraw();
  return r;
}
$('cmd-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const t = cmdIn.value.trim(); if (!t) return;
  const r = cmdDo((txt) => cmdExec(cmdS, txt, t));
  if (r.ok) cmdIn.value = '';
});
$('cmd-undo').addEventListener('click', () => { cmdDo((txt) => cmdUndo(cmdS, txt)); cmdIn.focus(); });
$('cmd-redo').addEventListener('click', () => { cmdDo((txt) => cmdRedo(cmdS, txt)); cmdIn.focus(); });
cmdIn.addEventListener('keydown', (e) => {
  const z = (e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z'), y = (e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y');
  if (!(z || y) || cmdIn.value) return; // 文を入力中の Ctrl+Z は、文字の取り消しのまま
  e.preventDefault();
  cmdDo((txt) => ((z && e.shiftKey) || y ? cmdRedo(cmdS, txt) : cmdUndo(cmdS, txt)));
});
ed.addEventListener('input', () => hlSet(null)); // YAML を直接直したら、色づけは外す
ed.addEventListener('scroll', hlSync);
cmdDraw();
$('reset-text').addEventListener('click', () => { ed.value = SAMPLES[slot]; fitNext = true; run(); });

/* ダウンロード */
function saveBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const dxfFmt = () => (wf && wf.project && wf.project.dxf_format) || 'R2010';
const saveDXF = (name, prims) => saveBlob(name, new Blob([toDXF(prims, dxfFmt())], { type: 'application/dxf' }));
const saveText = (name, text, mime) => saveBlob(name, new Blob([text], { type: mime + ';charset=utf-8' }));
function sheetSVG(d) {
  const [w, h] = PAPERS[d.paper];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 ${-h} ${w} ${h}">\n<rect x="0" y="${-h}" width="${w}" height="${h}" fill="#ffffff"/>\n${svgBody(d.prims.filter((p) => !p.view))}\n</svg>\n`;
}
function printSheet(d) {
  const [w, h] = PAPERS[d.paper];
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const doc = f.contentDocument;
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><style>@page{size:${w}mm ${h}mm;margin:0}html,body{margin:0}svg{display:block;width:${w}mm;height:${h}mm}</style></head><body>${sheetSVG(d).replace(/^<\?xml[^>]*>\s*/, '')}</body></html>`);
  doc.close();
  setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000); }, 300);
}
// 三面図・断面図の線が計算中・作れないときは、不完全な図面を出力しない
function notReady(d) {
  if (!d || !d.state || d.state === 'done') return false;
  setError(d.state === 'pending' ? '三面図・断面図の線を計算中です。 少し待ってから、もう一度押してください' : `計算エンジンが使えないため、この図面は出力できません。 ${Kernel.guide()}`);
  return true;
}
const inFlow = () => !!wf && WF_DOMAINS.has(curDomain);
const modelName = () => (inFlow() ? nameBase() : `${cur.domain}-${cur.mode}`);
$('dl-dxf').addEventListener('click', () => {
  if (!cur || cur.kind !== '2d' || notReady(cur.dw && cur.dw.d)) return;
  saveDXF(modelName() + (cur.dw ? cur.dw.suffix : '') + '.dxf', cur.prims);
});
$('dl-svg').addEventListener('click', () => {
  if (!cur || cur.kind !== '2d' || notReady(cur.dw && cur.dw.d)) return;
  if (inFlow() && step === 4) saveText(modelName() + (cur.dw ? cur.dw.suffix : '') + '.svg', sheetSVG(cur.dw ? cur.dw.d : wf.drawing), 'image/svg+xml');
  else saveText(modelName() + '.svg', toSVGFile(cur.prims), 'image/svg+xml');
});
$('dl-print').addEventListener('click', () => { const d = wf && (cur && cur.dw ? cur.dw.d : wf.drawing); if (d && !notReady(d)) printSheet(d); });
// 出力の中身を作る。 3D モデル (STEP / STL) は計算エンジンで作る (読み込み中は待つ)。
// 計算エンジンが使えないときは、作れない (理由を表示して null を返す)
async function exportData(x) {
  if (x.kernel && wf) {
    const r = await kernelOrNone(wf, x.name, x.kernel);
    if (r.data == null) setError(`3D モデル (${x.kernel.toUpperCase()}) を作れません: ${r.reason}`);
    return r.data;
  }
  return x.data();
}
const saveExport = async (id) => {
  const x = wf && wf.exports.find((e) => e.id === id);
  if (!x) return;
  const data = await exportData(x);
  if (data != null) saveText(x.name, data, x.mime);
};
$('dl-step').addEventListener('click', () => saveExport('step'));
$('dl-ifc').addEventListener('click', () => saveExport('ifc'));
$('dl-stl').addEventListener('click', () => {
  if (inFlow() && wf.domain === 'mechanical') return saveExport('stl'); // 機械部品は計算エンジンの STL
  const meshes = inFlow() ? wf.meshes : cur && cur.meshes;
  if (meshes) saveText(modelName() + '.stl', toSTL(meshes), 'model/stl');
});

/* 工程パネル内の操作 (イベント委譲) */
panel.addEventListener('toggle', (e) => { if (e.target.id === 'ft-details') featuresOpen = e.target.open; }, true);
panel.addEventListener('click', async (e) => {
  const t = e.target.closest('button');
  if (!t || t.disabled) return;
  if (t.dataset.goto) return goStep(+t.dataset.goto);
  const act = t.dataset.act;
  if (!act || !wf) return;
  const P = wf.project;
  if (act === 'copy-features') {
    const text = wf.featuresText || '';
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (err) { /* 下の方法で試す */ }
    if (!ok) { // クリップボードの API が使えない環境 (file:// など): 選択してコピーする
      const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-1000px'; document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (err) { ok = false; } ta.remove();
    }
    lastCopied = text;
    t.textContent = ok ? 'コピーしました' : 'コピーできませんでした (文字を選んでコピーしてください)';
    setTimeout(() => { t.textContent = 'コピー'; }, 2000);
    return;
  }
  if ((act === 'approve' || act === 'zip' || act === 'revise') && offMain()) { setError(`ブランチ「${offMain()}」の途中です。 承認・改訂 (納品) は main で行います`); return; }
  if (act === 'approve') {
    const by = ($('appr-name').value || '').trim();
    if (!by) { $('appr-name').focus(); flash = ''; setError('検図者の氏名を入力してください'); return; }
    const ack = $('appr-ack');
    if (warnsOf().length && !(ack && ack.checked)) { setError('警告を確認したらチェックを入れてください'); return; }
    setError('');
    store.approval = { by, at: new Date().toLocaleString('ja-JP'), hash: wf.hash, warnAck: warnsOf().length > 0 };
    persist(); present();
  } else if (act === 'revoke') {
    store.approval = null; persist(); present();
  } else if (act === 'zip') {
    // 3D モデル (STEP・STL) を先に作る。 作れなければ、版の確定 (改訂履歴への記録) をする前に止める
    const model3d = new Map();
    for (const x of wf.exports.filter((e) => e.kernel)) {
      const data = await exportData(x);
      if (data == null) { setError(`${$('error').textContent || '3D モデルを作れません'} → 納品パッケージは作成しませんでした`); return; } // 版の確定 (改訂履歴への記録) の前に止める
      model3d.set(x.id, data);
    }
    const d = delivered();
    if (!d) {
      store.history.push({ rev: P.rev || '-', date: todayStr(), note: store.pendingNote || '初版', by: store.approval.by, hash: wf.hash });
      store.pendingNote = '';
      persist();
      run(); // 改訂欄を含む図面を作り直す
    }
    const base = nameBase();
    const files = [
      ...wf.drawings.flatMap((dw) => [
        { name: `${base}${dw.suffix}.dxf`, data: toDXF(dw.d.prims, dxfFmt()) },
        { name: `${base}${dw.suffix}.svg`, data: sheetSVG(dw.d) },
      ]),
      ...wf.exports.map((x) => ({ name: x.name, data: model3d.has(x.id) ? model3d.get(x.id) : x.data() })),
      { name: 'LICENSES.txt', data: LICENSES },
      { name: 'README.txt', data: `納品パッケージ ${base}\n図番: ${P.drawing_no}  版: ${P.rev}\n\n${wf.readme}` },
    ];
    saveBlob(`${base}.zip`, makeZip(files));
    flash = `${files.length} ファイルを書き出しました`;
    present();
  } else if (act === 'rev-from-br') {
    const rr = store.repos[slot], rs = rr ? repoReasonsSince(rr, MAIN_BRANCH, rr.reviseMark) : [];
    if (!rs.length) { setError('前回の改訂のあとに、main へ保存した版の変更理由がありません'); return; }
    setError(''); $('rev-note').value = rs.join(' / ');
  } else if (act === 'revise') {
    const note = ($('rev-note').value || '').trim();
    if (!note) { $('rev-note').focus(); setError('改訂内容を入力してください'); return; }
    setError('');
    { const rr = store.repos[slot]; if (rr) rr.reviseMark = rr.branches[MAIN_BRANCH]; } // 次の「変更理由から入れる」は、ここから後の版
    const nr = nextRev(P.rev);
    let txt = ed.value;
    if (/^[ \t]+(rev|版):[ \t]*.*$/m.test(txt)) txt = txt.replace(/^([ \t]+)(rev|版):[ \t]*.*$/m, (m0, sp, k) => `${sp}${k}: ${nr}`);
    else if (/^(project|案件):.*$/m.test(txt)) txt = txt.replace(/^(project|案件):.*$/m, (m0, k) => `${m0}\n  ${k === '案件' ? '版' : 'rev'}: ${nr}`);
    ed.value = txt;
    store.pendingNote = note; store.approval = null;
    flash = `版を ${nr} に改訂しました。内容を修正して再度検図してください`;
    run();
  } else if (act === 'f-dxf') { const dw = wf.drawings[+t.dataset.i]; if (notReady(dw.d)) return; saveDXF(`${nameBase()}${dw.suffix}.dxf`, dw.d.prims); }
  else if (act === 'f-svg') { const dw = wf.drawings[+t.dataset.i]; if (notReady(dw.d)) return; saveText(`${nameBase()}${dw.suffix}.svg`, sheetSVG(dw.d), 'image/svg+xml'); }
  else if (act === 'f-print') { const dd = wf.drawings[+t.dataset.i].d; if (!notReady(dd)) printSheet(dd); }
  else if (act === 'f-exp') saveExport(t.dataset.id);
});

resultbar.addEventListener('click', (e) => {
  const t = e.target.closest('button[data-dwg]');
  if (t) { dwgIdx = +t.dataset.dwg; fitNext = true; present(); }
});
$('load-holes').addEventListener('click', () => {
  texts[slot] = ed.value; slot = 'mechanical'; ed.value = SAMPLE_HOLES; dwgIdx = 0; fitNext = true; flash = ''; run();
});
$('load-feat').addEventListener('click', () => {
  texts[slot] = ed.value; slot = 'mechanical'; ed.value = SAMPLE_FEAT; dwgIdx = 0; fitNext = true; flash = ''; run();
});
$('load-sk').addEventListener('click', () => {
  texts[slot] = ed.value; slot = 'mechanical'; ed.value = SAMPLE_SK; dwgIdx = 0; fitNext = true; flash = ''; run();
});
$('load-asm').addEventListener('click', () => {
  texts[slot] = ed.value; slot = 'mechanical'; ed.value = SAMPLE_ASM; dwgIdx = 0; fitNext = true; flash = ''; run();
});

/* 案件ファイル */
$('proj-save').addEventListener('click', () => { texts[slot] = ed.value; saveText('cad-project.json', JSON.stringify(snapshot(), null, 2), 'application/json'); });
$('proj-open').addEventListener('click', () => $('proj-file').click());
$('proj-file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!restore(d)) throw new Error('形式が違います');
    ed.value = texts[slot]; fitNext = true; step = 1; setError(''); run();
  } catch (err) { setError('案件ファイルを読み込めません: ' + err.message); }
  e.target.value = '';
});

if (window.ResizeObserver) new ResizeObserver(resize3d).observe($('wrap3d'));
ed.value = texts[slot];
run();

/* 計算エンジン (OpenCascade) の読み込み表示。 読み込み中も YAML は編集できる */
Kernel.onStatus((st) => {
  const el = $('kernel-status');
  el.textContent = st.text;
  el.dataset.phase = st.phase;
  el.title = st.detail || (st.phase === 'ready' ? 'OpenCascade (WASM) が使えます' : '');
});
setTimeout(() => Kernel.start().catch(() => {}), 0); // 先に画面を描いてから読み込みを始める
featuresHook = () => run(); // features の形が求まったら、画面を描き直す
/* ---------- ブランチ (4-1): 版の保存・ブランチの作成/切替/削除・履歴 ---------- */
const brDlg = $('branches'), brBody = $('br-body');
const repoOf = () => store.repos[slot] || null;
const brEnsure = () => { if (!store.repos[slot]) { texts[slot] = ed.value; store.repos[slot] = repoInit(ed.value, new Date().toISOString(), (wf && wf.project && wf.project.drafter) || ''); persist(); } return store.repos[slot]; };
function brLabel() { const r = repoOf(); $('branch-open').textContent = `ブランチ: ${r ? r.current : MAIN_BRANCH}${r && repoDirty(r, ed.value) ? ' *' : ''}`; }
const brErr = (m) => { $('br-error').textContent = m || ''; };
function brRender() {
  const r = brEnsure(), dirty = repoDirty(r, ed.value), head = repoHead(r);
  $('br-slot').textContent = `(${slot === 'mechanical' ? '機械部品' : slot === 'architecture' ? '建築' : slot})`;
  const short = (t) => (t || '').replace('T', ' ').slice(0, 16);
  const names = Object.keys(r.branches), confs = findConflicts(ed.value);
  brBody.innerHTML = `
    <div class="br-row">今のブランチ: <span class="br-cur" id="br-cur">${E(r.current)}</span> / 先頭の版: <code>${E(head.id)}</code>「${E(head.reason)}」 ${dirty ? '<span class="chip warn" id="br-dirty">未保存の変更あり</span>' : '<span class="chip ok" id="br-clean">変更なし</span>'}</div>
    ${r.merging ? `<div class="br-row" id="br-merging"><b>マージ中</b>: ブランチ「${E(r.merging.name)}」を「${E(r.current)}」に取り込んでいます。 ${confs.length ? `<span class="chip ng" id="br-nconf">競合 ${confs.length} 件が未解決</span>` : '<span class="chip ok" id="br-noconf">競合なし</span>'} <button data-bact="abort">マージをやめる</button></div><div id="br-verify" class="br-row"></div>${confs.map((c, i) => `<div class="br-conf" data-ci="${i}"><div><b>競合 ${i + 1}</b> (入力欄の ${c.from + 1}〜${c.to + 1} 行目)</div><div class="br-cols"><pre>自分 (${E(r.current)})\n${E(c.ours.join('\n'))}</pre><pre>共通の祖先\n${E(c.base.join('\n'))}</pre><pre>相手 (${E(r.merging.name)})\n${E(c.theirs.join('\n'))}</pre></div><div class="br-row"><button data-bact="resolve" data-i="${i}" data-how="ours">自分の側にする</button><button data-bact="resolve" data-i="${i}" data-how="theirs">相手の側にする</button><button data-bact="resolve" data-i="${i}" data-how="both">両方 (自分→相手)</button><button data-bact="resolve" data-i="${i}" data-how="both-rev">両方 (相手→自分)</button></div></div>`).join('')}<p class="muted">入力欄の YAML を直接直しても解決できます (<code>&lt;&lt;&lt;&lt;&lt;&lt;&lt;</code> から <code>&gt;&gt;&gt;&gt;&gt;&gt;&gt;</code> の目印の行をすべて消す)。</p>` : ''}
    <h3>${r.merging ? 'マージを確定 (コミット)' : '版を保存 (コミット)'}</h3>
    <div class="br-row"><input id="br-reason" type="text" size="44" placeholder="変更理由 (必須。 例: M6 ボルトとの干渉回避のため穴径を 7.0 に)" value="${r.merging ? E(`ブランチ「${r.merging.name}」をマージ`) : ''}"><input id="br-author" type="text" size="12" placeholder="作成者" value="${E(r.author || '')}"><button id="br-commit" class="primary" ${(dirty || r.merging) && !confs.length ? '' : 'disabled'}>${r.merging ? 'マージを確定' : '版を保存'}</button></div>
    <h3>ブランチ</h3>
    <table id="br-list"><tr><th>名前</th><th>先頭の版</th><th></th></tr>${names.map((n) => { const c = repoHead(r, n); return `<tr data-br="${E(n)}"><td>${n === r.current ? '● ' : ''}${E(n)}</td><td><code>${E(c.id)}</code> ${E(c.reason)} <span class="muted">(${short(c.at)})</span></td><td>${n === r.current ? '' : `<button data-bact="switch" data-name="${E(n)}">切り替える</button> ${r.merging ? '' : `<button data-bact="merge" data-name="${E(n)}">このブランチを取り込む (マージ)</button> `}<button data-bact="diffb" data-name="${E(n)}" title="今の入力欄の内容 → このブランチの先頭">差分</button> `}${n === MAIN_BRANCH || n === r.current ? '' : `<button data-bact="delete" data-name="${E(n)}">削除</button>`}</td></tr>`; }).join('')}</table>
    <div class="br-row"><label class="chk"><input id="br-discard" type="checkbox"> 未保存の変更を捨てて切り替える</label></div>
    <div class="br-row"><input id="br-new" type="text" size="20" placeholder="新しいブランチ名"><button id="br-create">今の版から作る</button> <button id="br-export" title="各ブランチの先頭・全部の版・履歴 (CHANGES.md) を平文のファイルで書き出す">ブランチを書き出す (zip)</button></div>
    <div id="br-diff"></div>
    <h3>履歴 (${E(r.current)})</h3>
    <table id="br-log"><tr><th>版</th><th>日時</th><th>変更理由</th><th>作成者</th><th></th></tr>${repoLog(r).map((c) => `<tr><td><code>${E(c.id)}</code>${c.parents.length > 1 ? ' <span class="chip">マージ</span>' : ''}</td><td>${short(c.at)}</td><td>${E(c.reason)}${c.verify ? ` <span class="muted">(形の検証: ${E(c.verify.shape)}${c.verify.errors !== undefined ? ` / 検図 エラー ${c.verify.errors}・警告 ${c.verify.warns}` : ''})</span>` : ''}</td><td>${E(c.author || '')}</td><td><button data-bact="diff" data-id="${E(c.id)}" title="この版 → 今の入力欄の内容">この版との差分</button> <button data-bact="from" data-id="${E(c.id)}">この版から新しいブランチ</button></td></tr>`).join('')}</table>`;
  brLabel();
  if (r.merging && !confs.length) brVerify();
}
/* 版の比較 (4-3): どの項目が変わったか (YAML) と、形の差 (計算エンジンの A−B・B−A。 機械部品のみ) */
let lastDiff = null;
const modelOfSpec = (spec) => { let m = parseMech(spec); if (!m.features) m = featuresFromLegacy(m); return kernelModelOf(solidsOf(m)); };
const fv = (v) => (v < 10 ? v.toFixed(3) : v.toFixed(1));
async function brShowDiff(aText, bText, label) {
  const box = $('br-diff');
  box.innerHTML = `<h3>差分: ${E(label)}</h3><p class="muted" id="br-diff-wait">計算中…</p>`;
  lastDiff = null;
  let a, b;
  try { a = loadSpec(aText); b = loadSpec(bText); } catch (err) { box.innerHTML = `<h3>差分: ${E(label)}</h3><p class="warn-text">YAML を読めないため、形の差は出せません (${E(String(err.message).split('\n')[0])})。 行の差: ${(() => { const d = lineDiffStat(aText, bText); return `+${d.added} / −${d.removed} 行`; })()}</p>`; return; }
  const ch = specChanges(a, b), ls = lineDiffStat(aText, bText), kindJa = { added: '追加', removed: '削除', changed: '変更' };
  let html = `<h3>差分: ${E(label)}</h3><p>行の差: <b>+${ls.added} / −${ls.removed}</b> 行</p>`;
  html += `<table id="br-diff-items"><tr><th>項目</th><th>変更</th></tr>${ch.project.map((x) => `<tr><td>project.${E(x.key)}</td><td>${E(String(x.from === undefined ? '(なし)' : x.from))} → ${E(String(x.to === undefined ? '(なし)' : x.to))}</td></tr>`).join('')}${ch.features.map((x) => `<tr><td>${E(x.group === '本体' ? '' : x.group + ' / ')}${E(x.kind)} <code>${E(x.ref)}</code></td><td>${kindJa[x.change]}</td></tr>`).join('')}${!ch.project.length && !ch.features.length ? '<tr><td colspan="2" class="muted">項目の違いはありません</td></tr>' : ''}</table>`;
  if (slot !== 'mechanical') { box.innerHTML = html + '<p class="muted">3D の差分は、機械部品だけです (建築は、項目と行の差を表示します)。</p>'; return; }
  if (Kernel.state.phase !== 'ready') { box.innerHTML = html + `<p class="muted">計算エンジンが使えないため、形の差は出せません。</p>`; return; }
  try {
    const res = await Kernel.call('diffModels', { a: modelOfSpec(a), b: modelOfSpec(b) });
    lastDiff = res;
    const st = { same: '差なし', changed: '変更', added: '追加された部品', removed: '削除された部品' };
    html += `<table id="br-diff-parts"><tr><th>部品</th><th>状態</th><th>体積 (mm³)</th><th>除去 (a−b)</th><th>追加 (b−a)</th><th>外形 (mm)</th><th>面の数</th></tr>${res.parts.map((x) => {
      const sz = (i) => (i ? i.bbox[1].map((v, k) => v - i.bbox[0][k]).map(fv).join(' × ') : '—');
      return `<tr data-part="${E(x.key)}"><td>${E(x.name)}</td><td>${st[x.status]}</td><td>${x.a ? fv(x.a.volume) : '—'} → ${x.b ? fv(x.b.volume) : '—'}</td><td>${x.removed ? fv(x.removed.volume) : '0'}</td><td>${x.added ? fv(x.added.volume) : '0'}</td><td>${sz(x.a)} → ${sz(x.b)}</td><td>${x.a ? x.a.faces : '—'} → ${x.b ? x.b.faces : '—'}</td></tr>`;
    }).join('')}</table><p><button data-bact="diff3d" id="br-diff3d">3D で見る (灰=共通 / 赤=除去 / 緑=追加)</button> <span class="muted">1e-6 mm³ 未満の差は「差なし」とします。</span></p>`;
  } catch (err) { html += `<p class="warn-text">形の差を計算できません: ${E(err.message || err)}</p>`; }
  box.innerHTML = html;
}
function brShow3d() {
  if (!lastDiff) return;
  const mk = (m, color, tag, name) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(m.vertices, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(m.normals, 3)); geo.setIndex(m.triangles); return { geo, color, name: `${tag}: ${name}`, csg: false }; };
  const meshes = [];
  lastDiff.parts.forEach((x) => { if (x.common && x.common.mesh) meshes.push(mk(x.common.mesh, 0x9fb0c3, '共通', x.name)); if (x.removed && x.removed.mesh) meshes.push(mk(x.removed.mesh, 0xef4444, '除去', x.name)); if (x.added && x.added.mesh) meshes.push(mk(x.added.mesh, 0x22c55e, '追加', x.name)); });
  brDlg.close(); fitNext = true;
  if (view3d(meshes, 'diff3d:' + Date.now())) statusEl.textContent = '3D 差分: 灰=共通 / 赤=除去 (もとにあって無くなった) / 緑=追加 — 入力欄を編集するか、工程のボタンを押すと通常の表示に戻ります';
}
/* マージ後の検証 (4-4): 形 (期待される形との比較) と、検図 (エラー・警告の数) */
async function brVerify() {
  const r = repoOf();
  if (!r || !r.merging) return;
  const box = $('br-verify'), mg = r.merging, merged = ed.value;
  if (box) box.innerHTML = '<span class="muted">マージ後の検証中…</span>';
  const res = { shape: 'skipped', diff: 0, parts: [], errors: undefined, warns: undefined, at: new Date().toISOString() };
  for (let i = 0; i < 400 && wf && wf.drawings && wf.drawings.some((x) => x.d.state === 'pending'); i++) await new Promise((q) => setTimeout(q, 30));
  if (wf && !errBox.textContent) { res.errors = errorsOf().length; res.warns = warnsOf().length; }
  try {
    if (slot !== 'mechanical') res.note = '形の検証は機械部品のみ';
    else if (Kernel.state.phase !== 'ready') res.note = '計算エンジンが使えないため、形は検証していません';
    else if (errBox.textContent) { res.shape = 'error'; res.note = 'YAML にエラーがあるため、形は検証できません'; }
    else {
      const baseId = repoMergeBase(r, r.branches[r.current], mg.theirs), spec = (t) => loadSpec(t);
      const v = await Kernel.call('verifyMerge', { base: modelOfSpec(spec(r.commits[baseId].text)), ours: modelOfSpec(spec(repoHead(r).text)), theirs: modelOfSpec(spec(r.commits[mg.theirs].text)), merged: modelOfSpec(spec(merged)) });
      res.parts = v.parts; res.diff = v.parts.reduce((t, x) => t + x.diff, 0);
      res.shape = v.parts.every((x) => x.ok && x.valid) ? 'ok' : 'mismatch';
    }
  } catch (err) { res.shape = 'error'; res.note = String(err.message || err); }
  if (!repoOf() || !repoOf().merging || ed.value !== merged) return; // 検証の間に、編集や中止があった
  mg.verify = { shape: res.shape, diff: res.diff, errors: res.errors, warns: res.warns, at: res.at };
  persist();
  const box2 = $('br-verify');
  if (!box2) return;
  const chip = res.shape === 'ok' ? '<span class="chip ok" id="br-vshape">形の検証: 一致</span>' : res.shape === 'mismatch' ? '<span class="chip ng" id="br-vshape">形の検証: 不一致 (意味上の衝突の疑い)</span>' : `<span class="chip warn" id="br-vshape">形の検証: ${res.shape === 'error' ? 'できません' : '省略'}</span>`;
  box2.innerHTML = `${chip} ${res.errors !== undefined ? `<span class="chip ${res.errors ? 'ng' : 'ok'}" id="br-vrules">検図: エラー ${res.errors} / 警告 ${res.warns}</span>` : ''} ${res.note ? `<span class="muted">${E(res.note)}</span>` : ''}
    ${res.parts.length ? `<table id="br-vparts"><tr><th>部品</th><th>期待される体積</th><th>マージ結果</th><th>形の差 (mm³)</th><th>判定</th></tr>${res.parts.map((x) => `<tr><td>${E(x.name)}</td><td>${x.expected === null ? '—' : fv(x.expected)}</td><td>${fv(x.merged)}</td><td>${x.kind === 'structure' ? '—' : fv(x.diff)}</td><td>${x.ok && x.valid ? '一致' : `不一致${x.valid ? '' : ' (形が不正)'}${x.note ? ' ' + E(x.note) : ''}`}</td></tr>`).join('')}</table>` : ''}
    ${res.shape === 'mismatch' ? '<p class="warn-text">文章としては衝突していませんが、形の上では 2 つの変更が独立ではありません。 「差分」の 3D 表示で確かめてから確定してください (確定はできます。 結果は版の記録に残ります)。</p>' : ''}`;
}
function brLoad(text) { ed.value = text; texts[slot] = text; fitNext = true; step = 1; setError(''); run(); persist(); }
brDlg.addEventListener('click', (e) => {
  const t = e.target.closest('button');
  if (!t) return;
  brErr('');
  try {
    const r = brEnsure();
    if (t.id === 'br-commit') {
      if (findConflicts(ed.value).length) throw new Error('競合が残っています。 解決してから確定してください');
      repoCommit(r, ed.value, $('br-reason').value, ($('br-author').value || '').trim(), new Date().toISOString(), r.merging ? [r.branches[r.merging.name] || r.merging.theirs] : [], r.merging && r.merging.verify ? { verify: r.merging.verify } : null);
      r.merging = null; texts[slot] = ed.value; persist();
    } else if (t.id === 'br-create') {
      if (r.merging) throw new Error('マージ中です。 確定するか、マージをやめてからブランチを作ってください');
      repoCreateBranch(r, $('br-new').value); persist();
    } else if (t.dataset.bact === 'merge') {
      if (repoDirty(r, ed.value)) throw new Error('未保存の変更があります。 先に「版を保存」してからマージしてください');
      const plan = repoMergePlan(r, t.dataset.name);
      if (plan.kind === 'same') throw new Error(`「${t.dataset.name}」の内容は、すでにこのブランチに入っています`);
      if (plan.kind === 'ff') { r.branches[r.current] = plan.theirs; brLoad(plan.text); brErr(`早送り: 「${t.dataset.name}」の先頭の版に進めました`); }
      else { r.merging = { name: t.dataset.name, theirs: plan.theirs }; brLoad(plan.text); brErr(plan.conflicts ? `競合が ${plan.conflicts} 件あります。 解決してから確定してください` : '競合はありません。 入力欄の内容を確かめて、変更理由を書いて確定してください'); }
    } else if (t.dataset.bact === 'diff' || t.dataset.bact === 'diffb') {
      const cm = t.dataset.bact === 'diff' ? r.commits[t.dataset.id] : repoHead(r, t.dataset.name);
      const fromYaml = t.dataset.bact === 'diff';
      brShowDiff(fromYaml ? cm.text : ed.value, fromYaml ? ed.value : cm.text, fromYaml ? `版 ${cm.id} → 今の入力欄` : `今の入力欄 → ブランチ「${t.dataset.name}」の先頭`);
      return;
    } else if (t.dataset.bact === 'diff3d') { brShow3d(); return;
    } else if (t.id === 'br-export') {
      saveBlob(`${nameBase()}_branches.zip`, makeZip(repoExportFiles(r))); return;
    } else if (t.dataset.bact === 'resolve') {
      brLoad(resolveConflict(ed.value, +t.dataset.i, t.dataset.how));
    } else if (t.dataset.bact === 'abort') {
      brLoad(repoHead(r).text); r.merging = null; persist();
    } else if (t.dataset.bact === 'switch') {
      if (r.merging) throw new Error('マージ中です。 確定するか、マージをやめてから切り替えてください');
      brLoad(repoCheckout(r, t.dataset.name, ed.value, $('br-discard').checked));
    } else if (t.dataset.bact === 'delete') {
      repoDeleteBranch(r, t.dataset.name); persist();
    } else if (t.dataset.bact === 'from') {
      const c = r.commits[t.dataset.id];
      if (r.merging) throw new Error('マージ中です。 確定するか、マージをやめてからブランチを作ってください');
      if (repoDirty(r, ed.value) && !$('br-discard').checked) throw new Error('未保存の変更があります。 先に「版を保存」するか、「未保存の変更を捨てて切り替える」を選んでください');
      repoCreateBranch(r, $('br-new').value, c.id);
      brLoad(c.text);
    } else if (t.id === 'br-close') { brDlg.close(); return; } else return;
  } catch (err) { brErr(err.message); }
  brRender();
});
$('branch-open').addEventListener('click', () => { texts[slot] = ed.value; brRender(); brErr(''); brDlg.showModal(); });
ed.addEventListener('input', brLabel);
brLabel();

window.__cad = {
  get lastCopied() { return lastCopied; },
  kernel: Kernel,
  get repos() { return store.repos; }, repoApi: { repoReasonsSince, repoExportFiles, repoInit, repoCommit, repoCreateBranch, modelOfText: (t) => modelOfSpec(loadSpec(t)), specChanges, featureItems, lineDiffStat, diff3Merge, mergeMarked, findConflicts, resolveConflict, repoMergePlan, repoMergeBase, repoCheckout, repoDeleteBranch, repoLog, repoHead, repoDirty, repoAncestors, repoValid, branchNameError },
  run, goStep, kernelExport, interferenceFor, floatingParts,
  // 干渉の計算が終わるまで待つ (テスト用)
  settled: async () => { for (let i = 0; i < 2000 && wf && ((wf.interference && wf.interference.state === 'pending') || (wf.drawings && wf.drawings.some((x) => x.d.state === 'pending'))); i++) await new Promise((r) => setTimeout(r, 30)); }, kernelModelOf, get cur() { return cur; }, get wf() { return wf; }, store, toDXF, toDXFText, dxfUnencodable, dxfSjisText, DXF_FORMATS, toSTL, makeZip, sheetSVG,
  parseMech, holeSteps, parseFeatures, expandMech, expandedText, featureParts, FACE_NAMES, solidsOf, buildDrawing, sectionFor, buildSectionDrawing, collinearReduce, parseSections, build3dMech, conformPolys, buildScene, buildWorkflow, stepHeader, toIFC, jsyaml, hashSpec, SAMPLES_JA, namesMarkdown, cmdHelp, NAME_TITLES, NAME_SECTIONS, normalizeSpec, loadSpec, translateNames, inputNotices, NAME_TABLES, NAME_GRAPH, parseCommand, cyRun, cmdSession, cmdExec, cmdUndo, cmdRedo, cyChangedLines, cmdNormalize, CMD_NAMES, CMD_COLS, CMD_OUT, CMD_KIND, CMD_VERBS, CMD_WORDS, CMD_KIND_TABLE, CMD_TABLES, cmdColsOf,
  samples: { single: SAMPLES.mechanical, assembly: SAMPLE_ASM, shape: SAMPLE_FEAT, holes: SAMPLE_HOLES, sketch: SAMPLE_SK, arch: SAMPLES.architecture },
};
