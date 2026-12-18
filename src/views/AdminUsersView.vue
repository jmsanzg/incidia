<script setup>
import { computed, reactive, ref } from 'vue';
import { state, currentUser, isAdmin, actions, toast } from '../stores/app.js';
import { errorMessage, formatDate } from '../utils/format.js';
import PageHeader from '../components/PageHeader.vue';
import AccessDenied from '../components/AccessDenied.vue';
import BaseModal from '../components/BaseModal.vue';
import UserAvatar from '../components/UserAvatar.vue';

const user = computed(() => currentUser.value);

const search = ref('');
const departmentFilter = ref('');
const statusFilter = ref('all');

const modalOpen = ref(false);
const editingUser = ref(null);
const saving = ref(false);
const formError = ref('');
const form = reactive({ name: '', email: '', departmentId: '', isAdmin: false });

const deactivateTarget = ref(null);
const deactivateOpen = ref(false);
const toggling = ref(false);

const managedDeptByUser = computed(() => {
  const map = new Map();
  for (const department of state.departments) {
    if (department.manager_id) map.set(department.manager_id, department.name);
  }
  return map;
});

const liveIncidentCountByUser = computed(() => {
  const counts = new Map();
  const bump = (id) => {
    if (id) counts.set(id, (counts.get(id) || 0) + 1);
  };
  for (const incident of state.incidents) {
    if (incident.status === 'CLOSED') continue;
    bump(incident.originator_id);
    bump(incident.assignee_id);
  }
  return counts;
});

function inactiveReason(member) {
  if (member.id === user.value?.id) return 'No puedes desactivar al usuario con el que estás trabajando.';
  const managed = managedDeptByUser.value.get(member.id);
  if (managed) return `Es responsable de ${managed}. Asigna otro responsable antes de desactivarlo.`;
  const live = liveIncidentCountByUser.value.get(member.id) || 0;
  if (live > 0) return `Tiene ${live} ${live === 1 ? 'incidencia viva' : 'incidencias vivas'} como originante o asignado.`;
  return '';
}

const filteredUsers = computed(() => {
  const needle = search.value.trim().toLowerCase();
  return state.users.filter((member) => {
    if (departmentFilter.value && member.department_id !== Number(departmentFilter.value)) return false;
    if (statusFilter.value === 'active' && !member.active) return false;
    if (statusFilter.value === 'inactive' && member.active) return false;
    if (!needle) return true;
    return [member.name, member.email, member.department_name].some((value) =>
      String(value).toLowerCase().includes(needle),
    );
  });
});

const activeCount = computed(() => state.users.filter((member) => member.active).length);
const inactiveCount = computed(() => state.users.filter((member) => !member.active).length);
const adminCount = computed(() => state.users.filter((member) => member.is_admin && member.active).length);

function openCreate() {
  editingUser.value = null;
  Object.assign(form, {
    name: '',
    email: '',
    departmentId: state.departments[0]?.id || '',
    isAdmin: false,
  });
  formError.value = '';
  modalOpen.value = true;
}

function openEdit(member) {
  editingUser.value = member;
  Object.assign(form, {
    name: member.name,
    email: member.email,
    departmentId: member.department_id,
    isAdmin: Boolean(member.is_admin),
  });
  formError.value = '';
  modalOpen.value = true;
}

async function saveUser() {
  if (saving.value) return;
  formError.value = '';
  if (!form.name.trim()) {
    formError.value = 'El nombre es obligatorio.';
    return;
  }
  if (!form.email.trim()) {
    formError.value = 'El correo electrónico es obligatorio.';
    return;
  }
  if (!form.departmentId) {
    formError.value = 'Selecciona un departamento.';
    return;
  }
  saving.value = true;
  try {
    const payload = {
      name: form.name.trim(),
      email: form.email.trim(),
      departmentId: Number(form.departmentId),
      isAdmin: form.isAdmin,
    };
    if (editingUser.value) {
      await actions.updateUser(editingUser.value.id, payload);
      toast(`Usuario «${payload.name}» actualizado.`, 'success');
    } else {
      await actions.createUser(payload);
      toast(`Usuario «${payload.name}» creado. Ya puede recibir incidencias y notificaciones.`, 'success');
    }
    modalOpen.value = false;
  } catch (error) {
    formError.value = errorMessage(error);
  } finally {
    saving.value = false;
  }
}

function askDeactivate(member) {
  deactivateTarget.value = member;
  deactivateOpen.value = true;
}

async function reactivate(member) {
  if (toggling.value) return;
  toggling.value = true;
  try {
    await actions.setUserActive(member.id, true);
    toast(`${member.name} vuelve a estar activo.`, 'success');
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    toggling.value = false;
  }
}

