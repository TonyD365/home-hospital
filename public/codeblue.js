// Intra-operative cardiac arrest ("code blue"), run to the adult ALS algorithm, with the extra steps a
// laparoscopic / robotic arrest needs: release the pneumoperitoneum and undock the robot before compressions.
// Used by the bedside tablet (the scrub nurse runs the code) and by the console when no bedside is connected.
import { Heart, Sweep } from './ecg.js';

const SCALE = 4;          // code clock runs 4× faster than real time: one 2-minute CPR cycle takes 30 s
const CAUSES = {
  pea: { rhythm: 'pea', name: 'Pulseless electrical activity (PEA) from haemorrhage', h: 'hypo', hName: 'Hypovolaemia: massive transfusion protocol' },
  asystole: { rhythm: 'asystole', name: 'Asystole after a vagal reaction to the pneumoperitoneum', h: 'gas', hName: 'Pneumoperitoneum / vagal: abdomen fully deflated' },
  vf: { rhythm: 'vf', name: 'Ventricular fibrillation (hypoxia / hypercapnia)', h: 'oxy', hName: 'Hypoxia: 100% oxygen, hand-ventilate, check the tube' },
};
const HTS = [
  ['hypo', 'Hypovolaemia → massive transfusion protocol (4 units red cells + plasma, rapid infuser)'],
  ['oxy', 'Hypoxia → 100% O₂, hand-bag, check tube position and breath sounds'],
  ['gas', 'Pneumoperitoneum / CO₂ embolism → deflate fully, head down, left side down'],
  ['k', 'Hyper-/hypokalaemia → blood gas, calcium chloride 10 mL 10%'],
  ['temp', 'Hypothermia → warm fluids, forced-air warmer'],
  ['tens', 'Tension pneumothorax → needle decompression, 2nd intercostal space'],
];

