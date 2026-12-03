import { SERVICE_CATEGORIES } from '../../data/catalog.js';
import { Repository } from '../../domain/repository.js';
import {
  computeDashboardSummary,
  computeFuelEfficiencySeries,
  getPeriodRange,
  getServiceTotalCost
} from '../../domain/calculations.js';
import {
  formatDateTime,
  formatDistance,
  formatMoney,
  kmToDisplay,
  roundMoney
} from '../../domain/formatters.js';
import { clearNode, el } from '../common/dom.js';
import { LoadingState } from '../common/LoadingState.js';
import { EmptyState } from '../common/EmptyState.js';
import { ErrorState } from '../common/ErrorState.js';
import { ChartCard } from '../common/ChartCard.js';

export class DashboardView {
  constructor({ container }) {
    this.container = container;
    this.data = null;
    this.filters = null;
    this.chartCards = [];
    this.subComponent = null;
    this.destroyed = false;
  }

  async mount() {
    this.prefs = Repository.getPreferences();
    this.filters = Repository.getDashboardFilters();
    clearNode(this.container);
    this.container.appendChild(new LoadingState('Cargando resumen...').render());
    await this.loadAndRender();
  }

  async loadAndRender() {
    try {
      this.data = await Repository.loadAllData();
      if (this.destroyed) return;
      this.renderDashboard();
    } catch (err) {
      if (this.destroyed) return;
      const errComp = new ErrorState({
        title: 'Error al cargar el Resumen',
        message: err.message,
        onRetry: () => this.loadAndRender()
      });
      this.subComponent = errComp;
      clearNode(this.container);
      this.container.appendChild(errComp.render());
    }
  }

  destroyCharts() {
    this.chartCards.forEach((c) => c.destroy());
    this.chartCards = [];
  }

