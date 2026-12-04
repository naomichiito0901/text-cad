/* =====================================================================
 * 項目名の日本語の別名 (J-2a)
 *  - 表 (NAME_TABLES) が、英語・日本語・意味・例の、唯一の元。 読み替え・エラー表示・一覧ヘルプ・README の表は、すべてこの表から作る
 *  - YAML を読んだ直後に、日本語の項目名を英語へ読み替える (normalizeSpec)。 そのあとの処理は、今までの英語の書き方だけを見る
 *  - 別名は「場所ごと」に決める (壁の height = 高さ、建物全体の height = 壁高さ)。 値 (SS400 / H7 / top など) は変えない
 *  - 英語だけの YAML は、読み替えで何も変わらない (同じオブジェクトをそのまま返す)
 * ===================================================================== */
const NAME_TABLES = {
  // 全分野の共通 (いちばん上)
  common: [
    ['mode', '表示', '工程2の表示 (2d / 3d)', '表示: 3d'],
    ['domain', '分野', 'mechanical / architecture / electrical', '分野: mechanical'],
    ['project', '案件', '案件情報 (工程1)', '案件:'],
    ['dimensions', '寸法', 'none で寸法の自動記入を止める', '寸法: none'],
  ],
  project: [
    ['title', '図名', '図面の名前', '図名: ベースプレート'],
    ['drawing_no', '図番', '図面番号', '図番: BP-001'],
    ['material', '材質', '材質 (建築は構造)', '材質: SS400'],
    ['designer', '設計者', '', '設計者: 設計者A'],
    ['drafter', '作図者', '', '作図者: 作図者A'],
    ['date', '作成日', '', '作成日: 2026-11-25'],
    ['due', '納期', '', '納期: 2026-12-10'],
    ['paper', '用紙', 'A4 / A3 / A2 / A1', '用紙: A3'],
    ['scale', '尺度', 'auto または 1:2 など', '尺度: auto'],
    ['standard', '図面規格', '', '図面規格: JIS B 0001'],
    ['general_tolerance', '普通公差', '', '普通公差: JIS B 0405 中級'],
    ['finish', '表面粗さ', '指示のない面の表面粗さ', '表面粗さ: Ra 6.3'],
    ['rev', '版', 'A, B, …', '版: A'],
    ['notes', '注記', '注記の一覧', ''],
    ['step_format', 'STEP形式', 'AP242 / AP214', 'STEP形式: AP242'],
    ['dxf_format', 'DXF形式', 'R2010 / R12', 'DXF形式: R2010'],
  ],
  // ---- 機械部品 ----
  mech_top: [
    ['parts', '部品', '形の一覧 (box / cylinder / hole / slot)', '部品:'],
    ['components', '部品定義', '組立で使う部品の定義', '部品定義:'],
    ['assembly', '組立', '部品の配置', '組立:'],
    ['sections', '断面', '断面図の指定', '断面:'],
    ['features', '形状', '作り方の一覧 (スケッチ → 押し出し …)', '形状:'],
    ['dim', '寸法追加', '2 つの面の間の寸法 (features 用)', '寸法追加:'],
  ],
  part_kinds: [
    ['box', '直方体', '', '- 直方体: {名前: base, 大きさ: [100, 50, 10]}'],
    ['cylinder', '円柱', '', '- 円柱: {名前: boss, 直径: 20, 高さ: 15}'],
    ['hole', '穴', '直方体にあける穴', '- 穴: {対象: base, 直径: 8, 位置: [20, 25]}'],
    ['slot', '長穴', '直方体にあける長穴', '- 長穴: {対象: base, 幅: 8, 長さ: 28, 位置: [50, 25]}'],
  ],
  solid: [ // box / cylinder
    ['name', '名前', '他の項目から参照する名前', '名前: base'],
    ['size', '大きさ', '[幅, 奥行, 高さ]', '大きさ: [100, 50, 10]'],
    ['at', '位置', '[x, y] または [x, y, z]', '位置: [80, 25, 10]'],
    ['diameter', '直径', '円柱の直径', '直径: 20'],
    ['height', '高さ', '円柱の高さ', '高さ: 15'],
    ['tol', '公差', '軸の公差 (g6 など)', '公差: g6'],
    ['finish', '仕上げ', '表面粗さ', '仕上げ: Ra 1.6'],
    ['corner_radius', '角R', '直方体の縦の角の丸め', '角R: 6'],
    ['chamfer', '上面取り', '上面 (上端) の C 面取り', '上面取り: 2'],
    ['chamfer_bottom', '下面取り', '下面 (下端) の C 面取り', '下面取り: 1'],
    ['fillet', '上丸め', '上端の R (円柱)', '上丸め: 2.5'],
    ['fillet_bottom', '下丸め', '下端の R (円柱)', '下丸め: 2'],
  ],
  hole_p: [
    ['target', '対象', 'あける相手の直方体の名前', '対象: base'],
    ['diameter', '直径', '穴の直径', '直径: 8'],
    ['at', '位置', '[x, y]', '位置: [20, 25]'],
    ['fit', 'はめあい', '穴のはめあい (H7 など)', 'はめあい: H7'],
    ['tol', '公差', '', ''],
    ['depth', '深さ', '止まり穴の深さ', '深さ: 8'],
    ['cbore_d', '座ぐり径', '', '座ぐり径: 11'],
    ['cbore_depth', '座ぐり深さ', '', '座ぐり深さ: 6.5'],
    ['csk_d', '皿径', '', '皿径: 10.4'],
    ['csk_angle', '皿角度', '', '皿角度: 90'],
    ['thread', 'ねじ', 'M6 など', 'ねじ: M6'],
    ['thread_depth', 'ねじ深さ', '', 'ねじ深さ: 8'],
    ['tilt', '傾き', '斜め穴の角度 (度)', '傾き: 30'],
    ['tilt_dir', '傾き向き', '+x / -x / +y / -y', "傾き向き: '+x'"],
  ],
  slot_p: [
    ['target', '対象', 'あける相手の直方体の名前', '対象: base'],
    ['width', '幅', '長穴の幅', '幅: 8'],
    ['length', '長さ', '長穴の全長', '長さ: 28'],
    ['at', '位置', '長穴の中心 [x, y]', '位置: [78, 30]'],
    ['dir', '向き', '長手の向き (x / y)', '向き: y'],
  ],
  component: [
    ['title', '品名', '', '品名: ベースプレート'],
    ['material', '材質', '', '材質: SS400'],
    ['drawing_no', '図番', '', ''],
    ['parts', '部品', '', ''],
    ['features', '形状', '', ''],
    ['dim', '寸法追加', '', ''],
  ],
  assembly_item: [
    ['id', '記号', '配置した部品の記号', '記号: A1'],
    ['part', '部品', '部品定義のキー', '部品: pin'],
    ['at', '位置', '[x, y, z]', '位置: [20, 25, -5]'],
    ['rotate', '回転', '0 / 90 / 180 / 270 (Z 軸まわり)', '回転: 90'],
  ],
  section_item: [
    ['plane', '面', '断面の面 (x / y / z)', '面: y'],
    ['at', '位置', '切る位置', '位置: 25'],
  ],
  // ---- 機械部品 (features の書き方) ----
  feature_kinds: [
    ['sketch', 'スケッチ', '断面の図形を描く', '- スケッチ: {識別名: base, 長方形: [80, 50]}'],
    ['extrude', '押し出し', 'スケッチを厚みのある形にする', '- 押し出し: {識別名: body, スケッチ: base, 深さ: 12}'],
    ['revolve', '回転', 'スケッチを軸のまわりに回す', ''],
    ['cut', '切り取り', 'スケッチの形で切り取る', '- 切り取り: {スケッチ: {...}, 貫通: true}'],
    ['hole', '穴', '面に穴をあける', '- 穴: {面: body.top, 位置: [15, 15], 直径: 6.6}'],
    ['fillet', 'フィレット', '辺の丸め', '- フィレット: {辺: {平行: z}, 半径: 2}'],
    ['chamfer', '面取り', '辺の面取り', '- 面取り: {辺: {面: top}, 距離: 0.5}'],
  ],
  sketch: [
    ['id', '識別名', '他の項目から参照する名前', '識別名: base'],
    ['plane', '平面', 'XY / XZ / YZ', '平面: XY'],
    ['at', '位置', '平面の位置 (数値、または面の指定)', '位置: 0'],
    ['origin', '原点', '[x, y]', '原点: [0, 0]'],
    ['rect', '長方形', '[幅, 奥行] (角が原点)', '長方形: [80, 50]'],
    ['circle', '円', '直径 (中心が原点)', '円: 10'],
    ['slot', '長穴', '{幅, 長さ, 向き}', ''],
    ['polyline', '折れ線', '閉じた図形の点の一覧', ''],
    ['polygon', '多角形', '{辺数, 直径}', ''],
    ['corner_radius', '角R', '長方形の角の丸め', '角R: 5'],
  ],
  slot_shape: [
    ['width', '幅', '', ''],
    ['length', '長さ', '', ''],
    ['dir', '向き', 'x / y', ''],
  ],
  polygon_shape: [
    ['sides', '辺数', '3 以上の整数', ''],
    ['diameter', '直径', '外接円の直径', ''],
  ],
  poly_point: [
    ['p', '点', '[x, y]', ''],
    ['name', '名前', 'その点から次の点への辺 (側面) の名前', ''],
  ],
  extrude: [ // extrude / cut
    ['id', '識別名', '', ''],
    ['sketch', 'スケッチ', 'スケッチの識別名、またはその場で書く', 'スケッチ: base'],
    ['depth', '深さ', '押し出す厚み', '深さ: 12'],
    ['through', '貫通', 'true で貫通 (切り取り)', '貫通: true'],
    ['direction', '方向', 'up / down / both', '方向: down'],
    ['mode', '加え方', 'add / cut', ''],
    ['body', '結合', 'merge (つなげる) / new (別の立体)', ''],
    ['target', '対象', '切るボディの識別名、または all', ''],
    ['tol', '公差', '', ''],
    ['finish', '仕上げ', '', ''],
    ['pattern', '並べ方', '穴・切り取りを並べる', ''],
  ],
  revolve: [
    ['id', '識別名', '', ''],
    ['sketch', 'スケッチ', '', ''],
    ['axis', '軸', 'z だけ', ''],
    ['angle', '角度', '度 (既定 360)', ''],
    ['center', '中心', '回転軸の位置 [x, y]', ''],
    ['mode', '加え方', 'add / cut', ''],
    ['body', '結合', 'merge / new', ''],
    ['target', '対象', '', ''],
    ['tol', '公差', '', ''],
    ['finish', '仕上げ', '', ''],
  ],
  hole_f: [
    ['id', '識別名', '', ''],
    ['on', '面', '穴をあける面', '面: body.top'],
    ['at', '位置', '面の上の位置 [a, b]', '位置: [15, 15]'],
    ['diameter', '直径', '', '直径: 6.6'],
    ['depth', '深さ', '止まり穴', ''],
    ['through', '貫通', '', '貫通: true'],
    ['fit', 'はめあい', '', ''],
    ['tol', '公差', '', ''],
    ['thread', 'ねじ', '', ''],
    ['thread_depth', 'ねじ深さ', '', ''],
    ['tilt', '傾き', '', ''],
    ['tilt_dir', '傾き向き', '', ''],
    ['cbore_d', '座ぐり径', '', ''],
    ['cbore_depth', '座ぐり深さ', '', ''],
    ['csk_d', '皿径', '', ''],
    ['csk_angle', '皿角度', '', ''],
    ['pattern', '並べ方', '', ''],
  ],
  pattern: [
    ['linear', '直線', '一直線に並べる', ''],
    ['circular', '円周', '円周上に並べる', ''],
  ],
  pattern_linear: [
    ['count', '個数', '最初の 1 つを含めた個数', ''],
    ['pitch', 'ピッチ', '間隔 [a, b]', ''],
  ],
  pattern_circular: [
    ['count', '個数', '', ''],
    ['center', '中心', '[a, b]', ''],
    ['angle', '角度', '既定 360', ''],
  ],
  edge_op: [ // fillet / chamfer
    ['edges', '辺', '辺の選び方', ''],
    ['radius', '半径', 'フィレットの半径', ''],
    ['distance', '距離', '面取りの距離', ''],
    ['body', '対象', 'ボディの識別名', ''],
  ],
  edges: [
    ['parallel', '平行', 'x / y / z', ''],
    ['of', '面', '面の指定 (その面の辺)', ''],
    ['type', '種類', 'line / circle', ''],
    ['radius', '半径', '', ''],
    ['expect', '本数', '選ばれる辺の本数の確認', ''],
    ['except', '除外', '除く辺', ''],
  ],
  face_ref: [
    ['face', '面', '', ''],
    ['which', '番目', '外側から数えた何番目か', ''],
  ],
  dim_item: [
    ['from', '始点', '面の指定', ''],
    ['to', '終点', '面の指定', ''],
    ['text', '文字', '寸法の文字', ''],
    ['tol', '公差', '', ''],
    ['ref', '参考', 'true で参考寸法 (40)', ''],
  ],
  // ---- 建築 ----
  arch_top: [
    ['thickness', '壁厚', '既定の壁厚', '壁厚: 200'],
    ['height', '壁高さ', '壁の高さ', '壁高さ: 2400'],
    ['floor', '床', 'true で床を出力', '床: true'],
    ['text_height', '文字高さ', '', ''],
    ['elevations', '立面', '', ''],
    ['walls', '壁', '壁の一覧', '壁:'],
    ['doors', '戸', '戸の一覧', '戸:'],
    ['windows', '窓', '窓の一覧', '窓:'],
    ['rooms', '室', '室の一覧', '室:'],
  ],
  wall_item: [
    ['wall', '壁', '', ''],
    ['from', '始点', '[x, y]', '始点: [3000, 0]'],
    ['to', '終点', '[x, y]', '終点: [3000, 4000]'],
    ['thickness', '厚さ', '壁の厚さ', '厚さ: 150'],
  ],
  wall_body: [
    ['from', '始点', '', ''],
    ['to', '終点', '', ''],
    ['thickness', '厚さ', '', ''],
  ],
  opening: [ // doors / windows
    ['wall', '壁', '壁番号', '壁: 1'],
    ['position', '位置', '壁の始点からの距離', '位置: 1000'],
    ['width', '幅', '', '幅: 900'],
    ['height', '高さ', '', '高さ: 2000'],
    ['hinge', '吊元', 'start / end', ''],
    ['swing', '開き', 'left / right', '開き: right'],
    ['sill', '腰高', '窓の下端の高さ', '腰高: 900'],
  ],
  room_item: [
    ['name', '室名', '', '室名: リビング'],
    ['at', '位置', '室の中の 1 点 [x, y]', '位置: [1500, 2000]'],
  ],
  // ---- 電気回路 ----
  elec_top: [
    ['parts', '部品', '部品の一覧', '部品:'],
    ['wires', '配線', '配線の一覧', '配線:'],
    ['text_height', '文字高さ', '', ''],
  ],
  elec_part: [
    ['id', '記号', '部品の記号 (R1 など)', '記号: R1'],
    ['type', '種類', 'battery / resistor / led …', '種類: resistor'],
    ['value', '値', '', '値: 330'],
    ['at', '位置', '[x, y]', ''],
  ],
  wire_item: [
    ['from', '始点', '部品の記号.ピン名', ''],
    ['to', '終点', '部品の記号.ピン名', ''],
    ['route', '経路', 'auto / top / bottom / direct', ''],
  ],
};

