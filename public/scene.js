// Shared 3D world: anatomy, instruments, patient cart. Used by both console and bedside.
import * as THREE from 'three';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const VA = a => new THREE.Vector3(a[0], a[1], a[2]);
const Y = V(0, 1, 0), X = V(1, 0, 0);

export const INSTR = {
  maryland: { name: 'Bipolar Dissector', short: 'BIPOLAR DISSECTOR', kind: 'jaw', energy: 'bi', band: 0x2f7bff },
  hook:     { name: 'Cautery Hook',   short: 'CAUTERY HOOK',     kind: 'hook', energy: 'mono', band: 0xffc400 },
  scissors: { name: 'Monopolar Curved Scissors', short: 'CURVED SCISSORS', kind: 'scissors', energy: 'mono', band: 0xffc400 },
  clip:     { name: 'Clip Applier',             short: 'CLIP APPLIER',     kind: 'clip', energy: null, band: 0xa463ff },
  needle:   { name: 'Needle Driver',      short: 'NEEDLE DRIVER',    kind: 'needle', energy: null, band: 0xf0f0f0 },
  prograsp: { name: 'Atraumatic Grasper', short: 'ATRAUMATIC GRASPER',         kind: 'jaw', energy: null, band: 0x22c27a },
  cadiere:  { name: 'Fenestrated Grasper', short: 'FENESTRATED GRASPER', kind: 'jaw', energy: null, band: 0x22c27a },
  sealer:   { name: 'Vessel Sealer',        short: 'VESSEL SEALER',    kind: 'sealer', energy: 'bi', band: 0x2f7bff },
  spatula:  { name: 'Cautery Spatula',      short: 'CAUTERY SPATULA',  kind: 'hook', energy: 'mono', band: 0xffc400 },
  suction:  { name: 'Suction-Irrigator',    short: 'SUCTION-IRRIGATOR', kind: 'suction', energy: null, band: 0x9aa3ab },
  tenac:    { name: 'Tenaculum Forceps',    short: 'TENACULUM',        kind: 'jaw', energy: null, band: 0x22c27a },
};
export const INSTR_KEYS = ['maryland', 'hook', 'spatula', 'scissors', 'sealer', 'clip', 'needle', 'prograsp', 'cadiere', 'tenac', 'suction'];
export const pickKey = i => (i < 9 ? String(i + 1) : 'ABC'[i - 9]);
export const isGrasper = t => t && ['jaw', 'needle'].includes(INSTR[t].kind);

export function segClosest(a, b, p) {
  const ab = b.clone().sub(a);
  let t = p.clone().sub(a).dot(ab) / ab.lengthSq();
  t = Math.max(0, Math.min(1, t));
  const q = a.clone().addScaledVector(ab, t);
  return { t, d: q.distanceTo(p), q };
}
export function setSeg(m, a, b) {
  const d = b.clone().sub(a), L = d.length();
  m.position.copy(a).addScaledVector(d, 0.5);
  m.scale.set(1, Math.max(L, 0.001), 1);
  m.quaternion.setFromUnitVectors(Y, d.normalize());
}
export function insideSolid(def, p, m = 0) {
  for (const s of def.solids) {
    if (s.collide === false) continue;
    const dx = (p.x - s.c[0]) / (s.r[0] + m), dy = (p.y - s.c[1]) / (s.r[1] + m), dz = (p.z - s.c[2]) / (s.r[2] + m);
    if (dx * dx + dy * dy + dz * dz < 1) return s;
  }
  return null;
}

