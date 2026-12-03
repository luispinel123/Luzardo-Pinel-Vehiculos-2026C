import { PART_CATEGORIES } from '../../data/catalog.js';
import { Repository } from '../../domain/repository.js';
import { getAssociatedPartServiceMap } from '../../domain/calculations.js';
import { formatMoney, nowIsoLocal, roundMoney } from '../../domain/formatters.js';
import { validatePart } from '../../domain/validators.js';
import { clearNode, el } from '../common/dom.js';
import { LoadingState } from '../common/LoadingState.js';
import { ErrorState } from '../common/ErrorState.js';

export class PartDetailView {
  constructor({ container, params, router, toast }) {
    this.container = container;
    this.params = params;
    this.router = router;
    this.toast = toast;
    this.vehicles = [];
    this.services = [];
    this.part = null;
    this.subComponent = null;
    this.destroyed = false;
  }

  async mount() {
    this.prefs = Repository.getPreferences();
    clearNode(this.container);
    this.container.appendChild(new LoadingState('Cargando repuesto...').render());

    try {
      const { vehicles, services, parts } = await Repository.loadAllData();
      if (this.destroyed) return;
      this.vehicles = vehicles;
      this.services = services;

      if (this.params.id) {
        const pid = Number(this.params.id);
        this.part = parts.find((p) => Number(p.id) === pid) || null;
        if (!this.part) {
          throw new Error(`No existe ningún repuesto con ID #${pid}.`);
        }
      }

      this.renderView();
    } catch (err) {
      if (this.destroyed) return;
      const errComp = new ErrorState({ title: 'Error en repuesto', message: err.message });
      this.subComponent = errComp;
      clearNode(this.container);
      this.container.appendChild(errComp.render());
    }
  }