/* 木 (場所ごとの、読み替えと子の指定)。 t: obj (項目名の表 + 子) / list / map (キーは自由) / kinds (1 項目 1 種類の一覧) */
const NAME_GRAPH = (() => {
  const o = (names, kids) => ({ t: 'obj', names, kids: kids || {} });
  const l = (item) => ({ t: 'list', item });
  const sketch = o('sketch', { slot: o('slot_shape'), polygon: o('polygon_shape'), polyline: l(o('poly_point')), at: o('face_ref') });
  const faceObj = o('face_ref');
  const extrude = o('extrude', { sketch, pattern: o('pattern', { linear: o('pattern_linear'), circular: o('pattern_circular') }) });
  const edges = {}; edges.t = 'obj'; edges.names = 'edges'; edges.kids = { except: edges, of: faceObj };
  const features = l({ t: 'kinds', names: 'feature_kinds', kinds: {
    sketch, extrude, cut: extrude, revolve: o('revolve', { sketch }),
    hole: o('hole_f', { on: faceObj, pattern: o('pattern', { linear: o('pattern_linear'), circular: o('pattern_circular') }) }),
    fillet: o('edge_op', { edges }), chamfer: o('edge_op', { edges }),
  } });
  const dimlist = l(o('dim_item', { from: faceObj, to: faceObj }));
  const parts = l({ t: 'kinds', names: 'part_kinds', kinds: { box: o('solid'), cylinder: o('solid'), hole: o('hole_p'), slot: o('slot_p') } });
  const mech = o('mech_top', {
    project: o('project'), parts, features, dim: dimlist,
    components: { t: 'map', val: o('component', { parts, features, dim: dimlist }) },
    assembly: l(o('assembly_item')), sections: l(o('section_item')),
  });
  const arch = o('arch_top', {
    project: o('project'),
    walls: l(o('wall_item', { wall: o('wall_body') })), doors: l(o('opening')), windows: l(o('opening')), rooms: l(o('room_item')),
  });
  const elec = o('elec_top', { project: o('project'), parts: l(o('elec_part')), wires: l(o('wire_item')) });
  return { mechanical: mech, architecture: arch, electrical: elec };
})();
// 各場所の表は、共通の表 (mode / domain / project / dimensions) を先頭に足して使う
const NAME_TOP_COMMON = 'common';

