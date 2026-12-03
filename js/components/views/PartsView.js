import { PART_CATEGORIES } from '../../data/catalog.js';
import { Repository } from '../../domain/repository.js';
import { getAssociatedPartServiceMap, sortByDateDesc } from '../../domain/calculations.js';
import {
  formatDateOnly,
  formatMoney,
  roundMoney
} from '../../domain/formatters.js';
import { clearNode, el } from '../common/dom.js';
import { LoadingState } from '../common/LoadingState.js';
import { EmptyState } from '../common/EmptyState.js';
import { ErrorState } from '../common/ErrorState.js';
import { FilterBar } from '../common/FilterBar.js';
import { ConfirmDialog } from '../common/ConfirmDialog.js';

const PART_STATUS_OPTIONS = ['Disponible', 'Pendiente', 'Asociado'];

export class PartsView {
  constructor({ container, toast }) {
    this.container = container;
    this.toast = toast;
    this.vehicles = [];
    this.services = [];
    this.parts = [];
    this.filters = {
      vehicleId: 'all',
      category: 'all',
      status: 'all',
      supplier: '',
      search: ''
    };
    this.filterBar = null;
    this.listSlot = null;
    this.subComponent = null;
    this.destroyed = false;
  }

  async mount() {
    this.prefs = Repository.getPreferences();
    clearNode(this.container);
    this.container.appendChild(new LoadingState('Cargando repuestos...').render());
    await this.loadData();
  }

  async loadData() {
    try {
      const data = await Repository.loadAllData();
      if (this.destroyed) return;
      this.vehicles = data.vehicles;
      this.services = data.services;
      this.parts = data.parts.sort(sortByDateDesc);
      this.renderView();
    } catch (err) {
      if (this.destroyed) return;
      const errComp = new ErrorState({
        title: 'Error al cargar repuestos',
        message: err.message,
        onRetry: () => this.loadData()
      });
      this.subComponent = errComp;
      clearNode(this.container);
      this.container.appendChild(errComp.render());
    }
  }

  getPartStatus(part, ownerMap) {
    if (ownerMap.has(Number(part.id))) return 'Asociado';
    if (part.status === 'Pendiente' || part.status === 'Disponible') return part.status;
    return 'Disponible';
  }

