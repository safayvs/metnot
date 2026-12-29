import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  obsDate, flightCategory, latest, decodeMetar, decodeTaf, decodeRemarks, windComponents,
  runwayEnds, sunTimes, humidity, densityAltitude, wxText, explainTokens, summaryTR, hazards, lowestBase, ceiling, freezingLevel, tafDate, tafAt, compareTaf, inPoly,
  categoryWhy, explainGamet, inReportWindow, tafClassAt, routeOffset, alongRoute, routeCrosses, tafWorst, altCheck, utcTime, routeKey, parseRouteKey,
} from '../web/wx.js';
import { parseRasat, parseGamet } from '../worker/sources.js';

const now = new Date('2026-12-05T00:10:00Z');

test('obsDate: same month and previous month', () => {
  assert.equal(obsDate('METAR LTAD 042250Z VRB01KT', now).toISOString(), '2026-12-04T22:50:00.000Z');
  assert.equal(obsDate('METAR LTAD 302250Z', new Date('2026-12-01T00:00:00Z')).toISOString(), '2026-11-30T22:50:00.000Z');
  assert.equal(obsDate('garbage', now), null);
});

test('flightCategory', () => {
  assert.equal(flightCategory('METAR LTAD 042250Z VRB01KT 9999 FEW040 SCT100 01/M03 Q1022 NOSIG RMK RWY29 32004KT'), 'VFR');
  assert.equal(flightCategory('METAR LTAY 042250Z 05005KT CAVOK M00/M04 Q1021 NOSIG'), 'VFR');
  assert.equal(flightCategory('METAR LTBQ 042250Z 01002KT 7000 SCT010 BKN025 05/05 Q1027 TEMPO 2500 BR BKN008'), 'MVFR'); // TEMPO ignored
  assert.equal(flightCategory('SPECI LTAY 040501Z 25005KT 1800 BR SCT030 BKN080 01/00 Q1020'), 'IFR');
  assert.equal(flightCategory('METAR LTBA 040500Z 00000KT 0400 FG VV001 05/05 Q1020'), 'LIFR');
  assert.equal(flightCategory('METAR KJFK 042251Z 31012KT 10SM BKN008 05/01 A3002'), 'IFR');
  assert.equal(flightCategory('METAR KJFK 042251Z 31012KT 1/2SM FG OVC002 05/05 A3002'), 'LIFR');
  assert.equal(flightCategory('METAR KJFK 042251Z 31012KT 1 1/2SM BR OVC040 05/05 A3002'), 'IFR'); // 1.5 SM
});

test('decodeMetar: full TR report', () => {
  const d = decodeMetar('METAR COR LTBR 042250Z 31012G25KT 280V340 6000 R05/P1500U -SHRA RERA FEW015CB BKN028 M04/M07 Q1026 TEMPO 3000 SHRA RMK RWY07 00000KT');
  assert.equal(d.icao, 'LTBR');
  assert.equal(d.cor, true);
  assert.deepEqual(d.wind, { dir: 310, vrb: false, spd: 12, gust: 25, from: 280, to: 340 });
  assert.equal(d.vis, 6000);
  assert.deepEqual(d.rvr, [{ rwy: '05', pre: 'P', min: 1500, max: null, trend: 'U' }]);
  assert.deepEqual(d.wx, ['-SHRA', 'RERA']);
  assert.deepEqual(d.clouds, [{ cover: 'FEW', ft: 1500, type: 'CB' }, { cover: 'BKN', ft: 2800, type: '' }]);
  assert.equal(d.temp, -4);
  assert.equal(d.dewp, -7);
  assert.equal(d.qnh, 1026);
  assert.equal(d.trend, 'TEMPO 3000 SHRA');
  assert.equal(d.rmk, 'RWY07 00000KT');
  assert.equal(decodeMetar('METAR KJFK 042251Z 31012KT 10SM A3002').qnh, 1017);
  assert.deepEqual(decodeMetar('METAR UUEE 042250Z 05005MPS CAVOK').wind.spd, 10);
});

test('latest picks newest report', () => {
  const r = ['SPECI LTBG 041814Z X', 'METAR LTBG 042250Z Y', 'METAR LTBG 042150Z Z'];
  assert.equal(latest(r, now), 'METAR LTBG 042250Z Y');
});

test('decodeTaf: periods and carried state', () => {
  const t = decodeTaf('TAF LTAC 042240Z 0500/0524 VRB02KT 9999 SCT040 BKN080 BECMG 0503/0505 4000 BR BKN012 TEMPO 0506/0509 0800 FG VV002 PROB40 TEMPO 0510/0512 TSRA FM051800 27015KT CAVOK');
  assert.equal(t.icao, 'LTAC');
  assert.deepEqual(t.periods.map((p) => [p.kind, p.from, p.to, p.cat]), [
    ['BASE', '0500', '0524', 'VFR'],
    ['BECMG', '0503', '0505', 'IFR'], // 4000 m < 3 SM
    ['TEMPO', '0506', '0509', 'LIFR'],
    ['PROB40 TEMPO', '0510', '0512', 'IFR'], // inherits BECMG state
    ['FM', '051800', null, 'VFR'],
  ]);
  assert.equal(decodeTaf('TAF AMD LTBI 042300Z NIL').nil, true);
});