const nameIndex = (() => {
  const idx = {};
  Object.keys(NAME_TABLES).forEach((t) => {
    const en = new Map(), ja = new Map();
    NAME_TABLES[t].forEach((r) => { en.set(r[0], r); ja.set(r[1], r); });
    idx[t] = { en, ja };
  });
  return idx;
})();
// 場所 (表の名前) の、英語名 → 日本語名。 トップは common と合わせる
const nameLookup = (table, top) => {
  const a = nameIndex[table], c = top ? nameIndex[NAME_TOP_COMMON] : null;
  return {
    en: (k) => (a.en.has(k) ? k : (c && c.en.has(k) ? k : null)),
    fromJa: (k) => (a.ja.has(k) ? a.ja.get(k)[0] : (c && c.ja.has(k) ? c.ja.get(k)[0] : null)),
    toJa: (k) => (a.en.has(k) ? a.en.get(k)[1] : (c && c.en.has(k) ? c.en.get(k)[1] : null)),
  };
};

/* 読み替え。 spec: jsyaml.load の結果。 戻り値: 読み替えたオブジェクト (別名が 1 つもなければ、spec そのもの)。
   別名を使ったときは、戻り値に非列挙のプロパティ __names を付ける ({ all: { 英語名: [利用者が書いた名前, ...] }, at: { '<一覧名> の N 番目': { 英語名: 書いた名前 } } })。
   JSON.stringify・ハッシュには出ない */
