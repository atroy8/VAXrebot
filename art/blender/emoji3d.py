# Round 91 (Adam's pick, December 30, 2026): soft, toy-like 3D emoji faces,
# original designs, rendered with Blender's Python package (pip install bpy).
#
#   python3 art/blender/emoji3d.py <out-dir> [size] [personality ...]
#
# Writes <out-dir>/<personality>/<state>-<frame>.png on a transparent
# background, one file for every state and frame the game draws
# (art/source/emoji-faces.mjs FRAMES). scripts/make-emoji-faces.mjs then adds
# each state's ring and writes the small WebP files the game loads.
import bpy, bmesh, math, os, sys
from mathutils import Vector

OUT = sys.argv[1]
SIZE = int(sys.argv[2]) if len(sys.argv) > 2 else 320
PERSONALITIES = ['sunny', 'shy', 'grumpy', 'brainy', 'goofy', 'dreamy', 'sporty', 'sprout', 'kitty', 'bubbly']
FRAMES = {
    'healthy': ['idle', 'blink', 'reaction'],
    'exposed': ['idle', 'blink', 'cough'],
    'infected': ['idle', 'blink', 'cough'],
    'quarantined': ['idle', 'blink', 'sleepy'],
    'vaccinated': ['idle', 'blink', 'happy'],
    'recovered': ['idle', 'blink', 'happy'],
    'dead': ['idle', 'blink', 'reaction'],
}
WHO = sys.argv[3:] or PERSONALITIES
LINE = 0.048  # ink thickness: bolder than the first samples, to read at play size
# Round 93 (Adam, January 1, 2027: "have the smiley faces be 3d rendered in a
# toony style"). TOON=1 renders the same faces as a cartoon: flat colour with
# one hard shadow step, a small hard highlight, bolder ink, bigger eyes and a
# dark outline round the head and anything that sticks out of it.
TOON = os.environ.get('TOON', '') == '1'
# Round 93, take 2: TOY=1 renders glossy plastic toy faces to sit with the
# toy planets (Adam's mock-up page): the soft 3D look of build 9 with more
# clearcoat, bolder ink and bigger eyes, and no outline.
TOY = os.environ.get('TOY', '') == '1'
if TOON:
    LINE = 0.062
elif TOY:
    LINE = 0.056
EYE_BIG = 1.22 if TOON else 1.16 if TOY else 1.0
OUTLINE = 0.055
LIGHT = Vector((-0.55, -0.62, 0.56)).normalized()
VIEW = Vector((0, -1, 0))
# Where the hard highlight sits: up and to the left, clear of the eyes.
HALF = Vector((-0.56, -0.55, 0.62)).normalized()


def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c)


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = SIZE
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    return sc


def toon_mat(name, color, flat=False, gloss=True):
    # Lit by shader maths, not lamps: N.L through a hard step for the shadow,
    # N.H through a harder one for the highlight, all emitted, so the colours
    # come out exactly as picked.
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(em.outputs[0], out.inputs[0])
    if flat:
        em.inputs['Color'].default_value = (*color, 1)
        return m
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    dl = nt.nodes.new('ShaderNodeVectorMath'); dl.operation = 'DOT_PRODUCT'
    dl.inputs[1].default_value = LIGHT
    nt.links.new(geo.outputs['Normal'], dl.inputs[0])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.interpolation = 'CONSTANT'
    e = ramp.color_ramp.elements
    e[0].position = 0.0; e[0].color = (0.78, 0.66, 0.70, 1)
    e[1].position = 0.44; e[1].color = (1, 1, 1, 1)
    # map dot (-1..1) to 0..1
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -1; mr.inputs['From Max'].default_value = 1
    nt.links.new(dl.outputs['Value'], mr.inputs['Value'])
    nt.links.new(mr.outputs['Result'], ramp.inputs['Fac'])
    mix = nt.nodes.new('ShaderNodeMix'); mix.data_type = 'RGBA'; mix.blend_type = 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1.0
    mix.inputs[6].default_value = (*color, 1)
    nt.links.new(ramp.outputs['Color'], mix.inputs[7])
    last = mix.outputs[2]
    if gloss:
        dh = nt.nodes.new('ShaderNodeVectorMath'); dh.operation = 'DOT_PRODUCT'
        dh.inputs[1].default_value = HALF
        nt.links.new(geo.outputs['Normal'], dh.inputs[0])
        spec = nt.nodes.new('ShaderNodeMath'); spec.operation = 'GREATER_THAN'
        spec.inputs[1].default_value = 0.986
        nt.links.new(dh.outputs['Value'], spec.inputs[0])
        sm = nt.nodes.new('ShaderNodeMix'); sm.data_type = 'RGBA'
        sm.inputs[7].default_value = (1, 1, 1, 1)
        amt = nt.nodes.new('ShaderNodeMath'); amt.operation = 'MULTIPLY'; amt.inputs[1].default_value = 0.85
        nt.links.new(spec.outputs[0], amt.inputs[0])
        nt.links.new(amt.outputs[0], sm.inputs['Factor'])
        nt.links.new(last, sm.inputs[6])
        last = sm.outputs[2]
    nt.links.new(last, em.inputs['Color'])
    return m


