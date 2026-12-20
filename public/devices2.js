// Bedside devices: ECG, monitor/defibrillator, stethoscope, glucometer, ventilator, infusion pump,
// endoscopy, fundoscopy/otoscopy and MRI. Each runs inside the exam-device page (tablet or computer).
import { CASES, DEVICES, INFUSIONS, LAB_TESTS, physio, makeLabs, esc } from './hosp.js';
import { Heart, LEADS, RHYTHMS, SHOCKABLE, renderECG, Sweep } from './ecg.js';
import { CTVolume } from './imaging.js';
import { beep } from './common.js';
import { runScope3D } from './scope3d.js';

let AC = null;
const ac = () => { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; };
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fitCanvas = c => { const d = devicePixelRatio || 1; c.width = Math.round(c.clientWidth * d); c.height = Math.round(c.clientHeight * d); };
const now = () => performance.now() / 1000;
const hhmmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// Body outline used by the ECG, stethoscope and defibrillator. Coordinates in a 300×420 box.
const BODY = `<path d="M150 14c-22 0-36 16-36 38 0 16 8 28 18 34v14c-36 6-64 22-74 54-8 26-10 70-12 104l-10 120h32l12-118c2-20 6-40 12-54l4 64c-4 34-6 60-6 96h120c0-36-2-62-6-96l4-64c6 14 10 34 12 54l12 118h32l-10-120c-2-34-4-78-12-104-10-32-38-48-74-54v-14c10-6 18-18 18-34 0-22-14-38-36-38z" fill="#e9d3c4" stroke="#b89a88" stroke-width="2"/>
  <path d="M120 128c10 8 50 8 60 0M150 112v100" fill="none" stroke="#c9ad9b" stroke-width="1.5"/>`;
const bodySvg = (extra, id = 'body') => `<svg id="${id}" viewBox="0 0 300 420" class="bodysvg">${BODY}${extra}</svg>`;
const svgPoint = (svg, e) => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 300, (e.clientY - r.top) / r.height * 420]; };

export function runDevice(kind, job, env) {
  const fn = { ecg: runECG, mon: runMonitor, steth: runSteth, gluc: runGluc, vent: runVent, pump: runPump, egd: runScope, colon: runScope, eye: runEyeEar, ear: runEyeEar, mri_head: runMRI, mri_abdomen: runMRI }[kind];
  return fn(job, env, kind);
}

// ============================ 12-LEAD ECG ============================
const ELECTRODES = [
  ['RA', 'Right arm', 70, 150], ['LA', 'Left arm', 230, 150], ['RL', 'Right leg', 112, 400], ['LL', 'Left leg', 188, 400],
  ['V1', '4th space, right of sternum', 140, 176], ['V2', '4th space, left of sternum', 160, 176], ['V3', 'Between V2 and V4', 172, 186],
  ['V4', '5th space, mid-clavicular', 184, 196], ['V5', 'Anterior axillary line', 198, 198], ['V6', 'Mid-axillary line', 212, 200],
];
function runECG({ p, o }, env) {
  const ph = physio(p.scenario), heart = new Heart(ph.rhythm === 'vf' ? 'vf' : ph.rhythm, ph.hr, p.id.length + 3);
  env.head('12-lead ECG', p.name);
  env.main.innerHTML = `<div class="xr"><div class="xrview dvbody">${bodySvg(ELECTRODES.map(([k, , x, y], i) => `<g class="el" data-i="${i}"><circle cx="${x}" cy="${y}" r="9"/><text x="${x}" y="${y + 3.5}">${k}</text></g>`).join(''))}
      <canvas id="ecgLive" class="ecglive"></canvas></div>
    <div class="xrpanel"><div class="tech" id="ecgStep"></div>
      <div class="kvrow"><span>Leads on</span><b id="ecgN">0/10</b></div>
      <div class="kvrow"><span>Signal</span><b id="ecgQ">—</b></div>
      <button class="expose" id="ecgGo" disabled><span>ACQUIRE 10 s</span></button>
      <div class="xact"><button class="ok" id="ecgSend" disabled>Send to doctor</button></div></div></div>`;
  let placed = 0, acq = null, raf = 0, wrong = 0, motion = 0, noise = 0, done = null;
  const els = [...env.main.querySelectorAll('.el')];
  const upd = () => {
    els.forEach((g, i) => g.setAttribute('class', 'el' + (i < placed ? ' on' : i === placed ? ' next' : '')));
    $('ecgN').textContent = `${placed}/10`;
    $('ecgStep').textContent = placed < 10 ? `Stick electrode ${ELECTRODES[placed][0]}: ${ELECTRODES[placed][1]}. Tap the flashing spot.`
      : acq ? 'Recording… the patient must lie still and not talk.' : done ? 'Done. Check the tracing, then send it.' : 'All leads on. Ask the patient to lie still, then acquire.';
    $('ecgGo').disabled = placed < 10 || !!acq; $('ecgSend').disabled = !done;
  };
  env.main.querySelector('#body').onpointerdown = e => {
    if (placed >= 10) return;
    const [x, y] = svgPoint(e.currentTarget, e), [, , ex, ey] = ELECTRODES[placed];
    if (Math.hypot(x - ex, y - ey) < 16) { placed++; beep(1100, 0.04); }
    else { wrong++; beep(220, 0.12); env.toast(`That isn't where ${ELECTRODES[placed][0]} goes`); }
    upd();
  };
  const onMotion = e => { const a = e.accelerationIncludingGravity || {}; motion = Math.max(motion * 0.9, Math.abs((a.x || 0)) + Math.abs((a.y || 0)) - 9.8 > 3 ? 1 : 0); };
  addEventListener('devicemotion', onMotion);
  const live = $('ecgLive'); fitCanvas(live);
  const sw = new Sweep(live, '#59d98e', t => heart.v('II', t) + noise * Math.sin(t * 80), { speed: 90, scale: 26 });
  let t0 = now(), last = now(), shake = 0;
  const loop = () => {
    const t = now(), dt = t - last; last = t;
    if (placed >= 10) { noise = noise * 0.92 + (motion + shake) * 0.08; shake *= 0.9; sw.step(t - t0, dt); }
    if (acq) { acq.q = Math.max(acq.q, noise); $('ecgQ').textContent = noise > 0.25 ? 'Movement artefact' : 'Good'; if (t - acq.start > 10) finish(); }
    raf = requestAnimationFrame(loop);
  };
  // on a computer, moving the mouse over the tracing counts as patient movement
  live.onpointermove = () => { if (acq) shake = 1; };
  const finish = () => {
    const c = document.createElement('canvas');
    renderECG(c, heart, { title: `${p.name}  ·  ${p.id}  ·  ${p.age || ''}${p.sex || ''}`, line2: `Vent. rate ${Math.round(ph.rhythm === 'vf' ? 0 : heart.hr)} bpm`, line3: new Date().toLocaleString(), noise: acq.q > 0.25 ? 0.12 : 0 });
    done = { img: c.toDataURL('image/png'), artefact: acq.q > 0.25 };
    acq = null; beep(1300, 0.1);
    $('ecgLive').style.display = 'none';
    env.main.querySelector('.xrview').insertAdjacentHTML('beforeend', `<img class="ecgout" src="${done.img}">`);
    upd();
  };
  $('ecgGo').onclick = () => { acq = { start: now(), q: 0 }; beep(900, 0.05); upd(); };
  $('ecgSend').onclick = () => env.done({ img: done.img, ecg: { rhythm: heart.rhythm, hr: Math.round(heart.hr) },
    tech: `12 leads · ${wrong ? wrong + ' misplaced attempt(s) · ' : ''}${done.artefact ? 'movement artefact present' : 'clean tracing'}` });
  env.cleanup(() => { cancelAnimationFrame(raf); removeEventListener('devicemotion', onMotion); });
  upd(); raf = requestAnimationFrame(loop);
}

