"""The apron's large surfaces as the new picture draws them, in the world's frame (the posto's: x east, z south, y up), where
src/scenes/posto.js puts the procedural ones it replaces:

  - cobertura.glb: the canopy's underside (y 4.0, x -1..25, z -13..0) and its deck, the band round it (y 3.65..4.55, outer faces at
    z 0.11 / -13.11 and x -1.11 / 25.11, where the Sun stickers hang), the band over the shop's facade (x 1.75..24.25, y 3.15..3.65,
    front at z 2.65), and the six columns (0.4 x 0.4, the colliders' size; one model, tools/patio/models.py `coluna`, six times);
  - chao.glb: the apron's concrete (y 0, x -1..25, z -13..2.9) with the islands' tops, and the kerbs: the islands' (x 1.5..10.5 and
    12..22, z -8.65..-7.35, 0.15 high) and the lot's edge (z -22.3..-22.0, 0.14 high);
  - fachada.glb: the outer skin of the shop's north wall (face z 2.9, x 1.9..24.1, 3.2 high) with its openings (the shop door, the
    two windows, the bathrooms' doors), their reveals to the middle of the wall (z 3.0) and a sill under each window.

As tools/loja/shell.py does for the store's room: each surface is a TILING texture painted here and the occlusion and the dirt
are baked in the VERTEX COLOURS of a grid (the apron 25 cm, the facade 20 cm, the canopy 50 cm), so a 26 m slab does not repeat
its stains. Deterministic."""
import math, os, json
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from tiling import _h, pnoise, pfbm, smooth, lerp, Mesh, lines, vertex_ao, vnoise2

CANOPY_Y = 4.0
CANOPY = (-1.0, -13.0, 25.0, 0.0)
COLUMNS = [(x, z) for x in (0.4, 12.0, 24.6) for z in (-12.2, -0.8)]
ISLANDS = [(6.0, 9.0), (17.0, 10.0)]            # (centre x, length); z -8.0, 1.3 wide, 0.15 high
ISL_Z, ISL_D, ISL_H = -8.0, 1.3, 0.15
CURBS = [(-26.0, -5.0), (4.0, 20.0)]             # the lot's edge, z -22.15
OPEN_N = [(9.0, 1.2, 0.0, 2.1), (5.2, 3.4, 1.0, 2.3), (13.0, 4.4, 1.0, 2.3), (18.0, 0.95, 0.0, 2.1), (22.0, 0.95, 0.0, 2.1)]   # (c, w, sill, top)
H_OUT = 3.2


# ---- the textures (row r <-> v = (r + 0.5) / n: Blender's rows run bottom to top) -----------------------------------------------
def uvgrid(n):
    r, c = np.mgrid[0:n, 0:n]
    return (c + 0.5) / n, (r + 0.5) / n


def tex_concrete(n=1024):
    """4 x 4 m of the apron's slab: a sawn joint on two edges, a broom finish across, aggregate, cure clouds, tyre polish."""
    u, v = uvgrid(n)
    S = 4.0
    xm, zm = u * S, v * S
    col = np.empty((n, n, 3)); col[:] = (0.47, 0.455, 0.42)
    col *= (0.88 + 0.24 * pfbm(u, v, 5, True, 4, 101))[..., None]
    col *= (0.93 + 0.14 * pfbm(u, v, 40, True, 3, 103))[..., None]
    broom = pnoise(u * 2, v * 1400, 2, 1400, 105) * 0.6 + pnoise(u * 9, v * 700, 9, 700, 106) * 0.4      # fine lines along x
    col *= (0.95 + 0.1 * broom)[..., None]
    agg = pnoise(u * 900, v * 900, 900, 900, 107)
    col = lerp(col, col * 1.18, smooth(0.78, 0.86, agg) * 0.5)
    col = lerp(col, col * 0.6, smooth(0.86, 0.93, pnoise(u * 1300, v * 1300, 1300, 1300, 109)) * 0.5)
    # hairline cracks from the joints and a few patched spots
    crack = smooth(0.988, 1.0, 1 - np.abs(pnoise(u * 7, v * 7, 7, 7, 111) - 0.5) * 2) * smooth(0.55, 0.7, pnoise(u * 3, v * 3, 3, 3, 113))
    col = lerp(col, col * 0.62, crack * 0.6)
    patch = smooth(0.72, 0.76, pfbm(u, v, 3, True, 2, 115))
    col = lerp(col, col * np.array((0.92, 0.93, 0.95)), patch * 0.5)
    # the sawn joints (8 mm) at the slab's edges, dark with grit in them
    d = np.minimum(np.minimum(xm, S - xm), np.minimum(zm, S - zm))
    col = lerp(col, col * 0.8, (1 - smooth(0.006, 0.02, d)) * 0.5)
    col = lerp(col, np.array((0.12, 0.11, 0.1)) * (0.8 + 0.4 * pnoise(u * 300, v * 300, 300, 300, 117))[..., None], 1 - smooth(0.003, 0.0045, d))
    return np.clip(col, 0, 1)


