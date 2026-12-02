import { STORES, runMultiStoreTransaction } from '../data/db.js';
import { DEFAULT_PREFERENCES, savePreferences } from '../data/storage.js';
import { nowIsoLocal } from './formatters.js';

export function buildBackupPayload({ vehicles, services, parts, fuelLogs, preferences }) {
  return {
    schemaVersion: 1,
    app: 'vehicle-maintenance',
    exportedAt: nowIsoLocal(),
    preferences: {
      theme: preferences.theme || DEFAULT_PREFERENCES.theme,
      distanceUnit: preferences.distanceUnit || DEFAULT_PREFERENCES.distanceUnit,
      currency: 'USD'
    },
    data: {
      vehicles,
      services,
      parts,
      fuelLogs
    }
  };
}

export function validateBackupData(payload) {
  const errors = [];

  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['El archivo no contiene un objeto JSON válido.'] };
  }
  if (payload.app !== 'vehicle-maintenance') {
    errors.push('Identificador de aplicación ("app") no reconocido.');
  }
  if (payload.schemaVersion !== 1) {
    errors.push(`Versión de esquema no soportada (${String(payload.schemaVersion)}). Se espera schemaVersion: 1.`);
  }
  if (!payload.data || typeof payload.data !== 'object') {
    errors.push('Falta la sección "data" en el respaldo.');
    return { valid: false, errors };
  }

  for (const store of STORES) {
    if (!Array.isArray(payload.data[store])) {
      errors.push(`El campo "data.${store}" debe ser un arreglo.`);
    }
  }
  if (errors.length > 0) return { valid: false, errors };

  const { vehicles, services, parts, fuelLogs } = payload.data;
  const vehicleIds = new Set();
  const partIds = new Set();

  for (const v of vehicles) {
    if (!Number.isInteger(v.id) || v.id <= 0 || !v.alias) {
      errors.push('Todos los vehículos deben tener un "id" entero positivo y "alias".');
    } else {
      vehicleIds.add(v.id);
    }
  }

  for (const p of parts) {
    if (!Number.isInteger(p.id) || p.id <= 0 || !p.name) {
      errors.push('Todos los repuestos deben tener un "id" entero positivo y "name".');
    } else {
      partIds.add(p.id);
    }
    if (p.vehicleId !== null && p.vehicleId !== undefined && !vehicleIds.has(Number(p.vehicleId))) {
      errors.push(`Repuesto "${p.name}" referencia un vehicleId inexistente (${p.vehicleId}).`);
    }
  }

  for (const s of services) {
    if (!Number.isInteger(s.id) || s.id <= 0 || !s.date) {
      errors.push('Todos los servicios deben tener un "id" entero positivo y "date".');
    }
    if (!vehicleIds.has(Number(s.vehicleId))) {
      errors.push(`Servicio #${s.id} referencia un vehicleId inexistente (${s.vehicleId}).`);
    }
    for (const pid of s.partIds || []) {
      if (!partIds.has(Number(pid))) {
        errors.push(`Servicio #${s.id} referencia un partId inexistente (${pid}).`);
      }
    }
  }

  for (const f of fuelLogs) {
    if (!Number.isInteger(f.id) || f.id <= 0 || !f.date) {
      errors.push('Todas las cargas de combustible deben tener un "id" entero positivo y "date".');
    }
    if (!vehicleIds.has(Number(f.vehicleId))) {
      errors.push(`Carga #${f.id} referencia un vehicleId inexistente (${f.vehicleId}).`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    summary: {
      vehiclesCount: vehicles.length,
      servicesCount: services.length,
      partsCount: parts.length,
      fuelLogsCount: fuelLogs.length,
      hasPreferences: Boolean(payload.preferences && typeof payload.preferences === 'object')
    }
  };
}

export async function restoreBackupAtomic(payload, applyPreferences = false) {
  const check = validateBackupData(payload);
  if (!check.valid) {
    throw new Error(check.errors.join(' '));
  }

  const { vehicles, services, parts, fuelLogs } = payload.data;

  await runMultiStoreTransaction(STORES, 'readwrite', (tx) => {
    for (const storeName of STORES) {
      tx.objectStore(storeName).clear();
    }
    for (const v of vehicles) tx.objectStore('vehicles').add({ ...v, id: Number(v.id) });
    for (const p of parts) tx.objectStore('parts').add({ ...p, id: Number(p.id) });
    for (const s of services) {
      tx.objectStore('services').add({
        ...s,
        id: Number(s.id),
        partIds: Array.isArray(s.partIds) ? [...new Set(s.partIds.map(Number))] : []
      });
    }
    for (const f of fuelLogs) tx.objectStore('fuelLogs').add({ ...f, id: Number(f.id) });
  });

  if (applyPreferences && payload.preferences) {
    savePreferences(payload.preferences);
  }
}