async function confirmDeactivate() {
  if (!deactivateTarget.value || toggling.value) return;
  toggling.value = true;
  try {
    await actions.setUserActive(deactivateTarget.value.id, false);
    toast(`${deactivateTarget.value.name} desactivado. Se conserva su histórico, pero no aparecerá en las listas de selección.`, 'success');
    deactivateOpen.value = false;
  } catch (error) {
    toast(errorMessage(error), 'danger');
    deactivateOpen.value = false;
  } finally {
    toggling.value = false;
  }
}
</script>

<template>
  <div class="page">
    <AccessDenied
      v-if="!isAdmin"
      title="Gestión de usuarios restringida"
      :text="`Solo un administrador puede gestionar usuarios. Estás viendo la herramienta como ${user?.name || 'un usuario sin permisos'}.`"
    />

    <template v-else>
      <PageHeader
        eyebrow="Administración"
        title="Usuarios"
        subtitle="Personal con acceso a la herramienta. Cada usuario pertenece a un departamento y puede ser responsable o administrador."
      >
        <template #actions>
          <button type="button" class="btn btn-primary" @click="openCreate">
            <i class="ti ti-user-plus"></i> Nuevo usuario
          </button>
        </template>
      </PageHeader>

      <div class="d-flex flex-wrap gap-2 mb-3">
        <span class="tag teal"><i class="ti ti-users"></i> {{ activeCount }} activos</span>
        <span class="tag"><i class="ti ti-shield-lock"></i> {{ adminCount }} administradores</span>
        <span class="tag" :class="inactiveCount ? 'amber' : ''"><i class="ti ti-user-off"></i> {{ inactiveCount }} inactivos</span>
        <span class="tag"><i class="ti ti-building-community"></i> {{ state.departments.length }} departamentos</span>
      </div>

      <section class="card-panel">
        <div class="filter-bar" style="border-bottom: 1px solid var(--line-soft)">
          <div class="search-field">
            <i class="ti ti-search"></i>
            <input v-model="search" type="search" class="form-control" placeholder="Buscar por nombre, correo o departamento…" aria-label="Buscar usuarios" />
          </div>
          <select v-model="departmentFilter" class="form-select" aria-label="Filtrar por departamento">
            <option value="">Todos los departamentos</option>
            <option v-for="department in state.departments" :key="department.id" :value="department.id">
              {{ department.name }}
            </option>
          </select>
          <select v-model="statusFilter" class="form-select" aria-label="Filtrar por estado">
            <option value="all">Activos e inactivos</option>
            <option value="active">Solo activos</option>
            <option value="inactive">Solo inactivos</option>
          </select>
        </div>

        <div v-if="filteredUsers.length" class="table-wrap">
          <table class="table-app">
            <thead>
              <tr>
                <th>Usuario</th>
                <th>Departamento</th>
                <th>Rol</th>
                <th>Estado</th>
                <th>Alta</th>
                <th class="text-end">Acciones</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="member in filteredUsers" :key="member.id" :style="!member.active ? 'opacity: .68' : ''">
                <td>
                  <span class="person-cell">
                    <UserAvatar :name="member.name" size="md" />
                    <span class="min-w-0">
                      <span class="d-block fw-650 text-ink" style="white-space: nowrap">{{ member.name }}</span>
                      <span class="cell-sub">{{ member.email }}</span>
                    </span>
                  </span>
                </td>
                <td>
                  <span class="d-inline-flex align-items-center gap-1" style="white-space: nowrap">
                    <i class="ti ti-building-community text-muted-app"></i> {{ member.department_name }}
                  </span>
                  <span v-if="managedDeptByUser.get(member.id)" class="cell-sub">
                    <i class="ti ti-shield-check" style="font-size: 12px"></i> Responsable del departamento
                  </span>
                </td>
                <td>
                  <span v-if="member.is_admin" class="role-tag admin">Administrador</span>
                  <span v-else class="role-tag user">Usuario</span>
                  <span v-if="managedDeptByUser.get(member.id)" class="role-tag manager ms-1">Responsable</span>
                </td>
                <td>
                  <span class="status-pill" :class="member.active ? 'status-success' : 'status-muted'">
                    <span class="dot"></span>{{ member.active ? 'Activo' : 'Inactivo' }}
                  </span>
                </td>
                <td style="white-space: nowrap">{{ formatDate(member.created_at) }}</td>
                <td>
                  <div class="d-flex gap-1 justify-content-end">
                    <button type="button" class="btn btn-icon btn-sm btn-soft" title="Editar usuario" aria-label="Editar usuario" @click="openEdit(member)">
                      <i class="ti ti-pencil"></i>
                    </button>
                    <button
                      v-if="member.active"
                      type="button"
                      class="btn btn-icon btn-sm btn-soft-danger"
                      :title="inactiveReason(member) || 'Desactivar usuario'"
                      :aria-label="`Desactivar a ${member.name}`"
                      :disabled="Boolean(inactiveReason(member))"
                      @click="askDeactivate(member)"
                    >
                      <i class="ti ti-user-off"></i>
                    </button>
                    <button
                      v-else
                      type="button"
                      class="btn btn-icon btn-sm btn-soft-success"
                      title="Reactivar usuario"
                      :aria-label="`Reactivar a ${member.name}`"
                      :disabled="toggling"
                      @click="reactivate(member)"
                    >
                      <i class="ti ti-user-check"></i>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-else class="empty-state">
          <div class="empty-state-icon"><i class="ti ti-user-off"></i></div>
          <h3>No hay usuarios con estos filtros</h3>
          <p>Cambia la búsqueda o crea un usuario nuevo.</p>
          <button type="button" class="btn btn-primary" @click="openCreate"><i class="ti ti-user-plus"></i> Nuevo usuario</button>
        </div>
      </section>
    </template>

    <!-- Modal crear / editar -->
    <BaseModal
      :show="modalOpen"
      :title="editingUser ? 'Editar usuario' : 'Nuevo usuario'"
      :subtitle="editingUser ? 'Actualiza los datos del usuario y su departamento.' : 'La persona podrá abrir incidencias, añadir información y seguir las que le interesen.'"
      @update:show="modalOpen = $event"
    >
      <form novalidate @submit.prevent="saveUser">
        <div v-if="formError" class="soft-note danger mb-3">
          <i class="ti ti-alert-circle"></i>
          <span>{{ formError }}</span>
        </div>

        <div class="mb-3">
          <label for="user-name" class="form-label">Nombre y apellidos <span class="req">*</span></label>
          <input id="user-name" v-model="form.name" type="text" class="form-control" maxlength="120" placeholder="Ej.: Ana Martín" autocomplete="off" />
        </div>

        <div class="mb-3">
          <label for="user-email" class="form-label">Correo electrónico <span class="req">*</span></label>
          <input id="user-email" v-model="form.email" type="email" class="form-control" maxlength="150" placeholder="ana.martin@incidia.local" autocomplete="off" />
          <p class="form-hint">Se usa como identificador y como destinatario de las notificaciones simuladas.</p>
        </div>

        <div class="mb-3">
          <label for="user-department" class="form-label">Departamento <span class="req">*</span></label>
          <select id="user-department" v-model="form.departmentId" class="form-select">
            <option value="" disabled>Selecciona un departamento…</option>
            <option v-for="department in state.departments" :key="department.id" :value="department.id">
              {{ department.name }}
            </option>
          </select>
          <p v-if="editingUser && managedDeptByUser.get(editingUser.id)" class="form-hint" style="color: #94590a">
            {{ editingUser.name }} es responsable de {{ managedDeptByUser.get(editingUser.id) }}: para cambiarle de departamento, asigna antes otro responsable.
          </p>
        </div>

        <div class="form-check form-switch">
          <input id="user-admin" v-model="form.isAdmin" class="form-check-input" type="checkbox" role="switch" />
          <label for="user-admin" class="form-check-label fw-650">Rol de administrador</label>
          <p class="form-hint mb-0">
            Puede gestionar usuarios, departamentos y tipologías, y acceder a la extracción de datos. El resto de permisos
            (responsable de departamento) se asignan desde Departamentos.
          </p>
        </div>

        <div class="d-flex flex-wrap gap-2 justify-content-end mt-4">
          <button type="button" class="btn btn-white" :disabled="saving" @click="modalOpen = false">Cancelar</button>
          <button type="submit" class="btn btn-primary" :disabled="saving">
            <span v-if="saving" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
            <i v-else class="ti ti-device-floppy"></i>
            {{ saving ? 'Guardando…' : editingUser ? 'Guardar cambios' : 'Crear usuario' }}
          </button>
        </div>
      </form>
    </BaseModal>

    <!-- Confirmar desactivación -->
    <BaseModal
      :show="deactivateOpen"
      title="Desactivar usuario"
      :subtitle="deactivateTarget?.name || ''"
      size="sm"
      @update:show="deactivateOpen = $event"
    >
      <p class="mb-0" style="font-size: 13px; color: var(--ink-soft)">
        {{ deactivateTarget?.name }} dejará de aparecer en las listas para asignar incidencias, añadir seguidores o
        seleccionar como responsable. Su histórico, comentarios y notificaciones se conservan y puedes reactivarlo cuando quieras.
      </p>
      <template #footer>
        <button type="button" class="btn btn-white" :disabled="toggling" @click="deactivateOpen = false">Cancelar</button>
        <button type="button" class="btn btn-danger" :disabled="toggling" @click="confirmDeactivate">
          <span v-if="toggling" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
          <i v-else class="ti ti-user-off"></i>
          Desactivar
        </button>
      </template>
    </BaseModal>
  </div>
</template>
