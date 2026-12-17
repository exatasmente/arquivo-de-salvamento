"""The punch card corridor (the liminal space B) as the new picture draws it: the shell of one segment and four props, in the frames that
src/scenes/liminar/corredor.js places them in. Metres; x right, y up, z the piece's front.

  corredor         the shell of ONE segment (a WORLD baker): the floor, the two long walls, the ceiling, the start wall with its doorway (both
                   faces: the inner one is this segment's start, the outer one is the far wall of the segment before), the doorway's frame and
                   the six tubes' housings. Its origin is the segment's inner start on the corridor's axis: x 0..23.8 down the corridor, the
                   start wall at x -0.2..0, z -1.3..1.3, y 0..2.8. Tiling textures (linoleum, the tiled dado under beige paint, acoustic
                   ceiling tiles) and the occlusion and the dirt in the vertex colours. The game places it twice (the two copies of the loop).
  relogio-ponto    the punch clock on the north wall (wall at z 0, facing +z): the body 0.34 x 0.44 x 0.2 centred at 1.36 m, the card's slot on top
                   (the card itself and the clock's display stay the game's own: they change every lap)
  rack-cartoes     the rack of cards beside it: a plate 0.5 x 0.62, two columns of four pockets with their cards
  relogio-parede   the round wall clock over the far door (centre at 2.45 m): the rim and the back only (the face and the hands are the game's own)
  porta-pintada    a door that never opens, flush with the wall: the leaf 0.9 x 2.05, its frame 1.04 x 2.1, the handle, a blank plate

    <blender> --background --factory-startup --python tools/models/bake.py -- --area liminar-corredor

SPECS: name -> { build, tex, env, details, ... } and WORLD (tools/models/bake.py). Deterministic."""
import math, os, time
import numpy as np
from atlas import smooth, fbm, mix, vnoise
from paint import line, rect, disc

K = None


def begin(kit):
    global K
    K = kit


# the corridor's measures (src/scenes/liminar/corredor.js)
SEG, WT = 24.0, 0.2
INNER = SEG - WT
HW, H = 1.3, 2.8
DOOR_W, DOOR_H = 1.0, 2.1
LAMPS = [2, 6, 10, 14, 18, 22]
PAINTED = [(6, 1), (12, 1), (18, 1), (4, -1), (11, -1), (20, -1)]
PUNCH_X, RACK_X = 1.35, 2.15


def M(name):
    return {
        'caixa': K.mat((0.70, 0.65, 0.52), 'enamel'),        # the punch clock's cream steel
        'preto': K.mat((0.07, 0.07, 0.065), 'plastic'),
        'aco': K.mat((0.56, 0.56, 0.54), 'steel'),
        'placa': K.mat((0.44, 0.47, 0.43), 'enamel'),         # the rack's grey-green plate
        'bolso': K.mat((0.50, 0.53, 0.49), 'steel'),
        'papel': K.mat((0.86, 0.82, 0.70), 'plain'),
        'folha': K.mat((0.56, 0.55, 0.48), 'enamel'),         # the painted doors' leaf (the procedural #9a947f, a little darker)
        'batente': K.mat((0.33, 0.29, 0.23), 'paint'),        # frames, as the procedural #5d5444
        'cromo': K.mat((0.66, 0.66, 0.64), 'chrome'),
        'luminaria': K.mat((0.78, 0.74, 0.62), 'enamel'),     # the tubes' housings, as the procedural #c2b89b
        'difusor': K.mat((0.62, 0.62, 0.60), 'alu'),
    }[name]


# ======================================================================================================== the punch clock
PC_Y, PC_W, PC_H, PC_D = 1.36, 0.34, 0.44, 0.2


