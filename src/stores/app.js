import { computed, reactive } from 'vue';
import { openBrowserRepository } from '../db/database.js';

const USER_STORAGE_KEY = 'incidia:current-user';

export const state = reactive({
  ready: false,
  loadingError: '',
  currentUserId: null,
  users: [],
  departments: [],
  typologies: [],
  resolutions: [],
  incidents: [],
  notifications: [],
  toasts: [],
  dataEpoch: 0,
});

let bundle = null;
let toastSeq = 0;

function readStoredUserId() {
  try {
    const value = Number(localStorage.getItem(USER_STORAGE_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function storeUserId(userId) {
  try {
    localStorage.setItem(USER_STORAGE_KEY, String(userId));
  } catch {
    // La selección de usuario es solo una comodidad de la demo.
  }
}

function pickDefaultUser() {
  const preferred = state.users.find((user) => user.id === readStoredUserId() && user.active);
  if (preferred) return preferred;
  return state.users.find((user) => user.active && user.is_admin) || state.users.find((user) => user.active) || null;
}

export const currentUser = computed(
  () => state.users.find((user) => user.id === state.currentUserId) || null,
);

export const isAdmin = computed(() => Boolean(currentUser.value?.is_admin));
export const managedDepartments = computed(() =>
  state.departments.filter((department) => department.manager_id === state.currentUserId),
);
export const isManager = computed(() => managedDepartments.value.length > 0);
export const canReports = computed(() => isAdmin.value || isManager.value);

export const unreadNotifications = computed(() => state.notifications.filter((item) => !item.read_at));

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
export function toast(message, type = 'success') {
  const id = ++toastSeq;
  state.toasts.push({ id, message, type });
  window.setTimeout(() => dismissToast(id), type === 'danger' ? 6500 : 4200);
  return id;
}

export function dismissToast(id) {
  const index = state.toasts.findIndex((item) => item.id === id);
  if (index !== -1) state.toasts.splice(index, 1);
}

function refreshNotifications() {
  if (!bundle || !state.currentUserId) {
    state.notifications = [];
    return;
  }
  try {
    state.notifications = bundle.repository.listNotifications(state.currentUserId);
  } catch (error) {
    console.error(error);
    state.notifications = [];
  }
}

function refresh() {
  const snapshot = bundle.repository.getState();
  state.users = snapshot.users;
  state.departments = snapshot.departments;
  state.typologies = snapshot.typologies;
  state.resolutions = snapshot.resolutions;
  state.incidents = snapshot.incidents;
  refreshNotifications();
}

async function persist() {
  if (!bundle) return;
  try {
    await bundle.persist();
  } catch (error) {
    console.error(error);
    toast('El cambio se aplicó en memoria, pero no se pudo guardar en el navegador. Revisa el espacio disponible.', 'warning');
  }
}

async function mutate(callback) {
  const result = callback(bundle.repository);
  refresh();
  await persist();
  return result;
}

// ---------------------------------------------------------------------------
// Acciones
// ---------------------------------------------------------------------------
export async function initStore() {
  try {
    bundle = await openBrowserRepository();
    refresh();
    const user = pickDefaultUser();
    state.currentUserId = user?.id ?? null;
    if (user) storeUserId(user.id);
    refreshNotifications();
    state.ready = true;
  } catch (error) {
    console.error(error);
    state.loadingError = error?.message || 'No se pudo iniciar la base de datos local.';
    state.ready = true;
  }
}

export async function resetDemo() {
  bundle = await openBrowserRepository({ fresh: true });
  refresh();
  const user = pickDefaultUser();
  state.currentUserId = user?.id ?? null;
  if (user) storeUserId(user.id);
  refreshNotifications();
  state.dataEpoch += 1;
  toast('Datos de demostración restablecidos.', 'success');
}

export function switchUser(userId) {
  const user = state.users.find((item) => item.id === Number(userId));
  if (!user || !user.active) return;
  state.currentUserId = user.id;
  storeUserId(user.id);
  refreshNotifications();
  toast(`Ahora estás viendo la herramienta como ${user.name}.`, 'info');
}

export const actions = {
  createIncident: (payload) => mutate((repo) => repo.createIncident(state.currentUserId, payload)),
  acceptIncident: (id) => mutate((repo) => repo.acceptIncident(state.currentUserId, id)),
  addComment: (id, body, files) => mutate((repo) => repo.addComment(state.currentUserId, id, body, files)),
  addFollower: (id, userId) => mutate((repo) => repo.addFollower(state.currentUserId, id, userId)),
  removeFollower: (id, userId) => mutate((repo) => repo.removeFollower(state.currentUserId, id, userId)),
  submitResolution: (id, resolutionId, text) =>
    mutate((repo) => repo.submitResolution(state.currentUserId, id, resolutionId, text)),
  confirmClose: (id) => mutate((repo) => repo.confirmClose(state.currentUserId, id)),
  rejectClose: (id, reason) => mutate((repo) => repo.rejectClose(state.currentUserId, id, reason)),
  reassignIncident: (id, departmentId) =>
    mutate((repo) => repo.reassignIncident(state.currentUserId, id, departmentId)),
  changeTypology: (id, typologyId) =>
    mutate((repo) => repo.changeTypology(state.currentUserId, id, typologyId)),
  markNotificationRead: (id) => mutate((repo) => repo.markNotificationRead(state.currentUserId, id)),
  markAllNotificationsRead: () => mutate((repo) => repo.markAllNotificationsRead(state.currentUserId)),

  // Administración
  createUser: (payload) => mutate((repo) => repo.createUser(state.currentUserId, payload)),
  updateUser: (id, payload) => mutate((repo) => repo.updateUser(state.currentUserId, id, payload)),
  setUserActive: (id, active) => mutate((repo) => repo.setUserActive(state.currentUserId, id, active)),
  createDepartment: (payload) => mutate((repo) => repo.createDepartment(state.currentUserId, payload)),
  updateDepartment: (id, payload) => mutate((repo) => repo.updateDepartment(state.currentUserId, id, payload)),
  deleteDepartment: (id) => mutate((repo) => repo.deleteDepartment(state.currentUserId, id)),
  createTypology: (payload) => mutate((repo) => repo.createTypology(state.currentUserId, payload)),
  updateTypology: (id, payload) => mutate((repo) => repo.updateTypology(state.currentUserId, id, payload)),
  deleteTypology: (id) => mutate((repo) => repo.deleteTypology(state.currentUserId, id)),
  createResolution: (typologyId, payload) =>
    mutate((repo) => repo.createResolution(state.currentUserId, typologyId, payload)),
  updateResolution: (id, payload) => mutate((repo) => repo.updateResolution(state.currentUserId, id, payload)),
  deleteResolution: (id) => mutate((repo) => repo.deleteResolution(state.currentUserId, id)),
};

export const queries = {
  detail: (id) => bundle.repository.getIncidentDetail(id),
  attachment: (id) => bundle.repository.getAttachment(state.currentUserId, id),
  report: (fromIso, toIso) => bundle.repository.getReport(state.currentUserId, fromIso, toIso),
};

function managesDepartment(userId, departmentId) {
  const department = state.departments.find((item) => item.id === departmentId);
  return Boolean(department && department.manager_id === userId);
}

/** Permisos de retirada de seguidores, replicados desde el repositorio para la UI. */
export function canRemoveFollower(incident, follower, user) {
  if (!user || !follower) return false;
  return (
    user.id === follower.user_id ||
    user.id === follower.added_by ||
    Boolean(user.is_admin) ||
    managesDepartment(user.id, incident.department_id)
  );
}
