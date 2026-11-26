# Builds the combined site (toilet + laundry) in Blender and renders stills (Cycles CPU).
# Run: blender -b -P build_blender.py -- [--quick] [--spec FILE] [--out DIR]
import bpy, json, math, os, sys
from mathutils import Vector
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
QUICK = '--quick' in argv
spec_path = None
out_rel = 'stills'
i = 0
while i < len(argv):
    if argv[i] == '--spec' and i + 1 < len(argv):
        spec_path = argv[i + 1] if argv[i + 1].startswith('/') else os.path.join(HERE, argv[i + 1]); i += 2
    elif argv[i] == '--out' and i + 1 < len(argv):
        out_rel = argv[i + 1]; i += 2
    else:
        i += 1
if spec_path:
    S = json.load(open(spec_path))
else:
    from compose_spec import compose
    S = compose(HERE)

ROOMS = S.get('rooms') or [dict(S, id='room', kind='interior')]
SITE = S.get('site') or {}
OUTDOOR = bool(SITE.get('outdoor') or len(ROOMS) > 1)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def mat(name, rgb, rough=0.6, metal=0.0, emit=None, trans=None):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = 3
    if trans:
        key = 'Transmission Weight' if 'Transmission Weight' in b.inputs else 'Transmission'
        b.inputs[key].default_value = trans
        if 'IOR' in b.inputs: b.inputs['IOR'].default_value = 1.45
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
    panel=mat('panel', (0.90, 0.89, 0.86), 0.55),
    tile=mat('tile', (0.72, 0.64, 0.52), 0.35),
    floor=mat('floor', (0.62, 0.53, 0.42), 0.4),
    paving=mat('paving', (0.68, 0.62, 0.54), 0.45),
    ceramic=mat('ceramic', (0.95, 0.95, 0.94), 0.12),
    chrome=mat('chrome', (0.9, 0.9, 0.92), 0.08, 1.0),
    door=mat('door', (0.96, 0.96, 0.95), 0.4),
    mirror=mat('mirror', (0.9, 0.93, 0.95), 0.18, 0.8),
    dark=mat('dark', (0.12, 0.12, 0.12), 0.6),
    lamp=mat('lamp', (1, 1, 1), 0.3, 0, (1, 0.95, 0.85)),
    grass=mat('grass', (0.35, 0.48, 0.28), 0.85),
    concrete=mat('concrete', (0.62, 0.60, 0.56), 0.9),
    wood=mat('wood', (0.72, 0.55, 0.34), 0.45),
    steel=mat('steel', (0.55, 0.56, 0.54), 0.35, 0.7),
    alum=mat('alum', (0.72, 0.74, 0.75), 0.25, 0.8),
    appliance=mat('appliance', (0.93, 0.93, 0.94), 0.25),
    glass=mat('glass', (0.55, 0.70, 0.78), 0.06, trans=0.75),
    darkglass=mat('darkglass', (0.08, 0.10, 0.12), 0.12, trans=0.4),
    house=mat('house', (0.82, 0.78, 0.70), 0.85),
)
tiled(M['floor'], 0.6, (0.45, 0.4, 0.35)); tiled(M['tile'], 0.3, (0.85, 0.82, 0.78), wall=True)
tiled(M['paving'], 0.3, (0.5, 0.46, 0.40))

def box(name, cx, cy, cz, sx, sy, sz, m, rotz=0.0, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(cx, cy, cz))
    o = bpy.context.object; o.name = name; o.scale = (sx, sy, sz); o.rotation_euler[2] = rotz
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        md = o.modifiers.new('bv', 'BEVEL'); md.width = bevel; md.segments = 3
        bpy.ops.object.shade_smooth()
    o.data.materials.append(m); return o

def cyl(name, cx, cy, cz, r, h, m, rot=(0, 0, 0), verts=32):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=h, location=(cx, cy, cz), rotation=rot, vertices=verts)
    o = bpy.context.object; o.name = name; o.data.materials.append(m); bpy.ops.object.shade_smooth(); return o

def d2(w):
    a, b = Vector(w['a']), Vector(w['b']); L = (b - a).length; return a, b, L, (b - a) / L

