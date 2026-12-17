"""The house's large surfaces as the new picture draws them, in the world's frame (src/scenes/casa.js: x east, z south, y up), where
casa.js puts the procedural walls, floors, ceilings and ground they replace, and the furniture's kits (tools/casa/models.py) beside
them in the same file:

  - interior.glb: the bedroom (inner faces x 0.1..3.5, z 0.1..5.4, 2.6 high) and the kitchen-living room (x 3.7..9.3): taco on the
    floor, cement tiles under the kitchen run, painted plaster (a darker band to 1.1 m), azulejo behind the sink, the stove and the
    fridge, the painted slab overhead; the windows' reveals to the wall's middle; and the four kits of furniture;
  - farmacia.glb: the pharmacy (x 12.6..20.4, z 0.1..5.4, 3.0 high): ceramic floor, white azulejo to 1.5 m, paint above, a PVC
    ceiling; and its two kits;
  - rua.glb: the ground (the yards' dirt and grass, both sidewalks, the kerb and the gutter, the asphalt), the outer skins of the
    house and of the pharmacy with their eaves and slabs, the fence walls, the neighbours' fronts across the street; and the
    street's kit.

As tools/loja/shell.py and tools/patio/ground.py do: each surface is a TILING texture painted here (rows bottom to top, v up) and the
colour of the paint, the occlusion and the dirt are baked in the VERTEX COLOURS of a grid, so a wall's colour, a damp corner or the
worn path to the door do not repeat. Deterministic."""
import math, os
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from tiling import _h, pnoise, pfbm, smooth, lerp, Mesh, lines, vertex_ao, vnoise2

H, HF = 2.6, 3.0


def uvgrid(n):
    r, c = np.mgrid[0:n, 0:n]
    return (c + 0.5) / n, (r + 0.5) / n


# ---- the textures -----------------------------------------------------------------------------------------------------------
def tex_taco(n=1024):
    """1.26 m of taco: 21 cm squares of three 7 x 21 cm blocks, the squares turned in a checker; varnish worn in patches."""
    u, v = uvgrid(n)
    X, Y = u * 6, v * 6                         # squares
    si, sj = np.floor(X).astype(int), np.floor(Y).astype(int)
    fx, fy = X - si, Y - sj
    turn = (si + sj) % 2 == 1
    a = np.where(turn, fy, fx); b = np.where(turn, fx, fy)     # a across the blocks, b along them
    blk = np.floor(a * 3).astype(int); fa = a * 3 - blk
    edge = np.minimum(np.minimum(fa, 1 - fa) * 0.07, np.minimum(b, 1 - b) * 0.21)
    tone = _h(si * 7 + blk, sj * 13 + blk * 3, 3)
    base = np.array((0.50, 0.33, 0.19))
    col = base * (0.78 + 0.36 * tone)[..., None]
    col = lerp(col, col * np.array((1.12, 1.02, 0.86)), smooth(0.6, 0.9, _h(si * 3 + blk, sj, 5)) * 0.6)
    along = np.where(turn, u, v) * 1.26; across = np.where(turn, v, u) * 1.26
    grain = pnoise(across * 260 + tone * 40, along * 18, 0, 0, 7) * 0.6 + pnoise(across * 600, along * 40, 0, 0, 8) * 0.4
    col *= (0.86 + 0.26 * grain)[..., None]
    ring = np.abs(np.sin((across * 90 + 4 * pnoise(across * 30, along * 6, 0, 0, 9) + tone * 9) * 2.0))
    col = lerp(col, col * 0.78, smooth(0.9, 1.0, ring) * 0.6)
    col = lerp(col, col * 0.6, (1 - smooth(0.0008, 0.0022, edge)) * 0.85)               # the gaps between the blocks
    worn = smooth(0.5, 0.78, pfbm(u, v, 5, True, 3, 11))
    col = lerp(col, col * np.array((1.1, 1.06, 1.0)) + 0.03, worn * 0.45)               # varnish gone grey-brown in patches
    col *= (0.95 + 0.1 * pnoise(u * 700, v * 700, 700, 700, 13))[..., None]
    return np.clip(col, 0, 1)


def tex_ladrilho(n=512):
    """0.6 m of cement tiles (20 cm, 3 x 3), the common pattern of the 1990s kitchen: on cream, a red eight-petal rosette in the
    middle of each tile inside a charcoal diamond, and a grey-green quarter circle in each corner (four tiles make a full circle
    with a charcoal ring), a thin red line round the edge. Worn: the pigment gone pale where people step, chips, grout."""
    u, v = uvgrid(n)
    X, Y = u * 3, v * 3
    ti, tj = np.floor(X).astype(int), np.floor(Y).astype(int)
    fx, fy = X - ti, Y - tj
    dx, dy = fx - 0.5, fy - 0.5
    r, ang = np.hypot(dx, dy), np.arctan2(dy, dx)
    cx = np.minimum(fx, 1 - fx); cy = np.minimum(fy, 1 - fy)
    cream = np.array((0.80, 0.74, 0.60)); red = np.array((0.58, 0.22, 0.15)); char = np.array((0.16, 0.15, 0.14)); green = np.array((0.42, 0.50, 0.44))
    col = np.empty((n, n, 3)); col[:] = cream
    dia = np.abs(dx) + np.abs(dy)
    col = lerp(col, red * 0.92, smooth(0.34, 0.33, dia) * smooth(0.27, 0.28, dia))            # the diamond's red band
    col = lerp(col, char, smooth(0.355, 0.345, dia) * smooth(0.33, 0.34, dia))                # its charcoal edge
    col = lerp(col, cream, smooth(0.275, 0.265, dia))                                        # cream inside it
    petal = r < 0.07 + 0.14 * np.abs(np.cos(ang * 4))                                        # the rosette: eight petals
    col = lerp(col, red, petal * 0.95)
    col = lerp(col, char, (r < 0.045) * 0.9)
    col = lerp(col, cream * 0.95, (r < 0.022) * 0.9)
    rc = np.hypot(cx, cy)                                                                    # the corner quarter circles
    col = lerp(col, green, smooth(0.175, 0.165, rc))
    col = lerp(col, char, smooth(0.2, 0.19, rc) * smooth(0.165, 0.175, rc))
    edge = np.minimum(cx, cy)
    col = lerp(col, red, smooth(0.035, 0.03, edge) * smooth(0.02, 0.025, edge) * (rc > 0.2))   # the thin red line
    col *= (0.88 + 0.2 * pfbm(u, v, 9, True, 4, 21))[..., None]
    col *= (0.95 + 0.08 * _h(ti, tj, 22))[..., None]                                         # each tile its own batch
    worn = smooth(0.45, 0.8, pfbm(u, v, 4, True, 3, 25))
    col = lerp(col, col * 0.7 + np.array((0.2, 0.19, 0.17)), worn * 0.45)                     # pigment worn pale
    chip = smooth(0.82, 0.88, pnoise(u * 90, v * 90, 90, 90, 27)) * (1 - smooth(0.0, 0.06, edge))
    col = lerp(col, np.array((0.46, 0.44, 0.40)), chip * 0.8)                                # chipped edges
    col = lerp(col, col * 0.72, smooth(0.8, 0.9, pnoise(u * 300, v * 300, 300, 300, 23)) * 0.4)
    e = edge * 0.2
    col = lerp(col, np.array((0.32, 0.29, 0.25)) * (0.8 + 0.4 * pnoise(u * 90, v * 90, 90, 90, 29))[..., None], 1 - smooth(0.0012, 0.0022, e))
    return np.clip(col, 0, 1)


