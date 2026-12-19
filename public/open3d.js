// Open (hand) surgery: open appendicectomy through a gridiron / Lanz incision.
// Two hands, real instruments, every layer opened and closed in order:
// skin → subcutaneous fat (Camper/Scarpa) → external oblique aponeurosis → internal oblique and
// transversus (split along their fibres) → peritoneum (tented, then opened) → deliver the caecum,
// clamp–cut–tie the mesoappendix, crush–ligate–divide the base, return the caecum, close each layer.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { connect, beep, toggleFullscreen } from './common.js';
import { audioInit, orTick, orStop, sfx } from './sound.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const fmtT = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const LOW = matchMedia('(pointer: coarse)').matches;

// ---------------- anatomy (cm; patient's head toward −z, patient's right toward −x) ----------------
const ASIS = V(-2.67, 0, 1.67), UMB = V(5.33, 0, -3.33);
const MCB = ASIS.clone().lerp(UMB, 1 / 3);                     // McBurney's point (≈ origin)
const EO_DIR = V(1, 0, 1.25).normalize();                      // external oblique fibres: "hands in pockets", inferomedial
const IO_DIR = V(1.25, 0, -1).normalize();                     // internal oblique runs roughly across them
// top of each layer; each one is as thick as the gap to the next (skin 2.5 mm, fat 7 mm, aponeurosis 1 mm, muscle 5.5 mm)
const Y = { skin: 0, fat: -0.25, eo: -0.95, mus: -1.05, per: -1.6, cav: -3.0 };
const BOT = { skin: -0.25, fat: -0.95, eo: -1.05, mus: -1.6, per: -1.68 };
const LAYERS = ['skin', 'fat', 'eo', 'mus', 'per'];
const LAYER_NAME = { skin: 'skin', fat: 'subcutaneous fat', eo: 'external oblique aponeurosis', mus: 'internal oblique and transversus', per: 'peritoneum' };

// instruments: which hand may hold them
const INST = {
  marker: { n: 'Skin marker', h: 'R' }, scalpel: { n: 'Scalpel (No. 10 blade)', h: 'R' }, diathermy: { n: 'Diathermy pencil', h: 'R' },
  scissors: { n: 'Mayo scissors', h: 'R' }, artery: { n: 'Artery forceps', h: 'R' }, needle: { n: 'Needle holder', h: 'R' },
  toothed: { n: 'Toothed forceps', h: 'L' }, plain: { n: 'Non-toothed forceps', h: 'L' }, babcock: { n: 'Babcock forceps', h: 'L' },
  retractor: { n: 'Langenbeck retractor', h: 'LR' },
};
const TRAY_R = ['marker', 'scalpel', 'diathermy', 'scissors', 'artery', 'needle', 'retractor'];
const TRAY_L = ['toothed', 'plain', 'babcock', 'retractor'];

// ---------------- steps ----------------
const STEPS = [
  { k: 'mark', t: "Mark McBurney's point", d: "Feel the anterior superior iliac spine and the umbilicus. McBurney's point is one third of the way along the line from the spine to the umbilicus. Skin marker (1), press on the point.", need: { R: 'marker' } },
  { k: 'skin', t: 'Skin incision', d: 'Scalpel (2). One confident stroke, 5–6 cm, through the mark: along the skin crease (Lanz) or along the external oblique fibres (gridiron). Left hand: toothed forceps to steady the skin.', need: { R: 'scalpel' } },
  { k: 'fat', t: 'Divide the subcutaneous fat', d: 'Diathermy (3) in cut mode (Q) along the whole length of the wound down to the glistening aponeurosis. Grasp any bleeder with the forceps and buzz it on coag (E).', need: { R: 'diathermy' } },
  { k: 'eo', t: 'Open the external oblique aponeurosis', d: 'Scalpel nick, then scissors (4) along the direction of its fibres (inferomedial), the full length of the wound.', need: { R: 'scissors' } },
  { k: 'mus', t: 'Split internal oblique and transversus', d: 'Do not cut muscle. Retractors in both hands (7 and Shift+4): press both into the wound and pull them apart across the fibres.', need: { R: 'retractor', L: 'retractor' } },
  { k: 'per', t: 'Open the peritoneum', d: 'Pick up the peritoneum with forceps in the left hand and keep holding (tent it so no bowel is caught), then open it with scissors in the right hand.', need: { R: 'scissors', L: 'plain' } },
  { k: 'deliver', t: 'Deliver the caecum and appendix', d: 'Babcock (Shift+3) on the appendix (never toothed forceps on bowel). Hold and draw it gently out of the wound onto the gauze.', need: { L: 'babcock' } },
  { k: 'm1', t: 'Mesoappendix: first bundle', d: 'Artery forceps (5) across the vessels at the marker → scissors (4) on the appendix side of the clamp → tie: alternate left and right presses for three throws.', need: { R: 'artery' }, tie: true },
  { k: 'm2', t: 'Mesoappendix: appendicular artery', d: 'Same again on the second bundle, which carries the appendicular artery: clamp → cut → tie.', need: { R: 'artery' }, tie: true },
  { k: 'base', t: 'Crush, ligate and divide the base', d: 'Artery forceps (5) crush the base, then tie in the groove (three throws), clamp 5 mm above, and cut between with the scalpel (2).', need: { R: 'artery' }, tie: true },
  { k: 'return', t: 'Return the caecum, check haemostasis', d: 'Babcock on the caecum, ease it back into the abdomen. Look at the stump and the mesoappendix ties: nothing may bleed.', need: { L: 'babcock' } },
  { k: 'c_per', t: 'Close the peritoneum', d: 'Needle holder (6): continuous absorbable suture over the 3 bites. For every bite, the left forceps hold the edge next to it. Then tie.', need: { R: 'needle' }, close: 'per', n: 3, tie: true },
  { k: 'c_mus', t: 'Approximate the muscles', d: 'Two loose interrupted bites only (tight stitches strangle muscle), then tie.', need: { R: 'needle' }, close: 'mus', n: 2, tie: true },
  { k: 'c_eo', t: 'Close the external oblique aponeurosis', d: 'Continuous suture over the 4 bites; this layer holds the wound. Then tie.', need: { R: 'needle' }, close: 'eo', n: 4, tie: true },
  { k: 'c_skin', t: 'Close the skin', d: 'Four interrupted sutures: each bite with the edge everted by the toothed forceps, then tie it before the next.', need: { R: 'needle', L: 'toothed' }, close: 'skin', n: 4, tie: true, each: true },
  { k: 'dress', t: 'Dressing and sign out', d: 'Clean the skin and apply the dressing. Then the sign-out: counts, specimen, plan.', need: {} },
];

// ---------------- state ----------------
const S = {
  step: -1, t: 0, started: false, over: false, beginner: true,
  mark: null, inc: null, strokes: 0, mode: 'cut', ebl: 0, hr: 78, sbp: 124,
  cuts: { skin: [], fat: [], eo: [], mus: [], per: [] },        // polylines of cuts per layer
  gape: { skin: 0, fat: 0, eo: 0, mus: 0, per: 0 },              // how far each layer gapes open
  closed: { skin: 0, fat: 0, eo: 0, mus: 0, per: 0 },            // 0..1 closure
  bleeders: [], flags: [], log: [],
  hands: { L: { p: V(-3, 0, 4), tool: 'toothed', down: false, downAt: 0, grab: null }, R: { p: V(3, 0, 4), tool: 'marker', down: false, downAt: 0 } },
  spread: null, tent: 0, appx: 0, appxOut: false, appxGone: false, returned: false,
  bundle: { m1: { clamp: 0, cut: 0, tie: 0 }, m2: { clamp: 0, cut: 0, tie: 0 }, base: { crush: 0, tie: 0, clamp: 0, cut: 0 } },
  throws: [], bites: 0, biteSide: 0, stitches: [], dressing: false, checklist: [], signOut: [], cover: 0,
};
const flag = (t, kind = 'bad') => { if (!S.flags.some(f => f.t === t)) { S.flags.push({ t, kind }); log(t, kind === 'bad' ? 'bad' : 'warn'); } };
const log = (text, kind = 'info') => { S.log.push({ t: S.t, text, kind }); const m = $('msgs'); const d = document.createElement('div'); d.className = kind; d.textContent = text; m.prepend(d); while (m.children.length > 6) m.lastChild.remove(); };
function toast(t, kind = 'info') { const el = document.createElement('div'); el.className = 'toast ' + kind; el.textContent = t; $('toasts').appendChild(el); setTimeout(() => el.remove(), 3200); }

