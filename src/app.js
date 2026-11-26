(function () {
'use strict';
const S = SPEC;
const ROOMS = S.rooms || [Object.assign({ id: 'room', kind: 'interior' }, S)];
const SITE = S.site || null;
const VIEW = S.view || {};
const P = (x, y, z) => new THREE.Vector3(x, z, -y); // spec (x east, y north, z up) -> three
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(SITE ? 0xc5d6e6 : 0xe9e6e0);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.03, 80);
scene.add(new THREE.HemisphereLight(0xffffff, SITE ? 0x88a070 : 0xb8a890, SITE ? 0.9 : 0.75));
if (SITE) {
  const sun = new THREE.DirectionalLight(0xfff3d8, 0.85); sun.position.set(8, 14, -6); sun.castShadow = true; scene.add(sun);
} else {
  const dl = new THREE.DirectionalLight(0xffffff, 0.35); dl.position.set(3, 6, 2); scene.add(dl);
}
ROOMS.forEach(room => {
  const lamp = (room.fixtures || []).find(f => f.type === 'ceiling_light');
  if (!lamp) return;
  const H = room.room.ceiling;
  const pl = new THREE.PointLight(0xfff2dd, SITE ? 0.55 : 0.7, 8);
  pl.position.copy(P(lamp.center[0], lamp.center[1], H - 0.2)); pl.castShadow = true; pl.shadow.mapSize.set(1024, 1024); scene.add(pl);
});

function tileTex(base, mortar, px) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = mortar; g.fillRect(0, 0, 128, 128); g.fillStyle = base; g.fillRect(px, px, 128 - 2 * px, 128 - 2 * px);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}
const M = {
  paint: new THREE.MeshLambertMaterial({ color: 0xece6da }),
  panel: new THREE.MeshLambertMaterial({ color: 0xe6e4dc }),
  tile: new THREE.MeshLambertMaterial({ color: 0xffffff, map: tileTex('#d8c9b2', '#efe9df', 1) }),
  floor: new THREE.MeshLambertMaterial({ color: 0xffffff, map: tileTex('#c9b59b', '#8f8170', 1) }),
  paving: new THREE.MeshLambertMaterial({ color: 0xffffff, map: tileTex('#c4b49a', '#8a8070', 1) }),
  ceramic: new THREE.MeshPhongMaterial({ color: 0xf7f7f5, shininess: 90, specular: 0x444444 }),
  chrome: new THREE.MeshPhongMaterial({ color: 0xdddddd, shininess: 140, specular: 0xffffff }),
  door: new THREE.MeshLambertMaterial({ color: 0xf6f5f2 }),
  mirror: new THREE.MeshPhongMaterial({ color: 0xc8d4dc, shininess: 160, specular: 0xffffff }),
  dark: new THREE.MeshLambertMaterial({ color: 0x333333 }),
  lamp: new THREE.MeshBasicMaterial({ color: 0xfffbe8 }),
  grass: new THREE.MeshLambertMaterial({ color: 0x6a8a52 }),
  concrete: new THREE.MeshLambertMaterial({ color: 0x9a968e }),
  wood: new THREE.MeshLambertMaterial({ color: 0xc49a62 }),
  steel: new THREE.MeshPhongMaterial({ color: 0x8a8c8a, shininess: 70, specular: 0x666666 }),
  alum: new THREE.MeshPhongMaterial({ color: 0xb4b8ba, shininess: 90, specular: 0x999999 }),
  appliance: new THREE.MeshPhongMaterial({ color: 0xeeeeef, shininess: 50, specular: 0x333333 }),
  glass: new THREE.MeshPhongMaterial({ color: 0x8eb0be, shininess: 120, specular: 0xffffff, transparent: true, opacity: 0.32, depthWrite: false }),
  darkglass: new THREE.MeshPhongMaterial({ color: 0x1a1e22, shininess: 80, transparent: true, opacity: 0.7 }),
  house: new THREE.MeshLambertMaterial({ color: 0xd4cbb8 }),
};
function boxMat(rgb) { return new THREE.MeshLambertMaterial({ color: new THREE.Color(rgb[0], rgb[1], rgb[2]) }); }

