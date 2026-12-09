// English layer for text the app generates in Turkish (METAR/TAF/GAMET/SIGMET explanations, route verdicts…).
// Turkish stays the source: in EN mode a MutationObserver rewrites rendered text nodes and a few attributes
// with ordered phrase rules. Exact UI strings come from EN in i18n.js; this file covers sentence templates.
// shortcut: phrase rules, not a grammar; an unseen sentence shape stays Turkish. Add a rule when one shows up.
import { EN, getLang } from './i18n.js';

const L = '\\p{L}';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const W = (tr) => new RegExp(`(?<![${L}])${esc(tr)}(?![${L}])`, 'giu');

// ---- compass words with their Turkish suffixes ----
const STEMS = { kuzeydoğu: 'northeast', kuzeybatı: 'northwest', güneydoğu: 'southeast', güneybatı: 'southwest', kuzey: 'north', güney: 'south', doğu: 'east', batı: 'west' };
const FORMS = new Map();
for (const [s, en] of Object.entries(STEMS)) {
  const front = /(ey|ü|i)$/.test(s) && !/(doğu|batı)$/.test(s);
  FORMS.set(s, [en, 'base']);
  FORMS.set(s + (/ey$/.test(s) ? 'den' : 'dan'), [en, 'from']);
  const poss = /doğu$/.test(s) ? s + 'sunda' : /batı$/.test(s) ? s + 'sında' : s + 'inde';
  FORMS.set(poss.replace(/inde$/, 'inde'), [en, 'of']);
  FORMS.set(s + (/ey$/.test(s) ? 'e' : 'ya'), [en, 'to']);
  void front;
}
const DIR_ALT = [...FORMS.keys()].sort((a, b) => b.length - a.length).map(esc).join('|');
const DIRW = `(?:(?:kuzey|güney|doğu|batı)-)?(?:${DIR_ALT})`;
const dirOf = (w) => {
  const parts = w.toLowerCase().split('-');
  const last = FORMS.get(parts[parts.length - 1]);
  if (!last) return null;
  const en = parts.map((p, i) => (i === parts.length - 1 ? last[0] : (FORMS.get(p) || [p])[0]));
  return { en: en.join('-'), kind: last[1] };
};
const dirPhrase = (w) => { const d = dirOf(w); if (!d) return w; return d.kind === 'from' ? `the ${d.en}` : d.kind === 'to' ? d.en : d.en; };

