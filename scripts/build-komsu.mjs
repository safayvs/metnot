// Neighbour-country outlines for the map background, from Natural Earth 50m admin-0 (public domain).
// Usage: node scripts/build-komsu.mjs <ne_50m_admin_0_countries.geojson>  ->  web/tr-komsu.js
// Same projection as tr-iller.js (web/mapkit.js MAP); everything is clipped to the pannable area (MAP + PAD).
import { readFileSync, writeFileSync } from 'node:fs';
import { MAP, PAD } from '../web/mapkit.js';

const src = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const X = (lon) => (lon - MAP.lon0) * MAP.k;
const Y = (lat) => (MAP.lat1 - lat) * 60;
const box = { x0: -PAD.x - 40, y0: -PAD.y - 40, x1: MAP.w + PAD.x + 40, y1: MAP.h + PAD.y + 40 };

// Sutherland-Hodgman against the (convex) box.
function clip(ring) {
  const edges = [
    [(p) => p[0] >= box.x0, (a, b) => [box.x0, a[1] + ((b[1] - a[1]) * (box.x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= box.x1, (a, b) => [box.x1, a[1] + ((b[1] - a[1]) * (box.x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= box.y0, (a, b) => [a[0] + ((b[0] - a[0]) * (box.y0 - a[1])) / (b[1] - a[1]), box.y0]],
    [(p) => p[1] <= box.y1, (a, b) => [a[0] + ((b[0] - a[0]) * (box.y1 - a[1])) / (b[1] - a[1]), box.y1]],
  ];
  let out = ring;
  for (const [inside, cut] of edges) {
    const inp = out; out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[i], b = inp[(i + 1) % inp.length];
      if (inside(b)) { if (!inside(a)) out.push(cut(a, b)); out.push(b); } else if (inside(a)) out.push(cut(a, b));
    }
    if (!out.length) return [];
  }
  return out;
}
// Douglas-Peucker
function dp(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts.at(-1)];
  let dmax = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
    if (d > dmax) { dmax = d; idx = i; }
  }
  return dmax > eps ? [...dp(pts.slice(0, idx + 1), eps).slice(0, -1), ...dp(pts.slice(idx), eps)] : [a, b];
}

const out = [];
for (const f of src.features) {
  const p = f.properties;
  if (p.ADM0_A3 === 'TUR' || p.SOV_A3 === 'TUR') continue; // the provinces cover Turkey
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  let d = '', sx = 0, sy = 0, n = 0;
  for (const poly of polys) {
    const ring = poly[0].map(([lo, la]) => [X(lo), Y(la)]); // outer ring only; lakes do not matter here
    const c = clip(ring);
    if (c.length < 3) continue;
    const s = dp(c, 0.6);
    if (s.length < 3) continue;
    d += `M${s.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
    for (const [x, y] of s) if (x > 0 && x < MAP.w && y > 0 && y < MAP.h) { sx += x; sy += y; n++; }
  }
  if (!d) continue;
  const name = p.NAME_TR || p.NAME;
  // label: mean of the outline points inside the Turkey frame, else the clipped bbox centre
  let lx, ly;
  if (n > 3) { lx = sx / n; ly = sy / n; } else { const nums = [...d.matchAll(/(-?\d+\.?\d*) (-?\d+\.?\d*)/g)]; lx = nums.reduce((a, m) => a + +m[1], 0) / nums.length; ly = nums.reduce((a, m) => a + +m[2], 0) / nums.length; }
  out.push([name, d, +lx.toFixed(0), +ly.toFixed(0)]);
}
const js = `// Komsu ulkeler (Natural Earth 50m, kamu malı), Douglas-Peucker; harita (mapkit MAP) koordinatlarinda. Uretim: scripts/build-komsu.mjs\nexport const KOMSU = ${JSON.stringify(out)};\n`;
writeFileSync(new URL('../web/tr-komsu.js', import.meta.url), js);
console.log(out.length, 'countries,', (js.length / 1024).toFixed(1), 'KB');
