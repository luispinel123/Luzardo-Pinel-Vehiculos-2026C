import { el } from './dom.js';

export class Toast {
  constructor(rootEl) {
    this.rootEl = rootEl;
  }

  show(message, type = 'info', durationMs = 3800) {
    const item = el('div', {
      className: `toast badge-${type}`,
      role: 'status',
      textContent: message
    });
    this.rootEl.appendChild(item);

    const timer = window.setTimeout(() => {
      item.remove();
    }, durationMs);

    item.addEventListener('click', () => {
      window.clearTimeout(timer);
      item.remove();
    });
  }
}