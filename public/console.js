// Surgeon console: authoritative game engine + endoscope view + HUD.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildWorld, INSTR, INSTR_KEYS, pickKey, V, VA, segClosest, insideSolid, isGrasper } from './scene.js';
import { PROCEDURES, PROC } from './procedures.js';
import { connect, goFullscreen, isFullscreen, beep, toggleFullscreen } from './common.js';
import { audioInit, orTick, orStop, sfx, toggleMute, isMuted } from './sound.js';
import { createClinical } from './clinical.js';
let clin = null;

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMappingExposure = 1.15;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x140303);
scene.fog = new THREE.FogExp2(0x1a0404, 0.028);
const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 200);
scene.add(camera);
const scopeLight = new THREE.SpotLight(0xfff0e0, 90, 45, 0.95, 0.55, 1.3);
scopeLight.position.set(0, 0, 0); camera.add(scopeLight); camera.add(scopeLight.target); scopeLight.target.position.set(0, 0, -1);
scene.add(new THREE.HemisphereLight(0xffd6c8, 0x3a0606, 0.3));
scopeLight.castShadow = true; scopeLight.shadow.mapSize.set(2048, 2048); scopeLight.shadow.bias = -0.0004; scopeLight.shadow.radius = 4;
scopeLight.shadow.camera.near = 0.3; scopeLight.shadow.camera.far = 45;
// light source offset slightly from the lens so instruments throw visible shadows (like a real scope)
scopeLight.position.set(0.25, 0.2, 0);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

// ---------------- state ----------------
let def = null, world = null;
let G, arms, cam, piv, grasp, dis, clips, cuts, bleeds, mesh, tacks, thermal, sut, knot, sealed = new Set();
let leftArm = '1', hand = 'R';
const keys = {};
let picker = false, peers = { console: 1, bedside: 0 };
const net = connect('console', onNet, ok => { $('net').textContent = ok ? 'SERVER ✓' : 'OFFLINE'; });

function reset(procId) {
  def = PROC[procId];
  if (world) world.dispose();
  world = buildWorld(scene, def, {});
  const mkArm = (id, tip) => ({ type: null, tip, jaw: 1, closed: false, lock: false, energy: '', present: false, status: 'empty', req: null, saved: tip.clone(), gStart: null, gT: 0 });
  const tgt = VA(def.camTarget);
  const off = { 1: V(-2.6, 1.6, 2.2), 2: V(2.6, 1.6, 2.4), 3: V(3.8, 2.6, -0.6) };
  arms = {};
  for (const id of ['1', '2', '3']) arms[id] = mkArm(id, tgt.clone().add(off[id]));
  const d = tgt.clone().sub(VA(def.ports.cam)).normalize();
  cam = { yaw: Math.atan2(d.x, d.z), pitch: Math.asin(d.y), ins: 3.5 };
  piv = { q: world.restQ.clone(), pos: world.N.clone(), free: false, vel: 0, f: 1 };
  grasp = null;
  dis = def.dissect.map(() => 1);
  clips = []; cuts = {}; bleeds = []; thermal = {}; sealed = new Set();
  mesh = def.mesh ? { in: false, placed: false, pos: VA(def.mesh.start) } : null;
  tacks = def.tacks ? def.tacks.map(() => false) : null;
  sut = def.sutures ? def.sutures.pts.map(() => 0) : null; knot = false;
  G = { proc: procId, started: false, over: false, time: 0, step: 0, bloodLoss: 0, blood: 0, fog: 0, fogOn: false, fogTimer: 70 + Math.random() * 40,
    camOut: true, cpb: 0, phase: 'setup', su: { i: 0, prep: 0, ports: {}, insuff: 0, docked: 0 }, setupT: 0, comp: [], penalty: 0, swaps: 0, wrong: 0, specimenOut: false, hints: {}, auto: [], lastSend: 0, hr: 74, bp: 122 };
  leftArm = '1'; hand = 'R';
  buildSteps();
}

// ---------------- engine API for procedures ----------------
const pivotTip = () => V(world.len, 0, 0).applyQuaternion(piv.q).add(piv.pos);
const restTip = () => V(world.len, 0, 0).applyQuaternion(world.restQ).add(world.N);
const E = {
  retracted: () => piv.free || pivotTip().distanceTo(restTip()) > def.pivot.lift,
  groupClear: g => def.dissect.every((d, i) => d.g !== g || dis[i] <= 0.03),
  clipped: id => sealed.has(id) || clips.filter(c => c.tube === id).length >= (def.tubes.find(t => t.id === id).clip || 2),
  cut: id => cuts[id] != null,
  noBleed: () => bleeds.length === 0,
  specimenOut: () => G.specimenOut,
  pivotFree: () => piv.free,
  meshIn: () => mesh && mesh.in,
  meshPlaced: () => mesh && mesh.placed,
  tacked: () => tacks && tacks.every(Boolean),
  arrested: () => G.cpb === 1,
  weaned: () => G.cpb === 2,
  sutured: () => !sut || (sut.every(v => v >= 3) && knot),
  looked: () => (G.lookT || 0) >= 2,
  irrigated: () => G.blood < 0.05 && (!clin || !clin.C.perforated || clin.C.irrigated >= 3),
  lowPressureOk: () => !!clin && clin.C.lowIapT >= 4 && bleeds.length === 0,
  bagged: () => G.specimenOut,
};

