"""実 CAD での確認用パック (tools/verify-pack/make.js が $CAD_OUT/verify-pack に作ったもの) を、アプリとは別の道具で読み直して、
解析式の期待値 (expected.json) と照合する。 FreeCAD・LibreCAD で人が確かめることを、OpenCascade・ezdxf・ifcopenshell で機械的に行う。

- STEP (AP242・AP214): 有効 / 立体の数 / 立体ごとの体積・表面積 (1e-4) / 全体の外形 (1e-3 mm) / スキーマ
- DXF: 読める (ezdxf の audit にエラーなし) / 用紙の外形 (図枠) / 文字 (期待の寸法の文字が最初の図面にある) / レイヤ
- IFC: 読める / 個数 / 室の床面積
- 手順書.md に、期待値の数字が書かれている
"""
import json, os, re, sys
import ezdxf
import ifcopenshell
from OCP.STEPControl import STEPControl_Reader
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.GProp import GProp_GProps
from OCP.BRepGProp import BRepGProp
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_SOLID
from OCP.TopoDS import TopoDS
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib

D = os.environ.get('CAD_OUT', '/tmp/cad-out') + '/verify-pack/'
E = json.load(open(D + 'expected.json'))
M = json.load(open(D + 'measured-by-app.json'))
SCHEMA = {'AP242': 'AP242_MANAGED_MODEL_BASED_3D_ENGINEERING_MIM_LF', 'AP214': 'AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'}
ok = True
rows = []


def fail(msg):
    global ok
    ok = False
    print('   ^^^', msg)


def solids_of(shp):
    e = TopExp_Explorer(shp, TopAbs_SOLID)
    out = []
    while e.More():
        out.append(TopoDS.Solid_s(e.Current()) if hasattr(TopoDS, "Solid_s") else TopoDS.Solid(e.Current()))
        e.Next()
    return out


def props(shp):
    g = GProp_GProps(); BRepGProp.VolumeProperties_s(shp, g)
    a = GProp_GProps(); BRepGProp.SurfaceProperties_s(shp, a)
    return g.Mass(), a.Mass()


def bbox(shp):
    b = Bnd_Box(); b.SetGap(0); BRepBndLib.AddOptimal_s(shp, b, False, False)
    return [[b.CornerMin().X(), b.CornerMin().Y(), b.CornerMin().Z()], [b.CornerMax().X(), b.CornerMax().Y(), b.CornerMax().Z()]]


print(f"{'ケース':12} {'形式':6} {'有効':4} {'立体':4} {'体積の差':>10} {'面積の差':>10} {'外形の差(mm)':>12}")
for cid, e in E.items():
    if e['kind'] != 'mech':
        continue
    for fmt in ('AP242', 'AP214'):
        fn = D + f'{cid}/{cid}_{fmt}.step'
        text = open(fn).read()
        r = STEPControl_Reader(); r.ReadFile(fn); r.TransferRoots(); shp = r.OneShape()
        valid = BRepCheck_Analyzer(shp).IsValid()
        sols = sorted(((props(s), s) for s in solids_of(shp)), key=lambda q: q[0][0])
        want = sorted(e['solids'], key=lambda s: s['volume'])
        dv = da = 0.0
        good = valid and len(sols) == e['step_solids'] == len(want) and SCHEMA[fmt] in text.replace('\n', ' ')
        if good:
            for ((v, a), _), w in zip(sols, want):
                dv = max(dv, abs(v - w['volume']) / w['volume']); da = max(da, abs(a - w['area']) / w['area'])
            good = dv < 1e-4 and da < 1e-4
        # 部品名: 「ASCII の識別名 + 日本語名」。 \X2\ を戻すと日本語名が読める (FreeCAD は戻さないので、先頭の ASCII で見分ける)
        pn = [re.sub(r'\\X2\\([0-9A-F]+)\\X0\\', lambda m: bytes.fromhex(m.group(1)).decode('utf-16-be'), m0) for m0 in re.findall(r"PRODUCT\('([^']*)'", text)]
        if not pn or not all(re.match(r'^[A-Za-z0-9_]+ ', n) for n in pn) or len(set(pn)) != len(pn):
            good = False
            print('   部品名:', pn)
        elif fmt == 'AP242':
            print('   部品名:', pn)
        bb = bbox(shp)
        db = max(abs(bb[i][j] - e['bbox'][i][j]) for i in range(2) for j in range(3))
        good = good and db < 1e-3
        print(f"{cid if fmt == 'AP242' else '':12} {fmt:6} {str(valid):4} {len(sols):4d} {dv * 100:9.5f}% {da * 100:9.5f}% {db:12.6f}")
        if not good:
            fail(f'{cid} {fmt}: 不一致 (有効 {valid} / 立体 {len(sols)} 期待 {e["step_solids"]} / スキーマ {SCHEMA[fmt] in text.replace(chr(10), " ")})')

