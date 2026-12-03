import { BRAND_MODELS, FUEL_TYPES, VEHICLE_TYPES } from '../../data/catalog.js';
import { Repository } from '../../domain/repository.js';
import { formatDistance, kmToDisplay } from '../../domain/formatters.js';
import { normalizePlateInput, validateVehicle } from '../../domain/validators.js';
import { clearNode, el } from '../common/dom.js';
import { LoadingState } from '../common/LoadingState.js';
import { EmptyState } from '../common/EmptyState.js';
import { ErrorState } from '../common/ErrorState.js';
import { FilterBar } from '../common/FilterBar.js';
import { VehicleCard } from '../common/VehicleCard.js';
import { Modal } from '../common/Modal.js';
import { ConfirmDialog } from '../common/ConfirmDialog.js';

export class VehiclesView {
  constructor({ container, toast }) {
    this.container = container;
    this.toast = toast;
    this.vehicles = [];
    this.services = [];
    this.parts = [];
    this.fuelLogs = [];
    this.filters = { type: 'all', fuelType: 'all', status: 'all', search: '' };
    this.filterBar = null;
    this.cardInstances = [];
    this.subComponent = null;
    this.activeModal = null;
    this.listSlot = null;
    this.destroyed = false;
  }

  async mount() {
    this.prefs = Repository.getPreferences();
    clearNode(this.container);
    this.container.appendChild(new LoadingState('Cargando vehículos...').render());
    await this.loadData();
  }

