"""The store's room as the new picture draws it (assets/loja/sala-loja.glb): the floor, the four walls' inner skins
with their reveals and a skirting board, the suspended ceiling with its T-bars. World frame (the posto's): the store
is x 2..16, z 3..12; the walls' faces are where src/scenes/posto.js puts the store's side of each wall (x 2.1, x 15.9,
z 3.1, z 11.9), with the same openings.

Large surfaces want detail up close and dirt that does not repeat, so each one is a TILING texture painted here
(floor: 4 x 4 tiles of 43 cm; walls: 2 m along by 3 m of height; ceiling: 2 x 2 tiles of 62.5 cm) and the occlusion
and the dirt are baked in the VERTEX COLOURS of a grid (walls 20 cm, floor 25 cm, ceiling 45 cm): dark in the corners, under and round the furniture
(the baked models, placed as data/scenes/posto.json places them), worn where people walk. Deterministic."""
import math, os, json
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import geo, models
from tiling import _h, pnoise, pfbm, smooth, lerp, Mesh, lines, vertex_ao, vnoise2   # (the shared helpers, tools/models/tiling.py)

H = 3.0
STEP = 0.2            # the walls' grid of vertex colours (occlusion and dirt)
FLOOR_STEP = 0.25
CEIL_STEP = 0.45
DOORS_N = [(9.0, 1.2)]                  # north wall (z 3): the shop door
WINS_N = [(5.2, 3.4, 1.0, 2.3), (13.0, 4.4, 1.0, 2.3)]
DOORS_S = [(5.0, 0.95), (13.0, 1.0)]    # south wall (z 12): office, storeroom
DOORS_E = [(10.5, 0.9)]                 # east wall (x 16): to the bathrooms' hall



# ---- the textures ------------------------------------------------------------------------------------------------
def tex_floor(n=1024):
    """4 x 4 ceramic tiles of 43.3 cm (1.733 m), two tones in a checker as the old floor had, 4 mm grout."""
    D = 1.3 / 3 * 4
    y, x = np.mgrid[0:n, 0:n]
    u = (x + 0.5) / n; v = (y + 0.5) / n
    X, Y = u * 4, v * 4
    ti, tj = np.floor(X).astype(int), np.floor(Y).astype(int)
    fx, fy = X - ti, Y - tj
    tile_m = D / 4
    edge = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy)) * tile_m     # metres to the tile's edge
    dark = (ti + tj) % 2 == 1
    cream = np.array((0.80, 0.74, 0.62)); brown = np.array((0.56, 0.43, 0.31)); grout = np.array((0.30, 0.27, 0.23))
    col = np.where(dark[..., None], brown, cream).astype(np.float64)
    tone = np.vectorize(lambda a, b: _h(a, b, 7))(ti, tj)
    col *= (0.94 + 0.12 * tone)[..., None]
    mott = pfbm(u, v, 24, True, 4, 11)
    col *= (0.9 + 0.2 * mott)[..., None]
    speck = pnoise(u * 700, v * 700, 700, 700, 13)
    col *= (0.95 + 0.1 * speck)[..., None]
    pits = smooth(0.82, 0.9, pnoise(u * 900, v * 900, 900, 900, 17))
    col = lerp(col, col * 0.62, pits * 0.5)
    # the tile's rounded edge, then the grout (dirtier in patches)
    col = lerp(col, col * 0.8, (1 - smooth(0.002, 0.006, edge)) * 0.6)
    gdirt = pfbm(u, v, 8, True, 3, 19)
    g = grout * (0.75 + 0.45 * gdirt)[..., None]
    col = lerp(col, g, 1 - smooth(0.0016, 0.0024, edge))
    # a worn, matt haze over the glaze in large patches
    haze = smooth(0.45, 0.8, pfbm(u, v, 4, True, 3, 23))
    col = lerp(col, col * 0.88 + 0.03, haze * 0.5)
    return np.clip(col, 0, 1)


