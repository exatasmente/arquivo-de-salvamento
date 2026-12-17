"""The apron's and the pumps' models (stage 4, part 2), one builder each, in the game's frame of the prop (metres; x right, y up,
z the prop's front; the origin is the prop's own, as src/models/props.js places it). Size, place and front of every part the game
leans on are the ones of the procedural prop it replaces:
  - the pump: the body's faces where the Sun stickers sit (z +-0.23, x +-0.425), the head's face (z +-0.26) where the display
    plane (z 0.267), the keys (z 0.268) and the running lamp hang, the holsters where the nozzles rest, the valve's axis;
  - the nozzle: the frame of the nozzle mesh the game moves (on its hook, in the hand, in the tank), one node per fuel;
  - the sign: the price board's faces (z +-0.15, the price planes at +-0.155) and nothing in front of the two Sun faces;
  - the breaker board: the mounting panel (z 0.108) where the labels, the levers and the lamps are, and the door's hinge.
What the game moves is a NODE of its own, in the frame of the group the game moves (the valve wheel, the board's door).

SPECS: name -> { build, tex, env, nodes, details, ... } (tools/models/bake.py). WORLD: the canopy, the apron's ground and the
facade (tools/patio/ground.py). Every name is a .glb in assets/patio/ (src/models/patio/ reads them)."""
import math
from mathutils import Vector
from paint import line, rect, rrect, disc
from atlas import smooth, vnoise, fbm, mix
import numpy as np

K = None


def begin(kit):
    global K
    K = kit


def rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


# ---- materials (display colours, matched to the brightness of the textures they replace) --------------------------
def M(name):
    return {
        'ochre': K.mat((0.70, 0.54, 0.28), 'paint'),          # the pump's body, the columns (the game's 'column' ochre)
        'ochre2': K.mat((0.62, 0.47, 0.24), 'paint'),
        'brown': K.mat((0.50, 0.34, 0.19), 'plastic'),        # the pump's head (#9a6c3c plastic)
        'band': K.mat((0.74, 0.58, 0.28), 'enamel'),          # the canopy's band colour
        'dark': K.mat((0.13, 0.12, 0.12), 'plastic'),
        'black': K.mat((0.06, 0.06, 0.065), 'plastic'),
        'rubber': K.mat((0.10, 0.10, 0.11), 'rubber'),
        'steel': K.mat((0.55, 0.56, 0.56), 'steel'),
        'galv': K.mat((0.48, 0.49, 0.47), 'steel'),
        'alu': K.mat((0.62, 0.62, 0.6), 'alu'),
        'chrome': K.mat((0.66, 0.66, 0.64), 'chrome'),
        'concrete': K.mat((0.46, 0.43, 0.39), 'concrete'),
        'conc2': K.mat((0.36, 0.33, 0.30), 'concrete'),
        'red': K.mat((0.66, 0.2, 0.14), 'plastic'),
        'cream': K.mat((0.82, 0.78, 0.66), 'plastic'),
        'green': K.mat((0.29, 0.37, 0.26), 'enamel'),         # the bins (the game's 'green')
        'grey': K.mat((0.46, 0.48, 0.46), 'enamel'),          # the breaker cabinet (doorMetal)
        'greyd': K.mat((0.16, 0.17, 0.16), 'plastic'),
        'wood': K.mat((0.50, 0.36, 0.22), 'wood'),
        'dial': K.mat((0.82, 0.8, 0.72), 'plastic'),
        'hoseg': K.mat((0.22, 0.36, 0.2), 'rubber'),          # the water hose, green rubber
        'glassd': K.mat((0.05, 0.06, 0.06), 'glass'),
        'reflector': K.mat((0.78, 0.76, 0.7), 'enamel'),
        'yellow': K.mat((0.80, 0.64, 0.18), 'paint'),
    }[name]


FUEL = {'comum': (0.66, 0.2, 0.17), 'aditivada': (0.24, 0.39, 0.66), 'etanol': (0.3, 0.52, 0.28), 'diesel': (0.2, 0.2, 0.22)}
FUEL_KEYS = ['comum', 'aditivada', 'etanol', 'diesel']