test('decodeRemarks: TR runway winds, octas, leftovers', () => {
  const r = decodeRemarks('RWY21C 32004KT 290V360 RWY03L 36004KT 4SC035 7AC100 XYZ');
  assert.deepEqual(r.items.map((i) => i.text), [
    'Pist 21C üzerinde rüzgâr 320° yönünden 4 knot; yönü 290° ile 360° arasında değişiyor',
    'Pist 03L üzerinde rüzgâr 360° yönünden 4 knot',
    'Stratokümülüs: 4 okta, bulut tabanı 3.500 ft',
    'Altokümülüs: 7 okta, bulut tabanı 10.000 ft',
  ]);
  assert.equal(r.rest, 'XYZ');
});

test('wind components and runway ends', () => {
  assert.deepEqual(windComponents(290, 20, 290), { head: 20, cross: 0 });
  assert.deepEqual(windComponents(320, 20, 290), { head: 17, cross: 10 });
  assert.deepEqual(windComponents(110, 10, 290), { head: -10, cross: 0 });
  assert.deepEqual(runwayEnds({ id: '11/29', alignment: 108 }), [{ id: '11', hdg: 108 }, { id: '29', hdg: 288 }]);
  assert.deepEqual(runwayEnds({ id: '36/18', alignment: 2 }), [{ id: '36', hdg: 2 }, { id: '18', hdg: 182 }]); // wraps at 360
  assert.deepEqual(runwayEnds({ id: '18/36', alignment: 174 }).map((e) => e.hdg), [174, 354]);
  assert.deepEqual(runwayEnds({ id: '06/24', alignment: 174 }).map((e) => e.hdg), [60, 240]); // bad source alignment
});

test('sunTimes within a few minutes', () => {
  const near = (d, iso) => assert.ok(Math.abs(d - new Date(iso)) < 6 * 60000, `${d.toISOString()} vs ${iso}`);
  const eq = sunTimes(new Date('2026-03-20T00:00:00Z'), 0, 0);
  near(eq.rise, '2026-03-20T06:04:00Z');
  near(eq.set, '2026-03-20T18:11:00Z');
  const ank = sunTimes(new Date('2026-06-21T00:00:00Z'), 39.95, 32.69); // Ankara solstice ~05:20 / 20:20 local
  near(ank.rise, '2026-06-21T02:20:00Z');
  near(ank.set, '2026-06-21T17:20:00Z');
  assert.equal(sunTimes(new Date('2026-12-21T00:00:00Z'), 80, 0), null); // polar night
});

test('humidity, density altitude, wx text', () => {
  assert.equal(humidity(20, 20), 100);
  assert.equal(humidity(20, 10), 53);
  assert.deepEqual(densityAltitude(2612, 1013.25, 15 - 5.224), { pa: 2612, da: 2612 }); // ISA day
  assert.equal(wxText('-SHRA'), 'Hafif sağanak yağmur');
  assert.equal(wxText('VCTS'), 'Meydan civarında oraj (gök gürültülü fırtına)');
  assert.equal(wxText('+TSRAGR'), 'Kuvvetli gök gürültülü sağanak yağmur ile dolu');
  assert.equal(wxText('RASN'), 'Karla karışık yağmur');
  assert.equal(wxText('-SHRASN'), 'Hafif karla karışık sağanak yağmur');
  assert.equal(wxText('FZFG'), 'Donan sis');
  assert.equal(wxText('BCFG'), 'Yer yer sis');
  assert.equal(wxText('RERA'), 'Son bir saat içinde yağmur');
});

test('parseRasat: extracts, dedupes, ignores unrequested stations', () => {
  const html = `<pre>METAR LTAD 042250Z VRB01KT 9999 FEW040 Q1022 NOSIG</pre>
    <pre>TAF LTAD 042240Z 0500/0509 27007KT
      9999 FEW040 SCT100</pre>
    <script>"children":"METAR LTAD 042250Z VRB01KT 9999 FEW040 Q1022 NOSIG\\n"</script>
    <pre>TAF AMD LTBI 042300Z NIL</pre><pre>METAR LTAC 042250Z 00000KT CAVOK</pre>`;
  const out = parseRasat(html, ['LTAD', 'LTBI', 'LTBM']);
  assert.deepEqual(out.LTAD.metar, ['METAR LTAD 042250Z VRB01KT 9999 FEW040 Q1022 NOSIG']);
  assert.deepEqual(out.LTAD.taf, ['TAF LTAD 042240Z 0500/0509 27007KT 9999 FEW040 SCT100']);
  assert.deepEqual(out.LTBI.taf, ['TAF AMD LTBI 042300Z NIL']);
  assert.deepEqual(out.LTBM, { metar: [], taf: [], source: 'MGM RASAT' });
  assert.equal(out.LTAC, undefined);
});

