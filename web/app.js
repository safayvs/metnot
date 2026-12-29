import {
  obsDate, latest, sortByTime, decodeMetar, decodeTaf, categoryOf, ceiling, humidity,
  windComponents, runwayEnds, sunTimes, wxText, windText, visText, COVER_TR, cloudTypeText, TREND_TR,
  explainTokens, summaryTR, hazards, lowestBase, octas, tafAt, tafDate, compareTaf, inPoly, units, spdText, altText, pressText,
  CLS, LAYER_FN, breaches as breachesOf, nearest, dirTR, alertState, alertMsgs, NOTIF_DEFAULT, inQuiet, explainGamet, categoryWhy, inReportWindow,
  tafClassAt, explainSigmet, routePlan, routeVerdict, durText, alongRoute, routeCrosses, tafWorst, altCheck, utcTime, routeKey, parseRouteKey,
} from './wx.js';
import { routeMapSvg } from './routemap.js';
import { t as tt, getLang, setLang, translateStatic } from './i18n.js';
import { startEnDom, trEn } from './i18n-en.js';
import { ILLER } from './tr-iller.js';
import { KOMSU } from './tr-komsu.js';
import { WORLD } from './world.js';
import { raw, esc, val, html, pad, hhmmZ } from './tpl.js';
import { chartsBlock } from './charts.js';
import { MAP, mx, my, mpath, createZoom } from './mapkit.js';

// ---------- small helpers ----------

const $ = (s) => document.querySelector(s);
const view = $('#view');

const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const FAV = 'metnot.favs';
const LAST = 'metnot.last';
const SET = 'metnot.settings';
let favs = store.get(FAV, store.get('metnot.ids', ['LTAD', 'LTAC', 'LTFM', 'LTBI']));
let settings = { autoRefresh: true, theme: 'auto', speed: 'kt', alt: 'ft', press: 'hPa', xw: 15, alerts: false, push: false, notif: {}, ...store.get(SET, {}) };
const media = matchMedia('(prefers-color-scheme: light)');
function applyPrefs() {
  Object.assign(units, { speed: settings.speed, alt: settings.alt, press: settings.press });
  const t = settings.theme === 'auto' ? (media.matches ? 'light' : 'dark') : settings.theme;
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]').content = t === 'light' ? '#f2f5fa' : '#08142a';
}
media.addEventListener('change', applyPrefs);
applyPrefs();
const saveSettings = () => store.set(SET, settings);
const STALE_MIN = 60;
const TZ_TR = 'Europe/Istanbul';

const hhmmTR = (d) => d.toLocaleTimeString('tr-TR', { timeZone: TZ_TR, hour: '2-digit', minute: '2-digit' });
const norm = (s) => s.toLocaleUpperCase('tr').replace(/[İIı]/g, 'I').replace(/Ş/g, 'S').replace(/Ç/g, 'C').replace(/Ğ/g, 'G').replace(/Ü/g, 'U').replace(/Ö/g, 'O');
function ageText(ms) {
  const min = Math.max(0, Math.round(ms / 60000));
  return min < 60 ? tt('{n} dk önce', { n: min }) : min < 48 * 60 ? tt('{h} sa {m} dk önce', { h: Math.floor(min / 60), m: min % 60 }) : tt('{n} gün önce', { n: Math.round(min / 1440) });
}
const tafTime = (s) => (s ? (s.length === 6 ? `${s.slice(0, 2)}/${s.slice(2, 4)}:${s.slice(4)}Z` : `${s.slice(0, 2)}/${s.slice(2)}Z`) : '');

// ---------- icons (inline SVG, stroke) ----------
const I = (p, cls = '') => raw(`<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`);
const ic = {
  pano: I('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'),
  list: I('<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>'),
  info: I('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'),
  star: I('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'),
  starOn: I('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', 'fill'),
  refresh: I('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>'),
  back: I('<path d="M15 5l-7 7 7 7"/>'),
  check: I('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  x: I('<path d="M6 6l12 12M18 6L6 18"/>'),
  share: I('<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>'),
  map: I('<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>'),
  route: I('<circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="5.5" r="2.5"/><path d="M8 18.5h6a3.5 3.5 0 0 0 0-7h-4a3.5 3.5 0 0 1 0-7h5.5"/>'),
  ext: I('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'),
  up: I('<path d="M6 15l6-6 6 6"/>'),
  down: I('<path d="M6 9l6 6 6-6"/>'),
  next: I('<path d="M9 5l7 7-7 7"/>'),
  copy: I('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
  shield: I('<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/>'),
  search: I('<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'),
  sun: I('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
  plane: I('<path d="M10.5 21l1.5-1.5V14l8 3v-2l-8-5V4.5a1.5 1.5 0 0 0-3 0V10l-8 5v2l8-3v5.5L10.5 21z" transform="translate(1.5 0)"/>'),
  warn: I('<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>'),
};

// ---------- data ----------
const BASE = new URL('.', import.meta.url).pathname;
const baseUrl = (p) => BASE + (p.startsWith('/') ? p.slice(1) : p);
let catalog = {};
const catalogReady = fetch(baseUrl('stations.json'))
  .then((r) => r.json())
  .then((list) => { catalog = Object.fromEntries(list.map((s) => [s.id, s])); })
  .catch(() => {});

// Network first; the last good answer per URL is kept for offline use and marked as such.
let freshUntil = 0;
async function api(path) {
  const key = `metnot.cache:${path}`;
  const fetchPath = Date.now() < freshUntil ? `${path}${path.includes('?') ? '&' : '?'}fresh=1` : path;
  try {
    const r = await fetch(baseUrl(fetchPath));
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const data = await r.json();
    try { store.set(key, data); } catch { /* quota: offline copy is a nice-to-have */ }
    return { data, offline: false };
  } catch (e) {
    const data = store.get(key, null);
    if (data) return { data, offline: true };
    throw e;
  }
}

const INTL_KEY = 'metnot.intl';
const LAST_WX = 'metnot.lastWx';
const worldMap = Object.fromEntries(WORLD.map((s) => [s.id, s]));
let intlCache = store.get(INTL_KEY, {});
let lastWx = store.get(LAST_WX, {});
const stationMeta = (id) => catalog[id] || intlCache[id] || worldMap[id] || null;
function rememberStations(stations) {
  let changed = false;
  for (const [id, s] of Object.entries(stations || {})) {
    if (s && !s.error && (s.metar?.length || s.taf?.length)) {
      lastWx[id] = { metar: s.metar || [], taf: s.taf || [], source: s.source, savedAt: Date.now() };
      changed = true;
    }
  }
  if (changed) try { store.set(LAST_WX, lastWx); } catch {}
}
function resolveStation(id, st) {
  if (st && !st.error && (st.metar?.length || st.taf?.length)) return { st, fromMem: false };
  if (lastWx[id]) return { st: { ...lastWx[id], stale: true }, fromMem: true };
  return { st, fromMem: false };
}

async function airport(id) {
  await catalogReady;
  if (catalog[id]) return catalog[id];
  if (intlCache[id]?.lat != null) return intlCache[id];
  try {
    const a = (await api(`/api/airport?ids=${id}`)).data[id];
    if (a) {
      const merged = { ...worldMap[id], ...a, name: worldMap[id]?.name || a.name, site: worldMap[id]?.site || a.site || '', intl: true };
      intlCache[id] = merged;
      try { store.set(INTL_KEY, intlCache); } catch {}
      return merged;
    }
  } catch {}
  return worldMap[id] || null;
}

async function hydrateForeign(ids) {
  const missing = ids.filter((id) => !id.startsWith('LT') && !stationMeta(id));
  if (!missing.length) return false;
  try {
    const res = (await api(`/api/airport?ids=${missing.slice(0, 20).join(',')}`)).data || {};
    let changed = false;
    for (const [id, a] of Object.entries(res)) {
      if (a) { intlCache[id] = { ...a, intl: true }; changed = true; }
    }
    if (changed) try { store.set(INTL_KEY, intlCache); } catch {}
    return changed;
  } catch { return false; }
}

// ---------- shared pieces ----------
const catBadge = (c, big, old, m, id) => html`<span class="cat ${c || 'NA'} ${big ? 'big' : ''} ${old ? 'old' : ''}" title="${old ? 'Eski rasat — güncel olmayabilir' : m ? 'Neden bu kategori? Dokunun' : 'Uçuş kategorisi'}"${m && c ? raw(' role="button" tabindex="0"') : ''} ${m && c ? html`data-action="catwhy" data-id="${id}" data-m="${m}"` : ''}>${c || '—'}</span>`;
// civ | mil | joint | closed — one word per aerodrome, used by the filters, the map and the badges.
const useOf = (s) => (s.intl ? 'intl' : s.closed ? 'closed' : s.mil ? 'mil' : s.joint ? 'joint' : 'civ');
const USES = [['all', 'Tümü'], ['civ', 'Sivil'], ['mil', 'Askeri'], ['joint', 'Ortak'], ['intl', 'Yabancı']];
const foreignBadge = (id) => (id && !id.startsWith('LT') ? html`<span class="tag foreign" title="Türkiye dışı meydan">${tt('Yabancı')}</span>` : '');
const milBadge = (s) => (s?.mil ? html`<span class="tag mil" title="Askeri meydan">${ic.shield}Askeri</span>`
  : s?.joint ? html`<span class="tag mil" title="Sivil havalimanı; aynı alanda askeri üs de var">${ic.shield}Ortak</span>`
  : s?.closed ? html`<span class="tag" title="Hizmet dışı">Kapalı</span>` : '');
const isFav = (id) => favs.includes(id);

// Optional group per favourite ("Eğitim", "Yedekler"…). Members of a group are kept next to each other in `favs`.
const GRP = 'metnot.groups';
let groups = store.get(GRP, {});
const grpOf = (id) => groups[id] || '';
const hasGroups = () => favs.some(grpOf);
function setGroup(id, name) {
  groups = { ...groups };
  if (name) groups[id] = name; else delete groups[id];
  store.set(GRP, groups);
  const rest = favs.filter((f) => f !== id);
  const last = rest.map(grpOf).lastIndexOf(name || '');
  rest.splice(last + 1, 0, id);
  saveFavs(rest);
}
// html for a list of favourites with a heading wherever the group changes (only once any group exists).
const grouped = (ids, one, li) => { const g = hasGroups(); return ids.map((id, i) => { const label = g && (!i || grpOf(ids[i - 1]) !== grpOf(id)) ? grpOf(id) || 'Genel' : '';
  return html`${label ? (li ? html`<li class="grp-head">${label}</li>` : html`<h3 class="grp-head">${label}</h3>`) : ''}${one(id, i)}`; }); };
// big = labelled pill (detail page), otherwise a star icon.
const favBtn = (id, big) => html`<button class="${big ? 'fav-toggle' : 'icon-btn'} star ${isFav(id) ? 'on' : ''}" data-action="fav" data-id="${id}" ${big ? raw('data-big="1"') : ''}
  aria-pressed="${isFav(id)}" aria-label="${isFav(id) ? `${id} favorilerden çıkar` : `${id} favorilere ekle`}" title="${isFav(id) ? 'Favorilerden çıkar' : 'Favorilere ekle'}">${isFav(id) ? ic.starOn : ic.star}</button>`;

let panoStale = false; // favourites changed from the Pano search box; redraw when it closes
const MAX_FAV = 20; // /api/wx takes at most 20 stations per call

function saveFavs(next) {
  favs = next;
  store.set(FAV, favs);
  syncPush();
  // Redraw every star on screen; the favourites pages also re-list.
  document.querySelectorAll('[data-action="fav"]').forEach((b) => { b.outerHTML = val(favBtn(b.dataset.id, !!b.dataset.big)); });
  const r = location.hash.split('/')[1] || '';
  if (r === 'fav') paintFavs();
  // Pano re-fetches; skip while the user is typing in its search box.
  else if (r === 'map') document.querySelectorAll('.st').forEach((g) => { g.querySelector('.favring')?.remove(); if (isFav(g.dataset.id)) g.insertAdjacentHTML('beforeend', '<circle class="favring" r="10"/>'); });
  else if (r === '') { if (document.activeElement?.matches('#q')) panoStale = true; else route(); }
}

function toggleFav(id) {
  const before = favs;
  if (isFav(id)) saveFavs(favs.filter((f) => f !== id));
  else if (favs.length >= MAX_FAV) return toast(`En fazla ${MAX_FAV} favori eklenebilir`, null, 'warn');
  else saveFavs([...favs, id]);
  toast(isFav(id) ? `${id} favorilere eklendi` : `${id} favorilerden çıkarıldı`, () => saveFavs(before));
}

// Toasts stack bottom-centre (CSS). The progress bar's animationend closes them, so hovering (which pauses it) keeps one open.
const TOAST_MS = 4500;
function dismissToast(el) {
  if (!el.isConnected || el.classList.contains('out')) return;
  el.classList.add('out');
  setTimeout(() => el.remove(), 180);
}
const catToastKind = (cat) => (cat === 'IFR' || cat === 'LIFR' ? 'ifr' : cat === 'VFR' || cat === 'MVFR' ? 'vfr' : 'warn');

function toast(msg, undo, kind = 'ok', href = null) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = `toast ${kind}${href ? ' link' : ''}`;
  el.style.setProperty('--dur', `${undo ? TOAST_MS + 1500 : TOAST_MS}ms`);
  const icSvg = kind === 'warn' || kind === 'ifr' ? ic.warn : ic.check;
  const content = typeof msg === 'object' && msg?.title
    ? html`<span class="t-title">${msg.title}</span><span class="t-sub">${msg.body}</span>`
    : msg;
  el.innerHTML = val(html`<span class="t-ic">${icSvg}</span><span class="t-msg">${content}</span>
    ${undo ? html`<button class="t-act" data-action="undo">${tt('Geri al')}</button>` : ''}
    <button class="t-x" data-action="toast-x" aria-label="${tt('Kapat')}">${ic.x}</button><i class="t-bar"></i>`);
  if (href) {
    el.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      location.hash = href;
      dismissToast(el);
    });
  }
  el._undo = undo;
  el.querySelector('.t-bar').addEventListener('animationend', () => dismissToast(el));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) setTimeout(() => dismissToast(el), TOAST_MS);
  while (box.children.length >= 3) box.firstChild.remove();
  box.append(el);
}

// Loading states are skeletons of the real layout (shimmering blocks), never a "yükleniyor" line or a spinner.
const skl = (w = 100, h = 12) => html`<i class="sk" style="width:${w}%;height:${h}px"></i>`;
const skStats = () => html`<dl class="fav-stats">${[0, 1, 2].map(() => html`<div>${skl(60, 9)}${skl(85, 15)}</div>`)}</dl>`;
const skFav = (id) => html`<div class="fav sk-card" aria-hidden="true"><div class="fav-top"><span class="icao">${id}</span><i class="sk sk-pill"></i></div>${skl(55, 13)}${skStats()}${skl(45, 11)}${skl(72, 11)}</div>`;
const skRoute = () => html`<div class="route-grid">${[0, 1, 2].map(() => html`<div class="card route-card sk-card" aria-hidden="true">${skl(22, 10)}<div class="fav-top">${skl(30, 18)}<i class="sk sk-pill"></i></div>${skl(55, 13)}${skStats()}${skl(45, 11)}${skl(72, 11)}</div>`)}</div>`;
const skGamet = () => html`${[0, 1, 2, 3, 4, 5].map(() => html`<div class="gamet sk-row" aria-hidden="true"><div>${skl(35, 14)}${skl(55, 10)}</div>${skl(16, 12)}</div>`)}`;
const skDetail = (id) => html`<div class="sk-page" aria-hidden="true">
  <section class="card sk-card"><div class="fav-top"><span class="icao">${id}</span></div>${skl(45, 15)}${skl(70, 11)}</section>
  <section class="card sk-card">${skl(16, 12)}<div class="sk-toks">${[0, 1, 2, 3, 4, 5, 6, 7].map(() => html`<i class="sk"></i>`)}</div>${skl(100, 44)}${skl(100, 12)}${skl(86, 12)}${skl(64, 12)}
    <div class="tiles">${[0, 1, 2, 3].map(() => html`<i class="sk sk-tile"></i>`)}</div></section>
  <section class="card sk-card">${skl(12, 12)}${skl(100, 12)}${skl(92, 12)}${skl(70, 12)}</section></div>`;

function setStatus(text, kind = '') {
  const s = $('#status');
  s.textContent = text;
  s.className = `status ${kind}`;
}

function cloudsShort(d) {
  if (d.cavok) return 'CAVOK';
  if (!d.clouds.length) return 'Bulut yok';
  return d.clouds.map((c) => `${c.cover}${c.ft != null ? String(c.ft / 100).padStart(3, '0') : ''}${c.type}`).join(' ');
}

// ---------- search ----------
function searchStations(q) {
  const n = norm(q.trim());
  if (n.length < 2) return [];
  const extra = Object.values(intlCache).filter((s) => !worldMap[s.id] && !catalog[s.id]);
  const all = [...Object.values(catalog), ...WORLD, ...extra];
  const score = (s) =>
    s.id === n ? 0 : s.id.startsWith(n) ? 1 : s.iata === n ? 1 : norm(s.name).startsWith(n) ? 2 : norm(`${s.name} ${s.site || ''}`).includes(n) ? 3 : 9;
  const hits = all.map((s) => [score(s), s]).filter(([sc]) => sc < 9).sort((a, b) => a[0] - b[0] || Number(!!a[1].intl) - Number(!!b[1].intl) || a[1].id.localeCompare(b[1].id)).map(([, s]) => s);
  if (/^[A-Z0-9]{4}$/.test(n) && !stationMeta(n)) hits.unshift({ id: n, name: 'Dünya geneli sorgula', site: '', intl: !n.startsWith('LT') });
  return hits.slice(0, 10);
}

function mountSearch(root) {
  const input = root.querySelector('#q');
  const box = root.querySelector('#sug');
  const clr = root.querySelector('.search-x');
  let items = [];
  let active = -1;
  const syncClr = () => { if (clr) clr.hidden = !input.value; };
  const close = () => { box.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; };
  const paint = () => {
    box.innerHTML = val(items.map((s, i) => html`<li role="option" id="sug-${i}" class="${i === active ? 'active' : ''}" aria-selected="${i === active}" data-id="${s.id}">
      <span class="icao">${s.id}</span><span class="sug-name">${s.name}${s.mil ? html` <span class="tag mil">${ic.shield}</span>` : ''}${s.intl ? html` ${foreignBadge(s.id)}` : ''}</span>
      <button type="button" class="sug-star ${isFav(s.id) ? 'on' : ''}" data-sug-fav="${s.id}" tabindex="-1" aria-label="${isFav(s.id) ? `${s.id} favorilerden çıkar` : `${s.id} favorilere ekle`}">${isFav(s.id) ? ic.starOn : ic.star}</button>
      <span class="sug-site">${s.site || ''}</span></li>`));
    box.hidden = !items.length;
    input.setAttribute('aria-expanded', String(!!items.length));
    input.setAttribute('aria-activedescendant', active >= 0 ? `sug-${active}` : '');
  };
  const go = (id) => { close(); input.value = ''; syncClr(); location.hash = `#/ap/${id}`; };
  if (clr) clr.addEventListener('mousedown', (e) => { e.preventDefault(); input.value = ''; items = []; close(); syncClr(); input.focus(); });
  input.addEventListener('input', async () => { syncClr(); await catalogReady; items = searchStations(input.value); active = items.length ? 0 : -1; paint(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      paint();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const code = norm(input.value.trim());
      if (items[active]) go(items[active].id);
      else if (/^[A-Z0-9]{4}$/.test(code)) go(code);
    } else if (e.key === 'Escape') close();
  });
  box.addEventListener('mousedown', (e) => {
    const star = e.target.closest('[data-sug-fav]');
    const li = e.target.closest('li');
    if (!li) return;
    e.preventDefault(); // keep focus in the input so the list stays open
    if (star) { toggleFav(star.dataset.sugFav); paint(); } else go(li.dataset.id);
  });
  input.addEventListener('blur', () => setTimeout(() => {
    close();
    if (panoStale && !(location.hash.split('/')[1] || '')) { panoStale = false; route(); }
  }, 100));
}