// ---------------- renderer / scene ----------------
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW });
renderer.setPixelRatio(LOW ? 1 : Math.min(devicePixelRatio, 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.78;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x10171a);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.18;
scene.add(new THREE.HemisphereLight(0xf4f6ff, 0x30241e, 0.25));
function orLamp(x, y, z, I) {
  const L = new THREE.SpotLight(0xfff6ea, I, 0, 0.5, 0.6, 1.4); L.position.set(x, y, z); L.target.position.set(0, -1, 1);
  L.castShadow = true; L.shadow.mapSize.set(LOW ? 512 : 2048, LOW ? 512 : 2048); L.shadow.bias = -0.0004; L.shadow.radius = 4;
  scene.add(L, L.target); return L;
}
orLamp(-14, 40, -10, 560); orLamp(16, 36, 14, 260);
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
const cam = { target: V(0, -0.8, 0.4), dist: 16, yaw: 0.0, pitch: 1.05 };
function placeCam() {
  const cp = Math.cos(cam.pitch);
  camera.position.set(cam.target.x + Math.sin(cam.yaw) * cp * cam.dist, cam.target.y + Math.sin(cam.pitch) * cam.dist, cam.target.z + Math.cos(cam.yaw) * cp * cam.dist);
  camera.lookAt(cam.target);
}

// ---------- textures ----------
const SZ = 26, RES = LOW ? 384 : 640;                       // operative field 26 × 26 cm centred on McBurney
const toUV = (x, z) => [(x + SZ / 2) / SZ * RES, (z + SZ / 2) / SZ * RES];
function canvasTex(draw, res = RES) {
  const c = document.createElement('canvas'); c.width = c.height = res; const g = c.getContext('2d'); draw(g, res);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return { c, g, t };
}
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const SKIN = canvasTex((g, r) => {
  g.fillStyle = '#c99872'; g.fillRect(0, 0, r, r);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${120 + rnd() * 60},${70 + rnd() * 30},${40 + rnd() * 20},${0.05 + rnd() * 0.06})`; g.fillRect(rnd() * r, rnd() * r, 2, 2); }
  // povidone-iodine prep stain
  const pg = g.createRadialGradient(r / 2, r / 2, r * 0.05, r / 2, r / 2, r * 0.55); pg.addColorStop(0, 'rgba(150,72,20,.55)'); pg.addColorStop(1, 'rgba(150,72,20,.25)'); g.fillStyle = pg; g.fillRect(0, 0, r, r);
  // umbilicus and the ASIS prominence
  const [ux, uz] = toUV(UMB.x, UMB.z); const ug = g.createRadialGradient(ux, uz, 0, ux, uz, 22); ug.addColorStop(0, 'rgba(40,16,8,.95)'); ug.addColorStop(0.5, 'rgba(90,40,20,.5)'); ug.addColorStop(1, 'rgba(90,40,20,0)'); g.fillStyle = ug; g.beginPath(); g.arc(ux, uz, 22, 0, 7); g.fill();
  const [ax, az] = toUV(ASIS.x, ASIS.z); const ag = g.createRadialGradient(ax - 6, az - 6, 2, ax, az, 34); ag.addColorStop(0, 'rgba(255,235,210,.25)'); ag.addColorStop(1, 'rgba(255,235,210,0)'); g.fillStyle = ag; g.beginPath(); g.arc(ax, az, 34, 0, 7); g.fill();
});
const FAT = canvasTex((g, r) => { g.fillStyle = '#e6c25a'; g.fillRect(0, 0, r, r); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${240 + rnd() * 15},${200 + rnd() * 40},${90 + rnd() * 50},.55)`; g.beginPath(); g.arc(rnd() * r, rnd() * r, 3 + rnd() * 7, 0, 7); g.fill(); g.strokeStyle = 'rgba(190,140,50,.35)'; g.stroke(); } for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(150,40,40,.45)'; g.lineWidth = 1; g.beginPath(); let x = rnd() * r, y = rnd() * r; g.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (rnd() - 0.5) * 30; y += (rnd() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); } });
const EO = canvasTex((g, r) => { g.fillStyle = '#e8e6df'; g.fillRect(0, 0, r, r); g.lineWidth = 1.2; for (let i = -r; i < 2 * r; i += 5) { g.strokeStyle = `rgba(${170 + rnd() * 40},${175 + rnd() * 30},${180 + rnd() * 30},.6)`; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + r * EO_DIR.x / EO_DIR.z, r); g.stroke(); } });
const MUS = canvasTex((g, r) => { g.fillStyle = '#9b2f2a'; g.fillRect(0, 0, r, r); for (let i = -r; i < 2 * r; i += 3) { g.strokeStyle = `rgba(${120 + rnd() * 60},${30 + rnd() * 25},${30 + rnd() * 20},.7)`; g.lineWidth = 1 + rnd() * 1.5; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + r * IO_DIR.x / IO_DIR.z, r); g.stroke(); } });
const PER = canvasTex((g, r) => { g.fillStyle = '#d8b4ac'; g.fillRect(0, 0, r, r); for (let i = 0; i < 60; i++) { g.strokeStyle = 'rgba(170,60,60,.35)'; g.lineWidth = 0.8; g.beginPath(); let x = rnd() * r, y = rnd() * r; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 24; y += (rnd() - 0.5) * 24; g.lineTo(x, y); } g.stroke(); } });
const TEX = { skin: SKIN, fat: FAT, eo: EO, mus: MUS, per: PER };
// keep a clean copy of each layer's picture so the cut edges can be redrawn on top of it
const BASE = {}; for (const k of Object.keys(TEX)) { const c = document.createElement('canvas'); c.width = c.height = RES; c.getContext('2d').drawImage(TEX[k].c, 0, 0); BASE[k] = c; }
const EDGE = { skin: ['rgba(150,40,35,.95)', 0.32], fat: ['rgba(200,150,40,.8)', 0.18], eo: ['rgba(150,150,140,.7)', 0.1], mus: ['rgba(90,10,10,.8)', 0.14], per: ['rgba(120,60,60,.7)', 0.08] };
const MASK = {}; for (const k of LAYERS) MASK[k] = canvasTex((g, r) => { g.fillStyle = '#fff'; g.fillRect(0, 0, r, r); });
for (const k of LAYERS) MASK[k].t.colorSpace = THREE.NoColorSpace;