const walls = [];
function box(sx, sy, sz, m, cx, cy, cz, rot, parent) {
  const geo = new THREE.BoxGeometry(sx, sz, sy);
  const mesh = new THREE.Mesh(geo, m); mesh.position.copy(P(cx, cy, cz)); mesh.rotation.y = rot || 0;
  mesh.castShadow = mesh.receiveShadow = true; (parent || scene).add(mesh); return mesh;
}
function cyl(r, h, m, cx, cy, cz, axis, parent, sx, sy) {
  const geo = new THREE.CylinderGeometry(r, r, h, 28); const mesh = new THREE.Mesh(geo, m);
  mesh.position.copy(P(cx, cy, cz));
  if (axis === 'x') mesh.rotation.z = Math.PI / 2; if (axis === 'y') mesh.rotation.x = Math.PI / 2;
  if (sx || sy) mesh.scale.set(sx || 1, 1, sy || 1);
  mesh.castShadow = mesh.receiveShadow = true; (parent || scene).add(mesh); return mesh;
}
const obstacles = [];
function addObs(x0, y0, x1, y1) { obstacles.push([Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]); }

function d2(w) { const ax = w.a[0], ay = w.a[1], dx = w.b[0] - ax, dy = w.b[1] - ay, L = Math.hypot(dx, dy); return { ax, ay, L, ux: dx / L, uy: dy / L }; }
function convex(w1, w2) { const u = d2(w1), v = d2(w2); return (u.ux * v.uy - u.uy * v.ux) < 0; }
function inward(w) { const d = d2(w); return { x: d.uy, y: -d.ux }; }
function wallPoint(w, off, innD) { const d = d2(w), i = inward(w); return [d.ax + d.ux * off + i.x * innD, d.ay + d.uy * off + i.y * innD]; }
function setRepeat(mesh, sx, sz, tileM) {
  const uv = mesh.geometry.attributes.uv; const k = 1 / (tileM || 0.3);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx * k, uv.getY(i) * sz * k); uv.needsUpdate = true;
}

function buildWalls(WL, thickness, height, wallMat, fade, tileH) {
  const n = WL.length;
  WL.forEach((w, i) => {
    const d = d2(w), nx = -d.uy, ny = d.ux, ang = Math.atan2(d.uy, d.ux);
    const e1 = convex(w, WL[(i + 1) % n]) ? thickness : -thickness;
    const grp = new THREE.Group(); grp.userData.normal = new THREE.Vector3(nx, 0, -ny); scene.add(grp);
    if (fade) walls.push(grp);
    const spans = []; let t = 0;
    [...(w.openings || [])].sort((a, b) => a.from - b.from).forEach(op => { spans.push([t, op.from, 0, height]); spans.push([op.from, op.from + op.width, op.height, height]); t = op.from + op.width; });
    spans.push([t, d.L + e1, 0, height]);
    spans.forEach(([s0, s1, z0, z1]) => {
      if (s1 - s0 < 1e-4) return;
      const mid = (s0 + s1) / 2, cx = d.ax + d.ux * mid + nx * thickness / 2, cy = d.ay + d.uy * mid + ny * thickness / 2;
      box(s1 - s0, thickness, z1 - z0, wallMat, cx, cy, (z0 + z1) / 2, ang, grp);
    });
    if (tileH) (w.tiles || []).forEach(([t0, t1]) => {
      const mid = (t0 + t1) / 2, cx = d.ax + d.ux * mid - nx * 0.003, cy = d.ay + d.uy * mid - ny * 0.003;
      setRepeat(box(t1 - t0, 0.006, tileH, M.tile, cx, cy, tileH / 2, ang, grp), t1 - t0, tileH);
    });
    (w.openings || []).forEach(op => {
      if (op.type === 'door') buildDoor(op, d, nx, ny, M.door, null);
      if (op.type === 'vitrine') buildVitrine(op, d, nx, ny);
    });
    let t0 = 0;
    const ops = [...(w.openings || [])].sort((a, b) => a.from - b.from);
    const segs = [];
    ops.forEach(op => { segs.push([t0, op.from]); t0 = op.from + op.width; });
    segs.push([t0, d.L]);
    segs.forEach(([s0, s1]) => {
      if (s1 - s0 < 0.04) return;
      const pad = thickness / 2 + 0.02;
      const c0x = d.ax + d.ux * s0, c0y = d.ay + d.uy * s0, c1x = d.ax + d.ux * s1, c1y = d.ay + d.uy * s1;
      addObs(Math.min(c0x, c1x) - pad, Math.min(c0y, c1y) - pad, Math.max(c0x, c1x) + pad, Math.max(c0y, c1y) + pad);
    });
  });
}

