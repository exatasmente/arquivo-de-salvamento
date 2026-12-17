"""The house's models (stage 4, part 5): Heitor's bedroom and kitchen-living room, the neighbourhood pharmacy and the bit of street
between them, as src/scenes/casa.js places the procedural pieces they replace. A poor house of 1998: formica, enamel chipped to the
iron, worn paint, azulejo in the kitchen, taco on the floor.

Most models are in the WORLD's frame (casa.js builds its pieces at fixed places: x east, z south, y up, metres): the furniture of
each room is one kit (one atlas) that tools/casa/shell.py puts in the room's file with the room's own surfaces. Four are placed
like a prop, in the frame src/models/props.js gives it: the two doors (the leaf is the node `folha`, in the frame of the door's
pivot), the kitchen clock and the street lamp (twice). What the game moves rides the group it moves: the doors' leaves and the
handset of the phone (node `fone`, in the frame of the handset's group, which trembles when it rings). What the game shows and
switches stays its own: the lamps' glow, the answering machine's light, the Sun sticker on the fridge, the clock's hands, the white
bottle on the pharmacy's counter, the window glass, the road's dashes, the battery cards and their hooks, the pharmacy's glowing
crosses and the neighbour's lit window.

Size, place and front of every part that the game leans on are those of casa.js: the bed, the fridge's door (z 0.76, where the
sticker is), the answering machine's top (where its light sits), the tables' tops (where the bills, the phone and the bottle are),
the counter's top (y 1.05), the pegboard's face (x 12.63, where the cards hang), the doors' jambs and leaves.

SPECS: name -> { build, tex, env, nodes, details, inside (only a WORLD baker puts it in its file), ... }. No text anywhere: papers
are scribbles, labels and signs are pictograms. Deterministic."""
import math
from mathutils import Vector, Euler
from paint import line, rect, rrect, disc
from atlas import smooth, vnoise, fbm, mix as _mix
import numpy as np

K = None


def mix(c, d, k):
    return _mix(c, d, np.asarray(k, dtype=float))


def begin(kit):
    """The kit of the model being built. The house spends its triangles where they show: every turned shape gets three quarters of the
    sides it asks for (at least 6), and a piece under 8 cm or thinner than 4.5 cm both ways (a box: a leg, a bar) or 2 cm across (a cylinder) is not chamfered."""
    global K
    K = kit
    lathe = kit.lathe
    kit.lathe = lambda c, axis, profile, sides, mat, **kw: lathe(c, axis, profile, max(6, int(round(sides * 0.75))), mat, **kw)


def at(center, rot, local):
    m = Euler(rot, 'XYZ').to_matrix()
    return tuple(Vector(center) + m @ Vector(local))


def M(name):
    return {
        'wood': K.mat((0.36, 0.23, 0.13), 'wood'),          # dark varnished wood
        'woodm': K.mat((0.50, 0.34, 0.20), 'wood'),         # medium (the wardrobe, the chairs)
        'woodl': K.mat((0.62, 0.46, 0.29), 'wood'),         # pine, unpainted
        'paintw': K.mat((0.74, 0.71, 0.62), 'paint'),       # off-white gloss paint (doors, frames)
        'paintg': K.mat((0.30, 0.38, 0.30), 'paint'),       # the iron windows' green
        'paintb': K.mat((0.32, 0.22, 0.15), 'paint'),       # brown paint on wood
        'enamel': K.mat((0.80, 0.78, 0.70), 'enamel'),      # stove and fridge, chipped to the iron
        'formica': K.mat((0.80, 0.70, 0.48), 'laminate'),   # the dining table's yellow formica
        'formicaw': K.mat((0.76, 0.73, 0.64), 'laminate'),  # the cabinets' cream formica
        'steel': K.mat((0.56, 0.57, 0.57), 'steel'),
        'chrome': K.mat((0.66, 0.66, 0.64), 'chrome'),
        'black': K.mat((0.07, 0.07, 0.075), 'plastic'),
        'dark': K.mat((0.15, 0.14, 0.13), 'plastic'),
        'cream': K.mat((0.80, 0.74, 0.60), 'plastic'),
        'grey': K.mat((0.50, 0.50, 0.47), 'plastic'),
        'red': K.mat((0.56, 0.17, 0.12), 'plastic'),
        'blue': K.mat((0.30, 0.42, 0.50), 'plastic'),
        'brass': K.mat((0.62, 0.48, 0.22), 'steel'),
        'rubber': K.mat((0.10, 0.10, 0.10), 'rubber'),
        'glass': K.mat((0.10, 0.11, 0.12), 'glass'),
        'ceramic': K.mat((0.66, 0.40, 0.26), 'plastic'),    # a clay pot, a terracotta lamp base
        'sheet': K.mat((0.74, 0.68, 0.56), 'fabric'),
        'blanket': K.mat((0.56, 0.30, 0.20), 'fabric'),
        'pillow': K.mat((0.82, 0.77, 0.64), 'fabric'),
        'curtain': K.mat((0.60, 0.42, 0.28), 'fabric'),
        'jacket': K.mat((0.30, 0.27, 0.22), 'fabric'),
        'clothes': K.mat((0.40, 0.42, 0.44), 'fabric'),
        'upholst': K.mat((0.52, 0.38, 0.25), 'fabric'),
        'shade': K.mat((0.80, 0.72, 0.56), 'fabric'),
        'rug': K.mat((0.56, 0.36, 0.24), 'fabric'),
        'vinyl': K.mat((0.42, 0.17, 0.11), 'plastic'),
        'straw': K.mat((0.70, 0.58, 0.36), 'fabric'),
        'paperA': K.mat((0.86, 0.83, 0.74), 'plain'),
        'paperB': K.mat((0.84, 0.81, 0.72), 'plain'),
        'envelope': K.mat((0.80, 0.72, 0.54), 'plain'),
        'leaf': K.mat((0.24, 0.34, 0.16), 'plain'),
        'hedge': K.mat((0.22, 0.30, 0.15), 'plain'),
        'cardboard': K.mat((0.64, 0.50, 0.33), 'plain'),
        'box1': K.mat((0.80, 0.76, 0.66), 'plain'),
        'box2': K.mat((0.70, 0.62, 0.48), 'plain'),
        'matcream': K.mat((0.78, 0.74, 0.61), 'plastic'),   # the mat under the pharmacy's bottle
        'box3': K.mat((0.56, 0.66, 0.68), 'plain'),
        'box4': K.mat((0.76, 0.60, 0.42), 'plain'),
        'shelf': K.mat((0.60, 0.62, 0.58), 'enamel'),
        'alu': K.mat((0.46, 0.38, 0.28), 'alu'),            # bronze-anodised aluminium (the pharmacy)
        'sign': K.mat((0.30, 0.12, 0.09), 'paint'),         # the pharmacy's sign box, dark red sheet metal
        'awning': K.mat((0.76, 0.66, 0.46), 'fabric'),
        'concrete': K.mat((0.52, 0.50, 0.46), 'concrete'),
        'drum': K.mat((0.30, 0.40, 0.26), 'paint'),
        'pole': K.mat((0.42, 0.42, 0.40), 'paint'),
    }[name]


def B(size, c, mat, rot=(0, 0, 0), bev=0.006, skip=()):
    if max(size) < 0.08 or sorted(size)[1] < 0.045:
        bev = 0
    return K.box(size, c, M(mat) if isinstance(mat, str) else mat, rot=rot, bev=bev, skip=skip)


def C(r, h, c, mat, axis=(0, 1, 0), sides=12, bev=0.003, r2=None):
    if max(r, r2 or 0) < 0.02:
        bev = 0
    return K.cyl(r, h, c, M(mat) if isinstance(mat, str) else mat, axis=axis, sides=sides, bev=bev, r2=r2)


def legs4(x0, x1, z0, z1, h, w, mat, inset=0.0, bev=0.004, y0=0.0):
    for x in (x0 + inset + w / 2, x1 - inset - w / 2):
        for z in (z0 + inset + w / 2, z1 - inset - w / 2):
            B((w, h, w), (x, y0 + h / 2, z), mat, bev=bev)


def switch(x, y, z, facing):
    """A light switch plate on a wall: facing '+x', '-x', '+z' or '-z' (the wall's face is at x or z)."""
    d = {'+x': (1, 0), '-x': (-1, 0), '+z': (0, 1), '-z': (0, -1)}[facing]
    if d[0]:
        B((0.012, 0.11, 0.07), (x + d[0] * 0.006, y, z), 'cream', bev=0.003)
        B((0.008, 0.03, 0.016), (x + d[0] * 0.014, y, z), 'cream', bev=0.002)
    else:
        B((0.07, 0.11, 0.012), (x, y, z + d[1] * 0.006), 'cream', bev=0.003)
        B((0.016, 0.03, 0.008), (x, y, z + d[1] * 0.014), 'cream', bev=0.002)


def curtain(x0, x1, y0, y1, z, folds, mat='curtain', depth=0.04):
    """A pleated curtain hanging in the plane z, from x0 to x1: a closed loft whose rings are the pleats (top and bottom hem)."""
    n = folds * 2
    def ring(y, k):
        front = [(x0 + (x1 - x0) * i / n, y, z + (depth / 2 if i % 2 else -depth / 2) * k) for i in range(n + 1)]
        return front + [(p[0], y, p[2] + 0.008) for p in reversed(front)]
    K.loft([ring(y0, 1.15), ring(y0 + 0.06, 1.0), ring(y1 - 0.05, 0.8), ring(y1, 0.5)], M(mat))


