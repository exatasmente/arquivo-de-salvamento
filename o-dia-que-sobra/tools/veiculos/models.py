"""The vehicles' models (stage 4, part 3): the three car styles (sedan, hatch, perua), the box truck and the delivery bike, one
builder each, in the frame of src/models/car.js and src/models/moto.js (metres; x to the vehicle's left, the driver's side, y up,
z its front; the origin on the ground under its middle). Generic shapes of no real make or model: boxy late-nineties lines, no badge,
no logo, blank plates.

What the game leans on keeps its size and place (car.js): the length and width of each style (traffic.js plans paths, bays and lot
spaces with them), the wheels' centres and radius (the wheels are loose groups the game turns), the roof under size.h, the driver's
seat inside the cabin, the lamps' glow planes (the model's lenses sit just behind them), the side face where the fuel cap sits
(x = +-W/2 at the cap's height and place: the cap is a node that rides the game's cap) and the door's hinge.

Every model is one atlas and its nodes; the game gives each node its material (src/models/veiculos/):
  - '<name>' (the model itself): what is never painted in the body's colour (bumpers, lamps, grille, trim, plates, the truck's box);
  - 'carroceria': the painted body, textured in a light neutral the game multiplies by the car's colour (one shared material per
    colour); the underside and the arches are painted dark, so they stay dark whatever the colour;
  - 'vidro': the glass (the car with dark glass takes a darker material);
  - 'roda': one wheel, in the frame of the game's wheel group (the game puts one on each group, turned on the right-hand side);
  - 'porta', 'porta-resto', 'porta-vidro': the driver's door, in the frame of its hinge;
  - 'tampa': the fuel flap, in the frame of the game's flap pivot; 'bocal': its rim and the filler, in the frame of the tank cap
    (both drawn for a cap on the left; the game turns them for the right);
  - 'musgo': moss, leaves and dust that only the abandoned cars wear.
The nodes that move or only some cars wear are built away from the body (up in the air), so their occlusion never darkens it.

SPECS: name -> { build, tex, env, nodes, details, ... } (tools/models/bake.py). Every name is a .glb in assets/veiculos/."""
import math
from mathutils import Vector
from paint import line, rect, rrect, disc
from atlas import smooth, vnoise, fbm, mix
import numpy as np

K = None
OFF = Vector((0, 0, 0))     # where the pieces of the current node are built (a node away from the body)


def begin(kit):
    global K
    K = kit


def at(c):
    return tuple(Vector(c) + OFF)


def node(name, off=(0, 0, 0)):
    global OFF
    K.node = name
    OFF = Vector(off)


# ---- materials --------------------------------------------------------------------------------------------------------
def M(name):
    return {
        'paint': K.mat((0.88, 0.88, 0.87), 'paint'),          # the body: neutral, the game multiplies it by the car's colour
        'bumper': K.mat((0.17, 0.17, 0.18), 'plastic'),
        'trim': K.mat((0.07, 0.07, 0.075), 'plastic'),
        'grille': K.mat((0.06, 0.06, 0.065), 'plastic'),
        'chrome': K.mat((0.66, 0.66, 0.64), 'chrome'),
        'lens': K.mat((0.80, 0.80, 0.76), 'glass'),           # the headlamps' lens (the glow plane sits just in front)
        'tail': K.mat((0.55, 0.10, 0.07), 'glass'),
        'glass': K.mat((0.12, 0.14, 0.16), 'glass'),
        'rubber': K.mat((0.085, 0.085, 0.09), 'rubber'),
        'rim': K.mat((0.56, 0.57, 0.56), 'steel'),
        'hub': K.mat((0.66, 0.66, 0.64), 'plastic'),
        'plate': K.mat((0.80, 0.77, 0.66), 'plastic'),
        'liner': K.mat((0.05, 0.05, 0.05), 'rubber'),
        'steel': K.mat((0.40, 0.41, 0.41), 'steel'),
        'alu': K.mat((0.64, 0.64, 0.62), 'alu'),
        'box': K.mat((0.80, 0.78, 0.70), 'paint'),            # the truck's cargo box (the game's #d4d0c0)
        'moss': K.mat((0.25, 0.30, 0.14), 'rubber'),
        'leaf': K.mat((0.40, 0.28, 0.13), 'plain'),
        'dust': K.mat((0.52, 0.48, 0.40), 'plain'),
        'frame': K.mat((0.12, 0.12, 0.13), 'enamel'),
        'engine': K.mat((0.42, 0.43, 0.42), 'steel'),
        'seat': K.mat((0.10, 0.10, 0.10), 'rubber'),
        'crate': K.mat((0.44, 0.45, 0.40), 'plastic'),        # the delivery box (the game's #6a6e62), blank
        'amber': K.mat((0.75, 0.45, 0.10), 'glass'),
    }[name]


# ---- shapes -------------------------------------------------------------------------------------------------------------
def box(size, c, mat, rot=(0, 0, 0), bev=0.006):
    return K.box(size, at(c), mat, rot=rot, bev=bev)


def loft(rings, mat, **kw):
    rings = [[at(p) for p in r] for r in rings]
    if 'c' in kw and kw['c'] is not None:
        kw['c'] = at(kw['c'])
    return K.loft(rings, mat, **kw)


def lathe(c, axis, profile, sides, mat, **kw):
    return K.lathe(at(c), axis, profile, sides, mat, **kw)


def cyl(r, h, c, mat, axis=(0, 1, 0), sides=12, bev=0.004, r2=None):
    return K.cyl(r, h, at(c), mat, axis=axis, sides=sides, bev=bev, r2=r2)


def tube(points, r, mat, sides=8):
    P = [Vector(at(p)) for p in points]
    rings = []
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        ref = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
        u = (ref - t * ref.dot(t)).normalized(); v = t.cross(u)
        rings.append([tuple(p + (u * math.cos(2 * math.pi * k / sides) + v * math.sin(2 * math.pi * k / sides)) * r) for k in range(sides)])
    return K.loft(rings, mat)


def slab(corners, n, mat, back=0.003, front=0.006, inset=0.008):
    """A pane on a flat face: the quad `corners` (counter-clockwise seen from outside), lifted along the normal n: a back ring sunk
    `back` into the face, a ring `back` above it and the front ring `front` above, inset by `inset` (a gasket's bevel)."""
    P = [Vector(p) for p in corners]
    n = Vector(n).normalized()
    cc = sum(P, Vector()) / 4
    inner = [p + (cc - p).normalized() * inset * 1.41 for p in P]
    rings = [[p - n * back for p in P], [p + n * (front * 0.5) for p in P], [p + n * front for p in inner]]
    return loft([[tuple(p - OFF) for p in r] for r in rings], mat)


