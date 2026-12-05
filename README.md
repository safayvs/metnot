# metnot

METAR/TAF PWA, Türkiye öncelikli. Cloudflare Worker hem `web/` (PWA) hem `/api/wx` sunar.

- `LT**` meydanlar: MGM Hezarfen RASAT (askeri meydanlar dahil: LTAD, LTAB, LTAE, LTBI...)
- Diğerleri: aviationweather.gov
- Yanıtlar 5 dk edge cache'te tutulur; METAR çıkış saatlerinde (UTC :20–:34 ve :50–:04) 1 dk, cron da o aralıkta her dakika çalışır.
- SIGMET: aviationweather.gov uluslararası SIGMET (LTAA/LTBB FIR).

Özellikler: yedek meydan önerisi (IFR/LIFR’da), PWA (ikonlar `scripts/build-icons.mjs` ile üretilir), `/` ile arama, pano ve gruplanabilir favoriler, il sınırlı harita (il renkleri, rüzgâr/görüş/tavan katmanları, son saate göre değişim oku, yakınlaştırma), 24 saatlik grafikler, eski rasat uyarısı, kişisel eşik uyarıları, rota brifingi, TAF–gözlem karşılaştırması, yan rüzgâr limiti, birim ve tema ayarları, uygulama açıkken uyarılar, paylaşım. NOTAM uygulamada yok (ücretsiz resmî kaynak yok); resmî aramaya bağlantı verilir.

```
npm install
npm install-scripts approve workerd   # npm 12: wrangler'ın workerd binary'si için gerekli
npm run dev                           # http://localhost:8787
npm test
npm run deploy
```

API:
- `GET /api/wx?ids=LTAD,LTBI,EGLL&hours=12` — METAR/SPECI/TAF (en fazla 20 meydan, `hours` 0–24, 0 = son rasat)
- `GET /api/airport?ids=EGLL` — pist/frekans (Türkiye dışı; Türkiye için `web/stations.json`)
- `GET /api/sigmet` — Türkiye FIR (LTAA/LTBB) aktif SIGMET listesi (NOAA AWC, 5 dk önbellek)

Meydan kataloğu (`web/stations.json`, 81 TR meydanı, pistler, askeri işareti) yeniden üretmek için:

```
node scripts/build-stations.js
```

Operasyonel kullanım için değildir. RASAT'ın herkese açık bir API'si yoktur; yayına almadan önce MGM'den izin alınmalı.