function buildDoor(op, d, nx, ny, mat, parent) {
  const end = op.hinge === 'end', hs = op.from + (end ? op.width : 0);
  const hx = d.ax + d.ux * hs, hy = d.ay + d.uy * hs;
  const tx = end ? -d.ux : d.ux, ty = end ? -d.uy : d.uy;
  const th = (op.open_deg || 0) * Math.PI / 180;
  const inwardN = op.swing === 'out' ? -1 : 1;
  const snx = inwardN * nx, sny = inwardN * ny;
  const dx = tx * Math.cos(th) - snx * Math.sin(th), dy = ty * Math.cos(th) - sny * Math.sin(th);
  const off = 0.02;
  const cx = hx + dx * op.width / 2 - nx * off * Math.cos(th) + tx * off * Math.abs(Math.sin(th));
  const cy = hy + dy * op.width / 2 - ny * off * Math.cos(th) + ty * off * Math.abs(Math.sin(th));
  const leafRot = Math.atan2(dy, dx);
  box(op.width - 0.02, 0.04, op.height - 0.01, mat, cx, cy, op.height / 2, leafRot, parent);
  const hx2 = hx + dx * (op.width - 0.07), hy2 = hy + dy * (op.width - 0.07);
  [-1, 1].forEach(sg => { const px = -dy * sg * 0.04, py = dx * sg * 0.04; box(0.12, 0.02, 0.02, M.chrome, hx2 + px - dx * 0.05, hy2 + py - dy * 0.05, 1.0, leafRot, parent); });
}

function buildVitrine(op, d, nx, ny) {
  const mid = op.from + op.width / 2;
  const fw = op.frame_w || (op.width + 0.09), fh = op.frame_h || op.height, thick = 0.05, prof = 0.04;
  const ang = Math.atan2(d.uy, d.ux);
  const nOff = (s, off) => [d.ax + d.ux * s + nx * off, d.ay + d.uy * s + ny * off];
  const mx = nOff(mid, thick / 2 - 0.01);
  box(fw, thick, prof, M.alum, mx[0], mx[1], fh - prof / 2, ang);
  box(fw, thick, prof, M.alum, mx[0], mx[1], prof / 2, ang);
  [mid - fw / 2 + prof / 2, mid + fw / 2 - prof / 2].forEach(s => {
    const p = nOff(s, thick / 2 - 0.01);
    box(prof, thick, fh - 2 * prof, M.alum, p[0], p[1], fh / 2, ang);
  });
  // two-track rails (top and bottom) inside the frame
  const trackZ0 = prof + 0.012, trackZ1 = fh - prof - 0.012;
  const trackOff = thick / 2 - 0.01;
  const tmid = nOff(mid, trackOff);
  box(fw - 2 * prof, 0.036, 0.016, M.alum, tmid[0], tmid[1], trackZ0, ang);
  box(fw - 2 * prof, 0.036, 0.016, M.alum, tmid[0], tmid[1], trackZ1, ang);

  const inner0 = op.from + 0.02, inner1 = op.from + op.width - 0.02;
  const innerW = inner1 - inner0;
  const dw = op.door_width || (innerW / 2 + 0.06);
  const slide = op.slide || 0;
  const slideEnd = (op.slide_side || 'end') === 'end'; // end = west on the south wall
  // two leaves: fixed on the start (east) side, sliding leaf from the end (west)
  const fixed0 = slideEnd ? inner0 : inner1 - dw;
  const fixed1 = fixed0 + dw;
  const slid0 = (slideEnd ? inner1 - dw : inner0) + (slideEnd ? -slide : slide);
  const slid1 = slid0 + dw;
  function panel(s0, s1, nShift, z0, z1) {
    const w = s1 - s0, h = z1 - z0, pm = (s0 + s1) / 2;
    const c = nOff(pm, nShift);
    const fr = 0.03;
    box(w, 0.028, fr, M.alum, c[0], c[1], z1 - fr / 2, ang);
    box(w, 0.028, fr, M.alum, c[0], c[1], z0 + fr / 2, ang);
    const j0 = nOff(s0 + fr / 2, nShift), j1 = nOff(s1 - fr / 2, nShift);
    box(fr, 0.028, h - 2 * fr, M.alum, j0[0], j0[1], (z0 + z1) / 2, ang);
    box(fr, 0.028, h - 2 * fr, M.alum, j1[0], j1[1], (z0 + z1) / 2, ang);
    box(Math.max(0.04, w - 2 * fr), 0.012, h - 2 * fr, M.glass, c[0], c[1], (z0 + z1) / 2, ang);
  }
  const z0 = prof + 0.02, z1 = fh - prof - 0.02;
  // fixed leaf on the inner track, sliding leaf slightly outward so it can pass
  panel(fixed0, fixed1, trackOff - 0.012, z0, z1);
  panel(slid0, slid1, trackOff + 0.012, z0, z1);
  // handle on the leading (opening) edge of the sliding leaf
  const lead = slideEnd ? slid0 : slid1;
  const hp = nOff(lead, trackOff + 0.03);
  box(0.02, 0.02, 0.18, M.chrome, hp[0], hp[1], 1.0, ang);
  // walk collision: anything covered by a leaf is blocked
  function cover(s0, s1) {
    const a0 = nOff(s0, 0), a1 = nOff(s1, 0);
    addObs(Math.min(a0[0], a1[0]) - 0.04, Math.min(a0[1], a1[1]) - 0.04, Math.max(a0[0], a1[0]) + 0.04, Math.max(a0[1], a1[1]) + 0.04);
  }
  cover(fixed0, fixed1);
  cover(slid0, slid1);
}

