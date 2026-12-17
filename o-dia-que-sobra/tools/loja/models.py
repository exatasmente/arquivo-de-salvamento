"""The store's models, one builder each, in the game's frame of the prop (metres; x right, y up, z the prop's front;
the origin is the prop's own, as src/models/props.js places it). Size, place and front of every part that the game
leans on are the ones of the procedural prop it replaces: the top of the counter at y = 1.0, the shelf boards where
the products stand, the screen planes, the decals' faces, the fridge glass, the door's pivot. What the game moves
(the register's drawer, the shop door's leaf) is a NODE of its own, in the frame of the group the game moves.

SPECS: name -> { build, tex (atlas size), env (planes that close the sky for the occlusion), nodes ({ node: origin in
the prop's frame }), details, grime, ... }. Every name is a .glb in assets/loja/ (src/models/loja/ reads them)."""
import math
from mathutils import Vector, Euler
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


def at(center, rot, local):
    """A point given in the frame of a turned piece (centre, Euler rot), back in the prop's frame."""
    m = Euler(rot, 'XYZ').to_matrix()
    return tuple(Vector(center) + m @ Vector(local))


# ---- materials (display colours, matched to the brightness of the textures they replace) --------------------------
def M(name):
    return {
        'body': K.mat((0.60, 0.48, 0.34), 'paint'),
        'trim': K.mat((0.44, 0.33, 0.22), 'paint'),
        'top': K.mat((0.62, 0.45, 0.27), 'laminate'),
        'kick': K.mat((0.15, 0.13, 0.11), 'rubber'),
        'handle': K.mat((0.62, 0.62, 0.6), 'chrome'),
        'beige': K.mat((0.76, 0.72, 0.62), 'plastic'),
        'beige2': K.mat((0.64, 0.6, 0.5), 'plastic'),
        'grey': K.mat((0.5, 0.5, 0.48), 'plastic'),
        'keys': K.mat((0.27, 0.28, 0.29), 'plastic'),
        'keys2': K.mat((0.7, 0.68, 0.6), 'plastic'),
        'dark': K.mat((0.13, 0.13, 0.14), 'plastic'),
        'black': K.mat((0.07, 0.07, 0.075), 'plastic'),
        'shelf': K.mat((0.55, 0.57, 0.53), 'enamel'),
        'shelfd': K.mat((0.34, 0.35, 0.33), 'enamel'),
        'cap': K.mat((0.45, 0.31, 0.18), 'laminate'),
        'channel': K.mat((0.66, 0.66, 0.62), 'plastic'),
        'fridge': K.mat((0.80, 0.79, 0.71), 'enamel'),
        'liner': K.mat((0.70, 0.71, 0.68), 'plastic'),
        'wire': K.mat((0.52, 0.55, 0.56), 'steel'),
        'steel': K.mat((0.58, 0.59, 0.6), 'steel'),
        'alu': K.mat((0.42, 0.34, 0.25), 'alu'),
        'alu2': K.mat((0.58, 0.58, 0.56), 'alu'),
        'glass': K.mat((0.18, 0.13, 0.09), 'glass'),
        'red': K.mat((0.62, 0.16, 0.12), 'plastic'),
        'frame': K.mat((0.36, 0.24, 0.14), 'paint'),
        'board': K.mat((0.62, 0.58, 0.5), 'paint'),
        'clockface': K.mat((0.72, 0.66, 0.52), 'plastic'),
        'lamp': K.mat((0.68, 0.65, 0.55), 'enamel'),
    }[name]