def plerp(z, pts):
    """Linear interpolation through [(z, value)] (z in any order)."""
    pts = sorted(pts)
    if z <= pts[0][0]:
        return pts[0][1]
    for (z0, v0), (z1, v1) in zip(pts, pts[1:]):
        if z <= z1:
            return v0 + (v1 - v0) * (z - z0) / max(1e-9, z1 - z0)
    return pts[-1][1]


def section(w, yb, yt, cb=0.022, sh=0.045):
    """A cross-section of the lower body: flat bottom with chamfered corners, vertical sides at +-w, a rounded shoulder, flat top."""
    ys = yt - sh
    cb = min(cb, max(0.005, (ys - yb) * 0.3))
    pts = [(w - cb, yb), (w, yb + cb), (w, ys), (w - sh * 0.3, yt - sh * 0.3), (w - sh, yt)]
    return pts + [(-x, y) for (x, y) in reversed(pts)]


def plan_ring(hw, zf, zr, y, c):
    """A ring in the horizontal plane: a rectangle (half width hw, from zr to zf) with its corners cut by c. Indices: 0-7, the left
    side (+x) between 7 and 0, the front between 1 and 2, the right side between 3 and 4, the back between 5 and 6."""
    return [(hw, y, zf - c), (hw - c, y, zf), (-(hw - c), y, zf), (-hw, y, zf - c), (-hw, y, zr + c), (-(hw - c), y, zr), (hw - c, y, zr), (hw, y, zr + c)]


def bil(A0, B0, A1, B1, u, v):
    A0, B0, A1, B1 = Vector(A0), Vector(B0), Vector(A1), Vector(B1)
    return (A0.lerp(B0, u)).lerp(A1.lerp(B1, u), v)


def pane(A0, B0, A1, B1, u0, u1, v0, v1, mat, out_ref):
    """A window on the cabin's face A0 B0 (bottom) A1 B1 (top), from u0 to u1 along it and v0 to v1 up it."""
    q = [bil(A0, B0, A1, B1, u0, v0), bil(A0, B0, A1, B1, u1, v0), bil(A0, B0, A1, B1, u1, v1), bil(A0, B0, A1, B1, u0, v1)]
    n = (q[1] - q[0]).cross(q[3] - q[0]).normalized()
    if n.dot((q[0] + q[2]) / 2 - Vector(out_ref)) < 0:
        n = -n; q = list(reversed(q))
    return slab([tuple(p) for p in q], n, mat)


# ======================================================================================================== the cars
W = 1.78
CARS = {
    # L: length; axle: the wheels' z (front +, back -); ws: windshield's foot (z), rf/rr: the roof's front and back, rw: the back
    # window's foot (z); roof: height (0.8 + cabH, size.h); belt; door: the hinge (z) and length; rear: the rear door's end (None: two doors);
    # nose/tail: the heights of the hood's front and of the tail; deck: the trunk's height (None: no trunk)
    'sedan': dict(L=4.3, axle=1.4, ws=0.82, rf=0.12, rr=-0.86, rw=-1.36, roof=1.35, belt=0.9, door=(0.92, 1.08), rear=-1.0, nose=0.76, tail=0.86, deck=0.93),
    'hatch': dict(L=3.8, axle=1.15, ws=0.70, rf=0.06, rr=-1.62, rw=-1.85, roof=1.38, belt=0.9, door=(0.72, 1.15), rear=None, nose=0.76, tail=0.88, deck=None),
    'perua': dict(L=4.5, axle=1.5, ws=0.94, rf=0.24, rr=-2.02, rw=-2.2, roof=1.36, belt=0.9, door=(1.02, 1.08), rear=-0.9, nose=0.76, tail=0.88, deck=None),
}
WR, WY = 0.3, 0.3           # wheel radius and centre height
ARCH = 0.365                # the wheel arch's radius
WX = W / 2 - 0.02           # the wheel group's x (car.js)
WIN = 0.06                  # the wheel sits this much inside its group (the tyre under the arch)
UP = 4.0                    # the moving nodes are built this high above the body


def body_rings(P):
    L, ax = P['L'], P['axle']
    zf, zr = L / 2, -L / 2
    yt_pts = [(zf, P['nose']), (zf - 0.12, P['nose'] + 0.04), (P['ws'], P['belt']), (P['rw'], P['belt'])]
    if P['deck']:
        yt_pts += [(P['rw'] - 0.12, P['deck']), (zr + 0.12, P['deck']), (zr, P['tail'])]
    else:
        yt_pts += [(zr, P['tail'])]
    yb_pts = [(zf, 0.37), (zf - 0.16, 0.30), (0, 0.28), (zr + 0.16, 0.30), (zr, 0.38)]
    zs = set()
    for z0 in (ax, -ax):
        for k in range(9):
            zs.add(round(z0 + ARCH * math.cos(k * math.pi / 8), 4))
        zs.add(round(z0 + ARCH + 0.05, 4)); zs.add(round(z0 - ARCH - 0.05, 4))
    for z, _ in yt_pts:
        zs.add(round(z, 4))
    n = int(L / 0.3)
    for i in range(1, n):
        zs.add(round(zr + L * i / n, 4))
    zs = sorted(z for z in zs if zr + 0.03 < z < zf - 0.03)
    rc = 0.10

    def ring(z, e=0.0):
        d = L / 2 - abs(z)
        w = W / 2 - (rc - math.sqrt(max(0.0, rc * rc - (rc - d) ** 2)) if d < rc else 0.0)
        yb = plerp(z, yb_pts)
        for z0 in (ax, -ax):
            dz = z - z0
            if abs(dz) < ARCH:
                yb = max(yb, WY + math.sqrt(ARCH * ARCH - dz * dz))
        yt = plerp(z, yt_pts)
        return [(x, y, z) for (x, y) in section(w - e, yb + e, yt - e)]

    rings = [ring(zr, 0.022), ring(zr + 0.03)] + [ring(z) for z in zs] + [ring(zf - 0.03), ring(zf, 0.022)]
    return rings