def relogio_ponto():
    cx, pr, st = M('caixa'), M('preto'), M('aco')
    K.box((PC_W + 0.04, PC_H + 0.06, 0.01), (0, PC_Y, 0.005), st, bev=0.002)                        # the wall plate
    K.box((PC_W, PC_H, PC_D - 0.01), (0, PC_Y, 0.01 + (PC_D - 0.01) / 2), cx, bev=0.014)            # the body (front at z 0.2)
    K.box((0.24, 0.03, 0.06), (0, PC_Y + PC_H / 2 + 0.012, 0.12), pr, bev=0.004)                     # the card's slot on top (the card at z 0.115)
    K.box((0.05, 0.2, 0.06), (PC_W / 2 + 0.02, PC_Y + 0.02, 0.12), cx, bev=0.008)                    # the lever's housing on the right
    K.cyl(0.012, 0.09, (PC_W / 2 + 0.06, PC_Y + 0.07, 0.12), st, axis=(1, 0, 0), sides=8, bev=0.002)  # the lever
    K.cyl(0.022, 0.03, (PC_W / 2 + 0.1, PC_Y + 0.07, 0.12), pr, axis=(1, 0, 0), sides=10, bev=0.004)  # its knob
    K.cyl(0.07, 0.012, (0, PC_Y - 0.1, PC_D + 0.006), st, axis=(0, 0, 1), sides=24, bev=0.002)        # the little dial's bezel
    K.cyl(0.006, 0.012, (0, PC_Y - 0.17, PC_D + 0.004), st, axis=(0, 0, 1), sides=6, bev=0)           # the key hole


