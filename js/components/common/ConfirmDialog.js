import { el } from './dom.js';
import { Modal } from './Modal.js';

export class ConfirmDialog {
  static ask({
    title = 'Confirmar acción',
    message,
    confirmText = 'Confirmar',
    danger = true,
    requireText = ''
  }) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (!settled) {
          settled = true;
          resolve(val);
        }
      };

      const msgP = el('p', { style: { marginTop: '0' }, textContent: message });
      const children = [msgP];

      let phraseInput = null;
      if (requireText) {
        const strongWord = el('strong', { textContent: requireText });
        const lbl = el('label', { for: 'confirm-phrase-input' }, [
          'Escribe ',
          strongWord,
          ' para continuar:'
        ]);
        phraseInput = el('input', {
          id: 'confirm-phrase-input',
          className: 'input',
          type: 'text',
          autocomplete: 'off'
        });
        children.push(
          el('div', { className: 'form-field', style: { marginTop: '0.85rem' } }, [lbl, phraseInput])
        );
      }

      const cancelBtn = el('button', {
        type: 'button',
        className: 'btn',
        textContent: 'Cancelar'
      });

      const confirmBtn = el('button', {
        type: 'button',
        className: `btn ${danger ? 'btn-danger' : 'btn-primary'}`,
        disabled: Boolean(requireText),
        textContent: confirmText
      });

      children.push(
        el(
          'div',
          {
            className: 'view-actions',
            style: { justifyContent: 'flex-end', marginTop: '1.1rem' }
          },
          [cancelBtn, confirmBtn]
        )
      );

      const contentNode = el('div', {}, children);

      const modal = new Modal({
        title,
        contentNode,
        onMount: () => {
          if (phraseInput) {
            phraseInput.addEventListener('input', () => {
              confirmBtn.disabled = phraseInput.value.trim() !== requireText;
            });
          }

          cancelBtn.addEventListener('click', () => {
            modal.close();
            done(false);
          });

          confirmBtn.addEventListener('click', () => {
            modal.close();
            done(true);
          });
        },
        onClose: () => done(false)
      });

      modal.open();
    });
  }
}