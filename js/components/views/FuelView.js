import { Repository } from '../../domain/repository.js';
import { getEffectiveLitersPerKm, sortByDateDesc } from '../../domain/calculations.js';
import {
  formatDateTime,
  formatDistance,
  formatLitersPerKm,
  formatMoney,
  kmToDisplay,
  nowIsoLocal,
  roundMoney
} from '../../domain/formatters.js';
import { validateFuelLog } from '../../domain/validators.js';
import { clearNode, el } from '../common/dom.js';
import { LoadingState } from '../common/LoadingState.js';
import { EmptyState } from '../common/EmptyState.js';
import { ErrorState } from '../common/ErrorState.js';
import { FilterBar } from '../common/FilterBar.js';
import { Modal } from '../common/Modal.js';
import { ConfirmDialog } from '../common/ConfirmDialog.js';

export class FuelView {
  constructor({ container, toast }) {
    this.container = container;
    this.toast = toast;
    this.vehicles = [];
    this.fuelLogs = [];
    this.filters = { vehicleId: 'all', dateFrom: '', dateTo: '' };
    this.filterBar = null;
    this.contentSlot = null;
    this.activeModal = null;
    this.subComponent = null;
    this.destroyed = false;
  }

  async mount() {
    this.prefs = Repository.getPreferences();
    clearNode(this.container);
    this.container.appendChild(new LoadingState('Cargando combustible...').render());
    await this.loadData();
  }

  async loadData() {
    try {
      const { vehicles, fuelLogs } = await Repository.loadAllData();
      if (this.destroyed) return;
      this.vehicles = vehicles;
      this.fuelLogs = fuelLogs.sort(sortByDateDesc);
      this.renderView();
    } catch (err) {
      if (this.destroyed) return;
      const errComp = new ErrorState({
        title: 'Error al cargar combustible',
        message: err.message,
        onRetry: () => this.loadData()
      });
      this.subComponent = errComp;
      clearNode(this.container);
      this.container.appendChild(errComp.render());
    }
  }

  getFilteredLogs() {
    return this.fuelLogs.filter((f) => {
      if (this.filters.vehicleId !== 'all' && Number(f.vehicleId) !== Number(this.filters.vehicleId)) return false;
      if (this.filters.dateFrom && f.date.slice(0, 10) < this.filters.dateFrom) return false;
      if (this.filters.dateTo && f.date.slice(0, 10) > this.filters.dateTo) return false;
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
        { name: 'dateFrom', label: 'Desde', type: 'date', value: this.filters.dateFrom },
        { name: 'dateTo', label: 'Hasta', type: 'date', value: this.filters.dateTo }
      ],
      onChange: (vals) => {
        this.filters = { ...this.filters, ...vals };
        this.renderContentSection();
      }
    });

    const addBtn = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Registrar carga' });
    addBtn.addEventListener('click', () => this.openFuelModal(null));

    const header = el('div', { className: 'view-header' }, [
      el('h1', { className: 'view-title', textContent: 'Combustible' }),
      el('div', { className: 'view-actions' }, [addBtn])
    ]);