_OUTLINE_MAT = None
def outline_mat():
    # The outline hull: black where its inside faces the camera, see-through
    # where its outside does, so only a rim shows past the silhouette.
    global _OUTLINE_MAT
    if _OUTLINE_MAT and _OUTLINE_MAT.name in bpy.data.materials:
        return _OUTLINE_MAT
    m = bpy.data.materials.new('outline'); m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Color'].default_value = (0.09, 0.05, 0.035, 1)
    tr = nt.nodes.new('ShaderNodeBsdfTransparent')
    mix = nt.nodes.new('ShaderNodeMixShader')
    nt.links.new(geo.outputs['Backfacing'], mix.inputs[0])
    nt.links.new(em.outputs[0], mix.inputs[1])
    nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs[0])
    _OUTLINE_MAT = m
    return m


def add_outlines(sc):
    for o in list(sc.collection.objects):
        if o.type != 'MESH' or max(o.dimensions) < 0.3 or any(s.material and s.material.name.startswith('blush') for s in o.material_slots):
            continue
        d = o.copy(); d.data = o.data.copy(); sc.collection.objects.link(d)
        d.data.materials.clear(); d.data.materials.append(outline_mat())
        bm = bmesh.new(); bm.from_mesh(d.data)
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        bm.to_mesh(d.data); bm.free()
        disp = d.modifiers.new('grow', 'DISPLACE'); disp.mid_level = 0; disp.strength = -OUTLINE
        # Displace runs after the smoothing, so the hull stays round.


def mat(name, color, rough=0.35, sss=0.0, coat=0.0, emit=None, emit_strength=1.0):
    if TOON:
        return toon_mat(name, color, flat=bool(emit), gloss=coat > 0.2 or rough < 0.3)
    if TOY and not emit:
        coat = max(coat, 0.7)
        rough = min(rough, 0.38)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    if sss:
        b.inputs['Subsurface Weight'].default_value = sss
        b.inputs['Subsurface Radius'].default_value = (0.4, 0.25, 0.1)
        b.inputs['Subsurface Scale'].default_value = 0.08
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.12
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = emit_strength
    return m