# ======================================================================================================== the bedroom (x 0..3.6)
def quarto_moveis():
    # the bed: head on the north wall (frame 0.1..1.6 x 0.15..2.15; mattress top 0.46; blanket to 0.525)
    B((0.05, 0.22, 2.0), (0.125, 0.19, 1.15), 'woodm', bev=0.008)                        # side rails
    B((0.05, 0.22, 2.0), (1.575, 0.19, 1.15), 'woodm', bev=0.008)
    B((1.5, 0.30, 0.05), (0.85, 0.17, 2.125), 'woodm', bev=0.008)                         # foot board
    B((1.4, 0.03, 1.9), (0.85, 0.215, 1.15), 'woodl', bev=0.004)                          # slats board
    legs4(0.1, 1.6, 2.06, 2.15, 0.08, 0.06, 'woodm')
    B((1.5, 0.66, 0.05), (0.85, 0.47, 0.145), 'woodm', bev=0.01)                          # headboard panel (y .14..0.80)
    for sx in (-1, 1):
        B((0.07, 0.82, 0.08), (0.85 + sx * 0.715, 0.41, 0.14), 'wood', bev=0.012)         # head posts
        B((0.08, 0.03, 0.09), (0.85 + sx * 0.715, 0.835, 0.14), 'wood', bev=0.008)
    B((1.42, 0.05, 0.03), (0.85, 0.79, 0.15), 'wood', bev=0.008)                          # top rail
    B((1.38, 0.17, 1.9), (0.85, 0.315, 1.15), 'sheet', bev=0.035)                         # the mattress in its sheet (top 0.40)
    B((1.40, 0.06, 1.88), (0.85, 0.43, 1.16), 'sheet', bev=0.025)                         # the sheet's top layer (top 0.46)
    # the blanket: draped over the lower half and down both sides, a few folds across
    rings = []
    for k in range(7):
        z = 1.15 + k * (1.1 / 6)
        wob = 0.012 * math.sin(k * 2.1)
        # (the fold lifts the whole ring: the quads between two rings stay flat, which the painter's texels need)
        r = [(0.12, 0.30 + wob, z), (0.135, 0.44 + wob, z), (0.20, 0.525 + wob, z), (0.85, 0.53 + wob, z), (1.50, 0.525 + wob, z), (1.565, 0.44 + wob, z), (1.58, 0.30 + wob, z)]
        rings.append(r)
    K.loft(rings, M('blanket'), cap0=False, cap1=False, closed=False)                      # one sheet (a closed U made concave caps)
    for x in (0.55, 1.15):                                                                 # the pillows
        rings = []
        for z, sc in ((0.235, 0.55), (0.26, 0.9), (0.33, 1.0), (0.47, 1.0), (0.54, 0.9), (0.565, 0.55)):
            rings.append([(x + 0.27 * sc * math.cos(a), 0.51 + 0.05 * sc * math.sin(a), z) for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)])
        K.loft(rings, M('pillow'))
    # the nightstand (x 1.74..2.16, z .1..0.5; top 0.52), a drawer and an open shelf
    B((0.42, 0.06, 0.4), (1.95, 0.03, 0.3), 'wood', bev=0.004)
    for sx in (-1, 1):
        B((0.025, 0.44, 0.38), (1.95 + sx * 0.1975, 0.28, 0.3), 'woodm', bev=0.004)
    B((0.37, 0.44, 0.015), (1.95, 0.28, 0.115), 'woodm', bev=0.002)
    B((0.37, 0.015, 0.37), (1.95, 0.25, 0.3), 'woodm', bev=0.002)
    B((0.37, 0.12, 0.02), (1.95, 0.43, 0.488), 'woodm', bev=0.004)                       # the drawer's front
    C(0.012, 0.02, (1.95, 0.43, 0.505), 'brass', axis=(0, 0, 1), sides=8, bev=0.002)
    B((0.44, 0.02, 0.42), (1.95, 0.51, 0.3), 'wood', bev=0.006)                           # top (0.50..0.52)
    B((0.2, 0.04, 0.14), (1.98, 0.08, 0.32), 'cardboard', bev=0.003)                      # a shoebox on the shelf
    # the lamp: a clay base, the socket, a shade inside the glow (the game's) and its two wire rims
    K.lathe((1.95, 0.52, 0.3), (0, 1, 0), [(0.0, 0.045), (0.015, 0.05), (0.05, 0.042), (0.09, 0.025), (0.11, 0.012), (0.12, 0.012)], 14, M('ceramic'))
    C(0.012, 0.03, (1.95, 0.65, 0.3), 'dark', sides=8, bev=0.002)
    K.lathe((1.95, 0.66, 0.3), (0, 1, 0), [(0.004, 0.093), (0.116, 0.072)], 16, M('shade'), cap0=False, cap1=False)
    for y, r in ((0.661, 0.1), (0.779, 0.077)):
        K.lathe((1.95, y, 0.3), (0, 1, 0), [(-0.003, r), (0.003, r)], 16, M('brass'), cap0=False, cap1=False)
    # the alarm clock (body on the nightstand, two bells; facing the bed)
    C(0.034, 0.03, (1.82, 0.555, 0.4), 'red', axis=(0, 0, 1), sides=14, bev=0.004)
    C(0.03, 0.004, (1.82, 0.555, 0.416), 'cream', axis=(0, 0, 1), sides=14, bev=0)
    for sx in (-1, 1):
        C(0.014, 0.012, (1.82 + sx * 0.022, 0.595, 0.4), 'steel', sides=10, bev=0.002)
        B((0.006, 0.03, 0.006), (1.82 + sx * 0.026, 0.525, 0.4), 'steel', bev=0)
    # the wardrobe (x .075..0.625, z 4.075..5.325, y 0..1.9), doors facing the room (+x)
    B((0.52, 0.08, 1.21), (0.34, 0.04, 4.7), 'wood', bev=0.004)
    B((0.55, 1.78, 0.03), (0.35, 0.97, 4.09), 'woodm', bev=0.006)
    B((0.55, 1.78, 0.03), (0.35, 0.97, 5.31), 'woodm', bev=0.006)
    B((0.03, 1.78, 1.2), (0.09, 0.97, 4.7), 'woodm', bev=0.004)
    B((0.58, 0.05, 1.29), (0.36, 1.875, 4.7), 'wood', bev=0.01)                            # cornice
    for zc in (4.39, 5.01):
        B((0.022, 1.74, 0.6), (0.615, 0.96, zc), 'woodm', bev=0.006)                       # the doors
        B((0.008, 1.5, 0.5), (0.627, 0.96, zc), 'woodm', bev=0.003)                        # raised panel
    for dz in (-0.02, 0.02):
        B((0.02, 0.3, 0.02), (0.645, 1.0, 4.7 + dz * 1.5), 'brass', bev=0.004)              # the handles
    B((0.25, 0.3, 0.3), (0.34, 2.05, 4.55), 'cardboard', bev=0.004)                       # a box kept on top
    B((0.22, 0.18, 0.4), (0.33, 1.99, 5.0), 'clothes', bev=0.03)                          # a rolled blanket on top
    # the rug (x 1.45..2.95, z 2.5..3.5, top 0.018)
    B((1.5, 0.012, 1.0), (2.2, 0.012, 3.0), 'rug', bev=0.003)
    # the chair with clothes (seat 2.85..3.35, z 4.75..5.25 at 0.45; back at z 5.24)
    B((0.46, 0.035, 0.46), (3.1, 0.4525, 5.0), 'woodm', bev=0.006)
    for x in (2.89, 3.31):
        for z in (4.79, 5.22):
            B((0.035, 0.435, 0.035), (x, 0.2175, z), 'woodm', bev=0.004)
        B((0.035, 0.5, 0.035), (x, 0.72, 5.235), 'woodm', bev=0.004)
    for y in (0.72, 0.92):
        B((0.44, 0.07, 0.02), (3.1, y, 5.235), 'woodm', bev=0.004)
    B((0.40, 0.07, 0.32), (3.1, 0.505, 4.98), 'clothes', bev=0.02)                        # a folded pile
    rings = []
    for k in range(6):
        x = 2.88 + k * 0.088
        wob = 0.01 * math.sin(k * 1.7)
        rings.append([(x, 0.96 + wob, 5.20), (x, 0.97 + wob, 5.235), (x, 0.96 + wob, 5.27), (x, 0.72 + wob, 5.28), (x, 0.70 + wob, 5.265), (x, 0.94 + wob, 5.25), (x, 0.94 + wob, 5.22), (x, 0.74 + wob, 5.205), (x, 0.72 + wob, 5.19)])
    K.loft(rings, M('jacket'))                                                            # a shirt over the backrest
    # the curtains of the north window, on a rod
    C(0.008, 1.9, (1.8, 2.13, 0.16), 'brass', axis=(1, 0, 0), sides=8, bev=0)
    curtain(0.98, 1.34, 0.88, 2.12, 0.125, 4)
    curtain(2.26, 2.62, 0.88, 2.12, 0.125, 4)
    # the window: a painted iron frame with small panes (opening x 1.3..2.3, y 1.1..2.0, wall at z 0)
    iron_window(1.3, 2.3, 1.1, 2.0, 0.0, 'x', cols=3, rows=3)
    # the jacket on its hook, against the wall by the door (x 3.5)
    C(0.006, 0.05, (3.475, 1.95, 0.9), 'brass', axis=(1, 0, 0), sides=8, bev=0)
    rings = []
    for k, y in enumerate((1.95, 1.9, 1.7, 1.4, 1.1, 1.06)):
        w = (0.06, 0.2, 0.22, 0.21, 0.22, 0.22)[k]; d = (0.02, 0.04, 0.06, 0.06, 0.05, 0.04)[k]
        rings.append([(3.49, y, 0.9 - w), (3.49 - d, y, 0.9 - w * 0.6), (3.49 - d * 1.1, y, 0.9), (3.49 - d, y, 0.9 + w * 0.6), (3.49, y, 0.9 + w)])
    K.loft(rings, M('jacket'))
    switch(3.5, 1.3, 2.75, '-x')


def iron_window(a, b, sill, top, at, axis, cols=3, rows=3, mat='paintg', depth=0.035):
    """An iron window in an opening of a wall at `at` (axis 'x': the wall runs along x), with its panes' bars; the glass is the game's."""
    t, bar = 0.035, 0.018
    def bx(s0, s1, y0, y1, d=depth):
        c = ((s0 + s1) / 2, (y0 + y1) / 2)
        if axis == 'x':
            B((s1 - s0, y1 - y0, d), (c[0], c[1], at), mat, bev=0.003)
        else:
            B((d, y1 - y0, s1 - s0), (at, c[1], c[0]), mat, bev=0.003)
    bx(a, b, sill, sill + t); bx(a, b, top - t, top)
    bx(a, a + t, sill + t, top - t); bx(b - t, b, sill + t, top - t)
    for i in range(1, cols):
        s = a + (b - a) * i / cols
        bx(s - bar / 2, s + bar / 2, sill + t, top - t, depth * 0.8)
    for j in range(1, rows):
        y = sill + (top - sill) * j / rows
        bx(a + t, b - t, y - bar / 2, y + bar / 2, depth * 0.8)