def tex_paint(n=1024, seed=0):
    """2 x 2 m of painted plaster, nearly white (the vertex colours give it its colour): trowel, roller, patches, hairline cracks,
    a few flakes of paint gone to the plaster under."""
    u, v = uvgrid(n)
    col = np.empty((n, n, 3)); col[:] = (0.86, 0.85, 0.82)
    col *= (0.9 + 0.2 * pfbm(u, v, 9, True, 4, 31 + seed))[..., None]
    col *= (0.96 + 0.08 * pnoise(u * 500, v * 500, 500, 500, 33 + seed))[..., None]
    roll = pnoise(u * 120, v * 6, 120, 6, 35 + seed)
    col *= (0.95 + 0.08 * roll)[..., None]
    patch = smooth(0.66, 0.7, pfbm(u, v, 3, True, 2, 37 + seed))
    col = lerp(col, col * np.array((1.04, 1.03, 1.0)), patch * 0.6)
    crack = smooth(0.985, 1.0, 1 - np.abs(pnoise(u * 14, v * 14, 14, 14, 39 + seed) - 0.5) * 2) * smooth(0.6, 0.75, pnoise(u * 3, v * 3, 3, 3, 41 + seed))
    col = lerp(col, col * 0.62, crack * 0.6)
    zone = smooth(0.6, 0.72, pfbm(u, v, 2, True, 2, 45 + seed))                                  # flakes only in a few places
    fl = pfbm(u, v, 14, True, 3, 43 + seed)
    flake = smooth(0.7, 0.72, fl) * zone
    col = lerp(col, np.array((0.7, 0.67, 0.62)), flake * 0.6)
    col = lerp(col, col * 0.85, (smooth(0.68, 0.7, fl) * zone - flake) * 0.4)
    return np.clip(col, 0, 1)


def tex_azulejo(n=512, plain=False):
    """0.6 m of azulejo (15 cm, 4 x 4): glazed cream with a small brown flower in each (white and plain in the pharmacy), grout."""
    u, v = uvgrid(n)
    X, Y = u * 4, v * 4
    ti, tj = np.floor(X).astype(int), np.floor(Y).astype(int)
    fx, fy = X - ti, Y - tj
    base = np.array((0.86, 0.86, 0.84)) if plain else np.array((0.84, 0.80, 0.68))
    col = np.empty((n, n, 3)); col[:] = base
    col *= (0.95 + 0.08 * _h(ti, tj, 51))[..., None]
    if not plain:
        dx, dy = fx - 0.5, fy - 0.5
        ang = np.arctan2(dy, dx); r = np.hypot(dx, dy)
        petal = r < 0.12 + 0.07 * np.cos(ang * 4)
        col = lerp(col, np.array((0.48, 0.30, 0.18)), petal * 0.85)
        col = lerp(col, np.array((0.80, 0.62, 0.26)), (r < 0.04) * 0.9)
        corner = np.hypot(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy)) < 0.09
        col = lerp(col, np.array((0.40, 0.52, 0.46)), corner * 0.7)
    gloss = pnoise(u * 8, v * 8, 8, 8, 53)
    col *= (0.96 + 0.08 * gloss)[..., None]
    crack = smooth(0.99, 1.0, 1 - np.abs(pnoise(u * 10, v * 10, 10, 10, 55) - 0.5) * 2) * (_h(ti, tj, 57) > 0.8)
    col = lerp(col, col * 0.5, crack * 0.8)
    e = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy)) * 0.15
    col = lerp(col, col * 0.82, (1 - smooth(0.002, 0.005, e)) * 0.5)
    g = np.array((0.52, 0.50, 0.45)) * (0.75 + 0.4 * pfbm(u, v, 6, True, 2, 59))[..., None]
    col = lerp(col, g, 1 - smooth(0.0011, 0.0019, e))
    return np.clip(col, 0, 1)


def tex_ceramica(n=512):
    """1.2 m of the pharmacy's floor: 30 cm porcelain tiles, speckled grey-beige, grout."""
    u, v = uvgrid(n)
    X, Y = u * 4, v * 4
    ti, tj = np.floor(X).astype(int), np.floor(Y).astype(int)
    fx, fy = X - ti, Y - tj
    col = np.empty((n, n, 3)); col[:] = (0.66, 0.63, 0.57)
    col *= (0.94 + 0.1 * _h(ti, tj, 61))[..., None]
    col *= (0.9 + 0.2 * pfbm(u, v, 12, True, 3, 63))[..., None]
    sp = pnoise(u * 400, v * 400, 400, 400, 65)
    col = lerp(col, col * 0.55, smooth(0.78, 0.86, sp) * 0.7)
    col = lerp(col, col * 1.2, smooth(0.8, 0.9, pnoise(u * 330, v * 330, 330, 330, 67)) * 0.5)
    e = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy)) * 0.3
    col = lerp(col, np.array((0.3, 0.28, 0.25)), 1 - smooth(0.0015, 0.0025, e))
    return np.clip(col, 0, 1)


def tex_pvc(n=512):
    """1 m of a PVC ceiling: slats of 10 cm along u, a groove between them, yellowed."""
    u, v = uvgrid(n)
    col = np.empty((n, n, 3)); col[:] = (0.84, 0.82, 0.74)
    f = (v * 10) % 1.0
    col = lerp(col, col * 0.55, (1 - smooth(0.0, 0.04, np.minimum(f, 1 - f))) * 0.8)
    col = lerp(col, col * 1.04, smooth(0.3, 0.5, f) * smooth(0.7, 0.5, f) * 0.5)
    col *= (0.94 + 0.1 * pfbm(u, v, 5, True, 3, 71))[..., None]
    return np.clip(col, 0, 1)


