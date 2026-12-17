"""The shapes of the store's models, in the game's own frame: metres, x to the right, y up, z toward the front of the
object (the face the game calls +z). Every call adds one PIECE to the kit: its faces, its material and the piece's
own frame (centre, axes, half sizes, a number of its own), which the painter reads (grain along a board, a tone per
piece, wear along its own edges).

Adapted from the kit of the Sinal de Vida (sinal-de-vida/tools/models/metal.py and tools/props/procedural.py): a box
thick enough gets real chamfers on its twelve edges, each vertex has ONE normal weighted by the area of the faces
round it (the big faces stay flat, the chamfers carry the turn); a thin box is six flat faces. Deterministic: no
clock and no unseeded random."""
import math
import numpy as np
from mathutils import Vector, Euler


class Kit:
    def __init__(self):
        self.v, self.f, self.fmat, self.fpiece = [], [], [], []
        self.frames = []          # per piece: (centre, axes 3x3 rows (longest side first), half sizes, rnd 0..1)
        self.mats = {}            # name -> (rgb display 0..1, kind)
        self.nodes = {}           # piece index -> node name ('' is the main mesh)
        self.node = ''

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def mat(self, rgb, kind='plain'):
        name = f'{kind}:{rgb[0]:.3f},{rgb[1]:.3f},{rgb[2]:.3f}'
        self.mats[name] = (tuple(rgb), kind)
        return name

    def _piece(self, c, axes, half):
        i = len(self.frames)
        h = (i * 2654435761 + 97) & 0xFFFFFFFF
        h = ((h ^ (h >> 15)) * 2246822519) & 0xFFFFFFFF
        rnd = ((h ^ (h >> 13)) & 0xFFFF) / 65535.0
        order = sorted(range(3), key=lambda k: -half[k])
        self.frames.append((tuple(c), [tuple(axes[k]) for k in order], tuple(half[k] for k in order), rnd))
        self.nodes[i] = self.node
        return i

    def _face(self, idx, mat, piece):
        self.f.append(tuple(idx)); self.fmat.append(mat); self.fpiece.append(piece)

    # ---- shapes -------------------------------------------------------------------------------------------------
    def box(self, size, c, mat, rot=(0, 0, 0), bev=0.006, skip=()):
        """A box of full `size` centred on c. bev: the chamfer (0 = sharp). skip: faces left out, of '+x -x +y -y +z -z'
        (only for a sharp box: a face that is never seen, against a wall or under the floor)."""
        ax = axes_of(rot)
        c = Vector(c)
        h = [s / 2 for s in size]
        pc = self._piece(c, ax, h)
        pt = lambda q: tuple(c + ax[0] * q[0] + ax[1] * q[1] + ax[2] * q[2])
        ch = min(bev, min(size) * 0.3)
        if ch >= 0.002 and min(size) >= 0.012:
            idx = {}
            for sx in (-1, 1):
                for sy in (-1, 1):
                    for sz in (-1, 1):
                        s = (sx, sy, sz)
                        for a in range(3):
                            q = [s[k] * (h[k] - (0 if k == a else ch)) for k in range(3)]
                            idx[(s, a)] = len(self.v); self.v.append(pt(q))
            n0 = len(self.f)
            for a in range(3):
                b1, b2 = (a + 1) % 3, (a + 2) % 3
                for sa in (-1, 1):
                    q = []
                    for s1, s2 in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                        s = [0, 0, 0]; s[a] = sa; s[b1] = s1; s[b2] = s2; q.append(idx[(tuple(s), a)])
                    self._face(q, mat, pc)
            for a in range(3):
                b1, b2 = (a + 1) % 3, (a + 2) % 3
                for s1 in (-1, 1):
                    for s2 in (-1, 1):
                        lo = [0, 0, 0]; lo[a] = -1; lo[b1] = s1; lo[b2] = s2; hi = list(lo); hi[a] = 1
                        self._face((idx[(tuple(lo), b1)], idx[(tuple(hi), b1)], idx[(tuple(hi), b2)], idx[(tuple(lo), b2)]), mat, pc)
            for s in [(sx, sy, sz) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]:
                self._face((idx[(s, 0)], idx[(s, 1)], idx[(s, 2)]), mat, pc)
            self._outward_each(n0, c)
        else:
            names = {(0, 1): '+x', (0, -1): '-x', (1, 1): '+y', (1, -1): '-y', (2, 1): '+z', (2, -1): '-z'}
            n0 = len(self.f)
            for a in range(3):
                b1, b2 = (a + 1) % 3, (a + 2) % 3
                for sa in (-1, 1):
                    if names[(a, sa)] in skip:
                        continue
                    q = []
                    for s1, s2 in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                        s = [0, 0, 0]; s[a] = sa * h[a]; s[b1] = s1 * h[b1]; s[b2] = s2 * h[b2]
                        q.append(len(self.v)); self.v.append(pt(s))
                    self._face(q, mat, pc)
            self._outward_each(n0, c)
        return pc

    def quad(self, corners, mat, piece=None, c=None):
        """One flat face from four points, counter-clockwise seen from the side it faces (its own piece unless given)."""
        P = [Vector(p) for p in corners]
        if piece is None:
            cc = sum(P, Vector()) / 4
            u = (P[1] - P[0]); w = (P[3] - P[0]); n = u.cross(w)
            piece = self._piece(cc, [u.normalized(), w.normalized(), n.normalized()], (u.length / 2, w.length / 2, 0.0005))
        b = len(self.v)
        self.v.extend(tuple(p) for p in P)
        self._face((b, b + 1, b + 2, b + 3), mat, piece)
        return piece

    def loft(self, rings, mat, cap0=True, cap1=True, closed=True, piece=None, c=None, half=None, axes=None):
        """Rings of the same number of points joined in order (closed loops); caps on the first and the last."""
        rings = [[Vector(p) for p in r] for r in rings]
        n = len(rings[0])
        allp = [p for r in rings for p in r]
        cc = Vector(c) if c is not None else sum(allp, Vector()) / len(allp)
        if piece is None:
            lo = np.min(np.array([tuple(p) for p in allp]), 0); hi = np.max(np.array([tuple(p) for p in allp]), 0)
            piece = self._piece(cc, axes or [Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))], half or tuple((hi - lo) / 2))
        base = len(self.v)
        for r in rings:
            self.v.extend(tuple(p) for p in r)
        n0 = len(self.f)
        span = n if closed else n - 1
        for i in range(len(rings) - 1):
            for j in range(span):
                a, b = base + i * n + j, base + i * n + (j + 1) % n
                self._face((a, b, b + n, a + n), mat, piece)
        if cap0:
            self._face(tuple(base + j for j in reversed(range(n))), mat, piece)
        if cap1:
            self._face(tuple(base + (len(rings) - 1) * n + j for j in range(n)), mat, piece)
        self._outward_each(n0, cc, by_volume=True)
        return piece

    def lathe(self, c, axis, profile, sides, mat, ref=None, phase=0.0, cap0=True, cap1=True, squash=1.0):
        """A turned piece: profile [(distance along axis, radius)], closed at both ends unless told."""
        c, axis = Vector(c), Vector(axis).normalized()
        ref = Vector(ref) if ref is not None else (Vector((1, 0, 0)) if abs(axis.x) < 0.9 else Vector((0, 0, 1)))
        u = (ref - axis * ref.dot(axis)).normalized(); v = axis.cross(u)
        rings = [[c + axis * h + (u * math.cos(phase + 2 * math.pi * k / sides) + v * squash * math.sin(phase + 2 * math.pi * k / sides)) * max(r, 1e-4)
                  for k in range(sides)] for h, r in profile]
        rmax = max(r for _, r in profile); hs = [h for h, _ in profile]
        mid = c + axis * (min(hs) + max(hs)) / 2
        return self.loft(rings, mat, cap0, cap1, c=mid, axes=[axis, u, v], half=((max(hs) - min(hs)) / 2, rmax, rmax))

    def cyl(self, r, h, c, mat, axis=(0, 1, 0), sides=16, bev=0.004, r2=None):
        r2 = r if r2 is None else r2
        ch = min(bev, min(r, r2) * 0.3, h * 0.3)
        prof = [(-h / 2, r - ch), (-h / 2 + ch, r), (h / 2 - ch, r2), (h / 2, r2 - ch)] if ch > 0.0008 else [(-h / 2, r), (h / 2, r2)]
        return self.lathe(c, axis, prof, sides, mat)

    def _outward_each(self, n0, c, by_volume=False):
        c = Vector(c)
        if by_volume:
            vol = 0.0
            for f in self.f[n0:]:
                p = [Vector(self.v[i]) - c for i in f]
                for t in range(1, len(p) - 1):
                    vol += p[0].dot(p[t].cross(p[t + 1]))
            if vol < 0:
                for k in range(n0, len(self.f)):
                    self.f[k] = tuple(reversed(self.f[k]))
            return
        for k in range(n0, len(self.f)):
            p = [Vector(self.v[i]) for i in self.f[k]]
            if (p[1] - p[0]).cross(p[2] - p[0]).dot(sum(p, Vector()) / len(p) - c) < 0:
                self.f[k] = tuple(reversed(self.f[k]))

    # ---- what the faces know of each other ----------------------------------------------------------------------
    def analyse(self, sharp=math.radians(33)):
        v = np.array(self.v, dtype=np.float64)
        fn, fa = [], []
        for f in self.f:
            p = v[list(f)]
            n = np.zeros(3)
            for j in range(len(f)):
                n += np.cross(p[j], p[(j + 1) % len(f)])
            a = np.linalg.norm(n) / 2
            fn.append(n / max(1e-12, 2 * a)); fa.append(a)
        fn, fa = np.array(fn), np.array(fa)
        vn = np.zeros_like(v)
        for fi, f in enumerate(self.f):
            for i in f:
                vn[i] += fn[fi] * fa[fi] ** 2
        vn /= np.maximum(np.linalg.norm(vn, axis=1), 1e-20)[:, None]
        edges = {}
        for fi, f in enumerate(self.f):
            for j in range(len(f)):
                a, b = f[j], f[(j + 1) % len(f)]
                edges.setdefault((min(a, b), max(a, b)), []).append((fi, a, b))
        creases = [[] for _ in self.f]
        for (a, b), fs in edges.items():
            if len(fs) != 2:
                for fi, a_, b_ in fs:
                    creases[fi].append((a_, b_, True))
                continue
            (f1, a1, b1), (f2, _, _) = fs
            if math.acos(float(np.clip(fn[f1].dot(fn[f2]), -1, 1))) < sharp:
                continue
            convex = float(np.cross(fn[f1], fn[f2]).dot(v[b1] - v[a1])) > 0
            creases[f1].append((a, b, convex)); creases[f2].append((a, b, convex))
        self.fn, self.fa, self.vn, self.creases, self.v_np = fn, fa, vn, creases, v
        return self


def axes_of(rot):
    m = Euler(rot, 'XYZ').to_matrix()
    return [Vector(m.col[0]), Vector(m.col[1]), Vector(m.col[2])]
