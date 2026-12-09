import { pushRoute, runPush } from './push.js';
import { inReportWindow } from '../web/wx.js';
import { fromRasat, fromAwc, airportsFromAwc, sigmetsFromAwc, gametFromRasat, GAMET_ISSUERS } from './sources.js';

// Seconds a cached answer counts as fresh: one upstream hit per id-set per 5 min keeps load on MGM low, but around the
// :20/:50 report times (see inReportWindow) it is 1 min so a new METAR shows up within a minute of its release.
const ttlNow = () => (inReportWindow() ? 60 : 300);
const MAX_IDS = 20;

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });

// One failing source must not blank out the other: mark its stations with an error instead.
const safe = (fn, ids, hours) =>
  ids.length
    ? fn(ids, hours).catch((e) => Object.fromEntries(ids.map((i) => [i, { metar: [], taf: [], error: String(e.message || e) }])))
    : {};

function parseIds(url) {
  return [...new Set((url.searchParams.get('ids') || '').toUpperCase().split(','))]
    .map((s) => s.trim())
    .filter((s) => /^[A-Z0-9]{4}$/.test(s))
    .sort();
}

// Fresh for `ttl` seconds; for three times that, a stale copy is served at once while a new one is fetched
// in the background (so the first open after a quiet spell is not a wait for the slow upstream).
async function cached(url, ctx, ttl, build) {
  const key = new Request(url);
  const store = async () => {
    const { body, ok } = await build();
    const res = json(body, 200, { 'Cache-Control': ok ? `public, max-age=${ttl * 3}` : 'no-store', 'X-Fetched': String(Date.now()) });
    if (ok) await caches.default.put(key, res.clone());
    return res;
  };
  const hit = await caches.default.match(key);
  if (hit) {
    if (Date.now() - Number(hit.headers.get('X-Fetched') || 0) > ttl * 1000) ctx.waitUntil(store().catch(() => {}));
    return hit;
  }
  return store();
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const ids = parseIds(url);
    const route = url.pathname;
    if (route.startsWith('/api/push/')) return pushRoute(req, env, url);
    if (route === '/api/sigmet') {
      return cached(`${url.origin}/api/sigmet`, ctx, 300, async () => ({ body: { fetchedAt: new Date().toISOString(), sigmets: await sigmetsFromAwc() }, ok: true }));
    }
    if (route === '/api/gamet') {
      const lt = ids.length ? ids.filter((i) => i.startsWith('LT')).slice(0, 10) : GAMET_ISSUERS; // no ids: every issuer
      if (!lt.length) return json({ error: 'LT ile başlayan ids gerekli' }, 400);
      return cached(`${url.origin}/api/gamet?v=2&ids=${lt}`, ctx, 900, async () => ({ body: { fetchedAt: new Date().toISOString(), gamet: await gametFromRasat(lt) }, ok: true }));
    }
    if (route !== '/api/wx' && route !== '/api/airport') return new Response('Not found', { status: 404 });
    if (!ids.length) return json({ error: 'ids parametresi gerekli (örn. ?ids=LTAD,LTBA)' }, 400);
    if (ids.length > MAX_IDS) return json({ error: `En fazla ${MAX_IDS} meydan` }, 400);

    if (route === '/api/airport') {
      // Runways/frequencies change rarely: a day of cache is plenty.
      return cached(`${url.origin}/api/airport?ids=${ids}`, ctx, 86400, async () => ({ body: await airportsFromAwc(ids), ok: true }));
    }

    const hours = Math.min(Math.max(parseInt(url.searchParams.get('hours')) || 0, 0), 24);
    return cached(`${url.origin}/api/wx?ids=${ids}&hours=${hours}`, ctx, ttlNow(), async () => {
      const [tr, other] = await Promise.all([
        safe(fromRasat, ids.filter((i) => i.startsWith('LT')), hours),
        safe(fromAwc, ids.filter((i) => !i.startsWith('LT')), hours),
      ]);
      const stations = { ...tr, ...other };
      let fell = false;
      // RASAT hiccups (timeouts, empty pages): serve each station's last good answer, marked stale, instead of an error.
      await Promise.all(Object.entries(stations).map(async ([id, s]) => {
        const k = new Request(`${url.origin}/last/${id}/${hours}`);
        if (!s.error && (s.metar.length || s.taf.length)) {
          ctx.waitUntil(caches.default.put(k, json({ metar: s.metar, taf: s.taf, source: s.source, at: Date.now() }, 200, { 'Cache-Control': 'public, max-age=86400' })).catch(() => {}));
        } else if (id.startsWith('LT')) {
          const last = await caches.default.match(k).then((r) => r?.json()).catch(() => null);
          if (last) { stations[id] = { metar: last.metar, taf: last.taf, source: last.source, stale: true, staleAt: new Date(last.at).toISOString() }; if (s.error) fell = true; } // an empty answer without an error (a night-silent military field) is normal and stays cacheable
        }
      }));
      // An answer with no report at all is more likely a hiccup upstream than the truth: do not cache it.
      const any = Object.values(stations).some((s) => s.metar.length || s.taf.length);
      return { body: { fetchedAt: new Date().toISOString(), stations }, ok: any && !fell && !Object.values(stations).some((s) => s.error) };
    });
  },
  // Cron runs every minute; outside the report windows only every 5th minute does the work.
  async scheduled(event, env, ctx) {
    const at = new Date(event.scheduledTime);
    if (env.SUBS && (inReportWindow(at) || at.getUTCMinutes() % 5 === 0)) ctx.waitUntil(runPush(env));
  },
};