def torus(c, axis, R, r, mat, segs=24, sides=8, ref=None):
    """A ring of radius R round `axis` through c, tube radius r (a loft of rings, the first repeated to close it)."""
    c, axis = Vector(c), Vector(axis).normalized()
    ref = Vector(ref) if ref is not None else (Vector((1, 0, 0)) if abs(axis.x) < 0.9 else Vector((0, 0, 1)))
    u = (ref - axis * ref.dot(axis)).normalized(); v = axis.cross(u)
    rings = []
    for i in range(segs + 1):
        a = 2 * math.pi * (i % segs) / segs
        d = u * math.cos(a) + v * math.sin(a)
        rings.append([tuple(c + d * (R + r * math.cos(2 * math.pi * k / sides)) + axis * (r * math.sin(2 * math.pi * k / sides))) for k in range(sides)])
    return K.loft(rings, mat, cap0=False, cap1=False, c=tuple(c), axes=[u, v, axis], half=(R + r, R + r, r))


def tube(points, r, mat, sides=8):
    """A bent tube through points (the hoses), round rings perpendicular to the path, closed at both ends."""
    P = [Vector(p) for p in points]
    rings = []
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        ref = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
        u = (ref - t * ref.dot(t)).normalized(); v = t.cross(u)
        rings.append([tuple(p + (u * math.cos(2 * math.pi * k / sides) + v * math.sin(2 * math.pi * k / sides)) * r) for k in range(sides)])
    return K.loft(rings, mat)


# ======================================================================================================== the pump
PUMP_Z = 0.23        # the body's front (the stickers at 0.2315 / 0.2325)
HEAD_Z = 0.26


def bomba():
    ochre, brown, dark, black, rubber, steel, conc = M('ochre'), M('brown'), M('dark'), M('black'), M('rubber'), M('steel'), M('concrete')
    K.box((0.95, 0.12, 0.55), (0, 0.06, 0), conc, bev=0.018)                                     # the plinth
    K.box((0.89, 0.025, 0.49), (0, 0.1325, 0), steel, bev=0.004)                                  # the steel foot of the body
    K.box((0.85, 1.03, 0.46), (0, 0.66, 0), ochre, bev=0.012)                                     # the body: faces at x +-0.425, z +-0.23
    K.box((0.87, 0.03, 0.48), (0, 1.165, 0), M('alu'), bev=0.006)                                 # trim under the head
    K.box((1.24, 0.52, 0.52), (0, 1.44, 0), brown, bev=0.015)                                     # the head: faces at z +-0.26
    K.box((1.3, 0.06, 0.58), (0, 1.73, 0), dark, bev=0.016)                                       # the cap
    K.box((1.18, 0.012, 0.54), (0, 1.766, 0), black, bev=0.004)                                   # its top skin
    for s in (1, -1):
        face(s)
    # the valve wheel (one node: the game puts it on both faces, in the frame of the group it turns)
    K.node = 'registro'
    vc = (0, 0.3, 0.335)
    red, cream = M('red'), M('cream')
    torus(vc, (0, 0, 1), 0.062, 0.012, red, segs=20, sides=7)
    K.box((0.124, 0.016, 0.016), vc, red, bev=0.004)
    K.box((0.016, 0.124, 0.016), vc, red, bev=0.004)
    K.cyl(0.021, 0.032, (0, 0.3, 0.34), M('galv'), axis=(0, 0, 1), sides=12, bev=0.003)
    K.box((0.024, 0.03, 0.03), (0.062, 0.3, 0.347), cream, bev=0.005)                             # the knob that shows the turn
    K.node = ''


