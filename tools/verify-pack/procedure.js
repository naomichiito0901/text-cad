// 確認手順書 (手順書.md) を、expected.json (解析式で求めた期待値) と、アプリが選んだ縮尺から作る。
const { CASES } = require('./cases');
const f2 = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/,/g, '');
const bb = (b) => `x ${b[0][0]} 〜 ${b[1][0]} / y ${b[0][1]} 〜 ${b[1][1]} / z ${b[0][2]} 〜 ${b[1][2]}`;
const scaleOf = (d) => (d.scale >= 1 ? `${d.scale}:1` : `1:${+(1 / d.scale).toFixed(3)}`);

function procedure(E, M) {
  const L = [];
  const P = (...a) => L.push(...a);
  P('# 実 CAD での確認手順 (STEP・DXF・IFC)', '',
    '> メニューの名前は、FreeCAD・LibreCAD のバージョンと言語で少し違います。英語名も添えています。 この手順は、**まだ人が FreeCAD・LibreCAD で通して確かめていません** (アプリ側の確認は OpenCascade・ezdxf・ifcopenshell で済んでいます)。 手順どおりに進められない箇所があれば、その箇所も記録してください。', '',
    'このパックは、「テキスト → CAD」が出力する STEP・DXF・IFC を、**FreeCAD と LibreCAD で開いて**、体積・寸法・個数が期待値どおりかを人の目で確かめるためのものです。',
    '期待値は、アプリの計算エンジンを使わず、**解析式 (手計算できる式)** で求めています (`expected.json`)。アプリの出力を、アプリとは別の道具 (CAD) と別の方法 (解析式) で確かめる、という作りです。', '',
    '## 1. パックの中身', '',
    '| フォルダ | 内容 | ファイル |', '|---|---|---|');
  CASES.forEach((c) => {
    const e = E[c.id], m = M[c.id];
    const files = e.kind === 'mech' ? `\`${c.id}_AP242.step\` / \`${c.id}_AP214.step\` / DXF ${m.drawings.length} 枚` : `\`${c.id}.ifc\` / DXF ${m.drawings.length} 枚`;
    P(`| \`${c.id}/\` | ${c.title} | ${files} / \`${c.id}.yaml\` (入力) |`);
  });
  P('', '- `expected.json`: 期待値 (体積・表面積・外形・IFC の個数)。 `measured-by-app.json`: アプリが出力時に計測した値 (参考。期待値ではありません)。',
    '- STEP は 2 種類 (AP242 = 標準、AP214 = 古い CAD 向け) です。**同じ形が同じ値で開けること**を確かめます。',
    '- DXF は R12 形式 (AC1009)・単位 mm・用紙の大きさ (A3 なら 420 × 297) どおりに描いています。寸法は **線と文字** で描いています (DXF の DIMENSION 図形ではありません)。縮尺があるときは、図形の長さ = 実寸 × 縮尺で、寸法の文字は実寸です。',
    '- IFC は IFC4 です。建築 (`6_arch`) だけで出力されます。機械部品には IFC はありません。', '',
    '## 2. 合格の基準 (共通)', '',
    '| 項目 | 基準 |', '|---|---|',
    '| STEP が開ける・形が有効 | 読み込みでエラーが出ない。FreeCAD の「形状チェック」で問題なし |',
    '| 立体の数 | 各ケースの表のとおり |',
    '| 体積・表面積 | 期待値との相対差が **0.01% (1e-4) 以内** |',
    '| 外形 (バウンディングボックス) | 期待値と ±0.001 mm 以内 |',
    '| AP242 と AP214 | 両方とも開け、値が同じ |',
    '| DXF | 開ける。レイヤ・線種・文字 (φ の記号を含む) が崩れない。用紙の外形が期待どおり |',
    '| IFC | 開ける。壁・扉・窓・室の個数と、室の床面積が期待値どおり |', '',
    '## 3. FreeCAD で STEP を確認する', '',
    '1. FreeCAD を起動し、**メニュー ファイル → 開く** で `*_AP242.step` を開きます (開いたあと、ツリーに部品ができます)。',
    '2. 表示メニュー → パネル → **Python コンソール** を開き、次を貼り付けて Enter を押します。',
    '',
    '```python',
    'import FreeCAD as App',
    'tot_v = 0.0',
    'for o in App.ActiveDocument.Objects:',
    '    s = getattr(o, "Shape", None)',
    '    if s is None or s.isNull() or not s.Solids:',
    '        continue',
    '    for sol in s.Solids:',
    '        b = sol.BoundBox',
    '        print(o.Label, "| 体積 %.3f | 表面積 %.3f | 有効 %s | x %.3f〜%.3f y %.3f〜%.3f z %.3f〜%.3f" % (sol.Volume, sol.Area, sol.isValid(), b.XMin, b.XMax, b.YMin, b.YMax, b.ZMin, b.ZMax))',
    '        tot_v += sol.Volume',
    'print("立体の合計体積 %.3f" % tot_v)',
    '```',
    '',
    '3. 出た値を、下の各ケースの表と照らし合わせます (体積・表面積は 0.01% 以内)。部品が複数ある組立は、立体 1 つにつき 1 行出ます。',
    '4. 目で見る確認: 3D ビューで、穴・面取り・フィレット・座ぐりが表の説明どおりに見えること。**Part ワークベンチ → Part → Check geometry (形状チェック)** で、選んだ部品にエラー・警告が出ないこと。',
    '5. `*_AP214.step` も同じ手順で開き、AP242 と同じ値になることを確かめます。 FreeCAD が古くて AP242 を開けない場合は、そのこと (FreeCAD のバージョンと、出たメッセージ) を記録してください。AP214 だけ開ければ、古い CAD 向けとしては合格です。', '',
    '## 4. LibreCAD で DXF を確認する', '',
    '1. LibreCAD を起動し、**ファイル → 開く** で `*.dxf` を開きます。 開くときに警告が出たら、記録してください。',
    '2. **レイヤ**: 次のレイヤが並ぶこと (図面の種類により一部のみ): `OUTLINE` (外形線)・`HIDDEN` (隠れ線・破線)・`CENTER` (中心線・一点鎖線)・`DIM` (寸法)・`TEXT` (文字)・`FRAME` (図枠)・`TBLOCK` (表題欄)・`THREAD` (ねじの谷の線)。',
    '3. **線種**: `HIDDEN` は破線、`CENTER` は一点鎖線で表示されること。',
    '4. **用紙**: 図枠 (`FRAME`) の外側が用紙の大きさになっていること。 **Info (情報) → Distance Point to Point (2 点間の距離)** で、図枠の左下と右上を測り、A3 なら 420 × 297 mm になること。',
    '5. **寸法と縮尺**: 寸法の文字 (下の表) が、対応する線のそばに表示されること。 同じ測定で寸法線の長さを測り、**文字の値 × 縮尺** (下の表) に等しいこと。',
    '6. **文字**: `φ` (直径) `°` `±` などの記号が文字化けしていないこと。 表題欄に、案件名・図番・材質・作成者が表示されること。',
    '7. 印刷プレビューで、用紙からはみ出していないこと。', '',
    '## 5. FreeCAD で IFC を確認する (建築)', '',
    '1. **BIM ワークベンチ** (FreeCAD 0.20 以降。 ifcopenshell が同梱された配布版) に切り替え、**ファイル → 開く** で `6_arch.ifc` を開きます。',
    '2. ツリーに、壁 5・扉 2・窓 3・室 (Space) 2・床 (Slab) 1 が並ぶこと。壁には開口が 5 つ付いていること。',
    '3. 室 `R1` (リビング) と `R2` (洋室) の床面積が、それぞれ **10.64 ㎡** (内法 2.8 m × 3.8 m) であること。 室を選んで、プロパティの面積 (Area / NetFloorArea) を見ます。',
    '4. 3D ビューで、外壁 6 m × 4 m、壁厚 0.2 m、高さ 2.4 m、中央に間仕切り (x = 3 m) があること。', '',
    '## 6. ケースごとの期待値と、見る点', '');
  CASES.forEach((c) => {
    const e = E[c.id], m = M[c.id];
    P(`### ${c.id}: ${c.title}`, '');
    if (e.kind === 'mech') {
      P(`- STEP の中の立体の数: **${e.step_solids}**`, `- 外形 (全体): ${bb(e.bbox)}`, `- 干渉: ${e.interference === 0 ? 'なし' : e.interference} (アプリの検図の結果。体積 0)`, '',
        '| 立体 | 体積 (mm³) | 表面積 (mm²) |', '|---|---|---|');
      e.solids.forEach((s) => P(`| ${s.name} | ${f2(s.volume)} | ${f2(s.area)} |`));
    } else {
      P('- IFC の個数: ' + Object.entries(e.ifc).map(([k, v]) => `${k} **${v}**`).join(' / '), `- 室の床面積 (㎡): ${Object.entries(e.space_area_m2).map(([k, v]) => `${k} **${v.toFixed(2)}**`).join(' / ')}`);
    }
    P('', '| DXF | 図面 | 用紙 | 縮尺 |', '|---|---|---|---|');
    m.drawings.forEach((d) => P(`| \`${d.file}\` | ${d.label} | ${d.paper} | ${scaleOf(d)} |`));
    if (e.dxf_main_texts.length) P('', `主な寸法の文字 (最初の図面に出ていること): ${e.dxf_main_texts.map((t) => `\`${t}\``).join(' ')}`);
    if (e.note) P('', `注: ${e.note}`);
    P('');
  });
  P('## 7. 結果の記録', '',
    '使った道具のバージョンと、結果を記録してください (FreeCAD: ヘルプ → FreeCAD について。 LibreCAD: ヘルプ → バージョン情報)。', '',
    '| 項目 | 結果 (○ / × / 値) | メモ (メッセージ・気づいたこと) |', '|---|---|---|',
    '| FreeCAD のバージョン | | |', '| LibreCAD のバージョン | | |');
  CASES.filter((c) => E[c.id].kind === 'mech').forEach((c) => P(`| ${c.id}: AP242 を開ける・値が一致 | | |`, `| ${c.id}: AP214 を開ける・値が一致 | | |`));
  CASES.forEach((c) => P(`| ${c.id}: DXF (レイヤ・線種・寸法・文字) | | |`));
  P('| 6_arch: IFC (個数・室の面積) | | |', '',
    '× や、値が合わないものがあったときは、**ケース名・使った道具とバージョン・見えたもの (スクリーンショット)** を添えて知らせてください。 原因 (出力側か、CAD 側の読み込みの違いか) をこのパックで切り分けられます (`measured-by-app.json` と `expected.json` の比較、`tests/validate9.py` が OpenCascade・ezdxf・ifcopenshell で同じ確認を機械的に行っています)。', '');
  return L.join('\n');
}
module.exports = { procedure };
