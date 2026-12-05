// Builds web/stations.json: Turkish stations with names, coordinates, runways, frequencies.
// Sources: aviationweather.gov stationinfo + airport, MGM RASAT for Turkish names.
// Run: node scripts/build-stations.js   (re-run when airports change; output is committed)
import { writeFile } from 'node:fs/promises';
import { classify } from './classification.js';

const AWC = 'https://aviationweather.gov/api/data';
const get = async (url, type = 'json') => {
  const r = await fetch(url, { headers: { 'User-Agent': 'metnot/0.1' } });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return type === 'json' ? r.json() : r.text();
};

const stations = (await get(`${AWC}/stationinfo?bbox=35.8,25.6,42.2,44.9&format=json`)).filter((s) => s.icaoId.startsWith('LT'));
const ids = stations.map((s) => s.icaoId);
const airports = Object.fromEntries((await get(`${AWC}/airport?ids=${ids.join(',')}&format=json`)).map((a) => [a.icaoId, a]));

// RASAT embeds its station list as "LTAD (17129) Etimesgut Meydan".
const html = await get('https://rasat.mgm.gov.tr/result', 'text');
const trNames = {};
for (const m of html.matchAll(/\b(LT[A-Z]{2}) \((\d+)\) ([^"<\\]{2,40})/g)) trNames[m[1]] ??= m[3].trim();

// Source names are mixed-case ASCII-ish ("ESKISEHIR", "ESENBOğA"); lowercasing with 'en' keeps I -> i.
const FIX = { Balikesir: 'Balıkesir', Eskisehir: 'Eskişehir', Elazig: 'Elazığ', Diyarbakir: 'Diyarbakır', Yuksekova: 'Yüksekova', ' Arpt': '' };
const title = (s) =>
  Object.entries(FIX).reduce(
    (t, [a, b]) => t.replace(a, b),
    s.replace(/İ/g, 'i').toLocaleLowerCase('en').replace(/(^|[\s/(-])(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('tr')),
  );

const out = stations
  .map((s) => {
    const a = airports[s.icaoId];
    return {
      id: s.icaoId,
      iata: s.iataId || undefined,
      name: title(trNames[s.icaoId] || s.site),
      site: s.site,
      lat: s.lat,
      lon: s.lon,
      elev: Math.round((a?.elev ?? s.elev) * 3.28084), // ft
      rwy: a?.runways?.map((r) => ({ id: r.id, dim: r.dimension, surf: r.surface, alignment: r.alignment })),
      freqs: a?.freqs || undefined,
    };
  })
  .map(classify)
  .sort((x, y) => x.id.localeCompare(y.id));

await writeFile(new URL('../web/stations.json', import.meta.url), JSON.stringify(out));
console.log(`${out.length} stations, ${out.filter((s) => s.mil).length} military, ${out.filter((s) => s.rwy).length} with runways`);
