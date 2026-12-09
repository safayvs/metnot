// Turkish is the source language: t('Türkçe metin') returns it unchanged in TR and looks it up in EN.
// {name} placeholders are filled from the second argument. A string with no English entry falls back to Turkish.
const KEY = 'metnot.lang';
let lang = null;
try { lang = localStorage.getItem(KEY); } catch { /* private mode: ask every time */ }
if (lang !== 'tr' && lang !== 'en') lang = null;

export const getLang = () => lang;
export function setLang(l) {
  lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
  document.documentElement.lang = l;
}
if (lang) document.documentElement.lang = lang;

export const EN = {
  // menu and chrome
  'Pano': 'Dashboard', 'Favoriler': 'Favorites', 'Harita': 'Map', 'Rota': 'Route', 'Meydanlar': 'Airports', 'Ayarlar': 'Settings',
  'ÇEVRİMDIŞI': 'OFFLINE',
  'Operasyonel kullanım için değildir. Veri: MGM RASAT, NOAA AWC.': 'Not for operational use. Data: MGM RASAT, NOAA AWC.',
  "Bilgilendirme amaçlıdır — resmi brifing, AIP ve NOTAM'ın yerini tutmaz.": 'For information only — not a substitute for an official briefing, AIP or NOTAM.',
  // common
  'Yenile': 'Refresh', 'Geri al': 'Undo', 'Kapat': 'Close', 'Tümünü kaldır': 'Remove all', 'Paylaş': 'Share',
  'Meydan ara': 'Search airport', 'Meydan ara: LTAD, ESB, Eskişehir': 'Search airport: LTAD, ESB, Eskişehir',
  "Pano'daki kartlar bu sırayla gösterilir; oklarla düzenleyebilirsiniz.": 'Dashboard cards follow this order; use the arrows to reorder.',
  'Çevrimdışı — son veri': 'Offline — last data', 'Güncellendi': 'Updated', 'Güncelleniyor…': 'Updating…',
  'Veri alınamadı. Bağlantınızı kontrol edin.': 'Could not load data. Check your connection.', 'Bağlantı hatası': 'Connection error',
  'Kategori bilgisi alınamadı': 'Could not load categories',
  '{n} dk önce': '{n} min ago', '{h} sa {m} dk önce': '{h} h {m} min ago', '{n} gün önce': '{n} days ago',
  'Türkiye meydanları': 'Turkish airports',
  // settings
  'Dil': 'Language', 'Bildirimler': 'Notifications', 'Görünüm': 'Appearance', 'Birimler': 'Units', 'Eşiklerim': 'My thresholds', 'Veri': 'Data', 'Hakkında': 'About',
  'Ana ekrana ekle': 'Add to Home Screen', 'Uygulamayı yükle': 'Install app',
  'iPhone/iPad: Safari’de Paylaş → Ana Ekrana Ekle. Android/Chrome: menü → Uygulamayı yükle. Yüklenince tam ekran açılır, çevrimdışı da çalışır ve bildirim alabilirsin.':
    'iPhone/iPad: in Safari tap Share → Add to Home Screen. Android/Chrome: menu → Install app. Once installed it opens full screen, works offline and can send notifications.',
  'Favori meydanlar için bildirim': 'Notifications for favorite airports', 'Açınca bildirim izni istenir.': 'You will be asked for notification permission.',
  'Uygulama kapalıyken de gelir.': 'Delivered even when the app is closed.', 'Bu cihazda yalnızca uygulama açıkken uyarı gelir.': 'On this device alerts appear only while the app is open.',
  'Bildirim türleri': 'Notification types',
  'Her yeni METAR / SPECI': 'Every new METAR / SPECI', 'Favori meydanlarında yeni rapor yayınlanınca': 'When a new report is issued for a favorite',
  'Uçuş kategorisi kötüleşirse': 'Flight category gets worse', 'IFR veya LIFR’a düşünce': 'When it drops to IFR or LIFR',
  'Oraj / CB': 'Thunderstorm / CB', 'Rapor oraj ya da kümülonimbus içerince': 'When a report mentions thunderstorm or cumulonimbus',
  'Kuvvetli rüzgâr': 'Strong wind', 'Hamle veya rüzgâr 30 kt ve üstüne çıkınca': 'When wind or gusts reach 30 kt or more',
  'Kendi eşiklerim': 'My own thresholds', 'Aşağıda belirlediğin eşikler aşılınca': 'When the thresholds set below are exceeded',
  'Tema': 'Theme', 'Sistem': 'System', 'Koyu': 'Dark', 'Açık': 'Light',
  'Rüzgâr hızı': 'Wind speed', 'Yükseklik': 'Altitude', 'Basınç': 'Pressure', 'knot': 'knots', 'feet': 'feet', 'metre': 'meters',
  'Otomatik yenile (rapor saatlerinde dakikada bir)': 'Auto refresh (every minute around report times)',
  'Boş bırakılan eşik kapalıdır. Eşik aşılınca kartta işaret çıkar; bildirim açıksa haber verilir.': 'An empty threshold is off. A mark appears on the card when it is exceeded; you are notified if notifications are on.',
  'Rüzgâr/hamle (kt)': 'Wind/gust (kt)', 'Görüş (m)': 'Visibility (m)', 'Tavan (ft)': 'Ceiling (ft)', 'Yan rüzgâr limiti (kt)': 'Crosswind limit (kt)', 'kapalı': 'off',
  'Favorileri temizle': 'Clear favorites',
  'Veriler 5 dakika (rapor saatlerinde 1 dakika) önbellekte tutulur. Çevrimdışıyken son alınan veri gösterilir ve bu açıkça belirtilir.': 'Data is cached for 5 minutes (1 minute around report times). When offline the last received data is shown and clearly marked.',
  'Bilgilendirme amaçlıdır; operasyonel kullanım için değildir. Resmi meteoroloji brifingi, AIP veya NOTAM\'ın yerini tutmaz.': 'For information only; not for operational use. Not a substitute for an official weather briefing, AIP or NOTAM.',
  'km/sa': 'km/h', 'Güneş': 'Sun', 'Diğer': 'Other',
  'Saatlik tahmin kategorisi': 'Hourly forecast category', 'geçici': 'temporary', 'En kötü': 'Worst',
  'Saatlik tahmin (UTC). Alttaki çizgi: o saatte geçici (TEMPO/PROB) daha kötü kategori.': 'Hourly forecast (UTC). Bottom bar: a worse temporary (TEMPO/PROB) category in that hour.',
  'Son baktığınız': 'Last viewed',
  'Komşu ülke': 'Neighbouring country', 'KKTC': 'TRNC', 'Yunanistan': 'Greece', 'Bulgaristan': 'Bulgaria', 'Gürcistan': 'Georgia', 'Ermenistan': 'Armenia', 'Azerbaycan': 'Azerbaijan', 'İran': 'Iran', 'Irak': 'Iraq', 'Suriye': 'Syria', 'Lübnan': 'Lebanon', 'İsrail': 'Israel', 'Ürdün': 'Jordan', 'Kıbrıs': 'Cyprus', 'Rusya': 'Russia', 'Ukrayna': 'Ukraine', 'Romanya': 'Romania',
  'Haritada göster': 'Show on map', 'Rahatsız etmeyin': 'Do not disturb', 'Sessiz saatler': 'Quiet hours', 'Başlangıç': 'From', 'Bitiş': 'Until',
  'Bu saatler arasında bildirim gönderilmez.': 'No notifications are sent between these times.',
  'Test bildirimi gönder': 'Send test notification', 'Test bildirimi gönderildi': 'Test notification sent',
  'Test bildirimi gönderilemedi': 'Could not send test notification', 'Bildirim servisi hata döndürdü: {s} {r}': 'Push service returned an error: {s} {r}',
  'Tümü': 'All', 'Sivil': 'Civil', 'Askeri': 'Military', 'Ortak': 'Joint', 'Kapalı': 'Closed',
  'Yabancı': 'Foreign', 'Düzenle': 'Edit', 'Pistler': 'Runways', 'Ham metin': 'Raw text', 'Açıklama': 'Explained', 'Birleşik rapor': 'Combined report', 'Raporu kopyala': 'Copy report', 'Rotada SIGMET': 'SIGMET on route', 'Yükleniyor…': 'Loading…', 'Şu an yayında GAMET yok.': 'No GAMET is currently published.', 'Alçak seviye bölge tahminleri (FL150 altı), FIR alt bölgesine göre sıralı. Her tahmin, yayınlayan meydanın bölgesi içindir.': 'Low-level area forecasts (below FL150), ordered by FIR sub-area. Each applies to the area of the aerodrome that issues it.', 'Alçak seviye bölge tahmini (FL150 altı)': 'Low-level area forecast (below FL150)', 'Sıralamak için basılı tutup sürükle': 'Hold and drag to reorder', 'basılı tutup sürükleyerek sırayı değiştir': 'hold and drag to reorder', 'Yabancı meydan — rapor NOAA AWC’den gelir; saatler UTC (Z).': 'Foreign airport — report from NOAA AWC; times are UTC (Z).',
  'Haritadaki SIGMET': 'SIGMETs on the map',
  'Veri kaynakları': 'Data sources',
  'MGM Hezarfen RASAT — METAR, SPECI, TAF (askeri meydanlar dahil)': 'MGM Hezarfen RASAT — METAR, SPECI, TAF (including military airfields)',
  'NOAA aviationweather.gov — METAR, TAF, meydan/pist bilgisi': 'NOAA aviationweather.gov — METAR, TAF, airport/runway data',
  'NOAA AWC uluslararası SIGMET (LTAA / LTBB FIR)': 'NOAA AWC international SIGMET (LTAA / LTBB FIR)',
  'Cihazda hesaplanır (NOAA güneş denklemi)': 'Computed on the device (NOAA solar equations)',
  'Bildirimler açık': 'Notifications on', 'Bu cihazda yalnızca uygulama açıkken uyarı gelir': 'On this device alerts appear only while the app is open',
  'Bildirim izni yok: yalnızca uygulama içi uyarı': 'No notification permission: in-app alerts only',
  'Ayar kaydedildi': 'Setting saved', 'Eşik kaydedildi': 'Threshold saved', 'Eşik kapatıldı': 'Threshold turned off',
  'Uygulama yüklendi': 'App installed', 'ICAO kodu 4 harf/rakam olmalı': 'ICAO code must be 4 letters/digits', 'En çok 4 ara nokta eklenebilir': 'At most 4 waypoints can be added',
  'Yer hızı 40–700 kt arasında olmalı': 'Ground speed must be between 40 and 700 kt', 'Konum desteklenmiyor': 'Location is not supported', 'Yakında meydan bulunamadı': 'No airport found nearby',
  'Konum alınamadı; izin verilmemiş olabilir': 'Could not get location; permission may be denied', 'Brifing panoya kopyalandı': 'Briefing copied to clipboard', 'Paylaşılamadı': 'Could not share',
  'Rota silindi': 'Route deleted', 'Önce brifing alın': 'Get a briefing first', 'Panoya kopyalandı': 'Copied to clipboard', 'Kopyalanamadı': 'Could not copy', 'Tüm favoriler kaldırıldı': 'All favorites removed',
  // first run
  'Dil seçin': 'Choose your language', 'Daha sonra Ayarlar’dan değiştirebilirsiniz.': 'You can change this later in Settings.',
};

export function t(s, p) {
  let out = lang === 'en' && EN[s] !== undefined ? EN[s] : s;
  if (p) out = out.replace(/\{(\w+)\}/g, (_, k) => p[k] ?? '');
  return out;
}

// Static markup (menu, footer…) carries data-t="Turkish text"; re-run after a language change.
export function translateStatic(root = document) {
  for (const el of root.querySelectorAll('[data-t]')) {
    if (!el.dataset.tr) el.dataset.tr = el.textContent;
    el.textContent = t(el.dataset.tr);
  }
  for (const el of root.querySelectorAll('[data-t-title]')) {
    if (!el.dataset.trTitle) el.dataset.trTitle = el.getAttribute('title');
    el.setAttribute('title', t(el.dataset.trTitle));
  }
}
