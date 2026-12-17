"""The promotion's station (the liminal space A): the few new pieces that dress the same station as it was in 1998, one builder
each, in the frame of the piece (metres; x right, y up, z the piece's front; the origin is where src/scenes/liminar/era1998.js
puts the piece). These are the bodies only: the printed faces (the poster's picture, the calendar's sheet, the prices, the words
of the cardboard notice) stay the game's own canvases, painted at run time in both pictures, as the store's and the apron's
labels do. Everything is NEW in 1998: little grime, no rust, a clean edge.

  cartaz-98       the frame of the promotion's poster (1.9 x 0.95; the picture plane at z 0.024)
  calendario-98   the 1998 calendar behind the counter: a board with a ring binding (the sheet plane at z 0.016)
  cavalete-98     the A-frame price board on the apron (two boards hinged at the top; the price planes on both slopes)
  aviso-98        the cardboard tent card on the register, "only the coin" (the words plane on both slopes)
  moeda           the old coin, in the register's tray once it has paid the drawer

SPECS: name -> { build, tex, env, details, ... } (tools/models/bake.py). Every name is a .glb in assets/liminar-posto/."""
import math
from atlas import smooth, fbm, mix
import numpy as np

K = None


def begin(kit):
    global K
    K = kit


def M(name):
    return {
        'frame': K.mat((0.62, 0.40, 0.18), 'paint'),          # a fresh lacquered frame, warmer than the store's worn one
        'board': K.mat((0.78, 0.74, 0.64), 'paint'),
        'ring': K.mat((0.70, 0.70, 0.68), 'chrome'),
        'card': K.mat((0.72, 0.58, 0.38), 'plain'),           # new cardboard
        'cardd': K.mat((0.56, 0.44, 0.28), 'plain'),
        'wood': K.mat((0.66, 0.48, 0.28), 'wood'),
        'metal': K.mat((0.60, 0.60, 0.58), 'steel'),
        'red': K.mat((0.70, 0.18, 0.12), 'enamel'),
        'copper': K.mat((0.62, 0.38, 0.20), 'steel'),
    }[name]


# ======================================================================================================== the poster's frame
def cartaz_98(w=1.9, h=0.95):
    fr, board = M('frame'), M('board')
    K.box((w + 0.02, h + 0.02, 0.012), (0, 0, 0.006), board, bev=0)                                # backing (the picture plane sits at z 0.024)
    for sy in (-1, 1):
        K.box((w + 0.12, 0.05, 0.045), (0, sy * (h / 2 + 0.02), 0.0225), fr, bev=0.008)
    for sx in (-1, 1):
        K.box((0.05, h - 0.01, 0.045), (sx * (w / 2 + 0.035), 0, 0.0225), fr, bev=0.008)


def details_cartaz(c):
    fr = c.mat_is(M('frame'))
    c.col = mix(c.col, c.col * 1.25, fr * smooth(0.6, 0.9, fbm(c.P, 12.0, 2, 501)) * 0.2)            # the lacquer's sheen, painted


# ======================================================================================================== the calendar
def calendario_98(w=0.44, h=0.56):
    board, ring = M('board'), M('ring')
    K.box((w, h, 0.012), (0, 0, 0.006), board, bev=0.002)                                          # the stiff back (the sheet at z 0.016)
    for k in range(9):                                                                             # the ring binding along the top
        x = -w / 2 + 0.05 + k * (w - 0.1) / 8
        K.lathe((x, h / 2 - 0.012, 0.012), (1, 0, 0), [(-0.004, 0.011), (0.004, 0.011)], 8, ring, cap0=False, cap1=False)
    K.cyl(0.004, 0.03, (0, h / 2 + 0.03, 0.006), M('metal'), axis=(0, 0, 1), sides=6, bev=0)       # the nail


# ======================================================================================================== the A-frame price board
CAV_H, CAV_W, CAV_A = 0.92, 0.62, 0.22      # height, width, the half-angle of the A (radians)


