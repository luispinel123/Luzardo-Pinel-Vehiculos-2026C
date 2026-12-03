import { el } from './dom.js';

export class FilterBar {
  constructor({ fields = [], onChange }) {
    this.fields = fields;
    this.onChange = onChange;
    this.inputs = [];
  }

  render() {
    this.inputs = [];

    const fieldNodes = this.fields.map((f) => {
      const labelText = f.name === 'search' ? 'Buscador' : f.label;
      const inputId = `flt-${f.name}`;
      const labelEl = el('label', { for: inputId, textContent: labelText });

      let control;
      if (f.type === 'select') {
        const optionNodes = f.options.map((o) =>
          el('option', {
            value: o.value,
            selected: String(o.value) === String(f.value),
            textContent: o.label
          })
        );
        control = el('select', { id: inputId, name: f.name, className: 'select' }, optionNodes);
      } else {
        control = el('input', {
          id: inputId,
          name: f.name,
          type: f.type || 'text',
          className: 'input',
          value: f.value ?? '',
          placeholder: f.name === 'search' ? (f.placeholder || 'Buscador...') : (f.placeholder || ''),
          autocomplete: 'off'
        });
      }

      const evt = control.tagName === 'SELECT' || control.type === 'date' ? 'change' : 'input';
      control.addEventListener(evt, () => {
        const values = {};
        for (const inp of this.inputs) {
          values[inp.name] = inp.value;
        }
        this.onChange?.(values);
      });

      this.inputs.push(control);
      return el('div', { className: 'form-field' }, [labelEl, control]);
    });

    const grid = el('div', { className: 'form-grid' }, fieldNodes);
    return el(
      'section',
      { className: 'card', style: { marginBottom: '1rem' }, 'aria-label': 'Filtros' },
      [grid]
    );
  }

  mount() {}

  destroy() {
    this.inputs = [];
  }
}