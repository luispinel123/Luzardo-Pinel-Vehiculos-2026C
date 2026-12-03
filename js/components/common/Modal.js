import { clearNode, el } from './dom.js';

export class Modal {
  constructor({ title, contentNode, onMount, onClose }) {
    this.title = title;
    this.contentNode = contentNode;
    this.onMount = onMount;
    this.onClose = onClose;
    this.previousFocus = document.activeElement;
    this.root = document.getElementById('modal-root');
    this.handleKeyDown = this.handleKeyDown.bind(this);
  }

  open() {
    clearNode(this.root);

    const closeBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm',
      'aria-label': 'Cerrar ventana',
      textContent: '✕'
    });

    const titleEl = el('h2', {
      id: 'modal-title-text',
      style: { margin: '0', fontSize: '1.2rem' },
      textContent: this.title
    });

    const header = el(
      'div',
      { className: 'view-header', style: { marginBottom: '0.85rem' } },
      [titleEl, closeBtn]
    );

    const body = el('div', { className: 'modal-body' }, [this.contentNode]);

    this.dialog = el(
      'div',
      {
        className: 'modal-dialog',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-labelledby': 'modal-title-text',
        tabindex: '-1'
      },
      [header, body]
    );

    this.backdrop = el('div', { className: 'modal-backdrop' }, [this.dialog]);
    this.root.appendChild(this.backdrop);

    closeBtn.addEventListener('click', () => this.close());
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });
    document.addEventListener('keydown', this.handleKeyDown);

    this.onMount?.(this.dialog, this);

    const focusables = this.getFocusableElements();
    (focusables[0] || this.dialog).focus();
  }

  getFocusableElements() {
    if (!this.dialog) return [];
    return [
      ...this.dialog.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ];
  }

  handleKeyDown(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.close();
      return;
    }
    if (e.key === 'Tab') {
      const focusables = this.getFocusableElements();
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  close() {
    document.removeEventListener('keydown', this.handleKeyDown);
    clearNode(this.root);
    this.onClose?.();
    if (this.previousFocus && typeof this.previousFocus.focus === 'function') {
      this.previousFocus.focus();
    }
  }

  destroy() {
    this.close();
  }
}