# ======================================================================================================== the kitchen run
def cozinha_moveis():
    # the stove (x 5.8..6.4, z .1..0.7, top 0.92): white enamel, oven door, four burners, the knobs, the back plate
    B((0.58, 0.06, 0.52), (6.1, 0.03, 0.4), 'dark', bev=0.004)
    B((0.6, 0.83, 0.58), (6.1, 0.475, 0.39), 'enamel', bev=0.012)
    B((0.6, 0.03, 0.6), (6.1, 0.905, 0.4), 'enamel', bev=0.008)                           # the top (0.89..0.92)
    B((0.5, 0.42, 0.025), (6.1, 0.43, 0.6925), 'enamel', bev=0.008)                       # the oven's door
    B((0.36, 0.2, 0.006), (6.1, 0.45, 0.707), 'glass', bev=0)                              # its window
    C(0.008, 0.36, (6.1, 0.67, 0.72), 'chrome', axis=(1, 0, 0), sides=8, bev=0)           # its handle
    for sx in (-1, 1):
        B((0.012, 0.012, 0.03), (6.1 + sx * 0.17, 0.67, 0.71), 'chrome', bev=0)
    for i in range(4):
        C(0.017, 0.02, (5.9 + i * 0.133, 0.8, 0.705), 'black', axis=(0, 0, 1), sides=10, bev=0.003)   # knobs
    for dx in (-0.14, 0.14):
        for dz in (-0.13, 0.13):
            x, z = 6.1 + dx, 0.4 + dz
            C(0.062, 0.006, (x, 0.923, z), 'dark', sides=14, bev=0)                       # drip pan
            C(0.035, 0.014, (x, 0.93, z), 'black', sides=12, bev=0.002)                   # burner cap
            for a in range(4):
                ang = a * math.pi / 2 + math.pi / 4
                B((0.11, 0.012, 0.01), (x + 0.045 * math.cos(ang), 0.938, z + 0.045 * math.sin(ang)), 'black', rot=(0, -ang, 0), bev=0)
    B((0.6, 0.16, 0.03), (6.1, 1.0, 0.115), 'enamel', bev=0.008)                           # the back plate
    # a pot on the back burner, and the cloth coffee strainer on its stand by the stove
    K.lathe((6.24, 0.944, 0.27), (0, 1, 0), [(0.0, 0.08), (0.11, 0.085), (0.112, 0.09), (0.12, 0.09)], 16, M('steel'), cap1=True)
    C(0.075, 0.012, (6.24, 1.07, 0.27), 'steel', sides=16, bev=0.003)
    B((0.11, 0.012, 0.018), (6.24, 1.08, 0.27), 'black', bev=0.003)
    # the sink's steel cabinet with the stainless top (x 6.4..7.8, z .1..0.7; top 0.88..0.92)
    B((1.36, 0.08, 0.5), (7.1, 0.04, 0.38), 'dark', bev=0.004)
    B((1.38, 0.8, 0.56), (7.1, 0.48, 0.38), 'paintw', bev=0.01)
    for i in range(3):
        x = 6.43 + 1.34 * (i + 0.5) / 3
        B((1.34 / 3 - 0.012, 0.7, 0.018), (x, 0.47, 0.669), 'paintw', bev=0.006)
        B((0.012, 0.12, 0.022), (x + (0.17 if i < 2 else -0.17), 0.7, 0.685), 'chrome', bev=0.003)
    bx0, bx1, bz0, bz1 = 6.85, 7.35, 0.21, 0.59                                           # the basin (y 0.86..0.92)
    B((bx0 - 6.38, 0.04, 0.64), ((6.38 + bx0) / 2, 0.9, 0.4), 'steel', bev=0.004)
    B((7.82 - bx1, 0.04, 0.64), ((bx1 + 7.82) / 2, 0.9, 0.4), 'steel', bev=0.004)
    B((bx1 - bx0, 0.04, bz0 - 0.08), ((bx0 + bx1) / 2, 0.9, (0.08 + bz0) / 2), 'steel', bev=0.003)
    B((bx1 - bx0, 0.04, 0.72 - bz1), ((bx0 + bx1) / 2, 0.9, (bz1 + 0.72) / 2), 'steel', bev=0.003)
    B((bx1 - bx0, 0.004, bz1 - bz0), ((bx0 + bx1) / 2, 0.79, (bz0 + bz1) / 2), 'steel', bev=0)
    for (s, cc, n) in (((0.004, 0.1, bz1 - bz0), (bx0 + 0.002, 0.84, (bz0 + bz1) / 2), 0), ((0.004, 0.1, bz1 - bz0), (bx1 - 0.002, 0.84, (bz0 + bz1) / 2), 0),
                       ((bx1 - bx0, 0.1, 0.004), ((bx0 + bx1) / 2, 0.84, bz0 + 0.002), 0), ((bx1 - bx0, 0.1, 0.004), ((bx0 + bx1) / 2, 0.84, bz1 - 0.002), 0)):
        B(s, cc, 'steel', bev=0)
    B((0.02, 0.04, 0.6), (6.39, 0.9, 0.4), 'steel', bev=0.006)                             # the top's front lip
    # the tap from the azulejo, and a dish rack with plates and a cup
    C(0.012, 0.1, (7.1, 1.13, 0.15), 'chrome', axis=(0, 0, 1), sides=10, bev=0.002)
    K.lathe((7.1, 1.13, 0.2), (0, -0.6, 1), [(0.0, 0.012), (0.12, 0.009), (0.16, 0.009)], 8, M('chrome'))
    C(0.022, 0.03, (7.1, 1.17, 0.13), 'chrome', sides=10, bev=0.003)
    B((0.32, 0.012, 0.26), (7.6, 0.926, 0.38), 'grey', bev=0.003)
    for i in range(4):
        B((0.003, 0.14, 0.24), (7.5 + i * 0.05, 0.99, 0.38), 'grey', bev=0)
    for i in range(3):
        C(0.1, 0.006, (7.53 + i * 0.05, 1.03, 0.38), 'cream', axis=(1, 0, 0), sides=16, bev=0)
    K.lathe((7.72, 0.932, 0.3), (0, 1, 0), [(0.0, 0.03), (0.08, 0.036), (0.085, 0.036)], 12, M('red'), cap1=False)
    # the wall cabinets (x 5.7..7.6, z .1..0.37, y 1.55..2.15): cream formica doors, chrome pulls at x 6.28, 6.93, 7.58
    B((1.9, 0.6, 0.25), (6.65, 1.85, 0.235), 'formicaw', bev=0.008)
    for i, x in enumerate((6.0, 6.65, 7.3)):
        B((0.62, 0.56, 0.018), (x, 1.85, 0.369), 'formicaw', bev=0.005)
        B((0.018, 0.12, 0.02), (x + 0.28, 1.8, 0.388), 'chrome', bev=0.003)
    B((1.94, 0.025, 0.3), (6.65, 2.1625, 0.24), 'formicaw', bev=0.006)
    # the fridge (x 8.34..9.06, z .08..0.76, y 0..1.7): an old one, rounded, two doors split at 1.18; chrome levers at x 8.46
    B((0.68, 0.08, 0.6), (8.7, 0.04, 0.42), 'dark', bev=0.004)
    B((0.72, 1.62, 0.64), (8.7, 0.89, 0.40), 'enamel', bev=0.035)
    B((0.70, 1.08, 0.035), (8.7, 0.62, 0.7425), 'enamel', bev=0.02)                       # the fridge's door (front z 0.76)
    B((0.70, 0.50, 0.035), (8.7, 1.435, 0.7425), 'enamel', bev=0.02)                      # the freezer's door
    B((0.69, 0.012, 0.03), (8.7, 1.18, 0.74), 'dark', bev=0)                              # the gap between them
    for y, h in ((0.8, 0.46), (1.5, 0.28)):
        B((0.03, h, 0.03), (8.46, y, 0.79), 'chrome', bev=0.008)
        for sy in (-1, 1):
            B((0.022, 0.025, 0.04), (8.46, y + sy * (h / 2 - 0.02), 0.772), 'chrome', bev=0.004)
    B((0.6, 0.02, 0.012), (8.7, 0.1, 0.763), 'chrome', bev=0)                             # the kick plate's trim
    K.lathe((8.7, 1.705, 0.44), (0, 1, 0), [(0.0, 0.26), (0.004, 0.26)], 20, M('pillow'))  # a crochet doily on top
    B((0.32, 0.12, 0.2), (8.66, 1.769, 0.42), 'red', bev=0.03)                            # a plastic bread box
    for (dx, dy) in ((-0.18, 1.5), (-0.05, 1.28), (0.1, 1.58)):                            # three magnets (fruit pictograms)
        C(0.024, 0.014, (8.7 + dx, dy, 0.767), ('red', 'cream', 'blue')[int((dx + 0.2) * 10) % 3], axis=(0, 0, 1), sides=10, bev=0.004)
    # the ceiling's bulb: a rose and a black socket over the glow (the game's bulb)
    C(0.045, 0.015, (6.0, 2.5925, 2.7), 'cream', sides=14, bev=0.004)
    C(0.022, 0.03, (6.0, 2.57, 2.7), 'black', sides=10, bev=0.003)
    switch(9.3, 1.3, 1.6, '-x')