const searchBox = (autofocus) => html`
  <div class="search">
    ${ic.search}
    <input id="q" type="search" placeholder="${tt('Meydan ara: LTAC, EGLL, LHR, Londra')}" autocomplete="off" spellcheck="false"
      role="combobox" aria-autocomplete="list" aria-controls="sug" aria-expanded="false" aria-label="${tt('Meydan ara')}" ${autofocus ? raw('autofocus') : ''}>
    <button type="button" class="search-x" aria-label="${tt('Temizle')}" hidden>×</button>
    <ul id="sug" role="listbox" hidden></ul>
  </div>`;

// ---------- views ----------
let panoWarm = false; // false on a cold start: skeleton first, then the data (cached cards only when coming back inside the app)
async function renderPano() {
  setTitle(tt('Pano'));
  view.innerHTML = val(html`
    ${searchBox(false)}
    <div id="lastap"></div>
    <div class="section-head"><h2>${tt('Favoriler')}</h2><span class="count">${favs.length}</span>
      <button class="btn ghost sm" data-action="refresh">${ic.refresh}${tt('Yenile')}</button></div>
    <div id="favs" class="fav-grid">${grouped(favs, skFav)}</div>
    ${!favs.length ? html`<div class="empty">${ic.star}<p>Henüz favori yok. Arayıp ★ ile ekleyin ya da hızlı başlayın:</p>
      <div class="chips">${['LTAD', 'LTAC', 'LTFM', 'LTBI', 'LTAE'].map((i) => html`<button class="chip" data-action="fav-add" data-id="${i}">${i}</button>`)}</div></div>` : ''}`);
  mountSearch(view);
  catalogReady.then(() => { // the aerodrome looked at last, unless it is already a favourite card on this page
    const last = store.get(LAST, null), s = stationMeta(last);
    if (s && !isFav(last) && $('#lastap')) $('#lastap').innerHTML = val(html`<a class="lastap" href="#/ap/${last}"><span class="muted small">${tt('Son baktığınız')}</span><b class="icao">${last}</b><span class="lastap-n">${s.name}</span>${ic.next}</a>`);
  });
  if (!favs.length) return setStatus('');
  await catalogReady;
  const path = `/api/wx?ids=${favs.join(',')}`;
  // Show the last answer at once, then replace it with the fresh one - but only a recent one: after a long
  // break the loading skeleton is better than "15 h old" cards flashing up first.
  const old = store.get(`metnot.cache:${path}`, null);
  if (panoWarm && old?.stations && Date.now() - new Date(old.fetchedAt) < 30 * 60000 && Object.values(old.stations).some((x) => x.metar?.length) && $('#favs')) {
    $('#favs').innerHTML = val(grouped(favs, (id) => favCard(id, old.stations[id], new Date())));

  }
  try {
    const { data, offline } = await api(path);
    rememberStations(data.stations);
    await hydrateForeign(favs);
    if (!$('#favs')) return; // user left the page while this loaded
    const now = new Date();
    $('#favs').innerHTML = val(grouped(favs, (id) => favCard(id, data.stations[id], now)));
    panoWarm = true;
    $('#favs').classList.remove('in'); void $('#favs').offsetWidth; $('#favs').classList.add('in');
    setStatus(offline ? `${tt('Çevrimdışı — son veri')} ${hhmmZ(new Date(data.fetchedAt))}` : '', offline ? 'warn' : '');
  } catch {
    if (!$('#favs')) return;
    $('#favs').innerHTML = val(html`<div class="empty err">${ic.warn}<p>${tt('Veri alınamadı. Bağlantınızı kontrol edin.')}</p></div>`);
    setStatus(tt('Bağlantı hatası'), 'err');
  }
}

// ---- Favoriler: ordered list, remove + reorder ----
let favWx = {};
function paintFavs() {
  const box = $('#favlist');
  if (!box) return;
  $('#favcount').textContent = favs.length;
  const now = new Date();
  const names = [...new Set(favs.map(grpOf).filter(Boolean))];
  box.innerHTML = val(favs.length ? grouped(favs, (id, i) => {
    const m = favWx[id] && latest(favWx[id].metar, now);
    const d = m && decodeMetar(m);
    const canUp = i > 0 && grpOf(favs[i - 1]) === grpOf(id);
    const canDown = i < favs.length - 1 && grpOf(favs[i + 1]) === grpOf(id);
    return html`<li class="frow">
      ${favBtn(id)}
      <a class="frow-main" href="#/ap/${id}"><span class="icao">${id}</span>
        <span class="frow-name">${stationMeta(id)?.name || ''} ${milBadge(stationMeta(id))}${foreignBadge(id)}</span>
        ${catBadge(d && categoryOf(d))}${ic.next}</a>
      <select class="grp-sel" data-grp="${id}" aria-label="${id} grubu">
        <option value="" ${grpOf(id) ? '' : raw('selected')}>Grupsuz</option>
        ${names.map((n) => html`<option value="${n}" ${grpOf(id) === n ? raw('selected') : ''}>${n}</option>`)}
        <option value="__new">＋ Yeni grup…</option>
      </select>
      <span class="frow-move">
        <button class="icon-btn" data-action="move" data-id="${id}" data-d="-1" ${canUp ? '' : raw('disabled')} aria-label="${id} yukarı taşı">${ic.up}</button>
        <button class="icon-btn" data-action="move" data-id="${id}" data-d="1" ${canDown ? '' : raw('disabled')} aria-label="${id} aşağı taşı">${ic.down}</button>
      </span></li>`;
  }, true) : html`<li class="empty">${ic.star}<p>Favori listeniz boş. Aramadan ya da meydan sayfasındaki ★ düğmesinden ekleyin:</p>
      <div class="chips">${['LTAD', 'LTAC', 'LTFM', 'LTBI', 'LTAE'].map((i) => html`<button class="chip" data-action="fav-add" data-id="${i}">+ ${i}</button>`)}</div></li>`);
}

async function renderFavs() {
  setTitle(tt('Favoriler'));
  view.innerHTML = val(html`
    ${searchBox(false)}
    <div class="section-head"><h2>${tt('Favoriler')}</h2><span class="count" id="favcount">${favs.length}</span>
      <button class="btn ghost sm" data-action="clear-favs">${tt('Tümünü kaldır')}</button></div>
    <ul id="favlist" class="card flist"></ul>`);
  mountSearch(view);
  paintFavs();
  if (!favs.length) return setStatus('');
  await catalogReady;
  try {
    favWx = (await api(`/api/wx?ids=${favs.join(',')}`)).data.stations;
    paintFavs();
    setStatus('');
  } catch { setStatus(tt('Kategori bilgisi alınamadı'), 'err'); }
}

// GAMET: area forecast for the FIR sub-area this aerodrome issues it for. Shown raw, one section per line.
const ddhhmm = (s) => `${s.slice(0, 2)}. gün ${s.slice(2, 4)}:${s.slice(4)}Z`;
const subOf = (g) => g.area.match(/FIR\/(\w+)/)?.[1] || '';
// One GAMET as an accordion row (only one open at a time): the issuing aerodrome and sub-area in the summary,
// each field of Section I / II as bullet points inside, RASAT's own raw text (line by line) at the bottom.
const gametBody = (g, o = {}) => html`<details class="gamet" name="gamet"${o.open ? ' open' : ''}>
  <summary><span class="gamet-t"><b>${o.id ? `${g.id} · ` : ''}${subOf(g) || g.area}</b><span class="muted small">${o.name || g.area}</span></span><span class="muted small gamet-v">${g.from.slice(2, 4)}:${g.from.slice(4)}–${g.to.slice(0, 2) === g.from.slice(0, 2) ? '' : `${g.to.slice(0, 2)}. gün `}${g.to.slice(2, 4)}:${g.to.slice(4)}Z</span></summary>
  <div class="gamet-b" data-view="exp"><div class="seg" role="tablist"><button class="on" data-action="gview" data-v="exp">${tt('Açıklama')}</button><button data-action="gview" data-v="raw">${tt('Ham metin')}</button></div><div class="g-exp">${explainGamet(g.text).sections.map((s) => html`<h3>${s.title}</h3>${s.fields.map((f) => html`<div class="gf"><b>${f.label}</b><ul>${f.items.map((i) => html`<li>${i}</li>`)}</ul></div>`)}`)}
  </div><pre class="raw gamet-raw">${g.raw || g.text.replace(/ (?=SECN |SFC WIND|SFC VIS|SIGWX|SIG CLD|MT OBSC|ICE |TURB|SIGMET APPL|HAZARDOUS|PSYS|WIND\/T|CLD|FZLVL|MNM QNH|SEA |VA |LTA|LTB)/g, '\n')}</pre></div></details>`;
const gametCard = (list) => html`<section class="card" data-fold="open">
  <div class="card-head"><h2>GAMET</h2><span class="muted small">${tt('Alçak seviye bölge tahmini (FL150 altı)')}</span></div>
  ${list.map((g) => gametBody(g))}
</section>`;

// GAMET tab: every current GAMET, ordered by FIR sub-area (A1, A2 … B1, B2), with the aerodrome that issues it.
async function renderGamet() {
  setTitle('GAMET');
  view.innerHTML = val(html`<div class="section-head"><h2>GAMET</h2><button class="btn ghost sm" data-action="refresh">${ic.refresh}${tt('Yenile')}</button></div>
    <div id="gamets">${skGamet()}</div>`);
  try {
    const { data, offline } = await api('/api/gamet?v=2');
    if (!$('#gamets')) return;
    const all = Object.entries(data.gamet || {}).flatMap(([id, l]) => l.map((g) => ({ ...g, id })))
      .sort((a, b) => subOf(a).localeCompare(subOf(b), 'tr', { numeric: true }) || a.id.localeCompare(b.id));
    $('#gamets').innerHTML = val(all.length ? all.map((g) => gametBody(g, { id: true, name: catalog[g.id]?.name }))
      : html`<div class="empty">${ic.info}<p>${tt('Şu an yayında GAMET yok.')}</p></div>`);
    setStatus(offline ? `${tt('Çevrimdışı — son veri')} ${hhmmZ(new Date(data.fetchedAt))}` : '', offline ? 'warn' : '');
  } catch {
    if ($('#gamets')) $('#gamets').innerHTML = val(html`<div class="empty err">${ic.warn}<p>${tt('Veri alınamadı. Bağlantınızı kontrol edin.')}</p></div>`);
    setStatus(tt('Bağlantı hatası'), 'err');
  }
}

function favCard(id, rawSt, now) {
  const info = stationMeta(id);
  const { st, fromMem } = resolveStation(id, rawSt);
  const m = st && latest(st.metar, now);
  const d = m && decodeMetar(m);
  const t = m && obsDate(m, now);
  const min = t ? (now - t) / 60000 : null;
  const noFreshDay = fromMem || (min != null && min >= 1440);
  const ceil = d && ceiling(d);
  const taf = st?.taf?.length ? sortByTime(st.taf, now)[0] : null;
  const fc = taf && tafAt(decodeTaf(taf), now)?.prevailing.d;
  const fcat = fc && categoryOf(fc);
  return html`
    <a class="fav c-${(d && categoryOf(d)) || 'NA'}" href="#/ap/${id}" data-id="${id}">
      <div class="fav-top"><span class="icao">${id}</span>${milBadge(info)}${foreignBadge(id)}${catBadge(d && categoryOf(d), false, min > STALE_MIN || noFreshDay)}<button type="button" class="fav-grip" tabindex="0" aria-label="${id}: ${tt('basılı tutup sürükleyerek sırayı değiştir')}" title="${tt('Sıralamak için basılı tutup sürükle')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M5 12h14M5 17h14"/></svg></button></div>
      <div class="fav-name">${info?.name || ''}</div>
      ${rawSt?.error && !d ? html`<div class="fav-msg err">${ic.warn}Kaynak hatası</div>`
        : !d ? html`<div class="fav-msg err">${ic.warn}${tt('Güncel veri yok')}${info?.mil ? ' — meydan kapalı olabilir' : ''}</div>`
        : html`${noFreshDay ? html`<div class="fav-msg err">${ic.warn}${tt('Güncel veri yok')} · ${tt('hafızadaki son veri')}</div>` : ''}
          <dl class="fav-stats">
            <div><dt>Rüzgâr</dt><dd>${windText(d.wind)}</dd></div>
            <div><dt>Görüş</dt><dd>${visText(d.vis)}</dd></div>
            <div><dt>Tavan</dt><dd>${ceil != null ? altText(ceil) : d.cavok ? 'CAVOK' : '—'}</dd></div>
          </dl>
          <div class="fav-sub">${[d.temp != null ? `${d.temp}°C` : '', d.qnh ? pressText(d.qnh) : ''].filter(Boolean).join(' · ')}</div>
          <div class="fav-note ${breaches(d).length ? 'br' : ''}" title="${esc(breaches(d).length ? breaches(d).map((b) => b.text).join(' · ') : d.wx.map(wxText).join(', '))}">${breaches(d).length ? html`${ic.warn}${breaches(d).map((b) => b.text).join(' · ')}` : d.wx.map(wxText).join(', ')}</div>`}
      <div class="fav-foot">${t ? html`<span class="${min > STALE_MIN || noFreshDay ? 'stale' : ''}">${hhmmZ(t)} · ${ageText(now - t)}</span>` : html`<span></span>`}
        ${fcat ? html`<span class="fc" title="TAF tahmini: şu an için beklenen kategori">Tahmin ${catBadge(fcat)}</span>` : ''}</div>
    </a>`;
}

async function renderDetail(id) {
  setTitle(id);
  view.innerHTML = val(html`<div class="detail-top"><a class="btn ghost sm" href="#/">${ic.back}Pano</a></div>${skDetail(id)}`);
  const [wx, info] = await Promise.all([api(`/api/wx?ids=${id}&hours=24`).catch(() => null), airport(id)]);
  if (info) store.set(LAST, id);
  if (location.hash !== `#/ap/${id}`) return; // user navigated away meanwhile
  const now = new Date();
  if (wx?.data?.stations) rememberStations(wx.data.stations);
  const { st, fromMem } = resolveStation(id, wx?.data?.stations?.[id]);
  const metars = st ? sortByTime(st.metar, now) : [];
  const m = metars[0];
  const d = m && decodeMetar(m);
  const t = m && obsDate(m, now);
  const taf = st ? sortByTime(st.taf, now)[0] : null;
  const tafD = taf && decodeTaf(taf);
  const min = t ? (now - t) / 60000 : null;
  const elev = info?.elev ?? null;
  brief = d ? trEnIf(briefText(id, info, m, d, taf, t)) : '';

  view.innerHTML = val(html`
    <div class="detail-top">
      <a class="btn ghost sm" href="#/">${ic.back}Pano</a>
      <span class="spacer"></span>
      ${brief ? html`<button class="btn ghost sm" data-action="share">${ic.share}Paylaş</button>` : ''}
      <button class="btn ghost sm" data-action="refresh">${ic.refresh}Yenile</button>
    </div>

    <section class="hero card">
      <div class="hero-top">
        <div class="hero-id"><h1>${id}</h1>${info?.iata ? html`<span class="tag">${info.iata}</span>` : ''}${milBadge(info)}${foreignBadge(id)}</div>
        <div class="hero-act">${catBadge(d && categoryOf(d), true, min > STALE_MIN, m, id)}${favBtn(id, true)}</div>
      </div>
      <div class="hero-main">
        <div class="hero-name">${info?.name || 'Bilinmeyen meydan'}</div>
        <div class="hero-meta">
          ${t ? html`<span>Rasat <b>${hhmmZ(t)}</b> <span class="${min > STALE_MIN ? 'stale' : 'muted'}">${ageText(now - t)}</span></span>` : ''}
          ${st?.source ? html`<span class="muted">Kaynak: <a class="srclink" target="_blank" rel="noopener" href="${st.source === 'MGM RASAT' ? `https://rasat.mgm.gov.tr/result?stations=${id}&obsType=1&obsType=2&hours=0` : `https://aviationweather.gov/data/metar/?ids=${id}&taf=1`}">${st.source} ${ic.ext}</a>${wx?.offline ? ' (çevrimdışı kopya)' : ''}</span>` : ''}
        </div>
        ${info?.lat != null ? sunStrip(info, now) : ''}
        ${info?.rwy?.length ? rwyStrip(info.rwy, info.elev) : ''}
      </div>
    </section>

    <div id="sigslot"></div>
    ${!wx && !d ? html`<div class="empty err">${ic.warn}<p>Veri alınamadı.</p></div>`
      : st?.error && !d ? html`<div class="empty err">${ic.warn}<p>Kaynak hatası: ${st.error}</p></div>`
      : !d ? html`<div class="empty">${ic.info}<p>Son 24 saatte METAR yok${info?.mil ? '. Askeri meydanlar yalnız çalışma saatlerinde rapor verir.' : '.'}</p></div>`
      : html`${fromMem || (min != null && min >= 1440) ? html`<div class="stale-banner bad" role="alert">${ic.warn}<div><b>Güncel veri yok</b> — bu meydandan son 24 saatte yeni rasat alınamadı; hafızadaki son veri gösteriliyor.</div></div>` : min > STALE_MIN ? staleBanner(now - t, info?.mil) : ''}${metarBlock(m, d, info, now)}`}
    <div id="altslot"></div>
    ${taf ? tafBlock(taf, tafD) : ''}
    <div id="gametslot"></div>
    ${tafD && d ? compareBlock(tafD, d, now) : ''}
    ${chartsBlock(metars, now)}
    ${metars.length > 1 ? historyBlock(metars, now) : ''}
    ${info ? airportBlock(info, now) : ''}
    ${notamCard(id)}`);
  foldCards();
  if (id.startsWith('LT')) api(`/api/gamet?v=2&ids=${id}`).then(({ data }) => {
    const g = data.gamet?.[id] || [];
    if (g.length && location.hash === `#/ap/${id}` && $('#gametslot')) $('#gametslot').innerHTML = val(gametCard(g));
  }).catch(() => {});
  if (d && RANK[categoryOf(d)] >= 2) loadAlternates(id, info?.lat != null ? info : catalog[id]);
  if (info?.lat != null) loadSigmets().then((l) => {
    const hit = l.filter((g) => inPoly(info.lat, info.lon, g.coords));
    if (hit.length && location.hash === `#/ap/${id}` && $('#sigslot')) $('#sigslot').innerHTML = val(sigmetCard(hit, `${id} bölgesinde SIGMET`));
  });
  setStatus(fromMem || (min != null && min >= 1440) ? tt('Güncel veri yok — hafızadaki son veri gösteriliyor') : wx?.offline ? 'Çevrimdışı — son veri gösteriliyor' : '', (fromMem || (min != null && min >= 1440) || wx?.offline) ? 'warn' : '');
}

