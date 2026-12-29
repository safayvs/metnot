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
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(3500) });
      if (!r.ok) throw new Error(`RASAT ${r.status}`);
      return parseRasat(await r.text(), part);
    };
    const hedged = () => {
      let done = false;
      const a = one().then((o) => { done = true; return o; });
      const b = new Promise((res) => setTimeout(res, 1500)).then(() => (done ? a : one())); // a failure of `a` still lets b run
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
  const r = await fetch(`${AWC}/${path}?ids=${ids.join(',')}&format=json${extra}`, { headers: UA, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`AWC ${r.status}`);
  const text = await r.text(); // 204/empty body when no data
  return text ? JSON.parse(text) : [];
}

export async function fromAwc(ids, hours = 0) {
  const [mRes, tRes] = await Promise.allSettled([awc('metar', ids, `&hours=${hours || 3}`), awc('taf', ids)]);
  if (mRes.status === 'rejected' && tRes.status === 'rejected') throw mRes.reason;
  const out = empty(ids, 'aviationweather.gov');
  if (mRes.status === 'fulfilled') for (const m of mRes.value) out[m.icaoId]?.metar.push(m.rawOb);
  if (tRes.status === 'fulfilled') for (const t of tRes.value) out[t.icaoId]?.taf.push(t.rawTAF);
  return out;
}

const TGFTP = 'https://tgftp.nws.noaa.gov/data';
const stripDateLine = (t) => t.replace(/^\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}\r?\n/, '').replace(/\s+/g, ' ').trim();
async function tgftpOne(url, norm) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(2500) });
  if (!r.ok) return null;
  const s = norm(stripDateLine(await r.text()));
  return s || null;
}

export async function fromTgftp(ids, { needMetar = ids, needTaf = ids } = {}) {
  const mSet = new Set(needMetar.slice(0, 10));
  const tSet = new Set(needTaf.slice(0, 10));
  const out = empty(ids, 'NOAA TGFTP');
  await Promise.all([...new Set([...mSet, ...tSet])].map(async (id) => {
    const [m, t] = await Promise.all([
      mSet.has(id) ? tgftpOne(`${TGFTP}/observations/metar/stations/${id}.TXT`, (s) => (/^(METAR|SPECI)\b/.test(s) ? s : `METAR ${s}`)).catch(() => null) : null,
      tSet.has(id) ? tgftpOne(`${TGFTP}/forecasts/taf/stations/${id}.TXT`, (s) => s.replace(/^(?:TAF\s+)+/i, 'TAF ')).catch(() => null) : null,
    ]);
    if (m) out[id].metar.push(m);
    if (t) out[id].taf.push(t);
  }));
  return out;
}

const safeSource = (fn, ids, hours) =>
  ids.length
    ? fn(ids, hours).catch((e) => Object.fromEntries(ids.map((i) => [i, { metar: [], taf: [], error: String(e.message || e) }])))
    : {};

// Fetch all requested stations:
// 1. LT** tries MGM RASAT and AWC in parallel.
// 2. If every LT** station already has a METAR from AWC, wait at most 2.5s for RASAT (fast path);
//    if any LT** station is missing a METAR from AWC (military fields like LTAD/LTAB/LTAE/LTBI), wait up to 10s for RASAT.
// 3. NOAA TGFTP is only queried if AWC itself failed/errored.
export async function fetchStations(ids, hours = 0, { rasat = fromRasat, awcFn = fromAwc, tgftpFn = fromTgftp, rasatTimeoutMs = 3000, rasatFastMs = 1500 } = {}) {
  const tr = ids.filter((i) => i.startsWith('LT'));
  const rasatP = tr.length ? safeSource(rasat, tr, hours) : Promise.resolve({});
  const awcRes = await safeSource(awcFn, ids, hours);
  const needRasatLong = tr.some((id) => !awcRes[id]?.metar?.length);
  const waitMs = needRasatLong ? rasatTimeoutMs : rasatFastMs;
  const trRes = tr.length
    ? await Promise.race([
        rasatP,
        new Promise((res) => setTimeout(() => res(Object.fromEntries(tr.map((i) => [i, { metar: [], taf: [], error: 'RASAT timeout' }]))), waitMs)),
      ])
    : {};
  const out = empty(ids, 'aviationweather.gov');
  for (const id of ids) {
    const r = trRes[id];
    const a = awcRes[id];
    const metar = r?.metar?.length ? r.metar : (a?.metar?.length ? a.metar : []);
    const taf = r?.taf?.length ? r.taf : (a?.taf?.length ? a.taf : []);
    const srcs = new Set();
    if (r?.metar?.length || r?.taf?.length) srcs.add(r.source || 'MGM RASAT');
    if ((!r?.metar?.length && a?.metar?.length) || (!r?.taf?.length && a?.taf?.length)) srcs.add(a.source || 'aviationweather.gov');
    out[id] = { metar, taf, source: [...srcs].join(' + ') || (a?.source || r?.source || 'aviationweather.gov') };
    if (!metar.length && !taf.length && (r?.error || a?.error)) out[id].error = a?.error || r?.error;
  }
  const awcFailed = ids.some((id) => awcRes[id]?.error);
  const needMetar = awcFailed ? ids.filter((id) => !out[id].metar.length) : [];
  const needTaf = awcFailed ? ids.filter((id) => !out[id].taf.length) : [];
  if (needMetar.length || needTaf.length) {
    const tg = await tgftpFn(ids, { needMetar, needTaf }).catch(() => ({}));
    for (const id of ids) {
      const t = tg[id];
      if (!t) continue;
      let used = false;
      if (!out[id].metar.length && t.metar?.length) { out[id].metar = t.metar; used = true; }
      if (!out[id].taf.length && t.taf?.length) { out[id].taf = t.taf; used = true; }
      if (used) {
        delete out[id].error;
        out[id].source = (out[id].metar.length && out[id].taf.length && out[id].source !== 'aviationweather.gov' && out[id].source !== 'MGM RASAT')
          ? out[id].source
          : (out[id].source && (out[id].metar.length > (t.metar?.length || 0) || out[id].taf.length > (t.taf?.length || 0))
            ? `${out[id].source} + NOAA TGFTP`
            : 'NOAA TGFTP');
      }
    }
  }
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
  const r = await fetch('https://aviationweather.gov/api/data/isigmet?format=json', { headers: { 'User-Agent': 'metnot/0.1' }, signal: AbortSignal.timeout(10000) });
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
