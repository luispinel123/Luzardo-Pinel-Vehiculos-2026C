import { el } from './dom.js';

export class LoadingState {
  constructor(message = 'Cargando información...') {
    this.message = message;
  }

  render() {
    return el(
      'div',
      { className: 'state-box', role: 'status', 'aria-live': 'polite' },
      [el('p', { textContent: this.message })]
    );
  }

  destroy() {}
}