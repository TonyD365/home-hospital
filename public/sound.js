// Operating-room sound engine, synthesised with WebAudio (no audio files, so nothing to license).
// Modelled on how the real equipment sounds:
//  - pulse oximeter: one short tone per beat; pitch drops about a semitone for every 1% fall in SpO2
//  - IEC 60601-1-8 alarms: high priority = 3 + 2 pulses repeated, medium = 3 pulses, low = 2 pulses;
//    each pulse is a tone with several harmonics, which is what makes monitor alarms sound "hard"
//  - electrosurgical generator: a steady activation tone (cut higher than coag) plus the sizzle and
//    crackle of tissue; coag crackles more because it sparks
//  - robot: quiet servo whine that follows how fast the arms move
//  - room: laminar-flow ventilation hiss, anaesthesia ventilator bellows with a valve click,
//    insufflator gas hiss while it is filling, suction slurp
let ctx = null, master = null, noiseBuf = null, brownBuf = null;
let muted = localStorage.getItem('orMute') === '1';
const S = { nextBeat: 0, nextBreath: 0, energy: null, alarmAt: 0, pump: null, room: null, servo: null, gas: null, crackleAt: 0 };

export function audioInit() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3;
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(comp); comp.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  brownBuf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const b = brownBuf.getChannelData(0); let last = 0; for (let i = 0; i < b.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
}
export const isMuted = () => muted;
export function toggleMute() { muted = !muted; localStorage.setItem('orMute', muted ? '1' : '0'); if (master) master.gain.value = muted ? 0 : 0.9; return muted; }

// a tone made of a fundamental and a few harmonics, with a short attack and release
function voice(freq, dur, vol = 0.1, harm = [1], at = 0, attack = 0.008) {
  if (!ctx) return;
  const t = ctx.currentTime + at, g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.setValueAtTime(vol, t + Math.max(attack, dur - 0.02)); g.gain.linearRampToValueAtTime(0, t + dur);
  g.connect(master);
  harm.forEach((a, i) => { if (!a) return; const o = ctx.createOscillator(), hg = ctx.createGain(); o.frequency.value = freq * (i + 1); hg.gain.value = a; o.connect(hg); hg.connect(g); o.start(t); o.stop(t + dur + 0.02); });
}
function noise(dur, vol, filt = 'bandpass', f = 1500, q = 1, at = 0, env = 'pluck', buf) {
  if (!ctx) return;
  const t = ctx.currentTime + at, s = ctx.createBufferSource(), bf = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf || noiseBuf; s.loop = true; s.loopStart = Math.random(); bf.type = filt; bf.frequency.value = f; bf.Q.value = q;
  g.gain.setValueAtTime(0, t);
  if (env === 'swell') { g.gain.linearRampToValueAtTime(vol, t + dur * 0.45); g.gain.linearRampToValueAtTime(0, t + dur); }
  else { g.gain.linearRampToValueAtTime(vol, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); }
  s.connect(bf); bf.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  return bf;
}
// a looping filtered noise bed with a gain we can ramp
function bed(filt, f, q, vol, buf) {
  const s = ctx.createBufferSource(), bf = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = buf || noiseBuf; s.loop = true; bf.type = filt; bf.frequency.value = f; bf.Q.value = q; g.gain.value = vol;
  s.connect(bf); bf.connect(g); g.connect(master); s.start(0, Math.random());
  return { s, bf, g };
}
const click = (at = 0, vol = 0.12, f = 3500) => noise(0.012, vol, 'highpass', f, 0.7, at);

