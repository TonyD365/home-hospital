// Flexible endoscopy simulator (gastroscope / colonoscope).
// A 3D lumen built along a centreline; the scope is driven like the real one:
//   left hand  = control section: big knob (tip up/down), small knob (tip left/right),
//                air/water valve (cover = air, press = water), suction valve
//   right hand = insertion tube: push / pull and torque (twist)
// Works with touch, mouse + keyboard, or a gamepad.
import * as THREE from 'three';
import { beep } from './common.js';

const $ = id => document.getElementById(id);
const now = () => performance.now() / 1000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;

// centrelines (cm) + regions: [start cm, name, radius cm, colour, fold style]
const ANAT = {
  egd: {
    pts: [[0, 0, 0], [0, -6, 0.4], [0.3, -14, 0.2], [0.8, -22, -0.4], [1.3, -27, -0.6], [3.5, -31, -0.6], [7, -36, 0.2], [8, -43, 1.2], [5.5, -49, 2], [0.5, -50.5, 2.2], [-4, -47.5, 1.8], [-6.5, -44, 1.2], [-8.3, -42.6, 0.3], [-9.6, -44, -1.2], [-10, -49, -1.6], [-9.8, -55, -1.4]],
    regions: [[0, 'Esophagus', 1.1, 0xe2a89a, 'eso'], [27, 'Z-line / cardia', 1.3, 0xd06a5c, 'z'], [30, 'Stomach body', 4.6, 0xc9574c, 'rugae'], [50, 'Antrum', 3.2, 0xcf6a5c, 'smooth'], [60, 'Pylorus', 0.5, 0xc85a50, 'pylorus'], [63, 'Duodenal bulb', 1.5, 0xd99a72, 'smooth'], [68, 'Second part of the duodenum', 1.3, 0xd8a06c, 'kerck']],
    len: 82, bendUp: 210, bendDown: 90, bendLR: 100,
  },
  colon: {
    pts: [[0, 0, 0], [0, 5, 1], [-1.5, 10, 3], [1.5, 15, 6], [6, 14, 4], [7, 19, 0.5], [8, 28, -0.5], [8.5, 38, 0], [7.5, 45, 0.5], [3, 44, 2], [-4, 39, 3], [-11, 40, 2], [-16, 45, 0.5], [-18.5, 41, 0], [-19, 33, 0], [-18.5, 27, 0]],
    regions: [[0, 'Rectum', 2.4, 0xd8887a, 'valves'], [14, 'Sigmoid colon', 1.7, 0xdb9584, 'haustra'], [40, 'Descending colon', 1.9, 0xdc9a86, 'haustra'], [58, 'Transverse colon', 2.2, 0xdfa08a, 'tri'], [82, 'Ascending colon', 2.4, 0xd89683, 'haustra'], [97, 'Caecum (appendix opening)', 2.8, 0xd48f7c, 'caecum']],
    len: 102, bendUp: 180, bendDown: 180, bendLR: 160,
  },
};

