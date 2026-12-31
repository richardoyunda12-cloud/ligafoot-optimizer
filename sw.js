/**
 * LigaFoot Optimizer PWA — Service Worker (sw.js)
 * Cache-First + Background Refresh untuk seluruh App Shell sehingga
 * aplikasi bisa dibuka 100% offline di HP (termasuk Mode Pesawat).
 */
const CACHE_NAME = 'ligafoot-opt-pwa-v8-38-16-ota-fac5fb1f-contekan-400';

const APP_SHELL_FILES = [
  './',
  './index.html',
  './css/01_base_components.css',
  './css/02_shell_mobile.css',
  './css/03_tabs_overview.css',
  './css/04_tabs_data.css',
  './css/05_pitch_dark_v83.css',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './js/engine/config.js',
  './js/engine/utils.js',
  './js/engine/conditions.js',
  './js/engine/economy.js',
  './js/engine/tactics.js',
  './js/engine/tactics_matchup.js',
  './js/engine/tactics_training.js',
  './js/engine/roster.js',
  './js/engine/scout.js',
  './js/engine/club_audits.js',
  './js/engine/club.js',
  './js/engine/quant.js',
  './js/engine/quant_lances.js',
  './js/worker/quant_worker.js',
  './js/storage.js',
  './js/gdrive.js',
  './js/ui/core.js',
  './js/ui/tab1_command.js',
  './js/ui/tab2_warroom.js',
  './js/ui/tab3_tactics.js',
  './js/ui/tab4_squad.js',
  './js/ui/tab5_academy.js',
  './js/ui/tab6_finance.js',
  './js/ui/tab7_scout_data.js',
  './js/ui/tab7_scout_blueprint.js',
  './js/ui/tab7_scout.js',
  './js/ui/tab8_guide.js',
  './js/ui/tab8_tools.js',
  './js/app_loader.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(APP_SHELL_FILES.map((url) => cache.add(url)))
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('ligafoot-opt-pwa-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Database statis sudah di-cache di IndexedDB oleh storage.js
  if (url.pathname.includes('static_db')) {
    event.respondWith(
      fetch(req).catch(() => caches.open(CACHE_NAME).then((cache) => cache.match(req)))
    );
    return;
  }

  // App Shell: Stale-While-Revalidate (buka instan dari cache, perbarui diam-diam di background)
  event.respondWith(
    caches.open(CACHE_NAME).then((cache) => cache.match(req)).then((cached) => {
      const netPromise = fetch(req)
        .then((resp) => {
          if (resp && resp.status === 200 && resp.type === 'basic') {
            const clone = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => null);
          }
          return resp;
        })
        .catch(() => null);
      if (cached) {
        event.waitUntil(netPromise);
        return cached;
      }
      return netPromise.then((r) => r || (req.mode === 'navigate' ? caches.open(CACHE_NAME).then((cache) => cache.match('./index.html')) : null));
    })
  );
});
