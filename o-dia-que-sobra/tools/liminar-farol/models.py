"""Valdir's car as it was new (the liminal expansion, part 6): the clean variant of the three car styles of tools/veiculos/models.py,
the same shapes in the same frame (src/models/car.js), so the game puts it on the very groups the abandoned car rides (the chassis on
its spring, the wheels, the door's hinge, the fuel flap) and nothing of the routes or the anchors changes. What changes is the wear:
no moss, no dust on the roof, no road dirt thrown up the sills, the paint whole on the edges (no chips to the grey under it), the
glass and the lenses clear, and a waxed body (the sky's light on the top faces and a horizon on the sides).

It is used where the car is seen new: in the promotion of 1998 (the liminal space A, bay 12) and in the last row of ending 5 when the
old coin paid the drawer (the S6 way: the car lights its headlamps before the cut). The style of Valdir's car comes from the run's
seed, so the three styles are baked.

The nodes are the vehicles' ones (src/models/veiculos/index.js), without 'musgo', and the lamps' lenses have nodes of their own, so
the game can light them (an emissive material, switched with the headlamps):
  - 'farol-esq', 'farol-dir': the headlamps' lenses, on the car's left (+x, the driver's side) and right (-x);
  - 'lanterna-esq', 'lanterna-dir': the tail lamps' lenses.
They stay in the body's frame (the chassis), like the model itself.

SPECS: name -> { build, tex, env, nodes, details, ... } (tools/models/bake.py). Every name is a .glb in assets/liminar-farol/."""
import os
import importlib.util
import numpy as np
from atlas import smooth, fbm, mix

HERE = os.path.dirname(os.path.abspath(__file__))
_src = importlib.util.spec_from_file_location('veiculos_models', os.path.join(HERE, '..', 'veiculos', 'models.py'))
V = importlib.util.module_from_spec(_src)
_src.loader.exec_module(V)

K = None
STYLES = ('sedan', 'hatch', 'perua')


def begin(kit):
    global K
    K = kit
    V.begin(kit)


def car_limpo(name):
    """The style's car, built by the vehicles' own builder without its moss; the lamps' lenses moved to nodes of their own."""
    moss = V.moss
    V.moss = lambda P: None
    try:
        V.car(name)
    finally:
        V.moss = moss
    lens, tail = V.M('lens'), V.M('tail')
    mat_of = {}
    for fi, p in enumerate(K.fpiece):
        mat_of.setdefault(p, K.fmat[fi])
    for p, m in mat_of.items():
        if K.nodes.get(p) != '':
            continue
        cx, _, cz = K.frames[p][0]
        if m == lens and cz > 0:
            K.nodes[p] = 'farol-esq' if cx > 0 else 'farol-dir'
        elif m == tail and cz < 0:
            K.nodes[p] = 'lanterna-esq' if cx > 0 else 'lanterna-dir'


def details_limpo(name):
    base = V._details(name, (3 * V.UP - V.WIN, V.UP, 0, V.WR))
    P = V.CARS[name]

    def run(c):
        c.kick = 0.12                                   # (the road dirt up the sills: a trace, the car has just been washed)
        base(c)
        x, y, z, N = c.x, c.y, c.z, c.N
        paint = c.mat_is(V.M('paint'))
        body = paint & (np.abs(y) < 2.0) & (N[:, 1] > -0.3)
        # the wax: the sky on what faces up, a horizon along the sides (bright over it, a dark band under it, the road's grey lower)
        top = body * smooth(0.55, 0.95, N[:, 1])
        side = body * (np.abs(N[:, 1]) < 0.55)
        wob = 0.025 * (fbm(c.P * np.array((0.6, 1, 0.6)), 3.0, 2, 1701) - 0.5)
        hz = P['belt'] - 0.21 + wob
        over = side * smooth(hz - 0.01, hz + 0.02, y) * (1 - smooth(P['belt'] - 0.03, P['belt'] + 0.02, y))
        band = side * (1 - smooth(hz - 0.07, hz - 0.005, y)) * smooth(hz - 0.16, hz - 0.08, y)
        c.col = mix(c.col, np.minimum(c.col * 1.22 + 0.02, 1.0), np.clip(top * 0.55 + over * 0.6, 0, 1))
        c.col = mix(c.col, c.col * 0.78, np.clip(band * 0.5, 0, 1))
        # a soft gleam on the hood and the roof: the canopy's lamps, long and blurred
        gleam = top * smooth(0.55, 0.95, fbm(c.P * np.array((1.0, 1.0, 0.25)), 1.2, 2, 1702))
        c.col = mix(c.col, np.minimum(c.col * 1.35 + 0.04, 1.0), np.clip(gleam * 0.35, 0, 1))
        # the glass and the lenses: clear (a little brighter, the streaks of a cloth), the chrome bright
        gl = c.mat_is(V.M('glass'))
        c.col = c.col * np.where(gl, 1.12, 1.0)[:, None]
        lens = c.mat_is(V.M('lens')) | c.mat_is(V.M('tail')) | c.mat_is(V.M('amber'))
        c.col = np.minimum(c.col * np.where(lens, 1.14, 1.0)[:, None], 1.0)
        ch = c.mat_is(V.M('chrome')) | c.mat_is(V.M('hub'))
        c.col = np.minimum(c.col * np.where(ch, 1.1, 1.0)[:, None] + ch[:, None] * 0.02, 1.0)
        # the tyres black, the plates new
        rub = c.mat_is(V.M('rubber'))
        c.col = c.col * np.where(rub, 0.85, 1.0)[:, None]
        pl = c.mat_is(V.M('plate'))
        c.col = mix(c.col, np.array((0.86, 0.84, 0.76)), pl * 0.5)
    return run


def _spec(name):
    nodes = {k: v for k, v in V._nodes(V.CARS[name]['door'][0]).items() if k != 'musgo'}
    return dict(build=lambda: car_limpo(name), tex=1024, env=[V.FLOOR], details=details_limpo(name), nodes=nodes,
                far=0.6, reach=0.05, grime=0.12, foot=0.2, under=(0.62, 0.62, 0.6), dust=0.05, wear=0.12)


SPECS = {f'{n}-limpo': _spec(n) for n in STYLES}
