// Tablet exam devices: X-ray machine and blood draw.
import { XRAY_PARTS, US_PARTS, CT_PARTS, CASES, DEVICES, INFUSIONS, makeLabs, randomCase, connectHosp, esc } from './hosp.js';
import { runDevice } from './devices2.js';
import { runVenipuncture } from './venipuncture3d.js';
import { icon } from './icons.js';
import { Ultrasound, CTVolume, CT_WINDOWS } from './imaging.js';
import { XRay } from './xray.js';
import { goFullscreen, isFullscreen, isStandalone, onFullscreenChange, lockGestures, beep } from './common.js';

const $ = id => document.getElementById(id);
lockGestures();
let H = { patients: [] }, mode = null, job = null;
const net = connectHosp('device', h => { H = h; if (!job) renderWorklist(); }, null, ok => ($('netV').className = 'netdot ' + (ok ? 'on' : '')));
const op = o => net.send({ t: 'hosp', ...o });

// fullscreen guard
let wantFs = false;
const DESKTOP = !!window.pywebview || /Macintosh|Windows|Linux/.test(navigator.userAgent) && !('ontouchend' in document);
if (!DESKTOP) document.addEventListener('pointerdown', () => { if (!isStandalone() && !wantFs) { wantFs = true; goFullscreen(); } }, { once: true });
$('fsBack').onclick = () => { goFullscreen(); $('fsReturn').classList.remove('show'); };
onFullscreenChange(() => { if (wantFs && !isFullscreen()) $('fsReturn').classList.add('show'); });

const params = new URLSearchParams(location.search);
$('back').onclick = () => {
  if (job) { if (job.o.status === 'in progress') op({ op: 'status', oid: job.o.id, status: 'ordered' }); job = null; renderWorklist(); }
  else if (mode && !params.get('mode')) { mode = null; renderModes(); }
  else location.href = '/';
};

