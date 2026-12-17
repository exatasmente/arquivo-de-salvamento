"""The paint of a store model, texel by texel, by script (no picture, no image model). It is made for the game's new
picture (the `prerender` look): the game lights it with real lamps and real shadows, so what is painted here is the
surface and its history, not the light. Per texel: the base colour of its material, a tone per piece and large faded
patches; the surface of its kind (laminate grain, brushed steel, enamel, plastic speckle, rubber); the occlusion
(darker where little of the hemisphere is open and where another piece is near); dirt in the concave corners; wear on
the convex edges; grime at the foot and dust on what faces up; what each model has drawn on it (DETAILS in models.py).
Deterministic: noise of the position, no clock."""
import math
import numpy as np
from atlas import fbm, vnoise, smooth, mix

DIRT = np.array((0.16, 0.13, 0.095))
DUST = np.array((0.55, 0.52, 0.46))
KINDS = ('plain', 'laminate', 'paint', 'enamel', 'plastic', 'steel', 'alu', 'rubber', 'glass', 'chrome', 'wood', 'tile', 'concrete', 'fabric')


class Ctx:
    pass


def paint(R, kit, spec, details=None):
    P, N = R.P, R.N
    m = len(P)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    ny = N[:, 1]
    mats = kit.mats
    kind_of = np.array([KINDS.index(mats[nm][1]) for nm in R.mats])[R.mat]
    is_k = lambda *ks: np.isin(kind_of, [KINDS.index(k) for k in ks])
    col = np.array([mats[nm][0] for nm in R.mats], dtype=np.float64)[R.mat].copy()
    pc = R.piece
    C = np.array([f[0] for f in kit.frames]); AX = np.array([f[1] for f in kit.frames]); HALF = np.array([f[2] for f in kit.frames])
    RND = np.array([f[3] for f in kit.frames])
    L = np.einsum('ij,ikj->ik', P - C[pc], AX[pc])
    rnd = RND[pc]
    Q = L + (rnd * 37.0)[:, None]
    grime = spec.get('grime', 1.0)

    n_big = fbm(P, 2.2, 3, 1)
    n_mid = fbm(P, 9.0, 3, 2)
    n_fine = fbm(P, 60.0, 2, 3)

    # ---- tone per piece, large faded patches -------------------------------------------------------------------------
    col *= (0.96 + 0.08 * rnd)[:, None]
    col *= (0.90 + 0.20 * n_big)[:, None]
    col = mix(col, col * np.array((1.04, 1.0, 0.92)), smooth(0.5, 0.8, fbm(P, 4.0, 2, 7)) * 0.6)

    # ---- the surface of each kind --------------------------------------------------------------------------------------
    k = is_k('laminate').astype(float)
    if k.any():
        g1 = vnoise(Q[:, 0] * 2.0, Q[:, 1] * 70.0, Q[:, 2] * 70.0, 11)
        g2 = vnoise(Q[:, 0] * 9.0, Q[:, 1] * 260.0, Q[:, 2] * 260.0, 12)
        fleck = vnoise(x * 300.0, y * 300.0, z * 300.0, 13)
        col *= (1 + k * (0.16 * (g1 - 0.5) + 0.07 * (g2 - 0.5) + 0.04 * (fleck - 0.5)))[:, None]
    k = is_k('wood').astype(float)
    if k.any():
        g1 = vnoise(Q[:, 0] * 1.5, Q[:, 1] * 55.0, Q[:, 2] * 55.0, 21)
        ring = np.abs(np.sin((Q[:, 1] * 40 + Q[:, 2] * 40 + 6 * g1) * 3.0))
        col *= (1 + k * (0.18 * (g1 - 0.5) - 0.10 * smooth(0.85, 1.0, ring)))[:, None]
    k = is_k('steel', 'alu').astype(float)
    if k.any():
        br = vnoise(Q[:, 0] * 3.0, Q[:, 1] * 500.0, Q[:, 2] * 500.0, 31)
        br2 = vnoise(Q[:, 0] * 18.0, Q[:, 1] * 1400.0, Q[:, 2] * 1400.0, 32)
        a = np.where(is_k('steel'), 1.0, 0.55)
        col *= (1 + k * a * (0.12 * (br - 0.5) + 0.06 * (br2 - 0.5)))[:, None]
    k = is_k('enamel', 'paint').astype(float)
    if k.any():
        peel = vnoise(x * 180.0, y * 180.0, z * 180.0, 41)
        col *= (1 + k * 0.05 * (peel - 0.5) + k * 0.05 * (n_fine - 0.5))[:, None]
        # fine scratches on enamel: thin bright lines along a few directions
        s = np.abs(np.sin(Q[:, 0] * 210 + Q[:, 1] * 37 + 9 * vnoise(Q[:, 0] * 4, Q[:, 1] * 4, Q[:, 2] * 4, 42)))
        scr = smooth(0.995, 1.0, s) * smooth(0.55, 0.8, vnoise(Q[:, 0] * 6, Q[:, 1] * 6, Q[:, 2] * 6, 43))
        col = mix(col, col * 1.25, k * scr * 0.6 * is_k('enamel'))
    k = is_k('plastic').astype(float)
    if k.any():
        sp = vnoise(x * 420.0, y * 420.0, z * 420.0, 51)
        col *= (1 + k * (0.06 * (sp - 0.5) + 0.04 * (n_fine - 0.5)))[:, None]
        col = mix(col, col * np.array((1.0, 0.97, 0.86)), k * 0.35 * smooth(0.3, 0.9, n_mid))      # yellowed in patches
    k = is_k('rubber').astype(float)
    if k.any():
        col *= (1 + k * 0.16 * (vnoise(x * 260, y * 260, z * 260, 61) - 0.5))[:, None]
    k = is_k('glass').astype(float)
    if k.any():
        col *= (1 + k * 0.10 * (n_mid - 0.5))[:, None]
    k = is_k('concrete').astype(float)
    if k.any():   # cast concrete: pores, aggregate speckle, a cloudy cure (only the apron's models use it)
        agg = vnoise(x * 160.0, y * 160.0, z * 160.0, 141)
        pore = smooth(0.8, 0.9, vnoise(x * 420.0, y * 420.0, z * 420.0, 142))
        col *= (1 + k * (0.14 * (agg - 0.5) + 0.10 * (n_mid - 0.5)))[:, None]
        col = mix(col, col * 0.55, k * pore * 0.6)

    k = is_k('fabric').astype(float)
    if k.any():   # cloth (the house's bed, curtains, armchair: stage 4, part 5): a fine weave, pilling, faded folds
        weave = np.sin(Q[:, 0] * 420.0) * np.sin(Q[:, 1] * 420.0 + Q[:, 2] * 420.0)
        fuzz = vnoise(x * 150.0, y * 150.0, z * 150.0, 151)
        col *= (1 + k * (0.05 * weave + 0.14 * (fuzz - 0.5) + 0.06 * (n_fine - 0.5)))[:, None]
        col = mix(col, col * np.array((1.06, 1.04, 0.98)), k * 0.4 * smooth(0.55, 0.85, n_mid))      # sun-faded in patches

    # ---- what each model draws ---------------------------------------------------------------------------------------
    c = Ctx()
    c.P, c.N, c.L, c.x, c.y, c.z, c.piece, c.rnd, c.is_k, c.kit, c.R = P, N, L, x, y, z, pc, rnd, is_k, kit, R
    c.mat_is = lambda name: np.isin(R.mat, [i for i, nm in enumerate(R.mats) if nm == name])
    c.col = col
    if details:
        details(c)
    col = c.col

    # ---- occlusion: the open hemisphere and the nearness of another piece -------------------------------------------
    sky = getattr(R, 'sky', np.ones(m)); near = getattr(R, 'near', np.full(m, 1.0))
    reach = spec.get('reach', 0.06)
    ao = (0.42 + 0.58 * sky) ** spec.get('ao', 0.9)
    contact = 1 - 0.32 * (1 - np.clip(near / reach, 0, 1)) ** 2
    col *= (ao * contact)[:, None]

    # ---- dirt in the concave corners, wear on the convex edges --------------------------------------------------------
    dc, de = R.dc, R.de
    dirt_c = (1 - smooth(0.0, 0.012, dc)) * (0.55 + 0.45 * n_mid) * grime
    col = mix(col, col * 0.55 + DIRT * 0.45, np.clip(dirt_c * 0.55, 0, 1))
    chip = smooth(0.45, 0.75, fbm(P, 28.0, 3, 71))
    wear = (1 - smooth(0.0015, 0.006, de)) * chip * spec.get('wear', 1.0)      # (wear < 1: a newer piece, its edges whole)
    paintish = is_k('paint', 'enamel', 'plastic', 'laminate', 'wood').astype(float)
    metal = is_k('steel', 'alu', 'chrome').astype(float)
    col = mix(col, np.minimum(col * 1.35 + 0.05, 1.0), np.clip(wear * (0.7 * paintish + 0.5 * metal), 0, 1))
    # (a painted edge worn to the grey under it)
    under = np.array(spec.get('under', (0.42, 0.42, 0.4)))
    col = mix(col, under, np.clip(wear * smooth(0.7, 0.9, chip) * is_k('paint', 'enamel') * 0.8, 0, 1))

    # ---- grime at the foot, streaks running down, dust on what faces up ----------------------------------------------
    if spec.get('floor', True):
        foot = (1 - smooth(0.0, spec.get('foot', 0.22), y)) * (0.6 + 0.4 * n_mid) * grime
        col = mix(col, col * 0.6 + DIRT * 0.4, np.clip(foot * 0.6, 0, 1))
        scuff = smooth(0.62, 0.8, fbm(P * np.array((1, 3, 1)), 14.0, 3, 81)) * (1 - smooth(0.05, 0.35, y)) * (np.abs(ny) < 0.5) * grime
        col = mix(col, DIRT * 1.2, np.clip(scuff * 0.45, 0, 1))
    vert = (np.abs(ny) < 0.4).astype(float)
    streak = smooth(0.6, 0.85, vnoise(x * 34.0 + z * 31.0, y * 2.2, z * 34.0 - x * 7.0, 91)) * vert * grime
    col = mix(col, col * 0.75 + DIRT * 0.25, np.clip(streak * 0.35, 0, 1))
    up = smooth(0.75, 0.95, ny) * smooth(0.4, 0.7, fbm(P, 6.0, 2, 95)) * spec.get('dust', 1.0)
    col = mix(col, DUST, np.clip(up * 0.12, 0, 1))
    # a fine speckle of grime over everything (breaks the flatness at close range)
    col *= (1 + 0.05 * (n_fine - 0.5))[:, None]
    return np.clip(col, 0, 1)


# ---- pens for the DETAILS -------------------------------------------------------------------------------------------------
def line(d, w):
    """1 on a line at signed distance d = 0, soft over width w."""
    return 1 - smooth(w * 0.5, w, np.abs(d))


def rect(u, v, u0, v0, u1, v1, soft=0.001):
    return smooth(u0 - soft, u0 + soft, u) * (1 - smooth(u1 - soft, u1 + soft, u)) * smooth(v0 - soft, v0 + soft, v) * (1 - smooth(v1 - soft, v1 + soft, v))


def rrect(u, v, cu, cv, hu, hv, r, soft=0.0012):
    du = np.maximum(np.abs(u - cu) - hu + r, 0); dv = np.maximum(np.abs(v - cv) - hv + r, 0)
    d = np.sqrt(du * du + dv * dv) - r
    return 1 - smooth(-soft, soft, d)


def disc(u, v, cu, cv, r, soft=0.001):
    return 1 - smooth(r - soft, r + soft, np.sqrt((u - cu) ** 2 + (v - cv) ** 2))
