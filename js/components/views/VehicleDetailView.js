import { VEHICLE_IMAGES } from '../../data/catalog.js';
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
import { ErrorState } from '../common/ErrorState.js';

export class VehicleDetailView {
  constructor({ container, params, router }) {
    this.container = container;
    this.params = params;
    this.router = router;
    this.subComponent = null;
    this.destroyed = false;
  }

  async mount() {
    this.prefs = Repository.getPreferences();
    clearNode(this.container);
    this.container.appendChild(new LoadingState('Cargando ficha del vehículo...').render());

    try {
      const id = Number(this.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        throw new Error('Identificador de vehículo inválido.');
      }

      const { vehicles, services, parts, fuelLogs } = await Repository.loadAllData();
      if (this.destroyed) return;

      const vehicle = vehicles.find((v) => Number(v.id) === id);
      if (!vehicle) {
        throw new Error(`No existe ningún vehículo con ID #${id}.`);
      }

      const partsMap = new Map(parts.map((p) => [Number(p.id), p]));
      const vServices = services.filter((s) => Number(s.vehicleId) === id).sort(sortByDateDesc);
      const vFuel = fuelLogs.filter((f) => Number(f.vehicleId) === id).sort(sortByDateDesc);

      const completedServicesCost = roundMoney(
        vServices
          .filter((s) => s.status === 'completed')
          .reduce((acc, s) => acc + getServiceTotalCost(s, partsMap), 0)
      );
      const fuelCost = roundMoney(vFuel.reduce((acc, f) => acc + Number(f.totalCost || 0), 0));
      const totalSpend = roundMoney(completedServicesCost + fuelCost);

      const timeline = [
        ...vServices.map((s) => ({
          kind: 'Servicio',
          date: s.date,
          createdAt: s.createdAt,
          title: s.description || (s.type === 'repair' ? 'Reparación' : 'Mantenimiento'),
          odo: s.odometer,
          status: s.status === 'pending' ? 'Pendiente' : 'Completado',
          cost: s.status === 'completed' ? getServiceTotalCost(s, partsMap) : 0
        })),
        ...vFuel.map((f) => ({
          kind: 'Combustible',
          date: f.date,
          createdAt: f.createdAt,
          title: f.station ? `Carga — ${f.station}` : 'Carga de combustible',
          odo: f.odometer,
          status: f.fullTank ? 'Tanque lleno' : 'Parcial',
          cost: roundMoney(f.totalCost || 0)
        }))
      ].sort(sortByDateDesc);

      const backBtn = el('button', { type: 'button', className: 'btn', textContent: '← Volver' });
      backBtn.addEventListener('click', () => this.router.goBack('#vehicles'));

      const header = el('div', { className: 'view-header' }, [
        el('div', { className: 'view-actions' }, [
          backBtn,
          el('h1', { className: 'view-title', textContent: vehicle.alias })
        ]),
        el('div', { className: 'view-actions' }, [
          el('a', { href: '#service/new', className: 'btn btn-primary', textContent: 'Nuevo servicio' }),
          el('a', { href: '#fuel', className: 'btn', textContent: 'Registrar combustible' })
        ])
      ]);

      const infoCol = el('div', {}, [
        el('p', { style: { margin: '0 0 0.35rem' } }, [
          el('strong', { textContent: 'Marca / Modelo: ' }),
          `${vehicle.brand} ${vehicle.model} (${vehicle.year})`
        ]),
        el('p', { style: { margin: '0 0 0.35rem' } }, [
          el('strong', { textContent: 'Tipo y combustible: ' }),
          `${vehicle.type} · ${vehicle.fuelType}`
        ]),
        el('p', { style: { margin: '0 0 0.35rem' } }, [
          el('strong', { textContent: 'Odómetro actual: ' }),
          formatDistance(vehicle.odometer, this.prefs.distanceUnit, this.prefs.dateFormat)
        ]),
        el('p', { style: { margin: '0 0 0.35rem' } }, [
          el('strong', { textContent: 'Placa: ' }),
          vehicle.plate || 'No registrada'
        ]),
        el('p', { style: { margin: '0' } }, [
          el('strong', { textContent: 'Estado: ' }),
          el('span', {
            className: `badge ${vehicle.active !== false ? 'badge-success' : 'badge-warning'}`,
            textContent: vehicle.active !== false ? 'Activo' : 'Archivado'
          })
        ])
      ]);

      if (vehicle.notes) {
        infoCol.appendChild(
          el('p', { style: { margin: '0.5rem 0 0', color: 'var(--text-secondary)' } }, [
            el('strong', { textContent: 'Notas: ' }),
            vehicle.notes
          ])
        );
      }

      const summaryCard = el('section', { className: 'card', style: { marginBottom: '1.25rem' } }, [
        el('div', { className: 'form-grid' }, [
          el('div', {}, [
            el('img', {
              className: 'vehicle-thumb',
              src: VEHICLE_IMAGES[vehicle.type] || './assets/vehicles/sedan.svg',
              alt: `Vehículo ${vehicle.alias}`
            })
          ]),
          infoCol
        ])
      ]);

      const makeKpi = (label, value, sub = '') => {
        const nodes = [
          el('div', { className: 'kpi-label', textContent: label }),
          el('div', { className: 'kpi-value', textContent: value })
        ];
        if (sub) nodes.push(el('div', { className: 'kpi-sub', textContent: sub }));
        return el('div', { className: 'card' }, nodes);
      };

      const kpis = el('section', { className: 'grid-kpis' }, [
        makeKpi('Gasto acumulado', formatMoney(totalSpend, this.prefs.currency, this.prefs.dateFormat)),
        makeKpi(
          'Servicios completados',
          formatMoney(completedServicesCost, this.prefs.currency, this.prefs.dateFormat),
          `${vServices.length} servicio(s) en total`
        ),
        makeKpi(
          'Combustible',
          formatMoney(fuelCost, this.prefs.currency, this.prefs.dateFormat),
          `${vFuel.length} carga(s) registrada(s)`
        )
      ]);

      const historySection = el('section', { className: 'card' }, [
        el('h2', { style: { marginTop: '0', fontSize: '1.15rem' }, textContent: 'Historial del vehículo' })
      ]);

      if (timeline.length === 0) {
        historySection.appendChild(
          el('p', { style: { color: 'var(--text-secondary)' }, textContent: 'Este vehículo aún no tiene movimientos registrados.' })
        );
      } else {
        const headers = ['Fecha', 'Tipo', 'Detalle', 'Odómetro', 'Estado', 'Costo'];
        const thead = el('thead', {}, [el('tr', {}, headers.map((h) => el('th', { textContent: h })))]);
        const tbody = el(
          'tbody',
          {},
          timeline.map((item) =>
            el('tr', {}, [
              el('td', { dataset: { label: 'Fecha' }, textContent: formatDateTime(item.date, this.prefs.dateFormat) }),
              el('td', { dataset: { label: 'Tipo' } }, [
                el('span', {
                  className: `badge ${item.kind === 'Servicio' ? 'badge-info' : 'badge-success'}`,
                  textContent: item.kind
                })
              ]),
              el('td', { dataset: { label: 'Detalle' }, textContent: item.title }),
              el('td', { dataset: { label: 'Odómetro' }, textContent: formatDistance(item.odo, this.prefs.distanceUnit, this.prefs.dateFormat) }),
              el('td', { dataset: { label: 'Estado' }, textContent: item.status }),
              el('td', { dataset: { label: 'Costo' }, textContent: formatMoney(item.cost, this.prefs.currency, this.prefs.dateFormat) })
            ])
          )
        );
        historySection.appendChild(el('div', { className: 'table-wrap' }, [el('table', { className: 'data-table' }, [thead, tbody])]));
      }

      clearNode(this.container);
      this.container.append(header, summaryCard, kpis, historySection);
    } catch (err) {
      if (this.destroyed) return;
      const errComp = new ErrorState({ title: 'No se pudo mostrar la ficha', message: err.message });
      this.subComponent = errComp;
      clearNode(this.container);
      this.container.appendChild(errComp.render());
    }
  }

  destroy() {
    this.destroyed = true;
    this.subComponent?.destroy();
  }
}