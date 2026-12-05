// Pure METAR/TAF helpers, shared by the app and tests. No DOM here.

const M_PER_SM = 1609.34;

// Observation time from the DDHHMMZ group. Reports carry only the day, so a day later than
// today means last month.
export function obsDate(raw, now = new Date()) {
  const m = raw.match(/\b(\d{2})(\d{2})(\d{2})Z\b/);
  if (!m) return null;
  const day = +m[1];
  const month = now.getUTCMonth() - (day > now.getUTCDate() ? 1 : 0);
  return new Date(Date.UTC(now.getUTCFullYear(), month, day, +m[2], +m[3]));
}

const CLOUD = /^(FEW|SCT|BKN|OVC|VV|SKC|CLR|NSC|NCD)(\d{3}|\/{3})?(CB|TCU|\/{3})?$/;
const WIND = /^(\d{3}|VRB|\/{3})(\d{2,3}|\/\/)(?:G(\d{2,3}))?(KT|MPS)$/;
const WX = /^(\+|-|VC|RE)?(MI|PR|BC|DR|BL|SH|TS|FZ)?((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP)*)(BR|FG|FU|VA|DU|SA|HZ|PY)?(PO|SQ|FC|SS|DS)?$/;
const RVR = /^R(\d{2}[LRC]?)\/([MP])?(\d{4})(?:V([MP])?(\d{4}))?(FT)?\/?([UDN])?$/;

const toNum = (s) => (s.startsWith('M') ? -+s.slice(1) : +s);

// Decode a METAR/SPECI, or (with group=true) a bare TAF/trend group like "27007KT 9999 FEW040".
export function decodeMetar(raw, { group = false } = {}) {
  const [main, rmk = ''] = raw.replace(/\s+/g, ' ').trim().split(/ RMK /);
  const ti = group ? -1 : main.search(/ (NOSIG|TEMPO|BECMG)\b/);
  const body = ti >= 0 ? main.slice(0, ti) : main;
  const d = {
    raw, type: null, icao: null, time: null, auto: false, cor: false,
    wind: null, vis: null, visDir: [], cavok: false, rvr: [], wx: [], clouds: [],
    temp: null, dewp: null, qnh: null, trend: ti >= 0 ? main.slice(ti + 1) : '', rmk,
  };
  const t = body.split(' ');
  for (let i = 0; i < t.length; i++) {
    const s = t[i];
    let m;
    if (!group && i === 0 && /^(METAR|SPECI)$/.test(s)) d.type = s;
    else if (s === 'COR') d.cor = true;
    else if (s === 'AUTO') d.auto = true;
    else if (!group && !d.icao && i <= 2 && /^[A-Z]{4}$/.test(s)) d.icao = s;
    else if (!group && /^\d{6}Z$/.test(s)) d.time = s;
    else if ((m = s.match(WIND))) {
      const k = m[4] === 'MPS' ? 1.94384 : 1;
      d.wind = {
        dir: /^\d+$/.test(m[1]) ? +m[1] : null, // null = VRB or missing
        vrb: m[1] === 'VRB',
        spd: /^\d+$/.test(m[2]) ? Math.round(+m[2] * k) : null,
        gust: m[3] ? Math.round(+m[3] * k) : null,
      };
    } else if ((m = s.match(/^(\d{3})V(\d{3})$/)) && d.wind) [d.wind.from, d.wind.to] = [+m[1], +m[2]];
    else if (s === 'CAVOK') { d.cavok = true; d.vis = 10000; }
    else if ((m = s.match(/^(\d{4})(NDV)?$/)) && d.vis == null) d.vis = +m[1] === 9999 ? 10000 : +m[1];
    else if ((m = s.match(/^(\d{4})([NSEW]{1,2})$/))) d.visDir.push({ m: +m[1], dir: m[2] });
    else if ((m = s.match(/^([PM])?(\d+)?(?:(\d)\/(\d+))?SM$/)) && (m[2] || m[3])) {
      // "1 1/2SM": whole number is the previous token
      const whole = (m[2] ? +m[2] : 0) + (/^\d$/.test(t[i - 1] || '') && !m[2] ? +t[i - 1] : 0);
      d.vis = Math.round((whole + (m[3] ? m[3] / m[4] : 0)) * M_PER_SM);
    } else if (/^\d$/.test(s) && /^\d\/\d+SM$/.test(t[i + 1] || '')) continue;
    else if ((m = s.match(RVR))) {
      const ft = m[6] ? 0.3048 : 1;
      d.rvr.push({
        rwy: m[1], pre: m[2] || '', min: Math.round(+m[3] * ft), max: m[5] ? Math.round(+m[5] * ft) : null,
        trend: m[7] || '',
      });
    } else if ((m = s.match(CLOUD))) {
      d.clouds.push({ cover: m[1], ft: m[2] && m[2] !== '///' ? +m[2] * 100 : null, type: m[3] && m[3] !== '///' ? m[3] : '' });
    } else if ((m = s.match(/^(M?\d{2})\/(M?\d{2})?$/))) {
      d.temp = toNum(m[1]);
      d.dewp = m[2] ? toNum(m[2]) : null;
    } else if ((m = s.match(/^Q(\d{4})$/))) d.qnh = +m[1];
    else if ((m = s.match(/^A(\d{4})$/))) d.qnh = Math.round(+m[1] / 100 * 33.8639);
    else if (s && s !== 'NSW' && WX.test(s) && /[A-Z]{2}/.test(s)) d.wx.push(s);
    else if (s === 'NSW') d.wx.push(s);
  }
  if (d.cavok) d.clouds = [];
  return d;
}

export function ceiling(d) {
  const c = d.clouds.filter((c) => /BKN|OVC|VV/.test(c.cover) && c.ft != null).map((c) => c.ft);
  return c.length ? Math.min(...c) : null;
}

export function categoryOf(d) {
  const ceil = ceiling(d) ?? Infinity;
  const vis = d.vis ?? Infinity;
  if (vis === Infinity && ceil === Infinity && !d.clouds.length) return null;
  if (ceil < 500 || vis < 1 * M_PER_SM) return 'LIFR';
  if (ceil < 1000 || vis < 3 * M_PER_SM) return 'IFR';
  if (ceil <= 3000 || vis <= 5 * M_PER_SM) return 'MVFR';
  return 'VFR';
}

// METAR comes out at :20 and :50 UTC - never earlier, but seen up to ~15 min late - and a SPECI can come any time.
// Around those minutes data is fetched more often (worker cache, cron and the open app all use this).
export const inReportWindow = (d = new Date()) => { const m = d.getUTCMinutes(); return (m >= 20 && m <= 44) || m >= 50 || m <= 14; };

// Why a report got its category: the visibility and the ceiling are each rated, the worse one decides.
const CAT_RULE = {
  VFR: 'VFR: tavan 3.000 ft’in üstünde ve görüş 5 mil’den (8 km) fazla.',
  MVFR: 'MVFR: tavan 1.000–3.000 ft veya görüş 3–5 mil (4,8–8 km).',
  IFR: 'IFR: tavan 500–999 ft veya görüş 1–3 mil (1,6–4,8 km).',
  LIFR: 'LIFR: tavan 500 ft’in altında veya görüş 1 mil’den (1,6 km) az.',
};
export function categoryWhy(d) {
  const cat = categoryOf(d);
  if (!cat) return null;
  const ceil = ceiling(d), vis = d.vis;
  const rate = (v, lim) => (v == null ? 'VFR' : v < lim[0] ? 'LIFR' : v < lim[1] ? 'IFR' : v <= lim[2] ? 'MVFR' : 'VFR');
  const vc = vis == null ? 'VFR' : vis < M_PER_SM ? 'LIFR' : vis < 3 * M_PER_SM ? 'IFR' : vis <= 5 * M_PER_SM ? 'MVFR' : 'VFR';
  const cc = ceil == null ? 'VFR' : rate(ceil, [500, 1000, 3000]);
  const visTxt = d.cavok ? 'CAVOK (görüş 10 km ve üzeri)' : vis != null ? `görüş ${visText(vis)}` : 'görüş bildirilmedi';
  const ceilTxt = ceil != null ? `tavan ${altText(ceil)} (en alçak BKN/OVC/VV katmanı)` : d.cavok ? 'bulut yok' : 'BKN/OVC/VV katmanı yok, tavan sınırlayıcı değil';
  const why = [];
  if (cat === 'VFR') why.push(`${visTxt} ve ${ceilTxt}: hiçbir sınır aşılmadı.`);
  else {
    if (vc === cat) why.push(`${visTxt} → görüş ${cat} sınırında.`);
    if (cc === cat) why.push(`${ceilTxt} → tavan ${cat} sınırında.`);
    const other = vc === cat ? [cc, ceilTxt] : [vc, visTxt];
    if (other[0] !== cat) why.push(`Diğer etken (${other[1]}) daha iyi: ${other[0]}.`);
  }
  // The four classes are FAA/NOAA's; ICAO itself only knows VMC/IMC. Its aerodrome VFR limits (Annex 2): ceiling >= 450 m (1.500 ft) and ground visibility >= 5 km.
  const icaoOk = (ceil == null || ceil >= 1500) && (vis == null || vis >= 5000);
  const note = [
    'Tavan, en alçak BKN/OVC/VV katmanının tabanıdır (yerden yükseklik); FEW/SCT katmanlar tavan sayılmaz.',
    'VFR / MVFR / IFR / LIFR sınıfları ICAO’nun değil FAA/NOAA’nın ölçütüdür; ICAO yalnızca VMC ve IMC ayrımını kullanır.',
    `ICAO (Annex 2) ölçüsüyle meydanda görerek uçuş için tavan en az 1.500 ft (450 m) ve görüş en az 5 km olmalı: bu rapor ${icaoOk ? 'bu sınırı karşılıyor' : 'bu sınırı karşılamıyor'}.`,
  ];
  return { cat, why, rule: CAT_RULE[cat], note };
}

// FAA flight category from the main body (trend and remarks ignored).
export const flightCategory = (raw) => categoryOf(decodeMetar(raw));

// Newest METAR/SPECI first.
export const latest = (reports, now) =>
  [...reports].sort((a, b) => (obsDate(b, now) ?? 0) - (obsDate(a, now) ?? 0))[0];

export const sortByTime = (reports, now) =>
  [...reports].sort((a, b) => (obsDate(b, now) ?? 0) - (obsDate(a, now) ?? 0));