// ---- exact / word rules (longest first) ----
const WORDS = [
  // weather
  ['Gök gürültülü sağanak', 'Thunderstorm with showers'], ['gök gürültülü sağanak', 'thunderstorm with showers'],
  ['karla karışık sağanak yağmur', 'rain and snow showers'], ['karla karışık yağmur', 'rain and snow mixed'], ['karla karışık', 'sleet'],
  ['oraj (gök gürültülü fırtına)', 'thunderstorm'], ['sağanak yağmur', 'rain showers'], ['sağanak yağış', 'showers'], ['kar sağanağı', 'snow showers'],
  ['dondurucu yağmur', 'freezing rain'], ['dondurucu çise', 'freezing drizzle'], ['donan yağmur', 'freezing rain'], ['Kuvvetli gök gürültülü sağanak yağmur', 'Heavy thunderstorm with rain'], ['gök gürültülü sağanak yağmur', 'thunderstorm with rain'], ['gök gürültülü sağanak kar', 'thunderstorm with snow'], ['sağanak kar', 'snow showers'], ['sağanak', 'showers'], ['donan', 'freezing'], ['dondurucu', 'freezing'],
  ['Donan yağış veya sis', 'Freezing precipitation or fog'], ['Donan yağış', 'Freezing precip.'],
  ['parçalı sis', 'patchy fog'], ['kar grenleri', 'snow grains'], ['buz iğneleri', 'ice crystals'], ['buz taneleri', 'ice pellets'], ['küçük dolu', 'small hail'],
  ['bilinmeyen yağış', 'unknown precipitation'], ['volkanik kül', 'volcanic ash'], ['yaygın toz', 'widespread dust'], ['kuru pus', 'haze'],
  ['bora (ani ve kuvvetli rüzgâr)', 'squall'], ['bora (ani kuvvetli rüzgâr)', 'squall'], ['toz/kum girdabı', 'dust/sand whirls'], ['kum fırtınası', 'sandstorm'], ['toz fırtınası', 'duststorm'],
  ['alçakta sürüklenen', 'low drifting'], ['savrulan', 'blowing'], ['sığ', 'shallow'], ['yer yer', 'patches of'], ['Yer yer', 'Patches of'],
  ['meydanın bir kısmında', 'over part of the aerodrome:'], ['meydan civarında', 'in the vicinity:'], ['son bir saat içinde', 'in the last hour:'], ['Son bir saat içinde', 'In the last hour:'],
  ['Önemli hava olayı sona erdi', 'Significant weather has ended'], ['Önemli hava olayı yok', 'No significant weather'], ['Önemli hava olayları', 'Significant weather'],
  ['Kuvvetli yağış veya dolu', 'Heavy precipitation or hail'], ['Kuvvetli yağış', 'Heavy precip.'],
  ['Hafif', 'Light'], ['hafif', 'light'], ['Kuvvetli', 'Heavy'], ['kuvvetli', 'strong'],
  ['çisenti', 'drizzle'], ['çise', 'drizzle'], ['yağmur', 'rain'], ['Yağmur', 'Rain'], ['kar', 'snow'], ['Kar', 'Snow'], ['dolu', 'hail'], ['pus', 'mist'], ['sis', 'fog'], ['duman', 'smoke'], ['hortum', 'funnel cloud'], ['oraj', 'thunderstorm'], ['Oraj', 'Thunderstorm'],
  ['serpinti', 'spray'], ['kum', 'sand'], ['toz', 'dust'],
  // clouds
  ['Kümülonimbüs', 'Cumulonimbus'], ['kümülonimbüs', 'cumulonimbus'], ['kümülonimbus', 'cumulonimbus'], ['Kule kümülüs', 'Towering cumulus'], ['kule kümülüs', 'towering cumulus'],
  ['Stratokümülüs', 'Stratocumulus'], ['stratokümülüs', 'stratocumulus'], ['Altokümülüs', 'Altocumulus'], ['altokümülüs', 'altocumulus'], ['Altostratus', 'Altostratus'], ['altostratus', 'altostratus'],
  ['Nimbostratus', 'Nimbostratus'], ['nimbostratus', 'nimbostratus'], ['Sirrokümülüs', 'Cirrocumulus'], ['Sirrostratus', 'Cirrostratus'], ['Sirrus', 'Cirrus'], ['Kümülüs', 'Cumulus'], ['kümülüs', 'cumulus'], ['Stratus', 'Stratus'],
  ['oraj bulutu', 'thunderstorm cloud'], ['gelişmekte olan konvektif bulut', 'developing convective cloud'], ['Gelişen konvektif bulut (TCU)', 'Developing convective cloud (TCU)'], ['gelişen konvektif bulut', 'developing convective cloud'],
  ['Oraj veya CB bulutu', 'Thunderstorm or CB cloud'], ['TCU bulutu', 'TCU cloud'],
  ['Dikey görüş', 'Vertical visibility'], ['dikey görüş', 'vertical visibility'], ['Önemli bulut yok', 'No significant cloud'], ['Önemli bir bulut yok', 'No significant cloud'], ['Bulut tespit edilmedi', 'No cloud detected'],
  ['Açık', 'Clear'], ['okta', 'oktas'],
  ['Dağınık/parçalı bulut', 'Scattered/broken cloud'], ['Parçalı/kapalı bulut', 'Broken/overcast cloud'], ['Az/dağınık bulut', 'Few/scattered cloud'], ['Dağınık bulut', 'Scattered cloud'], ['Parçalı bulut', 'Broken cloud'], ['parçalı bulut', 'broken cloud'], ['az bulut', 'few cloud'], ['dağınık bulut', 'scattered cloud'], ['kapalı bulut', 'overcast cloud'],
  ['taban', 'base'], ['tepe', 'top'], ['(yerden)', '(above ground)'], ['(deniz seviyesinden)', '(above sea level)'],
  ['Bulut katmanları', 'Cloud layers'], ['Bulutlar', 'Clouds'], ['bulut tabanı', 'cloud base'], ['Bulut', 'Cloud'], ['bulut', 'cloud'],
  // wind & general metar
  ['değişken yönlerden', 'variable directions'], ['değişken yönden', 'variable direction'], ['Değişken', 'Variable'], ['değişken', 'variable'], ['Sakin', 'Calm'], ['Rüzgâr sakin', 'Wind calm'],
  ['Rüzgâr bilgisi yok', 'No wind information'], ['Rüzgâr kesmesi (windshear): ', 'Wind shear: '], ['Rüzgâr kesmesi (windshear) bildirildi', 'Wind shear reported'],
  ['Kuvvetli rüzgâr veya hamle', 'Strong wind or gusts'], ['Kuvvetli rüzgâr', 'Strong wind'], ['Yüzey rüzgârı', 'Surface wind'], ['yüzey rüzgârı', 'surface wind'],
  ['Rüzgârda kesikli çizgi hamle, sıcaklıkta çiy noktasıdır.', 'In the wind chart the dashed line is gusts; in temperature it is the dew point.'],
  ['Tavan grafiğinde 6.000 ft üstü ve tavansız durumlar üst sınıra çizilir.', 'In the ceiling chart, values above 6,000 ft and no-ceiling cases are drawn at the top.'],
  ['Rüzgâr', 'Wind'], ['rüzgâr', 'wind'], ['Rüzgâra', 'Wind'], ['hamleler', 'gusts'], ['hamle', 'gust'], ['Görüş', 'Visibility'], ['görüş', 'visibility'], ['Tavan', 'Ceiling'], ['tavan', 'ceiling'],
  ['Sıcaklık', 'Temperature'], ['sıcaklık', 'temperature'], ['çiy noktası', 'dew point'], ['Sıc./Çiy', 'Temp/Dew'], ['bağıl nem', 'relative humidity'], ['nem', 'humidity'], ['Fark', 'Spread'], ['fark', 'spread'],
  ['Basınç sistemleri', 'Pressure systems'], ['yüksek basınç merkezi', 'high-pressure centre'], ['alçak basınç merkezi', 'low-pressure centre'],
  ['En düşük QNH', 'Lowest QNH'], ['Altimetre ayarı', 'Altimeter setting'],
  ['Tahmin ve gözlem', 'Forecast vs observation'], ['Gözlem tahminle uyumlu', 'Observation matches forecast'], ['Tahmin', 'Forecast'], ['tahmin', 'forecast'], ['Gözlem', 'Observation'],
  ['Karşı / kuyruk', 'Head / tail'], ['karşı', 'head'], ['kuyruk', 'tail'], ['soldan', 'from left'], ['sağdan', 'from right'], ['uygun', 'OK'], ['yan rüzgâr limiti', 'crosswind limit'], ['Pist ve rüzgâr bileşenleri', 'Runway and wind components'],
  ['Pist', 'Runway'], ['pist', 'runway'], ['Kat.', 'Cat.'], ['Saat', 'Time'], ['Hadise', 'Weather'], ['Kategori', 'Category'],
  // meta
  ['Gündoğumuna', 'Sunrise in'], ['Günbatımına', 'Sunset in'], ['Gündoğumu – günbatımı', 'Sunrise – sunset'], ['Koordinat', 'Coordinates'], ['Rakım', 'Elevation'], ['Sert zemin', 'Hard surface'], ['Frekanslar', 'Frequencies'], ['Meydan bilgisi', 'Airport info'],
  ['Meydan', 'Airport'], ['meydan', 'airport'], ['Meydanlar', 'Airports'], ['meydanlar', 'airports'], ['Yedek meydan', 'Alternate'], ['Yedek', 'Alternate'], ['Kalkış', 'Departure'], ['Varış', 'Arrival'],
  ['Kaynak', 'Source'], ['Uçuştan önce AIP/NOTAM ile doğrulayın.', 'Verify with AIP/NOTAM before flight.'],
  ['NOTAM verisi uygulamada gösterilmiyor: ücretsiz ve anahtarsız resmî bir kaynak yok. {0} için resmî kaynaktan bakın:', 'NOTAMs are not shown in the app: there is no free, keyless official source. Check the official source for'],
  ['NOTAM verisi uygulamada gösterilmiyor: ücretsiz ve anahtarsız resmî bir kaynak yok.', 'NOTAMs are not shown in the app: there is no free, keyless official source.'],
  ['için resmî kaynaktan bakın:', 'official sources:'],
  ['Son 24 saatin grafiği', 'Last 24 hours'], ['Rasat geçmişi', 'Report history'], ['Belirgin risk işareti yok', 'No notable risk flags'], ['Neden? Dokunun', 'Why? Tap'],
  ['Bir gruba dokunun, anlamı burada görünsün.', 'Tap a group to see its meaning here.'], ['Bir meydana ya da il sınırına dokunun.', 'Tap an airport or a province border.'],
  ['En alçak bulut tabanı', 'Lowest cloud base'], ['Yükseklikler bulut', 'Heights are cloud'], ['tabanı', 'base'], [', yerden (AGL)', ', above ground (AGL)'],
  ['FEW/SCT tavan oluşturmaz; tavan, BKN/OVC/VV bildirilen en alçak katmanın tabanıdır.', 'FEW/SCT do not make a ceiling; the ceiling is the base of the lowest reported BKN/OVC/VV layer.'],
  ['TAF\'ın şu an geçerli bölümü (ana tahmin + TEMPO geçici) ile son METAR karşılaştırılıyor.', 'The currently valid part of the TAF (main forecast + TEMPO) is compared with the latest METAR.'],
  ['TAF şu an:', 'TAF now:'], ['Geçerlilik', 'Valid'], ['Pano', 'Dashboard'], ['Paylaş', 'Share'], ['Yenile', 'Refresh'], ['Kapat', 'Close'],
  // categories reasoning
  ['hiçbir sınır aşılmadı', 'no limit exceeded'], ['sınırında', 'at the limit'], ['Diğer etken', 'Other factor'], ['daha iyi', 'better'],
  ['bildirilmedi', 'not reported'], ['bulut yok', 'no cloud'], ['en alçak BKN/OVC/VV katmanı', 'lowest BKN/OVC/VV layer'],
  ['BKN/OVC/VV katmanı yok, tavan sınırlayıcı değil', 'no BKN/OVC/VV layer, ceiling not limiting'],
  ['bu sınırı karşılıyor', 'meets this limit'], ['bu sınırı karşılamıyor', 'does not meet this limit'],
  // hazards
  ['Buzlanma riski', 'Icing risk'], ['Düşük görüş', 'Low visibility'], ['Çok alçak tavan', 'Very low ceiling'], ['Sis / pus riski', 'Fog / mist risk'],
  ['Sis veya pus oluşabilir (sıcaklık ile çiy noktası çok yakın)', 'Fog or mist may form (temperature and dew point very close)'],
  ['Ana', 'Main'], ['Önemli', 'Significant'], ['hava olayları', 'weather'], ['hava olayı', 'weather'],
  ['Buzlanma', 'Icing'], ['Türbülans', 'Turbulence'], ['türbülans', 'turbulence'], ['buzlanma', 'icing'], ['Şiddetli', 'Severe'], ['şiddetli', 'severe'],
];