def build(sc, p, state, frame):
    for o in list(sc.collection.objects):
        bpy.data.objects.remove(o, do_unlink=True)

    def link(o):
        sc.collection.objects.link(o)
        return o

    def smooth(o, level=1):
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        bpy.ops.object.shade_smooth()
        if level:
            mod = o.modifiers.new('s', 'SUBSURF'); mod.levels = min(level, 2); mod.render_levels = level
        o.select_set(False)

    def sphere(loc, scale, m, seg=40, rot=None):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg // 2, location=loc)
        o = bpy.context.active_object; o.scale = scale
        if rot: o.rotation_euler = rot
        o.data.materials.append(m); smooth(o, 1); return o

    def tube(points, radius, m):
        cu = bpy.data.curves.new('c', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = radius; cu.bevel_resolution = 5
        cu.use_fill_caps = True
        sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(points) - 1)
        for bp, q in zip(sp.bezier_points, points):
            bp.co = q; bp.handle_left_type = bp.handle_right_type = 'AUTO'
        o = link(bpy.data.objects.new('t', cu)); o.data.materials.append(m); return o

    def half_ball(loc, scale, m, keep_below=True):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=56, ring_count=28, location=(0, 0, 0))
        o = bpy.context.active_object
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, 1 if keep_below else -1), clear_outer=True)
        bmesh.ops.holes_fill(bm, edges=bm.edges[:], sides=0)
        bm.to_mesh(o.data); bm.free()
        o.scale = scale; o.location = loc; o.data.materials.append(m); smooth(o, 0); return o

    def surf(x, z, out=0.0):
        y = -math.sqrt(max(0.0, 1 - x * x - (z * z / 0.92))) * 0.92
        return Vector((x, y - out, z))

    # ---- materials -------------------------------------------------------
    skin_hex = {'infected': '#b3db62', 'exposed': '#f6df6e', 'dead': '#9fa8b3'}.get(state, '#ffcf2e')
    SKIN = mat('skin', srgb(skin_hex), rough=0.42, sss=0.25, coat=0.35)
    INK = mat('ink', srgb('#2b1a10'), rough=0.2, coat=1.0)
    WHITE = mat('white', (1, 1, 1), rough=0.2, emit=(1, 1, 1))
    BLUSH = mat('blush', srgb('#e5484d') if state == 'infected' else srgb('#ff8fa3'), rough=0.6)
    MOUTH = mat('mouth', srgb('#6e1f14'), rough=0.4)
    TONGUE = mat('tongue', srgb('#ff6f84'), rough=0.4)
    CLOTH = mat('cloth', srgb('#f7f7fb'), rough=0.7)

    sphere((0, 0, 0), (1.0, 0.92, 0.96), SKIN, 64)

    happy = frame in ('happy',) or (frame == 'reaction' and state == 'healthy')
    sick = state == 'infected'
    worried = state in ('exposed', 'infected')
    EY = 0.12
    EX = 0.33

    # ---- eyes ---------------------------------------------------------------
    def eye_open(x, big=1.0, look=0.0):
        big *= EYE_BIG
        sphere(surf(x + look, EY, 0.02), (0.14 * big, 0.06, 0.18 * big), INK)
        sphere(surf(x + look - 0.045 * big, EY + 0.075 * big, 0.08), (0.05 * big * (1.3 if TOON or TOY else 1), 0.02, 0.055 * big * (1.3 if TOON or TOY else 1)), WHITE)

    def eye_arc(x, up=True, w=0.15):
        s = 1 if up else -1
        tube([surf(x - w, EY - 0.04 * s, 0.03), surf(x, EY + 0.06 * s, 0.03), surf(x + w, EY - 0.04 * s, 0.03)], LINE, INK)

    def eye_squeeze(x):
        s = -1 if x < 0 else 1
        tube([surf(x - 0.13 * s, EY + 0.1, 0.03), surf(x + 0.09 * s, EY, 0.03), surf(x - 0.13 * s, EY - 0.09, 0.03)], LINE, INK)

    def eye_x(x):
        tube([surf(x - 0.12, EY + 0.12, 0.03), surf(x + 0.12, EY - 0.12, 0.03)], LINE, INK)
        tube([surf(x + 0.12, EY + 0.12, 0.03), surf(x - 0.12, EY - 0.12, 0.03)], LINE, INK)

    def eye_flat(x):
        # half-closed, for the grumpy one
        sphere(surf(x, EY - 0.03, 0.02), (0.14, 0.06, 0.1), INK)
        tube([surf(x - 0.17, EY + 0.06, 0.04), surf(x + 0.17, EY + 0.06, 0.04)], LINE * 0.9, INK)

    if state == 'dead':
        eye_x(-EX); eye_x(EX)
    elif frame == 'blink' or (state == 'quarantined' and frame == 'sleepy'):
        eye_arc(-EX, up=False); eye_arc(EX, up=False)
    elif happy:
        eye_arc(-EX); eye_arc(EX)
    elif sick or frame == 'cough':
        eye_squeeze(-EX); eye_squeeze(EX)
    elif p == 'sunny':
        eye_arc(-EX); eye_arc(EX)
    elif p == 'dreamy':
        eye_arc(-EX, up=False, w=0.14); eye_arc(EX, up=False, w=0.14)
    elif p == 'grumpy':
        eye_flat(-EX); eye_flat(EX)
    elif p == 'goofy':
        eye_open(-EX, 1.25); eye_open(EX, 0.8)
    elif p == 'shy':
        eye_open(-EX, 0.9, look=0.06); eye_open(EX, 0.9, look=0.06)
    elif p == 'bubbly':
        eye_open(-EX, 1.15); eye_open(EX, 1.15)
    else:
        eye_open(-EX); eye_open(EX)

    # ---- brows --------------------------------------------------------------
    by = 0.42
    if worried:
        tube([surf(-0.47, by - 0.04, 0.03), surf(-0.22, by + 0.04, 0.03)], LINE * 0.8, INK)
        tube([surf(0.47, by - 0.04, 0.03), surf(0.22, by + 0.04, 0.03)], LINE * 0.8, INK)
    elif p == 'grumpy' and state != 'dead':
        tube([surf(-0.48, by + 0.04, 0.03), surf(-0.2, by - 0.06, 0.03)], LINE, INK)
        tube([surf(0.48, by + 0.04, 0.03), surf(0.2, by - 0.06, 0.03)], LINE, INK)
    elif p == 'brainy' and state != 'dead':
        tube([surf(-0.46, by, 0.03), surf(-0.33, by + 0.05, 0.03), surf(-0.2, by + 0.02, 0.03)], LINE * 0.8, INK)
        tube([surf(0.2, by + 0.02, 0.03), surf(0.33, by + 0.05, 0.03), surf(0.46, by, 0.03)], LINE * 0.8, INK)

    # ---- mouth --------------------------------------------------------------
    def grin():
        half_ball(surf(0, -0.2, -0.02), (0.31, 0.12, 0.23), MOUTH)
        sphere(surf(0, -0.34, 0.07), (0.14, 0.05, 0.06), TONGUE)

    def arc(w, depth, z=-0.3):
        tube([surf(-w, z + depth / 2, 0.03), surf(0, z - depth / 2, 0.03), surf(w, z + depth / 2, 0.03)], LINE, INK)

    def frown(w=0.2):
        tube([surf(-w, -0.37, 0.03), surf(0, -0.29, 0.03), surf(w, -0.37, 0.03)], LINE, INK)

    def wobble():
        tube([surf(-0.22, -0.34, 0.03), surf(-0.11, -0.28, 0.03), surf(0, -0.33, 0.03), surf(0.11, -0.28, 0.03), surf(0.22, -0.34, 0.03)], LINE * 0.9, INK)

    def o_mouth():
        sphere(surf(0, -0.32, 0.02), (0.11, 0.06, 0.13), MOUTH)

    def tongue_out():
        arc(0.22, 0.1)
        sphere(surf(0.04, -0.4, 0.07), (0.1, 0.06, 0.12), TONGUE)

    if state == 'quarantined':
        pass  # the mask covers the mouth
    elif state == 'dead':
        if frame == 'reaction':
            tongue_out()
        else:
            tube([surf(-0.18, -0.32, 0.03), surf(0.18, -0.32, 0.03)], LINE, INK)
    elif frame == 'cough':
        o_mouth()
    elif sick:
        wobble()
    elif state == 'exposed':
        wobble()
    elif happy or p in ('sunny', 'sporty', 'bubbly'):
        grin()
    elif p == 'kitty':
        grin()
    elif p == 'goofy':
        tongue_out()
    elif p == 'grumpy':
        frown()
    elif p == 'shy':
        arc(0.12, 0.06)
    else:
        arc(0.22, 0.1)

    # ---- cheeks and features ----------------------------------------------
    if state != 'dead' or p in ('shy', 'bubbly'):
        if p in ('shy', 'bubbly', 'sunny', 'kitty', 'dreamy', 'sprout') or sick:
            for x in (-0.6, 0.6):
                sphere(surf(x, -0.1, 0.0), (0.17 if p != 'shy' else 0.2, 0.04, 0.1), BLUSH)
    if p == 'bubbly':
        F = mat('freckle', srgb('#c9803a'), rough=0.6)
        for x, z in ((-0.62, 0.05), (-0.5, -0.02), (-0.68, -0.06), (0.62, 0.05), (0.5, -0.02), (0.68, -0.06)):
            sphere(surf(x, z, 0.0), (0.03, 0.02, 0.03), F, 16)
        tube([Vector((-0.02, -0.1, 0.92)), Vector((-0.14, -0.2, 1.14)), Vector((0.06, -0.25, 1.2)), Vector((0.1, -0.15, 1.08))], 0.05, INK)
    if p == 'kitty':
        for s in (-1, 1):
            bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.36, depth=0.62, location=(0.58 * s, -0.12, 0.88))
            c = bpy.context.active_object; c.rotation_euler = (0, math.radians(-30 * s), 0); c.data.materials.append(SKIN); smooth(c, 1)
            bpy.ops.mesh.primitive_cone_add(vertices=48, radius1=0.2, depth=0.38, location=(0.59 * s, -0.36, 0.87))
            c2 = bpy.context.active_object; c2.rotation_euler = (0, math.radians(-30 * s), 0); c2.data.materials.append(mat('inner', srgb('#ff8fa3'), rough=0.6)); smooth(c2, 1)
            for dz in (0.0, -0.11):
                tube([surf(0.62 * s, -0.16 + dz, 0.04), Vector((1.12 * s, -0.55, -0.1 + dz * 1.6))], LINE * 0.45, INK)
        sphere(surf(0, -0.12, 0.04), (0.08, 0.045, 0.055), mat('nose', srgb('#ff7a8a'), rough=0.3, coat=1.0))
    if p == 'brainy':
        frame_m = mat('frame', srgb('#3a2a20'), rough=0.25, coat=1.0)
        for x in (-EX, EX):
            bpy.ops.mesh.primitive_torus_add(major_radius=0.23, minor_radius=0.04, location=surf(x, EY, 0.12))
            t = bpy.context.active_object; t.rotation_euler = (math.radians(90), 0, 0); t.data.materials.append(frame_m); smooth(t, 1)
        tube([surf(-0.1, EY + 0.04, 0.12), surf(0, EY + 0.08, 0.14), surf(0.1, EY + 0.04, 0.12)], 0.035, frame_m)
        tube([Vector((-0.05, 0.0, 0.95)), Vector((-0.12, -0.05, 1.18)), Vector((0.05, -0.05, 1.22))], 0.06, INK)
    if p == 'sporty':
        band = mat('band', srgb('#ef4444'), rough=0.6)
        for r, m in ((0.09, band), (0.03, mat('stripe', (1, 1, 1), rough=0.5))):
            bpy.ops.mesh.primitive_torus_add(major_radius=0.9 + (0.02 if r < 0.05 else 0), minor_radius=r, location=(0, -0.05, 0.5))
            t = bpy.context.active_object; t.scale = (1.06, 1.0, 1.0); t.rotation_euler = (math.radians(-16), 0, 0); t.data.materials.append(m); smooth(t, 1)
    if p == 'sprout':
        LEAF = mat('leaf', srgb('#3fbf6f'), rough=0.4, coat=0.5)
        tube([Vector((0, 0, 0.9)), Vector((0.02, -0.02, 1.1)), Vector((0.06, -0.02, 1.22))], 0.04, mat('stem', srgb('#2f8f4f'), rough=0.5))
        sphere(Vector((0.26, -0.02, 1.27)), (0.24, 0.06, 0.1), LEAF, rot=(0, math.radians(-20), 0))
        sphere(Vector((-0.16, -0.02, 1.2)), (0.18, 0.05, 0.08), LEAF, rot=(0, math.radians(25), 0))
    if p == 'dreamy' and state not in ('dead',):
        STAR = mat('star', srgb('#ffe58a'), rough=0.3, emit=srgb('#ffe58a'), emit_strength=0.6)
        sphere(Vector((0.78, -0.5, 0.78)), (0.07, 0.03, 0.07), STAR, 16)

    # ---- state marks --------------------------------------------------------
    if worried and frame != 'cough':
        sphere(surf(0.64, 0.42, 0.06), (0.08, 0.055, 0.12), mat('sweat', srgb('#7cc8ff'), rough=0.05, coat=1.0))
    if sick and frame != 'cough' and frame != 'blink':
        th = mat('therm', (0.95, 0.95, 0.97), rough=0.15, coat=1.0)
        red = mat('red', srgb('#e5484d'), rough=0.2, coat=1.0)
        a = surf(0.12, -0.33, 0.04); b = a + Vector((0.42, -0.12, -0.24))
        tube([a, (a + b) / 2, b], 0.05, th)
        sphere(b + Vector((0.03, -0.01, -0.02)), (0.085, 0.085, 0.085), red)
    if frame == 'cough':
        PUFF = mat('puff', srgb('#e6f3dd'), rough=0.8)
        for i, (x, z, r) in enumerate(((-0.34, -0.42, 0.09), (-0.55, -0.32, 0.07), (-0.72, -0.2, 0.05))):
            sphere(surf(x, z, 0.12 + i * 0.05), (r, r, r), PUFF, 24)
    if state == 'quarantined':
        # a soft white mask with straps
        sphere(surf(0, -0.3, -0.06), (0.62, 0.3, 0.36), CLOTH, 48)
        for s in (-1, 1):
            tube([surf(0.55 * s, -0.22, 0.05), Vector((0.98 * s, -0.12, 0.02))], 0.02, CLOTH)
        PLEAT = mat('pleat', srgb('#c9ccd6'), rough=0.7)
        for dz in (-0.22, -0.34):
            tube([surf(-0.4, dz, 0.21), surf(0, dz - 0.02, 0.3), surf(0.4, dz, 0.21)], 0.012, PLEAT)
        if frame == 'sleepy':
            Z = mat('z', (1, 1, 1), rough=0.3)
            for i, (x, z, r) in enumerate(((0.72, 0.72, 0.07), (0.85, 0.9, 0.055), (0.95, 1.05, 0.04))):
                sphere(Vector((x, -0.6, z)), (r, r, r), Z, 16)
    if state == 'vaccinated':
        SH = mat('shield', srgb('#8b5cf6'), rough=0.3, coat=1.0)
        sphere(surf(0.56, -0.48, 0.12), (0.23, 0.08, 0.28), SH)
        tube([surf(0.47, -0.47, 0.25), surf(0.54, -0.56, 0.27), surf(0.67, -0.38, 0.25)], 0.035, WHITE)
    if state == 'recovered':
        BAND = mat('bandage', srgb('#ffcf9e'), rough=0.6)
        bpy.ops.mesh.primitive_cube_add(location=surf(0.36, 0.5, 0.03))
        c = bpy.context.active_object; c.scale = (0.32, 0.06, 0.11); c.rotation_euler = (math.radians(12), math.radians(28), 0)
        c.data.materials.append(BAND); smooth(c, 3)
        sphere(surf(0.36, 0.5, 0.08), (0.09, 0.03, 0.07), mat('pad', srgb('#e0955a'), rough=0.7), 16)
    if frame == 'happy':
        SP = mat('spark', srgb('#fff4b0'), rough=0.3, emit=srgb('#fff4b0'), emit_strength=0.8)
        for x, z, r in ((-0.86, 0.72, 0.08), (-1.0, 0.4, 0.05), (0.92, 0.1, 0.06)):
            sphere(Vector((x, -0.6, z)), (r, r * 0.4, r), SP, 16, rot=(0, math.radians(45), 0))
    if state == 'dead':
        HALO = mat('halo', srgb('#ffe58a'), rough=0.3, emit=srgb('#ffe58a'), emit_strength=0.5)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.42, minor_radius=0.055, location=(0, -0.05, 1.06))
        t = bpy.context.active_object; t.rotation_euler = (math.radians(-68), 0, 0); t.data.materials.append(HALO); smooth(t, 1)

    # ---- lights and camera ----------------------------------------------
    def area(name, loc, size, power, color=(1, 1, 1)):
        l = bpy.data.lights.new(name, 'AREA'); l.size = size; l.energy = power; l.color = color
        o = link(bpy.data.objects.new(name, l)); o.location = loc
        o.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    area('key', (-2.6, -3.4, 2.8), 3.5, 240)
    area('fill', (3.0, -3.0, 0.4), 3.0, 200, (0.9, 0.95, 1.0))
    area('rim', (0.5, 3.0, 2.5), 2.0, 240, (1.0, 0.95, 0.85))
    if not sc.world:
        w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
        w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.35, 0.38, 0.45, 1)
        w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = 2.62
    co = link(bpy.data.objects.new('cam', cam)); co.location = (0, -6, 0.17); co.rotation_euler = (math.radians(90), 0, 0)
    sc.camera = co
    if TOON:
        cam.ortho_scale = 2.62 * 1.04
        add_outlines(sc)


sc = setup()
for p in WHO:
    os.makedirs(os.path.join(OUT, p), exist_ok=True)
    for state, frames in FRAMES.items():
        for frame in frames:
            build(sc, p, state, frame)
            sc.render.filepath = os.path.join(OUT, p, f'{state}-{frame}.png')
            bpy.ops.render.render(write_still=True)
            print('done', p, state, frame, flush=True)