// ====================== MONITOR / DEFIBRILLATOR ======================
function runMonitor({ p, o }, env) {
  const ph = physio(p.scenario);
  const S = { rhythm: ph.rhythm, hr: ph.hr, sys: ph.bp[0], dia: ph.bp[1], spo2: ph.spo2, rr: ph.rr, arrest: !!ph.arrest, pads: 0, energy: 200, charge: 0, charging: false, sync: false, cpr: [], shocks: 0, adr: 0, log: [], t0: now(), rosc: false, nibp: null, pace: false };
  const heart = new Heart(S.rhythm, S.hr, 7);
  const log = (t) => { S.log.push(`${hhmmss(now() - S.t0)}  ${t}`); $('mLog').innerHTML = S.log.slice(-7).map(esc).join('<br>'); };
  env.head('Monitor and defibrillator', p.name);
  env.main.innerHTML = `<div class="mon">
    <div class="monscreen">
      <div class="mrow"><canvas id="mEcg"></canvas><div class="mnum g"><small>HR</small><b id="mHR"></b><i id="mRhy"></i></div></div>
      <div class="mrow"><canvas id="mPl"></canvas><div class="mnum c"><small>SpO₂</small><b id="mSp"></b></div></div>
      <div class="mrow"><canvas id="mCo"></canvas><div class="mnum y"><small>RESP</small><b id="mRR"></b></div></div>
      <div class="mbot"><div class="mnum r"><small>NIBP</small><b id="mBP">--/--</b></div><button id="mNibp">Start NIBP</button><div class="mlog" id="mLog"></div></div>
    </div>
    <div class="defib">
      <div class="dsec"><div class="dlab">1 · PADS</div><div class="padbox">${bodySvg('<g id="pads"></g>', 'pbody')}</div><small id="padTxt">Tap the two pad spots: right of the upper sternum and the left side under the armpit.</small></div>
      <div class="dsec"><div class="dlab">2 · ENERGY</div><div class="seg" id="mJ">${[120, 150, 200].map(j => `<button data-j="${j}">${j} J</button>`).join('')}</div>
        <button class="ghost dbtn" id="mSync">SYNC: off</button><button class="ghost dbtn" id="mPace">Pacing: off</button></div>
      <div class="dsec"><div class="dlab">3 · CHARGE</div><button class="dbig y" id="mCh">CHARGE</button><div class="cbar"><i id="mChBar"></i></div></div>
      <div class="dsec"><div class="dlab">4 · SHOCK</div><button class="dbig r" id="mSh" disabled>${'⚡'.replace('⚡', '')}SHOCK</button><small>Everyone stand clear first.</small></div>
      <div class="dsec"><div class="dlab">CPR & DRUGS</div><div class="cprpad" id="mCpr">Tap here for chest compressions<br><b id="mCprR">—</b></div>
        <button class="ghost dbtn" id="mAdr">Give adrenaline 1 mg</button><button class="ghost dbtn" id="mAmio">Give amiodarone 300 mg</button></div>
      <div class="xact"><button class="ok" id="mSend">End & send record</button></div>
    </div></div>`;
  const cs = ['mEcg', 'mPl', 'mCo'].map(id => { const c = $(id); fitCanvas(c); return c; });
  const pulse = () => !S.arrest || S.rosc;
  const sweeps = [
    new Sweep(cs[0], '#59d98e', t => heart.v('II', t) + (S.cprOn ? 0.5 * Math.sin(t * 2 * Math.PI * 1.8) : 0), { speed: 110, scale: 30 }),
    new Sweep(cs[1], '#43c6ff', t => { if (!pulse() && !S.cprOn) return 0; const B = heart.beatTimes(t); let i = B.length - 1; while (i > 0 && B[i] > t) i--; const u = t - B[i] - 0.2; return u < 0 ? 0 : 0.9 * Math.exp(-u * 4) * Math.sin(Math.min(u * 9, Math.PI)) + 0.2 * Math.exp(-((u - 0.35) ** 2) / 0.003); }, { speed: 110, scale: 40, mid: 0.8 }),
    new Sweep(cs[2], '#ffd257', t => (pulse() ? Math.max(0, Math.sin(t * 2 * Math.PI * S.rr / 60)) : 0), { speed: 60, scale: 36, mid: 0.85 }),
  ];
  // pads
  const PADS = [[118, 140], [210, 210]];
  const pb = env.main.querySelector('#pbody');
  pb.onpointerdown = e => {
    if (S.pads >= 2) return;
    const [x, y] = svgPoint(pb, e), [px, py] = PADS[S.pads];
    if (Math.hypot(x - px, y - py) < 30) { S.pads++; beep(1000, 0.05); if (S.pads === 2) { log('Pads on'); $('padTxt').textContent = 'Pads on. Rhythm visible on the monitor.'; } }
    else { beep(220, 0.1); env.toast(S.pads ? 'Second pad: left side, under the armpit' : 'First pad: right of the upper breastbone'); }
    $('pads').innerHTML = PADS.slice(0, S.pads).map(([x, y]) => `<rect x="${x - 18}" y="${y - 24}" width="36" height="48" rx="6" fill="#f4f6f8" stroke="#555"/>`).join('');
  };
  env.main.querySelectorAll('#mJ [data-j]').forEach(b => b.onclick = () => { S.energy = +b.dataset.j; S.charge = 0; draw(); });
  $('mSync').onclick = () => { S.sync = !S.sync; $('mSync').textContent = `SYNC: ${S.sync ? 'on' : 'off'}`; log(S.sync ? 'Synchronised mode on' : 'Synchronised mode off'); };
  $('mPace').onclick = () => {
    if (S.pads < 2) return env.toast('Put the pads on first');
    S.pace = !S.pace; $('mPace').textContent = `Pacing: ${S.pace ? '70/min' : 'off'}`; log(S.pace ? 'Transcutaneous pacing 70/min' : 'Pacing off');
    if (S.pace && S.rhythm === 'chb') { S.hr = 70; heart.set('nsr', 70); S.sys = 112; S.dia = 70; log('Capture — pulse with every paced beat'); }
  };
  // charge: hold
  let chT = null;
  $('mCh').onpointerdown = e => { e.preventDefault(); if (S.pads < 2) return env.toast('Put the pads on first'); S.charging = true; chT = now(); };
  const stopCh = () => { S.charging = false; };
  $('mCh').onpointerup = $('mCh').onpointerleave = stopCh;
  $('mSh').onclick = () => {
    if (S.charge < 1) return;
    if (S.cprOn) { env.toast('Stop compressions — stand clear!'); return; }
    S.charge = 0; S.shocks++; beep(140, 0.35, 0.2, 'square');
    document.body.classList.add('flash'); setTimeout(() => document.body.classList.remove('flash'), 180);
    log(`Shock ${S.shocks} delivered ${S.energy} J${S.sync ? ' (sync)' : ''}`);
    const r = S.rhythm;
    if (SHOCKABLE(r) || (r === 'af' && S.sync)) {
      const chance = r === 'af' ? 0.7 : (S.energy >= 200 ? 0.45 : 0.3) + (S.adr ? 0.15 : 0) + (S.amio ? 0.15 : 0) + S.shocks * 0.05;
      if (r === 'vf' && !S.sync || r !== 'vf') {
        if (Math.random() < chance) { S.rhythm = r === 'af' ? 'nsr' : 'nsr'; S.hr = 92; heart.set('nsr', 92); if (S.arrest) { S.rosc = true; S.sys = 96; S.dia = 60; S.spo2 = 92; S.rr = 14; } setTimeout(() => log(S.arrest ? 'Return of spontaneous circulation (ROSC)' : 'Converted to sinus rhythm'), 1200); }
      } else log('Sync on VF: the shock never fires on the right beat — turn SYNC off');
    } else if (r === 'asystole' || r === 'nsr' || r === 'tachy') { log(`Shock on ${RHYTHMS[r] || r} — not a shockable rhythm`); if (!S.arrest) { S.rhythm = 'vf'; heart.set('vf'); S.arrest = true; S.sys = S.dia = 0; S.spo2 = 0; log('Shock caused VF!'); } }
    else if (r === 'vf' && S.sync) log('Sync on VF: no R waves to sync to — no shock');
    draw();
  };
  // CPR: tap rate
  const taps = [];
  $('mCpr').onpointerdown = () => {
    const t = now(); taps.push(t); while (taps.length && t - taps[0] > 4) taps.shift();
    beep(180, 0.03, 0.05); S.cprOn = t;
    if (taps.length > 3) { const rate = Math.round(60 * (taps.length - 1) / (taps[taps.length - 1] - taps[0])); $('mCprR').textContent = `${rate}/min ${rate < 100 ? '— faster' : rate > 120 ? '— slower' : '✓'}`; S.cprRate = rate; }
    if (!S.cprLogged) { S.cprLogged = true; log('CPR started'); }
  };
  $('mAdr').onclick = () => { S.adr++; log('Adrenaline 1 mg IV'); beep(800, 0.05); };
  $('mAmio').onclick = () => { S.amio = 1; log('Amiodarone 300 mg IV'); beep(800, 0.05); };
  $('mNibp').onclick = () => { $('mBP').textContent = '...'; setTimeout(() => { S.nibp = pulse() ? `${Math.round(S.sys)}/${Math.round(S.dia)}` : '--/--'; $('mBP').textContent = S.nibp; log(`NIBP ${S.nibp}`); }, 2500); };
  const draw = () => {
    env.main.querySelectorAll('#mJ [data-j]').forEach(b => b.classList.toggle('sel', +b.dataset.j === S.energy));
    $('mChBar').style.width = `${Math.round(S.charge * 100)}%`;
    $('mSh').disabled = S.charge < 1; $('mSh').classList.toggle('ready', S.charge >= 1);
  };
  let raf = 0, last = now(), alarmAt = 0, nextBeat = 0;
  const loop = () => {
    const t = now(), dt = t - last; last = t;
    if (S.cprOn && t - S.cprOn > 1.5) S.cprOn = 0;
    if (S.charging && S.charge < 1) { S.charge = Math.min(1, (t - chT) / 2.2); if (S.charge >= 1) { beep(1500, 0.3, 0.1); log(`Charged ${S.energy} J`); } draw(); }
    if (S.charge >= 1 && Math.floor(t * 2) % 2 === 0) beep(1500, 0.02, 0.03);
    const padsOn = S.pads >= 2 || o.part !== 'mon' || true;
    sweeps.forEach((s, i) => s.step(t - S.t0, dt));
    const hrShow = S.rhythm === 'vf' || S.rhythm === 'asystole' ? '---' : Math.round(S.pace ? 70 : heart.hr);
    $('mHR').textContent = hrShow; $('mRhy').textContent = RHYTHMS[S.rhythm] || '';
    $('mSp').textContent = pulse() ? Math.round(S.spo2) : '--'; $('mRR').textContent = pulse() ? S.rr : '--';
    // heartbeat tone
    if (pulse() && S.rhythm !== 'vf' && S.rhythm !== 'asystole') {
      const B = heart.beatTimes(t - S.t0); const nb = B.find(b => b + 0.17 > t - S.t0 - dt && b + 0.17 <= t - S.t0);
      if (nb != null && nb !== nextBeat) { nextBeat = nb; beep(500 + S.spo2 * 4, 0.05, 0.04); }
    }
    const alarm = !pulse() || S.spo2 < 90 || S.hr > 130 || S.hr < 45;
    if (alarm && t - alarmAt > (pulse() ? 2 : 0.8)) { alarmAt = t; beep(pulse() ? 660 : 980, 0.18, 0.06, 'square'); }
    env.main.querySelector('.monscreen').classList.toggle('alarm', alarm);
    raf = requestAnimationFrame(loop);
  };
  $('mSend').onclick = () => env.done({ log: S.log, tech: S.arrest ? (S.rosc ? `Resuscitation: ROSC after ${S.shocks} shock(s), adrenaline ×${S.adr}` : `Resuscitation in progress / unsuccessful: ${S.shocks} shock(s)`) : `Monitoring: HR ${hrNum()} · SpO₂ ${Math.round(S.spo2)}% · NIBP ${S.nibp || 'not taken'}`,
    obs: pulse() ? { hr: hrNum(), spo2: Math.round(S.spo2), rr: S.rr, bp: S.nibp } : null, rhythm: RHYTHMS[S.rhythm] });
  const hrNum = () => Math.round(S.pace ? 70 : heart.hr);
  env.cleanup(() => cancelAnimationFrame(raf));
  if (S.arrest) log('Patient unresponsive, no pulse — start CPR, apply pads');
  draw(); raf = requestAnimationFrame(loop);
}