// Magnus formula.
export function humidity(t, td) {
  if (t == null || td == null) return null;
  const f = (x) => Math.exp((17.625 * x) / (243.04 + x));
  return Math.round((100 * f(td)) / f(t));
}

// shortcut: 27 ft/hPa and 118.8 ft/°C rules of thumb (±~100 ft); fine for a briefing aid, not for performance calcs.
export function densityAltitude(elevFt, qnh, temp) {
  if (elevFt == null || qnh == null || temp == null) return null;
  const pa = elevFt + (1013.25 - qnh) * 27;
  const isa = 15 - (2 * pa) / 1000;
  return { pa: Math.round(pa), da: Math.round(pa + 118.8 * (temp - isa)) };
}

// Head (+) / tail (-) and cross (+ from the right) components for a runway heading (true).
export function windComponents(windDir, spd, rwyHdg) {
  const a = ((windDir - rwyHdg) * Math.PI) / 180;
  return { head: Math.round(spd * Math.cos(a)) + 0, cross: Math.round(spd * Math.sin(a)) + 0 };
}

// Runway ends with true heading, from aviationweather "11/29" + alignment of the first end.
// Source alignments are sometimes wrong (LTFM: 174° for every runway), so trust the runway
// number when they disagree by more than 30°.
export function runwayEnds(rwy) {
  const [a, b] = rwy.id.split('/');
  const byId = parseInt(a) * 10 || null;
  const al = rwy.alignment;
  const off = al != null && byId != null ? Math.abs(((al - byId + 540) % 360) - 180) : 0;
  const h = al != null && off <= 30 ? al : byId;
  if (h == null) return [];
  return [{ id: a, hdg: h }, ...(b ? [{ id: b, hdg: (h + 180) % 360 }] : [])];
}

// Sunrise/sunset in UTC (NOAA sunrise equation). null when the sun does not rise or set that day.
export function sunTimes(date, lat, lon) {
  const rad = Math.PI / 180;
  const J2000 = Date.UTC(2000, 0, 1, 12);
  const n = Math.round((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 12) - J2000) / 864e5);
  const js = n - lon / 360;
  const M = (357.5291 + 0.98560028 * js) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const L = (M + C + 180 + 102.9372) % 360;
  const transit = js + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad);
  const decl = Math.asin(Math.sin(L * rad) * Math.sin(23.44 * rad));
  const cosH = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(decl)) / (Math.cos(lat * rad) * Math.cos(decl));
  if (Math.abs(cosH) > 1) return null;
  const H = Math.acos(cosH) / rad / 360;
  return { rise: new Date(J2000 + (transit - H) * 864e5), set: new Date(J2000 + (transit + H) * 864e5) };
}

// ---- TAF ----

const CHANGE = /(?<!PROB\d\d) (?=FM\d{6}\b|BECMG \d{4}\/\d{4}|TEMPO \d{4}\/\d{4}|PROB\d{2} (?:TEMPO )?\d{4}\/\d{4})/;

// Split a TAF into periods with a category each. BECMG/FM carry forward; TEMPO/PROB are shown
// on top of the current state but do not change it.
export function decodeTaf(raw) {
  const parts = raw.replace(/\s+/g, ' ').trim().split(CHANGE);
  const head = parts[0].match(/^TAF(?: (AMD|COR))? ([A-Z]{4}) (\d{6}Z) (?:(\d{4})\/(\d{4}))?\s?(.*)$/);
  if (!head) return null;
  const merge = (base, g) => ({
    ...base,
    wind: g.wind ?? base.wind,
    vis: g.cavok ? 10000 : g.vis ?? base.vis,
    clouds: g.cavok ? [] : g.clouds.length ? g.clouds : base.clouds,
    wx: g.wx.length ? g.wx.filter((w) => w !== 'NSW') : base.wx,
    cavok: g.cavok || (base.cavok && g.vis == null && !g.clouds.length),
  });
  const base = decodeMetar(head[6], { group: true });
  let state = base;
  const periods = [{ kind: 'BASE', from: head[4], to: head[5], text: head[6], d: base, cat: categoryOf(base) }];
  for (const p of parts.slice(1)) {
    const m = p.match(/^(FM(\d{6})|BECMG|TEMPO|PROB(\d{2})(?: TEMPO)?) ?(?:(\d{4})\/(\d{4}))? ?(.*)$/);
    if (!m) continue;
    const g = decodeMetar(m[6], { group: true });
    const kind = m[2] ? 'FM' : m[3] ? `PROB${m[3]}${m[1].includes('TEMPO') ? ' TEMPO' : ''}` : m[1];
    const view = kind === 'FM' ? g : merge(state, g);
    if (kind === 'FM' || kind === 'BECMG') state = view;
    periods.push({ kind, from: m[2] ? m[2] : m[4], to: m[5] || null, text: m[6], d: view, cat: categoryOf(view) });
  }
  return { amd: head[1] || null, icao: head[2], issued: head[3], from: head[4], to: head[5], nil: /\bNIL\b/.test(head[6]), periods };
}

// ---- Turkish text ----

const lowerTR = (s) => s.toLocaleLowerCase('tr');
const capTR = (s) => (s ? s.charAt(0).toLocaleUpperCase('tr') + s.slice(1) : s);
// "a, b ve c"
const list = (xs) => { const a = xs.filter(Boolean); return a.length < 2 ? a[0] || '' : `${a.slice(0, -1).join(', ')} ve ${a.at(-1)}`; };

const PRECIP = { DZ: 'çisenti', RA: 'yağmur', SN: 'kar', SG: 'kar grenleri', IC: 'buz iğneleri', PL: 'buz taneleri', GR: 'dolu', GS: 'küçük dolu', UP: 'bilinmeyen yağış' };
const OBSC = { BR: 'pus', FG: 'sis', FU: 'duman', VA: 'volkanik kül', DU: 'yaygın toz', SA: 'kum', HZ: 'kuru pus', PY: 'serpinti' };
const OTHER = { PO: 'toz/kum girdabı', SQ: 'bora (ani ve kuvvetli rüzgâr)', FC: 'hortum', SS: 'kum fırtınası', DS: 'toz fırtınası' };

// Weather group -> natural Turkish, e.g. "-SHRA" -> "Hafif sağanak yağmur", "TSRA" -> "Gök gürültülü sağanak yağmur".
export function wxText(code) {
  if (code === 'NSW') return 'Önemli hava olayı sona erdi';
  const m = code.match(WX);
  if (!m) return code;
  const [, pre, desc, pr, ob, ot] = m;
  // RA+SN is 'karla karışık yağmur' in Turkish reports; other mixes are joined with 'ile' so outer lists can use 've'.
  const precip = /^(RASN|SNRA)$/.test(pr) ? 'karla karışık yağmur' : (pr.match(/../g) || []).map((p) => PRECIP[p]).join(' ile ');
  const obsc = ob ? OBSC[ob] : '';
  const core = {
    SH: precip.startsWith('karla') ? 'karla karışık sağanak yağmur' : `sağanak ${precip || 'yağış'}`,
    TS: precip ? `gök gürültülü sağanak ${precip}` : 'oraj (gök gürültülü fırtına)',
    FZ: `donan ${precip || obsc}`,
    BL: `savrulan ${precip || obsc}`,
    DR: `alçakta sürüklenen ${precip || obsc}`,
    MI: `sığ ${obsc}`,
    BC: `yer yer ${obsc}`,
    PR: `meydanın bir kısmında ${obsc}`,
  }[desc] ?? precip;
  const obscUsed = desc && /FZ|BL|DR|MI|BC|PR/.test(desc) && !precip;
  let s = list([core, obscUsed ? '' : obsc, ot ? OTHER[ot] : '']);
  if (pre === '-') s = `hafif ${s}`;
  else if (pre === '+') s = `kuvvetli ${s}`;
  else if (pre === 'VC') s = `meydan civarında ${s}`;
  else if (pre === 'RE') s = `son bir saat içinde ${s}`;
  return capTR(s);
}

export const COVER_TR = {
  FEW: '1–2 okta', SCT: '3–4 okta', BKN: '5–7 okta', OVC: '8 okta', VV: 'Dikey görüş',
  SKC: 'Açık', CLR: 'Açık', NSC: 'Önemli bulut yok', NCD: 'Bulut tespit edilmedi',
};
// Cloud amount is given in okta (eighths of the sky), as in Turkish met reports.
const OKTA = { FEW: '1–2 okta', SCT: '3–4 okta', BKN: '5–7 okta', OVC: '8 okta' };

const CLOUD_TR = { CB: 'Kümülonimbüs', TCU: 'Kule kümülüs', CU: 'Kümülüs', SC: 'Stratokümülüs', ST: 'Stratus', AC: 'Altokümülüs', AS: 'Altostratus', NS: 'Nimbostratus', CI: 'Sirrus', CC: 'Sirrokümülüs', CS: 'Sirrostratus' };
export const cloudTypeText = (t) => CLOUD_TR[t] || t;
const CLOUD_NOTE = { CB: 'oraj bulutu', TCU: 'gelişmekte olan konvektif bulut' };

const DIRS = ['kuzey', 'kuzey-kuzeydoğu', 'kuzeydoğu', 'doğu-kuzeydoğu', 'doğu', 'doğu-güneydoğu', 'güneydoğu', 'güney-güneydoğu',
  'güney', 'güney-güneybatı', 'güneybatı', 'batı-güneybatı', 'batı', 'batı-kuzeybatı', 'kuzeybatı', 'kuzey-kuzeybatı'];
export const dirName = (deg) => DIRS[Math.round(deg / 22.5) % 16];
// Ablative: kuzeyden, güneyden, doğudan, batıdan
const fromDir = (w) => w + (/ey$/.test(w) ? 'den' : 'dan');
const SHORT_DIR = { N: 'kuzey', NE: 'kuzeydoğu', E: 'doğu', SE: 'güneydoğu', S: 'güney', SW: 'güneybatı', W: 'batı', NW: 'kuzeybatı' };

