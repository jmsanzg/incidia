<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  state,
  currentUser,
  managedDepartments,
  isManager,
} from '../stores/app.js';
import { STATUS, STATUS_LABELS } from '../domain/constants.js';
import { formatDateTime, timeAgo } from '../utils/format.js';
import PageHeader from '../components/PageHeader.vue';
import StatusBadge from '../components/StatusBadge.vue';
import UserAvatar from '../components/UserAvatar.vue';

const route = useRoute();
const router = useRouter();

const VALID_SCOPES = ['all', 'live', 'dept', 'opened', 'assigned', 'following', 'team'];
const initialScope = VALID_SCOPES.includes(route.query.scope) ? route.query.scope : 'all';

const scope = ref(initialScope);
const search = ref(typeof route.query.q === 'string' ? route.query.q : '');
const filters = reactive({
  status: STATUS_LABELS[route.query.status] ? route.query.status : '',
  typologyId: '',
  departmentId: '',
});

watch(
  () => route.query.q,
  (value) => {
    search.value = typeof value === 'string' ? value : '';
  },
);

watch(
  () => route.query.scope,
  (value) => {
    scope.value = VALID_SCOPES.includes(value) ? value : 'all';
  },
);

const user = computed(() => currentUser.value);

const teamMemberIds = computed(() => {
  const departmentIds = managedDepartments.value.map((department) => department.id);
  return new Set(
    state.users.filter((member) => departmentIds.includes(member.department_id)).map((member) => member.id),
  );
});