// ---------- the field ----------
const field = new THREE.Group(); scene.add(field);
const LMESH = {};
const MAT = {
  skin: { roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color(0xffd9c0), clearcoat: 0.05 },
  fat: { roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.25 },
  eo: { roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.15 },
  mus: { roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 },
  per: { roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.15, transparent: true, opacity: 0.92 },
};
const PORES = canvasTex((g, r) => { g.fillStyle = '#808080'; g.fillRect(0, 0, r, r); for (let i = 0; i < r * r / 30; i++) { const v = 90 + rnd() * 80 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(rnd() * r, rnd() * r, 1.4, 1.4); } for (let i = 0; i < 70; i++) { g.strokeStyle = 'rgba(60,60,60,.35)'; g.lineWidth = 1; g.beginPath(); const y = rnd() * r; g.moveTo(0, y); g.bezierCurveTo(r * 0.3, y + (rnd() - 0.5) * 20, r * 0.6, y + (rnd() - 0.5) * 20, r, y + (rnd() - 0.5) * 20); g.stroke(); } });
PORES.t.colorSpace = THREE.NoColorSpace;
const BUMP = { skin: [PORES.t, 0.6], fat: [FAT.t, 2.2], eo: [EO.t, 0.6], mus: [MUS.t, 1.6], per: [PER.t, 0.4] };
for (const k of LAYERS) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(SZ, SZ), new THREE.MeshPhysicalMaterial({ map: TEX[k].t, alphaMap: MASK[k].t, alphaTest: 0.5, bumpMap: BUMP[k][0], bumpScale: BUMP[k][1], ...MAT[k] }));
  m.rotation.x = -Math.PI / 2; m.position.y = Y[k]; m.receiveShadow = true; m.castShadow = k === 'skin'; field.add(m); LMESH[k] = m;
}
// wound walls: the cut face of every layer, so the wound has real depth
function wallTex(draw) { const T = canvasTex(draw, 256); T.t.wrapS = T.t.wrapT = THREE.RepeatWrapping; return T.t; }
const WALL_TEX = {
  skin: wallTex((g, r) => { const gr = g.createLinearGradient(0, 0, 0, r); gr.addColorStop(0, '#b77a5e'); gr.addColorStop(0.08, '#f2d4c8'); gr.addColorStop(0.7, '#e7b6a6'); gr.addColorStop(1, '#d9a35a'); g.fillStyle = gr; g.fillRect(0, 0, r, r); for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(170,40,40,${rnd() * 0.25})`; g.fillRect(rnd() * r, r * 0.1 + rnd() * r * 0.8, 1.5, 3); } }),
  fat: wallTex((g, r) => { g.fillStyle = '#e2b94c'; g.fillRect(0, 0, r, r); for (let i = 0; i < 260; i++) { const x = rnd() * r, y = rnd() * r, R = 6 + rnd() * 12; const gg = g.createRadialGradient(x - R * 0.3, y - R * 0.3, 1, x, y, R); gg.addColorStop(0, 'rgba(255,236,150,.95)'); gg.addColorStop(1, 'rgba(205,150,50,.9)'); g.fillStyle = gg; g.beginPath(); g.arc(x, y, R, 0, 7); g.fill(); } for (let i = 0; i < 25; i++) { g.strokeStyle = 'rgba(160,30,30,.55)'; g.lineWidth = 1.2; g.beginPath(); let x = rnd() * r, y = rnd() * r; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 30; y += (rnd() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); } }),
  eo: wallTex((g, r) => { g.fillStyle = '#eeece4'; g.fillRect(0, 0, r, r); for (let i = 0; i < r; i += 3) { g.fillStyle = `rgba(190,190,185,${0.3 + rnd() * 0.3})`; g.fillRect(i, 0, 1, r); } }),
  mus: wallTex((g, r) => { g.fillStyle = '#8e2622'; g.fillRect(0, 0, r, r); for (let i = 0; i < r; i += 2) { g.fillStyle = `rgba(${150 + rnd() * 60},${30 + rnd() * 30},${30 + rnd() * 20},.6)`; g.fillRect(0, i, r, 1); } for (let i = 0; i < 12; i++) { g.fillStyle = 'rgba(240,235,225,.5)'; g.fillRect(0, rnd() * r, r, 1.5); } }),
  per: wallTex((g, r) => { g.fillStyle = '#d6b0a6'; g.fillRect(0, 0, r, r); }),
};
const WALL = {};
for (const k of ['skin', 'fat', 'eo', 'mus', 'per']) {
  const m = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhysicalMaterial({ map: WALL_TEX[k], roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.18, side: THREE.DoubleSide }));
  m.receiveShadow = true; m.visible = false; WALL[k] = m;
}
function buildWall(k) {
  const m = WALL[k], c = S.cuts[k], w = halfOpen(k);
  if (c.length < 2 || w < 0.1) { m.visible = false; return; }
  let a = c[0], b = c[0]; for (const p of c) if (p.distanceTo(a) > b.distanceTo(a)) b = p;
  const d = b.clone().sub(a); if (d.length() < 0.05) d.set(1, 0, 0); d.normalize(); const n = V(-d.z, 0, d.x), N = 16, out = [];
  for (let i = 0; i <= N; i++) { const t = -Math.PI / 2 + Math.PI * i / N; out.push(b.clone().addScaledVector(d, Math.cos(t) * w).addScaledVector(n, Math.sin(t) * w)); }
  for (let i = 0; i <= N; i++) { const t = Math.PI / 2 + Math.PI * i / N; out.push(a.clone().addScaledVector(d, Math.cos(t) * w).addScaledVector(n, Math.sin(t) * w)); }
  out.push(out[0]);
  const pos = [], uv = [], idx = []; let L = 0; const y0 = Y[k] + 0.001, y1 = BOT[k], bulge = k === 'fat' || k === 'mus' ? 0.12 : 0.03;
  out.forEach((p, i) => {
    if (i) L += p.distanceTo(out[i - 1]);
    const cdir = p.clone().sub(a.clone().lerp(b, 0.5)).setY(0).normalize();
    for (let j = 0; j <= 4; j++) { const f = j / 4, bl = Math.sin(f * Math.PI) * bulge; const q = p.clone().addScaledVector(cdir, -bl); pos.push(q.x, y0 + (y1 - y0) * f, q.z); uv.push(L / 2, f); }
  });
  for (let i = 0; i < out.length - 1; i++) for (let j = 0; j < 4; j++) { const A = i * 5 + j, B = A + 5; idx.push(A, B, A + 1, A + 1, B, B + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  m.geometry.dispose(); m.geometry = g; m.visible = true;
}
for (const k of ['skin', 'fat', 'eo', 'mus', 'per']) field.add(WALL[k]);
// abdominal cavity: dark recess with the caecum and the appendix in it
const cav = new THREE.Mesh(new THREE.PlaneGeometry(SZ, SZ), new THREE.MeshStandardMaterial({ color: 0x3a1714, roughness: 0.7 }));
cav.rotation.x = -Math.PI / 2; cav.position.y = Y.cav - 0.6; field.add(cav);
function serosa(base, vessel, fibrin) {
  const T = canvasTex((g, r) => {
    g.fillStyle = base; g.fillRect(0, 0, r, r);
    for (let i = 0; i < 60; i++) { g.strokeStyle = vessel; g.lineWidth = 0.6 + rnd() * 1.8; g.beginPath(); let x = rnd() * r, y = rnd() * r; g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (rnd() - 0.5) * 22; y += 4 + rnd() * 14; g.lineTo(x, y); } g.stroke(); }
    if (fibrin) for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(235,220,170,${0.35 + rnd() * 0.4})`; g.beginPath(); g.ellipse(rnd() * r, rnd() * r, 4 + rnd() * 14, 2 + rnd() * 6, rnd() * 3, 0, 7); g.fill(); }
  }, 256);
  T.t.wrapS = T.t.wrapT = THREE.RepeatWrapping; return T.t;
}
const SEROSA = { caecum: serosa('#c98a7c', 'rgba(150,25,40,.6)', false), appx: serosa('#c24a40', 'rgba(110,10,20,.8)', true) };
SEROSA.appx.repeat.set(3, 1); SEROSA.caecum.repeat.set(2, 1);
function tubeMesh(pts, r, color, rough = 0.35, map = null) {
  const curve = new THREE.CatmullRomCurve3(pts); const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, r, 16, false), new THREE.MeshPhysicalMaterial({ color: map ? 0xffffff : color, map, bumpMap: map, bumpScale: 0.8, roughness: rough, clearcoat: 0.9, clearcoatRoughness: 0.15 }));
  m.castShadow = m.receiveShadow = true; return m;
}
const caecum = tubeMesh([V(-4, Y.cav, 4), V(-1.5, Y.cav + 0.2, 1.5), V(0.5, Y.cav + 0.1, -1.5), V(1.5, Y.cav, -4)], 1.5, 0xd7a79a, 0.35, SEROSA.caecum);
field.add(caecum);
for (let i = 0; i < 3; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(1.2, 20, 14), caecum.material); s.scale.set(1, 0.8, 0.9); s.position.set(-3 + i * 1.6, Y.cav + 0.4, 3 - i * 2.4); field.add(s); }
const taenia = tubeMesh([V(-3.4, Y.cav + 1.5, 3.6), V(-1.2, Y.cav + 1.6, 1.0), V(0.6, Y.cav + 1.55, -1.5)], 0.11, 0xd9b8a6);
field.add(taenia);
// appendix: inflamed, turgid, with a fatty mesoappendix carrying the appendicular artery
const appx = new THREE.Group(); field.add(appx);
const APPX_IN = [V(0.4, Y.cav + 0.9, 0.2), V(1.6, Y.cav + 1.1, 1.0), V(2.6, Y.cav + 1.05, 2.0), V(3.0, Y.cav + 0.9, 3.1)];
const appxTube = tubeMesh(APPX_IN.map(p => p.clone()), 0.45, 0xc4524a, 0.3, SEROSA.appx); appx.add(appxTube);
const tip = new THREE.Mesh(new THREE.SphereGeometry(0.47, 16, 12), appxTube.material); tip.position.copy(APPX_IN[3]); appx.add(tip);
const meso = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshPhysicalMaterial({ color: 0xe8c45e, roughness: 0.35, clearcoat: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }));
appx.add(meso);
function buildMeso(pts) {
  const base = pts.map(p => p.clone().add(V(0.9, -0.35, -0.8)));
  const pos = []; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], c = base[i], d = base[i + 1]; pos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z); }
  meso.geometry.dispose(); meso.geometry = new THREE.BufferGeometry(); meso.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); meso.geometry.computeVertexNormals();
}
buildMeso(APPX_IN);
// when delivered the appendix lies on a moist gauze beside the wound
const APPX_OUT = [V(-0.6, 0.45, 0.4), V(-2.2, 0.55, 1.6), V(-3.6, 0.55, 2.4), V(-5.0, 0.5, 2.8)];
const gauzeTex = canvasTex((g, r) => { g.fillStyle = '#eceae2'; g.fillRect(0, 0, r, r); g.strokeStyle = 'rgba(170,165,150,.5)'; for (let i = 0; i < r; i += 5) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, r); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(r, i); g.stroke(); } g.fillStyle = 'rgba(160,40,30,.25)'; g.beginPath(); g.arc(r * 0.6, r * 0.4, r * 0.12, 0, 7); g.fill(); }, 128);
const gauze = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.4, 8, 6), new THREE.MeshStandardMaterial({ map: gauzeTex.t, roughness: 0.95 }));
gauze.rotation.x = -Math.PI / 2; gauze.rotation.z = 0.35; gauze.position.set(-3.6, 0.06, 2.4); gauze.visible = false; gauze.receiveShadow = true; field.add(gauze);
const dish = new THREE.Mesh(new THREE.LatheGeometry([V(0, 0), V(2.5, 0.1), V(3.1, 0.9), V(3.2, 1.0)].map(p => new THREE.Vector2(p.x, p.y)), 32), new THREE.MeshStandardMaterial({ color: 0xc9ced2, metalness: 0.9, roughness: 0.25 }));
dish.scale.set(1, 1, 0.55); dish.position.set(-15, 0, 6); field.add(dish);

