// Venipuncture (evacuated-tube system) in 3D: right arm, palm up, antecubital fossa toward the camera.
// Follows the standard sequence: identify, hand hygiene and gloves, tourniquet 7–10 cm above the site,
// palpate, clean and let dry, anchor, insert bevel up at 15–30°, fill tubes in the order of draw,
// invert, release the tourniquet before the needle comes out, shield and sharps bin, pressure, label.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// order of draw (CLSI GP41) and the number of gentle inversions for each additive
const TUBES = {
  blue:     { name: 'Light blue (sodium citrate)', short: 'Citrate', cap: '#6fb3e8', inv: 4, for: 'Clotting (PT/INR, APTT)' },
  gold:     { name: 'Gold (serum separator)', short: 'SST', cap: '#e0b020', inv: 5, for: 'Chemistry (U&E, LFT, CRP)' },
  green:    { name: 'Green (lithium heparin)', short: 'Heparin', cap: '#3a9a5a', inv: 8, for: 'Plasma chemistry' },
  lavender: { name: 'Lavender (EDTA)', short: 'EDTA', cap: '#9b7bd6', inv: 8, for: 'Full blood count' },
  grey:     { name: 'Grey (fluoride oxalate)', short: 'Fluoride', cap: '#8f979c', inv: 8, for: 'Glucose, lactate' },
};
const ORDER = ['blue', 'gold', 'green', 'lavender', 'grey'];
const NEEDLES = { 21: { c: '#2f9e5b', ok: true }, 23: { c: '#3f7fd0', ok: true }, 18: { c: '#e58fb0', ok: false } };

// arm geometry: x along the arm (wrist −16 → shoulder +18), elbow crease at x = 0
const R = x => x < 0 ? 2.35 + 1.0 * smooth(-16, -1.5, x) : 3.35 + 0.35 * smooth(0, 16, x);
const SY = 0.84, SZ = 1.12;                         // the arm is wider than it is deep
const VEINS = {
  cephalic: { name: 'cephalic vein', pts: x => 2.35 + 0.05 * x, x0: -16, x1: 18, ok: 'Acceptable second choice: lateral, a little harder to anchor.' },
  basilic: { name: 'basilic vein', pts: x => -2.2 - 0.04 * x, x0: -16, x1: 18, ok: 'Last choice: the brachial artery and median nerve lie close to it.' },
  median: { name: 'median cubital vein', pts: x => 2.1 - (x + 3.5) / 7 * 4.1, x0: -3.5, x1: 3.5, ok: 'First choice: large, well anchored, away from nerves.' },
};
const BOT = 3.7 * SY;                               // every cross-section rests on the pad
const OY = x => R(x) * SY - BOT;
const DEPTH = { top: 0.22, bot: 0.52 };             // vein lumen under the skin (cm)

