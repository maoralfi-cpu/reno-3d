# Builds the toilet room in Blender from room_spec.json and renders stills (Cycles CPU).
# Run: blender -b -P build_blender.py -- [--quick]
import bpy, json, math, os, sys
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
S = json.load(open(os.path.join(HERE, 'room_spec.json')))
QUICK = '--quick' in sys.argv
R = S['room']; T = R['wall_thickness']; H = R['ceiling']; TILE = R['tile_height']

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def mat(name, rgb, rough=0.6, metal=0.0, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = 3
    return m
def tiled(m, scale_m, mortar_rgb, wall=False):
    nt = m.node_tree; b = nt.nodes['Principled BSDF']; base = tuple(b.inputs['Base Color'].default_value)
    tc = nt.nodes.new('ShaderNodeTexCoord'); br = nt.nodes.new('ShaderNodeTexBrick')
    br.offset = 0.0; br.inputs['Scale'].default_value = 1.0 / scale_m; br.inputs['Mortar Size'].default_value = 0.004 / scale_m
    br.inputs['Brick Width'].default_value = 1.0; br.inputs['Row Height'].default_value = 1.0
    br.inputs['Color1'].default_value = base; br.inputs['Color2'].default_value = tuple(min(1, c * 1.04) for c in base[:3]) + (1,)
    br.inputs['Mortar'].default_value = (*mortar_rgb, 1)
    if wall:
        sep = nt.nodes.new('ShaderNodeSeparateXYZ'); com = nt.nodes.new('ShaderNodeCombineXYZ')
        nt.links.new(tc.outputs['Object'], sep.inputs[0]); nt.links.new(sep.outputs['X'], com.inputs['X']); nt.links.new(sep.outputs['Z'], com.inputs['Y'])
        nt.links.new(com.outputs[0], br.inputs['Vector'])
    else:
        nt.links.new(tc.outputs['Object'], br.inputs['Vector'])
    nt.links.new(br.outputs['Color'], b.inputs['Base Color'])
M = dict(
    paint=mat('paint', (0.86, 0.83, 0.76), 0.8),
    tile=mat('tile', (0.72, 0.64, 0.52), 0.35),
    floor=mat('floor', (0.62, 0.53, 0.42), 0.4),
    ceramic=mat('ceramic', (0.95, 0.95, 0.94), 0.12),
    chrome=mat('chrome', (0.9, 0.9, 0.92), 0.08, 1.0),
    door=mat('door', (0.96, 0.96, 0.95), 0.4),
    mirror=mat('mirror', (0.9, 0.93, 0.95), 0.02, 1.0),
    dark=mat('dark', (0.12, 0.12, 0.12), 0.6),
    lamp=mat('lamp', (1, 1, 1), 0.3, 0, (1, 0.95, 0.85)),
)
tiled(M['floor'], 0.6, (0.45, 0.4, 0.35)); tiled(M['tile'], 0.3, (0.85, 0.82, 0.78), wall=True)

def box(name, cx, cy, cz, sx, sy, sz, m, rotz=0.0, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, cz))
    o = bpy.context.object; o.name = name; o.scale = (sx, sy, sz); o.rotation_euler[2] = rotz
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        md = o.modifiers.new('bv', 'BEVEL'); md.width = bevel; md.segments = 4
        bpy.ops.object.shade_smooth()
    o.data.materials.append(m); return o

def cyl(name, cx, cy, cz, r, h, m, rot=(0, 0, 0), verts=32):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=(cx, cy, cz), rotation=rot, vertices=verts)
    o = bpy.context.object; o.name = name; o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o

walls = {w['id']: w for w in S['walls']}
WL = S['walls']; n = len(WL)
def d2(w):
    a, b = Vector(w['a']), Vector(w['b']); L = (b - a).length; return a, b, L, (b - a) / L
def convex(w1, w2):
    _, _, _, u = d2(w1); _, _, _, v = d2(w2); return (u.x * v.y - u.y * v.x) < 0  # clockwise loop: right turn = convex

