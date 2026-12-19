// Clinical layer for the surgeon console: WHO Surgical Safety Checklist, positioning,
// insufflator settings, anaesthesia physiology, intra-operative events, team actions
// and the end-of-case performance report.
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmtT = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// procedure-specific clinical facts (what the checklist answers should be)
const CLIN = {
  appendectomy: {
    position: 'trend-left', positionWhy: 'Trendelenburg with the right side up (left tilt) lets the small bowel fall away from the right iliac fossa.',
    abx: 'cefaz-metro', iap: 12, blood: '<100', perforatedChance: 0.3,
    signOut: ['Procedure recorded: laparoscopic (robotic) appendectomy', 'Instrument, sponge and needle counts correct', 'Specimen labelled: appendix, with patient name', 'Equipment problems addressed', 'Key concerns for recovery handed over'],
  },
};
const DEFAULT = { position: 'supine', positionWhy: '', abx: 'cefaz', iap: 12, blood: '<100', perforatedChance: 0, signOut: ['Procedure recorded', 'Instrument, sponge and needle counts correct', 'Specimen labelled', 'Equipment problems addressed', 'Key concerns for recovery handed over'] };

const POSITIONS = [
  ['supine', 'Supine, flat'], ['trend-left', 'Trendelenburg 15°, tilted left (right side up)'], ['trend-right', 'Trendelenburg 15°, tilted right (left side up)'],
  ['rev-right', 'Reverse Trendelenburg, tilted left (right side up)'], ['litho', 'Lithotomy'],
];
const ABX = [
  ['none', 'No antibiotic'], ['cefaz', 'Cefazolin 2 g IV'], ['cefaz-metro', 'Cefazolin 2 g IV + metronidazole 500 mg IV'], ['vanc', 'Vancomycin 1 g IV'],
];

