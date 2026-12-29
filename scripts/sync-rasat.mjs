// Sync MGM RASAT METAR/TAF/GAMET from a non-Cloudflare host (e.g. local PC or VPS in TR/EU)
// and push them into metnot's Cloudflare KV via POST /api/ingest.
//
// Usage:
//   $env:INGEST_TOKEN="..." ; node scripts/sync-rasat.mjs
//   $env:INGEST_TOKEN="..." ; node scripts/sync-rasat.mjs LTAD,LTAB,LTAE,LTBI
import { readFileSync } from 'node:fs';
import { parseRasat, parseGamet, GAMET_ISSUERS, RASAT_CHUNK } from '../worker/sources.js';

const RASAT = 'https://rasat.mgm.gov.tr/result';
const INGEST_URL = process.env.INGEST_URL || 'https://flyingcoder.io/metnot/api/ingest';
const TOKEN = process.env.INGEST_TOKEN;
const HOURS = Number(process.env.RASAT_HOURS || 3);

if (!TOKEN) {
  console.error('HATA: INGEST_TOKEN ortam degiskeni gerekli.');
  process.exit(1);
}

const argIds = process.argv[2]?.split(',').map((s) => s.trim().toUpperCase()).filter((s) => /^LT[A-Z]{2}$/.test(s));
const catalog = JSON.parse(readFileSync(new URL('../web/stations.json', import.meta.url), 'utf8'));
const ids = argIds?.length ? argIds : catalog.map((s) => s.id).filter((id) => /^LT[A-Z]{2}$/.test(id));

const UA = { 'User-Agent': 'metnot-sync/1.0' };

async function fetchChunk(part) {
  const q = part.map((i) => `stations=${i}`).join('&');
  const url = `${RASAT}?${q}&obsType=1&obsType=2&hours=${HOURS}`;
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`RASAT HTTP ${r.status}`);
  return parseRasat(await r.text(), part);
}

async function main() {
  const stations = {};
  const chunks = [];
  for (let i = 0; i < ids.length; i += RASAT_CHUNK) chunks.push(ids.slice(i, i + RASAT_CHUNK));

  for (const part of chunks) {
    try {
      const res = await fetchChunk(part);
      for (const [id, s] of Object.entries(res)) {
        if (s.metar.length || s.taf.length) stations[id] = s;
      }
    } catch (e) {
      console.warn(`Parca hatasi (${part.join(',')}):`, e.message, e.cause?.code || e.cause?.message || '');
    }
  }

  let gamet = {};
  try {
    const q = GAMET_ISSUERS.map((i) => `stations=${i}`).join('&');
    const r = await fetch(`${RASAT}?${q}&obsType=3&hours=0`, { headers: UA, signal: AbortSignal.timeout(15000) });
    if (r.ok) gamet = parseGamet(await r.text(), GAMET_ISSUERS);
  } catch (e) {
    console.warn('GAMET hatasi:', e.message, e.cause?.code || e.cause?.message || '');
  }

  const count = Object.keys(stations).length;
  const gCount = Object.values(gamet).filter((g) => g.length).length;
  console.log(`MGM RASAT: ${count} meydan, ${gCount} GAMET bulundu.`);
  if (!count && !gCount) {
    console.error('Gonderilecek veri bulunamadi.');
    process.exit(1);
  }

  const post = await fetch(INGEST_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ stations, gamet }),
  });
  const text = await post.text();
  if (!post.ok) {
    console.error(`Ingest hatasi (${post.status}): ${text}`);
    process.exit(1);
  }
  console.log(`Ingest basarili: ${text}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