// ---- one-shots ----
export const sfx = {
  // polymer clip: the applier's ratchet, then the latch snapping shut
  clip() { [0, 0.025, 0.05].forEach(t => click(t, 0.08, 2500)); click(0.1, 0.22, 1800); noise(0.05, 0.1, 'bandpass', 900, 2, 0.1); },
  // curved scissors: two blades shearing (metallic ring + short shear noise)
  snip() { noise(0.03, 0.25, 'bandpass', 5200, 2); voice(3100, 0.07, 0.02, [1, 0, 0.4], 0.005); noise(0.025, 0.18, 'bandpass', 4300, 2, 0.05); },
  grab() { click(0, 0.08, 1500); noise(0.05, 0.06, 'lowpass', 600, 1, 0.01); },
  release() { click(0, 0.05, 1200); },
  needle() { noise(0.06, 0.08, 'bandpass', 2600, 4); click(0.04, 0.05, 4000); },
  thread() { noise(0.45, 0.05, 'bandpass', 2100, 8, 0, 'swell'); },
  knot() { noise(0.12, 0.06, 'bandpass', 1700, 6); noise(0.15, 0.06, 'bandpass', 1500, 6, 0.14); },
  tear() { noise(0.4, 0.35, 'lowpass', 500, 1, 0, 'swell', brownBuf); noise(0.25, 0.15, 'bandpass', 1400, 1.5, 0.05); },
  // Yankauer / laparoscopic suction: wet slurp with a wobbling resonance and air at the end
  suction() {
    if (!ctx) return;
    const bf = noise(1.3, 0.22, 'bandpass', 700, 3, 0, 'swell');
    if (bf) { const t = ctx.currentTime; for (let i = 0; i < 12; i++) bf.frequency.setValueAtTime(450 + Math.random() * 900, t + i * 0.1); }
    noise(0.9, 0.08, 'highpass', 3500, 0.7, 0.5, 'swell');
  },
  swap() { [0, 0.18].forEach(t => click(t, 0.12, 1600)); noise(0.35, 0.04, 'bandpass', 900, 2, 0.05, 'swell'); },
  ok() { voice(988, 0.09, 0.05, [1, 0.3]); voice(1319, 0.12, 0.05, [1, 0.3], 0.09); },
  warn() { voice(659, 0.16, 0.06, [1, 0.5, 0.3]); },
  error() { voice(392, 0.18, 0.07, [1, 0.6, 0.4, 0.2]); voice(330, 0.25, 0.07, [1, 0.6, 0.4, 0.2], 0.2); },
  done() { [523, 659, 784].forEach((f, i) => voice(f, 0.22, 0.05, [1, 0.3], i * 0.13)); },
  fail() { [392, 330, 262].forEach((f, i) => voice(f, 0.35, 0.06, [1, 0.5, 0.3], i * 0.2)); },
};

// IEC 60601-1-8 style alarm pulses: harmonic-rich tone, fixed pitch, ~150 ms pulses
const ALARM_H = [1, 0.7, 0.5, 0.35, 0.25];
function alarmBurst(level) {
  const f = 523;  // C5
  if (level >= 2) { [0, 0.2, 0.4, 0.8, 1.0].forEach(t => voice(f, 0.15, 0.06, ALARM_H, t, 0.02)); return 2.6; }         // 3 + 2 pulses, repeats
  if (level === 1) { [0, 0.25, 0.5].forEach(t => voice(f * 0.84, 0.2, 0.045, ALARM_H, t, 0.03)); return 7; }             // 3 pulses
  return 0;
}

