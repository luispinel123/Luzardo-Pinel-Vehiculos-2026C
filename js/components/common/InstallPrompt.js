import { dismissPwaNotice, isPwaNoticeDismissed } from '../../data/storage.js';
import { el } from './dom.js';

export class InstallPrompt {
  constructor(bannerContainer) {
    this.container = bannerContainer;
    this.deferredPrompt = null;
    this.bannerEl = null;
  }

  init() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.deferredPrompt = e;
      if (!isPwaNoticeDismissed('install')) {
        this.renderBanner();
      }
    });
  }

  async promptInstall() {
    if (!this.deferredPrompt) return false;
    this.deferredPrompt.prompt();
    const { outcome } = await this.deferredPrompt.userChoice;
    this.deferredPrompt = null;
    this.removeBanner();
    return outcome === 'accepted';
  }

  renderBanner() {
    if (!this.container || this.bannerEl) return;

    const textSpan = el('span', {}, [
      'Instala ',
      el('strong', { textContent: 'Control Vehicular' }),
      ' en tu dispositivo para acceso rápido y uso sin conexión.'
    ]);

    const installBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm',
      textContent: 'Instalar'
    });
    installBtn.addEventListener('click', () => this.promptInstall());

    const dismissBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm',
      'aria-label': 'Cerrar aviso',
      textContent: 'Ahora no'
    });
    dismissBtn.addEventListener('click', () => {
      dismissPwaNotice('install');
      this.removeBanner();
    });

    const actions = el('div', { className: 'view-actions' }, [installBtn, dismissBtn]);
    this.bannerEl = el('div', { className: 'pwa-banner' }, [textSpan, actions]);
    this.container.appendChild(this.bannerEl);
  }

  removeBanner() {
    this.bannerEl?.remove();
    this.bannerEl = null;
  }

  destroy() {
    this.removeBanner();
  }
}