# ======================================================================================================== the counter
def balcao(L=5.7):
    body, trim, top, kick, handle = M('body'), M('trim'), M('top'), M('kick'), M('handle')
    K.box((L - 0.02, 0.86, 0.6), (0, 0.52, 0), body, bev=0.008)                                  # the carcass (front face at z 0.30)
    K.box((L - 0.08, 0.09, 0.5), (0, 0.045, -0.005), kick, bev=0.004)                             # plinth, set back on both sides
    K.box((L + 0.04, 0.05, 0.74), (0, 0.975, 0.04), top, bev=0.012)                               # top: its upper face is y 1.0
    K.box((L - 0.04, 0.045, 0.012), (0, 0.905, 0.306), trim, bev=0.003)                           # rail under the overhang
    for k in range(1, 5):                                                                         # stiles between the front panels
        K.box((0.035, 0.80, 0.012), (-L / 2 + k * L / 5, 0.48, 0.306), trim, bev=0.003)
    for sx in (-1, 1):
        K.box((0.03, 0.86, 0.62), (sx * (L / 2 - 0.004), 0.52, 0), trim, bev=0.006)               # end caps
    # the attendant's side: cabinet doors with a small pull each
    n = max(2, int(round((L - 0.1) / 0.57)))
    w = (L - 0.1) / n
    for i in range(n):
        cx = -L / 2 + 0.05 + w * (i + 0.5)
        K.box((w - 0.02, 0.72, 0.018), (cx, 0.5, -0.309), body, bev=0.004)
        K.box((0.11, 0.016, 0.02), (cx + (w / 2 - 0.12) * (1 if i % 2 else -1), 0.8, -0.327), handle, bev=0.003)


def details_balcao(L):
    def d(c):
        x, y, z, N = c.x, c.y, c.z, c.N
        top = (N[:, 1] > 0.9) & (y > 0.99)
        front = (N[:, 2] > 0.9) & (z > 0.29)
        # the top: lighter, rubbed where things are put down and paid (the front half), a few cup rings
        rub = smooth(0.0, 0.25, z - 0.05) * (0.6 + 0.4 * fbm(c.P, 3.0, 2, 201))
        c.col = mix(c.col, c.col * 1.12 + 0.02, top * rub * 0.6)
        rings = np.zeros(len(x))
        rs = np.random.RandomState(int(L * 100))
        for _ in range(6 if L > 4 else 9):
            cx, cz, r = rs.uniform(-L / 2 + 0.3, L / 2 - 0.3), rs.uniform(-0.2, 0.35), rs.uniform(0.032, 0.042)
            dd = np.sqrt((x - cx) ** 2 + (z - cz) ** 2)
            rings = np.maximum(rings, line(dd - r, 0.004) * rs.uniform(0.4, 0.9))
        c.col = mix(c.col, c.col * 0.72, top * rings * 0.5)
        # the front panels: a shadow line where each panel meets the rail and the stiles, kicked dirty at shoe height
        c.col = mix(c.col, c.col * 0.82, front * line(y - 0.07, 0.01) * 0.5)
        kick = (1 - smooth(0.08, 0.34, y)) * smooth(0.45, 0.75, fbm(c.P * np.array((1, 2, 1)), 9.0, 3, 202))
        c.col = mix(c.col, c.col * 0.6, front * kick * 0.55)
    return d


# ======================================================================================================== the register
REG_ROT = (0.18, 0, 0)        # the deck slopes down toward the attendant (the old one leaned the other way)


