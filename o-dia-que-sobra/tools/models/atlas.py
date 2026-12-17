"""The atlas of a model and what every texel of it knows. Adapted from the Raster of the Sinal de Vida
(sinal-de-vida/tools/models/metal.py): UVs by Blender's own projection, islands packed into one square; every texel
that lands on the model gets its point (game frame), its normal, its face, piece and material, and how far it is from
the nearest convex and concave sharp edge of its own face. Then the occlusion, sampled on a coarse grid of texels
and spread back to all of them: `sky` (how much of the hemisphere round the normal is open, with the floor and the
wall behind the object counted as closed when the spec says so) and `near` (metres to the nearest OTHER piece).
Deterministic."""
import math
import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def unwrap(kit, angle=60.0, margin=0.004):
    me = bpy.data.meshes.new('unwrap')
    me.from_pydata(kit.v, [], kit.f); me.update()
    me.uv_layers.new(name='atlas')
    ob = bpy.data.objects.new('unwrap', me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(rotate=True, margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')
    uv = me.uv_layers[0].data
    out = [np.array([uv[li].uv[:] for li in p.loop_indices], dtype=np.float64) for p in me.polygons]
    assert all(tuple(p.vertices) == kit.f[i] for i, p in enumerate(me.polygons)), 'the faces changed order'
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(me)
    return out


class Raster:
    def __init__(self, kit, uvs, size):
        n = size
        v, vn = kit.v_np, kit.vn
        Pi = np.zeros((n, n, 3), np.float32); Ni = np.zeros((n, n, 3), np.float32)
        Fi = np.full((n, n), -1, np.int32); strict = np.zeros((n, n), bool)
        DE = np.full((n, n), 9.0, np.float32); DC = np.full((n, n), 9.0, np.float32)
        for fi, f in enumerate(kit.f):
            uv = uvs[fi] * n
            cr = kit.creases[fi]
            for t in range(1, len(f) - 1):
                ia, ib, ic = 0, t, t + 1
                a, b, c = uv[ia], uv[ib], uv[ic]
                det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
                if abs(det) < 1e-9:
                    continue
                x0, x1 = max(0, int(min(a[0], b[0], c[0])) - 1), min(n, int(max(a[0], b[0], c[0])) + 2)
                y0, y1 = max(0, int(min(a[1], b[1], c[1])) - 1), min(n, int(max(a[1], b[1], c[1])) + 2)
                if x1 <= x0 or y1 <= y0:
                    continue
                X, Y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
                l1 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / det
                l2 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / det
                l3 = 1 - l1 - l2
                e = 1.2 / max(1.0, math.sqrt(abs(det)))
                ins = (l1 >= 0) & (l2 >= 0) & (l3 >= 0)
                near = (l1 >= -e) & (l2 >= -e) & (l3 >= -e)
                sub_s = strict[y0:y1, x0:x1]
                take = ins | (near & ~sub_s & (Fi[y0:y1, x0:x1] < 0))
                if not take.any():
                    continue
                L = np.stack([l1[take], l2[take], l3[take]], axis=1)
                pa, pb, pc = v[f[ia]], v[f[ib]], v[f[ic]]
                P = L[:, :1] * pa + L[:, 1:2] * pb + L[:, 2:3] * pc
                Nn = L[:, :1] * vn[f[ia]] + L[:, 1:2] * vn[f[ib]] + L[:, 2:3] * vn[f[ic]]
                Nn /= np.maximum(np.linalg.norm(Nn, axis=1), 1e-9)[:, None]
                de = np.full(len(P), 9.0); dc = np.full(len(P), 9.0)
                for ea, eb, convex in cr:
                    p0, p1 = v[ea], v[eb]
                    d = p1 - p0
                    tt = np.clip((P - p0).dot(d) / max(1e-12, d.dot(d)), 0, 1)
                    dist = np.linalg.norm(P - (p0 + tt[:, None] * d), axis=1)
                    if convex:
                        de = np.minimum(de, dist)
                    else:
                        dc = np.minimum(dc, dist)
                Pi[y0:y1, x0:x1][take] = P; Ni[y0:y1, x0:x1][take] = Nn; Fi[y0:y1, x0:x1][take] = fi
                DE[y0:y1, x0:x1][take] = de; DC[y0:y1, x0:x1][take] = dc
                sub_s |= ins
        self.n = n
        self.Fimg = Fi
        self.yx = np.nonzero(Fi >= 0)
        self.face = Fi[self.yx]
        self.P = Pi[self.yx].astype(np.float64); self.N = Ni[self.yx].astype(np.float64)
        self.de = DE[self.yx].astype(np.float64); self.dc = DC[self.yx].astype(np.float64)
        self.piece = np.array(kit.fpiece, np.int32)[self.face]
        self.mats = list(dict.fromkeys(kit.fmat))
        self.mat = np.array([self.mats.index(m) for m in kit.fmat], np.int32)[self.face]
        self.fill = len(self.face) / (n * n)

    def occlusion(self, kit, env=(), reach=0.06, far=0.8, step=2, rays=14):
        """sky (0..1, open share of the hemisphere round the normal, cosine weighted) and near (metres to the nearest
        other piece, up to `reach`), computed on every `step`-th texel and spread to the rest. env: extra polygons that
        close the sky (a floor, a wall), as (verts, faces)."""
        n = self.n
        fpiece = np.array(kit.fpiece)
        verts = list(kit.v); faces = list(kit.f)
        for ev, ef in env:
            b = len(verts); verts += [tuple(p) for p in ev]; faces += [tuple(i + b for i in f) for f in ef]
        whole = BVHTree.FromPolygons(verts, faces, all_triangles=False, epsilon=0.0)
        # fixed directions on the hemisphere round +Y (golden spiral, cosine weighted), turned to each normal
        H = []
        for k in range(rays):
            u = (k + 0.5) / rays
            r = math.sqrt(u); a = k * 2.399963
            H.append((r * math.cos(a), math.sqrt(max(0.0, 1 - u)), r * math.sin(a)))
        H = np.array(H)
        ys, xs = self.yx
        pick = (ys % step == 0) & (xs % step == 0)
        idx = np.nonzero(pick)[0]
        sky_s = np.ones(len(idx)); near_s = np.full(len(idx), reach)
        trees = {}
        P, N, piece = self.P, self.N, self.piece
        for j, i in enumerate(idx.tolist()):
            pc = int(piece[i])
            if pc not in trees:
                others = [kit.f[k] for k in np.nonzero(fpiece != pc)[0]]
                trees[pc] = BVHTree.FromPolygons(kit.v, others, all_triangles=False, epsilon=0.0) if others else None
            p = Vector(P[i]); nn = Vector(N[i])
            t = trees[pc]
            if t is not None:
                hit = t.find_nearest(p, reach)
                if hit[0] is not None:
                    near_s[j] = hit[3]
            # a frame round the normal; the spiral turned by the texel's own hash so the grid does not band
            ref = Vector((1, 0, 0)) if abs(nn.x) < 0.9 else Vector((0, 0, 1))
            tu = (ref - nn * ref.dot(nn)).normalized(); tv = nn.cross(tu)
            ang = ((i * 2654435761) & 0xFFFF) / 65535.0 * 6.2832
            ca, sa = math.cos(ang), math.sin(ang)
            o = p + nn * 0.003
            got = 0
            for hx, hy, hz in H:
                rx, rz = hx * ca - hz * sa, hx * sa + hz * ca
                d = tu * rx + nn * hy + tv * rz
                if whole.ray_cast(o, d, far)[0] is None:
                    got += 1
            sky_s[j] = got / rays
        self.sky = self._spread(idx, sky_s, step)
        self.near = self._spread(idx, near_s, step)
        return self

    def _spread(self, idx, vals, step):
        """Values known on the sampled texels -> every texel: a coarse image, filled past its holes, then bilinear."""
        n = self.n; m = (n + step - 1) // step
        ys, xs = self.yx
        g = np.zeros((m, m)); k = np.zeros((m, m), bool)
        g[ys[idx] // step, xs[idx] // step] = vals; k[ys[idx] // step, xs[idx] // step] = True
        for _ in range(6):
            acc = np.zeros_like(g); cnt = np.zeros_like(g)
            for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                sm = np.roll(k, (dy, dx), axis=(0, 1))
                acc += np.roll(g, (dy, dx), axis=(0, 1)) * sm; cnt += sm
            new = ~k & (cnt > 0)
            g[new] = acc[new] / cnt[new]; k |= new
        fy = (ys + 0.5) / step - 0.5; fx = (xs + 0.5) / step - 0.5
        y0 = np.clip(np.floor(fy).astype(int), 0, m - 1); x0 = np.clip(np.floor(fx).astype(int), 0, m - 1)
        y1 = np.clip(y0 + 1, 0, m - 1); x1 = np.clip(x0 + 1, 0, m - 1)
        wy = np.clip(fy - y0, 0, 1); wx = np.clip(fx - x0, 0, 1)
        return (g[y0, x0] * (1 - wy) * (1 - wx) + g[y0, x1] * (1 - wy) * wx + g[y1, x0] * wy * (1 - wx) + g[y1, x1] * wy * wx)

    def image(self, rgb, bg=(0.2, 0.2, 0.2), spread=10):
        """The painted texels as an (n, n, 3) image, the paint spread a few texels past the islands' edges."""
        n = self.n
        img = np.empty((n, n, 3), np.float32); img[:] = bg
        mask = np.zeros((n, n), bool)
        img[self.yx] = np.clip(rgb, 0, 1); mask[self.yx] = True
        for _ in range(spread):
            acc = np.zeros_like(img); cnt = np.zeros((n, n), np.float32)
            for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                sm = np.roll(mask, (dy, dx), axis=(0, 1))
                acc += np.roll(img, (dy, dx), axis=(0, 1)) * sm[:, :, None]; cnt += sm
            new = ~mask & (cnt > 0)
            img[new] = acc[new] / cnt[new][:, None]; mask |= new
        return img


# ---- noise over arrays (the Sinal de Vida's) -------------------------------------------------------------------------
def _hash(ix, iy, iz, seed):
    h = (ix * 374761393 + iy * 668265263 + iz * 1274126177 + seed * 974711) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1103515245) & 0xFFFFFFFF
    h = ((h ^ (h >> 15)) * 2246822519) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def vnoise(x, y, z, seed=0):
    xi, yi, zi = np.floor(x).astype(np.int64), np.floor(y).astype(np.int64), np.floor(z).astype(np.int64)
    xf, yf, zf = x - xi, y - yi, z - zi
    xf, yf, zf = xf * xf * (3 - 2 * xf), yf * yf * (3 - 2 * yf), zf * zf * (3 - 2 * zf)
    out = 0.0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (xf if a else 1 - xf) * (yf if b else 1 - yf) * (zf if c else 1 - zf)
                out = out + w * _hash(xi + a, yi + b, zi + c, seed)
    return out


def fbm(P, f, octaves=3, seed=0, stretch=(1, 1, 1)):
    s, a, tot = 0.0, 0.5, 0.0
    for i in range(octaves):
        s = s + a * vnoise(P[:, 0] * f * stretch[0], P[:, 1] * f * stretch[1], P[:, 2] * f * stretch[2], seed + i * 17)
        tot += a; a *= 0.5; f *= 2.07
    return s / tot


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def mix(c, d, k):
    k = np.asarray(k)[:, None]
    return c * (1 - k) + np.asarray(d) * k