const DEV_BLURB = {
  ecg: 'Stick the 10 electrodes in the right places and record a 12-lead tracing.',
  mon: 'Live monitor with pads, charge and shock, CPR rate and drugs for a resuscitation.',
  steth: 'Hold the device on the chest and listen to the heart and lungs (headphones).',
  gluc: 'Strip in, prick the finger, squeeze a drop, read the sugar.',
  vent: 'Set volume, rate, PEEP, oxygen and anesthetic gas; watch pressures and alarms.',
  pump: 'Scan, prime, program the rate from the order and run the drip.',
  egd: 'Steer a camera down the throat into the stomach and duodenum.',
  colon: 'Steer a camera around the large bowel to the caecum.',
  eye: 'Look at the back of the eye and the optic disc.',
  ear: 'Look down the ear canal at the ear drum.',
  mri_head: 'T1, T2 and FLAIR scans. Metal check first, and the patient must keep still.',
};
const isDev = m => m in DEVICES || m === 'mri';
const MODE_INFO = {
  xray: ['xray', 'X-ray machine', 'Lay the tablet over the body part and take the picture.'],
  us: ['us', 'Ultrasound', 'Gel on, slide the probe, freeze and save the pictures.'],
  ct: ['ct', 'CT scanner', 'The patient lies still while the scanner takes slices.'],
  mri: ['mri', 'MRI scanner', DEV_BLURB.mri_head],
  blood: ['blood', 'Blood draw', 'Tourniquet, find the vein, fill the tubes.'],
};
const DEPTS = [['Imaging', ['xray', 'us', 'ct', 'mri']], ['Heart', ['ecg', 'mon', 'steth']], ['On the ward', ['blood', 'gluc', 'pump', 'eye', 'ear']], ['Theatre and intensive care', ['vent']], ['Endoscopy', ['egd', 'colon']]];
function waitingFor(m) { const keep = mode; mode = m; const n = pending().length; mode = keep; return n; }
function renderModes() {
  $('title').textContent = 'Exam devices'; $('sub').textContent = '';
  const row = m => {
    const [ic, name, blurb] = MODE_INFO[m] || [DEVICES[m].icon, DEVICES[m].label, DEV_BLURB[m] || ''];
    const n = waitingFor(m);
    return `<button class="eq" data-m="${m}"><span class="eq-ic">${icon(ic, 26)}</span><span class="eq-t"><b>${name}</b><small>${blurb}</small></span>${n ? `<span class="eq-n">${n} waiting</span>` : ''}</button>`;
  };
  $('main').innerHTML = `<div class="room allow-scroll">${DEPTS.map(([d, ms]) => `<section class="dept"><h2>${d}</h2><div class="eqs">${ms.map(row).join('')}</div></section>`).join('')}</div>`;
  $('main').querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; renderWorklist(); });
}
function pending() {
  const out = [];
  for (const p of H.patients) for (const o of p.orders) if ((o.type === mode || o.type === 'dev' && (o.part === mode || mode === 'mri' && o.part.startsWith('mri_'))) && (o.status === 'ordered' || o.status === 'in progress')) out.push({ p, o });
  return out;
}
const QPARTS = { xray: XRAY_PARTS, us: US_PARTS, ct: CT_PARTS, mri: { mri_head: DEVICES.mri_head, mri_abdomen: DEVICES.mri_abdomen }, pump: INFUSIONS, blood: { full: { label: 'Full panel' }, cbc: { label: 'Blood count (CBC)' } } };
function renderWorklist() {
  if (!mode) return renderModes();
  const MN = { xray: ['X-ray', 'X-ray'], blood: ['PHLEBOTOMY', 'blood test'], us: ['Ultrasound', 'ultrasound'], ct: ['CT', 'CT'], mri: ['MRI', 'MRI'] }[mode] || [DEVICES[mode].label.toUpperCase(), DEVICES[mode].label];
  $('title').textContent = MN[0]; $('sub').textContent = 'Waiting list';
  const L = pending();
  $('main').innerHTML = `<div class="wl allow-scroll">${L.map(({ p, o }) => `<button class="wli" data-o="${o.id}">
      <div class="big">${icon(o.type === 'dev' ? (DEVICES[o.part] || {}).icon || 'dot' : mode === 'xray' ? (XRAY_PARTS[o.part] || {}).icon || 'xray' : mode === 'us' ? 'us' : mode === 'ct' ? 'ct' : 'blood', 30)}</div><h3>${esc(o.label)}</h3>
      <div>${esc(p.name)} <small>· ${esc(p.age)}${esc(p.sex)} · ${p.id}</small></div><small>${o.status}</small></button>`).join('')
    || `<div class="dvempty">No ${MN[1]} orders.<br><small>The doctor orders them from the workstation; they show up here automatically.</small></div>`}
    <div class="quick"><h3>Start now, no doctor needed</h3>
      <label>Patient case<select id="qCase"><option value="random">Random (secret)</option>${Object.entries(CASES).map(([k, c]) => `<option value="${k}">${esc(c.label)}</option>`).join('')}</select></label>
      ${QPARTS[mode] ? `<label>Exam<select id="qPart">${Object.entries(QPARTS[mode]).map(([k, x]) => `<option value="${k}">${esc(x.label)}</option>`).join('')}</select></label>` : ''}
      <button class="ok" id="qGo">Start</button></div></div>`;
  $('qGo').onclick = () => {
    const scenario = $('qCase').value === 'random' ? randomCase() : $('qCase').value;
    const part = $('qPart') ? $('qPart').value : mode;
    const p = { id: 'PRACTICE', name: 'Practice patient', age: 30, sex: '', scenario, orders: [] };
    const o = { id: null, type: ['xray', 'us', 'ct', 'blood'].includes(mode) ? mode : 'dev', part, drug: mode === 'pump' ? part : undefined, label: (QPARTS[mode] && QPARTS[mode][part] || DEVICES[part] || {}).label || MN[1], status: 'in progress', practice: true };
    if (o.type === 'dev' && mode === 'pump') o.part = 'pump';
    const it = { p, o }; job = it;
    if (o.type === 'dev') return startDev(it);
    ({ xray: runXray, blood: runBlood, us: runUS, ct: runCT })[mode](it);
  };
  $('main').querySelectorAll('[data-o]').forEach(b => b.onclick = () => {
    const it = L.find(x => x.o.id === b.dataset.o);
    job = it; op({ op: 'status', oid: it.o.id, status: 'in progress' });
    if (it.o.type === 'dev') return startDev(it);
    ({ xray: runXray, blood: runBlood, us: runUS, ct: runCT })[mode](it);
  });
}

// ======================= BEDSIDE DEVICES =======================
function startDev(it) {
  const cleans = [];
  const exit = () => { cleans.splice(0).forEach(f => { try { f(); } catch (e) {} }); };
  const env = {
    main: $('main'),
    head: (t, s) => { $('title').textContent = t; $('sub').textContent = s || ''; },
    toast, cleanup: f => cleans.push(f),
    done: result => {
      exit(); op({ op: 'result', oid: it.o.id, result });
      beep(1200, 0.08); job = null; toast(it.o.practice ? 'Practice finished' : 'Sent to the doctor workstation'); $('back').onclick = back0; renderWorklist();
    },
  };
  const back0 = $('back').onclick;
  $('back').onclick = () => { exit(); $('back').onclick = back0; back0(); };
  runDevice(it.o.part, it, env);
}