test('base vs ceiling', () => {
  const d = decodeMetar('METAR LTBG 042250Z 35012KT 6000 -DZ FEW008 SCT010 BKN030 06/05 Q1027');
  assert.equal(lowestBase(d), 800); // lowest cloud base, any cover
  assert.equal(ceiling(d), 3000); // lowest BKN/OVC/VV base
  assert.equal(ceiling(decodeMetar('METAR LTAD 042250Z VRB01KT 9999 FEW040 SCT100 01/M03 Q1022')), null);
});

test('explainTokens covers every group', () => {
  const ex = explainTokens('METAR LTBG 042250Z 35012G27KT 320V020 6000 R18/1200D -DZ FEW008CB BKN030 06/05 Q1027 NOSIG RMK RWY18 35010KT');
  assert.deepEqual(ex.map((x) => x.kind), ['type', 'id', 'time', 'wind', 'wind', 'vis', 'vis', 'wx', 'cloud', 'cloud', 'temp', 'press', 'trend', 'rmk', 'rmk', 'rmk']);
  assert.equal(ex[3].text, 'Rüzgâr kuzeyden (350°) 12 knot (saatte yaklaşık 22 km) hızla esiyor, hamleler 27 knota ulaşıyor.');
  assert.equal(ex[8].text, 'FEW: 1–2 okta bulut, bulut tabanı 800 ft (244 m). Kümülonimbüs (oraj bulutu).');
  assert.equal(ex[9].text, 'BKN: 5–7 okta bulut, bulut tabanı 3.000 ft (914 m). Bu katman tavan oluşturur.');
  assert.equal(ex[2].text, 'Gözlem ayın 4. günü saat 22:50 UTC’de yapıldı (Türkiye saatiyle 01:50).');
  assert.equal(explainTokens('METAR XXXX 042250Z FOO').at(-1).kind, 'unk');
});

test('summaryTR and hazards', () => {
  const d = decodeMetar('METAR LTBG 042250Z 35012KT 6000 -DZ SCT010 BKN030 02/01 Q1027 NOSIG');
  assert.equal(summaryTR(d),
    'Rüzgâr kuzeyden (350°) 12 knot hızla esiyor. Görüş 6 km; hafif çisenti var. Bulutlar: 1.000 ft’te 3–4 okta SCT, 3.000 ft’te 5–7 okta BKN. Tavan 3.000 ft (en alçak parçalı veya kapalı bulutun tabanı). Sıcaklık 2°C, çiy noktası 1°C (bağıl nem %93). QNH 1027 hPa. Önümüzdeki 2 saatte önemli bir değişiklik beklenmiyor.');
  assert.equal(summaryTR(decodeMetar('METAR LTFM 042250Z 22030G45KT 0800 +TSRAGR BR VV004 RESHSN 20/18 Q1002')),
    'Rüzgâr güneybatıdan (220°) 30 knot hızla esiyor, hamleler 45 knota ulaşıyor. Görüş 800 metre; kuvvetli gök gürültülü sağanak yağmur ile dolu ve pus var. Gökyüzü görünmüyor; dikey görüş 400 ft. Tavan 400 ft (en alçak parçalı veya kapalı bulutun tabanı). Son bir saat içinde sağanak kar görüldü. Sıcaklık 20°C, çiy noktası 18°C (bağıl nem %88). QNH 1002 hPa.');
  assert.deepEqual(hazards(d).map((h) => h.text), ['Buzlanma riski', 'Sis veya pus oluşabilir (sıcaklık ile çiy noktası çok yakın)']);
  assert.deepEqual(hazards(decodeMetar('METAR LTFM 042250Z 22030G45KT 0800 +TSRA BKN004CB 20/18 Q1002')).map((h) => h.lvl),
    ['bad', 'bad', 'bad', 'bad', 'warn', 'warn']);
  assert.equal(freezingLevel(2667, 6), 5700);
  assert.equal(freezingLevel(2667, -3), 2667);
});