// ---------- procedural wet-tissue textures ----------
const TEXDEF = {
  wall:  { base: '#b04a46', spots: ['#d26a62', '#86282b', '#e2877c'], veins: '#6a1216', rep: [3, 2] },
  wall2: { base: '#c97b72', spots: ['#e4a59a', '#a65750', '#f0c0b5'], veins: '#8a2228', rep: [3, 2] },
  liver: { base: '#6a1c19', spots: ['#4a0f0e', '#8a2a24', '#5a1513'], rep: [2, 1] },
  gb:    { base: '#5f7d3c', spots: ['#88a65c', '#3e5a24', '#a4b874'], veins: '#3c4f7c', rep: [1, 1] },
  appendix: { base: '#c2524a', spots: ['#e07a68', '#8e2a28', '#f09a80'], veins: '#7a1018', rep: [1, 1] },
  colon: { base: '#c8857a', spots: ['#e4ab9e', '#a5605a', '#f2c7b8'], veins: '#8a3030', rep: [2, 1] },
  bowel: { base: '#c97a70', spots: ['#e5a296', '#9a4c45', '#f0b8a8'], veins: '#8a2a2a', rep: [1, 1] },
  fat:   { base: '#e6c055', spots: ['#f6dd8c', '#c79d3c', '#fff1b4'], rep: [1, 1] },
  adh:   { base: '#efe2d6', spots: ['#ffffff', '#d8b8a8'], rep: [1, 1] },
  peri:  { base: '#e9c7b8', spots: ['#fff', '#d4a090'], veins: '#c05050', rep: [1, 1] },
  duct:  { base: '#9fae5a', spots: ['#c2cf7e', '#7d8c3e'], rep: [1, 1] },
  artery:{ base: '#b3262a', spots: ['#d8474a', '#7e1418'], rep: [1, 1] },
  vein:  { base: '#3a3f8c', spots: ['#5860b0', '#242868'], rep: [1, 1] },
  vas:   { base: '#f2efe6', spots: ['#ffffff', '#d8d0c0'], rep: [1, 1] },
  cyst:  { base: '#c9d6e6', spots: ['#eef4fb', '#9fb2cc', '#dfe8f2'], veins: '#b05a6a', rep: [1, 1] },
  kidney:{ base: '#7a2e2a', spots: ['#9a4440', '#5a1c1a', '#a8504a'], veins: '#4a1010', rep: [2, 1] },
  tumor: { base: '#e0b85c', spots: ['#f0d488', '#c08a3a', '#b86a3a'], veins: '#a04030', rep: [1, 1] },
  septum:{ base: '#b8524c', spots: ['#d47468', '#8a2e2c', '#e89888', '#f0d0c0'], veins: '#7a1a1e', rep: [3, 2] },
  myo:   { base: '#8e2226', spots: ['#b0363a', '#6a1418', '#c4504c'], veins: '#4a0a0e', rep: [1, 1] },
  leaflet:{ base: '#efe0cf', spots: ['#fff6ea', '#d8bca4', '#e8c8b0'], rep: [1, 1] },
  skin:  { base: '#d9a184', spots: ['#e8b89c', '#c48a6c'], rep: [4, 4] },
};
const texCache = {};
// ---- procedural tissue: value-noise fbm + capillary network -> colour, normal and roughness maps ----
function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function makeNoise(S, seed) {
  const G = 64, grid = new Float32Array(G * G); let x = seed * 9973 + 7;
  for (let i = 0; i < grid.length; i++) { x = (x * 16807) % 2147483647; grid[i] = x / 2147483647; }
  const sm = t => t * t * (3 - 2 * t);
  return (u, v, f) => { // tileable value noise at frequency f (cells per tile)
    const X = u * f, Y = v * f, xi = Math.floor(X), yi = Math.floor(Y), xf = sm(X - xi), yf = sm(Y - yi);
    const g = (i, j) => grid[((((j % f) + f) % f) % G) * G + ((((i % f) + f) % f) % G)];
    const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}
function tex(name) {
  if (texCache[name]) return texCache[name];
  const o = TEXDEF[name], S = 512, seed = [...name].reduce((h, c) => h * 31 + c.charCodeAt(0), 7) % 9999;
  const nz = makeNoise(S, seed), nz2 = makeNoise(S, seed + 17);
  const base = hexRGB(o.base), spots = o.spots.map(hexRGB);
  const hi = spots[0], lo = spots[1] || base, alt = spots[2] || hi;
  // vessels: drawn first on their own canvas so they can feed colour AND height
  const vc = document.createElement('canvas'); vc.width = vc.height = S;
  const vg = vc.getContext('2d');
  if (o.veins) {
    let r = seed;
    const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    const branch = (x, y, a, w, n) => {
      vg.lineWidth = w; vg.beginPath(); vg.moveTo(x, y);
      for (let j = 0; j < n; j++) {
        a += (rnd() - 0.5) * 0.55; x += Math.cos(a) * 6; y += Math.sin(a) * 6; vg.lineTo(x, y);
        if (w > 0.7 && rnd() < 0.07) { vg.stroke(); branch(x, y, a + (rnd() < 0.5 ? 1 : -1) * (0.5 + rnd() * 0.6), w * 0.62, n * 0.6 | 0); vg.lineWidth = w; vg.beginPath(); vg.moveTo(x, y); }
        w *= 0.995;
      }
      vg.stroke();
    };
    vg.strokeStyle = '#fff'; vg.lineCap = 'round';
    for (let k = 0; k < 5; k++) { vg.globalAlpha = 0.45 + rnd() * 0.4; branch(rnd() * S, rnd() * S, rnd() * 7, 1.2 + rnd() * 1.6, 60); }
    vg.globalAlpha = 0.18;
    for (let k = 0; k < 16; k++) branch(rnd() * S, rnd() * S, rnd() * 7, 0.6 + rnd() * 0.4, 14);
  }
  const vdat = vg.getImageData(0, 0, S, S).data, vein = o.veins ? hexRGB(o.veins) : null;
  const col = document.createElement('canvas'); col.width = col.height = S;
  const cg = col.getContext('2d'), img = cg.createImageData(S, S), d = img.data;
  const height = new Float32Array(S * S), rough = document.createElement('canvas'); rough.width = rough.height = S;
  const rg = rough.getContext('2d'), rimg = rg.createImageData(S, S), rd = rimg.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S;
    const f1 = nz(u, v, 4) * 0.55 + nz(u, v, 8) * 0.28 + nz(u, v, 16) * 0.12 + nz(u, v, 32) * 0.05; // broad mottling
    const f2 = nz2(u, v, 24) * 0.6 + nz2(u, v, 48) * 0.4;                                       // fine grain
    const cell = Math.abs(nz2(u, v, 12) - 0.5) * 2;                                              // soft lobules
    let t = f1 * 1.25 - 0.15; t = t < 0 ? 0 : t > 1 ? 1 : t;
    let R = base[0] + (hi[0] - base[0]) * t * 0.7 + (lo[0] - base[0]) * (1 - t) * 0.55;
    let Gc = base[1] + (hi[1] - base[1]) * t * 0.7 + (lo[1] - base[1]) * (1 - t) * 0.55;
    let B = base[2] + (hi[2] - base[2]) * t * 0.7 + (lo[2] - base[2]) * (1 - t) * 0.55;
    const k2 = (f2 - 0.5) * 18; R += k2; Gc += k2 * 0.8; B += k2 * 0.8;
    const a2 = Math.max(0, cell - 0.82) * 2.5; R += (alt[0] - R) * a2; Gc += (alt[1] - Gc) * a2; B += (alt[2] - B) * a2;
    const i = (y * S + x), va = vein ? vdat[i * 4 + 3] / 255 : 0;
    if (va) { R += (vein[0] - R) * va * 0.42; Gc += (vein[1] - Gc) * va * 0.42; B += (vein[2] - B) * va * 0.42; }
    d[i * 4] = R; d[i * 4 + 1] = Gc; d[i * 4 + 2] = B; d[i * 4 + 3] = 255;
    height[i] = f1 * 0.6 + f2 * 0.25 + cell * 0.15 + va * 0.2;
    const rr = 70 + (1 - f2) * 60 + va * 40; rd[i * 4] = rd[i * 4 + 1] = rd[i * 4 + 2] = rr; rd[i * 4 + 3] = 255;
  }
  cg.putImageData(img, 0, 0); rg.putImageData(rimg, 0, 0);
  // normal map from the height field (Sobel)
  const nc = document.createElement('canvas'); nc.width = nc.height = S;
  const ng = nc.getContext('2d'), nimg = ng.createImageData(S, S), nd = nimg.data, H = (x, y) => height[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x - 1, y) + H(x - 1, y + 1));
    const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x, y - 1) + H(x + 1, y - 1));
    let nx = -dx * 2.2, ny = -dy * 2.2, nzv = 1; const L = Math.hypot(nx, ny, nzv); nx /= L; ny /= L; nzv /= L;
    const i = (y * S + x) * 4; nd[i] = (nx * 0.5 + 0.5) * 255; nd[i + 1] = (ny * 0.5 + 0.5) * 255; nd[i + 2] = (nzv * 0.5 + 0.5) * 255; nd[i + 3] = 255;
  }
  ng.putImageData(nimg, 0, 0);
  const mkT = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...o.rep); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return (texCache[name] = { map: mkT(col, true), normalMap: mkT(nc), roughnessMap: mkT(rough) });
}
function wet(name, extra = {}) {
  const t = tex(name);
  return new THREE.MeshPhysicalMaterial({
    map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: t.roughnessMap, roughness: 0.62,
    clearcoat: 1, clearcoatRoughness: 0.08, sheen: 0.35, sheenColor: new THREE.Color(0xffd0c0), sheenRoughness: 0.5,
    envMapIntensity: 0.4, ...extra,
  });
}
function glowTex(col) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
const GLOW = {};
function labelSprite(text, color = '#fff', bg = 'rgba(0,0,0,.55)') {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = bg; g.beginPath(); g.roundRect(4, 4, 120, 56, 14); g.fill();
  g.fillStyle = color; g.font = 'bold 38px -apple-system, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 64, 34);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  sp.scale.set(4, 2, 1); sp.renderOrder = 10;
  return sp;
}