// ---- sentence rules (regex, replacement) applied before WORDS ----
const FL = '(FL\\d{3})';
const SENT = [
  // whole-sentence templates from summaryTR / hazards (before the word rules can split them)
  [/CAVOK: görüş 10 km ve üzerinde; 5\.000 ft altında bulut, CB\/TCU ve önemli bir hava olayı yok\./g, 'CAVOK: visibility 10 km or more; no cloud below 5.000 ft, no CB/TCU and no significant weather.'],
  [/Sis veya pus oluşabilir \(sıcaklık ile çiy noktası çok yakın\)/g, 'Fog or mist may form (temperature and dew point are very close)'],
  [/Son bir saat içinde (.+?) görüldü; şu anda devam etmiyor\./g, 'In the last hour: $1 observed; not ongoing now.'],
  [/Rüzgâr değişken yönlerden (\d+) knot \(saatte yaklaşık (\d+) km\) hızla esiyor/g, 'Wind variable at $1 knots (about $2 km/h)'],
  [/Gökyüzü görünmüyor; dikey görüş (\d+) ft\./g, 'Sky obscured; vertical visibility $1 ft.'],
  [/Bu değer tavan sayılır\./g, 'This counts as the ceiling.'],
  // numbers & dates first
  [/\b(\d{1,2}) (Oca|Şub|Mar|Nis|May|Haz|Tem|Ağu|Eyl|Eki|Kas|Ara)\b/g, (_, d, m) => `${d} ${{ Oca: 'Jan', Şub: 'Feb', Mar: 'Mar', Nis: 'Apr', May: 'May', Haz: 'Jun', Tem: 'Jul', Ağu: 'Aug', Eyl: 'Sep', Eki: 'Oct', Kas: 'Nov', Ara: 'Dec' }[m]}`],
  [/(\d+) sa (\d+) dk/g, '$1 h $2 min'], [/(\d+) dk/g, '$1 min'], [/\b(\d+) sa\b/g, '$1 h'], [/(\d+) km\/sa/g, '$1 km/h'],
  // METAR summary
  [new RegExp(`Rüzgâr (${DIRW}) \\((\\d{3})°\\) (\\d+) knot(?: \\(saatte yaklaşık (\\d+) km\\))? hızla esiyor`, 'giu'), (_, d, deg, n, k) => `Wind from the ${dirOf(d)?.en} (${deg}°) at ${n} knots${k ? ` (about ${k} km/h)` : ''}`],
  [/Rüzgâr değişken yönlerden (\d+) knot hızla esiyor/g, 'Wind variable at $1 knots'],
  [/ \(saatte yaklaşık (\d+) km\)/g, ' (about $1 km/h)'],
  [/, hamleler (\d+) knota ulaşıyor/g, ', gusting $1 knots'],
  [/; yönü (\d{3})° ile (\d{3})° arasında değişiyor/g, '; direction varying between $1° and $2°'],
  [/Rüzgâr yönü (\d{3})° ile (\d{3})° arasında değişiyor/g, 'Wind direction varies between $1° and $2°'],
  [/Rüzgârın yönü (\d{3})° ile (\d{3})° arasında değişiyor/g, 'Wind direction varies between $1° and $2°'],
  [/Pist (\w+) üzerinde rüzgâr (\d{3})° yönünden (\d+) knot/g, 'Wind on runway $1 from $2° at $3 knots'],
  [/Pist (\w+) üzerinde — /g, 'Runway $1 — '], [/Pist (\w+): bunu izleyen rüzgâr bilgisi bu pist için ölçülmüştür\./g, 'Runway $1: the wind that follows was measured for this runway.'],
  [/(\d+) knot(?![\p{L}])/gu, '$1 knots'],
  [/Görüş 10 km ve üzerinde; 5\.000 ft altında bulut ve önemli bir hava olayı yok \(CAVOK\)\./g, 'Visibility 10 km or more; no cloud below 5,000 ft and no significant weather (CAVOK).'],
  [/Görüş 10 km ve üzerinde\./g, 'Visibility 10 km or more.'], [/10 km ve üzerinde/g, '10 km or more'], [/10 km ve üzeri/g, '10 km or more'],
  [/Görüş (\d+) metre/g, 'Visibility $1 m'], [/(\d+) metre/g, '$1 m'],
  [/; (.+?) var\./g, '; $1 present.'],
  [/Bulutlar: /g, 'Clouds: '], [/([\d.]+) ft’te (\d)–(\d) okta/g, '$1 ft: $2–$3 oktas'], [/([\d.]+) ft’te (\d) okta/g, '$1 ft: $2 oktas'], [/([\d.]+) ft’te/g, '$1 ft:'],
  [/Gökyüzü görünmüyor; dikey görüş ölçülemedi/g, 'Sky obscured; vertical visibility not measured'], [/Gökyüzü görünmüyor; vertical visibility (\d)/g, 'Sky obscured; vertical visibility $1'],
  [/Tavan ([\d.,]+) ft \(en alçak parçalı veya kapalı bulutun tabanı\)/g, 'Ceiling $1 ft (base of the lowest broken or overcast layer)'],
  [/Tavan oluşturan \(BKN\/OVC\) bulut yok/g, 'No ceiling-forming (BKN/OVC) cloud'],
  [/, çiy noktası (-?\d+)°C \(bağıl nem %(\d+)\)/g, ', dew point $1°C (relative humidity $2%)'],
  [/ görüldü\./g, ' observed.'], [/ görüldü/g, ' observed'],
  [/Önümüzdeki 2 saatte önemli bir değişiklik beklenmiyor/g, 'No significant change expected in the next 2 hours'],
  [/Önümüzdeki 2 saatte kalıcı bir değişiklik bekleniyor/g, 'A lasting change is expected in the next 2 hours'],
  [/Önümüzdeki 2 saatte geçici değişiklikler bekleniyor/g, 'Temporary changes are expected in the next 2 hours'],
  [/Önemli bir değişiklik beklenmiyor/g, 'No significant change expected'], [/Kalıcı değişiklik bekleniyor/g, 'Lasting change expected'], [/Geçici değişiklik bekleniyor/g, 'Temporary change expected'],
  [/ (\d+) m\b/g, ' $1 m'],
  [/Meydan ·/g, 'Airport ·'],
  [/Gündoğumuna (\d+ h \d+ min)/g, 'Sunrise in $1'], [/Günbatımına (\d+ h \d+ min)/g, 'Sunset in $1'],
  [/(\d+) min önce/g, '$1 min ago'],
  // raw-report explainer groups
  [/Rutin meydan hava raporu \(METAR\)\. Genellikle yarım saatte ya da saatte bir yayınlanır\./g, 'Routine aerodrome weather report (METAR). Usually issued every half hour or hour.'],
  [/Özel rapor \(SPECI\): hava önemli ölçüde değiştiği için rutin saatin dışında yayınlandı\./g, 'Special report (SPECI): issued outside the routine time because the weather changed significantly.'],
  [/Daha önce yayınlanan raporun düzeltilmiş hâli\./g, 'Corrected version of a previously issued report.'],
  [/Bu rapor gözlemci olmadan, otomatik istasyon tarafından hazırlandı\./g, 'This report was produced by an automatic station without an observer.'],
  [/Meydanın ICAO kodu: (\w+)\./g, 'Airport ICAO code: $1.'],
  [/Gözlem ayın (\d+)\. günü saat (\d\d:\d\d) UTC’de yapıldı \(Türkiye saatiyle (\d\d:\d\d)\)\./g, 'Observed on day $1 of the month at $2 UTC (Turkey time $3).'],
  [/Bu noktadan sonrası ek notlardır \(RMK\)\./g, 'Everything after this point is remarks (RMK).'],
  [/CAVOK: görüş 10 km or more; 5,000 ft altında bulut, CB\/TCU ve önemli bir hava olayı yok\./g, 'CAVOK: visibility 10 km or more; no cloud below 5,000 ft, no CB/TCU and no significant weather.'],
  [/Görüş, statute mil \(SM\) cinsinden\./g, 'Visibility is in statute miles (SM).'],
  [/QNH (\d+) hPa: altimetreye girilen, deniz seviyesine indirgenmiş basınç\./g, 'QNH $1 hPa: sea-level pressure set on the altimeter.'],
  [/Altimetre ayarı ([\d.]+) inHg\./g, 'Altimeter setting $1 inHg.'],
  [/Sıcaklık (-?\d+)°C, çiy noktası (-?\d+)°C\./g, 'Temperature $1°C, dew point $2°C.'],
  [/ İkisi birbirine çok yakın: sis veya pus oluşabilir\./g, ' Very close together: fog or mist may form.'],
  [/(\w+): (\d)–(\d) okta bulut, bulut tabanı ([\d.,]+) ft \(([\d.,]+) m\)\./g, '$1: $2–$3 oktas of cloud, base $4 ft ($5 m).'],
  [/(\w+): (\d) okta bulut, bulut tabanı ([\d.,]+) ft \(([\d.,]+) m\)\./g, '$1: $2 oktas of cloud, base $3 ft ($4 m).'],
  [/(\w+): (\d) okta bulut \(gökyüzü tamamen kapalı\), bulut tabanı ([\d.,]+) ft \(([\d.,]+) m\)\./g, '$1: $2 oktas of cloud (sky fully covered), base $3 ft ($4 m).'],
  [/(\w+): (\d)–(\d) okta bulut, bulut tabanı ölçülemedi\./g, '$1: $2–$3 oktas of cloud, base not measured.'],
  [/ Bu katman tavan oluşturur\./g, ' This layer forms a ceiling.'], [/ \(gökyüzü tamamen kapalı\)/g, ' (sky fully covered)'],
  [/Bu grup tanınamadı\./g, 'Group not recognised.'], [/Önemli hava olayı sona erdi\./g, 'Significant weather has ended.'],
  [/Başlangıç: /g, 'From: '], [/Bitiş: /g, 'Until: '], [/Beklenen saat: /g, 'At: '],
  // categories
  [/VFR: tavan 3\.000 ft’in üstünde ve görüş 5 mil’den \(8 km\) fazla\./g, 'VFR: ceiling above 3,000 ft and visibility more than 5 miles (8 km).'],
  [/MVFR: tavan 1\.000–3\.000 ft veya görüş 3–5 mil \(4,8–8 km\)\./g, 'MVFR: ceiling 1,000–3,000 ft or visibility 3–5 miles (4.8–8 km).'],
  [/IFR: tavan 500–999 ft veya görüş 1–3 mil \(1,6–4,8 km\)\./g, 'IFR: ceiling 500–999 ft or visibility 1–3 miles (1.6–4.8 km).'],
  [/LIFR: tavan 500 ft’in altında veya görüş 1 mil’den \(1,6 km\) az\./g, 'LIFR: ceiling below 500 ft or visibility under 1 mile (1.6 km).'],
  [/Tavan, en alçak BKN\/OVC\/VV katmanının tabanıdır \(yerden yükseklik\); FEW\/SCT katmanlar tavan sayılmaz\./g, 'The ceiling is the base of the lowest BKN/OVC/VV layer (height above ground); FEW/SCT layers do not count.'],
  [/VFR \/ MVFR \/ IFR \/ LIFR sınıfları ICAO’nun değil FAA\/NOAA’nın ölçütüdür; ICAO yalnızca VMC ve IMC ayrımını kullanır\./g, 'VFR / MVFR / IFR / LIFR are FAA/NOAA criteria, not ICAO; ICAO only distinguishes VMC and IMC.'],
  [/ICAO \(Annex 2\) ölçüsüyle meydanda görerek uçuş için tavan en az 1\.500 ft \(450 m\) ve görüş en az 5 km olmalı: bu rapor (.+)\./g, 'By ICAO (Annex 2) a visual flight at the aerodrome needs a ceiling of at least 1,500 ft (450 m) and visibility of at least 5 km: this report $1.'],
  [/(.+) → (görüş|tavan) (\w+) sınırında\./g, (_, a, w, c) => `${a} → ${w === 'görüş' ? 'visibility' : 'ceiling'} at the ${c} limit.`],
  [/(.+) ve (.+): no limit exceeded\./g, '$1 and $2: no limit exceeded.'],
  // hazards
  [/Raporda (.+) var\. CB\/oraj içinde şiddetli türbülans, buzlanma, dolu, rüzgâr kayması ve yıldırım görülebilir; çevresinden uzak durulur\./g, 'The report contains $1. Inside CB/thunderstorms severe turbulence, icing, hail, wind shear and lightning may occur; stay well clear.'],
  [/Raporda gelişen konvektif bulut \((.+)\) var\. Kısa sürede CB'ye dönüp sağanak, türbülans ve rüzgâr kayması üretebilir\./g, 'The report contains developing convective cloud ($1). It can quickly become CB and produce showers, turbulence and wind shear.'],
  [/Raporda donan hadise \((.+)\) var: sıfırın altındaki yüzeylere değince donan aşırı soğumuş damlalar\. Uçak yüzeyinde hızlı ve ciddi buzlanma yapar\./g, 'The report contains freezing weather ($1): supercooled drops that freeze on contact with surfaces below zero. It causes rapid, serious icing on the airframe.'],
  [/Sıcaklık (-?\d+)°C \(\+3 ile −15°C arası buzlanma aralığı\) ve raporda (.+) var\. Bu sıcaklıkta bulut veya yağıştaki su damlacıkları uçak yüzeyinde buz tutabilir\. Bu yalnızca yüzey rapora dayalı kaba bir tahmindir; gerçek buzlanma için GAMET\/SIGMET \(ICE\) ve irtifadaki sıcaklığa bakın\./g, 'Temperature is $1°C (icing range is +3 to −15°C) and the report contains $2. At this temperature water droplets in cloud or precipitation can freeze on the airframe. This is only a rough estimate from the surface report; for real icing check GAMET/SIGMET (ICE) and the temperature aloft.'],
  [/yağış\/nem \((.+)\)/g, 'precipitation/moisture ($1)'], [/yoğun bulut \((.+)\)/g, 'dense cloud ($1)'],
  [/Raporda kuvvetli yağış \(\+\) veya dolu \(GR\) var: (.+)\. Görüşü hızla düşürür, dolu gövdeye ve camlara hasar verebilir\./g, 'The report contains heavy precipitation (+) or hail (GR): $1. It cuts visibility quickly and hail can damage the airframe and windscreen.'],
  [/Görüş (\d+) m; 1\.500 m'nin altı\. Yaklaşma ve kalkış için görüş asgarileri bu seviyede sınırlayıcı olur\./g, 'Visibility is $1 m; below 1,500 m. Visibility minima for approach and take-off become limiting at this level.'],
  [/Görüş (\d+) m; 1,500 m'nin altı\. Yaklaşma ve kalkış için görüş asgarileri bu seviyede sınırlayıcı olur\./g, 'Visibility is $1 m; below 1,500 m. Visibility minima for approach and take-off become limiting at this level.'],
  [/Tavan (\d+) ft; 500 ft'in altı\. Birçok yaklaşma için karar yüksekliği\/asgari bu seviyenin üstünde kalır\./g, 'Ceiling is $1 ft; below 500 ft. For many approaches the decision height/minimum stays above this level.'],
  [/Rüzgâr (\d+) kt(?:, hamle (\d+) kt)?; eşik: ortalama 20 kt veya hamle 25 kt\. Yan rüzgâr ve kayma sınırlarını kontrol edin\./g, (_, s, g) => `Wind ${s} kt${g ? `, gusting ${g} kt` : ''}; threshold: mean 20 kt or gusts 25 kt. Check crosswind and shear limits.`],
  [/Wind (\d+) kt(?:, gust (\d+) kt)?; eşik: ortalama 20 kt veya gust 25 kt\. Yan wind ve kayma sınırlarını kontrol edin\./g, (_, s, g) => `Wind ${s} kt${g ? `, gusting ${g} kt` : ''}; threshold: mean 20 kt or gusts 25 kt. Check crosswind and shear limits.`],
  [/Sis veya pus oluşabilir: sıcaklık (-?\d+)°C, çiy noktası (-?\d+)°C; fark (\d+)°C\. Fark 2°C'nin altına inince hava doyma noktasına yakındır; özellikle gece ve sakin rüzgârda sis veya pus oluşabilir\./g, 'Fog or mist may form: temperature $1°C, dew point $2°C; spread $3°C. When the spread falls below 2°C the air is near saturation; fog or mist may form, especially at night and in light wind.'],
  // SIGMET / GAMET
  [/Olay/g, 'Event'], [/\bAlan\b/g, 'Area'], [/\bYükseklik\b/g, 'Height'], [/\bHareket\b/g, 'Movement'], [/\bGelişim\b/g, 'Trend'], [/\bGeçerlilik\b/g, 'Valid'], [/\bBölge\b/g, 'Region'],
  [/Şiddetli buzlanma tahmin ediliyor/g, 'Severe icing forecast'], [/(\S+) tahmin ediliyor/g, '$1 forecast'], [/ gözlendi/g, ' observed'],
  [/Bulutların içine gömülü oraj gözlendi/g, 'Embedded thunderstorm observed'],
  [/Değişmiyor/g, 'No change'], [/Şiddetleniyor/g, 'Intensifying'], [/Zayıflıyor/g, 'Weakening'],
  [/(\d[\d.,]*) ft ile (\d[\d.,]*) ft arasında/g, 'Between $1 ft and $2 ft'],
  [new RegExp(`${FL} ile ${FL} arasında`, 'g'), 'between $1 and $2'],
  [/(\S+ \([\d.,]+ ft\)) ile (\S+ \([\d.,]+ ft\)) arasında/g, 'between $1 and $2'],
  [/yüzeyden (FL\d{3}(?: \([\d.,]+ ft\))?) seviyesine kadar/g, 'from the surface up to $1'],
  [/(FL\d{3}(?: \([\d.,]+ ft\))?) seviyesine kadar/g, 'up to $1'], [/(FL\d{3}(?: \([\d.,]+ ft\))?) ve üzerinde/g, '$1 and above'], [/(FL\d{3}(?: \([\d.,]+ ft\))?) altında/g, 'below $1'],
  [/tabanı belirtilmemiş, /g, 'base not specified, '],
  [new RegExp(`(${DIRW}) doğru ilerliyor`, 'giu'), (_, d) => `Moving ${dirOf(d)?.en}`],
  [new RegExp(`(${DIRW}) yönüne (\\d+) kt hızla ilerliyor`, 'giu'), (_, d, n) => `moving ${dirOf(d)?.en} at ${n} kt`],
  [/Rüzgârda kesikli çizgi hamle, sıcaklıkta çiy noktasıdır\. Tavan grafiğinde 6\.000 ft üstü ve tavansız durumlar üst sınıra çizilir\./g, 'In the wind chart the dashed line is gusts; in temperature it is the dew point. In the ceiling chart, values above 6,000 ft and no-ceiling cases are drawn at the top.'],
  [/(\d+) rasat/g, '$1 reports'], [/(?<![\p{L}])Rasat(?![\p{L}])/gu, 'Report'], [/(?<![\p{L}])rasat(?![\p{L}])/gu, 'report'], [/nem %(\d+)/g, 'humidity $1%'],
  [/hazırlanma/g, 'prepared'], [/\bSüre\b/g, 'Duration'], [/\bYön\b/g, 'Direction'], [/Yüzey görüşü/g, 'Surface visibility'], [/Havalimanı|Havaalanı/g, 'Airport'], [/çiy\b/g, 'dew'],
  [/metnot — bilgilendirme amaçlıdır; resmi brifing, AIP ve NOTAM’ın yerini tutmaz\. Uçuş kararı pilota aittir\./g, 'metnot — for information only; not a substitute for an official briefing, AIP or NOTAM. The flight decision rests with the pilot.'],
  [new RegExp(`(${DIRW}) (\\d+) kt hızla ilerliyor`, 'giu'), (_, d, n) => `moving ${dirOf(d)?.en} at ${n} kt`],
  [new RegExp(`(${DIRW}) ilerliyor`, 'giu'), (_, d) => `moving ${dirOf(d)?.en}`],
  [/, (\d+) (kt|km\/h) hızla/g, ', at $1 $2'], [/, (\d+) km\/sa hızla/g, ', at $1 km/h'],
  [/(\d+) km\/sa hızla/g, 'at $1 km/h'],
  [/ hızla ilerliyor/g, ' moving'], [/\bdurağan\b/g, 'stationary'], [/şiddeti değişmiyor/g, 'no change in intensity'], [/zayıflıyor/g, 'weakening'], [/şiddetleniyor/g, 'intensifying'],
  [/(\d\d:00) UTC’de/g, 'At $1 UTC:'],
  [/(\d\d:\d\d)–(\d\d:\d\d) UTC/g, '$1–$2 UTC'],
  [/Kaynak: NOAA AWC uluslararası SIGMET\. Resmi brifing yerine geçmez\./g, 'Source: NOAA AWC international SIGMET. Not a substitute for an official briefing.'],
  [/ (FIR) · (\d\d:\d\d) TR’ye kadar/g, ' $1 · until $2 TR'], [/ TR’ye kadar/g, ' TR'], [/ yönüne (\d+) kt hızla ilerliyor/g, ' moving $1 kt'],
  [/ yönünden (\d+) kt, sıcaklık/g, ' at $1 kt, temperature'], [/: wind (\d{3}|variable direction)° yönünden/g, ': wind from $1°'],
  [/(\d[\d.,]*) ft: wind (\d{3})° yönünden (\d+) kt, temperature ([+−-]?\d+) °C/g, '$1 ft: wind $2° at $3 kt, temperature $4 °C'],
  [/(\d[\d.,]*) ft: wind variable direction (\d+) kt, temperature ([+−-]?\d+) °C/g, '$1 ft: wind variable at $2 kt, temperature $3 °C'],
  [/Deniz suyu sıcaklığı (\d+) °C/g, 'Sea temperature $1 °C'], [/Dalga yüksekliği ([\d.,-]+) m/g, 'Wave height $1 m'],
  [/Donma seviyesi \(0 °C\)/g, 'Freezing level (0 °C)'],
  [/Bölüm I — Uçuşu etkileyen hava olayları/g, 'Section I — Weather affecting flight'], [/Bölüm II — Genel hava durumu/g, 'Section II — General weather'],
  [/Yüksekte wind ve temperature/g, 'Wind and temperature aloft'], [/Yüksekte rüzgâr ve sıcaklık/g, 'Wind and temperature aloft'],
  [/Yayın anında geçerli SIGMET yok/g, 'No SIGMET valid at issue time'], [/Geçerli SIGMET/g, 'Valid SIGMET'], [/Tehlikeli hava olayları/g, 'Hazardous weather'], [/Tehlikeli hava olayı yok/g, 'No hazardous weather'],
  [/Dağ örtülmesi yok/g, 'No mountain obscuration'], [/Dağ örtülmesi/g, 'Mountain obscuration'], [/Volkanik kül yok/g, 'No volcanic ash'], [/Volkanik kül/g, 'Volcanic ash'], [/Bilgi verilmemiş/g, 'Not provided'],
  [/Buzlanma beklenmiyor/g, 'No icing expected'], [/Türbülans beklenmiyor/g, 'No turbulence expected'], [/Önemli görüş kısıtı yok/g, 'No significant visibility restriction'], [/Önemli yüzey rüzgârı yok/g, 'No significant surface wind'],
  [/Deniz\b/g, 'Sea'], [/Bulutlar\b/g, 'Clouds'],
  [/Orta şiddette (buzlanma|türbülans)/g, (_, w) => `Moderate ${w === 'buzlanma' ? 'icing' : 'turbulence'}`], [/Orta–şiddetli (türbülans|buzlanma)/g, (_, w) => `Moderate–severe ${w === 'buzlanma' ? 'icing' : 'turbulence'}`], [/Hafif–orta (türbülans|buzlanma)/g, (_, w) => `Light–moderate ${w === 'buzlanma' ? 'icing' : 'turbulence'}`],
  // areas: "N41° enleminin kuzeyinde:" / "N40° hattının kuzeyinde" / "N39° E037° noktasında" / "LTAR hattının kuzeyinde" / "LINE çevresinin batısında"
  [new RegExp(`(\\S+?) (enleminin|boylamının|hattının|çevresinin) (${DIRW})`, 'giu'), (_, ref, k, d) => `${dirOf(d)?.en?.replace(/^./, (c) => c.toUpperCase())} of ${k === 'enleminin' ? 'latitude ' : k === 'boylamının' ? 'longitude ' : k === 'hattının' ? 'the line ' : ''}${ref}`],
  [new RegExp(`(\\S+) (enleminin|boylamının) (${DIRW})`, 'giu'), (_, ref, k, d) => `${dirOf(d)?.en} of ${ref}`],
  [/(\S+ \S+) noktasında/g, 'at $1'], [/ noktalarıyla çevrili alanın içinde/g, ' (area enclosed by these points)'],
  [/ hattının (kuzeyinde|güneyinde|doğusunda|batısında|kuzeydoğusunda|kuzeybatısında|güneydoğusunda|güneybatısında)/g, (_, d) => ` — ${dirOf(d)?.en} of the line`],
  [/FIR’in tamamı/g, 'Entire FIR'], [/(\d+) köşeli bir alanın içinde \(haritada çizili\); yaklaşık (.+) enlemleri, (.+) boylamları/g, 'Inside a $1-sided area (drawn on the map); approx. latitudes $2, longitudes $3'],
  [/Yer yer/g, 'Patches of'], [/(\d\d)–(\d\d) UTC arası,/g, '$1–$2 UTC,'],
  // route
  [/Rota brifingi/g, 'Route briefing'], [/Rota haritası/g, 'Route map'], [/kırmızı alan: SIGMET/g, 'red area: SIGMET'], [/Rota üzerinde/g, 'Along the route'],
  [/hattın (\d+) NM yakınındaki meydanlar/g, 'airports within $1 NM of the track'],
  [/(\d+) NM sonra, hattın (\d+) NM yanında/g, '$1 NM along, $2 NM off track'], [/hat üzerinde (\d+) NM, (\d+) NM yanda/g, '$1 NM along, $2 NM off track'],
  [/Dikkat gerektiriyor/g, 'Needs attention'], [/Dikkat gerektirir/g, 'Needs attention'],
  [/Genel bir değerlendirmedir; yedek ve minimumlar için AIP’ye bakın\. Uçuş kararı pilota aittir\./g, 'This is a general assessment; see the AIP for alternates and minima. The flight decision rests with the pilot.'],
  [/Uçuş planı/g, 'Flight plan'], [/Kalkış saati girince ara nokta ve varış saatleri hesaplanır\./g, 'Enter a departure time to compute waypoint and arrival times.'],
  [/Ara noktalar \(isteğe bağlı, en çok 4\)/g, 'Waypoints (optional, up to 4)'], [/Yedek \(isteğe bağlı\)/g, 'Alternate (optional)'], [/Yer hızı \(kt\)/g, 'Ground speed (kt)'],
  [/Kalkış saati \(UTC\)/g, 'Departure time (UTC)'], [/Varış saati \(UTC\)/g, 'Arrival time (UTC)'], [/Brifing al/g, 'Get briefing'],
  [/☆ Kaydet/g, '☆ Save'], [/🔕 Bildirim al/g, '🔕 Notify me'], [/Yazdır \/ PDF/g, 'Print / PDF'], [/Temizle/g, 'Clear'],
  [/Varışta uçuş saati civarında (\w+) bekleniyor: yedek meydan gerekir\./g, '$1 expected at the destination around flight time: an alternate is required.'],
  [/Yedek meydan için TAF yok; uygunluk kontrol edilemedi\./g, 'No TAF for the alternate; suitability could not be checked.'],
  [/Yedek meydanda (\w+) bekleniyor: yedek olarak uygun görünmüyor\./g, '$1 expected at the alternate: it does not look suitable.'],
  [/Yedek meydan uygun görünüyor \(en kötü (\w+)\)( — varışta (\w+) bekleniyor, yedek bu yüzden gerekli)?\./g, (_, w, x, c) => `Alternate looks suitable (worst ${w})${x ? ` — ${c} expected at the destination, so an alternate is required` : ''}.`],
  [/\(uçuş saatinde\)/g, '(at flight time)'], [/: güncel veri yok/g, ': no current data'], [/(\w+): (\w+) bekleniyor/g, '$1: $2 expected'], [/Rotada (\d+) SIGMET/g, '$1 SIGMET on the route'],
  [/Rotadaki meydanlarda belirgin bir kısıt görünmüyor/g, 'No obvious restriction at the airports on the route'],
  [/Rotadaki meydanlar/g, 'Airports on the route'], [/Rota üzerindeki meydanlar:/g, 'Airports along the route:'],
  [/ — bilgilendirme amaçlıdır, resmi brifing değildir\./g, ' — for information only, not an official briefing.'], [/metnot — bilgilendirme amaçlıdır, resmi brifing değildir\./g, 'metnot — for information only, not an official briefing.'],
  [/ (\d+) NM · /g, ' $1 NM · '], [/(\d+) kt Durum:/g, '$1 kt Status:'], [/Durum:/g, 'Status:'], [/\(yedek (\w+)\)/g, '(alternate $1)'],
  [/Haritada/g, 'On the map'], [/Yakınım/g, 'Nearby'], [/İl renkleri/g, 'Province colours'], [/Harf işareti/g, 'Letter marker'], [/\(renk körlüğü\)/g, '(colour blindness)'], [/Veri yok/g, 'No data'],
  [/◆ askeri · ● sivil ·/g, '◆ military · ● civil ·'], [/favori · ▲▼ son saate göre/g, 'favorite · ▲▼ vs last hour'],
  [/Kötüleşenler ve düşük kategori/g, 'Worsening and low category'], [/Türkiye SIGMET/g, 'Turkey SIGMET'],
  // numbers last: decimal comma, then thousands dot (the rules above are written with the Turkish "1.500" form)
  [/(\d),(\d)(?=\s?(?:m\b|°|kt|hPa|metre))/g, '$1.$2'],
  [/(?<![\d.])(\d{1,3})\.(\d{3})(?!\d)/g, '$1,$2'],
];

const SENT_RE = SENT;
const WORD_RE = WORDS.sort((a, b) => b[0].length - a[0].length).map(([a, b]) => [W(a), b]);

// Existing hand-written pairs from i18n.js are exact-match; loop them for whole-node hits.
export function trEn(s) {
  if (!s || !/[\p{L}]/u.test(s)) return s;
  const hit = EN[s.trim()];
  if (hit !== undefined) return s.replace(s.trim(), hit);
  let out = s;
  for (const [re, rep] of SENT_RE) out = out.replace(re, rep);
  for (const [re, rep] of WORD_RE) out = out.replace(re, rep);
  // Turkish connectors left between translated parts
  out = out.replace(/ ve /g, ' and ').replace(/ ile /g, ' with ').replace(/ veya /g, ' or ');
  return out;
}

const ATTRS = ['title', 'aria-label', 'placeholder', 'alt'];
const SKIP = 'SCRIPT,STYLE,TEXTAREA,INPUT,.raw';
let obs = null;
const done = new WeakMap();

function tx(node) {
  const p = node.parentElement;
  if (!p || p.closest(SKIP)) return;
  const v = node.nodeValue;
  if (done.get(node) === v) return;
  const o = trEn(v);
  if (o !== v) node.nodeValue = o;
  done.set(node, o);
}
function walk(root) {
  if (root.nodeType === 3) return tx(root);
  if (root.nodeType !== 1) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) tx(n);
  for (const el of [root, ...root.querySelectorAll('[title],[aria-label],[placeholder]')]) {
    for (const a of ATTRS) { const v = el.getAttribute?.(a); if (v) { const o = trEn(v); if (o !== v) el.setAttribute(a, o); } }
  }
}

export function startEnDom() {
  if (obs) { obs.disconnect(); obs = null; }
  if (getLang() !== 'en') return;
  walk(document.body);
  obs = new MutationObserver((ms) => {
    obs.disconnect();
    for (const m of ms) {
      if (m.type === 'characterData') tx(m.target);
      else for (const n of m.addedNodes) walk(n);
    }
    obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  obs.observe(document.body, { childList: true, subtree: true, characterData: true });
}