def tex_wall(n=1024):
    """2 m along by 3 m high: skirting band (0..0.10 m), the painted dado to 1.10 m, a dark stripe, plaster above."""
    y, x = np.mgrid[0:n, 0:n]
    u = (x + 0.5) / n; hgt = (1 - (y + 0.5) / n) * H         # (row 0 is the top of the picture: v = 1)
    upper = np.array((0.70, 0.60, 0.43)); dado = np.array((0.47, 0.37, 0.25)); stripe = np.array((0.29, 0.21, 0.14)); skirt = np.array((0.24, 0.19, 0.15))
    col = np.empty((n, n, 3)); col[:] = upper
    col = lerp(col, dado, smooth(1.105, 1.095, hgt))
    col = lerp(col, stripe, smooth(1.098, 1.102, hgt) * smooth(1.142, 1.138, hgt))
    col = lerp(col, skirt, smooth(0.103, 0.097, hgt))
    hv = hgt / 2.0                                            # height in units of the 2 m repeat (no repeat along it)
    trowel = pfbm(u, hv, 10, False, 4, 31)
    col *= (0.9 + 0.2 * trowel)[..., None]
    fine = pnoise(u * 500, hv * 500, 500, 0, 33)
    col *= (0.96 + 0.08 * fine)[..., None]
    roller = pnoise(u * 160, hv * 6, 160, 0, 35)              # the dado's paint rolled up and down
    col = lerp(col, col * (0.93 + 0.12 * roller)[..., None], (hgt < 1.1) & (hgt > 0.1))
    # patches of new plaster, painted over, and a few hairline cracks in the plaster
    patch = smooth(0.66, 0.7, pfbm(u, hv, 3, False, 2, 37)) * (hgt > 1.15)
    col = lerp(col, col * np.array((1.05, 1.03, 0.98)), patch * 0.6)
    crack = smooth(0.985, 1.0, 1 - np.abs(pnoise(u * 18, hv * 18, 18, 0, 39) - 0.5) * 2) * smooth(0.6, 0.75, pnoise(u * 3, hv * 3, 3, 0, 41)) * (hgt > 1.2)
    col = lerp(col, col * 0.7, crack * 0.6)
    # the skirting's glazed edge and its grout
    col = lerp(col, col * 0.6, (np.abs(hgt - 0.1) < 0.004) * 0.7)
    col = lerp(col, col * 0.7, (np.abs((u * 2.0 / 0.3) % 1.0 - 0.5) > 0.49) * (hgt < 0.1) * 0.7)
    return np.clip(col, 0, 1)


def tex_ceiling(n=1024):
    """2 x 2 mineral-fibre tiles of 62.5 cm with the T-bars painted where the bars are (u, v multiples of 0.5)."""
    y, x = np.mgrid[0:n, 0:n]
    u = (x + 0.5) / n; v = (y + 0.5) / n
    tile = np.array((0.75, 0.72, 0.64)); bar = np.array((0.84, 0.83, 0.79))
    col = np.empty((n, n, 3)); col[:] = tile
    col *= (0.93 + 0.14 * pfbm(u, v, 6, True, 3, 51))[..., None]
    fis = pnoise(u * 300, v * 300, 300, 300, 53) * 0.6 + pnoise(u * 90, v * 160, 90, 160, 54) * 0.4
    col = lerp(col, col * 0.55, smooth(0.70, 0.8, fis) * 0.8)                       # the fissured face
    col *= (0.96 + 0.08 * pnoise(u * 800, v * 800, 800, 800, 55))[..., None]
    ti = np.floor(u * 2).astype(int); tj = np.floor(v * 2).astype(int)
    col *= (0.95 + 0.1 * np.vectorize(lambda a, b: _h(a, b, 57))(ti, tj))[..., None]
    du = np.minimum((u * 2) % 1.0, 1 - (u * 2) % 1.0) * 0.625; dv = np.minimum((v * 2) % 1.0, 1 - (v * 2) % 1.0) * 0.625
    d = np.minimum(du, dv)                                                           # metres to the nearest bar line
    col = lerp(col, col * 0.62, smooth(0.024, 0.013, d) * 0.7)                      # the tile's cut edge in shadow by the bar
    col = lerp(col, bar * (0.95 + 0.1 * pnoise(u * 200, v * 200, 200, 200, 59))[..., None], smooth(0.0125, 0.0115, d))
    return np.clip(col, 0, 1)