// Display units chosen in Ayarlar; the decoders always work in kt / ft / hPa.
export const units = { speed: 'kt', alt: 'ft', press: 'hPa' };
const SPEED = { kt: [1, 'kt'], kmh: [1.852, 'km/sa'], ms: [0.5144, 'm/s'] };
const spdNum = (kt) => Math.round(kt * SPEED[units.speed][0]);
export const spdText = (kt) => `${spdNum(kt)} ${SPEED[units.speed][1]}`;
export const altText = (ft) => (units.alt === 'm' ? `${Math.round(ft * 0.3048).toLocaleString('tr-TR')} m` : `${ft.toLocaleString('tr-TR')} ft`);
export const pressText = (hpa) => (units.press === 'inHg' ? `${(hpa * 0.02953).toFixed(2)} inHg` : `${hpa} hPa`);

export function windText(w) {
  if (!w) return '—';
  if (w.spd === 0) return 'Sakin';
  const dir = w.vrb ? 'Değişken' : w.dir == null ? '///' : `${String(w.dir).padStart(3, '0')}°`;
  return `${dir} ${w.spd == null ? '//' : spdNum(w.spd)}${w.gust ? `G${spdNum(w.gust)}` : ''} ${SPEED[units.speed][1]}`;
}

export function visText(m) {
  if (m == null) return '—';
  if (m >= 10000) return '10 km+';
  return m >= 5000 ? `${(m / 1000).toFixed(0)} km` : `${m} m`;
}

const visPhrase = (m) => (m >= 10000 ? '10 km ve üzerinde' : m >= 5000 ? `${Math.round(m / 1000)} km` : `${m.toLocaleString('tr-TR')} metre`);

// Remarks: TR stations put runway winds and cloud octas here. Returns decoded lines + leftover.
export function decodeRemarks(rmk) {
  const items = [];
  let rest = ` ${rmk} `;
  const rules = [
    [/ RWY(\d{2}[LRC]?) (\d{3}|VRB)(\d{2})(?:G(\d{2}))?KT(?: (\d{3})V(\d{3}))?(?= )/g, (_, r, d, s, g, a, b) =>
      ['wind', `Pist ${r} üzerinde rüzgâr ${d === 'VRB' ? 'değişken yönlerden' : d + '° yönünden'} ${+s} knot${g ? `, hamleler ${g} knot` : ''}${a ? `; yönü ${a}° ile ${b}° arasında değişiyor` : ''}`]],
    [/ (\d)(CB|TCU|CU|SC|ST|AC|AS|NS|CI|CC|CS)(\d{3})(?= )/g, (_, o, t, h) => ['cloud', `${cloudTypeText(t)}: ${o} okta, bulut tabanı ${fmtN(+h * 100)} ft`]],
    [/ QFE(\d{3,4})(?:\/(\d{3,4}))?(?= )/g, (_, a) => ['press', `QFE ${a} hPa (meydan seviyesi basıncı)`]],
    [/ WS (ALL RWY|RWY\d{2}[LRC]?)(?= )/g, (_, r) => ['warn', `Rüzgâr kesmesi (windshear): ${r}`]],
    [/ SLP(\d{3})(?= )/g, (_, p) => ['press', `Deniz seviyesi basıncı ${(+p / 10 + (+p < 500 ? 1000 : 900)).toFixed(1)} hPa`]],
    [/ T([01])(\d{3})([01])(\d{3})(?= )/g, (_, a, t, b, d) => ['temp', `Hassas sıcaklık ${a === '1' ? '-' : ''}${+t / 10}°C, çiy noktası ${b === '1' ? '-' : ''}${+d / 10}°C`]],
    [/ AO([12])(?= )/g, (_, n) => ['info', `Otomatik istasyon${n === '2' ? ' (yağış türünü ayırt edebiliyor)' : ' (yağış türünü ayırt edemiyor)'}`]],
    [/ RE([A-Z]{2,6})(?= )/g, (_, w) => ['info', `Son bir saat içinde ${lowerTR(wxText(w))} görüldü`]],
    [/ (?:MT|MTNS?) OBSC(?= )/g, () => ['warn', 'Dağlar bulutla kapalı']],
    [/ \$(?= )/g, () => ['warn', 'İstasyon bakım gerektiriyor ($ işareti)']],
  ];
  for (const [rx, fn] of rules) {
    rest = rest.replace(rx, (...a) => {
      const [kind, text] = fn(...a);
      items.push({ kind, text });
      return ' ';
    });
  }
  return { items, rest: rest.trim().replace(/\s+/g, ' ') };
}

export const TREND_TR = { NOSIG: 'Önemli bir değişiklik beklenmiyor', BECMG: 'Kalıcı değişiklik bekleniyor', TEMPO: 'Geçici değişiklik bekleniyor' };

// ---- Plain-language helpers ----

const fmtN = (n) => n.toLocaleString('tr-TR');
const OCTAS = { FEW: 2, SCT: 4, BKN: 6, OVC: 8, VV: 8 };
export const octas = (cover) => OCTAS[cover] ?? 0;

// Lowest reported cloud base (any cover). Ceiling (BKN/OVC/VV) is a separate thing: see ceiling().
export function lowestBase(d) {
  const b = d.clouds.filter((c) => c.ft != null).map((c) => c.ft);
  return b.length ? Math.min(...b) : null;
}

// shortcut: standard lapse rate 2°C/1000 ft from the surface reading; inversions make this wrong, use a sounding for real planning.
export function freezingLevel(elevFt, temp) {
  if (elevFt == null || temp == null) return null;
  return temp <= 0 ? elevFt : Math.round((elevFt + (temp / 2) * 1000) / 100) * 100;
}

const WET = /RA|DZ|SN|SG|PL|FG|BR|GS|GR/;
// Chip labels stay on one line; the full wording is the first thing the reason card says.
const HZ_SHORT = { 'Oraj veya CB bulutu': 'Oraj / CB', 'Gelişen konvektif bulut (TCU)': 'TCU bulutu', 'Donan yağış veya sis': 'Donan yağış', 'Kuvvetli yağış veya dolu': 'Kuvvetli yağış', 'Kuvvetli rüzgâr veya hamle': 'Kuvvetli rüzgâr', 'Sis veya pus oluşabilir (sıcaklık ile çiy noktası çok yakın)': 'Sis / pus riski' };
// Risk flags worth a glance; rules of thumb, not a substitute for SIGMET/AIRMET. Each carries `why`: the values that triggered it and what it means.
export function hazards(d) {
  const h = [];
  const add = (lvl, text, why) => h.push({ lvl, text, why, short: HZ_SHORT[text] || text });
  const wxs = d.wx.join(' ');
  const cb = d.clouds.filter((c) => c.type === 'CB' || c.type === 'TCU').map((c) => `${c.cover}${c.ft != null ? String(Math.round(c.ft / 100)).padStart(3, '0') : ''}${c.type}`).join(', ');
  if (d.wx.some((w) => /TS/.test(w)) || d.clouds.some((c) => c.type === 'CB')) add('bad', 'Oraj veya CB bulutu', `Raporda ${[d.wx.some((w) => /TS/.test(w)) ? `oraj (${wxs})` : '', d.clouds.some((c) => c.type === 'CB') ? `kümülonimbus (${cb})` : ''].filter(Boolean).join(' ve ')} var. CB/oraj içinde şiddetli türbülans, buzlanma, dolu, rüzgâr kayması ve yıldırım görülebilir; çevresinden uzak durulur.`);
  else if (d.clouds.some((c) => c.type === 'TCU')) add('warn', 'Gelişen konvektif bulut (TCU)', `Raporda gelişen konvektif bulut (${cb}) var. Kısa sürede CB'ye dönüp sağanak, türbülans ve rüzgâr kayması üretebilir.`);
  if (d.wx.some((w) => /FZ/.test(w))) add('bad', 'Donan yağış veya sis', `Raporda donan hadise (${d.wx.filter((w) => /FZ/.test(w)).join(' ')}) var: sıfırın altındaki yüzeylere değince donan aşırı soğumuş damlalar. Uçak yüzeyinde hızlı ve ciddi buzlanma yapar.`);
  else if (d.temp != null && d.temp <= 3 && d.temp >= -15 && (d.wx.some((w) => WET.test(w)) || d.clouds.some((c) => /BKN|OVC/.test(c.cover)))) {
    const moist = d.wx.some((w) => WET.test(w)) ? `yağış/nem (${d.wx.filter((w) => WET.test(w)).join(' ')})` : `yoğun bulut (${d.clouds.filter((c) => /BKN|OVC/.test(c.cover)).map((c) => `${c.cover}${c.ft != null ? String(Math.round(c.ft / 100)).padStart(3, '0') : ''}`).join(', ')})`;
    add('warn', 'Buzlanma riski', `Sıcaklık ${d.temp}°C (+3 ile −15°C arası buzlanma aralığı) ve raporda ${moist} var. Bu sıcaklıkta bulut veya yağıştaki su damlacıkları uçak yüzeyinde buz tutabilir. Bu yalnızca yüzey rapora dayalı kaba bir tahmindir; gerçek buzlanma için GAMET/SIGMET (ICE) ve irtifadaki sıcaklığa bakın.`);
  }
  if (d.wx.some((w) => /GR|\+/.test(w))) add('bad', 'Kuvvetli yağış veya dolu', `Raporda kuvvetli yağış (+) veya dolu (GR) var: ${d.wx.filter((w) => /GR|\+/.test(w)).join(' ')}. Görüşü hızla düşürür, dolu gövdeye ve camlara hasar verebilir.`);
  if (d.vis != null && d.vis < 1500) add('bad', 'Düşük görüş', `Görüş ${d.vis} m; 1.500 m'nin altı. Yaklaşma ve kalkış için görüş asgarileri bu seviyede sınırlayıcı olur.`);
  const ceil = ceiling(d);
  if (ceil != null && ceil < 500) add('bad', 'Çok alçak tavan', `Tavan ${ceil} ft; 500 ft'in altı. Birçok yaklaşma için karar yüksekliği/asgari bu seviyenin üstünde kalır.`);
  if ((d.wind?.gust ?? 0) >= 25 || (d.wind?.spd ?? 0) >= 20) add('warn', 'Kuvvetli rüzgâr veya hamle', `Rüzgâr ${d.wind.spd} kt${d.wind.gust ? `, hamle ${d.wind.gust} kt` : ''}; eşik: ortalama 20 kt veya hamle 25 kt. Yan rüzgâr ve kayma sınırlarını kontrol edin.`);
  if (d.temp != null && d.dewp != null && d.temp - d.dewp <= 2 && !d.wx.some((w) => /FG/.test(w))) add('warn', 'Sis veya pus oluşabilir (sıcaklık ile çiy noktası çok yakın)', `Sis veya pus oluşabilir: sıcaklık ${d.temp}°C, çiy noktası ${d.dewp}°C; fark ${d.temp - d.dewp}°C. Fark 2°C'nin altına inince hava doyma noktasına yakındır; özellikle gece ve sakin rüzgârda sis veya pus oluşabilir.`);
  return h;
}