def convex(w1, w2):
    _, _, _, u = d2(w1); _, _, _, v = d2(w2); return (u.x * v.y - u.y * v.x) < 0

def inward_of(w):
    _, _, _, u = d2(w); return Vector((u.y, -u.x))

def wall_point(w, offset, inward_d):
    a, _, _, u = d2(w); inn = inward_of(w); p = a + u * offset + inn * inward_d; return p.x, p.y

def build_walls(WL, thickness, height, prefix, wall_mat, door_mat, tile_h=0):
    n = len(WL)
    made = []
    for i, w in enumerate(WL):
        a, b, L, u = d2(w); nrm = Vector((-u.y, u.x))  # outward
        e1 = thickness if convex(w, WL[(i + 1) % n]) else -thickness
        spans = []; t0 = 0
        for op in sorted(w.get('openings') or [], key=lambda o: o['from']):
            spans.append((t0, op['from'], 0, height)); spans.append((op['from'], op['from'] + op['width'], op['height'], height)); t0 = op['from'] + op['width']
        spans.append((t0, L + e1, 0, height))
        ang = math.atan2(u.y, u.x)
        for k, (s0, s1, z0, z1) in enumerate(spans):
            if s1 - s0 < 1e-4: continue
            mid = a + u * ((s0 + s1) / 2) + nrm * (thickness / 2)
            if z1 - z0 > 1e-4:
                o = box(f"{prefix}{w['id']}_{k}", mid.x, mid.y, (z0 + z1) / 2, s1 - s0, thickness, z1 - z0, wall_mat, ang)
                made.append(o)
        if tile_h:
            for k, (tt0, tt1) in enumerate(w.get('tiles') or []):
                mid = a + u * ((tt0 + tt1) / 2) - nrm * 0.003
                box(f"tile_{prefix}{w['id']}_{k}", mid.x, mid.y, tile_h / 2, tt1 - tt0, 0.006, tile_h, M['tile'], ang)
        for op in w.get('openings') or []:
            if op['type'] == 'door':
                build_door(op, a, u, nrm, door_mat, prefix)
            elif op['type'] == 'vitrine':
                build_vitrine(op, a, u, nrm, prefix)
    return made

def build_door(op, a, u, nrm, door_mat, prefix):
    hinge_s = op['from'] + (op['width'] if op['hinge'] == 'end' else 0)
    hp = a + u * hinge_s
    toward = -u if op['hinge'] == 'end' else u
    sign = 1 if op['hinge'] == 'end' else -1
    th = math.radians(op.get('open_deg', 0)) * sign
    swing_in = op.get('swing', 'in') != 'out'
    side = (-nrm if swing_in else nrm)
    dirv = toward * math.cos(th) + side * math.sin(th)
    c = hp + dirv * (op['width'] / 2) - nrm * 0.02 * math.cos(th) + toward * 0.02 * abs(math.sin(th))
    box(f"{prefix}door_{op['id']}", c.x, c.y, op['height'] / 2, op['width'] - 0.02, 0.04, op['height'] - 0.01, door_mat, math.atan2(dirv.y, dirv.x))
    hd = hp + dirv * (op['width'] - 0.07) - nrm * 0.06
    cyl(f"{prefix}handle_{op['id']}", hd.x, hd.y, 1.0, 0.012, 0.12, M['chrome'], (0, math.pi / 2, math.atan2(dirv.y, dirv.x)))