def details_ponto(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    front = (N[:, 2] > 0.9) & c.mat_is(M('caixa'))
    # the display's dark window (the game's own display sits on it, 0.2 x 0.05 at 1.44 m)
    c.col = mix(c.col, np.array((0.08, 0.08, 0.07)), front * rect(x, y, -0.118, 1.44 - 0.033, 0.118, 1.44 + 0.033, 0.002))
    st = c.mat_is(M('aco')) & (N[:, 2] > 0.9)
    r = np.sqrt(x * x + (y - (PC_Y - 0.1)) ** 2)
    dial = st * (r < 0.062)
    c.col = mix(c.col, np.array((0.86, 0.83, 0.74)), dial * 0.95)                                    # the dial's face, with its ticks
    a = np.arctan2(x, y - (PC_Y - 0.1)); k = np.round(a / (math.pi / 6)); da = a - k * (math.pi / 6)
    c.col = mix(c.col, np.array((0.1, 0.1, 0.1)), dial * line(da * r, 0.004) * smooth(0.04, 0.045, r))
    # thumb grime round the slot and the lever, the paint chipped at the corners
    cx = c.mat_is(M('caixa'))
    c.col = mix(c.col, c.col * 0.66, cx * (1 - smooth(0.02, 0.09, np.abs(y - (PC_Y + PC_H / 2)))) * (np.abs(x) < 0.14) * 0.35)
    c.col = mix(c.col, c.col * 0.7, cx * (x > PC_W / 2 - 0.01) * 0.25)


# ======================================================================================================== the rack of cards
RK_Y = 1.35


def rack_cartoes():
    pl, bo, pa = M('placa'), M('bolso'), M('papel')
    K.box((0.5, 0.62, 0.02), (0, RK_Y, 0.01), pl, bev=0.005)
    for col in range(2):
        for row in range(4):
            x = -0.12 + col * 0.24; y = 1.55 - row * 0.14
            K.box((0.16, 0.2, 0.004), (x, y + 0.02, 0.026), pa, bev=0)                              # the card, standing up out of its pocket
            K.box((0.19, 0.08, 0.016), (x, y - 0.06, 0.036), bo, bev=0.003)                         # the pocket's front
    for sy in (-1, 1):
        K.box((0.012, 0.012, 0.006), (0.22, RK_Y + sy * 0.28, 0.022), M('aco'), bev=0)              # the screws


def details_rack(c):
    x, y = c.x, c.y
    pa = c.mat_is(M('papel')) & (c.N[:, 2] > 0.9)
    # the printed grid of each card (the hours in rows), faint ink, and a name strip at the top
    rows = line(np.mod((y - 1.0) / 0.018 + 0.5, 1.0) - 0.5, 0.12)
    c.col = mix(c.col, np.array((0.55, 0.42, 0.40)), pa * rows * 0.35)
    for col in range(2):
        for row in range(4):
            cx_ = -0.12 + col * 0.24; cy = 1.55 - row * 0.14 + 0.02
            strip = rect(x, y, cx_ - 0.07, cy + 0.07, cx_ + 0.07, cy + 0.095, 0.002)
            c.col = mix(c.col, np.array((0.25, 0.22, 0.2)), pa * strip * 0.4)
    pl = c.mat_is(M('placa'))
    c.col = mix(c.col, c.col * 0.75, pl * smooth(0.55, 0.8, fbm(c.P, 14.0, 2, 811)) * 0.3)


# ======================================================================================================== the wall clock (rim and back)
CL_Y = 2.45


def relogio_parede():
    pr = M('preto')
    prof = [(0.0, 0.255), (0.0, 0.282), (0.008, 0.29), (0.05, 0.29), (0.062, 0.282), (0.064, 0.27), (0.058, 0.262), (0.0, 0.255)]
    K.lathe((0, CL_Y, 0), (0, 0, 1), prof, 36, pr, cap0=False, cap1=False)
    K.cyl(0.258, 0.04, (0, CL_Y, 0.024), pr, axis=(0, 0, 1), sides=24, bev=0)                       # the back (the game's face sits at z 0.052)


# ======================================================================================================== a door that never opens
def porta_pintada():
    fo, bt, cr = M('folha'), M('batente'), M('cromo')
    K.box((0.9, 2.05, 0.022), (0, 1.025, 0.011), fo, bev=0.004)
    K.box((1.04, 0.06, 0.05), (0, 2.08, 0.025), bt, bev=0.006)
    for e in (-1, 1):
        K.box((0.06, 2.1, 0.05), (e * 0.49, 1.05, 0.025), bt, bev=0.006)
    K.box((0.05, 0.16, 0.01), (0.36, 1.05, 0.027), cr, bev=0.002)                                    # the handle's rose plate
    K.cyl(0.009, 0.05, (0.36, 1.08, 0.05), cr, axis=(0, 0, 1), sides=8, bev=0.002)
    K.box((0.12, 0.018, 0.018), (0.31, 1.08, 0.072), cr, bev=0.004)                                  # the lever handle
    K.box((0.2, 0.08, 0.004), (0, 1.62, 0.024), M('aco'), bev=0)                                     # a plate with nothing on it
    K.box((0.86, 0.18, 0.004), (0, 0.1, 0.024), M('aco'), bev=0)                                     # the kick plate


def details_porta(c):
    x, y = c.x, c.y
    fo = c.mat_is(M('folha')) & (c.N[:, 2] > 0.9)
    # the two panels, pressed into the leaf (painted), the paint scuffed round the handle and at the foot
    pan = np.maximum(line(np.abs(x) - 0.36, 0.008) * (y > 0.3) * (y < 1.95), 0)
    pan = np.maximum(pan, (np.abs(x) < 0.36) * (line(y - 1.95, 0.008) + line(y - 1.2, 0.008) + line(y - 1.1, 0.008) + line(y - 0.3, 0.008)))
    c.col = mix(c.col, c.col * 0.72, fo * np.clip(pan, 0, 1) * 0.6)
    c.col = mix(c.col, c.col * 0.7, fo * (1 - smooth(0.04, 0.2, np.hypot(x - 0.33, y - 1.08))) * 0.4)
    st = c.mat_is(M('aco'))
    c.col = mix(c.col, np.array((0.3, 0.3, 0.28)), st * (np.abs(y - 1.62) < 0.05) * smooth(0.6, 0.8, fbm(c.P, 30.0, 2, 822)) * 0.4)


# ======================================================================================================== the shell's small pieces (inside the shell's file)
def pecas():
    """The doorway's frame and the tubes' housings, in the shell's frame."""
    bt, lu, di = M('batente'), M('luminaria'), M('difusor')
    K.box((WT + 0.06, 0.08, DOOR_W + 0.16), (-WT / 2, DOOR_H + 0.04, 0), bt, bev=0.008)
    for s in (-1, 1):
        K.box((WT + 0.06, DOOR_H, 0.08), (-WT / 2, DOOR_H / 2, s * (DOOR_W / 2 + 0.04)), bt, bev=0.008)
    for a in LAMPS:
        K.box((1.3, 0.045, 0.3), (a, H - 0.0225, 0), lu, bev=0.006, skip=())
        for s in (-1, 1):
            K.box((1.26, 0.03, 0.014), (a, H - 0.06, s * 0.125), di, bev=0)                          # the diffuser's rails (the glow is the game's)
        for e in (-1, 1):
            K.box((0.014, 0.03, 0.25), (a + e * 0.625, H - 0.06, 0), di, bev=0)


FLOOR = ([(-2, 0, -2), (2, 0, -2), (2, 0, 2), (-2, 0, 2)], [(3, 2, 1, 0)])


def wall_behind(z):
    return ([(-3, -3, z), (3, -3, z), (3, 6, z), (-3, 6, z)], [(0, 1, 2, 3)])


def ceiling_at(y):
    return ([(-3, y, -3), (3, y, -3), (3, y, 3), (-3, y, 3)], [(0, 1, 2, 3)])


SPECS = {
    'relogio-ponto': dict(build=relogio_ponto, tex=512, env=[wall_behind(0.0)], details=details_ponto, floor=False, reach=0.03, far=0.3, grime=0.6),
    'rack-cartoes': dict(build=rack_cartoes, tex=512, env=[wall_behind(0.0)], details=details_rack, floor=False, reach=0.02, far=0.15, grime=0.4),
    'relogio-parede': dict(build=relogio_parede, tex=256, env=[wall_behind(0.0)], floor=False, reach=0.02, far=0.15, grime=0.3),
    'porta-pintada': dict(build=porta_pintada, tex=512, env=[FLOOR, wall_behind(0.0)], details=details_porta, reach=0.03, far=0.35, grime=0.8),
    'pecas-corredor': dict(build=pecas, tex=512, env=[ceiling_at(H)], floor=False, reach=0.03, far=0.3, grime=0.5, dust=1.5, inside=True),
}


# ======================================================================================================== the shell (WORLD)
def _tex_floor(n, pfbm, pnoise, _h, lerp):
    """Linoleum: 2 x 2 squares of 60 cm (one repeat = 1.2 m), beige and a darker beige, a speckle, the seams and a worn wax."""
    y, x = np.mgrid[0:n, 0:n]
    u = (x + 0.5) / n; v = (y + 0.5) / n
    X, Y = u * 2, v * 2
    ti, tj = np.floor(X).astype(int), np.floor(Y).astype(int)
    fx, fy = X - ti, Y - tj
    edge = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy)) * 0.6
    a = np.array((0.79, 0.72, 0.58)); b = np.array((0.70, 0.63, 0.50))
    col = np.where(((ti + tj) % 2 == 1)[..., None], b, a).astype(np.float64)
    col *= (0.95 + 0.1 * np.vectorize(lambda p, q: _h(p, q, 71))(ti, tj))[..., None]
    col *= (0.9 + 0.2 * pfbm(u, v, 10, True, 4, 72))[..., None]
    sp = pnoise(u * 420, v * 420, 420, 420, 73)
    col = lerp(col, col * 0.6, smooth(0.8, 0.9, sp) * 0.6)
    col = lerp(col, col * 1.08, smooth(0.86, 0.95, pnoise(u * 300, v * 300, 300, 300, 74)) * 0.5)
    col = lerp(col, col * 0.55, 1 - smooth(0.001, 0.003, edge))
    col = lerp(col, col * 0.86, smooth(0.45, 0.8, pfbm(u, v, 3, True, 3, 75)) * 0.5)
    return np.clip(col, 0, 1)