function normalizeSpec(spec) {
  if (!isObj(spec)) return spec;
  const st = { changed: false, all: {}, at: {} };
  const dom = spec.domain !== undefined ? spec.domain : spec['分野'];
  const root = NAME_GRAPH[String(dom)] || NAME_GRAPH.mechanical;
  const rec = (loc, en, user) => {
    if (loc) loc[en] = user;
    (st.all[en] = st.all[en] || []);
    if (!st.all[en].includes(user)) st.all[en].push(user);
  };
  const walk = (node, v, label, loc, top, where) => {
    if (!node) return v;
    if (node.t === 'list') {
      if (!Array.isArray(v)) return v;
      return v.map((it, i) => {
        const key = `${label} の ${i + 1} 番目`;
        return walk(node.item, it, label, (st.at[key] = st.at[key] || {}), false, key);
      });
    }
    if (node.t === 'map') {
      if (!isObj(v)) return v;
      const out = {};
      Object.keys(v).forEach((k) => { out[k] = walk(node.val, v[k], label ? `${label}.${k}` : k, loc, false, where); });
      return out;
    }
    if (!isObj(v)) return v;
    const lk = nameLookup(node.names, top);
    if (loc) (loc.__t = loc.__t || []).push(node.names);
    const out = {}, seen = {};
    Object.keys(v).forEach((k) => {
      let en = lk.en(k), user = k;
      if (en === null) { const f = lk.fromJa(k); if (f !== null) { en = f; st.changed = true; } else en = k; }
      if (seen[en] !== undefined) fail(`${where || label || '最上位'}: 「${seen[en]}」と「${k}」は同じ項目です。 どちらか 1 つだけ書いてください`);
      seen[en] = user;
      if (lk.en(en) !== null) rec(loc, en, user);
      let val = v[k];
      if (node.t === 'kinds') val = walk(node.kinds[en], val, label, loc, false, where);
      else if (node.kids[en]) val = walk(node.kids[en], val, label ? `${label}.${en}` : en, loc, false, where);
      out[en] = val;
    });
    return out;
  };
  const out = walk(root, spec, '', st.at[''] = {}, true);
  if (!st.changed) return spec;
  Object.defineProperty(out, '__names', { value: { all: st.all, at: st.at }, enumerable: false });
  return out;
}
/* YAML の文章を読み、読み替えまで行う (画面・ブランチ・テストの共通の入口) */
function loadSpec(text) { return normalizeSpec(jsyaml.load(text)); }

