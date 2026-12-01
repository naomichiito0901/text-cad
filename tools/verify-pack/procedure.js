// 確認手順書 (手順書.md) を、expected.json (解析式で求めた期待値) と、アプリが選んだ縮尺から作る。
const { CASES } = require('./cases');
const f2 = (v) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/,/g, '');
const bb = (b) => `x ${b[0][0]} 〜 ${b[1][0]} / y ${b[0][1]} 〜 ${b[1][1]} / z ${b[0][2]} 〜 ${b[1][2]}`;
const scaleOf = (d) => (d.scale >= 1 ? `${d.scale}:1` : `1:${+(1 / d.scale).toFixed(3)}`);

function procedure(E, M) {
  const L = [];
  const P = (...a) => L.push(...a);
  P('# 実 CAD での確認手順 (STEP・DXF・IFC)', '',
    '> メニューの名前は、FreeCAD のバージョンと言語で少し違います。英語名も添えています。 手順の **STEP・IFC・DXF の確認は、FreeCAD 1.1.4 (macOS) で人が一度通して確かめました** (そのとき分かった FreeCAD の挙動を、各節の「注意」に書いています)。 LibreCAD は、Mac では配布が止まっていて入れられない場合があるため、**使える場合だけの補助**です (第 8 節)。 手順どおりに進められない箇所があれば、その箇所も記録してください。', '',
    'このパックは、「テキスト → CAD」が出力する STEP・DXF・IFC を、**FreeCAD で開いて** (DXF は LibreCAD でも可)、体積・寸法・個数が期待値どおりかを人の目で確かめるためのものです。',
    '期待値は、アプリの計算エンジンを使わず、**解析式 (手計算できる式)** で求めています (`expected.json`)。アプリの出力を、アプリとは別の道具 (CAD) と別の方法 (解析式) で確かめる、という作りです。', '',
    '## 1. パックの中身', '',
    '| フォルダ | 内容 | ファイル |', '|---|---|---|');
  CASES.forEach((c) => {
    const e = E[c.id], m = M[c.id];
    const files = e.kind === 'mech' ? `\`${c.id}_AP242.step\` / \`${c.id}_AP214.step\` / DXF ${m.drawings.length} 枚 (R2010 と R12)` : `\`${c.id}.ifc\` / DXF ${m.drawings.length} 枚 (R2010 と R12)`;
    P(`| \`${c.id}/\` | ${c.title} | ${files} / \`${c.id}.yaml\` (入力) |`);
  });
  P('', '- `expected.json`: 期待値 (体積・表面積・外形・IFC の個数)。 `measured-by-app.json`: アプリが出力時に計測した値 (参考。期待値ではありません)。',
    '- STEP は 2 種類 (AP242 = 標準、AP214 = 古い CAD 向け) です。**同じ形が同じ値で開けること**を確かめます。',
    '- DXF は **2 つの形式** で出しています。 `*.dxf` は **R2010 (AC1024、UTF-8。標準)**、`*_R12.dxf` は **R12 (AC1009、旧 CAD 互換。日本語環境向け。`$DWGCODEPAGE ANSI_932` の Shift_JIS)** です。 どちらも単位 mm・用紙の大きさ (A3 なら 420 × 297) どおりに描いています。寸法は **線と文字** で描いています (DXF の DIMENSION 図形ではありません)。縮尺があるときは、図形の長さ = 実寸 × 縮尺で、寸法の文字は実寸です。',
    '- IFC は IFC4 です。建築 (`6_arch`) だけで出力されます。機械部品には IFC はありません。', '',
    '## 2. 合格の基準 (共通)', '',
    '| 項目 | 基準 |', '|---|---|',
    '| STEP が開ける・形が有効 | 読み込みでエラーが出ない。FreeCAD の「形状チェック」で問題なし |',
    '| 立体の数 | 各ケースの表のとおり |',
    '| 体積・表面積 | 期待値との相対差が **0.01% (1e-4) 以内** |',
    '| 外形 (バウンディングボックス) | 期待値と ±0.001 mm 以内 |',
    '| AP242 と AP214 | 両方とも開け、値が同じ |',
    '| DXF (R2010・R12 の両方) | 開ける。レイヤ・線種・文字 (φ の記号・日本語を含む) が崩れない。用紙の外形が期待どおり。 `\\U+` が文字として見えない |',
    '| IFC | 開ける。壁・扉・窓・室の個数と、室の床面積が期待値どおり。要素の名前が具体的 (外壁 南・D1・W1 など) |', '',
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
    '4b. **部品の名前**: STEP の部品名は「ASCII の識別名 + 日本語名」(例: `A1_plate ベースプレート (A1)`) で出力しています。 **FreeCAD は、STEP の日本語 (`\\X2\\…\\X0\\` という標準の書き方) を日本語に戻さず、そのまま表示します** (FreeCAD 1.1.4 で確認)。 そのため、ツリーには `A1_plate \\X2\\…\\X0\\ (A1)` のように見え、**先頭の ASCII の識別名で部品を見分けます**。 日本語名を読めるのは、`\\X2\\` を日本語に戻す CAD です (SOLIDWORKS など。 未確認)。',
    '5. `*_AP214.step` も同じ手順で開き、AP242 と同じ値になることを確かめます。 FreeCAD が古くて AP242 を開けない場合は、そのこと (FreeCAD のバージョンと、出たメッセージ) を記録してください。AP214 だけ開ければ、古い CAD 向けとしては合格です。', '',
    '## 4. FreeCAD で DXF を確認する', '',
    '**先に設定します** (編集 → 設定 / macOS は FreeCAD → 設定):',
    '- **Import-Export → DXF → 「テキストと寸法をインポート」(Import texts and dimensions) を ON** にします。 初期値は OFF で、OFF のままだと文字 (寸法の数字・表題欄) が一切出ません (FreeCAD 1.1.4 で確認)。',
    '- **Draft → テキストと寸法 → フォント (Font family) を、日本語対応のフォント** にします (macOS なら `Hiragino Sans`、Windows なら `Yu Gothic` / `MS Gothic`)。 日本語対応でないフォントのままだと、日本語だけが空白になります (確認済み)。',
    '- 設定を変えたあとは、**DXF を開き直します**。',
    '',
    '手順:',
    '1. **ファイル → 開く** で `*.dxf` を開きます。 開くときに警告が出たら、記録してください。',
    '2. **レイヤ**: ツリーの「レイヤー」(Layers) を開き、次のレイヤが並ぶこと (図面の種類により一部のみ): `OUTLINE` (外形線)・`HIDDEN` (隠れ線・破線)・`CENTER` (中心線・一点鎖線)・`DIM` (寸法)・`TEXT` (文字)・`FRAME` (図枠)・`TBLOCK` (表題欄)・`THREAD` (ねじの谷の線)。 建築は `WALL`・`DOOR`・`WINDOW` も出ます。',
    '3. **線種・色**: `HIDDEN` は破線、`CENTER` は一点鎖線 (FreeCAD では赤の線で出る場合があります)、`DIM` は緑で表示されること。',
    '4. **用紙**: 図枠 (`FRAME`) の外側が用紙の大きさになっていること。 Python コンソール (表示 → パネル → Python コンソール) に次を貼り付けると、全体の大きさと文字の数・文字の一覧が出ます。',
    '',
    '```python',
    'import FreeCAD as App',
    'doc = App.ActiveDocument',
    'xs, ys, texts = [], [], []',
    'for o in doc.Objects:',
    '    s = getattr(o, "Shape", None)',
    '    if s is not None and not s.isNull() and s.BoundBox.isValid():',
    '        xs += [s.BoundBox.XMin, s.BoundBox.XMax]; ys += [s.BoundBox.YMin, s.BoundBox.YMax]',
    '    t = getattr(o, "Text", None)',
    '    if t: texts.append(" / ".join(t) if isinstance(t, (list, tuple)) else str(t))',
    'print("全体の大きさ: %.1f x %.1f" % (max(xs) - min(xs), max(ys) - min(ys)))',
    'print("文字の数:", len(texts))',
    'for t in texts: print(t)',
    '```',
    '',
    '   (文字の数が 0 なら、上の「テキストと寸法をインポート」が OFF です。 この貼り付けのコードは FreeCAD の Python 版により動かないことがあります。 そのときは、目で見て確かめてください。)',
    '5. **寸法と縮尺**: 寸法の文字 (下の表) が、対応する線のそばに表示されること。 図面の寸法線の長さを **計測 (Std Measure / 測定ツール)** で測り、**文字の値 × 縮尺** (下の表) に等しいこと。',
    '6. **文字**: `φ` (直径) などの記号と、**日本語** (表題欄の「図名」「図番」「材質」など、注記、室名) が表示されること。 表題欄に、案件名・図番・材質・作成者が出ること。',
    '7. **R2010 と R12 の違い (どちらも FreeCAD で開いて比べます)**:',
    '   - `*.dxf` (R2010、UTF-8): **FreeCAD でフォントを日本語対応 (例: Hiragino Sans) にすれば、日本語も読めます**。 標準はこちらです。',
    '   - `*_R12.dxf` (R12、Shift_JIS): **日本語環境の古い CAD 向け**です。 FreeCAD は `$DWGCODEPAGE ANSI_932` を見て Shift_JIS として読みます (FreeCAD の公開ソースで確認。実機は今回確認)。 Shift_JIS に無い文字は `?` になり、検図に警告 (W25) が出ます。 日本語以外の言語設定の CAD では、化けることがあります。',
    '   - 古い方式 (`\\U+XXXX` で日本語を書く) は、**もう使っていません** (FreeCAD は戻さないため)。 `\\U+` が見えたら出力の誤りです。',
    '',     '## 5. FreeCAD で IFC を確認する (建築)', '',
    '1. **ファイル → 開く** で `6_arch.ifc` を開きます (ifcopenshell が同梱された配布版)。',
    '2. **注意 (FreeCAD の挙動)**: FreeCAD 1.1.4 は、IFC 全体を **IfcProject 1 個のオブジェクト** (名前 = 案件名「小住宅 平面計画」) として開き、**壁・扉・窓の名前はツリーに出しません** (確認済み)。 ツリーに案件名 1 つだけが出るのが正しい動作で、アプリの出力の誤りではありません。',
    '3. **個数と名前は、Python コンソールで確認します** (次を貼り付けます。`パス` は IFC の場所に書き換えます)。',
    '',
    '```python',
    'import ifcopenshell',
    'f = ifcopenshell.open("パス/6_arch.ifc")',
    'for t in ["IfcWall", "IfcDoor", "IfcWindow", "IfcSpace", "IfcSlab", "IfcOpeningElement"]:',
    '    print(t, len(f.by_type(t)))',
    'for e in f.by_type("IfcProduct"):',
    '    print(e.is_a(), "|", e.Name, "|", e.ObjectType, "|", e.Description, "|", getattr(e, "Tag", None))',
    '```',
    '',
    '   壁 5 (外壁 南・東・北・西 と 間仕切り 1)・扉 2 (D1・D2)・窓 3 (W1〜W3)・室 2 (R1・R2)・床 1・開口 5 が出て、それぞれ名前・種類 (ObjectType)・説明 (Description)・Tag が付いていること。',
    '4. 3D の確認: 3D ビューで、立体が 11 個 (壁 5・扉 2・窓 3・床 1) あり、外壁 6 m × 4 m、壁厚 0.2 m、高さ 2.4 m、中央に間仕切り (x = 3 m) があること。 壁の体積は、開口 (扉・窓) を差し引いた値が理論値と一致すること。',
    '5. 室の面積: 室 `R1` (リビング) と `R2` (洋室) の床面積が、それぞれ **10.64 ㎡** (内法 2.8 m × 3.8 m) であること (壁の位置から計算して一致することを確認済み)。 IFC の Qto_SpaceBaseQuantities の NetFloorArea にも同じ値が入っています。', '',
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
    m.drawings.forEach((d) => P(`| \`${d.file}\` / \`${d.fileR12}\` | ${d.label} | ${d.paper} | ${scaleOf(d)} |`));
    if (e.dxf_main_texts.length) P('', `主な寸法の文字 (最初の図面に出ていること): ${e.dxf_main_texts.map((t) => `\`${t}\``).join(' ')}`);
    if (e.note) P('', `注: ${e.note}`);
    P('');
  });
  P('## 7. 結果の記録', '',
    '使った道具のバージョンと、結果を記録してください (FreeCAD: ヘルプ → FreeCAD について)。', '',
    '| 項目 | 結果 (○ / × / 値) | メモ (メッセージ・気づいたこと) |', '|---|---|---|',
    '| FreeCAD のバージョン | | |', '| 「テキストと寸法をインポート」を ON にした・日本語フォントを選んだ | | |');
  CASES.filter((c) => E[c.id].kind === 'mech').forEach((c) => P(`| ${c.id}: AP242 を開ける・値が一致 | | |`, `| ${c.id}: AP214 を開ける・値が一致 | | |`));
  CASES.forEach((c) => P(`| ${c.id}: DXF R2010 (レイヤ・線種・寸法・文字) | | |`, `| ${c.id}: DXF R12 (同上) | | |`));
  P('| 6_arch: IFC (個数・名前・室の面積) | | |', '',
    '× や、値が合わないものがあったときは、**ケース名・使った道具とバージョン・見えたもの (スクリーンショット)** を添えて知らせてください。 原因 (出力側か、CAD 側の読み込みの違いか) をこのパックで切り分けられます (`measured-by-app.json` と `expected.json` の比較、`tests/validate9.py` が OpenCascade・ezdxf・ifcopenshell で同じ確認を機械的に行っています)。', '');
  return L.join('\n');
}
module.exports = { procedure };