// ============================ STETHOSCOPE ============================
const HSITES = [['aortic', 'Aortic (2nd space, right)', 140, 150], ['pulm', 'Pulmonary (2nd space, left)', 162, 150], ['tric', 'Tricuspid (4th space, left)', 158, 182], ['mitral', 'Mitral (apex)', 186, 198]];
const LSITES = [['ra', 'Right upper', 118, 150], ['la', 'Left upper', 182, 150], ['rm', 'Right middle', 112, 192], ['lm', 'Left middle', 190, 194], ['rb', 'Right base', 116, 232], ['lb', 'Left base', 186, 232]];
const HEARD = { heart: ['Normal S1 S2', 'Murmur', 'Split S2', 'Irregular', 'Quiet / muffled'], lung: ['Normal breath sounds', 'Crackles', 'Wheeze', 'Reduced / absent'] };
function runSteth({ p, o }, env) {
  const ph = physio(p.scenario), heart = new Heart(ph.rhythm === 'vf' ? 'asystole' : ph.rhythm, ph.hr, 5);
  env.head('Stethoscope', p.name);
  env.main.innerHTML = `<div class="xr"><div class="xrview dvbody">
      ${bodySvg([...HSITES.map(([k, , x, y]) => `<g class="ss h" data-k="${k}"><circle cx="${x}" cy="${y}" r="9"/></g>`), ...LSITES.map(([k, , x, y]) => `<g class="ss l" data-k="${k}"><circle cx="${x}" cy="${y}" r="11"/></g>`)].join(''))}
      <div class="sthint" id="stHint">Headphones on. Press and hold a spot to listen.</div></div>
    <div class="xrpanel"><div class="seg" id="stMode"><button data-m="heart" class="sel">Heart</button><button data-m="lung">Lungs</button></div>
      <div class="tech" id="stSite">No spot selected.</div>
      <div class="chips" id="stHeard"></div>
      <div class="tbl" id="stTab"></div>
      <div class="xact"><button class="ok" id="stSend" disabled>Send findings</button></div></div></div>`;
  let mode = 'heart', site = null, play = null; const rec = {};
  const sites = () => (mode === 'heart' ? HSITES : LSITES);
  const draw = () => {
    env.main.querySelectorAll('.ss').forEach(g => { g.style.display = g.classList.contains(mode === 'heart' ? 'h' : 'l') ? '' : 'none'; g.classList.toggle('sel', g.dataset.k === site); g.classList.toggle('done', !!rec[g.dataset.k]); });
    env.main.querySelectorAll('#stMode button').forEach(b => b.classList.toggle('sel', b.dataset.m === mode));
    const s = sites().find(x => x[0] === site);
    $('stSite').textContent = s ? `${s[1]}${play ? ' — listening…' : ''}` : 'Press and hold a spot on the chest to listen.';
    $('stHeard').innerHTML = s ? HEARD[mode].map(h => `<button class="${rec[site] === h ? 'sel' : ''}" data-h="${h}">${h}</button>`).join('') : '';
    $('stHeard').querySelectorAll('[data-h]').forEach(b => b.onclick = () => { rec[site] = b.dataset.h; draw(); });
    const all = [...HSITES, ...LSITES].filter(x => rec[x[0]]);
    $('stTab').innerHTML = all.map(x => `<div><span>${x[1]}</span><b>${rec[x[0]]}</b></div>`).join('');
    $('stSend').disabled = !all.length;
  };
  env.main.querySelectorAll('#stMode button').forEach(b => b.onclick = () => { mode = b.dataset.m; site = null; draw(); });
  const svg = env.main.querySelector('#body');
  svg.onpointerdown = e => {
    const [x, y] = svgPoint(svg, e), s = sites().find(([, , sx, sy]) => Math.hypot(sx - x, sy - y) < 16);
    if (!s) return; site = s[0]; svg.setPointerCapture(e.pointerId);
    play = mode === 'heart' ? heartSound(heart, ph, site) : lungSound(ph, site); draw();
  };
  svg.onpointerup = svg.onpointercancel = () => { if (play) { play.stop(); play = null; draw(); } };
  $('stSend').onclick = () => env.done({ steth: Object.entries(rec).map(([k, v]) => [[...HSITES, ...LSITES].find(x => x[0] === k)[1], v]), tech: `Auscultation at ${Object.keys(rec).length} site(s)` });
  env.cleanup(() => play && play.stop());
  draw();
}
function noiseBuf(a, sec = 2) { const b = a.createBuffer(1, a.sampleRate * sec, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
function heartSound(heart, ph, site) {
  const a = ac(), out = a.createGain(); out.gain.value = ph.arrest ? 0 : 0.9; out.connect(a.destination);
  const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180; lp.connect(out);
  let alive = true, tNext = a.currentTime + 0.1;
  const thump = (t, f, d, v) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.6, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + d); o.connect(g).connect(lp); o.start(t); o.stop(t + d + 0.02); };
  const murmur = (t, d, v, f) => { const s = a.createBufferSource(); s.buffer = noiseBuf(a, 1); const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 1.4; const g = a.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.04); g.gain.setValueAtTime(v, t + d - 0.04); g.gain.linearRampToValueAtTime(0, t + d); s.connect(bp).connect(g).connect(out); s.start(t); s.stop(t + d); };
  const near = { aortic: 0.6, pulm: 0.8, tric: 0.8, mitral: 1 }[site];
  const sched = () => {
    if (!alive) return;
    while (tNext < a.currentTime + 0.6) {
      const rr = (60 / heart.hr) * (heart.rhythm === 'af' ? 0.6 + Math.random() * 0.8 : 1), sys = Math.min(0.34, rr * 0.4);
      const s1 = { mitral: 1, tric: 0.9 }[site] || 0.6, s2 = { aortic: 1, pulm: 0.9 }[site] || 0.6;
      thump(tNext, 55, 0.12, 0.8 * s1);
      if (ph.heart === 'asd' && (site === 'pulm' || site === 'tric')) { thump(tNext + sys, 75, 0.06, 0.6 * s2); thump(tNext + sys + 0.05, 70, 0.06, 0.55 * s2); murmur(tNext + 0.08, sys - 0.12, 0.05, 260); }
      else thump(tNext + sys, 75, 0.08, 0.7 * s2);
      if (ph.heart === 'mr') murmur(tNext + 0.05, sys - 0.02, 0.16 * (site === 'mitral' ? 1 : 0.35), 320);
      if (ph.heart === 'flow') murmur(tNext + 0.08, sys * 0.6, 0.05 * near, 240);
      tNext += rr;
    }
    setTimeout(sched, 150);
  };
  sched();
  return { stop() { alive = false; out.gain.setTargetAtTime(0, a.currentTime, 0.05); setTimeout(() => out.disconnect(), 300); } };
}
function lungSound(ph, site) {
  const a = ac(), out = a.createGain(); out.gain.value = 0.9; out.connect(a.destination);
  const kind = (ph.lung || {})[site] || 'normal', rr = Math.max(8, ph.rr || 14), cyc = 60 / rr;
  let alive = true, t = a.currentTime + 0.05;
  const breath = t0 => {
    const s = a.createBufferSource(); s.buffer = noiseBuf(a, cyc); const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 450; bp.Q.value = 0.6;
    const g = a.createGain(), v = kind === 'absent' ? 0.02 : 0.32, ins = cyc * 0.4;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(v, t0 + ins * 0.8); g.gain.linearRampToValueAtTime(v * 0.25, t0 + ins); g.gain.linearRampToValueAtTime(0, t0 + cyc * 0.75);
    s.connect(bp).connect(g).connect(out); s.start(t0); s.stop(t0 + cyc);
    if (kind === 'crackles') for (let i = 0; i < 14; i++) { const tt = t0 + ins * (0.3 + Math.random() * 0.7), o = a.createOscillator(), gg = a.createGain(); o.frequency.value = 600 + Math.random() * 900; gg.gain.setValueAtTime(0.25, tt); gg.gain.exponentialRampToValueAtTime(0.001, tt + 0.012); o.connect(gg).connect(out); o.start(tt); o.stop(tt + 0.02); }
    if (kind === 'wheeze') { const o = a.createOscillator(), gg = a.createGain(); o.frequency.value = 420 + Math.random() * 80; gg.gain.setValueAtTime(0, t0 + ins); gg.gain.linearRampToValueAtTime(0.07, t0 + ins + 0.2); gg.gain.linearRampToValueAtTime(0, t0 + cyc * 0.95); o.connect(gg).connect(out); o.start(t0 + ins); o.stop(t0 + cyc); }
  };
  const sched = () => { if (!alive) return; while (t < a.currentTime + 1) { breath(t); t += cyc; } setTimeout(sched, 300); };
  sched();
  return { stop() { alive = false; out.gain.setTargetAtTime(0, a.currentTime, 0.05); setTimeout(() => out.disconnect(), 300); } };
}