/* ---- エラー表示を、利用者が書いた名前にする (J-2b) ----
   メッセージの頭にある場所 (「parts の 2 番目」など) で、その項目の中で書かれた名前を引く。 場所がなければ、書類全体で書かれた名前を使う。
   同じ項目を、場所によって英語と日本語で書き分けた書類では「diameter(直径)」と両方を出す。 英語だけの書類 (__names なし) は、何も変えない */
const NAME_ALL_KEYS = (() => { const s = new Set(); Object.keys(NAME_TABLES).forEach((t) => NAME_TABLES[t].forEach((r) => s.add(r[0]))); return s; })();
const NAME_JA_OF = (() => { const m = new Map(); Object.keys(NAME_TABLES).forEach((t) => NAME_TABLES[t].forEach((r) => { (m.get(r[0]) || m.set(r[0], new Set()).get(r[0])).add(r[1]); })); return m; })();
function translateNames(msg, spec) {
  const nm = isObj(spec) ? spec.__names : null;
  if (!nm || typeof msg !== 'string') return msg;
  const m0 = /^(.+? の \d+ 番目)/.exec(msg);
  const loc = (m0 && nm.at[m0[1]]) || null;
  const itemJa = !!loc && Object.keys(loc).some((k) => k !== '__t' && loc[k] !== k);
  const pick = (en) => {
    if (loc && loc[en] !== undefined && en !== '__t') return loc[en];
    const all = nm.all[en] || [];
    if (all.length === 1) return all[0];
    if (all.length > 1) return `${en}(${all.filter((x) => x !== en).join('/') || en})`;
    if (itemJa) {
      const js = new Set();
      (loc.__t || []).forEach((t) => { const r = nameIndex[t] && nameIndex[t].en.get(en); if (r) js.add(r[1]); });
      if (js.size === 1) return [...js][0];
      const j = NAME_JA_OF.get(en); if (j && j.size === 1) return [...j][0];
    }
    return en;
  };
  // locator の中の項目名・文中の項目名とも、項目名として書かれている語だけを置き換える (語の途中・id・値は変えない)
  const chain = /(?<![\w.])[A-Za-z_][A-Za-z_0-9]*(?:\.[A-Za-z_][A-Za-z_0-9]*)*(?![\w])/g;
  return msg.replace(chain, (tok) => {
    const segs = tok.split('.');
    if (!segs.every((s) => NAME_ALL_KEYS.has(s))) return tok;
    const hasLoc = (s) => (loc && s !== '__t' && loc[s] !== undefined) || nm.all[s] !== undefined;
    if (!segs.some(hasLoc) && !(itemJa && segs.some((s) => NAME_JA_OF.has(s)))) return tok;
    return segs.map(pick).join('.');
  });
}

