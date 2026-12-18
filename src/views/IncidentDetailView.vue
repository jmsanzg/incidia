<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  state,
  currentUser,
  queries,
  actions,
  toast,
  canRemoveFollower,
} from '../stores/app.js';
import { STATUS } from '../domain/constants.js';
import {
  errorMessage,
  fileSize,
  formatCompactDateTime,
  formatDateTime,
  timeAgo,
} from '../utils/format.js';
import { useAttachments } from '../composables/useAttachments.js';
import StatusBadge from '../components/StatusBadge.vue';
import UserAvatar from '../components/UserAvatar.vue';
import BaseModal from '../components/BaseModal.vue';

const route = useRoute();
const router = useRouter();
const incidentId = computed(() => Number(route.params.id));
const user = computed(() => currentUser.value);

const detail = ref(null);
const loading = ref(true);
const loadError = ref('');

const {
  items: commentFiles,
  addFiles: addCommentFiles,
  remove: removeCommentFile,
  clear: clearCommentFiles,
  payload: commentPayload,
} = useAttachments();

const incident = computed(() => detail.value?.incident || null);

// Permisos derivados del estado y del usuario actual
const canAccept = computed(
  () =>
    incident.value?.status === STATUS.CREATED &&
    user.value?.department_id === incident.value?.department_id,
);
const isOriginator = computed(() => incident.value?.originator_id === user.value?.id);
const isAssignee = computed(() => incident.value?.assignee_id === user.value?.id);
const isDeptManager = computed(() => incident.value?.department_manager_id === user.value?.id);
const isFollowing = computed(() =>
  Boolean(detail.value?.followers.some((follower) => follower.user_id === user.value?.id)),
);
const canConfirmClose = computed(
  () => incident.value?.status === STATUS.PENDING_CLOSE && isOriginator.value,
);
const canResolve = computed(
  () => incident.value?.status === STATUS.IN_PROGRESS && isAssignee.value,
);
const canManage = computed(
  () => Boolean(incident.value) && isDeptManager.value && incident.value.status !== STATUS.CLOSED,
);
const canChangeTypology = computed(
  () =>
    canManage.value &&
    incident.value.status !== STATUS.PENDING_CLOSE,
);

const initialAttachments = computed(
  () => detail.value?.attachments.filter((attachment) => attachment.comment_id === null) || [],
);

const attachmentsByComment = computed(() => {
  const map = new Map();
  for (const attachment of detail.value?.attachments || []) {
    if (attachment.comment_id === null) continue;
    if (!map.has(attachment.comment_id)) map.set(attachment.comment_id, []);
    map.get(attachment.comment_id).push(attachment);
  }
  return map;
});

// ---------------------------------------------------------------------------
// Carga y descargas
// ---------------------------------------------------------------------------
const thumbUrls = reactive({});

function clearThumbs() {
  for (const url of Object.values(thumbUrls)) URL.revokeObjectURL(url);
  for (const key of Object.keys(thumbUrls)) delete thumbUrls[key];
}

async function loadThumbs() {
  clearThumbs();
  const images = (detail.value?.attachments || []).filter((attachment) =>
    attachment.mime_type.startsWith('image/'),
  );
  for (const attachment of images) {
    try {
      const file = await queries.attachment(attachment.id);
      const blob = new Blob([file.data], { type: file.mime_type || 'application/octet-stream' });
      thumbUrls[attachment.id] = URL.createObjectURL(blob);
    } catch {
      // Si no se puede previsualizar, se mostrará el icono genérico.
    }
  }
}

function resetUi() {
  commentText.value = '';
  clearCommentFiles();
  commentError.value = '';
  showRejectForm.value = false;
  rejectReason.value = '';
  rejectError.value = '';
  rejectBusy.value = false;
  followTargetId.value = '';
  reassignDeptId.value = '';
  newTypologyId.value = '';
  resolutionId.value = '';
  resolutionText.value = '';
  resolutionError.value = '';
  resolutionBusy.value = false;
  confirmModalOpen.value = false;
}

async function fetchDetail(showSpinner = true) {
  if (showSpinner) loading.value = true;
  try {
    const data = queries.detail(incidentId.value);
    detail.value = data;
    loadError.value = '';
    await loadThumbs();
  } catch (error) {
    detail.value = null;
    loadError.value = errorMessage(error);
    clearThumbs();
  } finally {
    loading.value = false;
  }
}

async function refreshDetail() {
  try {
    detail.value = queries.detail(incidentId.value);
    loadError.value = '';
    await loadThumbs();
  } catch (error) {
    loadError.value = errorMessage(error);
  }
}

onBeforeUnmount(clearThumbs);

