import { el } from './dom.js';

export class OfflineBanner {
  constructor(bannerContainer) {
    this.container = bannerContainer;
    this.bannerEl = null;
    this.sync = this.sync.bind(this);
  }

  init() {
    window.addEventListener('online', this.sync);
    window.addEventListener('offline', this.sync);
    this.sync();
  }

  sync() {
    if (navigator.onLine) {
      this.bannerEl?.remove();
      this.bannerEl = null;
      return;
    }
    if (!this.bannerEl && this.container) {
      this.bannerEl = el('div', {
        className: 'pwa-banner',
        style: { background: 'var(--warning)', color: '#111827' },
        textContent: 'Modo sin conexión activo. Todos tus cambios se guardan localmente en IndexedDB.'
      });
      this.container.appendChild(this.bannerEl);
    }
  }

  destroy() {
    window.removeEventListener('online', this.sync);
    window.removeEventListener('offline', this.sync);
    this.bannerEl?.remove();
    this.bannerEl = null;
  }
}