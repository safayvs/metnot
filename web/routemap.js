// Route map: the province outline, the route legs, SIGMET areas and the aerodromes (coloured by flight category),
// zoomed to the route with the same projection as the main map. Only ICAO codes (A-Z0-9) and numbers go into the markup.
import { ILLER } from './tr-iller.js';
import { MAP, mx, my, mpath } from './mapkit.js';

const px = (lon) => +mx(lon), py = (lat) => +my(lat);

// pts: [{id, lat, lon, cat, role}] in flight order (dep, via…, dst, then the alternate with role 'alt'); en: en-route stations [{id, lat, lon, cat}];
// sigs: [{id, hazard, coords:[[lat,lon]...], hit}]
export function routeMapSvg(pts, en, sigs) {
  const all = [...pts, ...en];
  const xs = all.map((p) => px(p.lon)), ys = all.map((p) => py(p.lat));
  let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const pad = Math.max(40, (x1 - x0) * 0.12, (y1 - y0) * 0.2);
  x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
  // keep a 2:1-ish frame so a north-south route is not a thin sliver
  const w = Math.max(x1 - x0, (y1 - y0) * 1.6), h = Math.max(y1 - y0, w / 2.2);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const vb = [cx - w / 2, cy - h / 2, w, h].map((n) => n.toFixed(1)).join(' ');
  const u = w / 900; // one "screen unit" in map units, so labels and dots keep their size
  const line = (a, b, cls) => `<line class="${cls}" x1="${px(a.lon)}" y1="${py(a.lat)}" x2="${px(b.lon)}" y2="${py(b.lat)}"/>`;
  const dot = (p, cls, r) => `<g transform="translate(${px(p.lon)} ${py(p.lat)})"><circle class="rp ${cls}" r="${(r * u).toFixed(2)}"/><text class="rl" y="${(-(r + 5) * u).toFixed(2)}" style="font-size:${(11 * u).toFixed(2)}px">${p.id}</text></g>`;
  const main = pts.filter((q) => q.role !== 'alt'), alt = pts.find((q) => q.role === 'alt');
  return `<svg id="rmap" viewBox="${vb}" role="img" aria-label="Rota haritası">
    <g class="iller">${ILLER.map(([, d]) => `<path class="il" d="${d}"/>`).join('')}</g>
    ${sigs.map((g) => `<path class="sigarea${g.hit ? ' hit' : ''}" d="${mpath(g.coords.map(([la, lo]) => [lo, la]))}"/>`).join('')}
    ${main.slice(1).map((q, i) => line(main[i], q, 'rleg')).join('')}${main.length && alt ? line(main[main.length - 1], alt, 'rleg alt') : ''}
    ${en.map((p) => dot(p, `C-${p.cat || 'NA'} en`, 4)).join('')}
    ${pts.map((p) => dot(p, `C-${p.cat || 'NA'}`, 7)).join('')}
  </svg>`;
}