async function downloadAttachment(attachment) {
  try {
    const file = await queries.attachment(attachment.id);
    const blob = new Blob([file.data], { type: file.mime_type || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = attachment.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2500);
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}

// ---------------------------------------------------------------------------
// Línea de tiempo
// ---------------------------------------------------------------------------
const EVENT_VISUALS = {
  created: { icon: 'ti-file-plus', tone: 'blue' },
  accepted: { icon: 'ti-player-play', tone: 'green' },
  resolution_proposed: { icon: 'ti-clock-check', tone: 'violet' },
  close_rejected: { icon: 'ti-alert-triangle', tone: 'red' },
  closed: { icon: 'ti-circle-check', tone: 'green' },
  reassigned: { icon: 'ti-arrows-exchange', tone: 'violet' },
  typology_changed: { icon: 'ti-tag', tone: 'blue' },
  follower_added: { icon: 'ti-user-plus', tone: '' },
  follower_removed: { icon: 'ti-user-minus', tone: '' },
};

function eventVisual(type) {
  return EVENT_VISUALS[type] || { icon: 'ti-point', tone: '' };
}

const timeline = computed(() => {
  if (!detail.value) return [];
  const events = detail.value.history.map((event) => ({
    key: `event-${event.id}`,
    order: event.id,
    kind: 'event',
    type: event.type,
    actor_name: event.actor_name,
    body: event.body,
    created_at: event.created_at,
  }));
  const comments = detail.value.comments.map((comment) => ({
    key: `comment-${comment.id}`,
    order: comment.id,
    kind: 'comment',
    actor_name: comment.user_name,
    body: comment.body,
    created_at: comment.created_at,
    attachments: attachmentsByComment.value.get(comment.id) || [],
  }));
  return [...events, ...comments].sort(
    (a, b) => a.created_at.localeCompare(b.created_at) || a.order - b.order,
  );
});

// ---------------------------------------------------------------------------
// Trazabilidad de estados
// ---------------------------------------------------------------------------
const TRACE_STEPS = [
  { key: STATUS.CREATED, label: 'Creada' },
  { key: STATUS.IN_PROGRESS, label: 'En curso' },
  { key: STATUS.PENDING_CLOSE, label: 'Cierre pendiente de confirmación' },
  { key: STATUS.CLOSED, label: 'Cerrada' },
];

const TRACE_LABELS = Object.fromEntries(TRACE_STEPS.map((step) => [step.key, step.label]));

const statusSteps = computed(() => {
  if (!detail.value) return [];
  const current = incident.value.status;
  const latest = {};
  for (const row of detail.value.statusHistory) latest[row.status] = row;
  const rejections = detail.value.history.filter((event) => event.type === 'close_rejected');

  return TRACE_STEPS.map((step) => {
    const entry = latest[step.key] || null;
    let stepState = 'pending';
    if (step.key === current) stepState = 'current';
    else if (entry) stepState = 'done';

    if (
      step.key === STATUS.PENDING_CLOSE &&
      stepState === 'done' &&
      current === STATUS.IN_PROGRESS &&
      entry
    ) {
      const lastRejection = rejections[rejections.length - 1];
      if (lastRejection && lastRejection.created_at >= entry.changed_at) stepState = 'reopened';
    }

    const note =
      stepState === 'current' && step.key === STATUS.IN_PROGRESS && entry?.note?.startsWith('Cierre rechazado')
        ? entry.note
        : '';

    return {
      ...step,
      state: stepState,
      meta: entry ? `${formatDateTime(entry.changed_at)} · ${entry.changed_by_name}` : 'Pendiente',
      note,
    };
  });
});

const statusHistoryDesc = computed(() => [...(detail.value?.statusHistory || [])].reverse());

// ---------------------------------------------------------------------------
// Acciones
// ---------------------------------------------------------------------------
const acceptBusy = ref(false);
const confirmModalOpen = ref(false);
const confirmBusy = ref(false);
const showRejectForm = ref(false);
const rejectReason = ref('');
const rejectError = ref('');
const rejectBusy = ref(false);

const resolutionId = ref('');
const resolutionText = ref('');
const resolutionError = ref('');
const resolutionBusy = ref(false);

const commentText = ref('');
const commentError = ref('');
const commentBusy = ref(false);

const followBusy = ref(false);
const followTargetId = ref('');
const followerBusyId = ref(null);

const reassignDeptId = ref('');
const reassignBusy = ref(false);
const newTypologyId = ref('');
const typologyBusy = ref(false);

const availableFollowers = computed(() => {
  const followerIds = new Set((detail.value?.followers || []).map((follower) => follower.user_id));
  return state.users.filter(
    (item) => item.active && item.id !== user.value?.id && !followerIds.has(item.id),
  );
});

const otherDepartments = computed(() =>
  state.departments.filter((department) => department.id !== incident.value?.department_id),
);

const otherTypologies = computed(() =>
  state.typologies.filter((typology) => typology.id !== incident.value?.typology_id),
);

async function acceptIncident() {
  acceptBusy.value = true;
  try {
    await actions.acceptIncident(incident.value.id);
    toast(`Has aceptado ${incident.value.code}. La incidencia está En curso y asignada a ti.`, 'success');
    await refreshDetail();
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    acceptBusy.value = false;
  }
}

async function submitResolution() {
  resolutionError.value = '';
  if (!resolutionId.value) {
    resolutionError.value = 'Selecciona una de las resoluciones disponibles.';
    return;
  }
  if (!resolutionText.value.trim()) {
    resolutionError.value = 'Escribe una explicación de la resolución.';
    return;
  }
  resolutionBusy.value = true;
  try {
    const originatorName = incident.value.originator_name;
    await actions.submitResolution(
      incident.value.id,
      Number(resolutionId.value),
      resolutionText.value.trim(),
    );
    resolutionId.value = '';
    resolutionText.value = '';
    toast(`Resolución propuesta. Se ha avisado a ${originatorName} para que confirme el cierre.`, 'success');
    await refreshDetail();
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    resolutionBusy.value = false;
  }
}

async function confirmClose() {
  confirmBusy.value = true;
  try {
    await actions.confirmClose(incident.value.id);
    confirmModalOpen.value = false;
    toast(`${incident.value.code} cerrada. Se ha avisado a la persona asignada y a los seguidores.`, 'success');
    await refreshDetail();
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    confirmBusy.value = false;
  }
}

async function rejectClose() {
  rejectError.value = '';
  if (!rejectReason.value.trim()) {
    rejectError.value = 'Indica el motivo por el que no aceptas el cierre.';
    return;
  }
  rejectBusy.value = true;
  try {
    const result = await actions.rejectClose(incident.value.id, rejectReason.value.trim());
    showRejectForm.value = false;
    rejectReason.value = '';
    if (result.managerNotified) {
      const sameAsAssignee = incident.value.department_manager_id === incident.value.assignee_id;
      toast(
        `Cierre rechazado. La incidencia vuelve a En curso y se ha avisado a ${incident.value.department_manager_name}, responsable de ${result.departmentName}${sameAsAssignee ? ' (que es también la persona asignada)' : ''}.`,
        'success',
      );
    } else {
      toast(
        `Cierre rechazado. La incidencia vuelve a En curso, pero ${result.departmentName} no tiene responsable configurado y no se pudo generar el aviso.`,
        'warning',
      );
    }
    await refreshDetail();
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    rejectBusy.value = false;
  }
}

async function onCommentFilesChange(event) {
  await addCommentFiles(event.target.files);
  event.target.value = '';
}

async function submitComment() {
  commentError.value = '';
  if (!commentText.value.trim() && commentFiles.value.length === 0) {
    commentError.value = 'Escribe un comentario o adjunta al menos un archivo.';
    return;
  }
  commentBusy.value = true;
  try {
    await actions.addComment(incident.value.id, commentText.value.trim(), commentPayload());
    commentText.value = '';
    clearCommentFiles();
    toast('Información añadida a la incidencia.', 'success');
    await refreshDetail();
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    commentBusy.value = false;
  }
}

async function followSelf() {
  if (!user.value || followBusy.value) return;
  followBusy.value = true;
  try {
    if (isFollowing.value) {
      await actions.removeFollower(incident.value.id, user.value.id);
      toast('Has dejado de seguir la incidencia.', 'success');
    } else {
      await actions.addFollower(incident.value.id, user.value.id);
      toast('Sigues la incidencia. Recibirás sus actualizaciones.', 'success');
    }
    await refreshDetail();
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    followBusy.value = false;
  }
}

async function addFollower() {
  const target = state.users.find((item) => item.id === Number(followTargetId.value));
  if (!target || followBusy.value) return;
  followBusy.value = true;
  try {
    await actions.addFollower(incident.value.id, target.id);
    followTargetId.value = '';
    toast(`${target.name} añadido/a como seguidor/a.`, 'success');
    await refreshDetail();
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    followBusy.value = false;
  }
}

async function removeFollower(follower) {
  if (followerBusyId.value === follower.user_id) return;
  followerBusyId.value = follower.user_id;
  const self = follower.user_id === user.value?.id;
  try {
    await actions.removeFollower(incident.value.id, follower.user_id);
    toast(
      self ? 'Has dejado de seguir la incidencia.' : `Has retirado a ${follower.user_name} como seguidor/a.`,
      'success',
    );
    await refreshDetail();
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    followerBusyId.value = null;
  }
}

function openRejectForm() {
  showRejectForm.value = true;
  rejectError.value = '';
}

async function reassign() {
  const target = state.departments.find((department) => department.id === Number(reassignDeptId.value));
  if (!target || reassignBusy.value) return;
  reassignBusy.value = true;
  try {
    await actions.reassignIncident(incident.value.id, target.id);
    reassignDeptId.value = '';
    toast(`Incidencia reasignada a ${target.name}. Queda pendiente de aceptación por ese departamento.`, 'success');
    await refreshDetail();
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    reassignBusy.value = false;
  }
}

async function changeTypology() {
  const target = state.typologies.find((typology) => typology.id === Number(newTypologyId.value));
  if (!target || typologyBusy.value) return;
  typologyBusy.value = true;
  try {
    await actions.changeTypology(incident.value.id, target.id);
    newTypologyId.value = '';
    toast(`Tipología cambiada a «${target.name}». Se ha notificado la actualización.`, 'success');
    await refreshDetail();
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    typologyBusy.value = false;
  }
}

watch(
  () => route.params.id,
  () => {
    resetUi();
    fetchDetail(true);
  },
  { immediate: true },
);

watch(
  () => state.dataEpoch,
  () => {
    resetUi();
    fetchDetail(false);
  },
);

function goToIncidents() {
  router.push('/incidencias');
}
</script>

<template>
  <div class="page">
    <RouterLink to="/incidencias" class="breadcrumb-back">
      <i class="ti ti-arrow-left"></i> Volver a incidencias
    </RouterLink>

    <div v-if="loading && !incident" class="card-panel loading-screen" style="min-height: 320px">
      <div>
        <div class="spinner"></div>
        Cargando incidencia…
      </div>
    </div>

    <div v-else-if="!incident" class="card-panel access-card">
      <div class="access-icon"><i class="ti ti-file-off"></i></div>
      <h1>No se pudo abrir la incidencia</h1>
      <p>{{ loadError || 'La incidencia no existe o ha dejado de estar disponible.' }}</p>
      <button type="button" class="btn btn-primary" @click="goToIncidents">
        <i class="ti ti-arrow-left"></i> Volver al listado
      </button>
    </div>

    <div v-else class="detail-layout">
      <!-- ============================ Columna principal ============================ -->
      <div class="detail-main">
        <section class="card-panel incident-hero">
          <div class="incident-hero-top">
            <span class="cell-code" style="font-size: 12.5px">{{ incident.code }}</span>
            <StatusBadge :status="incident.status" full />
            <span class="tag"><i class="ti ti-eye"></i> {{ incident.followers_count }} {{ incident.followers_count === 1 ? 'seguidor' : 'seguidores' }}</span>
          </div>
          <h1>{{ incident.title }}</h1>
          <div class="incident-meta">
            <span class="tag teal"><i class="ti ti-tag"></i> {{ incident.typology_name }}</span>
            <span class="tag"><i class="ti ti-building-community"></i> {{ incident.department_name }}</span>
            <span class="tag"><i class="ti ti-calendar-event"></i> Abierta el {{ formatDateTime(incident.created_at) }}</span>
            <span v-if="incident.closed_at" class="tag" style="color: #0f7a5f; background: var(--success-soft)">
              <i class="ti ti-circle-check"></i> Cerrada el {{ formatDateTime(incident.closed_at) }}
            </span>
          </div>
        </section>

        <!-- Aceptar incidencia -->
        <section v-if="canAccept" class="action-panel teal">
          <div class="action-panel-main">
            <span class="action-panel-icon"><i class="ti ti-hand-grab"></i></span>
            <div>
              <strong>Pendiente de aceptación</strong>
              <span>Perteneces a {{ incident.department_name }}. Acéptala para pasar a En curso y quedar asignada a ti.</span>
            </div>
          </div>
          <div class="action-panel-actions">
            <button type="button" class="btn btn-primary" :disabled="acceptBusy" @click="acceptIncident">
              <span v-if="acceptBusy" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
              <i v-else class="ti ti-hand-grab"></i>
              {{ acceptBusy ? 'Aceptando…' : 'Aceptar incidencia' }}
            </button>
          </div>
        </section>

        <!-- Confirmar o rechazar cierre -->
        <section v-if="canConfirmClose" class="action-panel violet">
          <div class="action-panel-main">
            <span class="action-panel-icon"><i class="ti ti-clock-check"></i></span>
            <div>
              <strong>Cierre pendiente de tu confirmación</strong>
              <span>
                {{ incident.assignee_name }} propone cerrar la incidencia con «{{ incident.resolution_label }}».
                Revisa la explicación y decide si aceptas la resolución.
              </span>
            </div>
          </div>
          <div class="action-panel-actions">
            <button type="button" class="btn btn-primary" @click="confirmModalOpen = true">
              <i class="ti ti-circle-check"></i> Confirmar cierre
            </button>
            <button type="button" class="btn btn-soft-danger" @click="openRejectForm">
              <i class="ti ti-x"></i> Rechazar cierre
            </button>
          </div>
        </section>

        <section v-if="showRejectForm && canConfirmClose" class="card-panel reject-box" style="margin-top: 0; padding: 17px 20px">
          <h4>Rechazar el cierre</h4>
          <p class="form-hint mb-2">
            Explica por qué no aceptas la resolución. La incidencia volverá a En curso y se avisará al responsable de
            {{ incident.department_name }}<template v-if="incident.department_manager_id === incident.assignee_id">, que en este caso es también la persona asignada</template>.
          </p>
          <label for="reject-reason" class="visually-hidden">Motivo del rechazo</label>
          <textarea
            id="reject-reason"
            v-model="rejectReason"
            class="form-control"
            :class="{ 'is-invalid': rejectError }"
            rows="3"
            maxlength="3000"
            placeholder="Ej.: El problema sigue reproduciéndose cuando…"
            @input="rejectError = ''"
          ></textarea>
          <p v-if="rejectError" class="form-error">{{ rejectError }}</p>
          <div class="d-flex flex-wrap gap-2 justify-content-end mt-3">
            <button type="button" class="btn btn-white btn-sm" :disabled="rejectBusy" @click="showRejectForm = false">
              Cancelar
            </button>
            <button type="button" class="btn btn-danger btn-sm" :disabled="rejectBusy" @click="rejectClose">
              <span v-if="rejectBusy" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
              <i v-else class="ti ti-send"></i>
              {{ rejectBusy ? 'Enviando…' : 'Enviar rechazo' }}
            </button>
          </div>
        </section>

        <div v-if="canResolve && incident.status === STATUS.IN_PROGRESS" class="soft-note">
          <i class="ti ti-info-circle"></i>
          <span>
            Eres la persona asignada. Cuando tengas la solución, elige una resolución disponible y explica qué has hecho
            en el bloque «Proponer resolución y cierre» que aparece más abajo.
          </span>
        </div>

        <div v-if="isAssignee && incident.status === STATUS.PENDING_CLOSE" class="soft-note violet">
          <i class="ti ti-clock-check"></i>
          <span>
            Has propuesto el cierre con «{{ incident.resolution_label }}». Queda pendiente de que
            <strong>{{ incident.originator_name }}</strong> confirme si acepta la resolución.
          </span>
        </div>

        <!-- Descripción, adjuntos y resolución -->
        <section class="card-panel">
          <div class="card-panel-header">
            <div>
              <h2 class="card-panel-title"><i class="ti ti-file-text"></i> Descripción</h2>
              <p class="card-panel-subtitle">
                Aportada por {{ incident.originator_name }} · {{ formatDateTime(incident.created_at) }}
              </p>
            </div>
          </div>
          <div class="description-body">{{ incident.description }}</div>

          <div v-if="initialAttachments.length" class="initial-attachments">
            <button
              v-for="attachment in initialAttachments"
              :key="attachment.id"
              type="button"
              class="attachment-pill"
              :title="`Descargar ${attachment.filename}`"
              @click="downloadAttachment(attachment)"
            >
              <span class="attachment-pill-thumb">
                <img v-if="thumbUrls[attachment.id]" :src="thumbUrls[attachment.id]" :alt="attachment.filename" />
                <i v-else class="ti" :class="attachment.mime_type.includes('pdf') ? 'ti-file-type-pdf' : 'ti-paperclip'"></i>
              </span>
              <span class="min-w-0 text-start">
                <span class="d-block text-truncate" style="max-width: 230px">{{ attachment.filename }}</span>
                <small>{{ fileSize(attachment.size) }} · descargar</small>
              </span>
            </button>
          </div>

          <div v-if="incident.status === STATUS.PENDING_CLOSE && incident.resolution_id" class="resolution-proposal">
            <div class="resolution-proposal-head">
              <i class="ti ti-circle-check"></i>
              <strong>Resolución propuesta para el cierre</strong>
            </div>
            <div class="resolution-proposal-body">
              <span class="res-label"><i class="ti ti-check"></i> {{ incident.resolution_label }}</span>
              <p>{{ incident.resolution_text }}</p>
            </div>
          </div>

          <form v-if="canResolve" class="resolution-form" novalidate @submit.prevent="submitResolution">
            <h3><i class="ti ti-list-check"></i> Proponer resolución y cierre</h3>
            <p>
              Elige una resolución disponible para «{{ incident.typology_name }}» y explica qué has hecho. Después,
              {{ incident.originator_name }} deberá confirmar el cierre.
            </p>
            <div class="row g-3">
              <div class="col-md-5">
                <label for="resolution-select" class="form-label">Resolución disponible <span class="req">*</span></label>
                <select
                  id="resolution-select"
                  v-model="resolutionId"
                  class="form-select"
                  :class="{ 'is-invalid': resolutionError }"
                  @change="resolutionError = ''"
                >
                  <option value="" disabled>Selecciona una resolución…</option>
                  <option v-for="resolution in detail.resolutions" :key="resolution.id" :value="resolution.id">
                    {{ resolution.name }}
                  </option>
                </select>
                <p v-if="detail.resolutions.length === 0" class="form-error">
                  Esta tipología no tiene resoluciones configuradas. Pide a administración que añada alguna.
                </p>
              </div>
              <div class="col-md-7">
                <label for="resolution-text" class="form-label">Explicación de la resolución <span class="req">*</span></label>
                <textarea
                  id="resolution-text"
                  v-model="resolutionText"
                  class="form-control"
                  :class="{ 'is-invalid': resolutionError }"
                  rows="3"
                  maxlength="6000"
                  placeholder="Explica brevemente qué has hecho para resolver la incidencia…"
                  @input="resolutionError = ''"
                ></textarea>
              </div>
            </div>
            <p v-if="resolutionError" class="form-error">{{ resolutionError }}</p>
            <div class="d-flex justify-content-end mt-3">
              <button type="submit" class="btn btn-primary" :disabled="resolutionBusy || detail.resolutions.length === 0">
                <span v-if="resolutionBusy" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                <i v-else class="ti ti-send"></i>
                {{ resolutionBusy ? 'Enviando…' : 'Proponer cierre' }}
              </button>
            </div>
          </form>
        </section>

        <!-- Actividad e histórico -->
        <section class="card-panel">
          <div class="card-panel-header">
            <div>
              <h2 class="card-panel-title"><i class="ti ti-history"></i> Actividad e histórico</h2>
              <p class="card-panel-subtitle">Comentarios, cambios de estado y decisiones, en orden cronológico.</p>
            </div>
            <span class="count-chip">{{ timeline.length }} {{ timeline.length === 1 ? 'entrada' : 'entradas' }}</span>
          </div>

          <div class="activity-list">
            <template v-for="item in timeline" :key="item.key">
              <article v-if="item.kind === 'comment'" class="activity-item comment">
                <UserAvatar :name="item.actor_name" size="md" />
                <div class="activity-content">
                  <div class="activity-head">
                    <strong>{{ item.actor_name }}</strong>
                    <span>comentó</span>
                    <time :title="formatDateTime(item.created_at)">{{ timeAgo(item.created_at) }}</time>
                  </div>
                  <div class="activity-bubble">
                    <div v-if="item.body" class="activity-text">{{ item.body }}</div>
                    <div v-if="item.attachments.length" class="comment-attachments">
                      <button
                        v-for="attachment in item.attachments"
                        :key="attachment.id"
                        type="button"
                        class="attachment-pill"
                        :title="`Descargar ${attachment.filename}`"
                        @click="downloadAttachment(attachment)"
                      >
                        <span class="attachment-pill-thumb">
                          <img v-if="thumbUrls[attachment.id]" :src="thumbUrls[attachment.id]" :alt="attachment.filename" />
                          <i v-else class="ti" :class="attachment.mime_type.includes('pdf') ? 'ti-file-type-pdf' : 'ti-paperclip'"></i>
                        </span>
                        <span class="min-w-0 text-start">
                          <span class="d-block text-truncate" style="max-width: 220px">{{ attachment.filename }}</span>
                          <small>{{ fileSize(attachment.size) }} · descargar</small>
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>

              <article v-else class="activity-item system">
                <span class="activity-event-icon" :class="eventVisual(item.type).tone">
                  <i class="ti" :class="eventVisual(item.type).icon"></i>
                </span>
                <div class="activity-content">
                  <div class="activity-head">
                    <strong>{{ item.actor_name }}</strong>
                    <time :title="formatDateTime(item.created_at)">{{ timeAgo(item.created_at) }}</time>
                  </div>
                  <div class="activity-text">{{ item.body }}</div>
                </div>
              </article>
            </template>
          </div>

          <form class="composer" novalidate @submit.prevent="submitComment">
            <div class="composer-row">
              <UserAvatar :name="user?.name || ''" size="md" class="d-none d-sm-inline-grid" />
              <div class="composer-body">
                <div v-if="incident.status === STATUS.CLOSED" class="closed-note mb-2">
                  <i class="ti ti-lock"></i> La incidencia está cerrada. Puedes seguir aportando información, pero ya no cambiará su estado.
                </div>
                <label for="comment-body" class="visually-hidden">Añadir información a la incidencia</label>
                <textarea
                  id="comment-body"
                  v-model="commentText"
                  class="form-control"
                  :class="{ 'is-invalid': commentError }"
                  rows="3"
                  maxlength="6000"
                  placeholder="Añade información relevante para la incidencia…"
                  @input="commentError = ''"
                ></textarea>

                <div v-if="commentFiles.length" class="attach-grid">
                  <div v-for="item in commentFiles" :key="item.key" class="attach-item">
                    <span class="attach-thumb">
                      <img v-if="item.previewUrl" :src="item.previewUrl" :alt="item.name" />
                      <i v-else class="ti" :class="item.type.includes('pdf') ? 'ti-file-type-pdf' : 'ti-paperclip'"></i>
                    </span>
                    <span class="attach-info">
                      <span class="attach-name">{{ item.name }}</span>
                      <span class="attach-size">{{ fileSize(item.size) }}</span>
                    </span>
                    <button type="button" class="attach-remove" :aria-label="`Quitar ${item.name}`" @click="removeCommentFile(item.key)">
                      <i class="ti ti-x"></i>
                    </button>
                  </div>
                </div>

                <p v-if="commentError" class="form-error">{{ commentError }}</p>

                <div class="composer-toolbar">
                  <div class="d-flex flex-wrap gap-2 align-items-center">
                    <label class="btn btn-soft btn-sm mb-0">
                      <input type="file" multiple class="visually-hidden" @change="onCommentFilesChange" />
                      <i class="ti ti-paperclip"></i> Adjuntar archivos
                    </label>
                    <span class="composer-hint">Visible para todo el personal · queda registrado quién lo añade</span>
                  </div>
                  <button type="submit" class="btn btn-primary btn-sm" :disabled="commentBusy">
                    <span v-if="commentBusy" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                    <i v-else class="ti ti-send"></i>
                    {{ commentBusy ? 'Publicando…' : 'Añadir información' }}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </section>
      </div>

      <!-- ============================ Columna lateral ============================ -->
      <aside class="detail-side">
        <!-- Estado y trazabilidad -->
        <section class="card-panel side-card-pad">
          <h3 class="detail-side-title">
            <span><i class="ti ti-list-check"></i> Estado y trazabilidad</span>
            <StatusBadge :status="incident.status" />
          </h3>

          <ul class="status-trace">
            <li v-for="step in statusSteps" :key="step.key">
              <span class="trace-dot" :class="step.state" aria-hidden="true"></span>
              <div class="trace-body">
                <div class="trace-title" :class="{ pending: step.state === 'pending' }">
                  {{ step.label }}
                  <span v-if="step.state === 'reopened'" class="tag amber" style="padding: 1px 6px; font-size: 10px">Rechazado</span>
                </div>
                <div class="trace-meta">{{ step.meta }}</div>
                <div v-if="step.note" class="trace-note">{{ step.note }}</div>
              </div>
            </li>
          </ul>

          <div class="trace-history">
            <p class="trace-history-title">Registro completo de estados</p>
            <div
              v-for="row in statusHistoryDesc"
              :key="row.id"
              class="trace-history-row"
              :title="`${row.changed_by_name}${row.note ? ` · ${row.note}` : ''} · ${formatDateTime(row.changed_at)}`"
            >
              <span>{{ TRACE_LABELS[row.status] }}</span>
              <span>{{ formatCompactDateTime(row.changed_at) }}</span>
            </div>
          </div>
        </section>

        <!-- Personas -->
        <section class="card-panel side-card-pad">
          <h3 class="detail-side-title"><span><i class="ti ti-users"></i> Personas</span></h3>
          <div class="people-list">
            <div class="person-row">
              <UserAvatar :name="incident.originator_name" size="md" />
              <div class="person-row-text">
                <span class="person-row-label">Originante</span>
                <span class="person-row-name">{{ incident.originator_name }}</span>
                <span class="person-row-sub">{{ incident.originator_email }}</span>
              </div>
            </div>

            <div v-if="incident.assignee_name" class="person-row">
              <UserAvatar :name="incident.assignee_name" size="md" />
              <div class="person-row-text">
                <span class="person-row-label">Persona asignada</span>
                <span class="person-row-name">{{ incident.assignee_name }}</span>
                <span class="person-row-sub">{{ incident.assignee_email }}</span>
              </div>
            </div>
            <div v-else class="person-row">
              <span class="avatar avatar-md" style="color: #8f96b0; background: #eef1f7"><i class="ti ti-user-off"></i></span>
              <div class="person-row-text">
                <span class="person-row-label">Persona asignada</span>
                <span class="person-row-name" style="color: var(--muted)">Sin asignar</span>
                <span class="person-row-sub">Pendiente de aceptación</span>
              </div>
            </div>

            <div class="person-row">
              <span class="avatar avatar-md" style="color: #1d5fc4; background: var(--info-soft)"><i class="ti ti-building-community"></i></span>
              <div class="person-row-text">
                <span class="person-row-label">Departamento</span>
                <span class="person-row-name">{{ incident.department_name }}</span>
                <span class="person-row-sub">Buzón: {{ incident.department_email }}</span>
              </div>
            </div>

            <div v-if="incident.department_manager_name" class="person-row">
              <UserAvatar :name="incident.department_manager_name" size="md" />
              <div class="person-row-text">
                <span class="person-row-label">Responsable del departamento</span>
                <span class="person-row-name">{{ incident.department_manager_name }}</span>
                <span class="person-row-sub">{{ incident.department_manager_email }}</span>
              </div>
            </div>
            <div v-else class="soft-note warning" style="font-size: 11.5px; padding: 8px 10px">
              <i class="ti ti-alert-triangle"></i>
              <span>Este departamento no tiene responsable asignado.</span>
            </div>
          </div>
        </section>

        <!-- Seguidores -->
        <section class="card-panel side-card-pad">
          <h3 class="detail-side-title">
            <span><i class="ti ti-eye"></i> Seguidores</span>
            <span class="count-chip">{{ detail.followers.length }}</span>
          </h3>

          <div v-if="detail.followers.length" class="followers-list">
            <div v-for="follower in detail.followers" :key="follower.user_id" class="follower-row">
              <UserAvatar :name="follower.user_name" size="sm" />
              <div class="follower-main">
                <span class="follower-name">
                  {{ follower.user_name }}
                  <span v-if="follower.user_id === incident.originator_id" class="text-muted-app fw-normal">· originante</span>
                  <span v-else-if="follower.user_id === incident.assignee_id" class="text-muted-app fw-normal">· asignado/a</span>
                  <span v-if="!follower.user_active" class="role-tag off ms-1">Inactivo</span>
                </span>
                <span class="follower-meta" :title="`${follower.added_by_name} · ${formatDateTime(follower.added_at)}`">
                  <template v-if="follower.user_id === follower.added_by">Se añadió {{ timeAgo(follower.added_at) }}</template>
                  <template v-else>Añadido por {{ follower.added_by_name }} · {{ timeAgo(follower.added_at) }}</template>
                </span>
              </div>
              <button
                v-if="canRemoveFollower(incident, follower, user)"
                type="button"
                class="btn btn-icon btn-sm btn-soft-danger"
                :title="follower.user_id === user?.id ? 'Dejar de seguir' : `Retirar a ${follower.user_name}`"
                :aria-label="follower.user_id === user?.id ? 'Dejar de seguir' : `Retirar a ${follower.user_name}`"
                :disabled="followerBusyId === follower.user_id"
                @click="removeFollower(follower)"
              >
                <i class="ti ti-x"></i>
              </button>
            </div>
          </div>
          <p v-else class="small text-muted-app mb-3">Nadie sigue esta incidencia todavía.</p>

          <div class="follow-controls">
            <button
              type="button"
              class="btn btn-sm w-100"
              :class="isFollowing ? 'btn-white' : 'btn-soft-primary'"
              :disabled="followBusy"
              @click="followSelf"
            >
              <i class="ti" :class="isFollowing ? 'ti-eye-off' : 'ti-eye-plus'"></i>
              {{ isFollowing ? 'Dejar de seguir' : 'Seguir esta incidencia' }}
            </button>

            <template v-if="availableFollowers.length">
              <label for="add-follower" class="visually-hidden">Añadir seguidor</label>
              <div class="d-flex gap-2">
                <select id="add-follower" v-model="followTargetId" class="form-select form-select-sm">
                  <option value="">Añadir a otra persona…</option>
                  <option v-for="candidate in availableFollowers" :key="candidate.id" :value="candidate.id">
                    {{ candidate.name }} · {{ candidate.department_name }}
                  </option>
                </select>
                <button type="button" class="btn btn-soft-primary btn-sm" :disabled="!followTargetId || followBusy" @click="addFollower">
                  Añadir
                </button>
              </div>
            </template>
            <p class="form-hint mb-0">
              Cualquier persona puede seguir la incidencia o añadir a otra. Queda registrado quién añadió a cada seguidor.
            </p>
          </div>
        </section>

        <!-- Herramientas de responsable -->
        <section v-if="canManage" class="card-panel side-card-pad">
          <h3 class="detail-side-title">
            <span><i class="ti ti-shield-check"></i> Herramientas de responsable</span>
          </h3>
          <div class="manager-tools">
            <div>
              <label for="reassign-department" class="manager-tool-label">
                <i class="ti ti-arrows-exchange"></i> Reasignar a otro departamento
              </label>
              <div class="manager-tool-row">
                <select id="reassign-department" v-model="reassignDeptId" class="form-select form-select-sm">
                  <option value="" disabled>Elige departamento…</option>
                  <option v-for="department in otherDepartments" :key="department.id" :value="department.id">
                    {{ department.name }}
                  </option>
                </select>
                <button
                  type="button"
                  class="btn btn-soft-violet btn-sm"
                  :disabled="!reassignDeptId || reassignBusy"
                  @click="reassign"
                >
                  <span v-if="reassignBusy" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                  Reasignar
                </button>
              </div>
              <p class="form-hint mb-0">
                <template v-if="incident.status === STATUS.CREATED">
                  Pasará a estar pendiente de aceptación por el nuevo departamento.
                </template>
                <template v-else>
                  Se anulará la persona asignada y la incidencia volverá a Creada para que el nuevo departamento la acepte.
                </template>
              </p>
            </div>

            <div>
              <label for="change-typology" class="manager-tool-label">
                <i class="ti ti-tag"></i> Cambiar tipología
              </label>
              <div class="manager-tool-row">
                <select id="change-typology" v-model="newTypologyId" class="form-select form-select-sm" :disabled="!canChangeTypology">
                  <option value="" disabled>Elige tipología…</option>
                  <option v-for="typology in otherTypologies" :key="typology.id" :value="typology.id">
                    {{ typology.name }}
                  </option>
                </select>
                <button
                  type="button"
                  class="btn btn-soft-primary btn-sm"
                  :disabled="!canChangeTypology || !newTypologyId || typologyBusy"
                  @click="changeTypology"
                >
                  <span v-if="typologyBusy" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                  Cambiar
                </button>
              </div>
              <p v-if="!canChangeTypology" class="form-hint mb-0" style="color: #94590a">
                No se puede cambiar mientras hay una propuesta de cierre pendiente de confirmación.
              </p>
              <p v-else class="form-hint mb-0">Se notificará como actualización a originante, asignado y seguidores.</p>
            </div>
          </div>
        </section>
      </aside>
    </div>

    <!-- Confirmación de cierre -->
    <BaseModal
      :show="confirmModalOpen"
      title="Confirmar el cierre de la incidencia"
      :subtitle="`${incident?.code || ''} · ${incident?.title || ''}`"
      size="sm"
      @update:show="confirmModalOpen = $event"
    >
      <div class="soft-note violet mb-3">
        <i class="ti ti-circle-check"></i>
        <span>
          Resolución: <strong>{{ incident?.resolution_label }}</strong>
        </span>
      </div>
      <p class="mb-0" style="font-size: 13px; color: var(--ink-soft)">
        Al confirmar, la incidencia pasará a <strong>Cerrada</strong> y se avisará a la persona asignada y a los
        seguidores. Esta acción no se puede deshacer.
      </p>
      <template #footer>
        <button type="button" class="btn btn-white" :disabled="confirmBusy" @click="confirmModalOpen = false">Cancelar</button>
        <button type="button" class="btn btn-primary" :disabled="confirmBusy" @click="confirmClose">
          <span v-if="confirmBusy" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
          <i v-else class="ti ti-circle-check"></i>
          Confirmar cierre
        </button>
      </template>
    </BaseModal>
  </div>
</template>
