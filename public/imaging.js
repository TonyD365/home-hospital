// Procedural ultrasound and CT images, driven by the patient's hidden case.
// Ultrasound: a live B-mode sector with speckle, attenuation and acoustic shadows.
// CT: axial slices in Hounsfield-like units, shown through a window/level.

const rnd = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const inEll = (x, y, cx, cy, a, b, rot = 0) => {
  const c = Math.cos(rot), s = Math.sin(rot), dx = x - cx, dy = y - cy;
  const u = (dx * c + dy * s) / a, v = (-dx * s + dy * c) / b;
  return u * u + v * v;
};

// ======================= ULTRASOUND =======================
// Each preset returns a scene: a list of shapes in mm (x across, y depth) with echo level,
// plus where the "finding" sits so the probe has to be moved there to see it.
function usScene(part, finding) {
  const S = [];  // {t:'ell', cx, cy, a, b, rot, e (echo 0..1), shadow, ring}
  const add = o => S.push(o);
  let base = 0.42, target = 0;
  if (part === 'ruq') {
    base = 0.5;                                                    // liver
    add({ cx: 0, cy: 0, a: 999, b: 6, e: 0.75 });                 // skin/fat line
    add({ cx: 0, cy: 7, a: 999, b: 1.2, e: 0.9 });                // capsule
    const thick = finding === 'gallstones';
    add({ cx: 18, cy: 62, a: 30, b: 14, rot: 0.25, e: thick ? 0.55 : 0.8, ring: true }); // GB wall
    add({ cx: 18, cy: 62, a: thick ? 26 : 28.5, b: thick ? 10 : 12.5, rot: 0.25, e: 0.02 });             // bile (black)
    add({ cx: -30, cy: 70, a: 5, b: 4, e: 0.05 }); add({ cx: -42, cy: 55, a: 4, b: 3, e: 0.05 }); // portal vessels
    add({ cx: -20, cy: 95, a: 999, b: 2, e: 0.95 });              // diaphragm
    if (finding === 'gallstones') { [[24, 70, 4], [31, 71, 3], [17, 72, 3.2]].forEach(([x, y, r]) => add({ cx: x, cy: y, a: r, b: r * 0.7, e: 1, shadow: 1 })); target = 18; }
    else target = 18;
  } else if (part === 'rlq') {
    base = 0.38;
    add({ cx: 0, cy: 0, a: 999, b: 6, e: 0.72 });
    add({ cx: 0, cy: 14, a: 999, b: 4, e: 0.5 });                 // muscle
    add({ cx: -35, cy: 40, a: 16, b: 7, e: 0.3 }); add({ cx: -35, cy: 37, a: 13, b: 1.5, e: 1, shadow: 0.8 }); // gassy bowel
    add({ cx: 40, cy: 70, a: 9, b: 9, e: 0.75 }); add({ cx: 40, cy: 66, a: 3, b: 3, e: 0.05 }); // iliac artery
    if (finding === 'ovcyst') { add({ cx: 4, cy: 50, a: 19, b: 17, e: 0.6, ring: true }); add({ cx: 4, cy: 50, a: 18, b: 16, e: 0.02 }); }
    if (finding === 'meckel') { add({ cx: 14, cy: 38, a: 8, b: 6, e: 0.35, ring: true }); add({ cx: 14, cy: 38, a: 5, b: 3.5, e: 0.15 }); }
    if (finding === 'appendicitis') {
      add({ cx: 8, cy: 42, a: 9, b: 9, e: 0.35, ring: true });    // thick hypoechoic wall
      add({ cx: 8, cy: 42, a: 6.8, b: 6.8, e: 0.85 });            // bright mucosa
      add({ cx: 8, cy: 42, a: 5, b: 5, e: 0.15 });                // fluid lumen (target sign)
      add({ cx: 9, cy: 43, a: 2.6, b: 2.2, e: 1, shadow: 1 });    // appendicolith
      add({ cx: 8, cy: 42, a: 16, b: 13, e: 0.62, halo: true });  // inflamed fat
      add({ cx: -8, cy: 60, a: 10, b: 3, rot: 0.3, e: 0.02 });    // free fluid
    } else { add({ cx: 8, cy: 45, a: 3.5, b: 3.5, e: 0.55 }); add({ cx: 8, cy: 45, a: 2, b: 2, e: 0.85 }); }
    target = 8;
  } else if (part === 'heart') {
    // apical 4-chamber view: ventricles near the probe, atria deep
    base = 0.32;
    add({ cx: 0, cy: 0, a: 999, b: 5, e: 0.7 });
    const la = finding === 'mitral' ? 1.35 : 1;
    add({ cx: -14, cy: 50, a: 12, b: 30, rot: 0.15, e: 0.02 });       // right ventricle
    add({ cx: 13, cy: 50, a: 13, b: 32, rot: -0.15, e: 0.02 });       // left ventricle
    add({ cx: -16, cy: 100, a: 13, b: 14, e: 0.02 });                 // right atrium
    add({ cx: 15, cy: 100, a: 13 * la, b: 14 * la, e: 0.02 });        // left atrium
    add({ cx: 0, cy: 60, a: 3, b: 34, e: 0.7 });                      // ventricular septum
    add({ cx: 0, cy: 100, a: 2, b: 13, e: 0.65 });                    // atrial septum
    if (finding === 'asd') add({ cx: 0, cy: 100, a: 3, b: 5, e: 0.02 }); // the hole
    add({ cx: 13, cy: 83, a: 9, b: 1.2, rot: finding === 'mitral' ? 0.5 : 0.1, e: 0.95 });   // mitral leaflets
    if (finding === 'mitral') add({ cx: 18, cy: 88, a: 4, b: 3.5, e: 0.95 });                // prolapsing scallop
    add({ cx: -15, cy: 82, a: 9, b: 1.2, rot: -0.1, e: 0.9 });       // tricuspid
    target = 0;
  } else if (part === 'kidney') {
    base = 0.45;
    add({ cx: 0, cy: 0, a: 999, b: 8, e: 0.7 });
    add({ cx: 0, cy: 26, a: 999, b: 2, e: 0.9 });                 // liver edge
    add({ cx: 10, cy: 62, a: 42, b: 20, rot: -0.1, e: 0.28 });    // kidney cortex (darker than liver)
    add({ cx: 10, cy: 62, a: 26, b: 9, rot: -0.1, e: 0.85 });     // bright sinus fat
    if (finding === 'tumor') add({ cx: 30, cy: 52, a: 9, b: 8, e: 0.55 });   // solid mass bulging from the kidney
    if (finding === 'stone') {
      add({ cx: 10, cy: 62, a: 20, b: 6, rot: -0.1, e: 0.03 });   // dilated pelvis
      add({ cx: -2, cy: 56, a: 7, b: 2.5, rot: -0.6, e: 0.03 }); add({ cx: 22, cy: 57, a: 7, b: 2.5, rot: 0.6, e: 0.03 });
      add({ cx: 14, cy: 74, a: 3.5, b: 2.6, e: 1, shadow: 1 });   // stone + shadow
    }
    target = 10;
  } else { // groin
    base = 0.4;
    add({ cx: 0, cy: 0, a: 999, b: 6, e: 0.7 });
    for (let i = 0; i < 4; i++) add({ cx: 0, cy: 12 + i * 5, a: 999, b: 0.8, e: 0.75 }); // fascia layers
    add({ cx: 32, cy: 58, a: 7, b: 6, e: 0.04 }); add({ cx: 50, cy: 60, a: 6, b: 5, e: 0.7, ring: true }); // femoral vein / artery
    if (finding === 'hernia') {
      add({ cx: -6, cy: 30, a: 17, b: 10, rot: -0.2, e: 0.5, peri: true }); // bowel loop through the wall
      add({ cx: -6, cy: 27, a: 6, b: 1.6, rot: -0.2, e: 1, shadow: 0.7 });  // gas
      add({ cx: -6, cy: 38, a: 14, b: 3, rot: -0.2, e: 0.08 });             // fluid around it
    }
    target = -6;
  }
  return { S, base, target };
}

