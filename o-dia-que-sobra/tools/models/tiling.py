"""What the large surfaces of the new picture share (the store's room, the apron, the facade): noise that tiles, a planar grid
of quads with holes (the vertex colours carry the occlusion and the dirt), the lines of such a grid, and the occlusion of
each vertex by rays. Taken out of tools/loja/shell.py as it was (the store's room bakes to the same bytes). Deterministic."""
import math
import numpy as np
from mathutils import Vector

STEP = 0.2


def _h(ix, iy, seed):
    h = (ix * 374761393 + iy * 668265263 + seed * 974711) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1103515245) & 0xFFFFFFFF
    h = ((h ^ (h >> 15)) * 2246822519) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def pnoise(u, v, pu, pv, seed):
    """Value noise over u, v in lattice cells, repeating every pu x pv cells (pv = 0: no repeat along v)."""
    iu, iv = np.floor(u).astype(np.int64), np.floor(v).astype(np.int64)
    fu, fv = u - iu, v - iv
    fu, fv = fu * fu * (3 - 2 * fu), fv * fv * (3 - 2 * fv)
    w = lambda a: np.mod(a, pu)
    z = (lambda a: np.mod(a, pv)) if pv else (lambda a: a)
    return ((1 - fu) * (1 - fv) * _h(w(iu), z(iv), seed) + fu * (1 - fv) * _h(w(iu + 1), z(iv), seed)
            + (1 - fu) * fv * _h(w(iu), z(iv + 1), seed) + fu * fv * _h(w(iu + 1), z(iv + 1), seed))


def pfbm(u, v, f, pv_on, oct, seed):
    """fbm of u, v in [0, 1) (one repeat), f cells per repeat at the first octave."""
    s, a, tot = 0.0, 0.5, 0.0
    for i in range(oct):
        s = s + a * pnoise(u * f, v * f, f, f if pv_on else 0, seed + i * 31)
        tot += a; a *= 0.5; f *= 2
    return s / tot


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def lerp(c, d, k):
    k = np.asarray(k)[..., None]
    return c * (1 - k) + np.asarray(d) * k

class Mesh:
    def __init__(self):
        self.v, self.f, self.uv, self.n = [], [], [], []

    def grid(self, origin, du, dv, us, vs, normal, uvf, holes=()):
        """A planar grid: point = origin + du * u + dv * v for u in us, v in vs; cells whose centre is in a hole are left out.
        uvf(point) -> (u, v) of the texture."""
        o, du, dv = Vector(origin), Vector(du), Vector(dv)
        idx = {}
        def vid(i, j):
            if (i, j) not in idx:
                p = o + du * us[i] + dv * vs[j]
                idx[(i, j)] = len(self.v); self.v.append(tuple(p)); self.uv.append(uvf(p)); self.n.append(tuple(normal))
            return idx[(i, j)]
        nrm = Vector(normal)
        flip = du.cross(dv).dot(nrm) < 0
        for i in range(len(us) - 1):
            for j in range(len(vs) - 1):
                cu, cv = (us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2
                if any(h[0] < cu < h[2] and h[1] < cv < h[3] for h in holes):
                    continue
                q = [vid(i, j), vid(i + 1, j), vid(i + 1, j + 1), vid(i, j + 1)]
                self.f.append(tuple(reversed(q)) if flip else tuple(q))


def lines(a, b, extra=(), step=STEP):
    s = set([a, b] + [x for x in extra if a <= x <= b])
    k = math.ceil(a / step) * step
    while k < b:
        s.add(round(k, 4)); k += step
    out = sorted(s)
    clean = [out[0]]
    for x in out[1:]:
        if x - clean[-1] > 0.02:
            clean.append(x)
        else:
            clean[-1] = x if x in (a, b) or x in extra else clean[-1]
    return clean


def vertex_ao(mesh, tree, far, rays=24, lo=0.58):
    H_ = []
    for k in range(rays):
        u = (k + 0.5) / rays; r = math.sqrt(u); a = k * 2.399963
        H_.append((r * math.cos(a), math.sqrt(max(0.0, 1 - u)), r * math.sin(a)))
    out = np.ones(len(mesh.v))
    for i, (p, n) in enumerate(zip(mesh.v, mesh.n)):
        nn = Vector(n); p = Vector(p)
        ref = Vector((1, 0, 0)) if abs(nn.x) < 0.9 else Vector((0, 0, 1))
        tu = (ref - nn * ref.dot(nn)).normalized(); tv = nn.cross(tu)
        o = p + nn * 0.004
        got = 0
        for hx, hy, hz in H_:
            if tree.ray_cast(o, tu * hx + nn * hy + tv * hz, far)[0] is None:
                got += 1
        out[i] = got / rays
    return lo + (1 - lo) * out ** 0.85


def vnoise2(x, y, seed):
    xi, yi = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64)
    fx, fy = x - xi, y - yi
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    return ((1 - fx) * (1 - fy) * _h(xi, yi, seed) + fx * (1 - fy) * _h(xi + 1, yi, seed) + (1 - fx) * fy * _h(xi, yi + 1, seed) + fx * fy * _h(xi + 1, yi + 1, seed))
