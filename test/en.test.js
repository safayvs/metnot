import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trEn } from '../web/i18n-en.js';
import { decodeMetar, summaryTR, windSentence, hazards, explainTokens } from '../web/wx.js';

// Turkish-only letters left in English output mean a sentence shape has no rule yet (station names are not generated here).
const TR = /[çğıöşüÇĞİÖŞÜ]/;
const METARS = [
  'METAR LTFM 061050Z 36028KT 9000 -SHRASN BKN012 FEW018TCU BKN022 02/01 Q1028 RESHRA NOSIG',
  'METAR LTAC 061050Z 05010G25KT 9999 -SN FEW017 BKN035 01/M02 Q1018 NOSIG',
  'METAR LTBA 061050Z 20005KT 150V250 CAVOK 18/10 Q1012',
  'METAR LTCD 061050Z VRB02KT 0600 FG VV001 M01/M01 Q1022',
];

test('English layer leaves no Turkish letters in generated METAR text', () => {
  for (const raw of METARS) {
    const d = decodeMetar(raw);
    const texts = [summaryTR(d), ...hazards(d).map((h) => h.text || h), ...explainTokens(raw).map((t) => t.text)].filter((x) => typeof x === 'string');
    assert.ok(texts.length > 0);
    for (const t of texts) assert.doesNotMatch(trEn(t), TR, `${raw} -> "${t}" -> "${trEn(t)}"`);
  }
});