export class Ultrasound {
  constructor(canvas) {
    this.cv = canvas; this.g = canvas.getContext('2d');
    this.W = 360; this.H = 300;
    this.buf = document.createElement('canvas'); this.buf.width = this.W; this.buf.height = this.H;
    this.bg = this.buf.getContext('2d'); this.img = this.bg.createImageData(this.W, this.H);
    this.rays = 140; this.samp = 220; this.R = new Float32Array(this.rays * this.samp);
    this.probe = 0; this.depth = 120; this.gain = 0.5; this.gel = 0; this.t = 0; this.press = 0;
    // fixed speckle pattern so it moves with the tissue
    this.sp = new Float32Array(256 * 256); const r = rnd(7); for (let i = 0; i < this.sp.length; i++) this.sp[i] = r();
    this.set('ruq', '');
  }
  set(part, finding) { this.part = part; this.finding = finding; Object.assign(this, usScene(part, finding)); this.probe = this.target + (Math.random() < 0.5 ? -55 : 55); }
  echo(x, y) {
    let e = this.base, sh = 0;
    for (const o of this.S) {
      if (o.a > 900) { if (Math.abs(y - o.cy) < o.b) e = o.e; continue; }
      const k = inEll(x, y, o.cx, o.cy, o.a, o.b, o.rot || 0);
      if (o.halo) { if (k < 1) e = Math.max(e, o.e * (1 - k * 0.5)); continue; }
      if (k < 1) { e = o.e; sh = o.shadow || 0; }
    }
    return [e, sh];
  }
  frame(dt) {
    this.t += dt;
    const { rays, samp, R, depth } = this, fan = 1.0, wob = this.finding === 'hernia' ? Math.sin(this.t * 2.2) * 2 : this.part === 'heart' ? Math.pow(Math.max(0, Math.sin(this.t * 7.5)), 4) * 2.5 : 0;
    for (let i = 0; i < rays; i++) {
      const th = -fan / 2 + fan * i / (rays - 1);
      let shadow = 0;
      for (let j = 0; j < samp; j++) {
        const r = 6 + j / samp * depth, x = this.probe + r * Math.sin(th) + wob * (this.part === 'heart' ? Math.sign(r * Math.sin(th) + this.probe) : r > 20 && r < 50 ? 1 : 0), y = r * Math.cos(th) * (1 - this.press * 0.12);
        const [e, sh] = this.echo(x, y);
        if (sh) shadow = Math.max(shadow, sh);
        const spk = this.sp[((Math.floor(x * 2.3) & 255) << 8) | (Math.floor(y * 2.3) & 255)];
        let v = e * (0.45 + 0.9 * spk) * (1 - shadow * 0.92) * Math.exp(-r / (depth * 1.6));
        v *= 0.6 + this.gain * 0.9;
        R[i * samp + j] = v;
      }
    }
    // scan-convert to a sector image
    const { W, H, img } = this, d = img.data, ax = W / 2, ay = 8, rMax = H - 12, gelK = Math.min(1, this.gel);
    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const dx = px - ax, dy = py - ay, rr = Math.hypot(dx, dy), th = Math.atan2(dx, dy);
      let v = 0;
      if (rr > 14 && rr < rMax && Math.abs(th) < fan / 2) {
        const i = Math.round((th + fan / 2) / fan * (rays - 1)), j = Math.min(samp - 1, Math.round((rr - 14) / (rMax - 14) * samp));
        v = R[i * samp + j];
        if (gelK < 1) v = v * gelK + (j < 12 ? 0.9 : 0) * (1 - gelK) + (Math.random() * 0.15) * (1 - gelK); // no gel: air, only a bright line
        v += (Math.random() - 0.5) * 0.06;
      }
      const c = Math.max(0, Math.min(255, v * 255)), k = (py * W + px) * 4;
      d[k] = d[k + 1] = d[k + 2] = c; d[k + 3] = 255;
    }
    this.bg.putImageData(img, 0, 0);
    const g = this.g, cw = this.cv.width, ch = this.cv.height;
    g.fillStyle = '#000'; g.fillRect(0, 0, cw, ch);
    const s = Math.min(cw / W, ch / H); g.imageSmoothingEnabled = true;
    g.drawImage(this.buf, (cw - W * s) / 2, (ch - H * s) / 2, W * s, H * s);
    // overlays
    g.fillStyle = '#8fd'; g.font = `${Math.round(13 * s)}px monospace`;
    g.fillText(`${this.label || ''}`, 10 * s, 18 * s);
    g.fillText(`DEPTH ${Math.round(depth / 10)} cm  GAIN ${Math.round(this.gain * 100)}%`, 10 * s, ch - 12 * s);
    for (let cm = 1; cm <= depth / 10; cm++) { const y = (ch - H * s) / 2 + (ay + 14 + (rMax - 14) * (cm * 10 - 6) / depth) * s; g.fillRect(cw - 18 * s, y, 6 * s, 1.5); }
  }
  onTarget() { return Math.abs(this.probe - this.target) < 14 && this.gel >= 1; }
}

