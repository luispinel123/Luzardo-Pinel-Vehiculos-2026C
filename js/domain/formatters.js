const KM_TO_MI = 0.621371;
const MI_TO_KM = 1.609344;

export function roundMoney(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function formatMoney(amount, currency = 'USD', locale = 'es-VE') {
  const safe = roundMoney(amount);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(safe);
  } catch {
    return `$ ${safe.toFixed(2)}`;
  }
}

export function kmToDisplay(km, unit = 'km') {
  const val = Number(km);
  if (!Number.isFinite(val)) return 0;
  return unit === 'mi' ? val * KM_TO_MI : val;
}

export function displayToKm(value, unit = 'km') {
  const val = Number(value);
  if (!Number.isFinite(val)) return 0;
  return unit === 'mi' ? Math.round(val * MI_TO_KM) : Math.round(val);
}

export function formatDistance(km, unit = 'km', locale = 'es-VE') {
  if (km === null || km === undefined || km === '' || Number.isNaN(Number(km))) {
    return '—';
  }
  const converted = kmToDisplay(km, unit);
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: unit === 'mi' ? 1 : 0,
    maximumFractionDigits: unit === 'mi' ? 1 : 0
  }).format(converted);
  return `${formatted} ${unit}`;
}

export function formatLitersPerKm(litersPerKm, unit = 'km', locale = 'es-VE') {
  if (
    litersPerKm === null ||
    litersPerKm === undefined ||
    litersPerKm === '' ||
    !Number.isFinite(Number(litersPerKm)) ||
    Number(litersPerKm) <= 0
  ) {
    return '—';
  }
  const base = Number(litersPerKm);
  const val = unit === 'mi' ? base * MI_TO_KM : base;
  const label = unit === 'mi' ? 'L/mi' : 'L/km';
  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3
  }).format(val);
  return `${formatted} ${label}`;
}

export function nowIsoLocal() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDateTime(isoStr, locale = 'es-VE') {
  if (!isoStr) return '—';
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return String(isoStr);
  try {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short'
    }).format(date);
  } catch {
    return isoStr;
  }
}

export function formatDateOnly(isoStr, locale = 'es-VE') {
  if (!isoStr) return '—';
  const date = new Date(isoStr.length === 10 ? `${isoStr}T00:00` : isoStr);
  if (Number.isNaN(date.getTime())) return String(isoStr);
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
  } catch {
    return isoStr;
  }
}