# ======================================================================================================== the living side
def sala_moveis():
    # the phone table (x 3.7..4.2, z .625..1.175, top 0.70) with a shelf and a phone book
    B((0.52, 0.025, 0.57), (3.95, 0.6875, 0.9), 'wood', bev=0.006)
    legs4(3.71, 4.19, 0.635, 1.165, 0.675, 0.035, 'wood', bev=0.004)
    B((0.44, 0.015, 0.49), (3.95, 0.25, 0.9), 'wood', bev=0.003)
    B((0.2, 0.04, 0.27), (3.93, 0.28, 0.92), 'blue', bev=0.004)                           # the phone book (a plain cover)
    B((0.19, 0.03, 0.26), (3.93, 0.3, 0.92), 'paperA', bev=0.002)
    # the landline (base x 3.85..4.05, z .89..1.11, top 0.76), the keypad, the cradle's horns
    B((0.2, 0.05, 0.22), (3.95, 0.725, 1.0), 'cream', bev=0.012)
    B((0.18, 0.02, 0.12), (3.95, 0.75, 1.035), 'cream', rot=(-0.2, 0, 0), bev=0.008)
    for r in range(4):
        for cc in range(3):
            B((0.026, 0.008, 0.018), at((3.95, 0.76, 1.035), (-0.2, 0, 0), (-0.035 + cc * 0.035, 0.004, -0.04 + r * 0.026)), 'grey', rot=(-0.2, 0, 0), bev=0.002)
    for sx in (-1, 1):
        B((0.04, 0.05, 0.04), (3.95 + sx * 0.07, 0.775, 0.93), 'cream', bev=0.01)
    C(0.003, 0.4, (3.95, 0.71, 0.86), 'dark', axis=(0.2, -0.3, -1), sides=5, bev=0)       # the coiled cord, falling behind
    # the handset (node `fone`: the game makes it tremble when it rings; same box as the game's, 0.2 x 0.035 x 0.05)
    K.node = 'fone'
    B((0.13, 0.026, 0.044), (3.95, 0.81, 0.93), 'cream', bev=0.01)
    for sx in (-1, 1):
        B((0.04, 0.035, 0.05), (3.95 + sx * 0.08, 0.808, 0.93), 'cream', bev=0.012)
    K.node = ''
    # the answering machine (x 3.84..4.10, z .66..0.86; top 0.769 under the game's light at 4.04, 0.775, 0.75)
    B((0.26, 0.069, 0.2), (3.97, 0.7345, 0.76), 'grey', bev=0.008)
    B((0.1, 0.004, 0.07), (3.92, 0.7705, 0.76), 'dark', bev=0)                            # the tape's window
    B((0.025, 0.008, 0.025), (4.04, 0.772, 0.8), 'cream', bev=0.002)
    B((0.025, 0.008, 0.025), (4.0, 0.772, 0.8), 'red', bev=0.002)
    # the armchair on the west wall (x 3.7..4.55, z 4.2..5.2)
    legs4(3.72, 4.52, 4.27, 5.13, 0.08, 0.04, 'wood', bev=0.004)
    B((0.8, 0.22, 0.88), (4.1, 0.19, 4.7), 'upholst', bev=0.03)                           # the base (0.08..0.30)
    B((0.56, 0.13, 0.64), (4.2, 0.36, 4.7), 'upholst', bev=0.045)                         # the seat's cushion (to 0.425)
    B((0.2, 0.58, 0.88), (3.8, 0.59, 4.7), 'upholst', bev=0.05)                           # the back
    B((0.13, 0.38, 0.6), (3.95, 0.62, 4.7), 'upholst', bev=0.05)                          # the back's cushion
    for z in (4.32, 5.08):
        B((0.8, 0.27, 0.13), (4.1, 0.435, z), 'upholst', bev=0.045)                       # the arms (to 0.57)
    rings = []
    for k in range(5):
        z = 4.36 + k * 0.17
        wob = 0.01 * math.sin(k * 2.3)
        rings.append([(3.72, 0.88 + wob, z), (3.79, 0.9 + wob, z), (3.87, 0.86 + wob, z), (3.9, 0.6 + wob, z), (3.89, 0.6 + wob, z), (3.86, 0.85 + wob, z), (3.79, 0.88 + wob, z), (3.73, 0.86 + wob, z)])
    K.loft(rings, M('blanket'))                                                            # a throw over the back
    # the floor lamp in the corner (pole to 1.48, the shade round the game's glow, open below)
    K.lathe((4.6, 0.0, 5.1), (0, 1, 0), [(0.0, 0.13), (0.015, 0.13), (0.03, 0.06), (0.035, 0.015)], 16, M('dark'))
    C(0.011, 1.45, (4.6, 0.76, 5.1), 'brass', sides=8, bev=0)
    K.lathe((4.6, 1.46, 5.1), (0, 1, 0), [(0.0, 0.2), (0.285, 0.13)], 18, M('shade'), cap0=False, cap1=False)
    # the window to the street (opening x 5.25..6.75, y 1.0..2.1, wall at z 5.5): iron frame, curtains, the sill and a plant
    iron_window(5.25, 6.75, 1.0, 2.1, 5.5, 'x', cols=4, rows=3)
    C(0.008, 2.4, (6.0, 2.17, 5.36), 'brass', axis=(1, 0, 0), sides=8, bev=0)
    curtain(4.88, 5.22, 0.86, 2.16, 5.375, 4)
    curtain(6.78, 7.12, 0.86, 2.16, 5.375, 4)
    B((1.8, 0.035, 0.16), (6.0, 0.9975, 5.39), 'concrete', bev=0.008)                      # the sill (granite-grey)
    K.lathe((5.5, 1.015, 5.4), (0, 1, 0), [(0.0, 0.05), (0.13, 0.07), (0.14, 0.072), (0.145, 0.065)], 12, M('ceramic'))
    for i in range(7):                                                                    # a sword plant: tall pointed blades
        a = i * 2.39; lean = 0.05 + 0.03 * (i % 3)
        bx, bz = 5.5 + 0.03 * math.cos(a), 5.4 + 0.03 * math.sin(a)
        tx, tz = bx + lean * math.cos(a), bz + lean * math.sin(a)
        hgt = 0.32 + 0.08 * ((i * 7) % 5) / 4
        K.loft([[(bx - 0.018 * math.sin(a), 1.14, bz + 0.018 * math.cos(a)), (bx + 0.018 * math.sin(a), 1.14, bz - 0.018 * math.cos(a)), (bx, 1.14, bz + 0.004)],
                [((bx + tx) / 2 - 0.022 * math.sin(a), 1.14 + hgt * 0.5, (bz + tz) / 2 + 0.022 * math.cos(a)), ((bx + tx) / 2 + 0.022 * math.sin(a), 1.14 + hgt * 0.5, (bz + tz) / 2 - 0.022 * math.cos(a)), ((bx + tx) / 2, 1.14 + hgt * 0.5, (bz + tz) / 2 + 0.005)],
                [(tx, 1.14 + hgt, tz), (tx + 0.001, 1.14 + hgt, tz), (tx, 1.14 + hgt, tz + 0.001)]], M('leaf'))
    # the coat rack by the door (x 6.75..7.25 at z 5.38) with a straw hat
    B((0.5, 0.08, 0.025), (7.0, 1.8, 5.3875), 'wood', bev=0.006)
    for x in (6.83, 7.0, 7.17):
        C(0.008, 0.07, (x, 1.79, 5.34), 'wood', axis=(0, 0.3, -1), sides=6, bev=0)
    K.lathe((7.0, 1.86, 5.33), (0, 0.2, -1), [(0.0, 0.17), (0.008, 0.17), (0.012, 0.09), (0.09, 0.075), (0.1, 0.06), (0.105, 0.0)], 16, M('straw'))
    # the father's fishing rod, leaning on the east wall, its reel and the tackle box
    tilt = math.atan2(0.3, 1.9)
    ax = Vector((math.sin(tilt), math.cos(tilt), 0.0))
    base = Vector((9.15, 1.0, 2.6)) - ax * 1.02
    K.lathe(tuple(base), tuple(ax), [(0.0, 0.016), (0.02, 0.02), (0.36, 0.018), (2.02, 0.005)], 7, M('wood'))
    K.lathe(tuple(base + ax * 0.05), tuple(ax), [(0.0, 0.026), (0.3, 0.024)], 10, M('woodl'))   # the cork grip
    for k, s in enumerate((0.62, 0.95, 1.25, 1.52, 1.76, 1.97)):
        p = base + ax * s - Vector((ax.y, -ax.x, 0)) * 0.018
        C(0.012 - k * 0.0012, 0.003, tuple(p), 'chrome', axis=tuple(ax), sides=8, bev=0)
    rc = base + ax * 0.46 - Vector((ax.y, -ax.x, 0)) * 0.05
    C(0.035, 0.04, tuple(rc), 'dark', axis=(0, 0, 1), sides=14, bev=0.004)
    C(0.03, 0.045, tuple(rc), 'steel', axis=(0, 0, 1), sides=14, bev=0.002)
    B((0.008, 0.06, 0.008), tuple(Vector(rc) + Vector((0, 0.02, 0.03))), 'steel', bev=0)
    B((0.012, 0.012, 0.03), tuple(Vector(rc) + Vector((0.005, 0.05, 0.03))), 'black', bev=0)
    B((0.44, 0.18, 0.26), (8.85, 0.09, 3.2), 'red', rot=(0, 0.2, 0), bev=0.01)            # the tackle box (y 0..0.2)
    B((0.45, 0.025, 0.27), (8.85, 0.19, 3.2), 'red', rot=(0, 0.2, 0), bev=0.006)
    B((0.2, 0.02, 0.025), (8.85, 0.215, 3.2), 'steel', rot=(0, 0.2, 0), bev=0.004)
    for s in (-1, 1):
        B((0.03, 0.04, 0.012), at((8.85, 0.16, 3.2), (0, 0.2, 0), (s * 0.12, 0, 0.133)), 'steel', rot=(0, 0.2, 0), bev=0.002)
    # the doorway to the bedroom (x 3.6, z 2.95..3.85, to 2.1): a lining and a casing on both faces
    for z in (2.95, 3.85):
        B((0.2, 2.1, 0.02), (3.6, 1.05, z + (0.01 if z < 3 else -0.01)), 'paintw', bev=0.003)
    B((0.2, 0.02, 0.9), (3.6, 2.09, 3.4), 'paintw', bev=0.003)
    for x, s in ((3.49, -1), (3.71, 1)):
        for z in (2.915, 3.885):
            B((0.016, 2.15, 0.07), (x, 1.075, z), 'paintw', bev=0.004)
        B((0.016, 0.07, 1.04), (x, 2.135, 3.4), 'paintw', bev=0.004)
    switch(3.7, 1.3, 2.75, '+x')
    switch(7.65, 1.3, 5.4, '-z')


# ======================================================================================================== the dining table and the bills
SHEETS = [(-0.3, -0.1, 0.4, 'A'), (-0.12, 0.1, -0.2, 'B'), (0.05, -0.15, 0.1, 'A'), (0.25, 0.08, -0.5, 'B'), (-0.35, 0.2, 0.9, 'B'), (0.32, -0.2, 0.7, 'A')]
TABLE = (5.4, 2.3)


def mesa_contas():
    tx, tz = TABLE
    # the table (1.1 x 0.8, top 0.75): yellow formica on a wooden frame, a steel edge band, turned legs
    B((1.1, 0.03, 0.8), (tx, 0.735, tz), 'formica', bev=0.004)
    for sz in (-1, 1):
        B((1.104, 0.026, 0.012), (tx, 0.736, tz + sz * 0.404), 'chrome', bev=0)
    for sx in (-1, 1):
        B((0.012, 0.026, 0.804), (tx + sx * 0.554, 0.736, tz), 'chrome', bev=0)
    B((0.96, 0.08, 0.02), (tx, 0.68, tz - 0.33), 'wood', bev=0.004)
    B((0.96, 0.08, 0.02), (tx, 0.68, tz + 0.33), 'wood', bev=0.004)
    B((0.02, 0.08, 0.62), (tx - 0.48, 0.68, tz), 'wood', bev=0.004)
    B((0.02, 0.08, 0.62), (tx + 0.48, 0.68, tz), 'wood', bev=0.004)
    for sx in (-1, 1):
        for sz in (-1, 1):
            K.lathe((tx + sx * 0.5, 0.0, tz + sz * 0.35), (0, 1, 0), [(0.0, 0.018), (0.03, 0.022), (0.08, 0.018), (0.5, 0.022), (0.56, 0.028), (0.6, 0.022), (0.72, 0.024)], 8, M('wood'))
    # the two chairs (one on the west, its back at x 4.27; one on the north, back at z 1.27)
    for (cx, cz, ry) in ((4.45, 2.3, math.pi / 2), (5.4, 1.45, 0.0)):
        P = lambda lx, ly, lz: at((cx, 0, cz), (0, ry, 0), (lx, ly, lz))
        B((0.4, 0.04, 0.4), P(0, 0.43, 0), 'wood', rot=(0, ry, 0), bev=0.006)
        B((0.38, 0.035, 0.38), P(0, 0.465, 0.005), 'vinyl', rot=(0, ry, 0), bev=0.012)
        for lx in (-0.17, 0.17):
            for lz in (-0.17, 0.17):
                B((0.035, 0.41, 0.035), P(lx, 0.205, lz), 'wood', rot=(0, ry, 0), bev=0.004)
            B((0.035, 0.48, 0.03), P(lx, 0.69, -0.18), 'wood', rot=(0, ry, 0), bev=0.004)
        B((0.38, 0.14, 0.025), P(0, 0.82, -0.18), 'wood', rot=(0, ry, 0), bev=0.006)
        B((0.34, 0.02, 0.02), P(0, 0.12, 0), 'wood', rot=(0, ry, 0), bev=0.003)
    # the bills: six sheets (scribbles, a coloured head on the bills), an envelope, a mug and a pen
    y0 = 0.7525
    for i, (dx, dz, ry, kind) in enumerate(SHEETS):
        B((0.2, 0.0015, 0.28), (tx + dx, y0 + 0.001 + i * 0.0025, tz + dz), 'paper' + kind, rot=(0, ry, 0), bev=0)
    B((0.24, 0.004, 0.12), (tx + 0.1, y0 + 0.021, tz + 0.2), 'envelope', rot=(0, 0.3, 0), bev=0)
    K.lathe((tx - 0.42, 0.75, tz - 0.28), (0, 1, 0), [(0.0, 0.026), (0.004, 0.03), (0.075, 0.033), (0.078, 0.031)], 14, M('vinyl'), cap1=False)
    K.lathe((tx - 0.42, 0.752, tz - 0.28), (0, 1, 0), [(0.0, 0.027), (0.068, 0.029)], 14, M('dark'), cap0=False)
    K.lathe((tx - 0.42 + 0.045, 0.79, tz - 0.28), (0, 0, 1), [(-0.006, 0.02), (0.006, 0.02)], 8, M('vinyl'))
    C(0.005, 0.14, (tx + 0.36, 0.758, tz + 0.28), 'blue', axis=(math.cos(0.5), 0, -math.sin(0.5)), sides=6, bev=0)


