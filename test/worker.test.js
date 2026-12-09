import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRasat } from '../worker/sources.js';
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
  assert.match(b.items[0].title, /^LTAC · yeni METAR/);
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
