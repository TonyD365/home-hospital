// Procedural radiography: builds 3D anatomy per body part and renders it like an X-ray film.
import * as THREE from 'three';

const VS = `varying vec3 vN; varying vec3 vV;
void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`;
const FS = `uniform float dens, base, edge, preview, kind; varying vec3 vN; varying vec3 vV;
void main(){
  float f = abs(dot(normalize(vN), normalize(vV)));
  if (preview > 0.5) { if (kind > 0.5) discard; gl_FragColor = vec4(vec3(0.85,0.62,0.5)*(0.45+0.55*f), 1.0); return; }
  float a = dens * (base + edge * pow(1.0 - f, 2.5));
  gl_FragColor = vec4(vec3(a), 1.0);
}`;
const KIND = { soft: 0, bone: 1, dense: 2, gas: 3 };
const PRESET = {
  soft:  { dens: 0.05, base: 1, edge: 0.4 },
  organ: { dens: 0.05, base: 1, edge: 0.2 },
  bone:  { dens: 0.32, base: 0.45, edge: 1.4 },
  thin:  { dens: 0.18, base: 0.5, edge: 1.2 },
  dense: { dens: 0.9, base: 1, edge: 0.6 },
  gas:   { dens: 0.05, base: 1, edge: 0.1 },
};
function mat(type, k = 1) {
  const p = PRESET[type];
  const kind = type === 'soft' || type === 'organ' ? 0 : type === 'gas' ? 3 : type === 'dense' ? 2 : 1;
  return new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS,
    uniforms: { dens: { value: p.dens * k }, base: { value: p.base }, edge: { value: p.edge }, preview: { value: 0 }, kind: { value: kind } },
    transparent: true, depthTest: false, depthWrite: false, side: THREE.FrontSide,
    blending: kind === 3 ? THREE.SubtractiveBlending : THREE.AdditiveBlending,
  });
}