// ---- continuous OR sound, call every frame ----
// v = { hr, spo2, bp, energy: '' | 'cut' | 'coag', vent, pump, alarm: 0|1|2, motion: 0..1, insuff: 0|1, phase }
export function orTick(v) {
  if (!ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  // room: laminar-flow ventilation and equipment fans, always on, low
  if (!S.room) S.room = [bed('lowpass', 380, 0.5, 0.05, brownBuf), bed('bandpass', 1800, 0.4, 0.004)];
  // pulse oximeter: short tone per beat, a semitone lower for each 1% below 100
  if (v.hr > 0) {
    if (now >= S.nextBeat) {
      const sat = Math.max(70, Math.min(100, v.spo2)), f = 880 * Math.pow(2, (sat - 100) / 12);
      voice(f, 0.11, 0.045, [1, 0.25, 0.08], 0, 0.004);
      S.nextBeat = Math.max(now, S.nextBeat) + 60 / Math.max(30, v.hr);
      if (S.nextBeat < now) S.nextBeat = now + 60 / v.hr;
    }
  } else S.nextBeat = now + 0.5;
  // anaesthesia ventilator: bellows push (inspiration), valve click, passive exhalation, ~12 breaths/min
  if (v.vent && now >= S.nextBreath) {
    noise(1.5, 0.03, 'bandpass', 520, 0.8, 0, 'swell', brownBuf); click(1.55, 0.05, 1200); noise(2.2, 0.018, 'lowpass', 350, 0.7, 1.6, 'swell', brownBuf);
    S.nextBreath = now + 5;
  }
  // heart-lung machine roller pump: rhythmic thump of the rollers on the tubing
  if (v.pump && !S.pump) {
    const o = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = 55; lp.type = 'lowpass'; lp.frequency.value = 220; lfo.type = 'square'; lfo.frequency.value = 1.4; lg.gain.value = 0.025; g.gain.value = 0.03;
    lfo.connect(lg); lg.connect(g.gain); o.connect(lp); lp.connect(g); g.connect(master); o.start(); lfo.start(); S.pump = { o, lfo };
  } else if (!v.pump && S.pump) { S.pump.o.stop(); S.pump.lfo.stop(); S.pump = null; }
  // robot servos: a soft whine whose level and pitch follow arm speed
  if (!S.servo) { const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), bp = ctx.createBiquadFilter(); o.type = 'sawtooth'; o2.type = 'triangle'; o.frequency.value = 180; o2.frequency.value = 1450; bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 1.5; g.gain.value = 0; o.connect(bp); o2.connect(bp); bp.connect(g); g.connect(master); o.start(); o2.start(); S.servo = { o, o2, g }; }
  { const m = v.motion || 0; S.servo.g.gain.setTargetAtTime(m * 0.018, now, 0.06); S.servo.o.frequency.setTargetAtTime(150 + m * 120, now, 0.1); S.servo.o2.frequency.setTargetAtTime(1300 + m * 600, now, 0.1); }
  // insufflator: gas hiss through the tubing while it is filling the abdomen
  if (!S.gas) S.gas = bed('bandpass', 2600, 0.9, 0);
  S.gas.g.gain.setTargetAtTime(v.insuff ? 0.03 : 0, now, 0.3);
  // electrosurgical generator
  if (v.energy !== (S.energy && S.energy.kind)) {
    if (S.energy) { const o = S.energy; o.g.gain.setTargetAtTime(0, now, 0.015); setTimeout(() => o.nodes.forEach(n => { try { n.stop(); } catch (e) {} }), 200); S.energy = null; }
    if (v.energy) {
      const cut = v.energy === 'cut', g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(1, now, 0.01); g.connect(master);
      // activation tone: a clean steady tone from the generator (cut higher, coag lower)
      const tg = ctx.createGain(); tg.gain.value = 0.035; tg.connect(g);
      const nodes = [];
      [[1, 1], [2, 0.18], [3, 0.06]].forEach(([k, a]) => { const o = ctx.createOscillator(), og = ctx.createGain(); o.frequency.value = (cut ? 740 : 587) * k; og.gain.value = a; o.connect(og); og.connect(tg); o.start(); nodes.push(o); });
      // tissue: steam hiss (cut smooth, coag rougher)
      const s = ctx.createBufferSource(), bf = ctx.createBiquadFilter(), ng = ctx.createGain();
      s.buffer = noiseBuf; s.loop = true; bf.type = 'bandpass'; bf.frequency.value = cut ? 5200 : 3800; bf.Q.value = 0.6; ng.gain.value = cut ? 0.09 : 0.06;
      s.connect(bf); bf.connect(ng); ng.connect(g); s.start(0, Math.random()); nodes.push(s);
      S.energy = { kind: v.energy, g, nodes };
    }
  }
  // crackle: tiny sparks and bursting fluid while energy is on, denser for coag
  if (S.energy && now >= S.crackleAt) {
    const coag = S.energy.kind === 'coag';
    noise(0.008 + Math.random() * 0.012, (coag ? 0.18 : 0.08) * (0.4 + Math.random() * 0.6), 'highpass', 1500 + Math.random() * 3000, 0.7);
    S.crackleAt = now + (coag ? 0.015 : 0.04) + Math.random() * (coag ? 0.05 : 0.09);
  }
  // patient monitor alarm
  if (v.alarm && now >= S.alarmAt) S.alarmAt = now + alarmBurst(v.alarm);
}
export function orStop() {
  if (S.energy) { S.energy.nodes.forEach(n => { try { n.stop(); } catch (e) {} }); S.energy = null; }
  if (S.pump) { S.pump.o.stop(); S.pump.lfo.stop(); S.pump = null; }
  if (S.servo) { S.servo.g.gain.value = 0; }
  if (S.gas) S.gas.g.gain.value = 0;
  if (S.room) { S.room.forEach(r => r.s.stop()); S.room = null; }
}