  renderView() {
    this.filterBar?.destroy();
    const ownerMap = getAssociatedPartServiceMap(this.services);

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
          name: 'category',
          label: 'Categoría',
          type: 'select',
          value: this.filters.category,
          options: [
            { value: 'all', label: 'Todas' },
            ...PART_CATEGORIES.map((c) => ({ value: c, label: c }))
          ]
        },
        {
          name: 'status',
          label: 'Estado',
          type: 'select',
          value: this.filters.status,
          options: [
            { value: 'all', label: 'Todos' },
            ...PART_STATUS_OPTIONS.map((st) => ({ value: st, label: st }))
          ]
        },
        {
          name: 'supplier',
          label: 'Proveedor',
          type: 'text',
          value: this.filters.supplier,
          placeholder: 'Filtrar proveedor'
        },
        {
          name: 'search',
          label: 'Buscador',
          type: 'text',
          value: this.filters.search,
          placeholder: 'Buscador por nombre, marca o código'
        }
      ],
      onChange: (vals) => {
        this.filters = { ...this.filters, ...vals };
        this.renderListSection();
      }
    });

    const unlinkedParts = this.parts.filter((p) => !ownerMap.has(Number(p.id)));
    const unlinkedTotal = roundMoney(unlinkedParts.reduce((a, p) => a + Number(p.totalCost || 0), 0));

    const header = el('div', { className: 'view-header' }, [
      el('h1', { className: 'view-title', textContent: 'Repuestos' }),
      el('div', { className: 'view-actions' }, [
        el('a', { href: '#part/new', className: 'btn btn-primary', textContent: 'Nuevo repuesto' })
      ])
    ]);

    const kpiSection = el('section', { className: 'grid-kpis' }, [
      el('div', { className: 'card' }, [
        el('div', { className: 'kpi-label', textContent: 'Repuestos sin asociar a servicio' }),
        el('div', { className: 'kpi-value', textContent: formatMoney(unlinkedTotal, this.prefs.currency, this.prefs.dateFormat) }),
        el('div', { className: 'kpi-sub', textContent: `${unlinkedParts.length} artículo(s) no sumados al Resumen` })
      ])
    ]);

    this.listSlot = el('div', {});
    clearNode(this.container);
    this.container.append(header, kpiSection, this.filterBar.render(), this.listSlot);
    this.renderListSection();
  }

  getFilteredParts(ownerMap) {
    const q = this.filters.search.trim().toLowerCase();
    const sup = this.filters.supplier.trim().toLowerCase();

    return this.parts.filter((p) => {
      if (this.filters.vehicleId !== 'all' && Number(p.vehicleId) !== Number(this.filters.vehicleId)) return false;
      if (this.filters.category !== 'all' && p.category !== this.filters.category) return false;
      const st = this.getPartStatus(p, ownerMap);
      if (this.filters.status !== 'all' && st !== this.filters.status) return false;
      if (sup && !String(p.supplier || '').toLowerCase().includes(sup)) return false;
      if (q) {
        const hay = `${p.name || ''} ${p.brandOrCode || ''} ${p.supplier || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  renderListSection() {
    this.subComponent?.destroy();
    if (!this.listSlot) return;
    clearNode(this.listSlot);

    const ownerMap = getAssociatedPartServiceMap(this.services);
    const items = this.getFilteredParts(ownerMap);

    if (items.length === 0) {
      const empty = new EmptyState({
        title: 'No hay repuestos registrados',
        description: 'Crea un repuesto desde aquí o desde el detalle de un servicio.',
        actionLabel: 'Nuevo repuesto',
        actionHref: '#part/new'
      });
      this.subComponent = empty;
      this.listSlot.appendChild(empty.render());
      return;
    }

    const vMap = new Map(this.vehicles.map((v) => [Number(v.id), v]));
    const cols = ['Fecha', 'Nombre', 'Vehículo', 'Categoría', 'Cantidad', 'Costo total', 'Estado', 'Acciones'];
    const thead = el('thead', {}, [el('tr', {}, cols.map((c) => el('th', { textContent: c })))]);

    const tbody = el(
      'tbody',
      {},
      items.map((p) => {
        const veh = p.vehicleId ? vMap.get(Number(p.vehicleId)) : null;
        const linkedService = ownerMap.get(Number(p.id));
        const currentStatus = this.getPartStatus(p, ownerMap);

        const statusSelect = el(
          'select',
          { className: 'select', style: { width: 'auto', padding: '0.28rem 0.5rem', fontSize: '0.82rem' } },
          ['Disponible', 'Pendiente'].map((stOpt) =>
            el('option', {
              value: stOpt,
              selected: currentStatus === stOpt,
              textContent: stOpt
            })
          )
        );

        let statusCellNode;
        if (linkedService) {
          statusCellNode = el('a', {
            href: `#service/${linkedService.id}`,
            className: 'badge badge-info',
            textContent: `Asociado (#${linkedService.id})`
          });
        } else {
          statusSelect.addEventListener('change', async () => {
            try {
              await Repository.savePart({ ...p, status: statusSelect.value }, p.id, null);
              this.toast.show(`Estado actualizado a "${statusSelect.value}".`, 'success');
              await this.loadData();
            } catch (err) {
              this.toast.show(err.message || 'No se pudo actualizar el estado.', 'danger');
            }
          });
          statusCellNode = statusSelect;
        }

        const delBtn = el('button', { type: 'button', className: 'btn btn-sm btn-danger', textContent: 'Eliminar' });
        delBtn.addEventListener('click', () => this.handleDelete(Number(p.id)));

        return el('tr', {}, [
          el('td', { dataset: { label: 'Fecha' }, textContent: formatDateOnly(p.date, this.prefs.dateFormat) }),
          el('td', { dataset: { label: 'Nombre' }, textContent: p.name }),
          el('td', { dataset: { label: 'Vehículo' }, textContent: veh ? veh.alias : 'Sin asignar' }),
          el('td', { dataset: { label: 'Categoría' }, textContent: p.category }),
          el('td', { dataset: { label: 'Cantidad' }, textContent: String(p.quantity) }),
          el('td', { dataset: { label: 'Costo total' }, textContent: formatMoney(p.totalCost, this.prefs.currency, this.prefs.dateFormat) }),
          el('td', { dataset: { label: 'Estado' } }, [statusCellNode]),
          el('td', { dataset: { label: 'Acciones' } }, [
            el('div', { className: 'view-actions' }, [
              el('a', { href: `#part/${p.id}`, className: 'btn btn-sm', textContent: 'Detalle / Editar' }),
              delBtn
            ])
          ])
        ]);
      })
    );

    this.listSlot.appendChild(el('div', { className: 'table-wrap' }, [el('table', { className: 'data-table' }, [thead, tbody])]));
  }

  async handleDelete(partId) {
    const ok = await ConfirmDialog.ask({
      title: 'Eliminar repuesto',
      message: 'Se eliminará el repuesto y se quitará su referencia de cualquier servicio que lo utilice.',
      confirmText: 'Eliminar repuesto',
      danger: true
    });
    if (!ok) return;

    try {
      await Repository.deletePart(partId);
      this.toast.show('Repuesto eliminado.', 'success');
      await this.loadData();
    } catch (err) {
      this.toast.show(err.message || 'No se pudo eliminar el repuesto.', 'danger');
    }
  }

  destroy() {
    this.destroyed = true;
    this.filterBar?.destroy();
    this.subComponent?.destroy();
  }
}