def tex_slats(n=1024):
    """2 x 2 m of the canopy's underside: linear metal slats 10 cm wide running along z (lines of constant x, as the old one), 2.5 cm
    dark gaps, a clip every metre, oxidised in patches; seen from below."""
    u, v = uvgrid(n)
    base = np.array((0.60, 0.50, 0.37))
    col = np.empty((n, n, 3)); col[:] = base
    k = (u * 16) % 1.0                                            # 16 slats of 12.5 cm in 2 m
    edge = np.minimum(k, 1 - k) * 0.125
    col *= (0.9 + 0.2 * pfbm(u, v, 4, True, 3, 121))[..., None]
    col *= (0.97 + 0.06 * pnoise(u * 3, v * 900, 3, 900, 123))[..., None]                 # the roll's grain along the slat
    roundk = np.cos((k - 0.5) * math.pi * 0.9)                                            # a slat is curved: lighter in the middle
    col *= (0.86 + 0.18 * roundk)[..., None]
    gap = 1 - smooth(0.0115, 0.0135, edge)
    col = lerp(col, np.array((0.07, 0.06, 0.05)), gap * 0.95)
    clip = ((v * 2) % 1.0 < 0.012) & (gap < 0.5)
    col = lerp(col, col * 0.7, clip * 0.7)
    ox = smooth(0.62, 0.8, pfbm(u, v, 6, True, 4, 125))
    col = lerp(col, col * np.array((0.82, 0.74, 0.62)), ox * 0.55)
    drip = smooth(0.8, 0.9, pnoise(u * 16, v * 40, 16, 40, 127)) * (gap < 0.5)
    col = lerp(col, col * 0.7, drip * 0.4)
    return np.clip(col, 0, 1)


def tex_band(n=1024):
    """2.6 m of the band (two composite panels of 1.3 m) by its whole height: ochre, the brown stripe and the dark line under it where
    the old band had them, a light coping on top, rivets, rain streaks."""
    u, v = uvgrid(n)
    col = np.empty((n, n, 3)); col[:] = (0.75, 0.59, 0.29)
    col = lerp(col, np.array((0.41, 0.27, 0.17)), smooth(0.186, 0.19, v) * (1 - smooth(0.372, 0.376, v)))
    col = lerp(col, np.array((0.23, 0.16, 0.11)), smooth(0.122, 0.126, v) * (1 - smooth(0.186, 0.19, v)))
    col = lerp(col, np.array((0.62, 0.61, 0.57)), smooth(0.955, 0.96, v))                 # the aluminium coping
    col = lerp(col, col * 0.6, (np.abs(v - 0.958) < 0.003) * 0.8)
    col *= (0.92 + 0.16 * pfbm(u, v, 5, False, 3, 131))[..., None]
    col *= (0.97 + 0.06 * pnoise(u * 600, v * 200, 600, 0, 133))[..., None]
    um = (u * 2.6) % 1.3
    joint = np.minimum(um, 1.3 - um)
    col = lerp(col, col * 0.4, (1 - smooth(0.003, 0.005, joint)) * 0.8)                    # the panels' joint
    riv = (np.abs(v - 0.06) < 0.006) | (np.abs(v - 0.92) < 0.006)
    rv = ((u * 2.6) % 0.325) / 0.325
    col = lerp(col, col * 0.55, riv * (np.abs(rv - 0.5) < 0.012))
    streak = smooth(0.62, 0.8, pnoise(u * 60, v * 3, 60, 0, 135)) * smooth(0.3, 0.95, v)
    col = lerp(col, col * 0.72, streak * 0.5)
    fade = smooth(0.6, 0.85, pfbm(u, v, 3, False, 2, 137))
    col = lerp(col, col * np.array((1.06, 1.04, 0.96)), fade * 0.4)
    return np.clip(col, 0, 1)


