import { Repository } from '../../domain/repository.js';
import { getServiceTotalCost, sortByDateDesc } from '../../domain/calculations.js';
import {
  formatDateTime,
  formatDistance,
  formatMoney,
  roundMoney
} from '../../domain/formatters.js';
import { clearNode, el } from '../common/dom.js';
import { LoadingState } from '../common/LoadingState.js';
import { EmptyState } from '../common/EmptyState.js';
import { ErrorState } from '../common/ErrorState.js';
import { FilterBar } from '../common/FilterBar.js';

export class HistoryView {
  constructor({ container }) {
    this.container = container;
    this.vehicles = [];
    this.services = [];
    this.parts = [];
    this.fuelLogs = [];
    this.filters = {
      vehicleId: 'all',
      kind: 'all',
      dateFrom: '',
      dateTo: '',
      search: ''
    };
    this.filterBar = null;
    this.bodySlot = null;
    this.subComponent = null;
    this.destroyed = false;
  }

  async mount() {
    this.prefs = Repository.getPreferences();
    clearNode(this.container);
    this.container.appendChild(new LoadingState('Cargando historial...').render());
    try {
      const data = await Repository.loadAllData();
      if (this.destroyed) return;
      this.vehicles = data.vehicles;
      this.services = data.services;
      this.parts = data.parts;
      this.fuelLogs = data.fuelLogs;
      this.renderView();
    } catch (err) {
      if (this.destroyed) return;
      const errComp = new ErrorState({
        title: 'Error al cargar historial',
        message: err.message,
        onRetry: () => this.mount()
      });
      this.subComponent = errComp;
      clearNode(this.container);
      this.container.appendChild(errComp.render());
    }
  }