def face(s):
    """One face of the pump (s = 1 the front, -1 the back: x and z reversed)."""
    dark, black, rubber, steel = M('dark'), M('black'), M('rubber'), M('steel')
    X = lambda x: s * x
    Z = lambda z: s * z
    # the display's bezel and the keypad's plate on the head (the display plane hangs at 0.267, the keys at 0.268)
    K.box((0.68, 0.24, 0.02), (X(-0.22), 1.45, Z(0.255)), dark, bev=0.005)
    K.box((0.44, 0.42, 0.012), (X(0.36), 1.45, Z(0.262)), dark, bev=0.003)
    K.box((1.2, 0.018, 0.012), (0, 1.205, Z(0.262)), M('chrome'), bev=0.003)                        # a chrome line along the head's foot
    # the holsters: a rubber boot each (back plate, cheeks, a cradle), where the nozzle rests
    for i, k in enumerate(FUEL_KEYS):
        x, y = (0.2 if i % 2 else -0.2), (0.98 if i < 2 else 0.58)
        K.box((0.17, 0.15, 0.024), (X(x), y, Z(0.242)), rubber, bev=0.006)
        for cx in (-0.077, 0.077):
            K.box((0.016, 0.14, 0.1), (X(x + cx), y - 0.005, Z(0.29)), rubber, bev=0.005)
        K.box((0.17, 0.016, 0.1), (X(x), y - 0.083, Z(0.29)), rubber, bev=0.005)
        K.box((0.17, 0.03, 0.012), (X(x), y - 0.065, Z(0.336)), rubber, bev=0.004)               # the cradle's lip
        # the hose from the holster down into the body (the game's hose hangs from 0.5 m under the nozzle)
        L = y - 0.075 - 0.25
        K.cyl(0.0125, L, (X(x + 0.07), y - 0.075 - L / 2, Z(0.3)), rubber, sides=10, bev=0.002)
        K.cyl(0.02, 0.03, (X(x + 0.07), 0.255, Z(0.3)), steel, sides=10, bev=0.003)              # its gland in the body
    # the valve's plate and stem (the wheel is the node `registro`)
    K.box((0.12, 0.12, 0.02), (0, 0.3, Z(0.24)), M('galv'), bev=0.004)
    K.cyl(0.022, 0.08, (0, 0.3, Z(0.29)), steel, axis=(0, 0, 1), sides=12, bev=0.003)
    for bx in (-0.045, 0.045):
        for by in (-0.045, 0.045):
            K.cyl(0.007, 0.006, (X(bx), 0.3 + by, Z(0.252)), steel, axis=(0, 0, 1), sides=6, bev=0)