export function runVenipuncture({ p, o }, ctx) {
  const want = o.part === 'cbc' ? ['lavender'] : ['blue', 'gold', 'lavender'];
  const S = {
    step: 0, asked: false, idOk: false, hyg: false, gloves: false, tqX: null, tqT: 0, fist: false, vein: null, palpT: 0,
    clean: 0, wet: 0, gauge: null, capOff: false, bevelUp: true, anchor: false, angle: 30, entry: null, L: 0, inVein: false, through: false,
    attempts: 0, tubeIn: null, fill: {}, invert: {}, drawn: [], released: false, withdrawn: false, shield: false, sharps: false,
    press: 0, labelled: false, hema: 0, flags: [], good: [], t: 0, startT: performance.now(),
  };
  const flag = (t, kind = 'bad') => { if (!S.flags.some(f => f.t === t)) S.flags.push({ t, kind }); };

  ctx.head('Venepuncture', `${p.name} · ${o.label}`);
  ctx.main.innerHTML = `<div class="vp">
    <div class="vpview"><canvas id="vpC"></canvas><div class="vposd" id="vpOsd"></div><div class="vpmsg" id="vpMsg"></div></div>
    <div class="vppanel allow-scroll"><ol class="vpsteps" id="vpSteps"></ol><div class="vpcur" id="vpCur"></div></div></div>`;
  const $ = id => document.getElementById(id);
  const canvas = $('vpC');

  // ---------------- renderer / scene ----------------
  const LOW = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(LOW ? 1 : Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x1d2427);
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;
  scene.add(new THREE.HemisphereLight(0xf0f4ff, 0x2a211c, 0.25));
  const key = new THREE.SpotLight(0xfff4e8, 900, 120, 0.55, 0.6, 1.4); key.position.set(-14, 34, 20); key.castShadow = true;
  key.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048); key.shadow.bias = -0.0004; key.shadow.radius = 5; scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xcfe0ff, 0.6); rim.position.set(18, 10, -20); scene.add(rim);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 200);
  const camHome = new THREE.Vector3(-1.5, 30, 26), camLook = new THREE.Vector3(1, 0, 0.4);
  camera.position.copy(camHome); camera.lookAt(camLook);

  // ---------------- arm mesh ----------------
  const NX = LOW ? 140 : 220, NT = LOW ? 72 : 120, X0 = -16, X1 = 18;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((NX + 1) * (NT + 1) * 3), uv = new Float32Array((NX + 1) * (NT + 1) * 2), idx = [];
  const base = [];  // per vertex: x, theta, vein weight, top factor
  for (let i = 0; i <= NX; i++) for (let j = 0; j <= NT; j++) {
    const x = X0 + (X1 - X0) * i / NX, th = -Math.PI + 2 * Math.PI * j / NT, k = i * (NT + 1) + j;
    uv[k * 2] = i / NX; uv[k * 2 + 1] = j / NT;
    const zTop = R(x) * SZ * Math.sin(th);
    let w = 0, which = null;
    for (const key in VEINS) { const v = VEINS[key]; if (x < v.x0 - 0.5 || x > v.x1 + 0.5) continue; const d = Math.abs(zTop - v.pts(x)); const ww = Math.exp(-d * d / 0.08) * smooth(v.x0 - 0.6, v.x0 + 0.6, x) * (1 - smooth(v.x1 - 0.6, v.x1 + 0.6, x)); if (ww > w) { w = ww; which = key; } }
    base.push({ x, th, w: w * Math.max(0, Math.cos(th)), which });
  }
  for (let i = 0; i < NX; i++) for (let j = 0; j < NT; j++) { const a = i * (NT + 1) + j, b = a + NT + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  geo.setIndex(idx); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

  // skin colour texture: drawn on a canvas in (x, theta), redrawn when the veins fill or bruise appears
  const TW = 1024, TH = 512, tc = document.createElement('canvas'); tc.width = TW; tc.height = TH; const tg = tc.getContext('2d');
  const noise = document.createElement('canvas'); noise.width = TW; noise.height = TH; { const ng = noise.getContext('2d'); const id = ng.createImageData(TW, TH);
    for (let i = 0; i < TW * TH; i++) { const n = (Math.random() - 0.5) * 18; id.data[i * 4] = 128 + n; id.data[i * 4 + 1] = 128 + n * 0.8; id.data[i * 4 + 2] = 128 + n * 0.7; id.data[i * 4 + 3] = 255; } ng.putImageData(id, 0, 0); }
  const toUV = (x, z) => { const r = R(x) * SZ; return [(x - X0) / (X1 - X0) * TW, (Math.asin(clamp(z / r, -1, 1)) + Math.PI) / (2 * Math.PI) * TH]; };
  const skinTex = new THREE.CanvasTexture(tc); skinTex.colorSpace = THREE.SRGBColorSpace; skinTex.anisotropy = 4;
  // fine bump for pores / creases
  const bc = document.createElement('canvas'); bc.width = 512; bc.height = 256; { const g = bc.getContext('2d'); g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.25})`; g.fillRect(Math.random() * 512, Math.random() * 256, 1.2, 1.2); }
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 1.2; for (let k = 0; k < 4; k++) { const x = (0 - X0) / (X1 - X0) * 512 + (k - 1.5) * 2.5; g.beginPath(); g.moveTo(x, 70); g.bezierCurveTo(x + 3, 110, x - 3, 150, x + 1, 190); g.stroke(); } }
  const bumpTex = new THREE.CanvasTexture(bc);
  const skin = new THREE.MeshPhysicalMaterial({ map: skinTex, bumpMap: bumpTex, bumpScale: 0.6, roughness: 0.55, sheen: 0.5, sheenColor: new THREE.Color(0xffc9b0), sheenRoughness: 0.55, clearcoat: 0, clearcoatRoughness: 0.15 });
  const arm = new THREE.Mesh(geo, skin); arm.castShadow = arm.receiveShadow = true; scene.add(arm);
  // hand (closed, palm up) and shoulder end are simple rounded caps
  const hand = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), skin); hand.scale.set(3.6, 1.6, 2.7); hand.position.set(X0 - 2.6, OY(X0) - 0.3, 0.2); hand.castShadow = true; scene.add(hand);
  // underpad on the armrest
  const pc = document.createElement('canvas'); pc.width = pc.height = 256; { const g = pc.getContext('2d'); g.fillStyle = '#7fa6c9'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(255,255,255,.18)'; for (let i = 0; i < 256; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 40, 256); g.stroke(); } for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); } }
  const padTex = new THREE.CanvasTexture(pc); padTex.wrapS = padTex.wrapT = THREE.RepeatWrapping; padTex.repeat.set(3, 2); padTex.colorSpace = THREE.SRGBColorSpace;
  const pad = new THREE.Mesh(new THREE.PlaneGeometry(60, 30, 30, 15), new THREE.MeshPhysicalMaterial({ map: padTex, roughness: 0.9, sheen: 0.4, sheenColor: new THREE.Color(0xdde9f5) }));
  { const P = pad.geometry.attributes.position; for (let i = 0; i < P.count; i++) P.setZ(i, -0.25 + Math.sin(P.getX(i) * 0.4) * 0.12 + Math.cos(P.getY(i) * 0.5) * 0.1 + 0.0); pad.geometry.computeVertexNormals(); }
  pad.rotation.x = -Math.PI / 2; pad.position.y = -BOT - 0.02; pad.receiveShadow = true; scene.add(pad);
  const rest = new THREE.Mesh(new THREE.BoxGeometry(70, 4, 34), new THREE.MeshStandardMaterial({ color: 0x3b4246, roughness: 0.6 })); rest.position.y = pad.position.y - 2.6; rest.receiveShadow = true; scene.add(rest);

  // tourniquet: a flat latex-free band around the upper arm, tied with a loop on top
  const tqMat = new THREE.MeshPhysicalMaterial({ color: 0x3f86d6, roughness: 0.45, clearcoat: 0.3, side: THREE.DoubleSide });
  const tq = new THREE.Group(); scene.add(tq); tq.visible = false;
  { const band = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 2.4, 64, 1, true), tqMat); band.rotation.z = Math.PI / 2; band.castShadow = true; tq.add(band); tq.userData.band = band;
    const tail = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.06, 4.5), tqMat); tail.position.set(0.2, 0, 0); tail.rotation.set(0.5, 0.25, 0); tail.castShadow = true; tq.add(tail); tq.userData.tail = tail;
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.18, 8, 24), tqMat); loop.scale.set(1, 1, 0.4); loop.rotation.x = Math.PI / 2; tq.add(loop); tq.userData.loop = loop; }

  // needle + holder (evacuated tube system)
  const steel = new THREE.MeshStandardMaterial({ color: 0xe4e8eb, metalness: 1, roughness: 0.18 });
  const clear = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.06, transmission: 0.92, thickness: 0.3, ior: 1.45, transparent: true, opacity: 0.6 });
  const nd = new THREE.Group(); scene.add(nd); nd.visible = false;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.041, 0.041, 3.8, 10), steel); shaft.rotation.z = Math.PI / 2; shaft.position.x = -1.9; nd.add(shaft);
  const bevel = new THREE.Mesh(new THREE.ConeGeometry(0.041, 0.22, 10), steel); bevel.rotation.z = -Math.PI / 2; bevel.position.x = 0.05; nd.add(bevel);
  const hubMat = new THREE.MeshPhysicalMaterial({ color: 0x2f9e5b, roughness: 0.3, clearcoat: 0.6 });
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 1.1, 18), hubMat); hub.rotation.z = Math.PI / 2; hub.position.x = -4.3; nd.add(hub);
  const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.82, 5.2, 32, 1, true), clear); holder.rotation.z = Math.PI / 2; holder.position.x = -7.4; nd.add(holder);
  const flange = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.5, 3.2), clear); flange.position.x = -10; nd.add(flange);
  const shield = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.35, 0.3), new THREE.MeshStandardMaterial({ color: 0xf06a8a, roughness: 0.5 })); shield.position.set(-3.4, 0.35, 0); nd.add(shield);
  const tubeG = new THREE.Group(); nd.add(tubeG); tubeG.visible = false;
  const tubeBody = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 7.5, 24, 1, true), clear); tubeBody.rotation.z = Math.PI / 2; tubeBody.position.x = -9.2; tubeG.add(tubeBody);
  const blood = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 1, 24), new THREE.MeshPhysicalMaterial({ color: 0x5a0610, roughness: 0.2, clearcoat: 1 })); blood.rotation.z = Math.PI / 2; tubeG.add(blood);
  const capMat = new THREE.MeshPhysicalMaterial({ color: 0x9b7bd6, roughness: 0.4, clearcoat: 0.5 });
  const capM = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.5, 24), capMat); capM.rotation.z = Math.PI / 2; capM.position.x = -13.6; tubeG.add(capM);
  nd.traverse(m => { if (m.isMesh) m.castShadow = true; });
  const gauze = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.22, 2.4, 6, 1, 6), new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.95 })); gauze.visible = false; gauze.castShadow = true; scene.add(gauze);
  const finger = new THREE.Mesh(new THREE.SphereGeometry(0.7, 20, 14), new THREE.MeshPhysicalMaterial({ color: 0xe9eef2, roughness: 0.35, clearcoat: 0.4 })); finger.scale.set(1, 0.6, 1.3); finger.visible = false; finger.castShadow = true; scene.add(finger);
  const swab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 1.8), new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.9 })); swab.visible = false; swab.castShadow = true; scene.add(swab);

  // ---------------- surface helpers ----------------
  let fill = 0, tqLevel = 0;   // vein distension 0..1
  const surfY = (x, z) => { const r = R(x); const s = clamp(z / (r * SZ), -1, 1); return OY(x) + r * SY * Math.cos(Math.asin(s)); };
  function rebuild() {
    for (let k = 0; k < base.length; k++) {
      const b = base[k]; let r = R(b.x);
      r -= 0.14 * Math.exp(-b.x * b.x / 0.9) * Math.max(0, Math.cos(b.th));          // elbow crease
      r += b.w * (0.05 + 0.13 * fill);                                                   // veins stand out under the tourniquet
      if (S.hema > 0 && S.entry) { const z = R(b.x) * SZ * Math.sin(b.th), d2 = (b.x - S.entry.x) ** 2 + (z - S.entry.z) ** 2; r += S.hema * 0.45 * Math.exp(-d2 / 1.4) * Math.max(0, Math.cos(b.th)); }
      pos[k * 3] = b.x; pos[k * 3 + 1] = OY(b.x) + r * SY * Math.cos(b.th); pos[k * 3 + 2] = r * SZ * Math.sin(b.th);
    }
    geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
  }
  function paint() {
    tg.fillStyle = '#d99c7d'; tg.fillRect(0, 0, TW, TH);
    // paler, slightly yellow volar skin on top, more pigment toward the sides
    const gr = tg.createLinearGradient(0, 0, 0, TH); gr.addColorStop(0, 'rgba(150,90,60,.35)'); gr.addColorStop(0.32, 'rgba(255,214,190,.0)'); gr.addColorStop(0.5, 'rgba(255,224,204,.35)'); gr.addColorStop(0.68, 'rgba(255,214,190,0)'); gr.addColorStop(1, 'rgba(150,90,60,.35)');
    tg.fillStyle = gr; tg.fillRect(0, 0, TW, TH);
    tg.globalAlpha = 0.5; tg.drawImage(noise, 0, 0); tg.globalAlpha = 1;
    // subtle redness in the crease
    const [cx] = toUV(0, 0); const rg = tg.createRadialGradient(cx, TH / 2, 4, cx, TH / 2, 90); rg.addColorStop(0, 'rgba(190,80,70,.18)'); rg.addColorStop(1, 'rgba(190,80,70,0)'); tg.fillStyle = rg; tg.fillRect(cx - 100, 0, 200, TH);
    // veins: blue-green through the skin, darker and wider when distended
    tg.lineCap = 'round'; tg.filter = 'blur(3px)';
    for (const key in VEINS) { const v = VEINS[key]; tg.strokeStyle = `rgba(70,105,135,${0.2 + 0.3 * fill})`; tg.lineWidth = key === 'median' ? 11 + 6 * fill : 9 + 5 * fill;
      tg.beginPath(); for (let x = v.x0; x <= v.x1; x += 0.25) { const [u, w] = toUV(x, v.pts(x)); x === v.x0 ? tg.moveTo(u, w) : tg.lineTo(u, w); } tg.stroke(); }
    tg.filter = 'none';
    // cleaned area (alcohol leaves it slightly pale and shiny while wet)
    if (S.vein && S.clean > 0) { const [u, w] = toUV(S.site.x, S.site.z); tg.fillStyle = `rgba(255,240,230,${0.12 * Math.min(1, S.clean)})`; tg.beginPath(); tg.ellipse(u, w, 70, 60, 0, 0, 7); tg.fill(); }
    // bruise
    if (S.hema > 0.02 && S.entry) { const [u, w] = toUV(S.entry.x, S.entry.z); const g2 = tg.createRadialGradient(u, w, 2, u, w, 26 + 60 * S.hema); g2.addColorStop(0, `rgba(80,20,60,${0.55 * S.hema + 0.2})`); g2.addColorStop(1, 'rgba(80,20,60,0)'); tg.fillStyle = g2; tg.beginPath(); tg.arc(u, w, 30 + 60 * S.hema, 0, 7); tg.fill(); }
    // puncture point
    if (S.entry && S.attempts) { const [u, w] = toUV(S.entry.x, S.entry.z); tg.fillStyle = 'rgba(110,10,20,.8)'; tg.beginPath(); tg.arc(u, w, 2.2, 0, 7); tg.fill(); }
    skinTex.needsUpdate = true;
  }
  let lastFill = -1, lastHema = -1;
  rebuild(); paint();

  // ---------------- picking ----------------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const hitArm = e => { const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, camera); const h = ray.intersectObject(arm)[0]; return h ? h.point : null; };
  const veinAt = (x, z) => { let best = null; for (const k in VEINS) { const v = VEINS[k]; if (x < v.x0 || x > v.x1) continue; const d = Math.abs(z - v.pts(x)); if (d < 0.55 && (!best || d < best.d)) best = { k, d }; } return best; };

  // ---------------- UI ----------------
  const STEPS = ['Identify the patient', 'Hand hygiene and gloves', 'Apply the tourniquet', 'Palpate and choose a vein', 'Clean the site and let it dry', 'Prepare the needle', 'Insert the needle', 'Fill the tubes in the order of draw', 'Release the tourniquet', 'Withdraw, shield and dispose', 'Apply pressure', 'Label at the bedside'];
  const msg = (t, kind = '') => { const m = $('vpMsg'); m.textContent = t; m.className = 'vpmsg show ' + kind; clearTimeout(msg.tm); msg.tm = setTimeout(() => m.classList.remove('show'), 4200); };
  const btn = (id, label, cls = '') => `<button class="vpb ${cls}" id="${id}">${label}</button>`;
  function render() {
    $('vpSteps').innerHTML = STEPS.map((s, i) => `<li class="${i < S.step ? 'done' : i === S.step ? 'cur' : ''}">${s}</li>`).join('');
    const c = $('vpCur'); let h = '';
    const st = S.step;
    if (st === 0) h = `<h4>Identify the patient</h4><p>Use two identifiers. Ask the patient to state them; never read them out for the patient to agree to.</p>
      <div class="band"><b>${p.name}</b><span>DOB ${p.dob || '14/03/2002'} · MRN ${p.id}</span></div><div class="form"><small>Request form</small><b>${p.name}</b><span>DOB ${p.dob || '14/03/2002'} · ${p.id}</span><span>${want.map(k => TUBES[k].for).join(' · ')}</span></div>
      ${S.asked ? `<p class="said">"${p.name}, born ${p.dob || '14 March 2002'}."</p>` : btn('vAsk', 'Ask for full name and date of birth')}${S.asked ? btn('vId', 'Wristband and form match', 'pri') : ''}`;
    else if (st === 1) h = `<h4>Hand hygiene and gloves</h4><p>Alcohol rub, then non-sterile gloves.</p>${btn('vHyg', S.hyg ? 'Hands rubbed ✓' : 'Alcohol hand rub (20–30 s)', S.hyg ? 'ok' : '')}${btn('vGlv', 'Put on gloves', S.hyg ? 'pri' : '')}`;
    else if (st === 2) h = `<h4>Apply the tourniquet</h4><p>Tap the upper arm where the tourniquet goes: 7–10 cm above the elbow crease. It must stay on for less than 1 minute.</p>
      ${btn('vFist', 'Ask the patient to pump their fist')} ${btn('vClose', 'Ask the patient to make a gentle fist')}`;
    else if (st === 3) h = `<h4>Palpate and choose a vein</h4><p>Press and hold on a vein in the antecubital fossa until you feel it bounce back. Feel, do not just look.</p>${S.vein ? `<p class="said">${VEINS[S.vein].name}: ${VEINS[S.vein].ok}</p>${btn('vUse', `Use the ${VEINS[S.vein].name}`, 'pri')}` : ''}`;
    else if (st === 4) h = `<h4>Clean the site</h4><p>70% alcohol swab: rub the site for 30 seconds, then let it air-dry completely. Do not touch it again.</p><div class="meter"><i style="width:${Math.min(100, S.clean * 100)}%"></i></div>${S.clean >= 1 ? `<p class="said">${S.wet > 0 ? `Drying… ${Math.ceil(S.wet)} s` : 'Dry ✓'}</p>` : ''}`;
    else if (st === 5) h = `<h4>Prepare the needle</h4><p>Choose the gauge, screw it into the holder and take the cap off, bevel up.</p>
      <div class="row">${Object.keys(NEEDLES).map(g => `<button class="vpb gauge ${S.gauge == g ? 'sel' : ''}" data-g="${g}"><i style="background:${NEEDLES[g].c}"></i>${g} G</button>`).join('')}</div>
      ${S.gauge ? btn('vCap', S.capOff ? 'Cap off ✓' : 'Remove the cap', S.capOff ? 'ok' : '') + btn('vBev', `Bevel ${S.bevelUp ? 'up ✓' : 'down'} (tap to turn)`) + (S.capOff ? btn('vReady', 'Ready to insert', 'pri') : '') : ''}`;
    else if (st === 6) h = `<h4>Insert the needle</h4><p>Anchor the vein with your thumb 3–5 cm below the site. Tap the skin where you will enter, set the angle, then drag up (or ↑) to advance smoothly. Stop when you are in the vein.</p>
      ${btn('vAnc', S.anchor ? 'Thumb anchoring the skin ✓' : 'Anchor the skin with your thumb', S.anchor ? 'ok' : '')}
      <label class="ang">Angle <input type="range" id="vAng" min="5" max="45" value="${S.angle}"><b id="vAngV">${S.angle}°</b></label>
      <div class="meter depth"><i id="vDep" style="width:0%"></i><span>depth</span></div>${S.entry ? btn('vPull', 'Pull back out') : ''}`;
    else if (st === 7) { h = `<h4>Fill the tubes in the order of draw</h4><p>Push each tube onto the holder; the vacuum fills it. Remove it when full and invert it gently. Requested: ${want.map(k => TUBES[k].short).join(', ')}.</p><div class="tubes2">${ORDER.map(k => {
        const f = S.fill[k] || 0, inv = S.invert[k] || 0;
        return `<div class="tb ${S.tubeIn === k ? 'in' : ''}"><button class="tbtn" data-t="${k}" ${S.tubeIn || f >= 1 ? 'disabled' : ''}><i style="background:${TUBES[k].cap}"></i><span>${TUBES[k].name}</span><em>${TUBES[k].for}</em><u style="width:${f * 100}%"></u></button>${f >= 1 && S.tubeIn !== k ? `<button class="vpb inv" data-i="${k}">${inv >= TUBES[k].inv ? 'Inverted ✓' : `Invert (${inv}/${TUBES[k].inv})`}</button>` : ''}</div>`; }).join('')}</div>${btn('vDone7', 'All requested tubes drawn', want.every(k => (S.fill[k] || 0) >= 1) ? 'pri' : '')}`; }
    else if (st === 8) h = `<h4>Release the tourniquet</h4><p>Release it while the needle is still in the vein, before you pull the needle out.</p>${btn('vRel', 'Release the tourniquet', 'pri')}${btn('vOut', 'Pull the needle out')}`;
    else if (st === 9) h = `<h4>Withdraw, shield and dispose</h4><p>Put gauze over the site, withdraw the needle in one movement, activate the safety shield and put the whole holder in the sharps bin straight away.</p>${btn('vWd', S.withdrawn ? 'Withdrawn ✓' : 'Withdraw the needle', S.withdrawn ? 'ok' : 'pri')}${S.withdrawn ? btn('vSh', S.shield ? 'Shield on ✓' : 'Activate the safety shield', S.shield ? 'ok' : 'pri') : ''}${S.shield ? btn('vBin', 'Into the sharps bin', 'pri') : ''}${S.withdrawn && !S.shield ? btn('vRecap', 'Recap the needle by hand') : ''}`;
    else if (st === 10) h = `<h4>Apply pressure</h4><p>Press and hold on the gauze for a few seconds with the arm straight. Bending the elbow causes a bruise.</p><div class="meter"><i style="width:${Math.min(100, S.press / 3 * 100)}%"></i></div>${btn('vBend', 'Ask the patient to bend the arm up')}`;
    else if (st === 11) h = `<h4>Label at the bedside</h4><p>Label every tube in front of the patient, never in advance.</p>${btn('vLab', 'Label the tubes now', 'pri')}`;
    else h = report();
    c.innerHTML = h;
    bind();
  }
  const on = (id, f) => { const e = $(id); if (e) e.onclick = () => { f(); ctx.beep(900, 0.04); render(); }; };
  function bind() {
    on('vAsk', () => { S.asked = true; });
    on('vId', () => { S.step = 1; S.good.push('Two identifiers confirmed by the patient'); });
    on('vHyg', () => { S.hyg = true; });
    on('vGlv', () => { if (!S.hyg) flag('Gloves put on without hand hygiene first'); S.gloves = true; S.step = 2; });
    on('vFist', () => { S.fist = true; flag('Fist pumping: it can falsely raise potassium. Ask for a gentle closed fist only'); msg('Fist pumping raises potassium in the sample.', 'bad'); });
    on('vClose', () => { msg('The patient makes a gentle fist.'); });
    on('vUse', () => { S.step = 4; S.site = { x: S.palpAt.x, z: S.palpAt.z }; if (S.vein !== 'median') flag(`Used the ${VEINS[S.vein].name}; the median cubital is the first choice`, 'warn'); finger.visible = false; });
    document.querySelectorAll('.gauge').forEach(b => b.onclick = () => { S.gauge = +b.dataset.g; hubMat.color.set(NEEDLES[S.gauge].c); ctx.beep(900, 0.04); render(); });
    on('vCap', () => { S.capOff = true; });
    on('vBev', () => { S.bevelUp = !S.bevelUp; });
    on('vReady', () => { if (!NEEDLES[S.gauge].ok) flag(`${S.gauge} G is for transfusion or large lines, not routine venepuncture (21 G)`, 'warn'); S.step = 6; nd.visible = true; placeNeedle(); });
    on('vAnc', () => { S.anchor = !S.anchor; });
    const ang = $('vAng'); if (ang) ang.oninput = () => { S.angle = +ang.value; $('vAngV').textContent = S.angle + '°'; placeNeedle(); };
    on('vPull', () => { S.L = 0; S.inVein = false; placeNeedle(); });
    document.querySelectorAll('.tbtn').forEach(b => b.onclick = () => pushTube(b.dataset.t));
    document.querySelectorAll('.inv').forEach(b => b.onclick = () => { const k = b.dataset.i; S.invert[k] = Math.min(TUBES[k].inv, (S.invert[k] || 0) + 1); ctx.beep(700, 0.03); render(); });
    on('vDone7', () => {
      const missing = want.filter(k => (S.fill[k] || 0) < 1); if (missing.length) { msg(`Still to draw: ${missing.map(k => TUBES[k].short).join(', ')}`, 'bad'); return; }
      if (S.tubeIn) { msg('Take the last tube off the holder first', 'bad'); return; }
      for (const k of S.drawn) if ((S.invert[k] || 0) < TUBES[k].inv) flag(`${TUBES[k].short} tube not inverted ${TUBES[k].inv} times: the sample may clot`);
      S.step = 8;
    });
    on('vRel', () => { S.released = true; tq.visible = false; S.tqDur = S.tqT; if (S.tqT > 60) flag(`Tourniquet on for ${Math.round(S.tqT)} s (over 1 minute): haemoconcentration`); S.step = 9; });
    on('vOut', () => { flag('Needle pulled out with the tourniquet still on: blood forced out of the puncture'); S.hema = Math.max(S.hema, 0.6); S.released = true; tq.visible = false; S.withdrawn = true; nd.visible = false; S.step = 9; });
    on('vWd', () => { S.withdrawn = true; nd.visible = false; gauze.visible = true; gauze.position.set(S.entry.x, surfY(S.entry.x, S.entry.z) + 0.15, S.entry.z); });
    on('vSh', () => { S.shield = true; });
    on('vRecap', () => { flag('Recapped the needle by hand: needlestick risk. Use the safety shield'); });
    on('vBin', () => { S.sharps = true; S.step = 10; });
    on('vBend', () => { flag('Arm bent at the elbow after the draw: increases bruising', 'warn'); S.hema = Math.max(S.hema, 0.25); });
    on('vLab', () => { S.labelled = true; S.step = 12; S.endT = performance.now(); });
    on('vSend', () => send());
  }

  // ---------------- needle and tubes ----------------
  const dirOf = a => new THREE.Vector3(Math.cos(a * Math.PI / 180), -Math.sin(a * Math.PI / 180), 0);
  function placeNeedle() {
    if (!S.entry) { const sx = S.site ? S.site.x - 1.6 : -2, sz = S.site ? S.site.z : 0.5; nd.position.set(sx - 1.2, surfY(sx, sz) + 1.2, sz); nd.rotation.set(0, 0, -S.angle * Math.PI / 180); return; }
    const d = dirOf(S.angle), y0 = surfY(S.entry.x, S.entry.z);
    nd.position.set(S.entry.x, y0, S.entry.z).addScaledVector(d, S.L);
    nd.rotation.set(0, 0, -S.angle * Math.PI / 180);
    const depth = S.L * Math.sin(S.angle * Math.PI / 180);
    const dep = $('vDep'); if (dep) dep.style.width = Math.min(100, depth / 0.9 * 100) + '%';
  }
  function needleTick() {
    if (S.step !== 6 || !S.entry) return;
    const d = dirOf(S.angle), tipX = S.entry.x + d.x * S.L, depth = S.L * Math.sin(S.angle * Math.PI / 180);
    let v = veinAt(tipX, S.entry.z);
    // without anchoring, the vein rolls away from the needle
    const roll = S.anchor ? 0 : 0.5;
    const lumen = v && v.d + roll < 0.3 && depth > DEPTH.top && depth < DEPTH.bot;
    if (lumen && !S.inVein) { S.inVein = true; ctx.beep(1100, 0.05); msg(`In the ${VEINS[v.k].name}. Hold the holder still and push the first tube on.`, 'good');
      if (S.angle < 12 || S.angle > 35) flag(`Entry angle ${S.angle}° (aim for 15–30°)`, 'warn'); if (!S.bevelUp) flag('Bevel down: more pain and the vein wall blocks the needle', 'warn');
      if (S.wet > 0) flag('Punctured while the alcohol was still wet: stings and can haemolyse the sample');
      S.step = 7; render(); }
    if (v && v.d + roll < 0.3 && depth >= DEPTH.bot && !S.through) { S.through = true; S.hema = Math.max(S.hema, 0.5); flag('Needle went through the back wall of the vein: haematoma'); msg('Through the vein — a haematoma is forming. Pull back.', 'bad'); }
    if (depth > 1.0 && !S.deep) { S.deep = true; flag('Probing deep under the skin: risk of nerve or arterial injury'); msg('Too deep. Pull back and re-assess.', 'bad'); }
  }
  function pushTube(k) {
    if (!S.inVein) { msg('The needle is not in the vein', 'bad'); return; }
    S.tubeIn = k; capMat.color.set(TUBES[k].cap); tubeG.visible = true;
    if (!want.includes(k)) flag(`Drew a ${TUBES[k].short} tube that was not requested`, 'warn');
    const prevIdx = Math.max(-1, ...S.drawn.map(t => ORDER.indexOf(t)));
    if (ORDER.indexOf(k) < prevIdx) flag(`Order of draw broken: ${TUBES[k].short} after ${TUBES[ORDER[prevIdx]].short} (additive carry-over)`);
    S.drawn.push(k); render();
  }

  // ---------------- pointer input ----------------
  let down = null;
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId); const hp = hitArm(e); down = { y: e.clientY, L: S.L, hp };
    if (S.step === 10) S.pressing = true;
    if (S.step === 2 && hp) {
      const x = hp.x; S.tqX = x; tq.visible = true; const r = R(x); tq.position.set(x, OY(x), 0); tq.userData.band.scale.set(r * SY + 0.06, 1, r * SZ + 0.06);
      tq.userData.loop.position.set(0.3, r * SY + 0.25, -0.6); tq.userData.tail.position.set(0.6, r * SY + 0.2, 1.4);
      if (x < 4) { msg('Too close to the elbow: it will compress the site. Put it 7–10 cm above.', 'bad'); tq.visible = false; return; }
      if (x > 13) { msg('Too far up: the veins will not fill. Move it to 7–10 cm above the crease.', 'bad'); tq.visible = false; return; }
      S.tqT = 0; S.tqOn = true; S.step = 3; ctx.beep(700, 0.06); msg('Tourniquet on. The veins start to fill. The clock is running.'); render();
    }
    if (S.step === 4 && S.clean >= 1 && S.wet <= 0 && hp) { flag('Touched the site after cleaning: re-contaminated', 'warn'); msg('Do not touch the cleaned site again.', 'bad'); }
    if (S.step === 6 && hp && !S.entry) {
      if (S.site && Math.hypot(hp.x - S.site.x, hp.z - S.site.z) > 1.4) { msg('Enter over the vein you palpated, inside the cleaned area.', 'bad'); return; }
      S.entry = { x: hp.x, z: hp.z }; S.attempts++; S.L = 0; if (!S.anchor) flag('No thumb traction: the vein can roll', 'warn'); placeNeedle(); paint(); render();
    }
  };
  canvas.onpointermove = e => {
    const hp = hitArm(e);
    if (S.step === 3 && down && hp) { finger.visible = true; finger.position.set(hp.x, hp.y + 0.25, hp.z); const v = veinAt(hp.x, hp.z);
      if (v && Math.abs(hp.x) < 4.5) { S.palpT += 1 / 60; if (S.palpT > 0.7 && S.vein !== v.k) { S.vein = v.k; S.palpAt = { x: hp.x, z: hp.z }; ctx.beep(600, 0.05); render(); } } else S.palpT = 0; }
    if (S.step === 4 && down && hp && S.clean < 1) { swab.visible = true; swab.position.set(hp.x, hp.y + 0.1, hp.z);
      if (Math.hypot(hp.x - S.site.x, hp.z - S.site.z) < 2.2) { S.clean = Math.min(1, S.clean + 0.012); if (S.clean >= 1) { S.wet = 12; swab.visible = false; ctx.beep(900, 0.05); } paint(); render(); } }
    if (S.step === 6 && down && S.entry) { S.L = clamp(down.L + (down.y - e.clientY) / 160, 0, 2.6); placeNeedle(); needleTick(); }
    if (S.step === 10 && down) S.pressing = true;
  };
  canvas.onpointerup = canvas.onpointercancel = () => { down = null; finger.visible = false; swab.visible = false; S.pressing = false; };
  const keys = e => { if (S.step !== 6 || !S.entry) return; if (e.key === 'ArrowUp') S.L = clamp(S.L + 0.05, 0, 2.6); else if (e.key === 'ArrowDown') S.L = clamp(S.L - 0.05, 0, 2.6); else return; e.preventDefault(); placeNeedle(); needleTick(); };
  addEventListener('keydown', keys);
  canvas.addEventListener('wheel', e => { if (S.step === 6 && S.entry) { e.preventDefault(); S.L = clamp(S.L - e.deltaY * 0.002, 0, 2.6); placeNeedle(); needleTick(); } }, { passive: false });

  // ---------------- report ----------------
  function report() {
    const ok = S.flags.filter(f => f.kind === 'bad').length === 0;
    const secs = Math.round(((S.endT || performance.now()) - S.startT) / 1000);
    return `<h4>${ok ? 'Sample collected correctly' : 'Sample collected, with errors'}</h4>
      <table class="vprep"><tr><td>Time</td><td>${Math.floor(secs / 60)} min ${secs % 60} s</td></tr><tr><td>Vein</td><td>${S.vein ? VEINS[S.vein].name : '—'}</td></tr>
      <tr><td>Needle</td><td>${S.gauge} G · ${S.attempts} attempt(s)</td></tr><tr><td>Tourniquet time</td><td>${Math.round(S.tqDur || S.tqT)} s</td></tr>
      <tr><td>Tubes in order</td><td>${S.drawn.map(k => TUBES[k].short).join(' → ')}</td></tr></table>
      ${S.flags.length ? `<ul class="vpflags">${S.flags.map(f => `<li class="${f.kind}">${f.t}</li>`).join('')}</ul>` : '<p class="said">No errors.</p>'}
      ${btn('vSend', 'Send the samples to the lab', 'pri')}`;
  }
  function send() {
    const haemolysed = S.flags.some(f => /haemolyse/.test(f.t)), clotted = S.flags.some(f => /not inverted/.test(f.t)), k = S.fist || haemolysed;
    const labs = ctx.makeLabs(p.scenario, o.part === 'cbc' ? ['WBC', 'NEUT', 'HB', 'PLT'] : undefined);
    if (k && labs.K) labs.K = { ...labs.K, v: +(labs.K.v + 0.9).toFixed(1), note: 'possibly haemolysed / fist pumping' };
    if (clotted && labs.PLT) labs.PLT = { ...labs.PLT, v: Math.round(labs.PLT.v * 0.6), note: 'sample partly clotted' };
    ctx.done({ labs, readyAt: Date.now() + 20000, tech: `${S.drawn.length} tube(s) · ${S.gauge} G · ${S.attempts} attempt(s) · tourniquet ${Math.round(S.tqDur || 0)} s${S.flags.length ? ' · ' + S.flags.length + ' technique issue(s)' : ''}` });
  }

  // ---------------- loop ----------------
  let lt = performance.now(), alive = true;
  function loop(now) {
    if (!alive || !ctx.alive()) { alive = false; removeEventListener('keydown', keys); renderer.dispose(); return; }
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - lt) / 1000); lt = now; S.t += dt;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    // veins fill over ~20 s with the tourniquet on and drain when it comes off
    if (S.tqOn && !S.released) { S.tqT += dt; tqLevel = Math.min(1, tqLevel + dt / 18); } else tqLevel = Math.max(0, tqLevel - dt / 6);
    fill = tqLevel;
    if (S.wet > 0) { S.wet = Math.max(0, S.wet - dt); skin.clearcoat = S.wet > 0 ? 0.6 : 0; if (S.step === 4 && Math.floor(S.wet * 4) % 4 === 0) render(); if (S.wet === 0 && S.step === 4) { S.step = 5; render(); } }
    if (S.step === 7 && S.tubeIn) { const k = S.tubeIn; S.fill[k] = Math.min(1, (S.fill[k] || 0) + dt / 2.6); blood.scale.y = 7.2 * S.fill[k]; blood.position.x = -12.8 + 3.6 * S.fill[k];
      if (S.fill[k] >= 1) { S.tubeIn = null; tubeG.visible = false; ctx.beep(1300, 0.05); msg(`${TUBES[k].short} tube full. Invert it ${TUBES[k].inv} times.`); } if (Math.random() < 0.2) render(); }
    if (S.step === 10 && S.pressing) { S.press += dt; if (S.press >= 3) { S.step = 11; gauze.material.color.set(0xf1e6e2); render(); } }
    if (S.through && S.inVein === false) S.hema = Math.min(1, S.hema + dt * 0.05);
    if (Math.abs(fill - lastFill) > 0.08 || Math.abs(S.hema - lastHema) > 0.05) { lastFill = fill; lastHema = S.hema; rebuild(); paint(); }
    // camera: wide while preparing, closer on the fossa for the puncture
    const close = S.step >= 3 && S.step <= 10 ? 1 : 0;
    camera.position.lerp(close ? new THREE.Vector3(-1, 17, 15) : camHome, 0.06); camera.lookAt(camLook);
    key.target.position.set(0, 0, 0);
    $('vpOsd').innerHTML = S.tqOn && !S.released ? `<span class="${S.tqT > 60 ? 'bad' : S.tqT > 45 ? 'warn' : ''}">Tourniquet ${Math.floor(S.tqT)} s</span>` : '';
    renderer.render(scene, camera);
  }
  requestAnimationFrame(loop);
  render();
}
