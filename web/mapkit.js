// Map geometry (lon/lat → SVG user units; tr-iller.js is pre-projected with these constants) and pan/zoom.
export const MAP = { w: 910, h: 430, lon0: 25.5, lat1: 42.5, k: 60 * 0.777 };
export const PAD = { x: 200, y: 140 }; // how far the view may pan/zoom out beyond the Turkey frame (neighbour countries, SIGMETs outside Turkey)
const HOME = { x: -45, w: MAP.w + 90 }; // the opening view: Turkey with a margin, so the neighbours at the border show
export const mx = (lon) => ((lon - MAP.lon0) * MAP.k).toFixed(1);
export const my = (lat) => ((MAP.lat1 - lat) * 60).toFixed(1);
export const mpath = (pts) => `M${pts.map(([lo, la]) => `${mx(lo)} ${my(la)}`).join('L')}Z`;

// Wheel (with ctrl), pinch, drag and buttons by changing the SVG viewBox. Sets --inv (1/zoom) so markers keep their on-screen size.
export function createZoom(svg, resetBtn) {
  // The view follows the on-screen box: a phone gets a squarer map (see CSS), so the viewBox aspect is taken from it.
  const aspect = () => { const r = svg.getBoundingClientRect(); return r.width ? r.height / r.width : MAP.h / MAP.w; };
  let view = { x: HOME.x, y: 0, w: HOME.w, h: HOME.w * aspect() };
  view.y = (MAP.h - view.h) / 2;
  let gesturing = false, lastTap = null; // iOS gesture events; double-tap
  let dragged = false; // a pan just ended: the click that follows it must be ignored
  const ptr = new Map();
  let drag = null, lastDist = 0;
  const clamp = () => {
    view.x = Math.min(Math.max(view.x, -PAD.x), MAP.w + PAD.x - view.w);
    view.y = view.h >= MAP.h + 2 * PAD.y ? (MAP.h - view.h) / 2 : Math.min(Math.max(view.y, -PAD.y), MAP.h + PAD.y - view.h); // taller than the area: centred
  };
  const apply = () => {
    const z = HOME.w / view.w;
    svg.setAttribute('viewBox', `${view.x.toFixed(1)} ${view.y.toFixed(1)} ${view.w.toFixed(1)} ${view.h.toFixed(1)}`);
    svg.style.setProperty('--inv', (1 / z).toFixed(3));
    svg.dataset.zoom = z >= 2.2 ? 'near' : 'far'; // CSS shows province and ICAO labels when zoomed in
    svg.style.touchAction = Math.abs(z - 1) > 0.01 ? 'none' : 'pan-y'; // at 1× a one-finger swipe must still scroll the page
    resetBtn.hidden = Math.abs(z - 1) <= 0.01;
  };
  const toUser = (cx, cy) => {
    const r = svg.getBoundingClientRect();
    return [view.x + ((cx - r.left) / r.width) * view.w, view.y + ((cy - r.top) / r.height) * view.h];
  };
  const zoomAt = (f, ux, uy) => {
    const w = Math.min(MAP.w + 2 * PAD.x, Math.max(MAP.w / 10, view.w / f));
    const k = w / view.w;
    view = { x: ux - (ux - view.x) * k, y: uy - (uy - view.y) * k, w, h: w * aspect() };
    clamp();
    apply();
  };
  svg.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return; // plain wheel keeps scrolling the page; ctrl/pinch zooms
    e.preventDefault();
    zoomAt(Math.exp(-e.deltaY * 0.01), ...toUser(e.clientX, e.clientY));
  }, { passive: false });
  svg.addEventListener('pointerdown', (e) => {
    ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptr.size === 2) { const [a, b] = [...ptr.values()]; lastDist = Math.hypot(a[0] - b[0], a[1] - b[1]); drag = null; }
    else drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  });
  svg.addEventListener('pointermove', (e) => {
    if (!ptr.has(e.pointerId)) return;
    ptr.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptr.size === 2) {
      const [a, b] = [...ptr.values()];
      const dist = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (lastDist && !gesturing) zoomAt(dist / lastDist, ...toUser((a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
      lastDist = dist;
      dragged = true;
    } else if (drag && Math.abs(HOME.w / view.w - 1) > 0.01) {
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      if (!drag.moved) { drag.moved = true; svg.setPointerCapture(e.pointerId); }
      const r = svg.getBoundingClientRect();
      view.x = drag.vx - ((e.clientX - drag.x) / r.width) * view.w;
      view.y = drag.vy - ((e.clientY - drag.y) / r.height) * view.h;
      clamp();
      apply();
    }
  });
  const end = (e) => {
    ptr.delete(e.pointerId);
    if (e.type === 'pointerup' && e.pointerType === 'touch' && !drag?.moved && !dragged && ptr.size === 0) { // double-tap zooms in at the finger
      const now = Date.now();
      if (lastTap && now - lastTap.t < 300 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) { zoomAt(2, ...toUser(e.clientX, e.clientY)); lastTap = null; dragged = true; }
      else lastTap = { t: now, x: e.clientX, y: e.clientY };
    }
    lastDist = 0;
    if (drag?.moved || dragged) { dragged = true; setTimeout(() => { dragged = false; }, 60); }
    drag = null;
  };
  svg.addEventListener('keydown', (e) => { // keyboard: + - 0 and arrows
    const step = view.w * 0.15;
    const act = { '+': () => ctl.zoom(1.4), '=': () => ctl.zoom(1.4), '-': () => ctl.zoom(1 / 1.4), '0': () => ctl.reset(),
      ArrowLeft: () => pan(-step, 0), ArrowRight: () => pan(step, 0), ArrowUp: () => pan(0, -step), ArrowDown: () => pan(0, step) }[e.key];
    if (!act || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    act();
  });
  // Safari (iOS) turns a two-finger pinch into gesture events and may not deliver it as pointer moves
  let gs = 1;
  svg.addEventListener('gesturestart', (e) => { e.preventDefault(); gesturing = true; gs = 1; });
  svg.addEventListener('gesturechange', (e) => {
    e.preventDefault();
    const f = e.scale / gs; gs = e.scale;
    zoomAt(f, ...(e.clientX ? toUser(e.clientX, e.clientY) : [view.x + view.w / 2, view.y + view.h / 2]));
    dragged = true;
  });
  svg.addEventListener('gestureend', (e) => { e.preventDefault(); gesturing = false; setTimeout(() => { dragged = false; }, 60); });
  const refit = () => { if (!svg.isConnected) { removeEventListener('resize', refit); return; } view.h = view.w * aspect(); clamp(); apply(); };
  addEventListener('resize', refit);
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
  const pan = (dx, dy) => { view.x += dx; view.y += dy; clamp(); apply(); };
  clamp();
  apply();
  const ctl = {
    zoom: (f) => zoomAt(f, view.x + view.w / 2, view.y + view.h / 2),
    reset: () => { const h = HOME.w * aspect(); view = { x: HOME.x, y: (MAP.h - h) / 2, w: HOME.w, h }; clamp(); apply(); },
    focus: (x, y, f = 3) => { const w = HOME.w / f, h = w * aspect(); view = { x: x - w / 2, y: y - h / 2, w, h }; clamp(); apply(); },
    get dragged() { return dragged; },
  };
  return ctl;
}