const staleBanner = (ms, mil) => html`<div class="stale-banner ${ms > 180 * 60000 ? 'bad' : ''}" role="alert">${ic.warn}<div><b>Bu rasat ${ageText(ms)} alındı</b> — güncel olmayabilir. ${mil ? 'Askeri meydanlar çalışma saati dışında rapor vermez. ' : ''}Hava değişmiş olabilir; kararınızı bu veriye dayandırmayın.</div></div>`;
// Secondary cards become collapsible (closed unless marked data-fold="open") so the page stays short on a phone.
function foldCards() {
  for (const sec of view.querySelectorAll(':scope > section[data-fold]')) {
    const head = sec.querySelector(':scope > .card-head');
    if (!head) continue;
    const det = document.createElement('details');
    det.className = `${sec.className} fold`;
    det.open = sec.dataset.fold === 'open';
    const sum = document.createElement('summary');
    sum.className = head.className;
    sum.append(...head.childNodes);
    head.remove();
    det.append(sum, ...sec.childNodes);
    sec.replaceWith(det);
  }
}
const trEnIf = (x) => (getLang() === 'en' ? trEn(x) : x);
let brief = ''; // plain-text briefing of the airport on screen, for the share button
function briefText(id, info, m, d, taf, t) {
  const ceil = ceiling(d);
  return [
    `${id} ${info?.name || ''}${info?.mil ? ' (askeri)' : ''} · ${hhmmZ(t)}`,
    [categoryOf(d), windText(d.wind), d.cavok ? 'CAVOK' : `görüş ${visText(d.vis)}`, ceil != null ? `tavan ${altText(ceil)}` : 'tavan yok',
      d.temp != null ? `${d.temp}/${d.dewp ?? '—'}°C` : '', d.qnh ? `QNH ${pressText(d.qnh)}` : ''].filter(Boolean).join(' · '),
    '', m, taf ? `\n${taf}` : '', '', 'metnot — bilgilendirme amaçlıdır, resmi brifing değildir.',
  ].join('\n').replace(/\n{3,}/g, '\n\n');
}
let tokens = []; // explanations for the raw METAR currently on screen

const TOK_HINT = html`<span class="muted">Bir gruba dokunun, anlamı burada görünsün.</span>`;
function metarBlock(m, d, info, now) {
  const ceil = ceiling(d);
  const base = lowestBase(d);
  const hum = humidity(d.temp, d.dewp);
  const hz = hazards(d);
  tokens = explainTokens(m);
  const ft = altText;
  return html`
    <section class="card">
      <div class="card-head"><h2>METAR${d.type === 'SPECI' ? ' (SPECI)' : ''}</h2>${d.cor ? html`<span class="tag">Düzeltilmiş</span>` : ''}${d.auto ? html`<span class="tag">Otomatik</span>` : ''}
        <button class="icon-btn" data-action="copy" data-text="${m}" aria-label="METAR'ı kopyala">${ic.copy}</button></div>
      <div class="raw tokens" role="group" aria-label="METAR grupları — açıklama için dokunun">${tokens.map((x, i) =>
        html`<button class="tok k-${x.kind}${x.g != null ? ' grp' : ''}" data-action="tok" data-i="${i}" aria-describedby="tokx">${x.t}</button> `)}</div>
      <div id="tokx" class="tok-x" aria-live="polite">${TOK_HINT}</div>

      <div class="hz">${hz.length ? hz.map((h) => html`<button class="hz-chip ${h.lvl}" data-action="hz" data-why="${h.why}" aria-expanded="false" title="Neden? Dokunun">${ic.warn}${h.short}</button>`) : html`<span class="hz-chip ok">Belirgin risk işareti yok</span>`}</div>
      <div class="hz-x" id="hzx" role="status" hidden></div>
      <p class="summary">${summaryTR(d)}</p>

      <div class="tiles">
        <div class="tile wind-tile">
          ${compass(d.wind, info?.rwy)}
          <div><div class="t-label">Rüzgâr</div><div class="t-val">${windText(d.wind)}</div>
                ${d.wind?.from != null ? html`<div class="t-sub">${d.wind.from}°–${d.wind.to}° arası değişken</div>` : ''}</div>
        </div>
        ${tile('Görüş', visText(d.vis), d.visDir.length ? `Yönlü min: ${d.visDir.map((v) => `${v.m} m ${v.dir}`).join(', ')}` : d.cavok ? 'CAVOK' : d.vis != null && d.vis < 10000 ? `${d.vis.toLocaleString('tr-TR')} m` : '', 'Yatay görüş mesafesi')}
        ${tile('Tavan', ceil != null ? ft(ceil) : d.cavok ? 'CAVOK' : 'Yok', ceil != null ? `${Math.round(ceil * 0.3048)} m AGL` : 'BKN/OVC/VV yok',
          'Tavan: BKN, OVC veya VV bildirilen en alçak katmanın tabanı (yerden). FEW/SCT tavan oluşturmaz.')}
        ${tile('En alçak bulut tabanı', base != null ? ft(base) : d.cavok ? '5.000 ft+' : '—',
          base != null ? `${d.clouds.find((c) => c.ft === base)?.cover} · ${Math.round(base * 0.3048)} m AGL` : 'Bulut bildirilmedi', 'Bildirilen tüm katmanlar arasında en alçak taban (FEW dahil).')}
        ${tile('Sıcaklık / çiy', d.temp != null ? `${d.temp}° / ${d.dewp ?? '—'}°C` : '—', d.dewp != null ? `Fark ${d.temp - d.dewp}° · nem %${hum}` : '')}
        ${tile('QNH', d.qnh ? pressText(d.qnh) : '—', d.qnh ? pressText(d.qnh).includes('hPa') ? `${(d.qnh * 0.02953).toFixed(2)} inHg` : `${d.qnh} hPa` : '')}
      </div>
      ${d.wx.length || d.rvr.length || (d.trend && d.trend !== 'NOSIG') ? html`<div class="metar-notes">
      ${d.wx.length || d.rvr.length ? html`<ul class="rows">
        ${d.wx.map((w) => html`<li><span class="code wx ${/TS|FZ|\+|GR|FC|SQ/.test(w) ? 'bad' : ''}">${w}</span><span>${wxText(w)}</span></li>`)}
        ${d.rvr.map((r) => html`<li><span class="code">RVR ${r.rwy}</span><span>${r.pre === 'P' ? '>' : r.pre === 'M' ? '<' : ''}${r.min} m${r.max ? `–${r.max} m` : ''}${{ U: ' · artıyor', D: ' · azalıyor', N: ' · sabit' }[r.trend] || ''}</span></li>`)}
      </ul>` : ''}
      ${d.trend && d.trend !== 'NOSIG' ? trendBlock(d.trend) : ''}
      </div>` : ''}
    </section>

    ${cloudBlock(d, info)}
    ${info?.rwy?.length ? runwayBlock(d, info) : ''}`;
}

function trendBlock(trend) {
  const [kind, ...rest] = trend.split(' ');
  const g = rest.length ? decodeMetar(rest.join(' '), { group: true }) : null;
  const parts = g ? [g.wind && windText(g.wind), g.cavok ? 'CAVOK' : g.vis != null && visText(g.vis), ...g.wx.map(wxText),
    ...g.clouds.map((c) => `${c.cover}${c.type}${c.ft != null ? ` taban ${c.ft.toLocaleString('tr-TR')} ft` : ''}`)].filter(Boolean) : [];
  return html`<div class="sub-head">Trend (önümüzdeki 2 saat)</div><ul class="rows"><li>
    <span class="code">${kind}</span><span>${TREND_TR[kind] || ''}${parts.length ? html`: <b>${parts.join(' · ')}</b>` : ''}${g ? html` <span class="mono muted small">${rest.join(' ')}</span>` : ''}</span></li></ul>`;
}

// Layers drawn bottom-up like a sounding: base heights are AGL, MSL shown when elevation is known.
function cloudBlock(d, info) { // (data-fold: see foldCards)
  const layers = d.clouds.filter((c) => !/NSC|NCD|SKC|CLR/.test(c.cover));
  const ceil = ceiling(d);
  const elev = info?.elev ?? null;
  const top = Math.max(5000, ...layers.map((c) => (c.ft ?? 0) + 1500));
  // shortcut: square-root scale so low layers (what matters for landing) get room; switch to a real axis if layers above FL250 matter.
  const GROUND = 30;
  const ROW = 46;
  const H = Math.min(440, 120 + layers.length * 60);
  const span = H - GROUND - ROW;
  // y = bottom edge of a 40px layer box; its centre (y + 20) marks the base height, axis labels align to it.
  const y = (ft) => GROUND + Math.sqrt(Math.max(ft, 0) / top) * span;
  // Keep labels apart: each layer at least one row above the one below, without leaving the chart.
  const pos = [];
  layers.forEach((c, i) => { pos[i] = Math.max(y(c.ft ?? 0), i ? pos[i - 1] + ROW : GROUND); });
  for (let i = pos.length - 1; i >= 0; i--) pos[i] = Math.min(pos[i], H - ROW - (pos.length - 1 - i) * ROW);
  return html`
    <section class="card" data-fold="closed">
      <div class="card-head"><h2>Bulut katmanları</h2><span class="muted small">Yükseklikler bulut <b>tabanı</b>, yerden (AGL)</span></div>
      ${!layers.length ? html`<p class="muted">${d.cavok ? 'CAVOK: 5.000 ft altında bulut yok.' : d.clouds[0] ? COVER_TR[d.clouds[0].cover] : 'Bulut bildirilmedi.'}</p>` : html`
      <div class="sky" style="height:${H}px">
        <div class="sky-axis">${[0.1, 0.4, 1].map((f) => html`<span style="bottom:${y(top * f) + 20 - 7}px">${(Math.round((top * f) / 500) * 500).toLocaleString('tr-TR')} ft</span>`)}</div>
        <div class="sky-col">
          ${layers.map((c, i) => html`
            <div class="layer cov-bg-${c.cover} ${c.ft === ceil && /BKN|OVC|VV/.test(c.cover) ? 'is-ceil' : ''}" style="bottom:${pos[i]}px">
              <span class="octas" aria-hidden="true">${Array.from({ length: 8 }, (_, i) => html`<i class="${i < octas(c.cover) ? 'on' : ''}"></i>`)}</span>
              <span class="l-code">${c.cover}${c.type}</span>
              <span class="l-txt">${(COVER_TR[c.cover] || c.cover)}${c.type ? ` · ${cloudTypeText(c.type)}` : ''}</span>
              <span class="l-alt">taban <b>${c.ft != null ? altText(c.ft) : '///'}</b>${c.ft != null && elev != null ? html`<small>${altText(c.ft + elev)} MSL</small>` : ''}</span>
              ${c.ft === ceil && /BKN|OVC|VV/.test(c.cover) ? html`<span class="tag ceil-tag">TAVAN</span>` : ''}
            </div>`)}
          <div class="ground">Meydan${elev != null ? ` · ${elev.toLocaleString('tr-TR')} ft MSL` : ''}</div>
        </div>
      </div>`}
      <p class="muted small">FEW/SCT tavan oluşturmaz; tavan, BKN/OVC/VV bildirilen en alçak katmanın tabanıdır.</p>
    </section>`;
}

const tile = (label, v, sub, help) => html`<div class="tile" ${help ? raw(`title="${esc(help)}"`) : ''}><div class="t-label">${label}${help ? html` <span class="help" aria-label="${help}">?</span>` : ''}</div><div class="t-val">${v}</div><div class="t-sub">${sub}</div></div>`;

