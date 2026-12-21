#!/usr/bin/env node
/**
 * Macht aus dem Web-Export (`expo export -p web`) eine installierbare PWA:
 *  - manifest.webmanifest (Name, Icons, Standalone-Modus)
 *  - sw.js: Service Worker, der alle Dateien des Builds vorab cacht → offline nutzbar
 *  - Meta-Tags für „Zum Home-Bildschirm“ (iOS/Android) + Service-Worker-Registrierung in index.html
 *  - 404.html (Kopie von index.html), damit Direktaufrufe von Unterseiten auf GitHub Pages funktionieren
 *
 * Aufruf: EXPO_BASE_URL=/nutri-tracker node scripts/pwa.mjs dist
 */
import { createHash } from 'node:crypto';
import { copyFileSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const dist = process.argv[2] ?? 'dist';
const base = (process.env.EXPO_BASE_URL ?? '').replace(/\/+$/, '');
const scope = `${base}/`;
const app = JSON.parse(readFileSync('app.json', 'utf8')).expo;
const name = app.web?.name ?? app.name;
const themeColor = app.web?.themeColor ?? '#0D9488';
const backgroundColor = app.web?.backgroundColor ?? '#ffffff';

const GENERATED = new Set(['sw.js', '404.html', 'metadata.json', '.nojekyll']);

function listFiles(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    return statSync(full).isDirectory() ? listFiles(full) : [relative(dist, full).split(sep).join('/')];
  });
}

// 1. Manifest
const manifest = {
  name,
  short_name: app.web?.shortName ?? name,
  description: app.web?.description,
  lang: app.web?.lang ?? 'de',
  start_url: scope,
  scope,
  display: 'standalone',
  orientation: 'portrait',
  theme_color: themeColor,
  background_color: backgroundColor,
  icons: [
    { src: `${base}/icons/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: `${base}/icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: `${base}/icons/maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};
writeFileSync(join(dist, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2));

// 2. index.html ergänzen
const head = [
  `<link rel="manifest" href="${base}/manifest.webmanifest">`,
  `<link rel="apple-touch-icon" href="${base}/icons/apple-touch-icon.png">`,
  `<meta name="mobile-web-app-capable" content="yes">`,
  `<meta name="apple-mobile-web-app-capable" content="yes">`,
  `<meta name="apple-mobile-web-app-title" content="${name}">`,
  // „default“ zeichnet auf dem iPhone einen weißen Balken über der App. Mit „black-translucent“ liegt die
  // App unter der Statusleiste und polstert sich per Safe-Area selbst (Hintergrund geht bis ganz oben).
  `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`,
  // Browser-Leisten (Safari, Chrome) in der Hintergrundfarbe der App statt im Akzent-Türkis
  `<meta name="theme-color" media="(prefers-color-scheme: light)" content="#EFF2F7">`,
  `<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#28334A">`,
  // Gewähltes Design vor dem ersten Bild setzen (sonst blitzt kurz das falsche auf); siehe src/hooks/use-design.ts
  `<script>(function(){var d;try{d=localStorage.getItem('nt-design')}catch(e){}` +
    `if(['light','dark','night'].indexOf(d)<0)d=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';` +
    `document.documentElement.dataset.theme=d;var c={light:'#EFF2F7',dark:'#28334A',night:'#12151C'}[d];` +
    `document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute('content',c)})})()</script>`,
  // Updates: beim Zurückkehren in die App nach einer neuen Version fragen; übernimmt ein neuer
  // Service Worker, einmal neu laden (nicht beim allerersten Installieren).
  `<script>if('serviceWorker' in navigator){var sw=navigator.serviceWorker,had=!!sw.controller,re=false;` +
    `sw.addEventListener('controllerchange',function(){if(had&&!re){re=true;location.reload()}});` +
    `addEventListener('load',function(){sw.register('${base}/sw.js',{scope:'${scope}'}).then(function(r){` +
    `document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')r.update().catch(function(){})})` +
    `}).catch(function(e){console.warn('Service Worker nicht registriert',e)})})}</script>`,
].join('\n');
const indexPath = join(dist, 'index.html');
let html = readFileSync(indexPath, 'utf8');
if (!html.includes('rel="manifest"')) {
  html = html
    .replace(/<meta name="theme-color"[^>]*>\n?/, '')
    .replace('</head>', `${head}\n</head>`)
    // Hinterlegung für die (dann weiße) Statusleistenschrift im hellen Modus, siehe global.css
    .replace('<body>', '<body><div id="nt-statusbar" aria-hidden="true"></div>')
    // Inhalte unter die iPhone-Statusleiste/Notch ziehen; die App polstert per Safe-Area selbst
    .replace('shrink-to-fit=no"', 'shrink-to-fit=no, viewport-fit=cover"');
  writeFileSync(indexPath, html);
}

// 3. Service Worker mit Precache-Liste aller Build-Dateien
// Die Lebensmittel-Datenbank (fooddb/) liegt in einem eigenen Cache: Sie ändert sich selten und muss
// nicht bei jedem App-Update neu geladen werden. Die App lädt sie kurz nach dem Start, Barcode-Teilstücke (fooddb/b/) erst bei Bedarf.
const all = listFiles(dist).filter((f) => !GENERATED.has(f)).sort();
const files = all.filter((f) => !f.startsWith('fooddb/'));
const dbHash = createHash('sha256');
for (const f of all.filter((f) => f.startsWith('fooddb/'))) dbHash.update(f).update(readFileSync(join(dist, f)));
const dbVersion = dbHash.digest('hex').slice(0, 12);
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(dist, f)));
const version = hash.digest('hex').slice(0, 12);
const precache = ['', ...files.filter((f) => f !== 'index.html')];

const sw = `// Automatisch erzeugt von scripts/pwa.mjs – nicht von Hand bearbeiten.
const CACHE = 'nutritrack-${version}';
const DB_CACHE = 'nutritrack-db-${dbVersion}';
const SCOPE = self.registration.scope;
const DB_PATH = SCOPE + 'fooddb/';
const PRECACHE = ${JSON.stringify(precache)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((p) => new URL(p, SCOPE).href)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('nutritrack-') && k !== CACHE && k !== DB_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(SCOPE)) return; // z. B. Produkt-APIs: immer Netzwerk

  if (req.mode === 'navigate') {
    // Seitenaufrufe: online die aktuelle Version, offline die gecachte App
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(SCOPE, copy));
          }
          return res.ok ? res : caches.match(SCOPE).then((cached) => cached ?? res);
        })
        .catch(() => caches.match(SCOPE)),
    );
    return;
  }

  // Dateien des Builds haben Hash-Namen → Cache zuerst
  event.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ??
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(req.url.startsWith(DB_PATH) ? DB_CACHE : CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
`;
writeFileSync(join(dist, 'sw.js'), sw);

// 4. GitHub Pages: Unterseiten-Direktaufrufe + kein Jekyll (sonst fehlen Ordner mit „_“)
copyFileSync(indexPath, join(dist, '404.html'));
writeFileSync(join(dist, '.nojekyll'), '');

console.log(`PWA erstellt: ${files.length} Dateien im Cache, Version ${version}, Basis „${scope}“`);