print()
print(f"{'DXF':34} {'用紙':>12} {'図形':>5} {'文字':>5} {'audit':>6} {'期待の文字':>10}")
for cid, e in E.items():
    for k, dr in enumerate(M[cid]['drawings']):
        fn = D + f'{cid}/{dr["file"]}'
        doc = ezdxf.readfile(fn)
        a = doc.audit()
        ms = list(doc.modelspace())
        texts = [x.dxf.text for x in ms if x.dxftype() == 'TEXT']
        frame = [x for x in ms if x.dxftype() == 'LINE' and x.dxf.layer == 'FRAME']
        xs = [p for x in frame for p in (x.dxf.start.x, x.dxf.end.x)]; ys = [p for x in frame for p in (x.dxf.start.y, x.dxf.end.y)]
        w, h = (max(xs) - min(xs), max(ys) - min(ys)) if frame else (0, 0)
        # 図枠は用紙の内側 (余白あり)。 用紙全体は 0〜420 x 0〜297 (A3)
        allx = [p for x in ms if x.dxftype() == 'LINE' for p in (x.dxf.start.x, x.dxf.end.x)]
        ally = [p for x in ms if x.dxftype() == 'LINE' for p in (x.dxf.start.y, x.dxf.end.y)]
        paper = (round(max(allx) - min(allx)), round(max(ally) - min(ally)))
        good = len(a.errors) == 0 and paper == (420, 297) and len(texts) > 5 and {'FRAME', 'TBLOCK'} <= {l.dxf.name for l in doc.layers}
        miss = []
        if k == 0:
            miss = [t for t in e['dxf_main_texts'] if t not in texts]
            good = good and not miss

        print(f"{dr['file']:34} {paper[0]:>5}x{paper[1]:<5} {len(ms):5d} {len(texts):5d} {len(a.errors):6d} {('不足 ' + ','.join(miss)) if miss else 'ok':>10}")
        if not good:
            fail(f'{dr["file"]}: 不一致 (用紙 {paper} / audit {len(a.errors)} / 不足の文字 {miss})')

print()
e = E['6_arch']
f = ifcopenshell.open(D + '6_arch/6_arch.ifc')
cnt = {k: len(f.by_type(k)) for k in e['ifc']}
good = f.schema == 'IFC4' and all(cnt[k] == v for k, v in e['ifc'].items())
print('IFC:', f.schema, cnt)
if not good:
    fail(f'IFC の個数が期待と違います (期待 {e["ifc"]})')
# 要素の名前: 具体的 (外壁 南・間仕切り 1・D1・W1 など)・ObjectType / Description / Tag が付く・名前が重複しない
walls = sorted(w.Name for w in f.by_type('IfcWall'))
want_walls = ['外壁 北', '外壁 南', '外壁 東', '外壁 西', '間仕切り 1']
if walls != sorted(want_walls):
    fail(f'壁の名前 {walls} (期待 {sorted(want_walls)})')
if sorted(d.Name for d in f.by_type('IfcDoor')) != ['D1', 'D2'] or sorted(w.Name for w in f.by_type('IfcWindow')) != ['W1', 'W2', 'W3']:
    fail('扉・窓の名前が D1 D2 / W1 W2 W3 ではありません')
prods = [x for x in f.by_type('IfcProduct') if not x.is_a('IfcSite') and not x.is_a('IfcBuilding') and not x.is_a('IfcBuildingStorey')]
for x in prods:
    if not (x.Name and x.ObjectType and x.Description):
        fail(f'{x.is_a()} {x.Name}: Name / ObjectType / Description のどれかが空です')
    if not x.is_a('IfcSpace') and not x.Tag:
        fail(f'{x.is_a()} {x.Name}: Tag が空です')
names = [x.Name for x in prods if not x.is_a('IfcOpeningElement')]
if len(set(names)) != len(names):
    fail(f'要素の名前が重複しています: {names}')
print('IFC 要素の名前:', sorted(names))
areas = {}
for sp in f.by_type('IfcSpace'):
    for rel in (sp.IsDefinedBy or []):
        pd = rel.RelatingPropertyDefinition
        if pd.is_a('IfcElementQuantity'):
            for q in pd.Quantities:
                if q.is_a('IfcQuantityArea'):
                    areas[sp.LongName or sp.Name] = q.AreaValue
print('室の床面積 (㎡):', areas)
for name, want in e['space_area_m2'].items():
    got = areas.get(name)
    if got is None or abs(got - want) > 1e-6:
        fail(f'室「{name}」の床面積 {got} (期待 {want})')

doc = open(D + '手順書.md', encoding='utf-8').read()
for cid, ex in E.items():
    if ex['kind'] == 'mech':
        for s in ex['solids']:
            for key in ('volume', 'area'):
                if f"{s[key]:.2f}" not in doc:
                    fail(f'手順書に {cid} の {key} {s[key]:.2f} がありません')
for need in ('FreeCAD', 'LibreCAD', 'AP242', 'AP214', '10.64'):
    if need not in doc:
        fail(f'手順書に「{need}」がありません')
print('ALL OK:', ok)
sys.exit(0 if ok else 1)
