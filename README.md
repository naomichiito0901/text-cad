# テキスト→CAD (cad-text-app)

書式付きテキスト(YAML)を入力すると、機械部品・建築・電気回路の 2D/3D CAD と、図面・STEP/STL/IFC/DXF を生成するブラウザアプリです。
処理はすべてブラウザ内で完結し、入力データは外部に送信しません。

## ビルド

`build.py` が、同じソースと同じ計算エンジンから、配布物を 2 通り作ります(`dist/`、`dist-offline/` は Git 管理外)。

```bash
npm ci                # js-yaml / three / replicad / replicad-opencascadejs / playwright を取得
python3 build.py
```

| 出力 | 用途 | 構成 |
|---|---|---|
| `dist/` | GitHub Pages | `index.html`(約 1.1 MB)+ `kernel/`(`occt.wasm.gz` 約 6.9 MB、`occt.js`、`replicad.js`)+ `text-cad-offline.zip` |
| `dist-offline/` | フォルダ配布(オフライン)| `index.html` + `kernel-data.js`(約 10 MB)の 2 ファイル。ダブルクリックで開ける。ネット接続は不要 |

`text-cad-offline.zip` は `dist-offline/` の内容を固めたもので、Pages の「情報」からダウンロードできます。

## 計算エンジン

