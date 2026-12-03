import { PART_CATEGORIES, SERVICE_CATEGORIES } from '../../data/catalog.js';
import { Repository } from '../../domain/repository.js';
import { getAssociatedPartServiceMap, getServiceTotalCost } from '../../domain/calculations.js';
import {
  formatDateTime,
  formatMoney,
  kmToDisplay,
  nowIsoLocal,
  roundMoney
} from '../../domain/formatters.js';
import { validatePart, validateService } from '../../domain/validators.js';
import { clearNode, el } from '../common/dom.js';
import { LoadingState } from '../common/LoadingState.js';
import { ErrorState } from '../common/ErrorState.js';
import { EmptyState } from '../common/EmptyState.js';
import { Modal } from '../common/Modal.js';
import { ConfirmDialog } from '../common/ConfirmDialog.js';

export class ServiceDetailView {
  constructor({ container, params, router, toast }) {
    this.container = container;
    this.params = params;
    this.router = router;
    this.toast = toast;
    this.vehicles = [];
    this.parts = [];
    this.allServices = [];
    this.service = null;
    this.tasksDraft = [];
    this.tasksListEl = null;
    this.activeModal = null;
    this.subComponent = null;
    this.destroyed = false;
  }

  async mount() {
    this.prefs = Repository.getPreferences();
    clearNode(this.container);
    this.container.appendChild(new LoadingState('Cargando servicio...').render());
    await this.loadState();
  }

  async loadState() {
    try {
      const { vehicles, services, parts } = await Repository.loadAllData();
      if (this.destroyed) return;
      this.vehicles = vehicles;
      this.allServices = services;
      this.parts = parts;

      if (this.params.id) {
        const sid = Number(this.params.id);
        this.service = services.find((s) => Number(s.id) === sid) || null;
        if (!this.service) {
          throw new Error(`No existe ningún servicio con ID #${sid}.`);
        }
        this.tasksDraft = (this.service.tasks || []).map((t) => ({ ...t }));
      } else {
        this.service = null;
        this.tasksDraft = [];
      }

      this.renderView();
    } catch (err) {
      if (this.destroyed) return;
      const errComp = new ErrorState({ title: 'Error en servicio', message: err.message });
      this.subComponent = errComp;
      clearNode(this.container);
      this.container.appendChild(errComp.render());
    }
  }