// ---------------- network ----------------
let HOSP = null, booking = null;
function onNet(m) {
  if (m.t === 'peers') { peers = m; return; }
  if (m.t === 'hosp') { HOSP = m.hosp; renderBookings(); return; }
  if (m.t === 'tp') { onTrackpad(m.f); return; }
  if (!G) return;
  const a = arms[m.arm];
  if (m.t === 'setup') { setupAct(m); return; }
  switch (m.t) {
    case 'remove': nurseRemove(m.arm); break;
    case 'close': closeAct(m); break;
    case 'cpb': cpbAct(m.act); break;
    case 'install': nurseInstall(m.arm, m.type); break;
    case 'scopeOut': G.camOut = true; toast('Bedside: endoscope withdrawn'); break;
    case 'scopeIn': if (G.phase === 'setup') { if (G.su.i === 3) { G.camOut = false; G.su.i = 4; setupMsg(); } } else scopeIn(m.clean); break;
    case 'suction': if (clin) clin.C.irrigated++; G.blood = Math.max(0, G.blood - 0.35); toast('Bedside: suction'); sfx.suction(); break;
    case 'mesh': if (mesh && !mesh.in) { mesh.in = true; mesh.pos = VA(def.mesh.start); toast(`Bedside: ${def.mesh.label || 'mesh'} introduced through the assistant port`, 'good'); } break;
    case 'retrieve':
      if (def.specimen && piv.free && (def.steps[G.step] || {}).bag) { G.specimenOut = true; toast(`Bedside: ${def.pivot.name} retrieved in a bag`, 'good'); }
      else toast('Bedside: specimen is not ready to retrieve yet', 'warn');
      break;
  }
}
function nurseRemove(id) {
  const a = arms[id]; if (!a || !a.present) return;
  a.saved = a.status === 'ok' ? a.tip.clone() : a.saved;
  a.present = false; a.type = null; a.status = 'empty'; a.closed = a.lock = false; a.energy = ''; a.roll = 0;
  if (grasp && grasp.arm === id) grasp = null;
  toast(`Bedside: Arm ${id} instrument removed`);
}
const CLOSE = ['Remove all instruments', 'Remove the endoscope', 'Undock the robot', 'Release the CO₂', 'Pull out the ports', 'Suture the skin', 'Apply dressings'];
function closeSetup() {
  const c = G.cl, ports = {};
  for (const id of ['1', '2', '3', 'cam']) ports[id] = c.out[id] ? 0 : 1;
  return { i: c.i, prep: 1, ports, insuff: c.i >= 4 ? 0 : 1, docked: c.i < 3 ? 1 : 0, out: c.out, skin: c.skin, dress: c.i >= 7 };
}
function cpbAct(act) {
  const st = def.steps[G.step]; if (!st || st.cpb !== act || G.phase !== 'surgery') return;
  if (clin && ((act === 'on' && G.cpb === 0) || (act === 'off' && G.cpb === 1))) { const no = clin.cpbGate(act); if (no) { toast(no, 'bad'); beep(300, 0.3); return; } }
  if (act === 'on' && G.cpb === 0) { G.cpb = 1; toast('On bypass — cardioplegia given, the heart has stopped', 'good'); msgOut('Perfusion: full flow on bypass, heart arrested.', 'good'); }
  else if (act === 'off' && G.cpb === 1) { G.cpb = 2; toast('Heart restarted — off bypass', 'good'); msgOut('Perfusion: weaned off bypass, heart beating.', 'good'); }
  beep(880, 0.15);
}
function startClosing() {
  if (G.phase !== 'surgery') return;
  G.phase = 'closing'; G.cl = { i: 0, out: {}, skin: {}, gas: 0 }; G.surgEnd = G.time; grasp = null;
  unlockPointer();
  toast('Procedure steps complete — bedside closing', 'good'); msgOut('Surgery done. Closing: remove the instruments.', 'good'); beep(1318, 0.2);
  if (!peers.bedside) {
    const seq = [() => ['1', '2', '3'].forEach(nurseRemove), () => onNet({ t: 'scopeOut' }), () => closeAct({ act: 'undock' }), () => closeAct({ act: 'gas' }),
      ...['1', '2', '3', 'cam'].map(id => () => closeAct({ act: 'pull', id })), ...['1', '2', '3', 'cam'].map(id => () => closeAct({ act: 'skin', id })), () => closeAct({ act: 'dress' })];
    seq.forEach((f, i) => G.auto.push({ at: G.time + 1 + i * 0.6, f }));
  }
  renderSetup();
}
function closeAct(m) {
  const c = G.cl; if (G.phase !== 'closing') return;
  const ids = ['1', '2', '3', 'cam'];
  if (m.act === 'undock' && c.i === 2) c.i = 3;
  else if (m.act === 'gas' && c.i === 3) c.i = 4;
  else if (m.act === 'pull' && c.i === 4 && ids.includes(m.id)) { c.out[m.id] = 1; if (ids.every(k => c.out[k])) c.i = 5; }
  else if (m.act === 'skin' && c.i === 5 && ids.includes(m.id)) { c.skin[m.id] = 1; if (ids.every(k => c.skin[k])) c.i = 6; }
  else if (m.act === 'dress' && c.i === 6) c.i = 7;
  else return;
  beep(1046, 0.08); if (c.i < CLOSE.length) msgOut(`Closing ${c.i + 1}/${CLOSE.length}: ${CLOSE[c.i]}`, 'info');
  renderSetup();
}
function closeTick() {
  const c = G.cl;
  if (c.i === 0 && ['1', '2', '3'].every(id => !arms[id].present)) { c.i = 1; msgOut(`Closing 2/${CLOSE.length}: ${CLOSE[1]}`, 'info'); renderSetup(); }
  if (c.i === 1 && G.camOut) { c.i = 2; msgOut(`Closing 3/${CLOSE.length}: ${CLOSE[2]}`, 'info'); renderSetup(); }
  if (c.i >= CLOSE.length) finish(true);
}
const SETUP = ['Skin prep with antiseptic', 'Camera port at the navel', 'Insufflate CO₂ to 15 mmHg', 'Insert the endoscope', 'Place the 3 robotic ports', 'Roll in and dock the robot', 'Insert the instruments'];
function setupMsg() {
  const su = G.su;
  if (su.i < SETUP.length) { toast(`Bedside setup: ${SETUP[su.i]}`); msgOut(`Setup step ${su.i + 1}/${SETUP.length}: ${SETUP[su.i]}`, 'info'); }
  renderSetup();
}
function setupAct(m) {
  const su = G.su; if (G.phase !== 'setup') return;
  if (m.act === 'prep' && su.i === 0) { su.prep = 1; su.i = 1; }
  else if (m.act === 'port' && su.i === 1 && m.id === 'cam') { su.ports.cam = 1; su.i = 2; }
  else if (m.act === 'port' && su.i === 4 && ['1', '2', '3'].includes(m.id)) { su.ports[m.id] = 1; if (su.ports[1] && su.ports[2] && su.ports[3]) su.i = 5; else { renderSetup(); return; } }
  else if (m.act === 'port') { msgOut(su.i < 1 ? 'Prep the skin first' : su.i < 4 ? 'Make the camera port, insufflate and insert the scope first' : 'Port already placed', 'warn'); return; }
  else if (m.act === 'insuff' && su.i === 2) { su.insuff = Math.min(1, m.v); if (su.insuff >= 1) su.i = 3; else return; }
  else if (m.act === 'dock' && su.i === 5) { su.docked = 1; su.i = 6; }
  else return;
  beep(1046, 0.08); setupMsg();
}
function checkSetupDone() {
  if (G.phase !== 'setup' || G.su.i !== 6) return;
  if (['1', '2', '3'].every(id => arms[id].present && arms[id].status === 'ok')) {
    G.phase = 'surgery'; G.su.i = 7; G.setupT = G.time; G.camOut = false;
    toast('Setup complete — surgeon, you have control', 'good'); msgOut('Setup complete. Surgeon has control.', 'good'); beep(1318, 0.2); renderSetup();
    toast(`${def.name}: ${def.steps[0].t}`);
  }
}
function autoSetup() {
  const seq = [() => setupAct({ act: 'prep' }), () => setupAct({ act: 'port', id: 'cam' }), () => setupAct({ act: 'insuff', v: 1 }), () => onNet({ t: 'scopeIn', clean: true }),
    () => setupAct({ act: 'port', id: '1' }), () => setupAct({ act: 'port', id: '2' }), () => setupAct({ act: 'port', id: '3' }), () => setupAct({ act: 'dock' }),
    () => nurseInstall('1', def.start[1]), () => nurseInstall('2', def.start[2]), () => nurseInstall('3', def.start[3])];
  seq.forEach((f, i) => G.auto.push({ at: G.time + 0.8 + i * 0.7, f }));
}
function renderSetup() {
  const el = $('setupBox'); if (!el) return;
  const cl = G.phase === 'closing', list = cl ? CLOSE : SETUP, at = cl ? G.cl.i : G.su.i;
  el.classList.toggle('show', G.started && !G.over && (G.phase === 'setup' || cl));
  el.innerHTML = `<h3>${cl ? 'Closing' : 'Bedside setup'} ${peers.bedside ? '(nurse on the tablet)' : '(auto nurse)'}</h3><ol>${list.map((t, i) => `<li class="${i < at ? 'done' : i === at ? 'cur' : ''}">${t}</li>`).join('')}</ol>`;
}
function nurseInstall(id, type) {
  const a = arms[id]; if (!a || a.present || !INSTR[type]) return;
  if (G.phase === 'closing') { msgOut('Closing — no more instruments', 'warn'); return; }
  if (G.phase === 'setup' && !G.su.docked) { msgOut('Dock the robot before inserting instruments', 'warn'); return; }
  a.type = type; a.present = true; a.status = 'guided'; a.gT = 0; G.swaps++;
  const port = VA(def.ports[id]);
  a.gStart = port.clone().add(a.saved.clone().sub(port).normalize().multiplyScalar(2.5));
  a.tip.copy(a.gStart);
  if (a.req && a.req !== type) { G.wrong++; toast(`Nurse installed ${INSTR[type].short} on Arm ${id} — you asked for ${INSTR[a.req].short}`, 'warn'); }
  else toast(`Arm ${id}: ${INSTR[type].short} installed — guided tool change`, 'good');
  sfx.swap();
  a.req = null; beep(1200, 0.08);
}
function scopeIn(clean) {
  G.camOut = false;
  if (clean) { G.fog = 0; G.fogOn = false; G.fogTimer = 80 + Math.random() * 50; toast('Bedside: scope cleaned and reinserted', 'good'); }
  else toast('Bedside: scope reinserted (lens not cleaned)', 'warn');
}
function requestInstrument(id, type) {
  const a = arms[id];
  if (a.present && a.type === type) { toast(`Arm ${id} already has ${INSTR[type].short}`); return; }
  a.req = type; if (a.status === 'ok') a.status = 'requested';
  net.send({ t: 'request', arm: id, type });
  toast(`Requested ${INSTR[type].short} for Arm ${id}`);
  beep(660, 0.1);
  if (!peers.bedside) G.auto.push({ at: G.time + 1.5, f: () => nurseRemove(id) }, { at: G.time + 4, f: () => nurseInstall(id, type) });
}
function msgOut(text, kind) { net.send({ t: 'msg', text, kind }); }