def details_bomba(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    ochre = c.mat_is(M('ochre'))
    side = (np.abs(N[:, 0]) > 0.9) & ochre
    frontb = (np.abs(N[:, 2]) > 0.9) & ochre
    # panel seams on the body: a service panel on each face and each side, a louver band low on the sides
    seam = frontb * (line(np.abs(x) - 0.39, 0.004) * (np.abs(y - 0.66) < 0.47) + line(np.abs(y - 0.66) - 0.47, 0.004) * (np.abs(x) < 0.39))
    seam += side * (line(np.abs(z) - 0.205, 0.004) * (np.abs(y - 0.66) < 0.47) + line(np.abs(y - 0.66) - 0.47, 0.004) * (np.abs(z) < 0.205))
    c.col = mix(c.col, c.col * 0.45, np.clip(seam, 0, 1) * 0.8)
    louv = side * (y > 0.2) * (y < 0.4) * (np.abs(z) < 0.15) * line(np.sin(y * 260), 0.5)
    c.col = mix(c.col, c.col * 0.35, louv * 0.7)
    # screws at the panels' corners
    for sx in (-0.37, 0.37):
        for sy in (0.23, 1.09):
            c.col = mix(c.col, c.col * 0.4, frontb * disc(x, y, sx, sy, 0.006))
    # the kick band: the shoes and the mop have scuffed the low part of the body, darker and greasy
    kick = (1 - smooth(0.16, 0.36, y)) * smooth(0.4, 0.75, fbm(c.P * np.array((1, 3, 1)), 9.0, 3, 901))
    c.col = mix(c.col, c.col * 0.55, (frontb | side) * kick * 0.7)
    # fuel run down from each holster: dark streaks under it on the face
    for hx, hy in ((-0.2, 0.98), (0.2, 0.98), (-0.2, 0.58), (0.2, 0.58)):
        for s in (1, -1):
            u = x - s * hx
            st = frontb * (np.sign(z) == s) * (y < hy - 0.07) * (1 - smooth(0.0, 0.06, np.abs(u) - 0.02 * vnoise(y * 30, x * 30, z, 902)))
            run = smooth(0.35, 0.65, vnoise(u * 90, y * 3.0, z * 2, 903)) * (1 - smooth(hy - 0.45, hy - 0.08, hy - y + 0.0))
            c.col = mix(c.col, c.col * 0.5, st * run * 0.55)
    # the head: a darker gasket line where the cap meets it, a fine sun-faded top
    head = c.mat_is(M('brown'))
    c.col = mix(c.col, c.col * 0.7, head * line(y - 1.685, 0.006) * 0.6)
    # the bezel: the display's window, dark glass with a lighter frame
    bez = c.mat_is(M('dark')) & (np.abs(N[:, 2]) > 0.9) & (y > 1.33) & (y < 1.57)
    dx = x * np.sign(z) + 0.22
    c.col = mix(c.col, np.array((0.03, 0.03, 0.035)), bez * rect(dx, y, -0.32, 1.352, 0.32, 1.548) * 0.9)
    # the rubber holsters: a fuel's colour tag at the top of each boot, worn
    rub = c.mat_is(M('rubber')) & (N[:, 2] * np.sign(z) > 0.9) & (np.abs(z) > 0.25) & (np.abs(z) < 0.256)
    for i, k in enumerate(FUEL_KEYS):
        hx, hy = (0.2 if i % 2 else -0.2), (0.98 if i < 2 else 0.58)
        tag = rub * rect(x * np.sign(z), y, hx - 0.07, hy + 0.045, hx + 0.07, hy + 0.068)
        c.col = mix(c.col, np.array(FUEL[k]) * 0.9, tag * 0.85)


# ======================================================================================================== the nozzle
def bico_one(key, ox):
    """One nozzle in the frame of the game's nozzle mesh (its body round (0, 0, 0.07), the spout forward and down at y -0.06, the
    hose stub straight down), moved by ox along x so the four do not shade each other in the bake."""
    o = Vector((ox, 0, 0))
    P = lambda p: tuple(o + Vector(p))
    cover = K.mat(FUEL[key], 'plastic')
    alu, steel, rubber, black = M('alu'), M('steel'), M('rubber'), M('black')
    # the fuel's colour on the whole body, as the game's nozzle (it is how the player tells the fuels apart): the hand guard over the grip
    K.box((0.052, 0.15, 0.062), P((0, 0.0, 0.07)), cover, bev=0.013)
    K.box((0.056, 0.022, 0.066), P((0, 0.06, 0.07)), cover, bev=0.008)                            # its thicker top, where the hand rests
    K.box((0.03, 0.04, 0.03), P((0, -0.06, 0.108)), alu, bev=0.006)                               # the cast neck of the spout
    K.box((0.012, 0.012, 0.085), P((0, -0.083, 0.072)), steel, rot=(0.12, 0, 0), bev=0.003)       # the lever
    K.box((0.01, 0.008, 0.1), P((0, -0.104, 0.07)), steel, bev=0.002)                             # the guard under it
    K.box((0.01, 0.03, 0.008), P((0, -0.09, 0.118)), steel, bev=0.002)
    tube([P((0, -0.05, 0.12)), P((0, -0.054, 0.145)), P((0, -0.064, 0.165)), P((0, -0.08, 0.178))], 0.0105, steel, sides=10)   # the spout
    K.cyl(0.0125, 0.012, P((0, -0.081, 0.18)), steel, axis=(0, -0.35, 0.94), sides=10, bev=0.002)
    K.cyl(0.017, 0.032, P((0, -0.07, 0.05)), alu, sides=12, bev=0.004)                            # the swivel
    K.cyl(0.0125, 0.12, P((0, -0.145, 0.05)), rubber, sides=10, bev=0.002)                        # the hose stub


def bico():
    for i, k in enumerate(FUEL_KEYS):
        K.node = 'bico-' + k
        bico_one(k, i * 0.3)
    K.node = ''


# ======================================================================================================== the canopy's lamp
def luminaria_cobertura():
    band, refl, alu = M('band'), M('reflector'), M('alu')
    K.box((1.0, 0.068, 0.6), (0, 0.066, 0), band, bev=0.012)                                      # the housing (top against the canopy at 0.1)
    K.box((0.9, 0.006, 0.5), (0, 0.029, 0), refl, bev=0)                                          # the reflector behind the tube
    for sz in (-1, 1):                                                                            # the diffuser's frame, round the tube (0.86 x 0.46)
        K.box((1.0, 0.03, 0.06), (0, 0.016, sz * 0.27), alu, bev=0.005)
    for sx in (-1, 1):
        K.box((0.06, 0.03, 0.48), (sx * 0.47, 0.016, 0), alu, bev=0.005)
    for sx in (-0.42, 0.42):
        K.box((0.05, 0.02, 0.05), (sx, 0.11 - 0.01 + 0.0, 0), M('galv'), bev=0.004)              # the hangers (in the canopy)


def details_lum(c):
    y, N = c.y, c.N
    c.col = mix(c.col, c.col * 0.55, c.mat_is(M('band')) * (N[:, 1] < -0.5) * 0.6)               # the underside of the housing in its own shade
    bugs = smooth(0.82, 0.9, vnoise(c.x * 70, c.z * 70, 0, 911)) * c.mat_is(M('reflector'))
    c.col = mix(c.col, np.array((0.1, 0.08, 0.05)), bugs * 0.7)                                   # dead insects in the reflector


# ======================================================================================================== the bin
def lixeira():
    green, black, rubber = M('green'), M('black'), M('rubber')
    prof = [(0.0, 0.0005), (0.0, 0.168), (0.012, 0.176), (0.70, 0.216), (0.715, 0.214), (0.715, 0.2), (0.56, 0.19), (0.56, 0.0005)]
    K.lathe((0, 0, 0), (0, 1, 0), prof, 28, green, cap0=False, cap1=False)
    K.lathe((0, 0, 0), (0, 1, 0), [(0.712, 0.205), (0.712, 0.242), (0.722, 0.245), (0.742, 0.244), (0.746, 0.236), (0.746, 0.205)], 28, black)   # the rim
    K.lathe((0, 0, 0), (0, 1, 0), [(0.0, 0.17), (0.035, 0.181)], 28, rubber, cap0=True, cap1=True)                    # a rubber foot ring
    for s in (-1, 1):                                                                             # the handles
        K.box((0.03, 0.03, 0.12), (s * 0.228, 0.6, 0), black, bev=0.006)
        for zz in (-0.05, 0.05):
            K.box((0.03, 0.03, 0.02), (s * 0.214, 0.6, zz), black, bev=0.005)


def details_lix(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    g = c.mat_is(M('green'))
    a = np.arctan2(z, x)
    out = g & (np.sqrt(x * x + z * z) > 0.17 + y * 0.06 - 0.004)
    rib = line(np.sin(a * 12), 0.3) * (y > 0.08) * (y < 0.66)
    c.col = mix(c.col, c.col * 1.18, out * rib * 0.5)                                             # pressed ribs
    c.col = mix(c.col, c.col * 0.5, g * ~out * 0.8)                                               # the inside, dark
    rust = smooth(0.62, 0.78, fbm(c.P, 14.0, 3, 921)) * (1 - smooth(0.05, 0.3, y))
    c.col = mix(c.col, np.array((0.32, 0.17, 0.08)), out * rust * 0.6)


# ======================================================================================================== the air and water post
def calibrador():
    ochre, dark, black, steel, conc, rubber = M('ochre'), M('dark'), M('black'), M('steel'), M('concrete'), M('rubber')
    K.box((0.36, 0.07, 0.3), (0, 0.035, 0), conc, bev=0.012)                                       # the foot
    K.box((0.3, 1.0, 0.25), (0, 0.57, 0), ochre, bev=0.012)                                       # the column (0.3 x 0.25, as the game's)
    K.box((0.33, 0.045, 0.28), (0, 1.0925, 0), dark, bev=0.012)                                   # the hood
    K.box((0.24, 0.3, 0.012), (0, 0.86, 0.131), M('greyd'), bev=0.004)                              # the front panel
    K.cyl(0.056, 0.012, (-0.045, 0.9, 0.141), steel, axis=(0, 0, 1), sides=24, bev=0.003)          # the gauge
    K.cyl(0.049, 0.004, (-0.045, 0.9, 0.148), M('dial'), axis=(0, 0, 1), sides=24, bev=0)
    for yy, mm in ((0.95, M('red')), (0.88, M('cream'))):
        K.cyl(0.016, 0.014, (0.075, yy, 0.142), mm, axis=(0, 0, 1), sides=12, bev=0.003)           # + and - buttons
    K.box((0.18, 0.03, 0.04), (0, 0.18, 0.14), M('galv'), bev=0.005)                              # the drain's lip
    # the air hose: on a hook on the right side, coiled, its chuck hanging
    K.box((0.04, 0.03, 0.05), (0.17, 0.82, 0), steel, bev=0.005)
    torus((0.172, 0.66, 0.0), (1, 0, 0), 0.105, 0.0105, rubber, segs=26, sides=7)
    torus((0.18, 0.645, 0.012), (1, 0, 0), 0.098, 0.0105, rubber, segs=26, sides=7)
    tube([(0.18, 0.55, 0.06), (0.19, 0.45, 0.09), (0.19, 0.36, 0.1)], 0.0105, rubber)
    K.cyl(0.016, 0.06, (0.19, 0.33, 0.1), M('chrome'), sides=10, bev=0.003)
    # the water: a tap on the left side and its green hose, coiled on a hook below it
    K.cyl(0.014, 0.05, (-0.175, 0.7, 0.05), M('chrome'), axis=(1, 0, 0), sides=10, bev=0.003)
    K.box((0.012, 0.05, 0.012), (-0.2, 0.735, 0.05), M('red'), bev=0.003)
    K.box((0.04, 0.03, 0.05), (-0.17, 0.6, -0.02), steel, bev=0.005)
    torus((-0.172, 0.47, -0.02), (1, 0, 0), 0.1, 0.012, M('hoseg'), segs=26, sides=7)
    torus((-0.18, 0.455, -0.008), (1, 0, 0), 0.094, 0.012, M('hoseg'), segs=26, sides=7)
    tube([(-0.185, 0.69, 0.05), (-0.19, 0.62, 0.06), (-0.185, 0.56, 0.04)], 0.012, M('hoseg'))


def details_cal(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    d = c.mat_is(M('dial')) & (N[:, 2] > 0.9)
    u, v = x + 0.045, y - 0.9
    r = np.sqrt(u * u + v * v); a = np.arctan2(u, v)
    k = np.round(a / (math.pi / 12)); da = a - k * (math.pi / 12)
    ticks = line(da * r, 0.0025) * smooth(0.034, 0.037, r) * (1 - smooth(0.043, 0.045, r)) * (np.abs(a) < 2.4)
    c.col = mix(c.col, np.array((0.06, 0.05, 0.05)), d * ticks)
    needle = line(u * np.cos(0.9) - v * np.sin(0.9), 0.0025) * (r < 0.04) * ((u * np.sin(0.9) + v * np.cos(0.9)) > 0)
    c.col = mix(c.col, np.array((0.6, 0.1, 0.08)), d * needle)
    ochre = c.mat_is(M('ochre'))
    c.col = mix(c.col, c.col * 0.45, ochre * (np.abs(N[:, 2]) > 0.9) * (z > 0) * rect(x, y, -0.09, 0.12, 0.09, 0.2) * line(np.sin(x * 160), 0.4) * 0.8)   # the drain's grille
    c.col = mix(c.col, c.col * 0.6, ochre * (1 - smooth(0.07, 0.3, y)) * 0.6)                     # wet, dirty foot


# ======================================================================================================== the tall Sun sign
def placa_sol():
    ochre, band, dark, conc, steel = M('ochre'), M('band'), M('dark'), M('concrete'), M('steel')
    K.box((0.9, 0.5, 0.9), (0, 0.25, 0), conc, bev=0.03)                                          # the plinth
    K.box((0.6, 0.03, 0.6), (0, 0.515, 0), M('galv'), bev=0.006)                                  # the flange
    for bx in (-0.23, 0.23):
        for bz in (-0.23, 0.23):
            K.cyl(0.02, 0.05, (bx, 0.545, bz), steel, sides=6, bev=0.004)
    K.lathe((0, 0, 0), (0, 1, 0), [(0.53, 0.0005), (0.53, 0.215), (5.3, 0.2), (10.58, 0.18), (10.6, 0.17), (10.6, 0.0005)], 18, ochre, cap0=False, cap1=False)   # the pole
    # the price board's cabinet: a dark box with a frame round the price planes (2.2 x 1.65 at z +-0.155)
    K.box((2.36, 1.71, 0.26), (0, 6.0, 0), dark, bev=0.01)
    for sy in (-1, 1):
        K.box((2.4, 0.05, 0.3), (0, 6.0 + sy * 0.85, 0), band, bev=0.01)
    for sx in (-1, 1):
        K.box((0.1, 1.65, 0.3), (sx * 1.15, 6.0, 0), band, bev=0.01)
    K.box((3.6, 0.16, 0.34), (0, 7.0, 0), band, bev=0.02)                                         # the band under the Sun
    for yy in (8.3, 10.1):                                                                        # the Sun's struts (between its two faces)
        K.box((3.0, 0.08, 0.12), (0, yy, 0), M('galv'), bev=0.008)
    K.box((0.12, 2.6, 0.12), (0, 9.2, 0), M('galv'), bev=0.008)


def details_placa(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    ochre = c.mat_is(M('ochre'))
    rust = smooth(0.6, 0.8, fbm(c.P * np.array((1, 0.15, 1)), 8.0, 3, 931))
    c.col = mix(c.col, np.array((0.36, 0.2, 0.1)), ochre * rust * 0.45)
    c.col = mix(c.col, c.col * 0.55, ochre * (1 - smooth(0.55, 1.3, y)) * 0.6)                   # splashed foot


# ======================================================================================================== the breaker board
QX = [-0.18, -0.06, 0.06, 0.18]
QROW = [1.5, 1.16]


def quadro_forca():
    wood, grey, greyd, steel = M('wood'), M('grey'), M('greyd'), M('steel')
    K.box((0.8, 2.0, 0.04), (0, 1.0, -0.06), wood, bev=0.006)                                    # the plywood board on the wall
    K.box((0.6, 0.8, 0.02), (0, 1.3, -0.03), grey, bev=0.004)                                    # the cabinet: back, sides, top, bottom
    for sx in (-1, 1):
        K.box((0.02, 0.8, 0.17), (sx * 0.29, 1.3, 0.045), grey, bev=0.004)
    for sy in (-1, 1):
        K.box((0.56, 0.02, 0.17), (0, 1.3 + sy * 0.39, 0.045), grey, bev=0.004)
    K.box((0.5, 0.7, 0.01), (0, 1.3, 0.103), greyd, bev=0)                                       # the mounting panel (front at 0.108)
    for y0 in QROW:
        K.box((0.5, 0.035, 0.004), (0, y0, 0.11), steel, bev=0)                                  # the rail behind the breakers
        for x in QX:
            K.box((0.075, 0.15, 0.008), (x, y0, 0.112), M('cream'), bev=0.002)                    # each breaker's face (levers: the game's)
    for sx in (-1, 1):                                                                            # the cable gland and conduit under it
        K.cyl(0.018, 0.9, (sx * 0.2, 0.45, -0.02), M('galv'), sides=10, bev=0.002)
    for yy in (0.95, 1.65):                                                                       # hinges
        K.cyl(0.008, 0.07, (-0.302, yy, 0.15), steel, sides=8, bev=0.002)
    # the door, in the frame of its hinge (the group at (-0.3, 1.3, 0.15) the game swings)
    K.node = 'porta-quadro'
    o = (-0.3, 1.3, 0.15)
    P = lambda p: (o[0] + p[0], o[1] + p[1], o[2] + p[2])
    K.box((0.6, 0.8, 0.025), P((0.3, 0, 0)), grey, bev=0.006)
    K.box((0.52, 0.72, 0.006), P((0.3, 0, 0.014)), grey, bev=0.002)                               # the pressed panel
    K.box((0.035, 0.09, 0.012), P((0.52, 0, 0.018)), M('black'), bev=0.004)                       # the latch
    K.cyl(0.012, 0.03, P((0.52, 0, 0.034)), M('black'), axis=(0, 0, 1), sides=10, bev=0.003)
    K.node = ''


def details_quadro(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    door = c.mat_is(M('grey')) & (z > 0.16) & (N[:, 2] > 0.9)
    lv = door * (y > 1.0) * (y < 1.14) * (np.abs(x) < 0.18) * line(np.sin(y * 300), 0.45)
    c.col = mix(c.col, c.col * 0.35, lv * 0.8)                                                    # louvers low on the door
    tri = door * (np.abs(x) * 1.6 + (y - 1.54) < 0.06) * (y > 1.48) * (y < 1.6)
    c.col = mix(c.col, np.array((0.78, 0.62, 0.14)), tri * 0.9)                                   # the yellow warning triangle (no text)
    bolt = line(x + (y - 1.54) * 0.35, 0.006) * (y > 1.5) * (y < 1.575)
    c.col = mix(c.col, np.array((0.08, 0.07, 0.05)), tri * bolt * 0.9)                              # a lightning bolt drawn in it
    wood = c.mat_is(M('wood'))
    c.col = mix(c.col, c.col * 0.6, wood * smooth(0.6, 0.85, fbm(c.P, 6.0, 3, 941)) * 0.5)


# ======================================================================================================== the columns of the canopy
def coluna():
    ochre = M('ochre')
    K.box((0.4, 3.97, 0.4), (0, 1.985, 0), ochre, bev=0.014)                                      # 0.4 x 0.4, as the collider
    K.box((0.44, 0.03, 0.44), (0, 3.985, 0), M('galv'), bev=0.006)                                # the cap plate under the canopy


def details_col(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    ochre = c.mat_is(M('ochre'))
    # the safety wrap at the foot: black and yellow diagonal stripes to 0.9 m, scuffed by bumpers
    u = np.where(np.abs(N[:, 0]) > 0.5, z * np.sign(N[:, 0]), -x * np.sign(N[:, 2]))
    band = ochre * (y < 0.9)
    st = (np.mod((u + y) / 0.2, 1.0) < 0.5)
    c.col = mix(c.col, np.where(st[:, None], np.array((0.06, 0.055, 0.05)), np.array((0.78, 0.62, 0.16))), band * 0.92)
    scuff = smooth(0.55, 0.8, fbm(c.P * np.array((1, 4, 1)), 7.0, 3, 951)) * (y > 0.3) * (y < 0.7)
    c.col = mix(c.col, np.array((0.4, 0.4, 0.38)), band * scuff * 0.5)
    # the panel joint at mid height, rain streaks from the top
    c.col = mix(c.col, c.col * 0.5, ochre * line(y - 2.4, 0.006) * 0.7)
    rs = smooth(0.62, 0.85, vnoise(u * 40, y * 1.5, 0, 952)) * smooth(1.2, 3.6, y)
    c.col = mix(c.col, c.col * 0.7, ochre * (y >= 0.9) * rs * 0.5)


# ======================================================================================================== the list
FLOOR = ([(-3, 0, -3), (3, 0, -3), (3, 0, 3), (-3, 0, 3)], [(3, 2, 1, 0)])


def wall_behind(z):
    return ([(-4, -1, z), (4, -1, z), (4, 4, z), (-4, 4, z)], [(0, 1, 2, 3)])


def ceiling(y):
    return ([(-3, y, -3), (-3, y, 3), (3, y, 3), (3, y, -3)], [(3, 2, 1, 0)])


SPECS = {
    'bomba': dict(build=bomba, tex=1024, env=[FLOOR], details=details_bomba, nodes={'registro': (0, 0.3, 0.335)}, far=0.7, foot=0.3),
    'bico': dict(build=bico, tex=512, env=[], details=None, floor=False, reach=0.02, far=0.15, grime=0.6,
                 nodes={'bico-' + k: (i * 0.3, 0, 0) for i, k in enumerate(FUEL_KEYS)}),
    'luminaria-cobertura': dict(build=luminaria_cobertura, tex=512, env=[ceiling(0.1)], details=details_lum, floor=False, reach=0.03, far=0.3, dust=1.5),
    'lixeira': dict(build=lixeira, tex=512, env=[FLOOR], details=details_lix, far=0.5),
    'calibrador': dict(build=calibrador, tex=1024, env=[FLOOR], details=details_cal, far=0.5, reach=0.04),
    'placa-sol': dict(build=placa_sol, tex=1024, env=[FLOOR], details=details_placa, far=1.2, foot=0.6),
    'quadro-forca': dict(build=quadro_forca, tex=1024, env=[FLOOR, wall_behind(-0.08)], details=details_quadro, nodes={'porta-quadro': (-0.3, 1.3, 0.15)}, far=0.4, reach=0.04),
    'coluna': dict(build=coluna, tex=512, env=[FLOOR, ceiling(4.0)], details=details_col, far=0.8, inside=True),
}


def _ground(which):
    def run(out, game, kits, specs, **io):
        import ground
        return ground.bake(which, out, game, kits, specs, **io)
    return run


WORLD = {w: _ground(w) for w in ('cobertura', 'chao', 'fachada')}      # (tools/patio/ground.py)
