"""The maps the game paints a customer with (tools/clientes/bake.py), the face's landmarks and the jaw key. Runs in Blender (numpy,
mathutils). Frames: Blender's (z up, the body facing -y, its left at +x) here; the maps hold the game's (x, y up, z front)."""
import math

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def read_image(path):
    """An image file as an (h, w, 3) float array in 0..1, row 0 at the top (the numbers as they are)."""
    img = bpy.data.images.load(path, check_existing=False)
    img.colorspace_settings.name = 'Non-Color'
    w, h = img.size
    a = np.zeros(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)[::-1, :, :3].copy()


def sample(img, u, v):
    """Bilinear sample at Blender UVs (v up)."""
    h, w, _ = img.shape
    x = np.clip(u * w - 0.5, 0, w - 1.001); y = np.clip((1 - v) * h - 0.5, 0, h - 1.001)
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    a, b, c, d = img[y0, x0], img[y0, x0 + 1], img[y0 + 1, x0], img[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def blur(a, r):
    """A box blur three times (about a gaussian), radius r pixels, edges clamped; a: (h, w)."""
    out = a.astype(np.float64)
    for _ in range(3):
        for ax in (0, 1):
            pad = [(r, r) if i == ax else (0, 0) for i in range(2)]
            p = np.pad(out, pad, mode='edge')
            c = np.cumsum(p, axis=ax)
            c = np.insert(c, 0, 0, axis=ax)
            n = out.shape[ax]
            sl_hi = [slice(None)] * 2; sl_lo = [slice(None)] * 2
            sl_hi[ax] = slice(2 * r + 1, 2 * r + 1 + n); sl_lo[ax] = slice(0, n)
            out = (c[tuple(sl_hi)] - c[tuple(sl_lo)]) / (2 * r + 1)
    return out


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def vertex_normals(V, T):
    n = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    N = np.zeros_like(V)
    for k in range(3):
        np.add.at(N, T[:, k], n)
    l = np.linalg.norm(N, axis=1, keepdims=True); l[l == 0] = 1
    return N / l


def vertex_ao(V, T, rays=32, dist=0.28):
    """Ambient occlusion per vertex by rays over the hemisphere of the normal (a fixed Fibonacci set: deterministic), in the T pose."""
    tree = BVHTree.FromPolygons([tuple(p) for p in V], [tuple(int(i) for i in t) for t in T], all_triangles=True)
    N = vertex_normals(V, T)
    k = np.arange(rays) + 0.5
    phi = np.arccos(1 - k / rays)                 # cosine-ish: more rays near the normal
    th = math.pi * (1 + 5 ** 0.5) * k
    dirs = np.stack([np.cos(th) * np.sin(phi), np.sin(th) * np.sin(phi), np.cos(phi)], 1)
    occ = np.zeros(len(V))
    for i in range(len(V)):
        n = N[i]
        a = np.array([1.0, 0, 0]) if abs(n[0]) < 0.9 else np.array([0, 1.0, 0])
        t1 = np.cross(n, a); t1 /= np.linalg.norm(t1); t2 = np.cross(n, t1)
        o = Vector(V[i] + n * 0.002)
        hit = 0.0
        for d in dirs:
            w = d[0] * t1 + d[1] * t2 + d[2] * n
            loc, _, _, ds = tree.ray_cast(o, Vector(w), dist)
            if loc is not None:
                hit += 1.0 - ds / dist * 0.6
        occ[i] = hit / rays
    return np.clip(1.0 - occ * 1.15, 0.25, 1.0)


def landmarks(b, rt, s, albedo=None):
    """The face's places on the rest body: the eyes, the head's centre and top, the nose's tip, the mouth (the lips, read off the
    base's albedo: they are its reddest part of the face) and the chin. Blender's frame."""
    V = rt['V']
    wh = b.w_head
    H = V[wh > 0.5]
    eyes = rt['eyes']
    ec = eyes.mean(0)
    hc = (H.min(0) + H.max(0)) / 2
    hc[2] = ec[2] + 0.03                                           # (the head's region reaches down the throat: its middle is by the eyes)
    front = H[(np.abs(H[:, 0]) < 0.02) & (H[:, 2] < ec[2]) & (H[:, 2] > ec[2] - 0.06)]
    nose = front[np.argmin(front[:, 1])]
    out = {'eye': ec, 'eyeL': eyes[eyes[:, 0] > 0].mean(0), 'eyeR': eyes[eyes[:, 0] < 0].mean(0), 'headC': hc, 'headTop': H[np.argmax(H[:, 2])], 'nose': nose}
    me = b.ob['body'].data
    if albedo is not None:
        uvl = me.uv_layers[0].data
        li = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', li)
        uv = np.zeros(len(me.loops) * 2); uvl.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        col = sample(albedo, uv[:, 0], uv[:, 1])
        red = col[:, 0] - 0.5 * (col[:, 1] + col[:, 2])
        rv = np.zeros(len(V)); cnt = np.zeros(len(V))
        np.add.at(rv, li, red); np.add.at(cnt, li, 1); rv /= np.maximum(cnt, 1)
        # the lips: the reddest face points below the nose, near the middle
        cand = (wh > 0.5) & (V[:, 2] < nose[2] - 0.01) & (V[:, 2] > nose[2] - 0.09) & (np.abs(V[:, 0]) < 0.035) & (V[:, 1] < hc[1] - 0.04)
        idx = np.nonzero(cand)[0]
        if len(idx):
            thr = np.percentile(rv[idx], 80)
            lips = idx[rv[idx] >= thr]
            out['mouth'] = V[lips].mean(0)
            out['lipsZ'] = (float(V[lips, 2].min()), float(V[lips, 2].max()))
    if 'mouth' not in out:
        out['mouth'] = np.array([0, nose[1] + 0.015, nose[2] - 0.045])
        out['lipsZ'] = (out['mouth'][2] - 0.008, out['mouth'][2] + 0.008)
    chin_c = H[(np.abs(H[:, 0]) < 0.015) & (H[:, 1] < out['mouth'][1] + 0.03) & (H[:, 2] < out['mouth'][2])]
    out['chin'] = chin_c[np.argmin(chin_c[:, 2])] if len(chin_c) else out['mouth'] + np.array([0, 0.01, -0.05])
    return out


def jaw_key(V, w_head, lm, ang=0.16):
    """The mouth opening for speech: the jaw let down about a hinge in front of the ears, the lower lip with it, the upper lip a
    little up; the triangles at the line of the lips stretch over the dark line the face is painted with there."""
    m = lm['mouth']; ec = lm['eye']
    piv = np.array([0.0, lm['headC'][1] + 0.01, ec[2] - 0.035])
    X = V - piv
    c, s_ = math.cos(ang), math.sin(ang)
    R = np.array([[1, 0, 0], [0, c, -s_], [0, s_, c]])
    turned = X @ R.T + piv
    z = V[:, 2]; mz = m[2]
    below = smoothstep(mz + 0.002, mz - 0.006, z)                 # 1 under the lips' line
    front = smoothstep(piv[1] + 0.01, piv[1] - 0.03, V[:, 1])     # nothing behind the hinge
    neck = smoothstep(lm['chin'][2] - 0.06, lm['chin'][2] - 0.01, z)  # the throat stays
    w = np.clip(w_head, 0, 1) * below * front * neck
    out = V + (turned - V) * w[:, None]
    up = smoothstep(mz - 0.001, mz + 0.004, z) * smoothstep(mz + 0.016, mz + 0.006, z) * (np.abs(V[:, 0] - m[0]) < 0.03) * front * np.clip(w_head, 0, 1)
    out[:, 2] += up * 0.0025
    return out


def to_game(P):
    return np.stack([P[..., 0], P[..., 2], -P[..., 1]], -1)


def rasterize(size, tuv):
    """Which triangle covers each texel and where (barycentrics), row 0 at the top (glTF's v = 0)."""
    tid = np.full(size * size, -1, np.int64)
    bary = np.zeros((size * size, 3))
    P = np.empty_like(tuv)
    P[..., 0] = tuv[..., 0] * size - 0.5
    P[..., 1] = (1 - tuv[..., 1]) * size - 0.5
    for t in range(len(tuv)):
        a, b_, c = P[t]
        x0, x1 = int(math.floor(min(a[0], b_[0], c[0]))), int(math.ceil(max(a[0], b_[0], c[0])))
        y0, y1 = int(math.floor(min(a[1], b_[1], c[1]))), int(math.ceil(max(a[1], b_[1], c[1])))
        x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, size - 1), min(y1, size - 1)
        if x1 < x0 or y1 < y0:
            continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        d = (b_[1] - c[1]) * (a[0] - c[0]) + (c[0] - b_[0]) * (a[1] - c[1])
        if abs(d) < 1e-12:
            continue
        l0 = ((b_[1] - c[1]) * (xs - c[0]) + (c[0] - b_[0]) * (ys - c[1])) / d
        l1 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / d
        l2 = 1 - l0 - l1
        inside = (l0 >= -1e-4) & (l1 >= -1e-4) & (l2 >= -1e-4)
        if not inside.any():
            continue
        k = (ys * size + xs)[inside]
        tid[k] = t
        bary[k] = np.stack([l0[inside], l1[inside], l2[inside]], 1)
    return tid, bary


