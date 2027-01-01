# Round 93 (Adam, January 1, 2027: "test out a branch built in blender with
# the planets just looking like different variations of habitable toony
# worlds"). Each planet is a small cartoon world: flat seas with a lighter
# shallow rim, sandy shores, two or three greens of land dotted with round
# tree blobs, white ice at the poles and a separate layer of puffy clouds.
# Each world keeps the feel of its name (Mizuho's island sea, Kumoji's golden
# sea, Yukimi's snow, Hotaru's firefly forests and so on).
#
#   python3 art/blender/planets3d.py <out-dir> [width] [planet ...]
#
# Renders, with Cycles and a 360 degree camera in the middle of the world:
#   <id>-surface.png   the ground, equirectangular, width x width/2
#   <id>-clouds.png    the clouds on a clear background, half that size
#   <id>-preview.png   a toon-lit look at the finished world, for review
# scripts/make-planet-art.mjs turns them into the WebP files the game loads.
import bpy, math, os, sys
from mathutils import Vector

OUT = sys.argv[1]
W = int(sys.argv[2]) if len(sys.argv) > 2 else 2048

PLANETS = {
    'mizuho':   dict(sea=('#1f6fd1', '#45b3f7'), shore='#ffe49a', land=('#8be06a', '#52b84a', '#2f8f55'), peak='#ffffff', level=0.575, scale=3.0, cap=0.93, clouds=0.55, cloud='#ffffff', seed=1.3),
    'hanabi':   dict(sea=('#15808f', '#3cc8c8'), shore='#ffd9a0', land=('#ffc15a', '#f4823c', '#c9503a'), peak='#fff1dc', level=0.525, scale=1.9, cap=0.93, clouds=0.56, cloud='#fff4fa', seed=7.9, dots=('#ffe066', 0.13)),
    'tsukimi':  dict(sea=('#2c3e8f', '#5b72da'), shore='#ece6ff', land=('#a6e0cf', '#72bfae', '#8a82cc'), peak='#f7f5ff', level=0.535, scale=2.1, cap=0.93, clouds=0.56, cloud='#f4f2ff', seed=3.1),
    'kumoji':   dict(sea=('#d9951c', '#f8cc4c'), shore='#fff3c0', land=('#9bdc93', '#5cb86b', '#3f8f5a'), peak='#ffffff', level=0.54, scale=2.4, cap=0.93, clouds=0.51, cloud='#ffffff', seed=5.4),
    'sango':    dict(sea=('#0a86b0', '#38d4c6'), shore='#fff0c2', land=('#a6e36e', '#61c35c', '#3c9a4d'), peak='#ffffff', level=0.6, scale=2.8, cap=0.93, clouds=0.56, cloud='#ffffff', seed=9.2, reef='#ff86ad'),
    'yukimi':   dict(sea=('#2a6fb8', '#6cbbe9'), shore='#eef7ff', land=('#dcefff', '#8cc4a6', '#b7d3ea'), peak='#ffffff', level=0.5, scale=2.2, cap=0.55, clouds=0.55, cloud='#ffffff', seed=2.6),
    'hotaru':   dict(sea=('#11605e', '#22a08c'), shore='#e6d98f', land=('#46a852', '#22803f', '#175c31'), peak='#e8ffe0', level=0.5, scale=2.3, cap=0.93, clouds=0.57, cloud='#f1fff0', seed=6.6, dots=('#fff27a', 0.15)),
    'kaminari': dict(sea=('#3b3a8f', '#6061c9'), shore='#dccaa8', land=('#879a72', '#5f7459', '#73607f'), peak='#ecebf7', level=0.52, scale=2.0, cap=0.93, clouds=0.51, cloud='#aeb4c8', seed=4.4),
}
WHO = sys.argv[3:] or list(PLANETS)


def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c) + (1,)