// drape over everything outside the window
const DW = { x0: -8, x1: 10, z0: -8, z1: 7.5 };
{
  const drape = canvasTex((g, r) => {
    g.fillStyle = '#1f5568'; g.fillRect(0, 0, r, r);
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.04})`; g.fillRect(rnd() * r, rnd() * r, 1, 1); }
  }, 256);
  const W = 90, sh = new THREE.Shape([V(-W, -W), V(W, -W), V(W, W), V(-W, W)].map(p => new THREE.Vector2(p.x, p.y)));
  sh.holes.push(new THREE.Path([V(DW.x0, -DW.z1), V(DW.x1, -DW.z1), V(DW.x1, -DW.z0), V(DW.x0, -DW.z0)].map(p => new THREE.Vector2(p.x, p.y))));
  const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 4), new THREE.MeshStandardMaterial({ map: drape.t, roughness: 0.9 }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.15; m.receiveShadow = true; field.add(m);
  // rolled drape edge around the window
  const edge = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(DW.x0, 0.2, DW.z0), V(DW.x1, 0.2, DW.z0), V(DW.x1, 0.2, DW.z1), V(DW.x0, 0.2, DW.z1)], true, 'catmullrom', 0.02), 80, 0.22, 8, true), m.material);
  edge.castShadow = true; field.add(edge);
}
// skin around the field (so nothing floats)
{
  const m = new THREE.Mesh(new THREE.BoxGeometry(SZ, 3.6, SZ), new THREE.MeshStandardMaterial({ color: 0x3a1714, roughness: 0.8 }));
  m.position.y = Y.cav - 2.4; field.add(m);
}

// ---------- marks, bleeders, sutures, clamps ----------
const fx = new THREE.Group(); field.add(fx);
const markDot = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), new THREE.MeshBasicMaterial({ color: 0x5a2a8a }));
markDot.rotation.x = -Math.PI / 2; markDot.position.y = 0.02; markDot.visible = false; fx.add(markDot);
const hlRing = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 32), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.8, depthTest: false }));
hlRing.rotation.x = -Math.PI / 2; hlRing.renderOrder = 10; hlRing.visible = false; fx.add(hlRing);
const hlLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xffd34d, dashSize: 0.35, gapSize: 0.25, depthTest: false, transparent: true }));
hlLine.renderOrder = 10; hlLine.visible = false; fx.add(hlLine);
// beginner guide: a thick dashed yellow strip along where to cut (WebGL lines are only 1 px wide)
const dashMat = new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.9, depthTest: false });
const dashGeo = new THREE.PlaneGeometry(1, 1); dashGeo.rotateX(-Math.PI / 2);
const dashes = new THREE.Group(); dashes.renderOrder = 10; fx.add(dashes);
function showLine(a, b, y) {
  dashes.clear(); const L = a.distanceTo(b), n = Math.max(4, Math.round(L / 0.55)), ang = Math.atan2(b.x - a.x, b.z - a.z);
  for (let i = 0; i < n; i++) { const m = new THREE.Mesh(dashGeo, dashMat); m.renderOrder = 10; const p = a.clone().lerp(b, (i + 0.5) / n); m.position.set(p.x, y + 0.06, p.z); m.rotation.y = ang; m.scale.set(0.12, 1, L / n * 0.6); dashes.add(m); }
  for (const e of [a, b]) { const m = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), dashMat); m.rotation.x = -Math.PI / 2; m.position.set(e.x, y + 0.06, e.z); m.renderOrder = 10; dashes.add(m); }
  dashes.visible = true;
}
const bloodMat = new THREE.MeshPhysicalMaterial({ color: 0x6a0a0a, roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.92 });
function addBleeder(p, layer, rate) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(1, 24), bloodMat); m.rotation.x = -Math.PI / 2; m.position.copy(p).setY(Y[layer] + 0.03); m.scale.setScalar(0.05); fx.add(m);
  S.bleeders.push({ p: p.clone().setY(Y[layer]), layer, rate, on: true, m, r: 0.05 });
}
const steel = new THREE.MeshStandardMaterial({ color: 0xd7dbde, metalness: 0.75, roughness: 0.3, envMapIntensity: 2.5 });
const gold = new THREE.MeshStandardMaterial({ color: 0xd9b25a, metalness: 0.9, roughness: 0.3 });
const tieMat = new THREE.MeshStandardMaterial({ color: 0xd9d2b8, roughness: 0.6 });
const nylon = new THREE.MeshStandardMaterial({ color: 0x1d2838, roughness: 0.4 });
const vicryl = new THREE.MeshStandardMaterial({ color: 0x6b4fa0, roughness: 0.45 });
function knot(p, mat) { const k = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.06, 8, 16), mat); k.position.copy(p); k.rotation.x = Math.PI / 2; fx.add(k); return k; }
function clampMesh() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 5), steel); shaft.position.set(s * 0.12, 0, 2.6); shaft.rotation.y = s * 0.04; g.add(shaft);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.07, 8, 20), steel); ring.position.set(s * 0.55, 0, 5.4); ring.rotation.x = Math.PI / 2; g.add(ring);
  }
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 1.3), steel); jaw.position.z = 0.55; g.add(jaw);
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.22, 0.4), steel); box.position.z = 1.3; g.add(box);
  g.traverse(o => o.castShadow = true); return g;
}

// ---------- instruments in the two hands ----------
function makeTool(kind) {
  const g = new THREE.Group(); const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; g.add(m); return m; };
  const jaws = [];
  if (kind === 'scalpel') {
    add(new THREE.BoxGeometry(0.55, 0.12, 6), steel, 0, 0, 3.6);
    const bs = new THREE.Shape(); bs.moveTo(0, 0); bs.quadraticCurveTo(0.6, 0.2, 0.55, 1.4); bs.lineTo(0.12, 1.5); bs.lineTo(-0.05, 0.4); bs.lineTo(0, 0);
    const blade = add(new THREE.ExtrudeGeometry(bs, { depth: 0.03, bevelEnabled: false }), steel, -0.25, 0.02, 0, Math.PI / 2, 0, 0); blade.rotation.set(-Math.PI / 2, 0, Math.PI); blade.position.set(0.25, 0, 1.4);
  } else if (kind === 'diathermy') {
    add(new THREE.CylinderGeometry(0.32, 0.36, 6, 16), new THREE.MeshStandardMaterial({ color: 0xe6e8ea, roughness: 0.5 }), 0, 0, 3.8, Math.PI / 2);
    add(new THREE.BoxGeometry(0.2, 0.1, 0.4), new THREE.MeshStandardMaterial({ color: 0xf2c94c }), 0, 0.33, 2.4); add(new THREE.BoxGeometry(0.2, 0.1, 0.4), new THREE.MeshStandardMaterial({ color: 0x4c8cf2 }), 0, 0.33, 3.0);
    add(new THREE.BoxGeometry(0.12, 0.04, 0.9), steel, 0, 0, 0.45);
  } else if (kind === 'marker') {
    add(new THREE.CylinderGeometry(0.3, 0.3, 5.5, 14), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }), 0, 0, 3.2, Math.PI / 2);
    add(new THREE.ConeGeometry(0.3, 0.5, 14), new THREE.MeshStandardMaterial({ color: 0x5a2a8a }), 0, 0, 0.25, -Math.PI / 2);
  } else if (kind === 'retractor') {
    add(new THREE.BoxGeometry(1.4, 0.08, 1.6), steel, 0, -0.6, 0.0, 0, 0, 0);
    add(new THREE.BoxGeometry(1.4, 0.08, 1.2), steel, 0, 0, 0.7, -1.1);
    add(new THREE.BoxGeometry(0.5, 0.2, 6), steel, 0, 0.35, 4.0);
  } else {
    // two-limbed instruments: forceps, Babcock, artery forceps, scissors, needle holder
    const ringed = ['artery', 'scissors', 'needle'].includes(kind), L = ringed ? 5.2 : 5.8;
    for (const s of [-1, 1]) {
      const limb = new THREE.Group(); g.add(limb);
      const geo = new THREE.BoxGeometry(1, 0.1, L, 1, 1, 12), pa = geo.attributes.position;
      for (let i = 0; i < pa.count; i++) { const z = pa.getZ(i) / L + 0.5; pa.setX(i, pa.getX(i) * (0.05 + 0.2 * Math.min(1, z * 1.6))); pa.setY(i, pa.getY(i) * (0.6 + 0.6 * z)); }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, steel); m.position.set(0, 0, L / 2); m.castShadow = true; limb.add(m);
      if (!ringed) for (let q = 0; q < 9; q++) { const gr = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.05), steel); gr.position.set(0, 0.07, L * 0.55 + q * 0.14); limb.add(gr); }
      if (ringed) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.07, 8, 20), kind === 'needle' ? gold : steel); r.position.set(s * 0.45, 0, L + 0.35); r.rotation.x = Math.PI / 2; limb.add(r); }
      if (kind === 'babcock') { const r = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.05, 8, 20, Math.PI), steel); r.rotation.set(0, Math.PI / 2, 0); r.position.set(0, 0, 0.1); limb.add(r); }
      if (kind === 'needle' && s > 0) { const n = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 6, 20, Math.PI), steel); n.position.set(0.45, 0, 0.15); n.rotation.x = Math.PI / 2; limb.add(n); }
      limb.userData.s = s; jaws.push(limb);
    }
    if (ringed) add(new THREE.BoxGeometry(0.4, 0.2, 0.4), steel, 0, 0, 1.4);
  }
  g.userData = { kind, jaws };
  return g;
}
const handMesh = { L: null, R: null };
function setTool(h, kind) {
  if (!INST[kind] || !INST[kind].h.includes(h)) return;
  S.hands[h].tool = kind;
  if (handMesh[h]) scene.remove(handMesh[h]);
  handMesh[h] = makeTool(kind); scene.add(handMesh[h]);
  sfx.swap(); renderTray(); renderHands();
}

// ---------------- geometry helpers ----------------
const segDist = (p, a, b) => { const ab = b.clone().sub(a), t = clamp(p.clone().sub(a).dot(ab) / Math.max(1e-6, ab.lengthSq()), 0, 1); return p.distanceTo(a.clone().addScaledVector(ab, t)); };
const flat = p => V(p.x, 0, p.z);
function halfOpen(k) {
  // visible half-width of each layer's opening
  const base = { skin: 1.45, fat: 1.25, eo: 1.1, mus: 1.0, per: 0.95 }[k];
  return (0.08 + base * S.gape[k]) * (1 - S.closed[k]);
}
function inOpening(k, p) {
  const w = halfOpen(k); if (w < 0.09) return false;
  const c = S.cuts[k]; for (let i = 1; i < c.length; i++) if (segDist(flat(p), c[i - 1], c[i]) < w) return true;
  return false;
}
// height of the exposed surface under a point (what the instrument tip rests on)
function surfaceY(p) {
  if (S.appxOut && !S.returned && appxNear(p) < 1.4) return 0.55;
  for (const k of LAYERS) if (!inOpening(k, p)) return Y[k];
  return Y.cav + 1.4;
}
function appxPts() { const out = []; appxTube.geometry.parameters.path.getPoints(12).forEach(q => out.push(q.clone().applyMatrix4(appx.matrixWorld))); return out; }
function appxNear(p) { let d = 1e9; const P = appxPts(); for (let i = 1; i < P.length; i++) d = Math.min(d, segDist(flat(p), flat(P[i - 1]), flat(P[i]))); return d; }

// ---------- mask drawing ----------
let maskDirty = true;
function redrawMasks() {
  for (const k of LAYERS) {
    const { g, t } = MASK[k]; g.fillStyle = '#fff'; g.fillRect(0, 0, RES, RES);
    const c = S.cuts[k], w = halfOpen(k); if (c.length < 2) { t.needsUpdate = true; continue; }
    // the cut edge: dermis / tissue rim just outside the opening
    { const T = TEX[k]; T.g.drawImage(BASE[k], 0, 0); T.g.strokeStyle = EDGE[k][0]; T.g.lineCap = 'round'; T.g.lineJoin = 'round'; T.g.lineWidth = 2 * (w + EDGE[k][1]) / SZ * RES;
      T.g.beginPath(); c.forEach((p, i) => { const [u, v] = toUV(p.x, p.z); i ? T.g.lineTo(u, v) : T.g.moveTo(u, v); }); T.g.stroke(); T.t.needsUpdate = true; }
    g.strokeStyle = '#000'; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = Math.max(1.5, 2 * w / SZ * RES);
    g.beginPath(); c.forEach((p, i) => { const [u, v] = toUV(p.x, p.z); i ? g.lineTo(u, v) : g.moveTo(u, v); }); g.stroke();
    t.needsUpdate = true;
  }
  for (const k of LAYERS) buildWall(k);
  maskDirty = false;
}
function paintTex(k, fn) { fn(BASE[k].getContext('2d')); fn(TEX[k].g); TEX[k].t.needsUpdate = true; }

// ---------------- the steps ----------------
const step = () => STEPS[S.step] || {};
function next() {
  const prev = step(); if (prev.t) log(`Done: ${prev.t}`, 'good');
  S.step++; S.throws = []; S.bites = 0; S.biteSide = 0; S.tent = 0; S.spread = null; S.cover = 0;
  beep(1046, 0.1); renderSteps(); setupStep();
  if (S.step >= STEPS.length) finish(true);
}
function setupStep() {
  const st = step(); if (!st.k) return;
  if (S.beginner) for (const h of ['R', 'L']) if (st.need && st.need[h] && S.hands[h].tool !== st.need[h]) toast(`${h === 'R' ? 'Right' : 'Left'} hand: ask for the ${INST[st.need[h]].n}`, 'info');
  if (st.k === 'deliver') { gauze.visible = true; }
}
function wanted(h) { const st = step(); return st.need && st.need[h]; }
function needTool(h) { const w = wanted(h); if (w && S.hands[h].tool !== w) { toast(`Use the ${INST[w].n} (${h === 'R' ? 'right' : 'left'} hand)`, 'warn'); return false; } return true; }

// target lines for each layer
function incLine() { return S.inc ? [S.inc.a, S.inc.b] : [MCB.clone().addScaledVector(EO_DIR, -2.8), MCB.clone().addScaledVector(EO_DIR, 2.8)]; }
function layerLine(k) {
  const [a, b] = incLine(), c = a.clone().lerp(b, 0.5), L = a.distanceTo(b);
  if (k === 'eo') return [c.clone().addScaledVector(EO_DIR, -L * 0.45), c.clone().addScaledVector(EO_DIR, L * 0.45)];
  if (k === 'mus') return [c.clone().addScaledVector(IO_DIR, -L * 0.35), c.clone().addScaledVector(IO_DIR, L * 0.35)];
  if (k === 'per') return [c.clone().addScaledVector(IO_DIR, -L * 0.3), c.clone().addScaledVector(IO_DIR, L * 0.3)];
  return [a, b];
}
function coverage(k, tol = 0.55) {
  const [a, b] = layerLine(k), c = S.cuts[k]; if (c.length < 2) return 0;
  let n = 0; const N = 16;
  for (let i = 0; i <= N; i++) { const p = a.clone().lerp(b, i / N); for (let j = 1; j < c.length; j++) if (segDist(p, c[j - 1], c[j]) < tol) { n++; break; } }
  return n / (N + 1);
}
const woundCentre = () => { const [a, b] = incLine(); return a.clone().lerp(b, 0.5); };

// ---- cutting strokes (right hand dragging while closed) ----
let stroke = null;
function cutLayerFor(tool) {
  const st = step().k;
  if (st === 'skin' && tool === 'scalpel') return 'skin';
  if (st === 'fat' && (tool === 'diathermy' || tool === 'scalpel')) return 'fat';
  if (st === 'eo' && (tool === 'scissors' || tool === 'scalpel')) return 'eo';
  if (st === 'per' && tool === 'scissors') return 'per';
  return null;
}
function strokeMove(p) {
  const tool = S.hands.R.tool, st = step().k;
  // diathermy on muscle: cutting muscle instead of splitting it
  if (tool === 'diathermy' && S.mode === 'cut' && st === 'mus' && inOpening('eo', p)) { flag('Cut through the muscle with diathermy instead of splitting it along its fibres: more bleeding, weaker wall, nerve injury'); S.ebl += 0.4; return; }
  if (tool === 'diathermy' && st === 'skin') { flag('Diathermy used on the skin: burns the dermis and leaves a wider scar. Use the scalpel'); return; }
  const k = cutLayerFor(tool); if (!k) return;
  if (k === 'fat' && S.mode !== 'cut') return;
  const above = LAYERS[LAYERS.indexOf(k) - 1];
  if (above && !inOpening(above, p)) return;                        // must be working inside the wound
  if (k === 'per') {
    if (!(S.hands.L.down && S.tent > 0.8)) { if (!S._perWarn) { S._perWarn = 1; flag('Peritoneum opened without tenting it up first: risk of cutting the bowel underneath'); if (Math.random() < 0.5) { addBleeder(p.clone(), 'per', 0.6); flag('Bowel serosa nicked under the peritoneum'); } } }
  }
  if (k === 'skin' && S.mark && segDist(S.mark, p, p) > 4) return;
  if (!stroke || stroke.k !== k) { stroke = { k, pts: [] }; S.cuts[k].push(flat(p)); if (k === 'skin') S.strokes++; }
  const c = S.cuts[k], last = c[c.length - 1];
  if (last.distanceTo(flat(p)) > 0.12) { c.push(flat(p)); stroke.pts.push(flat(p)); maskDirty = true; S.gape[k] = Math.min(1, S.gape[k] + 0.02); }
  if (k === 'fat' && Math.random() < 0.012 && S.bleeders.filter(b => b.layer === 'fat').length < 3) addBleeder(p.clone(), 'fat', 0.25);
  if (k === 'skin' && S.cuts.skin.length > 2 && Math.random() < 0.01 && S.bleeders.filter(b => b.layer === 'skin').length < 1) addBleeder(p.clone(), 'skin', 0.12);
}
function strokeEnd() {
  if (!stroke) return; const k = stroke.k, pts = stroke.pts; stroke = null;
  if (k === 'skin') {
    const c = S.cuts.skin; if (c.length < 2) return;
    // the skin incision is the line from the first to the farthest point of the cuts
    let a = c[0], b = c[0]; for (const p of c) if (p.distanceTo(a) > b.distanceTo(a)) b = p;
    const len = a.distanceTo(b);
    if (len < 3) { log(`Incision ${len.toFixed(1)} cm so far — 5 to 6 cm is needed.`, 'warn'); return; }
    S.inc = { a: a.clone(), b: b.clone() };
    const dir = b.clone().sub(a).normalize(), eo = Math.abs(dir.dot(EO_DIR)), tr = Math.abs(dir.x);
    S.incType = eo > 0.93 ? 'gridiron' : tr > 0.93 ? 'Lanz' : 'other';
    if (S.incType === 'other') flag('Incision is neither along the skin crease (Lanz) nor along the external oblique fibres (gridiron)', 'warn');
    if (segDist(S.mark, a, b) > 1.2) flag('Incision does not pass through McBurney\'s point: poor access to the appendix');
    if (len > 8) flag(`Incision ${len.toFixed(1)} cm: longer than needed`, 'warn');
    if (S.strokes > 3) flag(`${S.strokes} separate strokes on the skin: hesitation cuts leave a ragged scar`, 'warn');
    if (len >= 4.5) { S.gape.skin = 1; maskDirty = true; sfx.ok(); next(); }
  }
  if (k === 'eo' && pts.length > 2) {
    const d = pts[pts.length - 1].clone().sub(pts[0]); if (d.length() > 1.2 && Math.abs(d.normalize().dot(EO_DIR)) < 0.8) flag('External oblique cut across its fibres instead of along them: weak closure, hernia risk');
  }
}

// ---- tying: alternate the hands for three throws ----
function tieThrow(h) {
  const last = S.throws[S.throws.length - 1];
  if (last === h) flag('Throws not alternated between the hands: a granny knot can slip', 'warn');
  S.throws.push(h); sfx.thread();
  if (S.throws.length >= 3) { sfx.knot(); const t = S.throws; S.throws = []; return true; }
  toast(`Throw ${S.throws.length} of 3`, 'info'); return false;
}

// ---- presses (instrument closes) ----
function press(h) {
  const H = S.hands[h], p = H.p, st = step(), tool = H.tool;
  H.down = true; H.downAt = S.t;
  if (!S.started || S.over) return;
  if (st.k === 'mark' && h === 'R') {
    if (!needTool('R')) return;
    S.mark = flat(p); markDot.position.set(p.x, 0.02, p.z); markDot.visible = true;
    const d = p.distanceTo(MCB);
    if (d > 2.5) { toast('Too far from the line between the spine and the umbilicus. Feel for the landmarks again.', 'warn'); S.mark = null; markDot.visible = false; return; }
    if (d > 1.1) flag(`Mark is ${d.toFixed(1)} cm from McBurney's point`, 'warn');
    sfx.ok(); next(); return;
  }
  // bleeders: grasp with the left forceps, then coag with the diathermy, or coag directly
  if (tool === 'diathermy' && S.mode === 'coag') {
    for (const b of S.bleeders) if (b.on && flat(b.p).distanceTo(flat(p)) < 0.9) {
      const held = S.hands.L.down && ['plain', 'toothed', 'artery'].includes(S.hands.L.tool) && flat(S.hands.L.p).distanceTo(flat(b.p)) < 0.9;
      b.on = false; b.m.material = b.m.material.clone(); b.m.material.color.set(0x3b1a12); log(held ? 'Bleeder grasped and coagulated.' : 'Bleeder coagulated.', 'good');
    }
    if (st.k === 'mus' && inOpening('eo', p)) flag('Diathermy on the muscle fibres: split the muscle with retractors instead', 'warn');
    return;
  }
  if (h === 'R' && cutLayerFor(tool)) return;                        // strokes happen while moving
  if (st.k === 'mus') return;
  if (st.k === 'per' && h === 'L') { if (['toothed', 'babcock'].includes(tool)) flag('Toothed forceps on the peritoneum can catch the bowel: use non-toothed forceps', 'warn'); return; }
  if (st.k === 'deliver' && h === 'L') {
    if (S.gape.per < 1 || flat(p).distanceTo(woundCentre()) > 2.6) return;
    if (tool === 'toothed') { flag('Toothed forceps on the bowel: serosal tear'); addBleeder(p.clone(), 'per', 0.3); return; }
    if (tool !== 'babcock') { toast('Use the Babcock: it holds bowel without crushing it', 'warn'); return; }
    if (appxNear(p) < 1.6 || flat(p).distanceTo(woundCentre()) < 2.2) { H.grab = { what: 'appx', from: flat(p) }; sfx.grab(); }
    return;
  }
  if (['m1', 'm2', 'base'].includes(st.k)) return bundleAct(h, tool, p);
  if (st.k === 'return' && h === 'L') { if (tool === 'babcock' && appxNear(p) < 2.2) { H.grab = { what: 'stump', from: flat(p) }; sfx.grab(); } return; }
  if (st.close) return closeAct(h, tool, p);
  if (st.k === 'dress') return;
}
function release(h) {
  const H = S.hands[h]; H.down = false; if (h === 'R') strokeEnd();
  if (H.grab) { H.grab = null; sfx.release(); }
}