  renderDashboard() {
    this.destroyCharts();
    this.subComponent?.destroy();

    const { vehicles, services, parts, fuelLogs } = this.data;

    if (vehicles.length === 0) {
      const empty = new EmptyState({
        title: 'Bienvenido al Control de Mantenimiento Vehicular',
        description: 'Aún no has registrado ningún vehículo. Agrega el primero para ver gastos, rendimiento y gráficos.',
        actionLabel: 'Agregar vehículo',
        actionHref: '#vehicles'
      });
      this.subComponent = empty;
      clearNode(this.container);
      this.container.append(
        el('h1', { className: 'view-title', style: { marginBottom: '1rem' }, textContent: 'Resumen' }),
        empty.render()
      );
      return;
    }

    const period = getPeriodRange(this.filters.periodType, this.filters.customStart, this.filters.customEnd);
    const summary = computeDashboardSummary({
      vehicles,
      services,
      parts,
      fuelLogs,
      period,
      vehicleId: this.filters.vehicleId
    });

    const pSel = el('select', { id: 'dash-period', className: 'select' }, [
      el('option', { value: 'month', selected: this.filters.periodType === 'month', textContent: 'Mes en curso' }),
      el('option', { value: 'quarter', selected: this.filters.periodType === 'quarter', textContent: 'Trimestre calendario' }),
      el('option', { value: 'year', selected: this.filters.periodType === 'year', textContent: 'Año' }),
      el('option', { value: 'custom', selected: this.filters.periodType === 'custom', textContent: 'Rango personalizado' })
    ]);

    const vSel = el('select', { id: 'dash-vehicle', className: 'select' }, [
      el('option', { value: 'all', selected: this.filters.vehicleId === 'all', textContent: 'Todos los vehículos' }),
      ...vehicles.map((v) =>
        el('option', { value: v.id, selected: String(v.id) === String(this.filters.vehicleId), textContent: v.alias })
      )
    ]);

    const sInp = el('input', {
      id: 'dash-start',
      type: 'date',
      className: 'input',
      value: this.filters.customStart || '',
      disabled: this.filters.periodType !== 'custom'
    });

    const eInp = el('input', {
      id: 'dash-end',
      type: 'date',
      className: 'input',
      value: this.filters.customEnd || '',
      disabled: this.filters.periodType !== 'custom'
    });

    const commit = () => {
      this.filters = {
        periodType: pSel.value,
        vehicleId: vSel.value,
        customStart: sInp.value,
        customEnd: eInp.value
      };
      Repository.saveDashboardFilters(this.filters);
      this.renderDashboard();
    };

    pSel.addEventListener('change', () => {
      sInp.disabled = pSel.value !== 'custom';
      eInp.disabled = pSel.value !== 'custom';
      if (pSel.value !== 'custom') commit();
    });
    vSel.addEventListener('change', commit);
    sInp.addEventListener('change', commit);
    eInp.addEventListener('change', commit);

    const filterCard = el('section', { className: 'card', style: { marginBottom: '1.15rem' }, 'aria-label': 'Filtros del resumen' }, [
      el('div', { className: 'form-grid' }, [
        el('div', { className: 'form-field' }, [el('label', { for: 'dash-period', textContent: 'Período' }), pSel]),
        el('div', { className: 'form-field' }, [el('label', { for: 'dash-vehicle', textContent: 'Vehículo' }), vSel]),
        el('div', { className: 'form-field' }, [el('label', { for: 'dash-start', textContent: 'Desde' }), sInp]),
        el('div', { className: 'form-field' }, [el('label', { for: 'dash-end', textContent: 'Hasta' }), eInp])
      ])
    ]);

    const makeKpi = (label, value, sub) =>
      el('div', { className: 'card' }, [
        el('div', { className: 'kpi-label', textContent: label }),
        el('div', { className: 'kpi-value', textContent: value }),
        el('div', { className: 'kpi-sub', textContent: sub })
      ]);

    const kpis = el('section', { className: 'grid-kpis' }, [
      makeKpi(
        'Gasto total',
        formatMoney(summary.totalSpend, this.prefs.currency, this.prefs.dateFormat),
        `Mantenimiento: ${formatMoney(summary.maintenanceCost, this.prefs.currency, this.prefs.dateFormat)} · Reparación: ${formatMoney(summary.repairCost, this.prefs.currency, this.prefs.dateFormat)}`
      ),
      makeKpi(
        'Gasto en combustible',
        formatMoney(summary.fuelCost, this.prefs.currency, this.prefs.dateFormat),
        `Repuestos en servicios (informativo): ${formatMoney(summary.associatedPartsCost, this.prefs.currency, this.prefs.dateFormat)}`
      ),
      makeKpi(
        'Kilómetros recorridos',
        summary.kmTraveled !== null ? formatDistance(summary.kmTraveled, this.prefs.distanceUnit, this.prefs.dateFormat) : '—',
        `Costo / distancia: ${
          summary.costPerKm !== null
            ? `${formatMoney(summary.costPerKm / (this.prefs.distanceUnit === 'mi' ? 0.621371 : 1), this.prefs.currency, this.prefs.dateFormat)}/${this.prefs.distanceUnit}`
            : '—'
        }`
      ),
      makeKpi(
        'Repuestos sin asociar',
        formatMoney(summary.pendingPartsCost, this.prefs.currency, this.prefs.dateFormat),
        `Mayor gasto: ${summary.topVehicle ? `${summary.topVehicle.vehicle.alias} (${formatMoney(summary.topVehicle.spend, this.prefs.currency, this.prefs.dateFormat)})` : '—'}`
      )
    ]);

    const rateLabel = this.prefs.distanceUnit === 'mi' ? 'L/mi' : 'L/km';
    this.chartCards = [
      new ChartCard({ id: 'G-01', title: 'Gasto mensual por tipo', subtitle: 'Mantenimiento, reparación y combustible', emptyMessage: 'Sin gastos en el período.' }),
      new ChartCard({ id: 'G-02', title: 'Distribución por categoría', subtitle: 'Servicios completados por categoría', emptyMessage: 'Sin servicios completados en el período.' }),
      new ChartCard({ id: 'G-03', title: `Rendimiento (${rateLabel})`, subtitle: 'Evolución registrada por carga', emptyMessage: 'Sin lecturas de rendimiento registradas.' }),
      new ChartCard({ id: 'G-04', title: 'Costo por kilómetro', subtitle: 'Evolución mensual', emptyMessage: 'Sin lecturas suficientes en meses del período.' }),
      new ChartCard({ id: 'G-05', title: 'Comparativa entre vehículos', subtitle: 'Gasto total y cantidad de servicios', emptyMessage: 'Sin datos por vehículo en el período.' })
    ];

    const chartsGrid = el('section', { className: 'grid-charts' }, this.chartCards.map((c) => c.render()));

    const vMap = new Map(vehicles.map((v) => [Number(v.id), v]));
    const recentSection = el('section', { className: 'card' }, [
      el('h2', { style: { marginTop: '0', fontSize: '1.15rem' }, textContent: 'Últimos 5 registros' })
    ]);

    if (summary.recentItems.length === 0) {
      recentSection.appendChild(el('p', { style: { color: 'var(--text-secondary)' }, textContent: 'No hay registros recientes.' }));
    } else {
      const cols = ['Fecha', 'Vehículo', 'Detalle', 'Odómetro', 'Estado', 'Importe'];
      const thead = el('thead', {}, [el('tr', {}, cols.map((c) => el('th', { textContent: c })))]);
      const tbody = el(
        'tbody',
        {},
        summary.recentItems.map((r) => {
          const veh = vMap.get(Number(r.vehicleId));
          return el('tr', {}, [
            el('td', { dataset: { label: 'Fecha' }, textContent: formatDateTime(r.date, this.prefs.dateFormat) }),
            el('td', { dataset: { label: 'Vehículo' }, textContent: veh?.alias || '—' }),
            el('td', { dataset: { label: 'Detalle' }, textContent: r.title }),
            el('td', { dataset: { label: 'Odómetro' }, textContent: formatDistance(r.odometer, this.prefs.distanceUnit, this.prefs.dateFormat) }),
            el('td', { dataset: { label: 'Estado' } }, [
              el('span', {
                className: `badge ${r.status === 'pending' ? 'badge-warning' : 'badge-success'}`,
                textContent: r.status === 'pending' ? 'Pendiente' : 'Completado'
              })
            ]),
            el('td', { dataset: { label: 'Importe' }, textContent: formatMoney(r.amount, this.prefs.currency, this.prefs.dateFormat) })
          ]);
        })
      );
      recentSection.appendChild(el('div', { className: 'table-wrap' }, [el('table', { className: 'data-table' }, [thead, tbody])]));
    }

    clearNode(this.container);
    this.container.append(
      el('div', { className: 'view-header' }, [el('h1', { className: 'view-title', textContent: 'Resumen' })]),
      filterCard,
      kpis,
      chartsGrid,
      recentSection
    );

    this.mountCharts(summary, period);
  }