def cabin(P, paint, glass):
    """The greenhouse: rings in plan from the belt to the roof; the glass on its faces."""
    y0, y1, y2 = P['belt'] - 0.02, P['roof'] - 0.05, P['roof']
    hw0, hw1, hw2 = 0.80, 0.68, 0.63
    r0 = plan_ring(hw0, P['ws'], P['rw'], y0, 0.05)
    r1 = plan_ring(hw1, P['rf'], P['rr'], y1, 0.06)
    r2 = plan_ring(hw2, P['rf'] - 0.05, P['rr'] + 0.05, y2, 0.08)
    loft([r0, r1, r2], paint)
    node('vidro')
    centre = (0, (y0 + y1) / 2, (P['ws'] + P['rw']) / 2)
    # windshield and back window
    pane(r0[2], r0[1], r1[2], r1[1], 0.03, 0.97, 0.07, 0.93, glass, centre)
    pane(r0[6], r0[5], r1[6], r1[5], 0.05, 0.95, 0.09, 0.9, glass, centre)
    # the side windows: u runs from the back (point 7, 4) to the front (point 0, 3)
    zr0, zf0 = P['rw'] + 0.05, P['ws'] - 0.05
    uz = lambda z: (z - zr0) / (zf0 - zr0)        # (at the foot of the face)
    hinge, dl = P['door']
    b = uz(hinge - dl)
    wins = [(b + 0.035, 0.965)]
    if P['rear'] is not None:
        if P['rw'] < -2.0:                          # (the wagon: the back door's window and a quarter window behind it)
            wins += [(uz(P['rear'] - 0.62) + 0.02, b - 0.035), (0.04, uz(P['rear'] - 0.62) - 0.02)]
        else:
            wins += [(0.06, b - 0.035)]
    else:
        wins += [(0.05, b - 0.035)]
    for u0, u1 in wins:
        pane(r0[7], r0[0], r1[7], r1[0], u0, u1, 0.1, 0.9, glass, centre)
        pane(r0[3], r0[4], r1[3], r1[4], 1 - u1, 1 - u0, 0.1, 0.9, glass, centre)
    node('')
    return r0, r1, r2


def wheel(R=WR, wd=0.2, sides=16, truck=False):
    """One wheel round the x axis at OFF + (-WIN, 0, 0): the tyre (a closed loop turned round the axle), the steel rim with its hubcap
    on the outer side (+x)."""
    rub, rim, hub, dark = M('rubber'), M('rim'), M('hub'), M('liner')
    cx = -WIN if not truck else -0.04
    h = wd / 2
    ri = R * (0.64 if not truck else 0.6)
    prof = [(-h * 0.8, ri), (-h, ri + R * 0.12), (-h, R * 0.88), (-h * 0.85, R * 0.985), (-h * 0.55, R), (h * 0.55, R), (h * 0.85, R * 0.985),
            (h, R * 0.88), (h, ri + R * 0.12), (h * 0.8, ri), (-h * 0.8, ri)]
    lathe((cx, 0, 0), (1, 0, 0), prof, sides, rub, cap0=False, cap1=False)
    # the rim: a dished steel disc closing the tyre's eye on the outer side, a hubcap at its centre
    rp = [(h * 0.55, ri + 0.004), (h * 0.75, ri * 0.97), (h * 0.7, ri * 0.82), (h * 0.35, ri * 0.7), (h * 0.45, ri * 0.42), (h * 0.62, ri * 0.4)]
    lathe((cx, 0, 0), (1, 0, 0), rp, sides, rim, cap0=True, cap1=True)
    if truck:
        lathe((cx, 0, 0), (1, 0, 0), [(h * 0.6, ri * 0.36), (h * 0.95, ri * 0.3), (h * 1.05, ri * 0.16), (h * 1.08, 0.02)], 10, rim, cap0=True, cap1=True)
        for k in range(8):
            a = 2 * math.pi * k / 8
            cyl(0.014, 0.03, (cx + h * 0.95, math.cos(a) * ri * 0.24, math.sin(a) * ri * 0.24), M('chrome'), axis=(1, 0, 0), sides=6, bev=0.003)
    else:
        lathe((cx, 0, 0), (1, 0, 0), [(h * 0.6, ri * 0.44), (h * 0.85, ri * 0.4), (h * 0.95, ri * 0.22), (h * 0.97, 0.01)], 12, hub, cap0=True, cap1=True)