// ======================= CT =======================
const HU = h => h; // shapes are painted in HU directly into a Float32 buffer
export class CTVolume {
  constructor(part, finding, seed = 1) { this.part = part; this.finding = finding; this.seed = seed; this.N = 256; }
  // HU slice at z in 0..1 (top → bottom)
  slice(z) {
    const N = this.N, A = new Float32Array(N * N).fill(-1000), r = rnd(this.seed * 977 + Math.round(z * 1000));
    const paint = (f, hu) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x - N / 2) / (N / 2), v = (y - N / 2) / (N / 2); if (f(u, v)) A[y * N + x] = hu; } };
    const ell = (cx, cy, a, b, hu, rot) => paint((u, v) => inEll(u, v, cx, cy, a, b, rot) < 1, hu);
    const ring = (cx, cy, a, b, w, hu) => paint((u, v) => { const k = inEll(u, v, cx, cy, a, b); return k < 1 && k > (1 - w) * (1 - w); }, hu);
    const P = this.part, F = this.finding;
    if (P === 'head') {
      const s = 0.62 + 0.25 * Math.sin(Math.PI * (0.15 + z * 0.7));
      ell(0, 0.02, s * 0.82, s, 1000);                     // skull
      ell(0, 0.02, s * 0.82 - 0.05, s - 0.05, 32);         // brain
      paint((u, v) => Math.abs(u) < 0.006 && Math.abs(v) < s * 0.85, 60); // falx
      if (z > 0.35 && z < 0.75) {                          // ventricles
        const sh = F === 'bleed' ? -0.06 : 0;
        ell(-0.1 + sh, -0.05, 0.06, 0.2, 5, 0.25); ell(0.1 + sh, -0.05, 0.06, 0.2, 5, -0.25);
      }
      if (z > 0.2) ell(0, 0.02, s * 0.6, s * 0.75, 38);    // grey matter rim brighter inside → subtle
      if (z > 0.2) ell(0, 0.02, s * 0.5, s * 0.62, 30);
      if (F === 'bleed' && z > 0.38 && z < 0.72) {        // epidural: lens next to the skull on the patient's left (image right)
        const k = 1 - Math.abs(z - 0.55) / 0.17;
        const ai = s * 0.82 - 0.05, bi = s - 0.05; paint((u, v) => inEll(u, v, 0, 0.02, ai, bi) < 1 && inEll(u, v, ai - 0.02, -0.05, 0.1 * k + 0.03, 0.32 * k + 0.06) < 1, 75);
      }
    } else if (P === 'chest') {
      ell(0, 0.05, 0.9, 0.62, -100);                       // body fat
      ell(0, 0.05, 0.84, 0.56, 45);                        // muscle
      ell(0, 0.05, 0.78, 0.5, -90);                        // fat
      for (let i = 0; i < 14; i++) { const t = i / 14 * Math.PI * 2; ell(Math.cos(t) * 0.74, 0.05 + Math.sin(t) * 0.47, 0.035, 0.025, 700); } // ribs
      const ptx = F === 'pneumothorax';
      ell(-0.38, 0.02, 0.32, 0.42, -860);                  // right lung (image left)
      if (ptx) { ell(0.38, 0.02, 0.32, 0.42, -1000); ell(0.25, 0.08, 0.15, 0.24, -700); } else ell(0.38, 0.02, 0.32, 0.42, -860);
      // vessels in the lungs
      for (let i = 0; i < 60; i++) {
        const side = i % 2 ? 1 : -1, u = side * (0.12 + r() * 0.42), v = -0.35 + r() * 0.75;
        if (ptx && side > 0 && Math.abs(u - 0.25) > 0.13) continue;
        if (inEll(u, v, side * 0.38, 0.02, 0.3, 0.4) < 1) ell(u, v, 0.012 + r() * 0.012, 0.012 + r() * 0.012, 40);
      }
      ell(0.08, -0.08 + z * 0.1, 0.24 * (0.4 + z), 0.2 * (0.4 + z), 40);  // heart / mediastinum grows lower down
      ell(-0.02, -0.25, 0.07, 0.07, 45); ell(0.12, 0.32, 0.07, 0.07, 45);  // aorta (asc / desc)
      ell(0, 0.42, 0.12, 0.1, 700); ell(0, 0.42, 0.06, 0.05, 25);         // spine + canal
      ell(0, -0.12, 0.04, 0.04, -950);                                     // trachea
      if (F === 'consolidation' && z > 0.45) {
        const k = Math.min(1, (z - 0.45) / 0.3);
        ell(-0.42, 0.2, 0.22 * k + 0.05, 0.18 * k + 0.04, 35, 0.3);
        for (let i = 0; i < 6; i++) ell(-0.42 + (r() - 0.5) * 0.2, 0.2 + (r() - 0.5) * 0.15, 0.06, 0.008, -900, r() * 3); // air bronchograms
      }
    } else { // abdomen & pelvis
      const w = 0.86, h = 0.6;
      ell(0, 0.05, w, h, -100); ell(0, 0.05, w - 0.06, h - 0.06, 45); ell(0, 0.05, w - 0.1, h - 0.1, -95);
      ell(0, 0.42, 0.12, 0.11, 650); ell(0, 0.42, 0.06, 0.05, 25);         // vertebra
      paint((u, v) => Math.abs(u) < 0.25 && v > 0.32 && v < 0.5 && Math.abs(u) > 0.13 && inEll(u, v, 0, 0.42, 0.3, 0.12) < 1, 50); // psoas
      ell(0.08, 0.26, 0.045, 0.045, 180); ell(-0.1, 0.26, 0.05, 0.04, 140); // aorta (contrast) / IVC
      if (z < 0.42) {
        ell(-0.38, 0.0, 0.42 * (1 - z * 1.2), 0.42 * (1 - z), 62);         // liver (patient right = image left)
        ell(0.5, 0.18, 0.18 * (1 - z), 0.2 * (1 - z), 52);                  // spleen
        ell(0.22, -0.18, 0.18, 0.14, 15); ell(0.22, -0.24, 0.12, 0.05, -900); // stomach + gas
        if (z > 0.2) {                                                      // gallbladder
          ell(-0.3, -0.22, 0.1, 0.07, 8);
          if (F === 'gallstones') { ell(-0.27, -0.19, 0.025, 0.02, 500); ell(-0.33, -0.2, 0.02, 0.02, 450); ring(-0.3, -0.22, 0.12, 0.09, 0.2, 55); }
        }
      }
      if (z > 0.3 && z < 0.62) {                                            // kidneys
        for (const sd of [-1, 1]) { ell(sd * 0.32, 0.28, 0.12, 0.09, 150, sd * 0.5); ell(sd * 0.32, 0.28, 0.06, 0.04, 30, sd * 0.5); }
        if (F === 'kidneytumor') { ell(-0.42, 0.22, 0.07, 0.065, 70); }
        if (F === 'ovcyst' && z > 0.5) ell(0.22, 0.12, 0.13, 0.11, 5);
        if (F === 'kidneystone') { ell(-0.32, 0.28, 0.09, 0.06, 5, -0.5); ell(-0.3, 0.3, 0.025, 0.02, 900); paint((u, v) => inEll(u, v, -0.32, 0.28, 0.16, 0.13) < 1 && inEll(u, v, -0.32, 0.28, 0.12, 0.09) > 1 && r() < 0.15, -40); }
      }
      if (z > 0.35 && z < 0.85) for (let i = 0; i < 14; i++) {             // bowel loops
        const u = (r() - 0.5) * 1.1, v = -0.3 + r() * 0.5;
        if (Math.hypot(u + 0.42, v - 0.05) < 0.17 && z > 0.6) continue;     // keep the RLQ clear for the appendix
        ell(u, v, 0.07, 0.06, 30); if (r() < 0.5) ell(u, v - 0.02, 0.04, 0.025, -900);
      }
      if (z > 0.6 && z < 0.82) {                                            // appendix region (RLQ = image left)
        if (F === 'appendicitis') {
          paint((u, v) => inEll(u, v, -0.42, 0.05, 0.17, 0.14) < 1 && r() < 0.35, -20); // fat stranding
          ell(-0.42, 0.05, 0.065, 0.065, 55); ell(-0.42, 0.05, 0.035, 0.035, 18); ell(-0.415, 0.06, 0.018, 0.016, 700);
        } else ell(-0.42, 0.05, 0.03, 0.03, 35);
      }
      if (z > 0.72) {                                                       // pelvis
        for (const sd of [-1, 1]) ell(sd * 0.5, 0.25, 0.22, 0.1, 600, sd * 0.6);
        ell(0, -0.02, 0.18 * (z - 0.6) * 3, 0.14 * (z - 0.6) * 3, 6);       // bladder
        if (F === 'hernia' && z > 0.82) {                                    // bowel poking out of the right groin
          ell(-0.62, -0.42, 0.12, 0.09, 30); ell(-0.62, -0.44, 0.07, 0.04, -900);
          ell(-0.66, -0.5, 0.16, 0.12, -100);
        }
      }
    }
    for (let i = 0; i < A.length; i++) A[i] += (r() - 0.5) * 22;           // quantum noise
    return A;
  }
  render(canvas, z, win) {
    const N = this.N, A = this.slice(z), g = canvas.getContext('2d');
    if (canvas.width !== N) { canvas.width = N; canvas.height = N; }
    const img = g.createImageData(N, N), d = img.data, lo = win.l - win.w / 2;
    for (let i = 0; i < A.length; i++) { const c = Math.max(0, Math.min(255, (A[i] - lo) / win.w * 255)); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = c; d[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    g.fillStyle = '#ffd400'; g.font = '9px monospace';
    g.fillText('R', 4, N / 2); g.fillText('L', N - 10, N / 2);
  }
}
export const CT_WINDOWS = {
  soft: { label: 'Soft tissue', l: 40, w: 400 },
  lung: { label: 'Lung', l: -600, w: 1500 },
  bone: { label: 'Bone', l: 400, w: 1800 },
  brain: { label: 'Brain', l: 40, w: 80 },
};
