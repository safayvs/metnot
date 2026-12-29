import { pushRoute, runPush } from './push.js';
import { inReportWindow } from '../web/wx.js';
import { fetchStations, airportsFromAwc, sigmetsFromAwc, gametFromRasat, GAMET_ISSUERS } from './sources.js';

// Seconds a cached answer counts as fresh: one upstream hit per id-set per 5 min keeps load on MGM low, but around the
// :20/:50 report times (see inReportWindow) it is 1 min so a new METAR shows up within a minute of its release.
const ttlNow = () => (inReportWindow() ? 60 : 180);
const MAX_IDS = 20;

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });

function parseIds(url) {
  return [...new Set((url.searchParams.get('ids') || '').toUpperCase().split(','))]
    .map((s) => s.trim())
    .filter((s) => /^[A-Z0-9]{4}$/.test(s))
    .sort();
}

// Fresh for `ttl` seconds; once expired, fetch fresh data directly (falling back to the stale copy only on error).
// Passing ?fresh=1 bypasses the cache completely.
async function cached(url, ctx, ttl, build, fresh = false) {
  const key = new Request(url);
  const store = async () => {
    const { body, ok } = await build();
    const res = json(body, 200, { 'Cache-Control': ok ? `public, max-age=${ttl * 2}` : 'no-store', 'X-Fetched': String(Date.now()) });
    if (ok) await caches.default.put(key, res.clone());
    return { res, ok };
  };
  if (fresh) return (await store()).res;
  const hit = await caches.default.match(key);
  if (hit && Date.now() - Number(hit.headers.get('X-Fetched') || 0) <= ttl * 1000) return hit;
  try {
    const { res, ok } = await store();
    return ok || !hit ? res : hit;
  } catch (e) {
    if (hit) return hit;
    throw e;
  }
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === '/metnot') return Response.redirect(`${url.origin}/metnot/${url.search}`, 301);
    if (url.pathname.startsWith('/metnot/')) {
      url.pathname = url.pathname.slice('/metnot'.length) || '/';
      if (!url.pathname.startsWith('/api/') && env.ASSETS) return env.ASSETS.fetch(new Request(url, req));
    }
    const ids = parseIds(url);
    const route = url.pathname;
    const fresh = url.searchParams.get('fresh') === '1';
    if (route.startsWith('/api/push/')) return pushRoute(req, env, url);
    if (route === '/api/sigmet') {
      return cached(`${url.origin}/api/sigmet`, ctx, 300, async () => {
        const k = new Request(`${url.origin}/last/sigmet`);
        try {
          const sigmets = await sigmetsFromAwc();
          ctx.waitUntil(caches.default.put(k, json({ sigmets, at: Date.now() }, 200, { 'Cache-Control': 'public, max-age=86400' })).catch(() => {}));
          return { body: { fetchedAt: new Date().toISOString(), sigmets }, ok: true };
        } catch (e) {
          const last = await caches.default.match(k).then((r) => r?.json()).catch(() => null);
          if (last) {
            const now = Date.now() / 1000;
            return { body: { fetchedAt: new Date().toISOString(), sigmets: (last.sigmets || []).filter((s) => s.to > now), stale: true, staleAt: new Date(last.at).toISOString() }, ok: false };
          }
          throw e;
        }
      }, fresh);
    }
    if (route === '/api/ingest') {
      if (req.method !== 'POST') return json({ error: 'POST gerekli' }, 405);
      if (!env.SUBS) return json({ error: 'KV tanımlı değil' }, 503);
      if (!env.INGEST_TOKEN) return json({ error: 'INGEST_TOKEN tanımlı değil' }, 503);
      const auth = req.headers.get('Authorization') || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : (req.headers.get('X-Ingest-Token') || '').trim();
      if (!token || token !== env.INGEST_TOKEN) return json({ error: 'Yetkisiz' }, 401);
      let body;
      try { body = await req.json(); } catch { return json({ error: 'Geçersiz JSON' }, 400); }
      try {
        const now = Date.now();
        const stations = {};
        let count = 0;
        for (const [rawId, s] of Object.entries(body?.stations || {})) {
          const id = rawId.toUpperCase();
          if (!/^LT[A-Z]{2}$/.test(id)) continue;
          const metar = Array.isArray(s?.metar) ? s.metar.filter((x) => typeof x === 'string').slice(0, 20) : [];
          const taf = Array.isArray(s?.taf) ? s.taf.filter((x) => typeof x === 'string').slice(0, 10) : [];
          if (!metar.length && !taf.length) continue;
          count++;
          stations[id] = { metar, taf, source: 'MGM RASAT', at: now };
        }
        const hasGamet = !!(body?.gamet && typeof body.gamet === 'object' && Object.values(body.gamet).some((g) => Array.isArray(g) && g.length));
        const prev = await env.SUBS.get('rasat:ALL', 'json').catch(() => null);
        const merged = {
          at: now,
          stations: { ...(prev?.stations || {}), ...stations },
          gamet: hasGamet ? body.gamet : (prev?.gamet || {}),
        };
        await caches.default.put(new Request(`${url.origin}/__rasat_all`), json(merged, 200, { 'Cache-Control': 'public, max-age=86400' })).catch(() => {});
        const kvSaved = await env.SUBS.put('rasat:ALL', JSON.stringify(merged), { expirationTtl: 86400 }).then(() => true).catch(() => false);
        return json({ ok: true, count, gamet: hasGamet, kvSaved });
      } catch (e) {
        return json({ error: String(e?.message || e) }, 500);
      }
    }
    if (route === '/api/gamet') {
      const lt = ids.length ? ids.filter((i) => i.startsWith('LT')).slice(0, 10) : GAMET_ISSUERS; // no ids: every issuer
      if (!lt.length) return json({ error: 'LT ile başlayan ids gerekli' }, 400);
      return cached(`${url.origin}/api/gamet?v=2&ids=${lt}`, ctx, 300, async () => {
        const k = new Request(`${url.origin}/last/gamet/${lt}`);
        try {
          const gamet = await gametFromRasat(lt);
          if (Object.values(gamet).some((g) => g.length)) {
            ctx.waitUntil(caches.default.put(k, json({ gamet, at: Date.now() }, 200, { 'Cache-Control': 'public, max-age=86400' })).catch(() => {}));
            return { body: { fetchedAt: new Date().toISOString(), gamet }, ok: true };
          }
        } catch { /* fall through to KV / last good GAMET */ }
        const kv = await caches.default.match(new Request(`${url.origin}/__rasat_all`)).then((r) => r?.json()).catch(() => null)
          || (env.SUBS ? await env.SUBS.get('rasat:ALL', 'json').catch(() => null) : null);
        if (kv?.gamet) {
          const pick = Object.fromEntries(lt.map((i) => [i, kv.gamet[i] || []]));
          if (Object.values(pick).some((g) => g.length)) {
            const isStale = Date.now() - (kv.at || 0) > 2 * 3600 * 1000;
            return { body: { fetchedAt: new Date().toISOString(), gamet: pick, ...(isStale ? { stale: true, staleAt: new Date(kv.at).toISOString() } : {}) }, ok: !isStale };
          }
        }
        const last = await caches.default.match(k).then((r) => r?.json()).catch(() => null);
        if (last) return { body: { fetchedAt: new Date().toISOString(), gamet: last.gamet, stale: true, staleAt: new Date(last.at).toISOString() }, ok: false };
        return { body: { fetchedAt: new Date().toISOString(), gamet: Object.fromEntries(lt.map((i) => [i, []])) }, ok: false };
      }, fresh);
    }
    if (route !== '/api/wx' && route !== '/api/airport') return new Response('Not found', { status: 404 });
    if (!ids.length) return json({ error: 'ids parametresi gerekli (örn. ?ids=LTAD,LTBA)' }, 400);
    if (ids.length > MAX_IDS) return json({ error: `En fazla ${MAX_IDS} meydan` }, 400);

    if (route === '/api/airport') {
      // Runways/frequencies change rarely: a day of cache is plenty.
      return cached(`${url.origin}/api/airport?ids=${ids}`, ctx, 86400, async () => ({ body: await airportsFromAwc(ids), ok: true }), fresh);
    }

    const hours = Math.min(Math.max(parseInt(url.searchParams.get('hours')) || 0, 0), 24);
    return cached(`${url.origin}/api/wx?ids=${ids}&hours=${hours}`, ctx, ttlNow(), async () => {
      const trIds = ids.filter((i) => i.startsWith('LT'));
      const [stations, edgeAll, kvAll] = await Promise.all([
        fetchStations(ids, hours),
        trIds.length ? caches.default.match(new Request(`${url.origin}/__rasat_all`)).then((r) => r?.json()).catch(() => null) : Promise.resolve(null),
        env.SUBS && trIds.length ? env.SUBS.get('rasat:ALL', 'json').catch(() => null) : Promise.resolve(null),
      ]);
      const rasatAll = edgeAll && (!kvAll || (edgeAll.at || 0) >= (kvAll.at || 0)) ? edgeAll : kvAll;
      const now = Date.now();
      for (const id of trIds) {
        const kv = rasatAll?.stations?.[id];
        if (!kv || (!kv.metar?.length && !kv.taf?.length)) continue;
        const cur = stations[id];
        const kvFresh = now - (kv.at || rasatAll?.at || 0) < 2 * 3600 * 1000;
        const curHasRasat = cur && !cur.error && cur.source?.includes('MGM RASAT');
        if (curHasRasat && cur.metar?.length) continue;
        if (kvFresh || !cur?.metar?.length) {
          const metar = kv.metar?.length ? kv.metar : (cur?.metar || []);
          const taf = kv.taf?.length ? kv.taf : (cur?.taf || []);
          stations[id] = {
            metar,
            taf,
            source: kv.source || 'MGM RASAT',
            ...(!kvFresh ? { stale: true, staleAt: new Date(kv.at || rasatAll.at).toISOString() } : {}),
          };
        }
      }
      let fell = false;
      // RASAT hiccups (timeouts, empty pages): serve each station's last good answer, marked stale, instead of an error.
      await Promise.all(Object.entries(stations).map(async ([id, s]) => {
        const k = new Request(`${url.origin}/last/${id}/${hours}`);
        if (!s.error && (s.metar.length || s.taf.length)) {
          ctx.waitUntil(caches.default.put(k, json({ metar: s.metar, taf: s.taf, source: s.source, at: Date.now() }, 200, { 'Cache-Control': 'public, max-age=86400' })).catch(() => {}));
        } else {
          const last = await caches.default.match(k).then((r) => r?.json()).catch(() => null);
          if (last) { stations[id] = { metar: last.metar, taf: last.taf, source: last.source, stale: true, staleAt: new Date(last.at).toISOString() }; if (s.error) fell = true; } // an empty answer without an error (a night-silent military field) is normal and stays cacheable
        }
      }));
      // An answer with no report at all is more likely a hiccup upstream than the truth: do not cache it.
      const any = Object.values(stations).some((s) => s.metar.length || s.taf.length);
      return { body: { fetchedAt: new Date().toISOString(), stations }, ok: any && !fell && !Object.values(stations).some((s) => s.error) };
    }, fresh);
  },
  // Cron runs every minute; outside the report windows only every 5th minute does the work.
  async scheduled(event, env, ctx) {
    const at = new Date(event.scheduledTime);
    if (env.SUBS && (inReportWindow(at) || at.getUTCMinutes() % 5 === 0)) ctx.waitUntil(runPush(env));
  },
};
