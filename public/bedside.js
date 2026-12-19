// Bedside nurse (tablet lying on the patient): overhead view of the patient + robot arms, nurse actions.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildWorld, INSTR, INSTR_KEYS, VA } from './scene.js';
import { PROC } from './procedures.js';
import { createCode } from './codeblue.js';
import { connect, goFullscreen, isFullscreen, isStandalone, onFullscreenChange, lockGestures, beep } from './common.js';

const $ = id => document.getElementById(id);
lockGestures();

const canvas = $('bc');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const LOW = matchMedia('(pointer: coarse)').matches;
renderer.setPixelRatio(LOW ? 1 : Math.min(devicePixelRatio, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a1418);
scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x1a1410, 0.18));
// two operating lights, angled from the head and from the side, with soft overlapping pools
const orLamp = (x, y, z, k) => { const l = new THREE.SpotLight(0xfff6ea, k, 140, 0.42, 0.75, 1.2); l.position.set(x, y, z); l.target.position.set(0, 9, 0);
  l.castShadow = true; l.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048); l.shadow.bias = -0.0004; l.shadow.radius = 6; l.shadow.camera.near = 20; l.shadow.camera.far = 120; scene.add(l, l.target); return l; };
const sun = orLamp(-22, 62, -26, 700); const fill = orLamp(30, 58, 18, 380); if (LOW) { fill.castShadow = false; }
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMappingExposure = 0.9;
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(42, 1, 0.5, 300);
const pip = new THREE.PerspectiveCamera(62, 4 / 3, 0.05, 200);
scene.add(pip);
const pipLight = new THREE.SpotLight(0xfff0e0, 60, 40, 0.95, 0.5, 1.3); pip.add(pipLight); pip.add(pipLight.target); pipLight.target.position.set(0, 0, -1);

let SM = null; let S = null, procId = null, world = null, def = null;
const skinTaps = {};
let selTool = null, scopeStage = 'in', rub = 0, started = false, wantFs = false;
const net = connect('bedside', onNet, ok => log(ok ? 'Connected to the console' : 'Disconnected — retrying…', ok ? 'good' : 'warn'));

function onNet(m) {
  if (m.t === 'state') {
    if (S && SM && m.proc === procId) { for (const id in m.arms) { if (SM.arms[id].type !== m.arms[id].type || !m.arms[id].present) SM.arms[id].tip = m.arms[id].tip.slice(); } }
    S = m; if (!SM || m.proc !== procId) SM = JSON.parse(JSON.stringify(m));
    if (m.proc !== procId) setProc(m.proc);
  }
  else if (m.t === 'request') { log(`Surgeon requests ${INSTR[m.type].short} on Arm ${m.arm}`, 'warn'); selTool = m.type; renderTray(); alarm(); }
  else if (m.t === 'code') {
    if (document.getElementById('codeBlue')) return;
    alarm(); log(`CODE BLUE: ${m.why}`, 'bad');
    createCode({ cause: m.cause, robotic: m.robotic, lap: m.lap, role: 'nurse', beep, send: x => net.send(x), onEnd: r => { net.send({ t: 'codeEnd', ...r }); log(r.rosc ? 'ROSC — back to the operation' : 'Resuscitation stopped', r.rosc ? 'good' : 'bad'); } });
  }
  else if (m.t === 'msg') { log(m.text, m.kind); if (m.kind === 'bad' || m.kind === 'warn') alarm(); }
}
function setProc(id) {
  procId = id; def = PROC[id];
  if (world) world.dispose();
  world = buildWorld(scene, def, { bedside: true }); window.__bs = { scene, world, camera, pip, THREE };
  const [wx, wz] = def.window;
  camera.position.set(wx, 50, wz + 13); camera.lookAt(wx, 9, wz - 1);
  sun.target.position.set(wx, 9, wz);
  scopeStage = 'in';
  log(`Procedure: ${def.name}`, 'good');
}
function alarm() { beep(880, 0.12, 0.1); setTimeout(() => beep(880, 0.12, 0.1), 180); }

