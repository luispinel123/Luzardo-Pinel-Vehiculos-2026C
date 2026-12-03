import { roundMoney } from './formatters.js';

export function sortByDateDesc(a, b) {
  const dateDiff = String(b.date || '').localeCompare(String(a.date || ''));
  if (dateDiff !== 0) return dateDiff;
  return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
}

export function getServicePartsCost(service, partsMap) {
  if (service.status !== 'completed') return 0;
  const ids = Array.isArray(service.partIds) ? service.partIds : [];
  const uniqueIds = [...new Set(ids)];
  let sum = 0;
  for (const id of uniqueIds) {
    const part = partsMap.get(Number(id));
    if (part) {
      sum += Number(part.totalCost || 0);
    }
  }
  return roundMoney(sum);
}

export function getServiceTotalCost(service, partsMap) {
  const tasksSum = (Array.isArray(service.tasks) ? service.tasks : []).reduce(
    (acc, t) => acc + Number(t.cost || 0),
    0
  );
  const labor = Number(service.laborCost || 0);
  const partsSum = service.status === 'completed' ? getServicePartsCost(service, partsMap) : 0;
  return roundMoney(tasksSum + labor + partsSum);
}

export function computeMonotonicOdometer(vehicle, services, fuelLogs) {
  let maxOdo = Number(vehicle.odometer || 0);
  for (const s of services) {
    if (Number(s.vehicleId) === Number(vehicle.id)) {
      maxOdo = Math.max(maxOdo, Number(s.odometer || 0));
    }
  }
  for (const f of fuelLogs) {
    if (Number(f.vehicleId) === Number(vehicle.id)) {
      maxOdo = Math.max(maxOdo, Number(f.odometer || 0));
    }
  }
  return maxOdo;
}

export function getAssociatedPartServiceMap(services) {
  const map = new Map();
  for (const s of services) {
    for (const partId of s.partIds || []) {
      map.set(Number(partId), s);
    }
  }
  return map;
}

export function getEffectiveLitersPerKm(fuelLog) {
  if (
    fuelLog.litersPerKm !== null &&
    fuelLog.litersPerKm !== undefined &&
    Number.isFinite(Number(fuelLog.litersPerKm)) &&
    Number(fuelLog.litersPerKm) > 0
  ) {
    return Number(fuelLog.litersPerKm);
  }
  return null;
}

export function computeFuelEfficiencySeries(vehicleLogs) {
  const sorted = [...vehicleLogs].sort((a, b) => {
    const d = String(a.date || '').localeCompare(String(b.date || ''));
    if (d !== 0) return d;
    return Number(a.odometer || 0) - Number(b.odometer || 0);
  });

  const points = [];
  for (const log of sorted) {
    const manual = getEffectiveLitersPerKm(log);
    if (manual !== null) {
      points.push({
        logId: log.id,
        date: log.date,
        litersPerKm: manual
      });
    }
  }
  return points;
}

export function getPeriodRange(periodType, customStart = '', customEnd = '', refDate = new Date()) {
  const y = refDate.getFullYear();
  const m = refDate.getMonth();
  const pad = (n) => String(n).padStart(2, '0');

  if (periodType === 'quarter') {
    const qStartMonth = Math.floor(m / 3) * 3;
    const endLastDay = new Date(y, qStartMonth + 3, 0).getDate();
    return {
      start: `${y}-${pad(qStartMonth + 1)}-01T00:00`,
      end: `${y}-${pad(qStartMonth + 3)}-${pad(endLastDay)}T23:59`
    };
  }

  if (periodType === 'year') {
    return {
      start: `${y}-01-01T00:00`,
      end: `${y}-12-31T23:59`
    };
  }

  if (periodType === 'custom' && customStart && customEnd) {
    return {
      start: customStart.length === 10 ? `${customStart}T00:00` : customStart,
      end: customEnd.length === 10 ? `${customEnd}T23:59` : customEnd
    };
  }

  const lastDay = new Date(y, m + 1, 0).getDate();
  return {
    start: `${y}-${pad(m + 1)}-01T00:00`,
    end: `${y}-${pad(m + 1)}-${pad(lastDay)}T23:59`
  };
}

function getVehicleDistanceForPeriod(vehicle, services, fuelLogs, period) {
  const vid = Number(vehicle.id);
  const readings = [];

  for (const s of services) {
    if (Number(s.vehicleId) === vid && s.status === 'completed') {
      readings.push({ date: s.date, odo: Number(s.odometer || 0) });
    }
  }
  for (const f of fuelLogs) {
    if (Number(f.vehicleId) === vid) {
      readings.push({ date: f.date, odo: Number(f.odometer || 0) });
    }
  }

  readings.sort((a, b) => a.date.localeCompare(b.date));

  const priorReadings = readings.filter((r) => r.date < period.start);
  const periodReadings = readings.filter((r) => r.date >= period.start && r.date <= period.end);

  if (priorReadings.length > 0 && periodReadings.length > 0) {
    const startOdo = priorReadings[priorReadings.length - 1].odo;
    const endOdo = periodReadings[periodReadings.length - 1].odo;
    if (endOdo > startOdo) return endOdo - startOdo;
  }

  if (periodReadings.length >= 2) {
    const odos = periodReadings.map((r) => r.odo);
    const diff = Math.max(...odos) - Math.min(...odos);
    if (diff > 0) return diff;
  }

  return Number(vehicle.odometer || 0);
}