// ============================ GLUCOMETER ============================
function runGluc({ p, o }, env) {
  const glu = Math.round((makeLabs(p.scenario, ['GLU']).GLU) || 96);
  env.head('Glucometer', p.name);
  env.main.innerHTML = `<div class="xr"><div class="xrview gluc"><div class="meter"><div class="mscr" id="gScr">----</div><div class="slot" id="gSlot"></div><div class="strip" id="gStrip"></div></div>
      <div class="finger" id="gFing"><div class="drop" id="gDrop"></div></div></div>
    <div class="xrpanel"><div class="tech" id="gStep"></div>
      <div class="xact"><button class="ok" id="gSend" disabled>Send result</button></div></div></div>`;
  let st = 0, drop = 0, v = null;
  const STEPS = ['Clean the side of the fingertip with an alcohol swab: rub the finger.', 'Push a test strip into the meter: tap the slot.', 'Prick the side of the fingertip with the lancet: tap the finger.', 'Gently squeeze to form a drop: rub down the finger.', 'Touch the strip to the drop: tap the drop.', 'Reading…', 'Done.'];
  let rub = 0, lastP = null;
  const upd = () => {
    $('gStep').textContent = STEPS[st]; $('gStrip').classList.toggle('in', st >= 2);
    $('gDrop').style.transform = `scale(${drop})`; $('gSend').disabled = v == null;
    env.main.querySelector('.meter').classList.toggle('on', st >= 2);
  };
  const f = $('gFing');
  f.onpointerdown = e => { lastP = [e.clientX, e.clientY]; if (st === 2) { st = 3; beep(240, 0.08, 0.1, 'square'); upd(); } else if (st === 4 && drop > 0.9) { st = 5; upd(); beep(1000, 0.05); let n = 5; const iv = setInterval(() => { $('gScr').textContent = n; beep(700, 0.03); if (--n < 0) { clearInterval(iv); v = glu; $('gScr').innerHTML = `${v}<small>mg/dL</small>`; beep(1300, 0.12); st = 6; upd(); } }, 700); } };
  f.onpointermove = e => { if (!lastP) return; const d = Math.hypot(e.clientX - lastP[0], e.clientY - lastP[1]); lastP = [e.clientX, e.clientY]; rub += d;
    if (st === 0 && rub > 900) { st = 1; rub = 0; beep(900, 0.05); upd(); }
    if (st === 3) { drop = Math.min(1, drop + d / 900); if (drop >= 1) { st = 4; beep(1100, 0.04); } upd(); } };
  f.onpointerup = () => (lastP = null);
  $('gSlot').onclick = () => { if (st === 1) { st = 2; beep(1200, 0.04); $('gScr').textContent = '▯ ready'; upd(); } };
  $('gSend').onclick = () => env.done({ labs: { GLU: v }, tech: 'Capillary blood glucose (finger stick)' });
  upd();
}

// ===================== VENTILATOR / ANESTHESIA MACHINE =====================
function runVent({ p, o }, env) {
  const ph = physio(p.scenario);
  const V = { mode: 'VC', tv: 450, rr: 14, peep: 5, fio2: 40, sevo: 0, on: false, spo2: ph.spo2, etco2: 38, ppk: 0, mac: 0, alarms: [] };
  env.head('Ventilator and anesthesia machine', p.name);
  const knob = (k, label, unit) => `<div class="knob"><div class="kv"><span id="v_${k}"></span><small>${label}${unit ? ' (' + unit + ')' : ''}</small></div><div class="kb"><button data-k="${k}" data-d="-1">−</button><button data-k="${k}" data-d="1">+</button></div></div>`;
  env.main.innerHTML = `<div class="xr"><div class="xrview vent"><div class="vnums"><div><small>Ppeak</small><b id="vP"></b><i>cmH₂O</i></div><div><small>Vte</small><b id="vV"></b><i>mL</i></div><div><small>SpO₂</small><b id="vS"></b><i>%</i></div><div><small>EtCO₂</small><b id="vE"></b><i>mmHg</i></div><div><small>MAC</small><b id="vM"></b><i>sevo</i></div></div>
      <canvas id="vPw"></canvas><canvas id="vFw"></canvas><canvas id="vCw"></canvas><div class="valarm" id="vA"></div></div>
    <div class="xrpanel"><div class="seg" id="vMode"><button data-m="VC">Volume</button><button data-m="PC">Pressure</button></div>
      ${knob('tv', 'Tidal volume', 'mL')}${knob('rr', 'Rate', '/min')}${knob('peep', 'PEEP', 'cmH₂O')}${knob('fio2', 'FiO₂', '%')}${knob('sevo', 'Sevoflurane', '%')}
      <button class="expose" id="vOn"><span>START VENTILATION</span></button>
      <div class="xact"><button class="ok" id="vSend">Send settings & readings</button></div></div></div>`;
  const STEP = { tv: 25, rr: 1, peep: 1, fio2: 5, sevo: 0.5 }, LIM = { tv: [200, 800], rr: [6, 35], peep: [0, 20], fio2: [21, 100], sevo: [0, 8] };
  env.main.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; V[k] = clamp(+(V[k] + STEP[k] * +b.dataset.d).toFixed(1), ...LIM[k]); beep(600, 0.02); });
  env.main.querySelectorAll('#vMode button').forEach(b => b.onclick = () => { V.mode = b.dataset.m; });
  $('vOn').onclick = () => { V.on = !V.on; beep(V.on ? 900 : 400, 0.08); };
  const cs = ['vPw', 'vFw', 'vCw'].map(id => { const c = $(id); fitCanvas(c); return c; });
  const comp = 50 * (ph.comp || 1), raw = 8 * (ph.raw || 1);
  const wave = t => { if (!V.on) return { p: 0, f: 0, c: 0 }; const cyc = 60 / V.rr, u = (t % cyc) / cyc, ti = 0.33;
    if (u < ti) { const k = u / ti, flow = V.tv / (cyc * ti) / 1000; return { p: V.peep + V.tv / comp * k + raw * flow * 1.2, f: flow, c: 0.05 }; }
    const k = (u - ti) / (1 - ti); return { p: V.peep, f: -V.tv / 1000 * 3 * Math.exp(-k * 6 / (ph.raw || 1)), c: Math.min(1, k * 4) * V.etco2 / 40 }; };
  const sw = [new Sweep(cs[0], '#ffd257', t => wave(t).p / 25, { speed: 70, scale: 40, mid: 0.9 }), new Sweep(cs[1], '#59d98e', t => wave(t).f * 1.2, { speed: 70, scale: 40 }), new Sweep(cs[2], '#d7d7d7', t => wave(t).c, { speed: 70, scale: 40, mid: 0.9 })];
  let raf = 0, last = now(), t0 = now(), alarmAt = 0;
  const loop = () => {
    const t = now(), dt = t - last; last = t;
    sw.forEach(s => s.step(t - t0, dt));
    V.ppk = V.on ? Math.round(V.peep + V.tv / comp + raw * (V.tv / (60 / V.rr * 0.33) / 1000) * 1.2) : 0;
    const target = V.on ? clamp(ph.spo2 + (V.fio2 - 21) * 0.12 + V.peep * 0.5 * (ph.comp < 0.9 ? 1 : 0.2) - (ph.ptx ? 6 : 0), 70, 100) : clamp(ph.spo2 - (ph.arrest ? 30 : 0), 0, 100);
    V.spo2 += (target - V.spo2) * dt * 0.15;
    const mv = V.on ? V.tv * V.rr / 1000 : 0; V.etco2 += ((V.on ? clamp(38 * 6.3 / Math.max(mv, 1), 20, 90) : 0) - V.etco2) * dt * 0.2;
    V.mac += (V.sevo / 2 - V.mac) * dt * 0.08;
    const al = [];
    if (V.ppk > 35) al.push('HIGH AIRWAY PRESSURE' + (ph.ptx ? ' — check for pneumothorax' : ph.raw > 1 ? ' — bronchospasm?' : ''));
    if (V.on && V.spo2 < 90) al.push('LOW SpO₂');
    if (V.on && V.etco2 > 50) al.push('HIGH EtCO₂ — increase rate or volume');
    if (!V.on) al.push('STANDBY — not ventilating');
    V.alarms = al;
    $('vA').textContent = al.join(' · '); $('vA').classList.toggle('on', al.length > 0 && V.on);
    if (V.on && al.length && t - alarmAt > 2.5) { alarmAt = t; beep(880, 0.15, 0.05, 'square'); setTimeout(() => beep(660, 0.15, 0.05, 'square'), 180); }
    $('vP').textContent = V.ppk || '--'; $('vV').textContent = V.on ? V.tv : '--'; $('vS').textContent = Math.round(V.spo2); $('vE').textContent = V.on ? Math.round(V.etco2) : '--'; $('vM').textContent = V.mac.toFixed(1);
    for (const k of ['tv', 'rr', 'peep', 'fio2', 'sevo']) $('v_' + k).textContent = V[k];
    env.main.querySelectorAll('#vMode button').forEach(b => b.classList.toggle('sel', b.dataset.m === V.mode));
    $('vOn').querySelector('span').textContent = V.on ? 'STANDBY' : 'START VENTILATION';
    raf = requestAnimationFrame(loop);
  };
  $('vSend').onclick = () => env.done({ tech: `${V.mode === 'VC' ? 'Volume control' : 'Pressure control'} · Vt ${V.tv} mL × ${V.rr}/min · PEEP ${V.peep} · FiO₂ ${V.fio2}% · sevo ${V.sevo}%`,
    kv: [['Peak pressure', `${V.ppk} cmH₂O`], ['SpO₂', `${Math.round(V.spo2)} %`], ['EtCO₂', `${Math.round(V.etco2)} mmHg`], ['MAC', V.mac.toFixed(1)], ['Alarms', V.alarms.join(', ') || 'none']] });
  env.cleanup(() => cancelAnimationFrame(raf));
  raf = requestAnimationFrame(loop);
}

