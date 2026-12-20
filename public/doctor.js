import { CTVolume, CT_WINDOWS } from './imaging.js';
import { US_PARTS, CT_PARTS, CASES, XRAY_PARTS, LAB_TESTS, SURGERIES, DEVICES, INFUSIONS, randomCase, flag, connectHosp, fmtTime, esc } from './hosp.js';
import { goFullscreen, beep } from './common.js';
import { icon } from './icons.js';

const $ = id => document.getElementById(id);
let H = { patients: [] }, sel = null, lastDone = new Set(), first = true;
const net = connectHosp('doctor', h => { H = h; notifyNew(); render(); }, null, ok => { $('netD').className = 'netdot ' + (ok ? 'on' : ''); $('netD').title = ok ? 'Connected' : 'Offline'; });
const op = (o) => net.send({ t: 'hosp', ...o });

setInterval(() => { $('clockD').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); render(true); }, 1000);
$('fsD').onclick = () => goFullscreen();

function notifyNew() {
  const done = new Set();
  for (const p of H.patients) for (const o of p.orders) if (o.status === 'done') done.add(o.id);
  if (!first) for (const id of done) if (!lastDone.has(id)) { beep(988, 0.1); setTimeout(() => beep(1319, 0.15), 120); toast('New result available'); break; }
  lastDone = done; first = false;
}

// ---------- patient list ----------
$('search').oninput = () => render();
function renderList() {
  const q = $('search').value.toLowerCase();
  $('plist').innerHTML = H.patients.filter(p => !q || p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q)).map(p => {
    const pend = p.orders.filter(o => o.status !== 'done').length;
    const fresh = p.orders.filter(o => o.status === 'done' && !o.seen).length;
    const lv = latestV(p), nw = lv ? news(lv) : null;
    return `<div class="pi ${p.id === sel ? 'sel' : ''}" data-id="${p.id}">
      <div class="pn">${esc(p.name)} <small>${esc(p.age)}${esc(p.sex)}</small>${p.bed ? `<span class="bed">${esc(p.bed)}</span>` : ''}${nw != null && nw >= 5 ? `<span class="tag stat">NEWS ${nw}</span>` : ''}</div>
      ${p.diagnosis ? `<div class="pdx">${esc(p.diagnosis)}</div>` : ''}
      <div class="pm">${p.id} · <span class="st st-${p.status}">${p.status}</span>${pend ? ` · ${pend} pending` : ''}${fresh ? ` <b class="newb">${fresh} new</b>` : ''}</div>
    </div>`;
  }).join('') || '<div class="muted pad">No patients yet.</div>';
  $('plist').querySelectorAll('.pi').forEach(el => el.onclick = () => { if (sel !== el.dataset.id) tab = 'summary'; sel = el.dataset.id; render(); });
}

// ---------- chart ----------
let chartSig = '', tab = 'summary';
const VIT = [['hr', 'HR', 'bpm', 50, 100], ['sys', 'BP sys', 'mmHg', 100, 140], ['dia', 'BP dia', 'mmHg', 60, 90], ['temp', 'Temp', '°C', 36.1, 37.8], ['spo2', 'SpO₂', '%', 95, 100], ['rr', 'RR', '/min', 12, 20], ['pain', 'Pain', '/10', 0, 3]];
const vflag = (k, v) => { const d = VIT.find(x => x[0] === k); if (!d || v === '' || v == null || isNaN(+v)) return ''; return +v < d[3] ? 'lo' : +v > d[4] ? 'hi' : ''; };
// NEWS2 early warning score (simplified, room air)
function news(v) {
  if (!v || v.hr == null) return null;
  const n = (x, bands) => { if (x === '' || x == null || isNaN(+x)) return 0; x = +x; for (const [lo, hi, sc] of bands) if (x >= lo && x <= hi) return sc; return 3; };
  return n(v.rr, [[12, 20, 0], [9, 11, 1], [21, 24, 2]]) + n(v.spo2, [[96, 100, 0], [94, 95, 1], [92, 93, 2]]) + n(v.sys, [[111, 219, 0], [101, 110, 1], [91, 100, 2]])
    + n(v.hr, [[51, 90, 0], [41, 50, 1], [91, 110, 1], [111, 130, 2]]) + n(v.temp, [[36.1, 38, 0], [35.1, 36, 1], [38.1, 39, 1], [39.1, 45, 2]]);
}
const latestV = p => (p.vitalsLog && p.vitalsLog.length ? p.vitalsLog[p.vitalsLog.length - 1] : null);
const oIcon = (t, part) => `<span class="oi">${icon(t === 'dev' ? (DEVICES[part] || {}).icon || 'dot' : { xray: 'xray', blood: 'lab', us: 'us', ct: 'ct', surgery: 'scalpel' }[t] || 'dot', 18)}</span>`;
const DX = Object.values(CASES).map(c => c.label).filter(l => !/^Healthy/.test(l));