  getUnifiedEntries() {
    const partsMap = new Map(this.parts.map((p) => [Number(p.id), p]));
    const q = this.filters.search.trim().toLowerCase();

    const entries = [
      ...this.services.map((s) => {
        const isPending = s.status === 'pending';
        const cost = isPending ? 0 : getServiceTotalCost(s, partsMap);
        return {
          kind: 'service',
          id: s.id,
          date: s.date,
          createdAt: s.createdAt,
          vehicleId: Number(s.vehicleId),
          odometer: s.odometer,
          statusLabel: isPending ? 'Pendiente' : 'Completado',
          isPending,
          title: s.description || (s.type === 'repair' ? 'Reparación' : 'Mantenimiento'),
          searchBlob: `${s.description || ''} ${s.workshop || ''} ${s.notes || ''}`.toLowerCase(),
          cost,
          href: `#service/${s.id}`
        };
      }),
      ...this.fuelLogs.map((f) => ({
        kind: 'fuel',
        id: f.id,
        date: f.date,
        createdAt: f.createdAt,
        vehicleId: Number(f.vehicleId),
        odometer: f.odometer,
        statusLabel: f.fullTank ? 'Tanque lleno' : 'Parcial',
        isPending: false,
        title: f.station ? `Carga — ${f.station}` : 'Carga de combustible',
        searchBlob: `${f.station || ''} ${f.notes || ''}`.toLowerCase(),
        cost: roundMoney(f.totalCost || 0),
        href: '#fuel'
      }))
    ];

    return entries
      .filter((e) => {
        if (this.filters.vehicleId !== 'all' && e.vehicleId !== Number(this.filters.vehicleId)) return false;
        if (this.filters.kind !== 'all' && e.kind !== this.filters.kind) return false;
        if (this.filters.dateFrom && e.date.slice(0, 10) < this.filters.dateFrom) return false;
        if (this.filters.dateTo && e.date.slice(0, 10) > this.filters.dateTo) return false;
        if (q && !e.searchBlob.includes(q)) return false;
        return true;
      })
      .sort(sortByDateDesc);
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
            { value: 'all', label: 'Todos' },
            ...this.vehicles.map((v) => ({ value: v.id, label: v.alias }))
          ]
        },
        {
          name: 'kind',
          label: 'Tipo de registro',
          type: 'select',
          value: this.filters.kind,
          options: [
            { value: 'all', label: 'Todos' },
            { value: 'service', label: 'Servicios' },
            { value: 'fuel', label: 'Combustible' }
          ]
        },
        { name: 'dateFrom', label: 'Desde', type: 'date', value: this.filters.dateFrom },
        { name: 'dateTo', label: 'Hasta', type: 'date', value: this.filters.dateTo },
        {
          name: 'search',
          label: 'Buscador',
          type: 'text',
          value: this.filters.search,
          placeholder: 'Buscador por descripción, taller, estación o notas'
        }
      ],
      onChange: (vals) => {
        this.filters = { ...this.filters, ...vals };
        this.renderHistoryBody();
      }
    });

    const header = el('div', { className: 'view-header' }, [
      el('h1', { className: 'view-title', textContent: 'Historial' })
    ]);

    this.bodySlot = el('div', {});
    clearNode(this.container);
    this.container.append(header, this.filterBar.render(), this.bodySlot);
    this.renderHistoryBody();
  }

  renderHistoryBody() {
    this.subComponent?.destroy();
    if (!this.bodySlot) return;
    clearNode(this.bodySlot);

    const items = this.getUnifiedEntries();
    const servicesSum = roundMoney(items.filter((i) => i.kind === 'service').reduce((a, b) => a + b.cost, 0));
    const fuelSum = roundMoney(items.filter((i) => i.kind === 'fuel').reduce((a, b) => a + b.cost, 0));
    const totalSum = roundMoney(servicesSum + fuelSum);

    const kpis = el('section', { className: 'grid-kpis' }, [
      el('div', { className: 'card' }, [
        el('div', { className: 'kpi-label', textContent: 'Total del período' }),
        el('div', { className: 'kpi-value', textContent: formatMoney(totalSum, this.prefs.currency, this.prefs.dateFormat) })
      ]),
      el('div', { className: 'card' }, [
        el('div', { className: 'kpi-label', textContent: 'Servicios completados' }),
        el('div', { className: 'kpi-value', textContent: formatMoney(servicesSum, this.prefs.currency, this.prefs.dateFormat) })
      ]),
      el('div', { className: 'card' }, [
        el('div', { className: 'kpi-label', textContent: 'Combustible' }),
        el('div', { className: 'kpi-value', textContent: formatMoney(fuelSum, this.prefs.currency, this.prefs.dateFormat) })
      ])
    ]);

    this.bodySlot.appendChild(kpis);

    if (items.length === 0) {
      const empty = new EmptyState({
        title: 'No hay registros en el historial',
        description: 'Modifica los filtros o registra un servicio o carga de combustible.'
      });
      this.subComponent = empty;
      this.bodySlot.appendChild(empty.render());
      return;
    }

    const vMap = new Map(this.vehicles.map((v) => [Number(v.id), v]));
    const cols = ['Fecha', 'Tipo', 'Vehículo', 'Detalle', 'Odómetro', 'Estado', 'Costo'];
    const thead = el('thead', {}, [el('tr', {}, cols.map((c) => el('th', { textContent: c })))]);

    const tbody = el(
      'tbody',
      {},
      items.map((item) => {
        const veh = vMap.get(item.vehicleId);
        return el('tr', {}, [
          el('td', { dataset: { label: 'Fecha' }, textContent: formatDateTime(item.date, this.prefs.dateFormat) }),
          el('td', { dataset: { label: 'Tipo' } }, [
            el('span', {
              className: `badge ${item.kind === 'service' ? 'badge-info' : 'badge-success'}`,
              textContent: item.kind === 'service' ? 'Servicio' : 'Combustible'
            })
          ]),
          el('td', { dataset: { label: 'Vehículo' }, textContent: veh?.alias || `Vehículo #${item.vehicleId}` }),
          el('td', { dataset: { label: 'Detalle' } }, [el('a', { href: item.href, textContent: item.title })]),
          el('td', { dataset: { label: 'Odómetro' }, textContent: formatDistance(item.odometer, this.prefs.distanceUnit, this.prefs.dateFormat) }),
          el('td', { dataset: { label: 'Estado' } }, [
            el('span', {
              className: `badge ${item.isPending ? 'badge-warning' : 'badge-success'}`,
              textContent: item.statusLabel
            })
          ]),
          el('td', { dataset: { label: 'Costo' }, textContent: formatMoney(item.cost, this.prefs.currency, this.prefs.dateFormat) })
        ]);
      })
    );

    this.bodySlot.appendChild(el('div', { className: 'table-wrap' }, [el('table', { className: 'data-table' }, [thead, tbody])]));
  }

  destroy() {
    this.destroyed = true;
    this.filterBar?.destroy();
    this.subComponent?.destroy();
  }
}