# ---- the geometry ------------------------------------------------------------------------------------------------
def build():
    floor, walls, ceil = Mesh(), Mesh(), Mesh()
    # floor: the whole store (under the walls too, as the old floor), lines at the walls' faces and the doors' edges
    fx = lines(2.0, 16.0, [2.1, 15.9] + [c + s * w / 2 for c, w in DOORS_N + DOORS_S for s in (-1, 1)], step=FLOOR_STEP)
    fz = lines(3.0, 12.0, [3.1, 11.9] + [c + s * w / 2 for c, w in DOORS_E for s in (-1, 1)], step=FLOOR_STEP)
    FD = 1.3 / 3 * 4
    floor.grid((0, 0.005, 0), (1, 0, 0), (0, 0, 1), fx, fz, (0, 1, 0), lambda p: (p.x / FD, 1 - p.z / FD))
    # walls: the store's face of each, with its openings as holes; u along the wall (2 m per repeat), v = height / 3
    wv = lambda p, along: (along / 2.0, p.y / H)
    # north (face z 3.1, facing +z)
    hn = [(c - w / 2, 0, c + w / 2, 2.1) for c, w in DOORS_N] + [(c - w / 2, s, c + w / 2, t) for c, w, s, t in WINS_N]
    ex = [e for h in hn for e in (h[0], h[2])]
    ey = [e for h in hn for e in (h[1], h[3])]
    walls.grid((0, 0, 3.1), (1, 0, 0), (0, 1, 0), lines(2.1, 15.9, ex), lines(0, H, ey + [0.095, 1.1]), (0, 0, 1), lambda p: wv(p, p.x), hn)
    # south (face z 11.9, facing -z)
    hs = [(c - w / 2, 0, c + w / 2, 2.1) for c, w in DOORS_S]
    walls.grid((0, 0, 11.9), (1, 0, 0), (0, 1, 0), lines(2.1, 15.9, [e for h in hs for e in (h[0], h[2])]), lines(0, H, [2.1, 0.095, 1.1]), (0, 0, -1), lambda p: wv(p, -p.x), hs)
    # west (face x 2.1, facing +x)
    walls.grid((2.1, 0, 0), (0, 0, 1), (0, 1, 0), lines(3.1, 11.9), lines(0, H, [0.095, 1.1]), (1, 0, 0), lambda p: wv(p, -p.z))
    # east (face x 15.9, facing -x)
    he = [(c - w / 2, 0, c + w / 2, 2.1) for c, w in DOORS_E]
    walls.grid((15.9, 0, 0), (0, 0, 1), (0, 1, 0), lines(3.1, 11.9, [e for h in he for e in (h[0], h[2])]), lines(0, H, [2.1, 0.095, 1.1]), (-1, 0, 0), lambda p: wv(p, p.z))
    # reveals: the store's half of each opening (the wall's 10 cm skin), sides, lintel and sill
    def reveal_x(zw, zi, x0, x1, y0, y1):          # an opening in a wall along x; zw the wall's centre, zi its store face
        d = zi - zw
        for xs, nx in ((x0, 1), (x1, -1)):
            walls.grid((xs, 0, 0), (0, 0, 1), (0, 1, 0), sorted([zw, zi]), lines(y0, y1, [0.095, 1.1]), (nx, 0, 0), lambda p: wv(p, p.z))
        walls.grid((0, y1, 0), (1, 0, 0), (0, 0, 1), lines(x0, x1), sorted([zw, zi]), (0, -1, 0), lambda p: (p.x / 2.0, y1 / H))
        if y0 > 0:
            walls.grid((0, y0, 0), (1, 0, 0), (0, 0, 1), lines(x0, x1), sorted([zw, zi]), (0, 1, 0), lambda p: (p.x / 2.0, y0 / H))
    def reveal_z(xw, xi, z0, z1, y0, y1):
        for zs, nz in ((z0, 1), (z1, -1)):
            walls.grid((0, 0, zs), (1, 0, 0), (0, 1, 0), sorted([xw, xi]), lines(y0, y1, [0.095, 1.1]), (0, 0, nz), lambda p: wv(p, p.x))
        walls.grid((0, y1, 0), (0, 0, 1), (1, 0, 0), lines(z0, z1), sorted([xw, xi]), (0, -1, 0), lambda p: (p.z / 2.0, y1 / H))
    for c, w in DOORS_N:
        reveal_x(3.0, 3.1, c - w / 2, c + w / 2, 0, 2.1)
    for c, w, s, t in WINS_N:
        reveal_x(3.0, 3.1, c - w / 2, c + w / 2, s, t)
    for c, w in DOORS_S:
        reveal_x(12.0, 11.9, c - w / 2, c + w / 2, 0, 2.1)
    for c, w in DOORS_E:
        reveal_z(16.0, 15.9, c - w / 2, c + w / 2, 0, 2.1)
    # skirting: 9.5 cm high, 1.5 cm proud; front and top faces (the ends hide in the door frames and the corners)
    SK, ST = 0.095, 0.015
    def skirt_x(zf, nz, x0, x1, cuts):
        segs, cur = [], x0
        for a, b in sorted(cuts):
            if a > cur: segs.append((cur, a))
            cur = max(cur, b)
        if cur < x1: segs.append((cur, x1))
        for a, b in segs:
            z = zf + nz * ST
            walls.grid((0, 0, z), (1, 0, 0), (0, 1, 0), lines(a, b, step=0.4), [0.0, SK], (0, 0, nz), lambda p: wv(p, p.x * nz))
            walls.grid((0, SK, 0), (1, 0, 0), (0, 0, 1), lines(a, b, step=0.4), sorted([zf, z]), (0, 1, 0), lambda p: (p.x / 2.0, (SK - 0.004) / H))
    def skirt_z(xf, nx, z0, z1, cuts):
        segs, cur = [], z0
        for a, b in sorted(cuts):
            if a > cur: segs.append((cur, a))
            cur = max(cur, b)
        if cur < z1: segs.append((cur, z1))
        for a, b in segs:
            x = xf + nx * ST
            walls.grid((x, 0, 0), (0, 0, 1), (0, 1, 0), lines(a, b, step=0.4), [0.0, SK], (nx, 0, 0), lambda p: wv(p, p.z))
            walls.grid((0, SK, 0), (0, 0, 1), (1, 0, 0), lines(a, b, step=0.4), sorted([xf, x]), (0, 1, 0), lambda p: (p.z / 2.0, (SK - 0.004) / H))
    skirt_x(3.1, 1, 2.1, 15.9, [(c - w / 2, c + w / 2) for c, w in DOORS_N])
    skirt_x(11.9, -1, 2.1, 15.9, [(c - w / 2, c + w / 2) for c, w in DOORS_S])
    skirt_z(2.1, 1, 3.1 + ST, 11.9 - ST, [])
    skirt_z(15.9, -1, 3.1 + ST, 11.9 - ST, [(c - w / 2, c + w / 2) for c, w in DOORS_E])
    # ceiling: tile face at y 3.0 facing down; T-bars 24 mm wide, 6 mm deep, on a 62.5 cm grid centred on the shop door
    CU = lambda p: ((p.x - 9.0) / 1.25, (p.z - 7.5) / 1.25)
    ceil.grid((0, H, 0), (1, 0, 0), (0, 0, 1), lines(2.1, 15.9, step=CEIL_STEP), lines(3.1, 11.9, step=CEIL_STEP), (0, -1, 0), CU)
    BW, BD, Y = 0.024, 0.006, H - 0.006
    xs = [9.0 + k * 0.625 for k in range(-12, 12) if 2.1 + 0.03 < 9.0 + k * 0.625 < 15.9 - 0.03]
    zs = [7.5 + k * 0.625 for k in range(-12, 12) if 3.1 + 0.03 < 7.5 + k * 0.625 < 11.9 - 0.03]
    A = 0.022                                                     # the wall angle round the edge
    def bar_x(z, x0, x1):                                         # a bar along x at z
        ceil.grid((0, Y, z - BW / 2), (1, 0, 0), (0, 0, 1), [x0, x1], [0, BW], (0, -1, 0), CU)
        for s in (-1, 1):
            ceil.grid((0, Y, z + s * BW / 2), (1, 0, 0), (0, 1, 0), [x0, x1], [0, BD], (0, 0, s), CU)
    def bar_z(x, z0, z1):
        ceil.grid((x - BW / 2, Y, 0), (0, 0, 1), (1, 0, 0), [z0, z1], [0, BW], (0, -1, 0), CU)
        for s in (-1, 1):
            ceil.grid((x + s * BW / 2, Y, 0), (0, 0, 1), (0, 1, 0), [z0, z1], [0, BD], (s, 0, 0), CU)
    for z in zs:
        bar_x(z, 2.1 + A, 15.9 - A)
    cutsz = [3.1 + A] + [z for zz in zs for z in (zz - BW / 2, zz + BW / 2)] + [11.9 - A]
    for x in xs:
        for i in range(0, len(cutsz), 2):
            bar_z(x, cutsz[i], cutsz[i + 1])
    # the wall angle: a flange under the tiles along each wall and a lip 1.5 mm off the wall
    for zf, nz in ((3.1, 1), (11.9, -1)):
        ceil.grid((0, Y, zf), (1, 0, 0), (0, 0, 1), lines(2.1, 15.9, step=CEIL_STEP), sorted([0, nz * A]), (0, -1, 0), CU)
        ceil.grid((0, H - A, zf + nz * 0.0015), (1, 0, 0), (0, 1, 0), lines(2.1, 15.9, step=CEIL_STEP), [0, A], (0, 0, nz), CU)
    for xf, nx in ((2.1, 1), (15.9, -1)):
        ceil.grid((xf, Y, 0), (0, 0, 1), (1, 0, 0), lines(3.1 + A, 11.9 - A, step=CEIL_STEP), sorted([0, nx * A]), (0, -1, 0), CU)
        ceil.grid((xf + nx * 0.0015, H - A, 0), (0, 0, 1), (0, 1, 0), lines(3.1 + A, 11.9 - A, step=CEIL_STEP), [0, A], (nx, 0, 0), CU)
    return floor, walls, ceil