// ---------------- events ----------------
function complication(text, pen) {
  if (G.comp.includes(text)) { G.penalty += pen * 0.3; return; }
  G.comp.push(text); G.penalty += pen;
  toast(text, 'bad'); msgOut(text, 'bad'); beep(220, 0.35, 0.08, 'square');
}
function jawMid(id) { const t = arms[id].tip; return t.clone().addScaledVector(VA(def.ports[id]).sub(t).normalize(), 0.38); }
function pivLocal(p) { const l = p.clone().sub(piv.pos).applyQuaternion(piv.q.clone().invert()); l.x /= piv.f || 1; return l; }
function pivWorld(l) { const w = l.clone(); w.x *= piv.f || 1; return w.applyQuaternion(piv.q).add(piv.pos); }
function injury(text, p, r, pen) {
  sfx.tear();
  if (r > 0) { const b = { p: p.clone(), r }; if (!G.specimenOut && pivotNear(p) < 1.2) b.loc = pivLocal(p); bleeds.push(b); }
  complication(text, pen);
}
function hint(text) {
  const t = G.hints[text] || 0;
  if (G.time - t > 4) { G.hints[text] = G.time; toast(text, 'warn'); }
}
const pivW = l => V(l[0] * piv.f, l[1], l[2]).applyQuaternion(piv.q).add(piv.pos);
function pivotNear(p) {
  let best = 99;
  for (let k = 0.3; k <= world.len + 0.05; k += 0.3) best = Math.min(best, pivW([k, 0, 0]).distanceTo(p) - def.pivot.r);
  return best;
}
function nearestTube(p, maxD) {
  // prefer the structures this step is about; hidden ones only count once they're the current job
  const pick = filter => {
    let best = null;
    for (const t of def.tubes) {
      if (!filter(t)) continue;
      const c = segClosest(VA(t.a), VA(t.b), p);
      const d = c.d - t.r;
      if (d < maxD && (!best || d < best.d)) best = { t, c, d };
    }
    return best;
  };
  const ready = t => !t.danger && (!t.req || t.req(E)) && cuts[t.id] == null;
  return pick(ready) || pick(t => !t.hiddenUntilCut || ready(t));
}
// ---------- PRO suturing: every stitch by hand ----------
// needle.at: 'arm' (held by needle.arm) | 'in' (entered at stitch n, waiting to be driven out) | 'out' (tip out at the exit, waiting to be caught)
function sutGeom() {
  const pts = def.sutures.pts.map(VA), cam = VA(def.ports.cam), E2 = [], X2 = [];
  pts.forEach((q, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dir = b.clone().sub(a).normalize(), n = cam.clone().sub(q).normalize();
    const perp = dir.clone().cross(n).normalize().multiplyScalar(0.5);
    E2.push(q.clone().add(perp)); X2.push(q.clone().sub(perp));
  });
  return { E: E2, X: X2 };
}
function proSutureTap(id, p, I) {
  const nd = G.needle, g = G.sg, n = sut.findIndex(v => v < 3), pts = def.sutures.pts;
  if (!nd.arm && !['in', 'out'].includes(nd.at)) { const k = ['1', '2', '3'].find(k => arms[k].present && INSTR[arms[k].type].kind === 'needle'); if (k) { nd.arm = k; nd.at = 'arm'; } }
  // hand the needle over: a needle driver taps next to the instrument holding it
  if (nd.at === 'arm' && nd.arm !== id && arms[nd.arm] && arms[nd.arm].tip.distanceTo(p) < 1.2) {
    if (I.kind !== 'needle') { hint('Only the Needle Driver can take the needle for the next stitch'); return true; }
    nd.arm = id; toast(`Needle passed to Arm ${id}`, 'good'); beep(1100, 0.05); return true;
  }
  if (n < 0) return proKnotTap(id, p);
  if (nd.at === 'arm') {
    if (nd.arm !== id) return false;
    if (I.kind !== 'needle') { hint('Pass the needle back to the Needle Driver first: bring the Needle Driver next to it and tap'); return true; }
    if (g.E[n].distanceTo(p) < 0.55) { sfx.needle(); nd.at = 'in'; nd.n = n; nd.arm = id; sut[n] = 1; toast(`Stitch ${n + 1}: needle in — now drive it through to the orange exit point`, 'good'); beep(700, 0.06); return true; }
    const s = insideSolid(def, p, 0.4);
    if (s) injury(`Needle stab: ${s.name}`, p, 0.2, 40); else hint(`Needle in at the GREEN entry point of stitch ${n + 1}`);
    return true;
  }
  if (nd.at === 'in') {
    if (id !== nd.arm) { hint('Drive the needle with the same Needle Driver that put it in'); return true; }
    if (g.X[n].distanceTo(p) < 0.6) { sfx.needle(); nd.at = 'out'; sut[n] = 2; toast(`Needle out — catch it with the OTHER hand at the exit and pull the thread`, 'good'); beep(800, 0.06); return true; }
    injury('Needle torn out of the tissue', g.E[n], 0.25, 50); nd.at = 'arm'; sut[n] = 0; return true;
  }
  if (nd.at === 'out') {
    if (id === nd.arm) { hint('Catch the needle with the OTHER instrument'); return true; }
    if (g.X[n].distanceTo(p) < 0.8) { sfx.thread(); nd.at = 'arm'; nd.arm = id; sut[n] = 3; toast(`Stitch ${n + 1}/${pts.length} pulled through ✓${n + 1 < pts.length ? ' — pass the needle back to the Needle Driver' : ' — now wrap the knot'}`, 'good'); beep(990, 0.06); return true; }
    hint('Catch the needle where it came out (orange point)'); return true;
  }
  return false;
}
function proKnotTap(id, p) {
  if (knot) return false;
  const kn = G.knotP;
  if (kn.wraps < 2) { hint('Knot: circle the Needle Driver tip twice around the other instrument tip to wrap the thread'); return true; }
  return false;
}
function proKnotTick() {
  if (!G.pro || !sut || knot || sut.some(v => v < 3)) return;
  const kn = G.knotP, drv = ['1', '2', '3'].find(k => arms[k].present && INSTR[arms[k].type].kind === 'needle');
  const oth = drv === '2' ? leftArm : '2';
  if (!drv || !arms[oth].present) return;
  const a = arms[drv].tip, b = arms[oth].tip, last = VA(def.sutures.pts[def.sutures.pts.length - 1]);
  if (kn.wraps < 2) {
    if (a.distanceTo(b) > 2.4 || b.distanceTo(last) > 3) { kn.ang = null; return; }
    const ang = Math.atan2(a.y - b.y, a.x - b.x);
    if (kn.ang != null) { let d = ang - kn.ang; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; kn.acc += d; }
    kn.ang = ang;
    if (Math.abs(kn.acc) >= Math.PI * 2 * (kn.wraps + 1)) { kn.wraps++; toast(`Thread wrapped ${kn.wraps}/2`, 'good'); beep(900 + kn.wraps * 150, 0.06); if (kn.wraps === 2) toast('Now pull both instruments APART to cinch the knot'); }
  } else if (a.distanceTo(b) > 4.2 && (arms[oth].closed || arms[oth].lock || true)) { knot = true; sfx.knot(); toast('Knot cinched down ✓', 'good'); beep(1318, 0.12); }
}
function onClose(id) {
  const a = arms[id], I = INSTR[a.type], p = a.tip;
  if (isGrasper(a.type)) {
    if (I.kind === 'needle' && tacks && mesh.placed) {
      const i = def.tacks.findIndex((q, k) => !tacks[k] && VA(q).distanceTo(p) < 0.9);
      if (i >= 0) { tacks[i] = true; toast(`Suture ${tacks.filter(Boolean).length}/4 placed`, 'good'); beep(990, 0.06); return; }
    }
    const sutStep = sut && def.steps[G.step] && def.steps[G.step].hl && def.steps[G.step].hl[0].k === 'suture';
    if (sutStep && !G.pro && I.kind === 'needle') {
      const pts = def.sutures.pts, n = sut.findIndex(v => v < 3);
      if (n >= 0) {
        if (VA(pts[n]).distanceTo(p) < 1.1) { sut[n] = 3; toast(`Stitch ${n + 1}/${pts.length}`, 'good'); beep(990, 0.06); }
        else { const k = pts.findIndex((q, j) => sut[j] < 3 && VA(q).distanceTo(p) < 1.1); hint(k > n ? `Stitch in order — next is point ${n + 1}` : 'Not on the blue point — move closer'); }
        return;
      }
      if (!knot) {
        const last = VA(pts[pts.length - 1]), other = arms[id === '2' ? leftArm : '2'];
        if (last.distanceTo(p) < 1.8 && other.present && other.tip.distanceTo(last) < 2.8) { knot = true; sfx.knot(); toast('Knot tied ✓', 'good'); beep(1318, 0.12); }
        else hint('To tie: bring BOTH instruments to the last stitch, then tap');
        return;
      }
    }
    if (sutStep && G.pro && proSutureTap(id, p, I)) return;
    if (mesh && mesh.in && !mesh.placed && mesh.pos.distanceTo(p) < 1.8) { sfx.grab(); grasp = { arm: id, what: 'mesh' }; toast('Grasping mesh'); return; }
    if (!G.specimenOut && pivotNear(p) < 0.9) { sfx.grab(); grasp = { arm: id, what: 'pivot' }; toast(`Arm ${id}: grasping ${def.pivot.name}`); return; }
    const s = insideSolid(def, p, 0.35);
    if (s) injury(`${s.injury} (grasped)`, p, s.bleed * 0.6, s.pen * 0.5);
    return;
  }
  if (I.kind === 'sealer') {
    const n = nearestTube(p, 0.5);
    if (!n) { hint('Vessel sealer: close it across a vessel or duct'); return; }
    const { t, c } = n;
    if (t.danger) { injury(`Vessel sealer fired on ${t.name}! ${t.danger}`, c.q, t.bleed || 0.3, t.pen); cuts[t.id] = c.t; return; }
    if (t.req && !t.req(E)) { hint(t.why); return; }
    if (cuts[t.id] != null) return;
    sealed.add(t.id); cuts[t.id] = c.t; sfx.clip();
    toast(`${t.name} sealed and divided`, 'good'); return;
  }
  if (I.kind === 'suction') {
    const before = G.blood; G.blood = Math.max(0, G.blood - 0.3); sfx.suction(); if (clin) clin.C.irrigated++;
    if (before > 0.02) toast('Suction: blood cleared', 'good'); else hint('Nothing to suction here');
    return;
  }
  if (I.kind === 'clip') {
    const n = nearestTube(p, 0.5);
    if (!n) { toast('Clip fired into empty space — clip wasted', 'warn'); return; }
    const { t, c } = n;
    if (t.danger) { complication(`Clip placed on ${t.name}! ${t.danger}`, t.pen * 0.7); clips.push({ tube: t.id, t: clamp(c.t, 0.05, 0.95) }); return; }
    if (!t.clip) return;
    if (t.req && !t.req(E)) { hint(t.why); return; }
    if (cuts[t.id] != null) { toast(`The ${t.name} is already divided`); return; }
    const tt = clamp(c.t, 0.1, 0.9);
    if (clips.some(k => k.tube === t.id && Math.abs(k.t - tt) < 0.07)) { toast('Too close to the previous clip — leave a gap', 'warn'); return; }
    clips.push({ tube: t.id, t: tt }); beep(1400, 0.05);
    sfx.clip(); toast(`Clip on ${t.name} (${clips.filter(k => k.tube === t.id).length})`, 'good');
    return;
  }
  if (I.kind === 'scissors') {
    sfx.snip();
    const n = nearestTube(p, 0.45);
    if (n) {
      const { t, c } = n;
      if (cuts[t.id] != null) return;
      if (t.resect) { if (t.req && !t.req(E)) { hint(t.why); return; } cuts[t.id] = c.t; toast(`${t.name} cut out ✓`, 'good'); beep(1500, 0.06); return; }
      cuts[t.id] = c.t;
      if (t.danger) { injury(`${t.danger} — transected!`, c.q, t.bleed ? t.bleed * 1.5 : 0, t.pen * 1.5); return; }
      const L = clips.filter(k => k.tube === t.id);
      const lo = L.some(k => k.t < c.t - 0.02), hi = L.some(k => k.t > c.t + 0.02);
      if (lo && hi) { toast(`${t.name} divided cleanly between clips ✓`, 'good'); beep(1500, 0.06); }
      else if (t.artery) injury(`${t.name} divided without clip control — arterial bleeding`, c.q, 1.4, 250);
      else injury(`${t.name} divided without clip control — leak`, c.q, t.leak ? 0 : 0.5, 200);
      return;
    }
    const s = insideSolid(def, p, 0.3);
    if (s) injury(`${s.injury} (scissors)`, p, s.bleed, s.pen);
  }
}