# ======================================================================================================== the door, the clock
def porta_madeira(w=0.95, h=2.1):
    """The house's front door: painted wooden jambs and a panelled leaf (node `folha`, hinge on the left, pivot at x -w/2)."""
    for sx in (-1, 1):
        B((0.068, h - 0.004, 0.26), (sx * (w / 2 + 0.03), (h - 0.004) / 2, 0), 'paintw', bev=0.006)
    B((w + 0.12, 0.054, 0.26), (0, h + 0.023, 0), 'paintw', bev=0.006)
    for sz in (-1, 1):                                                                    # the casings on both faces
        for sx in (-1, 1):
            B((0.07, h + 0.05, 0.015), (sx * (w / 2 + 0.06), (h + 0.05) / 2, sz * 0.1375), 'paintw', bev=0.004)
        B((w + 0.19, 0.07, 0.015), (0, h + 0.085, sz * 0.1375), 'paintw', bev=0.004)
    K.node = 'folha'
    lw, t = w - 0.02, 0.045
    for sx in (-1, 1):
        B((0.11, h - 0.02, t), (sx * (lw / 2 - 0.055), h / 2, 0), 'paintb', bev=0.005)
    for y, hh in ((h - 0.07, 0.12), (1.05, 0.14), (0.1, 0.18)):
        B((lw - 0.22, hh, t), (0, y, 0), 'paintb', bev=0.005)
    for (y0, y1) in ((0.19, 0.98), (1.12, h - 0.13)):                                    # the panels, set back
        B((lw - 0.24, y1 - y0, t - 0.016), (0, (y0 + y1) / 2, 0), 'paintb', bev=0.004)
    for sz in (-1, 1):
        C(0.028, 0.012, (lw / 2 - 0.08, 1.0, sz * 0.03), 'brass', axis=(0, 0, 1), sides=12, bev=0.003)
        C(0.024, 0.05, (lw / 2 - 0.08, 1.0, sz * 0.055), 'brass', axis=(0, 0, 1), sides=12, bev=0.006)
        B((0.012, 0.022, 0.004), (lw / 2 - 0.08, 0.93, sz * 0.0245), 'dark', bev=0)      # the keyhole
    K.node = ''


def porta_farmacia(w=1.1, h=2.1):
    """The pharmacy's glass door: bronze aluminium frame, a transom bar to the opening's top (2.2), the leaf (node `folha`); the
    glass is the game's own pane."""
    for sx in (-1, 1):
        B((0.068, h - 0.004, 0.26), (sx * (w / 2 + 0.03), (h - 0.004) / 2, 0), 'alu', bev=0.006)
    B((w + 0.12, 0.1, 0.26), (0, h + 0.046, 0), 'alu', bev=0.006)
    K.node = 'folha'
    lw = w - 0.02
    for sx in (-1, 1):
        B((0.06, h - 0.02, 0.045), (sx * (lw / 2 - 0.03), h / 2, 0), 'alu', bev=0.005)
    B((lw - 0.12, 0.08, 0.045), (0, h - 0.05, 0), 'alu', bev=0.005)
    B((lw - 0.12, 0.18, 0.045), (0, 0.1, 0), 'alu', bev=0.005)
    B((lw - 0.12, 0.05, 0.045), (0, 1.0, 0), 'alu', bev=0.005)                             # the push bar's rail
    for sz in (-1, 1):
        B((0.024, 0.45, 0.024), (lw / 2 - 0.09, 1.1, sz * 0.07), 'chrome', bev=0.004)
        for yy in (0.92, 1.28):
            B((0.016, 0.022, 0.05), (lw / 2 - 0.09, yy, sz * 0.045), 'chrome', bev=0.003)
    K.node = ''


def relogio_casa():
    """The kitchen clock: an orange plastic rim, a cream face (ticks, no digits). Face at z 0.034, like the game's; the hands are the game's."""
    prof = [(0.0, 0.168), (0.0, 0.186), (0.008, 0.192), (0.03, 0.19), (0.04, 0.18), (0.04, 0.172), (0.034, 0.168), (0.0, 0.168)]
    K.lathe((0, 2.4, 0), (0, 0, 1), prof, 36, K.mat((0.66, 0.36, 0.14), 'plastic'), cap0=False, cap1=False)
    C(0.17, 0.006, (0, 2.4, 0.031), 'cream', axis=(0, 0, 1), sides=36, bev=0)
    C(0.169, 0.026, (0, 2.4, 0.015), 'grey', axis=(0, 0, 1), sides=20, bev=0)
    C(0.006, 0.004, (0, 2.4, 0.036), 'dark', axis=(0, 0, 1), sides=8, bev=0)


def poste():
    """A street lamp: a tapered steel pole (inside the collider, 0.24 square), the arm toward the street (+z), the lamp's housing over
    the game's glow (0.26 x 0.4 at y 5.04)."""
    K.lathe((0, 0, 0), (0, 1, 0), [(0.0, 0.13), (0.02, 0.12), (0.04, 0.1), (0.5, 0.095), (5.2, 0.06), (5.22, 0.05)], 10, M('pole'))
    K.lathe((0, 5.1, 0), (0, 0, 1), [(0.0, 0.035), (0.95, 0.03), (1.0, 0.028)], 8, M('pole'))
    B((0.04, 0.3, 0.02), (0, 4.95, 0.12), 'pole', rot=(0.6, 0, 0), bev=0.004)
    K.lathe((0, 5.08, 1.05), (0, 1, 0), [(-0.03, 0.0), (-0.03, 0.2), (0.02, 0.24), (0.07, 0.17), (0.1, 0.05), (0.105, 0.0)], 14, M('grey'), squash=1.0)
    B((0.07, 0.07, 0.12), (0, 5.12, 0.84), 'grey', bev=0.01)
    B((0.24, 0.12, 0.16), (0, 2.6, -0.13), 'grey', bev=0.006)                              # a meter box on the pole
    C(0.004, 2.6, (0.05, 3.9, -0.08), 'dark', sides=5, bev=0)