def tex_reboco(n=1024):
    """2 x 2 m of the outside walls: rough render, painted (white-ish: the vertex colours paint it), flaking to grey cement."""
    u, v = uvgrid(n)
    col = np.empty((n, n, 3)); col[:] = (0.84, 0.82, 0.78)
    col *= (0.86 + 0.28 * pfbm(u, v, 8, True, 4, 81))[..., None]
    grit = pnoise(u * 700, v * 700, 700, 700, 83)
    col *= (0.88 + 0.24 * grit)[..., None]
    col = lerp(col, col * 0.7, smooth(0.82, 0.9, pnoise(u * 900, v * 900, 900, 900, 85)) * 0.6)
    zone = smooth(0.58, 0.72, pfbm(u, v, 2, True, 2, 86))                                       # the render shows through in a few places
    peel = pfbm(u, v, 12, True, 3, 87)
    cement = np.array((0.6, 0.58, 0.54)) * (0.85 + 0.3 * pnoise(u * 400, v * 400, 400, 400, 89))[..., None]
    col = lerp(col, col * 0.85, smooth(0.66, 0.68, peel) * zone * 0.5)
    col = lerp(col, cement, smooth(0.68, 0.7, peel) * zone * 0.85)
    crack = smooth(0.988, 1.0, 1 - np.abs(pnoise(u * 9, v * 9, 9, 9, 91) - 0.5) * 2) * smooth(0.55, 0.7, pnoise(u * 3, v * 3, 3, 3, 93))
    col = lerp(col, col * 0.55, crack * 0.7)
    return np.clip(col, 0, 1)


def tex_calcada(n=512):
    """1 m of sidewalk: a cast slab with a joint on two edges, broom lines, cracks, a patch."""
    u, v = uvgrid(n)
    col = np.empty((n, n, 3)); col[:] = (0.50, 0.49, 0.46)
    col *= (0.86 + 0.28 * pfbm(u, v, 4, True, 4, 101))[..., None]
    col *= (0.94 + 0.12 * pnoise(u * 3, v * 400, 3, 400, 103))[..., None]
    col = lerp(col, col * 0.62, smooth(0.86, 0.93, pnoise(u * 500, v * 500, 500, 500, 105)) * 0.5)
    crack = smooth(0.985, 1.0, 1 - np.abs(pnoise(u * 6, v * 6, 6, 6, 107) - 0.5) * 2) * smooth(0.5, 0.65, pnoise(u * 2, v * 2, 2, 2, 109))
    col = lerp(col, col * 0.45, crack * 0.8)
    d = np.minimum(u, v)
    col = lerp(col, np.array((0.14, 0.13, 0.12)), 1 - smooth(0.004, 0.008, d))
    return np.clip(col, 0, 1)


def tex_asfalto(n=1024):
    """4 x 4 m of old asphalt: grey aggregate, tar patches, cracks in a net, a filled pothole."""
    u, v = uvgrid(n)
    col = np.empty((n, n, 3)); col[:] = (0.30, 0.30, 0.31)
    col *= (0.82 + 0.36 * pfbm(u, v, 6, True, 4, 111))[..., None]
    agg = pnoise(u * 1400, v * 1400, 1400, 1400, 113)
    col = lerp(col, col * 1.5, smooth(0.75, 0.88, agg) * 0.6)
    col = lerp(col, col * 0.5, smooth(0.8, 0.9, pnoise(u * 1000, v * 1000, 1000, 1000, 115)) * 0.6)
    net = 1 - np.abs(pnoise(u * 16, v * 16, 16, 16, 117) - 0.5) * 2
    col = lerp(col, np.array((0.09, 0.09, 0.1)), smooth(0.975, 0.995, net) * smooth(0.5, 0.65, pfbm(u, v, 3, True, 2, 119)) * 0.9)
    tar = smooth(0.7, 0.72, pfbm(u, v, 3, True, 3, 121))
    col = lerp(col, np.array((0.13, 0.13, 0.14)) * (0.8 + 0.4 * pnoise(u * 200, v * 200, 200, 200, 123))[..., None], tar * 0.85)
    return np.clip(col, 0, 1)


def tex_concreto(n=256):
    u, v = uvgrid(n)
    col = np.empty((n, n, 3)); col[:] = (0.56, 0.55, 0.51)
    col *= (0.84 + 0.3 * pfbm(u, v, 5, True, 4, 131))[..., None]
    col = lerp(col, col * 0.6, smooth(0.82, 0.9, pnoise(u * 160, v * 160, 160, 160, 133)) * 0.5)
    return np.clip(col, 0, 1)


def tex_terra(n=512):
    """4 x 4 m of the yards: packed dirt, clumps of grass, stones."""
    u, v = uvgrid(n)
    dirt = np.array((0.36, 0.29, 0.21)); grass = np.array((0.26, 0.32, 0.16))
    g = smooth(0.42, 0.62, pfbm(u, v, 5, True, 4, 141))
    blades = pnoise(u * 300, v * 300, 300, 300, 143)
    col = lerp(dirt * (0.85 + 0.3 * pnoise(u * 200, v * 200, 200, 200, 145))[..., None], grass * (0.7 + 0.6 * blades)[..., None], g)
    col = lerp(col, np.array((0.5, 0.47, 0.42)), smooth(0.86, 0.9, pnoise(u * 120, v * 120, 120, 120, 147)) * (1 - g) * 0.7)
    return np.clip(col, 0, 1)


# ---- geometry ---------------------------------------------------------------------------------------------------------------
def wall_x(m, zf, nz, a, b, y0, y1, holes=(), step=0.6, ys=()):
    """The face of a wall along x at z = zf, facing nz (+1 / -1), from x a to b and y0 to y1; holes (x0, y0, x1, y1)."""
    hx = [e for h in holes for e in (h[0], h[2])]; hy = [e for h in holes for e in (h[1], h[3]) if y0 <= e <= y1]
    us = lines(a, b, hx + [a + 0.12, b - 0.12], step=step)
    vs = lines(y0, y1, hy + [y for y in ys if y0 < y < y1], step=10)
    m.grid((0, 0, zf), (1, 0, 0), (0, 1, 0), us, vs, (0, 0, nz), lambda p: (p.x / 2.0, p.y / 2.0), holes)


def wall_z(m, xf, nx, a, b, y0, y1, holes=(), step=0.6, ys=()):
    hz = [e for h in holes for e in (h[0], h[2])]; hy = [e for h in holes for e in (h[1], h[3]) if y0 <= e <= y1]
    us = lines(a, b, hz + [a + 0.12, b - 0.12], step=step)
    vs = lines(y0, y1, hy + [y for y in ys if y0 < y < y1], step=10)
    m.grid((xf, 0, 0), (0, 0, 1), (0, 1, 0), us, vs, (nx, 0, 0), lambda p: (p.z / 2.0, p.y / 2.0), holes)


