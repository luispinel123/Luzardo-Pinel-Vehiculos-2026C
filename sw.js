const CACHE_VERSION = 'vm-cache-v1.0.2';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/tokens.css',
  './css/layout.css',
  './css/components.css',
  './css/images/bg-dashboard.jpeg',
  './css/images/bg-vehicles.jpeg',
  './css/images/bg-services.jpeg',
  './css/images/bg-parts.jpeg',
  './css/images/bg-fuel.jpeg',
  './css/images/bg-history.jpeg',
  './css/images/bg-settings.jpeg',
  './vendor/chart.umd.min.js',
  './assets/vehicles/sedan.svg',
  './assets/vehicles/hatchback.svg',
  './assets/vehicles/suv.svg',
  './assets/vehicles/pickup.svg',
  './assets/vehicles/van.svg',
  './assets/vehicles/motorcycle.svg',
  './assets/vehicles/sport.svg',
  './js/main.js',
  './js/router.js',
  './js/data/catalog.js',
  './js/data/storage.js',
  './js/data/db.js',
  './js/domain/formatters.js',
  './js/domain/validators.js',
  './js/domain/calculations.js',
  './js/domain/backup.js',
  './js/domain/repository.js',
  './js/components/common/dom.js',
  './js/components/common/Toast.js',
  './js/components/common/Modal.js',
  './js/components/common/ConfirmDialog.js',
  './js/components/common/LoadingState.js',
  './js/components/common/EmptyState.js',
  './js/components/common/ErrorState.js',
  './js/components/common/VehicleCard.js',
  './js/components/common/FilterBar.js',
  './js/components/common/ChartCard.js',
  './js/components/common/InstallPrompt.js',
  './js/components/common/OfflineBanner.js',
  './js/components/common/UpdateToast.js',
  './js/components/views/DashboardView.js',
  './js/components/views/VehiclesView.js',
  './js/components/views/VehicleDetailView.js',
  './js/components/views/ServicesView.js',
  './js/components/views/ServiceDetailView.js',
  './js/components/views/PartsView.js',
  './js/components/views/PartDetailView.js',
  './js/components/views/FuelView.js',
  './js/components/views/HistoryView.js',
  './js/components/views/SettingsView.js'
];

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) =>
      Promise.allSettled(
        APP_SHELL.map((url) =>
          fetch(new Request(url, { cache: 'no-store' })).then((res) => {
            if (res.ok) return cache.put(url, res);
          })
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_VERSION)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

function isCodeOrDocumentRequest(request, url) {
  if (request.mode === 'navigate') return true;
  return /\.(html|js|css|webmanifest)$/i.test(url.pathname);
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  if (isCodeOrDocumentRequest(event.request, url)) {
    event.respondWith(
      fetch(new Request(event.request, { cache: 'no-store' }))
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;

      return fetch(event.request).then((networkResponse) => {
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === 'basic'
        ) {
          const clone = networkResponse.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(event.request, clone));
        }
        return networkResponse;
      });
    })
  );
});