# ======================================================================================================== the pharmacy (x 12.5..20.5)
def farmacia_balcao():
    # the counter (x 14.5..20.1, z 2.1..2.8; top 1.0..1.05 over x 14.45..20.15, z 2.05..2.85): wood carcass, formica top,
    # a showcase in the customer's face: seven open bays (y 0.38..0.94, 30 cm deep) lined in cream, boxes on a shelf. No glass:
    # the kit's glass paints dark and opaque, and the look has no real transparency, so the bays show what is in them.
    B((5.6, 0.1, 0.62), (17.3, 0.05, 2.45), 'dark', bev=0.004)
    B((5.6, 0.9, 0.36), (17.3, 0.55, 2.28), 'woodm', bev=0.01)                              # the clerk's half (z 2.10..2.46)
    B((5.6, 0.28, 0.30), (17.3, 0.24, 2.61), 'woodm', bev=0.006)                             # under the bays (to 0.38)
    B((5.6, 0.06, 0.30), (17.3, 0.97, 2.61), 'woodm', bev=0)                                 # over them (0.94..1.0)
    B((5.58, 0.56, 0.012), (17.3, 0.66, 2.466), 'formicaw', bev=0)                          # the bays' cream back
    B((5.58, 0.012, 0.29), (17.3, 0.386, 2.615), 'formicaw', bev=0)                          # and their floor
    B((5.7, 0.05, 0.8), (17.3, 1.025, 2.45), 'formicaw', bev=0.008)
    for i in range(8):                                                                      # the bays' sides (the ends close the counter)
        B((0.012, 0.556, 0.29), (min(max(14.5 + 0.8 * i, 14.506), 20.094), 0.66, 2.615), 'woodm' if i in (0, 7) else 'formicaw', bev=0)
    rs = np.random.RandomState(7)
    for i in range(7):
        x = 14.5 + 5.6 * (i + 0.5) / 7
        B((0.8 - 0.012, 0.016, 0.2), (x, 0.62, 2.6), 'shelf', bev=0)                          # its shelf, side to side
        for k in range(4):                                                                  # boxes on the shelf and on the floor
            for (yb, zb) in ((0.628, 2.62), (0.392, 2.58)):
                h = 0.07 + 0.05 * rs.rand(); w = 0.09 + 0.05 * rs.rand()
                B((w, h, 0.07 + 0.05 * rs.rand()), (x - 0.27 + k * 0.18, yb + h / 2, zb), ('box1', 'box2', 'box3', 'box4')[rs.randint(4)], bev=0)
    for i in range(8):
        x = 14.5 + 5.6 * i / 7
        B((0.05, 0.56, 0.03), (min(max(x, 14.525), 20.075), 0.66, 2.775), 'woodm', bev=0.004)
    B((5.6, 0.06, 0.03), (17.3, 0.94, 2.775), 'woodm', bev=0.004)
    B((5.6, 0.06, 0.03), (17.3, 0.38, 2.775), 'woodm', bev=0.004)
    for i in range(6):                                                                    # the clerk's side: drawers
        x = 14.5 + 5.6 * (i + 0.5) / 6
        B((5.6 / 6 - 0.02, 0.2, 0.018), (x, 0.84, 2.09), 'woodm', bev=0.004)
        B((0.1, 0.015, 0.02), (x, 0.84, 2.075), 'chrome', bev=0.003)
    # the register (on the counter at x 19.3), the bell, the coin dish, the mat where the bottle stands
    B((0.3, 0.07, 0.32), (19.3, 1.085, 2.5), 'cream', bev=0.012)
    B((0.28, 0.06, 0.18), (19.3, 1.14, 2.55), 'cream', rot=(0.25, 0, 0), bev=0.01)
    for r in range(3):
        for c in range(5):
            B((0.035, 0.01, 0.03), at((19.3, 1.17, 2.55), (0.25, 0, 0), (-0.1 + c * 0.05, 0.0, -0.04 + r * 0.04)), 'grey', rot=(0.25, 0, 0), bev=0.002)
    B((0.24, 0.1, 0.05), (19.3, 1.25, 2.4), 'cream', bev=0.01)
    B((0.2, 0.06, 0.006), (19.3, 1.26, 2.43), 'glass', bev=0)
    B((0.34, 0.03, 0.2), (19.3, 1.065, 2.76), 'cream', bev=0.006)
    K.lathe((15.1, 1.05, 2.6), (0, 1, 0), [(0.0, 0.05), (0.012, 0.05), (0.015, 0.03), (0.05, 0.028), (0.065, 0.012), (0.07, 0.0)], 14, M('brass'))
    C(0.004, 0.012, (15.1, 1.124, 2.6), 'brass', sides=6, bev=0)
    K.lathe((17.0, 1.05, 2.7), (0, 1, 0), [(0.0, 0.07), (0.006, 0.1), (0.014, 0.11), (0.016, 0.105)], 16, M('red'), cap1=False)
    B((0.16, 0.006, 0.16), (18.2, 1.053, 2.6), 'matcream', bev=0, skip=('-y',))   # (the 1998 mat's cream)
    # the waiting chair: a white plastic chair, its back to the east wall (seat at 0.45, x 19.85..20.4, z 4.75..5.25)
    B((0.44, 0.03, 0.44), (20.1, 0.445, 5.0), 'cream', bev=0.012)
    for lx in (-1, 1):
        for lz in (-1, 1):
            K.lathe((20.1 + lx * 0.2, 0.0, 5.0 + lz * 0.2), (lx * -0.08, 1, lz * -0.08), [(0.0, 0.018), (0.44, 0.024)], 6, M('cream'))
    for k in range(4):
        B((0.025, 0.42 - k * 0.02, 0.06), (20.32 + k * 0.004, 0.68, 4.83 + k * 0.113), 'cream', rot=(0, 0, -0.12), bev=0.008)
    B((0.03, 0.06, 0.44), (20.335, 0.9, 5.0), 'cream', rot=(0, 0, -0.12), bev=0.012)
    # the fluorescent fixtures over the glows (the game's tubes at y 2.895..2.945)
    for (x, z) in ((17.0, 2.9), (14.2, 3.6)):
        B((1.32, 0.045, 0.22), (x, 2.9725, z), 'enamel', bev=0.006)
        for sz in (-1, 1):
            B((1.32, 0.035, 0.012), (x, 2.93, z + sz * 0.1), 'enamel', bev=0)
        for sx in (-1, 1):
            B((0.03, 0.05, 0.12), (x + sx * 0.64, 2.92, z), 'dark', bev=0.004)
    # the pharmacy's windows (iron-free: bronze aluminium) and the posters with the cross (pictograms) on the east wall
    for (a, b, s, t) in ((12.95, 14.45, 0.9, 2.3), (18.45, 20.15, 0.9, 2.3)):
        iron_window(a, b, s, t, 5.5, 'x', cols=2, rows=1, mat='alu', depth=0.05)
        B((b - a + 0.02, 0.03, 0.16), ((a + b) / 2, s - 0.012, 5.33), 'formicaw', bev=0.006)   # (3 mm over the reveal's sill)
    for z in (2.4, 3.2):
        B((0.006, 0.75, 0.5), (20.397, 1.7, z), 'paperA', bev=0)
    switch(16.0, 1.3, 5.4, '-z')


def farmacia_estantes():
    rs = np.random.RandomState(1998)
    boxes = ('box1', 'box2', 'box3', 'box4', 'cardboard')
    # behind the counter: the wall unit (x 13.9..20.1, z .1..0.46, to 2.2), four boards, boxes and bottles
    B((6.2, 2.2, 0.03), (17.0, 1.1, 0.115), 'wood', bev=0.006)
    for x in (13.92, 15.97, 18.03, 20.08):
        B((0.04, 2.2, 0.36), (x, 1.1, 0.28), 'wood', bev=0.006)
    B((6.24, 0.08, 0.4), (17.0, 2.24, 0.29), 'wood', bev=0.008)
    B((6.2, 0.1, 0.34), (17.0, 0.05, 0.29), 'dark', bev=0.004)
    for y in (0.5, 0.95, 1.4, 1.85):
        B((6.0, 0.04, 0.36), (17.0, y, 0.28), 'shelf', bev=0.004)
        B((6.0, 0.03, 0.01), (17.0, y + 0.005, 0.465), 'cream', bev=0)                    # a price strip, blank
        x = 13.96
        while x < 20.0:
            wdt = 0.1 + rs.rand() * 0.14; hgt = 0.14 + rs.rand() * 0.2
            if x + wdt > 20.04:
                break
            kind = rs.rand()
            if kind < 0.18:
                C(0.03, hgt * 0.7, (x + 0.035, y + 0.02 + hgt * 0.35, 0.3), ('cream', 'blue', 'ceramic')[rs.randint(3)], sides=7, bev=0)
                x += 0.08
            else:
                B((wdt, hgt, 0.2), (x + wdt / 2, y + 0.02 + hgt / 2, 0.3), boxes[rs.randint(5)], bev=0, skip=('-z', '-y'))
                x += wdt + 0.015 + rs.rand() * 0.02
    # the gondola (x 18..20, z 4.35..4.75): a steel unit, four shelves, cartons on both faces
    B((2.0, 0.08, 0.42), (19.0, 0.04, 4.55), 'dark', bev=0.004)
    B((1.96, 1.35, 0.02), (19.0, 0.74, 4.55), 'shelf', bev=0.004)
    for sx in (-1, 1):
        B((0.03, 1.45, 0.42), (19.0 + sx * 0.985, 0.725, 4.55), 'shelf', bev=0.006)
    for y in (0.35, 0.7, 1.05, 1.4):
        B((1.94, 0.025, 0.42), (19.0, y, 4.55), 'shelf', bev=0.004)
        if y > 1.3:
            continue
        for face in (-1, 1):
            x = 18.05
            while x < 19.9:
                wdt = 0.09 + rs.rand() * 0.13; hgt = 0.16 + rs.rand() * 0.1
                if x + wdt > 19.95:
                    break
                B((wdt, hgt, 0.17), (x + wdt / 2, y + 0.0125 + hgt / 2, 4.55 + face * 0.1), boxes[rs.randint(5)], bev=0, skip=('-y',))
                x += wdt + 0.02
    # the battery shelf on the west wall: the pegboard (face at x 12.63, where the cards hang), two shelves, boxes
    B((0.04, 1.5, 1.8), (12.61, 1.4, 4.0), 'paintw', bev=0.004)
    for z in (3.09, 4.91):
        B((0.06, 1.54, 0.03), (12.6, 1.4, z), 'wood', bev=0.004)
    for y in (0.64, 2.16):
        B((0.06, 0.03, 1.85), (12.6, y, 4.0), 'wood', bev=0.004)
    B((0.5, 0.04, 1.9), (12.8, 0.6, 4.0), 'woodm', bev=0.005)
    B((0.4, 0.04, 1.9), (12.75, 0.3, 4.0), 'woodm', bev=0.005)
    for z in (3.1, 4.9):
        B((0.4, 0.58, 0.03), (12.75, 0.29, z), 'woodm', bev=0.004)
    for i in range(6):
        B((0.24, 0.2 + rs.rand() * 0.06, 0.22), (12.82, 0.32 + 0.12, 3.2 + i * 0.3), boxes[i % 5], bev=0, skip=('-y',))
        B((0.24, 0.12, 0.25), (12.8, 0.62 + 0.06, 3.15 + i * 0.3), boxes[(i + 2) % 5], bev=0, skip=('-y',))