    this.contentSlot = el('div', {});
    clearNode(this.container);
    this.container.append(header, this.filterBar.render(), this.contentSlot);
    this.renderContentSection();
  }

  renderContentSection() {
    this.subComponent?.destroy();
    if (!this.contentSlot) return;
    clearNode(this.contentSlot);

    const filtered = this.getFilteredLogs();
    const totalLiters = filtered.reduce((acc, f) => acc + Number(f.liters || 0), 0);
    const totalCost = roundMoney(filtered.reduce((acc, f) => acc + Number(f.totalCost || 0), 0));

    const rates = filtered.map((f) => getEffectiveLitersPerKm(f)).filter((r) => r !== null);
    const avgRate = rates.length > 0 ? rates.reduce((a, b) => a + b, 0) / rates.length : null;

    if (filtered.length === 0) {
      const empty = new EmptyState({
        title: 'Sin cargas de combustible',
        description: 'Registra una carga para controlar gastos y rendimiento (L/km).',
        actionLabel: this.vehicles.length > 0 ? 'Registrar carga' : '',
        onAction: () => this.openFuelModal(null)
      });
      this.subComponent = empty;
      this.contentSlot.appendChild(empty.render());
      return;
    }

    const rateLabel = this.prefs.distanceUnit === 'mi' ? 'L/mi' : 'L/km';
    const kpis = el('section', { className: 'grid-kpis' }, [
      el('div', { className: 'card' }, [
        el('div', { className: 'kpi-label', textContent: 'Litros cargados' }),
        el('div', {
          className: 'kpi-value',
          textContent: `${new Intl.NumberFormat(this.prefs.dateFormat, { maximumFractionDigits: 2 }).format(totalLiters)} L`
        })
      ]),
      el('div', { className: 'card' }, [
        el('div', { className: 'kpi-label', textContent: 'Costo total' }),
        el('div', { className: 'kpi-value', textContent: formatMoney(totalCost, this.prefs.currency, this.prefs.dateFormat) })
      ]),
      el('div', { className: 'card' }, [
        el('div', { className: 'kpi-label', textContent: `Rendimiento promedio (${rateLabel})` }),
        el('div', {
          className: 'kpi-value',
          textContent: formatLitersPerKm(avgRate, this.prefs.distanceUnit, this.prefs.dateFormat)
        }),
        el('div', { className: 'kpi-sub', textContent: 'Litros gastados por unidad de distancia' })
      ])
    ]);

    const vMap = new Map(this.vehicles.map((v) => [Number(v.id), v]));
    const cols = ['Fecha', 'Vehículo', 'Odómetro', 'Litros', 'Precio / L', 'Total', `Rendimiento (${rateLabel})`, 'Tanque', 'Acciones'];
    const thead = el('thead', {}, [el('tr', {}, cols.map((c) => el('th', { textContent: c })))]);

    const tbody = el(
      'tbody',
      {},
      filtered.map((f) => {
        const veh = vMap.get(Number(f.vehicleId));
        const rate = getEffectiveLitersPerKm(f);

        const editBtn = el('button', { type: 'button', className: 'btn btn-sm', textContent: 'Editar' });
        editBtn.addEventListener('click', () => this.openFuelModal(f));

        const delBtn = el('button', { type: 'button', className: 'btn btn-sm btn-danger', textContent: 'Eliminar' });
        delBtn.addEventListener('click', () => this.handleDeleteFuel(Number(f.id)));

        return el('tr', {}, [
          el('td', { dataset: { label: 'Fecha' }, textContent: formatDateTime(f.date, this.prefs.dateFormat) }),
          el('td', { dataset: { label: 'Vehículo' }, textContent: veh?.alias || `Vehículo #${f.vehicleId}` }),
          el('td', { dataset: { label: 'Odómetro' }, textContent: formatDistance(f.odometer, this.prefs.distanceUnit, this.prefs.dateFormat) }),
          el('td', { dataset: { label: 'Litros' }, textContent: `${f.liters} L` }),
          el('td', { dataset: { label: 'Precio / L' }, textContent: formatMoney(f.pricePerLiter, this.prefs.currency, this.prefs.dateFormat) }),
          el('td', { dataset: { label: 'Total' }, textContent: formatMoney(f.totalCost, this.prefs.currency, this.prefs.dateFormat) }),
          el('td', {
            dataset: { label: `Rendimiento (${rateLabel})` },
            textContent: formatLitersPerKm(rate, this.prefs.distanceUnit, this.prefs.dateFormat)
          }),
          el('td', { dataset: { label: 'Tanque' } }, [
            el('span', {
              className: `badge ${f.fullTank ? 'badge-success' : 'badge-info'}`,
              textContent: f.fullTank ? 'Lleno' : 'Parcial'
            })
          ]),
          el('td', { dataset: { label: 'Acciones' } }, [el('div', { className: 'view-actions' }, [editBtn, delBtn])])
        ]);
      })
    );

    this.contentSlot.append(
      kpis,
      el('div', { className: 'table-wrap' }, [el('table', { className: 'data-table' }, [thead, tbody])])
    );
  }

  openFuelModal(existing) {
    const isEdit = Boolean(existing);
    const activeVehicles = this.vehicles.filter((v) => v.active !== false);
    const options = isEdit ? this.vehicles : activeVehicles;

    if (options.length === 0) {
      this.toast.show('Debes tener al menos un vehículo activo para registrar combustible.', 'warning');
      return;
    }

    const defaultVehId = existing?.vehicleId || (this.filters.vehicleId !== 'all' ? Number(this.filters.vehicleId) : options[0].id);
    const veh = this.vehicles.find((v) => Number(v.id) === Number(defaultVehId)) || options[0];
    const odoDisplay = existing
      ? kmToDisplay(existing.odometer, this.prefs.distanceUnit)
      : kmToDisplay(veh.odometer, this.prefs.distanceUnit);

    const rateUnit = this.prefs.distanceUnit === 'mi' ? 'L/mi' : 'L/km';
    const existingRateDisplay =
      existing?.litersPerKm != null
        ? Number((this.prefs.distanceUnit === 'mi' ? Number(existing.litersPerKm) * 1.609344 : Number(existing.litersPerKm)).toFixed(3))
        : '';

    const errMap = {};
    const makeF = (id, lbl, ctrl, key) => {
      const sp = el('span', { className: 'field-error' });
      if (key) errMap[key] = sp;
      return el('div', { className: 'form-field' }, [el('label', { for: id, textContent: lbl }), ctrl, sp]);
    };

    const vehSel = el(
      'select',
      { id: 'f-veh', name: 'vehicleId', className: 'select' },
      options.map((v) => el('option', { value: v.id, selected: Number(v.id) === Number(veh.id), textContent: v.alias }))
    );

    const dateInp = el('input', {
      id: 'f-date',
      name: 'date',
      type: 'datetime-local',
      className: 'input',
      value: existing?.date || nowIsoLocal()
    });

    const odoInp = el('input', {
      id: 'f-odo',
      name: 'odometer',
      type: 'number',
      step: 'any',
      className: 'input',
      value: odoDisplay
    });

    const lInp = el('input', {
      id: 'f-liters',
      name: 'liters',
      type: 'number',
      step: '0.01',
      min: '0.01',
      max: '500',
      className: 'input',
      value: existing?.liters ?? ''
    });

    const pInp = el('input', {
      id: 'f-price',
      name: 'pricePerLiter',
      type: 'number',
      step: '0.01',
      min: '0',
      className: 'input',
      value: existing?.pricePerLiter ?? 0
    });

    const tInp = el('input', {
      id: 'f-total',
      name: 'totalCost',
      type: 'number',
      step: '0.01',
      min: '0',
      className: 'input',
      value: existing?.totalCost ?? ''
    });

    const rateInp = el('input', {
      id: 'f-rate',
      name: 'litersPerKm',
      type: 'number',
      step: '0.001',
      min: '0.001',
      max: '10',
      placeholder: `Ej: 0.085 (${rateUnit})`,
      className: 'input',
      value: existingRateDisplay
    });

    const stationInp = el('input', {
      id: 'f-station',
      name: 'station',
      type: 'text',
      className: 'input',
      value: existing?.station || ''
    });

    const fullChk = el('input', {
      id: 'f-full',
      name: 'fullTank',
      type: 'checkbox',
      checked: Boolean(existing?.fullTank)
    });

    const notesInp = el('input', {
      id: 'f-notes',
      name: 'notes',
      type: 'text',
      className: 'input',
      value: existing?.notes || ''
    });

    const cancelBtn = el('button', { type: 'button', className: 'btn', textContent: 'Cancelar' });
    const saveBtn = el('button', { type: 'submit', className: 'btn btn-primary', textContent: 'Guardar carga' });

    const form = el('form', { novalidate: true }, [
      el('div', { className: 'form-grid' }, [
        makeF('f-veh', 'Vehículo *', vehSel, 'vehicleId'),
        makeF('f-date', 'Fecha y hora *', dateInp, 'date'),
        makeF('f-odo', `Odómetro (${this.prefs.distanceUnit}) *`, odoInp, 'odometer'),
        makeF('f-liters', 'Litros *', lInp, 'liters'),
        makeF('f-price', 'Precio por litro *', pInp, 'pricePerLiter'),
        makeF('f-total', 'Costo total (editable)', tInp, 'totalCost'),
        makeF('f-rate', `Rendimiento (${rateUnit})`, rateInp, 'litersPerKm'),
        makeF('f-station', 'Estación (opcional)', stationInp, null),
        el('div', { className: 'form-field', style: { justifyContent: 'center' } }, [
          el('label', { style: { display: 'inline-flex', alignItems: 'center', gap: '0.45rem', marginTop: '1.1rem' } }, [
            fullChk,
            'Tanque lleno'
          ])
        ])
      ]),
      el('div', { className: 'form-field', style: { marginTop: '0.75rem' } }, [
        el('label', { for: 'f-notes', textContent: 'Notas (opcional)' }),
        notesInp
      ]),
      el('div', { className: 'view-actions', style: { justifyContent: 'flex-end', marginTop: '1rem' } }, [cancelBtn, saveBtn])
    ]);

    this.activeModal?.destroy();
    this.activeModal = new Modal({
      title: isEdit ? 'Editar carga de combustible' : 'Registrar carga de combustible',
      contentNode: form,
      onMount: (_d, modalRef) => {
        let totalEdited = isEdit;
        const autoCalc = () => {
          if (totalEdited) return;
          tInp.value = String(roundMoney(Number(lInp.value || 0) * Number(pInp.value || 0)));
        };
        lInp.addEventListener('input', autoCalc);
        pInp.addEventListener('input', autoCalc);
        tInp.addEventListener('input', () => {
          totalEdited = true;
        });

        cancelBtn.addEventListener('click', () => modalRef.close());

        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          Object.values(errMap).forEach((sp) => (sp.textContent = ''));

          const chosenVeh = this.vehicles.find((v) => Number(v.id) === Number(vehSel.value));
          const check = validateFuelLog(
            {
              vehicleId: vehSel.value,
              date: dateInp.value,
              odometer: odoInp.value,
              liters: lInp.value,
              pricePerLiter: pInp.value,
              totalCost: tInp.value,
              litersPerKm: rateInp.value,
              station: stationInp.value,
              fullTank: fullChk.checked,
              notes: notesInp.value
            },
            chosenVeh,
            isEdit,
            this.prefs.distanceUnit
          );

          if (!check.isValid) {
            Object.entries(check.errors).forEach(([k, msg]) => {
              if (errMap[k]) errMap[k].textContent = msg;
            });
            return;
          }

          saveBtn.disabled = true;
          try {
            await Repository.saveFuelLog(check.normalized, existing?.id || null);
            this.toast.show('Carga de combustible guardada.', 'success');
            modalRef.close();
            await this.loadData();
          } catch (err) {
            this.toast.show(err.message || 'Error al guardar la carga.', 'danger');
            saveBtn.disabled = false;
          }
        });
      }
    });
    this.activeModal.open();
  }

  async handleDeleteFuel(fuelId) {
    const ok = await ConfirmDialog.ask({
      title: 'Eliminar carga de combustible',
      message: '¿Deseas eliminar este registro de combustible? Se recalculará el odómetro si corresponde.',
      confirmText: 'Eliminar carga',
      danger: true
    });
    if (!ok) return;

    try {
      await Repository.deleteFuelLog(fuelId);
      this.toast.show('Carga eliminada.', 'success');
      await this.loadData();
    } catch (err) {
      this.toast.show(err.message || 'Error al eliminar carga.', 'danger');
    }
  }

  destroy() {
    this.destroyed = true;
    this.activeModal?.destroy();
    this.filterBar?.destroy();
    this.subComponent?.destroy();
  }
}