def build_vitrine(op, a, u, nrm, prefix):
    mid_s = op['from'] + op['width'] / 2
    fw, fh = op.get('frame_w', op['width'] + 0.09), op.get('frame_h', op['height'])
    thick = 0.05
    mid = a + u * mid_s + nrm * (thick / 2 - 0.01)
    ang = math.atan2(u.y, u.x)
    prof = 0.04
    box(f'{prefix}vit_head', mid.x, mid.y, fh - prof / 2, fw, thick, prof, M['alum'], ang)
    box(f'{prefix}vit_sill', mid.x, mid.y, prof / 2, fw, thick, prof, M['alum'], ang)
    for side, s in ((-1, mid_s - fw / 2 + prof / 2), (1, mid_s + fw / 2 - prof / 2)):
        p = a + u * s + nrm * (thick / 2 - 0.01)
        box(f'{prefix}vit_jamb_{side}', p.x, p.y, fh / 2, prof, thick, fh - 2 * prof, M['alum'], ang)
    # tracks
    track_off = thick / 2 - 0.01
    tmid = a + u * mid_s + nrm * track_off
    box(f'{prefix}vit_track_bot', tmid.x, tmid.y, prof + 0.012, fw - 2 * prof, 0.036, 0.016, M['alum'], ang)
    box(f'{prefix}vit_track_top', tmid.x, tmid.y, fh - prof - 0.012, fw - 2 * prof, 0.036, 0.016, M['alum'], ang)

    inner0 = op['from'] + 0.02
    inner1 = op['from'] + op['width'] - 0.02
    inner_w = inner1 - inner0
    dw = op.get('door_width', inner_w / 2 + 0.06)
    slide = op.get('slide', 0)
    slide_end = op.get('slide_side', 'end') == 'end'
    if slide_end:
        fixed0 = inner0
        slid0 = inner1 - dw - slide
    else:
        fixed0 = inner1 - dw
        slid0 = inner0 + slide
    z0, z1 = prof + 0.02, fh - prof - 0.02

    def panel(name, s0, n_shift):
        w = dw; h = z1 - z0; fr = 0.03
        c = a + u * (s0 + w / 2) + nrm * n_shift
        box(f'{prefix}{name}_head', c.x, c.y, z1 - fr / 2, w, 0.028, fr, M['alum'], ang)
        box(f'{prefix}{name}_sill', c.x, c.y, z0 + fr / 2, w, 0.028, fr, M['alum'], ang)
        p0 = a + u * (s0 + fr / 2) + nrm * n_shift
        p1 = a + u * (s0 + w - fr / 2) + nrm * n_shift
        box(f'{prefix}{name}_j0', p0.x, p0.y, (z0 + z1) / 2, fr, 0.028, h - 2 * fr, M['alum'], ang)
        box(f'{prefix}{name}_j1', p1.x, p1.y, (z0 + z1) / 2, fr, 0.028, h - 2 * fr, M['alum'], ang)
        box(f'{prefix}{name}_glass', c.x, c.y, (z0 + z1) / 2, max(0.04, w - 2 * fr), 0.012, h - 2 * fr, M['glass'], ang)

    panel('fixed', fixed0, track_off - 0.012)
    panel('slide', slid0, track_off + 0.012)
    lead = slid0 if slide_end else slid0 + dw
    hp = a + u * lead + nrm * (track_off + 0.03)
    box(f'{prefix}vit_handle', hp.x, hp.y, 1.0, 0.02, 0.02, 0.18, M['chrome'], ang)

def slab_from(name, outline, z, m, flip=False):
    me = bpy.data.meshes.new(name)
    verts = [(x, y, z) for x, y in outline]
    if flip: verts = list(reversed(verts))
    me.from_pydata(verts, [], [list(range(len(verts)))]); me.update()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); o.data.materials.append(m); return o

