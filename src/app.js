(function () {
'use strict';
const S = SPEC, R = S.room, T = R.wall_thickness, H = R.ceiling, TILE = R.tile_height;
const P = (x, y, z) => new THREE.Vector3(x, z, -y); // spec (x east, y north, z up) -> three
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0xe9e6e0);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.03, 60);
scene.add(new THREE.HemisphereLight(0xffffff, 0xb8a890, 0.75));
const lamp = S.fixtures.find(f => f.type === 'ceiling_light');
const pl = new THREE.PointLight(0xfff2dd, 0.7, 8); pl.position.copy(P(lamp.center[0], lamp.center[1], H - 0.2)); pl.castShadow = true; pl.shadow.mapSize.set(1024, 1024); scene.add(pl);
const dl = new THREE.DirectionalLight(0xffffff, 0.35); dl.position.set(3, 6, 2); scene.add(dl);

function tileTex(base, mortar, px) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = mortar; g.fillRect(0, 0, 128, 128); g.fillStyle = base; g.fillRect(px, px, 128 - 2 * px, 128 - 2 * px);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}
const M = {
  paint: new THREE.MeshLambertMaterial({ color: 0xece6da }),
  tile: new THREE.MeshLambertMaterial({ color: 0xffffff, map: tileTex('#d8c9b2', '#efe9df', 1) }),
  floor: new THREE.MeshLambertMaterial({ color: 0xffffff, map: tileTex('#c9b59b', '#8f8170', 1) }),
  ceramic: new THREE.MeshPhongMaterial({ color: 0xf7f7f5, shininess: 90, specular: 0x444444 }),
  chrome: new THREE.MeshPhongMaterial({ color: 0xdddddd, shininess: 140, specular: 0xffffff }),
  door: new THREE.MeshLambertMaterial({ color: 0xf6f5f2 }),
  mirror: new THREE.MeshPhongMaterial({ color: 0xc8d4dc, shininess: 160, specular: 0xffffff }),
  dark: new THREE.MeshLambertMaterial({ color: 0x333333 }),
  lamp: new THREE.MeshBasicMaterial({ color: 0xfffbe8 }),
};
const walls = [];
function box(sx, sy, sz, m, cx, cy, cz, rot, parent) { // sizes in spec axes (sx along local x, sy along local y(depth), sz height)
  const geo = new THREE.BoxGeometry(sx, sz, sy);
  const mesh = new THREE.Mesh(geo, m); mesh.position.copy(P(cx, cy, cz)); mesh.rotation.y = rot || 0;
  mesh.castShadow = mesh.receiveShadow = true; (parent || scene).add(mesh); return mesh;
}
function cyl(r, h, m, cx, cy, cz, axis, parent, sx, sy) { // axis: 'z' vertical, 'x' or 'y' horizontal (spec axes)
  const geo = new THREE.CylinderGeometry(r, r, h, 28); const mesh = new THREE.Mesh(geo, m);
  mesh.position.copy(P(cx, cy, cz));
  if (axis === 'x') mesh.rotation.z = Math.PI / 2; if (axis === 'y') mesh.rotation.x = Math.PI / 2;
  if (sx || sy) mesh.scale.set(sx || 1, 1, sy || 1);
  mesh.castShadow = mesh.receiveShadow = true; (parent || scene).add(mesh); return mesh;
}
// ---- walls (same rules as build_blender.py) ----
const WL = S.walls, n = WL.length;
function d2(w) { const ax = w.a[0], ay = w.a[1], dx = w.b[0] - ax, dy = w.b[1] - ay, L = Math.hypot(dx, dy); return { ax, ay, L, ux: dx / L, uy: dy / L }; }
function convex(w1, w2) { const u = d2(w1), v = d2(w2); return (u.ux * v.uy - u.uy * v.ux) < 0; }
function setRepeat(mesh, sx, sz) { // per-mesh UV scale for tile textures (60x60 floor, 30x30 wall)
  const uv = mesh.geometry.attributes.uv; const k = 1 / 0.3;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * sx * k, uv.getY(i) * sz * k); uv.needsUpdate = true;
}
WL.forEach((w, i) => {
  const d = d2(w), nx = -d.uy, ny = d.ux, ang = Math.atan2(d.uy, d.ux);
  const e1 = convex(w, WL[(i + 1) % n]) ? T : -T;
  const grp = new THREE.Group(); grp.userData.normal = new THREE.Vector3(nx, 0, -ny); scene.add(grp); walls.push(grp);
  const spans = []; let t = 0;
  [...w.openings].sort((a, b) => a.from - b.from).forEach(op => { spans.push([t, op.from, 0, H]); spans.push([op.from, op.from + op.width, op.height, H]); t = op.from + op.width; });
  spans.push([t, d.L + e1, 0, H]);
  spans.forEach(([s0, s1, z0, z1]) => {
    if (s1 - s0 < 1e-4) return;
    const mid = (s0 + s1) / 2, cx = d.ax + d.ux * mid + nx * T / 2, cy = d.ay + d.uy * mid + ny * T / 2;
    box(s1 - s0, T, z1 - z0, M.paint, cx, cy, (z0 + z1) / 2, ang, grp);
  });
  (w.tiles || []).forEach(([t0, t1]) => { // ceramic only on marked faces
    const mid = (t0 + t1) / 2, cx = d.ax + d.ux * mid - nx * 0.003, cy = d.ay + d.uy * mid - ny * 0.003;
    setRepeat(box(t1 - t0, 0.006, TILE, M.tile, cx, cy, TILE / 2, ang, grp), t1 - t0, TILE);
  });
  w.openings.forEach(op => {
    if (op.type !== 'door') return;
    const end = op.hinge === 'end', hs = op.from + (end ? op.width : 0);
    const hx = d.ax + d.ux * hs, hy = d.ay + d.uy * hs;
    const tx = end ? -d.ux : d.ux, ty = end ? -d.uy : d.uy;
    const th = (op.open_deg || 0) * Math.PI / 180;
    const dx = tx * Math.cos(th) - nx * Math.sin(th), dy = ty * Math.cos(th) - ny * Math.sin(th);
    const off = 0.02;
    const cx = hx + dx * op.width / 2 - nx * off * Math.cos(th) + tx * off * Math.abs(Math.sin(th));
    const cy = hy + dy * op.width / 2 - ny * off * Math.cos(th) + ty * off * Math.abs(Math.sin(th));
    const leafRot = Math.atan2(dy, dx);
    box(op.width - 0.02, 0.04, op.height - 0.01, M.door, cx, cy, op.height / 2, leafRot);
    const hx2 = hx + dx * (op.width - 0.07), hy2 = hy + dy * (op.width - 0.07);
    [-1, 1].forEach(sg => { const px = -dy * sg * 0.04, py = dx * sg * 0.04; box(0.12, 0.02, 0.02, M.chrome, hx2 + px - dx * 0.05, hy2 + py - dy * 0.05, 1.0, leafRot); });
  });
});
// floor / ceiling
const shape = new THREE.Shape(R.floor_outline.map(([x, y]) => new THREE.Vector2(x, y)));
const fg = new THREE.ShapeGeometry(shape); fg.rotateX(-Math.PI / 2);
{ const uv = fg.attributes.uv, pos = fg.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 0.6, -pos.getZ(i) / 0.6); }
const floor = new THREE.Mesh(fg, M.floor); floor.receiveShadow = true; scene.add(floor);
const cg = new THREE.ShapeGeometry(shape); cg.rotateX(Math.PI / 2); const ceiling = new THREE.Mesh(cg, M.paint); ceiling.position.y = H; scene.add(ceiling);
cg.scale(1, 1, 1);
// fixtures
const F = {}; S.fixtures.forEach(f => F[f.id] = f);
const obstacles = [];
{ const t = F.toilet, cx = t.center[0], wy = t.center[1], D = t.depth, W = t.width;
  box(W, 0.17, 0.34, M.ceramic, cx, wy - 0.09, 0.59); box(W + 0.01, 0.18, 0.02, M.ceramic, cx, wy - 0.09, 0.76);
  cyl(0.025, 0.012, M.chrome, cx, wy - 0.09, 0.775, 'z');
  cyl(0.13, 0.38, M.ceramic, cx, wy - 0.33, 0.19, 'z', null, 1, 1.35);
  cyl(0.18, 0.12, M.ceramic, cx, wy - D + 0.21, 0.36, 'z', null, 1, 1.17);
  cyl(0.18, 0.025, M.ceramic, cx, wy - D + 0.22, 0.425, 'z', null, 1, 1.2);
  obstacles.push([cx - W / 2, wy - D, cx + W / 2, wy]); }
{ const s = F.sink, sw = S.walls.find(w => w.id === s.wall), d = d2(sw), ix = d.uy, iy = -d.ux, z = s.rim_height, o = s.offset;
  const Wp = (off, dd) => [d.ax + d.ux * off + ix * dd, d.ay + d.uy * off + iy * dd];
  const ang = Math.atan2(d.uy, d.ux), hz = Math.abs(ix) > 0.5 ? 'x' : 'y';
  let [x, y] = Wp(o, s.depth / 2); box(s.width, s.depth, s.bowl_thickness, M.ceramic, x, y, z - s.bowl_thickness / 2, ang);
  [x, y] = Wp(o, s.depth / 2 + 0.02); box(s.width - 0.08, s.depth - 0.1, 0.004, new THREE.MeshPhongMaterial({ color: 0xe6e6e4, shininess: 60 }), x, y, z + 0.001, ang);
  [x, y] = Wp(o, 0.06); cyl(0.018, 0.14, M.chrome, x, y, z + 0.07, 'z'); [x, y] = Wp(o, 0.11); cyl(0.011, 0.1, M.chrome, x, y, z + 0.13, hz);
  [x, y] = Wp(o, 0.16); cyl(0.016, 0.14, M.chrome, x, y, z - 0.2, 'z'); cyl(0.032, 0.11, M.chrome, x, y, z - 0.3, 'z'); [x, y] = Wp(o, 0.08); cyl(0.016, 0.16, M.chrome, x, y, z - 0.3, hz);
  const mi = F.mirror; [x, y] = Wp(mi.offset, 0.006); box(mi.width, 0.012, mi.height, M.mirror, x, y, mi.bottom + mi.height / 2, ang);
  const c = [Wp(o - s.width / 2, 0), Wp(o + s.width / 2, 0), Wp(o - s.width / 2, s.depth), Wp(o + s.width / 2, s.depth)];
  obstacles.push([Math.min(...c.map(q => q[0])), Math.min(...c.map(q => q[1])), Math.max(...c.map(q => q[0])), Math.max(...c.map(q => q[1]))]); }
{ const v = F.vent; cyl(v.diameter / 2 + 0.03, 0.02, M.ceramic, v.center[0], v.center[1] - 0.01, v.z, 'y'); cyl(v.diameter / 2, 0.006, M.dark, v.center[0], v.center[1] - 0.022, v.z, 'y'); }
const lampMesh = cyl(0.1, 0.02, M.lamp, lamp.center[0], lamp.center[1], H - 0.01, 'z');
// ---- dimension labels ----
const dimGroup = new THREE.Group(); dimGroup.visible = false; scene.add(dimGroup);
const labels = [];
S.dimensions.forEach(dm => {
  const o = dm.offset || [0, 0, 0];
  const a = P(dm.a[0] + o[0], dm.a[1] + o[1], dm.a[2] + o[2]), b = P(dm.b[0] + o[0], dm.b[1] + o[1], dm.b[2] + o[2]);
  const guess = /ניחוש/.test(dm.label);
  const lm = new THREE.LineBasicMaterial({ color: guess ? 0xaa5a14 : 0x222222, depthTest: false });
  const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), lm); ln.renderOrder = 10; dimGroup.add(ln);
  const el = document.createElement('div'); el.className = 'lbl' + (guess ? ' g' : ''); el.textContent = dm.label + (/[0-9]$/.test(dm.label) ? ' ס״מ' : ''); el.style.display = 'none'; document.body.appendChild(el);
  labels.push({ el, p: a.clone().add(b).multiplyScalar(0.5) });
});
// info panel
const li = (id, arr) => { const ul = document.getElementById(id); arr.forEach(x => { const e = document.createElement('li'); e.textContent = typeof x === 'string' ? x : (x.what + ' – ' + x.why); ul.appendChild(e); }); };
li('known', S.known); li('guess', S.guesses); li('omit', S.omitted || []);
// ---- controls ----
const ctr = P(0.845, 1.25, 0.9);
let mode = 'doll', orbit = { th: -0.15, ph: 0.72, r: 7 }, fp = { x: 1.2, y: 0.35, yaw: 0.25, pitch: -0.08 };
const hint = document.getElementById('hint'), joy = document.getElementById('joy'), knob = document.getElementById('knob');
function setMode(m) {
  mode = m; document.getElementById('bDoll').classList.toggle('on', m === 'doll'); document.getElementById('bWalk').classList.toggle('on', m === 'walk');
  joy.style.display = m === 'walk' ? 'block' : 'none'; ceiling.visible = lampMesh.visible = m === 'walk';
  camera.fov = m === 'walk' ? 75 : 50; camera.updateProjectionMatrix();
  hint.textContent = m === 'doll' ? 'גרירה = סיבוב · צביטה = זום' : 'ג׳ויסטיק = הליכה · גרירה = הסתכלות';
}
document.getElementById('bDoll').onclick = () => setMode('doll');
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
    else if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch0 > 0) orbit.r = Math.min(10, Math.max(1.2, r0 * pinch0 / d)); }
  } else { fp.yaw -= dx * 0.005; fp.pitch = Math.min(1.2, Math.max(-1.2, fp.pitch - dy * 0.004)); }
});
const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch0 = 0; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { orbit.r = Math.min(10, Math.max(1.2, orbit.r * (1 + e.deltaY * 0.001))); }, { passive: true });
function joyMove(e) { const r = joy.getBoundingClientRect(); let x = (e.clientX - r.left - 60) / 45, y = (e.clientY - r.top - 60) / 45; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } joyV = { x, y }; knob.style.left = (35 + x * 40) + 'px'; knob.style.top = (35 + y * 40) + 'px'; }
joy.addEventListener('pointerdown', e => { joyId = e.pointerId; joy.setPointerCapture(e.pointerId); joyMove(e); e.stopPropagation(); });
joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) joyMove(e); });
const joyEnd = e => { if (e.pointerId !== joyId) return; joyId = null; joyV = { x: 0, y: 0 }; knob.style.left = knob.style.top = '35px'; };
joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);
const keys = {}; addEventListener('keydown', e => keys[e.key] = 1); addEventListener('keyup', e => keys[e.key] = 0);
// collision: inside floor polygon, 15cm from walls, outside fixture footprints
function inPoly(x, y, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; }
function segDist(px, py, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1]; let t = ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy); t = Math.max(0, Math.min(1, t)); return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy); }
const poly = R.floor_outline, RAD = 0.15;
function free(x, y) {
  if (!inPoly(x, y, poly)) return false;
  for (let i = 0; i < poly.length; i++) if (segDist(x, y, poly[i], poly[(i + 1) % poly.length]) < RAD) return false;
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
    walls.forEach(g => { const fade = g.userData.normal.dot(camDir) < -0.35 && orbit.ph > 0.3; g.visible = !fade; });
  } else {
    walls.forEach(g => g.visible = true);
    let f = -joyV.y + ((keys.w || keys.ArrowUp) ? 1 : 0) - ((keys.s || keys.ArrowDown) ? 1 : 0);
    let s = joyV.x + ((keys.d || keys.ArrowRight) ? 1 : 0) - ((keys.a || keys.ArrowLeft) ? 1 : 0);
    const sp = 0.9 * dt; // m/s
    // yaw 0 = facing north (+y spec)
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
window.__reno = { setMode, fp, orbit, ready: true };
})();