def car(name):
    P = CARS[name]
    L, ax = P['L'], P['axle']
    paint, glass = M('paint'), M('glass')
    node('carroceria')
    K.loft(body_rings(P), paint)
    r0, r1, r2 = cabin(P, paint, glass)
    node('')
    bump, trim, chrome = M('bumper'), M('trim'), M('chrome')
    # the arches' liners (dark, inside, so nobody sees through under the body), the underbody
    for z0 in (ax, -ax):
        box((0.9, 0.45, 2 * ARCH - 0.04), (0, 0.5, z0), M('liner'), bev=0.0)
    box((1.3, 0.04, L - 2 * ax - 2 * ARCH - 0.2), (0, 0.29, 0), M('liner'), bev=0.0)
    # bumpers, wrapping a little round the corners
    for s in (1, -1):
        box((W + 0.02, 0.17, 0.16), (0, 0.39, s * (L / 2 - 0.04)), bump, bev=0.03)
        box((W + 0.02, 0.03, 0.02), (0, 0.45, s * (L / 2 + 0.036)), trim, bev=0.006)          # the bumper's rubber strip
        box((0.43, 0.13, 0.012), (0, 0.375, s * (L / 2 + 0.045)), M('plate'), bev=0.003)     # blank plate
    # the front: headlamps behind the glow planes (z L/2 + 0.041), the grille between them, indicators under them
    for x in (-0.6, 0.6):
        box((0.34, 0.17, 0.07), (x, 0.62, L / 2 - 0.013), trim, bev=0.008)
        box((0.30, 0.13, 0.03), (x, 0.62, L / 2 + 0.017), M('lens'), bev=0.006)
        box((0.12, 0.05, 0.04), (x * 1.18, 0.505, L / 2 + 0.0), M('amber'), bev=0.006)
    box((0.80, 0.14, 0.05), (0, 0.625, L / 2 - 0.005), M('grille'), bev=0.008)
    for y in (0.585, 0.625, 0.665):
        box((0.78, 0.012, 0.012), (0, y, L / 2 + 0.024), chrome, bev=0.0)
    # the back: tail lamps behind their glow planes
    for x in (-0.6, 0.6):
        box((0.34, 0.16, 0.06), (x, 0.62, -L / 2 + 0.01), trim, bev=0.008)
        box((0.30, 0.13, 0.03), (x, 0.62, -L / 2 - 0.017), M('tail'), bev=0.006)
    # the side: rub strips, door handles, mirrors, the wipers on the cowl, the exhaust
    hinge, dl = P['door']
    for s in (1, -1):
        z0, z1 = -ax + ARCH + 0.06, ax - ARCH - 0.06
        box((0.022, 0.05, z1 - z0), (s * (W / 2 + 0.006), 0.52, (z0 + z1) / 2), trim, bev=0.008)
        box((0.022, 0.025, 0.12), (s * (W / 2 + 0.006), 0.82, hinge - dl + 0.14), trim, bev=0.006)
        if P['rear'] is not None:
            box((0.022, 0.025, 0.12), (s * (W / 2 + 0.006), 0.82, hinge - dl - 0.26), trim, bev=0.006)
        # the mirror: a stalk and a housing at the foot of the A pillar
        box((0.08, 0.03, 0.05), (s * (W / 2 - 0.01), 0.96, P['ws'] - 0.1), trim, bev=0.006)
        box((0.07, 0.10, 0.15), (s * (W / 2 + 0.05), 0.99, P['ws'] - 0.1), trim, rot=(0, s * 0.25, 0), bev=0.015)
    for x in (-0.36, 0.28):
        box((0.6, 0.014, 0.022), (x, P['belt'] - 0.001, P['ws'] + 0.07), trim, rot=(0, 0.06 if x < 0 else -0.06, 0), bev=0.003)
    cyl(0.03, 0.22, (-0.5, 0.25, -L / 2 + 0.05), M('steel'), axis=(0, 0, 1), sides=8, bev=0.003)
    if name == 'perua':        # roof rails
        for s in (1, -1):
            box((0.04, 0.035, P['rf'] - P['rr'] - 0.3), (s * 0.55, P['roof'] + 0.012, (P['rf'] + P['rr']) / 2), trim, bev=0.01)
    # the moving and the optional nodes, built up in the air
    door(P)
    cap((0.0, UP, -2.0 * UP))
    moss(P)
    node('roda', (3 * UP, UP, 0))
    wheel()
    node('')


def door(P):
    """The driver's door (+x), in the frame of its hinge: the panel from the sill to the belt, the window's frame, its glass, the handle."""
    hinge, dl = P['door']
    node('porta', (0, 2 * UP, 0))
    y0, y1 = 0.31, P['belt'] + 0.01
    box((0.05, y1 - y0, dl - 0.01), (-0.01, (y0 + y1) / 2, -dl / 2), M('paint'), bev=0.012)
    top = P['roof'] - 0.06
    # the window's frame: the B post, the top rail (the front follows the A pillar's rake: a box turned in the door's plane)
    box((0.03, top - y1, 0.04), (-0.015, (y1 + top) / 2, -dl + 0.03), M('paint'), bev=0.008)
    fz = P['ws'] - hinge
    rz = P['rf'] - hinge
    ln = math.hypot(rz - fz, top - y1)
    ang = math.atan2(rz - fz, top - y1)
    box((0.03, ln, 0.035), (-0.015, (y1 + top) / 2, (fz + rz) / 2), M('paint'), rot=(ang, 0, 0), bev=0.008)
    box((0.03, 0.035, -dl + 0.03 - rz), (-0.015, top, (rz + (-dl + 0.03)) / 2), M('paint'), bev=0.008)
    node('porta-vidro', (0, 2 * UP, 0))
    box((0.012, top - y1 - 0.04, (rz - (-dl + 0.05)) * 0.92), (-0.015, (y1 + top) / 2, (rz + (-dl + 0.05)) / 2 - 0.02), M('glass'), bev=0.003)
    node('porta-resto', (0, 2 * UP, 0))
    box((0.02, 0.025, 0.12), (0.02, 0.82, -dl + 0.14), M('trim'), bev=0.006)
    box((0.012, y1 - y0 - 0.08, dl - 0.1), (-0.04, (y0 + y1) / 2, -dl / 2), M('bumper'), bev=0.004)    # the inner trim panel
    node('')


def cap(off):
    """The fuel flap (in the pivot's frame: hinge at its back edge, centre 0.1 ahead) and the rim with the filler (in the cap's frame),
    for a cap on the left (+x). The sticker of the game sits on the flap's face at x 0.0215."""
    node('tampa', off)
    box((0.012, 0.186, 0.186), (0.013, 0, 0.1), M('paint'), bev=0.004)
    node('bocal', (off[0] + 1.0, off[1], off[2]))
    t = M('trim')
    for dy, dz, sy, sz in ((0.1, 0, 0.012, 0.212), (-0.1, 0, 0.012, 0.212), (0, 0.1, 0.188, 0.012), (0, -0.1, 0.188, 0.012)):
        box((0.012, sy, sz), (0.003, dy, dz), t, bev=0.003)
    box((0.006, 0.18, 0.18), (0.0, 0, 0), M('liner'), bev=0.0)
    cyl(0.032, 0.005, (0.004, 0, 0), M('trim'), axis=(1, 0, 0), sides=10, bev=0.002)
    node('')


def moss(P):
    """What the abandoned cars wear: moss and dead leaves on the roof and the hood, dust in the cowl."""
    node('musgo', (0, 3 * UP, 0))
    rnd = np.random.RandomState(7)
    roof = P['roof']
    for i in range(9):
        x, z = rnd.uniform(-0.5, 0.5), rnd.uniform(P['rr'] + 0.15, P['rf'] - 0.15)
        sx, sz = rnd.uniform(0.12, 0.3), rnd.uniform(0.1, 0.28)
        box((sx, 0.014, sz), (x, roof + 0.004, z), M('moss') if i % 3 else M('leaf'), rot=(0, rnd.uniform(-1, 1), 0), bev=0.005)
    for i in range(6):
        x = rnd.uniform(-0.6, 0.6)
        box((rnd.uniform(0.05, 0.12), 0.01, rnd.uniform(0.04, 0.09)), (x, P['belt'] - 0.001, P['ws'] + 0.04), M('leaf'), rot=(0, rnd.uniform(-1.5, 1.5), 0), bev=0.003)
    node('')