# ---------- site (no schematic toilet) ----------
if SITE:
    box('grass', 1.2, 2.5, -0.04, 20, 20, 0.06, M['grass'])
    pv = SITE['paving']
    pw, pd = pv['x1'] - pv['x0'], pv['y1'] - pv['y0']
    box('paving', (pv['x0'] + pv['x1']) / 2, (pv['y0'] + pv['y1']) / 2, -0.005, pw, pd, 0.03, M['paving'])
    box('door_sill', 1.16, 2.56, 0.01, 0.84, 0.14, 0.03, M['paving'])
    bd = SITE['boundary']
    blen = bd['x1'] - bd['x0']
    box('boundary', (bd['x0'] + bd['x1']) / 2, bd['y'] + bd['thickness'] / 2, bd['height'] / 2, blen, bd['thickness'], bd['height'], M['concrete'])
    clear = bd['post_clear']; psz = bd['post_size']; ph = bd.get('post_height', bd['height'] + 0.1)
    inner_w, inner_e = 1.16 - clear / 2, 1.16 + clear / 2
    centers = []
    x = inner_w - psz / 2
    while x > bd['x0']:
        centers.append(x); x -= clear + psz
    x = inner_e + psz / 2
    while x < bd['x1']:
        centers.append(x); x += clear + psz
    for i, px in enumerate(centers):
        box(f'post_{i}', px, bd['y'] + bd['thickness'] / 2, ph / 2, psz, psz, ph, M['concrete'])
    for i, mass in enumerate(SITE.get('house_mass') or []):
        box(f'house_{i}', (mass['x0'] + mass['x1']) / 2, (mass['y0'] + mass['y1']) / 2, mass['h'] / 2,
            mass['x1'] - mass['x0'], mass['y1'] - mass['y0'], mass['h'], M['house'])
    roof_ring = [(-2.5, -2.3), (4.9, -2.3), (4.9, 2.72), (1.69, 2.72), (1.69, 0), (0.74, 0), (0.74, 1.0), (0, 1.0), (0, 2.62), (-2.5, 2.72)]
    roof = slab_from('house_roof', roof_ring, 3.00, M['concrete'])
    sol = roof.modifiers.new('sol', 'SOLIDIFY'); sol.thickness = 0.16; sol.offset = 1
    pit = SITE.get('pit')
    if pit:
        cyl('pit', pit['x'], pit['y'], pit['h'] / 2, pit['r'], pit['h'], M['concrete'])
        cyl('pit_hole', pit['x'], pit['y'], pit['h'] + 0.005, pit['r'] - 0.06, 0.02, M['dark'])

# ---------- rooms ----------
def appliance(fid, kind, F, walls_by):
    f = F[fid]; w = walls_by[f['wall']]
    x, y = wall_point(w, f['offset'], f['depth'] / 2)
    z0 = f.get('z', 0); h = f['height']; wd, dp = f['width'], f['depth']
    ang = math.atan2(d2(w)[3].y, d2(w)[3].x)
    box(fid, x, y, z0 + h / 2, wd, dp, h, M['appliance'], ang, bevel=0.01)
    inn = inward_of(w)
    axis = Vector((inn.x, inn.y, 0)).normalized()
    eul = axis.to_track_quat('Z', 'X').to_euler()
    rot = (eul.x, eul.y, eul.z)
    fx, fy = x + inn.x * (dp / 2 - 0.01), y + inn.y * (dp / 2 - 0.01)
    cyl(fid + '_ring', fx, fy, z0 + 0.40, 0.20, 0.04, M['alum'], rot)
    cyl(fid + '_glass', fx + inn.x * 0.015, fy + inn.y * 0.015, z0 + 0.40, 0.16, 0.03, M['darkglass'], rot)
    box(fid + '_panel', fx, fy, z0 + h - 0.06, wd - 0.08, 0.02, 0.07, M['dark'], ang)
    if kind == 'washer':
        box(fid + '_drawer', x + (-inn.y) * (wd / 2 - 0.1) + inn.x * (dp / 2 - 0.01),
            y + inn.x * (wd / 2 - 0.1) + inn.y * (dp / 2 - 0.01), z0 + h - 0.06, 0.14, 0.02, 0.05, M['chrome'], ang)

def open_shelf(f, walls_by):
    w = walls_by[f['wall']]; ang = math.atan2(d2(w)[3].y, d2(w)[3].x)
    inn = inward_of(w)
    x, y = wall_point(w, f['offset'], f['depth'] / 2)
    box(f['id'] + '_top', x, y, f['height'] - f['thickness'] / 2, f['width'], f['depth'], f['thickness'], M['wood'], ang)
    nlegs = f.get('legs', 6)
    rows = 2; cols = nlegs // 2
    for r in range(rows):
        for c in range(cols):
            sx = -f['width'] / 2 + 0.04 + c * ((f['width'] - 0.08) / max(1, cols - 1))
            sy = -f['depth'] / 2 + 0.04 + r * ((f['depth'] - 0.08) / max(1, rows - 1))
            u = d2(w)[3]
            px = x + u.x * sx + inn.x * sy; py = y + u.y * sx + inn.y * sy
            box(f"{f['id']}_leg_{r}_{c}", px, py, (f['height'] - f['thickness']) / 2, 0.04, 0.04, f['height'] - f['thickness'], M['steel'], ang)