function compass(w, rwys = []) {
  const P = (deg, r) => [r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180)].map((n) => n.toFixed(1));
  const ticks = Array.from({ length: 36 }, (_, i) => {
    const [a, b] = [P(i * 10, 46), P(i * 10, i % 9 ? 43 : 40)];
    return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" class="tick"/>`;
  }).join('');
  const labels = [['K', 0], ['D', 90], ['G', 180], ['B', 270]].map(([l, deg]) => { const [x, y] = P(deg, 33); return `<text x="${x}" y="${y}" class="cl">${l}</text>`; }).join('');
  const runways = (rwys || []).map((r) => { const e = runwayEnds(r)[0]; return e ? `<rect x="-3.5" y="-20" width="7" height="40" rx="1" class="rwy" transform="rotate(${e.hdg})"/>` : ''; }).join('');
  let arrow = '';
  if (w?.from != null) {
    const [a, b] = [P(w.from, 50), P(w.to, 50)];
    const large = ((w.to - w.from + 360) % 360) > 180 ? 1 : 0;
    arrow += `<path d="M${a[0]} ${a[1]} A50 50 0 ${large} 1 ${b[0]} ${b[1]}" class="vsec"/>`;
  }
  if (w?.dir != null && w.spd) {
    const [x1, y1] = P(w.dir, 50);
    const [x2, y2] = P(w.dir, 12);
    arrow += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="arrow"/><polygon points="0,-12 -5,-22 5,-22" class="arrow-head" transform="rotate(${w.dir})"/>`;
  }
  return raw(`<svg class="compass" viewBox="-56 -56 112 112" role="img" aria-label="Rüzgâr ${w?.dir ?? 'değişken'} derece">
    <circle r="46" class="ring"/>${ticks}${runways}${labels}${arrow}<circle r="2.5" class="hub"/></svg>`);
}

function runwayBlock(d, info) {
  const w = d.wind;
  const ends = info.rwy.flatMap((r) => runwayEnds(r).map((e) => ({ ...e, rwy: r })));
  const usable = w?.dir != null && w.spd > 0;
  if (!usable) return ''; // calm or variable wind: the wind tile already says it
  const rows = usable ? ends.map((e) => ({ ...e, c: windComponents(w.dir, w.spd, e.hdg), g: w.gust ? windComponents(w.dir, w.gust, e.hdg) : null })) : [];
  const best = rows.length ? rows.reduce((a, b) => (b.c.head > a.c.head ? b : a)) : null;
  return html`
    <section class="card" data-fold="open">
      <div class="card-head"><h2>Pist ve rüzgâr bileşenleri</h2><span class="muted small">yan rüzgâr limiti ${spdText(settings.xw)}</span></div>
      ${html`<table class="rwy-table"><thead><tr><th>Pist</th><th>Yön</th><th>Karşı / kuyruk</th><th>Yan</th></tr></thead><tbody>
          ${rows.map((r) => html`<tr class="${r === best ? 'best' : ''}">
            <td><b>${r.id}</b>${r === best ? html` <span class="tag good">uygun</span>` : ''}</td>
            <td class="mono">${String(r.hdg).padStart(3, '0')}°</td>
            <td class="${r.c.head < 0 ? 'bad' : ''}">${r.c.head < 0 ? `${spdText(-r.c.head)} kuyruk` : `${spdText(r.c.head)} karşı`}${r.g ? html` <span class="muted">(G ${spdText(Math.abs(r.g.head))})</span>` : ''}</td>
            <td class="${Math.abs(r.g?.cross ?? r.c.cross) > settings.xw ? 'bad' : ''}">${spdText(Math.abs(r.c.cross))} ${r.c.cross === 0 ? '' : r.c.cross > 0 ? 'sağdan' : 'soldan'}${r.g ? html` <span class="muted">(G ${spdText(Math.abs(r.g.cross))})</span>` : ''}${Math.abs(r.g?.cross ?? r.c.cross) > settings.xw ? html` <span class="tag bad-tag">limit aşıldı</span>` : ''}</td>
          </tr>`)}</tbody></table>`}
    </section>`;
}

// Forecast for this hour next to what was actually observed.
function compareBlock(tafD, d, now) {
  const at = tafAt(tafD, now);
  if (!at) return '';
  const fc = at.prevailing.d;
  const c = compareTaf(fc, d);
  const kindTR = { BASE: 'ana tahmin', FM: 'FROM', BECMG: 'BECMG' };
  const verdict = { same: ['good', 'Gözlem tahminle uyumlu'], worse: ['bad-tag', 'Gözlem tahminden kötü'], better: ['good', 'Gözlem tahminden iyi'] }[c.verdict];
  const cl = (x) => (x == null ? '—' : altText(x));
  const row = (label, f, o, off) => html`<tr class="${off ? 'off' : ''}"><th scope="row">${label}</th><td>${f}</td><td>${o}</td></tr>`;
  return html`
    <section class="card" data-fold="closed">
      <div class="card-head"><h2>Tahmin ve gözlem</h2><span class="tag ${verdict[0]}">${verdict[1]}</span></div>
      <p class="muted small">TAF'ın şu an geçerli bölümü (${kindTR[at.prevailing.kind]}${at.temporary.length ? ` + ${at.temporary.map((p) => p.kind).join(', ')} geçici` : ''}) ile son METAR karşılaştırılıyor.</p>
      <table class="cmp"><thead><tr><th></th><th>Tahmin</th><th>Gözlem</th></tr></thead><tbody>
        ${row('Kategori', catBadge(c.fcat), catBadge(c.ocat), c.verdict !== 'same')}
        ${row('Rüzgâr', windText(fc.wind), windText(d.wind), (c.dirDiff ?? 0) > 60 || Math.abs(c.windSpdDiff ?? 0) >= 10)}
        ${row('Görüş', fc.cavok ? 'CAVOK' : visText(fc.vis), d.cavok ? 'CAVOK' : visText(d.vis), false)}
        ${row('Tavan', cl(c.fcCeil), cl(c.ocCeil), c.fcCeil !== c.ocCeil && Math.abs((c.fcCeil ?? 9e4) - (c.ocCeil ?? 9e4)) >= 1000)}
      </tbody></table>
      ${at.temporary.map((p) => html`<p class="small">${p.kind} ${tafTime(p.from)}–${tafTime(p.to)}: <b>${[windText(p.d.wind), visText(p.d.vis), ...p.d.wx.map(wxText)].join(' · ')}</b></p>`)}
    </section>`;
}

// One cell per hour from now to the end of the TAF: colour = prevailing category, bottom bar = a worse TEMPO/PROB in that hour.
function tafStrip(t, now = new Date()) {
  const end = tafDate(t.to, now);
  const start = new Date(Math.floor(now / 3600e3) * 3600e3);
  const cells = [];
  for (let w = start; w < end && cells.length < 36; w = new Date(w.getTime() + 3600e3)) {
    const mid = new Date(w.getTime() + 1800e3);
    const worst = tafClassAt(t, mid, categoryOf);
    const prev = tafAt(t, mid)?.prevailing?.cat || worst;
    cells.push({ h: w.getUTCHours(), prev: worst ? prev : null, worst, now: w.getTime() === start.getTime() });
  }
  if (cells.length < 2) return '';
  const worstAll = cells.reduce((a, c) => (c.worst && (!a || CLS.indexOf(c.worst) > CLS.indexOf(a)) ? c.worst : a), null);
  return html`<div class="tstrip" role="img" aria-label="${tt('Saatlik tahmin kategorisi')}">
    <div class="ts-bar">${cells.map((c) => html`<i class="ts-c ${c.prev || 'NA'}${c.worst && c.worst !== c.prev ? ` tmp t-${c.worst}` : ''}${c.now ? ' now' : ''}" title="${pad(c.h)}Z · ${c.prev || '—'}${c.worst && c.worst !== c.prev ? ` (${tt('geçici')} ${c.worst})` : ''}"></i>`)}</div>
    <div class="ts-hr">${cells.map((c, i) => html`<span>${i % 3 === 0 ? pad(c.h) : ''}</span>`)}</div>
    <p class="muted small">${tt('Saatlik tahmin (UTC). Alttaki çizgi: o saatte geçici (TEMPO/PROB) daha kötü kategori.')}${worstAll ? ` ${tt('En kötü')}: ` : ''}${worstAll ? catBadge(worstAll) : ''}</p></div>`;
}

function tafBlock(taf, t) {
  const kindTR = { BASE: 'Ana', FM: 'FROM', BECMG: 'BECMG', TEMPO: 'TEMPO' };
  return html`
    <section class="card" data-fold="open">
      <div class="card-head"><h2>TAF</h2>${t?.amd ? html`<span class="tag">${t.amd === 'AMD' ? 'Değiştirilmiş' : 'Düzeltilmiş'}</span>` : ''}
        ${t?.from ? html`<span class="muted small">Geçerlilik ${tafTime(t.from)} – ${tafTime(t.to)}</span>` : ''}
        <button class="icon-btn" data-action="copy" data-text="${taf}" aria-label="TAF'ı kopyala">${ic.copy}</button></div>
      ${t && !t.nil && t.to ? tafStrip(t) : ''}
      <pre class="raw taf">${taf}</pre>
      ${t?.nil ? html`<p class="muted">TAF yayınlanmadı (NIL) — meydan kapalı olabilir.</p>`
        : t ? html`<ol class="timeline">${t.periods.map((p) => html`
          <li class="${/TEMPO|PROB/.test(p.kind) ? 'temp' : ''}">
            <div class="tl-time"><span class="tag ${p.kind === 'BASE' ? '' : 'kind'}">${kindTR[p.kind] || p.kind}</span><span class="mono">${tafTime(p.from)}${p.to ? ` – ${tafTime(p.to)}` : '’dan itibaren'}</span></div>
            <div class="tl-body">${catBadge(p.cat)}<span>${[windText(p.d.wind), p.d.cavok ? 'CAVOK' : visText(p.d.vis), ...p.d.wx.map(wxText), p.d.cavok ? '' : cloudsShort(p.d)].filter((x) => x && x !== '—').join(' · ')}</span></div>
          </li>`)}</ol>` : ''}
    </section>`;
}

function historyBlock(metars, now) {
  return html`
    <section class="card" data-fold="closed">
      <div class="card-head"><h2>Rasat geçmişi</h2><span class="muted small">${metars.length} rasat</span></div>
      <div class="table-wrap"><table class="hist"><thead><tr><th>Saat</th><th>Kat.</th><th>Rüzgâr</th><th>Görüş</th><th class="hide-sm">Bulut</th><th class="hide-sm">Sıc./Çiy</th><th class="hide-sm">QNH</th><th class="hide-sm">Hadise</th></tr></thead><tbody>
      ${metars.map((m) => {
        const d = decodeMetar(m);
        const t = obsDate(m, now);
        return html`<tr title="${m}"><td class="mono">${t ? hhmmZ(t) : ''}${d.type === 'SPECI' ? html` <span class="tag">SPECI</span>` : ''}</td><td>${catBadge(categoryOf(d))}</td>
          <td class="mono">${windText(d.wind)}</td><td>${visText(d.vis)}</td><td class="mono small hide-sm">${cloudsShort(d)}</td>
          <td class="mono hide-sm">${d.temp ?? '—'}/${d.dewp ?? '—'}</td><td class="mono hide-sm">${d.qnh ?? '—'}</td><td class="small hide-sm">${d.wx.join(' ')}</td></tr>`;
      })}</tbody></table></div>
    </section>`;
}

// "Günbatımına 2 sa 14 dk" style note for the station's sky right now.
function sunNote(s, now) {
  if (s.lat == null) return '';
  const day = (off) => sunTimes(new Date(now.getTime() + (s.lon / 15) * 36e5 + off * 864e5), s.lat, s.lon);
  const [today, tomorrow] = [day(0), day(1)];
  const dur = (ms) => { const m = Math.round(ms / 60000); return `${Math.floor(m / 60)} sa ${m % 60} dk`; };
  if (!today?.rise || !today?.set) return '';
  if (now < today.rise) return `Gündoğumuna ${dur(today.rise - now)}`;
  if (now < today.set) return `Günbatımına ${dur(today.set - now)}`;
  return tomorrow?.rise ? `Gündoğumuna ${dur(tomorrow.rise - now)}` : '';
}

function sunStrip(s, now) {
  const today = sunTimes(new Date(now.getTime() + (s.lon / 15) * 36e5), s.lat, s.lon);
  if (!today?.rise || !today?.set) return '';
  const tr = s.id?.startsWith('LT');
  const isDay = now >= today.rise && now <= today.set;
  const pct = isDay ? Math.max(0, Math.min(100, ((now - today.rise) / (today.set - today.rise)) * 100)) : (now < today.rise ? 0 : 100);
  const note = sunNote(s, now);
  const riseMain = tr ? `${hhmmTR(today.rise)} TR` : hhmmZ(today.rise);
  const setMain = tr ? `${hhmmTR(today.set)} TR` : hhmmZ(today.set);
  return html`
    <div class="sun-strip ${isDay ? 'day' : 'night'}">
      <div class="sun-end">
        <span class="sun-ic rise" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3v4M5.6 10.6l2.1 2.1M18.4 10.6l-2.1 2.1M3 18h18M7 18a5 5 0 0 1 10 0"/></svg></span>
        <div><small>${tt('Gündoğumu')}</small><b>${riseMain}</b>${tr ? html`<span class="sun-z">${hhmmZ(today.rise)}</span>` : ''}</div>
      </div>
      <div class="sun-mid">
        <div class="sun-bar"><i style="width:${pct.toFixed(1)}%"></i>${isDay ? html`<b class="sun-dot" style="left:${pct.toFixed(1)}%"></b>` : ''}</div>
        <span class="sun-note">${isDay ? tt('Gündüz') : tt('Gece')}${note ? ` · ${note}` : ''}</span>
      </div>
      <div class="sun-end right">
        <div><small>${tt('Günbatımı')}</small><b>${setMain}</b>${tr ? html`<span class="sun-z">${hhmmZ(today.set)}</span>` : ''}</div>
        <span class="sun-ic set" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 7V3M5.6 10.6l2.1 2.1M18.4 10.6l-2.1 2.1M3 18h18M7 18a5 5 0 0 1 10 0"/></svg></span>
      </div>
    </div>`;
}

const RWY_SURF = { H: 'Sert zemin', A: 'Asfalt', C: 'Beton', G: 'Çim', T: 'Çim', W: 'Su', D: 'Toprak' };
const parseRwyDim = (x) => {
  const [l, w] = (x || '').split('x').map(Number);
  if (!l) return null;
  return { lFt: l, wFt: w || 0, lM: Math.round(l * 0.3048), wM: w ? Math.round(w * 0.3048) : 0 };
};
const rwyDim = (x) => { const d = parseRwyDim(x); return d ? `${d.lM.toLocaleString('tr-TR')} × ${d.wM} m (${d.lFt.toLocaleString('tr-TR')} × ${d.wFt} ft)` : ''; };

function rwyStrip(rwy, elev) {
  const maxM = Math.max(3000, ...rwy.map((r) => parseRwyDim(r.dim)?.lM || 0));
  return html`
    <div class="rwy-wrap" aria-label="${tt('Pistler')}">
      <div class="rwy-head">
        <span>${tt('Pistler')} (${rwy.length})</span>
        ${elev != null ? html`<span class="rwy-elev">ELEV <b>${elev.toLocaleString('tr-TR')} ft</b> · ${Math.round(elev * 0.3048).toLocaleString('tr-TR')} m MSL</span>` : ''}
      </div>
      <div class="rwy-grid">
        ${rwy.map((r) => {
          const [e1, e2] = (r.id || '').split('/');
          const d = parseRwyDim(r.dim);
          const surf = RWY_SURF[r.surf] || r.surf || '';
          const hdg = r.alignment != null ? `${pad(Math.round(r.alignment), 3)}°` : '';
          const pct = d ? Math.max(18, Math.min(100, (d.lM / maxM) * 100)) : 0;
          return html`<div class="rwy-card">
            <div class="rwy-card-top">
              <div class="rwy-sign"><span>${e1 || r.id}</span><i></i><span>${e2 || ''}</span></div>
              <div class="rwy-badges">${hdg ? html`<span class="rwy-pill mono">${hdg}</span>` : ''}${surf ? html`<span class="rwy-pill">${surf}</span>` : ''}</div>
            </div>
            ${d ? html`<div class="rwy-dims">
              <b class="rwy-m">${d.lM.toLocaleString('tr-TR')}${d.wM ? ` × ${d.wM}` : ''} m</b>
              <span class="rwy-ft">${d.lFt.toLocaleString('tr-TR')}${d.wFt ? ` × ${d.wFt}` : ''} ft</span>
            </div>
            <div class="rwy-bar"><i style="width:${pct.toFixed(1)}%"></i></div>` : ''}
          </div>`;
        })}
      </div>
    </div>`;
}

const toDms = (val, pos, neg) => {
  const h = val >= 0 ? pos : neg;
  const a = Math.abs(val);
  const d = Math.floor(a);
  const mFull = (a - d) * 60;
  const m = Math.floor(mFull);
  const s = Math.round((mFull - m) * 60);
  const [dd, mm, ss] = s === 60 ? [d, m + 1, 0] : [d, m, s];
  return `${pad(dd, pos === 'E' ? 3 : 2)}°${pad(mm, 2)}'${pad(ss, 2)}"${h}`;
};

function airportBlock(s, now) {
  // Use the station's local (solar) date, not the UTC date: after local midnight show the new day.
  const sun = s.lat != null ? sunTimes(new Date(now.getTime() + (s.lon / 15) * 36e5), s.lat, s.lon) : null;
  const tr = s.id.startsWith('LT');
  const dayMin = sun?.rise && sun?.set ? Math.round((sun.set - sun.rise) / 60000) : null;
  const elevM = s.elev != null ? Math.round(s.elev * 0.3048) : null;
  const isa = s.elev != null ? (15 - 1.98 * (s.elev / 1000)).toFixed(1).replace('.', ',') : null;
  const kind = s.closed ? 'Hizmet dışı' : s.mil ? 'Askerî meydan' : s.joint ? 'Ortak (Sivil + Askerî)' : s.intl ? 'Uluslararası sivil' : 'Sivil havalimanı';
  const longest = (s.rwy || []).map((r) => ({ r, d: parseRwyDim(r.dim) })).filter((x) => x.d).sort((a, b) => b.d.lM - a.d.lM)[0];
  return html`
    <section class="card ap-card" data-fold="closed">
      <div class="card-head">
        <h2>${tt('Meydan bilgisi')}</h2>
        <span class="tag mono">${s.id}${s.iata ? ` · ${s.iata}` : ''}</span>
      </div>
      <div class="ap-grid">
        <div class="ap-tile">
          <span class="ap-k">${tt('Sınıf & Konum')}</span>
          <b class="ap-v">${kind}</b>
          <small class="ap-s">${s.site || s.name}</small>
        </div>
        ${s.elev != null ? html`<div class="ap-tile">
          <span class="ap-k">${tt('Meydan Rakımı (ELEV)')}</span>
          <b class="ap-v mono">${s.elev.toLocaleString('tr-TR')} ft <span class="muted">· ${elevM.toLocaleString('tr-TR')} m</span></b>
          <small class="ap-s mono">MSL · ISA ${isa}°C</small>
        </div>` : ''}
        ${s.lat != null ? html`<div class="ap-tile">
          <span class="ap-k">${tt('Koordinat (WGS-84)')}</span>
          <b class="ap-v mono">${toDms(s.lat, 'N', 'S')} ${toDms(s.lon, 'E', 'W')}</b>
          <small class="ap-s mono">${s.lat.toFixed(4)}°, ${s.lon.toFixed(4)}°</small>
        </div>` : ''}
        ${longest ? html`<div class="ap-tile">
          <span class="ap-k">${tt('En Uzun Pist')} (${s.rwy.length} pist)</span>
          <b class="ap-v mono">${longest.d.lM.toLocaleString('tr-TR')}${longest.d.wM ? ` × ${longest.d.wM}` : ''} m</b>
          <small class="ap-s mono">${longest.r.id} · ${longest.d.lFt.toLocaleString('tr-TR')} ft${longest.r.surf ? ` · ${RWY_SURF[longest.r.surf] || longest.r.surf}` : ''}</small>
        </div>` : ''}
        ${sun ? html`<div class="ap-tile wide">
          <span class="ap-k">${ic.sun} ${tt('Gündoğumu – Günbatımı')}</span>
          <b class="ap-v mono">${tr ? `${hhmmTR(sun.rise)} – ${hhmmTR(sun.set)} TR` : `${hhmmZ(sun.rise)} – ${hhmmZ(sun.set)}`}</b>
          <small class="ap-s mono">${tr ? `${hhmmZ(sun.rise)} – ${hhmmZ(sun.set)} · ` : ''}${dayMin ? `${tt('Gün süresi')}: ${Math.floor(dayMin / 60)} sa ${dayMin % 60} dk` : ''}</small>
        </div>` : ''}
      </div>
      ${s.rwy?.length ? rwyStrip(s.rwy, null) : ''}
      ${s.lat != null ? html`<div class="ap-links">
        <a class="chip" target="_blank" rel="noopener" href="https://skyvector.com/airport/${s.id}">${ic.ext} SkyVector</a>
        <a class="chip" target="_blank" rel="noopener" href="https://maps.google.com/?q=${s.lat},${s.lon}">${ic.ext} Google Haritalar</a>
      </div>` : ''}
      <p class="muted small" style="margin:12px 0 0">Frekanslar AIP değişiklikleri nedeniyle gösterilmez. Uçuştan önce resmî AIP/NOTAM ile doğrulayın.</p>
    </section>`;
}

let listKind = 'all';
let paintList = null;

async function renderList() {
  setTitle(tt('Meydanlar'));
  await catalogReady;
  const list = [...Object.values(catalog), ...WORLD];
  view.innerHTML = val(html`
    <div class="section-head"><h2>Meydanlar</h2><span class="count">${list.length}</span></div>
    <div class="filters">
      <input id="lf" type="search" placeholder="Filtrele…" aria-label="Meydan filtrele" autocomplete="off">
      <div class="seg" role="group" aria-label="Tür">${USES.map(([k, l], i) => html`<button data-action="seg" data-k="${k}" aria-pressed="${i === 0}">${l}</button>`)}</div>
    </div>
    <ul id="aplist" class="ap-list"></ul>`);
  listKind = 'all';
  const paint = (paintList = () => {
    const q = norm($('#lf').value.trim());
    const rows = list.filter((s) => (listKind === 'all' || useOf(s) === listKind) && (!q || norm(`${s.id} ${s.iata || ''} ${s.name} ${s.site || ''}`).includes(q)));
    $('#aplist').innerHTML = val(rows.map((s) => html`<li><a href="#/ap/${s.id}"><span class="icao">${s.id}</span><span class="ap-name">${s.name}<small>${s.site || ''}</small></span>${milBadge(s)}${foreignBadge(s.id)}<span class="muted small">${s.elev != null ? `${s.elev.toLocaleString('tr-TR')} ft` : ''}</span></a>${favBtn(s.id)}</li>`));
  });
  $('#lf').addEventListener('input', paint);
  paint();
  setStatus('');
}