test('tafDate, tafAt and compareTaf', () => {
  const n = new Date('2026-12-05T10:00:00Z');
  assert.equal(tafDate('0512', n).toISOString(), '2026-12-05T12:00:00.000Z');
  assert.equal(tafDate('0524', n).toISOString(), '2026-12-06T00:00:00.000Z');
  assert.equal(tafDate('011200', new Date('2026-11-30T20:00:00Z')).toISOString(), '2026-12-01T12:00:00.000Z');
  const t = decodeTaf('TAF LTAD 050500Z 0506/0612 32008KT 9999 SCT040 BECMG 0509/0511 18012KT 4000 BKN008 TEMPO 0510/0514 2000 RA FM051300 30005KT 9999 FEW040');
  const a = tafAt(t, n);
  assert.equal(a.prevailing.kind, 'BECMG');
  assert.deepEqual(a.temporary.map((p) => p.kind), ['TEMPO']);
  assert.equal(tafAt(t, new Date('2026-12-05T14:00:00Z')).prevailing.kind, 'FM');
  const obs = decodeMetar('METAR LTAD 051000Z 32008KT 9999 FEW040 10/02 Q1020');
  const c = compareTaf(a.prevailing.d, obs);
  assert.equal(c.fcat, 'IFR');
  assert.equal(c.verdict, 'better');
  assert.equal(c.dirDiff, 140);
  assert.equal(tafAt(decodeTaf('TAF LTAD 050500Z 0506/0612 NIL'), n), null);
});

test('inPoly', () => {
  const sq = [[36, 40], [36, 44], [38, 44], [38, 40]]; // [lat, lon]
  assert.equal(inPoly(37, 42, sq), true);
  assert.equal(inPoly(39, 42, sq), false);
  assert.equal(inPoly(37, 45, sq), false);
});

import { LAYER_FN, breaches, distKm, bearingDeg, dirTR, nearest, CLS } from '../web/wx.js';
import { ILLER } from '../web/tr-iller.js';
import { readFileSync, existsSync } from 'node:fs';

test('LAYER_FN: wind, visibility and ceiling classes', () => {
  const d = (s) => decodeMetar(`METAR LTAC 050920Z ${s} 04/M04 Q1021`);
  assert.equal(LAYER_FN.wind(d('VRB02KT 9999 SCT040')), 'VFR');
  assert.equal(LAYER_FN.wind(d('27018KT 9999 SCT040')), 'MVFR');
  assert.equal(LAYER_FN.wind(d('27020G32KT 9999 SCT040')), 'IFR'); // gust counts
  assert.equal(LAYER_FN.wind(d('27036KT 9999 SCT040')), 'LIFR');
  assert.equal(LAYER_FN.vis(d('00000KT 4000 SCT040')), 'MVFR');
  assert.equal(LAYER_FN.vis(d('00000KT 1200 FG VV002')), 'LIFR');
  assert.equal(LAYER_FN.vis(d('00000KT CAVOK')), 'VFR');
  assert.equal(LAYER_FN.ceil(d('00000KT 9999 SCT004')), 'VFR'); // SCT is not a ceiling
  assert.equal(LAYER_FN.ceil(d('00000KT 9999 BKN008')), 'IFR');
  assert.equal(LAYER_FN.ceil(d('00000KT 9999 OVC020')), 'MVFR');
  assert.deepEqual(CLS, ['VFR', 'MVFR', 'IFR', 'LIFR']);
});

test('breaches: personal thresholds, 0 or missing means off', () => {
  const d = decodeMetar('METAR LTAC 050920Z 27020G30KT 2500 BKN008 04/M04 Q1021');
  assert.deepEqual(breaches(d, {}), []);
  assert.deepEqual(breaches(d, { wind: 0, vis: 0, ceil: 0 }), []);
  assert.deepEqual(breaches(d, { wind: 25, vis: 3000, ceil: 1000 }).map((b) => b.k), ['wind', 'vis', 'ceil']);
  assert.deepEqual(breaches(d, { wind: 35, vis: 2000, ceil: 500 }), []);
  assert.deepEqual(breaches(decodeMetar('METAR LTAC 050920Z 00000KT CAVOK 04/M04 Q1021'), { vis: 9000, ceil: 5000 }), []);
});

test('distKm, bearing and nearest', () => {
  const ank = { id: 'LTAC', lat: 40.128, lon: 32.995 }, ist = { id: 'LTFM', lat: 41.275, lon: 28.752 };
  assert.ok(Math.abs(distKm(ank, ist) - 380) < 5);
  assert.equal(dirTR(bearingDeg(ank, ist)), 'batı'); // Istanbul is west-northwest of Ankara
  assert.equal(dirTR(0), 'kuzey');
  const list = [ank, ist, { id: 'X', lat: 40.2, lon: 33.1 }, { id: 'FAR', lat: 50, lon: 10 }, { id: 'NOCOORD' }];
  assert.deepEqual(nearest(list, ank, 5, 500).map((s) => s.id), ['X', 'LTFM']);
});