# ======================================================================================================== the street's details
def rua_detalhes():
    # the pharmacy's sign box (x 12.2..20.8, y 3.0..3.8, front z 5.76): dark red sheet metal, a frame; the crosses are the game's glows
    B((8.6, 0.792, 0.26), (16.5, 3.404, 5.62), 'sign', bev=0.012)                    # (4 mm over the eave's underside)
    for y in (3.015, 3.785):
        B((8.62, 0.03, 0.02), (16.5, y, 5.75), 'steel', bev=0.004)
    for x in (12.215, 20.785):
        B((0.03, 0.8, 0.02), (x, 3.4, 5.75), 'steel', bev=0.004)
    # the awning over the door: a striped canvas on a frame, a scalloped valance, and its two posts
    a0 = (0.18, 0, 0)
    B((4.2, 0.02, 1.0), (16.5, 2.5, 6.0), 'awning', rot=a0, bev=0.004)
    front = at((16.5, 2.5, 6.0), a0, (0, 0, 0.5))
    B((4.2, 0.18, 0.012), (16.5, front[1] - 0.09, front[2] + 0.006), 'awning', bev=0)
    for sx in (-1, 1):
        K.loft([[at((16.5, 2.5, 6.0), a0, (sx * 2.1, 0.0, -0.5)), at((16.5, 2.5, 6.0), a0, (sx * 2.1, 0.0, 0.5)), (16.5 + sx * 2.1, front[1] - 0.18, front[2])],
                [at((16.5, 2.5, 6.0), a0, (sx * 2.1 - sx * 0.012, 0.0, -0.5)), at((16.5, 2.5, 6.0), a0, (sx * 2.1 - sx * 0.012, 0.0, 0.5)), (16.5 + sx * 2.088, front[1] - 0.18, front[2])]], M('awning'))
    for x in (14.45, 18.55):
        B((0.05, 2.45, 0.05), (x, 1.225, 6.45), 'steel', bev=0.006)
        B((0.1, 0.02, 0.1), (x, 0.01, 6.45), 'steel', bev=0.004)
    # the house: an electricity meter box by the door, the number plate (three dots), the step
    B((0.34, 0.5, 0.16), (9.05, 1.35, 5.68), 'grey', bev=0.01)
    B((0.24, 0.18, 0.01), (9.05, 1.45, 5.765), 'glass', bev=0)
    C(0.012, 1.0, (9.12, 0.6, 5.64), 'dark', sides=6, bev=0)
    B((0.3, 0.12, 0.012), (8.2, 2.4, 5.606), 'cream', bev=0.003)
    for dx in (-0.08, 0, 0.08):
        C(0.022, 0.006, (8.2 + dx, 2.4, 5.615), 'dark', axis=(0, 0, 1), sides=10, bev=0)
    # the neighbours across the street (front z 13.5): window grilles and sills, the door's surround, the eave's fascia
    for x in (-2.0, 4.0, 14.0, 20.0):
        for k in range(5):
            B((0.016, 0.9, 0.016), (x - 0.36 + k * 0.18, 1.9, 13.43), 'paintg' if x < 10 else 'dark', bev=0)
        for y in (1.47, 2.33):
            B((0.96, 0.03, 0.03), (x, y, 13.43), 'paintg' if x < 10 else 'dark', bev=0.004)
        B((1.06, 0.04, 0.1), (x, 1.43, 13.45), 'concrete', bev=0.006)
    for (x0, x1, y0, y1) in ((8.0, 9.0, 1.43, 2.37),):                                    # the lit window's frame (its glow is the game's)
        B((x1 - x0 + 0.1, 0.04, 0.1), ((x0 + x1) / 2, y0, 13.45), 'concrete', bev=0.006)
        for x in (x0 - 0.02, x1 + 0.02):
            B((0.04, y1 - y0, 0.04), (x, (y0 + y1) / 2, 13.47), 'paintw', bev=0.004)
        B((x1 - x0 + 0.08, 0.04, 0.04), ((x0 + x1) / 2, y1, 13.47), 'paintw', bev=0.004)
    for x in (0.46, 1.54):
        B((0.08, 2.18, 0.05), (x, 1.09, 13.465), 'paintw', bev=0.006)
    B((1.16, 0.08, 0.05), (1.0, 2.14, 13.465), 'paintw', bev=0.006)
    B((1.2, 0.1, 0.3), (1.0, 0.05, 13.35), 'concrete', bev=0.008)
    B((34.0, 0.3, 0.02), (10.0, 3.7, 13.14), 'paintw', bev=0.004)
    # the hedges closing the street's ends (x -8.2..-6.6 and 26.6..28.2, z 5.3..13.9, 2.2 high): lumps of leaves
    for xc in (-7.4, 27.4):
        rsh = np.random.RandomState(int(abs(xc) * 10))
        B((1.5, 2.0, 8.5), (xc, 1.0, 9.6), 'hedge', bev=0.12)
        for k in range(14):
            z = 5.6 + rsh.rand() * 7.9; y = 0.5 + rsh.rand() * 1.6; s = 0.4 + rsh.rand() * 0.35
            B((min(s, 0.6), s, s * 1.3), (xc + (0.55 if rsh.rand() < 0.5 else -0.55) * (0.8 + rsh.rand() * 0.25), min(y, 2.2 - s / 2), z), 'hedge', rot=(0, rsh.rand(), 0), bev=0.1)
    # the bin by the house (a painted drum on the sidewalk) and the fruit crate by the fence
    K.lathe((1.2, 0.0, 6.4), (0, 1, 0), [(0.0, 0.19), (0.02, 0.2), (0.22, 0.21), (0.24, 0.215), (0.26, 0.21), (0.46, 0.215), (0.48, 0.22), (0.5, 0.215), (0.68, 0.22), (0.7, 0.225)], 16, M('drum'), cap1=False)
    K.lathe((1.2, 0.04, 6.4), (0, 1, 0), [(0.0, 0.2), (0.6, 0.212)], 16, M('dark'), cap0=False, cap1=True)
    B((0.44, 0.03, 0.03), (1.2, 0.71, 6.4), 'steel', bev=0.004)
    for y in (0.04, 0.2, 0.36):
        for sz in (-1, 1):
            B((0.4, 0.08, 0.012), (9.6, y + 0.04, 6.3 + sz * 0.144), 'woodl', bev=0.002)
        for sx in (-1, 1):
            B((0.012, 0.08, 0.3), (9.6 + sx * 0.194, y + 0.04, 6.3), 'woodl', bev=0.002)
    for sx in (-1, 1):
        for sz in (-1, 1):
            B((0.025, 0.5, 0.025), (9.6 + sx * 0.185, 0.25, 6.3 + sz * 0.135), 'woodl', bev=0.003)
    # the fence walls' caps (the walls are the facade's)
    for (z, w) in ((5.4, 0.2), (0.0, 0.2)):
        B((3.04, 0.05, w + 0.06), (11.0, 2.225, z), 'concrete', bev=0.008)


# ======================================================================================================== the details
def hsh(a, b, seed=0):
    h = (np.asarray(a, np.int64) * 374761393 + np.asarray(b, np.int64) * 668265263 + seed * 974711) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1103515245) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFF) / 65535.0


def scribbles(c, mask, L0, L1, pitch=0.011, half0=0.14, half1=0.1, top=0.02, seed=1):
    """Rows of scribble (never letters) on a sheet: L0 along its height, L1 across; each row a run of strokes of its own length."""
    row = np.floor((L0 + half0 - top) / pitch).astype(np.int64)
    inrow = (np.abs(((L0 + half0 - top) / pitch) % 1.0 - 0.5) < 0.12)
    ln = 0.3 + 0.65 * hsh(row, c.piece, seed)
    u = (L1 + half1) / (2 * half1)
    stroke = smooth(0.15, 0.6, vnoise(L1 * 900.0, row * 3.1, c.piece * 1.7, seed + 5))
    on = mask & inrow & (u > 0.1) & (u < 0.1 + 0.8 * ln) & (L0 + half0 > top + 0.01) & (L0 < half0 - 0.02) & (stroke > 0.3)
    c.col = mix(c.col, np.array((0.22, 0.22, 0.30)), on * 0.75)


def details_quarto(c):
    x, y, z, N, L = c.x, c.y, c.z, c.N, c.L
    rug = c.mat_is(M('rug')) & (N[:, 1] > 0.9)
    u, v = (x - 1.45) / 1.5, (z - 2.5) / 1.0
    border = (np.minimum(np.minimum(u, 1 - u) * 1.5, np.minimum(v, 1 - v)) < 0.08)
    diam = (np.abs(np.abs(u - 0.5) * 1.5 + np.abs(v - 0.5)) % 0.18) < 0.05
    c.col = mix(c.col, np.array((0.70, 0.56, 0.36)), rug * border * 0.8)
    c.col = mix(c.col, np.array((0.22, 0.14, 0.10)), rug * (~border) * diam * 0.7)
    bl = c.mat_is(M('blanket'))
    plaid = np.maximum(line(np.sin(x * 42.0), 0.12), line(np.sin(z * 42.0), 0.12))                # a woven plaid, thin and faded
    c.col = mix(c.col, c.col * 0.72 + np.array((0.16, 0.12, 0.06)), bl * plaid * 0.45)
    face = c.mat_is(M('cream')) & (N[:, 2] > 0.9) & (y > 0.52) & (y < 0.6) & (x < 1.86)
    r = np.hypot(x - 1.82, y - 0.555)
    ang = np.arctan2(x - 1.82, y - 0.555)
    c.col = mix(c.col, np.array((0.1, 0.08, 0.07)), face * (line(np.sin(ang * 6), 0.25) * (r > 0.021) * (r < 0.027) + line(r - 0.0, 0.004) * 0) )
    c.col = mix(c.col, np.array((0.1, 0.08, 0.07)), face * ((np.abs(x - 1.82) < 0.0015) & (y > 0.555) & (y < 0.575)))
    c.col = mix(c.col, np.array((0.1, 0.08, 0.07)), face * ((np.abs(y - 0.555) < 0.0015) & (x > 1.82) & (x < 1.835)))