export function windSentence(w, { kmh = false } = {}) {
  if (!w || w.spd == null) return 'Rüzgâr bilgisi yok';
  if (w.spd === 0) return 'Rüzgâr sakin';
  const dir = w.vrb ? 'değişken yönlerden' : w.dir == null ? '' : `${fromDir(dirName(w.dir))} (${String(w.dir).padStart(3, '0')}°)`;
  return `Rüzgâr ${dir} ${w.spd} knot${kmh ? ` (saatte yaklaşık ${Math.round(w.spd * 1.852)} km)` : ''} hızla esiyor${w.gust ? `, hamleler ${w.gust} knota ulaşıyor` : ''}${w.from != null ? `; yönü ${String(w.from).padStart(3, '0')}° ile ${String(w.to).padStart(3, '0')}° arasında değişiyor` : ''}`;
}

const TREND_SENTENCE = {
  NOSIG: 'Önümüzdeki 2 saatte önemli bir değişiklik beklenmiyor.',
  BECMG: 'Önümüzdeki 2 saatte kalıcı bir değişiklik bekleniyor.',
  TEMPO: 'Önümüzdeki 2 saatte geçici değişiklikler bekleniyor.',
};

// The main body as a few plain Turkish sentences.
export function summaryTR(d) {
  const out = [`${windSentence(d.wind)}.`];
  const now = d.wx.filter((w) => !/^RE/.test(w) && w !== 'NSW');
  const recent = d.wx.filter((w) => /^RE/.test(w));
  if (d.cavok) out.push('Görüş 10 km ve üzerinde; 5.000 ft altında bulut ve önemli bir hava olayı yok (CAVOK).');
  else {
    const wx = now.length ? `; ${lowerTR(list(now.map(wxText)))} var` : '';
    if (d.vis != null) out.push(`Görüş ${visPhrase(d.vis)}${wx}.`);
    else if (now.length) out.push(`${capTR(lowerTR(list(now.map(wxText))))} var.`);
    const layers = d.clouds.filter((c) => c.ft != null && OKTA[c.cover]);
    if (layers.length) {
      out.push(`Bulutlar: ${layers.map((c) => `${fmtN(c.ft)} ft’te ${OKTA[c.cover]} ${c.cover}${c.type ? ` (${lowerTR(cloudTypeText(c.type))})` : ''}`).join(', ')}.`);
    }
    const vv = d.clouds.find((c) => c.cover === 'VV');
    if (vv) out.push(`Gökyüzü görünmüyor; dikey görüş ${vv.ft != null ? `${fmtN(vv.ft)} ft` : 'ölçülemedi'}.`);
    if (d.clouds.some((c) => c.cover === 'NSC')) out.push('Önemli bir bulut yok.');
    if (d.clouds.some((c) => c.cover === 'NCD')) out.push('Bulut tespit edilmedi.');
    const ceil = ceiling(d);
    if (ceil != null) out.push(`Tavan ${fmtN(ceil)} ft (en alçak parçalı veya kapalı bulutun tabanı).`);
    else if (layers.length) out.push('Tavan oluşturan (BKN/OVC) bulut yok.');
  }
  if (recent.length) out.push(`Son bir saat içinde ${lowerTR(list(recent.map((w) => wxText(w.slice(2)))))} görüldü.`);
  if (d.wx.includes('NSW')) out.push('Önemli hava olayı sona erdi.');
  if (d.temp != null) {
    const hum = humidity(d.temp, d.dewp);
    out.push(`Sıcaklık ${d.temp}°C${d.dewp != null ? `, çiy noktası ${d.dewp}°C (bağıl nem %${hum})` : ''}.`);
  }
  if (d.qnh != null) out.push(`QNH ${d.qnh} hPa.`);
  const tr = TREND_SENTENCE[d.trend.split(' ')[0]];
  if (tr) out.push(tr);
  return out.join(' ');
}

const pad2 = (n) => String(n).padStart(2, '0');

// Each group of the raw report with a short plain-Turkish explanation, for the tap-to-explain view.
export function explainTokens(raw) {
  const toks = raw.replace(/\s+/g, ' ').trim().split(' ');
  let sec = 'main';
  let icaoSeen = false;
  let rwy = null; // runway named by the last RWYnn group inside the remarks
  const out = toks.map((t, i) => {
    let m;
    const e = (kind, text) => ({ t, kind, text, sec });
    if (t === 'RMK') { sec = 'rmk'; return e('rmk', 'Bu noktadan sonrası ek notlardır (RMK).'); }
    if (sec === 'rmk') {
      if ((m = t.match(/^RWY(\d{2}[LRC]?)$/))) { rwy = m[1]; return e('rmk', `Pist ${rwy}: bunu izleyen rüzgâr bilgisi bu pist için ölçülmüştür.`); }
      if (WIND.test(t)) return e('rmk', `${rwy ? `Pist ${rwy} üzerinde — ` : ''}${windSentence(decodeMetar(t, { group: true }).wind, { kmh: true })}.`);
      if ((m = t.match(/^(\d{3})V(\d{3})$/))) return e('rmk', `${rwy ? `Pist ${rwy} üzerinde rüzgâr` : 'Rüzgâr'} yönü ${m[1]}° ile ${m[2]}° arasında değişiyor.`);
      const r = decodeRemarks(` ${t} `).items[0];
      return e('rmk', r ? r.text : 'Ek not grubu (RMK).');
    }
    if (/^(NOSIG|BECMG|TEMPO)$/.test(t)) { sec = 'trend'; return e('trend', TREND_SENTENCE[t]); }
    if (sec === 'trend' && (m = t.match(/^(FM|TL|AT)(\d{2})(\d{2})$/))) return e('trend', `${{ FM: 'Başlangıç', TL: 'Bitiş', AT: 'Beklenen saat' }[m[1]]}: ${m[2]}:${m[3]} UTC.`);
    if (i === 0 && t === 'METAR') return e('type', 'Rutin meydan hava raporu (METAR). Genellikle yarım saatte ya da saatte bir yayınlanır.');
    if (i === 0 && t === 'SPECI') return e('type', 'Özel rapor (SPECI): hava önemli ölçüde değiştiği için rutin saatin dışında yayınlandı.');
    if (t === 'COR') return e('type', 'Daha önce yayınlanan raporun düzeltilmiş hâli.');
    if (t === 'AUTO') return e('type', 'Bu rapor gözlemci olmadan, otomatik istasyon tarafından hazırlandı.');
    if (!icaoSeen && i <= 2 && /^[A-Z]{4}$/.test(t)) { icaoSeen = true; return e('id', `Meydanın ICAO kodu: ${t}.`); }
    if ((m = t.match(/^(\d{2})(\d{2})(\d{2})Z$/))) return e('time', `Gözlem ayın ${+m[1]}. günü saat ${m[2]}:${m[3]} UTC’de yapıldı (Türkiye saatiyle ${pad2((+m[2] + 3) % 24)}:${m[3]}).`);
    if (WIND.test(t)) {
      const g = decodeMetar(t, { group: true });
      return e('wind', `${windSentence(g.wind, { kmh: true })}.`);
    }
    if ((m = t.match(/^(\d{3})V(\d{3})$/))) return e('wind', `Rüzgârın yönü ${m[1]}° ile ${m[2]}° arasında değişiyor.`);
    if (t === 'CAVOK') return e('vis', 'CAVOK: görüş 10 km ve üzerinde; 5.000 ft altında bulut, CB/TCU ve önemli bir hava olayı yok.');
    if ((m = t.match(/^(\d{4})(NDV)?$/))) return e('vis', +m[1] === 9999 ? 'Görüş 10 km ve üzerinde.' : `Görüş ${visPhrase(+m[1])}.`);
    if ((m = t.match(/^(\d{4})([NSEW]{1,2})$/))) return e('vis', `${capTR(SHORT_DIR[m[2]] || m[2])} yönünde görüş ${visPhrase(+m[1])}.`);
    if (/SM$/.test(t) || (/^\d$/.test(t) && /SM$/.test(toks[i + 1] || ''))) return e('vis', 'Görüş, statute mil (SM) cinsinden.');
    if (RVR.test(t)) {
      const r = decodeMetar(`X ${t}`, { group: true }).rvr[0];
      const v = `${r.pre === 'P' ? `${fmtN(r.min)} metreden fazla` : r.pre === 'M' ? `${fmtN(r.min)} metreden az` : `${fmtN(r.min)} metre`}${r.max ? ` ile ${fmtN(r.max)} metre arasında` : ''}`;
      return e('vis', `Pist ${r.rwy} için pist görüş mesafesi (RVR) ${v}${{ U: ', artıyor', D: ', azalıyor', N: ', değişmiyor' }[r.trend] || ''}.`);
    }
    if ((m = t.match(CLOUD))) {
      const c = { cover: m[1], ft: m[2] && m[2] !== '///' ? +m[2] * 100 : null, type: m[3] && m[3] !== '///' ? m[3] : '' };
      if (/NSC|NCD|SKC|CLR/.test(c.cover)) return e('cloud', `${COVER_TR[c.cover]}.`);
      if (c.cover === 'VV') return e('cloud', `Gökyüzü görünmüyor; dikey görüş ${c.ft != null ? `${fmtN(c.ft)} ft` : 'ölçülemedi'}. Bu değer tavan sayılır.`);
      const base = c.ft != null ? `bulut tabanı ${fmtN(c.ft)} ft (${fmtN(Math.round(c.ft * 0.3048))} m)` : 'bulut tabanı ölçülemedi';
      const type = c.type ? ` ${cloudTypeText(c.type)}${CLOUD_NOTE[c.type] ? ` (${CLOUD_NOTE[c.type]})` : ''}.` : '';
      const ceil = /BKN|OVC/.test(c.cover) ? ' Bu katman tavan oluşturur.' : '';
      return e('cloud', `${c.cover}: ${OKTA[c.cover]} bulut${c.cover === 'OVC' ? ' (gökyüzü tamamen kapalı)' : ''}, ${base}.${type}${ceil}`);
    }
    if ((m = t.match(/^(M?\d{2})\/(M?\d{2})?$/))) {
      const [a, b] = [toNum(m[1]), m[2] ? toNum(m[2]) : null];
      return e('temp', `Sıcaklık ${a}°C${b != null ? `, çiy noktası ${b}°C` : ''}.${b != null && a - b <= 2 ? ' İkisi birbirine çok yakın: sis veya pus oluşabilir.' : ''}`);
    }
    if ((m = t.match(/^Q(\d{4})$/))) return e('press', `QNH ${+m[1]} hPa: altimetreye girilen, deniz seviyesine indirgenmiş basınç.`);
    if ((m = t.match(/^A(\d{4})$/))) return e('press', `Altimetre ayarı ${m[1].slice(0, 2)}.${m[1].slice(2)} inHg.`);
    if (t === 'NSW') return e('wx', 'Önemli hava olayı sona erdi.');
    if (/^RE/.test(t) && WX.test(t)) return e('wx', `${wxText(t)} görüldü; şu anda devam etmiyor.`);
    if (WX.test(t) && /[A-Z]{2}/.test(t)) return e('wx', `${wxText(t)}.`);
    if (t === 'WS') return e('wx', 'Rüzgâr kesmesi (windshear) bildirildi.');
    return e('unk', 'Bu grup tanınamadı.');
  });
  // Groups that only make sense together are tapped together: "RWY29 32006KT 260V010" in the remarks,
  // and a wind with its direction variation. g = index of the first token of the group.
  const VAR = /^\d{3}V\d{3}$/;
  out.forEach((x, i) => {
    if (x.g != null) return;
    const wind = WIND.test(x.t) && VAR.test(toks[i + 1] || '') ? [i, i + 1] : null;
    const rwy = x.sec === 'rmk' && /^RWY\d{2}[LRC]?$/.test(x.t) ? [i] : null;
    if (rwy) for (let j = i + 1; j < toks.length && out[j].sec === 'rmk' && (WIND.test(toks[j]) || VAR.test(toks[j])); j++) rwy.push(j);
    const idx = rwy && rwy.length > 1 ? rwy : wind;
    if (!idx) return;
    for (const j of idx) out[j].g = i;
    // One plain sentence for the whole group instead of a line per token.
    const w = idx.map((j) => toks[j]).find((t) => WIND.test(t));
    const v = idx.map((j) => toks[j].match(VAR)).find(Boolean);
    if (w) {
      const s = windSentence(decodeMetar(w, { group: true }).wind, { kmh: true });
      out[i].gtext = `${rwy ? `Pist ${x.t.slice(3)}: r${s.slice(1)}` : s}${v ? `; yönü ${v[0].slice(0, 3)}° ile ${v[0].slice(4)}° arasında değişiyor` : ''}.`;
    }
  });
  return out;
}

