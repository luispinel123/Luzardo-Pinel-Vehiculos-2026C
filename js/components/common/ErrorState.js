import { el } from './dom.js';

export class ErrorState {
  constructor({ title = 'Ocurrió un error', message, onRetry = null, homeLink = true }) {
    this.props = { title, message, onRetry, homeLink };
  }

  render() {
    const { title, message, onRetry, homeLink } = this.props;
    const actions = [];

    if (onRetry) {
      const retryBtn = el('button', {
        type: 'button',
        className: 'btn btn-primary',
        textContent: 'Reintentar'
      });
      retryBtn.addEventListener('click', onRetry);
      actions.push(retryBtn);
    }

    if (homeLink) {
      actions.push(
        el('a', {
          href: '#dashboard',
          className: 'btn',
          textContent: 'Volver al Resumen'
        })
      );
    }

    return el('div', { className: 'state-box', role: 'alert' }, [
      el('h3', { style: { marginTop: '0', color: 'var(--danger)' }, textContent: title }),
      el('p', { textContent: message }),
      el('div', { className: 'view-actions', style: { justifyContent: 'center' } }, actions)
    ]);
  }

  mount() {}

  destroy() {}
}