  renderView() {
    const isEdit = Boolean(this.part);
    const ownerMap = getAssociatedPartServiceMap(this.services);
    const linkedService = this.part ? ownerMap.get(Number(this.part.id)) : null;
    const today = nowIsoLocal().slice(0, 10);

    const backBtn = el('button', { type: 'button', className: 'btn', textContent: '← Volver' });
    backBtn.addEventListener('click', () => this.router.goBack('#parts'));

    const header = el('div', { className: 'view-header' }, [
      el('div', { className: 'view-actions' }, [
        backBtn,
        el('h1', { className: 'view-title', textContent: isEdit ? this.part.name : 'Nuevo repuesto' })
      ])
    ]);

    const nodesToMount = [header];

    if (linkedService) {
      nodesToMount.push(
        el('div', { className: 'card', style: { marginBottom: '1rem' } }, [
          'Asociado al ',
          el('a', { href: `#service/${linkedService.id}`, textContent: `Servicio #${linkedService.id}` }),
          ' · ',
          el('strong', { textContent: 'Importe: ' }),
          formatMoney(this.part.totalCost, this.prefs.currency, this.prefs.dateFormat)
        ])
      );
    }

    const errMap = {};
    const makeF = (id, lbl, ctrl, key) => {
      const sp = el('span', { className: 'field-error' });
      if (key) errMap[key] = sp;
      return el('div', { className: 'form-field' }, [el('label', { for: id, textContent: lbl }), ctrl, sp]);
    };

    const nameInp = el('input', {
      id: 'p-name',
      name: 'name',
      type: 'text',
      className: 'input',
      maxlength: '60',
      value: this.part?.name || ''
    });

    const vehSel = el('select', { id: 'p-vehicle', name: 'vehicleId', className: 'select' }, [
      el('option', { value: '', textContent: 'Sin vehículo asignado' }),
      ...this.vehicles.map((v) =>
        el('option', { value: v.id, selected: Number(this.part?.vehicleId) === Number(v.id), textContent: v.alias })
      )
    ]);

    const catSel = el(
      'select',
      { id: 'p-cat', name: 'category', className: 'select' },
      PART_CATEGORIES.map((c) => el('option', { value: c, selected: this.part?.category === c, textContent: c }))
    );

    const statusOptions = linkedService ? ['Asociado'] : ['Disponible', 'Pendiente'];
    const currentStatus = linkedService
      ? 'Asociado'
      : (this.part?.status === 'Pendiente' ? 'Pendiente' : 'Disponible');

    const statusSel = el(
      'select',
      { id: 'p-status', name: 'status', className: 'select', disabled: Boolean(linkedService) },
      statusOptions.map((st) => el('option', { value: st, selected: currentStatus === st, textContent: st }))
    );

    const dateInp = el('input', {
      id: 'p-date',
      name: 'date',
      type: 'date',
      className: 'input',
      value: (this.part?.date || today).slice(0, 10)
    });

    const codeInp = el('input', {
      id: 'p-code',
      name: 'brandOrCode',
      type: 'text',
      className: 'input',
      value: this.part?.brandOrCode || ''
    });

    const qtyInp = el('input', {
      id: 'p-qty',
      name: 'quantity',
      type: 'number',
      min: '1',
      className: 'input',
      value: this.part?.quantity ?? 1
    });

    const unitInp = el('input', {
      id: 'p-unit',
      name: 'unitCost',
      type: 'number',
      step: '0.01',
      min: '0',
      className: 'input',
      value: this.part?.unitCost ?? 0
    });

    const totalInp = el('input', {
      id: 'p-total',
      name: 'totalCost',
      type: 'number',
      step: '0.01',
      min: '0',
      className: 'input',
      value: this.part?.totalCost ?? 0
    });

    const supInp = el('input', {
      id: 'p-supplier',
      name: 'supplier',
      type: 'text',
      className: 'input',
      value: this.part?.supplier || ''
    });

    const notesArea = el('textarea', {
      id: 'p-notes',
      name: 'notes',
      className: 'textarea',
      rows: '2',
      textContent: this.part?.notes || ''
    });

    const saveBtn = el('button', { type: 'submit', className: 'btn btn-primary', textContent: 'Guardar repuesto' });

    const form = el('form', { className: 'card', novalidate: true }, [
      el('div', { className: 'form-grid' }, [
        makeF('p-name', 'Nombre *', nameInp, 'name'),
        makeF('p-vehicle', 'Vehículo (opcional)', vehSel, null),
        makeF('p-cat', 'Categoría *', catSel, null),
        makeF('p-status', 'Estado *', statusSel, null),
        makeF('p-date', 'Fecha *', dateInp, 'date'),
        makeF('p-code', 'Marca / Número de parte (opcional)', codeInp, null),
        makeF('p-qty', 'Cantidad *', qtyInp, 'quantity'),
        makeF('p-unit', 'Costo unitario *', unitInp, 'unitCost'),
        makeF('p-total', 'Costo total (editable)', totalInp, 'totalCost'),
        makeF('p-supplier', 'Proveedor (opcional)', supInp, null)
      ]),
      el('div', { className: 'form-field', style: { marginTop: '0.75rem' } }, [
        el('label', { for: 'p-notes', textContent: 'Notas (opcional)' }),
        notesArea
      ]),
      el('div', { className: 'view-actions', style: { justifyContent: 'flex-end', marginTop: '1.1rem' } }, [saveBtn])
    ]);

    let totalEdited = isEdit;
    const autoTotal = () => {
      if (totalEdited) return;
      totalInp.value = String(roundMoney(Number(qtyInp.value || 0) * Number(unitInp.value || 0)));
    };
    qtyInp.addEventListener('input', autoTotal);
    unitInp.addEventListener('input', autoTotal);
    totalInp.addEventListener('input', () => {
      totalEdited = true;
    });
    if (!isEdit) autoTotal();

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      Object.values(errMap).forEach((sp) => (sp.textContent = ''));

      const check = validatePart({
        vehicleId: vehSel.value || null,
        date: dateInp.value,
        name: nameInp.value,
        category: catSel.value,
        status: statusSel.value,
        brandOrCode: codeInp.value,
        quantity: Number(qtyInp.value),
        unitCost: Number(unitInp.value),
        totalCost: totalInp.value,
        supplier: supInp.value,
        notes: notesArea.value
      });

      if (!check.isValid) {
        Object.entries(check.errors).forEach(([k, msg]) => {
          if (errMap[k]) errMap[k].textContent = msg;
        });
        return;
      }

      saveBtn.disabled = true;
      try {
        await Repository.savePart(check.normalized, this.part?.id || null, null);
        this.toast.show('Repuesto guardado.', 'success');
        this.router.navigate('#parts');
      } catch (err) {
        this.toast.show(err.message || 'No se pudo guardar el repuesto.', 'danger');
        saveBtn.disabled = false;
      }
    });

    nodesToMount.push(form);
    clearNode(this.container);
    this.container.append(...nodesToMount);
  }

  destroy() {
    this.destroyed = true;
    this.subComponent?.destroy();
  }
}