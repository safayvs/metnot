import { html, raw, hhmmZ } from './tpl.js';
import { obsDate, decodeMetar, ceiling, units } from './wx.js';

// "Last N hours" card: five small line charts drawn as inline SVG.
export function chartsBlock(metars, now) {
  const pts = metars.map((m) => ({ t: obsDate(m, now), d: decodeMetar(m) })).filter((p) => p.t).sort((a, b) => a.t - b.t);
  if (pts.length < 3) return '';
  const t0 = +pts[0].t, span = Math.max(+pts.at(-1).t - t0, 3600000);
  const fSp = { kt: 1, kmh: 1.852, ms: 0.5144 }[units.speed], fAl = units.alt === 'm' ? 0.3048 : 1, fPr = units.press === 'inHg' ? 0.02953 : 1;
  const num = (v, dec) => v.toLocaleString('tr-TR', { maximumFractionDigits: dec });
  const chart = (title, unit, series, dec = 0, o = {}) => {
    const all = series.flatMap((s) => pts.map((p) => s.f(p.d)).filter((v) => v != null));
    if (all.length < 2) return '';
    const [mn, mx_] = [Math.min(...all), Math.max(...all)];
    const pad = (mx_ - mn || 1) * 0.15;
    let [lo, hi] = [o.lo ?? mn - pad, mx_ + pad];
    if (o.hi != null) hi = Math.max(hi, o.hi);
    if (hi - lo < (o.min || 0)) { const e = (o.min - (hi - lo)) / 2; lo = o.lo ?? lo - e; hi = o.lo != null ? o.lo + o.min : hi + e; } // keep tiny wobbles (±1 hPa) from looking dramatic
    const X = (t) => (4 + ((t - t0) / span) * 292).toFixed(1), Y = (v) => (76 - ((v - lo) / (hi - lo)) * 66).toFixed(1);
    const lines = series.map((s, k) => {
      let path = '', up = false, dots = '';
      for (const p of pts) {
        const v = s.f(p.d);
        if (v == null) { up = false; continue; }
        path += `${up ? 'L' : 'M'}${X(p.t)} ${Y(v)}`;
        up = true;
        dots += `<circle cx="${X(p.t)}" cy="${Y(v)}" r="2"/>`;
      }
      return `<g class="ch-s${k}"><path d="${path}"/>${dots}</g>`;
    }).join('');
    const last = series[0].f(pts.at(-1).d);
    return html`<div class="chart"><div class="chart-head"><b>${title}</b><span class="mono">${last != null ? `${num(last, dec)} ${unit}` : '—'}</span></div>
      <svg viewBox="0 0 300 96" role="img" aria-label="${title}: ${num(mn, dec)} ile ${num(mx_, dec)} ${unit} arası">
        <line x1="4" x2="296" y1="${Y(mn)}" y2="${Y(mn)}" class="ch-g"/><line x1="4" x2="296" y1="${Y(mx_)}" y2="${Y(mx_)}" class="ch-g"/>
        ${raw(lines)}<text x="5" y="${+Y(mx_) - 3}" class="ch-t">${num(mx_, dec)}</text>${mn < mx_ ? raw(`<text x="5" y="${+Y(mn) + 11}" class="ch-t">${num(mn, dec)}</text>`) : ''}
        <text x="4" y="94" class="ch-t">${hhmmZ(pts[0].t)}</text><text x="296" y="94" class="ch-t" text-anchor="end">${hhmmZ(pts.at(-1).t)}</text></svg></div>`;
  };
  const cap = 6000; // no ceiling reported: plot at a fixed "open sky" level so the line stays continuous
  return html`<section class="card" data-fold="closed">
    <div class="card-head"><h2>Son ${Math.max(1, Math.round(span / 3600000))} saatin grafiği</h2><span class="muted small">${pts.length} rasat</span></div>
    <div class="charts">
      ${chart('Rüzgâr', { kt: 'kt', kmh: 'km/sa', ms: 'm/s' }[units.speed], [{ f: (d) => (d.wind?.spd != null ? d.wind.spd * fSp : null) }, { f: (d) => (d.wind?.gust != null ? d.wind.gust * fSp : null) }], 0, { lo: 0, hi: 15 * fSp })}
      ${chart('Görüş', 'km', [{ f: (d) => (d.cavok ? 10 : d.vis != null ? Math.min(d.vis, 10000) / 1000 : null) }], 1, { lo: 0, hi: 10 })}
      ${chart('Tavan', units.alt === 'm' ? 'm' : 'ft', [{ f: (d) => Math.min(d.cavok ? cap : (ceiling(d) ?? cap), cap) * fAl }], 0, { lo: 0, hi: cap * fAl })}
      ${chart('Sıcaklık / çiy', '°C', [{ f: (d) => d.temp ?? null }, { f: (d) => d.dewp ?? null }], 0, { min: 6 })}
      ${chart('QNH', units.press, [{ f: (d) => (d.qnh != null ? d.qnh * fPr : null) }], units.press === 'inHg' ? 2 : 0, { min: 6 * fPr })}
    </div>
    <p class="muted small">Rüzgârda kesikli çizgi hamle, sıcaklıkta çiy noktasıdır. Tavan grafiğinde 6.000 ft üstü ve tavansız durumlar üst sınıra çizilir.</p>
  </section>`;
}