function applyEnergy(a, e, dt) {
  const p = a.tip, rate = e === 'cut' ? 1.15 : 0.45;
  let touched = false, nearMiss = false;
  def.dissect.forEach((d, i) => {
    if (dis[i] <= 0) return;
    const wp = d.local ? pivW(d.local) : VA(d.p);
    const dd = wp.distanceTo(p) - (d.r * (0.6 + 0.6 * dis[i]) + (G.pro ? 0.35 : 0.8));
    if (dd > 0) { if (dd < 2.5) nearMiss = true; return; }
    touched = true;
    if (d.req && !d.req(E)) { hint(d.why); return; }
    dis[i] = Math.max(0, dis[i] - dt * rate); if (dis[i] < 0.03) dis[i] = 0;
  });
  if (!touched && nearMiss) hint('Not touching — slide two fingers to push the instrument deeper');
  if (G.pro && !touched && !bleeds.some(b => b.p.distanceTo(p) < 1.2)) {
    // energy on tissue that is not the target burns it
    const s = insideSolid(def, p, 0.45), onPiv = !G.specimenOut && pivotNear(p) < 0.35;
    if (s || onPiv) {
      a.burn = (a.burn || 0) + dt;
      if (a.burn > 0.7) { a.burn = -1.5; injury(`Thermal burn: ${s ? s.name : def.pivot.name}`, p, 0.25, 90); }
    }
  }
  for (let i = bleeds.length - 1; i >= 0; i--) {
    const b = bleeds[i];
    if (b.p.distanceTo(p) > 1.2) continue;
    touched = true;
    if (e === 'coag') {
      b.r -= dt * (INSTR[a.type].energy === 'bi' ? 0.9 : 0.45);
      if (b.r <= 0.05) { bleeds.splice(i, 1); toast('Bleeding controlled', 'good'); }
    }
  }
  for (const t of def.tubes) {
    if (cuts[t.id] != null && !t.danger) continue;
    const c = segClosest(VA(t.a), VA(t.b), p);
    if (c.d - t.r > 0.3) continue;
    touched = true;
    if (t.hiddenUntilCut) continue;
    thermal[t.id] = (thermal[t.id] || 0) + dt;
    if (thermal[t.id] > 0.6) {
      thermal[t.id] = -3;
      if (t.danger) injury(`Thermal injury: ${t.danger}`, c.q, t.bleed || 0, t.pen);
      else injury(`Thermal injury to the ${t.name}`, c.q, t.artery ? 0.8 : 0, 100);
    }
  }
  if (!touched) {
    const s = insideSolid(def, p, 0.35);
    if (s) {
      G.burn = (G.burn || 0) + dt;
      if (G.burn > 0.9) { G.burn = 0; injury(`${s.injury} (thermal)`, p, e === 'cut' ? s.bleed * 0.6 : 0, s.pen * 0.5); }
    }
  }
}

