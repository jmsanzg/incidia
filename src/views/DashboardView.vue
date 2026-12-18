<script setup>
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  state,
  currentUser,
  managedDepartments,
  actions,
  toast,
} from '../stores/app.js';
import { STATUS } from '../domain/constants.js';
import { errorMessage, formatLongDate, timeAgo } from '../utils/format.js';
import StatusBadge from '../components/StatusBadge.vue';
import UserAvatar from '../components/UserAvatar.vue';

const router = useRouter();
const acceptingId = ref(null);

const user = computed(() => currentUser.value);
const live = (incident) => incident.status !== STATUS.CLOSED;

const greeting = computed(() => {
  const hour = new Date().getHours();
  const prefix = hour < 13 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches';
  return `${prefix}, ${user.value?.name?.split(' ')[0] || ''}`;
});

const today = computed(() => formatLongDate(new Date()));

const pendingAcceptance = computed(() =>
  state.incidents
    .filter((incident) => incident.status === STATUS.CREATED && incident.department_id === user.value?.department_id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at)),
);

const openedByMe = computed(() =>
  state.incidents.filter((incident) => incident.originator_id === user.value?.id),
);

const assignedToMe = computed(() =>
  state.incidents.filter((incident) => incident.assignee_id === user.value?.id),
);

function includesFollower(incident, userId) {
  if (!incident.follower_ids) return false;
  return String(incident.follower_ids).split(',').includes(String(userId));
}

const followingLive = computed(() =>
  state.incidents.filter((incident) => live(incident) && includesFollower(incident, user.value?.id)),
);

const myTeamDepartments = computed(() => managedDepartments.value.map((department) => department.id));

const teamAssigned = computed(() => {
  if (myTeamDepartments.value.length === 0) return [];
  const teamMembers = new Set(
    state.users
      .filter((member) => myTeamDepartments.value.includes(member.department_id))
      .map((member) => member.id),
  );
  return state.incidents.filter(
    (incident) => incident.assignee_id && teamMembers.has(incident.assignee_id),
  );
});

const teamLabel = computed(() =>
  managedDepartments.value.map((department) => department.name).join(' · '),
);

const confirmationsPending = computed(() =>
  openedByMe.value.filter((incident) => incident.status === STATUS.PENDING_CLOSE),
);

function preview(list, max = 5) {
  return list.slice(0, max);
}

async function accept(incident) {
  acceptingId.value = incident.id;
  try {
    await actions.acceptIncident(incident.id);
    toast(`Has aceptado ${incident.code}. Ahora está En curso y asignada a ti.`, 'success');
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    acceptingId.value = null;
  }
}

function goToIncident(id) {
  router.push(`/incidencias/${id}`);
}

const stats = computed(() => [
  {
    label: 'Abiertas por mí',
    value: openedByMe.value.filter(live).length,
    hint: `${openedByMe.value.length} en total, incluidas cerradas`,
    icon: 'ti-file-plus',
    tone: 'blue',
  },
  {
    label: 'Asignadas a mí',
    value: assignedToMe.value.filter(live).length,
    hint: 'Incidencias que gestionas',
    icon: 'ti-user-check',
    tone: 'teal',
  },
  {
    label: 'Por aceptar en mi departamento',
    value: pendingAcceptance.value.length,
    hint: 'Creadas y sin asignar',
    icon: 'ti-inbox',
    tone: 'amber',
  },
  {
    label: 'Siguiendo activas',
    value: followingLive.value.length,
    hint: 'Incidencias vivas que sigues',
    icon: 'ti-eye',
    tone: 'violet',
  },
]);
</script>