// ---------- hold-to-confirm buttons ----------
function holdBtn(el, ms, fn) {
  let t0 = 0, raf = 0;
  const fill = el.querySelector('.fill');
  const tick = () => {
    const k = (performance.now() - t0) / ms;
    fill.style.width = Math.min(100, k * 100) + '%';
    if (k >= 1) { cancel(); fn(); beep(1200, 0.06); } else raf = requestAnimationFrame(tick);
  };
  const cancel = () => { cancelAnimationFrame(raf); t0 = 0; fill.style.width = '0'; };
  el.addEventListener('pointerdown', e => { if (el.disabled) return; e.preventDefault(); el.setPointerCapture(e.pointerId); t0 = performance.now(); tick(); });
  el.addEventListener('pointerup', cancel); el.addEventListener('pointercancel', cancel); el.addEventListener('lostpointercapture', cancel);
}

// ---------- tray ----------
function renderTray() {
  const wanted = S ? Object.values(S.arms).map(a => a.req).filter(Boolean) : [];
  $('tray').innerHTML = INSTR_KEYS.map(k => `<button class="tool ${k === selTool ? 'sel' : ''} ${wanted.includes(k) ? 'want' : ''}" data-k="${k}"><i style="background:#${INSTR[k].band.toString(16).padStart(6, '0')}"></i>${INSTR[k].short}</button>`).join('');
  $('tray').querySelectorAll('.tool').forEach(b => b.onclick = () => { selTool = b.dataset.k; renderTray(); renderArms(true); beep(600, 0.03); });
}
let armsSig = '';
function renderArms(force) {
  if (!S) return;
  const sig = JSON.stringify([Object.values(S.arms).map(a => [a.type, a.status, a.req, a.present]), selTool]);
  if (sig === armsSig && !force) return;
  armsSig = sig;
  $('armsList').innerHTML = ['1', '2', '3'].map(id => {
    const a = S.arms[id];
    const name = a.present ? INSTR[a.type].short : 'EMPTY';
    const sub = { ok: 'In use', requested: `Surgeon wants ${a.req ? INSTR[a.req].short : ''}`, empty: 'Ready for a new instrument', guided: 'Guided tool change…' }[a.status];
    const btn = a.present
      ? `<button class="hold red" data-act="remove" data-arm="${id}" ${a.status === 'guided' ? 'disabled' : ''}><div class="fill"></div><span>Hold: remove</span></button>`
      : `<button class="hold green" data-act="install" data-arm="${id}" ${selTool ? '' : 'disabled'}><div class="fill"></div><span>${selTool ? 'Hold: insert ' + INSTR[selTool].short.split(' ')[0] : 'Pick a tool'}</span></button>`;
    return `<div class="armrow"><div class="n">${id}</div><div class="i">${name}<small>${sub}</small></div>${btn}</div>`;
  }).join('');
  $('armsList').querySelectorAll('.hold').forEach(b => holdBtn(b, b.dataset.act === 'install' ? 1100 : 700, () => {
    if (b.dataset.act === 'remove') net.send({ t: 'remove', arm: b.dataset.arm });
    else { net.send({ t: 'install', arm: b.dataset.arm, type: selTool }); selTool = null; renderTray(); }
    armsSig = '';
  }));
  $('reqs').innerHTML = ['1', '2', '3'].filter(id => S.arms[id].req).map(id => `<div class="req">Arm ${id} → ${INSTR[S.arms[id].req].name}</div>`).join('');
}