let installEv = null; // Chrome/Edge/Android install prompt, saved for the button on the Bilgi page
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEv = e; if (/^#\/(info|ayarlar)/.test(location.hash)) renderInfo(); });
addEventListener('appinstalled', () => { installEv = null; toast('Uygulama yüklendi'); });
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone;

const NOTIF_TYPES = [
  ['newObs', 'Yeni METAR / SPECI'],
  ['cat', 'IFR / LIFR’a düşüş'],
  ['ts', 'Oraj / CB'],
  ['gust', 'Kuvvetli rüzgâr (≥ 30 kt)'],
  ['th', 'Kendi eşiklerim'],
];
// iOS-style rows: label on the left, control on the right.
const row = (label, ctl, sub) => html`<div class="ios-r"><span class="lbl">${label}${sub ? html`<small>${sub}</small>` : ''}</span>${ctl}</div>`;
const tgl = (action, on, extra = '') => html`<input type="checkbox" class="tgl" role="switch" data-action="${action}" ${extra ? raw(extra) : ''} ${on ? raw('checked') : ''}>`;
const seg = (name, cur, opts, attr) => html`<div class="sg" role="radiogroup">${opts.map(([v, l]) => html`<label><input type="radio" name="${name}" value="${v}" ${raw(attr)} ${cur === v ? raw('checked') : ''}><span>${l}</span></label>`)}</div>`;
const group = (head, rows, foot) => html`<section>${head ? html`<h2 class="ios-h">${head}</h2>` : ''}<div class="ios-g">${rows}</div>${foot ? html`<p class="ios-f">${foot}</p>` : ''}</section>`;

function renderInfo() {
  setTitle(tt('Ayarlar'));
  const types = { ...NOTIF_DEFAULT, ...settings.notif };
  view.innerHTML = val(html`
    <div class="section-head"><h2>${tt('Ayarlar')}</h2></div>
    <div class="ios">
      ${group('', row(tt('Dil'), seg('lang', getLang() || 'tr', [['tr', 'Türkçe'], ['en', 'English']], 'data-lang="1"')))}
      ${group(tt('Bildirimler'),
        row(tt('Favori bildirimleri'), tgl('alerts', settings.alerts)))}
      ${settings.alerts && settings.push ? group('', html`<button class="ios-r link" data-action="push-test">${tt('Test bildirimi gönder')}</button>`) : ''}
      ${settings.alerts ? group(tt('Sessiz saatler'), [
        row(tt('Rahatsız etmeyin'), tgl('quiet', settings.quiet?.on)),
        ...(settings.quiet?.on ? [['from', 'Başlangıç'], ['to', 'Bitiş']].map(([k, l]) => row(tt(l), html`<input type="time" data-q="${k}" value="${settings.quiet[k]}" aria-label="${tt(l)}">`)) : []),
      ]) : ''}
      ${settings.alerts ? group(tt('Bildirim türleri'), NOTIF_TYPES.map(([k, l]) => row(tt(l), tgl('ntype', types[k], `data-k="${k}"`)))) : ''}
      ${group(tt('Görünüm'), row(tt('Tema'), seg('theme', settings.theme, [['auto', tt('Sistem')], ['dark', tt('Koyu')], ['light', tt('Açık')]], 'data-pref="theme"')))}
      ${group(tt('Birimler'), [
        row(tt('Rüzgâr hızı'), seg('speed', settings.speed, [['kt', tt('knot')], ['kmh', tt('km/sa')], ['ms', 'm/s']], 'data-pref="speed"')),
        row(tt('Yükseklik'), seg('alt', settings.alt, [['ft', tt('feet')], ['m', tt('metre')]], 'data-pref="alt"')),
        row(tt('Basınç'), seg('press', settings.press, [['hPa', 'hPa'], ['inHg', 'inHg']], 'data-pref="press"')),
      ])}
      ${group(tt('Eşiklerim'), [
        ...[['wind', 'Rüzgâr/hamle (kt)', 1], ['vis', 'Görüş (m)', 100], ['ceil', 'Tavan (ft)', 100]].map(([k, l, step]) => row(tt(l), html`<input type="number" min="0" step="${step}" inputmode="numeric" data-th="${k}" placeholder="${tt('kapalı')}" value="${settings.th?.[k] || ''}" aria-label="${tt(l)}">`)),
        row(tt('Yan rüzgâr limiti (kt)'), html`<input type="number" min="1" max="60" inputmode="numeric" data-pref="xw" value="${settings.xw}" aria-label="${tt('Yan rüzgâr limiti (kt)')}">`),
      ])}
      ${group(tt('Veri'), [
        row(tt('Otomatik yenile'), tgl('auto', settings.autoRefresh)),
        html`<button class="ios-r danger" data-action="clear-favs">${tt('Favorileri temizle')}</button>`,
      ])}
      ${group(tt('Hakkında'), [
        ['LT**', 'MGM RASAT · NOAA AWC · TGFTP'],
        ['SIGMET', 'NOAA AWC (LTAA / LTBB FIR)'],
      ].map(([k, v]) => row(html`<b class="mono">${k}</b>`, '', tt(v))),
        tt("Bilgilendirme amaçlıdır; resmî brifing, AIP veya NOTAM'ın yerini tutmaz."))}
    </div>`);
  setStatus('');
}

// ---------- SIGMET (Türkiye FIR) ----------
const HAZ_TR = { TS: 'Oraj', TURB: 'Türbülans', ICE: 'Buzlanma', VA: 'Volkanik kül', MTW: 'Dağ dalgası', TC: 'Tropik siklon', DS: 'Toz fırtınası', SS: 'Kum fırtınası', RDOACT: 'Radyoaktif bulut' };
const QUAL_TR = { SEV: 'Şiddetli', EMBD: 'Gömülü', OBSC: 'Görünmeyen', FRQ: 'Sık', HVY: 'Yoğun', ISOL: 'Tek tük', OCNL: 'Ara sıra' };
const DIR8 = { N: 'kuzey', NE: 'kuzeydoğu', E: 'doğu', SE: 'güneydoğu', S: 'güney', SW: 'güneybatı', W: 'batı', NW: 'kuzeybatı' };
const flText = (ft) => (ft == null ? '' : ft >= 18000 ? `FL${String(Math.round(ft / 100)).padStart(3, '0')}` : altText(ft));

let sigmetMemo = null;
function loadSigmets() {
  if (Date.now() < freshUntil || !sigmetMemo || Date.now() - sigmetMemo.t > 5 * 60 * 1000) {
    sigmetMemo = { t: Date.now(), p: api('/api/sigmet').then((r) => r.data.sigmets).catch(() => []) };
  }
  return sigmetMemo.p;
}

const sigmetItem = (g, no) => html`<li class="sig" id="sig-${g.id}">
  <div class="sig-top">${no ? html`<span class="sig-no">${no}</span>` : ''}<span class="tag bad-tag">${HAZ_TR[g.hazard] || g.hazard}</span>
    <b>${QUAL_TR[g.qualifier] || g.qualifier || ''}</b>
    <span class="muted small">${g.base != null || g.top != null ? `${flText(g.base ?? 0)} – ${flText(g.top)}` : ''}</span>${no && g.coords.length > 2 ? html`<button class="btn ghost sm sig-show" data-action="sigmap" data-sid="${g.id}">${tt('Haritada göster')}</button>` : ''}</div>
  <div class="small muted">${g.fir} FIR · ${hhmmTR(new Date(g.to * 1000))} TR’ye kadar${g.spd && g.spd !== '0' && DIR8[g.dir] ? ` · ${DIR8[g.dir]} yönüne ${g.spd} kt hızla ilerliyor` : ''}${g.chng === 'INTSF' ? ' · şiddetleniyor' : g.chng === 'WKN' ? ' · zayıflıyor' : ''}</div>
  <div class="sig-b" data-view="exp"><div class="seg" role="tablist"><button class="on" data-action="gview" data-v="exp">${tt('Açıklama')}</button><button data-action="gview" data-v="raw">${tt('Ham metin')}</button></div>
    <dl class="sig-exp">${explainSigmet(g).map((x) => html`<div><dt>${x.label}</dt><dd>${x.text}</dd></div>`)}</dl><pre class="raw sig-raw">${g.raw}</pre></div></li>`;

function sigmetCard(list, title, numbered) {
  return html`<section class="card warn-card"><div class="card-head"><h2>${ic.warn} ${title}</h2><span class="count">${list.length}</span></div>
    <ul class="sigs">${list.map((g, i) => sigmetItem(g, numbered ? i + 1 : 0))}</ul><p class="muted small">Kaynak: NOAA AWC uluslararası SIGMET. Resmi brifing yerine geçmez.</p></section>`;
}

async function renderSigmet() {
  setTitle('SIGMET');
  view.innerHTML = val(html`<div class="section-head"><h2>SIGMET</h2><button class="btn ghost sm" data-action="refresh">${ic.refresh}${tt('Yenile')}</button></div>
    <div id="sigmets" style="display:flex;flex-direction:column;gap:14px">${skGamet()}</div>`);
  try {
    const { data, offline } = await api('/api/sigmet');
    if (!$('#sigmets')) return;
    const all = data.sigmets || [];
    const tr = all.filter((s) => s.fir === 'LTAA' || s.fir === 'LTBB');
    const near = all.filter((s) => s.fir !== 'LTAA' && s.fir !== 'LTBB');
    $('#sigmets').innerHTML = val(all.length
      ? html`${tr.length ? sigmetCard(tr, 'Türkiye FIR (LTAA / LTBB)') : ''}${near.length ? sigmetCard(near, 'Çevre FIR’lar') : ''}`
      : html`<div class="empty">${ic.info}<p>${tt('Şu an aktif SIGMET yok.')}</p></div>`);
    if (data.stale) setStatus(`${tt('Önbellek — son veri')} ${hhmmZ(new Date(data.staleAt))}`, 'warn');
    else setStatus(offline ? `${tt('Çevrimdışı — son veri')} ${hhmmZ(new Date(data.fetchedAt))}` : '', offline ? 'warn' : '');
  } catch {
    if ($('#sigmets')) $('#sigmets').innerHTML = val(html`<div class="empty err">${ic.warn}<p>${tt('Veri alınamadı. Bağlantınızı kontrol edin.')}</p></div>`);
    setStatus(tt('Bağlantı hatası'), 'err');
  }
}

// ---------- NOTAM ----------
// No free, keyless NOTAM feed exists for Türkiye, so link out to the official search instead of showing stale or invented data.
const notamCard = (id) => html`<section class="card" data-fold="closed"><div class="card-head"><h2>NOTAM</h2></div>
  <p class="muted">NOTAM verisi uygulamada gösterilmiyor: ücretsiz ve anahtarsız resmî bir kaynak yok. ${id} için resmî kaynaktan bakın:</p>
  <div class="chips"><a class="chip" target="_blank" rel="noopener" href="https://notams.aim.faa.gov/notamSearch/">${ic.ext} FAA NOTAM Search</a>
  <a class="chip" target="_blank" rel="noopener" href="https://www.dhmi.gov.tr">${ic.ext} DHMİ (AIS)</a></div></section>`;

const breaches = (d) => breachesOf(d, settings.th);

// ---------- Harita ----------
// Province borders: tr-iller.js is pre-projected with the MAP constants in mapkit.js.
const LAYERS = [['cat', 'Kategori'], ['wind', 'Rüzgâr'], ['vis', 'Görüş'], ['ceil', 'Tavan']];
const LAYER_LEG = {
  cat: CLS, wind: ['< 15 kt', '15–24 kt', '25–34 kt', '≥ 35 kt'], vis: ['≥ 5 km', '3–5 km', '1,5–3 km', '< 1,5 km'],
  ceil: ['≥ 3.000 ft / yok', '1.000–2.999 ft', '500–999 ft', '< 500 ft'],
};
let mapWx = {};
let mapInfo = {}; // id → { d, t, old, cls, prevCls } for the stations drawn
let ilOf = {}; // station id → index into ILLER
let mapLayer = 'cat';
let mapAt = 0; // hours ahead: 0 = latest METAR, otherwise the TAF at that time
// The class of a station on the map: from the METAR now, from its TAF for a later time (null when the TAF does not cover it).
function mapCls(id, info, layer = mapLayer) {
  if (!mapAt) return info ? LAYER_FN[layer](info.d) : null;
  return null;
}
let mapCtl = {}; // pan/zoom controller of the map on screen

// Which province polygon holds each station? Ask the browser's own hit test; probe a few px around for coastal points the simplified outline misses.
function locateStations(list) {
  const paths = [...document.querySelectorAll('#map .il')];
  for (const s of list) {
    const [x, y] = [+mx(s.lon), +my(s.lat)];
    let i = -1;
    for (const r of [0, 4, 8, 14]) {
      for (let a = 0; a < (r ? 8 : 1) && i < 0; a++) {
        const p = new DOMPoint(x + r * Math.cos(a * Math.PI / 4), y + r * Math.sin(a * Math.PI / 4));
        i = paths.findIndex((el) => el.isPointInFill(p));
      }
      if (i >= 0) break;
    }
    ilOf[s.id] = i;
  }
}

function paintMap() {
  const svg = $('#map');
  const kind = svg.dataset.kind;
  const worst = {};
  for (const g of svg.querySelectorAll('.st')) {
    const info = mapInfo[g.dataset.id];
    const cls = mapCls(g.dataset.id, info);
    g.classList.remove('NA', ...CLS);
    g.classList.add(cls || 'NA');
    g.classList.toggle('old', !mapAt && !!info?.old);
    g.setAttribute('aria-label', `${g.dataset.id} ${catalog[g.dataset.id].name}, ${cls ? `${LAYERS.find(([k]) => k === mapLayer)[1]}: ${cls}${!mapAt && info.old ? ', eski rasat' : ''}${mapAt ? `, TAF +${mapAt} sa` : ''}` : 'veri yok'}`);
    g.querySelector('.dg').textContent = cls ? { VFR: 'V', MVFR: 'M', IFR: 'I', LIFR: 'L' }[cls] : '';
    const prev = info && LAYER_FN[mapLayer](info.prevD ?? info.d);
    const diff = !mapAt && info?.prevD ? CLS.indexOf(cls) - CLS.indexOf(prev) : 0;
    const tr = g.querySelector('.trend');
    tr.textContent = diff > 0 ? '▼' : diff < 0 ? '▲' : '';
    tr.setAttribute('class', `trend ${diff > 0 ? 'down' : 'up'}`);
    const dir = mapAt ? null : info?.d.wind?.dir;
    const ar = g.querySelector('.warrow');
    ar.classList.toggle('nodir', dir == null);
    if (dir != null) ar.setAttribute('transform', `rotate(${(dir + 180) % 360})`);
    const i = ilOf[g.dataset.id];
    if (cls && (mapAt || !info.old) && i >= 0 && (kind === 'all' || g.classList.contains(kind))) worst[i] = Math.max(worst[i] ?? 0, CLS.indexOf(cls));
  }
  svg.querySelectorAll('.il').forEach((p, i) => p.setAttribute('class', `il${worst[i] != null ? ` C-${CLS[worst[i]]}` : ''}${p.classList.contains('sel') ? ' sel' : ''}`));
  paintWorse();
  $('#legend').innerHTML = val(html`${mapAt ? html`<b class="muted">TAF · ${hhmmZ(new Date(Date.now() + mapAt * 3600e3))}</b>` : ''}${CLS.map((c, i) => html`<span><i class="lg ${c}"></i>${LAYER_LEG[mapLayer][i]}</span>`)}<span><i class="lg NA"></i>Veri yok</span>
    <span class="muted">◆ askeri · ● sivil · <b class="fav-key">○</b> favori${mapLayer === 'wind' && !mapAt ? ' · ok: rüzgârın gittiği yön' : ''}${mapAt ? ' · TAF’ı olmayan meydan gri' : ' · ▲▼ son saate göre'}</span>`);
}

async function renderMap() {
  setTitle(tt('Harita'));
  await catalogReady;
  const list = Object.values(catalog).filter((s) => s.lat != null);
  mapInfo = {};
  mapAt = 0;
  const grid = [27, 30, 33, 36, 39, 42].map((lo) => `<line x1="${mx(lo)}" y1="0" x2="${mx(lo)}" y2="${MAP.h}"/><text x="${+mx(lo) + 3}" y="${MAP.h - 5}">${lo}°D</text>`).join('')
    + [36, 38, 40, 42].map((la) => `<line x1="0" y1="${my(la)}" x2="${MAP.w}" y2="${my(la)}"/><text x="4" y="${+my(la) - 3}">${la}°K</text>`).join('');
  const seg = (action, items, cur) => html`${items.map(([k, l]) => html`<button data-action="${action}" data-k="${k}" aria-pressed="${k === cur}">${l}</button>`)}`;
  view.innerHTML = val(html`
    <div class="map-find"><input id="mapq" type="search" list="mapicaos" placeholder="Meydan ara" autocomplete="off" spellcheck="false" aria-label="Haritada meydan ara">
      <datalist id="mapicaos">${list.map((s) => html`<option value="${s.id}">${s.name}</option>`)}</datalist>
      <button class="btn sm" data-action="maploc" type="button">${ic.pin || '◎'} Yakınım</button></div>
    <section class="card map-card">
      <div class="map-tools">
        <div class="seg" role="group" aria-label="Katman">${seg('maplayer', LAYERS, mapLayer)}</div>
        <label class="switch"><input type="checkbox" data-action="mapil" ${settings.mapIl !== false ? raw('checked') : ''}><span>İl renkleri</span></label>
        <label class="switch"><input type="checkbox" data-action="mapglyph" ${settings.mapGlyph ? raw('checked') : ''}><span>Harf işareti <small class="muted">(renk körlüğü)</small></span></label>
      </div>
      <div class="map-wrap">
      <svg id="map" data-kind="all" data-layer="${mapLayer}" data-il="${settings.mapIl !== false ? 1 : 0}" data-glyph="${settings.mapGlyph ? 1 : 0}" data-zoom="far" tabindex="-1" viewBox="0 0 ${MAP.w} ${MAP.h}" role="group" aria-label="Türkiye meydanları, seçili katmana göre renkli">
        <g class="grat">${raw(grid)}</g>
        <g class="komsu" aria-hidden="true">${raw(KOMSU.map(([n, d]) => `<path class="kc" data-action="mapkc" data-n="${esc(n === 'Kıbrıs Cumhuriyeti' ? 'Kıbrıs' : n === 'Kuzey Kıbrıs Türk Cumhuriyeti' ? 'KKTC' : n)}" d="${d}"/>`).join(''))}</g>
        <g class="iller">${raw(ILLER.map(([n, d], i) => `<path class="il" data-action="mapil-sel" data-i="${i}" d="${d}"><title>${esc(n)}</title></path>`).join(''))}</g>
        <g id="sigpoly"></g>
        <g id="dots">${list.map((s) => html`<g class="st ${useOf(s)} NA" data-action="mapsel" data-id="${s.id}" tabindex="0" role="button" aria-label="${s.id} ${s.name}" transform="translate(${mx(s.lon)} ${my(s.lat)})"><g class="dz">
          <circle class="hit" r="13"/><g class="warrow nodir"><path d="M0 -19L5 -10L-5 -10Z"/></g>
          ${s.mil ? html`<rect class="dot" x="-6" y="-6" width="12" height="12" rx="2" transform="rotate(45)"/>` : html`<circle class="dot" r="6"/>`}
          ${isFav(s.id) ? html`<circle class="favring" r="10"/>` : ''}<text class="dg" y="3"></text><text class="trend" x="9" y="-6"></text><text class="nm" y="20">${s.id}</text></g></g>`)}</g>
        <g id="mlg"><text id="mlabel" class="mlabel" x="12" y="-10"></text></g>
      </svg>
      <div class="mzoom"><button data-action="mzoom" data-f="1.6" aria-label="Yakınlaştır">+</button><button data-action="mzoom" data-f="0.625" aria-label="Uzaklaştır">−</button><button data-action="mzoom" data-f="0" id="mzr" aria-label="Haritayı sıfırla" hidden>⟲</button></div>
      </div>
      <div id="legend" class="legend"></div>
    </section>
    <section id="mapsel" class="card"><span class="muted">Bir meydana ya da il sınırına dokunun.</span></section>
    <div id="mapworse"></div>
    <div id="maplist"></div>`);
  mapLoaded = false;
  locateStations(list);
  $('#map .iller').insertAdjacentHTML('afterend', `<g class="ilnames" aria-hidden="true">${[...document.querySelectorAll('#map .il')].map((p, i) => { const b = p.getBBox(); return `<text class="iln" x="${(b.x + b.width / 2).toFixed(1)}" y="${(b.y + b.height / 2).toFixed(1)}">${esc(ILLER[i][0])}</text>`; }).join('')}</g>`);
  mapCtl = createZoom($('#map'), $('#mzr'));
  $('#mapq').addEventListener('change', (e) => { const s = findStation(e.target.value, list); if (s) { focusStation(s.id); e.target.value = ''; e.target.blur(); } else if (e.target.value) toast('Meydan bulunamadı', null, 'warn'); });
  paintMap();
  $('#map').classList.add('ld'); // stations pulse until the observations arrive
  const ids = list.map((s) => s.id);
  const chunks = Array.from({ length: Math.ceil(ids.length / 20) }, (_, i) => ids.slice(i * 20, i * 20 + 20));
  const absorb = (res) => {
    const now = new Date();
    mapWx = {};
    res.forEach((r) => Object.assign(mapWx, r?.data.stations));
    for (const s of list) {
      const sorted = mapWx[s.id] ? sortByTime(mapWx[s.id].metar, now) : [];
      const m = sorted[0];
      if (!m) continue;
      const t = obsDate(m, now);
      const p = sorted.find((r) => { const pt = obsDate(r, now); return t && pt && t - pt >= 40 * 60000; }); // ≈ one hour earlier
      mapInfo[s.id] = { d: decodeMetar(m), t, old: !t || (now - t) / 60000 > STALE_MIN, prevD: p && decodeMetar(p), prevT: p && obsDate(p, now) };
    }
    mapLoaded = true;
    paintMap();
  };
  // A recent answer from the last visit paints at once; the fresh one replaces it.
  const keep = chunks.map((c) => store.get(`metnot.cache:/api/wx?ids=${c.join(',')}&hours=3`, null));
  if (keep.every((d) => d?.stations && Date.now() - new Date(d.fetchedAt) < 30 * 60000)) { absorb(keep.map((data) => ({ data }))); $('#map').classList.remove('ld'); }
  const [res, sigs] = await Promise.all([Promise.all(chunks.map((c) => api(`/api/wx?ids=${c.join(',')}&hours=3`).catch(() => null))), loadSigmets()]);
  if (location.hash !== '#/map') return;
  absorb(res);
  $('#sigpoly').innerHTML = val(sigs.map((g, i) => [g, i + 1]).filter(([g]) => g.coords.length > 2).map(([g, no]) => {
    const c = [g.coords.reduce((a, p) => a + p[0], 0) / g.coords.length, g.coords.reduce((a, p) => a + p[1], 0) / g.coords.length];
    return html`<g class="sig" data-sid="${g.id}" data-h="${g.hazard}"><path class="sigarea" data-action="sigsel" data-sid="${g.id}" d="${raw(mpath(g.coords.map(([la, lo]) => [lo, la])))}"><title>${HAZ_TR[g.hazard] || g.hazard}</title></path>
      <g transform="translate(${mx(c[1])} ${my(c[0])})"><g class="dz siglab" data-action="sigsel" data-sid="${g.id}"><text y="4">${no} · ${g.hazard}</text></g></g></g>`;
  }));
  const sl = $('#maplist');
  if (sl) sl.innerHTML = sigs.length ? val(sigmetCard(sigs, tt('Haritadaki SIGMET'), true)) : '';
  $('#map')?.classList.remove('ld');
  const failed = res.filter((r) => !r).length;
  setStatus(failed ? 'Bazı meydanlar alınamadı' : '', failed ? 'warn' : '');
}

// "ltac", "Esenboğa" … → station (exact ICAO first, then name contains).
function findStation(q, list) {
  const t = String(q).trim().toLocaleLowerCase('tr-TR');
  return t ? list.find((s) => s.id.toLowerCase() === t) || list.find((s) => s.name.toLocaleLowerCase('tr-TR').includes(t)) : null;
}
function focusStation(id) {
  const s = catalog[id];
  mapSelect(id);
  mapCtl.focus(+mx(s.lon), +my(s.lat), 4);
  $('#map').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
// Below the map: what got worse in the last hour and what is IFR/LIFR now; for a later time, what the TAFs expect to be IFR/LIFR.
let mapLoaded = false;
const skMapList = () => html`<section class="card sk-card" aria-hidden="true">${skl(40, 14)}${[0, 1, 2].map(() => html`<div class="sk-row"><div>${skl(30, 13)}${skl(60, 10)}</div>${skl(14, 22)}</div>`)}</section>`;
function paintWorse() {
  const box = $('#mapworse');
  if (!box) return;
  if (!mapLoaded) { box.innerHTML = val(skMapList()); return; } // until the observations arrive: placeholder rows
  const RK = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 };
  const rows = [];
  for (const s of Object.values(catalog)) {
    if (s.lat == null) continue;
    const info = mapInfo[s.id];
    const cat = mapCls(s.id, info, 'cat');
    if (!cat || (!mapAt && info.old)) continue;
    const prev = mapAt ? (info && !info.old ? categoryOf(info.d) : null) : info.prevD && categoryOf(info.prevD);
    const worse = prev && RK[cat] > RK[prev];
    if (RK[cat] >= 2 || (worse && !mapAt)) rows.push({ s, cat, prev, worse });
  }
  rows.sort((x, y) => (!!y.worse - !!x.worse) || RK[y.cat] - RK[x.cat] || x.s.id.localeCompare(y.s.id));
  const title = mapAt ? `+${mapAt} saatte IFR/LIFR beklenenler` : 'Kötüleşenler ve düşük kategori';
  box.innerHTML = val(rows.length ? html`<section class="card"><div class="card-head"><h2>${title}</h2><span class="count">${rows.length}</span></div>
    <ul class="worse">${rows.slice(0, 20).map(({ s, cat, prev, worse }) => html`<li><button data-action="mapfocus" data-id="${s.id}"><span class="icao">${s.id}</span><span class="fav-name">${s.name}</span>
      <span class="muted small">${worse || mapAt ? (prev && prev !== cat ? `${prev} → ` : '') : ''}</span>${catBadge(cat)}</button></li>`)}</ul></section>` : '');
}


function mapSelect(id) {
  const s = catalog[id];
  const now = new Date();
  const info = mapInfo[id];
  const d = info?.d;
  document.querySelectorAll('.st.sel').forEach((g) => g.classList.remove('sel'));
  document.querySelectorAll('.il.sel, .kc.sel').forEach((p) => p.classList.remove('sel'));
  const g = $(`.st[data-id="${id}"]`);
  g?.classList.add('sel');
  if (g) g.parentNode.append(g); // bring to front
  $('#mlg').setAttribute('transform', `translate(${mx(s.lon)} ${my(s.lat)})`);
  $('#mlabel').textContent = id;
  const ceil = d && ceiling(d);
  const cls = d && LAYER_FN[mapLayer](d);
  const prev = info?.prevD && LAYER_FN[mapLayer](info.prevD);
  const lname = LAYERS.find(([k]) => k === mapLayer)[1].toLowerCase();
  $('#mapsel').innerHTML = val(html`<div class="msel"><span class="icao">${id}</span><div class="fav-name">${s.name} ${milBadge(s)}</div>${catBadge(d && categoryOf(d), false, info?.old)}</div>
    ${d ? html`<p class="small">${[windText(d.wind), d.cavok ? 'CAVOK' : `görüş ${visText(d.vis)}`, ceil != null ? `tavan ${altText(ceil)}` : '', d.temp != null ? `${d.temp}°C` : '', d.qnh ? pressText(d.qnh) : ''].filter(Boolean).join(' · ')}</p>
      <p class="small ${info.old ? 'stale' : 'muted'}">${hhmmZ(info.t)} · ${ageText(now - info.t)}${info.old ? ' — eski rasat, güncel olmayabilir' : ''}</p>
      ${prev && prev !== cls ? html`<p class="small">${CLS.indexOf(cls) > CLS.indexOf(prev) ? '▼ Kötüleşti' : '▲ İyileşti'} (${lname}): ${prev} → ${cls}, ${ageText(info.t - info.prevT).replace(' önce', '')} içinde</p>` : ''}`
      : html`<p class="muted small">Güncel METAR yok${s.mil ? ' — meydan kapalı olabilir' : ''}.</p>`}
    ${mapAt ? html`<p class="small">TAF · ${hhmmZ(new Date(Date.now() + mapAt * 3600e3))}: ${mapCls(id, info) ? html`<b>${mapCls(id, info)}</b>${mapLayer === "cat" ? "" : ` (${lname})`}` : 'bu saat için TAF yok'}</p>` : ''}
    <div class="row-actions"><a class="btn sm" href="#/ap/${id}">Meydanı aç${ic.next}</a>${favBtn(id, true)}</div>`);
}

// Tap on a province: list its stations.
// A neighbouring country (context only): highlight it and name it in the card below the map.
function mapCountry(el) {
  document.querySelectorAll('#map .sel').forEach((p) => p.classList.remove('sel'));
  el.classList.add('sel');
  $('#mlabel').textContent = '';
  $('#mapsel').innerHTML = val(html`<div class="msel"><span class="icao">${el.dataset.n}</span><div class="fav-name muted">${tt('Komşu ülke')}</div></div>`);
}
function mapProvince(i) {
  const ids = Object.keys(ilOf).filter((k) => ilOf[k] === i);
  document.querySelectorAll('.il.sel, .kc.sel').forEach((p) => p.classList.remove('sel'));
  document.querySelectorAll('.st.sel').forEach((p) => p.classList.remove('sel'));
  $(`.il[data-i="${i}"]`)?.classList.add('sel');
  $('#mlabel').textContent = '';
  $('#mapsel').innerHTML = val(html`<div class="msel"><span class="icao">${ILLER[i][0]}</span><div class="fav-name muted">${ids.length ? `${ids.length} meydan` : 'Bu ilde meydan yok'}</div></div>
    <div class="chips">${ids.map((id) => { const inf = mapInfo[id]; const c = inf && LAYER_FN[mapLayer](inf.d);
      return html`<button class="chip" data-action="mapsel" data-id="${id}"><i class="lg ${c || 'NA'}"></i>${id} <span class="muted">${catalog[id].name}</span></button>`; })}</div>`);
}

const nm = (km) => Math.round(km / 1.852);
// ---------- Yedek meydan önerisi ----------
// For an IFR/LIFR station: the closest fresh VFR/MVFR reports within 250 km = 135 NM (shortcut: observation only, no TAF check).
async function loadAlternates(id, pos) {
  const slot = $('#altslot');
  if (!slot || pos?.lat == null) return;
  const cands = nearest(Object.values(catalog), { id, lat: pos.lat, lon: pos.lon }, 8, 250);
  if (!cands.length) return;
  let data;
  try { data = (await api(`/api/wx?ids=${cands.map((c) => c.id).join(',')}`)).data; } catch { return; }
  const now = new Date();
  const rows = cands.map((c) => {
    const m = data.stations[c.id] && latest(data.stations[c.id].metar, now);
    const t = m && obsDate(m, now);
    return { c, d: m && decodeMetar(m), fresh: !!t && (now - t) / 60000 <= STALE_MIN };
  }).map((r) => ({ ...r, cat: r.d && categoryOf(r.d) }))
    .filter((r) => r.fresh && r.cat && RANK[r.cat] <= 1)
    .sort((a, b) => (!!a.c.mil !== !!pos.mil) - (!!b.c.mil !== !!pos.mil) || RANK[a.cat] - RANK[b.cat] || a.c.km - b.c.km).slice(0, 3); // same kind of field first: civil for civil, military for military
  if (!$('#altslot')) return; // user navigated away meanwhile
  $('#altslot').innerHTML = val(html`<section class="card alt-card"><div class="card-head"><h2>${id} için yedek meydan önerisi</h2></div>
    ${rows.length ? html`<ul class="alts">${rows.map(({ c, d, cat }) => html`<li><a href="#/ap/${c.id}"><div class="fav-top"><span class="icao">${c.id}</span>${milBadge(c)}${catBadge(cat)}</div>
      <div class="fav-name">${c.name}</div>
      <p class="small">${nm(c.km)} NM, yön: ${dirTR(c.brg)} · ${[windText(d.wind), d.cavok ? 'CAVOK' : `görüş ${visText(d.vis)}`, ceiling(d) != null ? `tavan ${altText(ceiling(d))}` : ''].filter(Boolean).join(' · ')}</p></a></li>`)}</ul>`
      : html`<p class="muted">135 NM içinde güncel VFR/MVFR rapor veren meydan bulunamadı.</p>`}
    <p class="muted small">Yalnızca son gözleme göre; TAF, yakıt, NOTAM ve askeri meydanlar için izin ayrıca kontrol edilmelidir.</p></section>`);
}

// ---------- Rota brifingi ----------
const RANK = { VFR: 0, MVFR: 1, IFR: 2, LIFR: 3 };
const ROLE_TR = { dep: 'Kalkış', via: 'Ara nokta', dst: 'Varış', alt: 'Yedek' };

// Saved and recent routes live in one list: newest first, the saved ones always kept, at most 5 unsaved.
const ROUTES = 'metnot.routes';
const loadRoutes = () => store.get(ROUTES, []);
const sameRoute = (a, b) => routeKey(a) === routeKey(b);
function rememberRoute(v, patch = {}) {
  const old = loadRoutes().find((r) => sameRoute(r, v));
  const rest = loadRoutes().filter((r) => !sameRoute(r, v));
  const l = [{ ...v, saved: !!old?.saved, watch: !!old?.watch, ...patch }, ...rest];
  store.set(ROUTES, [...l.filter((r) => r.saved || r.watch), ...l.filter((r) => !r.saved && !r.watch).slice(0, 5)]);
}
// Aerodromes the alerts watch: favourites plus the ones of routes with the bell on (the push server keeps at most 30).
const watchIds = () => [...new Set([...favs, ...loadRoutes().filter((r) => r.watch).flatMap((r) => [r.dep, ...(r.via || []), r.dst, r.alt].filter(Boolean))])].slice(0, 30);
const routeChips = () => {
  const l = loadRoutes();
  return l.length ? html`<div class="chips route-chips">${l.map((r) => html`<span class="chip-x"><button type="button" class="chip" data-action="route-load" data-r="${routeKey(r)}">${r.watch ? '🔔 ' : r.saved ? '★ ' : ''}${r.dep} → ${(r.via || []).map((x) => `${x} → `).join('')}${r.dst}${r.alt ? ` (${r.alt})` : ''}</button><button type="button" class="chip-del" data-action="route-del" data-r="${routeKey(r)}" aria-label="Rotayı sil">✕</button></span>`)}</div>` : '';
};
let curRoute = null;
let routeTimes = { etd: '', eta: '' }; // kept so a refresh does not forget the flight times
const routeBtns = () => {
  const r = curRoute && loadRoutes().find((x) => sameRoute(x, curRoute));
  return html`<button class="btn ghost sm" data-action="route-save" aria-pressed="${!!r?.saved}">${r?.saved ? '★ Kayıtlı' : '☆ Kaydet'}</button>
    <button class="btn ghost sm" data-action="route-watch" aria-pressed="${!!r?.watch}">${r?.watch ? '🔔 Bildirim açık' : '🔕 Bildirim al'}</button>
    <button class="btn ghost sm" data-action="route-print">Yazdır / PDF</button>
    <button class="btn ghost sm" data-action="route-clear">Temizle</button>`;
};

async function renderRoute(arg) {
  setTitle(tt('Rota'));
  await catalogReady;
  const saved = parseRouteKey(arg) || { dep: '', dst: '', alt: '' }; // opening the tab starts empty; the last routes are one tap away as chips
  const icaoField = (k, l, opt) => html`<label class="pref"><span>${l}${opt ? ' (isteğe bağlı)' : ''}</span>
    <input name="${k}" list="icaos" maxlength="4" placeholder="ICAO" value="${saved[k] || ''}" ${opt ? '' : raw('required')} style="text-transform:uppercase" spellcheck="false" autocapitalize="characters"></label>`;
  view.innerHTML = val(html`
    <div class="section-head"><h2>Rota brifingi</h2>
      <button class="btn ghost sm" data-action="share" id="routeshare" hidden>${ic.share}Paylaş</button></div>
    <form id="rf" class="card route-form" autocomplete="off">
      ${icaoField('dep', 'Kalkış')}${icaoField('dst', 'Varış')}
      <label class="pref wide"><span>Ara noktalar (isteğe bağlı, en çok 4)</span>
        <input name="via" list="icaos" placeholder="örn. LTAF LTBF" value="${(saved.via || []).join(' ')}" style="text-transform:uppercase" spellcheck="false" autocapitalize="characters"></label>
      ${icaoField('alt', 'Yedek', true)}
      <label class="pref"><span>Yer hızı (kt)</span><input type="number" name="gs" inputmode="numeric" min="40" max="700" placeholder="örn. 120" value="${saved.gs || ''}"></label>
      <label class="pref"><span>Kalkış saati (UTC)</span><input type="time" name="etd" value="${routeTimes.etd}" aria-label="Tahmini kalkış saati, UTC"></label>
      <label class="pref"><span>Varış saati (UTC)</span><input type="time" name="eta" value="${routeTimes.eta}" aria-label="Tahmini varış saati, UTC"></label>
      <datalist id="icaos">${Object.values(catalog).map((s) => html`<option value="${s.id}">${s.name}</option>`)}</datalist>
      <button class="btn primary" type="submit">Brifing al</button>
    </form>
    <div id="rchips">${routeChips()}</div>
    <div id="rout"></div>`);
  const run = async () => {
    const f = Object.fromEntries(new FormData($('#rf')));
    const v = Object.fromEntries(['dep', 'dst', 'alt'].map((k) => [k, String(f[k] || '').trim().toUpperCase()]));
    if (Object.values(v).some((x) => x && !/^[A-Z0-9]{4}$/.test(x))) return toast('ICAO kodu 4 harf/rakam olmalı', null, 'warn');
    const via = String(f.via || '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
    if (via.length > 4) return toast('En çok 4 ara nokta eklenebilir', null, 'warn');
    const badVia = via.find((x) => catalog[x]?.lat == null);
    if (badVia) return toast(`Ara nokta bulunamadı: ${badVia}`, null, 'warn');
    const gs = Math.round(+f.gs) || 0;
    if (f.gs && (gs < 40 || gs > 700)) return toast('Yer hızı 40–700 kt arasında olmalı', null, 'warn');
    if (via.length) v.via = via;
    if (gs) v.gs = gs;
    curRoute = v;
    routeTimes = { etd: f.etd || '', eta: f.eta || '' };
    rememberRoute(v);
    history.replaceState(null, '', `#/route/${routeKey(v)}`); // the address is now a shareable link to this briefing
    $('#rchips').innerHTML = val(routeChips());
    const stopIds = [v.dep, ...via, v.dst];
    const ids = [...new Set([...stopIds, v.alt].filter(Boolean))];
    $('#rout').innerHTML = val(skRoute());
    try {
      const now = new Date();
      const etd = utcTime(f.etd, now);
      const pos = stopIds.map((i) => catalog[i]);
      const havePos = pos.every((p) => p?.lat != null);
      const plan = havePos ? routePlan(pos, gs, etd) : null;
      const planEta = gs && etd && plan ? plan.times.at(-1) : null;
      const eta = utcTime(f.eta, now, etd) || planEta;
      // en-route aerodromes of every leg, distance counted from the departure
      const stopSet = new Set(ids), enMap = new Map();
      if (havePos) pos.slice(1).forEach((b, i) => alongRoute(Object.values(catalog), pos[i], b, 50, 10).forEach((s) => {
        if (stopSet.has(s.id)) return;
        const x = { ...s, along: s.along + Math.round(plan.cum[i]) };
        if (!enMap.has(s.id) || enMap.get(s.id).cross > x.cross) enMap.set(s.id, x);
      }));
      const en = [...enMap.values()].sort((a, b) => a.cross - b.cross).slice(0, 10).sort((a, b) => a.along - b.along);
      const [{ data, offline }, enData] = await Promise.all([
        api(`/api/wx?ids=${ids.join(',')}`),
        en.length ? api(`/api/wx?ids=${en.map((s) => s.id).join(',')}`).then((r) => r.data.stations).catch(() => ({})) : {},
      ]);
      if (!$('#rout')) return; // left the page meanwhile
      const offs = { dep: [0, 1], via: [0, 1], dst: [-1, 0, 1], alt: [0, 1, 2] };
      const entries = [['dep', v.dep, etd], ...via.map((id, i) => ['via', id, plan?.times[i + 1] || null]), ['dst', v.dst, eta], ...(v.alt ? [['alt', v.alt, eta]] : [])];
      const cards = entries.map(([role, id, when]) => ({ ...routeCard(role, id, data.stations[id], now, when, offs[role]), when }));
      const extra = await routeExtras(cards.map((c) => c.id), [...pos, catalog[v.alt]].filter((p) => p?.lat != null));
      if (!$('#rout')) return;
      const enRows = en.map((s) => { const m = enData[s.id] && latest(enData[s.id].metar, now); const d = m && decodeMetar(m); return { ...s, d, cat: d && categoryOf(d) }; });
      const chk = eta ? altCheck(cards.find((c) => c.role === 'dst')?.win, cards.find((c) => c.role === 'alt')?.win, !!v.alt) : null;
      const vd = routeVerdict(cards.map((c) => ({ id: c.id, role: c.role, cat: c.cat, win: c.win, timed: !!c.when, metar: !!c.cat })), chk, extra.sigCount);
      const effCat = (c) => (c.when ? c.win || c.cat : c.cat);
      const mainCards = cards.filter((c) => c.role !== 'alt'), altCard = cards.find((c) => c.role === 'alt');
      const altLeg = havePos && altCard && catalog[v.alt]?.lat != null ? routePlan([pos.at(-1), catalog[v.alt]], gs, null).legs[0] : null;
      const VD = { ok: 'Rota uygun görünüyor', warn: 'Dikkat gerektiriyor', bad: 'Elverişsiz koşullar var' };
      const sumLine = plan ? `${plan.nm} NM${plan.min != null ? ` · ${durText(plan.min)}` : ''}` : '';
      const enLine = (s) => `${s.id} ${s.name} (hat üzerinde ${nm(s.along)} NM, ${nm(s.cross)} NM yanda) — ${s.d ? `${s.cat} · ${windText(s.d.wind)} · ${s.d.cavok ? 'CAVOK' : `görüş ${visText(s.d.vis)}`}` : 'METAR yok'}`;
      const routeLine = [v.dep, ...via, v.dst].join(' → ') + (v.alt ? ` (yedek ${v.alt})` : '');
      brief = [`Rota brifingi ${hhmmZ(now)}${etd || eta ? ` · ${etd ? `ETD ${hhmmZ(etd)}` : ''}${etd && eta ? ' · ' : ''}${eta ? `ETA ${hhmmZ(eta)}` : ''}` : ''}`,
        `${routeLine}${sumLine ? ` · ${sumLine}` : ''}${gs ? ` · ${gs} kt` : ''}`,
        `Durum: ${VD[vd.level]} — ${vd.reasons.map((r) => r.text).join('; ')}`, '',
        ...cards.map((c) => c.text), ...(chk ? ['', `Yedek kontrolü: ${chk.text}`] : []),
        ...(enRows.some((s) => s.d) ? ['', 'Rota üzerindeki meydanlar:', ...enRows.filter((s) => s.d).map(enLine)] : []),
        ...extra.text, '', `${location.origin}/#/route/${routeKey(v)}`, 'metnot — bilgilendirme amaçlıdır, resmi brifing değildir.'].map(trEnIf).join('\n');
      $('#routeshare').hidden = false;
      const mapPts = [...mainCards, ...(altCard ? [altCard] : [])].filter((c) => catalog[c.id]?.lat != null).map((c) => ({ id: c.id, role: c.role, lat: catalog[c.id].lat, lon: catalog[c.id].lon, cat: c.cat }));
      const legRow = (l) => html`<li class="tl-leg"><span>${l.crs}° · ${l.nm} NM${l.min != null ? ` · ${durText(l.min)}` : ''}</span></li>`;
      const stopRow = (c) => html`<li class="tl-stop"><i class="tl-dot c-${effCat(c) || 'NA'}"></i><div class="tl-body">
        <div class="tl-top"><span class="icao">${c.id}</span>${milBadge(catalog[c.id])}<span class="tl-name">${catalog[c.id]?.name || ''}</span></div>
        <div class="tl-sub"><span class="tl-time">${c.when ? hhmmZ(c.when) : '—'}</span><span class="muted">${ROLE_TR[c.role]}</span>${catBadge(effCat(c))}</div></div></li>`;
      const printEl = html`<section id="rprint" class="print-only">
        <h1>Rota brifingi</h1>
        <p class="pr-meta">${routeLine}<br>${now.toISOString().slice(0, 10)} · hazırlanma ${hhmmZ(now)}${etd ? ` · ETD ${hhmmZ(etd)}` : ''}${eta ? ` · ETA ${hhmmZ(eta)}` : ''}${gs ? ` · ${gs} kt` : ''}${sumLine ? ` · ${sumLine}` : ''}</p>
        <div class="pr-verdict v-${vd.level}"><b>${VD[vd.level]}</b><ul>${vd.reasons.map((r) => html`<li>${r.text}</li>`)}</ul></div>
        ${plan ? html`<table class="pr-plan"><tr><th>Bacak</th><th>Kurs</th><th>Mesafe</th><th>Süre</th></tr>${plan.legs.map((l) => html`<tr><td>${l.from} → ${l.to}</td><td>${l.crs}°</td><td>${l.nm} NM</td><td>${l.min != null ? durText(l.min) : '—'}</td></tr>`)}</table>` : ''}
        ${cards.map((c) => html`<div class="pr-stop"><h3>${ROLE_TR[c.role]} · ${c.id} ${catalog[c.id]?.name || ''}${c.when ? ` · ${hhmmZ(c.when)}` : ''} · ${effCat(c) || '—'}</h3><pre>${[c.m, c.rawTaf].filter(Boolean).join('\n') || 'Veri yok'}</pre></div>`)}
        ${extra.text.filter(Boolean).length ? html`<h3>SIGMET / GAMET</h3><ul>${extra.text.filter(Boolean).map((t) => html`<li>${t}</li>`)}</ul>` : ''}
        <p class="pr-foot">metnot — bilgilendirme amaçlıdır; resmi brifing, AIP ve NOTAM’ın yerini tutmaz. Uçuş kararı pilota aittir.</p></section>`;
      $('#rout').innerHTML = val(html`
        <div class="route-sum">${offline ? html`<span class="tag">çevrimdışı kopya</span>` : ''}<span class="route-btns">${routeBtns()}</span></div>
        <section class="card verdict v-${vd.level}"><div class="vd-head"><i class="vd-dot"></i><b>${VD[vd.level]}</b></div>
          <ul class="vd-list">${vd.reasons.map((r) => html`<li class="l-${r.level}">${r.text}</li>`)}</ul>
          <p class="muted small">Genel bir değerlendirmedir; yedek ve minimumlar için AIP’ye bakın. Uçuş kararı pilota aittir.</p></section>
        <section class="card tl-card"><div class="card-head"><h2>Uçuş planı</h2><span class="muted small">${sumLine}</span></div>
          ${plan && !gs ? html`<p class="muted small tl-hint">Yer hızı girince bacak süreleri ve ara nokta saatleri hesaplanır.</p>` : plan && !etd ? html`<p class="muted small tl-hint">Kalkış saati girince ara nokta ve varış saatleri hesaplanır.</p>` : ''}
          ${planEta && !f.eta ? html`<p class="muted small tl-hint">Tahmini varış (hesaplanan): <b>${hhmmZ(planEta)}</b></p>` : ''}
          <ol class="tl">${mainCards.map((c, i) => html`${i && plan ? legRow(plan.legs[i - 1]) : ''}${stopRow(c)}`)}${altCard ? html`${altLeg ? legRow(altLeg) : ''}${stopRow(altCard)}` : ''}</ol></section>
        <div class="route-grid">${cards.map((c) => c.html)}</div>
        ${mapPts.length >= 2 ? html`<section class="card"><div class="card-head"><h2>Rota haritası</h2><span class="muted small">kırmızı alan: SIGMET</span></div>
          <div class="rmap-wrap">${raw(routeMapSvg(mapPts, enRows.map((s) => ({ id: s.id, lat: s.lat, lon: s.lon, cat: s.cat })), extra.mapSigs))}</div></section>` : ''}
        ${enRows.some((s) => s.d) ? html`<section class="card"><div class="card-head"><h2>Rota üzerinde</h2><span class="muted small">hattın 27 NM yakınındaki meydanlar</span></div>
          <ul class="alts">${enRows.filter((s) => s.d).map((s) => html`<li><a href="#/ap/${s.id}"><div class="fav-top"><span class="icao">${s.id}</span>${milBadge(s)}${catBadge(s.cat)}</div>
            <div class="fav-name">${s.name}</div><p class="small">${nm(s.along)} NM sonra, hattın ${nm(s.cross)} NM yanında · ${[windText(s.d.wind), s.d.cavok ? 'CAVOK' : `görüş ${visText(s.d.vis)}`].join(' · ')}</p></a></li>`)}</ul></section>` : ''}
        ${extra.html}
        <section class="card"><div class="card-head"><h2>${tt('Birleşik rapor')}</h2>
          <button class="icon-btn" data-action="copy" data-text="${brief}" aria-label="${tt('Raporu kopyala')}">${ic.copy}</button></div>
          <pre class="raw route-report">${brief}</pre></section>
        <div id="altslot"></div>${printEl}`);
      const dstCat = cards.find((c) => c.role === 'dst')?.cat;
      if (dstCat && RANK[dstCat] >= 2 && !v.alt) loadAlternates(v.dst, catalog[v.dst]);
      setStatus("");
    } catch { if ($('#rout')) $('#rout').innerHTML = val(html`<div class="empty err">${ic.warn}<p>Veri alınamadı.</p></div>`); }
  };
  $('#rf').addEventListener('submit', (e) => { e.preventDefault(); run(); });
  if (saved.dep && saved.dst) run(); else setStatus('');
}

// SIGMETs the route passes through (over an aerodrome or across a leg) and the GAMET each Turkish one issues, merged into the one report.
async function routeExtras(ids, pos) {
  const lt = ids.filter((i) => i.startsWith('LT'));
  const [sig, gm] = await Promise.all([
    loadSigmets().catch(() => []),
    lt.length ? api(`/api/gamet?v=2&ids=${lt.join(',')}`).then((r) => r.data.gamet || {}).catch(() => ({})) : {},
  ]);
  const hits = sig.filter((g) => g.coords.length > 2 && (ids.some((i) => catalog[i]?.lat != null && inPoly(catalog[i].lat, catalog[i].lon, g.coords)) || (pos.length > 1 && routeCrosses(pos, g.coords))));
  const lats = pos.map((p) => p.lat), lons = pos.map((p) => p.lon);
  const near = (g) => g.coords.some(([la, lo]) => la > Math.min(...lats) - 3 && la < Math.max(...lats) + 3 && lo > Math.min(...lons) - 3 && lo < Math.max(...lons) + 3);
  const mapSigs = pos.length ? sig.filter((g) => g.coords.length > 2 && (hits.includes(g) || near(g))).map((g) => ({ id: g.id, hazard: g.hazard, coords: g.coords, hit: hits.includes(g) })) : [];
  const gam = ids.flatMap((i) => (gm[i] || []).map((g) => ({ ...g, id: i })));
  const secn1 = (g) => explainGamet(g.text).sections[0]?.fields.map((f) => `${f.label}: ${f.items.join('; ')}`).join(' · ') || '';
  const text = [
    ...hits.map((g) => `SIGMET ${g.fir} ${HAZ_TR[g.hazard] || g.hazard}${g.qualifier ? ` (${g.qualifier})` : ''}`),
    ...gam.map((g) => `GAMET ${g.area} (${g.id}): ${secn1(g)}`),
  ];
  return {
    mapSigs, sigCount: hits.length,
    text: text.length ? ['', ...text] : [],
    html: hits.length || gam.length ? html`${hits.length ? sigmetCard(hits, tt('Rotada SIGMET')) : ''}
      ${gam.length ? html`<section class="card"><div class="card-head"><h2>GAMET</h2></div>${gam.map((g) => html`<div class="gamet-rt"><div class="gamet-h"><b>${g.area}</b><span class="muted">${g.id} · ${ddhhmm(g.from)} – ${ddhhmm(g.to)}</span></div><p class="small">${secn1(g) || '—'}</p></div>`)}</section>` : ''}` : '',
  };
}

// `when`: the flight time at this aerodrome (ETD / ETA), `offs`: hours around it the TAF is checked for the worst category.
function routeCard(role, id, st, now, when, offs) {
  const info = catalog[id];
  const m = st && latest(st.metar, now);
  const d = m && decodeMetar(m);
  const t = m && obsDate(m, now);
  const rawTaf = st && sortByTime(st.taf, now)[0];
  const taf = rawTaf && decodeTaf(rawTaf);
  const at = taf && tafAt(taf, when || now);
  const fc = at?.prevailing.d;
  const win = when && taf ? tafWorst(taf, when, offs) : null;
  const ceil = d && ceiling(d);
  const line = d ? [windText(d.wind), d.cavok ? 'CAVOK' : `görüş ${visText(d.vis)}`, ceil != null ? `tavan ${altText(ceil)}` : 'tavan yok', d.temp != null ? `${d.temp}°C` : '', d.qnh ? `QNH ${pressText(d.qnh)}` : ''].filter(Boolean).join(' · ') : '';
  const cat = d && categoryOf(d);
  const fcLine = fc ? `${categoryOf(fc) ?? '—'} · ${[windText(fc.wind), fc.cavok ? 'CAVOK' : visText(fc.vis)].join(' · ')}` : '';
  const fcWhen = when ? `${hhmmZ(when)}` : 'şu an';
  const worstTxt = win ? ` (çevresinde en kötü ${win})` : '';
  return {
    cat, role, id, win, m, rawTaf,
    text: `${ROLE_TR[role]} ${id} ${info?.name || ''}${d ? ` — ${cat} · ${line}` : ' — METAR yok'}${fcLine ? `\n   TAF ${fcWhen}: ${fcLine}${worstTxt}` : ''}${m ? `\n   ${m}` : ''}${rawTaf ? `\n   ${rawTaf}` : ''}`,
    html: html`<a class="card route-card" href="#/ap/${id}">
      <div class="route-role">${ROLE_TR[role]}${when ? html` <span class="muted">· ${role === 'dep' ? 'ETD' : 'ETA'} ${hhmmZ(when)}</span>` : ''}</div>
      <div class="fav-top"><span class="icao">${id}</span>${milBadge(info)}${catBadge(cat)}</div>
      <div class="fav-name">${info?.name || ''}</div>
      ${d ? html`<dl class="fav-stats">
          <div><dt>Rüzgâr</dt><dd>${windText(d.wind)}</dd></div>
          <div><dt>Görüş</dt><dd>${visText(d.vis)}</dd></div>
          <div><dt>Tavan</dt><dd>${ceil != null ? altText(ceil) : d.cavok ? 'CAVOK' : '—'}</dd></div>
        </dl>
        <div class="fav-sub">${[d.temp != null ? `${d.temp}°C` : '', d.qnh ? pressText(d.qnh) : ''].filter(Boolean).join(' · ')}</div>
        <div class="fav-note taf" title="${esc(fcLine ? `TAF (${fcWhen}): ${fcLine}${win ? ` · çevresinde en kötü ${win}` : ''}` : '')}">${fcLine ? html`TAF ${fcWhen}: ${fcLine}${win ? html` · en kötü <b>${win}</b>` : ''}` : ''}</div>
        <div class="fav-foot"><span class="${(now - t) / 60000 > STALE_MIN ? 'stale' : ''}">${hhmmZ(t)} · ${ageText(now - t)}</span></div>` : html`<div class="fav-msg">Güncel METAR yok${info?.mil ? ' — meydan kapalı olabilir' : ''}</div>`}
    </a>`,
  };
}

// ---------- Uyarılar (uygulama açıkken) ----------
const ALERT = 'metnot.alertState';
async function alertTick() {
  const ids = watchIds();
  if (!settings.alerts || !ids.length) return;
  let data;
  try { data = (await api(`/api/wx?ids=${ids.join(',')}`)).data; } catch { return; }
  const now = new Date();
  const prev = store.get(ALERT, null);
  const next = {};
  const alerts = [];
  const types = { ...NOTIF_DEFAULT, ...settings.notif };
  for (const id of ids) {
    const m = data.stations[id] && latest(data.stations[id].metar, now);
    if (!m) { if (prev?.[id]) next[id] = prev[id]; continue; }
    const tNew = obsDate(m, now)?.getTime() || 0;
    const o = prev?.[id];
    const isCor = o?.raw && /\bCOR\b/.test(m) && !/\bCOR\b/.test(o.raw);
    if (o && tNew && o.t && (tNew < o.t || (tNew === o.t && !isCor))) { next[id] = o; continue; }
    const d = decodeMetar(m);
    const stNow = { ...alertState(d, settings.th), t: tNew, raw: m };
    next[id] = stNow;
    if (!o) continue;
    const msgs = alertMsgs(o, d, settings.th, types);
    if (!msgs.length && !(types.newObs && o.raw && o.raw !== m)) continue;
    const cat = categoryOf(d);
    const kind = catToastKind(cat);
    const ceil = ceiling(d);
    const summary = [windText(d.wind), visText(d.vis), ceil != null ? altText(ceil) : d.cavok ? 'CAVOK' : ''].filter(Boolean).join(' · ');
    const title = `${id}${cat ? ` · ${cat}` : ''}`;
    const body = msgs.length ? `${msgs.join(' · ')}${summary ? ` · ${summary}` : ''}` : summary;
    alerts.push({ id, cat, kind, title, body });
  }
  store.set(ALERT, next);
  if (!alerts.length || (settings.quiet?.on && inQuiet(settings.quiet))) return;
  for (const a of alerts) {
    toast({ title: a.title, body: a.body }, null, a.kind, `#/ap/${a.id}`);
  }
  if (!settings.push && 'Notification' in window && Notification.permission === 'granted') { // with server push on, the system notification comes from there
    const reg = await navigator.serviceWorker?.getRegistration();
    for (const a of alerts) {
      const dot = a.kind === 'ifr' ? '🔴 ' : a.kind === 'vfr' ? '🟢 ' : '';
      const opts = { body: a.body, icon: baseUrl('icon.svg'), tag: `metnot-${a.id}` };
      if (reg) reg.showNotification(`${dot}${a.title}`, opts); else new Notification(`${dot}${a.title}`, opts);
    }
  }
}
setInterval(alertTick, 5 * 60 * 1000);

// ---------- Sunucu bildirimi (uygulama kapalıyken de) ----------
const syncPush = () => { if (settings.push) pushSync(true).catch(() => {}); }; // favourites, types or thresholds changed
const postJson = (url, body) => fetch(baseUrl(url), { method: 'POST', body: JSON.stringify(body) }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
async function pushSync(enable) {
  const reg = await navigator.serviceWorker?.ready;
  if (!reg || !('PushManager' in window)) throw new Error('unsupported');
  let sub = await reg.pushManager.getSubscription();
  if (!enable) {
    if (sub) { await postJson('/api/push/unsub', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
    return;
  }
  if (!sub) {
    const { key } = await (await fetch(baseUrl('api/push/key'))).json();
    const raw = atob(key.replace(/-/g, '+').replace(/_/g, '/'));
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
  }
  await postJson('/api/push/sub', { subscription: sub.toJSON(), ids: watchIds(), types: { ...NOTIF_DEFAULT, ...settings.notif }, th: settings.th, quiet: settings.quiet?.on ? { ...settings.quiet, tz: Intl.DateTimeFormat().resolvedOptions().timeZone } : null });
}
if (settings.push) pushSync(true).catch(() => {}); // renews the subscription and syncs favourites

// ---------- shell ----------
function setTitle(t) {
  document.title = `${t} · metnot`;
  $('#ptitle').textContent = t;
  const r = (location.hash.split('/')[1] || '');
  document.querySelectorAll('.nav a').forEach((a) => a.setAttribute('aria-current', a.dataset.r === (r === 'ap' ? '' : r) ? 'page' : 'false'));
}

// Tap a flight-category badge: say which visibility / ceiling put the aerodrome in it.
let whyEl = null;
const closeWhy = () => { whyEl?.remove(); whyEl = null; };
function showWhy(id, m) {
  const w = categoryWhy(decodeMetar(m));
  closeWhy();
  if (!w) return;
  whyEl = document.createElement('div');
  whyEl.className = 'why-bd';
  whyEl.innerHTML = val(html`<div class="why" role="dialog" aria-modal="true"><div class="why-h"><span class="cat ${w.cat}">${w.cat}</span><b>${id}</b><button class="icon-btn" data-action="why-x" aria-label="${tt('Kapat')}">✕</button></div>
    <ul>${w.why.map((x) => html`<li>${x}</li>`)}</ul><p class="muted small">${w.rule}</p><ul class="why-n small muted">${w.note.map((n) => html`<li>${n}</li>`)}</ul><code class="why-m">${m}</code></div>`);
  document.body.append(whyEl);
  // freeze the page behind: swallow wheel/touch scrolling that starts outside the card (the scrollbar stays, so the width never jumps)
  for (const ev of ['wheel', 'touchmove']) whyEl.addEventListener(ev, (e) => { if (!e.target.closest('.why')) e.preventDefault(); }, { passive: false });
}
document.addEventListener('click', (e) => { if (whyEl && (e.target === whyEl || !whyEl.contains(e.target)) && !e.target.closest('[data-action="catwhy"]')) closeWhy(); }, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeWhy(); else if (e.key === 'Enter' && e.target.matches?.('[data-action="catwhy"]')) showWhy(e.target.dataset.id, e.target.dataset.m); });

let lastHash = null;
function route() {
  closeWhy();
  if (location.hash !== lastHash) { // a new page: short fade/slide in (not for an in-place refresh)
    lastHash = location.hash;
    view.classList.remove('pg'); void view.offsetWidth; view.classList.add('pg');
  }
  const [, r = '', arg] = location.hash.split('/');
  window.scrollTo(0, 0);
  if (r === 'ap' && arg) return renderDetail(arg.toUpperCase());
  if (r === 'list') return renderList();
  if (r === 'gamet') return renderGamet();
  if (r === 'fav') return renderFavs();
  if (r === 'map') return renderMap();
  if (r === 'sigmet') return renderSigmet();
  if (r === 'info' || r === 'ayarlar') return renderInfo();
  return renderPano();
}

// Tapping anywhere except a METAR group (or its explanation) clears the explanation.
document.addEventListener('click', (e) => {
  const x = $('#tokx');
  if (!x || e.target.closest('.tok, #tokx')) return;
  document.querySelectorAll('.tok.sel').forEach((b) => b.classList.remove('sel'));
  x.innerHTML = val(TOK_HINT);
});
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const { action, id } = el.dataset;
  if (el.closest('summary')) e.preventDefault(); // a button inside a card header must not fold the card
  if (mapCtl.dragged && (action === 'mapsel' || action === 'mapil-sel' || action === 'mapkc')) return;
  if (action === 'fav' || action === 'fav-add') {
    e.preventDefault();
    toggleFav(id);
  } else if (action === 'move') {
    const i = favs.indexOf(id), j = i + +el.dataset.d;
    const next = [...favs];
    [next[i], next[j]] = [next[j], next[i]];
    saveFavs(next);
    $(`[data-action="move"][data-id="${id}"][data-d="${el.dataset.d}"]:not(:disabled)`)?.focus();
  } else if (action === 'undo' || action === 'toast-x') {
    const t = el.closest('.toast');
    if (action === 'undo') t._undo?.();
    dismissToast(t);
  } else if (action === 'seg') {
    listKind = el.dataset.k;
    document.querySelectorAll('[data-action="seg"]').forEach((x) => x.setAttribute('aria-pressed', String(x === el)));
    paintList?.();
  } else if (action === 'tok') {
    const x = tokens[+el.dataset.i];
    document.querySelectorAll('.tok.sel').forEach((b) => b.classList.remove('sel'));
    const grp = x.g == null ? [x] : tokens.filter((y) => y.g === x.g);
    document.querySelectorAll('.tok').forEach((b) => { if (grp.includes(tokens[+b.dataset.i])) b.classList.add('sel'); });
    $('#tokx').innerHTML = val(grp.length === 1 ? html`<b class="mono k-${x.kind}">${x.t}</b> ${x.text}`
      : html`<b class="mono k-${x.kind}">${grp.map((y) => y.t).join(' ')}</b> ${grp[0].gtext || grp.map((y) => y.text).join(' ')}`);
  } else if (action === 'mapsel') {
    mapSelect(id);
  } else if (action === 'sigsel') {
    const sid = el.dataset.sid;
    document.querySelectorAll('#map .sig.sel').forEach((x) => x.classList.remove('sel'));
    document.querySelector(`#map .sig[data-sid="${sid}"]`)?.classList.add('sel');
    const li = document.getElementById(`sig-${sid}`);
    if (li) { li.scrollIntoView({ block: 'center', behavior: 'smooth' }); li.classList.remove('flash'); void li.offsetWidth; li.classList.add('flash'); }
  } else if (action === 'sigmap') {
    const g = document.querySelector(`#map .sig[data-sid="${el.dataset.sid}"]`);
    if (g) {
      document.querySelectorAll('#map .sig.sel').forEach((x) => x.classList.remove('sel'));
      g.classList.add('sel');
      g.classList.remove('blink'); void g.getBoundingClientRect(); g.classList.add('blink');
      setTimeout(() => g.classList.remove('blink'), 3200);
      const b = g.querySelector('.sigarea').getBBox();
      mapCtl.focus(b.x + b.width / 2, b.y + b.height / 2, Math.min(4, Math.max(1.5, 260 / Math.max(b.width, b.height))));
      $('#map').scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  } else if (action === 'mapseg') {
    $('#map').dataset.kind = el.dataset.k;
    document.querySelectorAll('[data-action="mapseg"]').forEach((x) => x.setAttribute('aria-pressed', String(x === el)));
    paintMap();
  } else if (action === 'maplayer') {
    mapLayer = el.dataset.k;
    $('#map').dataset.layer = mapLayer;
    document.querySelectorAll('[data-action="maplayer"]').forEach((x) => x.setAttribute('aria-pressed', String(x === el)));
    paintMap();
    $('#mapsel .icao') && catalog[$('#mapsel .icao').textContent] && mapSelect($('#mapsel .icao').textContent);
  } else if (action === 'mapfocus') {
    focusStation(id);
  } else if (action === 'maploc') {
    if (!navigator.geolocation) return toast('Konum desteklenmiyor', null, 'warn');
    el.disabled = true;
    navigator.geolocation.getCurrentPosition((p) => {
      el.disabled = false;
      const n = nearest(Object.values(catalog), { id: '', lat: p.coords.latitude, lon: p.coords.longitude }, 1, 3000)[0];
      if (!n) return toast('Yakında meydan bulunamadı', null, 'warn');
      focusStation(n.id);
      toast(`En yakın meydan: ${n.id} (${nm(n.km)} NM)`);
    }, () => { el.disabled = false; toast('Konum alınamadı; izin verilmemiş olabilir', null, 'warn'); }, { timeout: 10000, maximumAge: 300000 });
  } else if (action === 'mapil-sel') {
    mapProvince(+el.dataset.i);
  } else if (action === 'mapkc') {
    mapCountry(el);
  } else if (action === 'push-test') {
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      const res = await postJson('/api/push/test', { endpoint: sub.endpoint });
      toast(res.status === 201 ? tt('Test bildirimi gönderildi') : tt('Bildirim servisi hata döndürdü: {s} {r}', { s: res.status, r: res.reason || '' }), null, res.status === 201 ? 'ok' : 'warn');
    } catch { toast(tt('Test bildirimi gönderilemedi'), null, 'warn'); }
  } else if (action === 'install') {
    if (!installEv) return;
    installEv.prompt();
    installEv = null;
    renderInfo();
  } else if (action === 'mzoom') {
    if (+el.dataset.f) mapCtl.zoom(+el.dataset.f); else mapCtl.reset();
  } else if (action === 'share') {
    try { await navigator.share({ text: brief }); } catch (err) {
      if (err?.name === 'AbortError') return;
      try { await navigator.clipboard.writeText(brief); toast('Brifing panoya kopyalandı'); } catch { toast('Paylaşılamadı', null, 'warn'); }
    }
  } else if (action === 'refresh') { freshUntil = Date.now() + 2000; route(); }
  else if (action === 'catwhy') { e.preventDefault(); showWhy(id, el.dataset.m); }
  else if (action === 'why-x') closeWhy();
  else if (action === 'route-del') {
    store.set(ROUTES, loadRoutes().filter((r) => routeKey(r) !== el.dataset.r));
    $('#rchips').innerHTML = val(routeChips()); const b = $('.route-btns'); if (b) b.innerHTML = val(routeBtns());
    syncPush(); toast('Rota silindi');
  } else if (action === 'route-clear') { curRoute = null; routeTimes = { etd: '', eta: '' }; if (location.hash === '#/route') renderRoute(''); else location.hash = '#/route'; }
  else if (action === 'route-print') { if ($('#rprint')) window.print(); else toast('Önce brifing alın', null, 'warn'); }
  else if (action === 'hz') { const x = $('#hzx'), on = el.getAttribute('aria-expanded') === 'true'; document.querySelectorAll('.hz-chip[aria-expanded]').forEach((c) => c.setAttribute('aria-expanded', 'false')); if (on) x.hidden = true; else { el.setAttribute('aria-expanded', 'true'); x.className = `hz-x ${el.classList.contains('bad') ? 'bad' : 'warn'}`; x.textContent = el.dataset.why; x.hidden = false; } }
  else if (action === 'route-load') { const r = parseRouteKey(el.dataset.r); if (r) { routeTimes = { etd: '', eta: '' }; const h = `#/route/${routeKey(r)}`; if (location.hash === h) renderRoute(routeKey(r)); else location.hash = h; } }
  else if (action === 'route-save' && curRoute) {
    const on = !loadRoutes().find((r) => sameRoute(r, curRoute))?.saved;
    rememberRoute(curRoute, { saved: on, ...(on ? {} : { watch: false }) });
    $('.route-btns').innerHTML = val(routeBtns()); $('#rchips').innerHTML = val(routeChips()); syncPush();
    toast(on ? 'Rota kaydedildi' : 'Rota kaydı kaldırıldı');
  } else if (action === 'route-watch' && curRoute) {
    const on = !loadRoutes().find((r) => sameRoute(r, curRoute))?.watch;
    rememberRoute(curRoute, { watch: on, ...(on ? { saved: true } : {}) });
    $('.route-btns').innerHTML = val(routeBtns()); $('#rchips').innerHTML = val(routeChips()); syncPush();
    toast(on ? (settings.alerts || settings.push ? 'Rotadaki meydanlar için bildirim açıldı' : 'Rota kaydedildi; bildirim için Ayarlar’dan uyarıları açın') : 'Rota bildirimi kapatıldı', null, on && !settings.alerts && !settings.push ? 'warn' : undefined);
  } else if (action === 'gview') { const b = el.closest('.gamet-b, .sig-b'); b.dataset.view = el.dataset.v; b.querySelectorAll('.seg button').forEach((x) => x.classList.toggle('on', x === el)); }
  else if (action === 'copy') {
    try { await navigator.clipboard.writeText(el.dataset.text); toast('Panoya kopyalandı'); } catch { toast('Kopyalanamadı', null, 'warn'); }
  } else if (action === 'clear-favs') {
    if (!favs.length) return;
    const before = favs;
    saveFavs([]);
    toast('Tüm favoriler kaldırıldı', () => saveFavs(before));
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.target.matches?.('input, textarea, select') && $('#q')) { e.preventDefault(); $('#q').focus(); return; }
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.st')) { e.preventDefault(); mapSelect(e.target.dataset.id); }
});
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset.grp) {
    let v = t.value;
    if (v === '__new') v = (prompt('Grup adı (örn. Eğitim, Yedekler):') || '').trim().slice(0, 24);
    if (v === '__new' || (t.value === '__new' && !v)) { paintFavs(); return; }
    setGroup(t.dataset.grp, v);
  } else if (t.dataset.action === 'alerts') {
    if (t.checked) {
      const perm = 'Notification' in window ? (Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission) : 'denied';
      settings.alerts = true;
      settings.push = false;
      if (perm === 'granted') settings.push = await pushSync(true).then(() => true, () => false);
      store.set(ALERT, null);
      toast(tt(settings.push ? 'Bildirimler açık' : perm === 'granted' ? 'Bu cihazda yalnızca uygulama açıkken uyarı gelir' : 'Bildirim izni yok: yalnızca uygulama içi uyarı'), null, settings.push ? 'ok' : 'warn');
    } else {
      if (settings.push) await pushSync(false).catch(() => {});
      settings.alerts = settings.push = false;
    }
    saveSettings();
    renderInfo();
  } else if (t.dataset.lang) {
    chooseLang(t.value);
    renderInfo();
  } else if (t.dataset.action === 'quiet') {
    settings.quiet = { from: '23:00', to: '07:00', ...settings.quiet, on: t.checked };
    saveSettings(); syncPush(); renderInfo();
  } else if (t.dataset.q) {
    if (!t.value) return;
    settings.quiet = { ...settings.quiet, [t.dataset.q]: t.value };
    saveSettings(); syncPush();
    toast(tt('Ayar kaydedildi'));
  } else if (t.dataset.action === 'ntype') {
    settings.notif = { ...settings.notif, [t.dataset.k]: t.checked };
    saveSettings();
    syncPush();
  } else if (t.dataset.action === 'mapil') { settings.mapIl = t.checked; saveSettings(); $('#map').dataset.il = t.checked ? 1 : 0;
  } else if (t.dataset.action === 'mapglyph') { settings.mapGlyph = t.checked; saveSettings(); $('#map').dataset.glyph = t.checked ? 1 : 0;
  } else if (t.dataset.action === 'auto') { settings.autoRefresh = t.checked; saveSettings(); }
  else if (t.dataset.th) {
    settings.th = { ...settings.th, [t.dataset.th]: Math.max(0, Math.round(+t.value) || 0) };
    saveSettings();
    syncPush();
    toast(tt(settings.th[t.dataset.th] ? 'Eşik kaydedildi' : 'Eşik kapatıldı'));
  } else if (t.dataset.pref) {
    const k = t.dataset.pref;
    settings[k] = k === 'xw' ? Math.min(Math.max(+t.value || 15, 1), 60) : t.value;
    saveSettings();
    applyPrefs();
    toast(tt('Ayar kaydedildi'));
  }
});