def counter_or_shelf(f, walls_by, name=None):
    w = walls_by[f['wall']]; ang = math.atan2(d2(w)[3].y, d2(w)[3].x)
    x, y = wall_point(w, f['offset'], f['depth'] / 2)
    top = f['top']; thk = f['thickness']
    box(name or f['id'], x, y, top - thk / 2, f['width'], f['depth'], thk, M['wood'], ang)

def storage_box(f, F, walls_by):
    shelf = F[f['on']]; w = walls_by[shelf['wall']]
    n = 3 if f['on'] == 'shelf_mid' else 2
    gap = 0.06; bw, bd, bh = 0.32, 0.28, 0.18
    total = n * bw + (n - 1) * gap
    start = -total / 2 + bw / 2
    along = start + f['index'] * (bw + gap)
    inn = inward_of(w); u = d2(w)[3]
    sx, sy = wall_point(w, shelf['offset'], 0.16)
    px, py = sx + u.x * along, sy + u.y * along
    rgb = tuple(f['color'])
    m = mat(f['id'] + '_m', rgb, 0.5)
    box(f['id'], px, py, shelf['top'] + bh / 2, bw, bd, bh, m, math.atan2(u.y, u.x), bevel=0.01)

def drying_rack(f, walls_by):
    w = walls_by[f['wall']]; inn = inward_of(w); u = d2(w)[3]
    mx, my = wall_point(w, f['offset'], 0.02)
    proj = f['proj']; length = f['length']; z = f['z']
    for sgn in (-1, 1):
        ax = mx + u.x * (sgn * length / 2) + inn.x * (proj / 2)
        ay = my + u.y * (sgn * length / 2) + inn.y * (proj / 2)
        box(f"{f['id']}_arm_{sgn}", ax, ay, z, 0.02, proj, 0.02, M['steel'], math.atan2(u.y, u.x))
    for i in range(f.get('bars', 5)):
        t = (i + 1) / (f['bars'] + 1)
        bx = mx + inn.x * (t * proj)
        by = my + inn.y * (t * proj)
        box(f"{f['id']}_bar_{i}", bx, by, z, length, 0.016, 0.016, M['steel'], math.atan2(u.y, u.x))
    box(f"{f['id']}_plate", mx, my, z, length + 0.04, 0.02, 0.06, M['steel'], math.atan2(u.y, u.x))

def storage_unit(f, walls_by):
    w = walls_by[f['wall']]; ang = math.atan2(d2(w)[3].y, d2(w)[3].x)
    x, y = wall_point(w, f['offset'], f['depth'] / 2)
    z0 = f.get('z', 0); h = f['height']
    inn = inward_of(w); u = d2(w)[3]
    bx, by = wall_point(w, f['offset'], 0.01)
    box(f['id'] + '_back', bx, by, z0 + h / 2, f['width'], 0.018, h, M['wood'], ang)
    for sgn in (-1, 1):
        sx, sy = wall_point(w, f['offset'] + sgn * (f['width'] / 2 - 0.01), f['depth'] / 2)
        box(f"{f['id']}_side_{sgn}", sx, sy, z0 + h / 2, 0.018, f['depth'], h, M['wood'], ang)
    for i, zh in enumerate((0.02, 0.35, 0.65, 1.00)):
        box(f"{f['id']}_s{i}", x, y, z0 + zh, f['width'] - 0.02, f['depth'], 0.018, M['wood'], ang)
    colors = [(0.2, 0.35, 0.55), (0.15, 0.45, 0.3), (0.7, 0.7, 0.75)]
    for i, col in enumerate(colors):
        m = mat(f"{f['id']}_b{i}", col, 0.3)
        px = x + u.x * (i - 1) * 0.12 + inn.x * 0.05
        py = y + u.y * (i - 1) * 0.12 + inn.y * 0.05
        cyl(f"{f['id']}_bot_{i}", px, py, z0 + 0.78, 0.035, 0.16, m)