/* ---- 入力欄の下の注意書き (検図ではない。 表示するだけ) ----
   知らない項目名 (打ち間違い。 もしかして候補つき)・全角のコロン・全角スペースの字下げ・全角数字の値。 raw は jsyaml.load の結果 (読み替え前) */
function nameDistance(a, b) {
  const A = [...a], B = [...b];
  const d = Array.from({ length: A.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= B.length; j++) d[0][j] = j;
  for (let i = 1; i <= A.length; i++) for (let j = 1; j <= B.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
  return d[A.length][B.length];
}
function inputNotices(text, raw) {
  const out = [];
  String(text).split('\n').forEach((line, i) => {
    const code = line.replace(/\s#.*$/, '').replace(/^\s*#.*$/, '');
    if (/^　/.test(code)) out.push(`${i + 1} 行目: 行頭に全角スペースがあります。 字下げは半角スペースにしてください`);
    if (/^[\s\-]*[^\s:#\[\]{},'"]+：/.test(code)) out.push(`${i + 1} 行目: 全角のコロン「：」があります。 半角の「:」にしてください`);
    if (/^[\s\-]*[^\s:#]+:\s*[０-９][０-９.．]*\s*$/.test(code)) out.push(`${i + 1} 行目: 値が全角の数字です。 半角の数字にしてください`);
  });
  if (!isObj(raw)) return out;
  const seen = new Set();
  const note = (k, tbl, where) => {
    const key = `${where}|${k}`;
    if (seen.has(key)) return; seen.add(key);
    const cands = [];
    NAME_TABLES[tbl].forEach((r) => { cands.push(r[0], r[1]); });
    if (tbl !== 'common') { /* 最上位の表だけは共通の項目も候補 */ }
    let best = null, bd = 99;
    cands.forEach((c) => { const dd = nameDistance(k, c); const lim = [...c].length <= 2 ? 1 : 2; if (dd <= lim && dd < bd) { bd = dd; best = c; } });
    out.push(`${where}: 知らない項目名「${k}」は使われません${best ? ` (もしかして: ${best})` : ''}`);
  };
  const walk = (node, v, where, top) => {
    if (!node) return;
    if (node.t === 'list') { if (Array.isArray(v)) v.forEach((x, i) => walk(node.item, x, `${where.split(' の ')[0]} の ${i + 1} 番目`)); return; }
    if (node.t === 'map') { if (isObj(v)) Object.keys(v).forEach((k) => walk(node.val, v[k], `${where}.${k}`)); return; }
    if (!isObj(v)) return;
    const lk = nameLookup(node.names, top);
    Object.keys(v).forEach((k) => {
      let en = lk.en(k);
      if (en === null) en = lk.fromJa(k);
      if (en === null) { note(k, node.names, where || '最上位'); return; }
      const sub = node.t === 'kinds' ? node.kinds[en] : (node.kids || {})[en];
      walk(sub, v[k], where ? where : en, false);
    });
  };
  const dom = raw.domain !== undefined ? raw.domain : raw['分野'];
  walk(NAME_GRAPH[String(dom)] || NAME_GRAPH.mechanical, raw, '', true);
  return out;
}

/* ---- 一覧 (画面のヘルプ・README の表の元) ---- */
const NAME_TITLES = {
  common: '最上位 (全分野)', project: 'project: の中',
  mech_top: '機械部品: 最上位', part_kinds: 'parts: の項目の種類', solid: 'box / cylinder の中', hole_p: 'hole (parts:) の中', slot_p: 'slot (parts:) の中',
  component: 'components の部品の中', assembly_item: 'assembly の項目', section_item: 'sections の項目',
  feature_kinds: 'features: の項目の種類', sketch: 'sketch の中', slot_shape: 'sketch の slot の中', polygon_shape: 'sketch の polygon の中', poly_point: 'polyline の点 ({p, name})',
  extrude: 'extrude / cut の中', revolve: 'revolve の中', hole_f: 'hole (features:) の中', pattern: 'pattern の種類', pattern_linear: 'pattern の linear の中', pattern_circular: 'pattern の circular の中',
  edge_op: 'fillet / chamfer の中', edges: 'edges の中', face_ref: '面の指定 ({face, which})', dim_item: 'dim の項目',
  arch_top: '建築: 最上位', wall_item: 'walls の項目', wall_body: 'walls の {wall: ...} の中', opening: 'doors / windows の中', room_item: 'rooms の項目',
  elec_top: '電気回路: 最上位', elec_part: 'parts (電気回路) の項目', wire_item: 'wires の項目',
};
const NAME_SECTIONS = [
  { label: '共通 (最上位・案件情報)', domains: ['mechanical', 'architecture', 'electrical'], tables: ['common', 'project'] },
  { label: '機械部品 (parts: の書き方)', domains: ['mechanical'], tables: ['mech_top', 'part_kinds', 'solid', 'hole_p', 'slot_p', 'component', 'assembly_item', 'section_item'] },
  { label: '機械部品 (features: の書き方)', domains: ['mechanical'], tables: ['feature_kinds', 'sketch', 'slot_shape', 'polygon_shape', 'poly_point', 'extrude', 'revolve', 'hole_f', 'pattern', 'pattern_linear', 'pattern_circular', 'edge_op', 'edges', 'face_ref', 'dim_item'] },
  { label: '建築', domains: ['architecture'], tables: ['arch_top', 'wall_item', 'wall_body', 'opening', 'room_item'] },
  { label: '電気回路', domains: ['electrical'], tables: ['elec_top', 'elec_part', 'wire_item'] },
];
/* Markdown の表 (README 用)。 NAME_SECTIONS の順 */
function namesMarkdown() {
  const out = [];
  NAME_SECTIONS.forEach((sec) => {
    out.push(`#### ${sec.label}`, '');
    sec.tables.forEach((t) => {
      out.push(`**${NAME_TITLES[t]}**`, '', '| 英語 | 日本語 | 意味 | 例 |', '|---|---|---|---|');
      NAME_TABLES[t].forEach((r) => out.push(`| \`${r[0]}\` | ${r[1]} | ${r[2]} | ${r[3] ? '`' + r[3].replace(/\|/g, '\\|') + '`' : ''} |`));
      out.push('');
    });
  });
  return out.join('\n');
}

/* =====================================================================
 * N-1: 命令用の列 (型・単位・必須・既定値・命令での呼び名)
 * 日本語の定型文で YAML を書き換える機能 (docs/命令の文法.md) が、項目ごとに知っておくことを、対応表の行に結びつけて持つ。
 *   キーは '<表>.<英語名>'。 値:
 *     type : 値の型  pos (0 より大きい数) / vec2 / vec3 ([x, y] / [x, y, z]) / text (文字) / ref (板の名前) / name (識別名) / enum (values から選ぶ)
 *     unit : 'mm' / '度' / ''
 *     req  : true (必須) / false (省略できる) / 'unlessThread' (ねじを指定しないときは必須)
 *     def  : 省略したときの値 (null は既定値なし。 name は自動で付く)
 *     need : 一緒に指定が要る項目 (英語名)
 *     elem : 並び (vec) の要素の種類  pos (0 より大きい数) / coord (座標。 0・負も可)
 *     eg   : 例の値 (テストで、実際に読めることを確かめる)
 *     kinds: その列を使う種類 (省略すると、表を共有するすべての種類。 solid は板と円柱で共有)
 *     cmd  : 命令での呼び名。 i は、値が並び (vec) のときの何番目か (0 から)。 clear は、その項目を消す言葉 (値なし)
 *   命令の対象にしない行は、CMD_OUT に理由を書く (表のすべての行が、CMD_COLS か CMD_OUT のどちらかにある。 テストで確かめる)
 * ===================================================================== */
const CMD_KIND = { // 種類の呼び名 (対象の最初の言葉)
  box: ['板', '直方体'], cylinder: ['円柱'], hole: ['穴'], slot: ['長穴'],
};
const CMD_VERBS = ['追加', '変更', '削除', '複製', '移動'];
const CMD_WORDS = { // 値を持たない言葉
  '貫通': '穴の深さを消す (書かなければ貫通)', '上面': '穴・長穴の既定の向き (YAML は変えない)',
};
const CMD_COLS = {
  'solid.name': { type: 'name', unit: '', req: false, def: null, eg: 'base', cmd: [{ n: '名前' }] },
  'solid.size': { kinds: ['box'], type: 'vec3', elem: 'pos', unit: 'mm', req: true, def: null, eg: [100, 50, 10], cmd: [{ n: '大きさ' }, { n: '幅', i: 0 }, { n: '奥行', i: 1 }, { n: '高さ', i: 2 }] },
  'solid.at': { type: 'vec3', elem: 'coord', unit: 'mm', req: false, def: [0, 0, 0], eg: [5, 6, 7], cmd: [{ n: '位置' }, { n: 'x', i: 0 }, { n: 'y', i: 1 }, { n: 'z', i: 2 }] },
  'solid.finish': { type: 'text', unit: '', req: false, def: null, eg: 'Ra 1.6', cmd: [{ n: '仕上げ' }] },
  'solid.corner_radius': { kinds: ['box'], type: 'pos', unit: 'mm', req: false, def: null, eg: 2, cmd: [{ n: '角R' }] },
  'solid.chamfer': { type: 'pos', unit: 'mm', req: false, def: null, eg: 1, cmd: [{ n: '上面取り' }] },
  'solid.chamfer_bottom': { type: 'pos', unit: 'mm', req: false, def: null, eg: 1, cmd: [{ n: '下面取り' }] },
  'solid.diameter': { kinds: ['cylinder'], type: 'pos', unit: 'mm', req: true, def: null, eg: 20, cmd: [{ n: '直径' }] },
  'solid.height': { kinds: ['cylinder'], type: 'pos', unit: 'mm', req: true, def: null, eg: 15, cmd: [{ n: '高さ' }] },
  'solid.tol': { kinds: ['cylinder'], type: 'text', unit: '', req: false, def: null, eg: 'g6', cmd: [{ n: '公差' }] },
  'solid.fillet': { kinds: ['cylinder'], type: 'pos', unit: 'mm', req: false, def: null, eg: 2, cmd: [{ n: '上丸め' }] },
  'solid.fillet_bottom': { kinds: ['cylinder'], type: 'pos', unit: 'mm', req: false, def: null, eg: 2, cmd: [{ n: '下丸め' }] },
  'hole_p.target': { type: 'ref', unit: '', req: true, def: null, eg: 'base', cmd: [{ n: '板' }] }, // 省略したときは、命令側が「直前に触った板」を補う (YAML には必ず書く)
  'hole_p.diameter': { type: 'pos', unit: 'mm', req: 'unlessThread', def: null, eg: 6, cmd: [{ n: '直径' }] },
  'hole_p.at': { type: 'vec2', elem: 'coord', unit: 'mm', req: true, def: null, eg: [20, 25], cmd: [{ n: '位置' }, { n: 'x', i: 0 }, { n: 'y', i: 1 }] },
  'hole_p.fit': { type: 'text', unit: '', req: false, def: null, eg: 'H7', cmd: [{ n: 'はめあい' }] },
  'hole_p.tol': { type: 'text', unit: '', req: false, def: null, eg: 'H8', cmd: [{ n: '公差' }] },
  'hole_p.depth': { type: 'pos', unit: 'mm', req: false, def: null, eg: 5, cmd: [{ n: '深さ' }, { n: '貫通', clear: true }] },
  'hole_p.cbore_d': { type: 'pos', unit: 'mm', req: false, def: null, need: ['cbore_depth'], eg: 11, cmd: [{ n: '座ぐり径' }] },
  'hole_p.cbore_depth': { type: 'pos', unit: 'mm', req: false, def: null, need: ['cbore_d'], eg: 4, cmd: [{ n: '座ぐり深さ' }] },
  'hole_p.csk_d': { type: 'pos', unit: 'mm', req: false, def: null, eg: 10, cmd: [{ n: '皿径' }] },
  'hole_p.csk_angle': { type: 'pos', unit: '度', req: false, def: 90, need: ['csk_d'], eg: 90, cmd: [{ n: '皿角度' }] },
  'hole_p.thread': { type: 'text', unit: '', req: false, def: null, eg: 'M6', cmd: [{ n: 'ねじ' }] },
  'hole_p.thread_depth': { type: 'pos', unit: 'mm', req: false, def: null, need: ['thread'], eg: 6, cmd: [{ n: 'ねじ深さ' }] },
  'hole_p.tilt': { type: 'pos', unit: '度', req: false, def: null, eg: 30, cmd: [{ n: '傾き' }] },
  'hole_p.tilt_dir': { type: 'enum', values: ['+x', '-x', '+y', '-y'], unit: '', req: false, def: '+x', need: ['tilt'], eg: '+y', cmd: [{ n: '傾き向き' }] },
  'slot_p.target': { type: 'ref', unit: '', req: true, def: null, eg: 'base', cmd: [{ n: '板' }] },
  'slot_p.width': { type: 'pos', unit: 'mm', req: true, def: null, eg: 8, cmd: [{ n: '幅' }] },
  'slot_p.length': { type: 'pos', unit: 'mm', req: true, def: null, eg: 28, cmd: [{ n: '長さ' }] },
  'slot_p.at': { type: 'vec2', elem: 'coord', unit: 'mm', req: true, def: null, eg: [50, 25], cmd: [{ n: '位置' }, { n: 'x', i: 0 }, { n: 'y', i: 1 }] },
  'slot_p.dir': { type: 'enum', values: ['x', 'y'], unit: '', req: false, def: 'x', eg: 'y', cmd: [{ n: '向き' }] },
};
const CMD_OUT = { // 命令の対象にしない行と、その理由 (今は、すべての行が命令の対象)
};
/* 種類の行 (part_kinds) の命令での呼び名 */
const CMD_KIND_TABLE = { 'part_kinds.box': 'box', 'part_kinds.cylinder': 'cylinder', 'part_kinds.hole': 'hole', 'part_kinds.slot': 'slot' };
/* 項目の表 (solid / hole_p / slot_p) が、どの種類に当たるか */
const CMD_TABLES = { box: 'solid', cylinder: 'solid', hole: 'hole_p', slot: 'slot_p' };
/* その種類で使える列 (CMD_COLS のキー)。 solid は板と円柱で共有し、列に kinds があれば、その種類だけ */
const cmdColsOf = (kind) => Object.keys(CMD_COLS).filter((k) => k.startsWith(CMD_TABLES[kind] + '.') && (!CMD_COLS[k].kinds || CMD_COLS[k].kinds.includes(kind)));