def reveal(m, axis, wf, wc, c0, c1, y0, y1, sill=True):
    """The faces of an opening (sides, head, sill) from a wall's face wf to its middle wc; axis: the wall runs along 'x' or 'z'."""
    d = sorted([wf, wc])
    if axis == 'x':
        for xs, nx in ((c0, 1), (c1, -1)):
            m.grid((xs, 0, 0), (0, 0, 1), (0, 1, 0), d, lines(y0, y1, step=0.5), (nx, 0, 0), lambda p: (p.z / 2.0, p.y / 2.0))
        m.grid((0, y1, 0), (1, 0, 0), (0, 0, 1), lines(c0, c1, step=0.5), d, (0, -1, 0), lambda p: (p.x / 2.0, p.z / 2.0))
        if sill and y0 > 0:
            m.grid((0, y0, 0), (1, 0, 0), (0, 0, 1), lines(c0, c1, step=0.5), d, (0, 1, 0), lambda p: (p.x / 2.0, p.z / 2.0))
    else:
        for zs, nz in ((c0, 1), (c1, -1)):
            m.grid((0, 0, zs), (1, 0, 0), (0, 1, 0), d, lines(y0, y1, step=0.5), (0, 0, nz), lambda p: (p.x / 2.0, p.y / 2.0))
        m.grid((0, y1, 0), (0, 0, 1), (1, 0, 0), lines(c0, c1, step=0.5), d, (0, -1, 0), lambda p: (p.z / 2.0, p.x / 2.0))
        if sill and y0 > 0:
            m.grid((0, y0, 0), (0, 0, 1), (1, 0, 0), lines(c0, c1, step=0.5), d, (0, 1, 0), lambda p: (p.z / 2.0, p.x / 2.0))


def flat(m, x0, z0, x1, z1, y, rep, step=0.4, extra_x=(), extra_z=(), holes=(), down=False):
    us = lines(x0, x1, list(extra_x) + [x0 + 0.15, x1 - 0.15], step=step)
    vs = lines(z0, z1, list(extra_z) + [z0 + 0.15, z1 - 0.15], step=step)
    m.grid((0, y, 0), (1, 0, 0), (0, 0, 1), us, vs, (0, -1 if down else 1, 0), lambda p: (p.x / rep, -p.z / rep), holes)


def quad_strip(m, a, b, ups, normal, uvf, step=0.6):
    """Quads along the straight edge a -> b, through the profile `ups` (offsets from the edge, each with a v); flat normal."""
    a, b = Vector(a), Vector(b)
    L = (b - a).length
    ss = lines(0.0, L, step=step)
    nrm = Vector(normal)
    for i in range(len(ss) - 1):
        for j in range(len(ups) - 1):
            q = []
            for si, (off, vv) in ((ss[i], ups[j]), (ss[i + 1], ups[j]), (ss[i + 1], ups[j + 1]), (ss[i], ups[j + 1])):
                p = a + (b - a) * (si / L) + Vector(off)
                q.append(len(m.v)); m.v.append(tuple(p)); m.uv.append(uvf(p, si, vv)); m.n.append(tuple(nrm))
            e1 = Vector(m.v[q[1]]) - Vector(m.v[q[0]]); e2 = Vector(m.v[q[3]]) - Vector(m.v[q[0]])
            m.f.append(tuple(q) if e1.cross(e2).dot(nrm) > 0 else tuple(reversed(q)))


def box_shell(m, x0, z0, x1, z1, y0, y1, faces='nsewu', step=0.6, uvs=2.0):
    """The outer faces of a box (n = -z, s = +z, w = -x, e = +x, u = top, d = bottom)."""
    if 'n' in faces: wall_x(m, z0, -1, x0, x1, y0, y1, step=step)
    if 's' in faces: wall_x(m, z1, 1, x0, x1, y0, y1, step=step)
    if 'w' in faces: wall_z(m, x0, -1, z0, z1, y0, y1, step=step)
    if 'e' in faces: wall_z(m, x1, 1, z0, z1, y0, y1, step=step)
    if 'u' in faces: flat(m, x0, z0, x1, z1, y1, uvs, step=step)
    if 'd' in faces: flat(m, x0, z0, x1, z1, y0, uvs, step=step, down=True)