def details_car(c):
    """Seams, the dark underside and arches, the lenses' pattern, the tyres' tread and sidewall, the glass's reflection."""
    x, y, z, N = c.x, c.y, c.z, c.N
    name = c.name
    P = CARS.get(name)
    paint = c.mat_is(M('paint'))
    # the underside and the arches' ceilings: dark under any colour
    under = paint & (N[:, 1] < -0.3)
    c.col = mix(c.col, np.array((0.07, 0.07, 0.07)), under * 0.95)
    if P is not None:
        L = P['L']
        body = paint & (np.abs(y) < 2.0)                               # (the body itself, not a node up in the air)
        side = body & (np.abs(N[:, 0]) > 0.7)
        top = body & (N[:, 1] > 0.5) & (y < P['belt'] + 0.1)
        hinge, dl = P['door']
        seam = np.zeros(len(x))
        lows = (y > 0.33) & (y < P['belt'] - 0.005)
        for zz in [hinge, hinge - dl] + ([P['rear']] if P['rear'] is not None else []):
            seam += side * lows * line(z - zz, 0.005)
        # the hood and the trunk lid
        seam += top * (z > P['ws'] + 0.03) * line(np.abs(x) - (W / 2 - 0.09), 0.005)
        seam += top * (np.abs(x) < W / 2 - 0.09) * line(z - (P['ws'] + 0.04), 0.005)
        if P['deck']:
            seam += top * (z < P['rw'] - 0.06) * line(np.abs(x) - (W / 2 - 0.09), 0.005)
            seam += top * (np.abs(x) < W / 2 - 0.09) * line(z - (P['rw'] - 0.06), 0.005)
        # the front's and back's faces: the hood's lip and the tail's lid
        fr = body & (np.abs(N[:, 2]) > 0.7)
        seam += fr * (z > 0) * line(y - (P['nose'] - 0.04), 0.005) * (np.abs(x) < W / 2 - 0.12)
        seam += fr * (z < 0) * line(y - 0.70, 0.005) * (np.abs(x) < 0.42)
        c.col = mix(c.col, c.col * 0.3, np.clip(seam, 0, 1) * 0.85)
        # the sills: road dirt thrown up behind the wheels, darker low on the body
        kick = side * (1 - smooth(0.3, 0.55, y)) * smooth(0.3, 0.7, fbm(c.P * np.array((3, 1, 0.6)), 6.0, 3, 1201))
        c.col = mix(c.col, c.col * 0.6 + np.array((0.12, 0.1, 0.08)) * 0.4, kick * 0.6 * getattr(c, 'kick', 1.0))      # (c.kick: a washed car, tools/liminar-farol)
    # the headlamps' lens: a reflector's rings behind ribbed glass; the tail lamps: a white reverse light and ribs
    lens = c.mat_is(M('lens')) & (N[:, 2] > 0.8)
    if lens.any():
        lx = np.abs(x) - 0.6
        c.col = mix(c.col, c.col * 0.72, lens * line(np.sin(lx * 160), 0.4) * 0.35)
    tail = c.mat_is(M('tail')) & (N[:, 2] < -0.8)
    if tail.any():
        inner = tail & (np.abs(x) > 0.3) & (np.abs(x) < 0.53)
        c.col = mix(c.col, np.array((0.78, 0.76, 0.72)), inner * 0.8)
        c.col = mix(c.col, c.col * 0.7, tail * line(np.sin(y * 300), 0.4) * 0.4)
    # the grille: slots
    gr = c.mat_is(M('grille')) & (N[:, 2] > 0.8)
    c.col = mix(c.col, c.col * 0.3, gr * line(np.sin(x * 120), 0.5) * 0.8)
    # the tyre: tread blocks on the face that rolls, letters-free sidewall with a moulded ring
    rub = c.mat_is(M('rubber')) & (np.abs(y - c.R_wy) < 1.0)
    if rub.any():
        Lp = c.L
        rr = np.sqrt((y - c.R_wy) ** 2 + (z - c.R_wz) ** 2)
        ang = np.arctan2(y - c.R_wy, z - c.R_wz)
        tread = rub & (rr > c.R_r * 0.97)
        blocks = line(np.sin(ang * 34), 0.35) + line(np.sin((x - c.R_wx) * 90), 0.25)
        c.col = mix(c.col, c.col * 0.45, tread * np.clip(blocks, 0, 1) * 0.8)
        wall = rub & (rr < c.R_r * 0.93) & (np.abs(N[:, 0]) > 0.5)
        c.col = mix(c.col, c.col * 1.6, wall * line(rr - c.R_r * 0.8, 0.006) * 0.6)
    # the rim: the lug nuts and the holes of the disc
    rimm = c.mat_is(M('rim')) & (np.abs(N[:, 0]) > 0.6)
    if rimm.any():
        rr = np.sqrt((y - c.R_wy) ** 2 + (z - c.R_wz) ** 2)
        ang = np.arctan2(y - c.R_wy, z - c.R_wz)
        holes = line(np.sin(ang * 3), 0.25) * line(rr - c.R_r * 0.43, 0.03)
        c.col = mix(c.col, np.array((0.05, 0.05, 0.05)), rimm * holes * 0.9)
    # the glass: a sky's reflection, brighter up the pane, a streak across
    gl = c.mat_is(M('glass'))
    if gl.any():
        g = smooth(0.2, 0.9, fbm(c.P * np.array((1, 4, 1)), 1.5, 2, 1301))
        refl = 0.75 + 0.6 * smooth(0.95, 1.4, y + 0.1 * g)
        c.col = c.col * np.where(gl, refl, 1.0)[:, None]
        streak = gl * line(np.sin((z * 0.8 + y * 1.6) * 6.0), 0.12)
        c.col = mix(c.col, c.col * 1.9 + 0.03, streak * 0.35)
    # moss and leaves: speckled
    mo = c.mat_is(M('moss')) | c.mat_is(M('leaf'))
    c.col = c.col * (1 + mo * 0.35 * (vnoise(x * 90, y * 90, z * 90, 1401) - 0.5))[:, None]