// meso bundles and base: clamp → cut → tie (base: crush → tie → clamp → cut)
const BUNDLE_AT = { m1: 0.75, m2: 0.45, base: 0.08 };
function bundlePoint(k) { const P = appxPts(), i = BUNDLE_AT[k] * (P.length - 1), a = P[Math.floor(i)], b = P[Math.min(P.length - 1, Math.ceil(i))]; const q = a.clone().lerp(b, i % 1); return k === 'base' ? q : q.add(V(0.7, -0.25, -0.6)); }
function bundleAct(h, tool, p) {
  const k = step().k, B = S.bundle[k], at = bundlePoint(k);
  const near = flat(p).distanceTo(flat(at)) < 1.0;
  if (S.throws.length || (B.clamp && B.cut && !B.tie) || (k === 'base' && B.crush === 2 && !B.tie)) {
    // tying: any press alternates hands
    if (tieThrow(h)) {
      if (k === 'base' && !B.tie) { B.tie = 1; knot(at.clone().setY(0.6), tieMat); log('Base ligated in the crush groove.', 'good'); return; }
      B.tie = 1; if (B.clampM) { fx.remove(B.clampM); B.clampM = null; } knot(at.clone().setY(0.55), tieMat); log(`${k === 'm1' ? 'First bundle' : 'Appendicular artery'} tied.`, 'good'); sfx.ok(); next();
    }
    return;
  }
  if (h !== 'R') return;
  if (!near) { if (S.beginner) toast('Work at the yellow marker', 'info'); return; }
  if (k === 'base') {
    if (!B.crush) { if (tool !== 'artery') return void toast('Crush the base with artery forceps', 'warn'); B.crush = 1; sfx.clip(); const m = clampMesh(); m.position.copy(at).setY(0.6); m.lookAt(at.clone().add(V(4, 4, 4))); fx.add(m); B.crushM = m; setTimeout(() => { fx.remove(m); B.crush = 2; log('Base crushed — now tie in the groove (alternate hands, three throws).', 'info'); }, 900); return; }
    if (!B.tie) return;
    if (!B.clamp) { if (tool !== 'artery') return void toast('Artery forceps 5 mm above the tie', 'warn'); B.clamp = 1; sfx.clip(); const m = clampMesh(); m.position.copy(bundlePoint('base')).add(V(-0.35, 0.6, 0.25)); m.lookAt(m.position.clone().add(V(4, 4, 4))); fx.add(m); B.clampM = m; return; }
    if (!B.cut) {
      if (tool === 'scissors') flag('Base divided with scissors: the scalpel gives a clean cut and the stump mucosa can be inspected', 'warn');
      else if (tool !== 'scalpel') return void toast('Divide between the tie and the clamp with the scalpel', 'warn');
      B.cut = 1; sfx.snip(); S.appxGone = true; if (B.clampM) fx.remove(B.clampM); log('Appendix removed and passed off in the dish.', 'good'); next();
    }
    return;
  }
  if (!B.clamp) {
    if (tool === 'scissors' || tool === 'scalpel') { flag('Mesoappendix cut before it was clamped: arterial bleeding'); addBleeder(at.clone().setY(0), 'skin', 1.2); B.cut = 1; B.clamp = 1; return; }
    if (tool !== 'artery') return void toast('Clamp first with the artery forceps', 'warn');
    B.clamp = 1; sfx.clip(); const m = clampMesh(); m.position.copy(at).setY(0.55); m.lookAt(at.clone().add(V(4, 4, 4))); fx.add(m); B.clampM = m; return;
  }
  if (!B.cut) {
    if (tool !== 'scissors') return void toast('Now cut on the appendix side of the clamp with the scissors', 'warn');
    B.cut = 1; sfx.snip(); log('Divided — now tie under the clamp: alternate left and right, three throws.', 'info'); return;
  }
}