// ---------------- input ----------------
const activeArm = () => (hand === 'M' ? '3' : hand === 'L' ? leftArm : '2');
const playing = () => G && G.started && !G.over && !picker && G.phase === 'surgery';
let ctrl = 'split';
// ---- Mac trackpad helper: real finger positions on the pad ----
const tpF = new Map(); // finger id -> {x, y, hand, size}
let tpSeen = 0;
// Trackpad zones (y = 0 at the bottom edge):
//   top-left: yellow pedal (Q, cut) · top-middle: arm 3 · top-right: blue pedal (E, coag)
//   bottom-left: arm 1 · bottom-right: arm 2
const tpZone = (x, y) => y > 0.62 ? (x < 0.3 ? 'Q' : x > 0.7 ? 'E' : 'M') : (x < 0.5 ? 'L' : 'R');
let tpPedal = { Q: false, E: false };
function tpPedals(now) {
  for (const k of ['Q', 'E']) {
    const on = [...now.values()].some(f => f.hand === k);
    if (on !== tpPedal[k]) { tpPedal[k] = on; keys['Key' + k] = on; }
  }
}
function onTrackpad(list) {
  tpSeen = performance.now();
  if (!playing() || ctrl !== 'trackpad') { tpF.clear(); for (const [id, x, y, sz] of list) tpF.set(id, { x, y, hand: tpZone(x, y), size: sz }); if (tpPedal.Q || tpPedal.E) tpPedals(new Map()); return; }
  const now = new Map();
  for (const [id, x, y, sz] of list) {
    const old = tpF.get(id);
    now.set(id, { x, y, size: sz, hand: old ? old.hand : tpZone(x, y), dx: old ? x - old.x : 0, dy: old ? y - old.y : 0 });
  }
  // per-finger press: a finger pushing harder (contact grows well above its resting size) squeezes
  // the instrument of the zone it is in; several fingers can press at once.
  for (const [id, f] of now) {
    const old = tpF.get(id);
    f.base = old ? Math.min(old.base, f.size) : f.size;
    f.down = old ? old.down : false;
    // recent size history: the finger that is pushing is the one whose contact is growing right now
    const tn = performance.now();
    f.hist = (old && old.hist || []).filter(h => tn - h.t < 300); f.hist.push({ t: tn, s: f.size });
    // pad already clicked down by one hand: another finger pushing in now counts as its own press
    if (!f.down && forceSeen && forceStep && f.hist.length > 2 && 'LRM'.includes(f.hand) && f.size - Math.min(...f.hist.map(h => h.s)) > 0.3) { f.down = true; tpPress(f.hand); }
    else if (!f.down && !forceSeen && f.size > Math.max(f.base * 1.7, f.base + 0.35)) { f.down = true; tpPress(f.hand); }
    else if (f.down && f.size < f.base * 1.3) f.down = false;
  }
  tpF.clear(); for (const [k, v] of now) tpF.set(k, v);
  tpPedals(now);
  if (keys.Space) return;
  for (const h of ['L', 'R', 'M']) {
    const fs = [...now.values()].filter(f => f.hand === h);
    if (!fs.length) continue;
    const dx = fs.reduce((a, f) => a + f.dx, 0) / fs.length, dy = fs.reduce((a, f) => a + f.dy, 0) / fs.length;
    if (keys.KeyC) { cam.yaw -= dx * 2.2; cam.pitch = clamp(cam.pitch - dy * -2.2, -1.5, -0.15); continue; }
    const id = h === 'M' ? '3' : h === 'L' ? '1' : '2', a = arms[id];
    if (!a.present || a.status !== 'ok') continue;
    const r = V(1, 0, 0).applyQuaternion(camera.quaternion), u = V(0, 1, 0).applyQuaternion(camera.quaternion), f = V(0, 0, -1).applyQuaternion(camera.quaternion);
    if (fs.length >= 2) {
      // two fingers twisting inside one zone roll the instrument's wrist, like the master controller's grip
      const [p, q] = fs, ang = Math.atan2(q.y - p.y, q.x - p.x), ang0 = Math.atan2((q.y - q.dy) - (p.y - p.dy), (q.x - q.dx) - (p.x - p.dx));
      let dA = ang - ang0; if (dA > Math.PI) dA -= 2 * Math.PI; if (dA < -Math.PI) dA += 2 * Math.PI;
      const spin = Math.abs(dA) * Math.hypot(q.x - p.x, q.y - p.y), slide = Math.hypot(dx, dy);
      if (spin > slide * 0.8 && Math.abs(dA) > 0.002) { a.roll = ((a.roll || 0) + dA * 1.5) % (Math.PI * 2); hand = h; continue; }
      moveTip(id, f.multiplyScalar(dy * 9));        // otherwise two fingers on one zone: push in / pull back
    }
    else moveTip(id, r.multiplyScalar(dx * 13).addScaledVector(u, dy * 9));
    hand = h;
  }
}
let tpLastPress = 0;
// Force Touch: the web view reports the real force of the trackpad (one value for the whole pad).
// When it crosses the click level, the fingers whose contact grew the most are the ones pressing.
let forceSeen = false, force = 0, forceStep = 0;
function pressingFingers() {
  const grow = f => f.size - Math.min(...(f.hist || [{ s: f.size }]).map(h => h.s));
  const L = [...tpF.values()].filter(f => 'LRM'.includes(f.hand) && !f.down).map(f => ({ f, k: grow(f) })).sort((a, b) => b.k - a.k);
  if (!L.length) return [];
  // a resting finger barely changes; only fingers growing nearly as fast as the strongest count
  return L.filter((x, i) => i === 0 || x.k > Math.max(0.15, L[0].k * 0.6)).map(x => x.f);
}
document.addEventListener('webkitmouseforcechanged', e => {
  if (ctrl !== 'trackpad' || !playing()) return;
  forceSeen = true;
  const F = e.webkitForce || 0;
  // each new step of about half a click while already pressed = another finger joining in
  // pad clicks: every finger that is pushing at that moment presses its own zone (two hands = two presses)
  if (F >= 0.9 && !forceStep) { forceStep = 1; for (const f of pressingFingers()) { f.down = true; tpPress(f.hand); } }
  if (F < 0.5) { forceStep = 0; for (const f of tpF.values()) f.down = false; }
  force = F;
});
function tpPress(zone) {
  const id = zone === 'L' ? '1' : zone === 'R' ? '2' : zone === 'M' ? '3' : null;
  if (!id || !playing()) return;
  tpLastPress = performance.now(); hand = zone; tpSqueeze(id);
}
function tpSqueeze(id) {
  const a = arms[id];
  if (!a.present || a.status !== 'ok') return;
  if (!isGrasper(a.type)) { a.closed = true; a.lock = false; onClose(id); setTimeout(() => (a.closed = false), 250); return; }
  const was = a.closed || a.lock; a.lock = !a.lock;
  if (a.lock && !was) {
    onClose(id);
    if (!(grasp && grasp.arm === id)) { hint('Missed — move closer until it says IN REACH'); setTimeout(() => { a.lock = false; }, 250); }
  }
  beep(a.lock ? 900 : 600, 0.04);
}
const tpHandForClick = () => {
  let best = null; for (const f of tpF.values()) if (f.hand !== 'Q' && f.hand !== 'E' && (!best || f.size > best.size)) best = f;
  return best ? best.hand : null;
};
function zoneHand(e) {
  const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
  return x < 0.45 ? 'L' : x > 0.55 ? 'R' : null;
}
// In the desktop app the web view has no Pointer Lock API: hide the cursor natively and
// warp it back to the centre of the window, reading movement from screen coordinates.
const NAT = () => window.pywebview && window.pywebview.api && window.pywebview.api.warp;
let natLock = false, natLast = null;
function lockPointer() {
  if (NAT()) { if (!natLock) { natLock = true; natLast = null; window.pywebview.api.cursor(true); canvas.style.cursor = 'none'; } return; }
  try { canvas.requestPointerLock()?.catch?.(() => {}); } catch (e) {}
}
function unlockPointer() {
  if (natLock) { natLock = false; window.pywebview.api.cursor(false); canvas.style.cursor = ''; }
  try { document.exitPointerLock(); } catch (e) {}
}
const isLocked = () => natLock || !!document.pointerLockElement;
addEventListener('keydown', e => { if (e.code === 'Escape' && natLock) unlockPointer(); });
addEventListener('blur', () => natLock && unlockPointer());
function moveDelta(e) {
  if (!natLock) return [e.movementX, e.movementY];
  if (!natLast) { natLast = [e.screenX, e.screenY]; return [0, 0]; }
  let dx = e.screenX - natLast[0], dy = e.screenY - natLast[1];
  natLast = [e.screenX, e.screenY];
  if (Math.abs(dx) > 120 || Math.abs(dy) > 120) return [0, 0];   // the jump from a warp
  const cx = e.screenX - e.clientX + innerWidth / 2, cy = e.screenY - e.clientY + innerHeight / 2;
  if (Math.hypot(e.screenX - cx, e.screenY - cy) > 150) { window.pywebview.api.warp(cx, cy); natLast = [cx, cy]; }
  return [dx, dy];
}
const locked = () => ctrl === 'split' || ctrl === 'trackpad' || isLocked();
canvas.addEventListener('click', () => { if (ctrl !== 'split' && G && G.started && !G.over && !isLocked()) lockPointer(); });
// desktop app: the cursor is frozen by the system and the raw mouse motion is pushed in here
window.__natMove = (dx, dy) => { if (natLock) onMove(null, dx, dy); };
document.addEventListener('mousemove', e => { if (!natLock) onMove(e); });
function onMove(e, ndx, ndy) {
  if (!playing() || !locked() || ctrl === 'trackpad') return;
  const [dx, dy] = e ? moveDelta(e) : [ndx, ndy];
  if (!e && ctrl === 'split') return;
  if (ctrl === 'split' && !keys.KeyC) { const z = zoneHand(e); if (!z) return; hand = z; }
  if (keys.KeyC) { cam.yaw -= dx * 0.003; cam.pitch = clamp(cam.pitch - dy * 0.003, -1.5, -0.15); return; }
  if (keys.Space) return;
  const id = activeArm(), a = arms[id];
  if (!a.present || a.status !== 'ok') return;
  const s = 0.012;
  const r = V(1, 0, 0).applyQuaternion(camera.quaternion), u = V(0, 1, 0).applyQuaternion(camera.quaternion);
  moveTip(id, r.multiplyScalar(dx * s).addScaledVector(u, -dy * s));
}
document.addEventListener('wheel', e => {
  e.preventDefault();
  if (!playing() || ctrl === 'trackpad') return;
  if (keys.KeyC) { cam.ins = clamp(cam.ins - e.deltaY * 0.004, 0.5, 8); return; }
  if (keys.Space) return;
  const id = activeArm(), a = arms[id];
  if (!a.present || a.status !== 'ok') return;
  const f = V(0, 0, -1).applyQuaternion(camera.quaternion);
  moveTip(id, f.multiplyScalar(-e.deltaY * 0.004));
}, { passive: false });
// Collision: the tip (a small sphere) and the whole shaft must stay outside solid organs and the pivot organ.
function blocked(id, p) {
  if (p.distanceTo(VA(def.ports[id])) < 2) return true;
  if (insideSolid(def, p, 0.22)) return true;
  if (!G.specimenOut && !(grasp && grasp.arm === id && grasp.what === 'pivot') && pivotNear(p) < 0.12) return true;
  const port = VA(def.ports[id]);
  for (let k = 1; k <= 8; k++) {
    const q = p.clone().lerp(port, k / 10);
    if (insideSolid(def, q, 0.05)) return true;
    if (!G.specimenOut && !(grasp && grasp.arm === id) && k <= 4 && pivotNear(q) < 0) return true;
  }
  return false;
}
function moveTip(id, d) {
  const a = arms[id];
  const lim = q => { q.x = clamp(q.x, -11, 11); q.y = clamp(q.y, -1.6, 8.3); q.z = clamp(q.z, -9, 6); return q; };
  const full = lim(a.tip.clone().add(d));
  // if an organ moved onto the instrument, let it move freely until it is clear again
  if (!blocked(id, full) || blocked(id, a.tip)) { a.tip.copy(full); return; }
  // blocked: the instrument stops where it is (no sliding along the surface)
  G.contact = G.time;
  if (G.pro) {
    // keep pushing into tissue and it tears
    a.strain = (a.strain || 0) + d.length() * 0.9;
    if (a.strain > 1) {
      a.strain = 0;
      const s = insideSolid(def, full, 0.3);
      if (s) injury(`${s.injury} — instrument pushed through the tissue`, a.tip, s.bleed * 0.8 + 0.2, s.pen * 0.6);
      else if (pivotNear(full) < 0.3) injury(`${def.pivot.name} perforated by the instrument`, a.tip, 0.5, 160);
      else complication('Tissue tear from excessive force', 60);
      beep(140, 0.3, 0.08, 'sawtooth');
    } else if (a.strain > 0.55) hint('Too much force — back off or it will tear!');
  }
}
document.addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.metaKey) { const m = toggleMute(); toast(m ? 'Sound off (M)' : 'Sound on (M)'); } });
document.addEventListener('mousedown', e => {
  if (!playing() || !locked()) return;
  if (ctrl === 'split') { const z = zoneHand(e); if (!z) return; hand = z; }
  if (ctrl === 'trackpad') {
    // the per-finger detector already handled this press; the system click is only a fallback
    if (performance.now() - tpLastPress < 400 || performance.now() - tpSeen < 1000 && [...tpF.values()].some(f => f.down)) return;
    setTimeout(() => { if (performance.now() - tpLastPress < 500) return; const z = tpHandForClick(); if (z) tpPress(z); }, 120);
    return;
  }
  const a = arms[activeArm()];
  if (!a.present || a.status !== 'ok') return;
  if (e.button === 0 && ctrl === 'trackpad' && !isGrasper(a.type)) {
    // clip applier / scissors: one tap = one squeeze
    const id = activeArm(); a.closed = true; a.lock = false; onClose(id); setTimeout(() => (a.closed = false), 250); return;
  }
  if (e.button === 0 && ctrl === 'trackpad') {
    // trackpad: a click toggles the jaws (tap = close and stay closed, tap again = open)
    const id = activeArm(), was = a.closed || a.lock; a.lock = !a.lock;
    if (a.lock && !was) {
      onClose(id);
      // grabbed nothing: open again so the jaws are never stuck closed on empty space
      if (!(grasp && grasp.arm === id)) { hint('Missed — move closer until it says IN REACH'); setTimeout(() => { a.lock = false; }, 250); }
    }
    beep(a.lock ? 900 : 600, 0.04);
    return;
  }
  if (e.button === 0) { const was = a.closed || a.lock; a.closed = true; if (!was) onClose(activeArm()); }
  if (e.button === 2) {
    if (!isGrasper(a.type)) { toast('Grip lock only works on graspers'); return; }
    const was = a.closed || a.lock; a.lock = !a.lock;
    toast(a.lock ? `Arm ${activeArm()} grip LOCKED` : `Arm ${activeArm()} grip released`);
    if (a.lock && !was) onClose(activeArm());
  }
});
document.addEventListener('mouseup', e => { if (e.button === 0 && G) for (const id in arms) arms[id].closed = false; });
document.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  if (['Tab', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyF') { toggleFullscreen(); return; }
  if (!G || !G.started || G.over) return;
  if (picker) {
    if (e.code === 'Escape' || e.code === 'KeyR') return closePicker();
    const n = INSTR_KEYS.findIndex((k, i) => pickKey(i) === e.key.toUpperCase());
    if (n >= 0) { requestInstrument(picker, INSTR_KEYS[n]); closePicker(); }
    return;
  }
  if (keys[e.code]) return;
  keys[e.code] = true;
  if (e.code === 'Tab') { hand = hand === 'L' ? 'R' : 'L'; beep(500, 0.04); }
  if (e.code === 'KeyX') { leftArm = leftArm === '1' ? '3' : '1'; hand = 'L'; arms['1'].closed = arms['3'].closed = false; toast(`Left hand → Arm ${leftArm}`); beep(700, 0.05); }
  if (e.code === 'KeyR') openPicker(activeArm());
  if (e.code === 'KeyH') $('help').classList.toggle('show');
  if (e.code === 'KeyT' && clin && G.started && !G.over) { clin.teamPanel(); unlockPointer(); }
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

function openPicker(id) {
  picker = id;
  $('pickTitle').textContent = `Request instrument for Arm ${id}`;
  $('pickList').innerHTML = INSTR_KEYS.map((k, i) => `<div class="pk"><b>${pickKey(i)}</b><span class="dot" style="background:#${INSTR[k].band.toString(16).padStart(6, '0')}"></span>${INSTR[k].name}${INSTR[k].energy ? `<em>${INSTR[k].energy === 'bi' ? 'BIPOLAR' : 'MONOPOLAR'}</em>` : ''}</div>`).join('');
  $('picker').classList.add('show');
}
function closePicker() { picker = false; $('picker').classList.remove('show'); }

// ---------------- simulation ----------------
function step(dt) {
  G.time += dt;
  for (const k of ['1', '2', '3']) if (arms[k].strain) arms[k].strain = Math.max(0, arms[k].strain - dt * 0.6);
  // auto nurse when no tablet is connected
  for (let i = G.auto.length - 1; i >= 0; i--) if (G.time >= G.auto[i].at) { const f = G.auto[i].f; G.auto.splice(i, 1); f(); }
  if (!peers.bedside) {
    if (G.fogOn && G.fog > 0.7 && !G.autoScope) { G.autoScope = 1; G.auto.push({ at: G.time + 3, f: () => (G.camOut = true) }, { at: G.time + 6, f: () => { scopeIn(true); G.autoScope = 0; } }); }
    { const st = def.steps[G.step]; if (st && st.cpb && !G.autoCpb) { G.autoCpb = 1; G.auto.push({ at: G.time + 3, f: () => { cpbAct(st.cpb); G.autoCpb = 0; } }); } }
    if (mesh && !mesh.in && G.step === def.steps.findIndex(s => s.t.startsWith('Nurse')) && !G.autoMesh) { G.autoMesh = 1; G.auto.push({ at: G.time + 3, f: () => onNet({ t: 'mesh' }) }); }
    if (def.specimen && piv.free && (def.steps[G.step] || {}).bag && !G.autoRet) { G.autoRet = 1; G.auto.push({ at: G.time + 3, f: () => onNet({ t: 'retrieve' }) }); }
    if (G.blood > 0.5 && !G.autoSuck) { G.autoSuck = 1; G.auto.push({ at: G.time + 5, f: () => { onNet({ t: 'suction' }); G.autoSuck = 0; } }); }
  }
  // arms
  const act = activeArm();
  for (const id in arms) {
    const a = arms[id];
    if (a.status === 'guided') {
      a.gT += dt / 1.6; const k = a.gT >= 1 ? 1 : 1 - Math.pow(1 - a.gT, 3);
      a.tip.copy(a.gStart).lerp(a.saved, k);
      if (a.gT >= 1) a.status = a.req ? 'requested' : 'ok';
    }
    const shut = a.closed || a.lock;
    a.jaw += ((shut ? 0 : 1) - a.jaw) * Math.min(1, dt * 14);
    a.energy = '';
  }
  const other = act === '2' ? leftArm : '2';
  const hasE = id => arms[id].present && arms[id].status === 'ok' && INSTR[arms[id].type].energy;
  const a = hasE(act) ? arms[act] : hasE(other) ? arms[other] : arms[act];
  if (a.present && a.status !== 'guided' && (keys.KeyQ || keys.KeyE)) {
    const I = INSTR[a.type];
    let e = '';
    if (keys.KeyE && I.energy) e = 'coag';
    else if (keys.KeyQ && I.energy === 'mono') e = 'cut';
    else if (keys.KeyQ && I.energy === 'bi') hint('Yellow pedal is not assigned to a bipolar instrument — use blue (E)');
    else if (!I.energy) hint(`No energy on ${I.short}`);
    if (e) { a.energy = e; applyEnergy(a, e, dt); if (Math.random() < dt * 8) G.smoke = Math.min(1, (G.smoke || 0) + 0.15); }
  }
  G.smoke = Math.max(0, (G.smoke || 0) - dt * 0.25);
  // grasping
  if (grasp) {
    const ga = arms[grasp.arm];
    if (!ga.present || !(ga.closed || ga.lock)) grasp = null;
  }
  if (grasp && grasp.what === 'mesh') {
    const t = arms[grasp.arm].tip;
    mesh.pos.lerp(t, 0.3);
    const dc = VA(def.defect.c), off = V(1.5, 1.8, 0).sub(V(dc.x, dc.y, 0));
    const center = def.mesh.place ? VA(def.mesh.place) : VA(def.defect.c).add(V(0.6, 0, 0.12));
    if (mesh.pos.distanceTo(center) < 1.3) {
      mesh.placed = true; mesh.pos.copy(center); grasp = null; arms['1'].lock = arms['2'].lock = arms['3'].lock = false;
      toast(def.mesh.kind === 'ring' ? 'Ring positioned around the valve ✓' : def.mesh.kind === 'patch' ? 'Patch positioned over the hole ✓' : 'Mesh positioned flat over the defect ✓', 'good'); beep(1300, 0.1);
    }
  }
  if (!piv.free) {
    let target = world.restQ;
    if (grasp && grasp.what === 'pivot') {
      let d = jawMid(grasp.arm).sub(world.N).normalize();
      const ang = world.restDir.angleTo(d), max = def.pivot.maxAng;
      if (ang > max) d = world.restDir.clone().lerp(d, max / ang).normalize();
      target = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), d);
    }
    piv.q.slerp(target, grasp ? 0.35 : 0.03);
    // a held organ ends at the jaws instead of running through the instrument
    let ft = 1;
    if (grasp && grasp.what === 'pivot') ft = clamp(jawMid(grasp.arm).distanceTo(piv.pos) / world.len, 0.5, 1.35);
    piv.f += (ft - piv.f) * (grasp ? 0.4 : 0.2);
    if (G.pro && grasp && grasp.what === 'pivot') {
      const over = Math.max(0, arms[grasp.arm].tip.distanceTo(piv.pos) / world.len - 1.15) + Math.max(0, world.restDir.angleTo(arms[grasp.arm].tip.clone().sub(world.N).normalize()) - def.pivot.maxAng) * 0.8;
      G.pull = Math.max(0, (G.pull || 0) + (over > 0 ? over * dt * 4 : -dt));
      if (G.pull > 0.5 && G.pull - over * dt * 4 <= 0.5) hint('Pulling too hard — ease off!');
      if (G.pull > 1) { G.pull = 0; const at = arms[grasp.arm].tip.clone(); grasp = null; ['1', '2', '3'].forEach(k => arms[k].lock = false); injury(`${def.pivot.name} torn by over-traction`, at, 0.9, 220); beep(120, 0.4, 0.1, 'sawtooth'); }
    }
    if (def.freeWhen(E)) {
      piv.free = true;
      toast(`${def.pivot.name[0].toUpperCase() + def.pivot.name.slice(1)} is free`, 'good');
    }
  } else if (!G.specimenOut) {
    if (grasp && grasp.what === 'pivot') {
      // hold the tissue between the jaws, not at the wrist joint
      const jm = jawMid(grasp.arm);
      const tipOff = V(world.len * 0.97, 0, 0).applyQuaternion(piv.q);
      piv.pos.lerp(jm.sub(tipOff), 0.25); piv.vel = 0;
    } else if (piv.pos.y > -1) { piv.vel += dt * 6; piv.pos.y = Math.max(-1, piv.pos.y - piv.vel * dt); }
  }
  // bleeding: a bleeder on the organ moves with it
  for (const b of bleeds) if (b.loc) { if (G.specimenOut) b.r = 0; else b.p.copy(pivWorld(b.loc)); }
  let br = 0; for (const b of bleeds) br += b.r;
  G.bloodLoss += br * dt * 10;
  G.blood = Math.min(1, G.blood + br * dt * 0.015);
  const onPump = def.cardiac && G.cpb === 1;
  if (clin && !onPump) clin.tick(dt, G, G.phase, G.su.insuff >= 1);
  else {
    G.hr += ((onPump ? 0 : 74 + G.bloodLoss / 14 + Math.sin(G.time) * 2) - G.hr) * dt * (onPump ? 3 : 1);
    G.bp += ((onPump ? 70 - G.bloodLoss / 30 : 122 - G.bloodLoss / 11) - G.bp) * dt;
    G.bp = Math.max(G.bp, G.bloodLoss > 2500 ? 0 : 28);
  }
  if (clin) for (const k of ['1', '2', '3']) if (arms[k].present && arms[k].status === 'ok') clin.trackArm(k, arms[k].tip, arms[k].energy, dt);
  // "look at" steps: the camera must hold the target in the middle of the view
  { const st = def.steps[G.step]; if (st && st.look && G.phase === 'surgery') {
      const fwd = V(0, 0, -1).applyQuaternion(camera.quaternion), to = VA(st.look).sub(camera.position);
      if (fwd.angleTo(to) < 0.22 && to.length() < 11.5 && G.fog < 0.5) G.lookT = (G.lookT || 0) + dt; else G.lookT = Math.max(0, (G.lookT || 0) - dt * 0.5);
 
      lookAim(st, fwd.angleTo(to), to.length());
    } else lookAim(null); }
  checkSetupDone();
  if (G.phase === 'setup') return;
  proKnotTick();
  if (G.phase === 'closing') { closeTick(); return; }
  // fog
  if (!G.fogOn) { G.fogTimer -= dt; if (G.fogTimer <= 0) { G.fogOn = true; toast('Lens is fogging — ask the bedside nurse to clean the scope', 'warn'); msgOut('Surgeon: the scope is fogged, please clean the lens', 'warn'); } }
  else G.fog = Math.min(0.9, G.fog + dt * 0.12);
  // steps
  while (G.step < def.steps.length && def.steps[G.step].done(E)) { if (clin) clin.C.log.push({ t: clin.C.t, text: `Done: ${def.steps[G.step].t}`, kind: 'good' }); G.step++; G.lookT = 0; beep(1046, 0.12); renderSteps(); if (clin) clin.onStep(G.step, def.steps[G.step]); if (G.step < def.steps.length) msgOut(`Next step: ${def.steps[G.step].t}`, 'info'); }
  if (G.step >= def.steps.length) startClosing();
  else if (G.bloodLoss > 1800) finish(false, 'Hemorrhagic shock — estimated blood loss over 1.8 L');
}