def tex_kerb(n=512):
    """0.8 x 0.8 m of the kerbs' paint: yellow and black stripes at 45 degrees every 40 cm (as the old kerbs), worn to the concrete."""
    u, v = uvgrid(n)
    um, vm = u * 0.8, v * 0.8
    st = ((um + vm) / 0.4) % 1.0 < 0.5
    col = np.where(st[..., None], np.array((0.07, 0.065, 0.06)), np.array((0.80, 0.64, 0.2))).astype(np.float64)
    col *= (0.88 + 0.24 * pfbm(u, v, 6, True, 3, 141))[..., None]
    wear = smooth(0.6, 0.72, pfbm(u, v, 10, True, 4, 143))
    conc = np.array((0.42, 0.4, 0.37)) * (0.85 + 0.3 * pnoise(u * 300, v * 300, 300, 300, 145))[..., None]
    col = lerp(col, conc, wear * 0.85)
    scuff = smooth(0.7, 0.85, pnoise(u * 40, v * 6, 40, 6, 147))
    col = lerp(col, np.array((0.08, 0.08, 0.08)), scuff * 0.35)
    return np.clip(col, 0, 1)


def tex_facade(n=1024):
    """2 m along by 3.2 m high: a cement foot to 12 cm, the brown dado to 1.1 m with the dark line over it, ochre textured plaster."""
    u, v = uvgrid(n)
    hgt = v * H_OUT
    upper, dado, line_c, foot = np.array((0.74, 0.59, 0.33)), np.array((0.43, 0.3, 0.19)), np.array((0.22, 0.15, 0.1)), np.array((0.4, 0.38, 0.35))
    col = np.empty((n, n, 3)); col[:] = upper
    col = lerp(col, dado, smooth(1.105, 1.095, hgt))
    col = lerp(col, line_c, smooth(1.095, 1.1, hgt) * smooth(1.135, 1.13, hgt))
    col = lerp(col, foot, smooth(0.125, 0.115, hgt))
    hv = hgt / 2.0
    chap = pnoise(u * 700, hv * 700, 700, 0, 151) * 0.6 + pnoise(u * 260, hv * 260, 260, 0, 152) * 0.4     # the plaster's grain
    col *= (0.88 + 0.22 * chap)[..., None]
    col *= (0.9 + 0.2 * pfbm(u, hv, 6, False, 4, 153))[..., None]
    roller = pnoise(u * 120, hv * 5, 120, 0, 155)
    col = lerp(col, col * (0.93 + 0.12 * roller)[..., None], (hgt < 1.1) & (hgt > 0.12))
    patch = smooth(0.66, 0.7, pfbm(u, hv, 3, False, 2, 157)) * (hgt > 1.2)
    col = lerp(col, col * np.array((1.06, 1.04, 0.97)), patch * 0.6)
    crack = smooth(0.985, 1.0, 1 - np.abs(pnoise(u * 14, hv * 14, 14, 0, 159) - 0.5) * 2) * smooth(0.6, 0.75, pnoise(u * 3, hv * 3, 3, 0, 161))
    col = lerp(col, col * 0.62, crack * 0.6)
    peel = smooth(0.8, 0.84, pfbm(u, hv, 9, False, 3, 163)) * (hgt < 1.1) * (hgt > 0.15)
    col = lerp(col, np.array((0.55, 0.53, 0.48)), peel * 0.8)                                # the dado's paint flaked to the plaster
    return np.clip(col, 0, 1)


# ---- shapes for the occlusion -----------------------------------------------------------------------------------------------
def box_poly(lo, hi):
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    V = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    F = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (0, 4, 7, 3), (1, 2, 6, 5)]
    return V, F