def _tex_wall(n, pfbm, pnoise, _h, lerp):
    """2 m along by 2.8 m high: the skirting (0..0.1), white tiles to 1.2 m (11 per 2 m, six rows), a green stripe to 1.26 m, beige paint above."""
    y, x = np.mgrid[0:n, 0:n]
    u = (x + 0.5) / n; hgt = (1 - (y + 0.5) / n) * H
    paint = np.array((0.76, 0.69, 0.53)); tile = np.array((0.84, 0.83, 0.77)); grout = np.array((0.52, 0.51, 0.46))
    green = np.array((0.24, 0.35, 0.27)); skirt = np.array((0.27, 0.21, 0.15))
    col = np.empty((n, n, 3)); col[:] = paint
    hv = hgt / 2.0
    col *= (0.9 + 0.18 * pfbm(u, hv, 8, False, 4, 81))[..., None]
    col *= (0.96 + 0.08 * pnoise(u * 400, hv * 400, 400, 0, 82))[..., None]
    # the tiles: their own tone each, the glaze's sheen, the grout
    tiles = (hgt > 0.1) & (hgt < 1.2)
    tu, tv = u * 11, (hgt - 0.1) / (1.1 / 6)
    iu, iv = np.floor(tu).astype(int), np.floor(tv).astype(int)
    tcol = tile * (0.95 + 0.08 * np.vectorize(lambda p, q: _h(p % 11, q, 83))(iu, iv))[..., None]
    tcol = tcol * (0.97 + 0.06 * pnoise(u * 90, hv * 90, 90, 0, 84))[..., None]
    gu = np.minimum(tu - iu, 1 - (tu - iu)) * (2 / 11); gv = np.minimum(tv - iv, 1 - (tv - iv)) * (1.1 / 6)
    g = np.minimum(gu, gv)
    tcol = lerp(tcol, grout * (0.8 + 0.4 * pfbm(u, hv, 6, False, 2, 85))[..., None], 1 - smooth(0.0016, 0.0028, g))
    col = np.where(tiles[..., None], tcol, col)
    col = lerp(col, green, smooth(1.198, 1.202, hgt) * smooth(1.262, 1.258, hgt))
    col = lerp(col, skirt * (0.85 + 0.3 * pnoise(u * 60, hv * 60, 60, 0, 86))[..., None], smooth(0.103, 0.097, hgt))
    # hand marks and scuffs on the paint, a few drips
    scuff = smooth(0.72, 0.85, pfbm(u, hv, 5, False, 3, 87)) * (hgt > 1.3) * (hgt < 1.8)
    col = lerp(col, col * 0.84, scuff * 0.5)
    drip = smooth(0.8, 0.9, pnoise(u * 40, hv * 2.5, 40, 0, 88)) * (hgt > 1.3)
    col = lerp(col, col * 0.85, drip * 0.4)
    return np.clip(col, 0, 1)