def caixa_registradora():
    beige, beige2, keys, keys2, dark, red = M('beige'), M('beige2'), M('keys'), M('keys2'), M('dark'), M('red')
    K.box((0.44, 0.115, 0.4), (0, 0.0575, 0), beige, bev=0.01)                                  # base (the drawer's house)
    deck_c = (0, 0.155, -0.04)
    K.box((0.44, 0.07, 0.3), deck_c, beige, rot=REG_ROT, bev=0.01)                                # the keyboard's deck
    # keys: 8 by 4, plus a long total key; on the deck's top face (deck-local y 0.035)
    for row in range(4):
        for col in range(8):
            lx, lz = -0.14 + col * 0.04, -0.035 + row * 0.036
            mat = red if (col == 7 and row == 3) else (keys2 if col >= 6 else keys)
            K.box((0.032, 0.012, 0.028), at(deck_c, REG_ROT, (lx, 0.039, lz + 0.06)), mat, rot=REG_ROT, bev=0.003)
    K.box((0.32, 0.17, 0.1), (0, 0.30, -0.13), beige2, bev=0.012)                                 # the display's housing (front face z -0.08)
    K.box((0.29, 0.13, 0.004), (0, 0.30, -0.081), dark, bev=0)                                    # the bezel round the screen
    K.box((0.18, 0.07, 0.05), (0, 0.425, -0.15), beige2, bev=0.008)                               # the customer's display, turned to them
    K.box((0.16, 0.05, 0.004), (0, 0.425, -0.1755), dark, bev=0)
    K.box((0.04, 0.05, 0.04), (0, 0.39, -0.15), beige2, bev=0.006)
    K.cyl(0.009, 0.01, (-0.17, 0.12, 0.17), dark, axis=(0, 1, 0), sides=10, bev=0.002)             # the key switch
    # the drawer: a node of its own (src/models/props.js moves the group `gaveta`, origin (0, 0.06, 0.2))
    K.node = 'gaveta'
    K.box((0.42, 0.09, 0.03), (0, 0.06, 0.2), beige, bev=0.006)
    K.box((0.4, 0.02, 0.3), (0, 0.06 - 0.035, 0.2 - 0.17), dark, bev=0.003)
    for i in range(4):
        K.box((0.08, 0.025, 0.12), (-0.15 + i * 0.1, 0.06 - 0.025, 0.2 - 0.29), keys, bev=0.003)
    K.cyl(0.008, 0.012, (0.16, 0.06, 0.218), M('handle'), axis=(0, 0, 1), sides=10, bev=0.002)
    K.node = ''


