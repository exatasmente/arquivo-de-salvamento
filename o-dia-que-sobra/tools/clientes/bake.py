"""The customers' bodies of the new picture (stage 4, part 4): one skinned body per base (man, woman), made by script in Blender on
the channel's regular body (the CC0 base bodies of Quaternius with the CC0 MakeHuman targets fitted to ANSUR II's means, the
engine's `body.py`), and the maps the game paints every customer's clothes and face with (src/models/clientes/).

    <blender> --background --factory-startup --python tools/clientes/bake.py -- --body <breu>/engine/v1/models \
        --assets <assets-externos> [--out assets/clientes] [--size 512] [--only m|f] [--keep]

What it writes (assets/clientes/):
  corpo-m.glb, corpo-f.glb   the body (one mesh, ~12.5 k triangles, skinned to 23 bones), the eyes, the eyebrows, the hairstyles (each
                             its own mesh on the head bone) and four hem flaps (aba_jaleco, aba_jaqueta, aba_sobretudo, aba_vestido: the
                             cast builder's build_flap, 168 to 288 triangles with the lining, skinned to the pelvis and thighs; the game
                             shows one or none). The shape keys are the body API's own parameters (body.py, version 2), each solved at
                             one end and taken from the base: peso, musculo, ombros, quadril, busto (_mais/_menos), barriga_mais, idade,
                             and the eleven controls of the face (maxilar, queixo, macas, nariz_largura, nariz_comprimento,
                             olhos_distancia, olhos_tamanho, testa, boca_largura, labios, orelhas, _mais/_menos), plus boca (the mouth
                             open). clientes.json says for each key the parameter and the values at 0 and 1 (keyInfo), so the game turns
                             a readable number into an influence; it also carries a body for each type of the cast (corpos).
                             Round 2 (2026-12-16): the bind pose is the T pose, as the cast builder's bodies are (the person's
                             decision: "use T pose"); the game reads the procedural joints against the arms let down
                             (models/clientes/index.js), so every pose, the gait and the seat stay the game's. The joints are where the
                             procedural figure has them (hips 0.94, legs 0.90 / 0.50 / 0.09, spine 1.03, shoulders 1.41 m on a figure
                             of 1.75 m). The body is the clothed one: the legs a straight trouser (the cast builder's trouser_legs,
                             exception 1), the crotch and the bust smoothed (maps.flatten), the base's holes at the waist and armpits
                             closed (maps.fill_holes), the toes merged into a shoe (maps.clothe).
  mapas-m.png, mapas-f.png   512 x 1536, three maps of the body's texture one above the other: (1) x, y high, y low of each texel's place
                             at rest; (2) z, the region (bone group) x 16, the occlusion and fine detail; (3) the lips, the beard's area, the
                             scalp. The game paints a customer's texture from them (clothes by height, the face by its masks).
  clientes.json              the bones, keys (keyInfo), flaps, bodies of the cast (corpos), hairstyles, landmarks and sizes.

The body API and the cast builder are the channel engine's (engine/v1/models/body.py and cast/), read from outside the game and not
changed. Nothing from the packs is run, only read (the base glTF, the hairstyles, the albedo for the face's fine detail, the hair texture).
Licences: Quaternius CC0, MakeHuman assets CC0 (through the engine's data). Deterministic: no clock, no random without a seed; the PNGs
are written by zlib here, so the bytes depend on the content only.
"""
import json
import math
import os
import struct
import sys
import zlib

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
GAME = os.path.normpath(os.path.join(HERE, '..', '..'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else os.environ.get('CLIENTES_' + name.strip('-').upper(), default)


BODY_DIR = arg('--body')
ASSETS = arg('--assets')
if not BODY_DIR or not ASSETS:
    sys.exit('usage: ... -- --body <breu>/engine/v1/models --assets <assets-externos>')
OUT = arg('--out', os.path.join(GAME, 'assets', 'clientes'))
SIZE = int(arg('--size', 512))
ONLY = arg('--only')
KEEP = '--keep' in argv
sys.path.insert(0, BODY_DIR)
sys.path.insert(0, HERE)
import body as BODY  # noqa: E402
import maps as MAPS  # noqa: E402
sys.path.insert(0, os.path.join(BODY_DIR, 'cast'))
import cast_character as CAST  # noqa: E402  (the cast builder's trousers and hem flaps)

QDIR = os.path.join(ASSETS, 'quaternius-base-characters', 'Universal Base Characters[Standard]')
HAIR_DIR = os.path.join(QDIR, 'Hairstyles', 'Rigged to Head Bone', 'glTF (Godot -Unreal)')
TEX_DIR = os.path.join(QDIR, 'Base Characters', 'Textures')
ALBEDO = {'male': 'T_Superhero_Male_Ligh.png', 'female': 'T_Superhero_Female_Light_BaseColor.png'}

# ---- the procedural figure's joints (models/human.js), in its units (a figure of 1.75 m) ------------------------------------------
P_HIPS, P_SPINE, P_NECK, P_HEAD = 0.94, 1.03, 1.47, 1.54
P_SHOULDER, P_ELBOW, P_WRIST = 1.41, 1.15, 0.90
P_LEG, P_KNEE, P_ANKLE = 0.90, 0.50, 0.09
BASE_H = 1.75
HEIGHT = {'male': 1.75, 'female': 1.63}          # the stature each body is solved at (ANSUR's proportions there), then scaled to 1.75

KEEP_BONES = ['root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'Head',
              'clavicle_l', 'upperarm_l', 'lowerarm_l', 'hand_l', 'clavicle_r', 'upperarm_r', 'lowerarm_r', 'hand_r',
              'thigh_l', 'calf_l', 'foot_l', 'ball_l', 'thigh_r', 'calf_r', 'foot_r', 'ball_r']
# the shape keys: name -> the body's parameters beyond the stature (the key is the difference of the vertices; the skeleton is the base's)
# The shape keys are the body API's own parameters (the channel body API, version 2): each key is
# the body solved with one parameter at an end of its range, less the body at the base's value, so the game can rebuild any body of
# the table from its readable numbers (CORPOS below, for the named types) or from the seed (the ordinary customers). The skeleton is
# the base's in every key (the procedural joints drive it). Not keys: altura (the game's own heights stay), pernas and bracos (they
# would move the joints), cabeca (the hair and the caps are rigid on the head), postura (the game's poses do the bearing).
#   name -> (parameter, value at the key's end)
BODY_PARAMS = [('peso', -1, 1), ('musculo', -1, 1), ('ombros', -1, 1), ('quadril', -1, 1), ('busto', -1, 1), ('barriga', None, 1)]
KEYS = {}
for _p, _lo, _hi in BODY_PARAMS:
    KEYS[_p + '_mais'] = (_p, _hi)
    if _lo is not None:
        KEYS[_p + '_menos'] = (_p, _lo)
KEYS['idade'] = ('idade', 75)
BODY_KEYS = list(KEYS)
# the base's own values (the zero of every key): an ordinary adult of the sex, the shoulders and trunk a little broader than the
# regular base (round 2: they read narrow against the procedural figure's long legs), the woman's bust brought down as a blouse lays it
PROP = {'male': {'ombros': 0.6, 'busto': 0.4, 'pescoco': 0.4, 'quadril': 0.2},
        'female': {'ombros': 0.5, 'busto': -0.6, 'quadril': 0.4}}
for _c in BODY.FACE_CONTROLS:
    KEYS[_c + '_mais'] = (_c, 1)
    KEYS[_c + '_menos'] = (_c, -1)
FACE_KEYS = [k for k in KEYS if k not in BODY_KEYS]
EXPORT_KEYS = BODY_KEYS + FACE_KEYS + ['boca']


# The body of each named type of the cast (data/cast.json), by its outfit (the `roupa` that names it), in the API's readable numbers
# (sexo, idade in years, peso, musculo and the proportions and the face from -1 to 1). Not the height:
# the game's procedural figure keeps its own (the joints, the walk, the counter's reach). A parameter left out is the base's.
# The ordinary customers have no row: their numbers come from the seed, within the same ranges (models/clientes/index.js).
CORPOS = {
    'morador': {'tipo': 'Morador de rua', 'sexo': 'masculino', 'idade': 55, 'peso': -0.6, 'musculo': -0.3, 'ombros': -0.2,
                'maxilar': 0.3, 'macas': 0.7, 'nariz_comprimento': 0.4, 'testa': 0.2},
    'caminhoneiro': {'tipo': 'Motorista de caminhão', 'sexo': 'masculino', 'idade': 50, 'peso': 0.5, 'musculo': 0.3, 'barriga': 0.6,
                     'ombros': 0.4, 'maxilar': 0.6, 'queixo': 0.3, 'nariz_largura': 0.5},
    'enfermeira': {'tipo': 'Enfermeira saindo do plantão', 'sexo': 'feminino', 'idade': 40, 'peso': 0.0, 'quadril': 0.2,
                   'maxilar': -0.2, 'queixo': 0.3, 'olhos_tamanho': 0.4, 'nariz_comprimento': -0.2},
    'festa-ele': {'tipo': 'Casal voltando de festa (ele)', 'sexo': 'masculino', 'idade': 27, 'peso': -0.1, 'musculo': 0.3, 'ombros': 0.3,
                  'maxilar': 0.2, 'nariz_largura': -0.3, 'olhos_distancia': 0.3},
    'festa-ela': {'tipo': 'Casal voltando de festa (ela)', 'sexo': 'feminino', 'idade': 26, 'peso': -0.2, 'quadril': 0.3,
                  'labios': 0.7, 'nariz_largura': -0.4, 'queixo': -0.3, 'macas': 0.5},
    'terno-gasto': {'tipo': 'Homem de terno gasto', 'sexo': 'masculino', 'idade': 48, 'peso': 0.1, 'musculo': -0.3, 'barriga': 0.3,
                    'ombros': -0.2, 'testa': 0.4, 'nariz_comprimento': 0.5, 'maxilar': -0.2},
    'reclamao': {'tipo': 'O que reclama do preço', 'sexo': 'masculino', 'idade': 60, 'peso': 0.6, 'barriga': 0.8, 'musculo': -0.2,
                 'queixo': -0.4, 'nariz_largura': 0.6, 'maxilar': 0.3, 'orelhas': 0.3},
    'aposentado': {'tipo': 'O que paga com nota rasgada', 'sexo': 'masculino', 'idade': 70, 'peso': -0.2, 'musculo': -0.5,
                   'ombros': -0.3, 'macas': 0.5, 'orelhas': 0.6, 'nariz_comprimento': 0.6},
    'bebado': {'tipo': 'O bêbado que não quer sair', 'sexo': 'masculino', 'idade': 45, 'peso': 0.4, 'barriga': 0.7, 'musculo': -0.4,
               'nariz_largura': 0.7, 'maxilar': 0.4, 'olhos_tamanho': -0.4},
    'jaqueta-escura': {'tipo': 'O carro de vidro escuro', 'sexo': 'masculino', 'idade': 35, 'peso': 0.2, 'musculo': 0.6, 'ombros': 0.6,
                       'maxilar': 0.8, 'queixo': 0.5, 'testa': -0.3},
    'moletom': {'tipo': 'O que pede o banheiro e não sai', 'sexo': 'masculino', 'idade': 25, 'peso': -0.4, 'musculo': -0.2,
                'ombros': -0.3, 'maxilar': -0.4, 'olhos_tamanho': 0.5, 'queixo': -0.3},
    # (the one without a shadow: every number at the base's, a face of averages, on purpose)
    'camiseta': {'tipo': 'O cliente sem sombra', 'sexo': 'masculino', 'idade': 33},
    'frentista-antigo': {'tipo': 'A figura de uniforme antigo', 'sexo': 'masculino', 'idade': 58, 'peso': -0.3, 'musculo': 0.1,
                         'ombros': 0.2, 'maxilar': 0.5, 'macas': 0.4, 'testa': 0.3},
    'taxista-dona': {'tipo': 'Dona Cida', 'sexo': 'feminino', 'idade': 68, 'peso': 0.3, 'quadril': 0.4, 'barriga': 0.3,
                     'maxilar': -0.1, 'queixo': -0.2, 'macas': 0.3, 'nariz_comprimento': 0.3},
    'entregador': {'tipo': 'Rafael', 'sexo': 'masculino', 'idade': 26, 'peso': -0.3, 'musculo': 0.2, 'ombros': 0.1,
                   'maxilar': 0.3, 'nariz_comprimento': -0.3, 'testa': -0.2},
    'sobretudo': {'tipo': 'O homem das 03:33', 'sexo': 'masculino', 'idade': 45, 'peso': -0.5, 'musculo': -0.1,
                  'macas': 0.7, 'testa': 0.5, 'maxilar': -0.3, 'orelhas': 0.3},
}


# the hem flaps: name -> (top, hem, half the front opening at z, build_flap's options). The coats hang open from the waist (the
# trousers show between the fronts; `clear` 0.6: closer to the legs than the builder's default, as Osmar's cardigan, so the arms hang
# clear of them), the dress is closed and rides on the knees.
def _coat_open(z):
    return 0.014 + 0.05 * (1.0 - min(1.0, max(0.0, (z - 0.55) / 0.40)))


FLAPS = {
    'aba_jaleco': (0.99, 0.62, _coat_open, {'rings': (0.95, 0.88, 0.76), 'clear': 0.6}),
    'aba_jaqueta': (0.99, 0.86, _coat_open, {'rings': (0.95, 0.91), 'clear': 0.6}),
    'aba_sobretudo': (0.99, 0.46, _coat_open, {'rings': (0.95, 0.875, 0.75, 0.62), 'clear': 0.6}),
    'aba_vestido': (1.02, 0.52, lambda z: 0.0, {'M': 12, 'rings': (0.975, 0.92, 0.82, 0.70, 0.60), 'straight': 0.95,
                                                'calf': 0.25, 'knee': P_KNEE}),
}
FLAP_KEYS = ['peso_mais', 'peso_menos', 'quadril_mais', 'barriga_mais']


def key_from(sex, k):
    p, v = KEYS[k]
    return 25.0 if p == 'idade' else PROP[sex].get(p, 0.0)


# hairstyles: game name -> (file, the sex whose Superhero head it was made on)
HAIRS = {
    'curto': ('Hair_SimpleParted.gltf', 'male'), 'raspado': ('Hair_Buzzed.gltf', 'male'), 'raspado_f': ('Hair_BuzzedFemale.gltf', 'female'),
    'longo': ('Hair_Long.gltf', 'female'), 'coque': ('Hair_Buns.gltf', 'female'), 'barba': ('Hair_Beard.gltf', 'male'),
}
HAIRS_OF = {'male': ['curto', 'raspado', 'longo', 'barba'], 'female': ['curto', 'raspado_f', 'longo', 'coque']}
REGIONS = {'head': 1, 'neck': 2, 'chest': 3, 'belly': 4, 'pelvis': 5, 'upperarm': 6, 'forearm': 7, 'hand': 8, 'thigh': 9, 'shin': 10, 'foot': 11, 'mouth': 12}


def log(*a):
    print('CLIENTES', *a, flush=True)


def kept_of(name, parent):
    while name not in KEEP_BONES:
        name = parent[name]
    return name


def region_of(bone):
    if bone == 'Head':
        return 'head'
    if bone == 'neck_01':
        return 'neck'
    if bone in ('spine_02', 'spine_03') or bone.startswith('clavicle'):
        return 'chest'
    if bone == 'spine_01':
        return 'belly'
    if bone in ('pelvis', 'root'):
        return 'pelvis'
    if bone.startswith('upperarm'):
        return 'upperarm'
    if bone.startswith('lowerarm'):
        return 'forearm'
    if bone.startswith('hand'):
        return 'hand'
    if bone.startswith('thigh'):
        return 'thigh'
    if bone.startswith('calf'):
        return 'shin'
    return 'foot'


# ---- rotations and dual quaternions (numpy) --------------------------------------------------------------------------------------
def rot(axis, ang):
    a = np.asarray(axis, float); a = a / np.linalg.norm(a)
    x, y, z = a; c, s = math.cos(ang), math.sin(ang); C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s],
                     [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
                     [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


def quat_of(R):
    m = R; t = np.trace(m)
    if t > 0:
        s = math.sqrt(t + 1.0) * 2; return np.array([0.25 * s, (m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s])
    i = int(np.argmax([m[0, 0], m[1, 1], m[2, 2]]))
    if i == 0:
        s = math.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2; return np.array([(m[2, 1] - m[1, 2]) / s, 0.25 * s, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s])
    if i == 1:
        s = math.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2; return np.array([(m[0, 2] - m[2, 0]) / s, (m[0, 1] + m[1, 0]) / s, 0.25 * s, (m[1, 2] + m[2, 1]) / s])
    s = math.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2; return np.array([(m[1, 0] - m[0, 1]) / s, (m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, 0.25 * s])


def qmul(a, b):
    w1, x1, y1, z1 = np.moveaxis(a, -1, 0); w2, x2, y2, z2 = np.moveaxis(b, -1, 0)
    return np.stack([w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2, w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
                     w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2, w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2], -1)


def dqs(X, W, transforms):
    """Dual-quaternion skinning of points X (n, 3) by weights W (n, bones) and per-bone rigid transforms [(R, t)]: the volume of a
    joint turned far (the arms let down from the T pose) is kept, where the linear blend would pinch it."""
    qr = np.stack([quat_of(R) for R, _ in transforms])
    qt = np.stack([np.concatenate([[0.0], t]) for _, t in transforms])
    qd = 0.5 * qmul(qt, qr)
    ref = qr[np.argmax(W, 1)]
    sgn = np.sign(np.einsum('vk,bk->vb', ref, qr)); sgn[sgn == 0] = 1
    Wb = W * sgn
    br = Wb @ qr; bd = Wb @ qd
    n = np.linalg.norm(br, axis=1, keepdims=True); br /= n; bd /= n
    w, v = br[:, :1], br[:, 1:]
    # rotation of X by br, then the translation 2 * (w0 * vd - wd * v0 + v0 x vd)
    rx = X + 2 * np.cross(v, np.cross(v, X) + w * X)
    wd, vd = bd[:, :1], bd[:, 1:]
    tr = 2 * (w * vd - wd * v + np.cross(v, vd))
    return rx + tr


# ---- the body --------------------------------------------------------------------------------------------------------------------
def solve_body(b, sex):
    H0 = HEIGHT[sex]
    base = b.base_delta()
    r0 = b.solve({'altura': H0, **PROP[sex]}, base=base)
    keys = {k: b.solve({'altura': H0, **PROP[sex], par: val, **({'postura': 0} if par == 'idade' else {})}, base=base)
            for k, (par, val) in KEYS.items()}
    floor = float(r0['V'][:, 2].min())
    S = BASE_H / H0

    def norm(X):
        X = np.array(X, float); X[..., 2] -= floor; return X * S
    out = {'V': norm(r0['V']), 'eyes': norm(r0['eyes']), 'brows': norm(r0['brows']),
           'heads': {n: norm(h) for n, h in r0['heads'].items()}, 'tails': {n: norm(t) for n, t in r0['tails'].items()},
           'keys': {k: norm(r['V']) for k, r in keys.items()}, 'head': r0['head'], 'floor': floor, 'S': S,
           'keys_eyes': {k: norm(r['eyes']) for k, r in keys.items()}, 'keys_brows': {k: norm(r['brows']) for k, r in keys.items()},
           'measures': r0['measures'], 'held': {k: r['held'] for k, r in keys.items()}}
    return out


def retarget(b, s):
    """Moves the joints to the procedural figure's (the skin stretched along each segment, the sole kept on the floor), then lets the
    arms down from the T pose (dual quaternions) with the fingers a little curled. Returns the new rest of the body, the keys, the eyes,
    the brows, the bone heads and tails, the head's displacement and the per-vertex transform of the arms (for the hair: the head is
    rigid)."""
    H, T = s['heads'], s['tails']
    V = s['V']
    names, parent = b.names, b.parent
    # the displacements of the landmark joints (only up and down for the trunk and legs, along the arm for the arms in T pose)
    hipz = 0.5 * (H['thigh_l'][2] + H['thigh_r'][2]); kneez = 0.5 * (H['calf_l'][2] + H['calf_r'][2]); anklez = 0.5 * (H['foot_l'][2] + H['foot_r'][2])
    shz = 0.5 * (H['upperarm_l'][2] + H['upperarm_r'][2])
    d_hip, d_knee, d_ankle = P_LEG - hipz, P_KNEE - kneez, P_ANKLE - anklez
    d_sh = P_SHOULDER - shz
    d_neck = 0.7 * d_sh
    d_head = 0.5 * d_sh
    waistz = 1.0
    log(f'joints: hip {hipz:.3f} knee {kneez:.3f} ankle {anklez:.3f} shoulder {shz:.3f} neck {H["neck_01"][2]:.3f} head {H["Head"][2]:.3f}')

    def trunk_dz(z):
        return np.interp(z, [hipz, waistz, shz, H['neck_01'][2], H['Head'][2]], [d_hip, 0.0, d_sh, d_neck, d_head])
    # the arms' lengths in the T pose: the elbow 0.26 from the shoulder, the wrist 0.25 from the elbow (the procedural figure's)
    arm = {}
    for sd, sg in (('l', 1), ('r', -1)):
        sh, el, wr = H['upperarm_' + sd], H['lowerarm_' + sd], H['hand_' + sd]
        arm[sd] = {'sg': sg, 'sh': sh, 'el': el, 'wr': wr, 'd_el': (P_SHOULDER - P_ELBOW) - abs(el[0] - sh[0]),
                   'd_wr': (P_SHOULDER - P_WRIST) - abs(wr[0] - sh[0])}
    W = b.W
    dom = np.array([names[i] for i in np.argmax(W, 1)])
    D = np.zeros_like(V)
    # per bone, the displacement of the points it carries (blended by the weights)
    def seg(z, za, zb, da, db):
        t = np.clip((za - z) / (za - zb), 0, 1); return da + (db - da) * t
    for i, n in enumerate(names):
        w = W[:, i]
        m = w > 0
        if not m.any():
            continue
        z = V[m, 2]; x = V[m, 0]
        k = kept_of(n, parent)
        d = np.zeros((m.sum(), 3))
        if k.startswith('thigh'):
            d[:, 2] = seg(z, hipz, kneez, d_hip, d_knee)
        elif k.startswith('calf'):
            d[:, 2] = seg(z, kneez, anklez, d_knee, d_ankle)
        elif k.startswith(('foot', 'ball')):
            d[:, 2] = d_ankle * np.clip(z / anklez, 0, 1)
        elif k.startswith(('upperarm', 'lowerarm', 'hand')):
            a = arm[k[-1]]; sg = a['sg']
            u = (x - a['sh'][0]) * sg                                  # metres along the arm from the shoulder
            le, lw = abs(a['el'][0] - a['sh'][0]), abs(a['wr'][0] - a['sh'][0])
            along = np.interp(u, [0.0, le, lw], [0.0, a['d_el'], a['d_wr']])
            d[:, 0] = sg * along
            d[:, 2] = d_sh
        elif k == 'Head':
            d[:, 2] = d_head
        else:
            d[:, 2] = trunk_dz(z)
        D[m] += w[m, None] * d
    def disp_like(X):
        return X + D
    V1 = V + D
    keys1 = {k: X + D for k, X in s['keys'].items()}
    eyes1 = s['eyes'] + np.array([0, 0, d_head]); brows1 = s['brows'] + np.array([0, 0, d_head])
    keys_eyes = {k: X + np.array([0, 0, d_head]) for k, X in s['keys_eyes'].items()}
    keys_brows = {k: X + np.array([0, 0, d_head]) for k, X in s['keys_brows'].items()}
    # the new joints
    H1 = {n: H[n].copy() for n in names}; T1 = {n: T[n].copy() for n in names}

    def move(n, dz=0.0, dx=0.0):
        H1[n] = H1[n] + np.array([dx, 0, dz])
    for n in names:
        k = kept_of(n, parent)
        if k.startswith('thigh'):
            pass
        if n.startswith(('index', 'middle', 'ring', 'pinky', 'thumb')) or n.startswith('hand'):
            a = arm[n[-1]]; move(n, d_sh, a['sg'] * a['d_wr'])
        elif n.startswith('lowerarm'):
            a = arm[n[-1]]; move(n, d_sh, a['sg'] * a['d_el'])
        elif n.startswith('upperarm'):
            move(n, d_sh)
        elif n.startswith('clavicle'):
            move(n, trunk_dz(H[n][2]))
        elif n.startswith('thigh'):
            H1[n][2] = P_LEG
        elif n.startswith('calf'):
            H1[n][2] = P_KNEE
        elif n.startswith('foot'):
            H1[n][2] = P_ANKLE
        elif n.startswith('ball'):
            pass
        elif n == 'pelvis':
            H1[n][2] = P_HIPS
        elif n == 'spine_01':
            H1[n][2] = P_SPINE
        elif n in ('spine_02', 'spine_03'):
            move(n, trunk_dz(H[n][2]))
        elif n == 'neck_01':
            move(n, d_neck)
        elif n == 'Head':
            move(n, d_head)
    for sd in 'lr':
        H1['upperarm_' + sd][2] = P_SHOULDER; H1['lowerarm_' + sd][2] = P_SHOULDER; H1['hand_' + sd][2] = P_SHOULDER
    # ---- the fingers curled a little; the body stays in the T pose (the person's decision, round 2: "use T pose"; the cast builder's
    # bodies are made so: the trousers, the flaps and the occlusion want the arms out of the way), and the game turns the arms down
    # by the bones (models/clientes/index.js: the rest the procedural joints are read against is the arms let down). The arms let down
    # here too (90 degrees about the front axis through the shoulder, dual quaternions), but only for the paint's map of where each
    # texel hangs at rest (sleeves are painted by height).
    CURL = {'index': 0.22, 'middle': 0.26, 'ring': 0.3, 'pinky': 0.34, 'thumb': 0.12}

    def chain(arm_down):
      G = {}
      for n in names:
        par = parent[n]
        Gp = G[par] if par else (np.eye(3), np.zeros(3))
        R, t = Gp
        local = None
        if n.startswith('upperarm') and arm_down:
            sg = 1 if n.endswith('_l') else -1
            local = rot([0, 1, 0], sg * math.pi / 2)              # x -> -z for the left arm: the palm turns in, the thumb stays in front
        else:
            fk = next((f for f in CURL if n.startswith(f)), None)
            if fk and not n.endswith(('_04_leaf_l', '_04_leaf_r')):
                sg = 1 if n.endswith('_l') else -1
                axis = [0, sg, 0] if fk != 'thumb' else [0, 0, -sg]
                local = rot(axis, CURL[fk] * (0.6 if n[-4:-2] == '01' else 1.0))
        if local is not None:
            p = R @ H1[n] + t                                         # the joint where the parents have put it
            Rn = local @ R
            tn = p - local @ p + local @ t
            G[n] = (Rn, tn)
        else:
            G[n] = (R, t)
      return G
    G = chain(False)
    transforms = [G[n] for n in names]
    V2 = dqs(V1, W, transforms)
    V2_down = dqs(V1, W, [chain(True)[n] for n in names])
    keys2 = {k: dqs(X, W, transforms) for k, X in keys1.items()}
    H2, T2 = {}, {}
    for n in names:
        par = parent[n]
        R, t = G[par] if par else (np.eye(3), np.zeros(3))
        H2[n] = R @ H1[n] + t
    for n in names:
        R, t = G[n]
        T2[n] = R @ (T[n] + (H1[n] - H[n])) + t
    # the arms' tails: straight to the next joint
    for sd in 'lr':
        T2['upperarm_' + sd] = H2['lowerarm_' + sd].copy(); T2['lowerarm_' + sd] = H2['hand_' + sd].copy()
        T2['thigh_' + sd] = H2['calf_' + sd].copy(); T2['calf_' + sd] = H2['foot_' + sd].copy()
    return {'V': V2, 'keys': keys2, 'eyes': eyes1, 'brows': brows1, 'keys_eyes': keys_eyes, 'keys_brows': keys_brows, 'heads': H2, 'tails': T2, 'd_head': d_head, 'V_t': V1, 'V_down': V2_down, 'dom': dom}


# ---- the hairstyles --------------------------------------------------------------------------------------------------------------
def head_box(V, w):
    X = V[w > 0.999]
    return X.min(0), X.max(0)


def load_hair(fname):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(HAIR_DIR, fname))
    new = [o for o in bpy.data.objects if o not in before]
    mesh = next(o for o in new if o.type == 'MESH' and not o.name.startswith('Icosphere'))
    me = mesh.data
    X = np.array([tuple(mesh.matrix_world @ v.co) for v in me.vertices])
    me.calc_loop_triangles()
    tri = np.array([t.vertices[:] for t in me.loop_triangles])
    uvl = me.uv_layers[0].data
    tuv = np.array([[tuple(uvl[li].uv) for li in t.loops] for t in me.loop_triangles])
    mat = me.materials[0].name if me.materials else ''
    for o in new:
        bpy.data.objects.remove(o, do_unlink=True)
    return X, tri, tuv, mat


def fit_hair(X, from_sex, to_sex, boxes):
    """A hairstyle made on one Superhero head put on the other: scaled box to box (the scalp is a shell; the heads differ by size)."""
    if from_sex == to_sex:
        return X
    (a0, a1), (b0, b1) = boxes[from_sex], boxes[to_sex]
    ca, cb = (a0 + a1) / 2, (b0 + b1) / 2
    k = (b1 - b0) / (a1 - a0)
    return (X - ca) * k + cb


# ---- writing ---------------------------------------------------------------------------------------------------------------------
def png(path, rgb):
    """An 8-bit RGB PNG written here (zlib level 9, no date): the same pixels give the same bytes."""
    h, w, _ = rgb.shape
    raw = b''.join(b'\x00' + rgb[y].astype(np.uint8).tobytes() for y in range(h))

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    data = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(data)


def image_from(name, rgb):
    """A Blender image from an (h, w, 3) uint8 array (row 0 at the top), kept as it is (no colour management)."""
    h, w, _ = rgb.shape
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    a = np.ones((h, w, 4), np.float32); a[:, :, :3] = rgb[::-1] / 255.0
    img.pixels.foreach_set(a.ravel())
    img.pack()
    img.file_format = 'PNG'
    return img


def material(name, img=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    bs = m.node_tree.nodes['Principled BSDF']
    bs.inputs['Roughness'].default_value = 1.0
    if img is not None:
        t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img
        m.node_tree.links.new(t.outputs['Color'], bs.inputs['Base Color'])
    return m


def to_bl(X):
    return [tuple(p) for p in X]


def build_armature(name, H, T, parent):
    ad = bpy.data.armatures.new(name)
    arm = bpy.data.objects.new(name, ad)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    eb = ad.edit_bones
    for n in KEEP_BONES:
        e = eb.new(n)
        h, t = Vector(H[n]), Vector(T[n])
        if (t - h).length < 0.02:
            t = h + Vector((0, 0, 0.05)) if n in ('root',) else h + (t - h).normalized() * 0.03 if (t - h).length > 1e-6 else h + Vector((0, 0, 0.03))
        e.head, e.tail = h, t
        e.roll = 0.0
    for n in KEEP_BONES:
        p = parent[n]
        while p is not None and p not in KEEP_BONES:
            p = parent[p]
        if p:
            eb[n].parent = eb[p]
        eb[n].use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    return arm


def mesh_object(name, V, tris, tuv, mat, arm=None, groups=None, keys=None, smooth=True, normals=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(to_bl(V), [], [tuple(int(i) for i in t) for t in tris])
    me.update()
    uv = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        poly.use_smooth = smooth
        for j, li in enumerate(poly.loop_indices):
            uv.data[li].uv = tuple(tuv[poly.index][j])
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if keys:
        ob.shape_key_add(name='Basis', from_mix=False)
        for k, X in keys.items():
            sk = ob.shape_key_add(name=k, from_mix=False)
            sk.data.foreach_set('co', np.asarray(X, np.float32).ravel())
        me.update()
    if arm is not None:
        for n in KEEP_BONES:
            ob.vertex_groups.new(name=n)
        if groups is not None:
            for bi, n in enumerate(KEEP_BONES):
                g = ob.vertex_groups[n]
                col = groups[:, bi]
                nz = np.nonzero(col > 1e-4)[0]
                for i in nz:
                    g.add([int(i)], float(col[i]), 'REPLACE')
        ob.parent = arm
        mod = ob.modifiers.new('Armature', 'ARMATURE'); mod.object = arm
    if normals is not None:
        me.normals_split_custom_set_from_vertices([tuple(n) for n in normals])
    return ob


def prune(W, names, parent, top=4):
    """The 65 bones' weights onto the 23 kept ones (a finger's to the hand, a leaf's to its bone), the four largest kept, summing to 1."""
    out = np.zeros((W.shape[0], len(KEEP_BONES)))
    col = {n: KEEP_BONES.index(kept_of(n, parent)) for n in names}
    for i, n in enumerate(names):
        out[:, col[n]] += W[:, i]
    if top:
        order = np.argsort(-out, 1)
        cut = np.zeros_like(out, bool)
        np.put_along_axis(cut, order[:, :top], True, 1)
        out = np.where(cut, out, 0.0)
    s = out.sum(1, keepdims=True); s[s == 0] = 1
    return out / s


def head_fit(V, w_head, lm):
    """The head's size where a cap, glasses or a hood sit (game frame): the half width at the temples (in front of the ears) and
    the crown's box above the brows."""
    H = V[w_head > 0.9]
    e = lm['eye']
    band = H[(np.abs(H[:, 2] - e[2]) < 0.012) & (H[:, 1] < lm['headC'][1] - 0.01)]
    crown = H[(H[:, 2] > e[2] + 0.015) & (H[:, 2] < e[2] + 0.07)]
    r4 = lambda x: round(float(x), 4)
    return {'temple': r4(np.abs(band[:, 0]).max()), 'crownY': r4(e[2] + 0.04), 'halfW': r4(np.abs(crown[:, 0]).max()),
            'front': r4(-crown[:, 1].min()), 'back': r4(-crown[:, 1].max())}


def bake(sex, boxes, hairs_raw, report):
    tag = 'm' if sex == 'male' else 'f'
    b = BODY.Body(sex, ASSETS, version=2)
    s = solve_body(b, sex)
    log(sex, 'solved: stature', round(s['measures']['stature']), 'mm at', HEIGHT[sex], 'm, scale to 1.75:', round(s['S'], 4))
    rt = retarget(b, s)
    V, keys = rt['V'], rt['keys']
    me = b.ob['body'].data
    me.calc_loop_triangles()
    tris = np.array([t.vertices[:] for t in me.loop_triangles])
    uvl = me.uv_layers[0].data
    tuv = np.array([[tuple(uvl[li].uv) for li in t.loops] for t in me.loop_triangles])
    albedo = MAPS.read_image(os.path.join(TEX_DIR, ALBEDO[sex]))
    eyes_c = rt['eyes'].mean(0)
    lm = MAPS.landmarks(b, rt, s, albedo)
    # the boca key (the jaw let down a little, the lips parting: falando), made on the rest
    keys['boca'] = MAPS.jaw_key(V, b.w_head, lm)
    # the body's keys leave the head where it is (the eyes, brows and hair are their own meshes), the face's keys stay under the eyes
    wh = np.clip(b.w_head, 0, 1)[:, None]
    for k in BODY_KEYS:
        keys[k] = V + (keys[k] - V) * (1 - wh)
    # (the face's keys stop half way up the forehead: the scalp stays under the rigid hairstyles and caps)
    below_eyes = MAPS.smoothstep(lm['eye'][2] + 0.075, lm['eye'][2] + 0.045, V[:, 2])[:, None]
    for k in FACE_KEYS:
        keys[k] = V + (keys[k] - V) * wh * below_eyes
    for k in KEYS:
        d = np.linalg.norm(keys[k] - V, axis=1)
        log(f'key {k}: max {d.max() * 1000:.1f} mm, mean {d.mean() * 1000:.2f} mm')
    log('landmarks', {k: (np.round(v, 3).tolist() if hasattr(v, 'shape') else v) for k, v in lm.items()})
    # ---- the clothed body (every customer wears clothes and shoes; the paint is the clothes): the anatomy of the trunk, the hips and
    # the legs smoothed and a little puffed out, the toes merged into a shoe; the same change on every key
    reg_v = np.array([REGIONS[region_of(kept_of(n, b.parent))] for n in rt['dom']])
    RW = {REGIONS['neck']: (0.25, 6, 0.0), REGIONS['chest']: (1.0, 14, 0.004), REGIONS['belly']: (1.0, 16, 0.005), REGIONS['pelvis']: (1.0, 90, 0.010),
          REGIONS['upperarm']: (0.7, 10, 0.003), REGIONS['forearm']: (0.35, 6, 0.0), REGIONS['thigh']: (1.0, 36, 0.010), REGIONS['shin']: (1.0, 20, 0.009),
          REGIONS['foot']: (1.0, 40, 0.004)}
    cw = np.array([RW.get(r, (0, 0, 0))[0] for r in reg_v]); ci = np.array([RW.get(r, (0, 0, 0))[1] for r in reg_v]); cf = np.array([RW.get(r, (0, 0, 0))[2] for r in reg_v])
    cw *= np.clip(1 - b.w_head, 0, 1) * np.clip(1 - b.w_hand['l'] - b.w_hand['r'], 0, 1)
    V_bare = V.copy()
    Dc = MAPS.clothe(V, tris, cw, ci, cf) - V
    V = V + Dc
    for k in keys:
        keys[k] = keys[k] + Dc
    log('clothed: max', round(float(np.linalg.norm(Dc, axis=1).max()) * 1000, 1), 'mm')
    # ---- round 2 (the person's decisions of 2026-11-28): the legs in the shape of straight trousers, the groin smoothed flat, the
    # woman's bust brought down under the blouse; each key gets the same treatment on its own points (a heavier body, wider trousers)
    not_hand = np.clip(1 - b.w_head - b.w_hand['l'] - b.w_hand['r'], 0, 1)
    mid = (np.abs(V[:, 0]) < 0.015) & (V[:, 2] < 1.0) & (reg_v == REGIONS['pelvis'])          # (the trunk's lowest point between the legs)
    zc = float(V[mid, 2].min())
    leg = np.isin(reg_v, [REGIONS['thigh'], REGIONS['shin']])
    # the hips under trousers: the groin's bulge and the buttocks smoothed down (only the trunk's points: pulling the legs' inner sides
    # in would open the crotch)
    crotch_w = (reg_v == REGIONS['pelvis']) * (1 - MAPS.smoothstep(zc + 0.12, zc + 0.19, V[:, 2])) * not_hand
    chest_c = float(np.median(V[reg_v == REGIONS['chest'], 1]))
    bust_w = (np.isin(reg_v, [REGIONS['chest'], REGIONS['belly']]) * MAPS.smoothstep(1.08, 1.16, V[:, 2]) * (1 - MAPS.smoothstep(1.33, 1.40, V[:, 2]))
              * MAPS.smoothstep(chest_c + 0.01, chest_c - 0.04, V[:, 1]) * not_hand)
    bust_passes = 90 if sex == 'female' else 8
    Wk = prune(b.W, b.names, b.parent)
    # the cast builder's straight trousers (character.trouser_legs) on this body: from just under the crotch to the hem over the shoe,
    # the knee at the procedural figure's (its seat smoothing is left out: it welds the mesh's doubled vertices; the seat is smoothed
    # here by `crotch_w`, on the welded mesh)
    TROUSERS = dict(top=zc - 0.015, hem=0.10, knee_z=P_KNEE, knee=1.0, knee_min=0.56, flare=0.04, seat=0, gap=0.016)

    def trousers(X):
        me = bpy.data.meshes.new('calca')
        me.from_pydata(to_bl(X), [], [tuple(int(i) for i in t) for t in tris])
        ob = bpy.data.objects.new('calca', me)
        bpy.context.scene.collection.objects.link(ob)
        top_b = np.argmax(Wk, 1)
        for bi, n in enumerate(KEEP_BONES):
            g = ob.vertex_groups.new(name=n)
            ids = np.nonzero(top_b == bi)[0]
            if len(ids):
                g.add([int(i) for i in ids], 1.0, 'REPLACE')
        CAST.trouser_legs(ob, TROUSERS)
        out = np.array([tuple(v.co) for v in me.vertices])
        bpy.data.objects.remove(ob, do_unlink=True); bpy.data.meshes.remove(me)
        return out

    def dress_shape(X):
        X = trousers(X)
        X = MAPS.flatten(X, tris, crotch_w, 25)
        X = MAPS.flatten(X, tris, bust_w, bust_passes)
        return X, None
    # the base's small holes where its pieces meet (the waist, under the arms) shut, so no light shows through the trunk
    loops, gid_w = MAPS.hole_loops(V, tris)
    pick = lambda c, size: 0.95 < c[2] < 1.42 and abs(c[0]) < 0.3 and size < 0.12          # (the trunk's, not the hands' out in the T pose)
    log('holes closed:', sum(1 for _, c, sz in loops if pick(c, sz)), 'of', len(loops))
    V_pre = V
    V = dress_shape(V)[0]
    for k in keys:
        # (a face's key moves only the head: the dressed body plus its own change)
        keys[k] = dress_shape(keys[k])[0] if k in BODY_KEYS else V + (keys[k] - V_pre)
    # the legs' axes (for the trousers' paint: the side seam, the crease), at the top of the trousers and over the hem
    legs_info = {}
    for sg, sd in ((1, 'l'), (-1, 'r')):
        def centre(z):
            m = leg & (np.sign(V[:, 0]) == sg) & (np.abs(V[:, 2] - z) < 0.012)
            return [float((V[m, 0].min() + V[m, 0].max()) / 2), float((V[m, 1].min() + V[m, 1].max()) / 2), float(z)]
        legs_info[sd] = {'top': centre(zc - 0.05), 'bottom': centre(0.16)}
    xt, xuv = MAPS.fill_holes(V, tris, tuv, loops, gid_w, pick)
    tris = np.concatenate([tris, xt]); tuv = np.concatenate([tuv, xuv])
    rt['V'] = V
    log('trousers: crotch', round(zc, 3), 'legs', {k: {kk: np.round(vv, 3).tolist() for kk, vv in v.items()} for k, v in legs_info.items()})
    arms_m = np.isin(reg_v, [REGIONS['upperarm'], REGIONS['forearm'], REGIONS['hand']])
    V_tao = V                                                         # (the rest is the T pose: nothing laid against the trunk)
    # where each texel hangs with the arms down (the paint's sleeves go by height): the arms let down, the rest as dressed here
    V_map = rt['V_down'] + (V - V_bare) * (~arms_m)[:, None]
    # the eyes' and brows' triangles and uvs (read before the scene is emptied)
    small = {}
    for key in ('eyes', 'brows'):
        src = b.ob[key].data
        src.calc_loop_triangles()
        tr = np.array([t.vertices[:] for t in src.loop_triangles])
        uv0 = src.uv_layers[0].data
        small[key] = (tr, np.array([[tuple(uv0[li].uv) for li in t.loops] for t in src.loop_triangles]))
    # ---- the maps
    # the inside of the mouth (the base has a small bag behind the lips): its own region, painted dark
    mo = lm['mouth']
    ao_v = MAPS.vertex_ao(V_tao, tris)                              # (the T pose: the arms out, nothing laid against the trunk)
    # (only what the rays hardly leave: the lips' corners curve back as far, but they see the open air)
    inner = (b.w_head > 0.5) & (np.abs(V[:, 0]) < 0.032) & (np.abs(V[:, 2] - mo[2]) < 0.022) & (V[:, 1] > mo[1] + 0.004) & (V[:, 1] < mo[1] + 0.06) & (ao_v < 0.45)
    reg_v[inner] = REGIONS['mouth']
    log('mouth inside: vertices', int(inner.sum()))
    maps, stats = MAPS.bake_maps(SIZE, V_map, tris, tuv, reg_v, ao_v, albedo, b.w_head, b.w_hand['l'] + b.w_hand['r'] + b.w_foot['l'] + b.w_foot['r'], lm, REGIONS)
    png(os.path.join(OUT, f'mapas-{tag}.png'), maps)
    # ---- the objects
    bpy.ops.wm.read_factory_settings(use_empty=True)
    H, T = rt['heads'], rt['tails']
    arm = build_armature('corpo', H, T, b.parent)
    Wk = prune(b.W, b.names, b.parent)
    skin = material('pele')
    body = mesh_object('corpo', V, tris, tuv, skin, arm, Wk, keys={k: keys[k] for k in EXPORT_KEYS})
    # ---- the hem flaps (the person's exception of 2026-11-28: a coat's, a jaleco's or a dress's hem is a small piece of geometry, not
    # paint): the cast builder's build_flap on this body, skinned to the pelvis and, toward the hem, the thighs; with the keys that
    # widen the hips (the flap built again on the keyed body: same rings, same vertices)
    flaps_info = {}
    CAST.C._mats.clear()                                              # (its material cache outlives the scene emptied between the two bodies)
    # (the body is in the T pose, as the builder's are: the arms are out of the band it measures and takes the weights from)
    for fname, (z_top, hem, gap_at, kw) in FLAPS.items():
        fl = CAST.build_flap(body, fname, z_top, hem, gap_at, 0, 0.0, **kw)
        fkeys = {}
        for k in FLAP_KEYS:
            tmp_me = bpy.data.meshes.new('tmp'); tmp_me.from_pydata(to_bl(keys[k]), [], [tuple(int(i) for i in t) for t in tris])
            tmp = bpy.data.objects.new('tmp', tmp_me); bpy.context.scene.collection.objects.link(tmp)
            fk = CAST.build_flap(tmp, fname + '_k', z_top, hem, gap_at, 0, 0.0, **kw)
            fkeys[k] = [tuple(v.co) for v in fk.data.vertices]
            assert len(fkeys[k]) == len(fl.data.vertices)
            for o in (fk, tmp):
                me_ = o.data; bpy.data.objects.remove(o, do_unlink=True); bpy.data.meshes.remove(me_)
        fl.data.materials.clear(); fl.data.materials.append(material('aba'))
        fl.shape_key_add(name='Basis', from_mix=False)
        for k, X in fkeys.items():
            sk = fl.shape_key_add(name=k, from_mix=False); sk.data.foreach_set('co', np.asarray(X, np.float32).ravel())
        fl.parent = arm
        mod = fl.modifiers.new('Armature', 'ARMATURE'); mod.object = arm
        fl.data.update()
        flaps_info[fname] = {'top': z_top, 'hem': hem, 'triangles': sum(len(pl.vertices) - 2 for pl in fl.data.polygons), 'keys': FLAP_KEYS}
    log('flaps', flaps_info)
    head_i = KEEP_BONES.index('Head')
    one_head = lambda n: np.eye(len(KEEP_BONES))[np.full(n, head_i)]
    # the eyes and the brows (the base's, carried with the head)
    eye_img = image_from('olhos', MAPS.eye_texture(os.path.join(TEX_DIR, 'T_Eye_Brown.png')))
    for key, X, matname, img in (('eyes', rt['eyes'], 'olhos', eye_img), ('brows', rt['brows'], 'sobrancelha', None)):
        tr, tu = small[key]
        kx = rt['keys_' + key]
        # (the eyes and brows follow the face's keys: the API moves them with the skin; only the keys that move them at all)
        own = {k: kx[k] for k in FACE_KEYS if np.abs(kx[k] - X).max() > 1e-5}
        mesh_object('olhos' if key == 'eyes' else 'sobrancelhas', X, tr, tu, material(matname, img), arm, one_head(len(X)), keys=own or None)
    # the hairstyles, each on the head bone, carried as the head was (the base head -> the regular head -> the procedural joints)
    hd = s['head']
    Rh, sc, th = np.array(hd['rotation']), hd['scale'], np.array(hd['translation'])
    hair_imgs = {}
    tris_hair = {}
    for name in HAIRS_OF[sex]:
        fname, made_on = HAIRS[name]
        X, tr, tu, mat = hairs_raw[name]
        X = fit_hair(X, made_on, sex, boxes)
        X = (sc * (Rh @ X.T)).T + th                                  # onto the regular head (the solve's frame)
        X[:, 2] -= s['floor']; X *= s['S']; X[:, 2] += rt['d_head']    # the normalized frame, the head's own lift
        texname = 'cabelo2' if mat.endswith('2') else 'cabelo1'
        if texname not in hair_imgs:
            hair_imgs[texname] = image_from(texname, MAPS.hair_texture(os.path.join(TEX_DIR, 'T_Hair_2_BaseColor.png' if texname == 'cabelo2' else 'T_Hair_1_BaseColor.png')))
        mesh_object('cabelo_' + name, X, tr, tu, material(texname, hair_imgs[texname]), arm, one_head(len(X)))
        tris_hair[name] = int(len(tr))
    for o in bpy.data.objects:
        o.select_set(True)
    path = os.path.join(OUT, f'corpo-{tag}.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_animations=False, export_skins=True,
                              export_morph=True, export_morph_normal=False, export_morph_tangent=False, export_influence_nb=4,
                              export_def_bones=False, export_yup=True, export_apply=False, export_extras=False, export_texcoords=True,
                              export_normals=True, export_tangents=False, export_materials='EXPORT', export_image_format='AUTO')
    log('wrote', path, os.path.getsize(path), 'bytes')
    to_game = lambda p: [round(float(p[0]), 4), round(float(p[2]), 4), round(float(-p[1]), 4)]
    # the trunk's girth by height (half width and the front and back, without the arms), for the hems of skirts and coats
    arms = np.isin(reg_v, [REGIONS['upperarm'], REGIONS['forearm'], REGIONS['hand']])
    def girth(X):
        out = []
        for y in np.arange(0.40, 1.51, 0.05):
            m = (~arms) & (np.abs(X[:, 2] - y) < 0.02)
            if not m.any():
                continue
            P = X[m]
            out.append([round(float(y), 3), round(float(np.abs(P[:, 0]).max()), 4), round(float(-P[:, 1].min()), 4), round(float(P[:, 1].max()), 4)])
        return out
    gir = {'base': girth(V), **{k: girth(keys[k]) for k in ('peso_mais', 'peso_menos', 'idade', 'musculo_mais', 'ombros_mais', 'quadril_mais', 'busto_mais', 'barriga_mais')}}
    report[tag] = {
        'girth': gir,
        'triangles': {'corpo': int(len(tris)), 'olhos': None, **tris_hair},
        'keys': EXPORT_KEYS,
        'crotch': round(zc, 4),
        'legs': {sd: {kk: to_game(vv) for kk, vv in ln.items()} for sd, ln in legs_info.items()},
        'keyInfo': {k: {'param': KEYS[k][0], 'from': key_from(sex, k), 'to': KEYS[k][1]} for k in KEYS},
        'prop': PROP[sex],
        'flaps': flaps_info,
        'hairs': HAIRS_OF[sex],
        'joints': {n: to_game(H[n]) for n in KEEP_BONES},
        'landmarks': {k: (to_game(v) if hasattr(v, '__len__') and len(v) == 3 else v) for k, v in lm.items() if k in ('eye', 'eyeL', 'mouth', 'chin', 'nose', 'headTop', 'headC')},
        'headBox': head_fit(V, b.w_head, lm),
        'eyeHeight': round(float(eyes_c[2]), 4),
        'height': round(float(V[:, 2].max()), 4),
        'stature_mm': round(s['measures']['stature']), 'solvedAt': HEIGHT[sex],
        'maps': stats,
        'held': {k: v for k, v in s['held'].items() if v},
    }


def main():
    os.makedirs(OUT, exist_ok=True)
    # the hairstyles and the two Superhero heads' boxes (to carry a hairstyle from one head to the other)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    hairs_raw = {n: load_hair(f) for n, (f, _) in HAIRS.items()}
    boxes = {}
    for sex in ('male', 'female'):
        b = BODY.Body(sex, ASSETS, version=2)
        boxes[sex] = head_box(b.V0, b.w_head)
    report = {}
    for sex in ('male', 'female'):
        if ONLY and ONLY != ('m' if sex == 'male' else 'f'):
            continue
        bake(sex, boxes, hairs_raw, report)
    jp = os.path.join(OUT, 'clientes.json')
    old = {}
    if ONLY and os.path.exists(jp):
        with open(jp, encoding='utf-8') as f:
            old = json.load(f).get('bases', {})
    doc = {'_nota': 'Os corpos dos clientes do visual novo (tools/clientes/bake.py). Gerado: nao editar a mao.', 'size': SIZE,
           'corpos': CORPOS,
           'regions': REGIONS, 'bones': KEEP_BONES, 'bases': {**old, **report}}
    with open(jp, 'w', encoding='utf-8') as f:
        json.dump(doc, f, indent=1, sort_keys=True, ensure_ascii=False)
        f.write('\n')
    log('done')


main()