def cavalete_98():
    wood, red, metal = M('wood'), M('red'), M('metal')
    for s in (-1, 1):                                                                              # the two boards, leaning on each other
        rot = (-s * CAV_A, 0, 0)                                                                   # (the tops meet at the hinge)
        cz = s * math.sin(CAV_A) * CAV_H / 2
        K.box((CAV_W, CAV_H, 0.018), (0, CAV_H / 2 * math.cos(CAV_A), cz), wood, rot=rot, bev=0.004)
        K.box((CAV_W + 0.02, 0.05, 0.024), (0, (CAV_H - 0.03) * math.cos(CAV_A), s * math.sin(CAV_A) * 0.03), red, rot=rot, bev=0.004)
    K.cyl(0.008, CAV_W + 0.04, (0, CAV_H * math.cos(CAV_A), 0), metal, axis=(1, 0, 0), sides=6, bev=0)   # the hinge


def details_cav(c):
    w = c.mat_is(M('wood'))
    c.col = mix(c.col, c.col * 0.8, w * smooth(0.0, 0.12, 0.12 - c.y) * 0.4)                       # a little road dust at the foot, no more


# ======================================================================================================== the cardboard notice
AV_H, AV_W, AV_A = 0.16, 0.22, 0.35


def aviso_98():
    card, cardd = M('card'), M('cardd')
    for s in (-1, 1):
        rot = (-s * AV_A, 0, 0)
        K.box((AV_W, AV_H, 0.004), (0, AV_H / 2 * math.cos(AV_A), s * math.sin(AV_A) * AV_H / 2), card, rot=rot, bev=0)
    K.box((AV_W, 0.006, 0.006), (0, AV_H * math.cos(AV_A), 0), cardd, bev=0)                        # the fold


# ======================================================================================================== the old coin
def moeda():
    cu = M('copper')
    K.lathe((0, 0, 0), (0, 1, 0), [(0.0, 0.0001), (0.0, 0.0115), (0.0006, 0.0125), (0.0024, 0.0125), (0.003, 0.0115), (0.003, 0.0001)], 20, cu, cap0=False, cap1=False)


def details_moeda(c):
    cu = c.mat_is(M('copper'))
    r = np.sqrt(c.x * c.x + c.z * c.z)
    face = cu * (np.abs(c.N[:, 1]) > 0.9)
    c.col = mix(c.col, c.col * 0.6, face * (np.abs(r - 0.0095) < 0.0007))                           # the rim's ring
    c.col = mix(c.col, c.col * 0.55, face * smooth(0.5, 0.75, fbm(c.P, 900.0, 2, 777)) * 0.5)       # the worn relief of a face nobody reads
    c.col = mix(c.col, np.array((0.25, 0.32, 0.22)), cu * smooth(0.65, 0.85, fbm(c.P, 400.0, 2, 778)) * 0.35)   # verdigris


FLAT = ([(-2, 0, -2), (2, 0, -2), (2, 0, 2), (-2, 0, 2)], [(3, 2, 1, 0)])


def wall_behind(z):
    return ([(-3, -3, z), (3, -3, z), (3, 3, z), (-3, 3, z)], [(0, 1, 2, 3)])


SPECS = {
    'cartaz-98': dict(build=cartaz_98, tex=256, env=[wall_behind(0.0)], details=details_cartaz, floor=False, reach=0.03, far=0.3, grime=0.15, dust=0.2),
    'calendario-98': dict(build=calendario_98, tex=256, env=[wall_behind(0.0)], floor=False, reach=0.02, far=0.2, grime=0.1, dust=0.2),
    'cavalete-98': dict(build=cavalete_98, tex=256, env=[FLAT], details=details_cav, reach=0.04, far=0.4, grime=0.2, dust=0.3),
    'aviso-98': dict(build=aviso_98, tex=128, env=[FLAT], floor=False, reach=0.02, far=0.1, grime=0.1, dust=0.1),
    'moeda': dict(build=moeda, tex=128, env=[FLAT], details=details_moeda, floor=False, reach=0.004, far=0.02, grime=0.6, dust=0.0),
}
