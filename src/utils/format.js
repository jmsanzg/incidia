import { STATUS } from '../domain/constants.js';

const DATE_TIME = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const DATE = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const DATE_LONG = new Intl.DateTimeFormat('es-ES', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const TIME = new Intl.DateTimeFormat('es-ES', {
  hour: '2-digit',
  minute: '2-digit',
});

const COMPACT_DATE_TIME = new Intl.DateTimeFormat('es-ES', {
  day: '2-digit',
  month: '2-digit',
  year: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatCompactDateTime(value) {
  if (!value) return '—';
  return COMPACT_DATE_TIME.format(new Date(value));
}

export function formatDateTime(value) {
  if (!value) return '—';
  return DATE_TIME.format(new Date(value)).replace(',', ' ·');
}

export function formatDate(value) {
  if (!value) return '—';
  return DATE.format(new Date(value));
}

export function formatLongDate(value) {
  if (!value) return '';
  const text = DATE_LONG.format(new Date(value));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatTime(value) {
  if (!value) return '';
  return TIME.format(new Date(value));
}

export function timeAgo(value) {
  if (!value) return '';
  const then = new Date(value).getTime();
  const diff = Date.now() - then;
  const future = diff < 0;
  const abs = Math.abs(diff);
  const minutes = Math.floor(abs / 60000);
  const hours = Math.floor(abs / 3600000);
  const days = Math.floor(abs / 86400000);

  let text;
  if (minutes < 1) text = 'unos segundos';
  else if (minutes < 60) text = `${minutes} min`;
  else if (hours < 24) text = `${hours} h`;
  else if (days === 1) text = '1 día';
  else if (days < 30) text = `${days} días`;
  else if (days < 60) text = '1 mes';
  else text = `${Math.floor(days / 30)} meses`;
  return future ? `dentro de ${text}` : `hace ${text}`;
}

export function formatDuration(hours) {
  if (hours === null || hours === undefined || Number.isNaN(Number(hours))) return '—';
  const value = Number(hours);
  if (value < 1 / 60) return '< 1 min';
  if (value < 1) return `${Math.round(value * 60)} min`;
  if (value < 24) {
    const whole = Math.floor(value);
    const minutes = Math.round((value - whole) * 60);
    return minutes > 0 ? `${whole} h ${minutes} min` : `${whole} h`;
  }
  const days = Math.floor(value / 24);
  const restHours = Math.round(value - days * 24);
  if (restHours === 0) return `${days} d`;
  if (restHours >= 24) return `${days + 1} d`;
  return `${days} d ${restHours} h`;
}

export function initials(name) {
  const parts = String(name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function fileSize(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(value < 10240 ? 1 : 0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function statusTone(status) {
  switch (status) {
    case STATUS.CREATED:
      return 'info';
    case STATUS.IN_PROGRESS:
      return 'warning';
    case STATUS.PENDING_CLOSE:
      return 'violet';
    case STATUS.CLOSED:
      return 'success';
    default:
      return 'muted';
  }
}

export function toDateInput(date) {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function dateInputToIso(value, endOfDay = false) {
  const [year, month, day] = String(value).split('-').map(Number);
  const date = endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  return date.toISOString();
}

export function errorMessage(error) {
  return error?.message || 'Ha ocurrido un error inesperado.';
}

/** Convierte una lista de valores en un SVG data URI apto para avatares u otros usos. */
export function avatarColor(name) {
  const palette = ['#1ab394', '#3b82f6', '#8b5cf6', '#f59e0b', '#ec4899', '#0ea5e9', '#14b8a6', '#f97316'];
  let hash = 0;
  for (const char of String(name ?? '')) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  return palette[hash % palette.length];
}