function addFloor(outline, mat) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const fg = new THREE.ShapeGeometry(shape); fg.rotateX(-Math.PI / 2);
  { const uv = fg.attributes.uv, pos = fg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 0.6, -pos.getZ(i) / 0.6); }
  const fl = new THREE.Mesh(fg, mat); fl.receiveShadow = true; scene.add(fl); return fl;
}
function addCeiling(outline, z, mat) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  const cg = new THREE.ShapeGeometry(shape); cg.rotateX(Math.PI / 2);
  const ceil = new THREE.Mesh(cg, mat); ceil.position.y = z; ceil.userData.hideDoll = true; scene.add(ceil); return ceil;
}

// ---- site (no schematic toilet — the real room is built below) ----
if (SITE) {
  box(20, 20, 0.06, M.grass, 1.2, 2.5, -0.04);
  const pv = SITE.paving, pw = pv.x1 - pv.x0, pd = pv.y1 - pv.y0;
  const pvm = box(pw, pd, 0.03, M.paving, (pv.x0 + pv.x1) / 2, (pv.y0 + pv.y1) / 2, -0.005);
  setRepeat(pvm, pw, pd, 0.3);
  // sill in the back-door opening, covers the 12 cm wall thickness (else grass shows through)
  // full north-wall footprint, so faded dollhouse walls don't reveal grass
  box(1.69, 0.14, 0.03, M.paving, 0.845, 2.56, 0.01);
  const bd = SITE.boundary;
  box(bd.x1 - bd.x0, bd.thickness, bd.height, M.concrete, (bd.x0 + bd.x1) / 2, bd.y + bd.thickness / 2, bd.height / 2);
  addObs(bd.x0, bd.y, bd.x1, bd.y + bd.thickness + 0.05);
  const clear = bd.post_clear, psz = bd.post_size, ph = bd.post_height || bd.height + 0.1;
  const innerW = 1.16 - clear / 2, innerE = 1.16 + clear / 2;
  const centers = [];
  for (let x = innerW - psz / 2; x > bd.x0; x -= clear + psz) centers.push(x);
  for (let x = innerE + psz / 2; x < bd.x1; x += clear + psz) centers.push(x);
  centers.forEach(px => box(psz, psz, ph, M.concrete, px, bd.y + bd.thickness / 2, ph / 2));
  (SITE.house_mass || []).forEach(mass => {
    box(mass.x1 - mass.x0, mass.y1 - mass.y0, mass.h, M.house, (mass.x0 + mass.x1) / 2, (mass.y0 + mass.y1) / 2, mass.h / 2);
    addObs(mass.x0, mass.y0, mass.x1, mass.y1);
  });
  // one roof over the house masses, cut around the toilet so there are no seam lines
  {
    const ring = [[-2.5, -2.3], [4.9, -2.3], [4.9, 2.72], [1.69, 2.72], [1.69, 0], [0.74, 0], [0.74, 1.0], [0, 1.0], [0, 2.62], [-2.5, 2.72]];
    const sh = new THREE.Shape(ring.map(([x, y]) => new THREE.Vector2(x, -y)));
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: false, steps: 1 });
    const roof = new THREE.Mesh(geo, M.concrete);
    roof.rotation.x = Math.PI / 2;
    roof.position.y = 3.00;
    roof.castShadow = roof.receiveShadow = true;
    scene.add(roof);
  }
  if (SITE.pit) {
    cyl(SITE.pit.r, SITE.pit.h, M.concrete, SITE.pit.x, SITE.pit.y, SITE.pit.h / 2, 'z');
    cyl(SITE.pit.r - 0.06, 0.02, M.dark, SITE.pit.x, SITE.pit.y, SITE.pit.h + 0.005, 'z');
    addObs(SITE.pit.x - SITE.pit.r, SITE.pit.y - SITE.pit.r, SITE.pit.x + SITE.pit.r, SITE.pit.y + SITE.pit.r);
  }
}

function footprint(w, off, width, depth) {
  const i = inward(w), d = d2(w);
  const pts = [[-width / 2, 0], [width / 2, 0], [-width / 2, depth], [width / 2, depth]]
    .map(([s, t]) => [d.ax + d.ux * (off + s) + i.x * t, d.ay + d.uy * (off + s) + i.y * t]);
  addObs(Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1])));
}

