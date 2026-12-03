import {
  addRecord,
  clearAllStores,
  getAll,
  getById,
  putRecord,
  runMultiStoreTransaction
} from '../data/db.js';
import {
  getDashboardFilters,
  getLastRoute,
  getPreferences,
  saveDashboardFilters,
  savePreferences,
  setLastRoute
} from '../data/storage.js';
import { computeMonotonicOdometer } from './calculations.js';
import { nowIsoLocal } from './formatters.js';
import { normalizePlateInput } from './validators.js';

function reqToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const Repository = {
  getPreferences,
  savePreferences,
  getDashboardFilters,
  saveDashboardFilters,
  getLastRoute,
  setLastRoute,

  async loadAllData() {
    const [vehicles, services, parts, fuelLogs] = await Promise.all([
      getAll('vehicles'),
      getAll('services'),
      getAll('parts'),
      getAll('fuelLogs')
    ]);

    const normalizedVehicles = vehicles.map((v) => ({
      ...v,
      alias: String(v.alias || '').slice(0, 20),
      plate: normalizePlateInput(v.plate || '')
    }));

    return { vehicles: normalizedVehicles, services, parts, fuelLogs };
  },

  getVehicle: (id) => getById('vehicles', id),
  getService: (id) => getById('services', id),
  getPart: (id) => getById('parts', id),

  async normalizeExistingPlates() {
    const now = nowIsoLocal();
    return runMultiStoreTransaction(['vehicles'], 'readwrite', async (tx) => {
      const vStore = tx.objectStore('vehicles');
      const all = await reqToPromise(vStore.getAll());
      for (const v of all) {
        const nextPlate = normalizePlateInput(v.plate || '');
        const nextAlias = String(v.alias || '').slice(0, 20);
        if (nextPlate !== (v.plate || '') || nextAlias !== (v.alias || '')) {
          await reqToPromise(vStore.put({ ...v, plate: nextPlate, alias: nextAlias, updatedAt: now }));
        }
      }
    });
  },

  async createVehicle(data) {
    const now = nowIsoLocal();
    return addRecord('vehicles', {
      ...data,
      alias: String(data.alias || '').slice(0, 20),
      plate: normalizePlateInput(data.plate),
      active: data.active !== false,
      registeredAt: now
    });
  },

  async updateVehicle(id, patch) {
    const existing = await getById('vehicles', id);
    if (!existing) throw new Error('Vehículo no encontrado.');
    const nextOdo = Math.max(Number(existing.odometer || 0), Number(patch.odometer ?? existing.odometer));
    const nextPlate = patch.plate !== undefined ? normalizePlateInput(patch.plate) : normalizePlateInput(existing.plate);
    const nextAlias = patch.alias !== undefined ? String(patch.alias).slice(0, 20) : String(existing.alias || '').slice(0, 20);

    return putRecord('vehicles', {
      ...existing,
      ...patch,
      alias: nextAlias,
      plate: nextPlate,
      id: Number(id),
      odometer: nextOdo
    });
  },

  async deleteVehicleCascade(vehicleId) {
    const vid = Number(vehicleId);
    const { vehicles, services, parts, fuelLogs } = await this.loadAllData();
    const vehicle = vehicles.find((v) => Number(v.id) === vid);
    if (!vehicle) throw new Error('El vehículo ya no existe.');

    const vServices = services.filter((s) => Number(s.vehicleId) === vid);
    const vParts = parts.filter((p) => Number(p.vehicleId) === vid);
    const vFuel = fuelLogs.filter((f) => Number(f.vehicleId) === vid);

    await runMultiStoreTransaction(['vehicles', 'services', 'parts', 'fuelLogs'], 'readwrite', (tx) => {
      tx.objectStore('vehicles').delete(vid);
      for (const s of vServices) tx.objectStore('services').delete(Number(s.id));
      for (const p of vParts) tx.objectStore('parts').delete(Number(p.id));
      for (const f of vFuel) tx.objectStore('fuelLogs').delete(Number(f.id));
    });
  },

  async saveService(serviceData, existingId = null) {
    const now = nowIsoLocal();
    const vid = Number(serviceData.vehicleId);

    return runMultiStoreTransaction(['vehicles', 'services', 'fuelLogs'], 'readwrite', async (tx) => {
      const vStore = tx.objectStore('vehicles');
      const sStore = tx.objectStore('services');
      const fStore = tx.objectStore('fuelLogs');

      const vehicle = await reqToPromise(vStore.get(vid));
      if (!vehicle) throw new Error('El vehículo seleccionado no existe.');

      let existing = null;
      if (existingId) {
        existing = await reqToPromise(sStore.get(Number(existingId)));
        if (!existing) throw new Error('El servicio a editar no existe.');
      }

      const wasCompleted = existing?.status === 'completed';
      const isCompleted = serviceData.status === 'completed';
      const completedAt = isCompleted ? (wasCompleted ? existing.completedAt || now : now) : null;

      const record = {
        ...(existing || {}),
        ...serviceData,
        vehicleId: vid,
        partIds: existing?.partIds ? [...new Set(existing.partIds.map(Number))] : [],
        completedAt,
        createdAt: existing?.createdAt || now,
        updatedAt: now
      };

      let savedId;
      if (existing) {
        await reqToPromise(sStore.put({ ...record, id: Number(existingId) }));
        savedId = Number(existingId);
      } else {
        delete record.id;
        savedId = await reqToPromise(sStore.add(record));
      }

      const allServices = await reqToPromise(sStore.getAll());
      const allFuel = await reqToPromise(fStore.getAll());
      const newOdo = computeMonotonicOdometer(vehicle, allServices, allFuel);
      if (newOdo !== Number(vehicle.odometer)) {
        await reqToPromise(vStore.put({ ...vehicle, odometer: newOdo, updatedAt: now }));
      }

      return { ...record, id: savedId };
    });
  },

  async deleteService(serviceId) {
    const sid = Number(serviceId);
    const now = nowIsoLocal();
    return runMultiStoreTransaction(['vehicles', 'services', 'fuelLogs'], 'readwrite', async (tx) => {
      const sStore = tx.objectStore('services');
      const vStore = tx.objectStore('vehicles');
      const fStore = tx.objectStore('fuelLogs');

      const service = await reqToPromise(sStore.get(sid));
      if (!service) return;

      await reqToPromise(sStore.delete(sid));

      const vehicle = await reqToPromise(vStore.get(Number(service.vehicleId)));
      if (vehicle) {
        const remainingServices = await reqToPromise(sStore.getAll());
        const remainingFuel = await reqToPromise(fStore.getAll());
        const recalculated = computeMonotonicOdometer(vehicle, remainingServices, remainingFuel);
        await reqToPromise(vStore.put({ ...vehicle, odometer: recalculated, updatedAt: now }));
      }
    });
  },

  async attachPartToService(serviceId, partId) {
    const sid = Number(serviceId);
    const pid = Number(partId);
    const now = nowIsoLocal();

    return runMultiStoreTransaction(['services', 'parts'], 'readwrite', async (tx) => {
      const sStore = tx.objectStore('services');
      const pStore = tx.objectStore('parts');

      const service = await reqToPromise(sStore.get(sid));
      const part = await reqToPromise(pStore.get(pid));
      if (!service || !part) throw new Error('Servicio o repuesto no encontrado.');

      const allServices = await reqToPromise(sStore.getAll());
      const ownerService = allServices.find((s) => (s.partIds || []).includes(pid));
      if (ownerService && Number(ownerService.id) !== sid) {
        throw new Error(`El repuesto ya está asociado al servicio #${ownerService.id}. Desasócialo primero.`);
      }

      if (part.vehicleId && Number(part.vehicleId) !== Number(service.vehicleId)) {
        throw new Error('El repuesto pertenece a un vehículo distinto al del servicio.');
      }

      const nextVehicleId = part.vehicleId ? Number(part.vehicleId) : Number(service.vehicleId);
      await reqToPromise(pStore.put({ ...part, vehicleId: nextVehicleId, status: 'Asociado', updatedAt: now }));

      const nextIds = [...new Set([...(service.partIds || []).map(Number), pid])];
      await reqToPromise(sStore.put({ ...service, partIds: nextIds, updatedAt: now }));
    });
  },

  async detachPartFromService(serviceId, partId) {
    const sid = Number(serviceId);
    const pid = Number(partId);
    const now = nowIsoLocal();

    return runMultiStoreTransaction(['services', 'parts'], 'readwrite', async (tx) => {
      const sStore = tx.objectStore('services');
      const pStore = tx.objectStore('parts');

      const service = await reqToPromise(sStore.get(sid));
      if (!service) return;
      const nextIds = (service.partIds || []).map(Number).filter((id) => id !== pid);
      await reqToPromise(sStore.put({ ...service, partIds: nextIds, updatedAt: now }));

      const part = await reqToPromise(pStore.get(pid));
      if (part && part.status === 'Asociado') {
        await reqToPromise(pStore.put({ ...part, status: 'Disponible', updatedAt: now }));
      }
    });
  },

  async savePart(partData, existingId = null, attachToServiceId = null) {
    const now = nowIsoLocal();
    return runMultiStoreTransaction(['parts', 'services'], 'readwrite', async (tx) => {
      const pStore = tx.objectStore('parts');
      const sStore = tx.objectStore('services');

      let service = null;
      if (attachToServiceId) {
        service = await reqToPromise(sStore.get(Number(attachToServiceId)));
        if (!service) throw new Error('El servicio destino no existe.');
      }

      let existing = null;
      if (existingId) {
        existing = await reqToPromise(pStore.get(Number(existingId)));
        if (!existing) throw new Error('Repuesto no encontrado.');
      }

      const targetVehicleId = service
        ? Number(service.vehicleId)
        : partData.vehicleId
          ? Number(partData.vehicleId)
          : null;

      const resolvedStatus = service ? 'Asociado' : (partData.status || existing?.status || 'Disponible');

      const record = {
        ...(existing || {}),
        ...partData,
        vehicleId: targetVehicleId,
        status: resolvedStatus,
        createdAt: existing?.createdAt || now,
        updatedAt: now
      };

      let savedId;
      if (existing) {
        await reqToPromise(pStore.put({ ...record, id: Number(existingId) }));
        savedId = Number(existingId);
      } else {
        delete record.id;
        savedId = await reqToPromise(pStore.add(record));
      }

      if (service) {
        const nextIds = [...new Set([...(service.partIds || []).map(Number), savedId])];
        await reqToPromise(sStore.put({ ...service, partIds: nextIds, updatedAt: now }));
      }

      return { ...record, id: savedId };
    });
  },

  async deletePart(partId) {
    const pid = Number(partId);
    const now = nowIsoLocal();
    return runMultiStoreTransaction(['parts', 'services'], 'readwrite', async (tx) => {
      const pStore = tx.objectStore('parts');
      const sStore = tx.objectStore('services');

      await reqToPromise(pStore.delete(pid));
      const services = await reqToPromise(sStore.getAll());
      for (const s of services) {
        if ((s.partIds || []).includes(pid)) {
          const nextIds = s.partIds.filter((id) => Number(id) !== pid);
          await reqToPromise(sStore.put({ ...s, partIds: nextIds, updatedAt: now }));
        }
      }
    });
  },

  async saveFuelLog(fuelData, existingId = null) {
    const now = nowIsoLocal();
    const vid = Number(fuelData.vehicleId);

    return runMultiStoreTransaction(['vehicles', 'services', 'fuelLogs'], 'readwrite', async (tx) => {
      const vStore = tx.objectStore('vehicles');
      const sStore = tx.objectStore('services');
      const fStore = tx.objectStore('fuelLogs');

      const vehicle = await reqToPromise(vStore.get(vid));
      if (!vehicle) throw new Error('Vehículo no encontrado.');

      let existing = null;
      if (existingId) {
        existing = await reqToPromise(fStore.get(Number(existingId)));
        if (!existing) throw new Error('Carga de combustible no encontrada.');
      }

      const record = {
        ...(existing || {}),
        ...fuelData,
        vehicleId: vid,
        createdAt: existing?.createdAt || now,
        updatedAt: now
      };

      let savedId;
      if (existing) {
        await reqToPromise(fStore.put({ ...record, id: Number(existingId) }));
        savedId = Number(existingId);
      } else {
        delete record.id;
        savedId = await reqToPromise(fStore.add(record));
      }

      const allServices = await reqToPromise(sStore.getAll());
      const allFuel = await reqToPromise(fStore.getAll());
      const newOdo = computeMonotonicOdometer(vehicle, allServices, allFuel);
      if (newOdo !== Number(vehicle.odometer)) {
        await reqToPromise(vStore.put({ ...vehicle, odometer: newOdo, updatedAt: now }));
      }

      return { ...record, id: savedId };
    });
  },

  async deleteFuelLog(fuelId) {
    const fid = Number(fuelId);
    const now = nowIsoLocal();
    return runMultiStoreTransaction(['vehicles', 'services', 'fuelLogs'], 'readwrite', async (tx) => {
      const fStore = tx.objectStore('fuelLogs');
      const vStore = tx.objectStore('vehicles');
      const sStore = tx.objectStore('services');

      const log = await reqToPromise(fStore.get(fid));
      if (!log) return;

      await reqToPromise(fStore.delete(fid));

      const vehicle = await reqToPromise(vStore.get(Number(log.vehicleId)));
      if (vehicle) {
        const allServices = await reqToPromise(sStore.getAll());
        const remainingFuel = await reqToPromise(fStore.getAll());
        const recalculated = computeMonotonicOdometer(vehicle, allServices, remainingFuel);
        await reqToPromise(vStore.put({ ...vehicle, odometer: recalculated, updatedAt: now }));
      }
    });
  },

  clearAllData: clearAllStores
};