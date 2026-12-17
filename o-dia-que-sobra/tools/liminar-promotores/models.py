"""The cutouts of the 1998 promotion, the iron rack and the tarps (the liminal expansion, part 2), for the new picture. One builder each,
in the frame of the piece (metres; x right, y up, z the front; the origin at the feet, as src/models/liminar/recortes.js places it).

A cutout is FLAT: one plate of cardboard 3 cm thick, cut to the outline of a person, printed on both faces, its cut edge showing the
flutes. The outline, the two prints and the shapes of the rack and of the tarps are not written here: they are read from the block
SHAPES of src/models/liminar/recortes.js (the very numbers the procedural pieces of the 1998 mode are made of), so the two pictures
never disagree. The printed mouth is not painted: the game draws it on its own small plane in both pictures (the smile it widens).

    <blender> --background --factory-startup --python tools/models/bake.py -- --area liminar-promotores

SPECS: name -> { build, tex, env, details, nodes, ... } (tools/models/bake.py). Every name is a .glb in assets/liminar-promotores/."""
import json
import math
import os
import re
import numpy as np
from mathutils import Vector, geometry
from atlas import smooth, vnoise, fbm, mix

K = None
HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.normpath(os.path.join(HERE, '..', '..'))
_src = open(os.path.join(GAME, 'src', 'models', 'liminar', 'recortes.js'), encoding='utf-8').read()
SHAPES = json.loads(re.search(r'/\*SHAPES-BEGIN\*/\s*export const SHAPES = (.*?);\s*/\*SHAPES-END\*/', _src, re.S).group(1))


def begin(kit):
    global K
    K = kit


def rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def M(name):
    return {
        'print': K.mat((0.85, 0.82, 0.75), 'plain'),          # the printed faces (the print is painted over it, texel by texel)
        'edge': K.mat(rgb(SHAPES['papelao']), 'plain'),       # the cut edge: corrugated cardboard
        'strut': K.mat(rgb('#86683f'), 'plain'),
        'iron': K.mat(rgb(SHAPES['gabarito']['ferro']), 'steel'),
        'tarp': K.mat(rgb(SHAPES['lona']['cor']), 'plastic'),
    }[name]


# ============================================================================================================ the cutouts
def plate(outline, t):
    """The plate: the front and the back cut by the outline (triangulated, one piece each), and the edge strip (one piece), each face with its
    own vertices so that the normals of the faces do not mix."""
    pr, ed = M('print'), M('edge')
    pts = [Vector((x, y, 0.0)) for x, y in outline]
    tris = geometry.tessellate_polygon([pts])
    lo = np.min(np.array(outline), 0); hi = np.max(np.array(outline), 0)
    cxy = (lo + hi) / 2; hxy = (hi - lo) / 2
    for side in (1, -1):
        pc = K._piece((cxy[0], cxy[1], side * t / 2), [Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, side))], (hxy[0], hxy[1], 0.0005))
        b = len(K.v)
        K.v.extend((x, y, side * t / 2) for x, y in outline)
        for a, bb, c in tris:
            p, q, r = pts[a], pts[bb], pts[c]
            ccw = (q - p).cross(r - p).z > 0
            f = (a, bb, c) if ccw == (side > 0) else (a, c, bb)
            K._face(tuple(b + i for i in f), pr, pc)
    pe = K._piece((cxy[0], cxy[1], 0), [Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))], (hxy[0], hxy[1], t / 2))
    area = sum(outline[i][0] * outline[(i + 1) % len(outline)][1] - outline[(i + 1) % len(outline)][0] * outline[i][1] for i in range(len(outline)))
    s = 1 if area > 0 else -1
    for i in range(len(outline)):
        (x0, y0), (x1, y1) = outline[i], outline[(i + 1) % len(outline)]
        b = len(K.v)
        K.v.extend([(x0, y0, t / 2), (x0, y0, -t / 2), (x1, y1, -t / 2), (x1, y1, t / 2)])
        q = (b, b + 1, b + 2, b + 3)
        # outward: the edge's normal in the plane is (dy, -dx) for a counter-clockwise outline
        P = [Vector(K.v[j]) for j in q]
        n = (P[1] - P[0]).cross(P[2] - P[0])
        out = Vector((s * (y1 - y0), -s * (x1 - x0), 0))
        K._face(q if n.dot(out) > 0 else tuple(reversed(q)), ed, pe)


