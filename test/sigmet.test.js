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
