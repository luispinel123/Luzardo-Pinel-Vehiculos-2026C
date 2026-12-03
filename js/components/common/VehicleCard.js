import { VEHICLE_IMAGES } from '../../data/catalog.js';
import { formatDistance } from '../../domain/formatters.js';
import { el } from './dom.js';

export class VehicleCard {
  constructor({ vehicle, unit = 'km', locale = 'es-VE', onEdit, onToggleArchive, onDelete }) {
    this.vehicle = vehicle;
    this.unit = unit;
    this.locale = locale;
    this.callbacks = { onEdit, onToggleArchive, onDelete };
  }

  render() {
    const v = this.vehicle;
    const imgSrc = VEHICLE_IMAGES[v.type] || './assets/vehicles/sedan.svg';
    const isActive = v.active !== false;

    const img = el('img', {
      className: 'vehicle-thumb',
      src: imgSrc,
      alt: `Vehículo ${v.alias} (${v.type})`
    });

    const titleLink = el('a', {
      href: `#vehicle/${v.id}`,
      style: { color: 'inherit', textDecoration: 'none' },
      textContent: v.alias
    });

    const heading = el('h3', { style: { margin: '0', fontSize: '1.1rem' } }, [titleLink]);

    const statusBadge = el('span', {
      className: `badge ${isActive ? 'badge-success' : 'badge-warning'}`,
      textContent: isActive ? 'Activo' : 'Archivado'
    });

    const header = el(
      'div',
      { className: 'view-header', style: { margin: '0.75rem 0 0.4rem' } },
      [heading, statusBadge]
    );

    const subInfo = el('p', {
      style: { margin: '0 0 0.35rem', color: 'var(--text-secondary)' },
      textContent: `${v.brand} ${v.model} · ${v.year}`
    });

    const metaParts = [
      el('strong', { textContent: 'Odómetro:' }),
      ` ${formatDistance(v.odometer, this.unit, this.locale)} · `,
      el('span', { textContent: v.fuelType })
    ];
    if (v.plate) {
      metaParts.push(' · ', el('span', { textContent: `Placa: ${v.plate}` }));
    }

    const metaP = el('p', { style: { margin: '0 0 0.75rem', fontSize: '0.88rem' } }, metaParts);

    const fichaLink = el('a', {
      href: `#vehicle/${v.id}`,
      className: 'btn btn-sm btn-primary',
      textContent: 'Ficha'
    });

    const editBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm',
      textContent: 'Editar'
    });
    editBtn.addEventListener('click', () => this.callbacks.onEdit?.(this.vehicle));

    const archiveBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm',
      textContent: isActive ? 'Archivar' : 'Reactivar'
    });
    archiveBtn.addEventListener('click', () => this.callbacks.onToggleArchive?.(this.vehicle));

    const deleteBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm btn-danger',
      textContent: 'Eliminar'
    });
    deleteBtn.addEventListener('click', () => this.callbacks.onDelete?.(this.vehicle));

    const actions = el('div', { className: 'view-actions' }, [
      fichaLink,
      editBtn,
      archiveBtn,
      deleteBtn
    ]);

    return el('article', { className: 'card', dataset: { vehicleCard: v.id } }, [
      img,
      header,
      subInfo,
      metaP,
      actions
    ]);
  }

  destroy() {}
}