# ---- occlusion and dirt in the vertices ---------------------------------------------------------------------------
def furniture(kits, specs, game):
    """The baked models placed as the scene's layout places them (their shapes close the sky of the floor and walls)."""
    lay = json.load(open(os.path.join(game, 'data', 'scenes', 'posto.json')))
    ents = lay['entities'] if isinstance(lay, dict) else lay
    want = {'balcao': lambda p: f"balcao-{p.get('comprimento', 5.7):.1f}", 'prateleira': lambda p: f"gondola-{p.get('comprimento', 3):.1f}",
            'prateleira-parede': lambda p: f"prateleira-parede-{p.get('comprimento', 2.4):.1f}", 'prateleira-balcao': lambda p: f"prateleira-balcao-{p.get('comprimento', 1.6):.1f}",
            'geladeira': lambda p: 'geladeira'}
    V, F = [], []
    for e in ents:
        x, y, z = e.get('pos', [0, 0, 0])
        if not (2 <= x <= 16 and 3 <= z <= 12) or e['type'] not in want:
            continue
        name = want[e['type']](e.get('params', {}))
        if name not in specs:
            continue
        kit = kits.get(name)
        if kit is None:
            kit = geo.Kit(); models.begin(kit); specs[name]['build'](); kits[name] = kit
        ry = (e.get('rot') or [0, 0, 0])[1]
        c, s = math.cos(ry), math.sin(ry)
        b = len(V)
        for (px, py, pz) in kit.v:
            V.append((x + px * c + pz * s, y + py, z - px * s + pz * c))
        F += [tuple(i + b for i in f) for f in kit.f]
    return V, F