def details_cozinha(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    en = c.mat_is(M('enamel'))
    # rust where the enamel is chipped low on the stove and round the fridge's foot
    rust = smooth(0.62, 0.8, fbm(c.P, 22.0, 3, 811)) * (1 - smooth(0.08, 0.35, y))
    c.col = mix(c.col, np.array((0.36, 0.2, 0.1)), en * rust * 0.7)
    # the stove's top: grease round the burners, a burnt ring
    top = en & (N[:, 1] > 0.9) & (y > 0.9) & (y < 0.93)
    g = smooth(0.4, 0.8, fbm(c.P, 14.0, 3, 813))
    c.col = mix(c.col, np.array((0.34, 0.26, 0.16)), top * g * 0.5)
    # the fridge: a rubber gasket's line round each door, finger marks by the levers
    fr = en & (N[:, 2] > 0.9) & (z > 0.75) & (x > 8.33)
    gas = (np.abs(np.abs(x - 8.7) - 0.33) < 0.006) | (np.abs(y - 0.095) < 0.005) | (np.abs(y - 1.165) < 0.004) | (np.abs(y - 1.195) < 0.004) | (np.abs(y - 1.675) < 0.005)
    c.col = mix(c.col, c.col * 0.55, fr * gas * 0.7)
    c.col = mix(c.col, c.col * 0.78, fr * (np.abs(x - 8.47) < 0.07) * smooth(0.5, 0.8, fbm(c.P, 30.0, 2, 815)) * 0.6)
    # the knobs' notch, the oven window's grease
    gl = c.mat_is(M('glass'))
    c.col = mix(c.col, np.array((0.2, 0.14, 0.08)), gl * smooth(0.3, 0.8, fbm(c.P, 18.0, 2, 817)) * 0.5)
    st = c.mat_is(M('steel')) & (N[:, 1] > 0.9)
    c.col = mix(c.col, c.col * 0.6, st * (np.hypot(x - 7.1, z - 0.4) < 0.025) * (y < 0.8))     # the drain


def details_sala(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    up = c.mat_is(M('upholst'))
    c.col = mix(c.col, c.col * 0.72, up * (y > 0.35) * (y < 0.44) * (x > 3.95) * smooth(0.4, 0.8, fbm(c.P, 7.0, 2, 821)) * 0.6)   # the seat worn dark
    c.col = mix(c.col, c.col * 1.15, up * smooth(0.7, 0.85, fbm(c.P, 25.0, 2, 822)) * 0.4)                              # pilling
    pb = c.mat_is(M('blue')) & (y > 0.26) & (y < 0.31)
    c.col = mix(c.col, np.array((0.76, 0.7, 0.5)), pb * (N[:, 1] > 0.9) * (np.abs(z - 0.92) < 0.02))    # the book's band
    wood = c.mat_is(M('wood')) & (N[:, 1] > 0.9) & (y > 0.69) & (y < 0.71)
    c.col = mix(c.col, c.col * 0.7, wood * (np.hypot(x - 3.82, z - 1.1) < 0.035) * (np.hypot(x - 3.82, z - 1.1) > 0.028))   # a glass's ring


def details_mesa(c):
    x, y, z, N, L = c.x, c.y, c.z, c.N, c.L
    fm = c.mat_is(M('formica')) & (N[:, 1] > 0.9)
    marble = vnoise(x * 18 + 3 * vnoise(x * 4, z * 4, 0, 831), z * 18, 0, 832)
    c.col = mix(c.col, c.col * 0.82, fm * smooth(0.55, 0.7, marble) * 0.6)
    c.col = mix(c.col, c.col * 1.08, fm * smooth(0.0, 0.3, 0.4 - np.abs(z - 2.3)) * smooth(0.5, 0.8, fbm(c.P, 5.0, 2, 833)) * 0.5)
    for kind, seed in (('A', 1), ('B', 2)):
        sh = c.mat_is(M('paper' + kind)) & (N[:, 1] > 0.9)
        if not sh.any():
            continue
        if kind == 'B':                                                                    # a bill: a coloured head and a box at the foot
            c.col = mix(c.col, np.array((0.55, 0.22, 0.16)), sh * (L[:, 0] > 0.115) * 0.85)
            c.col = mix(c.col, np.array((0.55, 0.22, 0.16)), sh * (L[:, 0] < -0.105) * (L[:, 0] > -0.125) * (L[:, 1] > 0.02) * (L[:, 1] < 0.08) * 0.8)
            scribbles(c, sh, L[:, 0], L[:, 1], top=0.035, seed=seed)
        else:
            scribbles(c, sh, L[:, 0], L[:, 1], top=0.02, seed=seed)
        c.col = mix(c.col, c.col * 0.9, sh * smooth(0.6, 0.9, fbm(c.P, 40.0, 2, 834 + seed)) * 0.5)
    env = c.mat_is(M('envelope')) & (N[:, 1] > 0.9)
    c.col = mix(c.col, c.col * 0.7, env * line(np.abs(L[:, 1]) * 2.0 - (0.06 - np.abs(L[:, 0]) * 0.5), 0.004))
    c.col = mix(c.col, np.array((0.5, 0.2, 0.15)), env * (L[:, 0] > 0.08) * (L[:, 0] < 0.105) * (L[:, 1] > 0.02) * (L[:, 1] < 0.045) * 0.8)


def details_farmacia(c):
    x, y, z, N, L = c.x, c.y, c.z, c.N, c.L
    # the boxes' faces: a coloured band and a pictogram (a cross, a drop, a pill), never a word
    bx = (c.mat_is(M('box1')) | c.mat_is(M('box2')) | c.mat_is(M('box3')) | c.mat_is(M('box4'))) & (np.abs(N[:, 1]) < 0.3)
    pal = np.array([(0.62, 0.2, 0.16), (0.2, 0.36, 0.56), (0.24, 0.48, 0.3), (0.7, 0.52, 0.18)])
    band = pal[(c.piece % 4)]
    c.col = mix(c.col, band, bx * (np.abs(L[:, 1]) < 0.022) * 0.85)
    cross = (np.abs(L[:, 0]) < 0.012) & (np.abs(L[:, 1] - 0.045) < 0.03) | (np.abs(L[:, 0]) < 0.03) & (np.abs(L[:, 1] - 0.045) < 0.012)
    c.col = mix(c.col, band, bx * cross * (c.piece % 3 == 0) * 0.8)
    c.col = mix(c.col, band, bx * (np.hypot(L[:, 0], L[:, 1] - 0.045) < 0.018) * (c.piece % 3 == 1) * 0.8)
    # the posters on the east wall: a cross on cream (as the game's), a border
    po = c.mat_is(M('paperA')) & (N[:, 0] < -0.9)
    u, v = z - np.where(z > 2.8, 3.2, 2.4), y - 1.7
    pc = ((np.abs(u) < 0.05) & (np.abs(v - 0.08) < 0.17)) | ((np.abs(u) < 0.15) & (np.abs(v - 0.08) < 0.05))
    c.col = mix(c.col, np.array((0.56, 0.24, 0.17)), po * pc * 0.9)
    c.col = mix(c.col, np.array((0.48, 0.36, 0.22)), po * ((np.abs(u) > 0.23) | (np.abs(v) > 0.355)) * 0.8)
    c.col = mix(c.col, np.array((0.4, 0.36, 0.3)), po * (v < -0.17) * (np.abs(((v + 0.3) / 0.03) % 1 - 0.5) < 0.15) * (np.abs(u) < 0.17) * 0.7)
    # the pegboard's holes
    pg = c.mat_is(M('paintw')) & (N[:, 0] > 0.9) & (x > 12.62)
    hz = (z * 40.0) % 1.0 - 0.5; hy = (y * 40.0) % 1.0 - 0.5
    c.col = mix(c.col, c.col * 0.3, pg * (1 - smooth(0.12, 0.2, np.sqrt(hz * hz + hy * hy))) * 0.85)
    # the counter's formica top: rubbed in front, a worn patch where the bottle and the change go
    ft = c.mat_is(M('formicaw')) & (N[:, 1] > 0.9) & (y > 1.04)
    c.col = mix(c.col, c.col * 0.88, ft * smooth(2.5, 2.8, z) * smooth(0.4, 0.8, fbm(c.P, 4.0, 2, 841)) * 0.6)


def details_rua(c):
    x, y, z, N, L = c.x, c.y, c.z, c.N, c.L
    aw = c.mat_is(M('awning'))
    stripe = (np.floor((x - 14.4) / 0.25) % 2 == 0)
    c.col = mix(c.col, np.array((0.44, 0.22, 0.14)), aw * stripe * 0.85)
    sg = c.mat_is(M('sign')) & (N[:, 2] > 0.9)
    c.col = mix(c.col, c.col * 0.6 + np.array((0.1, 0.06, 0.04)), sg * smooth(0.55, 0.8, fbm(c.P, 6.0, 3, 851)) * 0.6)   # rust runs
    hd = c.mat_is(M('hedge'))
    leaves = vnoise(x * 60, y * 60, z * 60, 852)
    c.col = mix(c.col, c.col * 1.5 + np.array((0.03, 0.05, 0.0)), hd * smooth(0.6, 0.8, leaves) * 0.7)
    c.col = mix(c.col, c.col * 0.45, hd * smooth(0.65, 0.35, vnoise(x * 25, y * 25, z * 25, 853)) * 0.6)
    gl = c.mat_is(M('glass'))
    c.col = mix(c.col, np.array((0.12, 0.12, 0.1)), gl * 0.4)


def details_poste(c):
    y = c.y
    c.col = mix(c.col, c.col * 0.6 + np.array((0.14, 0.08, 0.04)), c.mat_is(M('pole')) * smooth(0.6, 0.85, fbm(c.P * np.array((3, 0.3, 3)), 8.0, 3, 861)) * 0.6)
    c.col = mix(c.col, c.col * 0.7, c.mat_is(M('pole')) * (1 - smooth(0.0, 0.5, y)) * 0.5)


def details_porta(c):
    x, y, z, N = c.x, c.y, c.z, c.N
    c.col = mix(c.col, c.col * 0.72, (np.abs(x - 0.32) < 0.12) * (y > 0.85) * (y < 1.2) * smooth(0.45, 0.8, fbm(c.P, 20.0, 2, 871)) * 0.6)   # hands by the knob
    c.col = mix(c.col, c.col * 0.7, (y < 0.25) * smooth(0.5, 0.8, fbm(c.P, 14.0, 2, 872)) * 0.6)                                       # kicked


def details_clock(c):
    x, y, N = c.x, c.y, c.N
    f = c.mat_is(M('cream')) & (N[:, 2] > 0.9)
    u, v = x, y - 2.4
    r = np.sqrt(u * u + v * v); a = np.arctan2(u, v)
    k = np.round(a / (math.pi / 6)); da = a - k * (math.pi / 6)
    tick = line(da * r, 0.008) * smooth(0.125, 0.13, r) * (1 - smooth(0.152, 0.156, r))
    c.col = mix(c.col, np.array((0.12, 0.08, 0.06)), f * tick)
    c.col = mix(c.col, c.col * 0.85, f * smooth(0.14, 0.17, r) * 0.4)


# ======================================================================================================== the list
def room(x0, z0, x1, z1, h):
    """The six faces of a room (inner faces), to close the furniture's sky for the occlusion."""
    V = [(x0, 0, z0), (x1, 0, z0), (x1, h, z0), (x0, h, z0), (x0, 0, z1), (x1, 0, z1), (x1, h, z1), (x0, h, z1)]
    F = [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (3, 2, 6, 7), (0, 3, 7, 4), (1, 5, 6, 2)]
    return (V, F)


FLOOR = ([(-3, 0, -3), (3, 0, -3), (3, 0, 3), (-3, 0, 3)], [(3, 2, 1, 0)])


def wall_behind(z):
    return ([(-4, -1, z), (4, -1, z), (4, 4, z), (-4, 4, z)], [(0, 1, 2, 3)])


QUARTO = room(0.1, 0.1, 3.5, 5.4, 2.6)
COZINHA = room(3.7, 0.1, 9.3, 5.4, 2.6)
FARMACIA = room(12.6, 0.1, 20.4, 5.4, 3.0)
STREET = ([(-40, 0, -30), (60, 0, -30), (60, 0, 20), (-40, 0, 20)], [(3, 2, 1, 0)])
DARK = (0.14, 0.12, 0.1)          # what a chipped enamel or paint shows under it: the iron, the old wood

SPECS = {
    'quarto-moveis': dict(build=quarto_moveis, tex=1024, env=[QUARTO], details=details_quarto, far=0.7, inside=True, under=DARK),
    'cozinha-moveis': dict(build=cozinha_moveis, tex=1024, env=[COZINHA], details=details_cozinha, far=0.7, inside=True, under=DARK),
    'sala-moveis': dict(build=sala_moveis, tex=1024, env=[COZINHA, QUARTO], details=details_sala, far=0.7, inside=True, under=DARK,
                        nodes={'fone': (3.95, 0.81, 0.93)}),
    'mesa-contas': dict(build=mesa_contas, tex=1024, env=[COZINHA], details=details_mesa, far=0.6, inside=True, reach=0.04, under=DARK),
    'farmacia-balcao': dict(build=farmacia_balcao, tex=1024, env=[FARMACIA], details=details_farmacia, far=0.7, inside=True, under=DARK),
    'farmacia-estantes': dict(build=farmacia_estantes, tex=1024, env=[FARMACIA], details=details_farmacia, far=0.6, inside=True, reach=0.04, under=DARK),
    'rua-detalhes': dict(build=rua_detalhes, tex=1024, env=[STREET], details=details_rua, far=0.8, inside=True, under=DARK, angle=50.0),
    'porta-madeira': dict(build=porta_madeira, tex=512, env=[FLOOR], details=details_porta, nodes={'folha': (-0.475, 0, 0)}, far=0.5, under=DARK),
    'porta-farmacia': dict(build=porta_farmacia, tex=512, env=[FLOOR], nodes={'folha': (-0.55, 0, 0)}, far=0.5),
    'relogio': dict(build=relogio_casa, tex=256, env=[wall_behind(0.0)], details=details_clock, floor=False, reach=0.02, far=0.2),
    'poste': dict(build=poste, tex=512, env=[FLOOR], details=details_poste, far=0.5),
}


def _world(which):
    def bake(out, game, kits, specs, **io):
        import shell
        return shell.bake(which, out, game, kits, specs, **io)
    return bake


WORLD = {'interior': _world('interior'), 'farmacia': _world('farmacia'), 'rua': _world('rua')}