// ---- TAF vs observation ----

// "0512" (day+hour) or "051230" (day+hour+min) -> Date, picking the month that lands nearest to now. Hour 24 = next day 00.
export function tafDate(s, now = new Date()) {
  if (!s) return null;
  const [day, hh, mm] = [+s.slice(0, 2), +s.slice(2, 4), s.length === 6 ? +s.slice(4) : 0];
  const at = (m) => new Date(Date.UTC(now.getUTCFullYear(), m, day, hh, mm));
  return [-1, 0, 1].map((o) => at(now.getUTCMonth() + o)).reduce((a, b) => (Math.abs(b - now) < Math.abs(a - now) ? b : a));
}

// What the TAF says for right now: the prevailing period (BASE/FM/BECMG already started) plus any TEMPO/PROB window open.
export function tafAt(t, now = new Date()) {
  if (!t || t.nil) return null;
  let prevailing = null;
  const temporary = [];
  for (const p of t.periods) {
    const from = tafDate(p.from, now);
    const to = p.to ? tafDate(p.to, now) : null;
    if (/TEMPO|PROB/.test(p.kind)) { if (from <= now && now < to) temporary.push(p); }
    else if (from <= now || p.kind === 'BASE') prevailing = p;
  }
  return prevailing && { prevailing, temporary };
}

const RANK = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 };
// Forecast period vs METAR: verdict is 'same' | 'worse' | 'better' (observation relative to forecast).
export function compareTaf(fc, d) {
  const [fcat, ocat] = [categoryOf(fc), categoryOf(d)];
  const diff = fcat && ocat ? RANK[ocat] - RANK[fcat] : 0;
  const dirDiff = fc.wind?.dir != null && d.wind?.dir != null ? Math.abs(((fc.wind.dir - d.wind.dir + 540) % 360) - 180) : null;
  return {
    fcat, ocat, verdict: diff > 0 ? 'worse' : diff < 0 ? 'better' : 'same',
    windSpdDiff: fc.wind?.spd != null && d.wind?.spd != null ? d.wind.spd - fc.wind.spd : null, dirDiff,
    fcCeil: ceiling(fc), ocCeil: ceiling(d),
  };
}