// ---------- pre-op setup ----------
let setupSig = '', prepRub = 0, lastTouch = null;
let cpbSig = '';
function renderCpb() {
  let el = $('cpbSec');
  if (!el) { el = document.createElement('div'); el.className = 'sec'; el.id = 'cpbSec'; $('setupSec').after(el); }
  const need = S.cpbNeed || '', sig = need + (S.cardiac ? 1 : 0) + (S.arrested ? 1 : 0);
  if (sig === cpbSig) return; cpbSig = sig;
  el.style.display = S.cardiac ? '' : 'none';
  if (!S.cardiac) return;
  el.innerHTML = `<h3>Perfusion (heart-lung machine)</h3><p class="muted">${S.arrested ? 'ON BYPASS · heart stopped · machine pumping the blood' : 'Heart beating on its own'}</p>` +
    (need === 'on' ? `<button class="hold blue" id="cpbOn" style="width:100%;margin-top:8px"><div class="fill"></div><span>Hold: start bypass + cardioplegia</span></button>` : '') +
    (need === 'off' ? `<button class="hold green" id="cpbOff" style="width:100%;margin-top:8px"><div class="fill"></div><span>Hold: wean off bypass</span></button>` : '');
  if ($('cpbOn')) holdBtn($('cpbOn'), 3000, () => { net.send({ t: 'cpb', act: 'on' }); beep(300, 0.6, 0.05, 'sine'); });
  if ($('cpbOff')) holdBtn($('cpbOff'), 3000, () => { net.send({ t: 'cpb', act: 'off' }); beep(880, 0.1); });
}
function renderSetup() {
  const su = S.setup, i = su ? su.i : 7;
  const closing = S.phase === 'closing';
  $('setupSec').style.display = S.phase === 'setup' || closing ? '' : 'none';
  if (S.phase !== 'setup' && !closing) return;
  $('setupSec').querySelector('h3').textContent = closing ? 'Closing' : 'Pre-op setup';
  const sig = S.phase + i + JSON.stringify(su.ports) + JSON.stringify(su.skin || {}) + su.docked;
  if (sig === setupSig) return; setupSig = sig;
  $('setupList').innerHTML = S.setupList.map((t, k) => `<div class="bstep ${k < i ? 'done' : k === i ? 'cur' : ''}">${t}</div>`).join('');
  const hint = {
    0: 'Rub the belly on the screen with your finger to paint on the antiseptic.',
    1: 'Scalpel: put your finger on the blue ring at the navel and draw a cut through it. The camera trocar goes in through the incision.',
    4: 'Scalpel: draw an incision through each of the 3 purple rings, then the robotic ports go in.',
    6: 'Pick each instrument from the tray and hold Insert on arms 1, 2 and 3.',
  }[i];
  if (closing) {
    $('setupList').innerHTML = S.setupList.map((t, k) => `<div class="bstep ${k < i ? 'done' : k === i ? 'cur' : ''}">${t}</div>`).join('');
    const ch = {
      0: 'Hold Remove on arms 1, 2 and 3 to take every instrument out.',
      4: 'Tap each orange ring to pull that port out.',
      5: 'Tap each green wound 3 times — one tap = one skin stitch.',
    }[i];
    let h = ch ? `<p class="muted" style="margin-top:8px">${ch}</p>` : '';
    if (i === 1) h += `<button class="hold green" id="cScope" style="width:100%;margin-top:8px"><div class="fill"></div><span>Hold: pull out the endoscope</span></button>`;
    if (i === 2) h += `<button class="hold blue" id="cUndock" style="width:100%;margin-top:8px"><div class="fill"></div><span>Hold: undock & roll the robot away</span></button>`;
    if (i === 3) h += `<button class="hold blue" id="cGas" style="width:100%;margin-top:8px"><div class="fill"></div><span>Hold: let the CO₂ out</span></button>`;
    if (i === 6) h += `<button class="hold green" id="cDress" style="width:100%;margin-top:8px"><div class="fill"></div><span>Hold: stick on the dressings</span></button>`;
    $('setupAct').innerHTML = h;
    if ($('cScope')) holdBtn($('cScope'), 1000, () => { net.send({ t: 'scopeOut' }); scopeStage = 'out'; });
    if ($('cUndock')) holdBtn($('cUndock'), 2000, () => net.send({ t: 'close', act: 'undock' }));
    if ($('cGas')) holdBtn($('cGas'), 2500, () => net.send({ t: 'close', act: 'gas' }));
    if ($('cDress')) holdBtn($('cDress'), 1500, () => net.send({ t: 'close', act: 'dress' }));
    return;
  }
  let html = hint ? `<p class="muted" style="margin-top:8px">${hint}</p>` : '';
  if (i === 2) html += `<button class="hold blue" id="sInsuff" style="width:100%;margin-top:8px"><div class="fill"></div><span>Hold: insufflate CO₂ → 15 mmHg</span></button>`;
  if (i === 3) html += `<button class="hold green" id="sScope" style="width:100%;margin-top:8px"><div class="fill"></div><span>Hold: insert the endoscope</span></button>`;
  if (i === 5) html += `<button class="hold green" id="sDock" style="width:100%;margin-top:8px"><div class="fill"></div><span>Hold: roll in & dock the robot</span></button>`;
  $('setupAct').innerHTML = html;
  if ($('sInsuff')) holdBtn($('sInsuff'), 2500, () => net.send({ t: 'setup', act: 'insuff', v: 1 }));
  if ($('sScope')) holdBtn($('sScope'), 1000, () => { net.send({ t: 'scopeIn', clean: true }); scopeStage = 'in'; renderScope(); });
  if ($('sDock')) holdBtn($('sDock'), 2000, () => net.send({ t: 'setup', act: 'dock' }));
}
canvas.addEventListener('pointerdown', e => {
  if (S && S.phase === 'closing' && world && (S.setup.i === 4 || S.setup.i === 5)) {
    const r = canvas.getBoundingClientRect(), su = S.setup;
    for (const id of ['cam', '1', '2', '3']) {
      if (su.i === 4 ? su.out[id] : su.skin[id]) continue;
      const q = world.project(id, camera);
      const x = (q.x + 1) / 2 * r.width + r.left, y = (1 - q.y) / 2 * r.height + r.top;
      if (Math.hypot(x - e.clientX, y - e.clientY) > 55) continue;
      if (su.i === 4) { net.send({ t: 'close', act: 'pull', id }); beep(500, 0.08); }
      else { skinTaps[id] = (skinTaps[id] || 0) + 1; beep(900 + skinTaps[id] * 120, 0.05); if (skinTaps[id] >= 3) net.send({ t: 'close', act: 'skin', id }); }
      return;
    }
    return;
  }
  if (!S || S.phase !== 'setup' || !world) return;
  lastTouch = [e.clientX, e.clientY];
  const i = S.setup.i; if (i !== 1 && i !== 4) return;
  const r = canvas.getBoundingClientRect();
  for (const id of ['cam', '1', '2', '3']) {
    if (S.setup.ports[id]) continue;
    const q = world.project(id, camera);
    const x = (q.x + 1) / 2 * r.width + r.left, y = (1 - q.y) / 2 * r.height + r.top;
    if (Math.hypot(x - e.clientX, y - e.clientY) < 60) { knife = { id, x0: e.clientX, y0: e.clientY, len: 0 }; drawCut(); return; }
  }
  hintCut('Scalpel: start on a marked port and draw a short incision');
});
// ---- scalpel: the nurse draws the skin incision with a finger ----
let knife = null;
const cutSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
cutSvg.setAttribute('style', 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:6');
document.body.appendChild(cutSvg);
function drawCut(x1, y1) {
  if (!knife) { cutSvg.innerHTML = ''; return; }
  const x = x1 ?? knife.x0, y = y1 ?? knife.y0;
  cutSvg.innerHTML = `<line x1="${knife.x0}" y1="${knife.y0}" x2="${x}" y2="${y}" stroke="#5a0b0b" stroke-width="7" stroke-linecap="round"/><line x1="${knife.x0}" y1="${knife.y0}" x2="${x}" y2="${y}" stroke="#b3201a" stroke-width="3" stroke-linecap="round"/>`
    + `<g transform="translate(${x},${y}) rotate(${Math.atan2(y - knife.y0, x - knife.x0) * 57.3})"><path d="M0 0 L-26 -6 L-30 0 Z" fill="#d9dde1" stroke="#7d848b"/><rect x="-78" y="-4" width="48" height="8" rx="2" fill="#2b3036"/></g>`;
}
let cutHintAt = 0;
function hintCut(t) { if (performance.now() - cutHintAt < 2500) return; cutHintAt = performance.now(); const el = $('bsHint'); if (el) { el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2200); } }
canvas.addEventListener('pointermove', e => {
  if (!knife) return;
  const d = Math.hypot(e.clientX - knife.x0, e.clientY - knife.y0);
  drawCut(e.clientX, e.clientY);
  if (d > 30 && !knife.snd) { knife.snd = 1; beep(220, 0.12, 0.03, 'sawtooth'); }
  if (d > 80) { net.send({ t: 'setup', act: 'port', id: knife.id }); beep(1500, 0.05); knife = null; setTimeout(drawCut, 500); }
});
canvas.addEventListener('pointerup', () => { if (knife) { hintCut('Incision too short — draw a longer cut'); knife = null; drawCut(); } });
canvas.addEventListener('pointermove', e => {
  if (!S || S.phase !== 'setup' || S.setup.i !== 0 || !lastTouch || !e.buttons && e.pointerType === 'mouse') return;
  prepRub += Math.hypot(e.clientX - lastTouch[0], e.clientY - lastTouch[1]); lastTouch = [e.clientX, e.clientY];
  if (prepRub > 2500) { prepRub = 0; net.send({ t: 'setup', act: 'prep' }); beep(900, 0.08); }
});
canvas.addEventListener('pointerup', () => (lastTouch = null));