function tick() {
  const n = new Date();
  $('#utc').textContent = `${pad(n.getUTCHours())}:${pad(n.getUTCMinutes())}:${pad(n.getUTCSeconds())}Z`;
  $('#loc').textContent = `TR ${hhmmTR(n)} · ${n.toLocaleDateString('tr-TR', { timeZone: TZ_TR, day: '2-digit', month: 'short' })}`;
}
tick();
setInterval(tick, 1000);
const net = () => document.body.classList.toggle('offline', !navigator.onLine);
addEventListener('online', () => { net(); route(); });
addEventListener('offline', net);
net();

// Auto refresh: every 5 min, every minute around the :20/:50 report times. The page stays where the reader scrolled it.
let lastAuto = Date.now();
setInterval(() => {
  const r = location.hash.split('/')[1] || '';
  if (!settings.autoRefresh || document.visibilityState !== 'visible' || !(r === '' || r === 'ap')) return;
  if (Date.now() - lastAuto < (inReportWindow() ? 60 : 300) * 1000 - 2000) return;
  lastAuto = Date.now();
  const y = scrollY;
  route();
  for (const ms of [500, 1500, 3500]) setTimeout(() => { if (Math.abs(scrollY - y) > 4 && scrollY < 40) scrollTo(0, y); }, ms);
}, 15000);