test('province outlines: 81 provinces with drawable paths', () => {
  assert.equal(ILLER.length, 81);
  assert.ok(ILLER.every(([n, d]) => n && /^M[\d. -]+L/.test(d)));
});

test('PWA manifest points at icons that exist', () => {
  const m = JSON.parse(readFileSync(new URL('../web/manifest.webmanifest', import.meta.url), 'utf8'));
  for (const i of m.icons) assert.ok(existsSync(new URL(i.src.replace(/^\//, ''), new URL('../web/', import.meta.url))), i.src);
  assert.ok(m.icons.some((i) => i.purpose === 'maskable'));
  assert.ok(m.icons.every((i) => i.purpose !== 'any maskable')); // mixing the two purposes crops badly
});

test('service worker pre-caches every module the app imports', () => {
  const sw = readFileSync(new URL('../web/sw.js', import.meta.url), 'utf8');
  for (const f of ['app.js', 'wx.js', 'tpl.js', 'charts.js', 'mapkit.js', 'tr-iller.js']) assert.ok(sw.includes(`'${f}'`) || sw.includes(`'/${f}'`), f);
});

test('parseRasat: SPECI, COR, TAF and Next.js payload copies', () => {
  const page = `<div>SPECI LTAD 051030Z 31010KT 9999 SCT040 04/M04 Q1022</div><p>TAF LTAD 050500Z 0506/0606 31008KT 9999 SCT040</p><p>METAR COR LTBI 051020Z 34003KT CAVOK 04/M03 Q1023=</p>
    <script>self.__next_f.push(["1","SPECI LTAD 051030Z 31010KT 9999 SCT040 04/M04 Q1022\\"])</script><p>METAR EDDF 051020Z 00000KT</p>`;
  const out = parseRasat(page, ['LTAD', 'LTBI']);
  assert.equal(out.LTAD.metar.length, 1); // duplicate in the payload is dropped
  assert.match(out.LTAD.metar[0], /^SPECI LTAD 051030Z/);
  assert.equal(out.LTAD.taf.length, 1);
  assert.equal(out.LTBI.metar.length, 1);
  assert.equal(out.EDDF, undefined); // not a Turkish station / not requested
  assert.equal(parseRasat('<html>bakım</html>', ['LTAD']).LTAD.metar.length, 0); // layout change → empty, not a crash
});

test('explainTokens: remarks groups are explained in place, runway wind names its runway', () => {
  const t = explainTokens('METAR LTAD 050950Z VRB03KT 9999 FEW040 05/M04 Q1021 NOSIG RMK RWY29 32006KT 260V010');
  const rmk = t.filter((x) => x.kind === 'rmk').map((x) => x.text);
  assert.match(rmk[1], /^Pist 29/);
  assert.match(rmk[2], /Pist 29 üzerinde — .*320°/);
  assert.match(rmk[3], /Pist 29 üzerinde rüzgâr yönü 260° ile 010°/);
  assert.ok(rmk.every((x) => !x.includes('aşağıdaki “Notlar”')));
});

test('push: VAPID JWT is signed with the stored key and names the push service', async () => {
  const { vapidKeys, vapidAuth } = await import('../worker/push.js');
  const kv = new Map();
  const env = { SUBS: { get: async (k) => kv.get(k) && JSON.parse(kv.get(k)), put: async (k, v) => kv.set(k, v) } };
  const keys = await vapidKeys(env);
  assert.deepEqual(await vapidKeys(env), keys); // created once, then reused
  const h = await vapidAuth('https://fcm.googleapis.com/fcm/send/abc', keys, 'https://x.example', 1_000_000_000_000);
  const [, jwt, k] = h.match(/^vapid t=(\S+), k=(\S+)$/);
  assert.equal(k, keys.pub);
  const [head, body, sig] = jwt.split('.');
  const u = (s) => Buffer.from(s, 'base64url');
  assert.equal(JSON.parse(u(body)).aud, 'https://fcm.googleapis.com');
  const pub = await crypto.subtle.importKey('raw', u(keys.pub), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, u(sig), Buffer.from(`${head}.${body}`)));
});

test('push: only a new report notifies; first sighting just sets the baseline', async () => {
  const { diffSub } = await import('../worker/push.js');
  const now = new Date('2026-12-05T11:00:00Z');
  const a = 'METAR LTAD 051020Z 32006KT 9999 FEW040 05/M04 Q1021 NOSIG';
  const b = 'METAR LTAD 051050Z 32006KT 2000 BKN008 05/M04 Q1021 NOSIG';
  const first = diffSub({ ids: ['LTAD'], last: {} }, { LTAD: { metar: [a] } }, now);
  assert.deepEqual(first.items, []);
  assert.equal(first.last.LTAD, a);
  assert.deepEqual(diffSub({ ids: ['LTAD'], last: first.last }, { LTAD: { metar: [a] } }, now).items, []);
  const next = diffSub({ ids: ['LTAD'], last: first.last }, { LTAD: { metar: [a, b] } }, now);
  assert.equal(next.items.length, 1);
  assert.match(next.items[0].title, /^🔴 LTAD · IFR \(VFR → IFR\)/);
});

test('push: with "every report" off, only real events notify', async () => {
  const { diffSub } = await import('../worker/push.js');
  const now = new Date('2026-12-05T11:00:00Z');
  const a = 'METAR LTAD 051020Z 32006KT 9999 FEW040 05/M04 Q1021 NOSIG';
  const calm = 'METAR LTAD 051050Z 32007KT 9999 FEW040 05/M04 Q1021 NOSIG';
  const bad = 'METAR LTAD 051120Z 32006KT 2000 BKN008 05/M04 Q1021 NOSIG';
  const sub = (last, m) => ({ ids: ['LTAD'], last: { LTAD: last }, types: { newObs: false } });
  assert.deepEqual(diffSub(sub(a), { LTAD: { metar: [calm] } }, now).items, []);
  const ev = diffSub(sub(a), { LTAD: { metar: [bad] } }, now).items;
  assert.equal(ev.length, 1);
  assert.match(ev[0].title, /LTAD · uyarı/);
  assert.match(ev[0].body, /VFR → IFR/);
  // own threshold: a new report with 2000 m visibility breaches a 3000 m limit
  const th = diffSub({ ids: ['LTAD'], last: { LTAD: a }, types: { newObs: false, cat: false }, th: { vis: 3000 } }, { LTAD: { metar: [bad] } }, now).items;
  assert.match(th[0].body, /eşik aşıldı/);
});

test('explainTokens: remark runway wind groups are tapped together', () => {
  const t = explainTokens('METAR LTAD 050950Z VRB03KT 9999 Q1021 RMK RWY29 32006KT 260V010 RWY11 30005KT');
  const g = (s) => t.filter((x) => x.g === t.findIndex((y) => y.t === s)).map((x) => x.t);
  assert.deepEqual(g('RWY29'), ['RWY29', '32006KT', '260V010']);
  assert.deepEqual(g('RWY11'), ['RWY11', '30005KT']);
  assert.equal(t.find((x) => x.t === 'Q1021').g, undefined);
  const w = explainTokens('METAR LTFM 051020Z 03012KT 340V050 9999').filter((x) => x.g != null).map((x) => x.t);
  assert.deepEqual(w, ['03012KT', '340V050']);
});

test('fromRasat: asks for at most 10 stations per request and merges the answers', async () => {
  const { fromRasat } = await import('../worker/sources.js');
  const ids = Array.from({ length: 23 }, (_, i) => `LTA${String.fromCharCode(65 + i)}`);
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const got = [...new URL(url).searchParams.getAll('stations')];
    calls.push(got.length);
    return new Response(got.map((id) => `METAR ${id} 051050Z 00000KT 9999 NOSIG<br>`).join(''));
  };
  try {
    const out = await fromRasat(ids);
    assert.deepEqual(calls.sort(), [10, 10, 3]);
    assert.ok(ids.every((id) => out[id].metar.length === 1));
  } finally { globalThis.fetch = real; }
});

test('fromRasat: an empty 200 page is retried once, and an answer with no report is not trusted', async () => {
  const { fromRasat } = await import('../worker/sources.js');
  const real = globalThis.fetch;
  let n = 0;
  globalThis.fetch = async () => new Response(++n === 1 ? '<html>nothing</html>' : 'METAR LTAD 051050Z 00000KT 9999 NOSIG<br>');
  try {
    const out = await fromRasat(['LTAD']);
    assert.equal(n, 2);
    assert.equal(out.LTAD.metar.length, 1);
  } finally { globalThis.fetch = real; }
});

test('service worker: handles push and notification clicks, and takes over at once', async () => {
  const { readFile } = await import('node:fs/promises');
  const sw = await readFile(new URL('../web/sw.js', import.meta.url), 'utf8');
  for (const ev of ["'push'", "'notificationclick'", "'fetch'"]) assert.ok(sw.includes(`addEventListener(${ev}`), ev);
  assert.ok(sw.includes('showNotification') && sw.includes('skipWaiting') && sw.includes('clients.claim'));
});

test('stations.json: civil, military, joint and closed aerodromes are classified', async () => {
  const { readFile } = await import('node:fs/promises');
  const list = JSON.parse(await readFile(new URL('../web/stations.json', import.meta.url), 'utf8'));
  const by = Object.fromEntries(list.map((s) => [s.id, s]));
  for (const id of ['LTAB', 'LTAD', 'LTAG', 'LTBI', 'LTBX']) assert.equal(by[id].mil, true, id); // pure military
  for (const id of ['LTAN', 'LTCC', 'LTAU', 'LTAT', 'LTBQ']) assert.ok(by[id].joint && !by[id].mil, id); // civil airport + air base
  for (const id of ['LTAC', 'LTFM', 'LTFJ', 'LTCK', 'LTCE']) assert.ok(!by[id].mil && !by[id].joint, id); // civil
  assert.ok(by.LTAF.closed && by.LTBA.closed !== true);
  assert.ok(list.every((s) => [s.mil, s.joint, s.closed].filter(Boolean).length <= 1)); // never two at once
});

test('sigmets: an area touching the Turkey map view is kept, a far-away one is not', async () => {
  const { touchesView } = await import('../worker/sources.js');
  const box = (la, lo) => [{ lat: la, lon: lo }, { lat: la + 2, lon: lo }, { lat: la + 2, lon: lo + 2 }, { lat: la, lon: lo + 2 }];
  assert.ok(touchesView(box(38, 30))); // inside
  assert.ok(touchesView(box(31, 21))); // area reaching the corner of the view
  assert.ok(touchesView(box(36, 22)) === true);
  assert.ok(!touchesView(box(50, 5))); // western Europe
  assert.ok(!touchesView([]));
});

test('parseGamet: keyed by issuing aerodrome, keeps RASAT line breaks, rendered markup only', () => {
  const page = '<h3>GAMET</h3><pre>LTAB 050700\nVALID 050800/051400 LTAB-\nLTAA ANKARA FIR/A1 BLW FL150\nSECN I\nSIGWX : NIL=</pre>'
    + '<script>self.__next_f.push(["GAMET","<pre>VALID 050800/051400 LTAB- LTAA ANKARA FIR/A1</pre>"])</script>';
  const g = parseGamet(page, ['LTAB', 'LTAC']);
  assert.equal(g.LTAB.length, 1);
  assert.deepEqual([g.LTAB[0].area, g.LTAB[0].from, g.LTAB[0].to], ['LTAA ANKARA FIR/A1', '050800', '051400']);
  assert.match(g.LTAB[0].raw, /^VALID 050800\/051400 LTAB-\nLTAA ANKARA/);
  assert.deepEqual(g.LTAC, []);
});

test('categoryWhy: names the visibility / ceiling that decides the category', () => {
  const ifr = categoryWhy(decodeMetar('LTXX 051150Z 01012KT 6000 BKN008 05/02 Q1027'));
  assert.equal(ifr.cat, 'IFR');
  assert.ok(ifr.why.some((w) => /tavan/.test(w) && /IFR/.test(w)));
  assert.ok(ifr.why.some((w) => /Diğer etken/.test(w))); // visibility 6 km alone would be MVFR
  const vfr = categoryWhy(decodeMetar('LTXX 051150Z 24004KT 9999 SCT035 BKN100 06/M05 Q1020'));
  assert.equal(vfr.cat, 'VFR');
  assert.match(vfr.why[0], /hiçbir sınır aşılmadı/);
  assert.match(ifr.note[2], /karşılamıyor/); // ceiling 800 ft < 1.500 ft
  assert.match(vfr.note[2], /karşılıyor/);
});

test('explainGamet: sections and fields in plain Turkish, one bullet per item', () => {
  const x = explainGamet('VALID 050800/051400 LTAP- LTAA ANKARA FIR/A3 BLW FL150 SECN I SFC VIS: 06/10 N41 E040 3500 SIGWX: N OF LINE N40 FBL SHRA AND RA N39 E037 FBL SNRA AND SN ICE: MOD FL030/120 SECN II PSYS:06L 1024HPA STNR NC WIND/T(AMSL):1000FT 310/13KT PS04 3000FT 280/14KT 00 CLD (AGL): FEW/SCT ST 0500/2500FT BKN SC/CU 2500/8000FT FZLVL(AMSL):3000FT VA: NIL');
  assert.deepEqual(x.sections.map((s) => s.id), ['I', 'II']);
  const get = (k) => x.sections.flatMap((s) => s.fields).find((f) => f.key === k).items;
  assert.deepEqual(get('SFC VIS'), ['06–10 UTC arası, N41° E040° noktasında: 3.500 m']);
  assert.deepEqual(get('SIGWX'), ['N40° hattının kuzeyinde: hafif sağanak yağmur ve yağmur', 'N39° E037° noktasında: hafif karla karışık yağmur ve kar']);
  assert.deepEqual(get('ICE'), ['Orta şiddette buzlanma, FL030 (3.000 ft) ile FL120 (12.000 ft) arasında']);
  assert.match(get('PSYS')[0], /06:00 UTC.*alçak basınç.*1024 hPa.*durağan/);
  assert.deepEqual(get('WIND/T'), ['1.000 ft: rüzgâr 310° yönünden 13 kt, sıcaklık +4 °C', '3.000 ft: rüzgâr 280° yönünden 14 kt, sıcaklık 0 °C']);
  assert.equal(get('CLD').length, 2);
  assert.match(get('CLD')[0], /taban 500 ft, tepe 2\.500 ft \(yerden\)/);
  assert.deepEqual(get('VA'), ['Volkanik kül yok']);
});

test('inReportWindow: :20-:44 and :50-:14 UTC are fetched often, the rest of the hour is not', () => {
  const at = (m) => new Date(Date.UTC(2026, 11, 5, 12, m));
  for (const m of [20, 35, 44, 50, 56, 59, 0, 14]) assert.equal(inReportWindow(at(m)), true, `minute ${m}`);
  for (const m of [15, 19, 45, 49]) assert.equal(inReportWindow(at(m)), false, `minute ${m}`);
});

test('routeOffset / alongRoute: stations near the leg, in flight order, ends excluded', () => {
  const A = { id: 'AAAA', lat: 40, lon: 30 }, B = { id: 'BBBB', lat: 40, lon: 34 };
  const o = routeOffset(A, B, { lat: 40.2, lon: 32 });
  assert.ok(Math.abs(o.along - 170) < 8 && Math.abs(o.cross - 22) < 3, JSON.stringify(o));
  const list = [A, B, { id: 'C1', lat: 40.1, lon: 33 }, { id: 'C2', lat: 40.1, lon: 31 }, { id: 'FAR', lat: 42, lon: 32 }, { id: 'BEH', lat: 40, lon: 29 }];
  assert.deepEqual(alongRoute(list, A, B, 50).map((s) => s.id), ['C2', 'C1']);
});

test('routeCrosses: a leg through a SIGMET polygon counts even with no aerodrome inside', () => {
  const pts = [{ lat: 40, lon: 30 }, { lat: 40, lon: 34 }];
  assert.equal(routeCrosses(pts, [[39, 31.5], [41, 31.5], [41, 32.5], [39, 32.5]]), true);
  assert.equal(routeCrosses(pts, [[42, 31.5], [43, 31.5], [43, 32.5], [42, 32.5]]), false);
});

test('tafWorst + altCheck: forecast around a time, alternate verdict', () => {
  const now = new Date(Date.UTC(2026, 11, 5, 12, 0));
  const t = decodeTaf('TAF LTAC 051100Z 0512/0618 24008KT 9999 SCT040 TEMPO 0514/0517 2000 BKN006');
  assert.equal(tafWorst(t, new Date(Date.UTC(2026, 11, 5, 13, 0)), [0]), 'VFR');
  assert.equal(tafWorst(t, new Date(Date.UTC(2026, 11, 5, 15, 0)), [0]), 'IFR'); // TEMPO 2000 m / 600 ft
  assert.equal(tafWorst(null, now), null);
  assert.equal(altCheck('IFR', null, false).level, 'bad');
  assert.equal(altCheck('VFR', null, false), null);
  assert.equal(altCheck('IFR', 'IFR', true).level, 'bad');
  assert.equal(altCheck('IFR', 'MVFR', true).level, 'ok');
});

test('utcTime / routeKey: flight times roll to the next day, route links round-trip', () => {
  const now = new Date(Date.UTC(2026, 11, 5, 20, 0));
  assert.equal(utcTime('21:30', now).toISOString(), '2026-12-05T21:30:00.000Z');
  assert.equal(utcTime('01:00', now).toISOString(), '2026-12-06T01:00:00.000Z');
  assert.equal(utcTime('02:30', now, utcTime('01:00', now)).toISOString(), '2026-12-06T02:30:00.000Z');
  assert.equal(utcTime('25:00', now), null);
  assert.deepEqual(parseRouteKey('ltac-ltfm-ltba'), { dep: 'LTAC', dst: 'LTFM', alt: 'LTBA' });
  assert.equal(parseRouteKey('LTAC'), null);
  assert.equal(routeKey({ dep: 'LTAC', dst: 'LTFM', alt: '' }), 'LTAC-LTFM');
});

test('tafClassAt: class at a time from the TAF, TEMPO counts, outside validity is null', () => {
  const t = decodeTaf('TAF LTAC 051100Z 0512/0618 24008KT 9999 SCT040 TEMPO 0514/0517 2000 BKN006');
  const at = (h) => new Date(Date.UTC(2026, 11, 5, h, 0));
  assert.equal(tafClassAt(t, at(13), LAYER_FN.cat), 'VFR');
  assert.equal(tafClassAt(t, at(15), LAYER_FN.cat), 'IFR');
  assert.equal(tafClassAt(t, new Date(Date.UTC(2026, 11, 6, 20, 0)), LAYER_FN.cat), null); // after 0618
  assert.equal(tafClassAt(null, at(13), LAYER_FN.cat), null);
});