def dilate(tid, bary, size, steps=6):
    """Texels outside every island take their neighbour's triangle and place (so the mipmaps never bleed the empty colour in)."""
    T = tid.reshape(size, size).copy(); B = bary.reshape(size, size, 3).copy()
    for _ in range(steps):
        empty = T < 0
        if not empty.any():
            break
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            Ts = np.roll(T, (dy, dx), (0, 1)); Bs = np.roll(B, (dy, dx), (0, 1))
            take = empty & (Ts >= 0) & (T < 0)
            T[take] = Ts[take]; B[take] = Bs[take]
    return T.ravel(), B.reshape(-1, 3)


def bake_maps(size, V, tris, tuv, reg_v, ao_v, albedo, w_head, w_rigid, lm, REGIONS):
    tid, bary = rasterize(size, tuv)
    covered = float((tid >= 0).mean())
    tid, bary = dilate(tid, bary, size)
    ok = tid >= 0
    t = np.where(ok, tid, 0)
    tv = tris[t]
    P = (V[tv] * bary[:, :, None]).sum(1)                          # Blender frame
    G = to_game(P)
    ao = (ao_v[tv] * bary).sum(1)
    wh = (np.clip(w_head, 0, 1)[tv] * bary).sum(1)
    wr = (np.clip(w_rigid, 0, 1)[tv] * bary).sum(1)
    # the region: the triangle's majority (an id is not interpolated)
    rv = reg_v[tv]
    reg = np.where(rv[:, 0] == rv[:, 1], rv[:, 0], np.where(rv[:, 1] == rv[:, 2], rv[:, 1], rv[:, 0]))
    # the uv of each texel (for the albedo's fine detail): from the barycentrics
    uvt = (tuv[t] * bary[:, :, None]).sum(1)
    col = sample(albedo, uvt[:, 0], uvt[:, 1])
    lum = (0.3 * col[:, 0] + 0.6 * col[:, 1] + 0.1 * col[:, 2]).reshape(size, size)
    low = blur(lum, max(2, size // 128)).ravel()
    detail = np.clip(lum.ravel() / np.maximum(low, 1e-3), 0.72, 1.18)
    rigid = np.clip(wh + wr, 0, 1)
    shade = ao * (1 + (detail - 1) * rigid)
    # the lips: the face's reddest part, softened, only near the mouth
    red = col[:, 0] - 0.5 * (col[:, 1] + col[:, 2])
    Pm = lm['mouth']
    dm = np.sqrt(((P[:, 0] - Pm[0]) / 0.03) ** 2 + ((P[:, 2] - Pm[2]) / 0.016) ** 2)
    near_mouth = smoothstep(1.4, 0.8, dm) * (P[:, 1] < lm['headC'][1] - 0.03) * wh
    rr = red.reshape(size, size); rmed = np.median(red[(near_mouth > 0.5)]) if (near_mouth > 0.5).any() else 0.1
    lips = np.clip((red - rmed * 0.85) / max(1e-3, rmed * 0.5), 0, 1) * near_mouth
    lips = blur(lips.reshape(size, size), 1).ravel()
    # the beard's area: the jaw, the chin and the upper lip, under the cheekbones and in front of the ears
    ec, hc, chin = lm['eye'], lm['headC'], lm['chin']
    zrel = P[:, 2] - ec[2]
    front_y = P[:, 1] - hc[1]                                      # < 0 in front
    beard = smoothstep(-0.030, -0.050, zrel) * smoothstep(0.035, 0.0, front_y) * wh
    beard *= smoothstep(chin[2] - 0.045, chin[2] - 0.01, P[:, 2]) + smoothstep(chin[2] + 0.0, chin[2] + 0.02, P[:, 2]) * 0  # (under the jaw it thins out)
    beard = np.clip(beard - lips * 1.5, 0, 1)
    # the scalp: above a hairline that is high at the forehead, at the temples above the ears, low at the nape
    ang = np.arctan2(P[:, 0] - hc[0], -(P[:, 1] - hc[1]))           # 0 in front, +-pi behind
    a = np.abs(ang) / math.pi
    line = ec[2] + np.interp(a, [0, 0.18, 0.32, 0.55, 0.8, 1.0], [0.070, 0.062, 0.040, 0.020, -0.050, -0.085])
    scalp = smoothstep(line - 0.004, line + 0.010, P[:, 2]) * wh
    # the three maps
    def u8(x):
        return np.clip(np.round(x), 0, 255).astype(np.uint8)
    yy = np.clip(G[:, 1] / 2.0, 0, 1) * 65535
    m1 = np.stack([u8((G[:, 0] + 0.5) * 255), u8(np.floor(yy / 256)), u8(yy % 256)], 1)
    m2 = np.stack([u8((G[:, 2] + 0.4) / 0.8 * 255), u8(np.where(ok, reg, 0) * 16), u8(shade / 1.25 * 255)], 1)
    m3 = np.stack([u8(lips * 255), u8(beard * 255), u8(scalp * 255)], 1)
    maps = np.concatenate([m1.reshape(size, size, 3), m2.reshape(size, size, 3), m3.reshape(size, size, 3)], 0)
    stats = {'covered': round(covered, 4), 'lipsTexels': int((lips > 0.5).sum()), 'beardTexels': int((beard > 0.5).sum()), 'scalpTexels': int((scalp > 0.5).sum())}
    return maps, stats


def eye_texture(path, n=128):
    img = read_image(path)
    h = img.shape[0]; k = h // n
    small = img[:k * n, :k * n].reshape(n, k, n, k, 3).mean((1, 3))
    return np.clip(np.round(small * 255), 0, 255).astype(np.uint8)


def hair_texture(path, n=256):
    """The strands of a hairstyle as a grey multiplier (the game tints it with the hair's colour), mean about 0.82."""
    img = read_image(path)
    lum = 0.3 * img[:, :, 0] + 0.6 * img[:, :, 1] + 0.1 * img[:, :, 2]
    h = lum.shape[0]; k = h // n
    small = lum[:k * n, :k * n].reshape(n, k, n, k).mean((1, 3))
    lo, hi = np.percentile(small, 2), np.percentile(small, 98)
    g = 0.55 + 0.45 * np.clip((small - lo) / max(1e-6, hi - lo), 0, 1)
    g = g * (0.82 / g.mean())
    v = np.clip(np.round(g * 255), 0, 255).astype(np.uint8)
    return np.stack([v, v, v], -1)


def clothe(V, T, w, iters, inflate):
    """The body as clothes make it, still one mesh: the trunk, the hips and the legs smoothed (Taubin: no shrinking) so the paint of
    a shirt or of trousers lies on cloth, not on muscle and anatomy, and puffed out a little along the normal; the feet smoothed
    into the shape of a shoe. w: how much each vertex takes (0 the head and hands); iters: the passes for each vertex; inflate (m)."""
    # the base is in pieces (its uv islands are split at the seams): coincident vertices are one vertex here, so nothing opens
    key = np.round(V / 4e-4).astype(np.int64)
    _, gid, inv_cnt = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    gid = gid.ravel(); G = len(inv_cnt)
    Vg = np.zeros((G, 3)); np.add.at(Vg, gid, V); Vg /= inv_cnt[:, None]
    wg = np.zeros(G); np.maximum.at(wg, gid, w); ig = np.zeros(G); np.maximum.at(ig, gid, iters); fg = np.zeros(G); np.maximum.at(fg, gid, inflate)
    Tg = gid[T]
    Xg = _clothe(Vg, Tg, wg, ig, fg)
    return Xg[gid]


def _clothe(V, T, w, iters, inflate):
    E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    E = E[E[:, 0] != E[:, 1]]
    E = np.unique(np.sort(E, 1), axis=0)
    n = len(V)
    deg = np.zeros(n); np.add.at(deg, E[:, 0], 1); np.add.at(deg, E[:, 1], 1); deg[deg == 0] = 1
    X = V.copy()
    top = int(iters.max())
    for it in range(top):
        on = (iters > it)[:, None] * w[:, None]
        for lam in (0.5, -0.53):
            S = np.zeros_like(X); np.add.at(S, E[:, 0], X[E[:, 1]]); np.add.at(S, E[:, 1], X[E[:, 0]])
            X = X + lam * on * (S / deg[:, None] - X)
    N = vertex_normals(X, T)
    return X + N * (inflate * w)[:, None]


def _weld(V, T):
    key = np.round(V / 4e-4).astype(np.int64)
    _, gid, cnt = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    gid = gid.ravel()
    Vg = np.zeros((len(cnt), 3)); np.add.at(Vg, gid, V); Vg /= cnt[:, None]
    return Vg, gid[T], gid, cnt


def _edges(T):
    E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    E = E[E[:, 0] != E[:, 1]]
    return np.unique(np.sort(E, 1), axis=0)


def flatten(V, T, w, passes):
    """Plain Laplacian passes (they shrink what sticks out: the crotch, the bust under a blouse), weighted per vertex (0..1), on the
    welded mesh (the uv seams do not open)."""
    Vg, Tg, gid, cnt = _weld(V, T)
    wg = np.zeros(len(cnt)); np.maximum.at(wg, gid, w)
    E = _edges(Tg)
    deg = np.zeros(len(Vg)); np.add.at(deg, E[:, 0], 1); np.add.at(deg, E[:, 1], 1); deg[deg == 0] = 1
    X = Vg.copy()
    for _ in range(int(passes)):
        S = np.zeros_like(X); np.add.at(S, E[:, 0], X[E[:, 1]]); np.add.at(S, E[:, 1], X[E[:, 0]])
        X = X + 0.5 * wg[:, None] * (S / deg[:, None] - X)
    return X[gid]


def hole_loops(V, T):
    """The open loops of the welded body (the base's pieces leave a few small holes where they meet: the waist, under the arms):
    [(group ids, centre, size)], and the welding (gid)."""
    Vg, Tg, gid, cnt = _weld(V, T)
    E = np.sort(np.concatenate([Tg[:, [0, 1]], Tg[:, [1, 2]], Tg[:, [2, 0]]]), 1)
    E = E[E[:, 0] != E[:, 1]]
    u, c = np.unique(E, axis=0, return_counts=True)
    B = u[c == 1]
    nb = {}
    for a, b in B:
        nb.setdefault(int(a), []).append(int(b)); nb.setdefault(int(b), []).append(int(a))
    seen, loops = set(), []
    for s in nb:
        if s in seen:
            continue
        stack, comp = [s], []
        while stack:
            x = stack.pop()
            if x in seen:
                continue
            seen.add(x); comp.append(x); stack.extend(nb[x])
        P = Vg[comp]
        loops.append((np.array(comp), P.mean(0), float(np.linalg.norm(P.max(0) - P.min(0)))))
    return loops, gid



def fill_holes(V, T, tuv, loops, gid, pick):
    """Each picked loop filled with a fan of triangles over the loop's own vertices (so they skin and take the shape keys as their
    neighbours do), every corner given one uv of the loop: the patch takes that texel's colour, and the maps' raster skips it (no area
    in the uv layout). Returns the extra triangles and their uvs."""
    first = {}
    for i, g in enumerate(gid):
        first.setdefault(int(g), i)
    corner_uv = {}
    for ti, t in enumerate(T):
        for j in range(3):
            corner_uv.setdefault(int(t[j]), tuv[ti][j])
    N = vertex_normals(V, T)
    tris, uvs = [], []
    for comp, c, size in loops:
        if not pick(c, size):
            continue
        # order the loop: walk the boundary from one vertex to the next
        ids = [first[int(g)] for g in comp]
        P = V[ids]
        n = N[ids].mean(0); n /= np.linalg.norm(n) + 1e-9
        a = P[0] - c; a -= n * (a @ n); a /= np.linalg.norm(a) + 1e-9
        bb = np.cross(n, a)
        order = np.argsort(np.arctan2((P - c) @ bb, (P - c) @ a))
        ring = [ids[k] for k in order]
        uv = corner_uv[ring[0]]
        for k in range(1, len(ring) - 1):
            tri = [ring[0], ring[k], ring[k + 1]]
            fn = np.cross(V[tri[1]] - V[tri[0]], V[tri[2]] - V[tri[0]])
            if fn @ n < 0:
                tri = [tri[0], tri[2], tri[1]]
            tris.append(tri); uvs.append([uv, uv, uv])
    return np.array(tris, int).reshape(-1, 3), np.array(uvs, float).reshape(-1, 3, 2)