# ---- the vertex colours (paint, dirt; the occlusion is multiplied in after) -------------------------------------------------------
def seg(x, z, ax, az, bx, bz, w):
    dx, dz = bx - ax, bz - az
    t = np.clip(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
    return 1 - smooth(w * 0.35, w, np.hypot(x - (ax + t * dx), z - (az + t * dz)))


def dirt_casa_floor(P):
    x, z = P[:, 0], P[:, 2]
    k = 0.92 + 0.12 * vnoise2(x * 0.8, z * 0.8, 301)
    path = np.maximum.reduce([seg(x, z, 2.35, 1.6, 2.6, 3.4, 0.9), seg(x, z, 2.6, 3.4, 4.6, 3.4, 0.8), seg(x, z, 4.6, 3.4, 8.2, 4.9, 0.9),
                              seg(x, z, 4.6, 3.4, 6.6, 1.3, 0.8), seg(x, z, 6.6, 1.3, 8.6, 1.3, 0.7), seg(x, z, 4.6, 3.4, 4.6, 1.0, 0.6)])
    k *= 1 - 0.18 * path * (0.6 + 0.4 * vnoise2(x * 3, z * 3, 303))
    k *= 1 - 0.2 * (1 - smooth(0.0, 0.9, np.hypot(np.clip(x - 6.1, -0.4, 0.4) * 0 + (x - 6.1), z - 0.9))) * (x > 5.6) * (x < 6.7)   # in front of the stove
    k *= 1 - 0.16 * smooth(0.78, 0.86, vnoise2(x * 1.1 + 5, z * 1.1, 305))
    return k


def dirt_casa_wall(P, N):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    along = np.where(np.abs(N[:, 0]) > 0.5, z, x)
    k = np.ones(len(x))
    k *= 1 - 0.25 * (1 - smooth(0.0, 0.4, y)) * (0.6 + 0.4 * vnoise2(along * 2.0, y, 311))          # the foot, mopped and kicked
    corner = np.minimum(np.minimum(np.abs(x - 0.1), np.abs(x - 3.5)), np.minimum(np.abs(x - 3.7), np.abs(x - 9.3)))
    corner = np.minimum(corner, np.minimum(np.abs(z - 0.1), np.abs(z - 5.4)))
    damp = (1 - smooth(0.0, 0.6, corner)) * smooth(1.8, 2.55, y) * (0.5 + 0.5 * vnoise2(along * 1.4, y * 1.4, 313))
    damp = np.maximum(damp, smooth(0.55, 0.0, y) * (z < 0.2) * smooth(0.6, 0.8, vnoise2(x * 0.9, y, 315)))   # rising damp on the north wall
    k *= 1 - 0.32 * damp
    for (cx, cz) in ((3.6, 3.4), (8.2, 5.5), (3.5, 2.75), (9.3, 1.6), (7.65, 5.4)):
        d = np.hypot(x - cx, z - cz)
        k *= 1 - 0.14 * (1 - smooth(0.25, 0.7, d)) * smooth(0.8, 1.1, y) * (1 - smooth(1.5, 1.8, y))       # hands by the doors and switches
    soot = (np.abs(x - 6.1) < 0.5) * (z < 0.2) * smooth(1.0, 1.6, y)
    k *= 1 - 0.3 * soot * (1 - smooth(0.0, 0.5, np.abs(x - 6.1)))
    k *= 0.94 + 0.08 * vnoise2(along * 0.7, y * 0.7, 317)
    return k


def tint_casa_ceiling(P):
    x, z = P[:, 0], P[:, 2]
    k = 0.92 + 0.08 * vnoise2(x * 0.6, z * 0.6, 321)
    col = np.stack([k, k, k], 1) * np.array((0.9, 0.88, 0.82))
    stain = smooth(0.72, 0.86, vnoise2(x * 0.7 + 3, z * 0.7, 323))
    stain = np.maximum(stain, (1 - smooth(0.3, 1.4, np.hypot(x - 8.6, z - 4.6))) * 0.9)          # the roof's leak over the room
    col *= 1 - stain[:, None] * np.array((0.18, 0.26, 0.42))
    soot = (1 - smooth(0.1, 0.8, np.hypot(x - 6.1, z - 0.5))) + (1 - smooth(0.05, 0.4, np.hypot(x - 6.0, z - 2.7))) * 0.6
    col *= (1 - 0.35 * np.clip(soot, 0, 1))[:, None]
    edge = np.minimum(np.minimum(np.abs(x - 0.1), np.abs(x - 3.5)), np.minimum(np.abs(z - 0.1), np.abs(z - 5.4)))
    edge = np.minimum(edge, np.minimum(np.abs(x - 3.7), np.abs(x - 9.3)))
    col *= (1 - 0.25 * (1 - smooth(0.0, 0.5, edge)) * smooth(0.4, 0.7, vnoise2(x * 2, z * 2, 325)))[:, None]   # mould in the corners
    return col


def dirt_farm_floor(P):
    x, z = P[:, 0], P[:, 2]
    k = 0.94 + 0.08 * vnoise2(x * 0.8, z * 0.8, 331)
    path = np.maximum.reduce([seg(x, z, 16.5, 5.4, 16.5, 3.1, 1.2), seg(x, z, 16.5, 3.4, 13.4, 4.1, 0.9), seg(x, z, 16.5, 3.4, 19.0, 3.4, 0.9)])
    return k * (1 - 0.16 * path * (0.6 + 0.4 * vnoise2(x * 3, z * 3, 333)))


def dirt_farm_wall(P, N):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    along = np.where(np.abs(N[:, 0]) > 0.5, z, x)
    k = 1 - 0.18 * (1 - smooth(0.0, 0.3, y))
    k *= 0.95 + 0.07 * vnoise2(along * 0.7, y * 0.7, 341)
    return k


def dirt_outside(P, N, eave):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    along = np.where(np.abs(N[:, 0]) > 0.5, z, x)
    k = np.ones(len(x))
    k *= 1 - 0.3 * (1 - smooth(0.0, 0.6, y)) * (0.6 + 0.4 * vnoise2(along * 2.2, y, 351))              # rain splash at the foot
    run = smooth(0.62, 0.82, vnoise2(along * 5.0, y * 0.4, 353)) * smooth(eave - 1.6, eave - 0.1, y)   # streaks down from the eave
    k *= 1 - 0.25 * run
    k *= 0.9 + 0.14 * vnoise2(along * 0.5, y * 0.5, 355)
    return k


def dirt_street(P):
    x, z = P[:, 0], P[:, 2]
    k = 0.9 + 0.16 * vnoise2(x * 0.4, z * 0.4, 361)
    for lane in (8.6, 10.4):                                                                         # tyre tracks, both lanes
        for off in (-0.75, 0.75):
            k *= 1 - 0.12 * (1 - smooth(0.12, 0.4, np.abs(z - lane - off))) * (0.6 + 0.4 * vnoise2(x * 1.5, z, 363))
    k *= 1 - 0.3 * (1 - smooth(0.3, 1.0, np.hypot((x - 5.5) * 0.45, z - 8.65)))                      # oil under the parked car
    gutter = (1 - smooth(0.0, 0.35, np.abs(z - 7.6))) + (1 - smooth(0.0, 0.3, np.abs(z - 11.5)))
    k *= 1 - 0.22 * np.clip(gutter, 0, 1)
    return k


def dirt_sidewalk(P):
    x, z = P[:, 0], P[:, 2]
    k = 0.9 + 0.16 * vnoise2(x * 0.6, z * 0.6, 371)
    k *= 1 - 0.14 * seg(x, z, -6, 6.6, 26, 6.6, 0.8) * (0.6 + 0.4 * vnoise2(x * 2, z * 2, 373))
    k *= 1 - 0.18 * smooth(0.76, 0.86, vnoise2(x * 1.2, z * 1.2, 375))
    k *= 1 - 0.2 * (1 - smooth(0.0, 0.35, np.abs(z - 5.5)))
    return k


# ---- the bakes --------------------------------------------------------------------------------------------------------------
def box_poly(lo, hi):
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    V = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
    F = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (0, 4, 7, 3), (1, 2, 6, 5)]
    return V, F


def add_poly(V, F, v, f):
    b = len(V); V += [tuple(p) for p in v]; F += [tuple(i + b for i in q) for q in f]