for i, w in enumerate(WL):
    a, b, L, u = d2(w); nrm = Vector((-u.y, u.x))  # outward
    e0 = 0; e1 = T if convex(w, WL[(i + 1) % n]) else -T
    spans = []; t = -e0
    for op in sorted(w['openings'], key=lambda o: o['from']):
        spans.append((t, op['from'], 0, H)); spans.append((op['from'], op['from'] + op['width'], op['height'], H)); t = op['from'] + op['width']
    spans.append((t, L + e1, 0, H))
    ang = math.atan2(u.y, u.x)
    for k, (s0, s1, z0, z1) in enumerate(spans):
        if s1 - s0 < 1e-4: continue
        mid = a + u * ((s0 + s1) / 2) + nrm * (T / 2)
        cuts = [(z0, z1, M['paint'])]
        for zz0, zz1, mm in cuts:
            if zz1 - zz0 > 1e-4:
                box(f"wall_{w['id']}_{k}", mid.x, mid.y, (zz0 + zz1) / 2, s1 - s0, T, zz1 - zz0, mm, ang)
    for k, (t0, t1) in enumerate(w.get('tiles', [])):  # ceramic layer on interior face only where marked
        mid = a + u * ((t0 + t1) / 2) - nrm * 0.003
        box(f"tile_{w['id']}_{k}", mid.x, mid.y, TILE / 2, t1 - t0, 0.006, TILE, M['tile'], ang)
    for op in w['openings']:
        if op['type'] != 'door': continue
        hinge_s = op['from'] + (op['width'] if op['hinge'] == 'end' else 0)
        hp = a + u * hinge_s
        toward = -u if op['hinge'] == 'end' else u  # closed leaf points across opening
        th = math.radians(op.get('open_deg', 0)) * (1 if op['hinge'] == 'end' else -1)
        # rotate toward vector into room (inward = -nrm) by th
        dirv = toward * math.cos(th) + (-nrm) * math.sin(th)
        c = hp + dirv * (op['width'] / 2) - nrm * 0.02 * math.cos(th) + toward * 0.02 * abs(math.sin(th))
        box(f"door_{op['id']}", c.x, c.y, op['height'] / 2, op['width'] - 0.02, 0.04, op['height'] - 0.01, M['door'], math.atan2(dirv.y, dirv.x))
        hd = hp + dirv * (op['width'] - 0.07) - nrm * 0.06
        cyl(f"handle_{op['id']}", hd.x, hd.y, 1.0, 0.012, 0.12, M['chrome'], (0, math.pi / 2, math.atan2(dirv.y, dirv.x)))

# floor / ceiling
outline = R['floor_outline']
def slab(name, z, m):
    me = bpy.data.meshes.new(name); me.from_pydata([(x, y, z) for x, y in outline], [], [list(range(len(outline)))]); me.update()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); o.data.materials.append(m); return o
slab('floor', 0, M['floor'])
ceil = slab('ceiling', H, M['paint']); ceil.visible_camera = True

