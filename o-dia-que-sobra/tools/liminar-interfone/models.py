"""The intercom of the pump island (the liminal expansion, part 3), one builder, in the game's frame of the prop (metres; x right, y up from
the island's top, z the face toward the shop; the origin is the foot's centre, as src/models/liminar/interfone.js places it). The measures
are the ones of the procedural drawing of the 1998 mode in that file: the foot 0.24 x 0.05, the post 0.07 wide to 1.2 m, the box 0.22 x 0.32 x
0.11 centred at 1.3 m (its face at z 0.055), the hood over it, the speaker grille high on the face (centre at 1.351 m), the round button low
(1.205 m), the socket of the little lamp at (0.072, 1.41). The lamp that blinks stays the game's own mesh (it lights up).

    <blender> --background --factory-startup --python tools/models/bake.py -- --area liminar-interfone

SPECS: name -> { build, tex, env, details, ... } (tools/models/bake.py). No WORLD: the area has only this model."""
import math
import numpy as np
from paint import line, rect, disc
from atlas import smooth, vnoise, fbm, mix

K = None


def begin(kit):
    global K
    K = kit


def M(name):
    return {
        'concrete': K.mat((0.46, 0.43, 0.39), 'concrete'),
        'galv': K.mat((0.50, 0.51, 0.49), 'steel'),
        'box': K.mat((0.42, 0.45, 0.42), 'enamel'),          # the cabinet: a faded grey-green enamel
        'plate': K.mat((0.16, 0.16, 0.16), 'plastic'),        # the face plate, dark plastic
        'rim': K.mat((0.09, 0.09, 0.095), 'plastic'),         # the grille's rim
        'cream': K.mat((0.80, 0.75, 0.62), 'plastic'),
        'red': K.mat((0.62, 0.17, 0.12), 'plastic'),
        'black': K.mat((0.06, 0.06, 0.065), 'rubber'),
        'steel': K.mat((0.58, 0.58, 0.57), 'steel'),
    }[name]


BOX_Y, BOX_W, BOX_H, BOX_D = 1.3, 0.22, 0.32, 0.11
FACE_Z = BOX_D / 2
GRILLE_Y, BUTTON_Y = 1.351, 1.205
LED = (0.072, 1.41)


def interfone():
    conc, galv, box, plate, rim = M('concrete'), M('galv'), M('box'), M('plate'), M('rim')
    K.box((0.24, 0.05, 0.24), (0, 0.025, 0), conc, bev=0.01)                                          # the foot
    for sx in (-1, 1):
        for sz in (-1, 1):
            K.cyl(0.011, 0.012, (sx * 0.085, 0.056, sz * 0.085), M('steel'), sides=6, bev=0)          # its four bolts
    K.box((0.07, 1.15, 0.07), (0, 0.05 + 0.575, 0), galv, bev=0.008)                                  # the post
    K.box((0.1, 0.04, 0.1), (0, 1.155, 0), galv, bev=0.006)                                           # the collar under the box
    K.box((BOX_W, BOX_H, BOX_D), (0, BOX_Y, 0), box, bev=0.01)                                        # the box
    K.box((BOX_W + 0.04, 0.022, BOX_D + 0.05), (0, BOX_Y + BOX_H / 2 + 0.011, 0.02), box, rot=(math.radians(-6), 0, 0), bev=0.005)   # the hood, tipped to shed rain
    K.box((0.18, 0.27, 0.006), (0, BOX_Y - 0.005, FACE_Z + 0.003), plate, bev=0.002)                  # the face plate
    K.cyl(0.062, 0.006, (0, GRILLE_Y, FACE_Z + 0.008), rim, axis=(0, 0, 1), sides=20, bev=0.002)       # the grille (its holes are painted)
    K.cyl(0.026, 0.01, (0, BUTTON_Y, FACE_Z + 0.01), M('cream'), axis=(0, 0, 1), sides=12, bev=0.002)  # the button's ring
    K.cyl(0.017, 0.016, (0, BUTTON_Y, FACE_Z + 0.014), M('red'), axis=(0, 0, 1), sides=12, bev=0.003)  # its cap
    K.box((0.026, 0.026, 0.014), (LED[0], LED[1], FACE_Z + 0.004), M('black'), bev=0)                 # the socket of the lamp
    for sx in (-0.08, 0.08):
        for sy in (BOX_Y - 0.13, BOX_Y + 0.12):
            K.box((0.008, 0.008, 0.004), (sx, sy, FACE_Z + 0.007), M('steel'), bev=0)                 # the plate's screws


def details(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    front = N[:, 2] > 0.9
    rimm = c.mat_is(M('rim')) & front
    r = np.sqrt(x * x + (y - GRILLE_Y) ** 2)
    holes = (np.mod(x / 0.008 + 0.5, 1.0) - 0.5) ** 2 + (np.mod((y - GRILLE_Y) / 0.008 + 0.5, 1.0) - 0.5) ** 2 < 0.09
    c.col = mix(c.col, np.array((0.01, 0.01, 0.012)), rimm * holes * (r < 0.052) * 0.95)             # the grille's holes
    c.col = mix(c.col, c.col * 1.6, rimm * line(r - 0.058, 0.003) * 0.5)                             # the rim's worn edge
    pl = c.mat_is(M('plate')) & front
    # the bell pictogram over the button (no writing): a small cream bell
    u, v = x, y - 1.25
    bell = (np.abs(u) < 0.006 + 0.006 * np.clip((v + 0.008) / 0.016, 0, 1)) * (v > -0.008) * (v < 0.008) + disc(u, v, 0, -0.012, 0.0025)
    c.col = mix(c.col, np.array((0.78, 0.72, 0.55)), pl * np.clip(bell, 0, 1) * 0.9)
    # thumb grime round the button, rust running from the box's bottom edge, the post's foot dirtier
    c.col = mix(c.col, c.col * 0.6, pl * (1 - smooth(0.02, 0.06, np.sqrt(x * x + (y - BUTTON_Y) ** 2))) * 0.4)
    bx = c.mat_is(M('box'))
    rust = smooth(0.6, 0.8, vnoise(x * 60, y * 4, z * 60, 931)) * (y < BOX_Y - 0.05) * (y > BOX_Y - 0.17)
    c.col = mix(c.col, np.array((0.36, 0.2, 0.1)), bx * rust * 0.45)
    gv = c.mat_is(M('galv'))
    c.col = mix(c.col, c.col * 0.62, gv * (1 - smooth(0.06, 0.4, y)) * 0.6)
    tape = gv * (y > 0.7) * (y < 0.78) * smooth(0.3, 0.6, fbm(c.P, 20.0, 2, 932))                     # an old sticker's glue ring on the post
    c.col = mix(c.col, np.array((0.62, 0.58, 0.48)), tape * 0.35)


FLOOR = ([(-2, 0, -2), (2, 0, -2), (2, 0, 2), (-2, 0, 2)], [(3, 2, 1, 0)])

SPECS = {
    'interfone': dict(build=interfone, tex=512, env=[FLOOR], details=details, far=0.5, reach=0.03, foot=0.25),
}