function render(tick) {
  renderList();
  const p = H.patients.find(x => x.id === sel);
  if (!p) { $('chart').innerHTML = '<div class="empty">Select a patient from the worklist, or register a new one.</div>'; chartSig = ''; return; }
  const sig = JSON.stringify(p.orders.map(o => [o.id, o.status, o.report])) + p.status + p.id + p.log.length + tab + JSON.stringify([p.vitalsLog, p.soap, p.allergies, p.blood, p.bed]);
  if (tick) {
    document.querySelectorAll('[data-ready]').forEach(el => { const s = Math.max(0, Math.round((+el.dataset.ready - Date.now()) / 1000)); el.textContent = s ? `processing… ${s}s` : 'finishing…'; });
    return;
  }
  if (sig === chartSig && document.activeElement && $('chart').contains(document.activeElement)) return;
  chartSig = sig;
  const lv = latestV(p) || {}, nw = news(lv);
  const done = p.orders.filter(o => o.status === 'done'), active = p.orders.filter(o => !['done', 'cancelled'].includes(o.status));
  const vchip = ([k, l, u]) => { const v = k === 'sys' ? (lv.sys ? `${lv.sys}/${lv.dia || '–'}` : '–') : (lv[k] ?? '–'); const f = vflag(k, lv[k]) || (k === 'sys' && vflag('dia', lv.dia)); return `<div class="vc ${f ? 'ab' : ''}"><span>${l === 'BP sys' ? 'BP' : l}</span><b>${esc(v)}</b><i>${u}</i></div>`; };
  const banner = `
  <div class="banner">
    <div class="bn-id"><div class="av">${esc((p.name || '?')[0])}</div><div><h1>${esc(p.name)}</h1>
      <div class="bn-sub"><span>MRN</span> <b>${p.id}</b> · ${esc(p.age)} y ${esc(p.sex)} · <span>Bed</span> <b>${esc(p.bed || '—')}</b> · <span>Blood</span> <b>${esc(p.blood || '—')}</b> · ${esc(p.weight ? p.weight + ' kg' : '— kg')}</div></div></div>
    <div class="bn-al ${p.allergies && !/^(none|nkda|无)$/i.test(p.allergies.trim()) ? 'has' : ''}">${icon('warn', 15)} <span>Allergies:</span> <b>${esc(p.allergies || 'not recorded')}</b></div>
    <div class="bn-vit">${VIT.filter(v => v[0] !== 'dia' && v[0] !== 'pain').map(vchip).join('')}
      <div class="vc news n${nw == null ? 'x' : nw >= 7 ? 3 : nw >= 5 ? 2 : nw >= 1 ? 1 : 0}"><span>NEWS2</span><b>${nw ?? '–'}</b><i>${nw == null ? '' : nw >= 7 ? 'HIGH' : nw >= 5 ? 'MED' : 'LOW'}</i></div></div>
    <div class="bn-st"><select id="pStatus">${['admitted', 'in exam', 'waiting surgery', 'in surgery', 'recovering', 'discharged'].map(s => `<option value="${s}" ${s === p.status ? 'selected' : ''}>${s}</option>`).join('')}</select>
      <div class="dxline"><span>Dx:</span> <b>${esc(p.diagnosis || 'pending')}</b></div></div>
  </div>
  <nav class="tabs">${[['summary', 'Summary'], ['orders', `Orders${active.length ? `<span class="cnt">${active.length}</span>` : ''}`], ['results', `Results${done.filter(o => !o.seen && o.type !== 'surgery').length ? '<span class="cnt dot">●</span>' : ''}`], ['vitals', 'Vitals'], ['notes', 'Notes'], ['timeline', 'Timeline']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}
    <span class="sp"></span><button class="ghost sm" id="pDel">Delete record</button></nav>`;
  let body = '';
  const orderRow = o => {
    const ready = o.result && o.result.readyAt > Date.now();
    const st = o.status === 'processing' && ready ? `<span class="tag proc" data-ready="${o.result.readyAt}">processing…</span>` : `<span class="tag t-${o.status.replace(' ', '')}">${o.status}</span>`;
    return `<tr><td>${oIcon(o.type, o.part)}</td><td><b>${esc(o.label)}</b>${o.indication ? `<div class="muted small">Indication: ${esc(o.indication)}</div>` : ''}</td>
      <td>${o.priority === 'STAT' ? '<span class="tag stat">STAT</span>' : '<span class="muted">Routine</span>'}</td><td class="muted">${fmtTime(o.created)}</td><td>${st}</td>
      <td class="r">${o.status === 'done' ? `<button class="${o.type === 'surgery' ? '' : 'primary'} sm" data-view="${o.id}">${o.type === 'surgery' ? 'Op note' : 'View'}</button>` : ''}${o.status === 'ordered' ? `<button class="ghost sm" data-cancel="${o.id}">Cancel</button>` : ''}</td></tr>`;
  };
  const labs = done.filter(o => (o.type === 'blood' || o.type === 'dev') && o.result && o.result.labs);
  const lastLabs = labs.length ? labs[labs.length - 1].result.labs : null;
  if (tab === 'summary') {
    body = `<div class="cols">
    <section class="box"><h3>Presenting complaint</h3><textarea id="fComp" rows="2">${esc(p.complaint)}</textarea>
      <h3>Past history</h3><textarea id="fHist" rows="2" placeholder="Previous illnesses, operations…">${esc(p.history || '')}</textarea>
      <h3>Current medications</h3><textarea id="fMeds" rows="2" placeholder="Name, dose, frequency">${esc(p.meds || '')}</textarea>
      <div class="three"><label>Allergies<input id="fAll" value="${esc(p.allergies || '')}" placeholder="NKDA / penicillin…"></label>
      <label>Blood group<select id="fBlood">${['', 'A+', 'A−', 'B+', 'B−', 'AB+', 'AB−', 'O+', 'O−'].map(b => `<option ${b === (p.blood || '') ? 'selected' : ''}>${b}</option>`).join('')}</select></label>
      <label>Bed<input id="fBed" value="${esc(p.bed || '')}" placeholder="Ward 3-12"></label></div>
      <div class="three"><label>Weight (kg)<input id="fWt" value="${esc(p.weight || '')}"></label><label>Attending<input id="fAtt" value="${esc(p.attending || '')}" placeholder="Dr …"></label><span></span></div>
      <h3>Examination</h3><textarea id="fExam" rows="3" placeholder="General, abdomen: tenderness, guarding, rebound…">${esc(p.exam || '')}</textarea>
    </section>
    <section class="box"><h3>Working diagnosis</h3><input id="fDx" list="dxl" value="${esc(p.diagnosis)}" placeholder="Start typing…"><datalist id="dxl">${DX.map(d => `<option value="${esc(d)}">`).join('')}</datalist>
      <h3>Management plan</h3><textarea id="fPlan" rows="4" placeholder="1. NPO, IV fluids  2. Analgesia  3. …">${esc(p.plan)}</textarea>
      <h3>Latest labs ${lastLabs ? '' : '<span class="muted small">— none</span>'}</h3>
      ${lastLabs ? `<table class="labs mini">${LAB_TESTS.filter(t => t.k in lastLabs).map(t => { const f = flag(t, lastLabs[t.k]); return `<tr class="${f ? 'ab' : ''}"><td>${t.name}</td><td><b>${lastLabs[t.k]}</b> ${t.unit}</td><td>${f ? `<span class="fl fl-${f}">${f}</span>` : ''}</td></tr>`; }).join('')}</table>` : ''}
      <h3>Active orders</h3>${active.length ? `<table class="otab">${active.map(orderRow).join('')}</table>` : '<div class="muted">None.</div>'}
      <details class="spoil"><summary>Game master: reveal the hidden case</summary>
        <p><b>${esc((CASES[p.scenario] || CASES.healthy).label)}</b></p><p class="muted">${esc((CASES[p.scenario] || {}).truth || 'All results normal.')}</p>
        <select id="fCase">${Object.entries(CASES).map(([k, c]) => `<option value="${k}" ${k === p.scenario ? 'selected' : ''}>${c.label}</option>`).join('')}</select></details>
    </section></div>`;
  } else if (tab === 'orders') {
    const grp = (title, items) => `<div class="og"><h4>${title}</h4>${items}</div>`;
    body = `<div class="cols wide-left"><section class="box"><h3>Order entry</h3>
      <div class="three"><label>Priority<select id="oPri"><option value="Routine">Routine</option><option value="STAT">STAT</option></select></label><label style="grid-column:span 2">Clinical indication<input id="oInd" placeholder="e.g. RLQ pain, fever — r/o appendicitis"></label></div>
      ${grp('Laboratory', `<button data-ob="full">${icon('lab', 16)}<span>Full panel (CBC, CRP, U&E, LFT, lipase, INR)</span></button><button data-ob="cbc">${icon('lab', 16)}<span>Complete blood count</span></button>`)}
      ${grp('Radiography', Object.entries(XRAY_PARTS).map(([k, x]) => `<button data-ox="${k}">${icon(x.icon, 16)}<span>${x.label}</span></button>`).join(''))}
      ${grp('Ultrasound', Object.entries(US_PARTS).map(([k, x]) => `<button data-ou="${k}">${icon('us', 16)}<span>${x.label}</span></button>`).join(''))}
      ${grp('Computed tomography', Object.entries(CT_PARTS).map(([k, x]) => `<button data-oc="${k}">${icon('ct', 16)}<span>${x.label}</span></button>`).join(''))}
      ${[...new Set(Object.values(DEVICES).map(d => d.group))].filter(g => g !== 'Medications').map(g => grp(g, Object.entries(DEVICES).filter(([, d]) => d.group === g).map(([k, d]) => `<button data-od="${k}">${icon(d.icon, 16)}<span>${d.label}</span></button>`).join(''))).join('')}
      ${grp('IV infusions (run on the pump)', Object.entries(INFUSIONS).map(([k, d]) => `<button data-oi="${k}">${icon('drip', 16)}<span>${d.label} · ${d.rate} mL/h ${d.note}</span></button>`).join(''))}
      ${grp('Surgery (books the robotic theatre)', Object.entries(SURGERIES).map(([k, x]) => `<button data-os="${k}">${icon('scalpel', 16)}<span>${x}</span></button>`).join(''))}
    </section>
    <section class="box"><h3>All orders</h3>${p.orders.length ? `<table class="otab"><tr><th></th><th>Order</th><th>Priority</th><th>Placed</th><th>Status</th><th></th></tr>${p.orders.slice().reverse().map(orderRow).join('')}</table>` : '<div class="muted">No orders yet.</div>'}</section></div>`;
  } else if (tab === 'results') {
    const trend = labs.length ? `<table class="labs trend"><tr><th>Test</th>${labs.map(o => `<th>${fmtTime(o.created)}</th>`).join('')}<th>Reference</th></tr>
      ${LAB_TESTS.filter(t => labs.some(o => t.k in o.result.labs)).map(t => `<tr><td>${t.name}</td>${labs.map(o => { const v = o.result.labs[t.k]; const f = v == null ? '' : flag(t, v); return `<td class="${f ? 'ab' : ''}">${v ?? '–'} ${f ? `<span class="fl fl-${f}">${f}</span>` : ''}</td>`; }).join('')}<td class="muted">${t.lo}–${t.hi} ${t.unit}</td></tr>`).join('')}</table>` : '<div class="muted">No lab results yet.</div>';
    const img = done.filter(o => ['xray', 'us', 'ct', 'surgery', 'dev'].includes(o.type)).reverse();
    body = `<div class="cols"><section class="box"><h3>Laboratory — cumulative</h3>${trend}</section>
      <section class="box"><h3>Imaging & procedures</h3>${img.length ? `<table class="otab">${img.map(o => `<tr class="${o.seen ? '' : 'unseen'}"><td>${oIcon(o.type, o.part)}</td><td><b>${esc(o.label)}</b><div class="muted small">${o.report ? 'Reported: ' + esc(o.report.slice(0, 80)) : o.type === 'surgery' ? '' : 'Awaiting report'}</div></td><td class="muted">${fmtTime(o.created)}</td><td class="r"><button class="primary sm" data-view="${o.id}">${o.type === 'surgery' ? 'Op note' : 'Open'}</button></td></tr>`).join('')}</table>` : '<div class="muted">Nothing yet.</div>'}</section></div>`;
  } else if (tab === 'vitals') {
    const L = (p.vitalsLog || []).slice().reverse();
    body = `<div class="cols wide-left"><section class="box"><h3>Record observations</h3>
      <div class="vgrid">${VIT.map(([k, l, u]) => `<label>${l}<input data-vin="${k}" placeholder="${u}" inputmode="decimal"></label>`).join('')}</div>
      <button class="primary" id="vSave">Save observations</button>
      <p class="muted small">Normal: HR 50–100 · BP 100–140 / 60–90 · Temp 36.1–37.8 · SpO₂ ≥ 95 · RR 12–20. NEWS2 ≥ 5 = urgent review, ≥ 7 = emergency.</p></section>
      <section class="box"><h3>Observation chart</h3>${L.length ? `<table class="labs trend"><tr><th>Time</th>${VIT.map(v => `<th>${v[1]}</th>`).join('')}<th>NEWS2</th></tr>${L.map(r => `<tr><td class="muted">${fmtTime(r.at)}</td>${VIT.map(([k]) => `<td class="${vflag(k, r[k]) ? 'ab' : ''}">${r[k] ?? '–'}</td>`).join('')}<td><b>${news(r) ?? '–'}</b></td></tr>`).join('')}</table>` : '<div class="muted">No observations recorded.</div>'}</section></div>`;
  } else if (tab === 'notes') {
    const N = (p.soap || []).slice().reverse();
    body = `<div class="cols wide-left"><section class="box"><h3>New progress note (SOAP)</h3>
      <select id="nType"><option value="Admission note">Admission note</option><option value="Ward round">Ward round</option><option value="Pre-operative note">Pre-operative note</option><option value="Post-operative note">Post-operative note</option><option value="Discharge summary">Discharge summary</option></select>
      ${[['S', 'Subjective — what the patient says'], ['O', 'Objective — exam, vitals, results'], ['A', 'Assessment — diagnosis / impression'], ['P', 'Plan']].map(([k, l]) => `<label>${l}<textarea data-soap="${k}" rows="3"></textarea></label>`).join('')}
      <button class="primary" id="nSign">Sign note</button></section>
      <section class="box"><h3>Signed notes</h3>${N.length ? N.map(n => `<div class="note"><div class="nh"><b>${esc(n.type)}</b><span class="muted">${fmtTime(n.at)} · ${esc(n.by || 'Doctor')}</span></div>${['S', 'O', 'A', 'P'].filter(k => n[k]).map(k => `<p><b>${k}:</b> ${esc(n[k]).replace(/\n/g, '<br>')}</p>`).join('')}</div>`).join('') : '<div class="muted">No notes yet.</div>'}
      <h3>Free-text notes</h3><textarea id="fNotes" rows="4">${esc(p.notes)}</textarea></section></div>`;
  } else {
    body = `<section class="box"><h3>Timeline</h3><div class="tl">${p.log.slice().reverse().map(l => `<div><small>${fmtTime(l.at)}</small> ${esc(l.text)}</div>`).join('')}</div></section>`;
  }
  $('chart').innerHTML = banner + `<div class="tabbody">${body}</div>`;

  const upd = (fields, logText) => op({ op: 'updatePatient', id: p.id, fields, logText });
  const deb = (el, fn) => { if (!el) return; let t; el.oninput = () => { clearTimeout(t); t = setTimeout(fn, 400); }; };
  const bind = (id, key) => { const el = $(id); if (!el) return; if (el.tagName === 'SELECT') el.onchange = () => upd({ [key]: el.value }); else deb(el, () => upd({ [key]: el.value })); };
  [['fComp', 'complaint'], ['fNotes', 'notes'], ['fDx', 'diagnosis'], ['fPlan', 'plan'], ['fHist', 'history'], ['fMeds', 'meds'], ['fAll', 'allergies'], ['fBlood', 'blood'], ['fBed', 'bed'], ['fWt', 'weight'], ['fAtt', 'attending'], ['fExam', 'exam']].forEach(([i, k]) => bind(i, k));
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
  $('pStatus').onchange = e => upd({ status: e.target.value });
  if ($('fCase')) $('fCase').onchange = e => upd({ scenario: e.target.value });
  $('pDel').onclick = () => { if (confirm(`Delete ${p.name} and all their records?`)) { op({ op: 'deletePatient', id: p.id }); sel = null; } };
  if ($('vSave')) $('vSave').onclick = () => {
    const r = { at: Date.now() }; let any = false;
    document.querySelectorAll('[data-vin]').forEach(i => { if (i.value.trim() !== '') { r[i.dataset.vin] = +i.value || i.value; any = true; } });
    if (!any) return toast('Enter at least one value');
    const n = news(r); upd({ vitalsLog: [...(p.vitalsLog || []), r] }, `Observations recorded${n != null ? ` (NEWS2 ${n})` : ''}`);
    toast(n >= 5 ? `NEWS2 ${n} — urgent clinical review!` : 'Observations saved'); if (n >= 5) beep(660, 0.3);
  };
  if ($('nSign')) $('nSign').onclick = () => {
    const n = { at: Date.now(), type: $('nType').value, by: p.attending || 'Doctor' }; let any = false;
    document.querySelectorAll('[data-soap]').forEach(t => { if (t.value.trim()) { n[t.dataset.soap] = t.value.trim(); any = true; } });
    if (!any) return toast('The note is empty');
    upd({ soap: [...(p.soap || []), n] }, `${n.type} signed`); toast('Note signed');
  };
  const pri = () => ($('oPri') ? $('oPri').value : 'Routine'), ind = () => ($('oInd') ? $('oInd').value.trim() : '');
  const order = (o, status, msg) => { op({ op: 'order', pid: p.id, priority: pri(), indication: ind(), ...o }); if (status) upd({ status }); toast(msg); };
  document.querySelectorAll('[data-ox]').forEach(b => b.onclick = () => order({ type: 'xray', part: b.dataset.ox, label: XRAY_PARTS[b.dataset.ox].label }, 'in exam', 'X-ray ordered — the tablet X-ray machine has it'));
  document.querySelectorAll('[data-ob]').forEach(b => b.onclick = () => order({ type: 'blood', part: b.dataset.ob, label: b.dataset.ob === 'cbc' ? 'Blood count (CBC)' : 'Blood test: full panel' }, '', 'Blood test ordered — draw it with the tablet'));
  document.querySelectorAll('[data-ou]').forEach(b => b.onclick = () => order({ type: 'us', part: b.dataset.ou, label: US_PARTS[b.dataset.ou].label }, 'in exam', 'Ultrasound ordered — open the tablet ultrasound'));
  document.querySelectorAll('[data-oc]').forEach(b => b.onclick = () => order({ type: 'ct', part: b.dataset.oc, label: CT_PARTS[b.dataset.oc].label }, 'in exam', 'CT ordered — open the tablet CT scanner'));
  document.querySelectorAll('[data-od]').forEach(b => b.onclick = () => order({ type: 'dev', part: b.dataset.od, label: DEVICES[b.dataset.od].label }, 'in exam', `${DEVICES[b.dataset.od].label} ordered — open it on the exam device`));
  document.querySelectorAll('[data-oi]').forEach(b => b.onclick = () => order({ type: 'dev', part: 'pump', drug: b.dataset.oi, label: 'IV: ' + INFUSIONS[b.dataset.oi].label }, '', 'Infusion ordered — run it on the pump'));
  document.querySelectorAll('[data-os]').forEach(b => b.onclick = () => order({ type: 'surgery', part: b.dataset.os, label: SURGERIES[b.dataset.os] }, 'waiting surgery', 'Surgery booked — it shows on the surgeon console'));
  document.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => op({ op: 'status', oid: b.dataset.cancel, status: 'cancelled' }));
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => view(p, p.orders.find(o => o.id === b.dataset.view)));
}