// ======================= X-RAY =======================
const MAS = [0.5, 1, 1.6, 2, 2.5, 3, 4, 5, 6.3, 8, 10, 12.5, 16, 20, 25, 32, 40, 50];
let xr = null;
function runXray({ p, o }) {
  xr = xr || new XRay();
  const P = XRAY_PARTS[o.part] || XRAY_PARTS.chest;
  const finding = (CASES[p.scenario] || CASES.healthy).xray[o.part] || '';
  xr.setPart(o.part, finding);
  let kv = 70, mi = 6, state = 'pos', shot = null, motion = 0;
  $('title').textContent = 'X-ray'; $('sub').textContent = `${p.name} · ${P.label}`;
  $('main').innerHTML = `<div class="xr"><div class="xrview" id="xv"><canvas id="xc"></canvas><div class="lf" id="lf"></div><div class="xraybeam" id="beam"></div>
      <div class="xrhud" id="xh"></div></div>
    <div class="xrpanel">
      <div class="knob"><div class="kv"><span id="kvv"></span><small>kV (penetration)</small></div><div class="kb"><button id="kvm">−</button><button id="kvp">+</button></div></div>
      <div class="knob"><div class="kv"><span id="masv"></span><small>mAs (dose)</small></div><div class="kb"><button id="mam">−</button><button id="map">+</button></div></div>
      <button class="ghost" id="apr" style="background:#16242d;border:1px solid #2b4656;color:#fff;border-radius:10px;padding:10px">Use protocol for ${P.label.split(' (')[0]}</button>
      <div class="warnx">Everyone except the patient step back. Patient: hold still and hold your breath.</div>
      <button class="expose" id="exp"><div class="fill"></div><span>HOLD TO EXPOSE</span></button>
      <div class="xact" id="xact" style="display:none"><button class="no" id="retake">Retake</button><button class="ok" id="send">Send to doctor</button></div>
      <div class="tech" id="xq" style="display:none"></div>
    </div></div>`;
  const upd = () => {
    $('kvv').textContent = kv; $('masv').textContent = MAS[mi];
    $('xh').innerHTML = state === 'pos' ? `POSITIONING · ${P.label}<br>Lay the tablet over the ${o.part === 'chest' ? 'chest' : o.part === 'abdomen' ? 'belly' : o.part}. Centre the cross.` : `IMAGE · ${shot.quality.toUpperCase()}`;
  };
  const drawPrev = () => { if (state === 'pos') xr.preview($('xc')); };
  const show = () => {
    const c = $('xc'), W = c.clientWidth, Hh = c.clientHeight; c.width = W; c.height = Hh;
    const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, Hh);
    const s = Math.min(W / shot.canvas.width, Hh / shot.canvas.height);
    g.drawImage(shot.canvas, (W - shot.canvas.width * s) / 2, (Hh - shot.canvas.height * s) / 2, shot.canvas.width * s, shot.canvas.height * s);
  };
  setTimeout(drawPrev, 30); addEventListener('resize', () => (state === 'pos' ? drawPrev() : show()));
  $('kvm').onclick = () => { kv = Math.max(40, kv - 5); upd(); beep(500, 0.03); };
  $('kvp').onclick = () => { kv = Math.min(140, kv + 5); upd(); beep(600, 0.03); };
  $('mam').onclick = () => { mi = Math.max(0, mi - 1); upd(); beep(500, 0.03); };
  $('map').onclick = () => { mi = Math.min(MAS.length - 1, mi + 1); upd(); beep(600, 0.03); };
  $('apr').onclick = () => { kv = P.kv; mi = MAS.reduce((b, v, i) => Math.abs(v - P.mas) < Math.abs(MAS[b] - P.mas) ? i : b, 0); upd(); beep(900, 0.05); };
  // motion sensor (works when the browser allows it)
  const onMotion = e => { const a = e.acceleration || {}; motion = Math.max(motion, Math.hypot(a.x || 0, a.y || 0, a.z || 0) / 6); };
  let t0 = 0, raf = 0, phase = 0;
  const btn = $('exp');
  const stop = () => { cancelAnimationFrame(raf); removeEventListener('devicemotion', onMotion); btn.className = 'expose'; btn.querySelector('.fill').style.width = 0; if (state === 'pos') btn.querySelector('span').textContent = 'HOLD TO EXPOSE'; };
  btn.onpointerdown = e => {
    if (state !== 'pos') return;
    e.preventDefault(); btn.setPointerCapture(e.pointerId);
    motion = 0; t0 = performance.now(); phase = 0; addEventListener('devicemotion', onMotion);
    if (window.DeviceMotionEvent && DeviceMotionEvent.requestPermission) DeviceMotionEvent.requestPermission().catch(() => {});
    const tick = () => {
      const t = (performance.now() - t0) / 1000;
      if (t < 1.2) { btn.className = 'expose prep'; btn.querySelector('span').textContent = 'PREP — rotor spinning…'; btn.querySelector('.fill').style.width = (t / 1.2 * 100) + '%'; if (phase === 0) { phase = 1; beep(180, 1.2, 0.05, 'sawtooth'); } }
      else {
        btn.className = 'expose go'; btn.querySelector('span').textContent = 'X-RAY ON';
        beep(1760, 0.35, 0.09, 'square'); $('beam').classList.remove('on'); void $('beam').offsetWidth; $('beam').classList.add('on');
        removeEventListener('devicemotion', onMotion);
        shot = xr.expose({ kv, mas: MAS[mi], kv0: P.kv, mas0: P.mas, motion: Math.min(1, motion), labels: { name: p.name, id: p.id } });
        state = 'img'; stop(); show(); upd();
        $('lf').style.display = 'none'; $('exp').style.display = 'none'; $('xact').style.display = 'grid';
        $('xq').style.display = 'block'; $('xq').textContent = `Exposure: ${kv} kV, ${MAS[mi]} mAs\nImage quality: ${shot.quality}${shot.quality === 'good' ? ' ✓' : ' — consider a retake'}`;
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
  };
  btn.onpointerup = btn.onpointercancel = () => { if (state === 'pos') { stop(); } };
  $('retake').onclick = () => { state = 'pos'; $('lf').style.display = ''; $('exp').style.display = ''; $('xact').style.display = 'none'; $('xq').style.display = 'none'; drawPrev(); upd(); };
  $('send').onclick = () => {
    const img = shot.canvas.toDataURL('image/jpeg', 0.85);
    op({ op: 'result', oid: o.id, result: { img, tech: `${kv} kV · ${MAS[mi]} mAs · quality: ${shot.quality}` } });
    beep(1200, 0.08); job = null; toast('Image sent to the doctor workstation'); renderWorklist();
  };
  upd();
}

// ======================= ULTRASOUND =======================
function runUS({ p, o }) {
  const P = US_PARTS[o.part] || US_PARTS.ruq, finding = ((CASES[p.scenario] || CASES.healthy).us || {})[o.part] || '';
  $('title').textContent = 'Ultrasound'; $('sub').textContent = `${p.name} · ${P.label}`;
  $('main').innerHTML = `<div class="xr"><div class="xrview" id="uv" style="touch-action:none"><canvas id="uc"></canvas><div class="xrhud" id="uh"></div></div>
    <div class="xrpanel">
      <div class="tech" id="ustep"></div>
      <div class="knob"><div class="kv"><span id="dv"></span><small>Depth (cm)</small></div><div class="kb"><button id="dm">−</button><button id="dp">+</button></div></div>
      <div class="knob"><div class="kv"><span id="gv"></span><small>Gain (brightness)</small></div><div class="kb"><button id="gm">−</button><button id="gp">+</button></div></div>
      <button class="expose" id="frz"><span>FREEZE</span></button>
      <button class="ghost" id="usave" style="background:#16242d;border:1px solid #2b4656;color:#fff;border-radius:10px;padding:10px" disabled>Save picture (0/4)</button>
      <div class="thumbs" id="uth" style="display:grid;grid-template-columns:repeat(4,1fr);gap:4px"></div>
      <div class="xact"><button class="ok" id="usend" disabled>Send to doctor</button></div>
    </div></div>`;
  const us = new Ultrasound($('uc')); us.set(o.part, finding); us.label = `${p.name} · ${P.label.replace('Ultrasound: ', '')}`;
  let frozen = false, saved = [], raf = 0, last = performance.now(), lastP = null, found = false;
  const fit = () => { const c = $('uc'); c.width = c.clientWidth * devicePixelRatio; c.height = c.clientHeight * devicePixelRatio; };
  fit(); addEventListener('resize', fit);
  const upd = () => {
    $('dv').textContent = Math.round(us.depth / 10); $('gv').textContent = Math.round(us.gain * 100) + '%';
    $('ustep').textContent = us.gel < 1 ? `1. Put gel on: rub your finger on the picture (${Math.round(us.gel * 100)}%)` : frozen ? '3. Frozen. Save the picture, or tap FREEZE again to keep scanning.' : `2. Lay the tablet on the ${P.where}. Drag left/right to slide the probe and find the organ. Press down (hold) to compress.`;
    $('uh').innerHTML = us.gel >= 1 && !frozen && us.onTarget() ? '● ON TARGET' : '';
    $('frz').querySelector('span').textContent = frozen ? 'UNFREEZE' : 'FREEZE';
    $('usave').disabled = !frozen || saved.length >= 4; $('usave').textContent = `Save picture (${saved.length}/4)`;
    $('usend').disabled = !saved.length;
  };
  const loop = now => { const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!frozen) { us.frame(dt); if (us.onTarget() && !found) { found = true; beep(1200, 0.05); } } upd(); raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
  const v = $('uv');
  v.onpointerdown = e => { lastP = [e.clientX, e.clientY]; v.setPointerCapture(e.pointerId); us.press = 1; };
  v.onpointermove = e => {
    if (!lastP || frozen) return;
    const dx = e.clientX - lastP[0], dy = e.clientY - lastP[1]; lastP = [e.clientX, e.clientY];
    if (us.gel < 1) { us.gel = Math.min(1, us.gel + Math.hypot(dx, dy) / 1500); return; }
    us.probe -= dx * 0.12;
  };
  v.onpointerup = v.onpointercancel = () => { lastP = null; us.press = 0; };
  $('dm').onclick = () => { us.depth = Math.max(60, us.depth - 10); beep(500, 0.03); };
  $('dp').onclick = () => { us.depth = Math.min(180, us.depth + 10); beep(600, 0.03); };
  $('gm').onclick = () => { us.gain = Math.max(0, us.gain - 0.1); beep(500, 0.03); };
  $('gp').onclick = () => { us.gain = Math.min(1, us.gain + 0.1); beep(600, 0.03); };
  $('frz').onclick = () => { if (us.gel < 1) return; frozen = !frozen; beep(frozen ? 900 : 600, 0.05); };
  $('usave').onclick = () => {
    const c = $('uc'), t = document.createElement('canvas'), k = Math.min(1, 900 / c.width); t.width = c.width * k; t.height = c.height * k;
    t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
    saved.push({ url: t.toDataURL('image/jpeg', 0.8), on: us.onTarget() }); beep(1300, 0.05);
    $('uth').innerHTML = saved.map(s => `<img src="${s.url}" style="width:100%;border-radius:4px;border:2px solid ${s.on ? '#4ee39a' : '#444'}">`).join('');
  };
  $('usend').onclick = () => {
    cancelAnimationFrame(raf);
    const hit = saved.some(s => s.on);
    op({ op: 'result', oid: o.id, result: { imgs: saved.map(s => s.url), tech: `${saved.length} image(s) · depth ${Math.round(us.depth / 10)} cm · ${hit ? 'target organ imaged' : 'target organ NOT found — consider a repeat'}` } });
    beep(1200, 0.08); job = null; toast('Ultrasound sent to the doctor workstation'); renderWorklist();
  };
  const back = $('back').onclick; $('back').onclick = () => { cancelAnimationFrame(raf); $('back').onclick = back; back(); };
}

// ======================= CT =======================
function runCT({ p, o }) {
  const P = CT_PARTS[o.part] || CT_PARTS.abdomen, finding = ((CASES[p.scenario] || CASES.healthy).ct || {})[o.part] || '';
  const seed = Math.floor(Math.random() * 1e6), vol = new CTVolume(o.part, finding, seed);
  $('title').textContent = 'CT scanner'; $('sub').textContent = `${p.name} · ${P.label}`;
  $('main').innerHTML = `<div class="xr"><div class="xrview" id="cv" style="display:grid;place-items:center">
      <div id="gantry" style="position:relative;width:min(70vw,60vh);aspect-ratio:1;border-radius:50%;border:28px solid #dfe5ea;box-shadow:0 0 0 6px #9aa6b0 inset,0 10px 40px #0008;display:grid;place-items:center;background:#05080a">
        <canvas id="cc" style="width:78%;aspect-ratio:1;image-rendering:auto;border-radius:6px"></canvas>
        <div id="laser" style="position:absolute;left:0;right:0;top:50%;height:2px;background:#f33;box-shadow:0 0 8px #f33"></div></div>
      <div class="xrhud" id="ch"></div></div>
    <div class="xrpanel">
      <div class="tech" id="cstep">1. Patient lies flat, arms up, tablet on the ${o.part === 'head' ? 'head' : o.part === 'chest' ? 'chest' : 'belly'}. Line up the red laser with the middle of the tablet.</div>
      <label style="display:flex;gap:8px;align-items:center;color:#cfe"><input type="checkbox" id="contrast" ${o.part === 'head' ? '' : 'checked'}> With contrast (IV dye)</label>
      <div class="warnx">Patient: hold your breath and keep very still during the scan.</div>
      <button class="expose" id="cgo"><div class="fill"></div><span>HOLD TO START SCAN</span></button>
      <div class="xact" id="cact" style="display:none"><button class="no" id="cre">Rescan</button><button class="ok" id="csend">Send to doctor</button></div>
    </div></div>`;
  const win = o.part === 'head' ? CT_WINDOWS.brain : o.part === 'chest' ? CT_WINDOWS.lung : CT_WINDOWS.soft;
  let raf = 0, motion = 0, held = 0;
  const onMotion = e => { const a = e.acceleration || {}; motion = Math.max(motion, Math.hypot(a.x || 0, a.y || 0, a.z || 0) / 6); };
  const btn = $('cgo');
  btn.onpointerdown = e => {
    e.preventDefault(); btn.setPointerCapture(e.pointerId); held = performance.now();
    const t = () => { if (!held) return; const k = (performance.now() - held) / 800; btn.querySelector('.fill').style.width = Math.min(100, k * 100) + '%'; if (k >= 1) { held = 0; scan(); } else raf = requestAnimationFrame(t); };
    t();
  };
  btn.onpointerup = btn.onpointercancel = () => { if (held) { held = 0; btn.querySelector('.fill').style.width = 0; } };
  function scan() {
    btn.style.display = 'none'; motion = 0; addEventListener('devicemotion', onMotion);
    beep(220, 2.5, 0.04, 'sawtooth');
    const t0 = performance.now(), dur = 6000;
    $('cstep').textContent = '2. Scanning… the table moves through the ring. Hold still!';
    const run = () => {
      const k = Math.min(1, (performance.now() - t0) / dur);
      vol.render($('cc'), k, win);
      $('laser').style.top = (10 + k * 80) + '%';
      $('gantry').style.borderColor = `hsl(200,10%,${84 + 6 * Math.sin(k * 60)}%)`;
      $('ch').innerHTML = `SCANNING · slice ${Math.round(k * P.n)}/${P.n}`;
      if (Math.random() < 0.15) beep(400 + Math.random() * 200, 0.03, 0.02);
      if (k < 1) { raf = requestAnimationFrame(run); return; }
      removeEventListener('devicemotion', onMotion);
      const blur = Math.min(1, motion);
      $('ch').innerHTML = 'SCAN COMPLETE'; $('cstep').textContent = `3. Done. ${blur > 0.3 ? 'Movement detected — images may be blurry.' : 'Images look sharp.'} Send them to the doctor.`;
      $('cact').style.display = 'grid'; beep(1318, 0.15);
    };
    run();
  }
  $('cre').onclick = () => { $('cact').style.display = 'none'; btn.style.display = ''; btn.querySelector('.fill').style.width = 0; };
  $('csend').onclick = () => {
    op({ op: 'result', oid: o.id, result: { ct: { part: o.part, finding, seed, n: P.n, blur: Math.min(1, motion), contrast: $('contrast').checked }, tech: `${P.n} axial slices · ${$('contrast').checked ? 'with' : 'without'} IV contrast`, readyAt: Date.now() + 8000 } });
    beep(1200, 0.08); job = null; toast('CT sent — the images reach the doctor after reconstruction (8 s)'); renderWorklist();
  };
  vol.render($('cc'), 0.5, { l: -2000, w: 10 });
}

// ======================= BLOOD DRAW =======================
function runBlood({ p, o }) {
  return runVenipuncture({ p, o }, {
    main: $('main'), head: (t, sub) => { $('title').textContent = t; $('sub').textContent = sub || ''; }, beep, makeLabs,
    alive: () => job && job.o.id === o.id,
    done: result => { op({ op: 'result', oid: o.id, result }); beep(1200, 0.08); toast(o.practice ? 'Practice finished' : 'Samples sent — results in about 20 seconds'); job = null; renderWorklist(); },
  });
}
function runBloodOld({ p, o }) {
  const full = o.part !== 'cbc';
  const tubes = full ? [['lavender', '#9b7bd6', 'CBC'], ['gold', '#e0b020', 'Chemistry'], ['blue', '#4aa3e8', 'Clotting']] : [['lavender', '#9b7bd6', 'CBC']];
  const STEPS = ['Confirm patient identity', 'Apply the tourniquet', 'Clean the site', 'Insert the needle into the vein', 'Fill the tubes', 'Release the tourniquet', 'Remove needle & press gauze', 'Label & send to lab'];
  let st = 0, clean = 0, attempts = 0, fill = tubes.map(() => 0), cur = 0, pressT = 0, needle = null, tq = false, holding = false;
  $('title').textContent = 'Blood draw'; $('sub').textContent = `${p.name} · ${o.label}`;
  $('main').innerHTML = `<div class="bd"><div class="bdview" id="bv"><canvas id="bc"></canvas></div>
    <div class="bdpanel"><div id="bsteps"></div><div class="bmsg" id="bmsg"></div>
    <div class="tubes" id="tubes">${tubes.map((t, i) => `<div class="tube" data-i="${i}"><div class="lvl"></div><div class="cap" style="background:${t[1]}"></div></div>`).join('')}</div>
    <button class="bbtn" id="bact"></button></div></div>`;
  const c = $('bc'), g = c.getContext('2d');
  let W = 0, Hh = 0;
  // vein path in normalized coordinates (arm runs left→right, elbow in the middle)
  const vein = t => [0.08 + t * 0.84, 0.52 + Math.sin(t * 3.2) * 0.04 - (t > 0.45 && t < 0.6 ? 0.03 : 0)];
  const veinPts = Array.from({ length: 60 }, (_, i) => vein(i / 59));
  const msg = (t, col = '#ffd38a') => { $('bmsg').textContent = t; $('bmsg').style.color = col; };
  function ui() {
    $('bsteps').innerHTML = STEPS.map((s, i) => `<div class="bstep ${i < st ? 'done' : i === st ? 'cur' : ''}">${s}</div>`).join('');
    const act = { 0: `Yes, this is ${p.name}`, 1: 'Apply tourniquet', 5: 'Release tourniquet', 7: 'Send to lab' }[st];
    $('bact').style.display = act ? '' : 'none'; $('bact').textContent = act || '';
    document.querySelectorAll('.tube').forEach((el, i) => { el.classList.toggle('act', st === 4 && i === cur); el.querySelector('.lvl').style.height = (fill[i] * 78) + '%'; });
    const hint = { 2: 'Rub the inside of the elbow with your finger (alcohol swab).', 3: 'Tap exactly on the vein at the inside of the elbow.', 4: 'Press and hold the needle to fill the highlighted tube.', 6: 'Press and hold on the puncture site with gauze.' }[st];
    if (hint) msg(hint, '#9fd8ff');
  }
  $('bact').onclick = () => {
    if (st === 0) { st = 1; beep(900, 0.05); }
    else if (st === 1) { tq = true; st = 2; beep(700, 0.08); msg('Tourniquet on — the vein is easier to see now.'); }
    else if (st === 5) { tq = false; st = 6; beep(700, 0.08); }
    else if (st === 7) {
      const labs = makeLabs(p.scenario, full ? undefined : ['WBC', 'NEUT', 'HB', 'PLT']);
      op({ op: 'result', oid: o.id, result: { labs, readyAt: Date.now() + 20000, tech: `${tubes.length} tube(s) · ${attempts} needle attempt(s)` } });
      beep(1200, 0.08); toast('Samples sent — results in about 20 seconds'); job = null; renderWorklist(); return;
    }
    ui();
  };
  const pt = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const distVein = q => Math.min(...veinPts.map(v => Math.hypot((v[0] - q[0]) * W, (v[1] - q[1]) * Hh)));
  let last = null;
  c.onpointerdown = e => {
    c.setPointerCapture(e.pointerId); const q = pt(e); last = q;
    if (st === 3) {
      const d = distVein(q), nearElbow = Math.abs(q[0] - 0.5) < 0.18;
      attempts++;
      if (d < 16 && nearElbow) { needle = q; st = 4; beep(1000, 0.06); msg('Flash of blood — you are in the vein!', '#4ee39a'); }
      else { beep(200, 0.25, 0.08, 'square'); msg(d < 16 ? 'Too far from the elbow — choose the vein at the inside of the elbow.' : `Missed the vein (attempt ${attempts}). "Ouch!" — try again.`, '#ff8a8a'); }
      ui();
    }
    if (st === 4 || st === 6) holding = true;
  };
  c.onpointermove = e => {
    const q = pt(e);
    if (st === 2 && last && Math.abs(q[0] - 0.5) < 0.2) { clean += Math.hypot((q[0] - last[0]) * W, (q[1] - last[1]) * Hh) / 1400; if (clean >= 1) { st = 3; beep(900, 0.06); ui(); } }
    last = q;
  };
  c.onpointerup = c.onpointercancel = () => { holding = false; last = null; };
  function draw(dt) {
    W = c.clientWidth; Hh = c.clientHeight;
    if (c.width !== W) { c.width = W; c.height = Hh; }
    g.fillStyle = '#2a1e1a'; g.fillRect(0, 0, W, Hh);
    // arm
    const top = Hh * 0.3, bot = Hh * 0.74;
    const grd = g.createLinearGradient(0, top, 0, bot); grd.addColorStop(0, '#c98d6e'); grd.addColorStop(0.5, '#e8b597'); grd.addColorStop(1, '#b87b5e');
    g.fillStyle = grd; g.beginPath(); g.roundRect(-20, top, W + 40, bot - top, 80); g.fill();
    g.strokeStyle = 'rgba(120,70,50,.35)'; g.lineWidth = 2; g.beginPath(); g.moveTo(W * 0.5, top + 10); g.quadraticCurveTo(W * 0.52, (top + bot) / 2, W * 0.5, bot - 10); g.stroke();
    // vein
    g.strokeStyle = `rgba(70,90,170,${tq ? 0.55 : 0.22})`; g.lineWidth = tq ? 14 : 9; g.lineCap = 'round';
    g.beginPath(); veinPts.forEach(([x, y], i) => (i ? g.lineTo(x * W, y * Hh) : g.moveTo(x * W, y * Hh))); g.stroke();
    // cleaned area
    if (clean > 0) { g.fillStyle = `rgba(255,255,255,${Math.min(0.22, clean * 0.22)})`; g.beginPath(); g.ellipse(W * 0.5, Hh * 0.52, W * 0.12, Hh * 0.13, 0, 0, 7); g.fill(); }
    // tourniquet
    if (tq) { g.fillStyle = '#2f80ed'; g.fillRect(W * 0.18, top - 8, 34, bot - top + 16); g.fillStyle = '#1b5fc0'; g.fillRect(W * 0.18 - 6, top - 22, 46, 22); }
    // needle
    if (needle && st >= 4 && st < 6.5) {
      const [nx, ny] = [needle[0] * W, needle[1] * Hh];
      g.strokeStyle = '#ccd'; g.lineWidth = 3; g.beginPath(); g.moveTo(nx, ny); g.lineTo(nx + 120, ny - 70); g.stroke();
      g.fillStyle = '#3a9a5a'; g.beginPath(); g.roundRect(nx + 110, ny - 92, 70, 30, 8); g.fill();
      g.strokeStyle = '#a00010'; g.lineWidth = 4; g.beginPath(); g.moveTo(nx + 180, ny - 78); g.quadraticCurveTo(nx + 260, ny - 140, nx + 330, ny - 80); g.stroke();
    }
    if (st === 6 || (st > 6 && needle)) { const [nx, ny] = [needle[0] * W, needle[1] * Hh]; g.fillStyle = '#fafafa'; g.fillRect(nx - 26, ny - 22, 52, 44); g.fillStyle = `rgba(170,0,20,${0.5 - pressT * 0.15})`; g.beginPath(); g.arc(nx, ny, 6, 0, 7); g.fill(); }
    // simulation
    if (st === 4 && holding) {
      fill[cur] = Math.min(1, fill[cur] + dt / 2.2);
      if (fill[cur] >= 1) { beep(1300, 0.05); cur++; if (cur >= tubes.length) { st = 5; msg('All tubes filled ✓', '#4ee39a'); holding = false; } }
      ui();
    }
    if (st === 6 && holding) { pressT += dt; if (pressT > 2) { st = 7; needle = needle; beep(900, 0.06); msg('Bleeding stopped. Plaster on ✓', '#4ee39a'); ui(); } }
  }
  let lt = performance.now();
  const loop = now => { if (job && job.o.id === o.id) { draw(Math.min(0.05, (now - lt) / 1000)); lt = now; requestAnimationFrame(loop); } };
  requestAnimationFrame(loop);
  ui();
}

function toast(t) {
  const d = document.createElement('div'); d.className = 'htoast'; d.textContent = t; document.body.appendChild(d);
  setTimeout(() => d.classList.add('fade'), 2500); setTimeout(() => d.remove(), 3200);
}
mode = params.get('mode');
mode ? renderWorklist() : renderModes();
