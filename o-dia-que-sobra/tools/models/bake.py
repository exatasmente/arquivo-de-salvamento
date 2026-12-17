"""Makes the models of the new picture, one area at a time (assets/<area>/*.glb): each built by tools/<area>/models.py out
of chamfered pieces in the game's frame, unwrapped into one atlas, every texel given its place and painted by paint.py, and
exported as one .glb with one hand-painted texture (JPEG, base colour only, the numbers read as they are). The large
surfaces of an area (the store's room, the apron, the facade) are its WORLD bakers (tools/loja/shell.py,
tools/patio/ground.py): tiling textures and the occlusion baked in the vertices. No model and no picture from outside, no
image model. Deterministic.

    <blender> --background --factory-startup --python tools/models/bake.py -- --area loja|patio [--out assets/<area>] [--only a,b] [--size 512] [--keep]

--keep leaves the .png of each texture beside the .glb (to look at). --size forces every atlas to one size."""
import bpy, sys, os, time, json, importlib.util
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default
AREA = arg('--area', 'loja')
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, '..', AREA))      # (the area's own models.py comes first)
import geo, atlas, paint, models   # noqa: E402

GAME = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = arg('--out', os.path.join(GAME, 'assets', AREA))
ONLY = arg('--only'); ONLY = ONLY.split(',') if ONLY else None
SIZE = int(arg('--size', 0))
KEEP = '--keep' in argv


def to_blender(p):
    """The game's frame (x, y up, z front) -> Blender's (x, -z, y); the glTF exporter (+Y up) gives the game's back."""
    return (p[0], -p[2], p[1])


def write_png(arr, path):
    n = arr.shape[0]
    img = bpy.data.images.new('out', n, n, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    rgba = np.ones((n, n, 4), np.float32); rgba[:, :, :3] = arr
    img.pixels.foreach_set(rgba.ravel()); img.filepath_raw = path; img.file_format = 'PNG'; img.save()
    bpy.data.images.remove(img)


def material(name, tex_path):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(tex_path); t.image.colorspace_settings.name = 'Non-Color'
    nt.links.new(t.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 1.0
    return m


def mesh_object(name, verts, faces, uvs, normals, mat, colors=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([to_blender(p) for p in verts], [], faces); me.update()
    uv = me.uv_layers.new(name='UVMap')
    for poly, fuv in zip(me.polygons, uvs):
        poly.use_smooth = True
        for j, li in enumerate(poly.loop_indices):
            uv.data[li].uv = tuple(fuv[j])
    me.normals_split_custom_set_from_vertices([to_blender(n) for n in normals])
    if colors is not None:
        ca = me.color_attributes.new(name='Color', type='FLOAT_COLOR', domain='POINT')
        ca.data.foreach_set('color', np.concatenate([np.asarray(colors, np.float32), np.ones((len(colors), 1), np.float32)], 1).ravel())
        me.color_attributes.active_color = ca
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob


def export(path, objs, colors=False):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=True, export_materials='EXPORT',
                              export_image_format='JPEG', export_jpeg_quality=88, export_image_quality=88, export_animations=False, export_texcoords=True,
                              export_normals=True, export_vertex_color='ACTIVE' if colors else 'NONE', export_all_vertex_colors=False)


KITS = {}      # name -> kit (the shell reads the furniture's shapes for its occlusion)


def kit_objects(name, spec, out=None, keep=None):
    """One model of SPECS: built, analysed, unwrapped, occluded and painted; one Blender object per node, all on one material.
    Returns (objects, kit, info); the texture's .png is removed unless kept (the .glb carries it)."""
    out = out or OUT; keep = KEEP if keep is None else keep
    kit = geo.Kit(); models.begin(kit)
    spec['build']()
    kit.analyse()
    KITS[name] = kit
    size = SIZE or spec.get('tex', 512)
    uvs = atlas.unwrap(kit, angle=spec.get('angle', 60.0), margin=spec.get('margin', 0.004 if size >= 1024 else 0.007))
    R = atlas.Raster(kit, uvs, size)
    R.occlusion(kit, env=spec.get('env', ()), reach=spec.get('reach', 0.06), far=spec.get('far', 0.6), step=2 if size >= 512 else 1)
    rgb = paint.paint(R, kit, spec, spec.get('details'))
    img = R.image(rgb, bg=(0.2, 0.18, 0.15))
    os.makedirs(out, exist_ok=True)
    tex = os.path.join(out, name + '.png')
    write_png(img, tex)
    mat = material(name, tex)
    # one object per node: '' is the model itself; a node's vertices are given in the frame of the group it rides on
    nodes = spec.get('nodes', {})
    objs = []
    for node in dict.fromkeys(kit.nodes.values()):
        fis = [i for i in range(len(kit.f)) if kit.nodes[kit.fpiece[i]] == node]
        remap, vs = {}, []
        for fi in fis:
            for vi in kit.f[fi]:
                if vi not in remap:
                    remap[vi] = len(vs); vs.append(vi)
        off = np.array(nodes.get(node, (0, 0, 0)), dtype=np.float64)
        verts = [tuple(np.array(kit.v[vi]) - off) for vi in vs]
        faces = [tuple(remap[vi] for vi in kit.f[fi]) for fi in fis]
        objs.append(mesh_object(node or name, verts, faces, [uvs[fi] for fi in fis], [tuple(kit.vn[vi]) for vi in vs], mat))
    return objs, kit, {'tex': tex, 'size': size, 'fill': R.fill, 'keep': keep}


def drop_texture(info):
    if not info['keep'] and os.path.exists(info['tex']):
        os.remove(info['tex'])


def bake_one(name, spec):
    t0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    objs, kit, info = kit_objects(name, spec)
    export(os.path.join(OUT, name + '.glb'), objs)
    drop_texture(info)
    lo, hi = kit.v_np.min(0), kit.v_np.max(0)
    print(f'BAKED {name}: {kit.tris()} tris, {len(kit.frames)} pieces, tex {info["size"]} ({info["fill"]:.0%} used), box {np.round(lo, 3).tolist()} .. {np.round(hi, 3).tolist()}, {time.time() - t0:.0f} s', flush=True)
    return {'tris': kit.tris(), 'tex': info['size']}


summary = {}
for name, spec in models.SPECS.items():
    if spec.get('inside'):          # (a model only a WORLD baker puts in its file)
        continue
    if ONLY and name not in ONLY:
        continue
    summary[name] = bake_one(name, spec)
# the large surfaces of the area, each a baker of its own (they may read the models' shapes for their occlusion: KITS)
for name, fn in getattr(models, 'WORLD', {}).items():
    if ONLY and name not in ONLY:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    summary[name] = fn(OUT, GAME, KITS, models.SPECS, keep=KEEP, write_png=write_png, material=material, mesh_object=mesh_object, export=export,
                       kit_objects=kit_objects, drop_texture=drop_texture)
print('SUMMARY ' + json.dumps(summary), flush=True)