def bake(which, out, game, kits, specs, keep, write_png, material, mesh_object, export, kit_objects, drop_texture):
    import time, bpy
    t0 = time.time()
    os.makedirs(out, exist_ok=True)
    mats, rm, objs = {}, [], []
    tris = {'shell': 0}

    def mat_of(name, fn):
        if name not in mats:
            path = os.path.join(out, f'{which}-{name}.png')
            write_png(fn().astype(np.float32), path)
            mats[name] = material(f'{which}-{name}', path)
            rm.append(path)
        return mats[name]

    # the kits of the file first: their shapes close the sky of the walls and floors
    kit_names = {'interior': ['quarto-moveis', 'cozinha-moveis', 'sala-moveis', 'mesa-contas'], 'farmacia': ['farmacia-balcao', 'farmacia-estantes'], 'rua': ['rua-detalhes']}[which]
    OV, OF = [], []
    for kn in kit_names:
        kobjs, kit, info = kit_objects(kn, specs[kn], out=out, keep=keep)
        objs += kobjs; tris[kn] = kit.tris()
        if not keep:
            rm.append(info['tex'])
        add_poly(OV, OF, kit.v, kit.f)
    parts = []          # (object name, Mesh, material name, texture fn, colour fn(P, N) -> (k, 3), ao far, ao lo)

    if which == 'interior':
        qp, cp, cl = Mesh(), Mesh(), Mesh()                     # floors: bedroom, kitchen-living (taco), kitchen's cement tiles
        flat(qp, 0.1, 0.1, 3.5, 5.4, 0.005, 1.26, step=0.55)
        flat(qp, 3.5, 2.95, 3.6, 3.85, 0.005, 1.26, step=1.0)                                 # the doorway's threshold
        TL = (5.7, 0.1, 9.3, 1.3)
        flat(cp, 3.6, 0.1, 9.3, 5.4, 0.005, 1.26, step=0.55, extra_x=(5.7,), extra_z=(1.3,), holes=[TL])
        flat(cp, 7.7, 5.4, 8.7, 5.6, 0.005, 1.26, step=1.0)                                   # the front door's threshold
        flat(cl, *TL, 0.005, 0.6, step=0.45)
        qw, qwb, cw, cwb, az, qf, cf = Mesh(), Mesh(), Mesh(), Mesh(), Mesh(), Mesh(), Mesh()
        BAND = 1.1
        def walls(up, low, spec, split=BAND):
            for kind, a, b, at_, n, holes in spec:
                f = wall_x if kind == 'x' else wall_z
                f(low, at_, n, a, b, 0.0, split, [h for h in holes if h[1] < split], ys=(0.25,))
                f(up, at_, n, a, b, split, H, [h for h in holes if h[3] > split], ys=(1.6, 2.2, 2.45))
        QWIN = (1.3, 1.1, 2.3, 2.0)
        walls(qw, qwb, [('x', 0.1, 3.5, 0.1, 1, [QWIN]), ('x', 0.1, 3.5, 5.4, -1, []), ('z', 0.1, 5.4, 0.1, 1, []), ('z', 0.1, 5.4, 3.5, -1, [(2.95, 0, 3.85, 2.1)])])
        reveal(qw, 'x', 0.1, 0.0, 1.3, 2.3, 1.1, 2.0)
        CWIN, CDOOR, AZ = (5.25, 1.0, 6.75, 2.1), (7.725, 0, 8.675, 2.1), 1.5
        walls(cw, cwb, [('x', 3.7, 9.3, 5.4, -1, [CWIN, CDOOR]), ('z', 0.1, 5.4, 3.7, 1, [(2.95, 0, 3.85, 2.1)])])
        wall_x(cwb, 0.1, 1, 3.7, 9.3, 0.0, BAND, [(5.7, 0.0, 9.3, AZ)], ys=(0.25,))            # the north wall, azulejo behind the run
        wall_x(cw, 0.1, 1, 3.7, 9.3, BAND, H, [(5.7, 0.0, 9.3, AZ)], ys=(1.6, 2.2, 2.45))
        wall_z(cwb, 9.3, -1, 0.1, 5.4, 0.0, BAND, [(0.1, 0.0, 1.3, AZ)], ys=(0.25,))           # the east wall, azulejo by the fridge
        wall_z(cw, 9.3, -1, 0.1, 5.4, BAND, H, [(0.1, 0.0, 1.3, AZ)], ys=(1.6, 2.2, 2.45))
        reveal(cw, 'x', 5.4, 5.5, 5.25, 6.75, 1.0, 2.1)
        AT = 0.008                                                                              # the azulejo stands 8 mm proud
        az.grid((0, 0, 0.1 + AT), (1, 0, 0), (0, 1, 0), lines(5.7, 9.3 - AT, step=0.45), lines(0, AZ, [0.25, 0.9], step=10), (0, 0, 1), lambda p: (p.x / 0.6, p.y / 0.6))
        az.grid((9.3 - AT, 0, 0), (0, 0, 1), (0, 1, 0), lines(0.1 + AT, 1.3, step=0.45), lines(0, AZ, [0.25, 0.9], step=10), (-1, 0, 0), lambda p: (p.z / 0.6, p.y / 0.6))
        az.grid((0, AZ, 0), (1, 0, 0), (0, 0, 1), lines(5.7, 9.3 - AT, step=0.6), [0.1, 0.1 + AT], (0, 1, 0), lambda p: (p.x / 0.6, 0.98))
        az.grid((0, AZ, 0), (0, 0, 1), (1, 0, 0), lines(0.1 + AT, 1.3, step=0.6), [9.3 - AT, 9.3], (0, 1, 0), lambda p: (p.z / 0.6, 0.98))
        az.grid((5.7, 0, 0), (0, 0, 1), (0, 1, 0), [0.1, 0.1 + AT], lines(0, AZ, step=10), (-1, 0, 0), lambda p: (0.01, p.y / 0.6))
        az.grid((0, 0, 1.3), (1, 0, 0), (0, 1, 0), [9.3 - AT, 9.3], lines(0, AZ, step=10), (0, 0, 1), lambda p: (0.01, p.y / 0.6))
        flat(qf, 0.1, 0.1, 3.5, 5.4, H, 2.0, step=0.6, down=True)
        flat(cf, 3.7, 0.1, 9.3, 5.4, H, 2.0, step=0.6, down=True)
        def paintc(base, band_y=None, band=None):
            def f(P, N):
                col = np.tile(np.array(base, float), (len(P), 1))
                if band is not None:
                    col = np.where((P[:, 1] < band_y + 1e-4)[:, None] & (np.abs(N[:, 1]) < 0.5)[:, None], np.array(band), col)
                return col * dirt_casa_wall(P, N)[:, None]
            return f
        parts += [('quarto-piso', qp, 'taco', tex_taco, lambda P, N: np.stack([dirt_casa_floor(P)] * 3, 1), 1.2, 0.5),
                  ('cozinha-piso', cp, 'taco', tex_taco, lambda P, N: np.stack([dirt_casa_floor(P)] * 3, 1), 1.2, 0.5),
                  ('cozinha-ladrilho', cl, 'ladrilho', tex_ladrilho, lambda P, N: np.stack([dirt_casa_floor(P)] * 3, 1) * 0.95, 1.0, 0.5),
                  ('quarto-parede', qw, 'pintura', tex_paint, paintc((0.86, 0.72, 0.60)), 1.2, 0.6),
                  ('quarto-barra', qwb, 'pintura', tex_paint, paintc((0.66, 0.46, 0.36)), 1.2, 0.6),
                  ('cozinha-parede', cw, 'pintura', tex_paint, paintc((0.88, 0.82, 0.66)), 1.2, 0.6),
                  ('cozinha-barra', cwb, 'pintura', tex_paint, paintc((0.46, 0.54, 0.44)), 1.2, 0.6),
                  ('cozinha-azulejo', az, 'azulejo', tex_azulejo, lambda P, N: np.stack([dirt_casa_wall(P, N)] * 3, 1), 1.0, 0.6),
                  ('quarto-forro', qf, 'laje', lambda: tex_paint(512, 7), lambda P, N: tint_casa_ceiling(P), 1.0, 0.6),
                  ('cozinha-forro', cf, 'laje', lambda: tex_paint(512, 7), lambda P, N: tint_casa_ceiling(P), 1.0, 0.6)]
        # the occluders of the rooms beyond their own faces: the front door's frame, the clock
        add_poly(OV, OF, *box_poly((7.65, 0, 5.37), (8.75, 2.15, 5.63)))
    elif which == 'farmacia':
        fp, fw, fa, ff = Mesh(), Mesh(), Mesh(), Mesh()
        flat(fp, 12.6, 0.1, 20.4, 5.4, 0.005, 1.2, step=0.5)
        flat(fp, 15.9, 5.4, 17.1, 5.6, 0.005, 1.2, step=1.0)
        AZ = 1.5
        WINS = [(12.95, 0.9, 14.45, 2.3), (15.95, 0.0, 17.05, 2.2), (18.45, 0.9, 20.15, 2.3)]
        spec = [('x', 12.6, 20.4, 0.1, 1, []), ('x', 12.6, 20.4, 5.4, -1, WINS), ('z', 0.1, 5.4, 12.6, 1, []), ('z', 0.1, 5.4, 20.4, -1, [])]
        AT = 0.008
        for kind, a, b, at_, n, holes in spec:
            f = wall_x if kind == 'x' else wall_z
            f(fw, at_, n, a, b, AZ, HF, [h for h in holes if h[3] > AZ], ys=(2.0, 2.6, 2.85))
            low = [h for h in holes if h[1] < AZ]
            # the azulejo, 8 mm proud of the plaster, round the openings
            if kind == 'x':
                us = lines(a + AT, b - AT, [e for h in low for e in (h[0], h[2])], step=0.5)
                fa.grid((0, 0, at_ + n * AT), (1, 0, 0), (0, 1, 0), us, lines(0, AZ, [h[1] for h in low] + [0.25], step=10), (0, 0, n), lambda p: (p.x / 0.6, p.y / 0.6), [(h[0], h[1], h[2], h[3]) for h in low])
                fa.grid((0, AZ, 0), (1, 0, 0), (0, 0, 1), lines(a + AT, b - AT, step=0.6), sorted([at_, at_ + n * AT]), (0, 1, 0), lambda p: (p.x / 0.6, 0.98))
            else:
                fa.grid((at_ + n * AT, 0, 0), (0, 0, 1), (0, 1, 0), lines(a + AT, b - AT, step=0.5), lines(0, AZ, [0.25], step=10), (n, 0, 0), lambda p: (p.z / 0.6, p.y / 0.6))
                fa.grid((0, AZ, 0), (0, 0, 1), (1, 0, 0), lines(a + AT, b - AT, step=0.6), sorted([at_, at_ + n * AT]), (0, 1, 0), lambda p: (p.z / 0.6, 0.98))
        for (a, s, b, t) in WINS:
            if s > 0:
                reveal(fw, 'x', 5.4, 5.5, a, b, s, t)
        flat(ff, 12.6, 0.1, 20.4, 5.4, HF, 1.0, step=0.65, down=True)
        parts += [('farmacia-piso', fp, 'ceramica', tex_ceramica, lambda P, N: np.stack([dirt_farm_floor(P)] * 3, 1), 1.2, 0.5),
                  ('farmacia-parede', fw, 'pintura', lambda: tex_paint(1024, 3), lambda P, N: np.array((0.84, 0.86, 0.78)) * dirt_farm_wall(P, N)[:, None], 1.2, 0.6),
                  ('farmacia-azulejo', fa, 'azulejo', lambda: tex_azulejo(512, plain=True), lambda P, N: np.stack([dirt_farm_wall(P, N)] * 3, 1), 1.0, 0.6),
                  ('farmacia-forro', ff, 'pvc', tex_pvc, lambda P, N: np.stack([0.94 + 0.06 * vnoise2(P[:, 0], P[:, 2], 391)] * 3, 1), 1.0, 0.6)]
        add_poly(OV, OF, *box_poly((15.85, 0, 5.37), (17.15, 2.2, 5.63)))
    else:
        terra, calc, guia, asf = Mesh(), Mesh(), Mesh(), Mesh()
        holes = [(-0.1, -0.1, 9.5, 5.5), (12.4, -0.1, 20.6, 5.5)]
        terra.grid((0, -0.02, 0), (1, 0, 0), (0, 0, 1), lines(-40, 60, [-8, -0.1, 9.5, 12.4, 20.6, 28, -0.8, 10.2, 11.8, 21.3, -3.0, 24.0], step=4.0),
                   lines(-30, 5.5, [-0.1, -0.8, -2.5, 4.8], step=4.0), (0, 1, 0), lambda p: (p.x / 4.0, -p.z / 4.0), holes)
        flat(calc, -8, 5.5, 28, 7.29, 0.0, 1.0, step=0.75, extra_z=(5.8, 6.3, 6.9))             # the house's sidewalk
        flat(calc, -8, 11.7, 28, 13.5, 0.0, 1.0, step=0.75, extra_z=(12.3, 12.9))              # the other one (to the neighbours' wall)
        flat(guia, -8, 11.5, 28, 11.7, 0.0, 0.8, step=1.2)                                      # the gutter
        kh, kc = 0.1, 0.012                                                                       # the kerb, x -8..28, z 7.29..7.51
        ku = lambda p, s, vv: (p.x / 0.8, vv / 0.8)
        quad_strip(guia, (-8, 0, 7.51), (28, 0, 7.51), [((0, 0, 0), 0.0), ((0, kh - kc, 0), kh - kc), ((0, kh, -kc), kh)], (0, 0.38, 0.92), ku, step=1.2)
        quad_strip(guia, (-8, 0, 7.29), (28, 0, 7.29), [((0, 0, 0), 0.3), ((0, kh, 0), 0.3 + kh)], (0, 0, -1), ku, step=1.2)
        guia.grid((0, kh, 0), (1, 0, 0), (0, 0, 1), lines(-8, 28, step=1.2), [7.29, 7.51 - kc], (0, 1, 0), lambda p: (p.x / 0.8, p.z / 0.8))
        flat(asf, -8, 7.51, 28, 11.5, 0.0, 4.0, step=1.0, extra_z=(7.9, 8.6, 9.5, 10.4, 11.1))
        # the outer skins: the house (x -0.1..9.5, z -0.1..5.6, 2.6; the slab -0.25..9.65 x -0.2..5.7 to 2.85)
        casa, farm, muro, viz = Mesh(), Mesh(), Mesh(), Mesh()
        def building(m, x0, z0, x1, z1, h, front_holes, back_holes, sx0, sz0, sx1, sz1, top):
            ys = (0.15, 0.5, 1.0, h - 0.4)
            wall_x(m, z0, -1, x0, x1, 0, h, back_holes, ys=ys)
            wall_x(m, z1, 1, x0, x1, 0, h, front_holes, ys=ys)
            wall_z(m, x0, -1, z0, z1, 0, h, ys=ys)
            wall_z(m, x1, 1, z0, z1, 0, h, ys=ys)
            for hh in front_holes:
                reveal(m, 'x', z1, z1 - 0.1, hh[0], hh[2], hh[1], hh[3], sill=hh[1] > 0)
            for hh in back_holes:
                reveal(m, 'x', z0, z0 + 0.1, hh[0], hh[2], hh[1], hh[3], sill=hh[1] > 0)
            # the eave's underside (a ring between the wall and the slab's edge), the slab's edge, the roof
            for (xa, za, xb, zb) in ((sx0, sz0, sx1, z0), (sx0, z1, sx1, sz1), (sx0, z0, x0, z1), (x1, z0, sx1, z1)):
                m.grid((0, h, 0), (1, 0, 0), (0, 0, 1), lines(xa, xb, step=0.8), lines(za, zb, step=0.8), (0, -1, 0), lambda p: (p.x / 2.0, p.z / 2.0))
            box_shell(m, sx0, sz0, sx1, sz1, h, top, faces='nsewu', step=0.8)
            for hh in front_holes:   # an outer sill under each window: 4 cm, 5 cm proud
                if hh[1] > 0:
                    x0s, x1s, y0s, y1s = hh[0] - 0.05, hh[2] + 0.05, hh[1] - 0.045, hh[1] - 0.005
                    box_shell(m, x0s, z1, x1s, z1 + 0.05, y0s, y1s, faces='sewud', step=0.8)
        building(casa, -0.1, -0.1, 9.5, 5.6, H, [(5.25, 1.0, 6.75, 2.1), (7.725, 0, 8.675, 2.1)], [(1.3, 1.1, 2.3, 2.0)], -0.25, -0.2, 9.65, 5.7, 2.85)
        building(farm, 12.4, -0.1, 20.6, 5.6, HF, [(12.95, 0.9, 14.45, 2.3), (15.95, 0.0, 17.05, 2.2), (18.45, 0.9, 20.15, 2.3)], [], 12.3, -0.2, 20.7, 5.7, 3.25)
        box_shell(muro, 9.5, 5.3, 12.4, 5.5, 0, 2.2, faces='ns', step=0.6)                      # the fence walls (between the two buildings)
        box_shell(muro, 9.5, -0.1, 12.4, 0.1, 0, 2.2, faces='ns', step=0.6)
        # the neighbours: a row of fronts (z 13.5, x -7..27, 3.6 high), each its own colour; windows and the door set in
        WIN = [(x - 0.45, 1.45, x + 0.45, 2.35) for x in (-2.0, 4.0, 14.0, 20.0)]
        DOOR = (0.5, 0.0, 1.5, 2.1)
        segs = [(-7.0, 3.0), (3.0, 10.0), (10.0, 18.0), (18.0, 27.0)]
        for (a, b) in segs:
            hs = [h for h in WIN + [DOOR] if a < h[0] < b]
            wall_x(viz, 13.5, -1, a, b, 0, 3.55, hs, step=0.7, ys=(0.15, 0.6, 2.8))
            for h in hs:
                reveal(viz, 'x', 13.5, 13.56, h[0], h[2], h[1], h[3], sill=h[1] > 0)
                viz.grid((0, 0, 13.56), (1, 0, 0), (0, 1, 0), [h[0], h[2]], [h[1], h[3]], (0, 0, -1), lambda p: (p.x / 2.0, p.y / 2.0))
        box_shell(viz, -7.0, 13.15, 27.0, 13.85, 3.55, 3.85, faces='nwedu', step=1.0)           # the eave's band
        def viz_col(P, N):
            x, y, z = P[:, 0], P[:, 1], P[:, 2]
            pal = np.array([(0.80, 0.62, 0.60), (0.66, 0.76, 0.62), (0.86, 0.78, 0.52), (0.62, 0.72, 0.80)])
            i = np.clip(np.searchsorted([3.0, 10.0, 18.0], x, side='right'), 0, 3)
            col = pal[i]
            col = np.where((z > 13.53)[:, None], np.array((0.06, 0.06, 0.07)), col)                 # the dark glass, the door
            col = np.where(((z > 13.53) & (np.abs(x - 1.0) < 0.5))[:, None], np.array((0.34, 0.22, 0.14)), col)
            col = np.where((y > 3.54)[:, None], np.array((0.5, 0.42, 0.34)), col)
            return col * dirt_outside(P, N, 3.55)[:, None]
        parts += [('rua-terra', terra, 'terra', tex_terra, lambda P, N: np.stack([0.85 + 0.3 * vnoise2(P[:, 0] * 0.3, P[:, 2] * 0.3, 381)] * 3, 1), 1.6, 0.5),
                  ('rua-calcada', calc, 'calcada', tex_calcada, lambda P, N: np.stack([dirt_sidewalk(P)] * 3, 1), 1.4, 0.5),
                  ('rua-guia', guia, 'concreto', tex_concreto, lambda P, N: np.stack([0.85 + 0.2 * vnoise2(P[:, 0], P[:, 2], 383)] * 3, 1), 0.8, 0.6),
                  ('rua-asfalto', asf, 'asfalto', tex_asfalto, lambda P, N: np.stack([dirt_street(P)] * 3, 1), 1.2, 0.6),
                  ('rua-casa', casa, 'reboco', tex_reboco, lambda P, N: np.array((0.86, 0.72, 0.48)) * dirt_outside(P, N, 2.6)[:, None], 1.4, 0.55),
                  ('rua-farmacia', farm, 'reboco', tex_reboco, lambda P, N: np.array((0.86, 0.84, 0.74)) * dirt_outside(P, N, 3.0)[:, None], 1.4, 0.55),
                  ('rua-muro', muro, 'reboco', tex_reboco, lambda P, N: np.where((P[:, 2] < 1)[:, None], np.array((0.58, 0.5, 0.4)), np.array((0.84, 0.7, 0.48))) * dirt_outside(P, N, 2.2)[:, None], 1.2, 0.55),
                  ('rua-vizinhos', viz, 'reboco', tex_reboco, viz_col, 1.2, 0.55)]
        # the occluders beyond the kit: the parked car, the street lamps, the doors' frames
        add_poly(OV, OF, *box_poly((3.4, 0.25, 7.8), (7.6, 1.4, 9.5)))
        for x in (3.0, 22.5):
            add_poly(OV, OF, *box_poly((x - 0.1, 0, 6.8), (x + 0.1, 5.2, 7.0)))
        add_poly(OV, OF, *box_poly((7.65, 0, 5.37), (8.75, 2.15, 5.63)))
        add_poly(OV, OF, *box_poly((15.85, 0, 5.37), (17.15, 2.2, 5.63)))
    # the occlusion tree: every surface of the file and the kits
    V, F = list(OV), list(OF)
    for _, m, *_r in parts:
        add_poly(V, F, m.v, m.f)
    tree = BVHTree.FromPolygons(V, F, all_triangles=False, epsilon=0.0)
    for oname, m, mname, tex, colf, far, lo in parts:
        if not m.f:
            continue
        P, N = np.array(m.v), np.array(m.n)
        ao = vertex_ao(m, tree, far=far, lo=lo)
        col = np.clip(colf(P, N) * ao[:, None], 0, 1)
        uvs = [np.array([m.uv[i] for i in f]) for f in m.f]
        objs.append(mesh_object(oname, m.v, m.f, uvs, m.n, mat_of(mname, tex), colors=col))
        t = sum(len(f) - 2 for f in m.f)
        tris['shell'] += t; tris[oname] = t
    export(os.path.join(out, which + '.glb'), objs, colors=True)
    if not keep:
        for p in rm:
            if p and os.path.exists(p):
                os.remove(p)
    total = sum(v for k, v in tris.items() if k == 'shell' or k in kit_names)
    print(f'BAKED {which}: {total} tris ({json_tris(tris)}), {time.time() - t0:.0f} s', flush=True)
    return {'tris': total, 'parts': tris}


def json_tris(t):
    return ', '.join(f'{k} {v}' for k, v in t.items())