def _tex_ceiling(n, pfbm, pnoise, _h, lerp):
    """2 x 2 acoustic tiles of 60 cm (one repeat = 1.2 m), the T-bars where the tiles meet, a few water stains."""
    y, x = np.mgrid[0:n, 0:n]
    u = (x + 0.5) / n; v = (y + 0.5) / n
    col = np.empty((n, n, 3)); col[:] = (0.80, 0.78, 0.72)
    col *= (0.93 + 0.12 * pfbm(u, v, 6, True, 3, 91))[..., None]
    pits = pnoise(u * 260, v * 260, 260, 260, 92)
    col = lerp(col, col * 0.6, smooth(0.72, 0.82, pits) * 0.7)
    ti = np.floor(u * 2).astype(int); tj = np.floor(v * 2).astype(int)
    col *= (0.95 + 0.1 * np.vectorize(lambda p, q: _h(p, q, 93))(ti, tj))[..., None]
    du = np.minimum((u * 2) % 1.0, 1 - (u * 2) % 1.0) * 0.6; dv = np.minimum((v * 2) % 1.0, 1 - (v * 2) % 1.0) * 0.6
    d = np.minimum(du, dv)
    col = lerp(col, col * 0.62, smooth(0.022, 0.012, d) * 0.6)
    col = lerp(col, np.array((0.62, 0.60, 0.55)), smooth(0.0115, 0.0105, d))
    stain = smooth(0.7, 0.8, pfbm(u, v, 3, True, 2, 94))
    col = col * (1 - stain[..., None] * np.array((0.1, 0.16, 0.26)))
    return np.clip(col, 0, 1)