# ======================================================================================================== the box truck
TL, TW, TH, CABL = 6.4, 2.3, 3.2, 2.0
TR = 0.45                     # wheel radius (car.js: 0.45, centre at 0.45)
TAX = [TL / 2 - 1.0, -TL / 2 + 1.0, -TL / 2 + 1.6]


def caminhao():
    paint, glass, bump, trim, chrome = M('paint'), M('glass'), M('bumper'), M('trim'), M('chrome')
    zc1, zc0 = TL / 2, TL / 2 - CABL                 # the cab, front and back
    # the cab: a rounded box, its front raked a little, the arch over the front wheel cut by raising its floor
    node('carroceria')
    zs = [zc0, zc0 + 0.03] + [TAX[0] + 0.52 * math.cos(k * math.pi / 8) for k in range(9)] + [zc1 - 0.06, zc1 - 0.03, zc1]
    zs = sorted(set(round(z, 4) for z in zs))
    rings = []
    for i, z in enumerate(zs):
        e = 0.025 if i in (0, len(zs) - 1) else 0.0
        dz = z - TAX[0]
        yb = 0.66 if abs(dz) >= 0.52 else max(0.66, TR + math.sqrt(0.52 ** 2 - dz * dz))
        ytop = 2.16 - (0.04 if z > zc1 - 0.04 else 0)
        rings.append([(x, y, z) for (x, y) in section(TW / 2 - e, yb + e, ytop - e, cb=0.04, sh=0.12)])
    K.loft(rings, paint)
    node('')
    # windshield, side windows (the right one: the left is on the door)
    node('vidro')
    pane((TW / 2 - 0.12, 1.42, zc1), (-(TW / 2 - 0.12), 1.42, zc1), (TW / 2 - 0.16, 2.02, zc1), (-(TW / 2 - 0.16), 2.02, zc1),
         0.0, 1.0, 0.0, 1.0, glass, (0, 1.6, zc1 - 1.0))
    pane((-TW / 2, 1.48, zc0 + 0.95), (-TW / 2, 1.48, zc1 - 0.2), (-TW / 2, 1.98, zc0 + 0.95), (-TW / 2, 1.98, zc1 - 0.2), 0.0, 1.0, 0.0, 1.0, glass, (0, 1.6, zc1 - 1.0))
    pane((TW / 2, 1.48, zc0 + 0.25), (TW / 2, 1.48, zc0 + 0.75), (TW / 2, 1.98, zc0 + 0.25), (TW / 2, 1.98, zc0 + 0.75), 0.0, 1.0, 0.0, 1.0, glass, (0, 1.6, zc1 - 1.0))
    pane((-TW / 2, 1.48, zc0 + 0.25), (-TW / 2, 1.48, zc0 + 0.75), (-TW / 2, 1.98, zc0 + 0.25), (-TW / 2, 1.98, zc0 + 0.75), 0.0, 1.0, 0.0, 1.0, glass, (0, 1.6, zc1 - 1.0))
    node('')
    # the front: grille, headlamps behind the glow planes (x +-0.85, y 0.85), the bumper (front at L/2 + 0.08)
    box((1.2, 0.36, 0.05), (0, 1.12, zc1 + 0.005), M('grille'), bev=0.01)
    for y in (1.0, 1.08, 1.16, 1.24):
        box((1.18, 0.02, 0.014), (0, y, zc1 + 0.03), chrome, bev=0.0)
    for x in (-0.85, 0.85):
        box((0.36, 0.18, 0.07), (x, 0.85, zc1 - 0.013), trim, bev=0.008)
        box((0.32, 0.14, 0.03), (x, 0.85, zc1 + 0.017), M('lens'), bev=0.006)
        box((0.12, 0.06, 0.03), (x * 1.24, 0.85, zc1 + 0.01), M('amber'), bev=0.006)
    box((TW + 0.04, 0.14, 0.2), (0, 0.7, zc1 - 0.02), bump, bev=0.03)
    box((0.43, 0.13, 0.012), (0, 0.70, zc1 + 0.078), M('plate'), bev=0.003)
    # steps under the doors, mirrors on arms, the roof's sun visor
    for s in (1, -1):
        box((0.06, 0.04, 0.36), (s * (TW / 2 - 0.03), 0.52, zc1 - 0.27), trim, bev=0.008)
        box((0.04, 0.04, 0.3), (s * (TW / 2 + 0.01), 1.8, zc1 - 0.18), trim, bev=0.008)
        box((0.05, 0.36, 0.16), (s * (TW / 2 + 0.06), 1.8, zc1 - 0.05), trim, bev=0.015)
    box((TW - 0.2, 0.05, 0.16), (0, 2.13, zc1 - 0.02), trim, rot=(0.25, 0, 0), bev=0.01)
    # the chassis and the fuel tanks (the cap at y 1.0, z L/2 - 2.15 on each side's tank face, x +-W/2)
    for x in (-0.45, 0.45):
        box((0.12, 0.22, TL - 0.5), (x, 0.72, -0.05), M('liner'), bev=0.0)
    for s in (1, -1):
        box((0.42, 0.38, 0.5), (s * (TW / 2 - 0.21), 0.92, TL / 2 - CABL - 0.29), M('alu'), bev=0.03)
        for dz in (-0.2, 0.17):
            box((0.44, 0.03, 0.04), (s * (TW / 2 - 0.21), 0.92, TL / 2 - CABL - 0.29 + dz), M('steel'), bev=0.008)
    # the cargo box: floor at 1.12, aluminium rails and corner posts, panels with ribs, two back doors with their lock bars
    bz0, bz1 = -TL / 2, zc0 - 0.1
    blen, bmid = bz1 - bz0, (bz0 + bz1) / 2
    box((TW - 0.02, TH - 1.17, blen - 0.02), (0, 1.17 + (TH - 1.17) / 2, bmid), M('box'), bev=0.02)
    for y, h in ((1.17, 0.1), (TH - 0.035, 0.08)):
        box((TW + 0.016, h, blen), (0, y, bmid), M('alu'), bev=0.01)
    for s in (1, -1):
        for zz in (bz0 + 0.03, bz1 - 0.03):
            box((0.05, TH - 1.22, 0.05), (s * (TW / 2 - 0.02), 1.2 + (TH - 1.22) / 2, zz), M('alu'), bev=0.01)
        for k in range(1, 6):
            box((0.016, TH - 1.4, 0.05), (s * (TW / 2 - 0.002), 1.17 + (TH - 1.17) / 2, bz0 + blen * k / 6), M('alu'), bev=0.005)
    for s in (1, -1):
        box((0.03, TH - 1.45, 0.025), (s * 0.3, 1.17 + (TH - 1.17) / 2, bz0 - 0.012), chrome, bev=0.006)
        for y in (1.6, 2.7):
            box((0.12, 0.05, 0.02), (s * (TW / 2 - 0.1), y, bz0 - 0.01), M('steel'), bev=0.006)
    box((0.016, TH - 1.3, 0.02), (0, 1.17 + (TH - 1.17) / 2, bz0 - 0.008), M('steel'), bev=0.004)
    # the back: the under-run bar with the tail lamps behind their glow planes (x +-0.85, y 0.95), mud flaps
    box((TW - 0.1, 0.22, 0.1), (0, 0.95, -TL / 2 + 0.03), M('liner'), bev=0.01)
    box((TW - 0.3, 0.1, 0.1), (0, 0.5, -TL / 2 + 0.1), bump, bev=0.02)
    for x in (-0.85, 0.85):
        box((0.36, 0.16, 0.06), (x, 0.95, -TL / 2 - 0.0), trim, bev=0.008)
        box((0.32, 0.12, 0.03), (x, 0.95, -TL / 2 - 0.022), M('tail'), bev=0.006)
    box((0.43, 0.13, 0.012), (0, 0.95, -TL / 2 - 0.026), M('plate'), bev=0.003)
    for s in (1, -1):
        box((0.36, 0.42, 0.016), (s * (TW / 2 - 0.2), 0.42, -TL / 2 + 0.45), M('rubber'), bev=0.004)
        box((0.36, 0.03, 1.45), (s * (TW / 2 - 0.2), 1.0, -TL / 2 + 1.3), trim, bev=0.008)      # the rear wheels' fender
    for z0 in TAX:
        box((1.1, 0.3, 0.5), (0, 0.58, z0), M('liner'), bev=0.0)                                # axles and differential
    # the door, the cap, the wheel
    truck_door()
    cap((0.0, UP, -2.0 * UP))
    node('roda', (3 * UP, UP, 0))
    wheel(R=TR, wd=0.3, sides=18, truck=True)
    node('')