形状計算は OpenCascade(WebAssembly)+ replicad で行い、**Web Worker** で動かします。
WASM は外部 CDN を使わず、必ず同梱します(Web 版は `kernel/` を、オフライン版は `kernel-data.js` を読む)。
読み込み中(数秒)も YAML は編集でき、画面右上に「計算エンジン: 読み込み中 NN%」→「準備完了」と表示します。
`file://` で開く Web 版では `fetch` が使えないため、計算エンジンは読み込まれません。WASM の読み込み・初期化に失敗したとき(壊れたファイル・古いブラウザ・メモリ不足など)も同じで、機械部品は理由を表示して止まります。その案内には、使える方法 ((1) 公開サイト https://naomichiito0901.github.io/text-cad/ を開く (2) オフライン版 `text-cad-offline.zip` を展開して `index.html` を開く)を書きます(test18 で、file:// と壊れた WASM の両方を確かめています)。`dist-offline/` の版は動きます。

**3D モデルの STEP・STL は、計算エンジンの出力です**(機械部品。建築の IFC・STL は、これまでどおり 3D 表示のメッシュから作ります)。
- **部品ごとに 1 つの立体に融合**して出力します(組立では `inst` が同じ立体のまとまり、単品では全体で 1 つの部品)。板の上面に載せたボスのように、面で接しているだけの立体もつなげます。組立の部品どうしは融合しません。離れていて融合できない立体が部品にあるときは、別の立体のまま出力し、検図に警告(承認は可能)「部品「○○」に離れた立体があります」を出します。
- **STEP の形式**は、案件情報の `project:` の `step_format` で指定します(`AP242`(標準)または `AP214`。省略は AP242)。工程 1 に表示され、変えるとファイルの内容が変わるため承認は失効します。
- 日本語の名前は `\X2\…\X0\` に直します。ヘッダ(FILE_NAME)には案件の作図者などを入れます。
- 融合に失敗したときは、STEP を作れない理由(部品名つき)を表示し、STL も出力しません(旧方式の STL は 5-5 で削除しました)。納品 zip は、版の確定の前に止まります。
干渉チェック(部品どうしの共通部分の体積)も計算エンジンで求めます。読み込み中・計算中は工程 3 に「確認中」と出し、確認できるまで(計算エンジンが使えないときも)承認できません。

出力ボタン・納品 zip は、計算エンジンが読み込み中なら待ちます。計算エンジンが使えないとき(Web 版を `file://` で開いた場合など)は、STEP・STL (機械部品)は作れずエラーを表示します(旧実装の STL は 5-5 で削除しました。建築の STL は 3D 表示のメッシュから作ります)。納品 zip は、3D モデルを作れないときは、版の確定(改訂履歴への記録)をする前に止まります。

起動用 JavaScript への補正は `patches/` に差分で残しています(WASM 本体は改変しません)。詳しくは `patches/README.md`。

## features 形式の YAML (機械部品。5-1〜5-4: 書き方・面と辺の選び方・形の生成・3D 表示/STEP/干渉/断面/三面図への接続・寸法の自動記入・revolve と pattern まで)

`parts:`(箱・円柱・穴・長穴)に加えて、スケッチ → 押し出し → 切り取り・穴・フィレット・面取り、の順に書く **features** の書き方を用意しています。
**features で書いた入力は、3D 表示・STEP/STL・干渉チェック・断面図・三面図(隠れ線)・検図・承認・納品 zip まで、`parts:` と同じ流れで使えます。** 形は計算エンジンが作るため、計算エンジンが使えないとき(Web 版を `file://` で開いた場合など)は使えません(理由を表示します)。求まるまでの間は、図面・干渉を「計算中」にし、検図で承認を止めます。
**5-5: 旧い解析経路の削除。** 今の `parts:` の入力も、箱・円柱を 1 つずつ features に展開した形を、計算エンジンが作ります(3D 表示・STEP・STL・干渉・断面・三面図)。`parts:` の読み取り (書き方の確認・エラー文) と、図面の寸法・中心線・引出し線の配置 (今の `parts:` の記述から記入) は、これまでと同じです。JSCAD と、旧実装の 3D・STL・解析的な形の計算は削除しました (`THIRD_PARTY_LICENSES` からも JSCAD を外しています)。計算エンジンが使えないとき、機械部品は理由を表示して止まります。

**寸法の自動記入 (5-3b):** features の形から、`parts:` と同じ図面を作ります。全体の幅×奥行×高さ、XY 平面の四角・円のスケッチの寸法と押し出しの厚さ、上面の穴の引出し線(径・深さ・座ぐり・ねじ)、貫通する長穴、上下面の面取り・フィレットの注記、中心線、`tol:` / `finish:`(押し出しに書く。粗さ記号・公差)。今の `parts:` の 24 例を features に書き換えても、DXF・SVG が今の図面と同じになることを test29 で確かめています。
- 上の形で表せない features(polyline の輪郭、傾いた面・側面の穴、回転 など)は、全体の寸法だけを記入し、警告 **W24**(承認は可能)で「どの features の寸法を自動で入れられないか」を表示します。足りない寸法は `dim:` で足せます。
- `dim:` で寸法を追加: `dim: {from: top, to: bottom, text: "5 ±0.1", tol: ..., ref: true}`(`from` / `to` は面の指定。同じ向きの面を選ぶ。`text` を省くと実測値、`ref: true` で参考寸法 `(40)`)。向きが違う面・`to` なし・存在しない id は、候補つきのエラーになります。
**まだできないこと(次の段階):** 今の `parts:` の経路を消す整理(5-5)。組立で `parts:` の部品と `features:` の部品を混ぜること。
工程 1 の「features に展開した結果」で、今の `parts:` を features に直した例を見られます(読み取り専用。コピーできます)。

```yaml
features:                       # parts: の代わりに書く。 組立では components.<部品キー>.features:
  - sketch: {id: base, plane: XY, at: 0, origin: [0, 0], rect: [80, 50], corner_radius: 5}
  - extrude: {id: body, sketch: base, depth: 12}                    # +z へ 12
  - hole: {on: body.top, at: [15, 15], diameter: 6.6, cbore_d: 11, cbore_depth: 6.5}
  - chamfer: {edges: {of: top}, distance: 0.5}
  - cut: {sketch: {plane: XY, at: top, origin: [40, 25], slot: {width: 8, length: 28}}, direction: down, through: true}
```

| 種類 | 主な項目 |
|---|---|
| `sketch` | `id`(必須)、`plane`(XY / XZ / YZ。既定 XY)、`at`(平面の位置。数値、または面の指定。既定 0)、`origin`([x, y]。既定 [0, 0])、図形を 1 つ: `rect: [幅, 奥行]`(角が `origin`。`corner_radius` を併記可)、`circle: 直径`(中心が `origin`)、`slot: {width, length, dir}`(中心が `origin`)、`polyline: [[x, y], ...]`(閉じた図形)、`polygon: {sides, diameter}` |
| `extrude` | `sketch`(id、またはその場で書く)、`depth`、`direction`(up / down / both。既定 up)、`mode`(add / cut。既定 add)、`body`(merge = 今のボディにつなげる(既定) / new = 別のボディにする。ボディは部品の最後に融合します)、`id` |
| `cut` | `extrude` の `mode: cut`。`through: true` で貫通。`target`(切るボディの id、または all。既定は今のボディ) |
| `hole` | 今の `hole:` と同じ項目(`diameter` / `thread` / `depth` / `cbore_d` / `csk_d` / `tilt` / `fit` / `tol` など)。`on`(穴をあける面。6 つの向きのどの面にもあけられる。斜め穴 `tilt` は上向きの面だけ)、`at`(面の上の位置。面に垂直な軸以外の 2 軸を x → y → z の順に並べた [a, b]、部品の座標。上の面なら [x, y]、手前・奥の面なら [x, z]、左・右の面なら [y, z]) |
| `fillet` / `chamfer` | `edges`(辺の選び方)、`radius` / `distance`、`body`(省略時は、`edges` の面があるボディ、なければ今のボディ) |

| `revolve` | 断面 `sketch`(`plane: XZ` の `rect` か `polyline`。x が回転軸 z からの半径で 0 以上、y 方向の値が高さ z)、`angle`(度。既定 360)、`axis`(z だけ)、`center`([x, y]。回転軸の位置。既定 [0, 0])、`mode`(add / cut。cut は溝など)、`body`・`target`・`id`(extrude と同じ) |
| `pattern` | `hole` と `cut` の中に書く(単独の項目ではない)。`linear: {count, pitch: [a, b]}` (最初の 1 つを含めた個数と間隔)、`circular: {count, center: [a, b], angle}` (最初の位置を、center のまわりに反時計回りで並べる。`angle` 既定 360 = 1 周を count 等分、360 未満は両端を含めて count 等分)。座標 a・b は、`hole` では `at` と同じ(面に垂直な軸以外の 2 軸を x → y → z の順)、`cut` ではスケッチ内の座標。`cut` の `circular` は円 (`circle`) のスケッチだけ |

```yaml
features:
  - sketch: {id: b, plane: XY, rect: [100, 100]}
  - extrude: {id: body, sketch: b, depth: 10}
  - hole: {on: top, at: [70, 50], diameter: 6, through: true, pattern: {circular: {count: 6, center: [50, 50]}}}   # 6 つの穴
  - sketch: {id: p, plane: XZ, polyline: [[0, 0], [20, 0], [20, 10], [12, 10], [12, 40], [0, 40]]}
  - revolve: {id: shaft, sketch: p, body: new, center: [50, 50]}                                                       # 段付き軸
```

`revolve` を含む features は、図面には全体の寸法だけを自動で記入し、警告 W24 で知らせます(足りない寸法は `dim:` で足せます)。`pattern` の穴・長穴は、`parts:` の穴・長穴と同じように、1 つずつ寸法が入ります。

**面の名前と向き**(第三角法の図面に合わせています。図面の正面図は -y 側から、右側面図は +x 側から、上面図は +z 側から見ます)

| 名前 | 日本語の別名 | 向き(その面の外向きの法線) | 見える図 |
|---|---|---|---|
| `front` | 手前 | -y | 正面図 |
| `back` | 奥 | +y | (正面図の反対側) |
| `right` | 右 | +x | 右側面図 |
| `left` | 左 | -x | (右側面図の反対側) |
| `top` | 上 | +z | 上面図 |
| `bottom` | 下 | -z | (上面図の反対側) |

エラーの表示には、英語の名前を使います。

**面の指定**(`on` / `at` / `edges.of`)

| 書き方 | 意味 |
|---|---|
| `top` | 今のボディの、いちばん上 (+z 向き) の面。 `bottom` / `front` / `back` / `left` / `right` も同じ(日本語の別名可) |
| `body.top` | 押し出し `body` が作った形の上の面 (形が変わっても、面の位置で探し直します) |
| `body.side.a` | 多角形 (polyline) の、名前 `a` の辺の側面。 点を `{p: [x, y], name: a}` と書くと、その点から次の点への辺に名前が付きます (英数字と `_`) |
| `{normal: +z, z: 12}` | 向きと高さ。 `z` を省くと、その向きの面すべて |
| `{face: top, which: 2}` / `{normal: +z, which: 2}` | 同じ向きの面が複数の高さにあるとき、外側から数えて 2 番目の高さの面 |

**辺の選び方**(`edges`)は、次の条件を組み合わせます(すべてに当てはまる辺を選びます)。

| 条件 | 意味 |
|---|---|
| `of: top` / `of: [top, bottom]` | その面(の平面)の上にある辺。 面の指定は上の表 |
| `parallel: z` | z 方向の直線の辺 (x・y も可) |
| `type: line` / `type: circle` | 直線 / 円 |
| `radius: 5` | 半径 5 の円の辺 |
| `except: {...}` | その条件に当てはまる辺を除く (`of` / `parallel` / `type` / `radius` が使える) |
| `expect: 4` | 選ばれる本数。違えばエラー |

**選べなかったとき・決められないとき**は、エラーに候補を示します(例):
```
features の 3 番目 (hole): 面「{normal: +z, z: 99}」が見つかりません。 今のボディにある平らな面: top (z=40) / bottom (z=0) / front (y=0) / back (y=30) / left (x=0) / right (x=20)
features の 3 番目 (hole): 面「{normal: +z}」が複数の高さにあります: 1. z=20 (面積 400) / 2. z=10 (面積 1200)。 {face: {normal: +z}, which: 1} (外側から数えた番号) か、{normal: +z, z: 高さ} で 1 つに決めてください
features の 3 番目 (chamfer): edges で選ばれた辺が 0 本でした。 条件ごとの本数 (ボディの辺 12 本 → of: top: 4 本 → type: circle: 0 本) / その面の辺だけでは 4 本 (直線 4 / 円 0)
features の 3 番目 (chamfer): edges で選ばれた辺が 4 本です (expect: 6)。 選ばれた辺: 直線 4 / 円 0。 条件ごとの本数 (…)
```

**押し出しの向き**: XY 平面は +z へ、XZ 平面は +y へ(スケッチの縦が z)、YZ 平面は +x へ(スケッチの縦が z)押し出します。

**今の `parts:` との対応**(工程 1 の展開結果と同じです): `box` は、角を原点にした `rect` のスケッチ + 押し出し(`body: new`)、角 R は `corner_radius`、面取りは `chamfer`。`cylinder` は `circle` + 押し出し + 端面の `chamfer` / `fillet`。`hole` は、箱の上面への `hole`。`slot` は、貫通の `cut`。
組立の配置(`assembly:`)は、今までと同じ書き方のままです。

### 既存の出力の凍結

既存の YAML(形状ケース・サンプル・組立の 24 ケース)について、計算エンジンの出力(部品ごとの体積・表面積・面の数・立体の数)と、**全図面(断面図を含む)の DXF・SVG** を `tests/golden/legacy-v1.json.gz` に保存し、`tests/freeze.js` で、変わっていないことを毎回確かめます。
今日の日付など毎回変わる部分は除き、数値は 0.002 mm の違いまで同じとみなします(ブラウザによる丸めの差のため)。
出力を意図して変えたときだけ、`FREEZE_WRITE=1 node tests/freeze.js` で保存し直します(変えた理由を PR に書くこと)。

## ブランチ (変更理由つきの版の記録)

画面上部の「ブランチ: main」から開きます。 **ブラウザ内にだけ保存され (localStorage・案件ファイル)、外部には送信しません。**
- **版 (コミット)**: 入力欄の YAML の全文に、**変更理由 (必須)**・作成者・日時を付けて残します。 内容が先頭の版と同じときは作れません。
- **ブランチ**: 別の案を試す下書きの置き場です。 今の版から作る・切り替える・削除できます (main と今のブランチは削除できません)。 未保存の変更があるときの切り替えは、「未保存の変更を捨てて切り替える」を選ばない限り止まります。 履歴の任意の版から、新しいブランチも作れます。
- **承認・改訂 (納品) は main だけ**です。 別のブランチでは、検図の承認ボタンと納品 zip が止まります (ほかの 6 工程の動きは変わりません)。
- 記録は分野 (機械部品・建築) ごとに持ち、案件ファイルの `repos` に入ります (古い案件ファイルもそのまま開けます)。
- **マージ (4-2)**: 別のブランチを、今のブランチに取り込みます (ブランチ一覧の「このブランチを取り込む」)。 未保存の変更があるときは先に版を保存します。
  - 共通の祖先 (いちばん近いもの) を求め、**行単位の 3-way マージ (diff3)** で統合します。 コメントや書き方がそのまま残ります。
  - 取り込み済みなら知らせ、相手が自分の先にあるだけなら**早送り**します (マージの版は作りません)。
  - 競合 (同じ所・**接する行**を、内容を変えて変更した場合。 git と同じ扱い) は、入力欄に `<<<<<<<` `|||||||` `=======` `>>>>>>>` の目印で入ります。 ダイアログで「自分 / 相手 / 両方 / 両方(逆)」を選ぶか、入力欄を直接直して解決します。 競合が残っている間は確定できません。
  - 確定すると、**親が 2 つ**のマージの版 (変更理由は必須) ができます。 「マージをやめる」で、マージ前に戻ります。 マージ中は、ブランチの切替・作成はできません。
  - 限界: 行の対応は文章としての一致で決まります。 `id` のない同じ形の行 (同じ穴の記述など) が並ぶと、対応がずれることがあります (feature に `id` を付けると正確になります)。 変更の「意味」(形が重なるか) の検証は 4-4 で行います。
- **差分 (4-3)**: 履歴の「この版との差分」(その版 → 今の入力欄)、ブランチ一覧の「差分」(今の入力欄 → そのブランチの先頭) で、次を表示します。
  - **変わった項目**: project の項目と、features の項目 (`id` があれば id、なければ「種類#n 番目」で対応づけて、追加・削除・変更)。 行の差 (+n / −n 行)。
  - **形の差 (機械部品。 計算エンジンの OpenCascade)**: 部品ごと (配置の id・単品は 1 つ) に、**除去 = a−b (あったのに無くなった部分)・追加 = b−a・共通 = a∩b** の体積、体積・外形・面の数の前後、部品の追加・削除。 1e-6 mm³ 未満の差は「差なし」とします。 「3D で見る」で、灰 (共通)・赤 (除去)・緑 (追加) に色分けして表示します。
  - 精度: ブーリアン演算は幾何として厳密 (OpenCascade の許容差の範囲)。 穴径・板厚・穴の移動 (重ならない/重なる)・組立の部品の移動/削除の体積を、式 (π(r₂²−r₁²)h、円の交わりの面積など) と照合しています。 建築は、項目と行の差だけです (3D の差分は機械部品のみ)。
- **マージ後の検証 (4-4)**: マージ中 (競合なし、または解決済み) に、自動で次を表示します。
  - **形の検証 (機械部品)**: もと B・自分 O・相手 T から、期待される形 **E = (B∩O∩T) ∪ (O−B) ∪ (T−B)** (もとのうち両方が残した部分 + 各自が足した部分) を求め、文章でマージした結果 M との差 (M−E と E−M の体積の和) を部品ごとに比べます。 差が 0 なら、2 つの変更は形の上でも独立です。 0 でなければ **「意味上の衝突の疑い」**です (例: 穴径の変更と板厚の変更は、文章では衝突しませんが、貫通穴が足された層にも効くため、期待される形と一致しません)。 部品の有無 (片方が削除) も確かめます。 不一致でも確定はでき、結果は版の記録に残ります。
  - **検図の件数**: マージ結果のエラー・警告の数。
  - 結果は、確定した版の `verify` (形: ok / mismatch / skipped / error、検図の件数) に記録され、履歴と `CHANGES.md` に出ます。
- **変更理由の記録と改訂欄**: 工程 6 の改訂内容の欄の横にある「ブランチの変更理由から入れる」で、**前回の改訂のあと main に入った版の変更理由** (マージで入った枝の分も含む) を入れます (内容は直せます)。 改訂 (ボタン) を押すと、その時点が次の「前回」になります。 改訂内容は、これまでどおり図面の改訂欄に入ります。 改訂は main だけで行います。
- **書き出し**: 「ブランチを書き出す (zip)」で、`branches/<名前>.yaml` (各ブランチの先頭)・`commits/<id>.yaml` (全部の版)・`repo.json` (版のつながりと理由。 YAML 本文なし)・`CHANGES.md` (履歴・理由・検証の結果) を平文で出します。 納品 zip の中身は変えません。
- 実装: `src/branch.js` (画面に依存しない関数)・`tests/test32.js` (版・ブランチ)・`tests/test33.js` (マージ)・`tests/test34.js` (差分)・`tests/test35.js` (マージ後の検証・改訂への連携・書き出し)。

## 実 CAD での確認用パック (ステップ 6)

アプリの STEP・DXF・IFC を、**FreeCAD と LibreCAD で開いて**確かめるための zip です。公開サイトの「情報」から、`text-cad-verification-pack.zip` としてダウンロードできます(公開のたびに、CI がアプリ自身で作り直します)。

- 中身: 6 つのケース (単品・組立・形状サンプル・穴サンプル・回転体・建築) の、STEP (AP242・AP214 の両方)・DXF・IFC (建築のみ)・入力 YAML と、**手順書.md** (FreeCAD・LibreCAD で何を開き、どこを見るか。体積・表面積・外形・個数の正解の値つき)、`expected.json` (正解の値)、`measured-by-app.json` (アプリが計測した値。参考)。
- 正解の値は、アプリの計算エンジンを使わず、**解析式**で求めています (`tools/verify-pack/expected.py`。式は `tests/theory.py`)。
- 自動の確認 (`tests/validate9.py`): 同じパックを、OpenCascade (STEP の体積・表面積・外形・立体の数・スキーマ)、ezdxf (DXF の読み込み・用紙・文字)、ifcopenshell (IFC の個数・室の床面積) で読み直し、正解の値と照合します。
- **FreeCAD 1.1.4 (macOS) での確認で分かったこと** (人の確認): STEP・IFC の体積・面積・外形・個数は、すべて期待値どおり。 一方、FreeCAD は (1) STEP の日本語 (`\X2\…\X0\`) を戻さず、(2) IFC を IfcProject 1 個のオブジェクト (名前 = 案件名) として開き、(3) DXF の文字は設定「テキストと寸法をインポート」が OFF だと出さず、日本語は日本語対応フォントを選ばないと空白になり、R12 の `\U+XXXX` は戻しません。 これに合わせ、STEP の部品名は「ASCII の識別名 + 日本語名」(`A1_plate ベースプレート (A1)`)、IFC の要素名は「外壁 南」「間仕切り 1」「D1」「W1」(ObjectType・Description・Tag つき) にし、手順書を FreeCAD 中心に書き直しました。
- **DXF の形式 (`project: dxf_format`)**: 標準は **R2010** (AC1024、UTF-8。日本語はそのまま文字で書く。FreeCAD ではフォントを日本語対応 (例: Hiragino Sans) にすれば読める)。 **R12** (AC1009、旧 CAD 互換。日本語環境向け) は、`$DWGCODEPAGE ANSI_932` で **Shift_JIS (cp932)** で書き、`\U+XXXX` は使いません (FreeCAD は戻さないため)。 Shift_JIS に無い `—` `〜` `−` などは、`－` `～` `－` に置き換え (`—` → `－` は、FreeCAD での確認で、表の中の `―` (U+2015) だけが空白になったため)、それでも書けない文字は `?` にして、検図 **W25** で警告します。 形式を変えると、承認は失効します。 パックには、どちらの形式も入っています (`*.dxf` = R2010、`*_R12.dxf` = R12)。 `tests/validate9.py` が、ezdxf で両方を読み直して、全文字が元に戻ることを確かめます。
- 作り方: `python3 build.py` のあとで `node tools/verify-pack/make.js <出力フォルダ>` → `python3 tools/verify-pack/zip.py <出力フォルダ> <zip>`。 ケースは `tools/verify-pack/cases.js`、手順書の文章は `tools/verify-pack/procedure.js`。
- **FreeCAD・LibreCAD での目視の確認は、人が手順書に沿って行います**(このリポジトリの CI には FreeCAD・LibreCAD が入っていないため)。結果は手順書の「結果の記録」に書いて知らせてください。

## 公開 (GitHub Pages)

`main` への push で、GitHub Actions (`.github/workflows/pages.yml`) が「ビルド → 全テスト(Chromium・WebKit)→ Pages へ公開」を自動で実行します。テストが 1 つでも失敗すると公開されません。
初回のみ、リポジトリの Settings → Pages → Source を「GitHub Actions」にしてください。

依存の取得(`npm ci`・`pip install`・Playwright のブラウザ)は、配布元の一時的な障害(apt の 403 など)で止まらないよう、最大 3 回まで再試行します(`tools/retry.sh`)。ブラウザの導入では、テストに不要な Microsoft の apt ソース(packages.microsoft.com)も除きます(`tools/ci-install-browser.sh`)。**テストの実行は再試行しません**。テストが本当に失敗したときは、そのまま失敗にして、公開しません。

## ライセンス

- 本体: MIT (`LICENSE`)。
- 埋め込んでいるライブラリ: `THIRD_PARTY_LICENSES` に著作権表示とライセンス全文を掲載しています(画面右上の「情報」と、納品 zip の `LICENSES.txt` にも同じ内容が入ります)。
- 埋め込むライブラリを増減したときは、`tools/gen_licenses.py` の `LIBS` を更新して `python3 tools/gen_licenses.py` を実行し、`THIRD_PARTY_LICENSES` を作り直します。

## テスト (tests/)

**日付の固定:** テストの間は、ブラウザの「今日」を `2026-11-26` (UTC 正午) に固定しています (`tests/browser.js` の `FIXED_NOW`。 環境変数 `FIXED_NOW=2027-03-09T12:00:00Z` で別の日にできます)。 実行した日付に結果が左右されないためです。 固定する日は、テストの YAML や凍結データに書いてある日付 (案件の `date: 2026-11-25`、納期 `2026-12-01` など) と違う日にしてください (凍結データの `<TODAY>` の置き換えと混ざるため)。

画面操作テスト (Playwright / Chromium・WebKit) と、出力ファイルを OpenCASCADE・ezdxf・ifcopenshell で読み直す検証から成ります。
**正解データのファイルは保存しません。** 検証は、理論式との比較(体積など)と、読み込みの成否で行います。

### 前提

- Node.js(24 系)と、`npm ci` で入る `playwright`
- Python 3.12 と `pip install -r tests/requirements.txt`(`cadquery-ocp`、`ifcopenshell`、`ezdxf`、`numpy`)。リポジトリ直下の `.venv` に作ると、`run_all.sh` が自動で使います
- 先に `python3 build.py` で `dist/` と `dist-offline/` を作っておくこと

### 手元の環境構築 (macOS / Homebrew)

```bash
brew install node python@3.12
python3.12 -m venv .venv
.venv/bin/pip install -r tests/requirements.txt
npm ci
npx playwright install chromium webkit   # ブラウザ本体を取得 (初回のみ)
python3 build.py
bash tests/run_all.sh
```

### ブラウザの切り替え

画面テストは、環境変数 `BROWSER=chromium|webkit`(既定 chromium)で切り替えます。
STEP/STL/IFC/DXF の出力検証(`validate1〜4.py`)は、ブラウザに依存しないため chromium のときだけ実行します(`VALIDATE=1` で他のブラウザでも実行)。
GitHub Actions では、Chromium と WebKit の 2 つで画面テストを実行します。

**動作確認の対象:** Chrome・Edge(Chromium)、Safari(WebKit)。Firefox は動作確認の対象外です。

**WebGL:** GPU の無い環境では、WebGL を使えないことがあります。アプリは WebGL が使えるかを先に確かめ、使えない環境では 3D 表示の代わりに案内を出します(コンソールにエラーは出しません)。画面テストは WebGL のエラーを**無視しません**(2 つのブラウザとも)。3D 表示そのものは Chromium(ソフトウェア描画)と WebKit で検証し、WebGL が使えない環境での動作は、`getContext('webgl')` を無効にして再現する `test21.js` で 2 つのブラウザとも確認します。全テストを WebGL の無い環境で実行するには `NO_WEBGL=1` を付けます。

```bash
BROWSER=webkit bash tests/run_all.sh
```

### 再実行手順

出力先を環境変数 `CAD_OUT` で指定します(未指定なら `/tmp/cad-out`)。先に node のテストを実行すると、検証用の STEP/STL/zip が `CAD_OUT` に書き出されます。続いて Python の検証がそれを読み込みます。

```bash
cd tests
export CAD_OUT=/tmp/cad-out
mkdir -p $CAD_OUT
for t in test2 test5 test6 test7 test8 test9 test10 test11 test14 test15 test16 test17 test18; do
  node $t.js > $CAD_OUT/$t.log 2>&1; echo "$t: $(grep -c 'ERRORS \[\]' $CAD_OUT/$t.log)"   # 1 なら合格
done
for v in validate1 validate2 validate3 validate4 validate5; do
  python3 -I $v.py | tail -1                                                              # ALL OK: True なら合格
done
```

`tests/run_all.sh` に同じ内容をまとめています(`bash tests/run_all.sh`)。

### テスト一覧

| ファイル | 内容 |
|---|---|
| test2.js | 機械・単品: 6工程、承認、納品zip、改訂での承認失効、干渉検出、最小YAML |
| test5.js | 機械・組立: 部品図、断面図、太いピンの干渉、浮き部品、異常入力 |
| test6.js | 建築: 6工程、平面図・立面図、検図 |
| test7.js | 建築: IFC 出力、承認、納品zip、L字プラン |
| test8.js | 建築の異常系: 壁の重複、囲い漏れ、採光、扉の開き、寸法なし、不正入力 |
| test9.js | 形状拡充の STEP/STL 出力 (角R・面取り・止まり穴・座ぐり・皿穴・円柱面取り・組合せ) |
| test10.js | 形状サンプルの 6 工程 |
| test11.js | 座ぐりへのボルト干渉、入力エラーのメッセージ(約 20 ケース) |
| test14.js | ねじ穴・斜め穴・長穴の STEP/STL 出力 |
| test15.js | 穴サンプルの図面・断面図 |
| test16.js | 円柱フィレットの STEP/STL 出力と入力エラー |
| test17.js | 形状サンプルの図面・断面図 |
| validate1.py | test9 の STEP/STL を理論体積と照合 (STEP 有効性・体積・STL 水密) |
| validate2.py | test14 の STEP/STL を理論体積と照合 |
| validate3.py | test16 の STEP/STL を理論体積と照合 |
| test18.js | 計算エンジンの読み込み(オフライン版 file://・Web 版 HTTP・読み込み中の編集・Web 版を file:// で開いた場合)と、Worker での計算 |
| validate5.py | test18 が書き出したカーネル出力の STEP・STL を OpenCascade で読み直し、体積・表面積を理論式と照合 |
| test19.js | 計算エンジンの STEP・STL を全ケース(形状ケースとサンプル)で書き出す。画面の STEP・STL ダウンロードがカーネル出力であること、計算エンジンが使えないとき(STEP は作れない・STL は旧方式・納品 zip は止まる)の挙動を確認 |
| validate6.py | test19 の出力(AP242 と AP214)を OpenCascade で読み直し、有効性・立体数・面数・体積・表面積・STL の水密性を一覧にし、理論式(体積・表面積)と照合。立体の数が部品の数と一致すること、融合の前後で体積が変わらないことも確認 |
| test20.js | 干渉チェック(計算エンジンの共通部分の体積)を、手計算できる重なりの体積(箱どうし・ピンと穴・円柱の交わり・座ぐりのボルトなど)と照合。画面(工程 3)が同じ結果を使うことも確認 |
| test21.js | WebGL が使えない環境(`getContext('webgl')` を無効にして再現)で、3D 表示の案内(使えるものが分かる文言)・STEP/STL 出力・干渉結果・図面・検図と承認・納品 zip・建築の IFC が使えること。コンソールのエラーも許さない |
| ci-scripts.test.sh | CI の補助スクリプト(`tools/retry.sh`、`tools/ci-install-browser.sh`)の確認。偽の `npx` で、一時的な失敗は再試行して成功し、最後まで失敗すれば失敗になること、Microsoft の apt ソースだけを除くことを確かめる |
| test22.js | 部品ごとの融合(接している・重なっている・離れている・組立)、干渉チェックが融合しても変わらないこと、離れた立体の警告(承認は可能)、`step_format`(AP214・AP242・省略・不正値・工程 1 の表示・形式を変えると承認が失効)、融合に失敗したときの理由の表示 |
| test23.js | 断面図: 断面の面積を、立体の記述だけから高さごとに足し上げた理論値と照合 (全ケース・サンプルの約 230 断面)、ハッチ線の量が断面積と合うこと、計算エンジンが使えないときの案内と検図 (E06) での停止 |
| test24.js | 三面図の線 (隠れ線処理): 手計算できる形状 (穴・座ぐり・円柱・手前の箱に隠れる線・組立) の実線・破線の長さと円の半径を理論値と照合、図面・DXF の破線の層、計算エンジンなしの案内と検図 E06 での停止、引出し線どうしが交差しないこと |
| freeze.js | 既存 YAML の出力の凍結: 24 ケースの、計算エンジンの出力と全図面の DXF・SVG が、保存した内容と同じこと(今日の日付は除く) |
| test26.js | features: 今の `parts:` を features に展開した形 (24 ケース) が有効で、外形が解析的な記述と同じこと。組立の回転・移動で、配置した形の外形が同じこと。 features を直接書く場合の書き方・面の名前・平面の向き・理論値・エラー |
| test27.js | features の面と辺の選び方: 6 つの向きの面への穴 (止まり・貫通・座ぐり)、複数の高さにある面 (which・{normal, z})、辺の except・of の複数・expect、多角形の辺の名前 (側面)、選べなかったときのエラー表示 (候補つき)、寸法を 5 通りに変えても同じ指定で体積が理論値と一致 |
| test28.js | features の入力が、3D 表示・STEP の体積(理論値)・断面積(理論値)・干渉の体積(理論値)・検図・承認・納品 zip・承認の失効・組立(部品表・部品図)につながること。**今の `parts:` を features に書き換えた入力が、24 ケースすべてで、STEP(部品ごとの体積・表面積・面・立体)・干渉・三面図の線の長さが同じ**になること。書き方・形の誤りのエラー表示、計算エンジンがないときの案内 |
| test29.js | features の寸法の自動記入: 今の `parts:` 24 例を features に書き換えた入力の図面(33 枚)が、凍結した DXF・SVG と同じ。 polyline の全体寸法と警告 W24、`dim:` の追加寸法とエラー |
| test35.js | マージ後の検証 (4-4): 期待される形 E=(B∩O∩T)∪(O−B)∪(T−B) との比較を式で照合 (独立な変更は差 0・穴径+板厚は π(3.5²−3.3²)×2 の差で意味上の衝突を検出・変更を落とすと不一致・組立の部品の有無)、版の記録 (verify)、改訂内容への連携、平文の書き出し |
| test36.js | サンプル 6 つ (単品・組立・形状・穴・スケッチ・建築) に日本語コメントが付き、コメントを除いても読み込んだ結果が同じ。 全サンプルがエラーなく出ること。 スケッチ形式サンプルの体積が理論値の範囲に入ること |
| test34.js | 3D 差分 (4-3): 同じ内容は差なし・穴径/板厚/穴の移動 (重ならない・重なる)/組立の部品の移動・削除の除去・追加の体積を式 (円の交わりの面積まで) と照合・もと=共通+除去 の恒等式・項目の差 (id あり/なし)・画面の表と 3D 表示 |
| test33.js | マージ (4-2): diff3 の基本ケースと乱数 300 ケースの性質 (離れた変更は両方入る・入れ替えても同じ・マージ(x,x)=x・同じ所の別の変更は競合)・競合の目印と解決・共通の祖先・早送り/競合なし/競合あり/やめる/未保存の変更の画面 |
| test32.js | ブランチ (4-1): 版の保存 (変更理由は必須)・ブランチの作成/切替/削除・未保存の変更の扱い・履歴・承認は main だけ・リロードと案件ファイルでの保存・id の一意性・壊れた記録の拒否 |
| test31.js | DXF の形式 (dxf_format: R2010 / R12): 指定・エラー・承認の失効、R2010 は UTF-8、R12 は $DWGCODEPAGE ANSI_932 の Shift_JIS (\\U+ なし)、「—」などの置き換え、書けない文字の W25 警告、ダウンロードしたファイルの中身 |
| test30.js | features の revolve (体積・表面積・外形・段付き軸・angle・center・溝 (cut)・エラー) と pattern (linear / circular の位置・向き・手で書いた穴との一致・cut・エラー)、図面・STEP への接続 |
| validate8.py | test26 の features の形の STEP を OpenCascade で読み直し、立体の数・体積・表面積が今の経路と一致し、理論式(validate6 と同じ)とも一致することを確認 |
| validate9.py | 実 CAD での確認用パック (tools/verify-pack/make.js が作ったもの) を、OpenCascade・ezdxf・ifcopenshell で読み直し、解析式の正解の値と照合する (STEP の体積・表面積・外形・立体の数・スキーマ、DXF の用紙・文字・audit、IFC の個数・室の面積、手順書の数字) |
| validate7.py | test22 の STEP を OpenCascade で読み直し、立体の数、融合の前後の体積、表面積を理論式と照合 |
| validate4.py | 納品 zip 内の DXF (audit)・STEP (有効性・体積)・IFC (要素数)・LICENSES.txt の同梱を検査 |

### 合格基準

- 画面テスト: ブラウザのエラーが 0 件 (`ERRORS []`)。寸法の記入数や検図の指摘が想定どおりであること。
- 検証: STEP が OpenCASCADE で有効な立体として読め、体積が理論値と 0.01% 以内で一致すること。STL は辺の対応が全て取れていて(水密)、体積差が 0.5% 以内であること。

今後カーネルを切り替えたあとも、読み込みの成否に加え、理論式による体積・面積の照合を続けます。

## 今後の課題

- 形状サンプルの図面で、引出し線「φ10」と「φ8 H7」が交差する。隠れ線処理(HLR)の切り替え後に直す。