def occluders(game):
    lay = json.load(open(os.path.join(game, 'data', 'scenes', 'posto.json')))
    ents = lay['entities'] if isinstance(lay, dict) else lay
    boxes = []
    for e in ents:
        x, y, z = e.get('pos', [0, 0, 0])
        if e['type'] == 'bomba':
            boxes.append(((x - 0.62, y, z - 0.29), (x + 0.62, y + 1.76, z + 0.29)))
        elif e['type'] == 'lixeira' and -13 < z < 0:
            boxes.append(((x - 0.23, y, z - 0.23), (x + 0.23, y + 0.74, z + 0.23)))
        elif e['type'] == 'luminaria' and (e.get('params') or {}).get('tipo') == 'cobertura':
            boxes.append(((x - 0.5, y, z - 0.3), (x + 0.5, y + 0.1, z + 0.3)))
    for cx, w in ISLANDS:
        boxes.append(((cx - w / 2, 0, ISL_Z - ISL_D / 2), (cx + w / 2, ISL_H + 0.01, ISL_Z + ISL_D / 2)))
    for x, z in COLUMNS:
        boxes.append(((x - 0.2, 0, z - 0.2), (x + 0.2, CANOPY_Y, z + 0.2)))
    boxes.append(((1.9, 0, 2.9), (24.1, 3.21, 20.0)))                                       # the building
    boxes.append(((1.75, 3.15, 2.65), (24.25, 3.65, 2.95)))                                  # its band
    boxes.append(((-1.11, 3.65, -13.11), (25.11, 4.55, -12.99))); boxes.append(((-1.11, 3.65, -0.01), (25.11, 4.55, 0.11)))
    boxes.append(((-1.11, 3.65, -13.11), (-0.99, 4.55, 0.11))); boxes.append(((24.99, 3.65, -13.11), (25.11, 4.55, 0.11)))
    boxes.append(((-1.0, 4.0, -13.0), (25.0, 4.51, 0.0)))
    V, F = [], []
    for lo, hi in boxes:
        v, f = box_poly(lo, hi); b = len(V); V += v; F += [tuple(i + b for i in q) for q in f]
    return V, F


# ---- geometry helpers ------------------------------------------------------------------------------------------------------
def quad_strip(m, a, b, along, ups, normal, uvf, step=0.3):
    """Quads between two straight edges: points a + (b - a) * s, offset by each profile point of `ups` ((offset vector, v) pairs);
    flat normal; uvf(point, s_metres, v) -> (u, v). Its own vertices (flat shading)."""
    a, b = Vector(a), Vector(b)
    L = (b - a).length
    ss = lines(0.0, L, step=step)
    nrm = Vector(normal)
    for i in range(len(ss) - 1):
        for j in range(len(ups) - 1):
            pts = []
            for (si, (off, vv)) in ((ss[i], ups[j]), (ss[i + 1], ups[j]), (ss[i + 1], ups[j + 1]), (ss[i], ups[j + 1])):
                p = a + (b - a) * (si / L) + Vector(off)
                pts.append((p, si, vv))
            q = []
            for p, si, vv in pts:
                q.append(len(m.v)); m.v.append(tuple(p)); m.uv.append(uvf(p, si + along, vv)); m.n.append(tuple(nrm))
            e1 = Vector(m.v[q[1]]) - Vector(m.v[q[0]]); e2 = Vector(m.v[q[3]]) - Vector(m.v[q[0]])
            m.f.append(tuple(q) if e1.cross(e2).dot(nrm) > 0 else tuple(reversed(q)))


def kerb_loop(m, x0, z0, x1, z1, h, chamfer=0.015, top_w=0.1, step_h=0.0):
    """A kerb round the rectangle [x0..x1] x [z0..z1], h high: the outer sides, a 45-degree chamfer on the top edge, a top ring top_w wide
    (laid as four strips that meet without overlapping) and, with step_h, the inner step up to the island's own top (drawn by the
    caller). The stripes run on in metres round the loop (u along, v up and across)."""
    KU = 0.8
    corners = [(x0, z0), (x1, z0), (x1, z1), (x0, z1)]
    nrms = [(0, 0, -1), (1, 0, 0), (0, 0, 1), (-1, 0, 0)]
    along = 0.0
    for k in range(4):
        (ax, az), (bx, bz) = corners[k], corners[(k + 1) % 4]
        n = Vector(nrms[k]); inward = -n
        uvf = lambda p, s, vv: (s / KU, vv / KU)
        quad_strip(m, (ax, 0, az), (bx, 0, bz), along, [((0, 0, 0), 0.0), ((0, h - chamfer, 0), h - chamfer)], n, uvf)
        cn = (n + Vector((0, 1, 0))).normalized()
        quad_strip(m, (ax, 0, az), (bx, 0, bz), along, [((0, h - chamfer, 0), h - chamfer), (tuple(inward * chamfer + Vector((0, h, 0))), h + chamfer * 0.41)], cn, uvf)
        along += math.hypot(bx - ax, bz - az)
    tu = lambda p: (p.x / KU, p.z / KU)
    c, w = chamfer, top_w
    # the ring: the long sides (along x) whole, the short ones between them
    m.grid((0, h, 0), (1, 0, 0), (0, 0, 1), lines(x0 + c, x1 - c, step=0.3), [z0 + c, z0 + w], (0, 1, 0), tu)
    m.grid((0, h, 0), (1, 0, 0), (0, 0, 1), lines(x0 + c, x1 - c, step=0.3), [z1 - w, z1 - c], (0, 1, 0), tu)
    if z1 - w > z0 + w + 1e-4:
        m.grid((0, h, 0), (1, 0, 0), (0, 0, 1), [x0 + c, x0 + w], lines(z0 + w, z1 - w, step=0.3), (0, 1, 0), tu)
        m.grid((0, h, 0), (1, 0, 0), (0, 0, 1), [x1 - w, x1 - c], lines(z0 + w, z1 - w, step=0.3), (0, 1, 0), tu)
        if step_h <= 0:   # (a kerb with no island in it: its top is whole)
            m.grid((0, h, 0), (1, 0, 0), (0, 0, 1), lines(x0 + w, x1 - w, step=0.3), [z0 + w, z1 - w], (0, 1, 0), tu)
    if step_h > 0:
        su = lambda p, s, vv: (s / KU, vv / KU)
        ix0, iz0, ix1, iz1 = x0 + w, z0 + w, x1 - w, z1 - w
        for (a, b, nn) in (((ix0, iz0), (ix1, iz0), (0, 0, 1)), ((ix1, iz0), (ix1, iz1), (-1, 0, 0)), ((ix1, iz1), (ix0, iz1), (0, 0, -1)), ((ix0, iz1), (ix0, iz0), (1, 0, 0))):
            quad_strip(m, (a[0], 0, a[1]), (b[0], 0, b[1]), 0.0, [((0, h, 0), h), ((0, h + step_h, 0), h + step_h)], nn, su)