def build_room(room):
    R = room['room']; T = R['wall_thickness']; H = R['ceiling']; TILE = R.get('tile_height') or 0
    prefix = room.get('id', 'room') + '_'
    wall_mat = M['panel'] if room.get('kind') == 'light' else M['paint']
    build_walls(room['walls'], T, H, prefix, wall_mat, M['door'], TILE)
    if room.get('kind') != 'light':
        slab_from(prefix + 'floor', R['floor_outline'], 0.001, M['floor'])
    ceil = slab_from(prefix + 'ceiling', R['floor_outline'], H, wall_mat)
    ceil['hide_in_doll'] = 1
    F = {f['id']: f for f in room.get('fixtures') or []}
    walls_by = {w['id']: w for w in room['walls']}
    if 'toilet' in F:
        t = F['toilet']; cx, wy = t['center']; D = t['depth']; W = t['width']
        box(prefix + 'toilet_tank', cx, wy - 0.09, 0.42 + 0.17, W, 0.17, 0.34, M['ceramic'], bevel=0.02)
        box(prefix + 'toilet_lid', cx, wy - 0.09, 0.76, W + 0.01, 0.18, 0.02, M['ceramic'], bevel=0.008)
        cyl(prefix + 'flush', cx, wy - 0.09, 0.775, 0.025, 0.01, M['chrome'])
        base = cyl(prefix + 'toilet_base', cx, wy - 0.33, 0.19, 0.13, 0.38, M['ceramic']); base.scale = (1, 1.35, 1)
        bowl = cyl(prefix + 'toilet_bowl', cx, wy - D + 0.21, 0.36, 0.18, 0.12, M['ceramic']); bowl.scale = (1, 1.17, 1)
        seat = cyl(prefix + 'toilet_seat', cx, wy - D + 0.22, 0.425, 0.18, 0.025, M['ceramic']); seat.scale = (1, 1.2, 1)
    if 'sink' in F:
        s = F['sink']; sw = walls_by[s['wall']]; sa, _, _, su = d2(sw); sin_ = Vector((su.y, -su.x))
        def Wp(off, d):
            p = sa + su * off + sin_ * d; return p.x, p.y
        sang = math.atan2(su.y, su.x); inang = math.atan2(sin_.y, sin_.x); z = s['rim_height']; o = s['offset']
        x, y = Wp(o, s['depth'] / 2); box(prefix + 'sink', x, y, z - s['bowl_thickness'] / 2, s['width'], s['depth'], s['bowl_thickness'], M['ceramic'], sang, bevel=0.03)
        x, y = Wp(o, 0.06); cyl(prefix + 'faucet_body', x, y, z + 0.07, 0.018, 0.14, M['chrome'])
        x, y = Wp(o, 0.11); cyl(prefix + 'faucet_spout', x, y, z + 0.13, 0.011, 0.1, M['chrome'], (0, math.pi / 2, inang))
        x, y = Wp(o, 0.16); cyl(prefix + 'siphon_pipe', x, y, z - 0.2, 0.016, 0.14, M['chrome']); cyl(prefix + 'siphon_bottle', x, y, z - 0.3, 0.032, 0.11, M['chrome'])
        x, y = Wp(o, 0.08); cyl(prefix + 'siphon_out', x, y, z - 0.3, 0.016, 0.16, M['chrome'], (0, math.pi / 2, inang))
        if 'mirror' in F:
            mi = F['mirror']; x, y = Wp(mi['offset'], 0.006); box(prefix + 'mirror', x, y, mi['bottom'] + mi['height'] / 2, mi['width'], 0.012, mi['height'], M['mirror'], sang)
    if 'vent' in F:
        v = F['vent']; cyl(prefix + 'vent', v['center'][0], v['center'][1] - 0.01, v['z'], v['diameter'] / 2 + 0.03, 0.02, M['ceramic'], (math.pi / 2, 0, 0))
        cyl(prefix + 'vent_grille', v['center'][0], v['center'][1] - 0.022, v['z'], v['diameter'] / 2, 0.005, M['dark'], (math.pi / 2, 0, 0))
    for f in room.get('fixtures') or []:
        typ = f['type']
        if typ == 'open_shelf': open_shelf(f, walls_by)
        elif typ == 'washer': appliance(f['id'], 'washer', F, walls_by)
        elif typ == 'dryer': appliance(f['id'], 'dryer', F, walls_by)
        elif typ == 'counter': counter_or_shelf(f, walls_by)
        elif typ == 'upper_shelf': counter_or_shelf(f, walls_by)
        elif typ == 'storage_box': storage_box(f, F, walls_by)
        elif typ == 'drying_rack': drying_rack(f, walls_by)
        elif typ == 'storage_unit': storage_unit(f, walls_by)
        elif typ == 'ceiling_light':
            L = f; cyl(prefix + 'lamp', L['center'][0], L['center'][1], H - 0.01, 0.1, 0.02, M['lamp'])
            # mark ceiling lamp to hide in dollhouse stills
            bpy.data.objects[prefix + 'lamp']['hide_in_doll'] = 1

