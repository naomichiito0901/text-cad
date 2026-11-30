"""features の形の STEP (test26.js が ft_<ケース>.step に書き出したもの) を、OpenCascade で読み直し、理論式と照合する。
形状ケースは validate6.py と同じ理論式 (体積・表面積)、すべてのケースで、今の parts: の経路の STEP (k_<ケース>.step) と、
立体の数・体積・表面積が一致することを確かめる。
"""
import os, sys
S = os.environ.get('CAD_OUT', '/tmp/cad-out') + '/'
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'validate6.py'), encoding='utf8').read()
ns = {'__name__': 'v6'}
exec(compile(src[:src.index('SCHEMA =')], 'validate6-head', 'exec'), ns)  # 理論式・読み込みの部品だけを使う
CASES, THEORY, load, props, count = ns['CASES'], ns['THEORY'], ns['load'], ns['props'], ns['count']
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.TopAbs import TopAbs_SOLID
ok = True
print(f"{'case':8} {'有効':4} {'立体':3} {'体積':>10} {'面積':>10} | {'今の経路との差(体積/面積)':>22} | {'理論体積差':>9} {'理論面積差':>9}")
for k in CASES:
    f, l = load(S + f'ft_{k}.step'), load(S + f'k_{k}.step')
    (fv, fa), (lv, la) = props(f), props(l)
    fs, ls = count(f, TopAbs_SOLID), count(l, TopAbs_SOLID)
    dv, da = abs(fv - lv) / lv, abs(fa - la) / la
    good = BRepCheck_Analyzer(f).IsValid() and fs == ls and dv < 1e-9 and da < 1e-9
    tail = ''
    th = THEORY.get(k)
    if th:
        ev, ea = abs(fv - th[0]) / th[0], abs(fa - th[1]) / th[1]
        good = good and ev < 1e-4 and ea < 1e-4
        tail = f'{ev * 100:8.4f}% {ea * 100:8.4f}%'
    ok &= good
    print(f"{k:8} {str(BRepCheck_Analyzer(f).IsValid()):4} {fs:3d} {fv:10.2f} {fa:10.2f} | {dv:9.1e} {da:9.1e}        | {tail:>19}")
    if not good:
        print(f'   ^^^ {k}: 不一致あり')
print('ALL OK:', ok)
sys.exit(0 if ok else 1)
