// Web Push for new METAR/SPECI. Pushes carry no payload (so no message encryption is needed): the
// service worker asks /api/push/pending for the text. Subscriptions and the VAPID key live in KV.
import { decodeMetar, categoryOf, latest, obsDate, alertState, alertMsgs, NOTIF_DEFAULT, inQuiet } from '../web/wx.js';
import { fetchStations } from './sources.js';

const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const TTL = 60 * 24 * 3600; // a subscription the app has not renewed for 60 days is dropped
const MAX_IDS = 30;
const MAX_PENDING = 10;
// Only real push services: the worker POSTs to whatever endpoint it is given.
const PUSH_HOST = /^https:\/\/([a-z0-9-]+\.)*(googleapis\.com|mozilla\.com|push\.apple\.com|notify\.windows\.com)\//;

export async function vapidKeys(env) {
  const hit = await env.SUBS.get('vapid', 'json');
  if (hit) return hit;
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  const keys = { pub: b64u(await crypto.subtle.exportKey('raw', kp.publicKey)), priv: await crypto.subtle.exportKey('jwk', kp.privateKey) };
  await env.SUBS.put('vapid', JSON.stringify(keys));
  return keys;
}

export async function vapidAuth(endpoint, keys, site, now = Date.now()) {
  const enc = (o) => b64u(new TextEncoder().encode(JSON.stringify(o)));
  const data = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: site })}`;
  const key = await crypto.subtle.importKey('jwk', keys.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(data));
  return `vapid t=${data}.${b64u(sig)}, k=${keys.pub}`;
}

const subKey = async (endpoint) => `s:${b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(endpoint))).slice(0, 32)}`;
const sanitizeTypes = (t) => Object.fromEntries(Object.keys(NOTIF_DEFAULT).map((k) => [k, t?.[k] !== false]));
const sanitizeTh = (t) => Object.fromEntries(['wind', 'vis', 'ceil'].map((k) => [k, Math.min(Math.max(+t?.[k] || 0, 0), 99999)]));
const sanitizeQuiet = (q) => {
  const ok = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
  if (!ok(q?.from) || !ok(q?.to)) return null;
  let tz = 'UTC';
  try { new Intl.DateTimeFormat('en', { timeZone: q.tz }); tz = q.tz; } catch {}
  return { from: q.from, to: q.to, tz };
};
const cleanIds =(ids) => [...new Set((ids || []).map((i) => String(i).toUpperCase()).filter((i) => /^[A-Z0-9]{4}$/.test(i)))].slice(0, MAX_IDS);

// What changed for one subscriber: a station seen for the first time only sets the baseline.
// Each notification type is optional (sub.types); thresholds (sub.th) are the user's own.
export function diffSub(sub, data, now = new Date()) {
  const types = { ...NOTIF_DEFAULT, ...sub.types };
  const th = sub.th || {};
  const last = {};
  const items = [];
  for (const id of sub.ids) {
    const m = data[id]?.metar?.length ? latest(data[id].metar, now) : null;
    if (!m) { if (sub.last?.[id]) last[id] = sub.last[id]; continue; }
    const old = sub.last?.[id];
    if (old === undefined) { last[id] = m; continue; }
    if (old === m) { last[id] = old; continue; }
    const tNew = obsDate(m, now)?.getTime() || 0;
    const tOld = obsDate(old, now)?.getTime() || 0;
    const isCor = /\bCOR\b/.test(m) && !/\bCOR\b/.test(old);
    if (tNew && tOld && (tNew < tOld || (tNew === tOld && !isCor))) { last[id] = old; continue; }
    last[id] = m;
    const d = decodeMetar(m);
    const was = alertState(decodeMetar(old), th);
    const msgs = alertMsgs(was, d, th, types);
    if (!types.newObs && !msgs.length) continue;
    const cat = categoryOf(d);
    const dot = cat === 'IFR' || cat === 'LIFR' ? '🔴 ' : cat === 'VFR' || cat === 'MVFR' ? '🟢 ' : '';
    const kind = /^SPECI/.test(m) ? 'SPECI' : 'METAR';
    const title = types.newObs
      ? `${dot}${id} · ${cat || kind}${was.cat && was.cat !== cat ? ` (${was.cat} → ${cat})` : ''}`
      : `${dot}${id} · uyarı${cat ? ` · ${cat}` : ''}`;
    items.push({ id, cat, title, body: msgs.length ? `${msgs.join(' · ')}\n${m}` : m });
  }
  return { last, items };
}

async function fetchAll(ids) {
  const data = {};
  for (let i = 0; i < ids.length; i += 20) {
    Object.assign(data, await fetchStations(ids.slice(i, i + 20)));
  }
  return data;
}

// An empty push: the service worker then asks /api/push/pending what to show. Returns what the push service said.
async function sendPush(s, keys, now = new Date()) {
  try {
    const r = await fetch(s.sub.endpoint, { method: 'POST', headers: { Authorization: await vapidAuth(s.sub.endpoint, keys, s.site), TTL: '3600', Urgency: 'high', 'Content-Length': '0' } });
    return { t: now.toISOString(), status: r.status, reason: r.ok ? undefined : (await r.text()).slice(0, 160) };
  } catch (e) {
    return { t: now.toISOString(), status: 'fetch-error', reason: String(e.message || e).slice(0, 160) };
  }
}

// The cron already has fresh data for every subscriber's favourites: put it where /api/wx looks, so the
// app's first open after a quiet spell is answered from cache instead of waiting for the slow upstream.
async function prewarm(subs, data, now) {
  const done = new Set();
  for (const [, s] of subs) {
    const ids = [...new Set(s.ids)].sort();
    const key = `${s.site}/api/wx?ids=${ids}&hours=0`;
    if (!s.site || done.has(key) || !ids.every((i) => data[i]) || !ids.some((i) => data[i].metar.length || data[i].taf.length)) continue;
    done.add(key);
    const body = { fetchedAt: now.toISOString(), stations: Object.fromEntries(ids.map((i) => [i, data[i]])) };
    await caches.default.put(new Request(key), new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=900', 'X-Fetched': String(now.getTime()) } })).catch(() => {});
  }
}

// Cron: every 5 minutes.
export async function runPush(env) {
  const keys = await vapidKeys(env);
  const names = [];
  let cursor;
  do { const l = await env.SUBS.list({ prefix: 's:', cursor }); names.push(...l.keys.map((k) => k.name)); cursor = l.list_complete ? undefined : l.cursor; } while (cursor);
  const subs = (await Promise.all(names.map(async (n) => [n, await env.SUBS.get(n, 'json')]))).filter(([, s]) => s);
  const ids = [...new Set(subs.flatMap(([, s]) => s.ids))];
  const now = new Date();
  if (now.getUTCMinutes() === 0) await env.SUBS.put('run', JSON.stringify({ t: now.toISOString(), subs: subs.length, ids: ids.length })).catch(() => {}); // hourly heartbeat (saves KV daily write quota)
  if (!ids.length) return;
  const data = await fetchAll(ids);
  await prewarm(subs, data, now);
  for (const [name, s] of subs) {
    const { last, items: all } = diffSub(s, data, now);
    if (JSON.stringify(last) === JSON.stringify(s.last)) continue;
    const items = inQuiet(s.quiet, now) ? [] : all; // quiet hours: the baseline still moves, nothing is sent
    s.last = last;
    s.pending = [...(s.pending || []), ...items].slice(-MAX_PENDING);
    if (items.length) {
      s.push = await sendPush(s, keys, now); // kept so a missing notification can be diagnosed
      if (s.push.status === 404 || s.push.status === 410) { await env.SUBS.delete(name); continue; }
    }
    await env.SUBS.put(name, JSON.stringify(s), { expirationTtl: TTL });
  }
}

const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export async function pushRoute(req, env, url) {
  const route = url.pathname;
  if (!env.SUBS) return json({ error: 'Bildirim deposu (KV) tanımlı değil' }, 503);
  if (route === '/api/push/key') return json({ key: (await vapidKeys(env)).pub });
  if (route === '/api/push/status') return json({ run: await env.SUBS.get('run', 'json') }); // no per-user data
  if (req.method !== 'POST') return json({ error: 'POST gerekli' }, 405);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'Geçersiz JSON' }, 400); }
  const endpoint = body.subscription?.endpoint ?? body.endpoint;
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !PUSH_HOST.test(endpoint)) return json({ error: 'Geçersiz abonelik' }, 400);
  const name = await subKey(endpoint);
  if (route === '/api/push/unsub') { await env.SUBS.delete(name); return json({ ok: true }); }
  if (route === '/api/push/test') { // the "send test notification" button
    const s = await env.SUBS.get(name, 'json');
    if (!s) return json({ error: 'Abonelik bulunamadı' }, 404);
    s.pending = [...(s.pending || []), { id: 'x', title: 'metnot', body: 'Test bildirimi — bildirimler çalışıyor.' }].slice(-MAX_PENDING);
    await env.SUBS.put(name, JSON.stringify(s), { expirationTtl: TTL });
    const res = await sendPush(s, await vapidKeys(env));
    return json(res);
  }
  if (route === '/api/push/pending') {
    const s = await env.SUBS.get(name, 'json');
    if (!s?.pending?.length) return json({ items: [] });
    const items = [...new Map(s.pending.map((i) => [i.id, i])).values()]; // one per aerodrome, the newest: a phone that slept must not show the stale METAR next to the fresh one
    s.pending = [];
    await env.SUBS.put(name, JSON.stringify(s), { expirationTtl: TTL });
    return json({ items });
  }
  if (route === '/api/push/sub') {
    const { keys } = body.subscription || {};
    if (!keys?.p256dh || !keys?.auth) return json({ error: 'Geçersiz abonelik' }, 400);
    const old = await env.SUBS.get(name, 'json');
    const ids = cleanIds(body.ids);
    const last = Object.fromEntries(Object.entries(old?.last || {}).filter(([k]) => ids.includes(k)));
    await env.SUBS.put(name, JSON.stringify({ sub: { endpoint, keys }, ids, last, pending: old?.pending || [], site: url.origin, types: sanitizeTypes(body.types), th: sanitizeTh(body.th), quiet: sanitizeQuiet(body.quiet) }), { expirationTtl: TTL });
    return json({ ok: true, ids: ids.length });
  }
  return json({ error: 'Not found' }, 404);
}