def top_rect(m, x0, z0, x1, z1, y, uvf, step):
    m.grid((0, y, 0), (1, 0, 0), (0, 0, 1), lines(x0, x1, step=step), lines(z0, z1, step=step), (0, 1, 0), uvf)


# ---- the vertex colours ------------------------------------------------------------------------------------------------------
def dirt_apron(P):
    x, z = P[:, 0], P[:, 2]
    k = np.ones(len(x))
    k *= 0.9 + 0.16 * vnoise2(x * 0.35, z * 0.35, 201)
    # the wheels' tracks along the two lanes of cars (south lane z -4.8, north -10.9), darker and polished where they stop
    for lane in (-4.8, -10.9):
        for off in (-0.78, 0.78):
            d = np.abs(z - lane - off)
            k *= 1 - 0.14 * (1 - smooth(0.12, 0.45, d)) * smooth(-2, 1, x) * (1 - smooth(23, 26, x)) * (0.6 + 0.4 * vnoise2(x * 1.7, z, 203))
    # oil under the engines where cars wait by each pump, fuel spilled round the islands
    for px in (3.5, 8.5, 14.5, 19.5):
        for lane in (-4.8, -10.9):
            for ex in (1.6, -1.6):
                d = np.hypot((x - px - ex) * 0.8, z - lane)
                k *= 1 - 0.32 * (1 - smooth(0.15, 0.75, d + 0.25 * vnoise2(x * 3, z * 3, 205)))
        d = np.hypot((x - px) * 0.5, z + 8.0)
        k *= 1 - 0.18 * (1 - smooth(0.6, 1.4, d)) * smooth(0.4, 0.7, vnoise2(x * 2.2, z * 2.2, 207))
    stains = smooth(0.74, 0.84, vnoise2(x * 0.8 + 11, z * 0.8, 209))
    k *= 1 - 0.16 * stains
    # the strip by the shop's wall: trodden, wetter
    k *= 1 - 0.12 * smooth(1.8, 2.8, z)
    return k


def dirt_facade(P, N):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    k = np.ones(len(x))
    k *= 1 - 0.25 * (1 - smooth(0.0, 0.55, y)) * (0.6 + 0.4 * vnoise2(x * 2.0, y, 211))      # splashes at the foot
    k *= 1 - 0.18 * smooth(2.7, 3.15, y)                                                    # under the band's shade
    for c, w, sill, top in OPEN_N:
        if sill > 0:                                                                        # water run from the windows' sills
            inside = (np.abs(x - c) < w / 2 + 0.05) & (y < sill)
            st = smooth(0.55, 0.8, vnoise2(x * 9.0, y * 0.6, 213)) * smooth(sill - 0.9, sill - 0.05, y)
            k *= 1 - 0.22 * inside * st
        near = (np.abs(x - c) < w / 2 + 0.45) & (np.abs(x - c) > w / 2 - 0.01)
        k *= 1 - 0.1 * near * smooth(0.7, 1.0, y) * (1 - smooth(1.3, 1.6, y)) * (top < 2.2)   # hands by the doors
    k *= 0.93 + 0.1 * vnoise2(x * 0.7, y * 0.7, 215)
    return k


