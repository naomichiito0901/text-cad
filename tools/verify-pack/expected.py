"""実 CAD での確認用パックの期待値 (expected.json) を、解析式だけで求める (計算エンジンは使わない)。
使い方: .venv/bin/python -I tools/verify-pack/expected.py > tools/verify-pack/expected.json
体積 mm³・表面積 mm²・外形 mm。 理論式は tests/theory.py (validate6.py と共有)。
各ケースの solids は、STEP の中の立体 (部品ごとに融合したあと) の期待。 order は STEP の中の並び順に依らないよう、体積の昇順で照合する。
"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tests'))
from theory import *

out = {}

# 1 単品: 板 100x50x10 に φ8 貫通穴 2 つ + ボス φ20 x 15 (板の上、(80,25))。 融合すると 1 つの立体
out['1_single'] = {
    'kind': 'mech', 'step_solids': 1,
    'solids': [{'name': 'ベースプレート', 'volume': 50000 - 2 * cyl(4, 10) + cyl(10, 15),
                'area': 2 * (100 * 50 + 100 * 10 + 50 * 10) + 2 * (-2 * pi * 16 + pi * 8 * 10) + 2 * pi * 10 * 15}],
    'bbox': [[0, 0, 0], [100, 50, 25]],
    'interference': 0,
    'dxf_main_texts': ['100', '50', '25', '10', '15', '20'],
}

# 2 組立: 板 100x50x10 (φ8 穴 2 つ) + ピン φ7.99 x 20 を 2 本 (穴の中、z=-5〜15)
plate_v = 100 * 50 * 10 - 2 * cyl(4, 10)
plate_a = 2 * (100 * 50 + 100 * 10 + 50 * 10) + 2 * hole_through(8, 10)
pin = (cyl(3.995, 20), 2 * pi * 3.995 * 20 + 2 * pi * 3.995 ** 2)
out['2_assembly'] = {
    'kind': 'mech', 'step_solids': 3,
    'solids': [{'name': 'ベースプレート (A1)', 'volume': plate_v, 'area': plate_a},
               {'name': '位置決めピン (A2)', 'volume': pin[0], 'area': pin[1]},
               {'name': '位置決めピン (A3)', 'volume': pin[0], 'area': pin[1]}],
    'bbox': [[0, 0, -5], [100, 50, 15]],
    'interference': 0,  # ピン φ7.99 は穴 φ8 に入り、干渉しない
    'dxf_main_texts': [],
}

# 3 形状サンプル: 板 120x60x12 (角R6) + 座ぐり穴 2 + 皿穴 2 + 止まり穴 + ボス φ20 x 22 (上端 C2) + ノブ φ10 x 14 (上端 R2.5)
v3 = ((120 * 60 - (4 - pi) * 36) * 12
      - 2 * (cyl(3.3, 12) + cyl(5.5, 6.5) - cyl(3.3, 6.5))
      - 2 * csk_vol(5.5, 10.4, 90, 12)
      - cyl(4, 8)
      + cyl_ch(10, 22, 2, 0)
      + knob_volume(r=5, h=14, ft=2.5))
a3 = (rr_area(120, 60, 6, 12)
      + 2 * cbore_area(6.6, 11, 6.5, None, 12)
      + 2 * csk_area(5.5, 10.4, 90, None, 12)
      + hole_blind(8, 8)
      + cyl_area(10, 22, ('c', 2), None) - 2 * pi * 100       # ボスの底の円 (板の上面と接する) がなくなる
      + cyl_area(5, 14, ('f', 2.5), None) - 2 * pi * 25)      # ノブも同じ
out['3_shape'] = {
    'kind': 'mech', 'step_solids': 1,
    'solids': [{'name': '取付ブラケット', 'volume': v3, 'area': a3}],
    'bbox': [[0, 0, 0], [120, 60, 34]],
    'interference': 0,
    'dxf_main_texts': ['120', '60', '34'],
}

# 4 穴サンプル: 板 100x60x14 + M6 貫通ねじ穴 (下穴 φ5) + M8 止まりねじ穴 (下穴 φ6.8 深さ 13) + 斜め穴 φ6 (30°) + 斜め穴 φ5 (20°) + 長穴 8x28 (縦)
v4 = (100 * 60 * 14 - cyl(2.5, 14) - cyl(3.4, 13) - cyl(3, 14) / cos(30) - cyl(2.5, 14) / cos(20) - slot(8, 28) * 14)
a4 = (2 * (100 * 60 + 100 * 14 + 60 * 14) + hole_through(5, 14) + hole_blind(6.8, 13)
      + tilt_area(6, 14, 30) + tilt_area(5, 14, 20) + slot_area(8, 28, 14))
out['4_holes'] = {
    'kind': 'mech', 'step_solids': 1,
    'solids': [{'name': '取付プレート', 'volume': v4, 'area': a4}],
    'bbox': [[0, 0, 0], [100, 60, 14]],
    'interference': 0,
    'dxf_main_texts': ['100', '60', '14'],
}

# 5 回転体: フランジ R25 x 8 + 軸 R12 (z=8〜40) − 溝 (r 10〜12, z 28〜32) − φ5 穴 6 個 (半径 18、フランジを貫通)
v5 = pi * (25 ** 2 * 8 + 12 ** 2 * 32) - pi * (12 ** 2 - 10 ** 2) * 4 - 6 * cyl(2.5, 8)
a5 = (pi * 25 ** 2                      # フランジの底
      + 2 * pi * 25 * 8                 # フランジの外周
      + pi * (25 ** 2 - 12 ** 2)        # フランジの上面 (穴の分を除く前)
      + 2 * pi * 12 * (32 - 4)          # 軸の外周 (溝の分を除く)
      + 2 * pi * 10 * 4                 # 溝の底
      + 2 * pi * (12 ** 2 - 10 ** 2)    # 溝の上下の面
      + pi * 12 ** 2                    # 軸の上端
      + 6 * hole_through(5, 8))         # 穴 6 個
out['5_revolve'] = {
    'kind': 'mech', 'step_solids': 1,
    'solids': [{'name': 'フランジ付き軸', 'volume': v5, 'area': a5}],
    'bbox': [[-25, -25, 0], [25, 25, 40]],
    'interference': 0,
    'dxf_main_texts': ['50', '40'],
    'note': '回転体は、図面に全体の寸法だけを自動で記入します (警告 W24)',
}

# 6 建築: 外壁 4 + 間仕切り 1 (壁厚 200、高さ 2400)、扉 2、窓 3、室 2 (内法 2800 x 3800)
out['6_arch'] = {
    'kind': 'arch',
    'ifc': {'IfcWall': 5, 'IfcDoor': 2, 'IfcWindow': 3, 'IfcSpace': 2, 'IfcOpeningElement': 5, 'IfcSlab': 1, 'IfcBuildingStorey': 1},
    'space_area_m2': {'リビング': 2.8 * 3.8, '洋室': 2.8 * 3.8},
    'dxf_main_texts': ['6000', '4000', '1000', '900', '2400', '1800'],
}
json.dump(out, sys.stdout, ensure_ascii=False, indent=2)
print()