// Ray casting; coords are [lat, lon] pairs.
export function inPoly(lat, lon, coords) {
  let inside = false;
  for (let i = 0, j = coords.length - 1; i < coords.length; j = i++) {
    const [yi, xi] = coords[i], [yj, xj] = coords[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// ---------- Harita katmanları, kişisel eşikler, yakın meydanlar ----------
export const CLS = ['VFR', 'MVFR', 'IFR', 'LIFR'];
const bin = (v, lim) => (v < lim[0] ? 3 : v < lim[1] ? 2 : v < lim[2] ? 1 : 0); // lim ascending: below lim[0] is the worst class
// Each layer maps a decoded METAR to one of the four colour classes (VFR = good … LIFR = worst).
export const LAYER_FN = {
  cat: (d) => categoryOf(d),
  wind: (d) => { const k = Math.max(d.wind?.spd ?? 0, d.wind?.gust ?? 0); return CLS[k >= 35 ? 3 : k >= 25 ? 2 : k >= 15 ? 1 : 0]; },
  vis: (d) => (d.cavok || d.vis == null ? 'VFR' : CLS[bin(d.vis, [1500, 3000, 5000])]),
  ceil: (d) => { const c = ceiling(d); return c == null ? 'VFR' : CLS[bin(c, [500, 1000, 3000])]; },
};

// Personal alert thresholds th = { wind: kt, vis: m, ceil: ft }; a missing or 0 value means off.
export function breaches(d, th = {}) {
  const out = [];
  const k = Math.max(d.wind?.spd ?? 0, d.wind?.gust ?? 0);
  if (th.wind && k >= th.wind) out.push({ k: 'wind', text: `rüzgâr ${spdText(k)}` });
  if (th.vis && !d.cavok && d.vis != null && d.vis < th.vis) out.push({ k: 'vis', text: `görüş ${visText(d.vis)}` });
  const c = ceiling(d);
  if (th.ceil && c != null && c < th.ceil) out.push({ k: 'ceil', text: `tavan ${altText(c)}` });
  return out;
}

// Notification types the user can switch on or off (shared by the app and the push worker).
export const NOTIF_DEFAULT = { newObs: true, cat: true, ts: true, gust: true, th: true };

// Quiet hours: q = { from: 'HH:MM', to: 'HH:MM', tz }; the window may cross midnight. Falsy q = never quiet.
export function inQuiet(q, now = new Date()) {
  if (!q?.from || !q?.to) return false;
  const mins = (s) => { const [h, m] = String(s).split(':'); return (+h || 0) * 60 + (+m || 0); };
  let cur;
  try {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: q.tz || 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
    cur = mins(p);
  } catch { cur = now.getUTCHours() * 60 + now.getUTCMinutes(); }
  const a = mins(q.from), b = mins(q.to);
  if (a === b) return false;
  return a < b ? cur >= a && cur < b : cur >= a || cur < b;
}
const CATRANK = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 };
export function alertState(d, th = {}) {
  return {
    cat: categoryOf(d),
    ts: d.wx.some((w) => /TS/.test(w)) || d.clouds.some((c) => c.type === 'CB'),
    gust: (d.wind?.gust ?? d.wind?.spd ?? 0) >= 30,
    br: breaches(d, th).map((b) => b.k),
  };
}
// What got worse between the previous state and this report, as short Turkish phrases.
export function alertMsgs(old, d, th = {}, types = NOTIF_DEFAULT) {
  const n = alertState(d, th);
  const out = [];
  if (types.cat && n.cat && old.cat && CATRANK[n.cat] > CATRANK[old.cat] && CATRANK[n.cat] >= 2) out.push(`${old.cat} → ${n.cat}`);
  if (types.ts && n.ts && !old.ts) out.push('oraj / CB bildirildi');
  if (types.th && old.br) for (const b of breaches(d, th)) if (!old.br.includes(b.k)) out.push(`eşik aşıldı — ${b.text}`);
  if (types.gust && n.gust && !old.gust) out.push(`kuvvetli rüzgâr (${windText(d.wind)})`);
  return out;
}

const rad = (x) => (x * Math.PI) / 180;
export function distKm(a, b) { // haversine
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export function bearingDeg(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
export const dirTR = (deg) => ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'][Math.round(deg / 45) % 8];
// The n closest stations (with coordinates) within maxKm of `from`, nearest first.
// GAMET (ICAO Annex 3, App. 5): low-level area forecast. Section I = weather phenomena that matter for flying below FL150,
// Section II = the general picture (pressure systems, winds, cloud, freezing level...). Every field is turned into short
// plain-Turkish bullet points; cloud heights are always "taban" (base) and "tepe" (top), above ground (AGL).
const G_SEC1 = [['SFC WIND', 'Yüzey rüzgârı'], ['SFC VIS', 'Yüzey görüşü'], ['SIGWX', 'Önemli hava olayları'], ['SIG CLD', 'Önemli bulutlar'],
  ['MT OBSC', 'Dağ örtülmesi'], ['ICE', 'Buzlanma'], ['TURB', 'Türbülans'], ['SIGMET APPLICABLE', 'Geçerli SIGMET'], ['HAZARDOUS WX', 'Tehlikeli hava olayları']];
const G_SEC2 = [['PSYS', 'Basınç sistemleri'], ['WIND/T', 'Yüksekte rüzgâr ve sıcaklık'], ['CLD', 'Bulutlar'], ['FZLVL', 'Donma seviyesi (0 °C)'],
  ['MNM QNH', 'En düşük QNH'], ['SEA', 'Deniz'], ['VA', 'Volkanik kül']];
const G_LABEL = Object.fromEntries([...G_SEC1, ...G_SEC2]);

const G_DIR = { N: 'kuzeyinde', NE: 'kuzeydoğusunda', E: 'doğusunda', SE: 'güneydoğusunda', S: 'güneyinde', SW: 'güneybatısında', W: 'batısında', NW: 'kuzeybatısında' };
const G_DIR_TO = { N: 'kuzeye', NE: 'kuzeydoğuya', E: 'doğuya', SE: 'güneydoğuya', S: 'güneye', SW: 'güneybatıya', W: 'batıya', NW: 'kuzeybatıya' };
const G_WX = [
  ['TSRA', 'gök gürültülü sağanak'], ['SHRA', 'sağanak yağmur'], ['SHSN', 'kar sağanağı'], ['FZRA', 'dondurucu yağmur'], ['FZDZ', 'dondurucu çise'],
  ['RASN', 'karla karışık yağmur'], ['SNRA', 'karla karışık yağmur'], ['BCFG', 'parçalı sis'], ['RA', 'yağmur'], ['SN', 'kar'], ['DZ', 'çise'], ['GR', 'dolu'], ['GS', 'küçük dolu'],
  ['FG', 'sis'], ['BR', 'pus'], ['HZ', 'kuru pus'], ['FU', 'duman'], ['DU', 'toz'], ['SQ', 'bora (ani kuvvetli rüzgâr)'], ['TS', 'oraj'],
];
const G_CLOUD = [['CB', 'kümülonimbüs'], ['TCU', 'kule kümülüs'], ['CU', 'kümülüs'], ['SC', 'stratokümülüs'], ['AC', 'altokümülüs'], ['AS', 'altostratus'], ['ST', 'stratus'], ['NS', 'nimbostratus']];
const G_COVER = { FEW: 'az', SCT: 'dağınık', BKN: 'parçalı', OVC: 'kapalı' };
const G_WORDS = [
  ...G_WX, ...G_CLOUD, ['LCA', 'yer yer'], ['OCNL', 'ara sıra'], ['ISOL', 'tek tük'], ['FRQ', 'sık'], ['EMBD', 'gömülü'], ['WDSPR', 'yaygın'], ['AND', 've'],
  ['FBL', 'hafif'], ['MOD', 'orta'], ['SEV', 'şiddetli'], ...Object.entries(G_COVER),
];
const gFt = (n) => (+n).toLocaleString('tr-TR');
const gFL = (f) => `FL${f} (${gFt(+f * 100)} ft)`;
const gCoord = (c) => {
  let m;
  if ((m = c.match(/^([NS])(\d{2})(\d{2})?$/)) && !(m[3] > 59)) return `${m[1]}${m[2]}°${m[3] ? `${m[3]}′` : ''} enlemi`;
  if ((m = c.match(/^([EW])(\d{3})(\d{2})?$/)) && !(m[3] > 59)) return `${m[1]}${m[2]}°${m[3] ? `${m[3]}′` : ''} boylamı`;
  return /^[NS]\d/.test(c) ? `${c} enlemi` : /^[EW]\d/.test(c) ? `${c} boylamı` : c;
};
const gCap = (s) => (s ? s[0].toLocaleUpperCase('tr-TR') + s.slice(1) : s);
// "orta" alone reads oddly before "buzlanma": say "orta şiddette"
const gInt = (i) => (i === 'orta' ? 'orta şiddette' : i);

// Words, flight levels and coordinates inside a phrase, in reading order.
function gPhrase(v) {
  let s = ` ${v} `;
  // flight levels in one pass, so a level is never converted twice
  s = s.replace(/ (SFC\/|ABV |BLW )?FL(\d{3})(?:\/(\d{3}))? /g, (_, p, a, b) => {
    if (b) return ` ${gFL(a)} ile ${gFL(b)} arasında `;
    if (p === 'SFC/') return ` yüzeyden ${gFL(a)} seviyesine kadar `;
    return p === 'ABV ' ? ` ${gFL(a)} ve üzerinde ` : p === 'BLW ' ? ` ${gFL(a)} altında ` : ` ${gFL(a)} `;
  });
  s = s.replace(/\b(MOD|FBL)\/(SEV|MOD)\b/g, (_, a, b) => `${a === 'MOD' ? 'orta' : 'hafif'}–${b === 'SEV' ? 'şiddetli' : 'orta'}`);
  // a lat/lon pair is one point; a lone lat or lon is a parallel / meridian
  s = s.replace(/\b([NS]\d{2}(?:\d{2})?)(?: ([EW]\d{3}(?:\d{2})?))?\b/g, (_, a, b) => (b ? `${gCoord(a).replace(' enlemi', '')} ${gCoord(b).replace(' boylamı', '')} noktasında` : gCoord(a)))
    .replace(/\b([EW]\d{3}(?:\d{2})?)\b(?!°)/g, (_, c) => gCoord(c));
  s = s.replace(/\b(\d{2})\/(\d{2})\b/g, '$1–$2 UTC arası,');
  for (const [k, tr] of G_WORDS) s = s.replace(new RegExp(`\\b${k}\\b`, 'g'), tr);
  return s.replace(/\s+/g, ' ').replace(/ ,/g, ',').trim();
}

// "W OF E02830 ..." : a text splits where a new area starts.
const AREA = /(?=\b(?:N|NE|E|SE|S|SW|W|NW) OF |\b[NS]\d{2}(?:\d{2})? [EW]\d{3})/;
function gArea(chunk) {
  const m = chunk.match(/^(N|NE|E|SE|S|SW|W|NW) OF (LINE )?(\S+)\s*(.*)$/);
  if (!m) { const p = chunk.match(/^([NS]\d{2}(?:\d{2})? [EW]\d{3}(?:\d{2})?)\s*(.*)$/); return p ? { area: gPhrase(p[1]), rest: p[2] } : { area: '', rest: chunk }; }
  const ref = gCoord(m[3]);
  const base = ref.replace(/ (enlemi|boylamı)$/, '');
  const place = m[2] ? `${base} hattının` : /enlemi$/.test(ref) ? `${base} enleminin` : /boylamı$/.test(ref) ? `${base} boylamının` : `${ref} çevresinin`;
  return { area: `${place} ${G_DIR[m[1]]}`, rest: m[4] };
}
const gNil = (v) => /^(NIL|NONE)?[=.\s]*$/.test(v);
const gTrim = (s) => s.replace(/\s+(ve|,)\s*$/, '').trim();
const gAreas = (v, f) => {
  const t = v.match(/^(\d{2})\/(\d{2})\s+/); // a validity period in front: "06/10 N41 E040 3500"
  return v.slice(t ? t[0].length : 0).split(AREA).filter(Boolean).map((ch) => { const { area, rest } = gArea(ch.trim()); return gCap(gTrim(`${t ? `${t[1]}–${t[2]} UTC arası, ` : ''}${area ? `${area}: ` : ''}${f(rest)}`)); });
};

function gHeight(h) { // "2000/5000FT" or "2000FT"
  const m = h.match(/^(\d{3,5})(?:\/(\d{3,5}))?FT$/);
  return m ? (m[2] ? `taban ${gFt(m[1])} ft, tepe ${gFt(m[2])} ft (yerden)` : `taban ${gFt(m[1])} ft (yerden)`) : '';
}
// "FEW/SCT CU,SC 2000/5000FT, SCT AC 6000/12000FT": one bullet per layer group
function gClouds(v) {
  return v.replace(/\/\s+/g, '/').split(/,?\s+(?=(?:ISOL |OCNL |FRQ )?(?:EMBD )?(?:FEW|SCT|BKN|OVC)\b)/).map((c) => c.replace(/[,\s]+$/, '')).filter(Boolean).map((c) => {
    const m = c.match(/^((?:(?:ISOL|OCNL|FRQ|EMBD) )*)((?:FEW|SCT|BKN|OVC)(?:\/(?:FEW|SCT|BKN|OVC))*)\s*(.*?)\s*(\d{3,5}(?:\/\d{3,5})?FT)?$/);
    if (!m) return gCap(gPhrase(c));
    const types = m[3].split(/[,/\s]+/).filter(Boolean).map((t) => G_CLOUD.find(([k]) => k === t)?.[1] || t).join(', ');
    const cover = m[2].split('/').map((x) => G_COVER[x]).join('/');
    return gCap(`${m[1] ? `${gPhrase(m[1])} ` : ''}${cover} bulut${types ? ` (${types})` : ''}${m[4] ? ` — ${gHeight(m[4])}` : ''}`);
  });
}
// Icing / turbulence: "MOD ABV FL020", "W OF E02830 MOD/SEV SFC/FL040 E OF E02830 MOD/SEV FL030/070"
const gLevels = (v, what) => gAreas(v, (rest) => {
  const p = gPhrase(rest);
  const m = p.match(/^(hafif–orta|orta–şiddetli|hafif|orta|şiddetli)\s*(.*)$/);
  return m ? `${gInt(m[1])} ${what}${m[2] ? `, ${m[2]}` : ''}` : p;
});
// "3500", "1200M BCFG AND 0300 FG": distance in metres, with the phenomenon that causes it
function gVis(rest) {
  const s = gPhrase(rest.replace(/\b(\d{3,4})M?(?:\s+(BCFG|FG|BR|HZ|RA|SN|DZ|FU|DU|SHRA|SHSN|TSRA|RASN|SNRA|FZRA|FZDZ|GR|GS))?\b/g, (_, n, w) => `${gFt(+n)} m${w ? ` (${w})` : ''}`));
  return s;
}

const FIELD = {
  'SFC WIND': (v) => gAreas(v, (rest) => { const m = rest.match(/(?:(\d{3})\/)?(\d{2,3})\s?KT/); return `yüzey rüzgârı${m ? ` ${m[1] ? `${m[1]}° yönünden ` : ''}${+m[2]} kt` : ` ${gPhrase(rest)}`}`; }),
  'SFC VIS': (v) => gAreas(v, gVis),
  SIGWX: (v) => gAreas(v, gPhrase),
  'HAZARDOUS WX': (v) => gAreas(v, gPhrase),
  'MT OBSC': (v) => gAreas(v, gPhrase),
  'SIG CLD': (v) => v.split(AREA).filter(Boolean).flatMap((ch) => { const { area, rest } = gArea(ch.trim()); return gClouds(rest).map((x) => gCap(`${area ? `${area}: ` : ''}${x.toLocaleLowerCase('tr-TR')}`)); }),
  ICE: (v) => gLevels(v, 'buzlanma'),
  TURB: (v) => gLevels(v, 'türbülans'),
  PSYS: (v) => v.split(/(?=\b\d{2}\s?[HL]\s)/).filter(Boolean).map((p) => {
    // "06H 1024HPA STNR NC": at 06 UTC a High (H) / Low (L) of 1024 hPa, stationary, no change in intensity
    const m = p.match(/^(\d{2})\s?([HL])\s*(\d{3,4})\s*HPA\s*(.*)$/);
    if (!m) return gCap(gPhrase(p));
    const mv = m[4].match(/MOV\s+(N|NE|E|SE|S|SW|W|NW)\s+(\d+)\s*KT/);
    const how = [m[4].includes('STNR') ? 'durağan' : '', mv ? `${G_DIR_TO[mv[1]]} ${mv[2]} kt hızla ilerliyor` : '', /\bNC\b/.test(m[4]) ? 'şiddeti değişmiyor' : /\bWKN\b/.test(m[4]) ? 'zayıflıyor' : /\bINTSF\b/.test(m[4]) ? 'şiddetleniyor' : ''].filter(Boolean).join(', ');
    return `${m[1]}:00 UTC’de ${m[2] === 'H' ? 'yüksek' : 'alçak'} basınç merkezi, ${m[3]} hPa${how ? `; ${how}` : ''}`;
  }),
  'WIND/T': (v) => [...v.matchAll(/(\d{3,5})FT\s+(\d{3}|VRB)\/(\d{2,3})\s?KT\s+(?:(PS|MS)(\d{2})|0{1,2})/g)].map(([, h, d, s, sg, t]) =>
    `${gFt(h)} ft: rüzgâr ${d === 'VRB' ? 'değişken yönden' : `${d}° yönünden`} ${+s} kt, sıcaklık ${sg ? (sg === 'PS' ? '+' : '−') + +t : '0'} °C`),
  CLD: (v) => gClouds(v),
  FZLVL: (v) => [...v.matchAll(/(\d{3,5})FT/g)].map((m) => `${gFt(m[1])} ft (deniz seviyesinden)`),
  'MNM QNH': (v) => [...v.matchAll(/(\d{3,4})\s?HPA/g)].map((m) => `${m[1]} hPa`),
  SEA: (v) => { const t = v.match(/T(\d{2})/), h = v.match(/HGT\s*([\d.,]+(?:\s?-\s?[\d.,]+)?)\s?M/);
    return [t ? `Deniz suyu sıcaklığı ${t[1]} °C` : '', h ? `Dalga yüksekliği ${h[1].replace(/\s/g, '')} m` : ''].filter(Boolean); },
};
const NIL_TEXT = { 'SIGMET APPLICABLE': 'Yayın anında geçerli SIGMET yok', 'HAZARDOUS WX': 'Tehlikeli hava olayı yok', 'MT OBSC': 'Dağ örtülmesi yok', VA: 'Volkanik kül yok', SEA: 'Bilgi verilmemiş',
  ICE: 'Buzlanma beklenmiyor', TURB: 'Türbülans beklenmiyor', SIGWX: 'Önemli hava olayı yok', 'SIG CLD': 'Önemli bulut yok', 'SFC VIS': 'Önemli görüş kısıtı yok', 'SFC WIND': 'Önemli yüzey rüzgârı yok' };

export function explainGamet(text) {
  const body = text.replace(/^VALID \S+ \S+ /, '').replace(/^.*?FL\d+\s+/, '').replace(/=\s*$/, '');
  const i2 = body.search(/\bSECN II\b/);
  const parts = [[G_SEC1, 'I', 'Bölüm I — Uçuşu etkileyen hava olayları', body.slice(0, i2 < 0 ? undefined : i2)], [G_SEC2, 'II', 'Bölüm II — Genel hava durumu', i2 < 0 ? '' : body.slice(i2)]];
  const sections = parts.map(([keys, id, title, chunk]) => {
    chunk = chunk.replace(/\bSECN I{1,2}\b/, '');
    const re = new RegExp(`\\b(${keys.map(([k]) => k.replace(/ /g, '\\s').replace('/', '\\/')).join('|')})(?:\\s*\\((?:AMSL|AGL)\\))?\\s*:?`, 'g');
    const hits = [...chunk.matchAll(re)];
    const fields = hits.map((m, n) => {
      const key = m[1].replace(/\s+/g, ' ');
      const v = chunk.slice(m.index + m[0].length, hits[n + 1]?.index ?? chunk.length).trim().replace(/[=.]+$/, '');
      let items;
      if (key === 'SIGMET APPLICABLE') items = [/NIL/.test(v) ? NIL_TEXT[key] : gCap(gPhrase(v))];
      else if (gNil(v) || (key === 'HAZARDOUS WX' && /\bNIL\b/.test(v))) items = [NIL_TEXT[key] || 'Yok'];
      else items = (FIELD[key] ? FIELD[key](v) : []).filter(Boolean);
      if (!items?.length) items = [gCap(gPhrase(v))];
      return { key, label: G_LABEL[key], items };
    });
    return { id, title, fields };
  }).filter((s) => s.fields.length);
  return { sections };
}

export function nearest(list, from, n = 8, maxKm = 250) {
  return list.filter((s) => s.id !== from.id && s.lat != null && s.lon != null)
    .map((s) => ({ ...s, km: distKm(from, s), brg: bearingDeg(from, s) }))
    .filter((s) => s.km <= maxKm).sort((a, b) => a.km - b.km).slice(0, n);
}

// ---------- Rota ----------
// Where p lies relative to the straight leg a→b: km along it and km off to the side (flat-earth, fine for a few hundred km).
export function routeOffset(a, b, p) {
  const k = Math.cos(rad((a.lat + b.lat) / 2));
  const xy = (q) => [(q.lon - a.lon) * 111.32 * k, (q.lat - a.lat) * 110.57];
  const [bx, by] = xy(b), [px, py] = xy(p);
  const L2 = bx * bx + by * by;
  const t = L2 ? Math.max(0, Math.min(1, (px * bx + py * by) / L2)) : 0;
  return { along: t * Math.sqrt(L2), cross: Math.hypot(px - t * bx, py - t * by), total: Math.sqrt(L2) };
}
// Stations within maxKm of the leg a→b (not the ends themselves), in flight order, at most `n` of the closest to the line.
export function alongRoute(list, a, b, maxKm = 50, n = 10) {
  return list.filter((s) => s.lat != null && s.id !== a.id && s.id !== b.id)
    .map((s) => ({ s, ...routeOffset(a, b, s) }))
    .filter((x) => x.cross <= maxKm && x.along > 5 && x.along < x.total - 5)
    .sort((x, y) => x.cross - y.cross).slice(0, n)
    .sort((x, y) => x.along - y.along)
    .map((x) => ({ ...x.s, along: Math.round(x.along), cross: Math.round(x.cross) }));
}
// Points along the legs, for "does the route pass through this SIGMET area" ([lat, lon] pairs).
export function routeSamples(pts, step = 10) {
  const out = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const n = Math.max(1, Math.ceil(distKm(a, b) / step));
    for (let j = 0; j <= n; j++) out.push([a.lat + ((b.lat - a.lat) * j) / n, a.lon + ((b.lon - a.lon) * j) / n]);
  }
  return out;
}
export const routeCrosses = (pts, coords) => routeSamples(pts).some(([la, lo]) => inPoly(la, lo, coords));

// Worst forecast category the TAF gives around `when` (hours offsets from it), counting TEMPO/PROB as possible.
export function tafWorst(taf, when, offsets = [-1, 0, 1]) {
  if (!taf || taf.nil) return null;
  let worst = null;
  for (const o of offsets) {
    const at = tafAt(taf, new Date(when.getTime() + o * 3600e3));
    for (const p of at ? [at.prevailing, ...at.temporary] : []) if (p.cat && (!worst || RANK[p.cat] > RANK[worst])) worst = p.cat;
  }
  return worst;
}
// Rough alternate check from forecast categories (not the official planning minima: check the AIP).
// Destination IFR/LIFR around ETA → an alternate is needed; the alternate should stay VFR/MVFR for ETA..ETA+2 h.
export function altCheck(dstCat, altCat, hasAlt) {
  const need = dstCat && RANK[dstCat] >= 2;
  if (!hasAlt) return need ? { level: 'bad', text: `Varışta uçuş saati civarında ${dstCat} bekleniyor: yedek meydan gerekir.` } : null;
  if (!altCat) return { level: 'warn', text: 'Yedek meydan için TAF yok; uygunluk kontrol edilemedi.' };
  if (RANK[altCat] >= 2) return { level: 'bad', text: `Yedek meydanda ${altCat} bekleniyor: yedek olarak uygun görünmüyor.` };
  return { level: 'ok', text: `Yedek meydan uygun görünüyor (en kötü ${altCat})${need ? ` — varışta ${dstCat} bekleniyor, yedek bu yüzden gerekli` : ''}.` };
}
// "14:30" (UTC) -> Date: today, or the next day when that time is more than 2 h behind now (or before `after`).
export function utcTime(hhmm, now = new Date(), after = null) {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm || '');
  if (!m || +m[1] > 23 || +m[2] > 59) return null;
  let d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), +m[1], +m[2]));
  if (after ? d < after : d < now - 2 * 3600e3) d = new Date(d.getTime() + 86400e3);
  return d;
}
// "LTAC-LTFM-LTBA?via=LTAF.LTBF&gs=120" <-> {dep, dst, alt, via?, gs?}; via and gs only when present
export const routeKey = (r) => {
  const q = [r.via?.length ? `via=${r.via.join('.')}` : '', r.gs ? `gs=${r.gs}` : ''].filter(Boolean).join('&');
  return [r.dep, r.dst, r.alt].filter(Boolean).join('-') + (q ? `?${q}` : '');
};
export function parseRouteKey(s) {
  const [base, query = ''] = String(s || '').toUpperCase().split('?');
  const p = base.split('-');
  if (!(p.length >= 2 && p.length <= 3 && p.every((x) => /^[A-Z0-9]{4}$/.test(x)))) return null;
  const r = { dep: p[0], dst: p[1], alt: p[2] || '' };
  const q = Object.fromEntries(query.split('&').map((x) => x.split('=')));
  const via = (q.VIA || '').split('.').filter((x) => /^[A-Z0-9]{4}$/.test(x)).slice(0, 4);
  if (via.length) r.via = via;
  if (+q.GS >= 40 && +q.GS <= 700) r.gs = Math.round(+q.GS);
  return r;
}