def dirt_underside(P):
    x, z = P[:, 0], P[:, 2]
    k = np.ones(len(x))
    edge = np.minimum(np.minimum(x + 1.0, 25.0 - x), np.minimum(z + 13.0, -z))
    k *= 1 - 0.2 * (1 - smooth(0.0, 1.6, edge))
    col = np.stack([k, k, k], 1)
    stain = smooth(0.74, 0.86, vnoise2(x * 0.6 + 5, z * 0.6, 221)) * (1 - smooth(0.5, 3.0, edge) * 0.6)
    col *= (1 - stain[:, None] * np.array((0.18, 0.26, 0.4)))                                 # rain come in through the band
    soot = smooth(0.7, 0.9, vnoise2(x * 0.35, z * 0.35, 223))
    col *= (1 - 0.12 * soot)[:, None]
    return col


# ---- the bakes -------------------------------------------------------------------------------------------------------------
def finish(name, parts, out, keep, write_png, material, mesh_object, tree, extra=()):
    """parts: [(object name, Mesh, texture fn, colour fn(P, N) -> (k, 3) or None, ao far, ao lo)] -> Blender objects."""
    objs, tris = [], 0
    for oname, m, tex, colf, far, lo in parts:
        P, N = np.array(m.v), np.array(m.n)
        ao = vertex_ao(m, tree, far=far, lo=lo) if far > 0 else np.ones(len(m.v))
        col = (colf(P, N) if colf else np.ones((len(m.v), 3))) * ao[:, None]
        path = os.path.join(out, f'{name}-{oname}.png')
        write_png(tex().astype(np.float32), path)
        mat = material(f'{name}-{oname}', path)
        uvs = [np.array([m.uv[i] for i in f]) for f in m.f]
        objs.append(mesh_object(oname, m.v, m.f, uvs, m.n, mat, colors=col))
        tris += sum(len(f) - 2 for f in m.f)
        if not keep:
            extra = list(extra) + [path]
    return objs, tris, extra


