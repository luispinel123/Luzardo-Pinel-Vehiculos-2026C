import { el } from './dom.js';

export class UpdateToast {
  constructor(bannerContainer) {
    this.container = bannerContainer;
    this.bannerEl = null;
  }

  show(registration) {
    if (!this.container || this.bannerEl) return;

    const msgSpan = el('span', {
      textContent: 'Hay una nueva versión disponible de la aplicación.'
    });

    const reloadBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm',
      textContent: 'Actualizar ahora'
    });
    reloadBtn.addEventListener('click', () => {
      if (registration?.waiting) {
        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
      window.location.reload();
    });

    this.bannerEl = el('div', { className: 'pwa-banner' }, [msgSpan, reloadBtn]);
    this.container.appendChild(this.bannerEl);
  }

  destroy() {
    this.bannerEl?.remove();
    this.bannerEl = null;
  }
}