// closure: bites with countertraction, then tie
function bitePoints(k, n) {
  const [a, b] = layerLine(k), out = []; for (let i = 0; i < n; i++) out.push(a.clone().lerp(b, (i + 0.5) / n));
  return out;
}
function closeAct(h, tool, p) {
  const st = step(), k = st.close, P = bitePoints(k, st.n);
  if (S.bites >= st.n || (st.each && S.biteSide === 2)) {
    if (tieThrow(h)) {
      if (st.each) { knot(P[S.bites - 1].clone().setY(Y[k] + 0.1), nylon); S.biteSide = 0; if (S.bites >= st.n) finishClose(k); }
      else finishClose(k);
    }
    return;
  }
  if (h !== 'R') return;
  if (tool !== 'needle') return void toast('Needle holder (6)', 'warn');
  const q = P[S.bites]; if (flat(p).distanceTo(q) > 1.1) { if (S.beginner) toast('Take the bite at the yellow marker', 'info'); return; }
  const L = S.hands.L, held = L.down && ['toothed', 'plain'].includes(L.tool) && flat(L.p).distanceTo(q) < 1.6;
  if (!held) flag(k === 'skin' ? 'Skin bite without everting the edge with forceps: inverted, poorly healing scar' : 'Bite taken without holding the edge: uneven bites tear out', 'warn');
  if (k === 'mus' && L.tool === 'toothed') {}
  S.bites++; sfx.needle(); setTimeout(() => sfx.thread(), 150);
  const n = S.bites / st.n; S.closed[k] = st.each ? n * 0.9 : n * 0.85; maskDirty = true;
  // draw the stitch across the wound
  const dir = layerLine(k)[1].clone().sub(layerLine(k)[0]).normalize(), perp = V(-dir.z, 0, dir.x), w = 1.2 * ({ skin: 1.25, fat: 1, eo: 0.9, mus: 0.8, per: 0.7 }[k]);
  const s = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([q.clone().addScaledVector(perp, -w * 0.6).setY(Y[k] + 0.02), q.clone().setY(Y[k] + 0.14), q.clone().addScaledVector(perp, w * 0.6).setY(Y[k] + 0.02)]), 12, 0.04, 6), k === 'skin' ? nylon : vicryl);
  fx.add(s); S.stitches.push(s);
  if (st.each) { S.biteSide = 2; toast('Tie it: alternate left and right, three throws', 'info'); }
  else if (S.bites >= st.n) toast('Now tie the end: alternate left and right, three throws', 'info');
}
function finishClose(k) {
  S.closed[k] = 1; maskDirty = true; sfx.ok();
  const kk = { per: 'per', mus: 'mus', eo: 'eo', skin: 'skin' }[k];
  paintTex(kk, g => { const [a, b] = layerLine(kk); const [u0, v0] = toUV(a.x, a.z), [u1, v1] = toUV(b.x, b.z); g.strokeStyle = kk === 'skin' ? 'rgba(120,40,30,.8)' : 'rgba(110,70,140,.7)'; g.lineWidth = 3; g.beginPath(); g.moveTo(u0, v0); g.lineTo(u1, v1); g.stroke(); });
  if (k === 'eo') { S.closed.fat = 1; }
  next();
}

// ---------------- per-frame logic ----------------
function update(dt) {
  if (!S.started || S.over) return;
  S.t += dt;
  const st = step();
  // bleeding
  let bl = 0;
  for (const b of S.bleeders) { if (!b.on) { if (b.r > 0.1) { b.r = Math.max(0.1, b.r - dt * 0.8); b.m.scale.setScalar(b.r); } continue; } b.r = Math.min(0.7, b.r + dt * 0.25 * b.rate); b.m.scale.setScalar(b.r); bl += b.rate; }
  S.ebl += bl * dt * 4;
  S.hr += ((78 + S.ebl / 20 + (S.bleeders.some(b => b.on) ? 4 : 0)) - S.hr) * dt * 0.5;
  S.sbp += ((124 - Math.max(0, S.ebl - 300) / 8) - S.sbp) * dt * 0.4;
  // muscle split: two retractors pulled apart across the fibres
  if (st.k === 'mus') {
    const L = S.hands.L, R = S.hands.R;
    if (L.down && R.down && L.tool === 'retractor' && R.tool === 'retractor' && inOpening('eo', L.p) && inOpening('eo', R.p)) {
      const d = Math.abs(R.p.clone().sub(L.p).dot(V(-IO_DIR.z, 0, IO_DIR.x)));
      if (!S.spread) { S.spread = d; if (!S.cuts.mus.length) { const [a, b] = layerLine('mus'); S.cuts.mus.push(a, b); } }
      S.gape.mus = clamp((d - S.spread) / 2.5, S.gape.mus, 1); maskDirty = true;
      if (S.gape.mus >= 1) { log('Muscle split along its fibres; the retractors now hold it open.', 'good'); sfx.ok(); S.gape.eo = 1; next(); }
    } else S.spread = null;
  }
  // tenting the peritoneum: the left forceps hold it up for a moment before the cut
  if (st.k === 'per') {
    const L = S.hands.L;
    if (L.down && ['plain', 'toothed', 'artery'].includes(L.tool) && inOpening('mus', L.p)) S.tent += dt; else if (!L.down) S.tent = 0;
    if (coverage('per', 0.6) > 0.8) { S.gape.per = 1; maskDirty = true; log('Peritoneum open: the caecum lies underneath.', 'good'); next(); }
  }
  if (st.k === 'fat' && coverage('fat') > 0.85) {
    S.gape.fat = 1; maskDirty = true;
    if (S.bleeders.some(b => b.on)) { if (!S._fatWarn) { S._fatWarn = 1; toast('Stop the bleeding before going deeper: forceps on the bleeder + diathermy coag (E)', 'warn'); } }
    else next();
  }
  if (st.k === 'eo' && coverage('eo') > 0.85) { S.gape.eo = 0.8; maskDirty = true; next(); }
  // delivering the appendix: draw it out of the wound
  if (st.k === 'deliver') {
    const L = S.hands.L;
    if (L.grab && L.grab.what === 'appx') { S.appx = clamp(flat(L.p).distanceTo(L.grab.from) / 4, S.appx, 1); if (S.appx >= 1) { S.appxOut = true; L.grab = null; log('Caecum and appendix delivered onto the gauze. The appendix is red, swollen and turgid.', 'good'); next(); } }
  }
  if (st.k === 'return') {
    const L = S.hands.L;
    if (L.grab && L.grab.what === 'stump') { S.appx = clamp(1 - flat(L.p).distanceTo(L.grab.from) / 3, 0, S.appx); if (S.appx <= 0.02) { S.returned = true; L.grab = null; if (S.bleeders.some(b => b.on)) flag('Caecum returned while still bleeding'); log('Caecum returned. Stump and ties dry.', 'good'); next(); } }
  }
  // tool tips rest on the tissue surface
  for (const h of ['L', 'R']) { const H = S.hands[h]; H.p.y = surfaceY(H.p) + (H.down ? 0.02 : 0.35); }
  if (S.hands.R.down && S.hands.R.tool !== 'marker') strokeMove(S.hands.R.p);
  // appendix pose: in the abdomen → on the gauze
  const k = S.appx, pts = APPX_IN.map((p, i) => p.clone().lerp(APPX_OUT[i], k));
  if (k !== S._lastK) { S._lastK = k; appxTube.geometry.dispose(); appxTube.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.45, 16, false); } tip.position.copy(pts[3]); buildMeso(pts);
  appx.visible = !S.appxGone || true;
  if (S.appxGone) { appxTube.visible = tip.visible = false; meso.visible = false; }
  caecum.position.y = taenia.position.y = k * 1.25;
  if (maskDirty) redrawMasks();
  highlight();
}
function highlight() {
  hlRing.visible = false; hlLine.visible = false; dashes.visible = false;
  if (!S.beginner || !S.started) return;
  const st = step().k;
  if (st === 'mark') { hlRing.position.set(MCB.x, 0.05, MCB.z); hlRing.visible = true; return; }
  if (['skin', 'fat', 'eo', 'mus', 'per'].includes(st)) { const [a, b] = layerLine(st); showLine(a, b, Y[st]); return; }
  if (st === 'deliver') { const q = woundCentre(); hlRing.position.set(q.x, Y.cav + 1.6, q.z); hlRing.visible = true; return; }
  if (['m1', 'm2', 'base'].includes(st)) { const q = bundlePoint(st); hlRing.position.set(q.x, 0.65, q.z); hlRing.visible = true; return; }
  if (step().close) { const P = bitePoints(step().close, step().n), q = P[Math.min(S.bites, P.length - 1)]; hlRing.position.set(q.x, Y[step().close] + 0.1, q.z); hlRing.visible = true; }
}