function buildRoom(room) {
  const R = room.room, T = R.wall_thickness, H = R.ceiling, TILE = R.tile_height || 0;
  const WL = room.walls, fixtures = room.fixtures || [];
  const wallMat = room.kind === 'light' ? M.panel : M.paint;
  buildWalls(WL, T, H, wallMat, true, TILE);
  if (room.kind !== 'light') addFloor(R.floor_outline, M.floor);
  addCeiling(R.floor_outline, H, wallMat);
  const F = {}; fixtures.forEach(f => F[f.id] = f);

  if (F.toilet) {
    const t = F.toilet, cx = t.center[0], wy = t.center[1], D = t.depth, W = t.width;
    box(W, 0.17, 0.34, M.ceramic, cx, wy - 0.09, 0.59); box(W + 0.01, 0.18, 0.02, M.ceramic, cx, wy - 0.09, 0.76);
    cyl(0.025, 0.012, M.chrome, cx, wy - 0.09, 0.775, 'z');
    cyl(0.13, 0.38, M.ceramic, cx, wy - 0.33, 0.19, 'z', null, 1, 1.35);
    cyl(0.18, 0.12, M.ceramic, cx, wy - D + 0.21, 0.36, 'z', null, 1, 1.17);
    cyl(0.18, 0.025, M.ceramic, cx, wy - D + 0.22, 0.425, 'z', null, 1, 1.2);
    obstacles.push([cx - W / 2, wy - D, cx + W / 2, wy]);
  }
  if (F.sink) {
    const s = F.sink, sw = WL.find(w => w.id === s.wall), d = d2(sw), ix = d.uy, iy = -d.ux, z = s.rim_height, o = s.offset;
    const Wp = (off, dd) => [d.ax + d.ux * off + ix * dd, d.ay + d.uy * off + iy * dd];
    const ang = Math.atan2(d.uy, d.ux), hz = Math.abs(ix) > 0.5 ? 'x' : 'y';
    let [x, y] = Wp(o, s.depth / 2); box(s.width, s.depth, s.bowl_thickness, M.ceramic, x, y, z - s.bowl_thickness / 2, ang);
    [x, y] = Wp(o, s.depth / 2 + 0.02); box(s.width - 0.08, s.depth - 0.1, 0.004, new THREE.MeshPhongMaterial({ color: 0xe6e6e4, shininess: 60 }), x, y, z + 0.001, ang);
    [x, y] = Wp(o, 0.06); cyl(0.018, 0.14, M.chrome, x, y, z + 0.07, 'z'); [x, y] = Wp(o, 0.11); cyl(0.011, 0.1, M.chrome, x, y, z + 0.13, hz);
    [x, y] = Wp(o, 0.16); cyl(0.016, 0.14, M.chrome, x, y, z - 0.2, 'z'); cyl(0.032, 0.11, M.chrome, x, y, z - 0.3, 'z'); [x, y] = Wp(o, 0.08); cyl(0.016, 0.16, M.chrome, x, y, z - 0.3, hz);
    if (F.mirror) { const mi = F.mirror; [x, y] = Wp(mi.offset, 0.006); box(mi.width, 0.012, mi.height, M.mirror, x, y, mi.bottom + mi.height / 2, ang); }
    const c = [Wp(o - s.width / 2, 0), Wp(o + s.width / 2, 0), Wp(o - s.width / 2, s.depth), Wp(o + s.width / 2, s.depth)];
    obstacles.push([Math.min(...c.map(q => q[0])), Math.min(...c.map(q => q[1])), Math.max(...c.map(q => q[0])), Math.max(...c.map(q => q[1]))]);
  }
  if (F.vent) {
    const v = F.vent; cyl(v.diameter / 2 + 0.03, 0.02, M.ceramic, v.center[0], v.center[1] - 0.01, v.z, 'y'); cyl(v.diameter / 2, 0.006, M.dark, v.center[0], v.center[1] - 0.022, v.z, 'y');
  }

  fixtures.forEach(f => {
    const typ = f.type;
    if (typ === 'open_shelf' || typ === 'counter' || typ === 'upper_shelf' || typ === 'storage_unit' || typ === 'washer' || typ === 'dryer') {
      const w = WL.find(q => q.id === f.wall), d = d2(w), ang = Math.atan2(d.uy, d.ux);
      const [x, y] = wallPoint(w, f.offset, (f.depth || 0) / 2);
      if (typ === 'open_shelf') {
        box(f.width, f.depth, f.thickness, M.wood, x, y, f.height - f.thickness / 2, ang);
        const rows = 2, cols = (f.legs || 6) / 2, i = inward(w);
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const sx = -f.width / 2 + 0.04 + c * ((f.width - 0.08) / Math.max(1, cols - 1));
          const sy = -f.depth / 2 + 0.04 + r * ((f.depth - 0.08) / Math.max(1, rows - 1));
          box(0.04, 0.04, f.height - f.thickness, M.steel, x + d.ux * sx + i.x * sy, y + d.uy * sx + i.y * sy, (f.height - f.thickness) / 2, ang);
        }
        footprint(w, f.offset, f.width, f.depth);
      } else if (typ === 'counter' || typ === 'upper_shelf') {
        box(f.width, f.depth, f.thickness, M.wood, x, y, f.top - f.thickness / 2, ang);
      } else if (typ === 'washer' || typ === 'dryer') {
        const z0 = f.z || 0;
        box(f.width, f.depth, f.height, M.appliance, x, y, z0 + f.height / 2, ang);
        const i = inward(w); const fx = x + i.x * (f.depth / 2 - 0.02), fy = y + i.y * (f.depth / 2 - 0.02);
        const axis = Math.abs(i.x) > Math.abs(i.y) ? 'x' : 'y';
        cyl(0.17, 0.03, M.alum, fx, fy, z0 + 0.42, axis);
        cyl(0.145, 0.02, M.darkglass, fx + i.x * 0.01, fy + i.y * 0.01, z0 + 0.42, axis);
        box(f.width - 0.08, 0.02, 0.07, M.dark, fx, fy, z0 + f.height - 0.06, ang);
        footprint(w, f.offset, f.width, f.depth);
      } else if (typ === 'storage_unit') {
        const z0 = f.z || 0, i = inward(w);
        const [bx, by] = wallPoint(w, f.offset, 0.01);
        box(f.width, 0.018, f.height, M.wood, bx, by, z0 + f.height / 2, ang);
        for (const sgn of [-1, 1]) {
          const [sx, sy] = wallPoint(w, f.offset + sgn * (f.width / 2 - 0.01), f.depth / 2);
          box(0.018, f.depth, f.height, M.wood, sx, sy, z0 + f.height / 2, ang);
        }
        [0.02, 0.35, 0.65, 1.00].forEach(zh => box(f.width - 0.02, f.depth, 0.018, M.wood, x, y, z0 + zh, ang));
        [[0.2, 0.35, 0.55], [0.15, 0.45, 0.3], [0.7, 0.7, 0.75]].forEach((col, k) => {
          cyl(0.035, 0.16, boxMat(col), x + d.ux * (k - 1) * 0.12 + i.x * 0.05, y + d.uy * (k - 1) * 0.12 + i.y * 0.05, z0 + 0.78, 'z');
        });
        footprint(w, f.offset, f.width, f.depth);
      }
    } else if (typ === 'storage_box') {
      const shelf = F[f.on], w = WL.find(q => q.id === shelf.wall), d = d2(w);
      const n = f.on === 'shelf_mid' ? 3 : 2, gap = 0.06, bw = 0.32, bd = 0.28, bh = 0.18;
      const total = n * bw + (n - 1) * gap, along = -total / 2 + bw / 2 + f.index * (bw + gap);
      const [sx, sy] = wallPoint(w, shelf.offset, 0.16);
      const px = sx + d.ux * along, py = sy + d.uy * along;
      box(bw, bd, bh, boxMat(f.color), px, py, shelf.top + bh / 2, Math.atan2(d.uy, d.ux));
    } else if (typ === 'drying_rack') {
      const w = WL.find(q => q.id === f.wall), d = d2(w), i = inward(w);
      const [mx, my] = wallPoint(w, f.offset, 0.02);
      const proj = f.proj, length = f.length, z = f.z, wallAng = Math.atan2(d.uy, d.ux);
      for (const sgn of [-1, 1]) {
        box(0.02, proj, 0.02, M.steel, mx + d.ux * (sgn * length / 2) + i.x * (proj / 2), my + d.uy * (sgn * length / 2) + i.y * (proj / 2), z, wallAng);
      }
      for (let k = 0; k < (f.bars || 5); k++) {
        const t = (k + 1) / (f.bars + 1);
        box(length, 0.016, 0.016, M.steel, mx + i.x * (t * proj), my + i.y * (t * proj), z, wallAng);
      }
      box(length + 0.04, 0.02, 0.06, M.steel, mx, my, z, wallAng);
    } else if (typ === 'ceiling_light') {
      const lampMesh = cyl(0.1, 0.02, M.lamp, f.center[0], f.center[1], H - 0.01, 'z');
      lampMesh.userData.hideDoll = true;
    }
  });
}

