export const STATUS = Object.freeze({
  CREATED: 'CREATED',
  IN_PROGRESS: 'IN_PROGRESS',
  PENDING_CLOSE: 'PENDING_CLOSE',
  CLOSED: 'CLOSED',
});

export const STATUS_ORDER = [
  STATUS.CREATED,
  STATUS.IN_PROGRESS,
  STATUS.PENDING_CLOSE,
  STATUS.CLOSED,
];

export const STATUS_LABELS = Object.freeze({
  [STATUS.CREATED]: 'Creada',
  [STATUS.IN_PROGRESS]: 'En curso',
  [STATUS.PENDING_CLOSE]: 'Cierre pendiente',
  [STATUS.CLOSED]: 'Cerrada',
});

export const STATUS_FULL_LABELS = Object.freeze({
  [STATUS.CREATED]: 'Creada · pendiente de aceptación',
  [STATUS.IN_PROGRESS]: 'En curso',
  [STATUS.PENDING_CLOSE]: 'Cierre pendiente de confirmación',
  [STATUS.CLOSED]: 'Cerrada',
});

export const EVENT_LABELS = Object.freeze({
  created: 'Incidencia creada',
  updated: 'Actualización',
  accepted: 'Incidencia aceptada',
  comment: 'Nueva información',
  typology_changed: 'Cambio de tipología',
  reassigned: 'Reasignación de departamento',
  close_requested: 'Cierre pendiente de confirmación',
  close_rejected: 'Cierre rechazado',
  closed: 'Incidencia cerrada',
});

export const MAX_FILE_MB = 3;
export const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
export const MAX_FILES_PER_ACTION = 5;
