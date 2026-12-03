import { displayToKm, formatDistance, nowIsoLocal, roundMoney } from './formatters.js';

const MAX_ODOMETER = 9999999;
const PLATE_REGEX = /^[A-Z0-9]{3}-[A-Z0-9]{3}$/;

export function normalizePlateInput(rawPlate) {
  const clean = String(rawPlate ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  if (clean.length <= 3) return clean;
  return `${clean.slice(0, 3)}-${clean.slice(3)}`;
}

export function isValidPlateFormat(plate) {
  return PLATE_REGEX.test(String(plate ?? '').trim().toUpperCase());
}

function isTwoDecimalsOrLess(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return false;
  return Math.abs(num - roundMoney(num)) < 1e-9;
}

export function validateVehicle(input, existingVehicles = [], currentVehicle = null, unit = 'km') {
  const errors = {};
  const alias = String(input.alias ?? '').trim();
  const brand = String(input.brand ?? '').trim();
  const model = String(input.model ?? '').trim();
  const year = Number(input.year);
  const plate = String(input.plate ?? '').trim().toUpperCase();
  const rawOdo = Number(input.odometer);
  const odoKm = displayToKm(rawOdo, unit);
  const maxYear = new Date().getFullYear() + 1;

  if (!alias || alias.length > 20) {
    errors.alias = 'El alias es obligatorio y debe tener máximo 20 caracteres.';
  }
  if (!brand || brand.length > 40) {
    errors.brand = 'La marca es obligatoria y debe tener entre 1 y 40 caracteres.';
  }
  if (!model || model.length > 40) {
    errors.model = 'El modelo es obligatorio y debe tener entre 1 y 40 caracteres.';
  }
  if (!Number.isInteger(year) || year < 1950 || year > maxYear) {
    errors.year = `El año debe ser un entero entre 1950 y ${maxYear}.`;
  }

  if (!plate) {
    errors.plate = 'La placa es obligatoria con el formato XXX-XXX (letras y números).';
  } else if (!isValidPlateFormat(plate)) {
    errors.plate = 'La placa debe tener el formato XXX-XXX usando solo letras y números.';
  } else if (input.active !== false) {
    const duplicate = existingVehicles.find(
      (v) =>
        v.active !== false &&
        String(v.plate || '').toUpperCase() === plate &&
        (!currentVehicle || v.id !== currentVehicle.id)
    );
    if (duplicate) {
      errors.plate = `La placa ${plate} ya está en uso por el vehículo activo "${duplicate.alias}".`;
    }
  }

  if (Number.isNaN(rawOdo) || !Number.isInteger(odoKm) || odoKm < 0 || odoKm > MAX_ODOMETER) {
    errors.odometer = `El odómetro debe ser un entero entre 0 y ${formatDistance(MAX_ODOMETER, unit)}.`;
  } else if (currentVehicle && odoKm < Number(currentVehicle.odometer || 0)) {
    errors.odometer = `El odómetro no puede ser menor al actual (${formatDistance(currentVehicle.odometer, unit)}).`;
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    normalized: {
      alias,
      brand,
      model,
      year,
      plate,
      type: input.type,
      fuelType: input.fuelType,
      odometer: odoKm,
      notes: String(input.notes ?? '').trim(),
      active: input.active !== false
    }
  };
}

export function validateService(input, vehicle, existingService = null, unit = 'km') {
  const errors = {};
  const vehicleId = Number(input.vehicleId);
  const date = String(input.date ?? '').trim();
  const status = input.status === 'pending' ? 'pending' : 'completed';
  const description = String(input.description ?? '').trim();
  const rawOdo = Number(input.odometer);
  const odoKm = displayToKm(rawOdo, unit);
  const laborCost = input.laborCost === '' || input.laborCost == null ? 0 : Number(input.laborCost);
  const tasks = Array.isArray(input.tasks) ? input.tasks : [];

  if (!vehicleId || !vehicle) {
    errors.vehicleId = 'Debes seleccionar un vehículo válido.';
  }
  if (!date) {
    errors.date = 'La fecha del servicio es obligatoria.';
  } else if (status !== 'pending' && date > nowIsoLocal()) {
    errors.date = 'La fecha no puede ser futura para un servicio completado.';
  }

  const currentVehOdo = Number(vehicle?.odometer || 0);
  const prevServiceOdo = existingService ? Number(existingService.odometer || 0) : null;

  if (Number.isNaN(rawOdo) || !Number.isInteger(odoKm) || odoKm < 0) {
    errors.odometer = 'El odómetro debe ser un entero mayor o igual a 0.';
  } else if (!existingService && odoKm < currentVehOdo) {
    errors.odometer = `El odómetro no puede ser menor al actual (${formatDistance(currentVehOdo, unit)}).`;
  } else if (existingService && odoKm !== prevServiceOdo && odoKm < currentVehOdo) {
    errors.odometer = `El odómetro no puede ser menor al actual (${formatDistance(currentVehOdo, unit)}).`;
  }

  if (tasks.length === 0 && !description) {
    errors.content = 'Debes registrar al menos una tarea o escribir una descripción.';
  }

  for (const t of tasks) {
    if (!String(t.name || '').trim()) {
      errors.tasks = 'Cada tarea debe tener un nombre.';
      break;
    }
    if (!isTwoDecimalsOrLess(t.cost ?? 0)) {
      errors.tasks = 'El costo de cada tarea debe ser un número mayor o igual a 0 con hasta 2 decimales.';
      break;
    }
  }

  if (!isTwoDecimalsOrLess(laborCost)) {
    errors.laborCost = 'La mano de obra debe ser mayor o igual a 0 con hasta 2 decimales.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    normalized: {
      vehicleId,
      type: input.type === 'repair' ? 'repair' : 'maintenance',
      category: input.category,
      date,
      odometer: odoKm,
      workshop: String(input.workshop ?? '').trim(),
      description,
      tasks: tasks.map((t) => ({
        name: String(t.name).trim(),
        cost: roundMoney(Number(t.cost || 0)),
        notes: String(t.notes ?? '').trim()
      })),
      laborCost: roundMoney(laborCost),
      status,
      notes: String(input.notes ?? '').trim()
    }
  };
}

