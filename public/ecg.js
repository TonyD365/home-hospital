// Synthetic ECG: per-lead beat templates and rhythm generators, plus a 12-lead paper renderer.
export const LEADS = ['I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];
// amplitudes in mV: P, Q, R, S, T
const AMP = {
  I: [0.1, -0.05, 0.6, -0.1, 0.2], II: [0.15, -0.08, 1.0, -0.15, 0.3], III: [0.05, -0.05, 0.45, -0.15, 0.1],
  aVR: [-0.12, 0, -0.75, 0.1, -0.22], aVL: [0.05, -0.04, 0.3, -0.25, 0.08], aVF: [0.1, -0.06, 0.7, -0.12, 0.2],
  V1: [0.08, 0, 0.2, -1.0, -0.05], V2: [0.08, 0, 0.4, -1.3, 0.45], V3: [0.08, 0, 0.8, -0.8, 0.5],
  V4: [0.08, -0.05, 1.3, -0.45, 0.5], V5: [0.08, -0.08, 1.4, -0.2, 0.4], V6: [0.08, -0.08, 1.1, -0.1, 0.3],
};
const STEMI = { V1: 0.15, V2: 0.35, V3: 0.4, V4: 0.3, I: 0.1, aVL: 0.12, II: -0.05, III: -0.12, aVF: -0.08 };
export const RHYTHMS = {
  nsr: 'Sinus rhythm', tachy: 'Sinus tachycardia', af: 'Atrial fibrillation', stemi: 'Sinus rhythm with ST elevation (anterior)',
  rbbb: 'Sinus rhythm, right bundle branch block', vf: 'Ventricular fibrillation', vt: 'Ventricular tachycardia',
  asystole: 'Asystole', chb: 'Complete heart block', brady: 'Sinus bradycardia',
};
export const SHOCKABLE = r => r === 'vf' || r === 'vt';
const g = (t, m, s) => Math.exp(-((t - m) * (t - m)) / (2 * s * s));

// A rhythm source: call v(lead, t) for voltage. Deterministic per seed, so leads stay in step.
export class Heart {
  constructor(rhythm = 'nsr', hr = 76, seed = 1) { this.set(rhythm, hr); this.seed = seed; }
  set(rhythm, hr) {
    this.rhythm = rhythm; this.hr = hr || 76;
    const r = this.rhythm;
    if (r === 'tachy') this.hr = Math.max(this.hr, 105);
    if (r === 'brady') this.hr = Math.min(this.hr, 48);
    if (r === 'vt') this.hr = 180;
    this.beats = null;
  }
  // beat start times up to tEnd (irregular for AF)
  beatTimes(tEnd) {
    if (this.beats && this.beatsEnd >= tEnd) return this.beats;
    const B = [], P = []; let t = -1.5, k = this.seed * 13 + 1;
    const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647);
    while (t < tEnd + 2) {
      B.push(t);
      const rr = 60 / this.hr;
      t += this.rhythm === 'af' ? rr * (0.6 + rnd() * 0.8) : rr * (0.98 + rnd() * 0.04);
    }
    if (this.rhythm === 'chb') { let p = -1.5; while (p < tEnd + 2) { P.push(p); p += 60 / 78; } }
    this.beats = B; this.pwaves = P; this.beatsEnd = tEnd + 2;
    return B;
  }
  v(lead, t) {
    const r = this.rhythm, A = AMP[lead];
    if (r === 'asystole') return 0.02 * Math.sin(t * 1.3 + lead.length);
    if (r === 'vf') {
      const s = this.seed;
      return 0.45 * Math.sin(t * 31 + Math.sin(t * 3.1 + s) * 2) * (0.6 + 0.4 * Math.sin(t * 0.9 + s)) * (lead === 'aVR' ? -1 : 1) + 0.15 * Math.sin(t * 47 + s);
    }
    const B = this.beatTimes(t);
    let i = B.length - 1; while (i > 0 && B[i] > t) i--;
    let y = 0;
    for (const b of [B[i - 1], B[i], B[i + 1]]) {
      if (b == null) continue;
      const u = t - b;
      if (u < -0.3 || u > 0.8) continue;
      if (r === 'vt') { y += 1.2 * Math.sin(Math.max(0, Math.min(1, u / 0.33)) * Math.PI * 2) * (A[2] > 0 ? 1 : -1) * 0.9; continue; }
      const wide = r === 'rbbb';
      if (r !== 'af' && r !== 'chb') y += A[0] * g(u, 0.06, 0.022);
      y += A[1] * g(u, 0.155, 0.008) + A[2] * g(u, 0.175, wide ? 0.014 : 0.011) + A[3] * g(u, 0.2, wide ? 0.02 : 0.011);
      if (wide && (lead === 'V1' || lead === 'V2')) y += 0.7 * g(u, 0.245, 0.016);
      if (wide && (lead === 'I' || lead === 'V5' || lead === 'V6')) y += -0.25 * g(u, 0.25, 0.025);
      y += A[4] * g(u, 0.42, 0.05) * (r === 'stemi' && (STEMI[lead] || 0) > 0.2 ? 1.6 : 1);
      if (r === 'stemi') { const e = STEMI[lead] || 0; y += e * (1 / (1 + Math.exp(-(u - 0.21) * 90))) * (1 / (1 + Math.exp((u - 0.38) * 40))); }
    }
    if (r === 'chb') for (const p of this.pwaves) { const u = t - p; if (u > -0.1 && u < 0.2) y += A[0] * g(u, 0.05, 0.022); }
    if (r === 'af') y += 0.04 * Math.sin(t * 37) + 0.03 * Math.sin(t * 53 + 1);
    return y;
  }
}