// ---------- instruments ----------
// Wristed robotic instruments: matte shaft, steel tip housing, two-axis clevis wrist, shaped jaws.
const IM = {};
function instrMats() {
  if (IM.steel) return IM;
  IM.steel = new THREE.MeshPhysicalMaterial({ color: 0xc4c9cf, metalness: 1, roughness: 0.28, clearcoat: 0.3, envMapIntensity: 1.1 });
  IM.brushed = new THREE.MeshStandardMaterial({ color: 0x9aa0a7, metalness: 1, roughness: 0.42 });
  IM.shaft = new THREE.MeshPhysicalMaterial({ color: 0x16181b, metalness: 0.2, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3 });
  IM.insul = new THREE.MeshPhysicalMaterial({ color: 0x0d0e10, metalness: 0, roughness: 0.3, clearcoat: 0.8 });
  IM.cable = new THREE.MeshStandardMaterial({ color: 0x6d7278, metalness: 0.9, roughness: 0.5 });
  return IM;
}
function jawShape(kind) {
  const sh = new THREE.Shape();
  if (kind === 'scissors') { sh.moveTo(0, 0); sh.quadraticCurveTo(0.09, 0.5, 0.2, 0.92); sh.lineTo(0.17, 0.95); sh.quadraticCurveTo(0.02, 0.5, -0.05, 0.02); }
  else if (kind === 'maryland') { sh.moveTo(-0.07, 0); sh.lineTo(0.07, 0); sh.quadraticCurveTo(0.1, 0.45, 0.22, 0.78); sh.quadraticCurveTo(0.18, 0.84, 0.13, 0.8); sh.quadraticCurveTo(0.0, 0.5, -0.07, 0); }
  else if (kind === 'needle') { sh.moveTo(-0.08, 0); sh.lineTo(0.08, 0); sh.lineTo(0.06, 0.52); sh.quadraticCurveTo(0, 0.6, -0.06, 0.52); sh.lineTo(-0.08, 0); }
  else if (kind === 'clip') { sh.moveTo(-0.09, 0); sh.lineTo(0.09, 0); sh.lineTo(0.08, 0.7); sh.lineTo(-0.08, 0.7); sh.lineTo(-0.09, 0); }
  else { // fenestrated / atraumatic grasper: long tapered jaw with a window
    sh.moveTo(-0.085, 0); sh.lineTo(0.085, 0); sh.lineTo(0.07, 0.74); sh.quadraticCurveTo(0, 0.86, -0.07, 0.74); sh.lineTo(-0.085, 0);
    if (kind === 'fen') { const h = new THREE.Path(); h.moveTo(-0.035, 0.2); h.lineTo(0.035, 0.2); h.lineTo(0.03, 0.6); h.quadraticCurveTo(0, 0.65, -0.03, 0.6); h.lineTo(-0.035, 0.2); sh.holes.push(h); }
  }
  return sh;
}
export function makeInstrument(type) {
  const I = INSTR[type], g = new THREE.Group(), M = instrMats();
  g.userData.type = type;
  const band = new THREE.MeshStandardMaterial({ color: I.band, metalness: 0.2, roughness: 0.45 });
  const add = (geo, mat, y, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; parent.add(m); return m; };
  // shaft + colour band + steel housing
  add(new THREE.CylinderGeometry(0.26, 0.26, 40, 28), M.shaft, 2.05 + 20);
  add(new THREE.CylinderGeometry(0.265, 0.265, 0.16, 28), band, 2.2);
  add(new THREE.CylinderGeometry(0.255, 0.24, 0.6, 28), M.steel, 1.75);
  for (const y of [1.55, 1.95]) add(new THREE.TorusGeometry(0.247, 0.012, 6, 28), M.brushed, y).rotation.x = Math.PI / 2;
  // wrist: two clevis joints at right angles, cables visible between
  const w1 = add(new THREE.CylinderGeometry(0.17, 0.17, 0.4, 20), M.steel, 1.33); w1.rotation.z = Math.PI / 2;
  add(new THREE.BoxGeometry(0.3, 0.32, 0.22), M.brushed, 1.18);
  const w2 = add(new THREE.CylinderGeometry(0.15, 0.15, 0.36, 20), M.steel, 1.0); w2.rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) { const c = add(new THREE.CylinderGeometry(0.018, 0.018, 0.5, 6), M.cable, 1.17); c.position.x = s * 0.16; c.rotation.z = s * 0.08; }
  add(new THREE.CylinderGeometry(0.13, 0.15, 0.2, 20), M.steel, 0.84);
  let setJaw = () => {};
  if (type === 'spatula') {
    add(new THREE.CylinderGeometry(0.1, 0.12, 0.45, 16), M.insul, 0.55);
    add(new THREE.CylinderGeometry(0.04, 0.045, 0.25, 10), M.steel, 0.22);
    const blade = add(new THREE.BoxGeometry(0.2, 0.34, 0.035), M.steel, -0.04); blade.rotation.x = 0.25;
  } else if (I.kind === 'suction') {
    add(new THREE.CylinderGeometry(0.14, 0.16, 1.0, 18), M.steel, 0.3);
    for (const y of [0.05, 0.2, 0.35]) { const h = add(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 8), M.insul, y); h.rotation.z = Math.PI / 2; h.scale.set(0.6, 1, 0.6); }
  } else if (I.kind === 'hook') {
    add(new THREE.CylinderGeometry(0.1, 0.12, 0.45, 16), M.insul, 0.55);
    const shaft = add(new THREE.CylinderGeometry(0.045, 0.05, 0.42, 10), M.steel, 0.12);
    const bend = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.045, 8, 14, Math.PI / 2), M.steel); bend.position.set(0.1, -0.09, 0); bend.rotation.z = Math.PI; g.add(bend);
    const tipx = add(new THREE.CylinderGeometry(0.045, 0.035, 0.2, 10), M.steel, -0.19); tipx.position.x = 0.2;
  } else {
    const jk = type === 'sealer' ? 'needle' : type === 'tenac' ? 'maryland' : type === 'maryland' ? 'maryland' : type === 'cadiere' ? 'fen' : I.kind === 'scissors' ? 'scissors' : I.kind === 'needle' ? 'needle' : I.kind === 'clip' ? 'clip' : 'grasp';
    const geo = new THREE.ExtrudeGeometry(jawShape(jk), { depth: 0.07, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 10 });
    geo.translate(0, 0, -0.035); geo.rotateZ(Math.PI); // point the jaw down the instrument axis
    const piv = [new THREE.Group(), new THREE.Group()];
    piv.forEach((p, i) => {
      p.position.y = 0.76; g.add(p);
      const j = new THREE.Mesh(geo, I.kind === 'scissors' && i ? M.brushed : M.steel);
      j.position.z = i ? -0.045 : 0.045; if (i && jk === 'maryland') j.scale.x = -1;
      j.rotation.y = i ? Math.PI : 0; p.add(j);
    });
    const pin = add(new THREE.CylinderGeometry(0.05, 0.05, 0.24, 12), M.brushed, 0.76); pin.rotation.x = Math.PI / 2;
    let clipMesh = null;
    if (I.kind === 'clip') {
      const cg = new THREE.TorusGeometry(0.14, 0.03, 6, 16, Math.PI); cg.rotateZ(-Math.PI / 2);
      clipMesh = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ color: 0x8e5bd6, metalness: 0.5, roughness: 0.35 })); clipMesh.position.y = 0.35; clipMesh.scale.set(0.6, 2.2, 1); g.add(clipMesh);
    }
    if (I.kind === 'needle') {
      const nd = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.02, 6, 24, Math.PI * 1.15), M.steel);
      nd.position.set(0, 0.1, 0); nd.rotation.y = Math.PI / 2; g.add(nd);
    }
    setJaw = o => { const k = jk === 'scissors' ? 0.32 : 0.45; piv[0].rotation.x = o * k; piv[1].rotation.x = -o * k; if (clipMesh) clipMesh.visible = o > 0.4; };
  }
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW.y || (GLOW.y = glowTex('#ffcc33')), blending: THREE.AdditiveBlending, depthWrite: false }));
  sp.scale.set(1.2, 1.2, 1); sp.visible = false; g.add(sp);
  const light = new THREE.PointLight(0xffcc55, 0, 5, 1.8); g.add(light);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.userData.setJaw = setJaw;
  g.userData.setEnergy = e => {
    sp.visible = !!e; light.intensity = e ? 5 + Math.random() * 7 : 0;
    if (e) {
      const blue = e === 'coag';
      sp.material.map = blue ? (GLOW.b || (GLOW.b = glowTex('#5a9bff'))) : GLOW.y;
      light.color.set(blue ? 0x7aaaff : 0xffd27a);
      sp.scale.setScalar(0.6 + Math.random() * 0.9);
    }
  };
  return g;
}