// ============================ INFUSION PUMP ============================
function runPump({ p, o }, env) {
  const ord = INFUSIONS[o.drug] || INFUSIONS.saline;
  env.head('Infusion pump', p.name);
  env.main.innerHTML = `<div class="xr"><div class="xrview pumpv"><div class="pump"><div class="pscr"><div class="pl1" id="pL1"></div><div class="pbig" id="pBig"></div><div class="pl2" id="pL2"></div></div>
      <div class="pkeys">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '⌫', 0, '·'].map(k => `<button data-key="${k}">${k}</button>`).join('')}</div></div>
      <div class="bag" id="pBag"><div class="fluid" id="pFl"></div><span>${esc(ord.label)}</span></div></div>
    <div class="xrpanel"><div class="tech" id="pStep"></div>
      <div class="kvrow"><span>Order</span><b>${esc(ord.label)} · ${ord.rate} mL/h ${esc(ord.note)}</b></div>
      <div class="seg" id="pField"><button data-f="vtbi">Volume (VTBI)</button><button data-f="rate">Rate</button></div>
      <button class="ghost dbtn" id="pScan">Scan wristband + bag</button><button class="ghost dbtn" id="pPrime">Prime the line (hold)</button>
      <button class="expose" id="pStart"><span>START</span></button>
      <div class="xact"><button class="ok" id="pSend" disabled>Send infusion record</button></div></div></div>`;
  const P = { vtbi: '', rate: '', field: 'vtbi', scanned: false, primed: 0, running: false, given: 0, alarms: [], air: false, done: false, t: 0 };
  const upd = () => {
    $('pL1').textContent = P.running ? 'RUNNING' : P.done ? 'INFUSION COMPLETE' : P.air ? 'AIR IN LINE' : 'PROGRAM';
    $('pBig').textContent = P.running || P.done ? `${Math.round(P.given)} / ${P.vtbi} mL` : `${P[P.field] || '0'} ${P.field === 'rate' ? 'mL/h' : 'mL'}`;
    $('pL2').textContent = `VTBI ${P.vtbi || '-'} mL · Rate ${P.rate || '-'} mL/h`;
    env.main.querySelector('.pscr').classList.toggle('alarm', P.air);
    env.main.querySelectorAll('#pField button').forEach(b => b.classList.toggle('sel', b.dataset.f === P.field));
    $('pStep').textContent = !P.scanned ? 'Check the five rights: scan the patient wristband and the bag.' : P.primed < 1 ? 'Prime the line so there is no air in the tubing.' : !P.vtbi || !P.rate ? 'Enter the volume and the rate from the order.' : P.air ? 'Air-in-line alarm: tap the screen to clear it after removing the bubble.' : P.running ? 'Infusing (time runs 60× fast).' : P.done ? 'Finished. Send the record.' : 'Check the numbers against the order, then START.';
    $('pFl').style.height = `${Math.max(0, 100 - P.given / ord.vol * 100)}%`;
    $('pStart').querySelector('span').textContent = P.running ? 'PAUSE' : 'START';
    $('pSend').disabled = !(P.done || P.given > 0);
  };
  env.main.querySelectorAll('[data-key]').forEach(b => b.onclick = () => {
    if (P.running) return; const k = b.dataset.key, f = P.field; beep(800, 0.02);
    P[f] = k === '⌫' ? P[f].slice(0, -1) : k === '·' ? (P[f].includes('.') ? P[f] : P[f] + '.') : (P[f] + k).slice(0, 5); upd();
  });
  env.main.querySelectorAll('#pField button').forEach(b => b.onclick = () => { P.field = b.dataset.f; upd(); });
  $('pScan').onclick = () => { P.scanned = true; beep(1400, 0.05); setTimeout(() => beep(1400, 0.05), 120); env.toast(`${p.name} · ${p.id} ✓  ${ord.label} ✓`); upd(); };
  let primeT = null;
  $('pPrime').onpointerdown = () => { primeT = setInterval(() => { P.primed = Math.min(1, P.primed + 0.1); if (P.primed >= 1) { clearInterval(primeT); beep(1100, 0.05); } upd(); }, 150); };
  $('pPrime').onpointerup = $('pPrime').onpointerleave = () => clearInterval(primeT);
  env.main.querySelector('.pscr').onclick = () => { if (P.air) { P.air = false; P.alarms.push('Air in line cleared'); beep(1000, 0.05); upd(); } };
  $('pStart').onclick = () => {
    if (P.running) { P.running = false; upd(); return; }
    if (!P.scanned) return env.toast('Scan the wristband and bag first');
    if (P.primed < 1) return env.toast('Prime the line first — there is air in the tubing');
    const rate = +P.rate, vtbi = +P.vtbi;
    if (!rate || !vtbi) return env.toast('Enter VTBI and rate');
    if (Math.abs(rate - ord.rate) / ord.rate > 0.1) { P.alarms.push(`Rate ${rate} mL/h does not match the order (${ord.rate})`); env.toast(`Rate doesn't match the order (${ord.rate} mL/h) — check it again`); beep(300, 0.3, 0.1, 'square'); return; }
    if (vtbi > ord.vol) return env.toast(`VTBI is more than the bag holds (${ord.vol} mL)`);
    P.running = true; beep(1200, 0.06); upd();
  };
  let raf = 0, last = now(), airDone = false;
  const loop = () => {
    const t = now(), dt = t - last; last = t;
    if (P.running && !P.air) {
      P.given = Math.min(+P.vtbi, P.given + (+P.rate) * dt * 60 / 3600); // 60× time
      if (!airDone && P.given > +P.vtbi * 0.35) { airDone = true; P.air = true; P.running = false; P.alarms.push('Air-in-line alarm'); beep(900, 0.3, 0.1, 'square'); }
      if (P.given >= +P.vtbi) { P.running = false; P.done = true; beep(1300, 0.2); }
      upd();
    }
    raf = requestAnimationFrame(loop);
  };
  $('pSend').onclick = () => env.done({ tech: `${ord.label} at ${P.rate} mL/h · ${Math.round(P.given)} of ${P.vtbi} mL given`, kv: [['Five rights check', P.scanned ? 'done' : 'not done'], ['Line primed', P.primed >= 1 ? 'yes' : 'no'], ['Events', P.alarms.join('; ') || 'none']] });
  env.cleanup(() => { cancelAnimationFrame(raf); clearInterval(primeT); });
  upd(); raf = requestAnimationFrame(loop);
}