for room in ROOMS:
    build_room(room)

# lights
for room in ROOMS:
    lamp = next((f for f in room.get('fixtures') or [] if f['type'] == 'ceiling_light'), None)
    H = room['room']['ceiling']
    if lamp:
        bpy.ops.object.light_add(type='POINT', location=(lamp['center'][0], lamp['center'][1], H - 0.15))
        li = bpy.context.object; li.data.energy = 18 if OUTDOOR else 40; li.data.shadow_soft_size = 0.3
    if room.get('kind') != 'light':
        bpy.ops.object.light_add(type='AREA', location=(0.85, 1.4, H - 0.05)); a2 = bpy.context.object; a2.data.energy = 25; a2.data.size = 1.2
    else:
        bpy.ops.object.light_add(type='AREA', location=(1.16, 4.55, H - 0.04)); a2 = bpy.context.object; a2.data.energy = 18; a2.data.size = 1.4

if OUTDOOR:
    bpy.ops.object.light_add(type='SUN', location=(6, -4, 10))
    sun = bpy.context.object; sun.rotation_euler = (math.radians(50), 0, math.radians(40))
    sun.data.energy = 3.5; sun.data.angle = 0.02

world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
if OUTDOOR:
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.62, 0.75, 0.88, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.85
else:
    world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.9, 0.92, 0.95, 1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.6

sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
# 24 samples keeps a 3-shot run reasonable; --quick uses 12 + half res
sc.cycles.samples = 12 if QUICK else 24; sc.cycles.use_denoising = True
sc.render.resolution_x = 1080; sc.render.resolution_y = 1350; sc.render.resolution_percentage = 50 if QUICK else 100
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'

def cam(name, loc, target, lens=14, ortho=None):
    c = bpy.data.cameras.new(name); o = bpy.data.objects.new(name, c); sc.collection.objects.link(o)
    o.location = loc; d = Vector(target) - Vector(loc); o.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    c.lens = lens; c.clip_start = 0.05; c.clip_end = 80
    if ortho: c.type = 'ORTHO'; c.ortho_scale = ortho
    return o

out = out_rel if out_rel.startswith('/') else os.path.join(HERE, out_rel)
os.makedirs(out, exist_ok=True)

if S.get('shots'):
    shots = []
    for sh in S['shots']:
        c = cam(sh['id'], sh['loc'], sh['target'], sh.get('lens', 14), sh.get('ortho'))
        shots.append((sh['id'], c, sh.get('hide_ceiling', False), tuple(sh.get('res', [1080, 1350]))))
else:
    shots = [
        ('01_top_down', cam('top', (0.845, 1.25, 6), (0.845, 1.2501, 0), ortho=2.9), True, (1080, 1350)),
    ]

def hide_doll(hide):
    for o in sc.objects:
        if o.get('hide_in_doll') or o.name.endswith('_ceiling') or o.name.endswith('_lamp') or o.name.startswith('ceiling') or o.name.startswith('lamp'):
            o.hide_render = hide

for name, c, hide_ceiling, res in shots:
    sc.camera = c
    hide_doll(hide_ceiling)
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.filepath = os.path.join(out, name + '.png')
    bpy.ops.render.render(write_still=True); print('WROTE', sc.render.filepath)