// Map time slider: the class (fn: decoded view → 'VFR'…'LIFR') the TAF gives at `when`, the worst of the prevailing period and
// any TEMPO/PROB; null when the TAF does not cover that time.
export function tafClassAt(taf, when, fn) {
  if (!taf || taf.nil) return null;
  if (when < tafDate(taf.from, when) || when >= tafDate(taf.to, when)) return null;
  const at = tafAt(taf, when);
  return at ? [at.prevailing, ...at.temporary].map((p) => fn(p.d)).filter(Boolean).reduce((a, c) => (!a || CLS.indexOf(c) > CLS.indexOf(a) ? c : a), null) : null;
}

// ---------- SIGMET explainer ----------
// Turns one SIGMET (structured fields + raw text from AWC) into short Turkish lines: [{label, text}].
const SIG_HAZ = { TS: 'oraj', TURB: 'türbülans', ICE: 'buzlanma', VA: 'volkanik kül', MTW: 'dağ dalgası', TC: 'tropik siklon', DS: 'toz fırtınası', SS: 'kum fırtınası', RDOACT: 'radyoaktif bulut', FZRA: 'donan yağmur', GR: 'dolu' };
const SIG_QUAL = { SEV: 'şiddetli', EMBD: 'bulutların içine gömülü', OBSC: 'görünmeyen (bulutla örtülü)', FRQ: 'sık', HVY: 'yoğun', ISOL: 'tek tük', OCNL: 'ara sıra', SQL: 'sağanak hattı' };
const SIG_SIDE = { N: 'kuzeyinde', NE: 'kuzeydoğusunda', E: 'doğusunda', SE: 'güneydoğusunda', S: 'güneyinde', SW: 'güneybatısında', W: 'batısında', NW: 'kuzeybatısında' };
const SIG_MOV = { N: 'kuzeye', NE: 'kuzeydoğuya', E: 'doğuya', SE: 'güneydoğuya', S: 'güneye', SW: 'güneybatıya', W: 'batıya', NW: 'kuzeybatıya' };
const sigPt = (s) => s.replace(/([NS])(\d{2})(\d{2})? ([EW])(\d{3})(\d{2})?/g, (_, a, la, lm, b, lo, lom) => `${la}°${lm ? `${lm}′` : ''}${a === 'N' ? 'K' : 'G'} ${lo}°${lom ? `${lom}′` : ''}${b === 'E' ? 'D' : 'B'}`);
const sigFl = (ft) => (ft == null ? null : ft >= 18000 ? `FL${String(Math.round(ft / 100)).padStart(3, '0')}` : `${ft.toLocaleString('tr-TR')} ft`);
const sigHm = (t) => { const d = new Date(t * 1000); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };

function sigArea(a) {
  a = a.trim();
  if (!a) return '';
  if (/ENTIRE FIR|ENTIRE UIR/.test(a)) return 'FIR’in tamamı';
  let m = a.match(/^(N|NE|E|SE|S|SW|W|NW) OF LINE (.+)$/);
  if (m) return `${sigPt(m[2]).replace(/ - /g, ' → ')} hattının ${SIG_SIDE[m[1]]}`;
  m = a.match(/^(N|S|E|W) OF ([NSEW]\d+)$/);
  if (m) return `${gCoord(m[2]).replace(' enlemi', ' enleminin').replace(' boylamı', ' boylamının')} ${SIG_SIDE[m[1]]}`;
  m = a.match(/^WI (.+)$/);
  if (m) {
    const pts = [...m[1].matchAll(/([NS])(\d{2})(\d{2})? ([EW])(\d{3})(\d{2})?/g)];
    if (pts.length > 4) {
      const la = pts.map((p) => (+p[2] + (+p[3] || 0) / 60) * (p[1] === 'S' ? -1 : 1)), lo = pts.map((p) => (+p[5] + (+p[6] || 0) / 60) * (p[4] === 'W' ? -1 : 1));
      const f = (x) => `${Math.abs(Math.round(x * 10) / 10)}°`;
      return `${pts.length} köşeli bir alanın içinde (haritada çizili); yaklaşık ${f(Math.min(...la))}–${f(Math.max(...la))} ${la[0] < 0 ? 'G' : 'K'} enlemleri, ${f(Math.min(...lo))}–${f(Math.max(...lo))} ${lo[0] < 0 ? 'B' : 'D'} boylamları`;
    }
    return `${sigPt(m[1]).replace(/ - /g, ' → ')} noktalarıyla çevrili alanın içinde`;
  }
  return gPhrase(sigPt(a)).replace(/\s+/g, ' ').trim();
}

export function explainSigmet(g) {
  const out = [];
  const body = String(g.raw || '').replace(/\s+/g, ' ').replace(/^.*?VALID \d{6}\/\d{6} [A-Z]{4}- ?/, '').replace(/=$/, '').trim();
  const fir = body.match(/^[A-Z]{4} (.*?FIR(?:\/UIR)?)\b/);
  const oc = body.match(/\b(OBS|FCST)(?: AT (\d{2})(\d{2})Z)?\b/);
  const hz = SIG_HAZ[g.hazard] || g.hazard || 'hava olayı';
  const q = g.qualifier ? `${SIG_QUAL[g.qualifier] || g.qualifier} ` : '';
  out.push({ label: 'Olay', text: `${gCap(`${q}${hz}`)}${oc ? (oc[1] === 'OBS' ? ' gözlendi' : ' tahmin ediliyor') : ''}${oc?.[2] ? ` (${oc[2]}:${oc[3]} UTC itibarıyla)` : ''}` });
  const after = oc ? body.slice(oc.index + oc[0].length).trim() : '';
  const area = sigArea(after.split(/\s(?:TOP|ABV|BLW|SFC\/|FL\d{3}|MOV|STNR|NC|INTSF|WKN)\b/)[0]);
  if (area) out.push({ label: 'Alan', text: gCap(area) });
  const lv = g.base != null && g.top != null ? `${sigFl(g.base)} ile ${sigFl(g.top)} arasında` : g.top != null ? `${g.base === 0 ? 'yüzeyden' : 'tabanı belirtilmemiş,'} ${sigFl(g.top)} seviyesine kadar` : g.base != null ? `${sigFl(g.base)} ve üzerinde` : '';
  if (lv) out.push({ label: 'Yükseklik', text: gCap(lv) });
  const mv = body.match(/\bMOV ([NSEW]{1,3})(?: (\d+)\s?(KT|KMH))?\b/);
  if (/\bSTNR\b/.test(body)) out.push({ label: 'Hareket', text: 'Hareketsiz' });
  else if (mv && SIG_MOV[mv[1]]) out.push({ label: 'Hareket', text: `${gCap(SIG_MOV[mv[1]])} doğru ilerliyor${mv[2] ? `, ${mv[2]} ${mv[3] === 'KT' ? 'kt' : 'km/sa'} hızla` : ''}` });
  out.push({ label: 'Gelişim', text: g.chng === 'INTSF' ? 'Şiddetleniyor' : g.chng === 'WKN' ? 'Zayıflıyor' : 'Değişmiyor' });
  if (g.from && g.to) out.push({ label: 'Geçerlilik', text: `${sigHm(g.from)}–${sigHm(g.to)} UTC` });
  if (fir) out.push({ label: 'Bölge', text: fir[1] });
  return out;
}

// ---------- Rota planı: bacaklar, süre, karar özeti ----------
// pts: [{id, lat, lon}] in flight order; gs: ground speed in kt (0/undefined = unknown); etd: Date|null.
// Per leg: distance, true course and (with gs) the time; per point: the clock time when ETD and gs are known.
export function routePlan(pts, gs = 0, etd = null) {
  const legs = [];
  let km = 0, min = 0;
  const cum = [0];
  const times = [etd || null];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    const d = distKm(a, b);
    const m = gs > 0 ? Math.round((d / 1.852 / gs) * 60) : null;
    legs.push({ from: a.id, to: b.id, km: d, nm: Math.round(d / 1.852), crs: Math.round(bearingDeg(a, b)) % 360, min: m });
    km += d; cum.push(km);
    if (m != null) min += m;
    times.push(etd && gs > 0 ? new Date(etd.getTime() + min * 60000) : null);
  }
  return { legs, km, nm: Math.round(km / 1.852), min: gs > 0 ? min : null, times, cum };
}
export const durText = (min) => (min == null ? '' : min < 60 ? `${min} dk` : `${Math.floor(min / 60)} sa ${String(min % 60).padStart(2, '0')} dk`);

// One verdict for the whole route from what the briefing already knows. stops: [{id, role, cat, win, timed, metar}] where
// `win` is the worst TAF category around the flight time and `cat` the latest METAR. Rule of thumb, not a go/no-go decision.
export function routeVerdict(stops, chk = null, sigCount = 0) {
  const reasons = [];
  let level = 'ok';
  const up = (l) => { if ((l === 'bad') || (l === 'warn' && level === 'ok')) level = l; };
  for (const s of stops) {
    const eff = s.timed ? (s.win || s.cat) : s.cat;
    const where = `${s.id}${s.timed ? ' (uçuş saatinde)' : ''}`;
    if (!s.metar && !s.win) { up('warn'); reasons.push({ level: 'warn', text: `${s.id}: güncel veri yok` }); continue; }
    if (eff && RANK[eff] >= 2) { up('bad'); reasons.push({ level: 'bad', text: `${where}: ${eff} bekleniyor` }); }
    else if (eff === 'MVFR') { up('warn'); reasons.push({ level: 'warn', text: `${where}: MVFR` }); }
  }
  if (sigCount) { up('warn'); reasons.push({ level: 'warn', text: `Rotada ${sigCount} SIGMET` }); }
  if (chk && chk.level !== 'ok') { up(chk.level); reasons.push({ level: chk.level, text: chk.text }); }
  if (!reasons.length) reasons.push({ level: 'ok', text: 'Rotadaki meydanlarda belirgin bir kısıt görünmüyor' });
  return { level, reasons };
}