export function createCode({ cause = 'pea', robotic = true, lap = true, onEnd, beep = () => {}, send = null, role = 'nurse' }) {
  const CF = CAUSES[cause] || CAUSES.pea;
  const S = {
    t: 0, rhythm: CF.rhythm, rosc: false, over: false, help: false, gas: !lap, instr: !robotic, cart: !robotic,
    pads: 0, charge: 0, charging: false, energy: 200, shocks: 0, adr: [], amio: 0, hts: {}, cycle: 0, cycleT: 0,
    taps: [], rate: 0, lastTap: -99, handsOff: 0, ccTime: 0, log: [], errors: [], checks: 0, lastShockCycle: -1, chosen: null,
  };
  const heart = new Heart(S.rhythm === 'pea' ? 'tachy' : S.rhythm, 118, 11);
  const el = document.createElement('div'); el.id = 'codeBlue';
  const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const log = (t, k = '') => { S.log.push({ t: S.t, text: t, k }); renderLog(); if (send) send({ t: 'codeLog', text: t, k, ct: S.t }); };
  const err = t => { S.errors.push(t); log('✗ ' + t, 'bad'); beep(260, 0.2, 0.08, 'square'); };
  const robo = robotic ? `<div class="cbstep" data-s="instr"><b>3</b>Emergency undock: instruments straight out <button data-a="instr" class="hold">Hold: remove instruments</button></div>
    <div class="cbstep" data-s="cart"><b>4</b>Patient cart away from the table <button data-a="cart" class="hold">Hold: roll the cart away</button></div>` : '';
  el.innerHTML = `
  <div class="cbTop"><span class="cbBadge">CODE BLUE</span><span id="cbCause">${CF.name}</span><span class="cbClock">Code time <b id="cbClock">0:00</b> <small>×${SCALE} time</small></span><span class="cbRole">${role === 'nurse' ? 'Scrub nurse leads the code' : 'No bedside: surgeon leaves the console and runs the code'}</span></div>
  <div class="cbMain">
    <section class="cbAlg"><h4>Arrest algorithm</h4>
      <div class="cbstep" data-s="help"><b>1</b>Call it: "Cardiac arrest, code blue, crash cart" <button data-a="help">Call</button></div>
      ${lap ? '<div class="cbstep" data-s="gas"><b>2</b>Release the pneumoperitoneum <button data-a="gas" class="hold">Hold: open the valves</button></div>' : ''}
      ${robo}
      <div class="cbstep" data-s="cpr"><b>${robotic ? 5 : lap ? 3 : 2}</b>Chest compressions 100–120/min, 5–6 cm, full recoil</div>
      <div class="cbstep" data-s="pads"><b>${robotic ? 6 : lap ? 4 : 3}</b>Defibrillator pads on, look at the rhythm</div>
      <div class="cbstep" data-s="loop"><b>${robotic ? 7 : lap ? 5 : 4}</b>Every 2 min: pause ≤10 s, check rhythm; shock if VF/pulseless VT</div>
      <div class="cbstep" data-s="drug"><b>${robotic ? 8 : lap ? 6 : 5}</b>Adrenaline 1 mg every 3–5 min (non-shockable: at once; VF: after the 2nd shock). Amiodarone 300 mg after the 3rd shock</div>
      <div class="cbstep" data-s="hts"><b>${robotic ? 9 : lap ? 7 : 6}</b>Treat the cause (4 Hs, 4 Ts)</div>
      <div class="cbHts">${HTS.map(([k, t]) => `<button data-h="${k}">${t}</button>`).join('')}</div>
    </section>
    <section class="cbMon">
      <div class="cbRow"><canvas id="cbEcg"></canvas><div class="cbNum g"><small>ECG II</small><b id="cbHR">---</b><i id="cbRhy"></i></div></div>
      <div class="cbRow"><canvas id="cbArt"></canvas><div class="cbNum r"><small>ART</small><b id="cbBP">--/--</b></div></div>
      <div class="cbRow"><canvas id="cbCo2"></canvas><div class="cbNum y"><small>EtCO₂</small><b id="cbCO2">--</b></div></div>
      <div class="cbCycle"><span>CPR cycle</span><div><i id="cbCyc"></i></div><b id="cbCycT">2:00</b></div>
    </section>
    <section class="cbAct">
      <div class="cbCpr" id="cbCpr"><b>Compress</b><span>Tap here (or Space) in rhythm</span><em id="cbRate">—</em></div>
      <div class="cbPads"><svg viewBox="0 0 200 170" id="cbChest"><path d="M40 10 Q100 -6 160 10 L176 160 Q100 172 24 160 Z" fill="#d9b49a" stroke="#8a6a55"/><line x1="100" y1="22" x2="100" y2="96" stroke="#a7826a" stroke-width="3"/><g id="cbPadG"></g>
        <circle cx="76" cy="40" r="14" class="spot"/><circle cx="150" cy="104" r="14" class="spot"/></svg><small id="cbPadTxt">Pads: right of the upper sternum, then left mid-axillary line (V6)</small></div>
      <div class="cbDefib"><div class="seg">${[150, 200].map(j => `<button data-j="${j}">${j} J</button>`).join('')}</div>
        <button class="cbBig y" id="cbCharge">Hold: CHARGE</button><div class="cbBar"><i id="cbChBar"></i></div><button class="cbBig r" id="cbShock" disabled>SHOCK — all clear</button></div>
      <button class="cbBtn" id="cbCheck">Pause: rhythm & pulse check</button>
      <div class="cbDrugs"><button data-d="adr">Adrenaline 1 mg IV</button><button data-d="amio">Amiodarone 300 mg IV</button></div>
      <div class="cbLog" id="cbLog"></div>
      <div class="cbEnd" id="cbEnd"></div>
    </section>
  </div>`;
  document.body.appendChild(el);
  const $ = id => el.querySelector('#' + id);
  const cs = ['cbEcg', 'cbArt', 'cbCo2'].map(id => { const c = $(id); const r = c.getBoundingClientRect(); c.width = Math.max(300, r.width * devicePixelRatio); c.height = Math.max(60, r.height * devicePixelRatio); return c; });
  const compressing = () => S.t - S.lastTap < 1.2 * SCALE;   // one missed beat at 100/min still counts as compressing
  const pulse = () => S.rosc;
  const shown = () => S.rhythm === 'pea' ? 'tachy' : S.rhythm;
  const sweeps = [
    new Sweep(cs[0], '#59d98e', t => (S.pads >= 2 || pulse() ? heart.v('II', t) : 0.02 * Math.sin(t * 3)) + (compressing() ? 0.6 * Math.sin(t * 2 * Math.PI * (S.rate || 110) / 60) : 0), { speed: 110, scale: 26 }),
    new Sweep(cs[1], '#ff6a6a', t => pulse() ? artWave(t) : compressing() ? 0.45 * Math.max(0, Math.sin(t * 2 * Math.PI * (S.rate || 110) / 60)) : 0, { speed: 110, scale: 34, mid: 0.85 }),
    new Sweep(cs[2], '#ffd257', t => { const v = co2(); return v / 45 * Math.max(0, Math.sin(t * 2 * Math.PI * (pulse() ? 12 : 10) / 60)) ** 0.3; }, { speed: 40, scale: 40, mid: 0.9 }),
  ];
  function artWave(t) { const B = heart.beatTimes(t); let i = B.length - 1; while (i > 0 && B[i] > t) i--; const u = t - B[i] - 0.15; return u < 0 ? 0.25 : 0.25 + 0.75 * Math.exp(-u * 4) * Math.sin(Math.min(Math.PI, u * 9)); }
  // EtCO₂ is the best live sign of CPR quality: 10–20 with good compressions, a jump above 40 means ROSC
  function co2() { if (S.rosc) return 42; if (!compressing()) return 4; const q = S.rate >= 100 && S.rate <= 120 ? 1 : 0.6; return 9 + 9 * q; }

  // ---------- actions ----------
  const holdMs = { gas: 2500, instr: 3000, cart: 2500 };
  el.querySelectorAll('[data-a]').forEach(b => {
    const a = b.dataset.a;
    if (a === 'help') { b.onclick = () => { if (S.help) return; S.help = true; log('Code blue called. Anaesthetist leads, crash cart in, scribe on the clock.', 'good'); beep(880, 0.1); upd(); }; return; }
    let t0 = 0, raf = 0;
    const down = e => { e.preventDefault(); if (S[a]) return; if ((a === 'instr' || a === 'cart') && !S.gas && lap) { err('Undocking before releasing the gas: deflate first, the ports are still under pressure'); } t0 = performance.now(); const f = () => { const k = (performance.now() - t0) / holdMs[a]; b.style.setProperty('--k', Math.min(1, k)); if (k >= 1) { done(a); b.style.setProperty('--k', 0); return; } raf = requestAnimationFrame(f); }; f(); };
    const up = () => { cancelAnimationFrame(raf); b.style.setProperty('--k', 0); };
    b.onpointerdown = down; b.onpointerup = b.onpointerleave = up;
  });
  function done(a) {
    if (a === 'cart' && !S.instr) { err('Instruments must come straight out before the cart moves — moving it would tear the abdominal wall'); return; }
    S[a] = true; beep(1000, 0.06);
    log({ gas: 'Pneumoperitoneum released, abdomen deflated.', instr: 'Instruments withdrawn straight out of the ports.', cart: 'Patient cart undocked and rolled away — chest free for compressions.' }[a], 'good');
    if (a === 'gas' && CF.h === 'gas') S.hts.gas = true;
    upd();
  }
  // compressions
  const tap = () => {
    if (S.over || S.rosc) return;
    if (robotic && !S.cart) { err('The robot is still docked over the patient: undock before compressions'); return; }
    if (S.charging || S.charge >= 1 && S.clear) return;
    S.taps.push(S.t / SCALE); while (S.taps.length && S.t / SCALE - S.taps[0] > 4) S.taps.shift();
    if (S.taps.length > 3) S.rate = Math.round(60 * (S.taps.length - 1) / (S.taps[S.taps.length - 1] - S.taps[0]));
    if (S.lastTap < 0) log('Chest compressions started.', 'good');
    S.lastTap = S.t; beep(170, 0.03, 0.05); upd();
  };
  $('cbCpr').onpointerdown = e => { e.preventDefault(); tap(); };
  const key = e => { if (e.code === 'Space') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) tap(); } };
  addEventListener('keydown', key, true);
  // pads
  const SP = [[76, 40], [150, 104]];
  $('cbChest').onpointerdown = e => {
    if (S.pads >= 2) return; const r = $('cbChest').getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 200, y = (e.clientY - r.top) / r.height * 170;
    const [px, py] = SP[S.pads];
    if (Math.hypot(x - px, y - py) < 22) { S.pads++; beep(1000, 0.05); if (S.pads === 2) { log('Pads on. Rhythm on the monitor: ' + rhyName(), 'good'); } }
    else { beep(220, 0.1); }
    $('cbPadG').innerHTML = SP.slice(0, S.pads).map(([x, y]) => `<rect x="${x - 14}" y="${y - 18}" width="28" height="36" rx="5" fill="#f4f6f8" stroke="#444"/>`).join('');
    upd();
  };
  el.querySelectorAll('[data-j]').forEach(b => b.onclick = () => { S.energy = +b.dataset.j; S.charge = 0; upd(); });
  let chRaf = 0;
  $('cbCharge').onpointerdown = e => { e.preventDefault(); if (S.pads < 2) { err('Charge with no pads on'); return; } S.charging = true; };
  $('cbCharge').onpointerup = $('cbCharge').onpointerleave = () => { S.charging = false; };
  $('cbShock').onclick = () => {
    if (S.charge < 1) return;
    S.charge = 0; S.shocks++; S.lastShockCycle = S.cycle; beep(140, 0.35, 0.2, 'square');
    el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 180);
    if (compressing()) err('Shock delivered while compressions were going on — everyone must stand clear');
    log(`Shock ${S.shocks}: ${S.energy} J biphasic. Resume compressions at once.`, S.rhythm === 'vf' ? 'good' : 'bad');
    if (S.rhythm !== 'vf') err(`Shock on a non-shockable rhythm (${rhyName()})`);
    else if (Math.random() < 0.35 + (S.adr.length ? 0.15 : 0) + (S.amio ? 0.15 : 0) + (S.hts.oxy ? 0.2 : 0)) { S.rhythm = 'nsr-pending'; }
    upd();
  };
  $('cbCheck').onclick = () => {
    if (S.over || S.rosc) return;
    if (S.pads < 2) { err('Rhythm check with no pads on: put the pads on'); return; }
    S.checks++; S.lastTap = Math.min(S.lastTap, S.t - 1.3);
    const early = S.cycleT < 100;
    if (early && S.cycle > 0) err('Rhythm check before the 2-minute cycle was up: every pause costs coronary perfusion');
    // outcome of the cycle
    if (S.rhythm === 'nsr-pending' || (S.rhythm !== 'vf' && roscChance() > Math.random())) return rosc();
    log(`Rhythm check: ${rhyName()}, no pulse. ${S.rhythm === 'vf' ? 'Shockable — charge and shock.' : 'Not shockable — back on the chest.'}`, 'warn');
    S.cycle++; S.cycleT = 0; upd();
  };
  el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
    if (b.dataset.d === 'adr') {
      const last = S.adr[S.adr.length - 1];
      if (last != null && S.t - last < 180) err('Adrenaline again within 3 minutes');
      if (S.rhythm === 'vf' && S.shocks < 2) err('Adrenaline in VF before the second shock');
      S.adr.push(S.t); log(`Adrenaline 1 mg IV (dose ${S.adr.length}), flushed with 20 mL saline.`, 'good');
    } else {
      if (S.rhythm !== 'vf') err('Amiodarone in a non-shockable rhythm');
      else if (S.shocks < 3) err('Amiodarone before the third shock');
      if (S.amio >= 2) return; S.amio++; log(`Amiodarone ${S.amio === 1 ? 300 : 150} mg IV.`, 'good');
    }
    beep(800, 0.05); upd();
  });
  el.querySelectorAll('[data-h]').forEach(b => b.onclick = () => {
    const k = b.dataset.h; if (S.hts[k] && k !== 'hypo') return;
    S.hts[k] = true; b.classList.add('on');
    log(HTS.find(x => x[0] === k)[1].split('→')[1].trim() + (k === CF.h ? '' : ''), k === CF.h ? 'good' : '');
    if (k === 'gas' && lap && !S.gas) { S.gas = true; }
    upd();
  });
  function roscChance() {
    if (S.rhythm === 'vf') return 0;
    if (!S.hts[CF.h]) return 0;                       // the cause must be treated first
    if (!S.adr.length) return 0.05;
    const q = S.ccTime / Math.max(1, S.t);             // fraction of time on the chest
    return Math.min(0.85, 0.25 + Math.max(0, q - 0.6) * 1.2 + (S.rate >= 100 && S.rate <= 120 ? 0.15 : 0));
  }
  function rosc() {
    S.rosc = true; S.rhythm = 'nsr'; heart.set('tachy', 112);
    log('Return of spontaneous circulation: pulse palpable, arterial line pulsatile, EtCO₂ jumped to 42.', 'good');
    beep(1200, 0.2); setTimeout(() => beep(1500, 0.2), 220);
    $('cbEnd').innerHTML = `<h4>ROSC</h4><p>Post-arrest care: aim SBP above 90, SpO₂ 94–98%, treat the cause. Then decide:</p>
      ${robotic ? '<button data-e="redock">Cause controlled: re-dock and continue the operation</button>' : '<button data-e="redock">Cause controlled: continue the operation</button>'}
      <button data-e="open">Convert to open surgery</button>`;
    $('cbEnd').querySelectorAll('[data-e]').forEach(b => b.onclick = () => end(true, b.dataset.e));
    upd();
  }
  function end(ok, choice) {
    if (S.over) return; S.over = true; removeEventListener('keydown', key, true); cancelAnimationFrame(raf);
    const minutes = Math.round(S.t / 60);
    const summary = ok ? `ROSC after ${fmt(S.t)} code time: ${S.shocks} shock(s), adrenaline ×${S.adr.length}${S.amio ? ', amiodarone' : ''}.` : `No ROSC after ${fmt(S.t)} code time.`;
    log(summary, ok ? 'good' : 'bad');
    el.remove();
    onEnd && onEnd({ rosc: ok, choice, summary, errors: S.errors.slice(), log: S.log.map(l => `${fmt(l.t)} ${l.text}`), minutes, hts: { ...S.hts } });
  }
  const rhyName = () => S.rosc ? 'sinus tachycardia with a pulse' : S.rhythm === 'vf' ? 'ventricular fibrillation' : S.rhythm === 'asystole' ? 'asystole' : S.rhythm === 'pea' ? 'organised electrical activity with no pulse (PEA)' : 'organised rhythm';
  function renderLog() { const l = $('cbLog'); if (l) l.innerHTML = S.log.slice(-6).map(x => `<div class="${x.k}"><span>${fmt(x.t)}</span>${x.text}</div>`).join(''); }
  function upd() {
    const st = { help: S.help, gas: S.gas, instr: S.instr, cart: S.cart, cpr: S.lastTap > 0, pads: S.pads >= 2, loop: S.checks > 0, drug: S.adr.length > 0, hts: !!S.hts[CF.h] };
    el.querySelectorAll('.cbstep').forEach(s => s.classList.toggle('ok', !!st[s.dataset.s]));
    el.querySelectorAll('[data-j]').forEach(b => b.classList.toggle('sel', +b.dataset.j === S.energy));
    $('cbShock').disabled = S.charge < 1; $('cbShock').classList.toggle('ready', S.charge >= 1);
    $('cbChBar').style.width = `${Math.round(S.charge * 100)}%`;
  }
  // ---------- clock ----------
  let raf = 0, last = performance.now(), tAlarm = 0, giveUp = false;
  const loop = () => { const now = performance.now(), rdt = Math.min(0.1, (now - last) / 1000); last = now; frame(rdt, now); if (!S.over) raf = requestAnimationFrame(loop); };
  function frame(rdt, now) {
    const dt = rdt * SCALE;
    if (!S.over) {
      S.t += dt;
      if (!S.rosc) {
        S.cycleT += dt;
        if (compressing()) S.ccTime += dt; else if (S.lastTap > 0) S.handsOff += dt;
        if (S.lastTap > 0 && !compressing() && S.t - S.lastTap > 10 * SCALE && !S.pauseErr) { S.pauseErr = true; err('Hands off the chest for more than 10 seconds'); }
        if (compressing()) S.pauseErr = false;
        if (S.charging && S.charge < 1) { S.charge = Math.min(1, S.charge + rdt / 1.8); if (S.charge >= 1) { beep(1500, 0.3, 0.1); log(`Charged ${S.energy} J. "Everyone clear, oxygen away."`); } upd(); }
        if (S.t > 20 * 60 && !giveUp) { giveUp = true; $('cbEnd').innerHTML = `<p>20 minutes without ROSC. The team leader may stop the code.</p><button data-e="stop">Stop resuscitation</button>`; $('cbEnd').querySelector('[data-e]').onclick = () => end(false); }
        if (S.t > 35 * 60) end(false);
      }
      sweeps.forEach(s => s.step(S.t / SCALE, rdt));
      $('cbClock').textContent = fmt(S.t);
      $('cbHR').textContent = S.pads >= 2 || S.rosc ? (S.rhythm === 'vf' || S.rhythm === 'asystole' ? '---' : Math.round(heart.hr)) : '---';
      $('cbRhy').textContent = S.pads >= 2 || S.rosc ? rhyName() : 'pads not on';
      $('cbBP').textContent = S.rosc ? '96/58' : compressing() ? `${S.rate >= 100 && S.rate <= 120 ? 62 : 38}/12` : '--/--';
      $('cbCO2').textContent = Math.round(co2());
      $('cbCyc').style.width = `${Math.min(100, S.cycleT / 120 * 100)}%`; $('cbCycT').textContent = fmt(Math.max(0, 120 - S.cycleT));
      $('cbCycT').classList.toggle('due', S.cycleT >= 120 && !S.rosc);
      $('cbRate').textContent = compressing() ? `${S.rate}/min ${S.rate < 100 ? '— faster' : S.rate > 120 ? '— slower' : '✓'}` : '—';
      $('cbRate').className = compressing() && S.rate >= 100 && S.rate <= 120 ? 'ok' : '';
      if (!S.rosc && now - tAlarm > 900) { tAlarm = now; beep(980, 0.15, 0.05, 'square'); }
      if (S.charge >= 1 && Math.floor(now / 400) % 2) beep(1500, 0.02, 0.02);
      if (send && Math.floor(S.t) !== Math.floor(S.t - dt)) send({ t: 'codeState', ct: S.t, rhythm: S.rhythm, rosc: S.rosc, cpr: compressing(), rate: S.rate, shocks: S.shocks, adr: S.adr.length });
    }
  }
  log(`Arrest: ${CF.name}.`, 'bad');
  upd(); raf = requestAnimationFrame(loop);
  window.__code = { S, frame: r => frame(r, performance.now() + Math.random() * 1e3), tap, done };
  return { el, S, end };
}