// ---------------- drawing the hands ----------------
function poseTools() {
  for (const h of ['L', 'R']) {
    const m = handMesh[h]; if (!m) continue; const H = S.hands[h];
    m.position.copy(H.p);
    const back = V(h === 'R' ? 0.55 : -0.55, 1.5, 0.9).normalize();               // the hand is up and behind, toward the surgeon
    m.lookAt(H.p.clone().add(back)); m.rotateY(0);
    const close = H.down ? 1 : 0, J = m.userData.jaws;
    for (const j of J) j.rotation.y += ((j.userData.s * (close ? 0.0 : 0.07)) - j.rotation.y) * 0.4;
  }
}

// ---------------- input ----------------
let ctrl = 'mouse', tpSeen = 0, natLock = false;
const NAT = () => !!(window.pywebview && window.pywebview.api && window.pywebview.api.cursor);
const ray = new THREE.Raycaster(), plane = new THREE.Plane(V(0, 1, 0), 0);
function screenToField(cx, cy, y = 0) {
  const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
  plane.constant = -y; const out = V(); return ray.ray.intersectPlane(plane, out) ? out : null;
}
const keys = {};
let touchHand = 'R';
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  audioInit();
  if (!S.started) return;
  if (e.pointerType === 'touch') return;                // touches handled below
  if (ctrl === 'trackpad') { if (!natLock && NAT()) lockPointer(); return; }
  if (e.button === 1) { panDrag = { x: e.clientX, y: e.clientY }; return; }
  const h = e.button === 2 ? 'L' : (keys.ShiftLeft || keys.ShiftRight ? 'L' : 'R');
  press(h);
});
canvas.addEventListener('pointerup', e => { if (e.pointerType === 'touch') return; panDrag = null; if (ctrl === 'trackpad') return; for (const h of ['L', 'R']) if (S.hands[h].down) release(h); });
let panDrag = null;
canvas.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch') return;
  if (panDrag) { pan(-(e.clientX - panDrag.x) * 0.03, -(e.clientY - panDrag.y) * 0.03); panDrag = { x: e.clientX, y: e.clientY }; return; }
  if (ctrl === 'trackpad' && performance.now() - tpSeen < 1500) return;
  if (natLock) return;
  const h = keys.ShiftLeft || keys.ShiftRight ? 'L' : 'R';
  const q = screenToField(e.clientX, e.clientY, S.hands[h].p.y - 0.3); if (q) { S.hands[h].p.x = q.x; S.hands[h].p.z = q.z; }
});
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if (e.ctrlKey) cam.dist = clamp(cam.dist * (1 + e.deltaY * 0.01), 10, 45);
  else pan(e.deltaX * 0.02, e.deltaY * 0.02);
}, { passive: false });
function pan(dx, dz) { cam.target.x = clamp(cam.target.x + dx, -8, 10); cam.target.z = clamp(cam.target.z + dz, -8, 9); }
// touch: one finger drives the chosen hand; two fingers pan
const touches = new Map();
canvas.addEventListener('touchstart', e => { e.preventDefault(); audioInit(); for (const t of e.changedTouches) touches.set(t.identifier, { x: t.clientX, y: t.clientY }); if (touches.size === 1 && S.started) { const t = e.changedTouches[0]; moveTouch(t); press(touchHand); } else if (S.hands[touchHand].down) release(touchHand); }, { passive: false });
canvas.addEventListener('touchmove', e => {
  e.preventDefault();
  if (touches.size >= 2) { let dx = 0, dy = 0; for (const t of e.changedTouches) { const o = touches.get(t.identifier); if (o) { dx += t.clientX - o.x; dy += t.clientY - o.y; touches.set(t.identifier, { x: t.clientX, y: t.clientY }); } } pan(-dx * 0.02, -dy * 0.02); return; }
  for (const t of e.changedTouches) { touches.set(t.identifier, { x: t.clientX, y: t.clientY }); moveTouch(t); }
}, { passive: false });
canvas.addEventListener('touchend', e => { for (const t of e.changedTouches) touches.delete(t.identifier); if (!touches.size && S.hands[touchHand].down) release(touchHand); }, { passive: false });
function moveTouch(t) { const H = S.hands[touchHand]; const q = screenToField(t.clientX, t.clientY - 40, H.p.y); if (q) { H.p.x = q.x; H.p.z = q.z; } }
document.querySelectorAll('#touchHands button').forEach(b => b.onclick = () => { touchHand = b.dataset.h; document.querySelectorAll('#touchHands button').forEach(x => x.classList.toggle('on', x === b)); });
if (LOW) document.body.classList.add('touch');

addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'KeyF') toggleFullscreen();
  if (e.code === 'Escape') unlockPointer();
  if (!S.started) return;
  if (e.code === 'KeyQ') setMode('cut'); if (e.code === 'KeyE') setMode('coag');
  const n = +e.key || +(e.code.startsWith('Digit') ? e.code.slice(5) : NaN);
  if (n >= 1) { if (e.shiftKey) { if (TRAY_L[n - 1]) setTool('L', TRAY_L[n - 1]); } else if (TRAY_R[n - 1]) setTool('R', TRAY_R[n - 1]); }
});
addEventListener('keyup', e => { keys[e.code] = false; });
function setMode(m) { if (S.mode !== m) { S.mode = m; renderHands(); } }

// pointer lock in the desktop app (the trackpad helper sends the fingers; the system cursor must stay inside)
function lockPointer() { if (NAT()) { natLock = true; window.pywebview.api.cursor(true); canvas.style.cursor = 'none'; $('lockHint').classList.remove('show'); } }
function unlockPointer() { if (natLock) { natLock = false; window.pywebview.api.cursor(false); canvas.style.cursor = ''; if (ctrl === 'trackpad') $('lockHint').classList.add('show'); } }

// Mac trackpad helper: fingers with zones (bottom left = left hand, bottom right = right hand,
// top middle = view, top corners = diathermy pedals)
const tpF = new Map();
const tpZone = (x, y) => y > 0.62 ? (x < 0.3 ? 'Q' : x > 0.7 ? 'E' : 'M') : (x < 0.5 ? 'L' : 'R');
function onTrackpad(list) {
  tpSeen = performance.now();
  if (ctrl !== 'trackpad') { ctrl = 'trackpad'; renderHands(); if (S.started && !natLock) $('lockHint').classList.add('show'); }
  const now = new Map();
  for (const [id, x, y, sz] of list) { const o = tpF.get(id); now.set(id, { x, y, size: sz, zone: o ? o.zone : tpZone(x, y), dx: o ? x - o.x : 0, dy: o ? y - o.y : 0, base: o ? Math.min(o.base, sz) : sz, down: o ? o.down : false }); }
  for (const [, f] of now) {
    if (f.zone === 'Q') setMode('cut'); if (f.zone === 'E') setMode('coag');
    if ('LR'.includes(f.zone)) {
      if (!f.down && f.size > Math.max(f.base * 1.7, f.base + 0.35)) { f.down = true; press(f.zone); }
      else if (f.down && f.size < f.base * 1.3) { f.down = false; release(f.zone); }
    }
  }
  for (const [id, f] of tpF) if (!now.has(id) && f.down) release(f.zone);
  tpF.clear(); for (const [k, v] of now) tpF.set(k, v);
  if (!S.started) return;
  for (const z of ['L', 'R', 'M']) {
    const fs = [...now.values()].filter(f => f.zone === z); if (!fs.length) continue;
    const dx = fs.reduce((a, f) => a + f.dx, 0) / fs.length, dy = fs.reduce((a, f) => a + f.dy, 0) / fs.length;
    if (z === 'M') { pan(-dx * 30, dy * 30); continue; }
    const H = S.hands[z]; H.p.x = clamp(H.p.x + dx * 26, -10, 12); H.p.z = clamp(H.p.z - dy * 26, -9, 9);
  }
}
// a real click of the pad: the finger whose contact grew most is the one pushing
canvas.addEventListener('mousedown', () => {
  if (ctrl !== 'trackpad' || !natLock) return;
  const L = [...tpF.values()].filter(f => 'LR'.includes(f.zone) && !f.down).sort((a, b) => (b.size - b.base) - (a.size - a.base));
  if (L[0]) { L[0].down = true; L[0].clicked = true; press(L[0].zone); }
});
canvas.addEventListener('mouseup', () => { if (ctrl !== 'trackpad') return; for (const f of tpF.values()) if (f.clicked) { f.down = false; f.clicked = false; release(f.zone); } });
connect('open', m => { if (m.t === 'tp') onTrackpad(m.f); });