def truck_door():
    hinge, dl = TL / 2 - 0.25, 1.05
    node('porta', (0, 2 * UP, 0))
    box((0.05, 1.08, dl - 0.01), (-0.01, 1.02 + 0.54, -dl / 2), M('paint'), bev=0.015)
    box((0.03, 0.06, dl - 0.02), (-0.015, 2.07, -dl / 2), M('paint'), bev=0.01)
    box((0.03, 0.5, 0.05), (-0.015, 1.8, -dl + 0.03), M('paint'), bev=0.008)
    box((0.03, 0.5, 0.05), (-0.015, 1.8, -0.03), M('paint'), bev=0.008)
    node('porta-vidro', (0, 2 * UP, 0))
    box((0.012, 0.48, dl - 0.1), (-0.015, 1.8, -dl / 2), M('glass'), bev=0.003)
    node('porta-resto', (0, 2 * UP, 0))
    box((0.02, 0.03, 0.14), (0.02, 1.4, -dl + 0.16), M('trim'), bev=0.006)
    box((0.012, 0.9, dl - 0.12), (-0.04, 1.55, -dl / 2), M('bumper'), bev=0.004)
    node('')


# ======================================================================================================== the delivery bike
MR = 0.3


def moto():
    paint, frame, eng, chrome, seat, trim = M('paint'), M('frame'), M('engine'), M('chrome'), M('seat'), M('trim')
    # the painted parts: the tank, the side covers, the fenders
    node('pintura')
    tank = []
    for k, (z, w, y0, y1) in enumerate([(0.42, 0.07, 0.80, 0.88), (0.36, 0.13, 0.70, 0.92), (0.2, 0.15, 0.68, 0.93), (0.04, 0.13, 0.70, 0.90), (-0.04, 0.08, 0.74, 0.86)]):
        tank.append([(w * 0.55, y0, z), (w, (y0 * 2 + y1) / 3, z), (w * 0.85, y1 - 0.02, z), (w * 0.4, y1, z), (-w * 0.4, y1, z), (-w * 0.85, y1 - 0.02, z), (-w, (y0 * 2 + y1) / 3, z), (-w * 0.55, y0, z)])
    loft(tank, paint)
    for s in (1, -1):
        box((0.03, 0.16, 0.26), (s * 0.115, 0.62, -0.2), paint, rot=(0.15, 0, 0), bev=0.01)
    # rear fender under the rack, front fender over the wheel
    box((0.18, 0.025, 0.46), (0, 0.66, -0.76), paint, rot=(0.12, 0, 0), bev=0.008)
    box((0.15, 0.025, 0.40), (0, 0.66, 0.66), paint, rot=(-0.1, 0, 0), bev=0.008)
    node('')
    # the frame: backbone, down tubes, the swing arm
    tube([(0, 0.88, 0.5), (0, 0.80, 0.2), (0, 0.72, -0.2), (0, 0.66, -0.55)], 0.03, frame, sides=8)
    for s in (1, -1):
        tube([(s * 0.06, 0.86, 0.48), (s * 0.08, 0.5, 0.36), (s * 0.08, 0.24, 0.14), (s * 0.08, 0.26, -0.1)], 0.018, frame, sides=6)
        tube([(s * 0.08, 0.36, -0.06), (s * 0.08, 0.32, -0.64)], 0.018, frame, sides=6)
        tube([(s * 0.07, 0.72, -0.3), (s * 0.08, 0.38, -0.62)], 0.014, chrome, sides=6)       # the shocks
    # the engine: a block with cooling fins, the cylinder leaning forward, the crankcase covers
    box((0.24, 0.22, 0.3), (0, 0.36, 0.06), eng, bev=0.02)
    for k in range(5):
        box((0.2 - k * 0.006, 0.012, 0.16), (0, 0.5 + k * 0.03, 0.18 + k * 0.012), eng, rot=(-0.35, 0, 0), bev=0.0)
    for s in (1, -1):
        cyl(0.09, 0.03, (s * 0.13, 0.33, 0.02), eng, axis=(1, 0, 0), sides=12, bev=0.006)
    # the exhaust: down from the cylinder, along the right, a muffler
    tube([(0.05, 0.5, 0.26), (0.1, 0.25, 0.3), (0.16, 0.22, 0.0), (0.18, 0.3, -0.4)], 0.02, chrome, sides=8)
    cyl(0.045, 0.34, (0.18, 0.32, -0.5), chrome, axis=(0, 0.25, -1), sides=10, bev=0.008)
    # the seat (top at 0.785: the rider sits on it), the rack and the blank delivery box, the plate, the tail lamp
    box((0.28, 0.09, 0.6), (0, 0.74, -0.3), seat, bev=0.03)
    box((0.36, 0.03, 0.42), (0, 0.86, -0.7), trim, bev=0.008)
    for s in (1, -1):
        tube([(s * 0.16, 0.86, -0.5), (s * 0.13, 0.72, -0.45)], 0.012, trim, sides=6)
    box((0.46, 0.38, 0.46), (0, 1.065, -0.7), M('crate'), bev=0.03)
    box((0.48, 0.04, 0.48), (0, 1.27, -0.7), M('crate'), bev=0.015)
    box((0.04, 0.06, 0.02), (0, 1.05, -0.47), trim, bev=0.006)
    box((0.2, 0.1, 0.01), (0, 0.55, -0.985), M('plate'), rot=(0.1, 0, 0), bev=0.002)
    box((0.12, 0.05, 0.03), (0, 0.62, -0.98), M('tail'), bev=0.006)
    # the front: fork, the handlebar with grips and levers, the headlamp (its lens at 0.63, the glow plane at 0.635), mirrors
    for x in (-0.09, 0.09):
        cyl(0.02, 0.7, (x, 0.6, 0.56), chrome, axis=(0, math.cos(0.38), -math.sin(0.38)), sides=8, bev=0.003)
    box((0.24, 0.05, 0.08), (0, 0.9, 0.48), trim, bev=0.01)
    tube([(-0.32, 0.96, 0.44), (-0.18, 0.95, 0.47), (0.18, 0.95, 0.47), (0.32, 0.96, 0.44)], 0.012, chrome, sides=6)
    for x in (-0.3, 0.3):
        cyl(0.02, 0.1, (x, 0.96, 0.44), seat, axis=(1, 0, 0), sides=8, bev=0.004)
        box((0.012, 0.15, 0.012), (x * 0.9, 1.03, 0.44), trim, rot=(0, 0, 0.2 if x < 0 else -0.2), bev=0.0)
        box((0.08, 0.05, 0.015), (x * 1.0, 1.11, 0.44), trim, bev=0.006)
    lathe((0, 0.9, 0.58), (0, 0, 1), [(-0.05, 0.06), (-0.03, 0.085), (0.04, 0.092), (0.048, 0.085)], 12, trim, cap0=True, cap1=False)
    lathe((0, 0.9, 0.58), (0, 0, 1), [(0.03, 0.084), (0.049, 0.07)], 12, M('lens'), cap0=False, cap1=True)
    box((0.06, 0.03, 0.03), (0.14, 0.86, 0.56), M('amber'), bev=0.006)
    box((0.06, 0.03, 0.03), (-0.14, 0.86, 0.56), M('amber'), bev=0.006)
    node('roda', (3 * UP, UP, 0))
    rub, rim = M('rubber'), M('rim')
    h = 0.06
    prof = [(-h * 0.8, 0.2), (-h, 0.23), (-h, 0.27), (-h * 0.8, 0.295), (-h * 0.4, MR), (h * 0.4, MR), (h * 0.8, 0.295), (h, 0.27), (h, 0.23), (h * 0.8, 0.2), (-h * 0.8, 0.2)]
    lathe((0, 0, 0), (1, 0, 0), prof, 16, rub, cap0=False, cap1=False)
    lathe((0, 0, 0), (1, 0, 0), [(-0.035, 0.202), (-0.035, 0.18), (0.035, 0.18), (0.035, 0.202), (-0.035, 0.202)], 16, M('frame'), cap0=False, cap1=False)
    cyl(0.05, 0.13, (0, 0, 0), M('engine'), axis=(1, 0, 0), sides=10, bev=0.006)
    for k in range(5):
        a = 2 * math.pi * k / 5
        box((0.03, 0.14, 0.03), (0, math.cos(a) * 0.115, math.sin(a) * 0.115), M('frame'), rot=(a, 0, 0), bev=0.006)
    node('')


