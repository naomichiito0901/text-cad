// 実 CAD での確認用パックのケース。 YAML は、アプリのサンプル (window.__cad.samples) と、回転体のケース。
// 期待値 (体積・表面積・外形・IFC の数) は expected.py が、解析式 (計算エンジンを使わない) で求めて expected.json に書く。
const REVOLVE = `# 機械部品(回転体): フランジ付きの段付き軸 + 溝 + 円周上の穴 (単位 mm)
mode: 3d
domain: mechanical
project:
  title: フランジ付き軸
  drawing_no: RV-001
  material: S45C
  designer: 設計者A
  drafter: 作図者A
  date: 2026-11-25
  due: 2026-12-10
  paper: A3
  standard: JIS B 0001
  general_tolerance: JIS B 0405 中級
  finish: Ra 6.3
  rev: A
features:
  - sketch: {id: prof, plane: XZ, polyline: [[0, 0], [25, 0], [25, 8], [12, 8], [12, 40], [0, 40]]}     # フランジ R25 (厚さ 8) + 軸 R12 (高さ 40 まで)
  - revolve: {id: shaft, sketch: prof}
  - sketch: {id: groove, plane: XZ, rect: [2, 4], origin: [10, 28]}                                      # 溝: 半径 10〜12、高さ 28〜32
  - revolve: {sketch: groove, mode: cut}
  - hole: {on: {normal: +z, z: 8}, at: [18, 0], diameter: 5, through: true, pattern: {circular: {count: 6, center: [0, 0]}}}   # フランジの φ5 穴 6 個 (半径 18)
`;
// id: パックの中のフォルダ名。 sample: window.__cad.samples のキー (なければ yaml)
const CASES = [
  { id: '1_single', title: '単品 (ベースプレートと円柱ボス)', sample: 'single' },
  { id: '2_assembly', title: '組立 (ベースプレートと位置決めピン 2 本)', sample: 'assembly' },
  { id: '3_shape', title: '形状サンプル (角R・座ぐり・皿穴・止まり穴・面取り・フィレット)', sample: 'shape' },
  { id: '4_holes', title: '穴サンプル (ねじ穴・斜め穴・長穴)', sample: 'holes' },
  { id: '5_revolve', title: '回転体 (フランジ付き軸・溝・円周上の穴)', yaml: REVOLVE },
  { id: '6_arch', title: '建築 (6 m × 4 m の 2 室)', sample: 'arch' },
];
module.exports = { CASES, REVOLVE };
