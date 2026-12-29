import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRasat, fetchStations } from '../worker/sources.js';
import { diffSub } from '../worker/push.js';

const NOW = new Date(Date.UTC(2026, 11, 5, 12, 30));

test('parseRasat: pulls METAR/SPECI/TAF out of markup, dedupes the Next.js repeat, ignores unknown ids', () => {
  const html = '<pre>METAR LTAC 051220Z 05010KT 9999 FEW040 05/01 Q1018 NOSIG</pre><pre>TAF LTAC 050440Z 0506/0606 05009KT 9999 SCT035</pre>'
    + '<pre>METAR LTXX 051220Z 00000KT 9999 CLR 05/01 Q1018</pre>'
    + '<script>self.__next_f.push(["METAR LTAC 051220Z 05010KT 9999 FEW040 05/01 Q1018 NOSIG\\"])</script>';
  const out = parseRasat(html, ['LTAC', 'LTFM']);
  assert.equal(out.LTAC.metar.length, 1);
  assert.equal(out.LTAC.taf.length, 1);
  assert.equal(out.LTAC.source, 'MGM RASAT');
  assert.deepEqual(out.LTFM.metar, []);
  assert.equal(out.LTXX, undefined);
});

test('diffSub: first sighting sets the baseline, a new METAR is reported, a repeat is not', () => {
  const m1 = 'METAR LTAC 051150Z 05010KT 9999 FEW040 05/01 Q1018 NOSIG';
  const m2 = 'METAR LTAC 051220Z 05010KT 9999 FEW040 05/01 Q1018 NOSIG';
  const sub = { ids: ['LTAC'], types: {}, th: {}, last: {} };
  const a = diffSub(sub, { LTAC: { metar: [m1] } }, NOW);
  assert.equal(a.items.length, 0);
  assert.equal(a.last.LTAC, m1);
  const b = diffSub({ ...sub, last: a.last }, { LTAC: { metar: [m2] } }, NOW);
  assert.equal(b.items.length, 1);
  assert.match(b.items[0].title, /^🟢 LTAC · VFR/);
  const c = diffSub({ ...sub, last: b.last }, { LTAC: { metar: [m2] } }, NOW);
  assert.equal(c.items.length, 0);
});

test('diffSub: with "new report" off only real alerts (IFR drop) notify', () => {
  const ok = 'METAR LTAC 051150Z 05010KT 9999 FEW040 05/01 Q1018 NOSIG';
  const ifr = 'METAR LTAC 051220Z 05010KT 0800 FG VV002 05/05 Q1018';
  const sub = { ids: ['LTAC'], types: { newObs: false }, th: {}, last: { LTAC: ok } };
  const r = diffSub(sub, { LTAC: { metar: [ifr] } }, NOW);
  assert.equal(r.items.length, 1);
  assert.match(r.items[0].title, /uyarı/);
  const quiet = diffSub({ ...sub, last: { LTAC: ok } }, { LTAC: { metar: ['METAR LTAC 051220Z 06010KT 9999 FEW040 05/01 Q1018 NOSIG'] } }, NOW);
  assert.equal(quiet.items.length, 0);
});

test('diffSub: ignores same-timestamp or older METARs from another source (no duplicate push)', () => {
  const rasat = 'METAR LTAC 051220Z 05010KT 9999 FEW040 05/01 Q1018 NOSIG RMK RWY21C 05010KT';
  const tgftp = 'METAR LTAC 051220Z 05010KT 9999 FEW040 05/01 Q1018 NOSIG';
  const older = 'METAR LTAC 051150Z 05010KT 9999 FEW040 05/01 Q1018 NOSIG';
  const cor = 'METAR COR LTAC 051220Z 05012KT 9999 FEW040 05/01 Q1018 NOSIG';
  const sub = { ids: ['LTAC'], types: {}, th: {}, last: { LTAC: rasat } };
  const sameTs = diffSub(sub, { LTAC: { metar: [tgftp] } }, NOW);
  assert.equal(sameTs.items.length, 0);
  assert.equal(sameTs.last.LTAC, rasat);
  const oldTs = diffSub(sub, { LTAC: { metar: [older] } }, NOW);
  assert.equal(oldTs.items.length, 0);
  assert.equal(oldTs.last.LTAC, rasat);
  const corRes = diffSub(sub, { LTAC: { metar: [cor] } }, NOW);
  assert.equal(corRes.items.length, 1);
});

test('fetchStations: falls back to AWC for LT stations when RASAT fails or is empty, prefers RASAT when present', async () => {
  const out = await fetchStations(['LTFM', 'LTAD', 'EGLL'], 0, {
    rasat: async () => ({
      LTFM: { metar: [], taf: [], source: 'MGM RASAT' },
      LTAD: { metar: ['METAR LTAD 051220Z 05010KT 9999 CLR 05/01 Q1018'], taf: [], source: 'MGM RASAT' },
    }),
    awcFn: async () => ({
      LTFM: { metar: ['METAR LTFM 051220Z 05010KT 9999 FEW040 05/01 Q1018'], taf: [], source: 'aviationweather.gov' },
      LTAD: { metar: [], taf: [], source: 'aviationweather.gov' },
      EGLL: { metar: ['METAR EGLL 051220Z 24012KT 9999 SCT030 08/04 Q1015'], taf: [], source: 'aviationweather.gov' },
    }),
    tgftpFn: async () => ({}),
  });
  assert.equal(out.LTFM.source, 'aviationweather.gov');
  assert.equal(out.LTFM.metar.length, 1);
  assert.equal(out.LTAD.source, 'MGM RASAT');
  assert.equal(out.LTAD.metar.length, 1);
  assert.equal(out.EGLL.source, 'aviationweather.gov');
});

test('fetchStations: merges partial RASAT/AWC reports and falls back to TGFTP when both fail', async () => {
  const out = await fetchStations(['LTBA', 'KJFK'], 0, {
    rasat: async () => ({
      LTBA: { metar: ['METAR LTBA 051220Z 05010KT 9999 FEW040 05/01 Q1018'], taf: [], source: 'MGM RASAT' },
    }),
    awcFn: async () => { throw new Error('AWC down'); },
    tgftpFn: async (_ids, { needMetar, needTaf }) => ({
      LTBA: { metar: [], taf: needTaf.includes('LTBA') ? ['TAF LTBA 051100Z 0512/0612 05010KT 9999 SCT035'] : [], source: 'NOAA TGFTP' },
      KJFK: { metar: needMetar.includes('KJFK') ? ['METAR KJFK 051151Z 27012KT 10SM FEW050 10/02 A3010'] : [], taf: [], source: 'NOAA TGFTP' },
    }),
  });
  assert.equal(out.LTBA.metar.length, 1);
  assert.equal(out.LTBA.taf.length, 1);
  assert.match(out.LTBA.source, /MGM RASAT/);
  assert.match(out.LTBA.source, /NOAA TGFTP/);
  assert.equal(out.KJFK.metar.length, 1);
  assert.equal(out.KJFK.source, 'NOAA TGFTP');
  assert.equal(out.KJFK.error, undefined);
});
