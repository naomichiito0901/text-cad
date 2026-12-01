"""理論式 (体積・表面積)。 validate6.py (形状ケース) と tools/verify-pack/expected.py (確認用パックの期待値) で共有する。 計算エンジンは使わない。"""
import math
pi = math.pi
sqrt2 = math.sqrt(2)
tan = lambda a: math.tan(math.radians(a))
sin = lambda a: math.sin(math.radians(a))
cos = lambda a: math.cos(math.radians(a))

# ---------- 理論式 (体積) ----------
cyl = lambda r, h: pi * r * r * h
frus = lambda R, r, h: pi * h / 3 * (R * R + R * r + r * r)
slot = lambda w, L: (L - w) * w + pi * (w / 2) ** 2
B = 60 * 40 * 20


def cyl_ch(r, h, ct=0, cb=0):
    v = cyl(r, h)
    for c in (ct, cb):
        if c:
            v -= cyl(r, c) - frus(r, r - c, c)
    return v


def csk_vol(d, D, ang, depth):
    h = (D - d) / 2 / tan(ang / 2)
    return cyl(d / 2, depth) + frus(D / 2, d / 2, h) - cyl(d / 2, h)


def knob_volume(r=10.0, h=30.0, ct=0, cb=0, ft=0, fb=0, n=400000):
    dz = h / n
    tot = 0.0
    for i in range(n):
        z = (i + 0.5) * dz
        ins = 0.0
        if ct and z > h - ct: ins = z - (h - ct)
        elif cb and z < cb: ins = cb - z
        elif ft and z > h - ft: ins = ft - math.sqrt(max(ft * ft - (z - (h - ft)) ** 2, 0))
        elif fb and z < fb: ins = fb - math.sqrt(max(fb * fb - (fb - z) ** 2, 0))
        tot += pi * (r - ins) ** 2 * dz
    return tot


# ---------- 理論式 (表面積) ----------
def hole_through(d, H):  # 貫通穴: 壁 + 口の円を 2 つ除く
    return pi * d * H - 2 * pi * (d / 2) ** 2


def hole_blind(d, depth):  # 止まり穴: 壁だけ増える (底の円が口の円を相殺する)
    return pi * d * depth


def cbore_area(d, D, cd, depth, H):  # 座ぐり穴 (depth=None なら貫通)
    r, R = d / 2, D / 2
    through = depth is None
    dep = H if through else depth
    return -pi * R * R + pi * D * cd + pi * (R * R - r * r) + pi * d * (dep - cd) + (-pi * r * r if through else pi * r * r)


def csk_area(d, D, ang, depth, H):  # 皿穴 (depth=None なら貫通)
    r, R = d / 2, D / 2
    a = ang / 2
    dR = R - r
    h, slant = dR / tan(a), dR / sin(a)
    through = depth is None
    dep = H if through else depth
    return pi * (R + r) * slant + pi * d * (dep - h) - pi * R * R + (-pi * r * r if through else pi * r * r)


def tilt_area(d, H, ang):  # 斜め穴 (口の楕円が板の中に収まる場合)
    return pi * d * H / cos(ang) - 2 * pi * (d / 2) ** 2 / cos(ang)


def slot_area(w, L, H):
    return -2 * slot(w, L) + (2 * (L - w) + pi * w) * H


def rr_area(W, D, R, H):  # 角 R の板
    A = W * D - (4 - pi) * R * R
    P = 2 * (W + D) - 8 * R + 2 * pi * R
    return 2 * A + P * H


def cyl_area(r, h, top=None, bot=None):  # 端面を (種類 'c'|'f', 値) で加工した円柱
    tot, lat = 0.0, h
    for e in (top, bot):
        if e is None:
            tot += pi * r * r
        else:
            k, v = e
            lat -= v
            tot += pi * (r - v) ** 2
            tot += pi * (2 * r - v) * v * sqrt2 if k == 'c' else 2 * pi * v * ((r - v) * pi / 2 + v)
    return tot + 2 * pi * r * lat