// ---------------- render & HUD ----------------
function camDir() { return V(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch)); }
function stateObj() {
  const A = {};
  for (const id in arms) { const a = arms[id]; A[id] = { type: a.type, tip: a.tip.toArray().map(r2), jaw: +a.jaw.toFixed(2), energy: a.energy, present: a.present, status: a.status, req: a.req, lock: a.lock, roll: +(a.roll || 0).toFixed(2) }; }
  const step = def.steps[Math.min(G.step, def.steps.length - 1)];
  return {
    t: 'state', proc: G.proc, procName: def.name, arms: A,
    cam: { pos: camera.position.toArray().map(r2), dir: camDir().toArray().map(r2), out: G.camOut },
    pivF: r3(piv.f), pivQ: piv.q.toArray().map(r3), pivPos: piv.pos.toArray().map(r2), specimenOut: G.specimenOut, pivFree: piv.free,
    dis: dis.map(r2), clips, cuts, bleeds: bleeds.map(b => ({ p: b.p.toArray().map(r2), r: r2(b.r) })), blood: r2(G.blood),
    mesh: mesh && { in: mesh.in, placed: mesh.placed, pos: mesh.pos.toArray().map(r2) }, tacks, sut, knot, pro: !!G.pro, needle: G.pro && G.needle ? { at: G.needle.at, arm: G.needle.arm, n: sut ? sut.findIndex(v => v < 3) : -1 } : null, sutE: G.sg && G.pro ? G.sg.E.map(v => v.toArray().map(r2)) : null, sutX: G.sg && G.pro ? G.sg.X.map(v => v.toArray().map(r2)) : null,
    fog: r2(G.fog), step: G.step, nSteps: def.steps.length, stepT: G.phase === 'setup' ? 'Setup: ' + (SETUP[G.su.i] || '') : G.phase === 'closing' ? 'Closing: ' + (CLOSE[G.cl.i] || '') : step.t, stepD: G.phase === 'setup' ? 'Bedside nurse prepares the patient and docks the robot.' : G.phase === 'closing' ? 'Bedside nurse closes up the patient.' : stepDesc(step),
    phase: G.phase, setup: G.phase === 'closing' ? closeSetup() : G.su, setupList: G.phase === 'closing' ? CLOSE : SETUP, cl: G.cl,
    hl: G.beginner && G.phase === 'surgery' ? [...(step.hl || []), ...(bleeds.length ? [{ k: 'bleed' }] : [])] : [],
    canMesh: !!mesh && !mesh.in && def.steps[G.step] && def.steps[G.step].t.startsWith('Nurse'),
    canRetrieve: !!def.specimen && piv.free && !G.specimenOut,
    cardiac: !!def.cardiac, arrested: G.cpb === 1, cpbNeed: G.phase === 'surgery' && def.steps[G.step] ? def.steps[G.step].cpb || '' : '', time: Math.round(G.time), loss: Math.round(G.bloodLoss), hr: Math.round(G.hr), bp: Math.round(G.bp),
    started: G.started, over: G.over, auto: !peers.bedside,
  };
}
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;

