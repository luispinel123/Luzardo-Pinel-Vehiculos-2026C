import { clearNode, el } from './dom.js';

export class ChartCard {
  constructor({ id, title, subtitle = '', emptyMessage = 'Sin datos suficientes en el período.' }) {
    this.id = id;
    this.title = title;
    this.subtitle = subtitle;
    this.emptyMessage = emptyMessage;
    this.chartInstance = null;
    this.wrapEl = null;
  }

  render() {
    const titleEl = el('h3', {
      style: { margin: '0 0 0.2rem', fontSize: '1rem' },
      textContent: this.title
    });

    const children = [titleEl];
    if (this.subtitle) {
      children.push(
        el('p', {
          style: { margin: '0 0 0.65rem', fontSize: '0.8rem', color: 'var(--text-secondary)' },
          textContent: this.subtitle
        })
      );
    }

    this.wrapEl = el('div', { className: 'chart-canvas-wrap' });
    children.push(this.wrapEl);

    return el('article', { className: 'card', dataset: { chartCard: this.id } }, children);
  }

  mount(chartConfig) {
    this.update(chartConfig);
  }

  update(chartConfig) {
    this.destroyChart();
    if (!this.wrapEl) return;
    clearNode(this.wrapEl);

    if (!chartConfig) {
      const emptyBox = el('div', {
        className: 'state-box',
        style: {
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem'
        },
        textContent: this.emptyMessage
      });
      this.wrapEl.appendChild(emptyBox);
      return;
    }

    const canvas = el('canvas', {
      id: `canvas-${this.id}`,
      role: 'img',
      'aria-label': this.title
    });
    this.wrapEl.appendChild(canvas);

    if (window.Chart && canvas) {
      this.chartInstance = new window.Chart(canvas.getContext('2d'), chartConfig);
    }
  }

  destroyChart() {
    if (this.chartInstance) {
      this.chartInstance.destroy();
      this.chartInstance = null;
    }
  }

  destroy() {
    this.destroyChart();
    this.wrapEl = null;
  }
}