class Tree:
    # A tiny helper for building shader node graphs by hand.
    def __init__(self, m):
        self.nt = m.node_tree
        for n in list(self.nt.nodes):
            self.nt.nodes.remove(n)

    def node(self, kind, **inputs):
        n = self.nt.nodes.new(kind)
        for k, v in inputs.items():
            if hasattr(n, k):
                setattr(n, k, v)
            else:
                n.inputs[k].default_value = v
        return n

    def link(self, a, b):
        self.nt.links.new(a, b)

    def math(self, op, a, b=None, clamp=False):
        n = self.node('ShaderNodeMath', operation=op, use_clamp=clamp)
        self._in(n.inputs[0], a)
        if b is not None:
            self._in(n.inputs[1], b)
        return n.outputs[0]

    def _in(self, sock, v):
        if isinstance(v, (int, float)):
            sock.default_value = v
        else:
            self.link(v, sock)

    def mix(self, fac, a, b):
        n = self.node('ShaderNodeMix', data_type='RGBA')
        self._in(n.inputs['Factor'], fac)
        if isinstance(a, tuple):
            n.inputs[6].default_value = a
        else:
            self.link(a, n.inputs[6])
        if isinstance(b, tuple):
            n.inputs[7].default_value = b
        else:
            self.link(b, n.inputs[7])
        return n.outputs[2]

    def ramp(self, fac, stops):
        n = self.node('ShaderNodeValToRGB')
        n.color_ramp.interpolation = 'CONSTANT'
        els = n.color_ramp.elements
        while len(els) < len(stops):
            els.new(0.5)
        for e, (pos, col) in zip(els, stops):
            e.position = pos
            e.color = col
        self._in(n.inputs['Fac'], fac)
        return n.outputs['Color']


def direction(t):
    tc = t.node('ShaderNodeTexCoord')
    nrm = t.node('ShaderNodeVectorMath', operation='NORMALIZE')
    t.link(tc.outputs['Object'], nrm.inputs[0])
    return nrm.outputs[0]


