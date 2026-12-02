const DB_NAME = 'VehicleMaintenanceDB';
const DB_VERSION = 1;
const STORES = ['vehicles', 'services', 'parts', 'fuelLogs'];

let dbInstance = null;
let eventHandlers = {
  onBlocked: null,
  onVersionChange: null
};

export function configureDbEvents(handlers = {}) {
  eventHandlers = { ...eventHandlers, ...handlers };
}

export function normalizeDbError(err) {
  const name = err?.name || '';
  if (name === 'QuotaExceededError') {
    const error = new Error(
      'Almacenamiento lleno (QuotaExceededError). Exporta un respaldo desde Ajustes y libera espacio.'
    );
    error.code = 'QUOTA_EXCEEDED';
    return error;
  }
  const error = new Error(err?.message || 'Error inesperado en la base de datos local.');
  error.code = name || 'DB_ERROR';
  return error;
}

export function openDatabase() {
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;

      if (!db.objectStoreNames.contains('vehicles')) {
        const vStore = db.createObjectStore('vehicles', { keyPath: 'id', autoIncrement: true });
        vStore.createIndex('alias', 'alias', { unique: false });
        vStore.createIndex('type', 'type', { unique: false });
        vStore.createIndex('fuelType', 'fuelType', { unique: false });
        vStore.createIndex('active', 'active', { unique: false });
      }

      if (!db.objectStoreNames.contains('services')) {
        const sStore = db.createObjectStore('services', { keyPath: 'id', autoIncrement: true });
        sStore.createIndex('vehicleId', 'vehicleId', { unique: false });
        sStore.createIndex('date', 'date', { unique: false });
        sStore.createIndex('type', 'type', { unique: false });
        sStore.createIndex('category', 'category', { unique: false });
        sStore.createIndex('status', 'status', { unique: false });
        sStore.createIndex('partIds', 'partIds', { unique: false, multiEntry: true });
      }

      if (!db.objectStoreNames.contains('parts')) {
        const pStore = db.createObjectStore('parts', { keyPath: 'id', autoIncrement: true });
        pStore.createIndex('vehicleId', 'vehicleId', { unique: false });
        pStore.createIndex('date', 'date', { unique: false });
        pStore.createIndex('category', 'category', { unique: false });
      }

      if (!db.objectStoreNames.contains('fuelLogs')) {
        const fStore = db.createObjectStore('fuelLogs', { keyPath: 'id', autoIncrement: true });
        fStore.createIndex('vehicleId', 'vehicleId', { unique: false });
        fStore.createIndex('date', 'date', { unique: false });
        fStore.createIndex('fullTank', 'fullTank', { unique: false });
      }
    };

    request.onblocked = () => {
      eventHandlers.onBlocked?.();
    };

    request.onsuccess = (event) => {
      dbInstance = event.target.result;
      dbInstance.onversionchange = () => {
        dbInstance.close();
        dbInstance = null;
        eventHandlers.onVersionChange?.();
      };
      resolve(dbInstance);
    };

    request.onerror = (event) => {
      reject(normalizeDbError(event.target.error));
    };
  });
}

function promisifyRequest(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(normalizeDbError(req.error));
  });
}

export async function getAll(storeName) {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  return promisifyRequest(store.getAll());
}

export async function getById(storeName, id) {
  const db = await openDatabase();
  const tx = db.transaction(storeName, 'readonly');
  const store = tx.objectStore(storeName);
  return promisifyRequest(store.get(Number(id)));
}

export async function addRecord(storeName, record) {
  const db = await openDatabase();
  const now = new Date().toISOString().slice(0, 16);
  const payload = {
    ...record,
    createdAt: record.createdAt || now,
    updatedAt: now
  };
  delete payload.id;

  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.onerror = () => reject(normalizeDbError(tx.error));
    const req = tx.objectStore(storeName).add(payload);
    req.onsuccess = () => resolve({ ...payload, id: req.result });
    req.onerror = () => reject(normalizeDbError(req.error));
  });
}

export async function putRecord(storeName, record) {
  const db = await openDatabase();
  const now = new Date().toISOString().slice(0, 16);
  const payload = {
    ...record,
    id: Number(record.id),
    updatedAt: now
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.onerror = () => reject(normalizeDbError(tx.error));
    const req = tx.objectStore(storeName).put(payload);
    req.onsuccess = () => resolve(payload);
    req.onerror = () => reject(normalizeDbError(req.error));
  });
}

export async function deleteRecord(storeName, id) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.onerror = () => reject(normalizeDbError(tx.error));
    const req = tx.objectStore(storeName).delete(Number(id));
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(normalizeDbError(req.error));
  });
}

export async function runMultiStoreTransaction(storeNames, mode, callback) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeNames, mode);
    let result;
    let cbError = null;

    tx.onabort = () => {
      reject(normalizeDbError(cbError || tx.error || new Error('Transacción abortada.')));
    };
    tx.onerror = () => {
      reject(normalizeDbError(cbError || tx.error));
    };
    tx.oncomplete = () => resolve(result);

    Promise.resolve()
      .then(() => callback(tx))
      .then((res) => {
        result = res;
      })
      .catch((err) => {
        cbError = err;
        try {
          tx.abort();
        } catch {
          reject(normalizeDbError(err));
        }
      });
  });
}

export async function clearAllStores() {
  return runMultiStoreTransaction(STORES, 'readwrite', (tx) => {
    for (const name of STORES) {
      tx.objectStore(name).clear();
    }
  });
}

export { STORES };