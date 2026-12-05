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

// METAR comes out at :20 and :50 UTC - never earlier, but sometimes up to ~6 min late - and a SPECI can come any time.
// Around those minutes data is fetched more often (worker cache, cron and the open app all use this).
export const inReportWindow = (d = new Date()) => { const m = d.getUTCMinutes(); return (m >= 20 && m <= 34) || m >= 50 || m <= 4; };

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
  return { cat, why, rule: CAT_RULE[cat] };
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
// Risk flags worth a glance; rules of thumb, not a substitute for SIGMET/AIRMET.
export function hazards(d) {
  const h = [];
  const add = (lvl, text) => h.push({ lvl, text });
  if (d.wx.some((w) => /TS/.test(w)) || d.clouds.some((c) => c.type === 'CB')) add('bad', 'Oraj veya CB bulutu');
  else if (d.clouds.some((c) => c.type === 'TCU')) add('warn', 'Gelişen konvektif bulut (TCU)');
  if (d.wx.some((w) => /FZ/.test(w))) add('bad', 'Donan yağış veya sis');
  else if (d.temp != null && d.temp <= 3 && d.temp >= -15 && (d.wx.some((w) => WET.test(w)) || d.clouds.some((c) => /BKN|OVC/.test(c.cover)))) add('warn', 'Buzlanma riski');
  if (d.wx.some((w) => /GR|\+/.test(w))) add('bad', 'Kuvvetli yağış veya dolu');
  if (d.vis != null && d.vis < 1500) add('bad', 'Düşük görüş');
  const ceil = ceiling(d);
  if (ceil != null && ceil < 500) add('bad', 'Çok alçak tavan');
  if ((d.wind?.gust ?? 0) >= 25 || (d.wind?.spd ?? 0) >= 20) add('warn', 'Kuvvetli rüzgâr veya hamle');
  if (d.temp != null && d.dewp != null && d.temp - d.dewp <= 2 && !d.wx.some((w) => /FG/.test(w))) add('warn', 'Sis veya pus oluşabilir (sıcaklık ile çiy noktası çok yakın)');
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
    if (ceil != null) out.push(`Bulut tavanı ${fmtN(ceil)} ft.`);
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
      const type = c.type ? ` ${cloudTypeText(c.type)} (${CLOUD_NOTE[c.type] || 'bulut türü'}).` : '';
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
// GAMET: break the raw text into its labelled fields and put each in plain Turkish.
const GAMET_KEYS = [
  ['SFC WIND', 'Yüzey rüzgârı'], ['SFC VIS', 'Yüzey görüşü'], ['SIGWX', 'Önemli hava olayları'], ['SIG CLD', 'Önemli bulutlar'],
  ['MT OBSC', 'Dağ örtülmesi'], ['ICE', 'Buzlanma'], ['TURB', 'Türbülans'], ['SIGMET APPLICABLE', 'Geçerli SIGMET'], ['HAZARDOUS WX', 'Tehlikeli hava olayları'],
  ['PSYS', 'Basınç sistemleri'], ['WIND/T', 'Yüksekte rüzgâr ve sıcaklık'], ['CLD', 'Bulutlar'], ['FZLVL', 'Donma seviyesi'], ['MNM QNH', 'En düşük QNH'],
  ['SEA', 'Deniz'], ['VA', 'Volkanik kül'],
];
const GAMET_WORDS = [
  [/\bNIL\b/g, 'yok'], [/\bLCA\b/g, 'yer yer'], [/\bOCNL\b/g, 'ara sıra'], [/\bFBL\b/g, 'hafif'], [/\bMOD\b/g, 'orta'], [/\bSEV\b/g, 'şiddetli'],
  [/\bABV\b/g, 'üzerinde'], [/\bBLW\b/g, 'altında'], [/\bSFC\b/g, 'yüzey'], [/\bAND\b/g, 've'], [/\bTSRA\b/g, 'gök gürültülü sağanak'], [/\bSHRA\b/g, 'sağanak yağmur'],
  [/\bSHSN\b/g, 'kar sağanağı'], [/\bRASN\b/g, 'karla karışık yağmur'], [/\bSNRA\b/g, 'karla karışık yağmur'], [/\bRA\b/g, 'yağmur'], [/\bSN\b/g, 'kar'], [/\bDZ\b/g, 'çise'],
  [/\bBCFG\b/g, 'parçalı sis'], [/\bFG\b/g, 'sis'], [/\bBR\b/g, 'pus'], [/\bHZ\b/g, 'hafif sis'], [/\bTS\b/g, 'oraj'], [/\bFZRA\b/g, 'dondurucu yağmur'],
  [/\bSTNR\b/g, 'durağan'], [/\bNC\b/g, 'değişmiyor'], [/\bWKN\b/g, 'zayıflıyor'], [/\bINTSF\b/g, 'şiddetleniyor'], [/\bMOV\b/g, 'hareket'],
  [/\bFEW\b/g, 'az'], [/\bSCT\b/g, 'dağınık'], [/\bBKN\b/g, 'parçalı'], [/\bOVC\b/g, 'kapalı'], [/\bCB\b/g, 'kümülonimbüs'], [/\bTCU\b/g, 'kule kümülüs'],
  [/\bCU\b/g, 'kümülüs'], [/\bSC\b/g, 'stratokümülüs'], [/\bAC\b/g, 'altokümülüs'], [/\bAS\b/g, 'altostratus'], [/\bST\b/g, 'stratus'], [/\bNS\b/g, 'nimbostratus'],
  [/\bHPA\b/g, 'hPa'], [/\bKT\b/g, 'kt'], [/(\d)KT\b/g, '$1 kt'], [/(\d)HPA\b/g, '$1 hPa'], [/\bHGT\b/g, 'dalga yüksekliği'], [/\bAMSL\b/g, 'deniz seviyesinden'], [/\bAGL\b/g, 'yerden'],
];
const GAMET_DIR = { N: 'kuzeyi', NE: 'kuzeydoğusu', E: 'doğusu', SE: 'güneydoğusu', S: 'güneyi', SW: 'güneybatısı', W: 'batısı', NW: 'kuzeybatısı' };
export function explainGamet(text) {
  const body = text.replace(/^VALID \S+ \S+ /, '').replace(/^.*?FL\d+ /, '');
  const secs = body.split(/\bSECN (?=I)/).filter(Boolean);
  const keyRe = new RegExp(`\\b(${GAMET_KEYS.map(([k]) => k.replace(/[/ ]/g, (c) => (c === ' ' ? '\\s' : '\\/'))).join('|')})(?:\\s*\\((?:AMSL|AGL)\\))?\\s*:?`, 'g');
  const rows = [];
  for (const m of body.matchAll(keyRe)) rows.push({ i: m.index, end: m.index + m[0].length, k: m[1].replace(/\s+/g, ' ') });
  const out = rows.map((r, n) => {
    const v = body.slice(r.end, (rows[n + 1]?.i ?? body.length)).replace(/\bSECN I+\s*$/, '').replace(/=$/, '').trim();
    return { key: r.k, label: GAMET_KEYS.find(([k]) => k === r.k)?.[1] || r.k, text: gametWords(v) };
  });
  return secs.length ? out : [];
}
function gametWords(v) {
  let s = v;
  // "1000FT 350/06KT PS02": height, wind and temperature (PS = plus, MS = minus, a lone 0 = zero)
  s = s.replace(/(\d{3,5})FT (\d{3})\/(\d{2,3})KT (?:(PS|MS)(\d{2})|0{1,2})/g, (_, h, dir, spd, sg, t) => `${(+h).toLocaleString('tr-TR')} ft: ${dir}° ${+spd} kt, ${sg ? (sg === 'PS' ? '+' : '−') + +t : '0'}°C;`);
  s = s.replace(/(\d{3,5})\/(\d{3,5})FT/g, (_, a, b) => `${(+a).toLocaleString('tr-TR')}–${(+b).toLocaleString('tr-TR')} ft`).replace(/(\d{3,5})FT/g, (_, a) => `${(+a).toLocaleString('tr-TR')} ft`);
  s = s.replace(/\b(N|NE|E|SE|S|SW|W|NW) OF (LINE )?([A-Z]{0,4}\d*(?:\.\d+)?[A-Z0-9]*)/g, (_, d, line, ref) => `${line ? `${ref} hattının ` : `${ref} noktasının `}${GAMET_DIR[d]}`);
  s = s.replace(/\bFL(\d{3})\b/g, (_, f) => `FL${f} (${(+f * 100).toLocaleString('tr-TR')} ft)`).replace(/\bFL(\d{3})\/(\d{3})\b/g, 'FL$1–$2');
  s = s.replace(/\bT(\d{2})\b/g, 'sıcaklık $1°C,').replace(/\b(\d{2})H\b/g, '$1 saatlik').replace(/(\d)M\b/g, '$1 m');
  for (const [re, tr] of GAMET_WORDS) s = s.replace(re, tr);
  return s.replace(/\s+/g, ' ').replace(/ :/g, ':').trim();
}

export function nearest(list, from, n = 8, maxKm = 250) {
  return list.filter((s) => s.id !== from.id && s.lat != null && s.lon != null)
    .map((s) => ({ ...s, km: distKm(from, s), brg: bearingDeg(from, s) }))
    .filter((s) => s.km <= maxKm).sort((a, b) => a.km - b.km).slice(0, n);
}
