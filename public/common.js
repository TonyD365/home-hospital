// Networking, fullscreen and sound helpers shared by console and bedside.
export function connect(role, onMsg, onStatus) {
  let ws, closed = false;
  const api = {
    send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); },
    get open() { return ws && ws.readyState === 1; },
  };
  const go = () => {
    if (location.protocol === 'file:') { onStatus && onStatus(false); return; }
    ws = new WebSocket(`ws://${location.host}/ws`);
    ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', role })); onStatus && onStatus(true); };
    ws.onmessage = e => { try { onMsg(JSON.parse(e.data)); } catch (err) { console.error(err); } };
    ws.onclose = () => { onStatus && onStatus(false); if (!closed) setTimeout(go, 1500); };
  };
  go();
  return api;
}

export const isFullscreen = () =>
  !!(document.fullscreenElement || document.webkitFullscreenElement) ||
  matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isStandalone = () =>
  matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

export function goFullscreen(el = document.documentElement) {
  // desktop app: the native window toggles, so only ask when the window is not already full screen
  if (window.pywebview && window.pywebview.api) { if (screen.height - window.innerHeight > 4) window.pywebview.api.fullscreen(); return; }
  if (isFullscreen()) return;
  const f = el.requestFullscreen || el.webkitRequestFullscreen;
  if (!f) return;
  try { const r = f.call(el, { navigationUI: 'hide' }); if (r && r.catch) r.catch(() => {}); } catch (e) { /* ignore */ }
}
export function toggleFullscreen() {
  if (window.pywebview && window.pywebview.api) { window.pywebview.api.fullscreen(); return; }
  if (isFullscreen()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } else goFullscreen();
}
export function onFullscreenChange(cb) {
  document.addEventListener('fullscreenchange', cb);
  document.addEventListener('webkitfullscreenchange', cb);
}

// Stop swipes / pinches / double-tap from scrolling, zooming or pulling the page (which can drop fullscreen).
export function lockGestures() {
  const stop = e => { if (!e.target.closest || !e.target.closest('.allow-scroll')) e.preventDefault(); };
  document.addEventListener('touchmove', stop, { passive: false });
  document.addEventListener('touchstart', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick', 'contextmenu']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });
  let last = 0;
  document.addEventListener('touchend', e => { const n = Date.now(); if (n - last < 350) e.preventDefault(); last = n; }, { passive: false });
}

let ac;
export function beep(freq = 880, dur = 0.12, vol = 0.08, type = 'sine') {
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    if (ac.state === 'suspended') ac.resume();
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
  } catch (e) { /* no audio */ }
}
