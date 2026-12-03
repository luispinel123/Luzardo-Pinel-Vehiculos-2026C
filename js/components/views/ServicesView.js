import { SERVICE_CATEGORIES } from '../../data/catalog.js';
import { Repository } from '../../domain/repository.js';
import { getServiceTotalCost, sortByDateDesc } from '../../domain/calculations.js';
import {
  formatDateTime,
  formatDistance,
  formatMoney
} from '../../domain/formatters.js';
import { clearNode, el } from '../common/dom.js';
import { LoadingState } from '../common/LoadingState.js';
import { EmptyState } from '../common/EmptyState.js';
import { ErrorState } from '../common/ErrorState.js';
import { FilterBar } from '../common/FilterBar.js';
import { ConfirmDialog } from '../common/ConfirmDialog.js';

export class ServicesView {
  constructor({ container, toast }) {
    this.container = container;
    this.toast = toast;
    this.vehicles = [];
    this.services = [];
    this.parts = [];
    this.filters = {
      vehicleId: 'all',
      type: 'all',
      category: 'all',
      status: 'all',
      dateFrom: '',
      dateTo: '',
      search: ''
    };
    this.filterBar = null;
    this.listSlot = null;
    this.subComponent = null;
    this.destroyed = false;
  }

  async mount() {
    this.prefs = Repository.getPreferences();
    this.filters = {
      vehicleId: 'all',
      type: 'all',
      category: 'all',
      status: 'all',
      dateFrom: '',
      dateTo: '',
      search: ''
    };
    clearNode(this.container);
    this.container.appendChild(new LoadingState('Cargando servicios...').render());
    await this.loadData();
  }

  async loadData() {
    try {
      const data = await Repository.loadAllData();
      if (this.destroyed) return;
      this.vehicles = data.vehicles;
      this.services = data.services.sort(sortByDateDesc);
      this.parts = data.parts;
      this.renderView();
    } catch (err) {
      if (this.destroyed) return;
      const errComp = new ErrorState({
        title: 'Error al cargar servicios',
        message: err.message,
        onRetry: () => this.loadData()
      });
      this.subComponent = errComp;
      clearNode(this.container);
      this.container.appendChild(errComp.render());
    }
  }