ROOMS.forEach(buildRoom);

// ---- dimension labels ----
const dimGroup = new THREE.Group(); dimGroup.visible = false; scene.add(dimGroup);
const labels = [];
(S.dimensions || []).forEach(dm => {
  const o = dm.offset || [0, 0, 0];
  const a = P(dm.a[0] + o[0], dm.a[1] + o[1], dm.a[2] + o[2]), b = P(dm.b[0] + o[0], dm.b[1] + o[1], dm.b[2] + o[2]);
  const guess = /ניחוש/.test(dm.label);
  const lm = new THREE.LineBasicMaterial({ color: guess ? 0xaa5a14 : 0x222222, depthTest: false });
  const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), lm); ln.renderOrder = 10; dimGroup.add(ln);
  const el = document.createElement('div'); el.className = 'lbl' + (guess ? ' g' : ''); el.textContent = dm.label + (/[0-9]$/.test(dm.label) ? ' ס״מ' : ''); el.style.display = 'none'; document.body.appendChild(el);
  labels.push({ el, p: a.clone().add(b).multiplyScalar(0.5) });
});
const li = (id, arr) => { const ul = document.getElementById(id); (arr || []).forEach(x => { const e = document.createElement('li'); e.textContent = typeof x === 'string' ? x : (x.what + ' – ' + x.why); if (id === 'guess') e.className = 'g'; ul.appendChild(e); }); };
li('known', S.known); li('guess', S.guesses); li('omit', S.omitted || []);