  async loadData() {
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
      this.subComponent?.destroy();
      const errComp = new ErrorState({
        title: 'Error al cargar vehículos',
        message: err.message,
        onRetry: () => this.loadData()
      });
      this.subComponent = errComp;
      clearNode(this.container);
      this.container.appendChild(errComp.render());
    }
  }

  getFilteredVehicles() {
    const q = this.filters.search.trim().toLowerCase();
    return this.vehicles.filter((v) => {
      if (this.filters.type !== 'all' && v.type !== this.filters.type) return false;
      if (this.filters.fuelType !== 'all' && v.fuelType !== this.filters.fuelType) return false;
      if (this.filters.status === 'active' && v.active === false) return false;
      if (this.filters.status === 'archived' && v.active !== false) return false;
      if (q) {
        const hay = `${v.alias || ''} ${v.brand || ''} ${v.model || ''} ${v.plate || ''}`.toLowerCase();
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
          name: 'type',
          label: 'Tipo',
          type: 'select',
          value: this.filters.type,
          options: [{ value: 'all', label: 'Todos los tipos' }, ...VEHICLE_TYPES.map((t) => ({ value: t, label: t }))]
        },
        {
          name: 'fuelType',
          label: 'Combustible',
          type: 'select',
          value: this.filters.fuelType,
          options: [{ value: 'all', label: 'Todos' }, ...FUEL_TYPES.map((f) => ({ value: f, label: f }))]
        },
        {
          name: 'status',
          label: 'Estado',
          type: 'select',
          value: this.filters.status,
          options: [
            { value: 'all', label: 'Todos' },
            { value: 'active', label: 'Activos' },
            { value: 'archived', label: 'Archivados' }
          ]
        },
        {
          name: 'search',
          label: 'Buscador',
          type: 'text',
          value: this.filters.search,
          placeholder: 'Buscador por alias, marca, modelo o placa'
        }
      ],
      onChange: (vals) => {
        this.filters = { ...this.filters, ...vals };
        this.renderListSection();
      }
    });

    const addBtn = el('button', {
      type: 'button',
      className: 'btn btn-primary',
      textContent: 'Agregar vehículo'
    });
    addBtn.addEventListener('click', () => this.openVehicleModal(null));

    const header = el('div', { className: 'view-header' }, [
      el('h1', { className: 'view-title', textContent: 'Vehículos' }),
      el('div', { className: 'view-actions' }, [addBtn])
    ]);

    this.listSlot = el('div', {});
    clearNode(this.container);
    this.container.append(header, this.filterBar.render(), this.listSlot);
    this.renderListSection();
  }

  renderListSection() {
    this.cardInstances.forEach((c) => c.destroy());
    this.cardInstances = [];
    this.subComponent?.destroy();
    if (!this.listSlot) return;
    clearNode(this.listSlot);

    const list = this.getFilteredVehicles();
    if (list.length === 0) {
      const empty = new EmptyState({
        title: this.vehicles.length === 0 ? 'Aún no tienes vehículos registrados' : 'Sin vehículos que coincidan',
        description:
          this.vehicles.length === 0
            ? 'Registra tu primer vehículo para llevar control de servicios, repuestos y combustible.'
            : 'Ajusta los filtros o el buscador para ver otros vehículos.',
        actionLabel: this.vehicles.length === 0 ? 'Agregar vehículo' : '',
        onAction: () => this.openVehicleModal(null)
      });
      this.subComponent = empty;
      this.listSlot.appendChild(empty.render());
      return;
    }

    this.cardInstances = list.map(
      (v) =>
        new VehicleCard({
          vehicle: v,
          unit: this.prefs.distanceUnit,
          locale: this.prefs.dateFormat,
          onEdit: (veh) => this.openVehicleModal(veh),
          onToggleArchive: (veh) => this.handleToggleArchive(veh),
          onDelete: (veh) => this.handleDeleteVehicle(veh)
        })
    );

    const grid = el('div', { className: 'grid-cards' }, this.cardInstances.map((c) => c.render()));
    this.listSlot.appendChild(grid);
  }

  openVehicleModal(vehicle) {
    const isEdit = Boolean(vehicle);
    const brands = Object.keys(BRAND_MODELS);
    const currentYear = new Date().getFullYear();
    const odoDisplay = vehicle ? kmToDisplay(vehicle.odometer, this.prefs.distanceUnit) : 0;

    const errMap = {};
    const makeField = (id, name, labelText, controlEl, errKey) => {
      const errSpan = el('span', { className: 'field-error' });
      if (errKey) errMap[errKey] = errSpan;
      return el('div', { className: 'form-field' }, [
        el('label', { for: id, textContent: labelText }),
        controlEl,
        errSpan
      ]);
    };

    const aliasInput = el('input', {
      id: 'v-alias',
      name: 'alias',
      className: 'input',
      type: 'text',
      maxlength: '20',
      value: vehicle?.alias || ''
    });

    const brandDatalist = el(
      'datalist',
      { id: 'brand-datalist' },
      brands.map((b) => el('option', { value: b }))
    );
    const brandInput = el('input', {
      id: 'v-brand',
      name: 'brand',
      className: 'input',
      list: 'brand-datalist',
      maxlength: '40',
      value: vehicle?.brand || ''
    });

    const modelDatalist = el('datalist', { id: 'model-datalist' });
    const modelInput = el('input', {
      id: 'v-model',
      name: 'model',
      className: 'input',
      list: 'model-datalist',
      maxlength: '40',
      value: vehicle?.model || ''
    });

    const yearInput = el('input', {
      id: 'v-year',
      name: 'year',
      className: 'input',
      type: 'number',
      min: '1950',
      max: String(currentYear + 1),
      value: vehicle?.year || currentYear
    });

    const plateInput = el('input', {
      id: 'v-plate',
      name: 'plate',
      className: 'input',
      type: 'text',
      maxlength: '7',
      placeholder: 'ABC-123',
      value: normalizePlateInput(vehicle?.plate || '')
    });
    plateInput.addEventListener('input', () => {
      plateInput.value = normalizePlateInput(plateInput.value);
    });

    const typeSelect = el(
      'select',
      { id: 'v-type', name: 'type', className: 'select' },
      VEHICLE_TYPES.map((t) => el('option', { value: t, selected: vehicle?.type === t, textContent: t }))
    );

    const fuelSelect = el(
      'select',
      { id: 'v-fuel', name: 'fuelType', className: 'select' },
      FUEL_TYPES.map((f) => el('option', { value: f, selected: vehicle?.fuelType === f, textContent: f }))
    );

    const odoInput = el('input', {
      id: 'v-odo',
      name: 'odometer',
      className: 'input',
      type: 'number',
      step: 'any',
      value: odoDisplay
    });

    const notesArea = el('textarea', {
      id: 'v-notes',
      name: 'notes',
      className: 'textarea',
      rows: '2',
      textContent: vehicle?.notes || ''
    });

    const cancelBtn = el('button', { type: 'button', className: 'btn', textContent: 'Cancelar' });
    const submitBtn = el('button', { type: 'submit', className: 'btn btn-primary', textContent: 'Guardar' });

    const form = el('form', { novalidate: true }, [
      el('div', { className: 'form-grid' }, [
        makeField('v-alias', 'alias', 'Alias (máx. 20) *', aliasInput, 'alias'),
        makeField('v-brand', 'brand', 'Marca *', el('div', {}, [brandInput, brandDatalist]), 'brand'),
        makeField('v-model', 'model', 'Modelo *', el('div', {}, [modelInput, modelDatalist]), 'model'),
        makeField('v-year', 'year', 'Año *', yearInput, 'year'),
        makeField('v-plate', 'plate', 'Placa (XXX-XXX) *', plateInput, 'plate'),
        makeField('v-type', 'type', 'Tipo *', typeSelect, null),
        makeField('v-fuel', 'fuelType', 'Combustible *', fuelSelect, null),
        makeField('v-odo', 'odometer', `Odómetro actual (${this.prefs.distanceUnit}) *`, odoInput, 'odometer')
      ]),
      el('div', { className: 'form-field', style: { marginTop: '0.85rem' } }, [
        el('label', { for: 'v-notes', textContent: 'Notas (opcional)' }),
        notesArea
      ]),
      el('div', { className: 'view-actions', style: { justifyContent: 'flex-end', marginTop: '1rem' } }, [
        cancelBtn,
        submitBtn
      ])
    ]);

    this.activeModal?.destroy();
    this.activeModal = new Modal({
      title: isEdit ? `Editar vehículo: ${vehicle.alias}` : 'Agregar vehículo',
      contentNode: form,
      onMount: (_dialog, modalRef) => {
        const syncModels = () => {
          clearNode(modelDatalist);
          const models = BRAND_MODELS[brandInput.value.trim()] || [];
          models.forEach((m) => modelDatalist.appendChild(el('option', { value: m })));
        };
        brandInput.addEventListener('input', syncModels);
        syncModels();

        cancelBtn.addEventListener('click', () => modalRef.close());

        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          Object.values(errMap).forEach((sp) => (sp.textContent = ''));

          const raw = {
            alias: aliasInput.value,
            brand: brandInput.value,
            model: modelInput.value,
            year: yearInput.value,
            plate: normalizePlateInput(plateInput.value),
            type: typeSelect.value,
            fuelType: fuelSelect.value,
            odometer: odoInput.value,
            notes: notesArea.value,
            active: vehicle ? vehicle.active !== false : true
          };

          const check = validateVehicle(raw, this.vehicles, vehicle, this.prefs.distanceUnit);
          if (!check.isValid) {
            Object.entries(check.errors).forEach(([field, msg]) => {
              if (errMap[field]) errMap[field].textContent = msg;
            });
            return;
          }

          submitBtn.disabled = true;
          try {
            if (isEdit) {
              await Repository.updateVehicle(vehicle.id, check.normalized);
              this.toast.show('Vehículo actualizado.', 'success');
            } else {
              await Repository.createVehicle(check.normalized);
              this.toast.show('Vehículo registrado.', 'success');
            }
            modalRef.close();
            await this.loadData();
          } catch (err) {
            this.toast.show(err.message || 'No se pudo guardar el vehículo.', 'danger');
            submitBtn.disabled = false;
          }
        });
      }
    });
    this.activeModal.open();
  }

  async handleToggleArchive(vehicle) {
    const nextActive = vehicle.active === false;
    try {
      await Repository.updateVehicle(vehicle.id, { active: nextActive });
      this.toast.show(nextActive ? 'Vehículo reactivado.' : 'Vehículo archivado.', 'success');
      await this.loadData();
    } catch (err) {
      this.toast.show(err.message || 'No se pudo cambiar el estado.', 'danger');
    }
  }

  async handleDeleteVehicle(vehicle) {
    const vid = Number(vehicle.id);
    const sCount = this.services.filter((s) => Number(s.vehicleId) === vid).length;
    const pCount = this.parts.filter((p) => Number(p.vehicleId) === vid).length;
    const fCount = this.fuelLogs.filter((f) => Number(f.vehicleId) === vid).length;

    const ok = await ConfirmDialog.ask({
      title: `Eliminar "${vehicle.alias}"`,
      message: `Se eliminará el vehículo junto con ${sCount} servicio(s), ${pCount} repuesto(s) y ${fCount} carga(s) de combustible asociados. Esta acción no se puede deshacer.`,
      confirmText: 'Eliminar en cascada',
      danger: true
    });

    if (!ok) return;
    try {
      await Repository.deleteVehicleCascade(vid);
      this.toast.show('Vehículo y registros asociados eliminados.', 'success');
      await this.loadData();
    } catch (err) {
      this.toast.show(err.message || 'Error al eliminar vehículo.', 'danger');
    }
  }

  destroy() {
    this.destroyed = true;
    this.activeModal?.destroy();
    this.filterBar?.destroy();
    this.cardInstances.forEach((c) => c.destroy());
    this.subComponent?.destroy();
  }
}