# ---- SPECS ----------------------------------------------------------------------------------------------------------------
FLOOR = ([(-5, 0, -5), (5, 0, -5), (5, 0, 5), (-5, 0, 5)], [(3, 2, 1, 0)])


def _details(name, wheel):
    """The details of one model, with what they need to know of its wheel (where it was built, its radius)."""
    def run(c):
        c.name = name
        c.R_wx, c.R_wy, c.R_wz, c.R_r = wheel
        details_car(c)
    return run


def _nodes(hinge):
    return {'roda': (3 * UP, UP, 0), 'porta': (0, 2 * UP, 0), 'porta-vidro': (0, 2 * UP, 0), 'porta-resto': (0, 2 * UP, 0),
            'tampa': (0.0, UP, -2.0 * UP), 'bocal': (1.0, UP, -2.0 * UP), 'musgo': (0, 3 * UP, 0)}


def _car_spec(name):
    P = CARS[name]
    return dict(build=lambda: car(name), tex=1024, env=[FLOOR], details=_details(name, (3 * UP - WIN, UP, 0, WR)), nodes=_nodes(P['door'][0]),
                far=0.6, reach=0.05, grime=0.55, foot=0.35, under=(0.62, 0.62, 0.6), dust=0.6)


_tn = _nodes(0)
SPECS = {
    'sedan': _car_spec('sedan'),
    'hatch': _car_spec('hatch'),
    'perua': _car_spec('perua'),
    'caminhao': dict(build=caminhao, tex=1024, env=[FLOOR], details=_details('caminhao', (3 * UP - 0.04, UP, 0, TR)), nodes=_tn,
                     far=0.8, reach=0.06, grime=0.6, foot=0.4, under=(0.62, 0.62, 0.6), dust=0.6),
    'moto': dict(build=moto, tex=512, env=[FLOOR], details=_details('moto', (3 * UP, UP, 0, MR)), nodes={'roda': (3 * UP, UP, 0)},
                 far=0.4, reach=0.03, grime=0.5, foot=0.25, dust=0.5),
}