// ---------- world ----------
export function buildWorld(scene, def, opts = {}) {
  const root = new THREE.Group(); scene.add(root);
  const mk = (geo, mat, parent = root) => { const m = new THREE.Mesh(geo, mat); parent.add(m); return m; };
  const sphere = new THREE.SphereGeometry(1, 48, 32);
  const cyl = new THREE.CylinderGeometry(1, 1, 1, 18, 1, true);

  const cav = mk(new THREE.SphereGeometry(1, 64, 40), wet(def.cavTex || 'wall', { side: THREE.BackSide, roughness: 0.55 }));
  cav.scale.set(16, 8, 14); cav.position.set(0, 1.5, -1);

  // floor of small bowel loops
  const bm = wet('bowel'); let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 14; i++) {
    const t = mk(new THREE.TorusGeometry(1.9 + rnd(), 0.85, 16, 40), bm);
    t.position.set(-12 + rnd() * 24, -3.4 + rnd() * 0.8, -11 + rnd() * 16);
    t.rotation.set(Math.PI / 2 + (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.6, rnd() * 3);
  }
  const beatObjs = [];
  for (const s of def.solids) {
    const mat = wet(s.tex);
    // the liver hangs over the gallbladder: see through it from the scope so Calot's triangle stays visible
    if (s.tex === 'liver' && !opts.bedside) { mat.transparent = true; mat.opacity = 0.38; mat.depthWrite = false; }
    const m = mk(sphere, mat); m.scale.fromArray(s.r); m.position.fromArray(s.c); m.userData.s0 = m.scale.clone(); beatObjs.push(m);
    if (mat.transparent) { m.renderOrder = 2; m.userData.noShadow = true; }
  }
  // defect (hernia)
  if (def.defect) {
    const d = def.defect, c = VA(d.c);
    const hole = mk(new THREE.CircleGeometry(d.r, 40), new THREE.MeshStandardMaterial({ color: 0x220806, roughness: 1 }));
    hole.position.copy(c); hole.lookAt(c.clone().add(VA(d.n)));
    const rim = mk(new THREE.TorusGeometry(d.r, 0.18, 10, 40), wet('peri'));
    rim.position.copy(c); rim.lookAt(c.clone().add(VA(d.n)));
    if (d.valve) {
      // mitral valve: front (anterior) and back (posterior) leaflets meeting across the opening
      hole.material.color.set(0x3a0808);
      const lm = wet('leaflet', { side: THREE.DoubleSide });
      const ant = mk(new THREE.CircleGeometry(d.r * 0.95, 40, 0, Math.PI), lm); ant.position.copy(c).add(V(0, 0.05, 0.06)); ant.scale.set(1, 0.55, 1);
      const post = mk(new THREE.CircleGeometry(d.r * 0.95, 40, Math.PI, Math.PI), lm); post.position.copy(c).add(V(0, -0.05, 0.06)); post.scale.set(1, 0.45, 1);
    } else rim.material = wet('septum');
  }
  // pivot organ (gallbladder / appendix / hernia contents)
  const pv = def.pivot, N = VA(pv.N), F = VA(pv.F), restDir = F.clone().sub(N).normalize(), len = F.distanceTo(N);
  const restQ = new THREE.Quaternion().setFromUnitVectors(X, restDir);
  const pg = new THREE.Group(); pg.position.copy(N); pg.quaternion.copy(restQ); root.add(pg);
  const pmat = wet(pv.tex);
  if (pv.loop) {
    // a loop of small bowel: two limbs run from the abdomen into the defect and turn back on themselves at the apex,
    // with the mesentery (fat + arcade vessels) fanned between them
    const r = pv.r * 0.55, d = r * 1.25, back = 5.5;
    const limb = sgn => { const pts = []; for (let i = 0; i <= 24; i++) { const t = i / 24, x = -back + (len - d + back) * t; pts.push(V(x, -Math.max(0, -x) * 0.28 + Math.sin(t * 6 + sgn) * 0.08, sgn * d * (1 + Math.max(0, -x) * 0.12))); } return pts; };
    const L1 = limb(1), L2 = limb(-1), apex = [];
    for (let i = 0; i <= 12; i++) { const a = Math.PI / 2 - Math.PI * i / 12; apex.push(V(len - d + Math.cos(a) * d, 0, Math.sin(a) * d)); }
    const path = [...L1, ...apex.slice(1, -1), ...L2.slice().reverse()];
    const bmat = wet(pv.tex, { color: new THREE.Color(0xf2a596) });
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 160, r, 20, false), bmat);
    tube.castShadow = tube.receiveShadow = true; pg.add(tube);
    // circular folds show faintly through the wall as rings
    const ringMat = wet(pv.tex, { color: new THREE.Color(0xd98f80), transparent: true, opacity: 0.35 });
    for (let i = 2; i < path.length - 2; i += 3) { const q = new THREE.Mesh(new THREE.TorusGeometry(r * 1.002, r * 0.025, 6, 20), ringMat); q.position.copy(path[i]); q.lookAt(path[i + 1]); pg.add(q); }
    // mesentery
    const mc = document.createElement('canvas'); mc.width = mc.height = 256; const g = mc.getContext('2d');
    g.fillStyle = '#e8c27a'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(250,220,140,${0.3 + Math.random() * 0.4})`; g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, 6 + Math.random() * 10, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(150,25,35,.85)'; g.lineWidth = 2.5;
    for (let k = 0; k < 6; k++) { const y = 20 + k * 42; g.beginPath(); g.moveTo(0, 128 + (y - 128) * 0.2); g.quadraticCurveTo(140, y, 256, y); g.stroke(); }
    g.lineWidth = 1.5; for (let k = 0; k < 7; k++) { g.beginPath(); g.arc(256, 20 + k * 36, 18, Math.PI / 2, Math.PI * 1.5); g.stroke(); }
    const mt = new THREE.CanvasTexture(mc); mt.colorSpace = THREE.SRGBColorSpace;
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(len - d + back - 0.3, d * 2 - r * 0.6), new THREE.MeshPhysicalMaterial({ map: mt, roughness: 0.35, clearcoat: 0.7, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }));
    sheet.rotation.x = -Math.PI / 2; sheet.position.set((len - d - back) / 2 - 0.15, -r * 0.2, 0); pg.add(sheet);
  } else {
    const body = mk(sphere, pmat, pg); body.scale.set(len / 2, pv.r, pv.r); body.position.x = len / 2;
    const neck = mk(sphere, pmat, pg); neck.scale.set(0.8, pv.r * 0.6, pv.r * 0.6); neck.position.x = 0.4;
  }

  // dissection targets
  const dis = def.dissect.map(d => {
    const parent = d.local ? pg : root;
    const m = mk(sphere, wet(d.tex), parent);
    m.position.fromArray(d.local || d.p);
    m.userData.base = d.s || [d.r, d.r * 0.8, d.r];
    return m;
  });
  // tubes
  const tubes = {};
  for (const t of def.tubes) {
    const mat = wet(t.tex);
    const A = mk(cyl, mat), B = mk(cyl, mat);
    A.scale.x = A.scale.z = B.scale.x = B.scale.z = t.r;
    tubes[t.id] = { def: t, A, B, a: VA(t.a), b: VA(t.b), mat };
    A.userData.r = B.userData.r = t.r;
  }
  const drawTube = (T, cutT) => {
    const { A, B, a, b, def: d } = T;
    const r = d.r;
    if (cutT == null) {
      A.visible = !d.hiddenUntilCut; B.visible = false; setSeg(A, a, b);
    } else {
      A.visible = true; B.visible = !d.hiddenUntilCut;
      setSeg(A, a, a.clone().lerp(b, Math.max(0.01, cutT - 0.05)));
      setSeg(B, a.clone().lerp(b, Math.min(0.99, cutT + 0.05)), b);
    }
    A.scale.x = A.scale.z = B.scale.x = B.scale.z = r;
  };
  // mesh (hernia)
  let meshObj = null, tackObjs = [];
  if (def.mesh) {
    // knitted polypropylene: fine translucent white weave with blue orientation stripes
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const g = c.getContext('2d'); g.clearRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(245,247,250,0.85)'; g.lineWidth = 1.1;
    for (let i = -512; i <= 1024; i += 7) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 256, 512); g.stroke(); g.beginPath(); g.moveTo(i, 512); g.lineTo(i + 256, 0); g.stroke(); }
    g.fillStyle = 'rgba(240,244,248,0.18)'; g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(40,90,200,0.9)'; g.lineWidth = 3;
    for (const y of [170, 342]) { g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke(); }
    const mt = new THREE.CanvasTexture(c); mt.colorSpace = THREE.SRGBColorSpace;
    meshObj = def.mesh.kind === 'ring'
      ? mk(new THREE.TorusGeometry(def.mesh.size[0] / 2, 0.16, 12, 48), new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.7 }))
      : def.mesh.kind === 'patch'
        ? mk(new THREE.CircleGeometry(def.mesh.size[0] / 2, 40), wet('leaflet', { side: THREE.DoubleSide }))
        : mk(new THREE.PlaneGeometry(def.mesh.size[0], def.mesh.size[1]), new THREE.MeshStandardMaterial({ map: mt, transparent: true, alphaTest: 0.05, depthWrite: false, side: THREE.DoubleSide, roughness: 0.55 }));
    meshObj.visible = false;
    tackObjs = def.tacks.map(p => {
      const m = mk(new THREE.TorusGeometry(0.22, 0.06, 8, 16), new THREE.MeshStandardMaterial({ color: 0x3355ff, roughness: 0.3, metalness: 0.2 }));
      m.position.fromArray(p); m.lookAt(VA(p).add(VA(def.defect.n))); m.visible = false; return m;
    });
  }
  // robotic sutures: target markers, stitches, thread, knot
  let sutMark = [], sutObj = [], thread = null, knotObj = null;
  if (def.sutures) {
    const P = def.sutures.pts.map(VA);
    sutMark = P.map(p => { const m = mk(new THREE.SphereGeometry(0.2, 14, 10), new THREE.MeshStandardMaterial({ color: 0x3aa0ff, transparent: true, opacity: 0.75, roughness: 0.3 })); m.position.copy(p); m.visible = false; return m; });
    sutObj = P.map(p => { const m = mk(new THREE.TorusGeometry(0.2, 0.045, 8, 18), new THREE.MeshStandardMaterial({ color: 0x5b3cc4, roughness: 0.4 })); m.position.copy(p); m.rotation.set(Math.random() * 3, Math.random() * 3, 0); m.visible = false; return m; });
    thread = new THREE.Line(new THREE.BufferGeometry().setFromPoints(P), new THREE.LineBasicMaterial({ color: 0x6b4cff }));
    thread.visible = false; root.add(thread);
    knotObj = mk(new THREE.SphereGeometry(0.17, 12, 8), new THREE.MeshStandardMaterial({ color: 0x4b2ca4, roughness: 0.5 }));
    knotObj.position.copy(P[P.length - 1]).add(V(0, 0.15, 0)); knotObj.visible = false;
  }
  // PRO: curved needle + green entry / orange exit marks for the current stitch
  const needleObj = mk(new THREE.TorusGeometry(0.32, 0.035, 6, 20, Math.PI * 1.1), new THREE.MeshStandardMaterial({ color: 0xd8dde2, metalness: 0.9, roughness: 0.25 }));
  needleObj.visible = false;
  const entMark = mk(new THREE.SphereGeometry(0.13, 12, 8), new THREE.MeshBasicMaterial({ color: 0x2fe08a })); entMark.visible = false;
  const extMark = mk(new THREE.SphereGeometry(0.13, 12, 8), new THREE.MeshBasicMaterial({ color: 0xff9a2a })); extMark.visible = false;
  const tail = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(), V()]), new THREE.LineBasicMaterial({ color: 0x6b4cff })); tail.visible = false; root.add(tail);
  // pools
  // polymer locking clip (Hem-o-lok style): two toothed jaws joined by a hinge, closed with a latch at the tip
  const clipMat = new THREE.MeshPhysicalMaterial({ color: 0x7b3fc4, roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.35, sheen: 0.3, sheenColor: new THREE.Color(0xc8a8ff) });
  const clipGeo = (() => {
    const sh = new THREE.Shape(), w = 0.05, g = 0.035, L = 0.5;      // jaw width, gap between jaws, half length
    sh.moveTo(-g - w, -L); sh.lineTo(-g - w, L - 0.06); sh.lineTo(-g - w + 0.02, L); sh.lineTo(g + w + 0.05, L); sh.lineTo(g + w + 0.05, L - 0.09); // latch hook
    sh.lineTo(g + w, L - 0.09); sh.lineTo(g + w, -L + 0.05);
    sh.absarc(0, -L + 0.05, g + w, 0, -Math.PI, true);                  // hinge
    const hole = new THREE.Path(); hole.moveTo(-g, -L + 0.06);
    for (let y = -L + 0.06; y < L - 0.12; y += 0.06) { hole.lineTo(-g + 0.012, y + 0.03); hole.lineTo(-g, y + 0.06); }   // teeth
    hole.lineTo(-g, L - 0.12); hole.lineTo(g, L - 0.12); hole.lineTo(g, -L + 0.06); hole.lineTo(-g, -L + 0.06); sh.holes.push(hole);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 10 });
    geo.translate(0, 0, -0.08); return geo;
  })();
  const _q = new THREE.Quaternion(), _qi = restQ.clone().invert();
  const clipPool = [];
  const bleedMat = new THREE.MeshPhysicalMaterial({ color: 0x5c0005, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02, sheen: 0.4, sheenColor: new THREE.Color(0x9a1010) });
  const bleedPool = [];
  // surgical smoke: soft sprites that rise and spread from wherever energy touches tissue
  const smokeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    for (let i = 0; i < 14; i++) { const x = 40 + Math.random() * 48, y = 40 + Math.random() * 48, r = 20 + Math.random() * 28, gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(235,232,228,0.22)'); gr.addColorStop(1, 'rgba(235,232,228,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const smoke = []; let lastSmoke = performance.now();
  const puff = p => {
    let sp = smoke.find(q => !q.visible);
    if (!sp) { if (smoke.length > 90) return; sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 })); root.add(sp); smoke.push(sp); }
    sp.visible = true; sp.position.copy(p).add(V((Math.random() - 0.5) * 0.2, 0.1, (Math.random() - 0.5) * 0.2));
    sp.userData = { age: 0, life: 2.2 + Math.random() * 1.6, v: V((Math.random() - 0.5) * 0.35, 0.7 + Math.random() * 0.5, (Math.random() - 0.5) * 0.35), s0: 0.5 + Math.random() * 0.4, rot: (Math.random() - 0.5) * 0.6 };
    sp.material.rotation = Math.random() * 6;
  };
  const smokeTick = dt => {
    for (const sp of smoke) {
      if (!sp.visible) continue; const u = sp.userData; u.age += dt;
      if (u.age > u.life) { sp.visible = false; continue; }
      const k = u.age / u.life; sp.position.addScaledVector(u.v, dt); u.v.multiplyScalar(1 - dt * 0.6);
      sp.material.rotation += u.rot * dt; sp.scale.setScalar(u.s0 + k * 2.6); sp.material.opacity = Math.min(1, u.age * 4) * (1 - k) * 0.85;
    }
  };
  // irregular blood puddle: a squashed sphere with lumpy edges
  const blobGeo = new THREE.SphereGeometry(1, 28, 14);
  { const P = blobGeo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); const a = Math.atan2(v.z, v.x);
      const r = 1 + 0.22 * Math.sin(a * 3 + 1.3) + 0.14 * Math.sin(a * 5 + 0.4) + 0.08 * Math.sin(a * 9);
      P.setXYZ(i, v.x * r, v.y, v.z * r); }
    blobGeo.computeVertexNormals(); }
  const streams = [], poolMat = new THREE.MeshPhysicalMaterial({ color: 0x3a0003, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 });
  const rillGeo = new THREE.CylinderGeometry(1, 0.4, 1, 10), dropGeo = new THREE.SphereGeometry(0.045, 8, 6);
  const bloodPool = mk(blobGeo, new THREE.MeshPhysicalMaterial({ color: 0x3a0003, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02 }));
  bloodPool.position.fromArray(def.poolAt || [0, -1.6, -1]);
  const scopeMat = new THREE.MeshStandardMaterial({ color: 0x15171b, metalness: 0.5, roughness: 0.4 });
  const scope = mk(new THREE.CylinderGeometry(0.42, 0.42, 1, 18), scopeMat);
  if (opts.hideScope) scope.visible = false;

  // ---------- bedside extras: body surface + patient cart ----------
  const cart = {}, bs = {};
  if (opts.bedside) {
    const [wx, wz, wr] = def.window;
    // belly height above the skin plane: a soft dome across the abdomen, zero at the window rim
    const bellyRaw = (x, z) => 1.6 * Math.max(0, 1 - (x / 21) ** 2) * Math.max(0, 1 - ((z + 1) / 30) ** 2);
    const belly = (x, z) => bellyRaw(x, z) - bellyRaw(wx, wz);
    bs.belly = belly;
    // a hole mask (alpha) instead of a Shape hole, so the surface can be finely tessellated and curved
    const holeMask = (W, H, x0, z0, holes) => {
      const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, 512, 512); g.fillStyle = '#000';
      for (const h of holes) { g.beginPath(); if (h.r) g.ellipse((h.x - x0) / W * 512, (h.z - z0) / H * 512, h.r / W * 512, h.r / H * 512, 0, 0, 7); else g.rect((h.x0 - x0) / W * 512, (h.z0 - z0) / H * 512, (h.x1 - h.x0) / W * 512, (h.z1 - h.z0) / H * 512); g.fill(); }
      return new THREE.CanvasTexture(c);
    };
    const LOW = matchMedia('(pointer: coarse)').matches;
    const skinGeo = LOW ? new THREE.PlaneGeometry(34, 46, 68, 92) : new THREE.PlaneGeometry(34, 46, 136, 184);
    skinGeo.rotateX(-Math.PI / 2); skinGeo.translate(0, 0, 1);  // x -17..17, z -22..24
    { const P = skinGeo.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, belly(P.getX(i), P.getZ(i))); skinGeo.computeVertexNormals(); }
    const skinMat = new THREE.MeshPhysicalMaterial({ map: tex('skin').map, normalMap: tex('skin').normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color(0xffd8c4), sheenRoughness: 0.6,
      alphaMap: holeMask(34, 46, -17, -22, [{ x: wx, z: wz, r: wr }]), alphaTest: 0.5 });
    const skin = mk(skinGeo, skinMat);
    bs.skinMat = skinMat;
    // closed belly (before insufflation the internal view is hidden)
    bs.coverMat = skinMat.clone(); bs.coverMat.alphaMap = null; bs.coverMat.alphaTest = 0;
    bs.cover = mk(new THREE.CircleGeometry(wr + 0.4, 64), bs.coverMat);
    bs.cover.rotation.x = -Math.PI / 2; bs.cover.position.set(wx, 9.32, wz);
    bs.marks = {};
    for (const id of ['1', '2', '3', 'cam']) {
      const pp = VA(def.ports[id]);
      const m = mk(new THREE.RingGeometry(0.7, 1.0, 32), new THREE.MeshBasicMaterial({ color: id === 'cam' ? 0x36c3ff : 0x7a2fff, transparent: true, depthTest: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(pp.x, 9.6 + belly(pp.x, pp.z), pp.z); m.renderOrder = 5;
      const cut = mk(new THREE.PlaneGeometry(1.4, 0.18), new THREE.MeshBasicMaterial({ color: 0x6a0a0a }));
      cut.rotation.x = -Math.PI / 2; cut.position.set(pp.x, 9.36 + belly(pp.x, pp.z), pp.z); cut.visible = false;
      const stitch = new THREE.Group();
      for (const dx of [-0.45, 0, 0.45]) { const k = mk(new THREE.BoxGeometry(0.07, 0.04, 0.5), new THREE.MeshBasicMaterial({ color: 0x1a1a40 })); k.position.set(dx, 0, 0); stitch.add(k); }
      stitch.position.set(pp.x, 9.38 + belly(pp.x, pp.z), pp.z); stitch.visible = false; root.add(stitch);
      const dress = mk(new THREE.BoxGeometry(2.2, 0.06, 1.6), new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.9 }));
      dress.position.set(pp.x, 9.42 + belly(pp.x, pp.z), pp.z); dress.visible = false;
      bs.marks[id] = { m, cut, stitch, dress, mat: m.material };
    }
    skin.position.y = 9.3;
    // drape: lies on the body, rises over the edge of the window, folds, then falls off the sides of the table
    const drapeGeo = LOW ? new THREE.PlaneGeometry(100, 120, 90, 108) : new THREE.PlaneGeometry(100, 120, 200, 240);
    drapeGeo.rotateX(-Math.PI / 2);
    { const P = drapeGeo.attributes.position, n = (x, z) => Math.sin(x * 0.35 + Math.sin(z * 0.21) * 2) * Math.cos(z * 0.27 + x * 0.05);
      for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i);
        const dEdge = Math.max(Math.abs(x) - 14, z - 19, -21 - z);           // distance outside the window
        let y = belly(x, z) - 0.15 + 0.45 * Math.exp(-Math.max(0, dEdge) / 1.6) * (dEdge > -0.2 ? 1 : 0);   // rolled edge
        y += 0.35 + 0.3 * (0.5 + 0.5 * n(x, z)) * Math.min(1, Math.max(0, dEdge) / 6);           // soft folds
        const side = Math.abs(x) - 22; if (side > 0) y -= side * side * 0.18 + side * 0.9;  // falls off the table
        P.setY(i, y); }
      drapeGeo.computeVertexNormals(); }
    const dc = document.createElement('canvas'); dc.width = dc.height = 256; const dg = dc.getContext('2d');
    dg.fillStyle = '#3f6f97'; dg.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 256; i += 2) { dg.fillStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.03})`; dg.fillRect(i, 0, 1, 256); dg.fillStyle = `rgba(0,0,0,${0.03 + Math.random() * 0.03})`; dg.fillRect(0, i, 256, 1); }
    const dTex = new THREE.CanvasTexture(dc); dTex.wrapS = dTex.wrapT = THREE.RepeatWrapping; dTex.repeat.set(10, 10); dTex.colorSpace = THREE.SRGBColorSpace;
    const dr = mk(drapeGeo, new THREE.MeshPhysicalMaterial({ map: dTex, roughness: 0.92, sheen: 0.6, sheenColor: new THREE.Color(0x9fc2e0), sheenRoughness: 0.8, side: THREE.DoubleSide,
      alphaMap: holeMask(100, 120, -50, -60, [{ x0: -14, x1: 14, z0: -21, z1: 19 }]), alphaTest: 0.5 }));
    dr.position.y = 9.4;
    const rim = mk(new THREE.TorusGeometry(wr, 0.16, 10, 80), new THREE.MeshStandardMaterial({ color: 0x8c4a3c, roughness: 0.5 }));
    rim.rotation.x = Math.PI / 2; rim.position.set(wx, 9.3, wz);
    const white = new THREE.MeshPhysicalMaterial({ color: 0xeef0ee, roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.3 });
    const grey = new THREE.MeshStandardMaterial({ color: 0x8a9099, roughness: 0.3, metalness: 0.8 });
    const sleeve = new THREE.MeshPhysicalMaterial({ color: 0xdfe8ee, roughness: 0.15, transmission: 0.6, transparent: true, opacity: 0.55, thickness: 0.2, clearcoat: 1 });
    const jointMat = new THREE.MeshStandardMaterial({ color: 0x2b3033, roughness: 0.45, metalness: 0.4 });
    const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 28);
    const box = cyl;
    for (const id of ['1', '2', '3', 'cam']) {
      const port = VA(def.ports[id]);
      const cannula = mk(new THREE.CylinderGeometry(0.5, 0.5, 1, 16), grey);
      const carriage = mk(box, white); carriage.scale.set(1.5, 1, 1.5);
      const link = mk(cyl, sleeve); link.scale.set(1.2, 1, 1.2); link.userData.noShadow = true;
      const j0 = mk(new THREE.SphereGeometry(0.62, 24, 16), jointMat), j1 = mk(new THREE.SphereGeometry(0.5, 24, 16), jointMat);
      const mount = mk(cyl, jointMat);
      const ring = mk(new THREE.TorusGeometry(0.82, 0.12, 8, 32), new THREE.MeshStandardMaterial({ color: { 1: 0x3a7bd5, 2: 0xd9a21b, 3: 0x3aa36a, cam: 0xdfe3e6 }[id], roughness: 0.4 }));
      const label = labelSprite(id === 'cam' ? '◉' : id, '#1f2a2b', 'rgba(238,240,236,.92)'); label.scale.set(1.5, 0.75, 1);
      root.add(label);
      // the arm rises from the cannula, outward from the window centre, toward the patient cart beside the table
      const outw = V(port.x - wx, 0, port.z - wz); if (outw.lengthSq() < 0.01) outw.set(0, 0, 1); outw.normalize();
      const boom = port.clone().addScaledVector(outw, 13); boom.y = 25;
      cart[id] = { port, cannula, carriage, link, label, boom, j0, j1, ring, mount };
    }
  }
  const updateCart = s => {
    const su = s.setup || { ports: { 1: 1, 2: 1, 3: 1, cam: 1 }, insuff: 1, docked: 1, prep: 1 };
    bs.skinMat.color.set(su.prep ? 0xb07446 : 0xffffff); bs.coverMat.color.copy(bs.skinMat.color);
    bs.cover.visible = su.insuff < 1;
    const blink = 0.5 + 0.5 * Math.sin(performance.now() / 180);
    for (const id in cart) {
      const C = cart[id];
      const made = !!su.ports[id];
      const M = bs.marks[id], closing = !!su.out, out = closing && su.out[id], sewn = closing && su.skin[id];
      const want = closing ? (su.i === 4 && !out) || (su.i === 5 && out && !sewn) : !made;
      M.m.visible = want; M.m.material.opacity = 0.4 + 0.6 * blink;
      M.mat.color.set(closing ? (su.i === 5 ? 0x2fd38a : 0xffb020) : id === 'cam' ? 0x36c3ff : 0x7a2fff);
      M.cut.visible = closing ? out && !sewn : made;
      M.stitch.visible = !!sewn && !su.dress; M.dress.visible = !!su.dress;
      C.cannula.visible = made && !out;
      C.carriage.visible = C.link.visible = C.label.visible = C.j0.visible = C.j1.visible = C.ring.visible = C.mount.visible = !!su.docked;
      const tip = id === 'cam' ? VA(s.cam.pos) : VA(s.arms[id].tip);
      const dir = C.port.clone().sub(tip).normalize();
      setSeg(C.cannula, C.port.clone().addScaledVector(dir, -0.6), C.port.clone().addScaledVector(dir, su.docked ? 5.1 : 2.4));
      C.cannula.scale.x = C.cannula.scale.z = 0.5;
      const c0 = C.port.clone().addScaledVector(dir, 5), c1 = C.port.clone().addScaledVector(dir, 12);
      setSeg(C.carriage, c0, c1); C.carriage.scale.x = C.carriage.scale.z = 1.5;
      setSeg(C.mount, C.port.clone().addScaledVector(dir, 4.2), C.port.clone().addScaledVector(dir, 5.2)); C.mount.scale.x = C.mount.scale.z = 1.05;
      setSeg(C.link, c1, C.boom); C.link.scale.x = C.link.scale.z = 1.2;
      C.j0.position.copy(c1); C.j1.position.copy(C.boom);
      C.ring.position.copy(c0).addScaledVector(dir, 1.2); C.ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      C.label.position.copy(c1).add(V(0, 1.8, 0));
      const st = id === 'cam' ? (s.cam.out ? 'out' : 'ok') : s.arms[id].status;
      C.label.material.opacity = st === 'ok' ? 1 : 0.5 + 0.5 * Math.sin(performance.now() / 150);
    }
  };

  root.traverse(o => { if (o.isMesh) { o.castShadow = o !== cav && !o.userData.noShadow; o.receiveShadow = true; } });
  const hlLabel = labelSprite('▼', '#ffe066', 'rgba(0,0,0,0)'); hlLabel.scale.set(2.2, 1.1, 1); root.add(hlLabel); hlLabel.visible = false;
  const glow = (m, on, t) => { if (!m || !m.emissive) return; m.emissive.setRGB(on ? 0.9 * t : 0, on ? 0.75 * t : 0, on ? 0.1 * t : 0); };
  function highlight(s) {
    const hl = s.hl || [], t = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(performance.now() / 220));
    const on = k => hl.some(h => h.k === k.k && (h.id == null || h.id === k.id));
    glow(pmat, on({ k: 'pivot' }), t);
    def.dissect.forEach((d, i) => glow(dis[i].material, on({ k: 'dissect', id: d.g }), t));
    for (const id in tubes) glow(tubes[id].mat, on({ k: 'tube', id }), t);
    tackObjs.forEach(m => glow(m.material, on({ k: 'tacks' }), t));
    if (meshObj) glow(meshObj.material, on({ k: 'mesh' }), t);
    sutMark.forEach(m => glow(m.material, on({ k: 'suture' }), t));
    let p = null;
    const h = hl[0];
    if (h) {
      if (h.k === "pivot") p = V(len * 0.85 * pg.scale.x, 0, 0).applyQuaternion(pg.quaternion).add(pg.position);
      else if (h.k === 'dissect') { const i = def.dissect.findIndex((d, j) => d.g === h.id && s.dis[j] > 0.02); if (i >= 0) p = dis[i].getWorldPosition(V(0, 0, 0)); }
      else if (h.k === 'tube') { const T = tubes[h.id]; p = T.a.clone().lerp(T.b, 0.5); }
      else if (h.k === 'tacks') { const i = (s.tacks || []).findIndex(x => !x); if (i >= 0) p = VA(def.tacks[i]); }
      else if (h.k === 'mesh' && s.mesh) p = VA(def.defect.c);
      else if (h.k === 'suture' && s.sut) { const i = s.sut.indexOf(false); p = VA(def.sutures.pts[i >= 0 ? i : s.sut.length - 1]); }
      else if (h.k === 'bleed' && s.bleeds[0]) p = VA(s.bleeds[0].p);
    }
    hlLabel.visible = !!p;
    if (p) hlLabel.position.copy(p).add(V(0, 1.3 + 0.25 * Math.sin(performance.now() / 200), 0));
  }
  const insts = {};
  function applyState(s) {
    for (const id of ['1', '2', '3']) {
      const a = s.arms[id];
      let inst = insts[id];
      if (!a.present || !a.type) { if (inst) inst.visible = false; continue; }
      if (!inst || inst.userData.type !== a.type) { if (inst) root.remove(inst); inst = insts[id] = makeInstrument(a.type); root.add(inst); }
      inst.visible = true;
      const tip = VA(a.tip);
      inst.position.copy(tip);
      inst.quaternion.setFromUnitVectors(Y, VA(def.ports[id]).sub(tip).normalize());
      if (a.roll) inst.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(Y, a.roll));
      inst.userData.setJaw(a.jaw);
      inst.userData.setEnergy(a.energy);
      if (a.energy && Math.random() < 0.6) puff(tip);
    }
    { const t = performance.now(); smokeTick(Math.min(0.1, (t - lastSmoke) / 1000)); lastSmoke = t; }
    // scope shaft
    const cp = VA(s.cam.pos), port = VA(def.ports.cam);
    scope.visible = !opts.hideScope && !s.cam.out;
    setSeg(scope, cp, port.clone().addScaledVector(port.clone().sub(cp).normalize(), 20));
    scope.scale.x = scope.scale.z = 0.42;
    // pivot
    pg.quaternion.fromArray(s.pivQ).normalize(); pg.position.fromArray(s.pivPos); pg.scale.set(s.pivF || 1, 1, 1); pg.visible = !s.specimenOut;
    // dissect
    s.dis.forEach((hp, i) => {
      const m = dis[i]; m.visible = hp > 0.02;
      const k = 0.3 + 0.7 * hp, b = m.userData.base; m.scale.set(b[0] * k, b[1] * k, b[2] * k);
    });
    for (const id in tubes) drawTube(tubes[id], s.cuts[id]);
    // clips
    while (clipPool.length < s.clips.length) { clipPool.push(mk(clipGeo, clipMat)); }
    clipPool.forEach((m, i) => {
      const c = s.clips[i]; m.visible = !!c; if (!c) return;
      const T = tubes[c.tube]; let p = T.a.clone().lerp(T.b, c.t);
      let d = T.b.clone().sub(T.a).normalize();
      // clips on the appendix base move with the appendix; after division the distal clip leaves with the specimen
      const cutT = s.cuts ? s.cuts[c.tube] : null;
      if (T.def.hiddenUntilCut && (cutT == null || c.t > cutT)) { _q.copy(pg.quaternion).multiply(_qi); p = p.sub(N).applyQuaternion(_q).add(pg.position); d = d.applyQuaternion(_q); }
      m.position.copy(p);
      const side = d.clone().cross(Y).normalize();
      m.quaternion.setFromUnitVectors(Y, side.lengthSq() > 0.01 ? side : X);
      m.rotateY(Math.PI / 2);
      const sc = (T.def.r * 2 + 0.25); m.scale.set(sc, sc, sc);
      m.visible = !(T.def.hiddenUntilCut && cutT != null && c.t > cutT && s.specimenOut);
    });
    // bleeds
    while (bleedPool.length < s.bleeds.length) bleedPool.push(mk(blobGeo, bleedMat));
    const now = performance.now() / 1000;
    bleedPool.forEach((m, i) => {
      const b = s.bleeds[i]; m.visible = !!b; if (!b) return;
      m.position.fromArray(b.p);
      const pulse = Math.pow(Math.max(0, Math.sin(now * 7.5 + i)), 3); // arterial spurt with each heartbeat
      const k = (0.22 + b.r * 0.5) * (1 + 0.22 * pulse);
      m.scale.set(k * 1.9, k * 0.16, k * 1.6); m.rotation.y = i * 1.7;
    });
    // blood runs off each bleeder under gravity and collects at the lowest point
    const floorY = (def.poolAt || [0, -1.6, -1])[1];
    s.bleeds.forEach((b, i) => {
      if (!b.r) return;
      const src = VA(b.p); let st = streams[i];
      if (!st) { st = streams[i] = { drops: [], puddle: mk(blobGeo, poolMat), rill: mk(rillGeo, bleedMat) }; }
      // a rivulet hanging from the bleeder, then drops that fall to the floor of the field
      const len = Math.max(0.2, src.y - floorY);
      st.rill.visible = true; st.rill.position.set(src.x, src.y - Math.min(len, 0.9) / 2, src.z);
      st.rill.scale.set(0.05 + b.r * 0.08, Math.min(len, 0.9), 0.05 + b.r * 0.08);
      if (Math.random() < b.r * 0.9 * (1 + 0.6 * Math.max(0, Math.sin(now * 7.5 + i)))) st.drops.push({ p: src.clone().add(V((Math.random() - 0.5) * 0.08, -0.4, (Math.random() - 0.5) * 0.08)), v: 0, m: null });
      st.drops.forEach(d => {
        if (!d.m) d.m = mk(dropGeo, bleedMat);
        d.v += 9.8 * 0.016 * 3; d.p.y -= d.v * 0.016; d.m.position.copy(d.p); d.m.scale.set(1, 1.6 + d.v * 0.4, 1);
        if (d.p.y <= floorY) { st.pud = (st.pud || 0) + 0.02; d.dead = true; root.remove(d.m); }
      });
      st.drops = st.drops.filter(d => !d.dead).slice(-30);
      st.puddle.visible = false;
    });
    for (let i = s.bleeds.length; i < streams.length; i++) { const st = streams[i]; if (!st) continue; st.rill.visible = false; st.drops.forEach(d => d.m && root.remove(d.m)); st.drops = []; }
    bloodPool.visible = s.blood > 0.02;
    bloodPool.scale.set(1 + s.blood * 6, 0.12 + s.blood * 0.3, 1 + s.blood * 5);
    // mesh & tacks
    if (meshObj) {
      meshObj.visible = !!s.mesh && s.mesh.in;
      if (s.mesh) {
        meshObj.position.fromArray(s.mesh.pos);
        meshObj.lookAt(s.mesh.placed ? meshObj.position.clone().add(VA(def.defect.n)) : meshObj.position.clone().add(V(0, 1, 0)));
      }
      tackObjs.forEach((m, i) => (m.visible = !!(s.tacks && s.tacks[i])));
    }
    if (s.sut) {
      const active = s.step < s.nSteps && (def.steps[s.step].hl || [])[0]?.k === 'suture';
      const n = s.sut.filter(v => v >= 3).length;
      sutMark.forEach((m, i) => (m.visible = active && !s.pro && s.sut[i] < 3));
      sutObj.forEach((m, i) => (m.visible = s.sut[i] >= 3));
      thread.visible = n > 1; thread.geometry.setDrawRange(0, n);
      knotObj.visible = !!s.knot;
      const nd = s.needle, k = nd ? nd.n : -1;
      needleObj.visible = entMark.visible = extMark.visible = tail.visible = false;
      if (s.pro && active && nd && s.sutE) {
        if (k >= 0) {
          entMark.visible = s.sut[k] === 0; entMark.position.fromArray(s.sutE[k]);
          extMark.visible = true; extMark.position.fromArray(s.sutX[k]);
        }
        let np = null;
        if (nd.at === 'arm' && nd.arm && s.arms[nd.arm] && s.arms[nd.arm].present) np = VA(s.arms[nd.arm].tip);
        else if (nd.at === 'in' && k >= 0) np = VA(s.sutE[k]).lerp(VA(s.sutX[k]), 0.35);
        else if (nd.at === 'out' && k >= 0) np = VA(s.sutX[k]).add(V(0, 0.2, 0));
        if (np) {
          needleObj.visible = true; needleObj.position.copy(np); needleObj.rotation.set(0.6, performance.now() / 4000, 0);
          const lastDone = s.sut.lastIndexOf(3);
          const from = lastDone >= 0 ? VA(def.sutures.pts[lastDone]) : (k >= 0 ? VA(s.sutE[k]) : np);
          tail.visible = true; tail.geometry.setFromPoints([from, np]);
        }
      }
    }
    if (def.cardiac) {
      const beat = s.arrested ? 0 : Math.pow(Math.max(0, Math.sin(performance.now() / 1000 * Math.PI * 2 * 1.2)), 6);
      beatObjs.forEach(o => o.scale.copy(o.userData.s0).multiplyScalar(1 + beat * 0.035));
    }
    highlight(s);
    if (opts.bedside) updateCart(s);
  }

  return {
    bs, project: (id, cam) => VA(def.ports[id]).setY(9.4).project(cam),
    root, restQ, restDir, N, len,
    dispose() { scene.remove(root); },
    applyState,
  };
}
