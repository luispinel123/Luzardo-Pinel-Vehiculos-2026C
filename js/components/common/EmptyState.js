import { el } from './dom.js';

export class EmptyState {
  constructor({ title, description, actionLabel = '', actionHref = '', onAction = null }) {
    this.props = { title, description, actionLabel, actionHref, onAction };
    this.actionEl = null;
  }

  render() {
    const { title, description, actionLabel, actionHref, onAction } = this.props;
    const children = [
      el('h3', { style: { marginTop: '0' }, textContent: title }),
      el('p', { style: { color: 'var(--text-secondary)' }, textContent: description })
    ];

    if (actionLabel) {
      if (actionHref) {
        this.actionEl = el('a', {
          href: actionHref,
          className: 'btn btn-primary',
          textContent: actionLabel
        });
      } else {
        this.actionEl = el('button', {
          type: 'button',
          className: 'btn btn-primary',
          textContent: actionLabel
        });
        if (onAction) {
          this.actionEl.addEventListener('click', onAction);
        }
      }
      children.push(this.actionEl);
    }

    return el('div', { className: 'state-box' }, children);
  }

  mount() {}

  destroy() {
    this.actionEl = null;
  }
}