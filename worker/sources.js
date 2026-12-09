// Upstream sources. Turkish (LT**) stations come from MGM RASAT, which also has military fields
// (LTAD, LTAB, LTAE, LTBI...) that aviationweather.gov lacks; everything else from aviationweather.gov.

const RASAT = 'https://rasat.mgm.gov.tr/result';
const AWC = 'https://aviationweather.gov/api/data';
const UA = { 'User-Agent': 'metnot/0.1' };

const empty = (ids, source) => Object.fromEntries(ids.map((i) => [i, { metar: [], taf: [], source }]));

// RASAT has no API: the page is server-rendered HTML with the raw reports inside (once in the
// markup, again in the Next.js payload), so pull the report strings out and dedupe.
const REPORT = /\b(METAR|SPECI|TAF)(?: COR| AMD)? (LT[A-Z]{2}) \d{6}Z[^<"\\]*/g;

export function parseRasat(html, ids) {
  const out = empty(ids, 'MGM RASAT');
  const seen = new Set();
  for (const m of html.matchAll(REPORT)) {
    const raw = m[0].replace(/\s+/g, ' ').trim();
    if (seen.has(raw) || !out[m[2]]) continue;
    seen.add(raw);
    out[m[2]][m[1] === 'TAF' ? 'taf' : 'metar'].push(raw);
  }
  return out;
}

// RASAT silently returns at most 10 stations per request (a longer list just loses the rest, so
// stations look as if they had no METAR), so ask in chunks of 10.
export const RASAT_CHUNK = 10;
export async function fromRasat(ids, hours = 0) {
  const chunks = [];
  for (let i = 0; i < ids.length; i += RASAT_CHUNK) chunks.push(ids.slice(i, i + RASAT_CHUNK));
  const parts = await Promise.all(chunks.map(async (part) => {
    const q = part.map((i) => `stations=${i}`).join('&');
    // RASAT sometimes answers 200 with an empty page, or takes 5-15 s: a second identical request starts after 5 s
    // (first success wins, 20 s cap), and an empty page is retried once before believing "no reports".
    const url = `${RASAT}?${q}&obsType=1&obsType=2&hours=${hours}`;
    const one = async () => {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error(`RASAT ${r.status}`);
      return parseRasat(await r.text(), part);
    };
    const hedged = () => {
      let done = false;
      const a = one().then((o) => { done = true; return o; });
      const b = new Promise((res) => setTimeout(res, 5000)).then(() => (done ? a : one())); // a failure of `a` still lets b run
      return Promise.any([a, b]).catch((e) => { throw e.errors?.[0] || e; });
    };
    const out = await hedged();
    if (Object.values(out).some((s) => s.metar.length || s.taf.length)) return out;
    return hedged();
  }));
  return Object.assign({}, ...parts);
}

// GAMET (low-level area forecast, below FL150) is a RASAT product too (obsType=3). A few aerodromes issue one for their
// FIR sub-area (e.g. "LTAB- LTAA ANKARA FIR/A1"); the text is keyed by the issuing aerodrome.
export function parseGamet(html, ids) {
  const out = Object.fromEntries(ids.map((i) => [i, []]));
  // Only the rendered markup: the Next.js payload after it repeats every report in an escaped form.
  const page = html.split('self.__next_f')[0];
  for (const m of page.matchAll(/<pre>((?:LT[A-Z]{2} \d{6}\s+)?VALID \d{6}\/\d{6}\s+[^<]*)<\/pre>/g)) {
    // `raw` keeps RASAT's own line breaks and column alignment; `text` is the same on one line, for decoding.
    const raw = m[1].replace(/^LT[A-Z]{2} \d{6}\s+/, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+$/, '').replace(/=$/, '');
    const text = raw.replace(/\s+/g, ' ');
    const h = text.match(/^VALID (\d{6})\/(\d{6}) (LT[A-Z]{2})- (LT[A-Z]{2} [A-Z ]*?FIR(?:\/[A-Z0-9]+)?)/);
    if (!h || !out[h[3]] || out[h[3]].some((g) => g.text === text)) continue;
    out[h[3]].push({ from: h[1], to: h[2], area: h[4], text, raw });
  }
  return out;
}

// The aerodromes that issue a GAMET for their FIR sub-area (A1–A6 Ankara FIR, B1–B2 İstanbul FIR).
export const GAMET_ISSUERS = 'LTAB LTAN LTAP LTAT LTCC LTCE LTBJ LTBF'.split(' ');
export async function gametFromRasat(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += RASAT_CHUNK) {
    const part = ids.slice(i, i + RASAT_CHUNK);
    const r = await fetch(`${RASAT}?${part.map((x) => `stations=${x}`).join('&')}&obsType=3&hours=0`, { headers: UA, signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw new Error(`RASAT ${r.status}`);
    Object.assign(out, parseGamet(await r.text(), part));
  }
  return out;
}

async function awc(path, ids, extra = '') {
  const r = await fetch(`${AWC}/${path}?ids=${ids.join(',')}&format=json${extra}`, { headers: UA });
  if (!r.ok) throw new Error(`AWC ${r.status}`);
  const text = await r.text(); // 204/empty body when no data
  return text ? JSON.parse(text) : [];
}

export async function fromAwc(ids, hours = 0) {
  const [metars, tafs] = await Promise.all([awc('metar', ids, `&hours=${hours || 3}`), awc('taf', ids)]);
  const out = empty(ids, 'aviationweather.gov');
  for (const m of metars) out[m.icaoId]?.metar.push(m.rawOb);
  for (const t of tafs) out[t.icaoId]?.taf.push(t.rawTAF);
  return out;
}

// Same shape as web/stations.json entries.
export async function airportsFromAwc(ids) {
  const list = await awc('airport', ids);
  return Object.fromEntries(
    list.map((a) => [a.icaoId, {
      id: a.icaoId, iata: a.iataId || undefined, name: a.name, lat: a.lat, lon: a.lon,
      elev: a.elev != null ? Math.round(a.elev * 3.28084) : null, mil: a.owner === 'M' || undefined,
      rwy: a.runways?.map((r) => ({ id: r.id, dim: r.dimension, surf: r.surface, alignment: r.alignment })),
      freqs: a.freqs || undefined,
    }]),
  );
}

// Active international SIGMETs from AWC: those of the Turkish FIRs (Ankara, İstanbul) plus any other whose area
// touches the map view (a storm over Greece or the Black Sea is on the map too).
const TR_FIR = new Set(['LTAA', 'LTBB']);
const VIEW = { la0: 31, la1: 46, lo0: 21, lo1: 50 }; // the pannable map: Turkey frame plus mapkit PAD
export function touchesView(coords) {
  if (!coords?.length) return false;
  const la = coords.map((c) => c.lat);
  const lo = coords.map((c) => c.lon);
  return Math.max(...la) >= VIEW.la0 && Math.min(...la) <= VIEW.la1 && Math.max(...lo) >= VIEW.lo0 && Math.min(...lo) <= VIEW.lo1;
}
export async function sigmetsFromAwc() {
  const r = await fetch('https://aviationweather.gov/api/data/isigmet?format=json', { headers: { 'User-Agent': 'metnot/0.1' } });
  if (!r.ok) throw new Error(`AWC isigmet HTTP ${r.status}`);
  const text = await r.text();
  const all = text.trim() ? JSON.parse(text) : [];
  const now = Date.now() / 1000;
  return all
    .filter((s) => s.validTimeTo > now && (TR_FIR.has(s.firId) || touchesView(s.coords)))
    .map((s) => ({
      id: `${s.firId}-${s.seriesId}`, fir: s.firId, hazard: s.hazard, qualifier: s.qualifier, base: s.base, top: s.top,
      from: s.validTimeFrom, to: s.validTimeTo, dir: s.dir, spd: s.spd, chng: s.chng, raw: s.rawSigmet,
      coords: (s.coords || []).map((c) => [c.lat, c.lon]),
    }));
}