function fold(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function isFollowing(incident) {
  if (!incident.follower_ids) return false;
  return String(incident.follower_ids).split(',').includes(String(user.value?.id));
}

const tabs = computed(() => {
  const items = [
    { key: 'all', label: 'Todas', icon: 'ti-list' },
    { key: 'live', label: 'Vivas', icon: 'ti-activity' },
    { key: 'dept', label: 'Por aceptar en mi departamento', icon: 'ti-inbox' },
    { key: 'opened', label: 'Abiertas por mí', icon: 'ti-file-plus' },
    { key: 'assigned', label: 'Asignadas a mí', icon: 'ti-user-check' },
    { key: 'following', label: 'Siguiendo', icon: 'ti-eye' },
  ];
  if (isManager.value) items.push({ key: 'team', label: 'Asignadas a mi equipo', icon: 'ti-users-group' });
  return items;
});

const activeScope = computed(() =>
  scope.value === 'team' && !isManager.value ? 'all' : scope.value,
);

const commonFiltered = computed(() => {
  const needle = fold(search.value.trim());
  return state.incidents.filter((incident) => {
    if (filters.status && incident.status !== filters.status) return false;
    if (filters.typologyId && incident.typology_id !== Number(filters.typologyId)) return false;
    if (filters.departmentId && incident.department_id !== Number(filters.departmentId)) return false;
    if (!needle) return true;
    const haystack = fold(
      [
        incident.code,
        incident.title,
        incident.description,
        incident.typology_name,
        incident.department_name,
        incident.originator_name,
        incident.assignee_name,
        incident.resolution_label,
      ]
        .filter(Boolean)
        .join(' '),
    );
    return needle.split(/\s+/).every((word) => haystack.includes(word));
  });
});

function inScope(incident, key) {
  const current = user.value;
  if (!current) return false;
  switch (key) {
    case 'live':
      return incident.status !== STATUS.CLOSED;
    case 'dept':
      return incident.status === STATUS.CREATED && incident.department_id === current.department_id;
    case 'opened':
      return incident.originator_id === current.id;
    case 'assigned':
      return incident.assignee_id === current.id;
    case 'following':
      return incident.status !== STATUS.CLOSED && isFollowing(incident);
    case 'team':
      return Boolean(incident.assignee_id && teamMemberIds.value.has(incident.assignee_id));
    default:
      return true;
  }
}

const counts = computed(() => {
  const result = {};
  for (const tab of tabs.value) {
    result[tab.key] = commonFiltered.value.filter((incident) => inScope(incident, tab.key)).length;
  }
  return result;
});

const filteredIncidents = computed(() =>
  commonFiltered.value.filter((incident) => inScope(incident, activeScope.value)),
);

const hasFilters = computed(
  () => Boolean(search.value.trim() || filters.status || filters.typologyId || filters.departmentId),
);

function setScope(key) {
  scope.value = key;
  const query = { ...route.query };
  if (key === 'all') delete query.scope;
  else query.scope = key;
  router.replace({ path: '/incidencias', query });
}

function clearFilters() {
  search.value = '';
  filters.status = '';
  filters.typologyId = '';
  filters.departmentId = '';
  const query = { ...route.query };
  delete query.q;
  delete query.status;
  router.replace({ path: '/incidencias', query });
}

function openIncident(id) {
  router.push(`/incidencias/${id}`);
}
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="Gestión"
      title="Incidencias"
      subtitle="Todas las incidencias de la organización. Cualquier persona puede consultarlas y aportar información relevante."
    >
      <template #actions>
        <RouterLink to="/incidencias/nueva" class="btn btn-primary">
          <i class="ti ti-plus"></i> Nueva incidencia
        </RouterLink>
      </template>
    </PageHeader>

    <section class="card-panel">
      <div class="filter-tabs" role="tablist" aria-label="Vistas de incidencias">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          role="tab"
          class="filter-tab"
          :class="{ active: activeScope === tab.key }"
          :aria-selected="activeScope === tab.key"
          @click="setScope(tab.key)"
        >
          <i class="ti" :class="tab.icon"></i>
          {{ tab.label }}
          <span class="n">{{ counts[tab.key] ?? 0 }}</span>
        </button>
      </div>

      <div class="filter-bar">
        <div class="search-field">
          <i class="ti ti-search"></i>
          <input
            v-model="search"
            type="search"
            class="form-control"
            placeholder="Buscar por código, título, texto, persona o departamento…"
            aria-label="Buscar incidencias"
          />
        </div>

        <select v-model="filters.status" class="form-select" aria-label="Filtrar por estado">
          <option value="">Todos los estados</option>
          <option v-for="(label, value) in STATUS_LABELS" :key="value" :value="value">{{ label }}</option>
        </select>

        <select v-model="filters.typologyId" class="form-select" aria-label="Filtrar por tipología">
          <option value="">Todas las tipologías</option>
          <option v-for="typology in state.typologies" :key="typology.id" :value="typology.id">
            {{ typology.name }}
          </option>
        </select>

        <select v-model="filters.departmentId" class="form-select" aria-label="Filtrar por departamento">
          <option value="">Todos los departamentos</option>
          <option v-for="department in state.departments" :key="department.id" :value="department.id">
            {{ department.name }}
          </option>
        </select>

        <button v-if="hasFilters" type="button" class="btn btn-soft btn-sm" @click="clearFilters">
          <i class="ti ti-filter-off"></i> Limpiar
        </button>
      </div>

      <div class="results-count">
        {{ filteredIncidents.length }}
        {{ filteredIncidents.length === 1 ? 'incidencia' : 'incidencias' }}
        <template v-if="hasFilters"> con los filtros aplicados</template>
      </div>

      <div v-if="filteredIncidents.length" class="table-wrap">
        <table class="table-app">
          <thead>
            <tr>
              <th>Incidencia</th>
              <th>Departamento</th>
              <th>Originante</th>
              <th>Asignado</th>
              <th>Estado</th>
              <th>Actualizada</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="incident in filteredIncidents" :key="incident.id" class="clickable" @click="openIncident(incident.id)">
              <td>
                <span class="cell-code">{{ incident.code }}</span>
                <RouterLink :to="`/incidencias/${incident.id}`" class="cell-title" @click.stop>
                  {{ incident.title }}
                </RouterLink>
                <span class="cell-sub">
                  <i class="ti ti-tag" style="font-size: 12px"></i> {{ incident.typology_name }}
                </span>
              </td>
              <td>
                <span class="d-inline-flex align-items-center gap-1" style="white-space: nowrap">
                  <i class="ti ti-building-community text-muted-app"></i> {{ incident.department_name }}
                </span>
              </td>
              <td>
                <span class="person-cell">
                  <UserAvatar :name="incident.originator_name" size="sm" />
                  <span>{{ incident.originator_name }}</span>
                </span>
              </td>
              <td>
                <span v-if="incident.assignee_name" class="person-cell">
                  <UserAvatar :name="incident.assignee_name" size="sm" />
                  <span>{{ incident.assignee_name }}</span>
                </span>
                <span v-else class="tag" style="color: var(--muted)">
                  <i class="ti ti-user-off"></i> Sin asignar
                </span>
              </td>
              <td><StatusBadge :status="incident.status" /></td>
              <td style="white-space: nowrap">
                <span :title="formatDateTime(incident.updated_at)">{{ timeAgo(incident.updated_at) }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-else class="empty-state">
        <div class="empty-state-icon"><i class="ti ti-search-off"></i></div>
        <h3>No hay incidencias con estos criterios</h3>
        <p>
          Prueba a cambiar la vista o a limpiar los filtros. Si lo que buscas no existe, puedes abrir una nueva incidencia.
        </p>
        <div class="d-flex flex-wrap gap-2 justify-content-center">
          <button v-if="hasFilters || activeScope !== 'all'" type="button" class="btn btn-white" @click="clearFilters(); setScope('all')">
            <i class="ti ti-filter-off"></i> Quitar filtros
          </button>
          <RouterLink to="/incidencias/nueva" class="btn btn-primary">
            <i class="ti ti-plus"></i> Nueva incidencia
          </RouterLink>
        </div>
      </div>
    </section>
  </div>
</template>