// ---------- assistant buttons ----------
holdBtn($('bScope'), 700, () => {
  if (scopeStage === 'in') { net.send({ t: 'scopeOut' }); scopeStage = 'out'; rub = 0; }
  else { net.send({ t: 'scopeIn', clean: scopeStage === 'clean' }); scopeStage = 'in'; }
  renderScope();
});
function renderScope() {
  $('bScope').querySelector('span').textContent = scopeStage === 'in' ? 'Remove scope' : scopeStage === 'out' ? 'Insert (not cleaned)' : 'Insert scope';
  $('lens').style.display = scopeStage === 'in' ? 'none' : 'block';
  $('lens').querySelector('.fogc').style.opacity = scopeStage === 'clean' ? 0 : Math.max(0, 0.85 - rub);
  if (scopeStage === 'clean') $('lens').lastChild.textContent = 'Lens clean ✓ — hold Insert scope';
}
let lastP = null;
$('lens').addEventListener('pointerdown', e => { lastP = [e.clientX, e.clientY]; $('lens').setPointerCapture(e.pointerId); });
$('lens').addEventListener('pointermove', e => {
  if (!lastP || scopeStage !== 'out') return;
  rub += Math.hypot(e.clientX - lastP[0], e.clientY - lastP[1]) / 900; lastP = [e.clientX, e.clientY];
  if (rub >= 0.85) { scopeStage = 'clean'; beep(1300, 0.08); }
  renderScope();
});
$('lens').addEventListener('pointerup', () => (lastP = null));
holdBtn($('bSuction'), 500, () => net.send({ t: 'suction' }));
holdBtn($('bMesh'), 900, () => net.send({ t: 'mesh' }));
holdBtn($('bRetrieve'), 1200, () => net.send({ t: 'retrieve' }));