  getFilteredServices() {
    const q = this.filters.search.trim().toLowerCase();
    return this.services.filter((s) => {
      if (this.filters.vehicleId !== 'all' && Number(s.vehicleId) !== Number(this.filters.vehicleId)) return false;
      if (this.filters.type !== 'all' && s.type !== this.filters.type) return false;
      if (this.filters.category !== 'all' && s.category !== this.filters.category) return false;
      if (this.filters.status !== 'all' && s.status !== this.filters.status) return false;
      if (this.filters.dateFrom && s.date.slice(0, 10) < this.filters.dateFrom) return false;
      if (this.filters.dateTo && s.date.slice(0, 10) > this.filters.dateTo) return false;
      if (q) {
        const hay = `${s.description || ''} ${s.workshop || ''} ${s.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  renderView() {
    this.filterBar?.destroy();

    this.filterBar = new FilterBar({
      fields: [
        {
          name: 'vehicleId',
          label: 'Vehículo',
          type: 'select',
          value: this.filters.vehicleId,
          options: [
            { value: 'all', label: 'Todos los vehículos' },
            ...this.vehicles.map((v) => ({ value: v.id, label: v.alias }))
          ]
        },
        {
          name: 'type',
          label: 'Tipo',
          type: 'select',
          value: this.filters.type,
          options: [
            { value: 'all', label: 'Todos' },
            { value: 'maintenance', label: 'Mantenimiento' },
            { value: 'repair', label: 'Reparación' }
          ]
        },
        {
          name: 'category',
          label: 'Categoría',
          type: 'select',
          value: this.filters.category,
          options: [
            { value: 'all', label: 'Todas' },
            ...SERVICE_CATEGORIES.map((c) => ({ value: c, label: c }))
          ]
        },
        {
          name: 'status',
          label: 'Estado',
          type: 'select',
          value: this.filters.status,
          options: [
            { value: 'all', label: 'Todos' },
            { value: 'completed', label: 'Completado' },
            { value: 'pending', label: 'Pendiente' }
          ]
        },
        { name: 'dateFrom', label: 'Desde', type: 'date', value: this.filters.dateFrom },
        { name: 'dateTo', label: 'Hasta', type: 'date', value: this.filters.dateTo },
        {
          name: 'search',
          label: 'Buscador',
          type: 'text',
          value: this.filters.search,
          placeholder: 'Buscador por descripción, taller o notas'
        }
      ],
      onChange: (vals) => {
        this.filters = { ...this.filters, ...vals };
        this.renderTableSection();
      }
    });

    const header = el('div', { className: 'view-header' }, [
      el('h1', { className: 'view-title', textContent: 'Servicios' }),
      el('div', { className: 'view-actions' }, [
        el('a', { href: '#service/new', className: 'btn btn-primary', textContent: 'Nuevo servicio' })
      ])
    ]);

    this.listSlot = el('div', {});
    clearNode(this.container);
    this.container.append(header, this.filterBar.render(), this.listSlot);
    this.renderTableSection();
  }

  renderTableSection() {
    this.subComponent?.destroy();
    if (!this.listSlot) return;
    clearNode(this.listSlot);

    const items = this.getFilteredServices();
    if (items.length === 0) {
      const empty = new EmptyState({
        title: 'No hay servicios para mostrar',
        description: 'Registra un mantenimiento o reparación o ajusta los criterios del buscador.',
        actionLabel: this.vehicles.length > 0 ? 'Nuevo servicio' : '',
        actionHref: '#service/new'
      });
      this.subComponent = empty;
      this.listSlot.appendChild(empty.render());
      return;
    }

    const vMap = new Map(this.vehicles.map((v) => [Number(v.id), v]));
    const pMap = new Map(this.parts.map((p) => [Number(p.id), p]));

    const cols = ['Fecha', 'Vehículo', 'Tipo', 'Categoría', 'Odómetro', 'Estado', 'Total', 'Acciones'];
    const thead = el('thead', {}, [el('tr', {}, cols.map((c) => el('th', { textContent: c })))]);

    const tbody = el(
      'tbody',
      {},
      items.map((s) => {
        const veh = vMap.get(Number(s.vehicleId));
        const isPending = s.status === 'pending';
        const total = isPending ? 0 : getServiceTotalCost(s, pMap);

        const delBtn = el('button', {
          type: 'button',
          className: 'btn btn-sm btn-danger',
          textContent: 'Eliminar'
        });
        delBtn.addEventListener('click', () => this.handleDelete(Number(s.id)));

        return el('tr', {}, [
          el('td', { dataset: { label: 'Fecha' }, textContent: formatDateTime(s.date, this.prefs.dateFormat) }),
          el('td', { dataset: { label: 'Vehículo' }, textContent: veh?.alias || `Vehículo #${s.vehicleId}` }),
          el('td', { dataset: { label: 'Tipo' }, textContent: s.type === 'repair' ? 'Reparación' : 'Mantenimiento' }),
          el('td', { dataset: { label: 'Categoría' }, textContent: s.category }),
          el('td', { dataset: { label: 'Odómetro' }, textContent: formatDistance(s.odometer, this.prefs.distanceUnit, this.prefs.dateFormat) }),
          el('td', { dataset: { label: 'Estado' } }, [
            el('span', {
              className: `badge ${isPending ? 'badge-warning' : 'badge-success'}`,
              textContent: isPending ? 'Pendiente' : 'Completado'
            })
          ]),
          el('td', { dataset: { label: 'Total' }, textContent: formatMoney(total, this.prefs.currency, this.prefs.dateFormat) }),
          el('td', { dataset: { label: 'Acciones' } }, [
            el('div', { className: 'view-actions' }, [
              el('a', { href: `#service/${s.id}`, className: 'btn btn-sm btn-primary', textContent: 'Detalle' }),
              delBtn
            ])
          ])
        ]);
      })
    );

    this.listSlot.appendChild(el('div', { className: 'table-wrap' }, [el('table', { className: 'data-table' }, [thead, tbody])]));
  }

  async handleDelete(serviceId) {
    const ok = await ConfirmDialog.ask({
      title: 'Eliminar servicio',
      message: '¿Deseas eliminar este servicio? Los repuestos asociados no se borrarán y volverán a quedar disponibles.',
      confirmText: 'Eliminar servicio',
      danger: true
    });
    if (!ok) return;

    try {
      await Repository.deleteService(serviceId);
      this.toast.show('Servicio eliminado.', 'success');
      await this.loadData();
    } catch (err) {
      this.toast.show(err.message || 'No se pudo eliminar el servicio.', 'danger');
    }
  }

  destroy() {
    this.destroyed = true;
    this.filterBar?.destroy();
    this.subComponent?.destroy();
  }
}