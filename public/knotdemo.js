// Instrument-tie demonstration for the robotic console: what the instrument tips do (left)
// and what the fingers do on the trackpad (right), looping until closed.
import { tr } from './i18n.js?v=3';

export function showKnotDemo() {
  if (document.getElementById('knotDemo')) return;
  const ov = document.createElement('div'); ov.id = 'knotDemo';
  ov.innerHTML = `<div class="kd-card">
    <h3>${tr('Instrument tie: how to do it')}</h3>
    <div class="kd-row">
      <figure><canvas id="kdScope" width="420" height="300"></canvas><figcaption>${tr('Endoscope view')}</figcaption></figure>
      <figure><canvas id="kdPad" width="420" height="300"></canvas><figcaption>${tr('Your fingers on the trackpad')}</figcaption></figure>
    </div>
    <p class="kd-cap" id="kdCap"></p>
    <ol class="kd-steps">
      <li data-k="0">${tr('Bring both tips next to the last stitch, close but not touching. Then keep the left finger still.')}</li>
      <li data-k="1">${tr('Right finger draws two small circles: the Needle Driver tip goes round the grasper tip and wraps the thread twice.')}</li>
      <li data-k="2">${tr('Slide both fingers apart: the instruments pull the two ends of the thread and the knot tightens.')}</li>
    </ol>
    <button id="kdClose">${tr('Got it')}</button>
  </div>`;
  document.body.append(ov);
  const S = ov.querySelector('#kdScope').getContext('2d'), P = ov.querySelector('#kdPad').getContext('2d');
  let t0 = performance.now(), raf = 0;
  const close = () => { cancelAnimationFrame(raf); ov.remove(); };
  ov.querySelector('#kdClose').onclick = close;
  ov.addEventListener('pointerdown', e => { if (e.target === ov) close(); });

  // phases (seconds): 0–2.5 approach, 2.5–7.5 two circles, 7.5–9.5 pull apart, 9.5–11 hold
  const T = 11;
  const ease = x => x < 0 ? 0 : x > 1 ? 1 : x * x * (3 - 2 * x);
  function pose(t) {
    const stitch = { x: 210, y: 150 };
    let L = { x: 120, y: 230 }, R = { x: 320, y: 230 }, wraps = 0, phase = 0, tight = 0;
    const lEnd = { x: 185, y: 160 }, rStart = { x: 250, y: 150 };
    if (t < 2.5) { const k = ease(t / 2.5); L = lerp(L, lEnd, k); R = lerp(R, rStart, k); phase = 0; }
    else if (t < 7.5) {
      phase = 1; L = lEnd; const a = (t - 2.5) / 5 * Math.PI * 4; // two full turns
      R = { x: lEnd.x + Math.cos(a) * 65, y: lEnd.y - Math.sin(a) * 45 };
      wraps = Math.min(2, (t - 2.5) / 2.5);
    } else { phase = 2; wraps = 2; const k = ease((t - 7.5) / 2); tight = k; L = lerp(lEnd, { x: 90, y: 175 }, k); R = lerp(rStart, { x: 340, y: 140 }, k); }
    return { stitch, L, R, wraps, phase, tight };
  }
  const lerp = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });

  function tool(g, tip, from, col, jaw) {
    const ang = Math.atan2(tip.y - from.y, tip.x - from.x);
    g.save(); g.translate(tip.x, tip.y); g.rotate(ang);
    g.fillStyle = '#1c1f22'; g.fillRect(-260, -11, 232, 22);                 // shaft
    g.fillStyle = col; g.fillRect(-60, -11, 9, 22);                          // colour band
    g.fillStyle = '#8e969c'; g.fillRect(-28, -8, 14, 16);                    // wrist
    g.fillStyle = '#c9cfd3';
    g.beginPath(); g.moveTo(-14, -2); g.lineTo(6, -2 - jaw); g.lineTo(6, -jaw + 1); g.lineTo(-14, 2); g.fill();
    g.beginPath(); g.moveTo(-14, 2); g.lineTo(6, 2 + jaw); g.lineTo(6, jaw - 1); g.lineTo(-14, -2); g.fill();
    g.restore();
  }

  function drawScope(p) {
    const g = S; g.clearRect(0, 0, 420, 300);
    const bg = g.createRadialGradient(210, 140, 30, 210, 150, 260); bg.addColorStop(0, '#d98a7c'); bg.addColorStop(1, '#5a2420');
    g.fillStyle = bg; g.fillRect(0, 0, 420, 300);
    // peritoneal flap edges and the stitches already tied
    g.strokeStyle = 'rgba(255,225,210,.7)'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(20, 145); g.quadraticCurveTo(210, 128, 400, 145); g.stroke();
    g.beginPath(); g.moveTo(20, 160); g.quadraticCurveTo(210, 175, 400, 160); g.stroke();
    g.strokeStyle = '#6b4cff'; g.lineWidth = 2.5;
    for (const x of [60, 110, 160]) { g.beginPath(); g.moveTo(x, 138); g.lineTo(x + 8, 166); g.stroke(); }
    // thread: from the last stitch to the needle driver, with wraps around the grasper
    const st = p.stitch;
    g.strokeStyle = '#7b5cff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(st.x, st.y - 12); g.lineTo(st.x + 6, st.y + 14); g.stroke();
    // short tail held by the grasper
    g.beginPath(); g.moveTo(st.x - 2, st.y - 10); g.lineTo(p.L.x + 2, p.L.y - 2); g.stroke();
    // wraps drawn as coils around the grasper tip
    const coils = Math.floor(p.wraps * 8);
    for (let i = 0; i < coils; i++) { const a = i / 8 * Math.PI * 2; g.beginPath(); g.ellipse(p.L.x - 18 + (i % 8) * 0.6, p.L.y + 4, 12, 7, 0.5, a, a + Math.PI / 4); g.stroke(); }
    // long end to the needle driver (gets shorter as the knot tightens)
    g.beginPath(); g.moveTo(st.x + 6, st.y - 10); g.quadraticCurveTo((st.x + p.R.x) / 2, st.y - 40 * (1 - p.tight), p.R.x - 4, p.R.y - 2); g.stroke();
    if (p.tight > 0.6) { g.fillStyle = '#5b3cc4'; g.beginPath(); g.arc(st.x + 2, st.y, 4 + 3 * p.tight, 0, 7); g.fill(); }
    tool(g, p.L, { x: -40, y: 330 }, '#3ccf8e', 3);
    tool(g, p.R, { x: 460, y: 330 }, '#f2c94c', p.phase === 2 ? 2 : 4);
    // needle in the driver
    g.strokeStyle = '#dfe4e8'; g.lineWidth = 2; g.beginPath(); g.arc(p.R.x + 10, p.R.y, 9, Math.PI, Math.PI * 1.9); g.stroke();
    // labels
    g.font = '13px system-ui'; g.fillStyle = '#fff';
    g.fillText(tr('Grasper (left)'), 14, 286); g.textAlign = 'right'; g.fillText(tr('Needle Driver (right)'), 406, 286); g.textAlign = 'left';
    if (p.phase === 1) { g.strokeStyle = 'rgba(242,201,76,.8)'; g.setLineDash([5, 5]); g.beginPath(); g.ellipse(185, 160, 65, 45, 0, 0, 7); g.stroke(); g.setLineDash([]); }
  }

  function drawPad(p) {
    const g = P; g.clearRect(0, 0, 420, 300);
    g.fillStyle = '#2b2f33'; roundRect(g, 10, 10, 400, 280, 18); g.fill();
    g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(10, 110); g.lineTo(410, 110); g.moveTo(210, 110); g.lineTo(210, 290); g.stroke();
    g.font = '12px system-ui'; g.fillStyle = 'rgba(255,255,255,.5)';
    g.fillText(tr('ARM 1 · left hand'), 24, 278); g.textAlign = 'right'; g.fillText(tr('ARM 2 · right hand'), 396, 278); g.textAlign = 'left';
    // finger positions mapped from the tool motion (relative to where each finger rests)
    const lf = { x: 110 + (p.L.x - 185) * 0.45, y: 200 + (p.L.y - 160) * 0.45 };
    const rf = { x: 310 + (p.R.x - 250) * 0.45, y: 200 + (p.R.y - 150) * 0.45 };
    if (p.phase === 1) { g.strokeStyle = 'rgba(242,201,76,.7)'; g.setLineDash([4, 4]); g.beginPath(); g.ellipse(310 + (185 - 250) * 0.45, 200 + 10 * 0.45, 29, 20, 0, 0, 7); g.stroke(); g.setLineDash([]); }
    finger(g, lf, '#3ccf8e', p.phase === 1 ? tr('still') : '');
    finger(g, rf, '#f2c94c', p.phase === 1 ? `${tr('circle')} ${Math.min(2, Math.floor(p.wraps) + 1)}/2` : '');
    if (p.phase === 2) { g.fillStyle = '#fff'; g.font = '22px system-ui'; g.fillText('←', lf.x - 46, lf.y + 7); g.fillText('→', rf.x + 26, rf.y + 7); }
  }
  function finger(g, f, col, label) {
    g.fillStyle = col + '55'; g.beginPath(); g.arc(f.x, f.y, 22, 0, 7); g.fill();
    g.fillStyle = col; g.beginPath(); g.arc(f.x, f.y, 11, 0, 7); g.fill();
    if (label) { g.fillStyle = '#fff'; g.font = '12px system-ui'; g.textAlign = 'center'; g.fillText(label, f.x, f.y - 30); g.textAlign = 'left'; }
  }
  function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

  const caps = [tr('1 · Bring the tips together'), tr('2 · Wrap twice'), tr('3 · Pull apart: knot tight')];
  function frame(now) {
    const t = ((now - t0) / 1000) % T, p = pose(t);
    drawScope(p); drawPad(p);
    ov.querySelector('#kdCap').textContent = t > 9.5 ? tr('Knot tied ✓') : caps[p.phase];
    ov.querySelectorAll('.kd-steps li').forEach(li => li.classList.toggle('on', +li.dataset.k === p.phase));
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);
}