export function computeDashboardSummary({ vehicles, services, parts, fuelLogs, period, vehicleId = 'all' }) {
  const partsMap = new Map(parts.map((p) => [Number(p.id), p]));
  const associatedMap = getAssociatedPartServiceMap(services);
  const matchesVeh = (item) => vehicleId === 'all' || Number(item.vehicleId) === Number(vehicleId);
  const inPeriod = (item) => item.date >= period.start && item.date <= period.end;

  const periodServices = services.filter((s) => matchesVeh(s) && inPeriod(s) && s.status === 'completed');
  const periodFuel = fuelLogs.filter((f) => matchesVeh(f) && inPeriod(f));

  let maintenanceCost = 0;
  let repairCost = 0;
  let associatedPartsCost = 0;

  for (const s of periodServices) {
    const total = getServiceTotalCost(s, partsMap);
    const pCost = getServicePartsCost(s, partsMap);
    associatedPartsCost += pCost;
    if (s.type === 'repair') repairCost += total;
    else maintenanceCost += total;
  }

  const fuelCost = fuelLogs.length
    ? periodFuel.reduce((acc, f) => acc + Number(f.totalCost || 0), 0)
    : 0;

  const totalSpend = roundMoney(maintenanceCost + repairCost + fuelCost);

  const pendingPartsCost = roundMoney(
    parts
      .filter((p) => !associatedMap.has(Number(p.id)) && (vehicleId === 'all' || Number(p.vehicleId) === Number(vehicleId)))
      .reduce((acc, p) => acc + Number(p.totalCost || 0), 0)
  );

  const targetVehicles =
    vehicleId === 'all'
      ? vehicles
      : vehicles.filter((v) => Number(v.id) === Number(vehicleId));

  const kmTraveled = targetVehicles.reduce(
    (sum, v) => sum + getVehicleDistanceForPeriod(v, services, fuelLogs, period),
    0
  );

  const costPerKm = kmTraveled && kmTraveled > 0 ? totalSpend / kmTraveled : null;

  const spendByVehicle = vehicles.map((v) => {
    const vServ = services.filter((s) => Number(s.vehicleId) === Number(v.id) && inPeriod(s) && s.status === 'completed');
    const vFuel = fuelLogs.filter((f) => Number(f.vehicleId) === Number(v.id) && inPeriod(f));
    const vSpend = roundMoney(
      vServ.reduce((a, s) => a + getServiceTotalCost(s, partsMap), 0) +
        vFuel.reduce((a, f) => a + Number(f.totalCost || 0), 0)
    );
    return { vehicle: v, spend: vSpend, serviceCount: vServ.length };
  });

  spendByVehicle.sort((a, b) => {
    if (b.spend !== a.spend) return b.spend - a.spend;
    return String(a.vehicle.alias).localeCompare(String(b.vehicle.alias), 'es');
  });

  const topVehicle = spendByVehicle.length > 0 && spendByVehicle[0].spend > 0 ? spendByVehicle[0] : null;

  const recentItems = [
    ...services.filter(matchesVeh).map((s) => ({
      kind: 'service',
      id: s.id,
      date: s.date,
      createdAt: s.createdAt,
      vehicleId: s.vehicleId,
      odometer: s.odometer,
      status: s.status,
      type: s.type,
      title: s.description || (s.type === 'repair' ? 'Reparación' : 'Mantenimiento'),
      amount: s.status === 'completed' ? getServiceTotalCost(s, partsMap) : 0
    })),
    ...fuelLogs.filter(matchesVeh).map((f) => ({
      kind: 'fuel',
      id: f.id,
      date: f.date,
      createdAt: f.createdAt,
      vehicleId: f.vehicleId,
      odometer: f.odometer,
      status: 'completed',
      title: f.station ? `Carga — ${f.station}` : 'Carga de combustible',
      amount: roundMoney(f.totalCost || 0)
    }))
  ]
    .sort(sortByDateDesc)
    .slice(0, 5);

  return {
    totalSpend,
    maintenanceCost: roundMoney(maintenanceCost),
    repairCost: roundMoney(repairCost),
    fuelCost: roundMoney(fuelCost),
    associatedPartsCost: roundMoney(associatedPartsCost),
    pendingPartsCost,
    kmTraveled,
    costPerKm,
    topVehicle,
    spendByVehicle,
    recentItems
  };
}