let last = performance.now(), frame = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000); last = now; frame++;
  if (!G) return;
  if (G.started && !G.over) {
    step(dt);
    const onPump = def.cardiac && G.cpb === 1, en = ['1', '2', '3'].map(k => arms[k].energy).find(Boolean) || '';
    const spo2 = clin ? clin.C.spo2 : Math.max(82, 99 - Math.max(0, G.bloodLoss - 600) / 90);
    // how fast the arms are moving (drives the robot's motor whine)
    let mv = 0; for (const k of ['1', '2', '3']) { const A = arms[k]; if (A._lt) mv += A._lt.distanceTo(A.tip); A._lt = A.tip.clone(); }
    const flow = clin && !clin.C.released && clin.C.iap < clin.C.iapSet - 0.3 && G.su.insuff >= 1 ? 1 : 0;
    orTick({ hr: onPump || G.phase === 'setup' && !G.setupT ? (onPump ? 0 : G.hr) : G.hr, spo2, bp: G.bp, energy: en, vent: !onPump, pump: onPump,
      motion: Math.min(1, mv / Math.max(dt, 0.001) / 25), insuff: flow, phase: G.phase,
      alarm: (clin ? (clin.C.sbp < 75 || clin.C.hr < 40 || clin.C.spo2 < 88) : G.bp < 75) || G.bloodLoss > 1000 ? 2 : (G.bloodLoss > 400 || bleeds.length > 0 || (clin && (clin.C.etco2 > 50 || clin.C.hr < 50 || clin.C.hr > 120)) ? 1 : 0) });
  }
  const port = VA(def.ports.cam), d = camDir();
  camera.position.copy(port).addScaledVector(d, cam.ins);
  camera.lookAt(camera.position.clone().add(d));
  const s = stateObj();
  world.applyState(s);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  renderer.render(scene, camera);
  const fog = G.fog + (G.smoke || 0) * 0.35;
  canvas.style.filter = fog > 0.01 ? `blur(${fog * 7}px) saturate(${1 - fog * 0.4})` : '';
  $('fogLayer').style.opacity = fog * 0.75;
  $('scopeOut').classList.toggle('show', G.camOut);
  if (now - G.lastSend > 66) { G.lastSend = now; net.send(s); }
  if (frame % 4 === 0) hud();
}
requestAnimationFrame(loop);

function armCard(id, el, isActive, sideLabel) {
  const a = arms[id];
  const I = a.type && INSTR[a.type];
  const status = { ok: '', requested: `REQUESTED: ${a.req ? INSTR[a.req].short : ''}`, empty: 'NO INSTRUMENT — EXCHANGE IN PROGRESS', guided: 'GUIDED TOOL CHANGE' }[a.status];
  el.className = 'arm' + (isActive ? ' active' : '') + (a.energy ? ' e-' + a.energy : '');
  el.innerHTML = `<div class="armHead"><span class="armNum">${id}</span>${sideLabel}${a.lock ? '<span class="lock">GRIP LOCK</span>' : ''}</div>
    <div class="armName" style="border-color:#${I ? I.band.toString(16).padStart(6, '0') : '444'}">${I ? I.short : '— — —'}</div>
    ${I && I.energy ? `<div class="pills"><span class="pill y ${I.energy === 'mono' ? 'on' : ''}">CUT</span><span class="pill b on">COAG</span></div>` : ''}
    ${status ? `<div class="armStatus">${status}</div>` : ''}
    ${a.present && a.status === 'ok' ? reachTag(id) : ''}`;
}
function reachTag(id) {
  const a = arms[id];
  if (grasp && grasp.arm === id) return '<div class="reach hold">HOLDING</div>';
  if (!isGrasper(a.type) || G.phase !== 'surgery') return '';
  const near = (!G.specimenOut && pivotNear(a.tip) < 0.9) || (mesh && mesh.in && !mesh.placed && mesh.pos.distanceTo(a.tip) < 1.8);
  return near ? '<div class="reach">IN REACH — CLICK TO GRAB</div>' : '';
}
function hud() {
  const act = activeArm();
  armCard(leftArm, $('armL'), act === leftArm, `<span class="hand">LEFT HAND</span>`);
  armCard('2', $('armR'), act === '2', `<span class="hand">RIGHT HAND</span>`);
  const other = leftArm === '1' ? '3' : '1';
  armCard(other, $('armX'), false, `<span class="hand">STANDBY · X to swap</span>`);
  const set = (id, on) => $(id).classList.toggle('on', !!on);
  set('pSwap', keys.KeyX); set('pClutch', keys.Space); set('pCam', keys.KeyC); set('pCut', arms[act].energy === 'cut' || (keys.KeyQ && !arms[act].energy)); set('pCoag', arms[act].energy === 'coag' || (keys.KeyE && !arms[act].energy));
  $('pCut').classList.toggle('fire', arms[act].energy === 'cut'); $('pCoag').classList.toggle('fire', arms[act].energy === 'coag');
  const mm = String(Math.floor(G.time / 60)).padStart(2, '0'), ss = String(Math.floor(G.time % 60)).padStart(2, '0');
  $('clock').textContent = `${mm}:${ss}`;
  if (clin) { const c = clin.C; $('vSp').textContent = Math.round(c.spo2); $('vCO2').textContent = Math.round(c.etco2); $('vIAP').textContent = Math.round(c.iap);
    $('vCO2').parentElement.classList.toggle('alarm', c.etco2 > 50); $('vSp').parentElement.classList.toggle('alarm', c.spo2 < 92); $('vBP').parentElement.classList.toggle('alarm', c.sbp < 90); }
  $('vHR').textContent = def.cardiac && G.cpb === 1 ? 'CPB' : Math.round(G.hr); $('vBP').textContent = `${Math.round(G.bp)}/${Math.round(G.bp * 0.62)}`; $('vEBL').textContent = Math.round(G.bloodLoss);
  $('vHR').parentElement.classList.toggle('alarm', (G.hr > 110 || G.hr < 45) && G.cpb !== 1);
  $('nurse').textContent = peers.bedside ? `BEDSIDE CONNECTED (${peers.bedside})` : 'NO BEDSIDE — AUTO NURSE';
  $('nurse').className = peers.bedside ? 'ok' : 'warn';
  $('camInfo').classList.toggle('contact', G.time - (G.contact || -9) < 0.3);
  $('camInfo').textContent = G.time - (G.contact || -9) < 0.3 ? 'TISSUE CONTACT' : keys.KeyC ? 'CAMERA CONTROL' : keys.Space ? 'CLUTCH' : 'SCOPE 30° · MOTION SCALING 3:1';
  $('tpStatus').textContent = performance.now() - tpSeen < 2000 ? 'TRACKPAD HELPER ✓' : (ctrl === 'trackpad' ? 'TRACKPAD HELPER NOT RUNNING' : '');
  $('lockHint').classList.toggle('show', ctrl === 'classic' && G.phase === 'surgery' && G.started && !G.over && !isLocked() && !picker);
  $('zones').classList.toggle('show', ctrl !== 'classic' && G.started && !G.over && G.phase === 'surgery');
  $('zones').dataset.hand = hand;
  { const m = $('tpMap'); m.style.display = ctrl === 'trackpad' ? 'grid' : 'none'; if (ctrl === 'trackpad') { const on = new Set([...tpF.values()].map(f => f.hand)); for (const [c, k] of [['q', 'Q'], ['m', 'M'], ['e', 'E'], ['l', 'L'], ['r', 'R']]) m.querySelector('.' + c).classList.toggle('on', on.has(k)); } }
}