def bake(which, out, game, kits, specs, keep, write_png, material, mesh_object, export, kit_objects, drop_texture):
    import time, bpy
    t0 = time.time()
    os.makedirs(out, exist_ok=True)
    OV, OF = occluders(game)
    tree = BVHTree.FromPolygons(OV, OF, all_triangles=False, epsilon=0.0)
    rm = []
    objs = []
    tris = 0
    if which == 'cobertura':
        under = Mesh()
        x0, z0, x1, z1 = CANOPY
        su = lambda p: (p.x / 2.0, p.z / 2.0)
        under.grid((0, CANOPY_Y, 0), (1, 0, 0), (0, 0, 1), lines(x0, x1, step=0.5), lines(z0, z1, step=0.5), (0, -1, 0), su)
        under.grid((0, 4.51, 0), (1, 0, 0), (0, 0, 1), lines(-0.99, 24.99, step=2.0), lines(-12.99, -0.01, step=2.0), (0, 1, 0), su)   # the deck's top
        band = Mesh()
        bu = lambda along, y0, hgt: (lambda p, s, vv: (s / 2.6, (p.y - y0) / hgt))
        X0, Z0, X1, Z1 = -1.11, -13.11, 25.11, 0.11
        iX0, iZ0, iX1, iZ1 = -0.99, -12.99, 24.99, -0.01
        yb, yt = 3.65, 4.55
        outer = [((X0, Z0), (X1, Z0), (0, 0, -1)), ((X1, Z0), (X1, Z1), (1, 0, 0)), ((X1, Z1), (X0, Z1), (0, 0, 1)), ((X0, Z1), (X0, Z0), (-1, 0, 0))]
        along = 0.0
        for (ax, az), (bx, bz), n in outer:
            quad_strip(band, (ax, 0, az), (bx, 0, bz), along, [((0, yb, 0), 0), ((0, yt, 0), 1)], n, bu(along, yb, yt - yb), step=0.65)
            along += math.hypot(bx - ax, bz - az)
        inner = [((iX0, iZ1), (iX1, iZ1), (0, 0, -1)), ((iX1, iZ1), (iX1, iZ0), (-1, 0, 0)), ((iX1, iZ0), (iX0, iZ0), (0, 0, 1)), ((iX0, iZ0), (iX0, iZ1), (1, 0, 0))]
        for (ax, az), (bx, bz), n in inner:      # the band's inner faces under the underside and over the deck
            quad_strip(band, (ax, 0, az), (bx, 0, bz), 0.0, [((0, yb, 0), 0), ((0, CANOPY_Y, 0), (CANOPY_Y - yb) / (yt - yb))], n, bu(0, yb, yt - yb), step=0.65)
            quad_strip(band, (ax, 0, az), (bx, 0, bz), 0.0, [((0, 4.51, 0), 0.96), ((0, yt, 0), 1)], n, bu(0, yb, yt - yb), step=1.3)
        rim = lambda p: (p.x / 2.6, 0.03 if p.y < 4 else 0.99)
        for yy, nn in ((yb, (0, -1, 0)), (yt, (0, 1, 0))):   # the band's bottom and top: four strips each
            band.grid((0, yy, 0), (1, 0, 0), (0, 0, 1), lines(X0, X1, step=0.65), [Z0, iZ0], nn, rim)
            band.grid((0, yy, 0), (1, 0, 0), (0, 0, 1), lines(X0, X1, step=0.65), [iZ1, Z1], nn, rim)
            band.grid((0, yy, 0), (1, 0, 0), (0, 0, 1), [X0, iX0], lines(iZ0, iZ1, step=0.65), nn, rim)
            band.grid((0, yy, 0), (1, 0, 0), (0, 0, 1), [iX1, X1], lines(iZ0, iZ1, step=0.65), nn, rim)
        # the band over the shop's facade (x 1.75..24.25, y 3.15..3.65, z 2.65..2.95)
        fb = lambda p, s, vv: (s / 2.6, (p.y - 3.15) / 0.5)
        quad_strip(band, (24.25, 0, 2.65), (1.75, 0, 2.65), 0.0, [((0, 3.15, 0), 0), ((0, 3.65, 0), 1)], (0, 0, -1), fb, step=0.65)
        for xe, nx in ((1.75, -1), (24.25, 1)):
            quad_strip(band, (xe, 0, 2.65), (xe, 0, 2.95), 0.0, [((0, 3.15, 0), 0), ((0, 3.65, 0), 1)], (nx, 0, 0), fb, step=0.3)
        band.grid((0, 3.15, 0), (1, 0, 0), (0, 0, 1), lines(1.75, 24.25, step=0.65), [2.65, 2.9], (0, -1, 0), lambda p: (p.x / 2.6, 0.03))
        band.grid((0, 3.65, 0), (1, 0, 0), (0, 0, 1), lines(1.75, 24.25, step=0.65), [2.65, 2.95], (0, 1, 0), lambda p: (p.x / 2.6, 0.99))
        o, t, rm = finish('cobertura', [('forro', under, tex_slats, lambda P, N: dirt_underside(P), 1.0, 0.62),
                                        ('faixa', band, tex_band, None, 0.6, 0.7)], out, keep, write_png, material, mesh_object, tree)
        objs += o; tris += t
        # the six columns: one model, six times (the same mesh data)
        cobjs, ckit, cinfo = kit_objects('coluna', specs['coluna'], out=out, keep=keep)
        base = cobjs[0]
        for i, (x, z) in enumerate(COLUMNS):
            ob = base if i == 0 else bpy.data.objects.new(f'coluna-{i + 1}', base.data)
            if i:
                bpy.context.scene.collection.objects.link(ob)
            else:
                ob.name = 'coluna-1'
            ob.location = (x, -z, 0.0)
            objs.append(ob)
        tris += ckit.tris() * len(COLUMNS)
        rm.append(cinfo['tex']) if not keep else None
    elif which == 'chao':
        piso, guias = Mesh(), Mesh()
        cu = lambda p: ((p.x + 1.0) / 4.0, (p.z + 13.0) / 4.0)
        holes = [(cx - w / 2, ISL_Z - ISL_D / 2, cx + w / 2, ISL_Z + ISL_D / 2) for cx, w in ISLANDS]
        ex = [e for h in holes for e in (h[0], h[2])]; ez = [holes[0][1], holes[0][3]]
        piso.grid((0, 0.0, 0), (1, 0, 0), (0, 0, 1), lines(-1.0, 25.0, ex, step=0.25), lines(-13.0, 2.9, ez, step=0.25), (0, 1, 0), cu, holes)
        for cx, w in ISLANDS:    # the islands' concrete tops (y 0.16, 10 cm in from the kerb)
            top_rect(piso, cx - w / 2 + 0.1, ISL_Z - ISL_D / 2 + 0.1, cx + w / 2 - 0.1, ISL_Z + ISL_D / 2 - 0.1, ISL_H + 0.01, cu, 0.25)
        for cx, w in ISLANDS:
            kerb_loop(guias, cx - w / 2, ISL_Z - ISL_D / 2, cx + w / 2, ISL_Z + ISL_D / 2, ISL_H, top_w=0.1, step_h=0.01)
        for a, b in CURBS:
            kerb_loop(guias, a, -22.3, b, -22.0, 0.14, top_w=0.15)       # (0.3 deep: the ring is its whole top)
        o, t, rm = finish('chao', [('piso', piso, tex_concrete, lambda P, N: np.stack([dirt_apron(P)] * 3, 1) * np.array((1.0, 0.99, 0.97)), 1.2, 0.5),
                                   ('guias', guias, tex_kerb, None, 0.8, 0.6)], out, keep, write_png, material, mesh_object, tree)
        objs += o; tris += t
    elif which == 'fachada':
        wall = Mesh()
        wu = lambda p: (p.x / 2.0, p.y / H_OUT)
        holes = [(c - w / 2, s, c + w / 2, t) for c, w, s, t in OPEN_N]
        exs = [e for h in holes for e in (h[0], h[2])]; eys = [e for h in holes for e in (h[1], h[3])]
        wall.grid((0, 0, 2.9), (1, 0, 0), (0, 1, 0), lines(1.9, 24.1, exs), lines(0, H_OUT, eys + [0.12, 1.1]), (0, 0, -1), wu, holes)
        for c, w, s, t in OPEN_N:   # the reveals, to the wall's middle (the store's half is the room's model)
            for xs, nx in ((c - w / 2, 1), (c + w / 2, -1)):
                wall.grid((xs, 0, 0), (0, 0, 1), (0, 1, 0), [2.9, 3.0], lines(s, t, [0.12, 1.1]), (nx, 0, 0), lambda p: (p.z / 2.0, p.y / H_OUT))
            wall.grid((0, t, 0), (1, 0, 0), (0, 0, 1), lines(c - w / 2, c + w / 2), [2.9, 3.0], (0, -1, 0), lambda p: (p.x / 2.0, t / H_OUT))
            if s > 0:
                wall.grid((0, s, 0), (1, 0, 0), (0, 0, 1), lines(c - w / 2, c + w / 2), [2.9, 3.0], (0, 1, 0), lambda p: (p.x / 2.0, 0.5 / H_OUT))
                # the sill outside (4 cm, 6 cm proud, just under the opening's floor)
                x0, x1, y0, y1, z0 = c - w / 2 - 0.05, c + w / 2 + 0.05, s - 0.045, s - 0.005, 2.84
                su = lambda p: (p.x / 2.0, 0.06)
                wall.grid((0, 0, z0), (1, 0, 0), (0, 1, 0), lines(x0, x1), [y0, y1], (0, 0, -1), su)
                wall.grid((0, y1, 0), (1, 0, 0), (0, 0, 1), lines(x0, x1), [z0, 2.9], (0, 1, 0), su)
                wall.grid((0, y0, 0), (1, 0, 0), (0, 0, 1), lines(x0, x1), [z0, 2.9], (0, -1, 0), su)
                for xe, nx in ((x0, -1), (x1, 1)):
                    wall.grid((xe, 0, 0), (0, 0, 1), (0, 1, 0), [z0, 2.9], [y0, y1], (nx, 0, 0), su)
        # the wall's two ends (the west one closes the corner to the room's skin, z 2.9..3.1)
        wall.grid((1.9, 0, 0), (0, 0, 1), (0, 1, 0), [2.9, 3.1], lines(0, H_OUT, [0.12, 1.1]), (-1, 0, 0), lambda p: (p.z / 2.0, p.y / H_OUT))
        wall.grid((24.1, 0, 0), (0, 0, 1), (0, 1, 0), [2.9, 3.0], lines(0, H_OUT, [0.12, 1.1]), (1, 0, 0), lambda p: (p.z / 2.0, p.y / H_OUT))
        o, t, rm = finish('fachada', [('parede', wall, tex_facade, lambda P, N: np.stack([dirt_facade(P, N)] * 3, 1), 1.2, 0.6)],
                          out, keep, write_png, material, mesh_object, tree)
        objs += o; tris += t
    export(os.path.join(out, which + '.glb'), objs, colors=True)
    for p in rm:
        if p and os.path.exists(p):
            os.remove(p)
    print(f'BAKED {which}: {tris} tris, {time.time() - t0:.0f} s', flush=True)
    return {'tris': tris}