F = {f['id']: f for f in S['fixtures']}
# toilet (facing south, back against north wall)
t = F['toilet']; cx, wy = t['center']; D = t['depth']; W = t['width']
box('toilet_tank', cx, wy - 0.09, 0.42 + 0.17, W, 0.17, 0.34, M['ceramic'], bevel=0.02)
box('toilet_lid', cx, wy - 0.09, 0.76, W + 0.01, 0.18, 0.02, M['ceramic'], bevel=0.008)
cyl('flush', cx, wy - 0.09, 0.775, 0.025, 0.01, M['chrome'])
base = cyl('toilet_base', cx, wy - 0.33, 0.19, 0.13, 0.38, M['ceramic']); base.scale = (1, 1.35, 1)
bowl = cyl('toilet_bowl', cx, wy - D + 0.21, 0.36, 0.18, 0.12, M['ceramic']); bowl.scale = (1, 1.17, 1)
seat = cyl('toilet_seat', cx, wy - D + 0.22, 0.425, 0.18, 0.025, M['ceramic']); seat.scale = (1, 1.2, 1)
# sink + mirror on any wall: offset along wall from a, projecting inward
s = F['sink']; sw = walls[s['wall']]; sa, _, _, su = d2(sw); sin_ = Vector((su.y, -su.x))  # inward
def W(off, d): p = sa + su * off + sin_ * d; return p.x, p.y
sang = math.atan2(su.y, su.x); inang = math.atan2(sin_.y, sin_.x); z = s['rim_height']; o = s['offset']
x, y = W(o, s['depth'] / 2); box('sink', x, y, z - s['bowl_thickness'] / 2, s['width'], s['depth'], s['bowl_thickness'], M['ceramic'], sang, bevel=0.03)
x, y = W(o, 0.06); cyl('faucet_body', x, y, z + 0.07, 0.018, 0.14, M['chrome'])
x, y = W(o, 0.11); cyl('faucet_spout', x, y, z + 0.13, 0.011, 0.1, M['chrome'], (0, math.pi / 2, inang))
x, y = W(o, 0.16); cyl('siphon_pipe', x, y, z - 0.2, 0.016, 0.14, M['chrome']); cyl('siphon_bottle', x, y, z - 0.3, 0.032, 0.11, M['chrome'])
x, y = W(o, 0.08); cyl('siphon_out', x, y, z - 0.3, 0.016, 0.16, M['chrome'], (0, math.pi / 2, inang))
mi = F['mirror']; x, y = W(mi['offset'], 0.006); box('mirror', x, y, mi['bottom'] + mi['height'] / 2, mi['width'], 0.012, mi['height'], M['mirror'], sang)
v = F['vent']; cyl('vent', v['center'][0], v['center'][1] - 0.01, v['z'], v['diameter'] / 2 + 0.03, 0.02, M['ceramic'], (math.pi / 2, 0, 0))
cyl('vent_grille', v['center'][0], v['center'][1] - 0.022, v['z'], v['diameter'] / 2, 0.005, M['dark'], (math.pi / 2, 0, 0))
L = F['light']; cyl('lamp', L['center'][0], L['center'][1], H - 0.01, 0.1, 0.02, M['lamp'])
bpy.ops.object.light_add(type='POINT', location=(L['center'][0], L['center'][1], H - 0.15)); li = bpy.context.object; li.data.energy = 40; li.data.shadow_soft_size = 0.3
bpy.ops.object.light_add(type='AREA', location=(0.85, 1.4, H - 0.05)); a2 = bpy.context.object; a2.data.energy = 25; a2.data.size = 1.2

world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.9, 0.92, 0.95, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6

sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
sc.cycles.samples = 16 if QUICK else 64; sc.cycles.use_denoising = True
sc.render.resolution_x = 1080; sc.render.resolution_y = 1350; sc.render.resolution_percentage = 50 if QUICK else 100
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'

def cam(name, loc, target, lens=14, ortho=None):
    c = bpy.data.cameras.new(name); o = bpy.data.objects.new(name, c); sc.collection.objects.link(o)
    o.location = loc; d = Vector(target) - Vector(loc); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    c.lens = lens; c.clip_start = 0.05
    if ortho: c.type = 'ORTHO'; c.ortho_scale = ortho
    return o

out = os.path.join(HERE, 'stills'); os.makedirs(out, exist_ok=True)
shots = [
    ('01_top_down', cam('top', (0.845, 1.25, 6), (0.845, 1.2501, 0), ortho=2.9), True, (1080, 1350)),
    ('02_from_inner_door', cam('c2', (1.4, 0.35, 1.6), (0.35, 2.4, 0.8), 16), False, (1080, 1350)),
    ('03_from_outer_door_sink', cam('c3', (1.45, 2.35, 1.6), (0.3, 1.0, 0.8), 16), False, (1080, 1350)),
    ('04_sink_and_toilet', cam('c4', (1.55, 1.45, 1.55), (0.15, 1.6, 0.7), 14), False, (1080, 1350)),
]
for name, c, hide_ceiling, res in shots:
    sc.camera = c; ceil.hide_render = hide_ceiling
    for o in sc.objects:
        if o.name.startswith('lamp'): o.hide_render = hide_ceiling
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = os.path.join(out, name + '.png')
    bpy.ops.render.render(write_still=True); print('WROTE', sc.render.filepath)