def strut():
    A = SHAPES['apoio']
    K.box((A['w'], A['h'], A['t']), tuple(A['c']), M('strut'), rot=(A['rx'], 0, 0), bev=0.003)


def cutout(tipo):
    def build():
        plate(SHAPES['recortes'][tipo]['contorno'], SHAPES['espessura'])
        strut()
    return build


def _mask(k, a, x, y):
    if k == 'r':
        return (x >= a[0]) & (x <= a[2]) & (y >= a[1]) & (y <= a[3])
    if k == 'e':
        return ((x - a[0]) / a[2]) ** 2 + ((y - a[1]) / a[3]) ** 2 <= 1.0
    if k == 'l':
        x0, y0, x1, y1, w = a
        dx, dy = x1 - x0, y1 - y0
        L2 = max(dx * dx + dy * dy, 1e-12)
        u = np.clip(((x - x0) * dx + (y - y0) * dy) / L2, 0, 1)
        return np.hypot(x - (x0 + u * dx), y - (y0 + u * dy)) <= w / 2
    if k == 'p':
        inside = np.zeros(len(x), bool)
        n = len(a)
        for i in range(n):
            (xa, ya), (xb, yb) = a[i], a[(i + 1) % n]
            cross = ((ya > y) != (yb > y)) & (x < (xb - xa) * (y - ya) / ((yb - ya) if yb != ya else 1e-12) + xa)
            inside ^= cross
        return inside
    return np.zeros(len(x), bool)


def details_cutout(tipo):
    S = SHAPES['recortes'][tipo]

    def d(c):
        pr = c.mat_is(M('print')); nz = c.N[:, 2]
        fade = 0.93 + 0.1 * fbm(c.P, 3.0, 2, 301)                        # the print faded in large soft patches
        for sel, lst in ((pr & (nz > 0.5), S['frente']), (pr & (nz < -0.5), S['verso'])):
            idx = np.where(sel)[0]
            if not len(idx):
                continue
            x, y = c.x[idx], c.y[idx]
            col = np.tile(np.array(rgb(SHAPES['papelao'])), (len(idx), 1))
            for k, a, h in lst:
                m = _mask(k, a, x, y)
                col[m] = rgb(h)
            # the halftone of a cheap print: a faint dot screen, and the ink a little paler toward the paper
            dots = (np.sin(x * 2 * math.pi / 0.004) * np.sin(y * 2 * math.pi / 0.004) > 0.6).astype(float)
            col = col * (1 - 0.04 * dots[:, None])
            col = mix(col, np.array((0.86, 0.83, 0.76)), np.full(len(idx), 0.06))
            c.col[idx] = col * fade[idx, None]
        # the cut edge: two liners and the wave of the flute between them
        e = np.where(c.mat_is(M('edge')))[0]
        if len(e):
            z, s = c.z[e], c.x[e] + c.y[e]
            col = c.col[e]
            for k, z0 in enumerate((-0.0075, 0.0075)):
                wave = z0 + 0.0055 * np.sin(s * 2 * math.pi / 0.008 + k * 1.7)
                col = mix(col, col * 0.55, (np.abs(z - wave) < 0.0012).astype(float))
            col = mix(col, np.minimum(col * 1.2, 1), (np.abs(z) > 0.0135).astype(float))
            c.col[e] = col
        # the strut: plain brown board with a creased fold near its top
        st = np.where(c.mat_is(M('strut')))[0]
        if len(st):
            c.col[st] = c.col[st] * (1 - 0.25 * (np.abs(c.y[st] - 0.92) < 0.01))[:, None]
    return d