export function validatePart(input) {
  const errors = {};
  const name = String(input.name ?? '').trim();
  const quantity = Number(input.quantity);
  const unitCost = Number(input.unitCost);
  const hasCustomTotal = input.totalCost !== '' && input.totalCost !== undefined && input.totalCost !== null;
  const computedTotal = roundMoney((Number.isFinite(quantity) ? quantity : 0) * (Number.isFinite(unitCost) ? unitCost : 0));
  const totalCost = hasCustomTotal ? Number(input.totalCost) : computedTotal;
  const date = String(input.date ?? '').trim();
  const todayStr = nowIsoLocal().slice(0, 10);
  const allowedStatuses = ['Disponible', 'Pendiente', 'Asociado'];
  const status = allowedStatuses.includes(input.status) ? input.status : 'Disponible';

  if (!name || name.length > 60) {
    errors.name = 'El nombre es obligatorio y debe tener entre 1 y 60 caracteres.';
  }
  if (!Number.isInteger(quantity) || quantity < 1) {
    errors.quantity = 'La cantidad debe ser un entero mayor o igual a 1.';
  }
  if (!isTwoDecimalsOrLess(unitCost)) {
    errors.unitCost = 'El costo unitario debe ser mayor o igual a 0 con hasta 2 decimales.';
  }
  if (!isTwoDecimalsOrLess(totalCost)) {
    errors.totalCost = 'El costo total debe ser mayor o igual a 0 con hasta 2 decimales.';
  }
  if (!date) {
    errors.date = 'La fecha es obligatoria.';
  } else if (date.slice(0, 10) > todayStr) {
    errors.date = 'La fecha del repuesto no puede ser posterior a hoy.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    normalized: {
      vehicleId: input.vehicleId ? Number(input.vehicleId) : null,
      date,
      name,
      category: input.category,
      status,
      brandOrCode: String(input.brandOrCode ?? '').trim(),
      quantity,
      unitCost: roundMoney(unitCost),
      totalCost: roundMoney(totalCost),
      supplier: String(input.supplier ?? '').trim(),
      notes: String(input.notes ?? '').trim()
    }
  };
}

export function validateFuelLog(input, vehicle, isEdit = false, unit = 'km') {
  const errors = {};
  const vehicleId = Number(input.vehicleId);
  const date = String(input.date ?? '').trim();
  const rawOdo = Number(input.odometer);
  const odoKm = displayToKm(rawOdo, unit);
  const liters = Number(input.liters);
  const pricePerLiter = Number(input.pricePerLiter);
  const hasCustomTotal = input.totalCost !== '' && input.totalCost !== undefined && input.totalCost !== null;
  const totalCost = hasCustomTotal ? Number(input.totalCost) : roundMoney(liters * pricePerLiter);

  const rawRate = input.litersPerKm === '' || input.litersPerKm === undefined || input.litersPerKm === null
    ? null
    : Number(input.litersPerKm);
  let litersPerKm = null;

  if (rawRate !== null) {
    if (!Number.isFinite(rawRate) || rawRate <= 0 || rawRate > 10) {
      errors.litersPerKm = 'El rendimiento debe ser un número mayor que 0 y hasta 10 (L/km).';
    } else {
      litersPerKm = unit === 'mi' ? Number((rawRate / 1.609344).toFixed(4)) : Number(rawRate.toFixed(4));
    }
  }

  if (!vehicleId || !vehicle) {
    errors.vehicleId = 'Debes seleccionar un vehículo válido.';
  }
  if (!date) {
    errors.date = 'La fecha y hora de la carga es obligatoria.';
  } else if (date > nowIsoLocal()) {
    errors.date = 'La fecha de la carga no puede ser futura.';
  }
  if (Number.isNaN(rawOdo) || !Number.isInteger(odoKm) || odoKm < 0) {
    errors.odometer = 'El odómetro debe ser un entero mayor o igual a 0.';
  } else if (!isEdit && odoKm < Number(vehicle?.odometer || 0)) {
    errors.odometer = `El odómetro no puede ser menor al actual (${formatDistance(vehicle.odometer, unit)}).`;
  }
  if (!Number.isFinite(liters) || liters <= 0 || liters > 500) {
    errors.liters = 'Los litros deben ser mayores que 0 y hasta 500.';
  }
  if (!isTwoDecimalsOrLess(pricePerLiter)) {
    errors.pricePerLiter = 'El precio por litro debe ser mayor o igual a 0 con hasta 2 decimales.';
  }
  if (!isTwoDecimalsOrLess(totalCost)) {
    errors.totalCost = 'El costo total debe ser mayor o igual a 0 con hasta 2 decimales.';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    normalized: {
      vehicleId,
      date,
      odometer: odoKm,
      liters: Number(liters.toFixed(3)),
      pricePerLiter: roundMoney(pricePerLiter),
      totalCost: roundMoney(totalCost),
      litersPerKm,
      station: String(input.station ?? '').trim(),
      fullTank: Boolean(input.fullTank),
      notes: String(input.notes ?? '').trim()
    }
  };
}