// ---- controls ----
const VIEWS = S.views || { site: VIEW };
let currentView = VIEWS.site ? 'site' : Object.keys(VIEWS)[0];
const ctrSrc = (VIEWS[currentView] && VIEWS[currentView].center) || VIEW.center || [0.845, 1.25, 0.9];
const ctr = P(ctrSrc[0], ctrSrc[1], ctrSrc[2]);
const o0 = (VIEWS[currentView] && VIEWS[currentView].orbit) || VIEW.orbit || { th: -0.15, ph: 0.72, r: 7 };
let mode = 'doll', orbit = { th: o0.th, ph: o0.ph, r: o0.r };
const fp0 = VIEW.fp || { x: 1.16, y: 3.15, yaw: 0, pitch: -0.08 };
const fp = { x: fp0.x, y: fp0.y, yaw: fp0.yaw, pitch: fp0.pitch };
const rMin = VIEW.orbit_min || 1.2, rMax = VIEW.orbit_max || 18;
const hint = document.getElementById('hint'), joy = document.getElementById('joy'), knob = document.getElementById('knob');

function setMode(m) {
  mode = m;
  document.getElementById('bWalk').classList.toggle('on', m === 'walk');
  document.querySelectorAll('#ui [data-view]').forEach(b => b.classList.toggle('on', m === 'doll' && b.dataset.view === currentView));
  joy.style.display = m === 'walk' ? 'block' : 'none';
  scene.traverse(o => { if (o.userData && o.userData.hideDoll) o.visible = m === 'walk'; });
  camera.fov = m === 'walk' ? 75 : 50; camera.updateProjectionMatrix();
  hint.textContent = m === 'doll' ? 'גרירה = סיבוב · צביטה = זום' : 'ג׳ויסטיק = הליכה · גרירה = הסתכלות';
}
function setView(name) {
  const v = VIEWS[name] || VIEW;
  const c = v.center || VIEW.center;
  ctr.copy(P(c[0], c[1], c[2]));
  const o = v.orbit || VIEW.orbit;
  orbit.th = o.th; orbit.ph = o.ph; orbit.r = o.r;
  if (v.fp) Object.assign(fp, v.fp);
  currentView = name;
  setMode('doll');
}
document.querySelectorAll('#ui [data-view]').forEach(b => b.onclick = () => setView(b.dataset.view));
document.getElementById('bWalk').onclick = () => setMode('walk');
document.getElementById('bDim').onclick = e => { dimGroup.visible = !dimGroup.visible; e.currentTarget.classList.toggle('on', dimGroup.visible); };
document.getElementById('bInfo').onclick = () => document.getElementById('info').style.display = 'flex';
document.getElementById('infoClose').onclick = () => document.getElementById('info').style.display = 'none';
document.getElementById('go').onclick = () => document.getElementById('intro').style.display = 'none';

