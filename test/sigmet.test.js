import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explainSigmet } from '../web/wx.js';

const by = (l) => Object.fromEntries(l.map((x) => [x.label, x.text]));

test('explainSigmet: line area, top only, movement, steady', () => {
  const e = by(explainSigmet({ hazard: 'TS', qualifier: 'EMBD', base: null, top: 28000, from: 1796472000, to: 1796486400, chng: 'NC',
    raw: 'WSIQ01 ORBI 051225\nORBB SIGMET 02 VALID 051200/051600 ORBI-\nORBB BAGHDAD FIR EMBD TS OBS E OF LINE N3642 E043 - N3434 E043 TOP\nFL280 MOV E NC=' }));
  assert.match(e.Olay, /^Bulutların içine gömülü oraj gözlendi/);
  assert.match(e.Alan, /36°42′K 043°D → 34°34′K 043°D hattının doğusunda/);
  assert.match(e.Yükseklik, /FL280 seviyesine kadar/);
  assert.equal(e.Hareket, 'Doğuya doğru ilerliyor');
  assert.equal(e.Gelişim, 'Değişmiyor');
  assert.equal(e.Bölge, 'BAGHDAD FIR');
});

test('explainSigmet: polygon, levels, km/h', () => {
  const e = by(explainSigmet({ hazard: 'ICE', qualifier: 'SEV', base: 2000, top: 10000, from: 1796476500, to: 1796488200, chng: 'INTSF',
    raw: 'URRV SIGMET 3 VALID 051315/051630 URRR-\nURRV ROSTOV-NA-DONU FIR SEV ICE FCST W OF LINE N4642 E03727 - N4520\nE04300 - N4332 E04123 - N4439 E03639 FL020/100 MOV E 10KMH NC=' }));
  assert.match(e.Olay, /^Şiddetli buzlanma tahmin ediliyor/);
  assert.match(e.Alan, /hattının batısında/);
  assert.match(e.Yükseklik, /2\.000 ft ile 10\.000 ft arasında/);
  assert.match(e.Hareket, /Doğuya doğru ilerliyor, 10 km\/sa hızla/);
  assert.equal(e.Gelişim, 'Şiddetleniyor');
});

import { routePlan, routeVerdict, durText, routeKey, parseRouteKey } from '../web/wx.js';

test('routePlan: legs, nm, course, times from ETD and ground speed', () => {
  const pts = [{ id: 'A', lat: 40, lon: 30 }, { id: 'B', lat: 40, lon: 31 }, { id: 'C', lat: 41, lon: 31 }];
  const etd = new Date(Date.UTC(2026, 0, 1, 10, 0));
  const p = routePlan(pts, 120, etd);
  assert.equal(p.legs.length, 2);
  assert.equal(p.legs[0].crs, 90);
  assert.equal(p.legs[1].crs, 0);
  assert.ok(p.legs[0].nm > 40 && p.legs[0].nm < 50);
  assert.equal(p.times[0].getTime(), etd.getTime());
  assert.ok(p.times[2] > p.times[1] && p.times[1] > etd);
  assert.equal(p.min, p.legs[0].min + p.legs[1].min);
  const nogs = routePlan(pts, 0, etd);
  assert.equal(nogs.min, null);
  assert.equal(nogs.times[1], null);
  assert.equal(durText(65), '1 sa 05 dk');
  assert.equal(durText(40), '40 dk');
});

test('routeVerdict: worst stop and SIGMET decide the level', () => {
  const ok = routeVerdict([{ id: 'A', cat: 'VFR', metar: true }, { id: 'B', cat: 'VFR', metar: true }]);
  assert.equal(ok.level, 'ok');
  const warn = routeVerdict([{ id: 'A', cat: 'VFR', metar: true }, { id: 'B', cat: 'MVFR', metar: true }], null, 1);
  assert.equal(warn.level, 'warn');
  assert.equal(warn.reasons.length, 2);
  const bad = routeVerdict([{ id: 'A', cat: 'VFR', win: 'IFR', timed: true, metar: true }]);
  assert.equal(bad.level, 'bad');
  assert.match(bad.reasons[0].text, /A \(uçuş saatinde\): IFR/);
  assert.equal(routeVerdict([{ id: 'A', metar: false }]).level, 'warn');
  assert.equal(routeVerdict([{ id: 'A', cat: 'VFR', metar: true }], { level: 'bad', text: 'x' }).level, 'bad');
});

import { inQuiet } from '../web/wx.js';
test('inQuiet: crosses midnight, timezone, equal bounds, off', () => {
  const q = { from: '23:00', to: '07:00', tz: 'Europe/Istanbul' }; // UTC+3
  assert.equal(inQuiet(q, new Date(Date.UTC(2026, 0, 1, 21, 0))), true);  // 00:00 local
  assert.equal(inQuiet(q, new Date(Date.UTC(2026, 0, 1, 3, 59))), true);  // 06:59 local
  assert.equal(inQuiet(q, new Date(Date.UTC(2026, 0, 1, 4, 0))), false);  // 07:00 local
  assert.equal(inQuiet(q, new Date(Date.UTC(2026, 0, 1, 12, 0))), false);
  assert.equal(inQuiet({ from: '13:00', to: '14:00', tz: 'UTC' }, new Date(Date.UTC(2026, 0, 1, 13, 30))), true);
  assert.equal(inQuiet({ from: '08:00', to: '08:00', tz: 'UTC' }, new Date()), false);
  assert.equal(inQuiet(null), false);
});

test('routeKey / parseRouteKey with via and ground speed', () => {
  const r = { dep: 'LTAC', dst: 'LTFM', alt: 'LTBA', via: ['LTAF', 'LTBF'], gs: 120 };
  assert.equal(routeKey(r), 'LTAC-LTFM-LTBA?via=LTAF.LTBF&gs=120');
  assert.deepEqual(parseRouteKey('ltac-ltfm-ltba?via=ltaf.ltbf&gs=120'), r);
  assert.deepEqual(parseRouteKey('LTAC-LTFM'), { dep: 'LTAC', dst: 'LTFM', alt: '' });
  assert.equal(parseRouteKey('LTAC-LTFM?gs=5').gs, undefined);
});