def noise(t, vec, scale, detail, rough, w, stretch=None):
    if stretch:
        mp = t.node('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = stretch
        t.link(vec, mp.inputs['Vector'])
        vec = mp.outputs[0]
    n = t.node('ShaderNodeTexNoise', noise_dimensions='4D')
    n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail
    n.inputs['Roughness'].default_value = rough
    n.inputs['W'].default_value = w
    t.link(vec, n.inputs['Vector'])
    return n.outputs['Fac']


def blobs(t, vec, scale, radius, w):
    v = t.node('ShaderNodeTexVoronoi', voronoi_dimensions='4D')
    v.inputs['Scale'].default_value = scale
    v.inputs['W'].default_value = w
    v.inputs['Randomness'].default_value = 0.9
    t.link(vec, v.inputs['Vector'])
    return t.math('LESS_THAN', v.outputs['Distance'], radius)


def surface_material(cfg):
    m = bpy.data.materials.new('surface'); m.use_nodes = True
    t = Tree(m)
    d = direction(t)
    L = cfg['level']
    h = noise(t, d, cfg['scale'], 7.0, 0.55, cfg['seed'])
    # a second, slower noise pushes whole continents up or down
    big = noise(t, d, cfg['scale'] * 0.45, 2.0, 0.5, cfg['seed'] + 20)
    h = t.math('ADD', t.math('MULTIPLY', h, 0.75), t.math('MULTIPLY', big, 0.25))
    deep, shallow = map(srgb, cfg['sea'])
    low, mid, high = map(srgb, cfg['land'])
    col = t.ramp(h, [
        (0.0, deep), (L - 0.055, shallow), (L, srgb(cfg['shore'])),
        (L + 0.018, low), (L + 0.075, mid), (L + 0.15, high), (L + 0.21, srgb(cfg['peak'])),
    ])
    land = t.math('GREATER_THAN', h, L + 0.018)
    inland = t.math('MULTIPLY', land, t.math('LESS_THAN', h, L + 0.15))
    # round tree blobs: a darker spot here and there on the lowland and forest
    trees = t.math('MULTIPLY', inland, blobs(t, d, 46, 0.3, cfg['seed'] + 3))
    shade = t.mix(1.0, col, (0.78, 0.82, 0.74, 1))
    shade.node.blend_type = 'MULTIPLY'
    col = t.mix(trees, col, shade)
    # a lighter fleck on the open sea, like a wave crest
    sea = t.math('LESS_THAN', h, L - 0.055)
    crest = t.math('MULTIPLY', sea, blobs(t, d, 70, 0.1, cfg['seed'] + 5))
    col = t.mix(t.math('MULTIPLY', crest, 0.35), col, (1, 1, 1, 1))
    if cfg.get('reef'):
        band = t.math('MULTIPLY', t.math('GREATER_THAN', h, L - 0.055), t.math('LESS_THAN', h, L))
        spots = t.math('GREATER_THAN', noise(t, d, 18, 2.0, 0.5, cfg['seed'] + 9), 0.56)
        col = t.mix(t.math('MULTIPLY', band, spots), col, srgb(cfg['reef']))
    if cfg.get('dots'):
        dc, r = cfg['dots']
        col = t.mix(t.math('MULTIPLY', land, blobs(t, d, 90, r, cfg['seed'] + 11)), col, srgb(dc))
    # ice caps with a wobbly edge
    sep = t.node('ShaderNodeSeparateXYZ'); t.link(d, sep.inputs[0])
    lat = t.math('ABSOLUTE', sep.outputs['Z'])
    wob = t.math('MULTIPLY', t.math('SUBTRACT', noise(t, d, 5.0, 2.0, 0.5, cfg['seed'] + 13), 0.5), 0.18)
    ice = t.math('GREATER_THAN', t.math('ADD', lat, wob), cfg['cap'])
    col = t.mix(ice, col, (0.93, 0.97, 1.0, 1))
    em = t.node('ShaderNodeEmission'); t.link(col, em.inputs['Color'])
    out = t.node('ShaderNodeOutputMaterial'); t.link(em.outputs[0], out.inputs[0])
    return m


def clouds_material(cfg):
    m = bpy.data.materials.new('clouds'); m.use_nodes = True
    t = Tree(m)
    d = direction(t)
    c = noise(t, d, 1.9, 5.0, 0.6, cfg['seed'] + 30, stretch=(1.0, 1.0, 2.2))
    puff = t.math('GREATER_THAN', c, cfg['clouds'])
    em = t.node('ShaderNodeEmission'); em.inputs['Color'].default_value = srgb(cfg['cloud'])
    tr = t.node('ShaderNodeBsdfTransparent')
    mx = t.node('ShaderNodeMixShader')
    t.link(puff, mx.inputs[0]); t.link(tr.outputs[0], mx.inputs[1]); t.link(em.outputs[0], mx.inputs[2])
    out = t.node('ShaderNodeOutputMaterial'); t.link(mx.outputs[0], out.inputs[0])
    return m


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 4
    sc.cycles.use_denoising = False
    sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.filter_size = 0.8
    return sc


def inner_sphere(sc, m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=10)
    o = bpy.context.active_object
    bpy.ops.object.shade_smooth()
    o.data.materials.append(m)
    return o


def pano_camera(sc):
    cam = bpy.data.cameras.new('pano')
    cam.type = 'PANO'
    cam.panorama_type = 'EQUIRECTANGULAR'
    co = bpy.data.objects.new('pano', cam)
    sc.collection.objects.link(co)
    co.rotation_euler = (math.radians(90), 0, math.radians(-90))
    sc.camera = co


def bake_equirect(cfg, kind, width, path):
    sc = reset()
    sc.render.resolution_x = width
    sc.render.resolution_y = width // 2
    inner_sphere(sc, surface_material(cfg) if kind == 'surface' else clouds_material(cfg))
    pano_camera(sc)
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def preview(cfg, surface_png, clouds_png, path, size=512):
    # The finished world as the game shows it: toon light with one hard
    # shadow step, clouds a little above the ground, a dark outline.
    sc = reset()
    sc.cycles.samples = 16
    sc.render.resolution_x = sc.render.resolution_y = size
    light = Vector((-0.6, -0.7, 0.5)).normalized()

    def lit(name, png, radius, alpha=False):
        m = bpy.data.materials.new(name); m.use_nodes = True
        t = Tree(m)
        tc = t.node('ShaderNodeTexCoord')
        tex = t.node('ShaderNodeTexImage', projection='SPHERE', extension='REPEAT')
        tex.image = bpy.data.images.load(png)
        # sample the equirect by the surface direction
        t.link(tc.outputs['Object'], tex.inputs['Vector'])
        geo = t.node('ShaderNodeNewGeometry')
        dot = t.node('ShaderNodeVectorMath', operation='DOT_PRODUCT'); dot.inputs[1].default_value = light
        t.link(geo.outputs['Normal'], dot.inputs[0])
        step = t.ramp(t.math('ADD', t.math('MULTIPLY', dot.outputs['Value'], 0.5), 0.5),
                      [(0.0, (0.62, 0.6, 0.78, 1)), (0.38, (1, 1, 1, 1))])
        col = t.mix(1.0, tex.outputs['Color'], step); col.node.blend_type = 'MULTIPLY'
        em = t.node('ShaderNodeEmission'); t.link(col, em.inputs['Color'])
        out = t.node('ShaderNodeOutputMaterial')
        if alpha:
            tr = t.node('ShaderNodeBsdfTransparent'); mx = t.node('ShaderNodeMixShader')
            t.link(tex.outputs['Alpha'], mx.inputs[0]); t.link(tr.outputs[0], mx.inputs[1]); t.link(em.outputs[0], mx.inputs[2])
            t.link(mx.outputs[0], out.inputs[0])
        else:
            t.link(em.outputs[0], out.inputs[0])
        bpy.ops.mesh.primitive_uv_sphere_add(segments=128, ring_count=64, radius=radius)
        o = bpy.context.active_object; bpy.ops.object.shade_smooth(); o.data.materials.append(m)
        return o

    lit('ground', surface_png, 1.0)
    lit('sky', clouds_png, 1.035, alpha=True)
    # outline hull
    om = bpy.data.materials.new('outline'); om.use_nodes = True
    t = Tree(om)
    geo = t.node('ShaderNodeNewGeometry'); em = t.node('ShaderNodeEmission'); em.inputs['Color'].default_value = (0.03, 0.03, 0.08, 1)
    tr = t.node('ShaderNodeBsdfTransparent'); mx = t.node('ShaderNodeMixShader')
    t.link(geo.outputs['Backfacing'], mx.inputs[0]); t.link(em.outputs[0], mx.inputs[1]); t.link(tr.outputs[0], mx.inputs[2])
    out = t.node('ShaderNodeOutputMaterial'); t.link(mx.outputs[0], out.inputs[0])
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=1.03)
    o = bpy.context.active_object; bpy.ops.object.shade_smooth(); o.data.materials.append(om)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.flip_normals(); bpy.ops.object.mode_set(mode='OBJECT')
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = 2.3
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co)
    co.location = (0, -6, 0); co.rotation_euler = (math.radians(90) - 0.35, 0, 0)
    co.location = Vector((0, -6 * math.cos(0.35), 6 * math.sin(0.35)))
    sc.camera = co
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


os.makedirs(OUT, exist_ok=True)
for pid in WHO:
    cfg = PLANETS[pid]
    s = os.path.join(OUT, f'{pid}-surface.png')
    c = os.path.join(OUT, f'{pid}-clouds.png')
    bake_equirect(cfg, 'surface', W, s)
    bake_equirect(cfg, 'clouds', W // 2, c)
    if os.environ.get('PREVIEW', '1') == '1':
        preview(cfg, s, c, os.path.join(OUT, f'{pid}-preview.png'))
    print('done', pid, flush=True)
