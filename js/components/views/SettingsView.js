import { Repository } from '../../domain/repository.js';
import { buildBackupPayload, restoreBackupAtomic, validateBackupData } from '../../domain/backup.js';
import { nowIsoLocal } from '../../domain/formatters.js';
import { clearNode, el } from '../common/dom.js';
import { LoadingState } from '../common/LoadingState.js';
import { ErrorState } from '../common/ErrorState.js';
import { ConfirmDialog } from '../common/ConfirmDialog.js';

export class SettingsView {
  constructor({ container, toast, onThemeChange, pwa }) {
    this.container = container;
    this.toast = toast;
    this.onThemeChange = onThemeChange;
    this.pwa = pwa;
    this.subComponent = null;
    this.destroyed = false;
  }

  async mount() {
    this.prefs = Repository.getPreferences();
    clearNode(this.container);
    this.container.appendChild(new LoadingState('Cargando ajustes...').render());
    try {
      await Repository.loadAllData();
      if (this.destroyed) return;
      const estimate = navigator.storage?.estimate ? await navigator.storage.estimate() : null;
      this.renderView(estimate);
    } catch (err) {
      if (this.destroyed) return;
      const errComp = new ErrorState({
        title: 'Error al cargar ajustes',
        message: err.message,
        onRetry: () => this.mount()
      });
      this.subComponent = errComp;
      clearNode(this.container);
      this.container.appendChild(errComp.render());
    }
  }

