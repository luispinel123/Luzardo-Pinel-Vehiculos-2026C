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
    this.searchText = '';
    this.bodySlot = null;
    this.chartCards = [];
    this.subComponent = null;
    this.destroyed = false;
  }

  async mount() {
    this.prefs = Repository.getPreferences();
    this.filters = Repository.getDashboardFilters();
    this.searchText = '';
    clearNode(this.container);
    this.container.appendChild(new LoadingState('Cargando resumen...').render());
    await this.loadAndRender();
  }

  async loadAndRender() {
    try {
      this.data = await Repository.loadAllData();
      if (this.destroyed) return;
      this.renderView();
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

  formatVehicleOptionLabel(v) {
    return v.plate ? `${v.alias} (${v.plate})` : v.alias;
  }

  findVehicleBySearch(query, vehicles) {
    const q = String(query || '').trim().toLowerCase();
    if (!q) return null;
    return (
      vehicles.find((v) => this.formatVehicleOptionLabel(v).toLowerCase() === q) ||
      vehicles.find((v) => String(v.alias || '').toLowerCase() === q) ||
      vehicles.find((v) => String(v.plate || '').toLowerCase() === q) ||
      vehicles.find((v) =>
        `${v.alias || ''} ${v.plate || ''} ${v.brand || ''} ${v.model || ''}`.toLowerCase().includes(q)
      ) ||
      null
    );
  }

  resolveEffectiveRange() {
    const startVal = (this.filters.customStart || '').trim();
    const endVal = (this.filters.customEnd || '').trim();

    if (this.filters.periodType === 'custom' || startVal || endVal) {
      return {
        start: startVal ? (startVal.length === 10 ? `${startVal}T00:00` : startVal) : '0000-01-01T00:00',
        end: endVal ? (endVal.length === 10 ? `${endVal}T23:59` : endVal) : '9999-12-31T23:59'
      };
    }

    return getPeriodRange(this.filters.periodType, startVal, endVal);
  }

  renderView() {
    this.destroyCharts();
    this.subComponent?.destroy();

    const { vehicles } = this.data;

    if (vehicles.length === 0) {
      const empty = new EmptyState({
        title: 'Bienvenido a UB CARS',
        description: 'Aún no has registrado ningún vehículo. Agrega el primero para ver gastos, rendimiento y gráficos.',
        actionLabel: 'Agregar vehículo',
        actionHref: '#vehicles'
      });
      this.subComponent = empty;
      clearNode(this.container);
      this.container.append(
        el('div', { className: 'view-header' }, [el('h1', { className: 'view-title', textContent: 'Resumen' })]),
        empty.render()
      );
      return;
    }

    const pSel = el('select', { id: 'dash-period', className: 'select' }, [
      el('option', { value: 'month', selected: this.filters.periodType === 'month', textContent: 'Mes en curso' }),
      el('option', { value: 'quarter', selected: this.filters.periodType === 'quarter', textContent: 'Trimestre calendario' }),
      el('option', { value: 'year', selected: this.filters.periodType === 'year', textContent: 'Año' }),
      el('option', { value: 'custom', selected: this.filters.periodType === 'custom', textContent: 'Rango personalizado' })
    ]);

    const vSel = el('select', { id: 'dash-vehicle', className: 'select' }, [
      el('option', { value: 'all', selected: String(this.filters.vehicleId) === 'all', textContent: 'Todos los vehículos' }),
      ...vehicles.map((v) =>
        el('option', {
          value: String(v.id),
          selected: String(v.id) === String(this.filters.vehicleId),
          textContent: this.formatVehicleOptionLabel(v)
        })
      )
    ]);

    const sInp = el('input', {
      id: 'dash-start',
      type: 'date',
      className: 'input',
      value: this.filters.customStart || ''
    });

    const eInp = el('input', {
      id: 'dash-end',
      type: 'date',
      className: 'input',
      value: this.filters.customEnd || ''
    });

    const vehDatalist = el(
      'datalist',
      { id: 'dash-vehicle-suggestions' },
      vehicles.map((v) => el('option', { value: this.formatVehicleOptionLabel(v) }))
    );

    const searchInp = el('input', {
      id: 'dash-search',
      type: 'text',
      className: 'input',
      list: 'dash-vehicle-suggestions',
      value: this.searchText,
      placeholder: 'Buscar vehículo por alias, placa o modelo...',
      autocomplete: 'off'
    });

    const clearFiltersBtn = el('button', {
      type: 'button',
      className: 'btn btn-sm',
      textContent: 'Limpiar filtros'
    });

    const saveAndUpdate = () => {
      this.filters = {
        periodType: pSel.value,
        vehicleId: vSel.value,
        customStart: sInp.value,
        customEnd: eInp.value
      };
      Repository.saveDashboardFilters(this.filters);
      this.renderSections();
    };

    pSel.addEventListener('change', () => {
      if (pSel.value !== 'custom') {
        sInp.value = '';
        eInp.value = '';
      }
      saveAndUpdate();
    });

    const handleDateChange = () => {
      if (sInp.value || eInp.value) {
        pSel.value = 'custom';
      }
      saveAndUpdate();
    };

    sInp.addEventListener('change', handleDateChange);
    eInp.addEventListener('change', handleDateChange);

    vSel.addEventListener('change', () => {
      if (vSel.value === 'all') {
        this.searchText = '';
        searchInp.value = '';
      } else {
        const chosen = vehicles.find((v) => String(v.id) === String(vSel.value));
        this.searchText = chosen ? this.formatVehicleOptionLabel(chosen) : '';
        searchInp.value = this.searchText;
      }
      saveAndUpdate();
    });

    searchInp.addEventListener('input', () => {
      this.searchText = searchInp.value;
      const trimmed = this.searchText.trim();
      if (!trimmed) {
        this.filters.vehicleId = 'all';
        vSel.value = 'all';
        Repository.saveDashboardFilters(this.filters);
        this.renderSections();
        return;
      }

      const match = this.findVehicleBySearch(trimmed, vehicles);
      if (match) {
        this.filters.vehicleId = String(match.id);
        vSel.value = String(match.id);
        Repository.saveDashboardFilters(this.filters);
      }
      this.renderSections();
    });

    clearFiltersBtn.addEventListener('click', () => {
      this.searchText = '';
      searchInp.value = '';
      pSel.value = 'month';
      vSel.value = 'all';
      sInp.value = '';
      eInp.value = '';
      saveAndUpdate();
    });

    const filterCard = el('section', { className: 'card', style: { marginBottom: '1.15rem' }, 'aria-label': 'Filtros del resumen' }, [
      el('div', { className: 'form-grid' }, [
        el('div', { className: 'form-field' }, [el('label', { for: 'dash-period', textContent: 'Período' }), pSel]),
        el('div', { className: 'form-field' }, [el('label', { for: 'dash-vehicle', textContent: 'Vehículo' }), vSel]),
        el('div', { className: 'form-field' }, [el('label', { for: 'dash-start', textContent: 'Desde' }), sInp]),
        el('div', { className: 'form-field' }, [el('label', { for: 'dash-end', textContent: 'Hasta' }), eInp]),
        el('div', { className: 'form-field' }, [
          el('label', { for: 'dash-search', textContent: 'Buscador' }),
          searchInp,
          vehDatalist
        ])
      ]),
      el('div', { className: 'view-actions', style: { justifyContent: 'flex-end', marginTop: '0.75rem' } }, [clearFiltersBtn])
    ]);

    this.bodySlot = el('div', {});
    clearNode(this.container);
    this.container.append(
      el('div', { className: 'view-header' }, [el('h1', { className: 'view-title', textContent: 'Resumen' })]),
      filterCard,
      this.bodySlot
    );

    this.renderSections();
  }

  renderSections() {
    this.destroyCharts();
    this.subComponent?.destroy();
    if (!this.bodySlot) return;
    clearNode(this.bodySlot);

    const { vehicles, services, parts, fuelLogs } = this.data;
    const trimmedQuery = this.searchText.trim();
    let effectiveVehicleId = this.filters.vehicleId;

    if (trimmedQuery) {
      const matched = this.findVehicleBySearch(trimmedQuery, vehicles);
      if (!matched) {
        const empty = new EmptyState({
          title: 'Vehículo no encontrado',
          description: `No se encontró ningún vehículo registrado con "${trimmedQuery}".`,
          actionLabel: 'Mostrar todos',
          onAction: () => {
            this.searchText = '';
            this.filters.vehicleId = 'all';
            Repository.saveDashboardFilters(this.filters);
            this.renderView();
          }
        });
        this.subComponent = empty;
        this.bodySlot.appendChild(empty.render());
        return;
      }
      effectiveVehicleId = String(matched.id);
    }

    const selectedVehicle =
      effectiveVehicleId !== 'all'
        ? vehicles.find((v) => String(v.id) === String(effectiveVehicleId)) || null
        : null;

    const period = this.resolveEffectiveRange();
    const summary = computeDashboardSummary({
      vehicles,
      services,
      parts,
      fuelLogs,
      period,
      vehicleId: effectiveVehicleId
    });

    const nodes = [];

    if (selectedVehicle) {
      nodes.push(
        el('section', { className: 'card', style: { marginBottom: '1.15rem' } }, [
          el('h2', { style: { margin: '0 0 0.4rem', fontSize: '1.1rem' }, textContent: `Vehículo seleccionado: ${selectedVehicle.alias}` }),
          el('p', { style: { margin: '0', color: 'var(--text-secondary)', fontSize: '0.9rem' } }, [
            `${selectedVehicle.brand} ${selectedVehicle.model} (${selectedVehicle.year}) · Placa: ${selectedVehicle.plate || '—'} · Odómetro: ${formatDistance(selectedVehicle.odometer, this.prefs.distanceUnit, this.prefs.dateFormat)} · Combustible: ${selectedVehicle.fuelType}`
          ])
        ])
      );
    }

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

    nodes.push(kpis);

    const rateLabel = this.prefs.distanceUnit === 'mi' ? 'L/mi' : 'L/km';
    this.chartCards = [
      new ChartCard({ id: 'G-01', title: 'Gasto mensual por tipo', subtitle: 'Mantenimiento, reparación y combustible', emptyMessage: 'Sin gastos en el período.' }),
      new ChartCard({ id: 'G-02', title: 'Distribución por categoría', subtitle: 'Servicios completados por categoría', emptyMessage: 'Sin servicios completados en el período.' }),
      new ChartCard({ id: 'G-03', title: `Rendimiento (${rateLabel})`, subtitle: 'Evolución registrada por carga', emptyMessage: 'Sin lecturas de rendimiento registradas.' }),
      new ChartCard({ id: 'G-04', title: 'Costo por kilómetro', subtitle: 'Evolución mensual', emptyMessage: 'Sin lecturas suficientes en meses del período.' }),
      new ChartCard({ id: 'G-05', title: 'Comparativa entre vehículos', subtitle: 'Gasto total y cantidad de servicios', emptyMessage: 'Sin datos por vehículo en el período.' })
    ];

    nodes.push(el('section', { className: 'grid-charts' }, this.chartCards.map((c) => c.render())));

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

    nodes.push(recentSection);
    this.bodySlot.append(...nodes);
    this.mountCharts(summary, period, effectiveVehicleId);
  }

  mountCharts(summary, period, vehicleId) {
    const { services, parts, fuelLogs } = this.data;
    const partsMap = new Map(parts.map((p) => [Number(p.id), p]));
    const matchesVeh = (x) => vehicleId === 'all' || Number(x.vehicleId) === Number(vehicleId);
    const inPeriod = (x) => x.date >= period.start && x.date <= period.end;

    const months = [];
    const rawStart = period.start.slice(0, 10);
    const rawEnd = period.end.slice(0, 10);
    const startDate = new Date((rawStart === '0000-01-01' ? '2020-01-01' : rawStart) + 'T00:00');
    const endDate = new Date((rawEnd === '9999-12-31' ? new Date().toISOString().slice(0, 10) : rawEnd) + 'T00:00');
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