def dirt_floor(P):
    x, z = P[:, 0], P[:, 2]
    k = np.ones(len(x))
    # the worn path: from the shop door to the counter, along the aisles, to the fridges and the coffee
    def seg(ax, az, bx, bz, w):
        dx, dz = bx - ax, bz - az
        t = np.clip(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
        d = np.hypot(x - (ax + t * dx), z - (az + t * dz))
        return 1 - smooth(w * 0.4, w, d)
    path = np.maximum.reduce([seg(9.0, 3.1, 10.8, 7.3, 1.3), seg(9.0, 3.1, 4.2, 4.9, 1.0), seg(10.8, 7.3, 14.2, 5.0, 1.0), seg(6.6, 4.5, 6.6, 10.6, 0.8), seg(14.2, 9.5, 13.0, 11.9, 0.7)])
    n = vnoise2(x * 1.3, z * 1.3, 3) * 0.6 + vnoise2(x * 4.1, z * 4.1, 5) * 0.4
    k *= 1 - 0.16 * path * (0.6 + 0.4 * n)
    k *= 0.92 + 0.12 * vnoise2(x * 0.7, z * 0.7, 9)
    stains = smooth(0.78, 0.86, vnoise2(x * 0.9 + 3, z * 0.9, 11))
    k *= 1 - 0.18 * stains
    return k


def dirt_wall(P, N):
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    along = np.where(np.abs(N[:, 0]) > 0.5, z, x)
    k = np.ones(len(x))
    k *= 1 - 0.22 * (1 - smooth(0.0, 0.45, y)) * (0.6 + 0.4 * vnoise2(along * 2.0, y, 21))
    near_door = np.zeros(len(x))
    for (cx, cz) in [(9.0, 3.1), (5.0, 11.9), (13.0, 11.9), (15.9, 10.5)]:
        d = np.hypot(x - cx, z - cz)
        near_door = np.maximum(near_door, 1 - smooth(0.5, 0.95, d))
    k *= 1 - 0.14 * near_door * smooth(0.7, 1.0, y) * (1 - smooth(1.4, 1.7, y))
    k *= 0.93 + 0.1 * vnoise2(along * 0.8, y * 0.8, 23)
    drip = smooth(0.7, 0.82, vnoise2(along * 3.5, y * 0.35, 25)) * smooth(1.2, 2.4, y)
    k *= 1 - 0.12 * drip
    return k


def tint_ceiling(P):
    x, z = P[:, 0], P[:, 2]
    st = np.zeros((len(x), 3))
    k = np.ones(len(x))
    stain = smooth(0.8, 0.9, vnoise2(x * 0.8 + 7, z * 0.8, 31))
    k *= 1 - 0.1 * vnoise2(x * 0.5, z * 0.5, 33)
    col = np.stack([k, k, k], 1)
    col *= (1 - stain[:, None] * np.array((0.15, 0.22, 0.35)))           # brown water stains
    return col


# ---- the bake ----------------------------------------------------------------------------------------------------
def bake(out, game, kits, specs, keep, write_png, material, mesh_object, export):
    import time
    t0 = time.time()
    floor, walls, ceil = build()
    FV, FF = furniture(kits, specs, game)
    allv, allf = [], []
    for m in (floor, walls, ceil):
        b = len(allv); allv += m.v; allf += [tuple(i + b for i in f) for f in m.f]
    b = len(allv); allv += FV; allf += [tuple(i + b for i in f) for f in FF]
    tree = BVHTree.FromPolygons(allv, allf, all_triangles=False, epsilon=0.0)
    objs = []
    tris = 0
    for name, m, tex, kind in (('piso', floor, tex_floor, 'floor'), ('parede', walls, tex_wall, 'wall'), ('forro', ceil, tex_ceiling, 'ceil')):
        P = np.array(m.v); N = np.array(m.n)
        ao = vertex_ao(m, tree, far=1.4 if kind != 'ceil' else 1.0, lo=0.5 if kind == 'floor' else 0.6)
        if kind == 'floor':
            k = ao * dirt_floor(P); col = np.stack([k, k, k], 1) * np.array((1.0, 0.985, 0.96))
        elif kind == 'wall':
            k = ao * dirt_wall(P, N); col = np.stack([k, k, k], 1)
        else:
            col = tint_ceiling(P) * ao[:, None]
        img = tex()
        path = os.path.join(out, f'sala-loja-{name}.png')
        write_png(img[::-1].astype(np.float32), path)          # (Blender's image rows run bottom to top)
        mat = material('sala-' + name, path)
        uvs = [np.array([m.uv[i] for i in f]) for f in m.f]
        objs.append(mesh_object(name, m.v, m.f, uvs, m.n, mat, colors=col))
        tris += sum(len(f) - 2 for f in m.f)
    export(os.path.join(out, 'sala-loja.glb'), objs, colors=True)
    if not keep:
        for name in ('piso', 'parede', 'forro'):
            os.remove(os.path.join(out, f'sala-loja-{name}.png'))
    print(f'BAKED sala-loja: {tris} tris (floor {len(floor.f)}, walls {len(walls.f)}, ceiling {len(ceil.f)} quads), {time.time() - t0:.0f} s', flush=True)
    return {'tris': tris, 'tex': 1024}