  mountCharts(summary, period) {
    const { vehicles, services, parts, fuelLogs } = this.data;
    const partsMap = new Map(parts.map((p) => [Number(p.id), p]));
    const matchesVeh = (x) => this.filters.vehicleId === 'all' || Number(x.vehicleId) === Number(this.filters.vehicleId);
    const inPeriod = (x) => x.date >= period.start && x.date <= period.end;

    const months = [];
    const startDate = new Date(period.start.slice(0, 10) + 'T00:00');
    const endDate = new Date(period.end.slice(0, 10) + 'T00:00');
    const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
    while (cursor <= endDate) {
      months.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`);
      cursor.setMonth(cursor.getMonth() + 1);
    }

    const maintByM = months.map((ym) =>
      roundMoney(
        services
          .filter((s) => matchesVeh(s) && s.status === 'completed' && s.type !== 'repair' && s.date.startsWith(ym))
          .reduce((a, s) => a + getServiceTotalCost(s, partsMap), 0)
      )
    );
    const repByM = months.map((ym) =>
      roundMoney(
        services
          .filter((s) => matchesVeh(s) && s.status === 'completed' && s.type === 'repair' && s.date.startsWith(ym))
          .reduce((a, s) => a + getServiceTotalCost(s, partsMap), 0)
      )
    );
    const fuelByM = months.map((ym) =>
      roundMoney(
        fuelLogs
          .filter((f) => matchesVeh(f) && f.date.startsWith(ym))
          .reduce((a, f) => a + Number(f.totalCost || 0), 0)
      )
    );

    const cfg01 = [...maintByM, ...repByM, ...fuelByM].some((n) => n > 0)
      ? {
          type: 'bar',
          data: {
            labels: months,
            datasets: [
              { label: 'Mantenimiento', data: maintByM, backgroundColor: '#0f4c81' },
              { label: 'Reparación', data: repByM, backgroundColor: '#b42318' },
              { label: 'Combustible', data: fuelByM, backgroundColor: '#1b7a43' }
            ]
          },
          options: { responsive: true, maintainAspectRatio: false, scales: { x: { stacked: true }, y: { stacked: true } } }
        }
      : null;

    const catTotals = SERVICE_CATEGORIES.map((cat) =>
      roundMoney(
        services
          .filter((s) => matchesVeh(s) && inPeriod(s) && s.status === 'completed' && s.category === cat)
          .reduce((a, s) => a + getServiceTotalCost(s, partsMap), 0)
      )
    );
    const cfg02 = catTotals.some((n) => n > 0)
      ? {
          type: 'doughnut',
          data: {
            labels: SERVICE_CATEGORIES,
            datasets: [{ data: catTotals, backgroundColor: ['#0f4c81', '#1b7a43', '#b45309', '#3730a3', '#0e7490', '#6b21a8', '#b91c1c', '#475569'] }]
          },
          options: { responsive: true, maintainAspectRatio: false }
        }
      : null;

    const filteredFuel = fuelLogs.filter(matchesVeh);
    const pts = computeFuelEfficiencySeries(filteredFuel);
    const rateLabel = this.prefs.distanceUnit === 'mi' ? 'L/mi' : 'L/km';
    const cfg03 =
      pts.length > 0
        ? {
            type: 'line',
            data: {
              labels: pts.map((p) => p.date.slice(0, 10)),
              datasets: [
                {
                  label: rateLabel,
                  data: pts.map((p) =>
                    Number((this.prefs.distanceUnit === 'mi' ? p.litersPerKm * 1.609344 : p.litersPerKm).toFixed(3))
                  ),
                  borderColor: '#0f4c81',
                  tension: 0.25
                }
              ]
            },
            options: { responsive: true, maintainAspectRatio: false }
          }
        : null;

    const allReadings = [
      ...services.filter((s) => matchesVeh(s) && s.status === 'completed').map((s) => ({ date: s.date, odo: Number(s.odometer || 0) })),
      ...fuelLogs.filter(matchesVeh).map((f) => ({ date: f.date, odo: Number(f.odometer || 0) }))
    ].sort((a, b) => a.date.localeCompare(b.date));

    const g04Labels = [];
    const g04Values = [];
    months.forEach((ym, idx) => {
      const mStart = `${ym}-01T00:00`;
      const mEnd = `${ym}-31T23:59`;
      const prior = allReadings.filter((r) => r.date < mStart);
      const inM = allReadings.filter((r) => r.date >= mStart && r.date <= mEnd);
      if (prior.length > 0 && inM.length > 0) {
        const kmDiff = inM[inM.length - 1].odo - prior[prior.length - 1].odo;
        const mSpend = maintByM[idx] + repByM[idx] + fuelByM[idx];
        if (kmDiff > 0) {
          const distUnit = this.prefs.distanceUnit === 'mi' ? kmToDisplay(kmDiff, 'mi') : kmDiff;
          if (distUnit > 0) {
            g04Labels.push(ym);
            g04Values.push(roundMoney(mSpend / distUnit));
          }
        }
      }
    });
    const cfg04 =
      g04Labels.length > 0
        ? {
            type: 'line',
            data: {
              labels: g04Labels,
              datasets: [{ label: `Costo / ${this.prefs.distanceUnit}`, data: g04Values, borderColor: '#b45309', tension: 0.25 }]
            },
            options: { responsive: true, maintainAspectRatio: false }
          }
        : null;

    const cfg05 = summary.spendByVehicle.some((x) => x.spend > 0 || x.serviceCount > 0)
      ? {
          type: 'bar',
          data: {
            labels: summary.spendByVehicle.map((x) => x.vehicle.alias),
            datasets: [
              { label: 'Gasto total', data: summary.spendByVehicle.map((x) => x.spend), backgroundColor: '#0f4c81' },
              { label: 'Servicios', data: summary.spendByVehicle.map((x) => x.serviceCount), backgroundColor: '#1b7a43' }
            ]
          },
          options: { responsive: true, maintainAspectRatio: false }
        }
      : null;

    const configs = [cfg01, cfg02, cfg03, cfg04, cfg05];
    this.chartCards.forEach((card, i) => card.mount(configs[i]));
  }

  destroy() {
    this.destroyed = true;
    this.subComponent?.destroy();
    this.destroyCharts();
  }
}