// ============================ ENDOSCOPY ============================
const SEGS = {
  egd: [[0, 'Esophagus', 0.55, '#d79a8e', 'ring'], [28, 'Z-line / stomach', 1.25, '#c8584e', 'rugae'], [62, 'Pylorus', 0.6, '#c85a50', 'ring'], [68, 'Duodenum', 0.75, '#d6a06a', 'ring'], [85, 'End: 2nd part of the duodenum', 0.75, '#d6a06a', 'ring']],
  colon: [[0, 'Rectum', 0.95, '#cf7a6c', 'valve'], [14, 'Sigmoid colon', 0.7, '#d48b7a', 'haustra'], [40, 'Descending colon', 0.8, '#d6937f', 'haustra'], [58, 'Transverse colon', 0.95, '#d89a86', 'tri'], [82, 'Ascending colon', 1.0, '#d39380', 'haustra'], [100, 'Caecum (appendix opening)', 1.1, '#cf8c78', 'haustra']],
};
const LESION = { ulcer: { kind: 'egd', at: 44, ang: 2.2, label: 'Ulcer with a visible vessel' }, polyp: { kind: 'colon', at: 66, ang: 0.8, label: 'Polyp, about 12 mm' } };
function runScope({ p, o }, env, kind) {
  const C = CASES[p.scenario] || {}, les = Object.values(LESION).find(l => l.kind === kind && (C.scope || {})[kind] && LESION[(C.scope || {})[kind]] === l) || null;
  const segs = SEGS[kind], END = segs[segs.length - 1][0];
  return runScope3D({ p, o }, env, kind, les);
  env.head(kind === 'egd' ? 'Gastroscope' : 'Colonoscope', p.name);
  env.main.innerHTML = `<div class="xr"><div class="xrview" id="scV" style="touch-action:none"><canvas id="scC"></canvas><div class="xrhud" id="scH"></div></div>
    <div class="xrpanel"><div class="tech" id="scStep">Drag on the picture to steer toward the dark opening. Hold ADVANCE to push the scope in.</div>
      <div class="kvrow"><span>Position</span><b id="scPos"></b></div><div class="kvrow"><span>Depth</span><b id="scD"></b></div>
      <button class="expose" id="scAdv"><span>ADVANCE (hold)</span></button>
      <div class="kb2"><button id="scBack">Withdraw (hold)</button><button id="scAir">Air</button><button id="scWash">Water</button></div>
      <div class="kb2"><button id="scSnap">Photo</button><button id="scBx">Biopsy</button></div>
      <div class="thumbs" id="scTh" style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px"></div>
      <div class="xact"><button class="ok" id="scSend">Finish & send report</button></div></div></div>`;
  const cv = $('scC'); fitCanvas(cv);
  const S = { d: 0, sx: 0, sy: 0, air: 0.6, adv: 0, max: 0, wash: 0, imgs: [], bx: 0, seen: false, redout: 0 };
  const bend = s => [Math.sin(s * 0.09) * 1.1 + Math.sin(s * 0.031) * 0.8, Math.cos(s * 0.07) * 0.9];
  const seg = d => { let r = segs[0]; for (const s of segs) if (d >= s[0]) r = s; return r; };
  const draw = () => {
    const c = cv.getContext('2d'), W = cv.width, H = cv.height, f = Math.min(W, H) * 0.42;
    const b0 = bend(S.d), b1 = bend(S.d + 1), dir = [b1[0] - b0[0] - S.sx, b1[1] - b0[1] - S.sy];
    const sg = seg(S.d), col = sg[3];
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
    c.save(); c.beginPath(); c.arc(W / 2, H / 2, Math.min(W, H) * 0.49, 0, 7); c.clip();
    c.fillStyle = col; c.fillRect(0, 0, W, H);
    const N = 42;
    for (let i = 1; i <= N; i++) {
      const z = 0.6 + i * 0.6, s = seg(S.d + z), r = (s[2] * (0.55 + S.air * 0.6)) * f / z;
      const off = [(bend(S.d + z)[0] - b0[0] - S.sx * z) * f / z * 0.9, (bend(S.d + z)[1] - b0[1] - S.sy * z) * f / z * 0.9];
      const x = W / 2 + off[0], y = H / 2 + off[1], dark = 1 - Math.exp(-z / 7);
      c.fillStyle = mix(s[3], '#1a0402', dark);
      c.beginPath(); c.arc(x, y, Math.max(r, 1), 0, 7); c.fill();
      const fold = s[4];
      if ((fold === 'haustra' && i % 3 === 0) || (fold === 'tri' && i % 3 === 0) || (fold === 'ring' && i % 5 === 0) || (fold === 'valve' && i % 7 === 0)) {
        c.strokeStyle = `rgba(255,220,200,${0.35 * (1 - dark)})`; c.lineWidth = Math.max(1, 6 * f / z / 60);
        c.beginPath(); fold === 'tri' ? tri(c, x, y, r * 1.02) : c.arc(x, y, r * 1.02, 0, 7); c.stroke();
      }
      if (fold === 'rugae' && i % 2 === 0) { c.strokeStyle = `rgba(110,20,20,${0.4 * (1 - dark)})`; c.lineWidth = Math.max(1, 3 * f / z / 60); for (let k = 0; k < 7; k++) { const a = k * 0.9 + S.d * 0.01; c.beginPath(); c.arc(x, y, r * 1.0, a, a + 0.5); c.stroke(); } }
      if (les && Math.abs(S.d + z - les.at) < 0.35) {
        const ax = x + Math.cos(les.ang) * r * 0.92, ay = y + Math.sin(les.ang) * r * 0.92, lr = f / z * 0.22;
        if (p.scenario === 'ulcer') { c.fillStyle = '#7a0a0a'; c.beginPath(); c.arc(ax, ay, lr * 1.3, 0, 7); c.fill(); c.fillStyle = '#f2eee0'; c.beginPath(); c.arc(ax, ay, lr, 0, 7); c.fill(); c.fillStyle = '#5a0000'; c.beginPath(); c.arc(ax + lr * 0.2, ay, lr * 0.25, 0, 7); c.fill(); }
        else { const gr = c.createRadialGradient(ax - lr * 0.3, ay - lr * 0.3, lr * 0.1, ax, ay, lr); gr.addColorStop(0, '#f2b6a2'); gr.addColorStop(1, '#a8483c'); c.fillStyle = gr; c.beginPath(); c.arc(ax, ay, lr, 0, 7); c.fill(); }
        if (z < 6 && Math.hypot(ax - W / 2, ay - H / 2) < W * 0.35) S.inView = true;
      }
    }
    // specular highlight + lens vignette
    const sp = c.createRadialGradient(W * 0.42, H * 0.38, 0, W * 0.42, H * 0.38, W * 0.5); sp.addColorStop(0, 'rgba(255,255,255,0.12)'); sp.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = sp; c.fillRect(0, 0, W, H);
    if (S.redout > 0) { c.fillStyle = `rgba(200,40,30,${S.redout})`; c.fillRect(0, 0, W, H); }
    if (S.wash > 0) { c.fillStyle = `rgba(220,240,255,${S.wash * 0.3})`; c.fillRect(0, 0, W, H); }
    c.restore();
    c.fillStyle = '#9aa'; c.font = `${12 * devicePixelRatio}px -apple-system`; c.fillText(`${p.name} · ${new Date().toLocaleTimeString()}`, 12, 20 * devicePixelRatio);
    return Math.hypot(...dir);
  };
  let raf = 0, last = now(), drag = null, back = 0;
  const v = $('scV');
  v.onpointerdown = e => { drag = [e.clientX, e.clientY]; v.setPointerCapture(e.pointerId); };
  v.onpointermove = e => { if (!drag) return; S.sx += (e.clientX - drag[0]) * 0.004; S.sy += (e.clientY - drag[1]) * 0.004; drag = [e.clientX, e.clientY]; };
  v.onpointerup = () => (drag = null);
  const hold = (el, on, off) => { el.onpointerdown = e => { e.preventDefault(); on(); }; el.onpointerup = el.onpointerleave = off; };
  hold($('scAdv'), () => (S.adv = 1), () => (S.adv = 0));
  hold($('scBack'), () => (back = 1), () => (back = 0));
  $('scAir').onclick = () => { S.air = Math.min(1, S.air + 0.25); beep(300, 0.2, 0.03, 'sawtooth'); };
  $('scWash').onclick = () => { S.wash = 1; beep(500, 0.2, 0.03, 'triangle'); };
  $('scSnap').onclick = () => { const t = document.createElement('canvas'), k = Math.min(1, 500 / cv.width); t.width = cv.width * k; t.height = cv.height * k; t.getContext('2d').drawImage(cv, 0, 0, t.width, t.height); S.imgs.push(t.toDataURL('image/jpeg', 0.8)); beep(1300, 0.05); $('scTh').innerHTML = S.imgs.map(u => `<img src="${u}" style="width:100%;border-radius:50%">`).join(''); if (S.inView) S.seen = true; };
  $('scBx').onclick = () => { if (S.inView) { S.bx++; beep(300, 0.08, 0.08, 'square'); env.toast(`Biopsy ${S.bx} taken`); } else env.toast('Nothing to biopsy here — get the lesion in the middle of the picture'); };
  const loop = () => {
    const t = now(), dt = t - last; last = t;
    S.inView = false;
    const mis = draw();
    S.sx *= 1 - dt * 0.15; S.sy *= 1 - dt * 0.15;
    const ok = mis < 0.45 && S.air > 0.3;
    if (S.adv) { S.d = Math.min(END, S.d + dt * (ok ? 6 : 1.2)); S.redout = ok ? Math.max(0, S.redout - dt) : Math.min(0.6, S.redout + dt * 2); }
    else S.redout = Math.max(0, S.redout - dt * 2);
    if (back) S.d = Math.max(0, S.d - dt * 5);
    S.air = Math.max(0.2, S.air - dt * 0.02); S.wash = Math.max(0, S.wash - dt);
    S.max = Math.max(S.max, S.d);
    $('scPos').textContent = seg(S.d)[1]; $('scD').textContent = `${Math.round(S.d)} cm`;
    $('scH').textContent = S.redout > 0.3 ? 'RED-OUT — touching the wall, steer to the dark opening' : S.inView ? '● ABNORMALITY IN VIEW' : S.air < 0.35 ? 'Collapsed — give air' : '';
    raf = requestAnimationFrame(loop);
  };
  $('scSend').onclick = () => env.done({ imgs: S.imgs, tech: `${kind === 'egd' ? 'Gastroscopy' : 'Colonoscopy'} · reached ${seg(S.max)[1]} (${Math.round(S.max)} cm) · ${S.imgs.length} photo(s) · ${S.bx} biopsy(ies)${les ? (S.seen ? ' · lesion photographed' : ' · lesion NOT documented') : ''}` });
  env.cleanup(() => cancelAnimationFrame(raf));
  raf = requestAnimationFrame(loop);
}
function mix(a, b, k) { const A = parseInt(a.slice(1), 16), B = parseInt(b.slice(1), 16); const ch = s => Math.round(((A >> s) & 255) * (1 - k) + ((B >> s) & 255) * k); return `rgb(${ch(16)},${ch(8)},${ch(0)})`; }
function tri(c, x, y, r) { for (let i = 0; i <= 3; i++) { const a = -Math.PI / 2 + i * Math.PI * 2 / 3; i ? c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r) : c.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } }

// ======================= OPHTHALMOSCOPE / OTOSCOPE =======================
function runEyeEar({ p, o }, env, kind) {
  const ph = physio(p.scenario), C = CASES[p.scenario] || {}, finding = kind === 'eye' ? ph.eye : (C.ear || ph.ear);
  env.head(kind === 'eye' ? 'Ophthalmoscope' : 'Otoscope', p.name);
  env.main.innerHTML = `<div class="xr"><div class="xrview" id="eV" style="touch-action:none;background:#000"><canvas id="eC"></canvas><div class="xrhud" id="eH"></div></div>
    <div class="xrpanel"><div class="tech">${kind === 'eye' ? 'Dim the lights. Drag to look around the back of the eye and find the optic disc.' : 'Pull the ear up and back, then drag to look down the canal to the ear drum.'}</div>
      <div class="knob"><div class="kv"><span id="eF">0</span><small>Focus (dioptres)</small></div><div class="kb"><button id="eFm">−</button><button id="eFp">+</button></div></div>
      <div class="seg" id="eSide"><button data-s="R" class="sel">Right</button><button data-s="L">Left</button></div>
      <button class="ghost dbtn" id="eSnap">Photo</button><div class="thumbs" id="eTh" style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px"></div>
      <div class="chips" id="eRec">${(kind === 'eye' ? ['Normal disc', 'Swollen disc (papilledema)', 'Bleeding', 'Could not see'] : ['Normal ear drum', 'Red and bulging', 'Wax blocking', 'Perforated']).map(h => `<button data-h="${h}">${h}</button>`).join('')}</div>
      <div class="xact"><button class="ok" id="eSend" disabled>Send</button></div></div></div>`;
  const cv = $('eC'); fitCanvas(cv);
  const E = { x: 0.35, y: 0.1, focus: -2, want: kind === 'eye' ? 0 : 1, side: 'R', imgs: [], rec: null };
  const vessels = []; let k = 17; const r = () => ((k = (k * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9; i++) { let a = i / 9 * 6.28 + r() * 0.3, x = 0, y = 0, pts = []; for (let j = 0; j < 30; j++) { a += (r() - 0.5) * 0.25; x += Math.cos(a) * 0.05; y += Math.sin(a) * 0.05; pts.push([x, y]); } vessels.push({ pts, art: i % 2 }); }
  const draw = () => {
    const c = cv.getContext('2d'), W = cv.width, H = cv.height, R = Math.min(W, H) * 0.46, S = R * 2.2;
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.save(); c.beginPath(); c.arc(W / 2, H / 2, R, 0, 7); c.clip();
    const blur = Math.abs(E.focus - E.want) * 2.2; c.filter = blur > 0.5 ? `blur(${blur}px)` : 'none';
    const cx = W / 2 - E.x * S, cy = H / 2 - E.y * S;
    if (kind === 'eye') {
      const g = c.createRadialGradient(cx, cy, 0, cx, cy, S * 1.2); g.addColorStop(0, '#e2733e'); g.addColorStop(0.6, '#c2502a'); g.addColorStop(1, '#8a2a14'); c.fillStyle = g; c.fillRect(0, 0, W, H);
      const pap = finding === 'papilledema', dr = S * 0.09;
      c.fillStyle = pap ? '#f3c6a0' : '#f6e0b0'; c.beginPath(); c.arc(cx, cy, dr * (pap ? 1.25 : 1), 0, 7); c.fill();
      if (!pap) { c.fillStyle = '#fff7e0'; c.beginPath(); c.arc(cx + dr * 0.15, cy, dr * 0.45, 0, 7); c.fill(); }
      for (const v of vessels) { c.strokeStyle = v.art ? '#c0281c' : '#7a1010'; c.lineWidth = (v.art ? 2.2 : 3.2) * devicePixelRatio; c.beginPath(); v.pts.forEach(([x, y], i) => { const px = cx + x * S, py = cy + y * S; i ? c.lineTo(px, py) : c.moveTo(px, py); }); c.stroke(); }
      if (pap) { c.fillStyle = 'rgba(160,20,10,.7)'; for (let i = 0; i < 6; i++) { const a = i; c.beginPath(); c.ellipse(cx + Math.cos(a) * dr * 1.5, cy + Math.sin(a) * dr * 1.5, dr * 0.25, dr * 0.08, a, 0, 7); c.fill(); } }
      c.fillStyle = 'rgba(90,20,10,.5)'; c.beginPath(); c.arc(cx + S * 0.38, cy + S * 0.04, S * 0.06, 0, 7); c.fill(); // macula
    } else {
      c.fillStyle = '#3a1a10'; c.fillRect(0, 0, W, H);
      const g = c.createRadialGradient(cx, cy, S * 0.05, cx, cy, S * 0.5); g.addColorStop(0, '#f0c8a8'); g.addColorStop(1, '#5a2a18'); c.fillStyle = g; c.beginPath(); c.arc(cx, cy, S * 0.5, 0, 7); c.fill();
      const ot = finding === 'otitis', tr = S * 0.22;
      const tm = c.createRadialGradient(cx - tr * 0.2, cy - tr * 0.2, 0, cx, cy, tr); tm.addColorStop(0, ot ? '#f08070' : '#e8e2dc'); tm.addColorStop(1, ot ? '#b02a20' : '#b8aca4'); c.fillStyle = tm; c.beginPath(); c.arc(cx, cy, tr, 0, 7); c.fill();
      c.strokeStyle = ot ? 'rgba(120,20,10,.6)' : 'rgba(150,130,110,.8)'; c.lineWidth = 3 * devicePixelRatio; c.beginPath(); c.moveTo(cx - tr * 0.1, cy - tr * 0.6); c.lineTo(cx + tr * 0.1, cy + tr * 0.05); c.stroke(); // malleus
      if (!ot) { c.fillStyle = 'rgba(255,255,255,.7)'; c.beginPath(); c.moveTo(cx + tr * 0.1, cy + tr * 0.1); c.lineTo(cx + tr * 0.55, cy + tr * 0.55); c.lineTo(cx + tr * 0.3, cy + tr * 0.65); c.fill(); } // light reflex
    }
    c.restore();
    const onT = Math.hypot(E.x, E.y) < 0.12 && blur < 1;
    $('eH').textContent = onT ? (kind === 'eye' ? '● Optic disc in focus' : '● Ear drum in focus') : blur >= 1 ? 'Out of focus — adjust the lens' : '';
    $('eF').textContent = (E.focus > 0 ? '+' : '') + E.focus;
    return onT;
  };
  let drag = null, raf = 0, on = false;
  const v = $('eV');
  v.onpointerdown = e => { drag = [e.clientX, e.clientY]; v.setPointerCapture(e.pointerId); };
  v.onpointermove = e => { if (!drag) return; E.x = clamp(E.x - (e.clientX - drag[0]) * 0.002, -0.8, 0.8); E.y = clamp(E.y - (e.clientY - drag[1]) * 0.002, -0.8, 0.8); drag = [e.clientX, e.clientY]; };
  v.onpointerup = () => (drag = null);
  $('eFm').onclick = () => { E.focus--; beep(500, 0.02); }; $('eFp').onclick = () => { E.focus++; beep(600, 0.02); };
  env.main.querySelectorAll('#eSide button').forEach(b => b.onclick = () => { E.side = b.dataset.s; env.main.querySelectorAll('#eSide button').forEach(x => x.classList.toggle('sel', x === b)); });
  $('eSnap').onclick = () => { const t = document.createElement('canvas'), k2 = Math.min(1, 500 / cv.width); t.width = cv.width * k2; t.height = cv.height * k2; t.getContext('2d').drawImage(cv, 0, 0, t.width, t.height); E.imgs.push({ url: t.toDataURL('image/jpeg', 0.85), ok: on, side: E.side }); beep(1300, 0.05); $('eTh').innerHTML = E.imgs.map(i => `<img src="${i.url}" style="width:100%;border-radius:50%;border:2px solid ${i.ok ? '#4ee39a' : '#444'}">`).join(''); };
  env.main.querySelectorAll('#eRec [data-h]').forEach(b => b.onclick = () => { E.rec = b.dataset.h; env.main.querySelectorAll('#eRec button').forEach(x => x.classList.toggle('sel', x === b)); $('eSend').disabled = false; });
  const loop = () => { on = draw(); raf = requestAnimationFrame(loop); };
  $('eSend').onclick = () => env.done({ imgs: E.imgs.map(i => i.url), tech: `${kind === 'eye' ? 'Fundoscopy' : 'Otoscopy'} · ${E.imgs.length} photo(s)${E.imgs.some(i => i.ok) ? '' : ' · target not in focus'}`, kv: [['Examiner noted', E.rec || '—']] });
  env.cleanup(() => cancelAnimationFrame(raf));
  raf = requestAnimationFrame(loop);
}

// ============================ MRI ============================
// Reuses the CT phantom: tissue type is inferred from HU, then re-weighted for T1, T2 and FLAIR.
const SEQ = { T1: { fat: 0.95, fluid: 0.12, soft: 0.55, brain: 0.62, bone: 0.08, blood: 0.75, air: 0 }, T2: { fat: 0.7, fluid: 0.95, soft: 0.4, brain: 0.45, bone: 0.05, blood: 0.3, air: 0 }, FLAIR: { fat: 0.6, fluid: 0.08, soft: 0.45, brain: 0.5, bone: 0.05, blood: 0.85, air: 0 } };
function mriPixel(hu, seq) {
  const w = SEQ[seq];
  const tissue = hu < -500 ? 'air' : hu < -30 ? 'fat' : hu < 18 ? 'fluid' : hu < 36 ? 'brain' : hu < 70 ? (hu > 55 ? 'blood' : 'soft') : 'bone';
  return w[tissue];
}
export function renderMRI(canvas, part, finding, z, seq, blur = 0) {
  const vol = new CTVolume(part === 'head' ? 'head' : 'abdomen', finding, 3), A = vol.slice(z), N = vol.N;
  canvas.width = canvas.height = N; const c = canvas.getContext('2d'), img = c.createImageData(N, N);
  let k = 91; const r = () => ((k = (k * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < N * N; i++) { const v = clamp(mriPixel(A[i], seq) + (r() - 0.5) * 0.06, 0, 1) * 255; img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
  c.putImageData(img, 0, 0);
  if (blur > 0.2) { c.filter = `blur(${blur * 2}px)`; c.drawImage(canvas, 0, 0); c.filter = 'none'; for (let y = 0; y < N; y += 6) { c.globalAlpha = blur * 0.25; c.drawImage(canvas, 0, y, N, 3, blur * 8, y, N, 3); } c.globalAlpha = 1; }
}
function runMRI({ p, o }, env, kind) {
  const part = DEVICES[kind].mri, C = CASES[p.scenario] || {}, finding = ((C.ct || {})[part === 'head' ? 'head' : 'abdomen']) || '';
  env.head('MRI', `${p.name} · ${DEVICES[kind].label}`);
  env.main.innerHTML = `<div class="xr"><div class="xrview" style="display:grid;place-items:center;background:#000"><canvas id="mrC" style="height:92%;aspect-ratio:1;image-rendering:auto"></canvas><div class="xrhud" id="mrH"></div></div>
    <div class="xrpanel"><div class="tech" id="mrStep">Safety check: no metal on the patient. Then choose the sequences and scan. The patient must stay still — each sequence takes a while and is noisy.</div>
      <button class="ghost dbtn" id="mrSafe">Metal check done</button>
      <div class="chips" id="mrSeq">${Object.keys(SEQ).map(s => `<button data-s="${s}" class="sel">${s}</button>`).join('')}</div>
      <button class="expose" id="mrGo" disabled><span>START SCAN</span></button>
      <div class="cbar"><i id="mrBar"></i></div>
      <div class="xact"><button class="ok" id="mrSend" disabled>Send to doctor</button></div></div></div>`;
  const pick = new Set(Object.keys(SEQ)); let safe = false, running = null, blur = 0, raf = 0, out = [];
  env.main.querySelectorAll('#mrSeq [data-s]').forEach(b => b.onclick = () => { pick.has(b.dataset.s) ? pick.delete(b.dataset.s) : pick.add(b.dataset.s); b.classList.toggle('sel'); $('mrGo').disabled = !safe || !pick.size; });
  $('mrSafe').onclick = () => { safe = true; $('mrSafe').textContent = 'Metal check ✓'; $('mrGo').disabled = !pick.size; beep(1000, 0.05); };
  const onMotion = e => { const a = e.accelerationIncludingGravity || {}; if (running && Math.abs(Math.hypot(a.x || 0, a.y || 0, a.z || 0) - 9.8) > 2.5) blur = Math.min(1, blur + 0.05); };
  addEventListener('devicemotion', onMotion);
  $('mrC').onpointermove = () => { if (running) blur = Math.min(1, blur + 0.01); };
  let knock = 0;
  $('mrGo').onclick = () => { running = { seqs: [...pick], i: 0, t: now() }; out = []; blur = 0; $('mrGo').disabled = true; };
  const loop = () => {
    const t = now();
    if (running) {
      const L = 6, k = (t - running.t) / L, s = running.seqs[running.i];
      $('mrBar').style.width = `${Math.round(((running.i + Math.min(1, k)) / running.seqs.length) * 100)}%`;
      $('mrStep').textContent = `Scanning ${s} (${running.i + 1}/${running.seqs.length}) — hold still.`;
      if (t - knock > (s === 'T2' ? 0.12 : 0.2)) { knock = t; beep(s === 'T1' ? 380 : s === 'T2' ? 520 : 300, 0.05, 0.06, 'square'); }
      if (k >= 1) {
        const set = []; for (let z = 0.2; z <= 0.8001; z += 0.2) { const cv = document.createElement('canvas'); renderMRI(cv, part, finding, z, s, blur); set.push(cv.toDataURL('image/jpeg', 0.85)); }
        out.push({ seq: s, imgs: set }); renderMRI($('mrC'), part, finding, 0.5, s, blur);
        running.i++; running.t = t; blur *= 0.3;
        if (running.i >= running.seqs.length) { running = null; beep(1300, 0.15); $('mrStep').textContent = 'Scan complete.'; $('mrSend').disabled = false; $('mrGo').disabled = false; }
      }
    }
    $('mrH').textContent = running && blur > 0.2 ? 'MOTION — images will be blurred' : '';
    raf = requestAnimationFrame(loop);
  };
  $('mrSend').onclick = () => env.done({ imgs: out.flatMap(x => x.imgs), tech: `MRI ${part}: ${out.map(x => x.seq).join(', ')} · 4 slices each${blur > 0.2 ? ' · motion artefact' : ''}` });
  env.cleanup(() => { cancelAnimationFrame(raf); removeEventListener('devicemotion', onMotion); });
  renderMRI($('mrC'), part, finding, 0.5, 'T1', 0);
  raf = requestAnimationFrame(loop);
}