// ---------- result viewer ----------
function view(p, o) {
  o.seen = true;
  $('vTitle').textContent = `${o.label} — ${p.name}`;
  const r = o.result || {};
  let body = '';
  if (o.type === 'xray') {
    body = `<div class="xv"><div class="ximg" id="xbox"><img id="ximg" src="${r.img}" draggable="false"></div>
      <div class="xside">
        <label>Brightness<input type="range" id="xb" min="50" max="200" value="100"></label>
        <label>Contrast<input type="range" id="xc" min="50" max="250" value="100"></label>
        <label class="chk"><input type="checkbox" id="xi"> Invert</label>
        <p class="muted">Scroll to zoom, drag to pan.</p>
        <div class="tech">${esc(r.tech || '')}</div>
        <h3>Radiology report</h3><textarea id="xr" rows="8" placeholder="Findings… Impression…">${esc(o.report || '')}</textarea>
        <button class="primary" id="xsave">Save report</button>
      </div></div>`;
  } else if (o.type === 'us') {
    body = `<div class="xv"><div class="ximg" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;align-content:start;overflow:auto">${(r.imgs || []).map(u => `<img src="${u}" style="width:100%;border-radius:6px">`).join('')}</div>
      <div class="xside"><div class="tech">${esc(r.tech || '')}</div>
        <h3>Ultrasound report</h3><textarea id="xr" rows="8" placeholder="Findings… Impression…">${esc(o.report || '')}</textarea>
        <button class="primary" id="xsave">Save report</button></div></div>`;
  } else if (o.type === 'ct') {
    const c = r.ct || {};
    body = `<div class="xv"><div class="ximg" id="ctbox" style="display:grid;place-items:center;background:#000"><canvas id="ctc" style="height:100%;max-width:100%;aspect-ratio:1;filter:${c.blur > 0.3 ? `blur(${(c.blur * 2.5).toFixed(1)}px)` : 'none'}"></canvas></div>
      <div class="xside"><div class="tech">${esc(r.tech || '')}</div>
        <label>Slice <b id="ctn"></b><input type="range" id="cts" min="0" max="${(c.n || 30) - 1}" value="${Math.floor((c.n || 30) / 2)}"></label>
        <div class="obtns" id="ctw">${Object.entries(CT_WINDOWS).map(([k, w]) => `<button data-w="${k}">${w.label}</button>`).join('')}</div>
        <p class="muted">Scroll over the picture to move through the slices.</p>
        <h3>CT report</h3><textarea id="xr" rows="7" placeholder="Findings… Impression…">${esc(o.report || '')}</textarea>
        <button class="primary" id="xsave">Save report</button></div></div>`;
  } else if (o.type === 'blood') {
    body = `<div class="tech">${esc(r.tech || '')}</div><table class="labs"><tr><th>Test</th><th>Result</th><th></th><th>Reference</th></tr>
      ${LAB_TESTS.filter(t => r.labs && t.k in r.labs).map(t => { const v = r.labs[t.k], f = flag(t, v); return `<tr class="${f ? 'ab' : ''}"><td>${t.name}</td><td><b>${v}</b> ${t.unit}</td><td>${f ? `<span class="fl fl-${f}">${f}</span>` : ''}</td><td class="muted">${t.lo} – ${t.hi}</td></tr>`; }).join('')}</table>
      <h3>Comment</h3><textarea id="xr" rows="3">${esc(o.report || '')}</textarea><button class="primary" id="xsave">Save</button>`;
  } else if (o.type === 'dev') {
    const imgs = r.img ? [r.img] : r.imgs || [];
    body = `<div class="xv"><div class="ximg" style="display:grid;grid-template-columns:${r.img ? '1fr' : 'repeat(auto-fill,minmax(220px,1fr))'};gap:6px;align-content:start;overflow:auto;background:${r.img ? '#fff' : '#000'}">${imgs.map(u => `<img src="${u}" style="width:100%;border-radius:4px">`).join('') || `<div class="muted" style="padding:20px">No images.</div>`}</div>
      <div class="xside"><div class="tech">${esc(r.tech || '')}</div>
        ${r.labs ? `<table class="labs">${LAB_TESTS.filter(t => t.k in r.labs).map(t => { const v = r.labs[t.k], f = flag(t, v); return `<tr class="${f ? 'ab' : ''}"><td>${t.name}</td><td><b>${v}</b> ${t.unit}</td><td>${f ? `<span class="fl fl-${f}">${f}</span>` : ''}</td><td class="muted">${t.lo}–${t.hi}</td></tr>`; }).join('')}</table>` : ''}
        ${r.kv ? `<table class="labs">${r.kv.map(([k, v]) => `<tr><td>${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table>` : ''}
        ${r.steth ? `<table class="labs"><tr><th>Site</th><th>Heard</th></tr>${r.steth.map(([k, v]) => `<tr><td>${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join('')}</table>` : ''}
        ${r.log ? `<h3>Event log</h3><div class="opnote" style="font:12px var(--mono,monospace)">${r.log.map(esc).join('<br>')}</div>` : ''}
        <h3>Report / interpretation</h3><textarea id="xr" rows="6" placeholder="Findings… Impression…">${esc(o.report || '')}</textarea>
        <button class="primary" id="xsave">Save report</button></div></div>`;
  } else {
    body = `<div class="opnote">${esc(r.note || 'No operative note.').replace(/\n/g, '<br>')}</div>`;
  }
  $('vBody').innerHTML = body;
  $('mView').classList.add('show');
  if ($('xsave')) $('xsave').onclick = () => { op({ op: 'report', oid: o.id, text: $('xr').value }); toast('Saved'); };
  if (o.type === 'ct') {
    const c = r.ct || {}, vol = new CTVolume(c.part, c.finding, c.seed), n = c.n || 30;
    let win = CT_WINDOWS[c.part === 'head' ? 'brain' : c.part === 'chest' ? 'lung' : 'soft'];
    const draw = () => { const i = +$('cts').value; $('ctn').textContent = `${i + 1}/${n}`; vol.render($('ctc'), (i + 0.5) / n, win); };
    $('cts').oninput = draw;
    $('ctbox').onwheel = e => { e.preventDefault(); $('cts').value = Math.max(0, Math.min(n - 1, +$('cts').value + Math.sign(e.deltaY))); draw(); };
    document.querySelectorAll('#ctw [data-w]').forEach(b => b.onclick = () => { win = CT_WINDOWS[b.dataset.w]; draw(); });
    draw();
  }
  if (o.type === 'xray') {
    let z = 1, px = 0, py = 0, drag = null;
    const apply = () => {
      $('ximg').style.filter = `brightness(${$('xb').value}%) contrast(${$('xc').value}%) ${$('xi').checked ? 'invert(1)' : ''}`;
      $('ximg').style.transform = `translate(${px}px,${py}px) scale(${z})`;
    };
    ['xb', 'xc', 'xi'].forEach(id => $(id).oninput = apply);
    $('xbox').onwheel = e => { e.preventDefault(); z = Math.max(1, Math.min(6, z * (e.deltaY < 0 ? 1.12 : 0.89))); apply(); };
    $('xbox').onpointerdown = e => { drag = [e.clientX - px, e.clientY - py]; $('xbox').setPointerCapture(e.pointerId); };
    $('xbox').onpointermove = e => { if (drag) { px = e.clientX - drag[0]; py = e.clientY - drag[1]; apply(); } };
    $('xbox').onpointerup = () => (drag = null);
  }
}

// ---------- new patient ----------
$('nCase').innerHTML = `<option value="random">Random (secret)</option>` + Object.entries(CASES).map(([k, c]) => `<option value="${k}">${c.label}</option>`).join('');
$('newP').onclick = () => { ['nName', 'nAge', 'nComp'].forEach(i => $(i).value = ''); $('mNew').classList.add('show'); $('nName').focus(); };
$('nSave').onclick = () => {
  const scenario = $('nCase').value === 'random' ? randomCase() : $('nCase').value;
  const name = $('nName').value.trim() || 'Patient';
  op({ op: 'addPatient', p: { name, age: $('nAge').value, sex: $('nSex').value, scenario, complaint: $('nComp').value.trim() || CASES[scenario].complaint || '' } });
  $('mNew').classList.remove('show');
  setTimeout(() => { const p = H.patients.find(x => x.name === name); if (p) { sel = p.id; render(); } }, 400);
};
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('.overlay').classList.remove('show'));
addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.overlay.show').forEach(o => o.classList.remove('show')); });

function toast(t) {
  const d = document.createElement('div'); d.className = 'htoast'; d.textContent = t; document.body.appendChild(d);
  setTimeout(() => d.classList.add('fade'), 2500); setTimeout(() => d.remove(), 3200);
}
render();
