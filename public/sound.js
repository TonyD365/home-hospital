// Operating-room sound engine: everything synthesized with WebAudio (no audio files).
let ctx = null, master = null, noiseBuf = null;
let muted = localStorage.getItem('orMute') === '1';
const S = { nextBeat: 0, nextBreath: 0, energy: null, alarmAt: 0, pump: null };

export function audioInit() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export const isMuted = () => muted;
export function toggleMute() { muted = !muted; localStorage.setItem('orMute', muted ? '1' : '0'); if (master) master.gain.value = muted ? 0 : 0.8; return muted; }

function tone(freq, dur, vol = 0.1, type = 'sine', at = 0, slide = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol, filt = 'bandpass', f = 1500, q = 1, at = 0, env = 'pluck') {
  if (!ctx) return;
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), bf = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf; s.loop = true; bf.type = filt; bf.frequency.value = f; bf.Q.value = q;
  g.gain.setValueAtTime(0, t);
  if (env === 'swell') { g.gain.linearRampToValueAtTime(vol, t + dur * 0.45); g.gain.linearRampToValueAtTime(0, t + dur); }
  else { g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); }
  s.connect(bf); bf.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.05);
}

// ---- one-shots ----
export const sfx = {
  clip() { noise(0.05, 0.5, 'highpass', 3000, 1); tone(2400, 0.04, 0.12, 'square'); tone(1200, 0.06, 0.1, 'triangle', 0.03); },
  snip() { noise(0.035, 0.45, 'highpass', 4500, 1); noise(0.04, 0.35, 'highpass', 3800, 1, 0.06); },
  grab() { tone(320, 0.06, 0.08, 'triangle', 0, -80); noise(0.04, 0.15, 'lowpass', 900); },
  release() { tone(260, 0.06, 0.06, 'triangle', 0, 80); },
  needle() { tone(1800, 0.03, 0.06, 'sine'); noise(0.08, 0.12, 'bandpass', 2500, 3, 0.02); },
  thread() { noise(0.35, 0.12, 'bandpass', 1800, 6, 0, 'swell'); },
  knot() { tone(660, 0.1, 0.08); tone(880, 0.14, 0.08, 'sine', 0.1); },
  tear() { noise(0.35, 0.5, 'lowpass', 700, 1); tone(110, 0.3, 0.15, 'sawtooth', 0, -50); },
  suction() { noise(1.2, 0.18, 'bandpass', 900, 0.8, 0, 'swell'); noise(1.2, 0.08, 'highpass', 4000, 1, 0.1, 'swell'); },
  swap() { tone(220, 0.25, 0.05, 'sawtooth', 0, 160); noise(0.3, 0.06, 'bandpass', 1200, 2, 0, 'swell'); },
  ok() { tone(880, 0.09, 0.07); tone(1320, 0.14, 0.07, 'sine', 0.09); },
  warn() { tone(520, 0.18, 0.08, 'triangle'); },
  error() { tone(300, 0.2, 0.1, 'square'); tone(240, 0.3, 0.1, 'square', 0.2); },
  done() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.3, 0.07, 'sine', i * 0.12)); },
  fail() { [440, 370, 311, 262].forEach((f, i) => tone(f, 0.4, 0.08, 'triangle', i * 0.18)); },
};

// ---- continuous OR ambience, call every frame ----
// v = { hr, spo2, bp, energy: '' | 'cut' | 'coag', vent: bool, pump: bool, alarm: 0|1|2 }
export function orTick(v) {
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  // pulse oximeter: one beep per heartbeat, pitch falls as saturation falls
  if (v.hr > 0) {
    if (now >= S.nextBeat) {
      const f = 440 + (Math.max(80, Math.min(100, v.spo2)) - 80) * 22;
      tone(f, 0.09, 0.05, 'sine');
      S.nextBeat = Math.max(now, S.nextBeat) + 60 / Math.max(30, v.hr);
      if (S.nextBeat < now) S.nextBeat = now + 60 / v.hr;
    }
  } else S.nextBeat = now + 0.5;
  // ventilator: inspiration hiss + exhale every 5 s
  if (v.vent && now >= S.nextBreath) { noise(1.4, 0.035, 'bandpass', 700, 0.7, 0, 'swell'); noise(1.8, 0.02, 'lowpass', 400, 1, 1.9, 'swell'); S.nextBreath = now + 5; }
  // heart-lung machine roller pump hum
  if (v.pump && !S.pump) {
    const o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = 62; lfo.frequency.value = 1.6; lg.gain.value = 0.02; g.gain.value = 0.025;
    lfo.connect(lg); lg.connect(g.gain); o.connect(g); g.connect(master); o.start(); lfo.start(); S.pump = { o, lfo };
  } else if (!v.pump && S.pump) { S.pump.o.stop(); S.pump.lfo.stop(); S.pump = null; }
  // electrosurgery generator: yellow = steady high buzz, blue = pulsed lower tone
  if (v.energy !== (S.energy && S.energy.kind)) {
    if (S.energy) { S.energy.g.gain.setTargetAtTime(0, now, 0.02); const o = S.energy; setTimeout(() => { o.nodes.forEach(n => n.stop()); }, 200); S.energy = null; }
    if (v.energy) {
      const cut = v.energy === 'cut', g = ctx.createGain(), o = ctx.createOscillator(), nodes = [o];
      o.type = 'square'; o.frequency.value = cut ? 590 : 470;
      g.gain.value = 0; g.gain.setTargetAtTime(0.05, now, 0.01);
      if (!cut) { const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.type = 'square'; lfo.frequency.value = 9; lg.gain.value = 0.04; lfo.connect(lg); lg.connect(g.gain); lfo.start(); nodes.push(lfo); }
      const s = ctx.createBufferSource(), bf = ctx.createBiquadFilter(), ng = ctx.createGain();
      s.buffer = noiseBuf; s.loop = true; bf.type = 'highpass'; bf.frequency.value = 2500; ng.gain.value = 0.5;  // tissue sizzle
      s.connect(bf); bf.connect(ng); ng.connect(g); s.start(); nodes.push(s);
      o.connect(g); g.connect(master); o.start();
      S.energy = { kind: v.energy, g, nodes };
    }
  }
  // patient monitor alarm: medium = 3 beeps every 6 s, high = 5 fast beeps every 3 s
  if (v.alarm && now >= S.alarmAt) {
    if (v.alarm >= 2) { [0, 0.15, 0.3, 0.6, 0.75].forEach(t => tone(960, 0.12, 0.09, 'square', t)); S.alarmAt = now + 3; }
    else { [0, 0.25, 0.5].forEach(t => tone(700, 0.18, 0.06, 'triangle', t)); S.alarmAt = now + 6; }
  }
}
export function orStop() { if (S.energy) { S.energy.nodes.forEach(n => n.stop()); S.energy = null; } if (S.pump) { S.pump.o.stop(); S.pump.lfo.stop(); S.pump = null; } }