// A tapped notification asks the open app to go to a page.
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (e.data?.type === 'open') location.hash = new URL(e.data.url, location.origin).hash || '#/';
});

// ...and picks up a target left by the service worker when the app comes back to the front.
async function takeNav() {
  try {
    const c = await caches.open('metnot-nav');
    const r = await c.match(baseUrl('__nav'));
    if (!r) return;
    await c.delete(baseUrl('__nav'));
    const { url, t } = await r.json();
    if (Date.now() - t < 120000) location.hash = new URL(url, location.origin).hash || '#/';
  } catch { /* no Cache API: the message path still works */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') takeNav(); });
addEventListener('pageshow', takeNav);
addEventListener('focus', takeNav);

function chooseLang(l) {
  setLang(l);
  translateStatic();
  route();
  startEnDom();
}

// First launch: ask for a language before showing anything.
function langGate() {
  const el = document.createElement('div');
  el.className = 'lang-gate';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Choose your language / Dil seçin');
  el.innerHTML = '<div><span class="logo"><svg class="ic" viewBox="100 130 312 250" aria-hidden="true"><path d="M136 350V160L256 290 376 160V350" style="stroke-width:46"/><circle cx="256" cy="178" r="23" style="fill:var(--vfr);stroke:none"/></svg></span><h1>Dil seçin / Choose your language</h1><button data-l="tr">Türkçe</button><button data-l="en">English</button></div>';
  el.addEventListener('click', (e) => {
    const l = e.target.closest('[data-l]')?.dataset.l;
    if (!l) return;
    setLang(l);
    el.remove();
    translateStatic();
    route();
    startEnDom();
  });
  document.body.append(el);
  el.querySelector('button').focus();
}

addEventListener('hashchange', route);
translateStatic();
startEnDom();
// Pano: hold the ≡ handle of a favourite card and drag it to reorder; a card stays inside its own group.
document.addEventListener('pointerdown', (e) => {
  const grip = e.target.closest('.fav-grip');
  if (!grip || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const card = grip.closest('.fav'), box = card.parentElement;
  e.preventDefault();
  const [x0, y0] = [e.clientX, e.clientY];
  let on = false;
  const r0 = card.getBoundingClientRect(), [gx, gy] = [x0 - r0.left, y0 - r0.top];
  // The lifted card follows the finger (the others dim); the gap it leaves is where it will land.
  const follow = (x, y) => { card.style.transform = ''; const r = card.getBoundingClientRect(); card.style.transform = `translate(${x - gx - r.left}px, ${y - gy - r.top}px) scale(1.04) rotate(-1deg)`; };
  const timer = setTimeout(() => { on = true; card.classList.add('drag'); box.classList.add('dragging'); document.body.classList.add('no-sel'); navigator.vibrate?.(12); follow(x0, y0); }, 180);
  const move = (ev) => {
    if (!on) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 10) end(); return; }
    ev.preventDefault();
    const over = [...box.querySelectorAll('.fav[data-id]')].find((c) => { const r = c.getBoundingClientRect();
      return c !== card && grpOf(c.dataset.id) === grpOf(card.dataset.id) && ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom; });
    if (over) { box.insertBefore(card, card.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING ? over.nextSibling : over); navigator.vibrate?.(6); }
    follow(ev.clientX, ev.clientY);
  };
  function end() {
    clearTimeout(timer);
    document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); document.removeEventListener('pointercancel', end);
    if (!on) return;
    card.classList.remove('drag'); card.style.transform = ''; box.classList.remove('dragging'); document.body.classList.remove('no-sel');
    const swallow = (c) => c.preventDefault(); // the release must not open the airport
    document.addEventListener('click', swallow, true);
    setTimeout(() => document.removeEventListener('click', swallow, true), 400);
    const ids = [...box.querySelectorAll('.fav[data-id]')].map((c) => c.dataset.id);
    if (ids.join() !== favs.join()) saveFavs(ids);
  }
  document.addEventListener('pointermove', move, { passive: false }); document.addEventListener('pointerup', end); document.addEventListener('pointercancel', end);
});
// Keyboard: arrows on a focused handle move the card one place within its group.
document.addEventListener('keydown', (e) => {
  const grip = e.target.closest?.('.fav-grip');
  if (!grip || !/^Arrow(Up|Down)$/.test(e.key)) return;
  e.preventDefault();
  const id = grip.closest('.fav').dataset.id, i = favs.indexOf(id), j = i + (e.key === 'ArrowUp' ? -1 : 1);
  if (j < 0 || j >= favs.length || grpOf(favs[j]) !== grpOf(id)) return;
  const next = [...favs]; [next[i], next[j]] = [next[j], next[i]];
  saveFavs(next); renderPano().then(() => document.querySelector(`.fav[data-id="${id}"] .fav-grip`)?.focus());
});

if (getLang()) route(); else langGate();
if ('serviceWorker' in navigator) navigator.serviceWorker.register(baseUrl('sw.js')).catch(() => {});