  renderView() {
    this.subComponent?.destroy();
    const isEdit = Boolean(this.service);
    const activeVehicles = this.vehicles.filter((v) => v.active !== false);
    const vehicleOptions = isEdit ? this.vehicles : activeVehicles;

    const defaultVehId = this.service?.vehicleId || vehicleOptions[0]?.id || '';
    const selectedVeh = this.vehicles.find((v) => Number(v.id) === Number(defaultVehId)) || vehicleOptions[0];
    const odoDisplay = this.service
      ? kmToDisplay(this.service.odometer, this.prefs.distanceUnit)
      : kmToDisplay(selectedVeh?.odometer || 0, this.prefs.distanceUnit);

    const backBtn = el('button', { type: 'button', className: 'btn', textContent: '← Volver' });
    backBtn.addEventListener('click', () => this.router.goBack('#services'));

    const headerChildren = [
      el('div', { className: 'view-actions' }, [
        backBtn,
        el('h1', { className: 'view-title', textContent: isEdit ? `Servicio #${this.service.id}` : 'Nuevo servicio' })
      ])
    ];
    if (isEdit) {
      headerChildren.push(
        el('span', {
          className: `badge ${this.service.status === 'pending' ? 'badge-warning' : 'badge-success'}`,
          textContent: this.service.status === 'pending' ? 'Pendiente' : 'Completado'
        })
      );
    }

    const errMap = {};
    const makeField = (id, labelText, controlEl, errKey) => {
      const errSpan = el('span', { className: 'field-error' });
      if (errKey) errMap[errKey] = errSpan;
      return el('div', { className: 'form-field' }, [
        el('label', { for: id, textContent: labelText }),
        controlEl,
        errSpan
      ]);
    };

    const vehSelect = el(
      'select',
      { id: 's-vehicle', name: 'vehicleId', className: 'select' },
      vehicleOptions.map((v) =>
        el('option', { value: v.id, selected: Number(v.id) === Number(defaultVehId), textContent: v.alias })
      )
    );

    const typeSelect = el('select', { id: 's-type', name: 'type', className: 'select' }, [
      el('option', { value: 'maintenance', selected: this.service?.type !== 'repair', textContent: 'Mantenimiento' }),
      el('option', { value: 'repair', selected: this.service?.type === 'repair', textContent: 'Reparación' })
    ]);

    const catSelect = el(
      'select',
      { id: 's-category', name: 'category', className: 'select' },
      SERVICE_CATEGORIES.map((c) => el('option', { value: c, selected: this.service?.category === c, textContent: c }))
    );

    const dateInput = el('input', {
      id: 's-date',
      name: 'date',
      type: 'datetime-local',
      className: 'input',
      autocomplete: 'off',
      value: this.service?.date || nowIsoLocal()
    });

    const odoInput = el('input', {
      id: 's-odo',
      name: 'odometer',
      type: 'number',
      step: 'any',
      className: 'input',
      autocomplete: 'off',
      value: odoDisplay
    });

    const statusSelect = el('select', { id: 's-status', name: 'status', className: 'select' }, [
      el('option', { value: 'completed', selected: this.service?.status !== 'pending', textContent: 'Completado' }),
      el('option', { value: 'pending', selected: this.service?.status === 'pending', textContent: 'Pendiente' })
    ]);

    const workshopInput = el('input', {
      id: 's-workshop',
      name: 'workshop',
      type: 'text',
      className: 'input',
      autocomplete: 'off',
      value: isEdit ? (this.service.workshop || '') : ''
    });

    const laborInput = el('input', {
      id: 's-labor',
      name: 'laborCost',
      type: 'number',
      step: '0.01',
      min: '0',
      className: 'input',
      autocomplete: 'off',
      value: this.service?.laborCost ?? 0
    });

    const descArea = el('textarea', {
      id: 's-desc',
      name: 'description',
      className: 'textarea',
      rows: '2',
      autocomplete: 'off',
      value: isEdit ? (this.service.description || '') : ''
    });

    const notesInput = el('input', {
      id: 's-notes',
      name: 'notes',
      type: 'text',
      className: 'input',
      autocomplete: 'off',
      value: isEdit ? (this.service.notes || '') : ''
    });

    const addTaskBtn = el('button', { type: 'button', className: 'btn btn-sm', textContent: '+ Agregar tarea' });
    this.tasksListEl = el('div', {});
    const tasksErr = el('span', { className: 'field-error' });
    errMap.tasks = tasksErr;

    addTaskBtn.addEventListener('click', () => {
      this.tasksDraft.push({ name: '', cost: 0, notes: '' });
      this.renderTasksEditor();
    });

    const saveBtn = el('button', { type: 'submit', className: 'btn btn-primary', textContent: 'Guardar servicio' });

    const leftSummary = el('div', {});
    if (isEdit) {
      const partsMap = new Map(this.parts.map((p) => [Number(p.id), p]));
      const totalCost = getServiceTotalCost(this.service, partsMap);
      leftSummary.appendChild(
        el('div', {}, [
          el('strong', { textContent: 'Costo total calculado: ' }),
          formatMoney(totalCost, this.prefs.currency, this.prefs.dateFormat)
        ])
      );
      if (this.service.completedAt) {
        leftSummary.appendChild(
          el('div', {
            className: 'kpi-sub',
            textContent: `Completado el ${formatDateTime(this.service.completedAt, this.prefs.dateFormat)}`
          })
        );
      }
    }

    const form = el('form', { className: 'card', style: { marginBottom: '1.25rem' }, novalidate: true }, [
      el('div', { className: 'form-grid' }, [
        makeField('s-vehicle', 'Vehículo *', vehSelect, 'vehicleId'),
        makeField('s-type', 'Tipo *', typeSelect, null),
        makeField('s-category', 'Categoría *', catSelect, null),
        makeField('s-date', 'Fecha y hora *', dateInput, 'date'),
        makeField('s-odo', `Odómetro (${this.prefs.distanceUnit}) *`, odoInput, 'odometer'),
        makeField('s-status', 'Estado', statusSelect, null),
        makeField('s-workshop', 'Taller (opcional)', workshopInput, null),
        makeField('s-labor', 'Mano de obra adicional (opcional)', laborInput, 'laborCost')
      ]),
      el('p', {
        style: { fontSize: '0.82rem', color: 'var(--warning)', margin: '0.75rem 0 0' },
        textContent: 'Aviso: registra la mano de obra en el campo correspondiente o dentro de las tareas, no en ambos.'
      }),
      el('div', { className: 'form-field', style: { marginTop: '0.75rem' } }, [
        el('label', { for: 's-desc', textContent: 'Descripción del trabajo o falla' }),
        descArea,
        errMap.content = el('span', { className: 'field-error' })
      ]),
      el('div', { className: 'form-field', style: { marginTop: '0.75rem' } }, [
        el('label', { for: 's-notes', textContent: 'Notas generales (opcional)' }),
        notesInput
      ]),
      el('hr', { style: { border: 'none', borderTop: '1px solid var(--border-color)', margin: '1rem 0' } }),
      el('div', { className: 'view-header', style: { marginBottom: '0.6rem' } }, [
        el('h2', { style: { margin: '0', fontSize: '1.1rem' }, textContent: 'Tareas realizadas' }),
        addTaskBtn
      ]),
      tasksErr,
      this.tasksListEl,
      el('div', { className: 'view-actions', style: { justifyContent: 'space-between', marginTop: '1.25rem' } }, [
        leftSummary,
        saveBtn
      ])
    ]);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      Object.values(errMap).forEach((sp) => (sp.textContent = ''));

      const veh = this.vehicles.find((v) => Number(v.id) === Number(vehSelect.value));
      const check = validateService(
        {
          vehicleId: vehSelect.value,
          type: typeSelect.value,
          category: catSelect.value,
          date: dateInput.value,
          odometer: odoInput.value,
          workshop: workshopInput.value,
          description: descArea.value,
          tasks: this.tasksDraft,
          laborCost: laborInput.value,
          status: statusSelect.value,
          notes: notesInput.value
        },
        veh,
        this.service,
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
        const saved = await Repository.saveService(check.normalized, this.service?.id || null);
        this.toast.show('Servicio guardado correctamente.', 'success');
        if (!this.service) {
          this.router.navigate(`#service/${saved.id}`);
        } else {
          await this.loadState();
        }
      } catch (err) {
        this.toast.show(err.message || 'No se pudo guardar el servicio.', 'danger');
        saveBtn.disabled = false;
      }
    });

    clearNode(this.container);
    this.container.append(el('div', { className: 'view-header' }, headerChildren), form);
    this.renderTasksEditor();

    if (isEdit) {
      this.container.appendChild(this.buildPartsSection());
    }
  }

  renderTasksEditor() {
    if (!this.tasksListEl) return;
    clearNode(this.tasksListEl);

    if (this.tasksDraft.length === 0) {
      this.tasksListEl.appendChild(
        el('p', {
          style: { color: 'var(--text-secondary)', fontSize: '0.88rem' },
          textContent: 'Sin tareas agregadas (puedes agregar tareas o indicar una descripción).'
        })
      );
      return;
    }

    this.tasksDraft.forEach((task, idx) => {
      const nameInp = el('input', {
        id: `t-name-${idx}`,
        type: 'text',
        className: 'input',
        value: task.name
      });
      nameInp.addEventListener('input', () => {
        this.tasksDraft[idx].name = nameInp.value;
      });

      const costInp = el('input', {
        id: `t-cost-${idx}`,
        type: 'number',
        step: '0.01',
        min: '0',
        className: 'input',
        value: task.cost ?? 0
      });
      costInp.addEventListener('input', () => {
        this.tasksDraft[idx].cost = costInp.value;
      });

      const notesInp = el('input', {
        id: `t-notes-${idx}`,
        type: 'text',
        className: 'input',
        value: task.notes || ''
      });
      notesInp.addEventListener('input', () => {
        this.tasksDraft[idx].notes = notesInp.value;
      });

      const remBtn = el('button', {
        type: 'button',
        className: 'btn btn-sm btn-danger',
        textContent: 'Quitar'
      });
      remBtn.addEventListener('click', () => {
        this.tasksDraft.splice(idx, 1);
        this.renderTasksEditor();
      });

      const row = el(
        'div',
        {
          className: 'form-grid',
          style: {
            marginBottom: '0.6rem',
            padding: '0.65rem',
            border: '1px solid var(--border-color)',
            borderRadius: 'var(--radius-sm)'
          }
        },
        [
          el('div', { className: 'form-field' }, [el('label', { for: `t-name-${idx}`, textContent: 'Tarea *' }), nameInp]),
          el('div', { className: 'form-field' }, [el('label', { for: `t-cost-${idx}`, textContent: 'Costo' }), costInp]),
          el('div', { className: 'form-field' }, [el('label', { for: `t-notes-${idx}`, textContent: 'Notas tarea' }), notesInp]),
          el('div', { className: 'form-field', style: { justifyContent: 'flex-end' } }, [remBtn])
        ]
      );

      this.tasksListEl.appendChild(row);
    });
  }

  buildPartsSection() {
    const partsMap = new Map(this.parts.map((p) => [Number(p.id), p]));
    const associatedParts = (this.service?.partIds || [])
      .map((pid) => partsMap.get(Number(pid)))
      .filter(Boolean);

    const section = el('section', { className: 'card' });

    if (associatedParts.length === 0) {
      const empty = new EmptyState({
        title: 'Este servicio no tiene repuestos asociados',
        description: 'Registra un repuesto nuevo en modal o asocia uno existente.',
        actionLabel: 'Registrar repuesto',
        onAction: () => this.openCreatePartModal()
      });
      this.subComponent = empty;
      section.appendChild(empty.render());
      return section;
    }

    const linkBtn = el('button', { type: 'button', className: 'btn btn-sm', textContent: 'Asociar repuesto existente' });
    linkBtn.addEventListener('click', () => this.openAttachExistingPartModal());

    const newBtn = el('button', { type: 'button', className: 'btn btn-sm btn-primary', textContent: 'Registrar repuesto' });
    newBtn.addEventListener('click', () => this.openCreatePartModal());

    section.appendChild(
      el('div', { className: 'view-header', style: { marginBottom: '0.75rem' } }, [
        el('h2', { style: { margin: '0', fontSize: '1.1rem' }, textContent: 'Repuestos utilizados' }),
        el('div', { className: 'view-actions' }, [linkBtn, newBtn])
      ])
    );

    const thead = el('thead', {}, [
      el('tr', {}, ['Nombre', 'Cantidad', 'Costo total', 'Acción'].map((h) => el('th', { textContent: h })))
    ]);

    const tbody = el(
      'tbody',
      {},
      associatedParts.map((p) => {
        const detachBtn = el('button', { type: 'button', className: 'btn btn-sm', textContent: 'Desasociar' });
        detachBtn.addEventListener('click', () => this.handleDetachPart(Number(p.id)));
        return el('tr', {}, [
          el('td', { dataset: { label: 'Nombre' }, textContent: p.name }),
          el('td', { dataset: { label: 'Cantidad' }, textContent: String(p.quantity) }),
          el('td', { dataset: { label: 'Costo total' }, textContent: formatMoney(p.totalCost, this.prefs.currency, this.prefs.dateFormat) }),
          el('td', { dataset: { label: 'Acción' } }, [detachBtn])
        ]);
      })
    );

    section.appendChild(el('div', { className: 'table-wrap' }, [el('table', { className: 'data-table' }, [thead, tbody])]));
    return section;
  }

  openCreatePartModal() {
    const today = nowIsoLocal().slice(0, 10);
    const errMap = {};
    const makeF = (id, lbl, ctrl, key) => {
      const sp = el('span', { className: 'field-error' });
      if (key) errMap[key] = sp;
      return el('div', { className: 'form-field' }, [el('label', { for: id, textContent: lbl }), ctrl, sp]);
    };

    const nameInp = el('input', { id: 'mp-name', name: 'name', type: 'text', className: 'input', maxlength: '60' });
    const catSel = el(
      'select',
      { id: 'mp-cat', name: 'category', className: 'select' },
      PART_CATEGORIES.map((c) => el('option', { value: c, textContent: c }))
    );
    const qtyInp = el('input', { id: 'mp-qty', name: 'quantity', type: 'number', min: '1', value: '1', className: 'input' });
    const unitInp = el('input', { id: 'mp-unit', name: 'unitCost', type: 'number', step: '0.01', min: '0', value: '0', className: 'input' });
    const totalInp = el('input', { id: 'mp-total', name: 'totalCost', type: 'number', step: '0.01', min: '0', className: 'input' });
    const dateInp = el('input', { id: 'mp-date', name: 'date', type: 'date', value: today, className: 'input' });

    const cancelBtn = el('button', { type: 'button', className: 'btn', textContent: 'Cancelar' });
    const saveBtn = el('button', { type: 'submit', className: 'btn btn-primary', textContent: 'Guardar y asociar' });

    const form = el('form', { novalidate: true }, [
      el('div', { className: 'form-grid' }, [
        makeF('mp-name', 'Nombre *', nameInp, 'name'),
        makeF('mp-cat', 'Categoría *', catSel, null),
        makeF('mp-qty', 'Cantidad *', qtyInp, 'quantity'),
        makeF('mp-unit', 'Costo unitario *', unitInp, 'unitCost'),
        makeF('mp-total', 'Costo total (editable)', totalInp, 'totalCost'),
        makeF('mp-date', 'Fecha *', dateInp, 'date')
      ]),
      el('div', { className: 'view-actions', style: { justifyContent: 'flex-end', marginTop: '1rem' } }, [cancelBtn, saveBtn])
    ]);

    this.activeModal?.destroy();
    this.activeModal = new Modal({
      title: 'Registrar repuesto para el servicio',
      contentNode: form,
      onMount: (_d, modalRef) => {
        let totalTouched = false;
        const recompute = () => {
          if (totalTouched) return;
          totalInp.value = String(roundMoney(Number(qtyInp.value || 0) * Number(unitInp.value || 0)));
        };
        qtyInp.addEventListener('input', recompute);
        unitInp.addEventListener('input', recompute);
        totalInp.addEventListener('input', () => {
          totalTouched = true;
        });
        recompute();
        cancelBtn.addEventListener('click', () => modalRef.close());

        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          Object.values(errMap).forEach((sp) => (sp.textContent = ''));
          const check = validatePart({
            vehicleId: this.service.vehicleId,
            date: dateInp.value,
            name: nameInp.value,
            category: catSel.value,
            status: 'Asociado',
            quantity: Number(qtyInp.value),
            unitCost: Number(unitInp.value),
            totalCost: totalInp.value
          });
          if (!check.isValid) {
            Object.entries(check.errors).forEach(([k, msg]) => {
              if (errMap[k]) errMap[k].textContent = msg;
            });
            return;
          }
          saveBtn.disabled = true;
          try {
            await Repository.savePart(check.normalized, null, this.service.id);
            this.toast.show('Repuesto registrado y asociado al servicio.', 'success');
            modalRef.close();
            await this.loadState();
          } catch (err) {
            this.toast.show(err.message || 'Error al registrar repuesto.', 'danger');
            saveBtn.disabled = false;
          }
        });
      }
    });
    this.activeModal.open();
  }

  openAttachExistingPartModal() {
    const ownerMap = getAssociatedPartServiceMap(this.allServices);
    const available = this.parts.filter((p) => {
      const owner = ownerMap.get(Number(p.id));
      const sameVehOrUnassigned = !p.vehicleId || Number(p.vehicleId) === Number(this.service.vehicleId);
      return !owner && sameVehOrUnassigned;
    });

    const bodyNode = el('div', {});
    if (available.length === 0) {
      bodyNode.appendChild(el('p', { textContent: 'No hay repuestos disponibles compatibles con este vehículo.' }));
    } else {
      const sel = el(
        'select',
        { id: 'sel-part-attach', className: 'select' },
        available.map((p) =>
          el('option', {
            value: p.id,
            textContent: `${p.name} (${p.status || 'Disponible'}) — ${formatMoney(p.totalCost, this.prefs.currency, this.prefs.dateFormat)}`
          })
        )
      );
      const confirmBtn = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Asociar' });
      bodyNode.append(
        el('div', { className: 'form-field' }, [
          el('label', { for: 'sel-part-attach', textContent: 'Selecciona un repuesto' }),
          sel
        ]),
        el('div', { className: 'view-actions', style: { justifyContent: 'flex-end', marginTop: '1rem' } }, [confirmBtn])
      );

      this.activeModal?.destroy();
      this.activeModal = new Modal({
        title: 'Asociar repuesto',
        contentNode: bodyNode,
        onMount: (_d, modalRef) => {
          confirmBtn.addEventListener('click', async () => {
            try {
              await Repository.attachPartToService(this.service.id, Number(sel.value));
              this.toast.show('Repuesto asociado.', 'success');
              modalRef.close();
              await this.loadState();
            } catch (err) {
              this.toast.show(err.message || 'No se pudo asociar el repuesto.', 'danger');
            }
          });
        }
      });
      this.activeModal.open();
      return;
    }

    this.activeModal?.destroy();
    this.activeModal = new Modal({ title: 'Asociar repuesto', contentNode: bodyNode });
    this.activeModal.open();
  }

  async handleDetachPart(partId) {
    const ok = await ConfirmDialog.ask({
      title: 'Desasociar repuesto',
      message: 'El repuesto pasará a estado Disponible y su importe dejará de sumar en este servicio.',
      confirmText: 'Desasociar',
      danger: false
    });
    if (!ok) return;
    try {
      await Repository.detachPartFromService(this.service.id, partId);
      this.toast.show('Repuesto desasociado.', 'success');
      await this.loadState();
    } catch (err) {
      this.toast.show(err.message || 'No se pudo desasociar.', 'danger');
    }
  }

  destroy() {
    this.destroyed = true;
    this.activeModal?.destroy();
    this.subComponent?.destroy();
  }
}