// 12-lead ECG on paper: 3×4 grid of 2.5 s + 10 s rhythm strip (lead II). 25 mm/s, 10 mm/mV.
export function renderECG(canvas, heart, opts = {}) {
  const mm = opts.mm || 4, W = 260 * mm, H = 165 * mm;
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff8f6'; c.fillRect(0, 0, W, H);
  for (let x = 0; x <= W; x += mm) { c.strokeStyle = x % (5 * mm) ? '#f6d4cf' : '#eba79e'; c.lineWidth = x % (5 * mm) ? 0.5 : 1; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); }
  for (let y = 0; y <= H; y += mm) { c.strokeStyle = y % (5 * mm) ? '#f6d4cf' : '#eba79e'; c.lineWidth = y % (5 * mm) ? 0.5 : 1; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
  const top = 22 * mm, rowH = 33 * mm, x0 = 10 * mm, colW = 62.5 * mm;
  const noise = opts.noise || 0;
  const trace = (lead, t0, dur, x, y) => {
    c.strokeStyle = '#111'; c.lineWidth = 1.4; c.beginPath();
    for (let i = 0; i <= dur * 25 * mm; i++) {
      const t = t0 + i / (25 * mm), v = heart.v(lead, t) + (noise ? noise * (Math.sin(t * 61) * 0.5 + Math.sin(t * 7.3) * 0.5 + (Math.sin(t * 997) * 0.3)) : 0);
      const px = x + i, py = y - v * 10 * mm;
      i ? c.lineTo(px, py) : c.moveTo(px, py);
    }
    c.stroke();
    c.fillStyle = '#111'; c.font = `600 ${3.4 * mm}px -apple-system, Helvetica, sans-serif`; c.fillText(lead, x + 1.5 * mm, y - 7 * mm);
  };
  // calibration pulse
  const cal = y => { c.strokeStyle = '#111'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(2 * mm, y); c.lineTo(4 * mm, y); c.lineTo(4 * mm, y - 10 * mm); c.lineTo(9 * mm, y - 10 * mm); c.lineTo(9 * mm, y); c.lineTo(10 * mm, y); c.stroke(); };
  const grid = [['I', 'aVR', 'V1', 'V4'], ['II', 'aVL', 'V2', 'V5'], ['III', 'aVF', 'V3', 'V6']];
  grid.forEach((row, ri) => { const y = top + ri * rowH + rowH * 0.55; cal(y); row.forEach((L, ci) => trace(L, ci * 2.5, 2.5, x0 + ci * colW, y)); });
  const ry = top + 3 * rowH + rowH * 0.55; cal(ry); trace('II', 0, 10, x0, ry);
  c.fillStyle = '#111'; c.font = `600 ${3.6 * mm}px -apple-system, Helvetica, sans-serif`;
  c.fillText(opts.title || '', 3 * mm, 6 * mm);
  c.font = `${3 * mm}px -apple-system, Helvetica, sans-serif`; c.fillStyle = '#444';
  c.fillText(opts.line2 || '', 3 * mm, 11 * mm);
  c.fillText('25 mm/s   10 mm/mV   0.05–150 Hz', W - 70 * mm, 6 * mm);
  c.fillText(opts.line3 || '', 3 * mm, 16 * mm);
}

// Live sweep trace for monitors: draws into a canvas with an erase bar.
export class Sweep {
  constructor(canvas, color, fn, { speed = 120, scale = 40, mid = 0.55 } = {}) {
    Object.assign(this, { canvas, color, fn, speed, scale, mid }); this.x = 0; this.lastY = null;
  }
  step(t, dt) {
    const c = this.canvas.getContext('2d'), W = this.canvas.width, H = this.canvas.height, dpr = devicePixelRatio || 1;
    const n = Math.max(1, Math.round(this.speed * dt * dpr));
    for (let i = 0; i < n; i++) {
      const tt = t - (n - i) / (this.speed * dpr);
      const y = H * this.mid - this.fn(tt) * this.scale * dpr;
      c.fillStyle = '#05080a'; c.fillRect(this.x + 1, 0, 14 * dpr, H);
      c.strokeStyle = this.color; c.lineWidth = 2 * dpr; c.lineCap = 'round';
      c.beginPath(); c.moveTo(this.x, this.lastY ?? y); c.lineTo(this.x + 1, y); c.stroke();
      this.lastY = y; this.x++;
      if (this.x >= W) { this.x = 0; this.lastY = null; }
    }
  }
}