# ============================================================================================================ the rack and the tarps
def gabarito():
    G = SHAPES['gabarito']
    n, W, D, H = G['vagas'], G['largura'], G['fundo'], G['altura']
    L = n * W
    iron = M('iron')
    for z in (-D / 2 + 0.03, D / 2 - 0.03):
        K.box((L + 0.06, 0.04, 0.04), (0, 0.02, z), iron, bev=0.004)
    for i in range(n + 1):
        x = -L / 2 + i * W
        K.box((0.035, 0.04, D), (x, 0.03, 0), iron, bev=0.004)
        K.box((0.035, H, 0.035), (x, H / 2, -D / 2 + 0.03), iron, bev=0.004)
        K.box((0.03, 0.5, 0.03), (x, 0.27, D / 2 - 0.03), iron, bev=0.003)
        K.box((0.05, 0.006, 0.05), (x, 0.003, -D / 2 + 0.03), iron, bev=0.0)          # the foot plate
    K.box((L + 0.06, 0.035, 0.035), (0, H, -D / 2 + 0.03), iron, bev=0.004)
    K.box((L + 0.06, 0.03, 0.03), (0, 0.5, D / 2 - 0.03), iron, bev=0.003)
    for i in range(n):                                                                      # a slot's channel on the floor rails
        x = -L / 2 + W * (i + 0.5)
        for dz in (-0.03, 0.03):
            K.box((W - 0.08, 0.025, 0.008), (x, 0.0525, dz), iron, bev=0.0)


def details_iron(c):
    m = np.where(c.mat_is(M('iron')))[0]
    if not len(m):
        return
    P = c.P[m]
    rust = smooth(0.55, 0.8, fbm(P, 14.0, 3, 401)) * (0.6 + 0.4 * (1 - smooth(0.0, 0.4, c.y[m])))
    c.col[m] = mix(c.col[m], np.array(rgb(SHAPES['gabarito']['ferrugem'])), np.clip(rust * 0.8, 0, 1))


def _wr(seed, a, b):
    s = math.sin(a * 12.9898 + b * 78.233 + seed * 37.719) * 43758.5453
    return s - math.floor(s)


def tarp_rings(profile, seed, sides=18, x0=0.0):
    rings = []
    for i, (y, rx, rz) in enumerate(profile):
        ring = []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            w = 1 + (_wr(seed, k, i) - 0.5) * 0.14
            ring.append((x0 + math.cos(a) * rx * w, y + ((_wr(seed, i, k) - 0.5) * 0.02 if i else 0.0), math.sin(a) * rz * w))
        rings.append(ring)
    return rings


def lona():
    tp = M('tarp')
    K.loft(tarp_rings(SHAPES['lona']['coberta'], 11), tp, cap0=False, cap1=True)
    K.node = 'chao'
    K.loft(tarp_rings(SHAPES['lona']['chao'], 21, x0=2.0), tp, cap0=False, cap1=True)
    K.node = ''


def details_tarp(c):
    m = np.where(c.mat_is(M('tarp')))[0]
    if not len(m):
        return
    P = c.P[m]
    folds = np.abs(np.sin(c.y[m] * 38 + 5 * vnoise(P[:, 0] * 6, P[:, 1] * 2, P[:, 2] * 6, 501)))
    weave = vnoise(P[:, 0] * 500, P[:, 1] * 500, P[:, 2] * 500, 502)
    col = c.col[m] * (0.9 + 0.12 * smooth(0.6, 1.0, folds))[:, None] * (0.97 + 0.06 * weave)[:, None]
    dust = smooth(0.5, 0.9, c.N[m, 1]) * 0.1
    c.col[m] = mix(col, np.array((0.55, 0.53, 0.48)), dust)


FLOOR = ([(-3, 0, -3), (3, 0, -3), (3, 0, 3), (-3, 0, 3)], [(3, 2, 1, 0)])

SPECS = {
    **{f'recorte-{t}': dict(build=cutout(t), tex=1024, env=[FLOOR], details=details_cutout(t), reach=0.03, far=0.4, grime=0.5, foot=0.12, dust=0.6)
       for t in SHAPES['recortes']},
    'gabarito': dict(build=gabarito, tex=512, env=[FLOOR], details=details_iron, reach=0.04, far=0.4, grime=1.2),
    'lona': dict(build=lona, tex=512, env=[FLOOR], details=details_tarp, nodes={'chao': (2.0, 0, 0)}, reach=0.04, far=0.5, grime=0.8),
}
WORLD = {}