def _placed(kits, specs, name, x, z, ry):
    import geo
    kit = kits.get(name)
    if kit is None:
        kit = geo.Kit(); begin(kit); specs[name]['build'](); kits[name] = kit
    c, s = math.cos(ry), math.sin(ry)
    return [(x + px * c + pz * s, py, z - px * s + pz * c) for (px, py, pz) in kit.v], kit.f


def _corredor(out, game, kits, specs, keep, write_png, material, mesh_object, export, kit_objects, drop_texture):
    from mathutils.bvhtree import BVHTree
    from tiling import _h, pnoise, pfbm, lerp, Mesh, lines, vertex_ao, vnoise2
    t0 = time.time()
    floor, walls, ceil = Mesh(), Mesh(), Mesh()
    ST = 0.2
    hole = [(-DOOR_W / 2, 0, DOOR_W / 2, DOOR_H)]
    along_x = lambda p: (p.x / 2.0, p.y / H)
    # the floor and the ceiling, under the start wall too (the floor of the doorway)
    floor.grid((0, 0, 0), (1, 0, 0), (0, 0, 1), lines(-WT, INNER, step=0.25), lines(-HW, HW, [-DOOR_W / 2, DOOR_W / 2], step=0.25), (0, 1, 0), lambda p: (p.x / 1.2, -p.z / 1.2))
    ceil.grid((0, H, 0), (1, 0, 0), (0, 0, 1), lines(-WT, INNER, step=0.4), lines(-HW, HW, step=0.4), (0, -1, 0), lambda p: (p.x / 1.2, p.z / 1.2))
    # the long walls: north (z +1.3, facing -z) and south (z -1.3, facing +z); u along x, 2 m a repeat (24 m is twelve: the copies join)
    ys = lines(0, H, [0.1, 1.2, 1.26], step=ST)
    walls.grid((0, 0, HW), (1, 0, 0), (0, 1, 0), lines(-WT, INNER, step=ST), ys, (0, 0, -1), lambda p: (-p.x / 2.0, p.y / H))
    walls.grid((0, 0, -HW), (1, 0, 0), (0, 1, 0), lines(-WT, INNER, step=ST), ys, (0, 0, 1), along_x)
    # the start wall: the inner face (x 0, facing +x) and the outer face (x -0.2, facing -x, the far wall of the segment before), the doorway a hole
    zs = lines(-HW, HW, [-DOOR_W / 2, DOOR_W / 2], step=ST); ys2 = lines(0, H, [0.1, 1.2, 1.26, DOOR_H], step=ST)
    walls.grid((0, 0, 0), (0, 0, 1), (0, 1, 0), zs, ys2, (1, 0, 0), lambda p: (-p.z / 2.0, p.y / H), hole)
    walls.grid((-WT, 0, 0), (0, 0, 1), (0, 1, 0), zs, ys2, (-1, 0, 0), lambda p: (p.z / 2.0, p.y / H), hole)
    # the doorway's reveal (under the frame, seen at a slant) and its lintel
    for zz, nz in ((-DOOR_W / 2, 1), (DOOR_W / 2, -1)):
        walls.grid((0, 0, zz), (1, 0, 0), (0, 1, 0), [-WT, 0], lines(0, DOOR_H, [0.1, 1.2, 1.26], step=ST), (0, 0, nz), along_x)
    walls.grid((0, DOOR_H, 0), (1, 0, 0), (0, 0, 1), [-WT, 0], lines(-DOOR_W / 2, DOOR_W / 2, step=ST), (0, -1, 0), lambda p: (p.x / 2.0, DOOR_H / H))

    # what closes the vertices' sky: the shell, its pieces, the props where the game puts them (props face +z; on the north wall they turn round)
    V, F = [], []
    def add(vs, fs):
        b = len(V); V.extend(vs); F.extend(tuple(i + b for i in f) for f in fs)
    for m in (floor, walls, ceil):
        add(m.v, m.f)
    pobjs, pkit, pinfo = kit_objects('pecas-corredor', specs['pecas-corredor'], out=out, keep=keep)
    add(pkit.v, pkit.f)
    add(*_placed(kits, specs, 'relogio-ponto', PUNCH_X, HW, math.pi))
    add(*_placed(kits, specs, 'rack-cartoes', RACK_X, HW, math.pi))
    for a, s in PAINTED:
        add(*_placed(kits, specs, 'porta-pintada', a, s * HW, math.pi if s > 0 else 0.0))
    add(*_placed(kits, specs, 'relogio-parede', -WT, 0, -math.pi / 2))
    tree = BVHTree.FromPolygons(V, F, all_triangles=False, epsilon=0.0)

    objs, tris, rm = [], 0, []
    for name, m, tex, kind in (('piso', floor, _tex_floor, 'floor'), ('parede', walls, _tex_wall, 'wall'), ('forro', ceil, _tex_ceiling, 'ceil')):
        P = np.array(m.v); N = np.array(m.n)
        ao = vertex_ao(m, tree, far=1.2, lo=0.5 if kind == 'floor' else 0.6)
        x, y, z = P[:, 0], P[:, 1], P[:, 2]
        if kind == 'floor':
            path = 1 - smooth(0.25, 0.75, np.abs(z))                                         # the worn line down the middle
            k = ao * (1 - 0.12 * path * (0.6 + 0.4 * vnoise2(x * 1.5, z * 1.5, 101))) * (0.92 + 0.1 * vnoise2(x * 0.6, z * 0.6, 102))
            k *= 1 - 0.15 * smooth(0.8, 0.88, vnoise2(x * 0.8 + 5, z * 0.8, 103))         # a few dark stains
            col = np.stack([k, k, k], 1) * np.array((1.0, 0.985, 0.95))
        elif kind == 'wall':
            alg = np.where(np.abs(N[:, 0]) > 0.5, z, x)
            k = ao * (1 - 0.2 * (1 - smooth(0.0, 0.4, y)) * (0.6 + 0.4 * vnoise2(alg * 2.0, y, 111)))
            k *= 0.93 + 0.1 * vnoise2(alg * 0.7, y * 0.7, 112)
            col = np.stack([k, k, k], 1)
        else:
            near = np.zeros(len(x))
            for a in LAMPS:
                near = np.maximum(near, 1 - smooth(0.7, 1.6, np.abs(x - a)))
            k = ao * (0.9 + 0.1 * near) * (0.94 + 0.08 * vnoise2(x * 0.5, z * 0.5, 121))
            col = np.stack([k, k, k], 1)
        img = tex(512, pfbm, pnoise, _h, lerp)
        path_ = os.path.join(out, f'corredor-{name}.png')
        write_png(img[::-1].astype(np.float32), path_)
        mat = material('corredor-' + name, path_)
        uvs = [np.array([m.uv[i] for i in f]) for f in m.f]
        objs.append(mesh_object(name, m.v, m.f, uvs, m.n, mat, colors=col))
        tris += sum(len(f) - 2 for f in m.f)
        rm.append(path_)
    # the pieces go in the same file: they need vertex colours for the exporter, so give them white ones
    for ob in pobjs:
        me = ob.data
        ca = me.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
        ca.data.foreach_set('color', np.ones(len(me.vertices) * 4, np.float32))
        me.color_attributes.active_color = ca
    objs += pobjs; tris += pkit.tris()
    export(os.path.join(out, 'corredor.glb'), objs, colors=True)
    if not keep:
        for p in rm:
            os.remove(p)
        drop_texture(pinfo)
    print(f'BAKED corredor: {tris} tris (floor {len(floor.f)}, walls {len(walls.f)}, ceiling {len(ceil.f)} quads, pieces {pkit.tris()}), {time.time() - t0:.0f} s', flush=True)
    return {'tris': tris, 'tex': 512}


WORLD = {'corredor': _corredor}