function buildSteps() {
  $('procTitle').textContent = def.name;
  renderSteps();
}
const PRO_SUT = 'PRO: every stitch by hand. 1) Needle Driver: tap on the GREEN point = needle in. 2) Same Needle Driver: move to the ORANGE point, tap = needle through. 3) OTHER hand: tap at the orange point = catch and pull the thread. 4) Bring the Needle Driver to the other instrument and tap = take the needle back. Repeat. Knot: circle the Needle Driver twice around the other tip, then pull both apart.';
const stepDesc = st => (G.pro && st.hl && st.hl[0] && st.hl[0].k === 'suture' ? PRO_SUT : st.d);
function renderSteps() {
  $('steps').innerHTML = def.steps.map((s, i) => `<li class="${i < G.step ? 'done' : i === G.step ? 'cur' : ''}"><b>${s.t}</b>${i === G.step ? `<p>${stepDesc(s)}</p>` : ''}</li>`).join('');
}
let toastT;
function toast(text, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind; el.textContent = text;
  $('toasts').prepend(el);
  while ($('toasts').children.length > 4) $('toasts').lastChild.remove();
  setTimeout(() => el.classList.add('fade'), 3500); setTimeout(() => el.remove(), 4200);
}

function finish(ok, why) {
  if (G.over) return;
  if (ok && clin && !G.signedOut) { G.signedOut = true; G.over = true; unlockPointer(); clin.signOut(() => { G.over = false; finish(true, why); }); return; }
  G.over = true; document.getElementById('team')?.remove(); document.getElementById('evBanner')?.remove(); document.querySelectorAll('.preop').forEach(e => e.remove()); orStop(); ok ? sfx.done() : sfx.fail(); unlockPointer();
  const timePen = Math.max(0, (G.surgEnd || G.time) - G.setupT - 240) * 0.8;
  const score = Math.max(0, Math.round(1000 - timePen - G.penalty - G.bloodLoss * 0.3 - G.wrong * 40));
  const grade = !ok ? 'F' : score > 900 ? 'S' : score > 780 ? 'A' : score > 620 ? 'B' : score > 450 ? 'C' : 'D';
  $('endTitle').textContent = ok ? `${def.name} complete` : 'Procedure aborted';
  $('endBody').innerHTML = `${why ? `<p class="bad">${why}</p>` : ''}
   <div class="grade g${grade}">${grade}</div><div class="score">${score} pts</div>
   <table><tr><td>Operative time</td><td>${Math.floor(G.time / 60)}m ${Math.round(G.time % 60)}s</td></tr>
   <tr><td>Estimated blood loss</td><td>${Math.round(G.bloodLoss)} ml</td></tr>
   <tr><td>Instrument exchanges</td><td>${G.swaps}${G.wrong ? ` (${G.wrong} wrong)` : ''}</td></tr>
   <tr><td>Complications</td><td>${G.comp.length ? G.comp.map(c => `<div class="bad">${c}</div>`).join('') : '<span class="good">None</span>'}</td></tr></table>`;
  if (clin) $('endBody').innerHTML = clin.report(G, ok, why, G.step);
  $('end').classList.add('show');
  if (booking) {
    const note = `${def.name} — ${ok ? 'completed' : 'ABORTED'}${why ? ' (' + why + ')' : ''}\nOperative time: ${Math.floor(G.time / 60)} min ${Math.round(G.time % 60)} s\nEstimated blood loss: ${Math.round(G.bloodLoss)} ml\nInstrument exchanges: ${G.swaps}\nSteps: ${def.steps.slice(0, G.step).map(s => s.t).join('; ')}\nComplications: ${G.comp.length ? G.comp.join('; ') : 'none'}\nSurgeon grade: ${grade} (${score} pts)`;
    net.send({ t: 'hosp', op: 'result', oid: booking.o.id, result: { note } });
    net.send({ t: 'hosp', op: 'updatePatient', id: booking.p.id, fields: { status: ok ? 'recovering' : 'admitted' } });
    booking = null;
  }
  msgOut(ok ? `Procedure complete — grade ${grade}, ${score} pts` : `Procedure aborted: ${why}`, ok ? 'good' : 'bad');
  net.send(stateObj());
}

// ---------------- menus ----------------
setInterval(() => { const sel = $('optCtrl'); if (sel && !sel.dataset.touched && performance.now() - tpSeen < 2000) sel.value = 'trackpad'; }, 1000);
function menu() {
  $('optCtrl').onchange = () => ($('optCtrl').dataset.touched = 1);
  const LV = [...new Set(PROCEDURES.map(p => p.level))];
  $('procs').innerHTML = LV.map(l => `<section class="plevel"><h3 class="plh">${l}</h3><div class="plist2">${PROCEDURES.filter(p => p.level === l).map(p => `<button class="proc" data-id="${p.id}"><span class="pn"><b>${p.name}</b><small>${p.sub}</small></span><span class="pb">${p.blurb}</span></button>`).join('')}</div></section>`).join('');
  $('procs').querySelectorAll('.proc').forEach(b => b.onclick = () => start(b.dataset.id));
  fetch('/info').then(r => r.json()).then(i => {
    $('ipadUrl').innerHTML = i.ips.length ? i.ips.map(ip => `<code>http://${ip}:${i.port}/bedside</code>`).join(' ') : '<code>(no Wi-Fi address found)</code>';
  }).catch(() => { $('ipadUrl').textContent = 'Start the server (node server.js) to connect a tablet.'; });
}
function renderBookings() {
  const el = $('bookings'); if (!el || !HOSP) return;
  const L = [];
  for (const p of HOSP.patients) for (const o of p.orders) if (o.type === 'surgery' && (o.status === 'ordered' || o.status === 'in progress')) L.push({ p, o });
  el.innerHTML = L.length ? '<h3>Booked by the doctor</h3>' + L.map(({ p, o }) => `<button class="proc booked" data-o="${o.id}"><span class="pn"><b>${o.label}</b><small>${p.name}, ${p.id}</small></span><span class="pb">${p.diagnosis || p.complaint || ''}</span></button>`).join('') : '';
  el.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { const it = L.find(x => x.o.id === b.dataset.o); booking = it; net.send({ t: 'hosp', op: 'status', oid: it.o.id, status: 'in progress' }); net.send({ t: 'hosp', op: 'updatePatient', id: it.p.id, fields: { status: 'in surgery' } }); start(it.o.part); });
}
function start(id) {
  if (!booking || booking.o.part !== id) booking = booking && booking.o.part === id ? booking : null;
  reset(id);
  $('start').classList.remove('show');
  clin = createClinical({ def, patient: booking && booking.p, toast, msgOut, beep, onAbort: (why) => finish(false, why), beginner: () => G && G.beginner });
  if (clin.C.perforated) G.blood = 0.35;
  clin.preop(() => begin(id));
}
function begin(id) {
  G.started = true;
  audioInit();
  G.pro = $('optPro').checked;
  G.needle = { at: 'arm', arm: null }; G.knotP = { wraps: 0, acc: 0, ang: null }; G.sg = def.sutures ? sutGeom() : null;
  G.beginner = $('optBeginner').checked;   // works together with professional mode
  ctrl = $('optCtrl').value;
  $('c').style.cursor = ctrl === 'split' ? 'crosshair' : '';
  if (!peers.bedside) autoSetup();
  setupMsg();
  $('start').classList.remove('show');
  goFullscreen();
  if (ctrl !== 'split') lockPointer();
  msgOut(`Surgeon started: ${def.name}`, 'info');
}
$('again').onclick = () => { $('end').classList.remove('show'); $('start').classList.add('show'); };
$('fsBtn').onclick = () => toggleFullscreen();
reset('appendectomy');
menu();
$('teamBtn').onclick = () => clin && G.started && !G.over && clin.teamPanel();

// keys used by the simulator are claimed here, so macOS does not play its "unhandled key" alert sound
for (const t of ['keydown', 'keyup', 'keypress']) addEventListener(t, e => {
  const el = e.target; if (e.metaKey || (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable))) return;
  if (e.key === 'F5' || e.key === 'F12') return;
  e.preventDefault();
}, true);
// "look at" steps: a centre reticle fills while the target is held; beginner mode also marks the target or points to it
const aimEl = document.createElement('div'); aimEl.id = 'lookAim'; aimEl.innerHTML = '<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" class="bg"/><circle cx="50" cy="50" r="44" class="fg"/></svg><span></span>';
const tgtEl = document.createElement('div'); tgtEl.id = 'lookTgt';
document.getElementById('viewer').append(aimEl, tgtEl);
function lookAim(st, ang, dist) {
  aimEl.style.display = tgtEl.style.display = st ? 'block' : 'none'; if (!st) return;
  const k = Math.min(1, (G.lookT || 0) / 2), fg = aimEl.querySelector('.fg');
  fg.style.strokeDashoffset = String(276.5 * (1 - k));
  aimEl.querySelector('span').textContent = G.fog >= 0.5 ? 'Clean the scope first' : dist >= 11.5 ? 'Move closer' : ang >= 0.22 ? 'Centre the target' : 'Hold steady';
  aimEl.classList.toggle('on', ang < 0.22 && dist < 11.5);
  if (!G.beginner) { tgtEl.style.display = 'none'; return; }
  const v = VA(st.look).project(camera), W = innerWidth, H = innerHeight;
  const behind = v.z > 1; let x = (v.x * 0.5 + 0.5) * W, y = (-v.y * 0.5 + 0.5) * H;
  if (behind) { x = W - x; y = H - y; }
  const inside = !behind && x > 40 && x < W - 40 && y > 40 && y < H - 40;
  if (!inside) { const cx = W / 2, cy = H / 2, a = Math.atan2(y - cy, x - cx), r = Math.min(W, H) * 0.42; x = cx + Math.cos(a) * r; y = cy + Math.sin(a) * r; tgtEl.style.setProperty('--rot', a + 'rad'); }
  tgtEl.classList.toggle('edge', !inside); tgtEl.style.left = x + 'px'; tgtEl.style.top = y + 'px';
}
window.__con = { get arms() { return arms; }, get piv() { return piv; }, get bleeds() { return bleeds; }, get G() { return G; }, jawMid, injury, pivotNear, set grasp(v) { grasp = v; }, get grasp() { return grasp; } };