def details_caixa(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    # the drawer's finger groove and the printer's paper slot
    c.col = mix(c.col, c.col * 0.45, (N[:, 2] > 0.9) * (z > 0.21) * rect(x, y, -0.09, 0.075, 0.09, 0.088) * 0.8)
    # a grime of fingers round the keys and a grey patina on the keys' tops
    keyish = c.is_k('plastic') & (y > 0.16) & (y < 0.25) & (z > -0.02)
    c.col = mix(c.col, c.col * 0.82, keyish * smooth(0.4, 0.8, fbm(c.P, 30.0, 2, 301)) * 0.6)
    # vents on the housing's back
    back = (N[:, 2] < -0.9) & (z < -0.17) & (y > 0.24)
    c.col = mix(c.col, c.col * 0.5, back * line(np.sin((x * 120)), 0.35) * rect(x, y, -0.12, 0.25, 0.12, 0.34) * 0.6)


# ======================================================================================================== the camera monitor
def monitor():
    beige, beige2, dark, grey = M('beige'), M('beige2'), M('dark'), M('grey')
    K.cyl(0.15, 0.022, (0, 0.011, -0.02), beige2, axis=(0, 1, 0), sides=28, bev=0.006)             # swivel foot
    K.box((0.16, 0.026, 0.16), (0, 0.033, -0.03), beige2, bev=0.006)
    K.box((0.40, 0.36, 0.032), (0, 0.22, 0.154), beige, bev=0.014)                                  # bezel: front face z 0.17
    # the tube's case, tapering to the back
    def ring(zc, hw, hh, yc, ch):
        pts = ((hw, -hh + ch), (hw, hh - ch), (hw - ch, hh), (-hw + ch, hh), (-hw, hh - ch), (-hw, -hh + ch), (-hw + ch, -hh), (hw - ch, -hh))
        return [(a, yc + b, zc) for a, b in pts]
    K.loft([ring(0.139, 0.19, 0.17, 0.22, 0.02), ring(0.06, 0.18, 0.165, 0.218, 0.03), ring(-0.14, 0.135, 0.125, 0.21, 0.035), ring(-0.255, 0.105, 0.095, 0.205, 0.03)], beige2)
    for i in range(4):                                                                              # buttons, power light
        K.box((0.018, 0.009, 0.007), (-0.155 + i * 0.03, 0.062, 0.1725), grey, bev=0.002)
    K.box((0.008, 0.008, 0.004), (-0.025, 0.062, 0.171), M('red'), bev=0)


def details_monitor(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    top = (N[:, 1] > 0.6) & (z < 0.12)
    c.col = mix(c.col, c.col * 0.45, top * line(np.sin(x * 150), 0.4) * rect(x, z, -0.12, -0.2, 0.12, 0.02) * 0.7)       # vent slots
    front = (N[:, 2] > 0.9) & (z > 0.165)
    c.col = mix(c.col, c.col * 0.55, front * rrect(x, y, 0.0, 0.23, 0.172, 0.13, 0.02, 0.003) * (1 - rrect(x, y, 0.0, 0.23, 0.158, 0.118, 0.015, 0.002)) * 0.6)   # the tube's shadow edge
    c.col = mix(c.col, c.col * 0.7, front * rect(x, y, 0.03, 0.055, 0.09, 0.07) * 0.5)               # a blank maker's plate


# ======================================================================================================== the scanner
def leitor():
    dark, glass = M('dark'), M('glass')
    K.box((0.2, 0.05, 0.14), (0, 0.025, 0), dark, bev=0.01)
    K.box((0.07, 0.03, 0.04), (0, 0.015, -0.085), dark, bev=0.006)


def details_leitor(c):
    x, z, N = c.x, c.z, c.N
    c.col = mix(c.col, np.array((0.03, 0.03, 0.035)), (N[:, 1] > 0.9) * rrect(x, z, 0, 0, 0.08, 0.045, 0.008) * 0.9)


# ======================================================================================================== shelves
def shelf(L, depth, faces, levels, foot_h, top_y, back_z, board_front, front_lbl):
    """A shelf unit: foot, two uprights, a back panel (pegboard), posts, boards and price channels, a top cap. The
    board tops are at level + 0.015 and their front edges where the products and labels expect them."""
    shelfm, shelfd, cap, channel = M('shelf'), M('shelfd'), M('cap'), M('channel')
    half = depth / 2
    up_h = top_y - 0.025 - foot_h
    K.box((L - 0.012, foot_h, depth - 0.012), (0, foot_h / 2, 0), shelfd, bev=0.006)
    for sx in (-1, 1):
        K.box((0.04, up_h, depth), (sx * (L / 2 - 0.02), foot_h + up_h / 2, 0), shelfm, bev=0.008)
    bz = back_z
    K.box((L - 0.08, up_h, 0.02), (0, foot_h + up_h / 2, bz), shelfm, bev=0.004)
    nposts = 2 if L > 2.5 else (1 if L > 1.9 else 0)
    for k in range(nposts):
        px = -L / 2 + (k + 1) * L / (nposts + 1)
        K.box((0.04, up_h, 0.05 if faces == 2 else 0.03), (px, foot_h + up_h / 2, bz if faces == 2 else bz + 0.02), shelfd, bev=0.006)
    for f in range(faces):
        d = 1 if f == 0 else -1
        for y in levels:
            z0 = 0.008 if faces == 2 else bz + 0.008
            z1 = front_lbl - 0.008                     # (the board's edge hides in the price channel)
            zc = d * (z0 + z1) / 2
            K.box((L - 0.08, 0.025, z1 - z0), (0, y + 0.0025, zc), shelfm, bev=0.004)
            K.box((L - 0.08, 0.065, 0.012), (0, y + 0.0025, d * (front_lbl - 0.007)), channel, bev=0.003)
    K.box((L + 0.04, 0.05, depth + 0.04), (0, top_y, 0), cap, bev=0.012)


def gondola(L=3.6):
    shelf(L, 0.52, 2, (0.22, 0.67, 1.12), 0.15, 1.62, 0.0, 0.26, 0.2605)


def prateleira_parede(L=2.4):
    shelf(L, 0.34, 1, (0.22, 0.67, 1.12), 0.15, 1.62, -0.155, 0.16, 0.1705)


def prateleira_balcao(L=1.6):
    shelf(L, 0.30, 1, (0.55, 0.9, 1.25), 0.10, 1.47, -0.135, 0.15, 0.1505)


def details_shelf(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    # the pegboard's holes on the back panels (faces that look along z, between the uprights)
    back = (np.abs(N[:, 2]) > 0.9) & c.mat_is(M('shelf')) & (np.abs(z) < 0.2) & (y > 0.2)
    hx = (x * 40.0) % 1.0 - 0.5; hy = (y * 40.0) % 1.0 - 0.5
    holes = 1 - smooth(0.12, 0.2, np.sqrt(hx * hx + hy * hy))
    c.col = mix(c.col, c.col * 0.35, back * holes * 0.8)
    # boards: worn bright where products slide, darker dust lines at the back
    boards = (N[:, 1] > 0.9) & c.mat_is(M('shelf'))
    c.col = mix(c.col, c.col * 1.1, boards * smooth(0.5, 0.8, fbm(c.P * np.array((0.6, 1, 6)), 8.0, 2, 401)) * 0.5)


# ======================================================================================================== the fridge
def geladeira():
    W, H, Dp = 1.2, 2.0, 0.7
    fr, liner, wire, dark, handle = M('fridge'), M('liner'), M('wire'), M('dark'), M('handle')
    K.box((W - 0.12, 0.12, Dp - 0.04), (0, 0.06, -0.01), dark, bev=0.004)                          # plinth
    K.box((W - 0.14, 0.095, 0.012), (0, 0.06, 0.325), dark, bev=0.002)                              # grille
    for sx in (-1, 1):
        K.box((0.06, H, Dp), (sx * (W / 2 - 0.03), H / 2, 0), fr, bev=0.012)                        # sides
    K.box((W - 0.12, 0.08, Dp - 0.05), (0, H - 0.04, -0.025), fr, bev=0.006)                        # top
    K.box((W - 0.12, 1.8, 0.04), (0, 1.04, -Dp / 2 + 0.02), liner, bev=0.004)                       # back
    K.box((W - 0.12, 0.2, 0.05), (0, H - 0.1, Dp / 2 - 0.025), fr, bev=0.008)                       # header (front z 0.35)
    for y in (0.3, 0.8, 1.3, 1.7):                                                                  # wire shelves: top y + 0.01
        K.box((W - 0.13, 0.016, 0.6), (0, y + 0.002, -0.02), wire, bev=0.003)
        K.box((W - 0.13, 0.03, 0.008), (0, y + 0.02, 0.284), wire, bev=0)
    # the door's frame round the glass (z 0.33): rails, stiles, a long pull
    K.box((W - 0.12, 0.12, 0.03), (0, 0.18, 0.342), fr, bev=0.006)
    K.box((W - 0.12, 0.14, 0.03), (0, 1.73, 0.342), fr, bev=0.006)
    for sx in (-1, 1):
        K.box((0.05, 1.42, 0.03), (sx * 0.515, 0.95, 0.342), fr, bev=0.006)
    K.box((0.024, 0.62, 0.024), (0.45, 0.95, 0.385), handle, bev=0.004)
    for yy in (0.7, 1.2):
        K.box((0.018, 0.024, 0.03), (0.45, yy, 0.363), handle, bev=0.003)


def details_fridge(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    inside = (np.abs(x) < 0.541) & (z < 0.33) & c.mat_is(M('fridge'))
    c.col = mix(c.col, np.array((0.72, 0.73, 0.7)), inside * 0.8)                                    # the white liner inside the sides
    gr = (N[:, 2] > 0.9) & (y < 0.12) & (z > 0.32)
    c.col = mix(c.col, c.col * 0.3, gr * line(np.sin(y * 260), 0.5) * 0.8)                           # the grille's louvers
    hd = (N[:, 2] > 0.9) & (y > 1.8) & (z > 0.345)
    c.col = mix(c.col, np.array((0.86, 0.85, 0.78)), hd * rect(x, y, -0.5, 1.82, 0.5, 1.98) * 0.6)   # the header's light panel
    wires = c.mat_is(M('wire')) & (N[:, 1] > 0.8)
    c.col = mix(c.col, c.col * 0.35, wires * (1 - line(np.sin(x * 90), 0.7)) * 0.7)                   # wire pattern
    foot = (N[:, 2] > 0.9) & (y < 0.4) & (z > 0.33)
    c.col = mix(c.col, c.col * 0.7, foot * smooth(0.5, 0.8, fbm(c.P, 12.0, 3, 501)) * 0.6)           # kicked


# ======================================================================================================== the coffee machine
def cafeteira():
    beige, black, dark, glass, steel, red = M('beige'), M('black'), M('dark'), M('glass'), M('steel'), M('red')
    K.box((0.34, 0.04, 0.3), (0, 0.02, 0), dark, bev=0.008)                                         # base
    K.cyl(0.078, 0.006, (0, 0.043, 0.06), steel, sides=24, bev=0.001)                               # warming plate
    K.box((0.3, 0.42, 0.16), (0, 0.25, -0.07), beige, bev=0.02)                                     # the column with the tank
    K.box((0.3, 0.06, 0.28), (0, 0.45, 0), black, bev=0.012)                                        # head (front face z 0.14)
    K.lathe((0, 0.36, 0.05), (0, 1, 0), [(-0.07, 0.03), (-0.05, 0.05), (0.06, 0.075), (0.06, 0.07)], 20, black)  # filter funnel
    K.cyl(0.012, 0.012, (0, 0.287, 0.05), black, sides=8, bev=0)                                    # drip nozzle
    K.lathe((0, 0.12, 0.06), (0, 1, 0), [(-0.075, 0.0), (-0.0745, 0.055), (-0.06, 0.07), (-0.02, 0.074), (0.03, 0.068), (0.06, 0.05), (0.075, 0.046), (0.078, 0.0)], 22, glass)   # the carafe
    K.cyl(0.052, 0.03, (0, 0.205, 0.06), black, sides=18, bev=0.004)                                 # its lid
    K.box((0.02, 0.1, 0.025), (0, 0.12, 0.155), black, bev=0.005)                                    # its handle
    K.box((0.02, 0.02, 0.035), (0, 0.17, 0.138), black, bev=0.004)
    K.box((0.02, 0.02, 0.035), (0, 0.075, 0.138), black, bev=0.004)
    K.box((0.04, 0.04, 0.04), (0.1, 0.4, 0.15), red, bev=0.006)                                      # switch


def details_cafe(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    g = c.mat_is(M('glass'))
    lvl = smooth(0.128, 0.122, y)                                                                    # coffee in the carafe up to 12 cm
    c.col = mix(c.col, np.array((0.07, 0.035, 0.02)), g * lvl * 0.85)
    c.col = mix(c.col, c.col * 1.8 + 0.08, g * line(np.sin((x + z) * 40), 0.08) * 0.35)              # a highlight streak painted on the glass
    stain = (N[:, 1] > 0.9) & (y < 0.05) & c.mat_is(M('dark'))
    c.col = mix(c.col, np.array((0.1, 0.06, 0.03)), stain * smooth(0.55, 0.75, fbm(c.P, 25.0, 2, 601)) * 0.6)


# ======================================================================================================== the poster's frame
def cartaz(w=1.9, yc=2.0):
    h = w / 2
    fr, board = M('frame'), M('board')
    K.box((w, h, 0.01), (0, yc, 0.011), board, bev=0)                                               # backing (behind the poster at z 0.022)
    for sy in (-1, 1):
        K.box((w + 0.06, 0.045, 0.04), (0, yc + sy * (h / 2 + 0.0075), 0.01), fr, bev=0.006)
    for sx in (-1, 1):
        K.box((0.045, h - 0.03, 0.04), (sx * (w / 2 + 0.0075), yc, 0.01), fr, bev=0.006)


# ======================================================================================================== the ceiling lamp
def luminaria():
    lamp, alu2 = M('lamp'), M('alu2')
    K.box((0.28, 0.05, 1.3), (0, 0.035, 0), lamp, bev=0.008)
    for sx in (-1, 1):
        K.box((0.0325, 0.02, 1.3), (sx * 0.12375, 0.002, 0), alu2, bev=0.003)
    for sz in (-1, 1):
        K.box((0.215, 0.02, 0.0425), (0, 0.002, sz * 0.62875), alu2, bev=0.003)


# ======================================================================================================== the wall clock
def relogio():
    blk, face = M('black'), M('clockface')
    prof = [(0.0, 0.17), (0.0, 0.188), (0.006, 0.193), (0.038, 0.193), (0.048, 0.186), (0.048, 0.176), (0.04, 0.171), (0.0, 0.17)]
    K.lathe((0, 2.4, 0), (0, 0, 1), prof, 40, blk, cap0=False, cap1=False)
    K.cyl(0.172, 0.006, (0, 2.4, 0.031), face, axis=(0, 0, 1), sides=40, bev=0)
    K.cyl(0.171, 0.027, (0, 2.4, 0.0145), blk, axis=(0, 0, 1), sides=24, bev=0)


def details_clock(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    f = c.mat_is(M('clockface')) & (N[:, 2] > 0.9)
    u, v = x, y - 2.4
    r = np.sqrt(u * u + v * v); a = np.arctan2(u, v)
    k = np.round(a / (math.pi / 30)); da = a - k * (math.pi / 30)
    hour = (np.mod(k, 5) == 0)
    tick = line(da * r, np.where(hour, 0.006, 0.0025)) * smooth(np.where(hour, 0.128, 0.142), np.where(hour, 0.132, 0.145), r) * (1 - smooth(0.155, 0.158, r))
    c.col = mix(c.col, np.array((0.08, 0.07, 0.06)), f * tick)
    c.col = mix(c.col, c.col * 0.8, f * (1 - smooth(0.13, 0.17, r)) * 0.0 + f * smooth(0.15, 0.17, r) * 0.3)


# ======================================================================================================== the shop door (glass)
def porta_vidro(w=1.2, h=2.1):
    alu, handle, kick = M('alu'), M('handle'), M('kick')
    for sx in (-1, 1):
        K.box((0.068, h - 0.004, 0.26), (sx * (w / 2 + 0.03), (h - 0.004) / 2, 0), alu, bev=0.006)
    K.box((w + 0.12, 0.054, 0.26), (0, h + 0.023, 0), alu, bev=0.006)
    # the leaf: hinge on the left (the pivot at x -w/2), in the frame of the pivot group
    K.node = 'folha'
    lw = w - 0.02
    for sx in (-1, 1):
        K.box((0.06, h - 0.02, 0.045), (sx * (lw / 2 - 0.03), h / 2, 0), alu, bev=0.005)
    K.box((lw - 0.12, 0.08, 0.045), (0, h - 0.05, 0), alu, bev=0.005)
    K.box((lw - 0.12, 0.16, 0.045), (0, 0.09, 0), alu, bev=0.005)
    K.box((lw - 0.13, 0.1, 0.006), (0, 0.09, 0.0255), kick, bev=0)
    K.box((lw - 0.13, 0.1, 0.006), (0, 0.09, -0.0255), kick, bev=0)
    for sz in (-1, 1):                                                                              # pulls on both faces, by the free edge
        K.box((0.024, 0.5, 0.024), (lw / 2 - 0.09, 1.05, sz * 0.07), handle, bev=0.004)
        for yy in (0.85, 1.25):
            K.box((0.016, 0.022, 0.05), (lw / 2 - 0.09, yy, sz * 0.045), handle, bev=0.003)
    K.node = ''


# ======================================================================================================== the windows' frames
WINDOWS = [(5.2, 3.4, 1.0, 2.3, 1), (13.0, 4.4, 1.0, 2.3, 2)]      # (centre x, width, sill, top, mullions), wall z = 3.0


def janelas():
    alu = M('alu')
    for cx, w, sill, top, nm in WINDOWS:
        hgt = top - sill
        K.box((w, 0.05, 0.06), (cx, sill + 0.025, 3.0), alu, bev=0.004)
        K.box((w, 0.05, 0.06), (cx, top - 0.025, 3.0), alu, bev=0.004)
        for sx in (-1, 1):
            K.box((0.05, hgt - 0.1, 0.06), (cx + sx * (w / 2 - 0.025), sill + hgt / 2, 3.0), alu, bev=0.004)
        for k in range(nm):
            mx = cx - w / 2 + (k + 1) * w / (nm + 1)
            K.box((0.05, hgt - 0.1, 0.06), (mx, sill + hgt / 2, 3.0), alu, bev=0.004)
        K.box((w, 0.022, 0.135), (cx, sill + 0.011, 3.03 + 0.0675), M('top'), bev=0.006)           # the stool on the store's side


# ======================================================================================================== the list
FLOOR = ([(-3, 0, -3), (3, 0, -3), (3, 0, 3), (-3, 0, 3)], [(3, 2, 1, 0)])


def wall_behind(z):
    return ([(-4, -1, z), (4, -1, z), (4, 4, z), (-4, 4, z)], [(0, 1, 2, 3)])


SPECS = {
    'balcao-5.7': dict(build=lambda: balcao(5.7), tex=1024, env=[FLOOR], details=details_balcao(5.7), far=0.9),
    'balcao-3.0': dict(build=lambda: balcao(3.0), tex=1024, env=[FLOOR, wall_behind(-0.35)], details=details_balcao(3.0), far=0.9),
    'caixa-registradora': dict(build=caixa_registradora, tex=512, env=[FLOOR], details=details_caixa, floor=False, reach=0.03, far=0.3),
    'monitor': dict(build=monitor, tex=512, env=[FLOOR], details=details_monitor, floor=False, reach=0.03, far=0.4),
    'leitor': dict(build=leitor, tex=256, env=[FLOOR], details=details_leitor, floor=False, reach=0.02, far=0.2),
    'gondola-3.6': dict(build=lambda: gondola(3.6), tex=1024, env=[FLOOR], details=details_shelf, far=0.7),
    'prateleira-parede-2.4': dict(build=lambda: prateleira_parede(2.4), tex=1024, env=[FLOOR, wall_behind(-0.17)], details=details_shelf, far=0.7),
    'prateleira-parede-1.6': dict(build=lambda: prateleira_parede(1.6), tex=1024, env=[FLOOR, wall_behind(-0.17)], details=details_shelf, far=0.7),
    'prateleira-balcao-1.6': dict(build=lambda: prateleira_balcao(1.6), tex=1024, env=[FLOOR, wall_behind(-0.17)], details=details_shelf, far=0.7),
    'geladeira': dict(build=geladeira, tex=1024, env=[FLOOR, wall_behind(-0.35)], details=details_fridge, far=0.9),
    'cafeteira': dict(build=cafeteira, tex=512, env=[FLOOR], details=details_cafe, floor=False, reach=0.03, far=0.35),
    'cartaz-1.9': dict(build=lambda: cartaz(1.9, 2.0), tex=512, env=[wall_behind(-0.0)], floor=False, reach=0.03, far=0.3),
    'luminaria': dict(build=luminaria, tex=512, env=[], floor=False, reach=0.03, far=0.3, dust=2.0),
    'relogio': dict(build=relogio, tex=512, env=[wall_behind(0.0)], details=details_clock, floor=False, reach=0.02, far=0.2),
    'porta-vidro-1.2': dict(build=lambda: porta_vidro(1.2, 2.1), tex=1024, env=[FLOOR], nodes={'folha': (-0.6, 0, 0)}, far=0.6),
    'janelas-loja': dict(build=janelas, tex=1024, env=[], floor=False, reach=0.04, far=0.5, world=True),
}
SPECS['caixa-registradora']['nodes'] = {'gaveta': (0, 0.06, 0.2)}


def _sala(out, game, kits, specs, kit_objects=None, drop_texture=None, **io):
    import shell
    return shell.bake(out, game, kits, specs, **io)


WORLD = {'sala-loja': _sala}      # (tools/models/bake.py: the room, after the models, whose shapes close its sky)