export function createClinical({ def, patient, toast, msgOut, beep, onAbort, beginner = () => true }) {
  const cf = { ...DEFAULT, ...(CLIN[def.id] || {}) };
  const C = {
    t: 0, choices: {}, checklist: [], signOut: [],
    iapSet: cf.iap, iap: 0, insuffOn: false, released: false,
    hr: 72, sbp: 124, dbp: 76, spo2: 99, etco2: 35, temp: 36.6, rr: 12, mv: 1,
    fluids: 0, prbc: 0, atropine: 0, pressor: 0,
    events: [], log: [], actions: [], path: { 1: 0, 2: 0, 3: 0 }, energyN: 0, energyT: 0, lastTip: {},
    perforated: Math.random() < cf.perforatedChance, irrigated: 0, lowIapT: 0, converted: false,
  };
  const log = (text, kind = 'info') => { C.log.push({ t: C.t, text, kind }); msgOut(text, kind); };

  // ---------------- pre-operative: Sign in + Time out + positioning ----------------
  function preop(done) {
    const el = document.createElement('div'); el.className = 'overlay show preop';
    const pName = patient ? patient.name : 'Practice patient', pId = patient ? patient.id : 'SIM-0001';
    const pAge = patient ? `${patient.age} ${patient.sex || ''}` : '24 F', allergy = patient && patient.allergies ? patient.allergies : 'No known drug allergies';
    el.innerHTML = `<div class="sheet">
      <header><div><h2>Surgical Safety Checklist</h2><p>${def.name} · ${def.sub}</p></div>
        <div class="pid"><b>${pName}</b><span>${pId} · ${pAge}</span><span>Weight 62 kg · ${allergy}</span></div></header>
      <div class="cols">
        <section><h3>Sign in <small>before induction of anaesthesia</small></h3>
          ${chk('id', 'Patient has confirmed identity, site, procedure and consent')}
          ${chk('site', 'Site marked (right iliac fossa)')}
          ${chk('anaes', 'Anaesthesia machine and medication check complete')}
          ${chk('ox', 'Pulse oximeter on the patient and functioning')}
          ${chk('allergy', 'Known allergy checked')}
          ${chk('airway', 'Difficult airway / aspiration risk assessed')}
          <label class="q">Risk of >500 mL blood loss?<select id="poBlood"><option value="">Choose…</option><option value="<100">No (expected under 100 mL)</option><option value=">500">Yes, two IVs and blood available</option></select></label>
        </section>
        <section><h3>Time out <small>before skin incision</small></h3>
          ${chk('team', 'All team members introduced by name and role')}
          ${chk('confirm', 'Surgeon, anaesthetist and nurse confirm patient, site and procedure')}
          <label class="q">Antibiotic prophylaxis given in the last 60 minutes<select id="poAbx"><option value="">Choose…</option>${ABX.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
          ${chk('imaging', 'Essential imaging displayed (ultrasound / CT)')}
          ${chk('vte', 'VTE prophylaxis: compression stockings and calf pumps on')}
          ${chk('ster', 'Sterility of instruments confirmed (indicator results)')}
          <label class="q">Patient position<select id="poPos"><option value="">Choose…</option>${POSITIONS.map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
          <label class="q">Insufflation pressure<select id="poIap">${[8, 10, 12, 15, 18].map(v => `<option value="${v}" ${v === 12 ? 'selected' : ''}>${v} mmHg</option>`).join('')}</select></label>
        </section>
      </div>
      <footer><span class="muted">Every box must be confirmed out loud by the team. Wrong answers are recorded in the report.</span><button id="poGo" class="primary">Time out complete: start</button></footer></div>`;
    document.body.appendChild(el);
    el.querySelector('#poGo').onclick = () => {
      const boxes = [...el.querySelectorAll('input[type=checkbox]')];
      C.checklist = boxes.map(b => ({ k: b.dataset.k, text: b.parentElement.textContent.trim(), ok: b.checked }));
      const pos = $('poPos').value, abx = $('poAbx').value, blood = $('poBlood').value, iap = +$('poIap').value;
      if (!pos || !abx || !blood) { toast('Answer the position, antibiotic and blood-loss questions first', 'warn'); return; }
      C.choices = { pos, abx, blood, iap };
      C.checklist.push({ k: 'pos', text: `Position: ${POSITIONS.find(p => p[0] === pos)[1]}`, ok: pos === cf.position, why: cf.positionWhy });
      C.checklist.push({ k: 'abx', text: `Antibiotic: ${ABX.find(a => a[0] === abx)[1]}`, ok: abx === cf.abx, why: def.id === 'appendectomy' ? 'Appendicitis needs cover for gut anaerobes: cefazolin + metronidazole.' : '' });
      C.checklist.push({ k: 'blood', text: `Blood-loss risk: ${blood === '<100' ? 'low' : 'high'}`, ok: blood === cf.blood });
      C.checklist.push({ k: 'iap', text: `Insufflation pressure ${iap} mmHg`, ok: iap >= 10 && iap <= 15, why: 'Standard adult pneumoperitoneum is 12 to 15 mmHg; higher pressure raises CO₂ absorption and lowers venous return.' });
      C.iapSet = iap;
      el.remove();
      log(`Time out completed. Position: ${POSITIONS.find(p => p[0] === pos)[1]}. ${ABX.find(a => a[0] === abx)[1]} given.`);
      if (C.perforated) log('Note: ultrasound reported free fluid in the pelvis — possible perforation.', 'warn');
      done();
    };
  }
  const chk = (k, text) => `<label class="ck"><input type="checkbox" data-k="${k}"><span>${text}</span></label>`;

  // ---------------- sign out ----------------
  function signOut(done) {
    const el = document.createElement('div'); el.className = 'overlay show preop';
    el.innerHTML = `<div class="sheet narrow"><header><div><h2>Sign out</h2><p>Before the patient leaves the operating room</p></div></header>
      <section>${cf.signOut.map((t, i) => chk('so' + i, t)).join('')}</section>
      <footer><span class="muted">The nurse reads each item out loud.</span><button id="soGo" class="primary">Sign out complete</button></footer></div>`;
    document.body.appendChild(el);
    el.querySelector('#soGo').onclick = () => { C.signOut = [...el.querySelectorAll('input')].map(b => ({ text: b.parentElement.textContent.trim(), ok: b.checked })); el.remove(); done(); };
  }

  // ---------------- team panel ----------------
  const ACTIONS = [
    ['Insufflator', [['iap8', 'Set pressure 8 mmHg'], ['iap10', 'Set pressure 10 mmHg'], ['iap12', 'Set pressure 12 mmHg'], ['iap15', 'Set pressure 15 mmHg'], ['release', 'Release the pneumoperitoneum'], ['reinsuff', 'Re-insufflate']]],
    ['Anaesthesia', [['atropine', 'Atropine 0.5 mg IV'], ['vent', 'Increase minute ventilation'], ['fluid', 'Crystalloid bolus 500 mL'], ['phenyl', 'Phenylephrine 100 mcg IV'], ['blood', 'Transfuse 2 units of red cells']]],
    ['Surgeon', [['convert', 'Convert to open surgery']]],
  ];
  function teamPanel() {
    let el = $('team');
    if (el) { el.remove(); return; }
    el = document.createElement('div'); el.id = 'team'; el.className = 'teampanel';
    el.innerHTML = `<h3>Team <small>Tell the team what you need. Press T to close.</small></h3>${ACTIONS.map(([g, L]) => `<div class="tg"><b>${g}</b>${L.map(([k, v]) => `<button data-a="${k}">${v}</button>`).join('')}</div>`).join('')}`;
    el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => act(b.dataset.a));
    document.body.appendChild(el);
  }
  function act(a) {
    C.actions.push({ t: C.t, a });
    const say = t => log(`Surgeon: "${t}"`, 'info');
    if (a.startsWith('iap')) { C.iapSet = +a.slice(3); say(`Pressure to ${C.iapSet} please`); log(`Circulating nurse: insufflator set to ${C.iapSet} mmHg.`); }
    else if (a === 'release') { C.released = true; say('Release the gas'); log('Nurse: CO₂ released, abdomen deflating.'); }
    else if (a === 'reinsuff') { C.released = false; say('Re-insufflate please'); log(`Nurse: re-insufflating to ${C.iapSet} mmHg.`); }
    else if (a === 'atropine') { C.atropine += 1; say('Atropine please'); log('Anaesthetist: atropine 0.5 mg given.'); }
    else if (a === 'vent') { C.mv = Math.min(1.6, C.mv + 0.2); say('Can you blow off more CO₂?'); log(`Anaesthetist: respiratory rate up to ${Math.round(12 * C.mv)}.`); }
    else if (a === 'fluid') { C.fluids += 500; say('Fluid bolus please'); log('Anaesthetist: 500 mL Hartmann\'s running.'); }
    else if (a === 'phenyl') { C.pressor = 1; say('Pressor please'); log('Anaesthetist: phenylephrine 100 mcg given.'); }
    else if (a === 'blood') { C.prbc += 2; say('Get blood in'); log('Anaesthetist: 2 units of red cells running.'); }
    else if (a === 'convert') { C.converted = true; say('Converting to open'); log('Converting to open surgery.', 'warn'); onAbort('Converted to open surgery', true); }
    for (const ev of C.events) if (!ev.done && ev.fix && ev.fix(a)) { ev.done = true; ev.resp = C.t - ev.t0; log(`${ev.name}: resolved after ${Math.round(ev.resp)} s.`, 'good'); }
    banner();
    beep(880, 0.05);
  }

  // ---------------- events ----------------
  const HOW = {
    vagal: 'Heart rate is falling. Press T: release the pneumoperitoneum, or give atropine 0.5 mg.',
    co2: 'CO₂ is building up. Press T: increase ventilation or lower the insufflation pressure.',
    shock: 'Blood pressure is collapsing. Press T: transfuse and control the bleeding.',
  };
  function banner() {
    let el = document.getElementById('evBanner');
    const open = C.events.filter(e => !e.done);
    if (!open.length) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'evBanner'; document.body.appendChild(el); el.onclick = () => teamPanel(); }
    el.innerHTML = open.map(e => `<div><b>${e.name}</b>${beginner() && HOW[e.kind] ? `<span>${HOW[e.kind]}</span>` : ''}</div>`).join('');
  }
  const ev = (name, fix, extra = {}) => { const e = { name, t0: C.t, fix, done: false, ...extra }; C.events.push(e); log(`⚠ ${name}`, 'bad'); beep(440, 0.4); banner(); return e; };
  let vagalArmed = Math.random() < 0.4;

  // ---------------- physiology (runs every frame) ----------------
  function tick(dt, G, phase, insuffDone) {
    C.t += dt;
    // pneumoperitoneum
    const target = C.released || !insuffDone || phase === 'closing' && G.cl && G.cl.i >= 4 ? 0 : C.iapSet;
    C.iap += (target - C.iap) * dt * 0.6;
    // vagal reaction to stretching the peritoneum when the gas first goes in
    if (vagalArmed && insuffDone && C.iap > 6) { vagalArmed = false; ev('Bradycardia on insufflation (vagal reflex)', a => a === 'release' || a === 'atropine', { kind: 'vagal' }); }
    const vagal = C.events.find(e => e.kind === 'vagal' && !e.done);
    // CO₂ absorption: rises with pressure and time, ventilation blows it off
    const co2Target = 35 + (C.iap > 1 ? 3 + Math.max(0, C.iap - 10) * 1.4 + Math.min(8, C.t / 240) : 0) - (C.mv - 1) * 22;
    C.etco2 += (co2Target - C.etco2) * dt * 0.05;
    if (C.etco2 > 50 && !C.events.find(e => e.kind === 'co2' && !e.done)) ev('Hypercapnia: EtCO₂ above 50 mmHg', a => a === 'vent' || a === 'iap8' || a === 'iap10' || a === 'release', { kind: 'co2' });
    // haemodynamics: blood loss, venous return under pressure, drugs
    const loss = G.bloodLoss - C.prbc * 280 - C.fluids * 0.35;
    let hr = 72 + Math.max(0, loss) / 18 + (C.etco2 - 40) * 0.6 + (C.iap > 15 ? 6 : 0);
    let sbp = 124 - Math.max(0, loss - 300) / 9 - (C.iap > 15 ? (C.iap - 15) * 3 : 0) + (C.pressor ? 14 : 0);
    if (vagal) { const k = clamp((C.t - vagal.t0) / 6, 0, 1); hr = lerp(hr, 34, k); sbp = lerp(sbp, 72, k); if (C.t - vagal.t0 > 75) onAbort('Asystole after an untreated vagal reaction to insufflation'); }
    if (C.atropine) hr += 14 * Math.exp(-(C.t - C.actions.filter(x => x.a === 'atropine').pop().t) / 400);
    C.pressor = C.pressor && C.pressor * Math.exp(-dt / 120);
    C.hr += (hr + Math.sin(C.t * 0.7) * 1.5 - C.hr) * dt * 0.5;
    C.sbp += (sbp - C.sbp) * dt * 0.4; C.dbp = C.sbp * 0.62;
    C.spo2 += ((loss > 1800 ? 88 : C.etco2 > 55 ? 94 : 99) - C.spo2) * dt * 0.1;
    C.temp = Math.max(35.4, 36.6 - C.t / 3600 * 0.5);
    if (C.sbp < 70 && loss > 1200 && !C.events.find(e => e.kind === 'shock' && !e.done)) ev('Haemorrhagic shock', a => a === 'blood', { kind: 'shock' });
    if (C.sbp < 45) onAbort('Cardiac arrest from haemorrhagic shock');
    G.hr = C.hr; G.bp = Math.max(0, C.sbp);
    // low-pressure check at the end of the case
    if (C.iapSet <= 8 && C.iap < 9) C.lowIapT += dt;
  }
  const lerp = (a, b, k) => a + (b - a) * k;

  // instrument economy (path length) and energy use
  function trackArm(id, tip, energy, dt) {
    const l = C.lastTip[id]; if (l) C.path[id] += l.distanceTo(tip); C.lastTip[id] = tip.clone();
    if (energy) { C.energyT += dt; if (!C['e' + id]) C.energyN++; }
    C['e' + id] = !!energy;
  }

  // ---------------- report ----------------
  function report(G, ok, why, stepsDone) {
    const ckOk = C.checklist.filter(c => c.ok).length, soOk = C.signOut.filter(c => c.ok).length;
    const critical = [];
    for (const c of C.checklist) if (!c.ok) critical.push(`Checklist: ${c.text}${c.why ? ` — ${c.why}` : ''}`);
    for (const e of C.events) if (!e.done) critical.push(`Unresolved: ${e.name}`); else if (e.resp > 45) critical.push(`Slow response to ${e.name} (${Math.round(e.resp)} s)`);
    for (const c of G.comp) critical.push(`Injury: ${c}`);
    if (G.bloodLoss > 200) critical.push(`Blood loss ${Math.round(G.bloodLoss)} mL (expected under 100 mL)`);
    if (def.id === 'appendectomy' && C.lowIapT < 3 && ok) critical.push('Haemostasis was not checked at low pressure (8 mmHg) before finishing');
    const pass = ok && !C.converted && critical.length === 0;
    const pathTotal = (C.path[1] + C.path[2] + C.path[3]) * 1.2;   // scene units ≈ cm
    const row = (a, b, cls = '') => `<tr><td>${a}</td><td class="${cls}">${b}</td></tr>`;
    return `<div class="rep">
      <div class="verdict ${pass ? 'ok' : 'no'}"><b>${pass ? 'Competent' : ok ? 'Not yet competent' : 'Procedure not completed'}</b><span>${why || (pass ? 'All critical items met.' : `${critical.length} item(s) to work on.`)}</span></div>
      <table>
        ${row('Total theatre time', fmtT(G.time))}${row('Console time', fmtT((G.surgEnd || G.time) - G.setupT))}
        ${row('Estimated blood loss', `${Math.round(G.bloodLoss)} mL`, G.bloodLoss > 200 ? 'bad' : '')}
        ${row('Instrument path length', `${Math.round(pathTotal)} cm (Arm 1 ${Math.round(C.path[1] * 1.2)}, Arm 2 ${Math.round(C.path[2] * 1.2)}, Arm 3 ${Math.round(C.path[3] * 1.2)})`)}
        ${row('Energy activations', `${C.energyN} (${Math.round(C.energyT)} s total)`)}
        ${row('Instrument exchanges', `${G.swaps}${G.wrong ? `, ${G.wrong} wrong instrument` : ''}`)}
        ${row('Safety checklist', `${ckOk} / ${C.checklist.length}; sign out ${soOk} / ${C.signOut.length}`, ckOk < C.checklist.length ? 'bad' : '')}
        ${row('Key steps completed', `${stepsDone} / ${def.steps.length}`)}
        ${row('Lowest blood pressure / peak EtCO₂', `${Math.round(C.minSbp || C.sbp)} mmHg / ${Math.round(C.maxCo2 || C.etco2)} mmHg`)}
      </table>
      ${C.events.length ? `<h4>Events</h4><ul>${C.events.map(e => `<li class="${e.done ? 'good' : 'bad'}">${fmtT(e.t0)} ${e.name} — ${e.done ? `managed in ${Math.round(e.resp)} s` : 'not managed'}</li>`).join('')}</ul>` : ''}
      ${critical.length ? `<h4>To work on</h4><ul>${critical.map(c => `<li class="bad">${c}</li>`).join('')}</ul>` : ''}
      <h4>Intra-operative log</h4><div class="replog">${C.log.map(l => `<div class="${l.kind}"><time>${fmtT(l.t)}</time>${l.text}</div>`).join('')}</div>
    </div>`;
  }
  // track extremes for the report
  const ext = () => { C.minSbp = Math.min(C.minSbp || 999, C.sbp); C.maxCo2 = Math.max(C.maxCo2 || 0, C.etco2); };
  setInterval(ext, 1000);

  return { C, cf, preop, signOut, teamPanel, act, tick, trackArm, report, log };
}