const pts = new Map(); let pinch0 = 0, r0 = 0, joyId = null, joyV = { x: 0, y: 0 };
const cv = renderer.domElement;
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); r0 = orbit.r; } });
cv.addEventListener('pointermove', e => {
  const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  if (mode === 'doll') {
    if (pts.size === 1) { orbit.th -= dx * 0.008; orbit.ph = Math.min(1.5, Math.max(0.12, orbit.ph - dy * 0.006)); }
    else if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0 > 0) orbit.r = Math.min(rMax, Math.max(rMin, r0 * pinch0 / d)); }
  } else { fp.yaw -= dx * 0.005; fp.pitch = Math.min(1.2, Math.max(-1.2, fp.pitch - dy * 0.004)); }
});
const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch0 = 0; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { orbit.r = Math.min(rMax, Math.max(rMin, orbit.r * (1 + e.deltaY * 0.001))); }, { passive: true });
function joyMove(e) { const r = joy.getBoundingClientRect(); let x = (e.clientX - r.left - 60) / 45, y = (e.clientY - r.top - 60) / 45; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } joyV = { x, y }; knob.style.left = (35 + x * 40) + 'px'; knob.style.top = (35 + y * 40) + 'px'; }
joy.addEventListener('pointerdown', e => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); joyMove(e); e.stopPropagation(); });
joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) joyMove(e); });
const joyEnd = e => { if (e.pointerId !== joyId) return; joyId = null; joyV = { x: 0, y: 0 }; knob.style.left = knob.style.top = '35px'; };
joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);
const keys = {}; addEventListener('keydown', e => keys[e.key] = 1); addEventListener('keyup', e => keys[e.key] = 0);
function inPoly(x, y, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
function segDist(px, py, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1]; let t = ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1); t = Math.max(0, Math.min(1, t)); return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy); }
const WALK = S.walk || null;
const polys = (WALK && WALK.polygons) || (WALK && WALK.outline ? [WALK.outline] : [ROOMS[0].room.floor_outline]);
const RAD = (WALK && WALK.clearance) || 0.15;
function free(x, y) {
  if (!polys.some(p => inPoly(x, y, p))) return false;
  if (!(WALK && WALK.ignore_outline_edges)) {
    for (const poly of polys) for (let i = 0; i < poly.length; i++) if (segDist(x, y, poly[i], poly[(i + 1) % poly.length]) < RAD) return false;
  }
  for (const [x0, y0, x1, y1] of obstacles) if (x > x0 - RAD && x < x1 + RAD && y > y0 - RAD && y < y1 + RAD) return false;
  return true;
}
let last = performance.now();
const tmp = new THREE.Vector3(), camDir = new THREE.Vector3();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (mode === 'doll') {
    camera.position.set(ctr.x + orbit.r * Math.sin(orbit.ph) * Math.cos(orbit.th), ctr.y + orbit.r * Math.cos(orbit.ph), ctr.z + orbit.r * Math.sin(orbit.ph) * Math.sin(orbit.th));
    camera.lookAt(ctr);
    camera.getWorldDirection(camDir); camDir.y = 0; camDir.normalize();
    const fadeWalls = orbit.r < 8;
    walls.forEach(g => { const fade = fadeWalls && g.userData.normal.dot(camDir) < -0.35 && orbit.ph > 0.3; g.visible = !fade; });
  } else {
    walls.forEach(g => g.visible = true);
    let f = -joyV.y + ((keys.w || keys.ArrowUp) ? 1 : 0) - ((keys.s || keys.ArrowDown) ? 1 : 0);
    let s = joyV.x + ((keys.d || keys.ArrowRight) ? 1 : 0) - ((keys.a || keys.ArrowLeft) ? 1 : 0);
    const sp = 0.9 * dt;
    const fx = -Math.sin(fp.yaw), fy = Math.cos(fp.yaw), rx = Math.cos(fp.yaw), ry = Math.sin(fp.yaw);
    const nx = fp.x + (fx * f + rx * s) * sp, ny = fp.y + (fy * f + ry * s) * sp;
    if (free(nx, ny)) { fp.x = nx; fp.y = ny; } else if (free(nx, fp.y)) fp.x = nx; else if (free(fp.x, ny)) fp.y = ny;
    camera.position.copy(P(fp.x, fp.y, 1.6));
    tmp.copy(P(fp.x + fx * Math.cos(fp.pitch), fp.y + fy * Math.cos(fp.pitch), 1.6 + Math.sin(fp.pitch))); camera.lookAt(tmp);
  }
  renderer.render(scene, camera);
  labels.forEach(l => {
    if (!dimGroup.visible) { l.el.style.display = 'none'; return; }
    tmp.copy(l.p).project(camera);
    if (tmp.z > 1 || tmp.z < -1) { l.el.style.display = 'none'; return; }
    l.el.style.display = 'block'; l.el.style.left = ((tmp.x + 1) / 2 * innerWidth) + 'px'; l.el.style.top = ((1 - tmp.y) / 2 * innerHeight) + 'px';
  });
  requestAnimationFrame(frame);
}
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
setMode('doll'); requestAnimationFrame(frame);
window.__reno = { setMode, setView, fp, orbit, ready: true };
})();