<template>
  <div class="page">
    <section class="dashboard-hello">
      <div>
        <span class="hello-date"><i class="ti ti-calendar-event"></i> {{ today }}</span>
        <h1>{{ greeting }}</h1>
        <p>
          Este es tu tablero de incidencias. Revisa lo que tienes pendiente, lo que has abierto y las incidencias
          que sigues.
        </p>
      </div>
      <div class="hello-actions">
        <RouterLink to="/incidencias/nueva" class="btn btn-primary">
          <i class="ti ti-plus"></i> Nueva incidencia
        </RouterLink>
        <RouterLink to="/incidencias" class="btn btn-white">
          <i class="ti ti-list"></i> Ver todas
        </RouterLink>
      </div>
    </section>

    <div v-if="confirmationsPending.length" class="soft-note violet mb-3" style="align-items: center">
      <i class="ti ti-clock-check"></i>
      <span class="flex-grow-1">
        Tienes <strong>{{ confirmationsPending.length }}</strong>
        {{ confirmationsPending.length === 1 ? 'propuesta de cierre pendiente' : 'propuestas de cierre pendientes' }}
        de confirmar:
        <RouterLink :to="`/incidencias/${confirmationsPending[0].id}`" class="fw-650">{{ confirmationsPending[0].code }}</RouterLink>
        <template v-if="confirmationsPending.length > 1">
          y {{ confirmationsPending.length - 1 }} más.
        </template>
      </span>
      <RouterLink :to="`/incidencias/${confirmationsPending[0].id}`" class="btn btn-soft-violet btn-sm">
        Revisar cierre
      </RouterLink>
    </div>

    <section class="stats-grid" aria-label="Resumen del tablero">
      <article v-for="stat in stats" :key="stat.label" class="stat-card">
        <span class="stat-icon" :class="stat.tone"><i class="ti" :class="stat.icon"></i></span>
        <div class="stat-text">
          <span class="stat-label">{{ stat.label }}</span>
          <span class="stat-value">{{ stat.value }}</span>
          <span class="stat-hint">{{ stat.hint }}</span>
        </div>
      </article>
    </section>

    <div class="dashboard-grid">
      <!-- Pendientes de aceptación en el departamento -->
      <section class="card-panel">
        <div class="card-panel-header">
          <div>
            <h2 class="card-panel-title">
              <i class="ti ti-inbox"></i> Por aceptar en {{ user?.department_name ? user.department_name : 'tu departamento' }}
            </h2>
            <p class="card-panel-subtitle">Incidencias creadas para tu departamento que aún no ha aceptado nadie.</p>
          </div>
          <span class="count-chip" :class="pendingAcceptance.length ? 'warn' : ''">{{ pendingAcceptance.length }}</span>
        </div>

        <div class="card-panel-body pt-3 pb-2">
          <div v-if="pendingAcceptance.length === 0" class="dash-empty" style="border-top: 0; padding-top: 14px">
            <i class="ti ti-checkbox"></i>
            <strong>Nada pendiente de aceptar</strong>
            <span>Cuando alguien abra una incidencia para tu departamento aparecerá aquí.</span>
          </div>

          <div v-else class="dash-list">
            <article v-for="incident in pendingAcceptance" :key="incident.id" class="dash-item" style="padding-left: 0; padding-right: 0">
              <div class="dash-item-main">
                <div class="dash-item-code">
                  <span class="cell-code">{{ incident.code }}</span>
                  <StatusBadge :status="incident.status" />
                </div>
                <RouterLink :to="`/incidencias/${incident.id}`" class="dash-item-title">{{ incident.title }}</RouterLink>
                <div class="dash-item-meta">
                  <span><i class="ti ti-user"></i> {{ incident.originator_name }}</span>
                  <span><i class="ti ti-tag"></i> {{ incident.typology_name }}</span>
                  <span><i class="ti ti-clock"></i> {{ timeAgo(incident.created_at) }}</span>
                </div>
              </div>
              <div class="dash-item-side">
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  :disabled="acceptingId === incident.id"
                  @click="accept(incident)"
                >
                  <span v-if="acceptingId === incident.id" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
                  <i v-else class="ti ti-hand-grab"></i>
                  Aceptar
                </button>
                <button type="button" class="btn btn-link btn-sm p-0" @click="goToIncident(incident.id)">
                  Ver detalle <i class="ti ti-arrow-right"></i>
                </button>
              </div>
            </article>
          </div>
        </div>
      </section>

      <!-- Asignadas a mí -->
      <section class="card-panel">
        <div class="card-panel-header">
          <div>
            <h2 class="card-panel-title">
              <i class="ti ti-user-check"></i> Asignadas a mí
            </h2>
            <p class="card-panel-subtitle">Incidencias que estás gestionando como persona asignada.</p>
          </div>
          <span class="count-chip accent">{{ assignedToMe.length }}</span>
        </div>

        <div class="card-panel-body pt-3 pb-2">
          <div v-if="assignedToMe.length === 0" class="dash-empty" style="border-top: 0; padding-top: 14px">
            <i class="ti ti-user-check"></i>
            <strong>No tienes incidencias asignadas</strong>
            <span>Acepta una incidencia pendiente de tu departamento para empezar a gestionarla.</span>
          </div>
          <div v-else class="dash-list">
            <article v-for="incident in preview(assignedToMe)" :key="incident.id" class="dash-item" style="padding-left: 0; padding-right: 0">
              <div class="dash-item-main">
                <div class="dash-item-code">
                  <span class="cell-code">{{ incident.code }}</span>
                  <StatusBadge :status="incident.status" />
                </div>
                <RouterLink :to="`/incidencias/${incident.id}`" class="dash-item-title">{{ incident.title }}</RouterLink>
                <div class="dash-item-meta">
                  <span><i class="ti ti-user"></i> {{ incident.originator_name }}</span>
                  <span><i class="ti ti-tag"></i> {{ incident.typology_name }}</span>
                </div>
              </div>
              <div class="dash-item-side">
                <span class="dash-item-time">{{ timeAgo(incident.updated_at) }}</span>
                <RouterLink :to="`/incidencias/${incident.id}`" class="btn btn-soft btn-sm">Abrir</RouterLink>
              </div>
            </article>
          </div>
          <div v-if="assignedToMe.length > 5" class="text-center pb-2 pt-1">
            <RouterLink :to="{ path: '/incidencias', query: { scope: 'assigned' } }" class="btn btn-link btn-sm">
              Ver las {{ assignedToMe.length }} asignadas <i class="ti ti-arrow-right"></i>
            </RouterLink>
          </div>
        </div>
      </section>

      <!-- Abiertas por mí -->
      <section class="card-panel">
        <div class="card-panel-header">
          <div>
            <h2 class="card-panel-title">
              <i class="ti ti-file-plus"></i> Abiertas por mí
            </h2>
            <p class="card-panel-subtitle">Incidencias que has aperturado, en cualquier estado.</p>
          </div>
          <span class="count-chip">{{ openedByMe.length }}</span>
        </div>

        <div class="card-panel-body pt-3 pb-2">
          <div v-if="openedByMe.length === 0" class="dash-empty" style="border-top: 0; padding-top: 14px">
            <i class="ti ti-file-plus"></i>
            <strong>Aún no has abierto incidencias</strong>
            <span>Cuando detectes algo que deba resolverse, ábrela y quedará registrada aquí.</span>
          </div>
          <div v-else class="dash-list">
            <article v-for="incident in preview(openedByMe)" :key="incident.id" class="dash-item" style="padding-left: 0; padding-right: 0">
              <div class="dash-item-main">
                <div class="dash-item-code">
                  <span class="cell-code">{{ incident.code }}</span>
                  <StatusBadge :status="incident.status" />
                </div>
                <RouterLink :to="`/incidencias/${incident.id}`" class="dash-item-title">{{ incident.title }}</RouterLink>
                <div class="dash-item-meta">
                  <span><i class="ti ti-building-community"></i> {{ incident.department_name }}</span>
                  <span><i class="ti ti-user-check"></i> {{ incident.assignee_name || 'Sin asignar' }}</span>
                </div>
              </div>
              <div class="dash-item-side">
                <span class="dash-item-time">{{ timeAgo(incident.updated_at) }}</span>
                <RouterLink :to="`/incidencias/${incident.id}`" class="btn btn-soft btn-sm">Abrir</RouterLink>
              </div>
            </article>
          </div>
          <div v-if="openedByMe.length > 5" class="text-center pb-2 pt-1">
            <RouterLink :to="{ path: '/incidencias', query: { scope: 'opened' } }" class="btn btn-link btn-sm">
              Ver las {{ openedByMe.length }} abiertas por mí <i class="ti ti-arrow-right"></i>
            </RouterLink>
          </div>
        </div>
      </section>

      <!-- Siguiendo -->
      <section class="card-panel">
        <div class="card-panel-header">
          <div>
            <h2 class="card-panel-title">
              <i class="ti ti-eye"></i> Siguiendo
            </h2>
            <p class="card-panel-subtitle">Incidencias vivas de las que eres seguidor.</p>
          </div>
          <span class="count-chip">{{ followingLive.length }}</span>
        </div>

        <div class="card-panel-body pt-3 pb-2">
          <div v-if="followingLive.length === 0" class="dash-empty" style="border-top: 0; padding-top: 14px">
            <i class="ti ti-eye-off"></i>
            <strong>No sigues ninguna incidencia viva</strong>
            <span>Entra en una incidencia y pulsa «Seguir» para recibir sus novedades.</span>
          </div>
          <div v-else class="dash-list">
            <article v-for="incident in preview(followingLive)" :key="incident.id" class="dash-item" style="padding-left: 0; padding-right: 0">
              <div class="dash-item-main">
                <div class="dash-item-code">
                  <span class="cell-code">{{ incident.code }}</span>
                  <StatusBadge :status="incident.status" />
                </div>
                <RouterLink :to="`/incidencias/${incident.id}`" class="dash-item-title">{{ incident.title }}</RouterLink>
                <div class="dash-item-meta">
                  <span><i class="ti ti-building-community"></i> {{ incident.department_name }}</span>
                  <span><i class="ti ti-user"></i> {{ incident.originator_name }}</span>
                </div>
              </div>
              <div class="dash-item-side">
                <span class="dash-item-time">{{ timeAgo(incident.updated_at) }}</span>
                <RouterLink :to="`/incidencias/${incident.id}`" class="btn btn-soft btn-sm">Abrir</RouterLink>
              </div>
            </article>
          </div>
          <div v-if="followingLive.length > 5" class="text-center pb-2 pt-1">
            <RouterLink :to="{ path: '/incidencias', query: { scope: 'following' } }" class="btn btn-link btn-sm">
              Ver las {{ followingLive.length }} que sigo <i class="ti ti-arrow-right"></i>
            </RouterLink>
          </div>
        </div>
      </section>

      <!-- Extra para responsables -->
      <section v-if="managedDepartments.length" class="card-panel span-2">
        <div class="card-panel-header">
          <div>
            <h2 class="card-panel-title">
              <i class="ti ti-users-group"></i> Asignadas a mi equipo
              <span class="tag teal ms-1"><i class="ti ti-shield-check"></i> Vista de responsable</span>
            </h2>
            <p class="card-panel-subtitle">
              Incidencias asignadas a personal de {{ teamLabel }}, además de las secciones anteriores.
            </p>
          </div>
          <span class="count-chip accent">{{ teamAssigned.length }}</span>
        </div>

        <div class="card-panel-body pt-3 pb-2">
          <div v-if="teamAssigned.length === 0" class="dash-empty" style="border-top: 0; padding-top: 14px">
            <i class="ti ti-users-group"></i>
            <strong>Tu equipo no tiene incidencias asignadas</strong>
            <span>Aquí verás las incidencias que estén gestionando las personas de tu departamento.</span>
          </div>
          <div v-else>
            <article
              v-for="incident in preview(teamAssigned, 6)"
              :key="incident.id"
              class="dash-item"
              style="padding-left: 0; padding-right: 0"
            >
              <UserAvatar :name="incident.assignee_name || '?'" size="md" />
              <div class="dash-item-main">
                <div class="dash-item-code">
                  <span class="cell-code">{{ incident.code }}</span>
                  <StatusBadge :status="incident.status" />
                </div>
                <RouterLink :to="`/incidencias/${incident.id}`" class="dash-item-title">{{ incident.title }}</RouterLink>
                <div class="dash-item-meta">
                  <span><i class="ti ti-user-check"></i> {{ incident.assignee_name }}</span>
                  <span><i class="ti ti-user"></i> {{ incident.originator_name }}</span>
                  <span><i class="ti ti-tag"></i> {{ incident.typology_name }}</span>
                  <span><i class="ti ti-clock"></i> {{ timeAgo(incident.updated_at) }}</span>
                </div>
              </div>
              <div class="dash-item-side">
                <RouterLink :to="`/incidencias/${incident.id}`" class="btn btn-soft btn-sm">
                  Abrir <i class="ti ti-arrow-up-right"></i>
                </RouterLink>
              </div>
            </article>
          </div>
          <div v-if="teamAssigned.length > 6" class="text-center pb-2 pt-1">
            <RouterLink :to="{ path: '/incidencias', query: { scope: 'team' } }" class="btn btn-link btn-sm">
              Ver las {{ teamAssigned.length }} del equipo <i class="ti ti-arrow-right"></i>
            </RouterLink>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