function log(text, kind = '') {
  const d = document.createElement('div'); d.className = kind; d.textContent = text;
  $('log').prepend(d); while ($('log').children.length > 30) $('log').lastChild.remove();
}

// ---------- fullscreen ----------
$('go').onclick = () => { started = true; wantFs = !isStandalone(); goFullscreen(); $('bsStart').classList.remove('show'); beep(700, 0.05, 0.05); };
$('fsBack').onclick = () => { goFullscreen(); $('fsReturn').classList.remove('show'); };
onFullscreenChange(() => { if (wantFs && !isFullscreen()) $('fsReturn').classList.add('show'); });
if (isStandalone()) $('pwaTip').textContent = 'Running as a home-screen app — full screen is locked in.';
renderTray(); renderScope();

// ---------- render ----------
let frame = 0;
function loop() {
  requestAnimationFrame(loop);
  frame++;
  const w = canvas.clientWidth, h = canvas.clientHeight, pr = renderer.getPixelRatio();
  if (canvas.width !== Math.floor(w * pr) || canvas.height !== Math.floor(h * pr)) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  if (!world || !S) { renderer.setClearColor(0x0a1418); renderer.clear(); return; }
  // smooth the 15 Hz network updates to the display frame rate
  const k = 0.35, L = (a, b) => a.map((v, i) => v + (b[i] - v) * k);
  for (const id in S.arms) { const t = SM.arms[id].tip; Object.assign(SM.arms[id], S.arms[id], { tip: L(t, S.arms[id].tip), jaw: SM.arms[id].jaw + (S.arms[id].jaw - SM.arms[id].jaw) * k }); }
  const cp = L(SM.cam.pos, S.cam.pos), cd = L(SM.cam.dir, S.cam.dir), pp = L(SM.pivPos, S.pivPos), pq = L(SM.pivQ, S.pivQ);
  Object.assign(SM, S, { pivF: (SM.pivF || 1) + ((S.pivF || 1) - (SM.pivF || 1)) * k, arms: SM.arms, cam: { ...S.cam, pos: cp, dir: cd }, pivPos: pp, pivQ: pq });
  world.applyState(SM);
  renderer.setScissorTest(false);
  renderer.setViewport(0, 0, w, h);
  renderer.render(scene, camera);
  // endoscope picture-in-picture (what the surgeon sees)
  const pw = Math.round(Math.min(w * 0.36, 340)), ph = Math.round(pw * 0.75);
  if (!S.cam.out) {
    pip.position.fromArray(SM.cam.pos); pip.lookAt(pip.position.clone().add(VA(SM.cam.dir)));
    renderer.setScissorTest(true);
    renderer.setScissor(w - pw - 12, 26, pw, ph); renderer.setViewport(w - pw - 12, 26, pw, ph);
    renderer.render(scene, pip);
    renderer.setScissorTest(false);
  }
  $('pipLabel').textContent = S.cam.out ? 'ENDOSCOPE OUT' : S.fog > 0.3 ? 'ENDOSCOPE FEED — LENS FOGGED' : 'ENDOSCOPE FEED';
  if (frame % 6 === 0) {
    $('bsStep').innerHTML = S.over ? `<b>${S.procName}: finished</b><small>See the console for the result.</small>` : S.started ? `<b>${S.procName} · Step ${Math.min(S.step + 1, S.nSteps)}/${S.nSteps}: ${S.stepT}</b><small>${S.stepD}</small>` : `<b>${S.procName}</b><small>Surgeon is choosing…</small>`;
    $('bsVitals').textContent = `HR ${S.hr} · BP ${S.bp}/${Math.round(S.bp * 0.62)} · EBL ${S.loss} ml`;
    $('bMesh').disabled = !S.canMesh; $('bRetrieve').disabled = !S.canRetrieve;
    $('bSuction').querySelector('span').textContent = S.blood > 0.05 ? `Suction (${Math.round(S.blood * 100)}%)` : 'Suction';
    if (S.fog > 0.3 && scopeStage === 'in') $('bScope').classList.add('want'); else $('bScope').classList.remove('want');
    renderArms(); renderSetup(); renderCpb();
  }
}
loop();