function builder() {
  const g = new THREE.Group();
  const add = (geo, m, pos, rot, scl) => { const o = new THREE.Mesh(geo, m); if (pos) o.position.set(...pos); if (rot) o.rotation.set(...rot); if (scl) o.scale.set(...scl); g.add(o); return o; };
  const sph = new THREE.SphereGeometry(1, 40, 28);
  const api = {
    g,
    ell: (c, s, type = 'soft', k = 1) => add(sph, mat(type, k), c, null, s),
    bone: (a, b, r, type = 'bone', k = 1) => {
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
      const o = add(new THREE.CapsuleGeometry(r, Math.max(0.01, L), 6, 16), mat(type, k));
      o.position.copy(A).addScaledVector(d, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      return o;
    },
    box: (c, s, type = 'bone', k = 1, rz = 0) => add(new THREE.BoxGeometry(1, 1, 1, 1, 1, 1), mat(type, k), c, [0, 0, rz], s),
    torus: (c, R, r, arc, rz, type = 'bone', k = 1, sx = 1) => add(new THREE.TorusGeometry(R, r, 8, 48, arc), mat(type, k), c, [0, 0, rz], [sx, 1, 1]),
  };
  return api;
}
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// Patient's right is on the image left (standard PA/AP view).
const PARTS = {
  chest(f) {
    const b = builder(); const { ell, bone, box, torus } = b;
    ell([0, 0, 0], [17, 20, 10]);
    const lungK = f === 'pneumothorax' ? 1 : 1;
    ell([-7, 3, 0], [6, 11.5, 5], 'gas', 0.9 * lungK);
    if (f === 'pneumothorax') { ell([7.5, 1, 0], [4.2, 8, 3.6], 'gas', 0.7); ell([7.6, 7, 0], [5.6, 6, 4], 'gas', 1.5); }
    else ell([7, 3, 0], [6, 11.5, 5], 'gas', 0.9);
    ell([2.5, -4.5, 1], [6, 6, 4], 'organ', 1.3);
    ell([0, -14, 0], [15, 4, 8], 'organ', 1.1);
    for (let i = 0; i < 13; i++) box([0, 12 - i * 2.2, -3], [3.2, 1.7, 3], 'bone', 0.9);
    for (let i = 0; i < 10; i++) {
      const y = 11.2 - i * 2.35, R = 6.2 + i * 0.45;
      for (const s of [-1, 1]) torus([s * R * 0.7, y - R * 0.35, 0], R, 0.32, Math.PI * 0.78, Math.atan2(0.35, 0.7), 'bone', 0.7, s === -1 ? 1 : -1);
    }
    for (const s of [-1, 1]) {
      bone([s * 1.5, 13, 0], [s * 10.5, 14.8, 0], 0.55);
      ell([s * 11.5, 5.5, -2], [3.4, 6, 0.6], 'thin', 0.6);
      ell([s * 14.3, 12.2, 0], [2.2, 2.4, 2.2], 'bone', 0.8);
      bone([s * 14.8, 11, 0], [s * 16, 0, 0], 1.3, 'bone', 0.8);
    }
    if (f === 'consolidation') { seed = 3; for (let i = 0; i < 14; i++) ell([-8 + rnd() * 5 - 2.5, -4 + rnd() * 6, rnd() * 4 - 2], [1.5 + rnd() * 2, 1.5 + rnd() * 2, 2], 'organ', 1.6); }
    return { group: b.g, w: 40, h: 40 };
  },
  abdomen(f) {
    const b = builder(); const { ell, bone, box, torus } = b;
    ell([0, 0, 0], [16, 21, 10]);
    ell([-6, 9, 0], [8, 6, 6], 'organ', 1.1);
    for (let i = 0; i < 6; i++) { const y = 13 - i * 3.2; box([0, y, -3], [4, 2.4, 3.5], 'bone', 0.9); box([0, y, -3], [9, 0.7, 1], 'thin', 0.6); }
    for (const s of [-1, 1]) {
      torus([s * 3, 17, 0], 9, 0.35, Math.PI * 0.45, s < 0 ? 2.3 : 0.5, 'bone', 0.6);
      ell([s * 8.5, -7, -1], [5.5, 5, 0.8], 'thin', 1.0);
      bone([s * 3, -15.5, 0], [s * 8, -13, 0], 0.8);
      torus([s * 6, -17.5, 0], 2.6, 0.5, Math.PI * 2, 0, 'thin', 0.8);
      ell([s * 9.5, -15.5, 0], [2.4, 2.4, 2.4], 'bone', 0.9);
      bone([s * 10, -16, 0], [s * 11.5, -23, 0], 1.6, 'bone', 0.9);
    }
    ell([0, -9, -2], [3.2, 4.5, 1.2], 'bone', 0.7);
    seed = 11;
    for (let i = 0; i < 16; i++) ell([-11 + rnd() * 22, -6 + rnd() * 16, rnd() * 4], [0.9 + rnd() * 1.6, 0.7 + rnd() * 1.2, 1.5], 'gas', 0.7);
    for (let i = 0; i < 6; i++) ell([-10 + i * 4, 8 + Math.sin(i) * 1.5, 0], [1.8, 1.4, 1.5], 'gas', 0.9);
    if (f === 'appendicolith') { ell([-6.5, -6.5, 1], [0.55, 0.7, 0.55], 'dense', 1); ell([-6.2, -5.4, 1], [0.35, 0.35, 0.35], 'dense', 0.8); }
    if (f === 'gallstones') { for (const [x, y] of [[-7.5, 6.5], [-6.6, 5.6], [-8.2, 5.4], [-7.2, 4.6]]) torus([x, y, 2], 0.45, 0.18, Math.PI * 2, 0, 'dense', 0.8); }
    if (f === 'herniagas') { for (let i = 0; i < 4; i++) ell([-7 - i * 0.6, -14.5 - i * 1.4, 1], [1.4, 1.1, 1.2], 'gas', 1.3); }
    return { group: b.g, w: 40, h: 44 };
  },
  forearm(f) {
    const b = builder(); const { ell, bone } = b;
    ell([0, 0, 0], [5.5, 25, 4]);
    bone([0, 18, 0], [0, 26, 0], 1.5);
    ell([-1.6, 17, 0], [1.6, 1.3, 1.4], 'bone', 0.9); ell([1.8, 17.3, 0], [1.3, 1.1, 1.2], 'bone', 0.9);
    if (f === 'fracture') {
      bone([-1.7, -10.5, 0], [-1.2, 15.5, 0], 0.9);
      bone([-1.35, -16.5, 0], [-1.55, -11.3, 0], 1.0);
      ell([-1.5, -11, 0], [1.4, 0.6, 1.3], 'organ', 2.2);
    } else bone([-1.7, -16.5, 0], [-1.2, 15.5, 0], 0.9);
    bone([1.7, -16.5, 0], [1.3, 16.5, 0], 0.78);
    ell([-1.6, -17.2, 0], [1.6, 0.8, 1.2], 'bone', 0.9);
    seed = 5; for (let i = 0; i < 8; i++) ell([-2.6 + (i % 4) * 1.6, -19.5 - Math.floor(i / 4) * 1.6, 0], [0.75, 0.7, 0.7], 'bone', 0.8);
    return { group: b.g, w: 18, h: 46 };
  },
  hand(f) {
    const b = builder(); const { ell, bone } = b;
    ell([0, -6, 0], [7.5, 8, 2.2]);
    const fingers = [[-5.5, 2.5, -0.5], [-2.2, 4.5, -0.1], [0.6, 4.8, 0], [3.3, 4.3, 0.1], [5.8, 2.6, 0.25]];
    fingers.forEach(([x, y, a], i) => {
      const d = [Math.sin(a), Math.cos(a)];
      const L = i === 2 ? 1.05 : i === 4 ? 0.8 : 1;
      ell([x + d[0] * 5, y + d[1] * 5, 0], [1.1, 6 * L, 1]);
      bone([x * 0.55, -9, 0], [x, y - 1, 0], 0.5);
      let px = x, py = y, segs = [3.6, 2.4, 1.6].map(s => s * L);
      segs.forEach((s, k) => {
        const nx = px + d[0] * s, ny = py + d[1] * s;
        if (f === 'fracture' && i === 3 && k === 0) {
          bone([px, py, 0], [px + d[0] * s * 0.45, py + d[1] * s * 0.45, 0], 0.42);
          bone([px + d[0] * s * 0.55 + 0.25, py + d[1] * s * 0.55, 0], [nx + 0.2, ny, 0], 0.42);
        } else bone([px, py, 0], [nx, ny, 0], 0.42 - k * 0.06);
        px = nx + d[0] * 0.25; py = ny + d[1] * 0.25;
      });
    });
    ell([-7, -6, 0], [1.3, 4, 1.3]);
    bone([-3.6, -10, 0], [-6.6, -5.5, 0], 0.55);
    bone([-6.9, -5, 0], [-8.2, -2, 0], 0.45); bone([-8.3, -1.6, 0], [-9, 0.6, 0], 0.38);
    seed = 9; for (let i = 0; i < 8; i++) ell([-3.5 + (i % 4) * 2.2, -11 - Math.floor(i / 4) * 1.8, 0], [1, 0.85, 0.8], 'bone', 0.85);
    bone([-2, -14, 0], [-2.2, -19, 0], 1.0); bone([2, -14, 0], [2, -19, 0], 0.85);
    return { group: b.g, w: 30, h: 36 };
  },
  leg(f) {
    const b = builder(); const { ell, bone } = b;
    ell([0, 0, 0], [6.5, 25, 6]);
    ell([0, 20, 0], [4.5, 3, 3], 'bone', 0.9); bone([0, 22, 0], [0, 27, 0], 2.2);
    ell([0, 21.5, 2], [1.6, 2, 1], 'bone', 0.7);
    if (f === 'fracture') {
      bone([-1.2, 1.2, 0], [-0.8, 18, 0], 1.35);
      bone([-0.4, -19, 0], [-0.6, -0.5, 0], 1.35);
      ell([-0.9, 0.3, 0], [2, 0.6, 1.6], 'organ', 2.2);
    } else bone([-1.2, -19, 0], [-0.8, 18, 0], 1.35);
    bone([2.6, -20, 0], [2.4, 17.5, 0], 0.6);
    ell([-0.3, -21.5, 0], [2.6, 1.6, 2], 'bone', 0.9);
    return { group: b.g, w: 20, h: 48 };
  },
};

export class XRay {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, preserveDrawingBuffer: true, alpha: false });
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 100);
    this.part = null;
  }
  setPart(part, finding) {
    if (this.obj) this.scene.remove(this.obj.group);
    this.obj = PARTS[part](finding); this.part = part;
    this.scene.add(this.obj.group);
  }
  // live "light field" view of the body before exposing
  preview(target) {
    const { w, h } = this.obj, W = target.clientWidth, Hh = target.clientHeight;
    this.fit(W, Hh, w * 1.25, h * 1.25);
    this.obj.group.traverse(o => { if (o.material) { o.material.uniforms.preview.value = 1; o.material.blending = THREE.NormalBlending; o.material.depthTest = true; } });
    this.r.setClearColor(0x1a1410); this.r.render(this.scene, this.cam);
    const ctx = target.getContext('2d'); target.width = W; target.height = Hh;
    ctx.drawImage(this.canvas, 0, 0, W, Hh);
  }
  fit(W, H, w, h) {
    this.r.setPixelRatio(1); this.r.setSize(W, H, false);
    const a = W / H; let hw = w / 2, hh = h / 2;
    if (hw / hh < a) hw = hh * a; else hh = hw / a;
    Object.assign(this.cam, { left: -hw, right: hw, top: hh, bottom: -hh }); this.cam.updateProjectionMatrix();
  }
  // returns a canvas with the finished radiograph
  expose({ kv, mas, kv0, mas0, motion = 0, labels = {} }) {
    const { w, h } = this.obj;
    const W = 900, H = Math.round(900 * h / w);
    this.fit(W, H, w * 1.08, h * 1.08);
    this.obj.group.traverse(o => { if (o.material) { const m = o.material; m.uniforms.preview.value = 0; m.depthTest = false; m.blending = m.uniforms.kind.value === 3 ? THREE.SubtractiveBlending : THREE.AdditiveBlending; } });
    this.r.setClearColor(0x000000); this.r.render(this.scene, this.cam);
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    const g = out.getContext('2d');
    const dose = Math.pow(kv / kv0, 2) * (mas / mas0);
    const contrast = Math.pow(kv0 / kv, 0.7);
    // motion blur
    const n = motion > 0.05 ? 7 : 1;
    g.globalAlpha = 1 / n; g.filter = 'blur(0.7px)';
    for (let i = 0; i < n; i++) { const k = (i / (n - 1 || 1) - 0.5) * motion * 40; g.drawImage(this.canvas, k, k * 0.6); }
    g.globalAlpha = 1; g.filter = 'none';
    // film response: dose shifts brightness, kV shifts contrast, low mAs adds quantum noise
    const im = g.getImageData(0, 0, W, H), d = im.data;
    const gain = 1.25 / Math.pow(dose, 0.55), noise = 0.05 / Math.sqrt(Math.max(0.05, mas / mas0)) + 0.012;
    for (let i = 0; i < d.length; i += 4) {
      let v = d[i] / 255;
      v = Math.pow(Math.min(1, v * gain), 1 / contrast);
      v = 1 - Math.exp(-v * 2.2);
      v += (Math.random() - 0.5) * noise;
      v = Math.max(0, Math.min(1, v)) * 255;
      d[i] = d[i + 1] = d[i + 2] = v;
    }
    g.putImageData(im, 0, 0);
    // collimation edges + vignette
    const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
    // markers
    g.fillStyle = '#fff'; g.font = 'bold 44px Helvetica, Arial'; g.fillText('R', 26, 64);
    g.font = '18px Menlo, monospace'; g.fillStyle = 'rgba(255,255,255,.85)';
    const lines = [labels.name || '', labels.id || '', new Date().toLocaleString(), `${kv} kV  ${mas} mAs`, 'HOME HOSPITAL RADIOLOGY'];
    lines.forEach((t, i) => g.fillText(t, W - g.measureText(t).width - 20, 34 + i * 24));
    return { canvas: out, dose, quality: dose < 0.55 ? 'underexposed' : dose > 1.9 ? 'overexposed' : motion > 0.05 ? 'motion blur' : 'good' };
  }
}