// ---------------- UI ----------------
function renderSteps() {
  $('steps').innerHTML = STEPS.map((s, i) => `<li class="${i < S.step ? 'done' : i === S.step ? 'cur' : ''}">${s.t}</li>`).join('');
  const st = step(); $('cur').innerHTML = st.t ? `<h3>${st.t}</h3><p>${st.d}</p>` : '';
  if (st.k === 'dress' && !$('dressBtn')) { const b = document.createElement('button'); b.id = 'dressBtn'; b.className = 'primary'; b.textContent = 'Apply dressing and sign out'; b.onclick = signOut; $('cur').appendChild(b); }
}
function renderTray() {
  const row = (h, L) => L.map((k, i) => `<button data-h="${h}" data-k="${k}" class="${S.hands[h].tool === k ? 'on' : ''}"><kbd>${h === 'L' ? '⇧' : ''}${i + 1}</kbd>${INST[k].n}</button>`).join('');
  $('trayR').innerHTML = row('R', TRAY_R); $('trayL').innerHTML = row('L', TRAY_L);
  document.querySelectorAll('.tray button').forEach(b => b.onclick = () => setTool(b.dataset.h, b.dataset.k));
}
function renderHands() {
  for (const h of ['L', 'R']) { const el = $('hand' + h); el.querySelector('span').textContent = INST[S.hands[h].tool].n; el.querySelector('i').textContent = h === 'R' && S.hands.R.tool === 'diathermy' ? (S.mode === 'cut' ? 'CUT (Q)' : 'COAG (E)') : ''; el.classList.toggle('cut', h === 'R' && S.hands.R.tool === 'diathermy' && S.mode === 'cut'); el.classList.toggle('coag', h === 'R' && S.hands.R.tool === 'diathermy' && S.mode === 'coag'); }
  $('ctrlTag').textContent = ctrl === 'trackpad' ? 'Trackpad: two hands' : LOW ? 'Touch' : 'Mouse (Shift = left hand)';
  document.body.classList.toggle('tp', ctrl === 'trackpad');
}
const chk = (k, text) => `<label class="ck"><input type="checkbox" data-k="${k}"><span>${text}</span></label>`;
function checklist(done) {
  const el = document.createElement('div'); el.className = 'overlay show preop';
  el.innerHTML = `<div class="sheet"><header><div><h2>Surgical Safety Checklist</h2><p>Open appendicectomy · acute appendicitis</p></div><div class="pid"><b>Practice patient</b><span>SIM-0002 · 19 M</span><span>Weight 70 kg · No known drug allergies</span></div></header>
    <div class="cols"><section><h3>Sign in <small>before induction of anaesthesia</small></h3>
      ${chk('id', 'Patient has confirmed identity, site, procedure and consent')}${chk('site', 'Site marked (right iliac fossa)')}${chk('anaes', 'Anaesthesia machine and medication check complete')}${chk('ox', 'Pulse oximeter on the patient and functioning')}${chk('allergy', 'Known allergy checked')}
      <label class="q">Anaesthesia<select id="oAn"><option value="">Choose…</option><option value="ga">General anaesthesia, rapid sequence induction</option><option value="la">Local anaesthetic infiltration only</option><option value="spinal">Spinal anaesthesia</option></select></label></section>
      <section><h3>Time out <small>before skin incision</small></h3>
      ${chk('team', 'All team members introduced by name and role')}${chk('confirm', 'Surgeon, anaesthetist and nurse confirm patient, site and procedure')}
      <label class="q">Antibiotic prophylaxis<select id="oAbx"><option value="">Choose…</option><option value="none">No antibiotic</option><option value="cefaz">Cefazolin 2 g IV</option><option value="cm">Cefazolin 2 g IV + metronidazole 500 mg IV</option></select></label>
      <label class="q">Position<select id="oPos"><option value="">Choose…</option><option value="supine">Supine, arms out</option><option value="lat">Left lateral</option><option value="litho">Lithotomy</option></select></label>
      ${chk('count', 'Swabs, instruments and needles counted')}${chk('vte', 'VTE prophylaxis in place')}</section></div>
    <footer><span class="muted">Wrong answers are recorded in the report.</span><button id="oGo" class="primary">Time out complete: start</button></footer></div>`;
  document.body.appendChild(el);
  el.querySelector('#oGo').onclick = () => {
    const an = $('oAn').value, abx = $('oAbx').value, pos = $('oPos').value;
    if (!an || !abx || !pos) return toast('Answer every question on the checklist first', 'warn');
    S.checklist = [...el.querySelectorAll('input')].map(b => ({ text: b.parentElement.textContent.trim(), ok: b.checked }));
    S.checklist.push({ text: 'Anaesthesia', ok: an === 'ga', why: 'An intra-abdominal operation needs general anaesthesia with a rapid sequence induction (full stomach, ileus).' });
    S.checklist.push({ text: 'Antibiotic', ok: abx === 'cm', why: 'Appendicitis needs cover for gut anaerobes: cefazolin + metronidazole.' });
    S.checklist.push({ text: 'Position', ok: pos === 'supine', why: 'Supine: the right iliac fossa faces up.' });
    el.remove(); done();
  };
}
function signOut() {
  const el = document.createElement('div'); el.className = 'overlay show preop';
  el.innerHTML = `<div class="sheet narrow"><header><div><h2>Sign out</h2><p>Before the patient leaves the operating room</p></div></header><section>
    ${chk('so1', 'Procedure recorded: open appendicectomy')}${chk('so2', 'Swab, instrument and needle counts correct')}${chk('so3', 'Specimen labelled: appendix, with patient name')}${chk('so4', 'Antibiotics after surgery decided (stop if not perforated)')}${chk('so5', 'Key concerns for recovery handed over')}</section>
    <footer><span class="muted">The scrub nurse reads each item out loud.</span><button id="soGo" class="primary">Sign out complete</button></footer></div>`;
  document.body.appendChild(el);
  el.querySelector('#soGo').onclick = () => { S.signOut = [...el.querySelectorAll('input')].map(b => ({ text: b.parentElement.textContent.trim(), ok: b.checked })); el.remove(); S.dressing = true; dressing(); finish(true); };
}
function dressing() { const m = new THREE.Mesh(new THREE.BoxGeometry(8, 0.12, 4), new THREE.MeshStandardMaterial({ color: 0xf6f4ee, roughness: 0.9 })); const c = woundCentre(); m.position.set(c.x, 0.08, c.z); const [a, b] = incLine(); m.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x); m.receiveShadow = true; fx.add(m); }

function finish(ok, why = '') {
  if (S.over) return; S.over = true; orStop();
  const crit = [];
  for (const c of S.checklist) if (!c.ok) crit.push(`Checklist: ${c.text}${c.why ? ` — ${c.why}` : ''}`);
  for (const f of S.flags) if (f.kind === 'bad') crit.push(f.t);
  if (S.ebl > 150) crit.push(`Blood loss ${Math.round(S.ebl)} mL (expected under 50 mL)`);
  const warns = S.flags.filter(f => f.kind !== 'bad').map(f => f.t);
  const pass = ok && !crit.length;
  const row = (a, b, c = '') => `<tr><td>${a}</td><td class="${c}">${b}</td></tr>`;
  const el = document.createElement('div'); el.className = 'overlay show';
  el.innerHTML = `<div class="card report"><h2>Open appendicectomy ${ok ? 'complete' : 'stopped'}</h2><div class="rep">
    <div class="verdict ${pass ? 'ok' : 'no'}"><b>${pass ? 'Competent' : ok ? 'Not yet competent' : 'Procedure not completed'}</b><span>${why || (pass ? 'All critical items met.' : `${crit.length} item(s) to work on.`)}</span></div>
    <table>${row('Operating time', fmtT(S.t))}${row('Incision', S.inc ? `${S.inc.a.distanceTo(S.inc.b).toFixed(1)} cm, ${S.incType}` : '—')}${row('Estimated blood loss', `${Math.round(S.ebl)} mL`, S.ebl > 150 ? 'bad' : '')}${row('Skin strokes', S.strokes)}${row('Sign out', `${S.signOut.filter(c => c.ok).length} / ${S.signOut.length || 5}`)}</table>
    ${crit.length ? `<h4>To work on</h4><ul class="bad">${crit.map(c => `<li>${c}</li>`).join('')}</ul>` : ''}
    ${warns.length ? `<h4>Points of technique</h4><ul class="warn">${warns.map(c => `<li>${c}</li>`).join('')}</ul>` : ''}
    <h4>Operative log</h4><div class="log">${S.log.map(l => `<div class="${l.kind}"><span>${fmtT(l.t)}</span>${l.text}</div>`).join('')}</div>
    <button class="primary" onclick="location.reload()">Back to the start</button></div></div>`;
  document.body.appendChild(el);
  ok ? sfx.done() : sfx.fail();
}

// ---------------- start ----------------
$('goAppx').onclick = () => {
  audioInit(); S.beginner = $('optBeginner').checked; $('startOv').remove();
  checklist(() => { S.started = true; S.step = -1; next(); setTool('R', 'marker'); setTool('L', 'toothed'); if (ctrl === 'trackpad' && NAT()) $('lockHint').classList.add('show'); log('Time out completed. Cefazolin + metronidazole given.', 'info'); });
};
$('fsBtn').onclick = () => toggleFullscreen();
renderSteps(); renderTray(); setTool('R', 'marker'); setTool('L', 'toothed');

// ---------------- loop ----------------
function resize() { const r = canvas.parentElement.getBoundingClientRect(); renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  update(dt); poseTools(); placeCam();
  const en = S.hands.R.tool === 'diathermy' && S.hands.R.down ? S.mode : '';
  if (S.started && !S.over) orTick({ hr: S.hr, spo2: 99, bp: S.sbp, energy: en, vent: true, pump: false, motion: 0, alarm: S.ebl > 600 ? 2 : 0 });
  $('clock').textContent = fmtT(S.t); $('vHR').textContent = Math.round(S.hr); $('vBP').textContent = `${Math.round(S.sbp)}/${Math.round(S.sbp * 0.63)}`; $('vEBL').textContent = Math.round(S.ebl);
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
window.__open = { S, scene, camera, press, release, THREE, setTool, next, update, bundlePoint, bitePoints, layerLine, appxPts };

// keys used by the simulator are claimed here, so macOS does not play its "unhandled key" alert sound
for (const t of ['keydown', 'keyup', 'keypress']) addEventListener(t, e => {
  const el = e.target; if (e.metaKey || (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable))) return;
  if (e.key === 'F5' || e.key === 'F12') return;
  e.preventDefault();
}, true);