  renderView(estimate) {
    const usedMb = estimate?.usage ? (estimate.usage / (1024 * 1024)).toFixed(2) : '0.00';
    const quotaMb = estimate?.quota ? (estimate.quota / (1024 * 1024)).toFixed(0) : 'N/D';
    const reg = this.pwa?.getSwRegistration?.();

    const themeSel = el('select', { id: 'p-theme', name: 'theme', className: 'select' }, [
      el('option', { value: 'light', selected: this.prefs.theme === 'light', textContent: 'Claro' }),
      el('option', { value: 'dark', selected: this.prefs.theme === 'dark', textContent: 'Oscuro' })
    ]);

    const unitSel = el('select', { id: 'p-unit', name: 'distanceUnit', className: 'select' }, [
      el('option', { value: 'km', selected: this.prefs.distanceUnit === 'km', textContent: 'Kilómetros (km)' }),
      el('option', { value: 'mi', selected: this.prefs.distanceUnit === 'mi', textContent: 'Millas (mi)' })
    ]);

    const currencyFixed = el('input', {
      id: 'p-currency',
      type: 'text',
      className: 'input',
      value: 'USD (Dólares)',
      disabled: true
    });

    const prefsSaveBtn = el('button', { type: 'submit', className: 'btn btn-primary', textContent: 'Guardar preferencias' });

    const prefsForm = el('form', { className: 'card', style: { marginBottom: '1.25rem' } }, [
      el('h2', { style: { marginTop: '0', fontSize: '1.15rem' }, textContent: 'Preferencias' }),
      el('div', { className: 'form-grid' }, [
        el('div', { className: 'form-field' }, [el('label', { for: 'p-theme', textContent: 'Tema' }), themeSel]),
        el('div', { className: 'form-field' }, [el('label', { for: 'p-unit', textContent: 'Unidad de distancia' }), unitSel]),
        el('div', { className: 'form-field' }, [el('label', { for: 'p-currency', textContent: 'Moneda' }), currencyFixed])
      ]),
      el('div', { className: 'view-actions', style: { justifyContent: 'flex-end', marginTop: '1rem' } }, [prefsSaveBtn])
    ]);

    prefsForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      this.prefs = Repository.savePreferences({
        theme: themeSel.value,
        distanceUnit: unitSel.value,
        currency: 'USD',
        dateFormat: 'es-VE'
      });
      this.onThemeChange?.();
      this.toast.show('Preferencias guardadas.', 'success');
      await this.mount();
    });

    const exportBtn = el('button', { type: 'button', className: 'btn btn-primary', textContent: 'Exportar respaldo (.json)' });
    exportBtn.addEventListener('click', async () => {
      try {
        const all = await Repository.loadAllData();
        const payload = buildBackupPayload({ ...all, preferences: this.prefs });
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = el('a', { href: url, download: `respaldo-vehiculos-${nowIsoLocal().slice(0, 10)}.json` });
        a.click();
        URL.revokeObjectURL(url);
        this.toast.show('Respaldo exportado.', 'success');
      } catch (err) {
        this.toast.show(err.message || 'Error al exportar.', 'danger');
      }
    });

    const fileInput = el('input', {
      id: 'import-file-input',
      type: 'file',
      accept: 'application/json,.json',
      style: { display: 'none' }
    });
    const importLabel = el('label', { for: 'import-file-input', className: 'btn', textContent: 'Importar respaldo (.json)' });

    fileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      fileInput.value = '';
      if (!file) return;

      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const check = validateBackupData(parsed);
        if (!check.valid) {
          this.toast.show(`Respaldo inválido: ${check.errors[0]}`, 'danger');
          return;
        }

        const applyPrefs = parsed.preferences
          ? await ConfirmDialog.ask({
              title: 'Aplicar preferencias del respaldo',
              message: '¿Deseas reemplazar también tus preferencias actuales por las incluidas en el archivo?',
              confirmText: 'Sí, aplicar preferencias',
              danger: false
            })
          : false;

        const ok = await ConfirmDialog.ask({
          title: 'Confirmar importación de respaldo',
          message: `Se reemplazarán los datos actuales con ${check.summary.vehiclesCount} vehículo(s), ${check.summary.servicesCount} servicio(s), ${check.summary.partsCount} repuesto(s) y ${check.summary.fuelLogsCount} carga(s).`,
          confirmText: 'Restaurar respaldo',
          danger: true
        });
        if (!ok) return;

        await restoreBackupAtomic(parsed, applyPrefs);
        this.onThemeChange?.();
        this.toast.show('Respaldo restaurado correctamente.', 'success');
        await this.mount();
      } catch (err) {
        this.toast.show(err.message || 'No se pudo importar el respaldo.', 'danger');
      }
    });

    const persistBtn = el('button', { type: 'button', className: 'btn', textContent: 'Solicitar almacenamiento persistente' });
    persistBtn.addEventListener('click', async () => {
      if (!navigator.storage?.persist) {
        this.toast.show('Este navegador no soporta navigator.storage.persist().', 'info');
        return;
      }
      const granted = await navigator.storage.persist();
      this.toast.show(
        granted ? 'Persistencia de almacenamiento concedida.' : 'El navegador no concedió persistencia automática.',
        granted ? 'success' : 'warning'
      );
    });

    const seedBtn = el('button', { type: 'button', className: 'btn', textContent: 'Cargar datos de ejemplo' });
    seedBtn.addEventListener('click', async () => {
      try {
        const now = nowIsoLocal();
        const v1 = await Repository.createVehicle({
          alias: 'El Corolla',
          brand: 'Toyota',
          model: 'Corolla',
          year: 2021,
          plate: 'ABC-123',
          type: 'Sedán',
          fuelType: 'Gasolina',
          odometer: 42000,
          notes: 'Uso diario en ciudad',
          active: true
        });
        await Repository.saveService(
          {
            vehicleId: v1.id,
            type: 'maintenance',
            category: 'Fluidos',
            date: now,
            odometer: 42500,
            workshop: 'Taller Central',
            description: 'Cambio de aceite y filtro',
            tasks: [{ name: 'Aceite sintético 5W-30', cost: 45, notes: '' }],
            laborCost: 15,
            status: 'completed',
            notes: ''
          },
          null
        );
        await Repository.saveFuelLog(
          {
            vehicleId: v1.id,
            date: now,
            odometer: 42800,
            liters: 38,
            pricePerLiter: 0.5,
            totalCost: 19,
            litersPerKm: 0.085,
            station: 'E/S Principal',
            fullTank: true,
            notes: ''
          },
          null
        );
        this.toast.show('Datos de ejemplo cargados.', 'success');
        await this.mount();
      } catch (err) {
        this.toast.show(err.message || 'Error al cargar datos de ejemplo.', 'danger');
      }
    });

    const wipeBtn = el('button', { type: 'button', className: 'btn btn-danger', textContent: 'Eliminar todos los datos' });
    wipeBtn.addEventListener('click', async () => {
      const ok = await ConfirmDialog.ask({
        title: 'Eliminar todos los datos',
        message: 'Esta acción borrará permanentemente todos los vehículos, servicios, repuestos y cargas de combustible.',
        confirmText: 'Borrar todo',
        danger: true,
        requireText: 'ELIMINAR'
      });
      if (!ok) return;

      try {
        await Repository.clearAllData();
        this.toast.show('Todos los datos fueron eliminados.', 'success');
        await this.mount();
      } catch (err) {
        this.toast.show(err.message || 'No se pudieron eliminar los datos.', 'danger');
      }
    });

    const storageCard = el('section', { className: 'card', style: { marginBottom: '1.25rem' } }, [
      el('h2', { style: { marginTop: '0', fontSize: '1.15rem' }, textContent: 'Respaldo y almacenamiento' }),
      el('p', { style: { color: 'var(--text-secondary)', fontSize: '0.9rem' } }, [
        'Uso estimado del navegador: ',
        el('strong', { textContent: `${usedMb} MB` }),
        ' de ',
        el('strong', { textContent: `${quotaMb} MB` }),
        '.'
      ]),
      el('div', { className: 'view-actions', style: { marginBottom: '1rem' } }, [
        exportBtn,
        importLabel,
        fileInput,
        persistBtn,
        seedBtn
      ]),
      el('hr', { style: { border: 'none', borderTop: '1px solid var(--border-color)', margin: '1rem 0' } }),
      wipeBtn
    ]);

    const swStatus = reg ? (reg.active ? 'Activo' : 'Registrado') : 'No registrado / no disponible';
    const installBtn = el('button', { type: 'button', className: 'btn btn-sm', textContent: 'Instalar aplicación' });
    installBtn.addEventListener('click', async () => {
      const installed = await this.pwa?.installPrompt?.promptInstall?.();
      if (!installed) {
        this.toast.show('En iOS/Safari usa Compartir → Añadir a pantalla de inicio o revisa si ya está instalada.', 'info');
      }
    });

    const pwaCard = el('section', { className: 'card' }, [
      el('h2', { style: { marginTop: '0', fontSize: '1.15rem' }, textContent: 'Estado PWA' }),
      el('p', { style: { fontSize: '0.9rem', color: 'var(--text-secondary)' } }, [
        'Service Worker: ',
        el('strong', { textContent: swStatus })
      ]),
      el('div', { className: 'view-actions' }, [installBtn])
    ]);

    clearNode(this.container);
    this.container.append(
      el('div', { className: 'view-header' }, [el('h1', { className: 'view-title', textContent: 'Ajustes' })]),
      prefsForm,
      storageCard,
      pwaCard
    );
  }

  destroy() {
    this.destroyed = true;
    this.subComponent?.destroy();
  }
}