function mucosaTex() {
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#f4e4df'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${200 + Math.random() * 55},${150 + Math.random() * 60},${150 + Math.random() * 50},0.25)`; g.fillRect(Math.random() * S, Math.random() * S, 2 + Math.random() * 5, 2 + Math.random() * 5); }
  const vessel = (x, y, a, w, n) => { g.beginPath(); g.moveTo(x, y); for (let i = 0; i < n; i++) { a += (Math.random() - 0.5) * 0.8; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); if (Math.random() < 0.12 && w > 0.6) vessel(x, y, a + (Math.random() < 0.5 ? 1 : -1), w * 0.6, n / 2); } g.lineWidth = w; g.strokeStyle = `rgba(150,30,40,${0.18 + w * 0.08})`; g.stroke(); };
  for (let i = 0; i < 26; i++) vessel(Math.random() * S, Math.random() * S, Math.random() * 6.3, 1 + Math.random() * 1.6, 18 + Math.random() * 20);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function bumpTex() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), d = g.createImageData(S, S);
  const h = new Float32Array(S * S);
  for (let k = 0; k < 6; k++) { const f = 2 ** k, ph = Math.random() * 9; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] += Math.sin((x * f / S) * 6.283 + ph + Math.sin(y * f / S * 6.283 + ph * 2) * 1.3) * Math.cos((y * f / S) * 6.283 + ph) / f; }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, dx = h[y * S + (x + 1) % S] - h[i], dy = h[((y + 1) % S) * S + x] - h[i];
    const n = new THREE.Vector3(-dx * 3, -dy * 3, 1).normalize();
    d.data.set([(n.x * 0.5 + 0.5) * 255, (n.y * 0.5 + 0.5) * 255, (n.z * 0.5 + 0.5) * 255, 255], i * 4);
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export function runScope3D({ p, o }, env, kind, lesion) {
  const A = ANAT[kind];
  env.head(kind === 'egd' ? 'Gastroscope' : 'Colonoscope', p.name);
  env.main.innerHTML = `<div class="sc3">
    <div class="sc3view" id="scV"><canvas id="scC"></canvas><div class="sc3osd" id="scOsd"></div><div class="sc3msg" id="scMsg"></div></div>
    <div class="sc3ctl">
      <div class="tech" id="scStep"></div>
      <div class="scopehand">
        <svg viewBox="0 0 320 380" class="ctrlsvg" id="ctrlSvg">
          <defs>
            <linearGradient id="gBody" x1="0" x2="1"><stop offset="0" stop-color="#2b2f33"/><stop offset=".35" stop-color="#5d6368"/><stop offset=".6" stop-color="#3a3f43"/><stop offset="1" stop-color="#1c1f22"/></linearGradient>
            <radialGradient id="gKnob" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#7d848a"/><stop offset=".6" stop-color="#3c4246"/><stop offset="1" stop-color="#202427"/></radialGradient>
            <radialGradient id="gKnob2" cx=".4" cy=".35" r=".75"><stop offset="0" stop-color="#9aa1a6"/><stop offset=".55" stop-color="#555c61"/><stop offset="1" stop-color="#2a2e31"/></radialGradient>
            <radialGradient id="gRed" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#f07a6c"/><stop offset=".6" stop-color="#b8302a"/><stop offset="1" stop-color="#6e1712"/></radialGradient>
            <radialGradient id="gBlue" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#7fb2f2"/><stop offset=".6" stop-color="#2d62b0"/><stop offset="1" stop-color="#173563"/></radialGradient>
            <filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="2" dy="4" stdDeviation="4" flood-opacity=".45"/></filter>
          </defs>
          <path d="M96 150 C92 230 104 300 124 372 L196 372 C206 300 214 230 210 150 Z" fill="url(#gBody)" filter="url(#sh)"/>
          <path d="M84 70 Q86 40 120 34 L214 34 Q246 40 246 80 L240 168 Q236 186 214 186 L100 186 Q84 182 84 160 Z" fill="url(#gBody)" filter="url(#sh)"/>
          <path d="M208 330 Q260 330 290 372" stroke="#1c1f22" stroke-width="22" fill="none" stroke-linecap="round"/>
          <g transform="translate(128 46)"><rect x="-26" y="-10" width="18" height="12" rx="4" fill="#9aa1a6"/><rect x="-4" y="-10" width="18" height="12" rx="4" fill="#9aa1a6"/><rect x="18" y="-10" width="18" height="12" rx="4" fill="#9aa1a6"/></g>
          <g id="vSU" class="cap" transform="translate(70 122)"><rect x="-14" y="-6" width="28" height="22" fill="#2a2d30"/><ellipse cx="0" cy="16" rx="14" ry="5" fill="#1c1f22"/><g class="capTop"><ellipse cx="0" cy="-6" rx="22" ry="20" fill="url(#gRed)"/></g><text x="0" y="40" class="clab">Suction</text></g>
          <g id="vAW" class="cap" transform="translate(70 196)"><rect x="-14" y="-6" width="28" height="22" fill="#2a2d30"/><ellipse cx="0" cy="16" rx="14" ry="5" fill="#1c1f22"/><g class="capTop"><ellipse cx="0" cy="-6" rx="22" ry="20" fill="url(#gBlue)"/><circle cx="0" cy="-6" r="5" fill="#0f203c" class="awHole"/></g><text x="0" y="40" class="clab">Air / water</text></g>
          <g transform="translate(232 108)">
            <g id="kUD" class="knobg"><g id="rUD"><path d="M60.0,0.0 L67.9,4.5 L73.2,9.6 L72.6,14.4 L71.5,19.2 L70.1,23.8 L68.4,28.3 L66.4,32.7 L64.1,37.0 L61.5,41.1 L58.5,44.9 L51.2,44.9 L42.4,42.4 L44.9,51.2 L44.9,58.5 L41.1,61.5 L37.0,64.1 L32.7,66.4 L28.3,68.4 L23.8,70.1 L19.2,71.5 L14.4,72.6 L9.6,73.2 L4.5,67.9 L0.0,60.0 L-4.5,67.9 L-9.6,73.2 L-14.4,72.6 L-19.2,71.5 L-23.8,70.1 L-28.3,68.4 L-32.7,66.4 L-37.0,64.1 L-41.1,61.5 L-44.9,58.5 L-44.9,51.2 L-42.4,42.4 L-51.2,44.9 L-58.5,44.9 L-61.5,41.1 L-64.1,37.0 L-66.4,32.7 L-68.4,28.3 L-70.1,23.8 L-71.5,19.2 L-72.6,14.4 L-73.2,9.6 L-67.9,4.5 L-60.0,0.0 L-67.9,-4.5 L-73.2,-9.6 L-72.6,-14.4 L-71.5,-19.2 L-70.1,-23.8 L-68.4,-28.3 L-66.4,-32.7 L-64.1,-37.0 L-61.5,-41.1 L-58.5,-44.9 L-51.2,-44.9 L-42.4,-42.4 L-44.9,-51.2 L-44.9,-58.5 L-41.1,-61.5 L-37.0,-64.1 L-32.7,-66.4 L-28.3,-68.4 L-23.8,-70.1 L-19.2,-71.5 L-14.4,-72.6 L-9.6,-73.2 L-4.5,-67.9 L-0.0,-60.0 L4.5,-67.9 L9.6,-73.2 L14.4,-72.6 L19.2,-71.5 L23.8,-70.1 L28.3,-68.4 L32.7,-66.4 L37.0,-64.1 L41.1,-61.5 L44.9,-58.5 L44.9,-51.2 L42.4,-42.4 L51.2,-44.9 L58.5,-44.9 L61.5,-41.1 L64.1,-37.0 L66.4,-32.7 L68.4,-28.3 L70.1,-23.8 L71.5,-19.2 L72.6,-14.4 L73.2,-9.6 L67.9,-4.5 Z" fill="url(#gKnob)" stroke="#15181a" stroke-width="2"/><circle r="54" fill="none" stroke="#2a2e31" stroke-width="3"/></g></g>
            <g id="kLR" class="knobg"><g id="rLR"><path d="M36.0,0.0 L41.6,3.6 L45.1,8.0 L44.4,11.9 L43.2,15.7 L41.7,19.4 L39.8,23.0 L37.7,26.4 L35.2,29.6 L32.5,32.5 L29.5,35.1 L24.0,34.2 L18.0,31.2 L17.7,37.9 L15.7,43.1 L11.9,44.4 L8.0,45.3 L4.0,45.8 L0.0,46.0 L-4.0,45.8 L-8.0,45.3 L-11.9,44.4 L-15.7,43.1 L-17.7,37.9 L-18.0,31.2 L-24.0,34.2 L-29.5,35.1 L-32.5,32.5 L-35.2,29.6 L-37.7,26.4 L-39.8,23.0 L-41.7,19.4 L-43.2,15.7 L-44.4,11.9 L-45.1,8.0 L-41.6,3.6 L-36.0,0.0 L-41.6,-3.6 L-45.1,-8.0 L-44.4,-11.9 L-43.2,-15.7 L-41.7,-19.4 L-39.8,-23.0 L-37.7,-26.4 L-35.2,-29.6 L-32.5,-32.5 L-29.5,-35.1 L-24.0,-34.2 L-18.0,-31.2 L-17.7,-37.9 L-15.7,-43.1 L-11.9,-44.4 L-8.0,-45.3 L-4.0,-45.8 L-0.0,-46.0 L4.0,-45.8 L8.0,-45.3 L11.9,-44.4 L15.7,-43.1 L17.7,-37.9 L18.0,-31.2 L24.0,-34.2 L29.5,-35.1 L32.5,-32.5 L35.2,-29.6 L37.7,-26.4 L39.8,-23.0 L41.7,-19.4 L43.2,-15.7 L44.4,-11.9 L45.1,-8.0 L41.6,-3.6 Z" fill="url(#gKnob2)" stroke="#15181a" stroke-width="2"/><circle r="22" fill="#2a2e31"/><path d="M0 -40 L0 -26" stroke="#e8ebe7" stroke-width="3" stroke-linecap="round"/></g></g>
            <path d="M0 -76 L0 -60" stroke="#e8ebe7" stroke-width="3" stroke-linecap="round" id="mUD"/>
          </g>
          <text x="232" y="206" class="klab" id="vUD">Up/down 0°</text><text x="232" y="224" class="klab" id="vLR">Left/right 0°</text>
        </svg>
        <p class="hhint">Left hand: turn the big wheel (tip up/down) and the small wheel (tip left/right). Hold the red valve to suck. Touch the blue valve's hole to blow air, press it down for water.</p>
      </div>
      <div class="scopehand">
        <canvas id="scTube" class="tubecv"></canvas>
        <p class="hhint">Right hand on the insertion tube: drag up to push it in, down to pull it out, sideways to twist.</p>
        <div class="kvrow"><span>Inserted</span><b id="scD">0 cm</b></div>
        <div class="kvrow"><span>Position</span><b id="scPos"></b></div>
      </div>
      <div class="kb2"><button id="scSnap">Photo</button><button id="scBx">Biopsy</button></div>
      <div id="scTh" class="sc3th"></div>
      <div class="xact"><button class="ok" id="scSend">Finish and send report</button></div>
      <p class="sc3keys">Keyboard: W/S big knob, A/D small knob, ↑/↓ push and pull, Q/E twist, Space air, Shift water, C suction, P photo. A gamepad works too.</p>
    </div></div>`;

  // ---------- path ----------
  const curve = new THREE.CatmullRomCurve3(A.pts.map(q => new THREE.Vector3(...q)), false, 'centripetal');
  const CL = curve.getLength(), K = CL / A.len;             // world units per cm
  const U = s => clamp(s / A.len, 0, 1);
  const reg = s => { let r = A.regions[0]; for (const x of A.regions) if (s >= x[0]) r = x; return r; };
  const radAt = s => {                                     // smooth radius between regions
    let i = 0; while (i < A.regions.length - 1 && s >= A.regions[i + 1][0]) i++;
    const a = A.regions[i], b = A.regions[i + 1];
    if (!b) return a[2];
    const k = clamp((s - (b[0] - 3)) / 3, 0, 1); return lerp(a[2], b[2], k * k * (3 - 2 * k));
  };
  const RINGS = Math.round(A.len * 5), SEG = 56;
  const frames = curve.computeFrenetFrames(RINGS, false);

  // ---------- three ----------
  const cv = $('scC');
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0a0302);
  const cam = new THREE.PerspectiveCamera(122, 1, 0.02 * K, 60 * K); scene.add(cam);
  const lamp = new THREE.PointLight(0xfff1e6, 7 * K * K, 0, 2); cam.add(lamp); lamp.position.set(0.1 * K, -0.15 * K, 0);
  scene.add(new THREE.AmbientLight(0x300806, 0.25));

  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((RINGS + 1) * (SEG + 1) * 3), col = new Float32Array(pos.length), uv = new Float32Array((RINGS + 1) * (SEG + 1) * 2), idx = [];
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEG; j++) { const a = i * (SEG + 1) + j, b = a + SEG + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  geo.setIndex(idx); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const mat = new THREE.MeshPhysicalMaterial({ map: mucosaTex(), normalMap: bumpTex(), normalScale: new THREE.Vector2(0.5, 0.5), vertexColors: true, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.12, side: THREE.DoubleSide, sheen: 0.4, sheenColor: new THREE.Color(0xffd0c0) });
  mat.map.repeat.set(8, A.len / 3); mat.normalMap.repeat.set(10, A.len / 2);
  const lumen = new THREE.Mesh(geo, mat); scene.add(lumen);
  const C3 = new THREE.Color(), P = new THREE.Vector3();
  const foldR = (s, th, R, style, air) => {
    switch (style) {
      case 'eso': return R * (1 - 0.18 * (1 - air) * Math.max(0, Math.sin(th * 5 + s)) ** 2);
      case 'z': return R;
      case 'rugae': { const side = Math.max(0, -Math.cos(th));       // greater curvature carries the folds
        return R * (1 - (0.16 - 0.1 * air) * side * Math.abs(Math.sin(th * 7 + Math.sin(s * 0.35) * 1.4)) ** 0.6); }
      case 'pylorus': return R;
      case 'kerck': return R * (1 - 0.22 * Math.max(0, Math.sin(s * 5.2 + th * 0.3)) ** 6);
      case 'valves': { const v = [4, 8, 11].some(c => Math.abs(s - c) < 0.9) ? Math.max(0, Math.cos(th - s)) : 0; return R * (1 - 0.35 * v); }
      case 'haustra': return R * (1 - 0.26 * Math.max(0, Math.sin(s * 1.6 + 0.4 * Math.sin(th * 3))) ** 10);
      case 'tri': { const k = Math.cos(Math.PI / 3) / Math.cos(((th % (2 * Math.PI / 3)) + 2 * Math.PI / 3) % (2 * Math.PI / 3) - Math.PI / 3);
        return R * (0.8 + 0.2 * k) * (1 - 0.22 * Math.max(0, Math.sin(s * 1.6)) ** 10); }
      default: return R;
    }
  };
  let builtAir = -1, pyl = 0;
  const build = air => {
    for (let i = 0; i <= RINGS; i++) {
      const s = i / RINGS * A.len, u = i / RINGS, rg = reg(s);
      curve.getPointAt(u, P); const N = frames.normals[i], B = frames.binormals[i];
      let R = radAt(s) * (0.55 + 0.6 * air);
      if (rg[4] === 'pylorus') R = radAt(s) * (0.25 + 0.9 * pyl);
      C3.setHex(rg[3]);
      for (let j = 0; j <= SEG; j++) {
        const th = j / SEG * Math.PI * 2, r = foldR(s, th, R, rg[4], air) * K;
        const k = (i * (SEG + 1) + j) * 3;
        pos[k] = P.x + (N.x * Math.cos(th) + B.x * Math.sin(th)) * r; pos[k + 1] = P.y + (N.y * Math.cos(th) + B.y * Math.sin(th)) * r; pos[k + 2] = P.z + (N.z * Math.cos(th) + B.z * Math.sin(th)) * r;
        const z = rg[4] === 'z' && Math.sin(th * 4 + 1) * 1.2 > s - 28.5 ? 0.85 : 1;    // pale esophagus tongues into the Z-line
        const vary = 0.92 + 0.08 * Math.sin(th * 3 + s * 0.7);
        col[k] = C3.r * vary * (z < 1 ? 1.08 : 1); col[k + 1] = C3.g * vary * z; col[k + 2] = C3.b * vary * z;
        const q = (i * (SEG + 1) + j) * 2; uv[q] = j / SEG; uv[q + 1] = u;
      }
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true; geo.attributes.uv.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
  };

  // lesion on the wall
  let lesMesh = null, lesPos = null;
  if (lesion) {
    const i = Math.round(U(lesion.at) * RINGS), Pc = curve.getPointAt(U(lesion.at)), N = frames.normals[i], B = frames.binormals[i];
    const dir = N.clone().multiplyScalar(Math.cos(lesion.ang)).addScaledVector(B, Math.sin(lesion.ang));
    lesMesh = new THREE.Group();
    if (lesion.kind === 'egd') {
      const rim = new THREE.Mesh(new THREE.CircleGeometry(0.9 * K, 32), new THREE.MeshPhysicalMaterial({ color: 0x9a1a14, roughness: 0.3, clearcoat: 1 }));
      const base = new THREE.Mesh(new THREE.CircleGeometry(0.62 * K, 32), new THREE.MeshPhysicalMaterial({ color: 0xf0e8d4, roughness: 0.6 }));
      const ves = new THREE.Mesh(new THREE.SphereGeometry(0.13 * K, 12, 8), new THREE.MeshPhysicalMaterial({ color: 0x4a0000, roughness: 0.2, clearcoat: 1 }));
      base.position.z = 0.01 * K; ves.position.set(0.15 * K, 0.05 * K, 0.05 * K); lesMesh.add(rim, base, ves);
    } else {
      const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * K, 0.25 * K, 0.6 * K, 16), new THREE.MeshPhysicalMaterial({ color: 0xd88a78, roughness: 0.35, clearcoat: 1 }));
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.6 * K, 24, 16), new THREE.MeshPhysicalMaterial({ color: 0xc8604e, roughness: 0.3, clearcoat: 1, normalMap: mat.normalMap }));
      stalk.rotation.x = Math.PI / 2; stalk.position.z = 0.3 * K; head.position.z = 0.8 * K; lesMesh.add(stalk, head);
    }
    lesPos = Pc; lesMesh.userData = { Pc, dir };
    scene.add(lesMesh);
  }
  const placeLesion = air => { if (!lesMesh) return; const { Pc, dir } = lesMesh.userData; const r = radAt(lesion.at) * (0.55 + 0.6 * air) * K * 0.97; lesMesh.position.copy(Pc).addScaledVector(dir, r); lesMesh.lookAt(Pc); };

  // scope shaft behind the tip (seen when retroflexed)
  const shaftMat = new THREE.MeshPhysicalMaterial({ color: 0x15171a, roughness: 0.25, clearcoat: 1 });
  let shaft = null;
  const buildShaft = s => {
    if (shaft) { scene.remove(shaft); shaft.geometry.dispose(); }
    if (s < 4) { shaft = null; return; }
    const sub = new THREE.CatmullRomCurve3(Array.from({ length: 24 }, (_, i) => curve.getPointAt(U(s - 3) * i / 23)));
    shaft = new THREE.Mesh(new THREE.TubeGeometry(sub, 80, 0.45 * K, 16, false), shaftMat); scene.add(shaft);
  };

  // biopsy forceps from the working channel (5 o'clock)
  const fx = new THREE.Group();
  // one continuous instrument: coiled sheath + metal clevis + two cup jaws, coming out of the channel
  const steel = new THREE.MeshStandardMaterial({ color: 0xd2d6d9, metalness: 0.95, roughness: 0.22 });
  const sheathGeo = new THREE.CylinderGeometry(0.075 * K, 0.075 * K, 1, 14, 1, true); sheathGeo.translate(0, -0.5, 0); sheathGeo.rotateX(-Math.PI / 2); // grows along -z from 0
  const fShaft = new THREE.Mesh(sheathGeo, new THREE.MeshStandardMaterial({ color: 0xe8ecef, metalness: 0.3, roughness: 0.35 }));
  const clevis = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * K, 0.08 * K, 0.22 * K, 14), steel); clevis.rotation.x = Math.PI / 2;
  const jawGeo = new THREE.SphereGeometry(0.09 * K, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2); jawGeo.scale(1, 1, 1.9);
  const jA = new THREE.Mesh(jawGeo, steel), jB = new THREE.Mesh(jawGeo, steel);
  const head = new THREE.Group(); head.add(clevis, jA, jB); jA.rotation.x = -Math.PI / 2; jB.rotation.x = Math.PI / 2; jA.position.z = jB.position.z = -0.2 * K;
  fx.add(fShaft, head); fx.position.set(0.3 * K, -0.3 * K, -0.02 * K); fx.rotation.set(0.06, -0.06, 0); fx.visible = false; cam.add(fx);
  const setForceps = (ext, open) => { fShaft.scale.set(1, 1, Math.max(0.001, ext) * K); head.position.z = -ext * K - 0.1 * K; jA.rotation.z = open * 0.7; jB.rotation.z = -open * 0.7; jA.position.y = open * 0.05 * K; jB.position.y = -open * 0.05 * K; };

  // fisheye pass: render square, re-project into the round endoscope image
  const rt = new THREE.WebGLRenderTarget(1024, 1024, { samples: 4 });
  const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { t: { value: rt.texture }, asp: { value: 1 }, red: { value: 0 }, wash: { value: 0 }, fov: { value: cam.fov } },
    vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: `uniform sampler2D t; uniform float asp, red, wash, fov; varying vec2 v;
      void main(){ vec2 p=(v*2.-1.); p.x*=asp; float r=length(p);
        if(r>0.985){ gl_FragColor=vec4(0.,0.,0.,1.); return; }
        float th=r*radians(fov*0.5-1.); float rr=tan(th)/tan(radians(fov*0.5));
        vec2 q = r>0.0001 ? p/r*rr : p; vec3 c=texture2D(t, q*0.5+0.5).rgb;
        c=pow(c, vec3(1./2.2)); c*=smoothstep(0.985,0.88,r)*0.35+0.65;
        c=mix(c, vec3(0.75,0.12,0.08)+c*0.25, red);
        float drop = smoothstep(0.35,0.,length(fract(p*vec2(3.1,2.3)+vec2(0.31,0.17)*floor(p.yx*2.))-0.5)); c=mix(c, c*0.85+vec3(0.12,0.14,0.16), wash*(0.35+0.4*drop));
        gl_FragColor=vec4(c,1.); }`,
    depthTest: false,
  }));
  const postScene = new THREE.Scene(); postScene.add(post); const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const resize = () => { const w = cv.clientWidth, h = cv.clientHeight; renderer.setSize(w, h, false); post.material.uniforms.asp.value = w / h; };
  resize(); const ro = new ResizeObserver(resize); ro.observe(cv);

  // ---------- scope state ----------
  const S = { L: 0, tip: 0, loop: 0, ud: 0, lr: 0, tq: 0, air: 0.45, fluid: 0.5, wash: 0, red: 0, imgs: [], bx: 0, seen: false, max: 0, pain: 0 };
  const inp = { push: 0, ud: 0, lr: 0, tq: 0, air: 0, water: 0, suck: 0 };
  const T = new THREE.Vector3(), N0 = new THREE.Vector3(), B0 = new THREE.Vector3(), D = new THREE.Vector3(), UP = new THREE.Vector3(), base = new THREE.Vector3(), tipP = new THREE.Vector3();
  const frameAt = s => { const u = U(s), i = Math.round(u * RINGS); curve.getPointAt(u, base); T.copy(curve.getTangentAt(u)); N0.copy(frames.normals[i]); B0.copy(frames.binormals[i]); };
  const pose = () => {
    frameAt(S.tip);
    const q = new THREE.Quaternion().setFromAxisAngle(T, S.tq); N0.applyQuaternion(q); B0.applyQuaternion(q);
    const a = THREE.MathUtils.degToRad(S.ud), b = THREE.MathUtils.degToRad(S.lr);
    D.copy(T).applyAxisAngle(B0, a); UP.copy(N0).applyAxisAngle(B0, a);   // up/down bends toward N
    const q2 = new THREE.Quaternion().setFromAxisAngle(UP, -b); D.applyQuaternion(q2);
    const bl = 2.6 * K, mid = T.clone().add(D).normalize();
    tipP.copy(base).addScaledVector(mid, bl * Math.min(1, 0.4 + 0.6 * Math.cos(Math.min(Math.abs(a), Math.PI) / 2)));
    // keep the tip inside the lumen: closer than the wall = red-out
    const off = tipP.clone().sub(base), lat = off.clone().addScaledVector(T, -off.dot(T)), R = radAt(S.tip) * (0.55 + 0.6 * S.air) * K * 0.86;
    let contact = 0;
    if (lat.length() > R) { contact = (lat.length() - R) / K; tipP.addScaledVector(lat.normalize(), -(contact * K)); }
    cam.position.copy(tipP); cam.up.copy(UP); cam.lookAt(tipP.clone().add(D));
    return contact;
  };

  // ---------- input ----------
  // knobs: drag around the wheel (angle) or up/down on it
  const svgPt = e => { const r = $('ctrlSvg').getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 320 - 232, (e.clientY - r.top) / r.height * 380 - 108]; };
  const wheel = (el, key, gain) => { let a0 = null; el.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); a0 = Math.atan2(...svgPt(e).reverse()); el.setPointerCapture(e.pointerId); };
    el.onpointermove = e => { if (a0 == null) return; const a = Math.atan2(...svgPt(e).reverse()); let d = a - a0; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; S[key] += d * 57.3 * gain; a0 = a; };
    el.onpointerup = el.onpointercancel = () => (a0 = null); };
  wheel($('kUD'), 'ud', 1.4); wheel($('kLR'), 'lr', 1.4);
  const aw = $('vAW');
  aw.onpointerdown = e => { e.preventDefault(); if (e.pointerType === 'mouse' ? e.shiftKey || e.button === 2 : (e.pressure > 0.6)) inp.water = 1; else inp.air = 1; aw.classList.add(inp.water ? 'water' : 'on'); };
  aw.ondblclick = e => e.preventDefault();
  let awT = 0; aw.addEventListener('pointerdown', () => { awT = setTimeout(() => { if (inp.air) { inp.air = 0; inp.water = 1; aw.classList.add('water'); } }, 700); });
  aw.onpointerup = aw.onpointerleave = aw.onpointercancel = () => { clearTimeout(awT); inp.air = inp.water = 0; aw.classList.remove('on', 'water'); };
  aw.oncontextmenu = e => e.preventDefault();
  const su = $('vSU');
  su.onpointerdown = e => { e.preventDefault(); inp.suck = 1; su.classList.add('on'); };
  su.onpointerup = su.onpointerleave = su.onpointercancel = () => { inp.suck = 0; su.classList.remove('on'); };
  const tube = $('scTube'); let tp = null;
  tube.onpointerdown = e => { tp = [e.clientX, e.clientY]; tube.setPointerCapture(e.pointerId); e.preventDefault(); };
  tube.onpointermove = e => { if (!tp) return; drive((tp[1] - e.clientY) * 0.045, (e.clientX - tp[0]) * 0.01); tp = [e.clientX, e.clientY]; };
  tube.onpointerup = tube.onpointercancel = () => (tp = null);
  const keys = {};
  const kd = e => { if (['ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault(); keys[e.code] = 1; if (e.code === 'KeyP') snap(); };
  const ku = e => { keys[e.code] = 0; };
  addEventListener('keydown', kd); addEventListener('keyup', ku);

  // push / twist: the tip only follows when it points down the lumen; otherwise the shaft loops
  let lastPush = 0;
  function drive(dL, dT) {
    S.tq += dT;
    if (!dL) return;
    lastPush = now();
    if (dL < 0) {                                        // pulling: straighten the loop first
      const take = Math.min(S.loop, -dL * 1.5); S.loop -= take; const rest = -dL - take / 1.5;
      S.L = Math.max(0, S.L + dL); S.tip = Math.max(0, S.tip - Math.max(0, rest)); return;
    }
    S.L += dL;
    frameAt(Math.min(A.len, S.tip + 2.5)); const ahead = T.clone();
    const align = D.dot(ahead);                           // 1 = looking straight down the lumen
    const pylClosed = reg(S.tip + 1.2)[4] === 'pylorus' && pyl < 0.55;
    let follow = align > 0.82 ? 1 : align > 0.5 ? (align - 0.5) / 0.32 : 0;
    if (pylClosed) follow *= 0.08;
    if (kind === 'colon' && reg(S.tip)[4] !== 'valves') follow *= 0.85;   // a little looping in the colon is normal
    const adv = dL * follow; S.tip = Math.min(A.len, S.tip + adv); S.loop += dL - adv;
    if (follow < 0.5) S.red = Math.min(1, S.red + 0.12);
  }

  // gamepad
  const pad = () => {
    const g = navigator.getGamepads ? [...navigator.getGamepads()].find(Boolean) : null; if (!g) return;
    const dz = v => (Math.abs(v) < 0.15 ? 0 : v);
    inp.ud = -dz(g.axes[1]); inp.lr = dz(g.axes[0]); inp.push = -dz(g.axes[3] ?? 0); inp.tq = dz(g.axes[2] ?? 0);
    const b = i => g.buttons[i] && g.buttons[i].pressed;
    inp.air = b(0) ? 1 : inp.air; inp.water = b(1) ? 1 : inp.water; inp.suck = b(2) ? 1 : inp.suck;
    if (b(5) && !pad.snap) snap(); pad.snap = b(5); if (b(4) && !pad.bx) biopsy(); pad.bx = b(4);
  };

  // ---------- photo / biopsy ----------
  let inView = false, bxT = 0;
  function snap() {
    renderer.render(postScene, postCam);
    const t = document.createElement('canvas'), w = cv.width, h = cv.height, s = Math.min(w, h), k = Math.min(1, 480 / s);
    t.width = t.height = s * k; t.getContext('2d').drawImage(cv, (w - s) / 2, (h - s) / 2, s, s, 0, 0, t.width, t.height);
    S.imgs.push(t.toDataURL('image/jpeg', 0.82)); beep(1300, 0.05);
    $('scTh').innerHTML = S.imgs.map(u => `<img src="${u}">`).join(''); if (inView) S.seen = true;
  }
  function biopsy() {
    if (bxT > 0) return; bxT = 1.6; fx.visible = true; beep(320, 0.08, 0.08, 'square');
    setTimeout(() => { if (inView) { S.bx++; env.toast(`Biopsy ${S.bx} taken`); } else env.toast('The forceps closed on normal lining. Bring the lesion to the middle first.'); }, 900);
  }
  $('scSnap').onclick = snap; $('scBx').onclick = biopsy;

  // insertion tube: glossy black shaft with the printed depth scale, as on the real scope
  const tc = $('scTube');
  function drawTube() {
    const d = devicePixelRatio || 1, W = tc.clientWidth * d, H = tc.clientHeight * d; if (tc.width !== W) { tc.width = W; tc.height = H; }
    const g = tc.getContext('2d'); g.clearRect(0, 0, W, H);
    const x0 = W * 0.36, w = W * 0.28, pxcm = 14 * d;
    const gr = g.createLinearGradient(x0, 0, x0 + w, 0); gr.addColorStop(0, '#050607'); gr.addColorStop(0.3, '#3b4044'); gr.addColorStop(0.45, '#7a8186'); gr.addColorStop(0.6, '#24282b'); gr.addColorStop(1, '#050607');
    g.fillStyle = gr; g.fillRect(x0, 0, w, H);
    g.save(); g.beginPath(); g.rect(x0, 0, w, H); g.clip();
    const tw = Math.sin(S.tq) * w * 0.25;
    for (let cm = Math.floor(S.L - H / pxcm / 2) - 1; cm < S.L + H / pxcm / 2 + 1; cm++) {
      if (cm < 0) continue; const y = H / 2 + (cm - S.L) * pxcm;
      g.fillStyle = 'rgba(235,238,235,.85)';
      if (cm % 5 === 0) g.fillRect(x0 + w * 0.15 + tw, y, w * 0.7, 2 * d); else g.fillRect(x0 + w * 0.4 + tw, y, w * 0.2, 1 * d);
      if (cm % 10 === 0) { g.font = `${11 * d}px "DIN Alternate",sans-serif`; g.textAlign = 'center'; g.fillText(cm, x0 + w / 2 + tw, y - 4 * d); }
    }
    g.restore();
    g.fillStyle = 'rgba(28,111,102,.9)'; g.fillRect(x0 - 10 * d, H / 2 - d, w + 20 * d, 2 * d);   // mouth-guard / anus reference line
    g.fillStyle = '#5b6765'; g.font = `${11 * d}px -apple-system,"PingFang SC",sans-serif`; g.textAlign = 'left'; g.fillText(kind === 'egd' ? 'Bite block' : 'Anus', x0 + w + 14 * d, H / 2 + 4 * d);
  }
  // ---------- loop ----------
  let raf = 0, last = now(), msgT = 0;
  const step = $('scStep');
  const lesProj = new THREE.Vector3();
  const loop = () => {
    const t = now(), dt = Math.min(0.05, t - last); last = t;
    pad();
    const kb = (a, b) => (keys[a] ? 1 : 0) - (keys[b] ? 1 : 0);
    S.ud += (inp.ud + kb('KeyW', 'KeyS')) * dt * 90; S.lr += (inp.lr + kb('KeyD', 'KeyA')) * dt * 70;
    S.ud = clamp(S.ud, -A.bendDown, A.bendUp); S.lr = clamp(S.lr, -A.bendLR, A.bendLR);
    const push = inp.push + kb('ArrowUp', 'ArrowDown'), tq = inp.tq + kb('KeyE', 'KeyQ');
    if (push || tq) drive(push * dt * 8, tq * dt * 1.2);
    const air = inp.air || keys.Space, water = inp.water || keys.ShiftLeft || keys.ShiftRight, suck = inp.suck || keys.KeyC;
    if (air) S.air = Math.min(1, S.air + dt * 0.35); if (suck) { S.air = Math.max(0.15, S.air - dt * 0.5); S.fluid = Math.max(0, S.fluid - dt * 0.4); }
    if (water) { S.wash = 1; S.fluid = Math.min(1, S.fluid + dt * 0.2); }
    S.air = Math.max(0.2, S.air - dt * 0.012); S.wash = Math.max(0, S.wash - dt * 1.4);
    pyl = 0.35 + 0.3 * Math.sin(t * 0.9) ** 2 + (S.air > 0.7 ? 0.2 : 0);                  // pylorus opens and closes
    if (Math.abs(S.air - builtAir) > 0.02 || reg(S.tip + 1)[4] === 'pylorus' || reg(S.tip)[4] === 'pylorus') { build(S.air); builtAir = S.air; placeLesion(S.air); }
    if (Math.abs((buildShaft.s || 0) - S.tip) > 1.5) { buildShaft(S.tip); buildShaft.s = S.tip; }
    const contact = pose();
    S.red = clamp(Math.max(S.red - dt * 1.8, contact * 0.9), 0, 1);
    S.max = Math.max(S.max, S.tip); S.pain = S.loop > (kind === 'colon' ? 18 : 8) ? 1 : 0;
    if (bxT > 0) { bxT -= dt; const u = 1.6 - bxT; const ext = u < 0.5 ? u / 0.5 * 1.6 : u < 1.1 ? 1.6 : Math.max(0, (1.6 - u) / 0.5 * 1.6);
      setForceps(ext, u > 0.45 && u < 0.85 ? 1 : 0); fx.visible = bxT > 0; }
    // lesion in view?
    inView = false;
    if (lesMesh) { lesProj.copy(lesMesh.position).project(cam); const d = cam.position.distanceTo(lesMesh.position) / K; inView = lesProj.z < 1 && Math.hypot(lesProj.x, lesProj.y) < 0.5 && d < 7 && S.red < 0.4; }
    // render
    renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null);
    post.material.uniforms.red.value = S.red; post.material.uniforms.wash.value = S.wash;
    renderer.render(postScene, postCam);
    // knobs + read-outs
    $('rUD').setAttribute('transform', `rotate(${-S.ud * 0.6})`); $('rLR').setAttribute('transform', `rotate(${S.lr * 0.8})`);
    drawTube();
    $('vUD').textContent = `${S.ud >= 0 ? 'Up' : 'Down'} ${Math.abs(Math.round(S.ud))}°`; $('vLR').textContent = `${S.lr >= 0 ? 'Right' : 'Left'} ${Math.abs(Math.round(S.lr))}°`;
    $('scD').textContent = `${Math.round(S.L)} cm`; $('scPos').textContent = reg(S.tip)[1];
    $('scOsd').innerHTML = `${p.name}<br>${new Date().toLocaleTimeString()}<br>${Math.round(S.L)} cm${S.air > 0.75 ? '<br>AIR' : ''}`;
    const r = reg(S.tip + 1.5)[4];
    const hint = S.pain ? 'The patient is uncomfortable: the scope is looping. Pull back a little to straighten it, then push again.'
      : S.red > 0.5 ? 'Red-out: the tip is against the wall. Pull back slightly and steer with the knobs toward the dark opening.'
      : S.air < 0.32 ? 'The lumen has collapsed. Cover the air valve to inflate.'
      : r === 'pylorus' ? 'Pylorus ahead. Centre it in the picture, wait for it to open, then push gently.'
      : inView ? 'Abnormality in view. Take a photo, then biopsy it.'
      : S.tip < 1 ? 'Push the insertion tube in. Keep the dark opening in the middle of the picture with the two knobs.'
      : 'Keep the dark opening in the middle and push in. Twist the tube to turn the picture.';
    if (t - msgT > 0.4) { step.textContent = hint; msgT = t; }
    $('scMsg').textContent = inView ? 'Lesion in view' : '';
    raf = requestAnimationFrame(loop);
  };
  $('scSend').onclick = () => env.done({ imgs: S.imgs, tech: `${kind === 'egd' ? 'Gastroscopy' : 'Colonoscopy'} · reached ${reg(S.max)[1]} (${Math.round(S.L)} cm inserted) · ${S.imgs.length} photo(s) · ${S.bx} biopsy(ies)${lesion ? (S.seen ? ' · lesion photographed' : ' · lesion NOT documented') : ''}` });
  env.cleanup(() => { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('keydown', kd); removeEventListener('keyup', ku); renderer.dispose(); rt.dispose(); });
  build(S.air); builtAir = S.air; placeLesion(S.air);
  raf = requestAnimationFrame(loop);
}
