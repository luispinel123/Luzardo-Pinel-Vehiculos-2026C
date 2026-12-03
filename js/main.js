import { Router } from './router.js';
import { configureDbEvents, openDatabase } from './data/db.js';
import { Repository } from './domain/repository.js';
import { Toast } from './components/common/Toast.js';
import { ErrorState } from './components/common/ErrorState.js';
import { InstallPrompt } from './components/common/InstallPrompt.js';
import { OfflineBanner } from './components/common/OfflineBanner.js';
import { UpdateToast } from './components/common/UpdateToast.js';

import { DashboardView } from './components/views/DashboardView.js';
import { VehiclesView } from './components/views/VehiclesView.js';
import { VehicleDetailView } from './components/views/VehicleDetailView.js';
import { ServicesView } from './components/views/ServicesView.js';
import { ServiceDetailView } from './components/views/ServiceDetailView.js';
import { PartsView } from './components/views/PartsView.js';
import { PartDetailView } from './components/views/PartDetailView.js';
import { FuelView } from './components/views/FuelView.js';
import { HistoryView } from './components/views/HistoryView.js';
import { SettingsView } from './components/views/SettingsView.js';

const ROUTES = [
  { path: 'dashboard', name: 'dashboard', title: 'Resumen', View: DashboardView },
  { path: 'vehicles', name: 'vehicles', title: 'Vehículos', View: VehiclesView },
  { path: 'vehicle/:id', name: 'vehicle-detail', title: 'Ficha de Vehículo', View: VehicleDetailView },
  { path: 'services', name: 'services', title: 'Servicios', View: ServicesView },
  { path: 'service/new', name: 'service-new', title: 'Nuevo Servicio', View: ServiceDetailView },
  { path: 'service/:id', name: 'service-detail', title: 'Detalle de Servicio', View: ServiceDetailView },
  { path: 'parts', name: 'parts', title: 'Repuestos', View: PartsView },
  { path: 'part/new', name: 'part-new', title: 'Nuevo Repuesto', View: PartDetailView },
  { path: 'part/:id', name: 'part-detail', title: 'Detalle de Repuesto', View: PartDetailView },
  { path: 'fuel', name: 'fuel', title: 'Combustible', View: FuelView },
  { path: 'history', name: 'history', title: 'Historial', View: HistoryView },
  { path: 'settings', name: 'settings', title: 'Ajustes', View: SettingsView }
];

const viewContainer = document.getElementById('view-container');
const toast = new Toast(document.getElementById('toast-root'));
const pwaBanners = document.getElementById('pwa-banners');
const installPrompt = new InstallPrompt(pwaBanners);
const offlineBanner = new OfflineBanner(pwaBanners);
const updateToast = new UpdateToast(pwaBanners);

let activeView = null;
let swRegistration = null;

function applyThemeFromPreferences() {
  const prefs = Repository.getPreferences();
  document.documentElement.setAttribute('data-theme', prefs.theme === 'dark' ? 'dark' : 'light');
}

function updateActiveNav(routeName) {
  const navGroupMap = {
    'vehicle-detail': 'vehicles',
    'service-new': 'services',
    'service-detail': 'services',
    'part-new': 'parts',
    'part-detail': 'parts'
  };
  const target = navGroupMap[routeName] || routeName;
  document.body.setAttribute('data-route', target || 'dashboard');
  document.querySelectorAll('.nav-link').forEach((link) => {
    link.classList.toggle('is-active', link.dataset.route === target);
  });
}

function setupMobileNav() {
  const toggle = document.getElementById('nav-toggle');
  const nav = document.getElementById('main-nav');
  toggle?.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  nav?.querySelectorAll('a').forEach((a) => {
    a.addEventListener('click', () => {
      nav.classList.remove('is-open');
      toggle?.setAttribute('aria-expanded', 'false');
    });
  });
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    swRegistration = await navigator.serviceWorker.register('./sw.js');
    swRegistration.addEventListener('updatefound', () => {
      const installing = swRegistration.installing;
      installing?.addEventListener('statechange', () => {
        if (installing.state === 'installed' && navigator.serviceWorker.controller) {
          updateToast.show(swRegistration);
        }
      });
    });
  } catch {
    // Registro silencioso en entornos sin soporte HTTPS/localhost
  }
}

configureDbEvents({
  onBlocked: () => toast.show('Otra pestaña bloquea la actualización de la base de datos. Cierra otras pestañas y recarga.', 'warning', 8000),
  onVersionChange: () => toast.show('La base de datos cambió en otra pestaña. Recarga esta página para continuar.', 'warning', 8000)
});

document.body.setAttribute('data-route', 'dashboard');
applyThemeFromPreferences();
setupMobileNav();
installPrompt.init();
offlineBanner.init();
registerServiceWorker();

const router = new Router(
  ROUTES,
  async ({ name, params, hash }) => {
    if (activeView?.destroy) {
      activeView.destroy();
      activeView = null;
    }

    Repository.setLastRoute(hash);
    updateActiveNav(name);

    const routeDef = ROUTES.find((r) => r.name === name);
    try {
      await openDatabase();
      await Repository.normalizeExistingPlates();
      activeView = new routeDef.View({
        container: viewContainer,
        params,
        router,
        toast,
        onThemeChange: applyThemeFromPreferences,
        pwa: {
          installPrompt,
          getSwRegistration: () => swRegistration
        }
      });
      await activeView.mount();
    } catch (err) {
      viewContainer.textContent = '';
      const errorView = new ErrorState({
        title: 'Error al cargar la vista',
        message: err.message || 'No se pudo completar la operación.',
        onRetry: () => router.resolve()
      });
      viewContainer.appendChild(errorView.render());
      errorView.mount(viewContainer);
    }
  },
  (badHash) => {
    if (activeView?.destroy) {
      activeView.destroy();
      activeView = null;
    }
    updateActiveNav('');
    viewContainer.textContent = '';
    const notFound = new ErrorState({
      title: 'Ruta no encontrada',
      message: `La dirección "${badHash}" no corresponde a ninguna sección de la aplicación.`
    });
    viewContainer.appendChild(notFound.render());
    notFound.mount(viewContainer);
  }
);

if (!window.location.hash) {
  window.location.hash = Repository.getLastRoute();
}
router.start();