const PREFIX = 'vm.';

export const FIXED_LOCALE = 'es-VE';
export const FIXED_CURRENCY = 'USD';

export const DEFAULT_PREFERENCES = {
  theme: 'light',
  distanceUnit: 'km',
  currency: FIXED_CURRENCY,
  dateFormat: FIXED_LOCALE
};

export const DEFAULT_DASHBOARD_FILTERS = {
  periodType: 'month',
  customStart: '',
  customEnd: '',
  vehicleId: 'all'
};

function readRaw(key) {
  try {
    return window.localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

function writeRaw(key, value) {
  try {
    window.localStorage.setItem(PREFIX + key, value);
    return true;
  } catch {
    return false;
  }
}

export function getPreferences() {
  const raw = readRaw('preferences');
  if (!raw) return { ...DEFAULT_PREFERENCES };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_PREFERENCES };
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      distanceUnit: parsed.distanceUnit === 'mi' ? 'mi' : 'km',
      currency: FIXED_CURRENCY,
      dateFormat: FIXED_LOCALE
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs) {
  const merged = {
    theme: prefs?.theme === 'dark' ? 'dark' : 'light',
    distanceUnit: prefs?.distanceUnit === 'mi' ? 'mi' : 'km',
    currency: FIXED_CURRENCY,
    dateFormat: FIXED_LOCALE
  };
  writeRaw('preferences', JSON.stringify(merged));
  return merged;
}

export function getDashboardFilters() {
  const raw = readRaw('dashboardFilters');
  if (!raw) return { ...DEFAULT_DASHBOARD_FILTERS };
  try {
    const parsed = JSON.parse(raw);
    const validPeriods = ['month', 'quarter', 'year', 'custom'];
    return {
      periodType: validPeriods.includes(parsed?.periodType) ? parsed.periodType : 'month',
      customStart: typeof parsed?.customStart === 'string' ? parsed.customStart : '',
      customEnd: typeof parsed?.customEnd === 'string' ? parsed.customEnd : '',
      vehicleId: parsed?.vehicleId ?? 'all'
    };
  } catch {
    return { ...DEFAULT_DASHBOARD_FILTERS };
  }
}

export function saveDashboardFilters(filters) {
  writeRaw('dashboardFilters', JSON.stringify({ ...DEFAULT_DASHBOARD_FILTERS, ...filters }));
}

export function getLastRoute() {
  const val = readRaw('lastRoute');
  return val && val.startsWith('#') ? val : '#dashboard';
}

export function setLastRoute(hash) {
  if (typeof hash === 'string' && hash.startsWith('#')) {
    writeRaw('lastRoute', hash);
  }
}

export function isPwaNoticeDismissed(noticeKey) {
  return readRaw(`pwaDismissed.${noticeKey}`) === '1';
}

export function dismissPwaNotice(noticeKey) {
  writeRaw(`pwaDismissed.${noticeKey}`, '1');
}