<script setup>
import { computed, reactive, ref } from 'vue';
import { state, currentUser, isAdmin, actions, toast } from '../stores/app.js';
import { errorMessage } from '../utils/format.js';
import PageHeader from '../components/PageHeader.vue';
import AccessDenied from '../components/AccessDenied.vue';
import BaseModal from '../components/BaseModal.vue';
import UserAvatar from '../components/UserAvatar.vue';

const user = computed(() => currentUser.value);

const modalOpen = ref(false);
const editing = ref(null);
const saving = ref(false);
const formError = ref('');
const form = reactive({ name: '', email: '', description: '', managerId: '' });

const deleteTarget = ref(null);
const deleteOpen = ref(false);
const deleting = ref(false);

const incidentCountByDept = computed(() => {
  const counts = new Map();
  for (const incident of state.incidents) {
    counts.set(incident.department_id, (counts.get(incident.department_id) || 0) + 1);
  }
  return counts;
});

const managerCount = computed(() => state.departments.filter((department) => department.manager_id).length);

function membersOf(departmentId) {
  return state.users.filter((member) => member.active && member.department_id === departmentId);
}

const eligibleManagers = computed(() => {
  if (!editing.value) return [];
  return membersOf(editing.value.id);
});

function canDelete(department) {
  return department.member_count === 0 && (incidentCountByDept.value.get(department.id) || 0) === 0;
}

function deleteHint(department) {
  if (department.member_count > 0) return 'Tiene usuarios asignados: muévelos o desactívalos primero.';
  if ((incidentCountByDept.value.get(department.id) || 0) > 0) return 'Tiene incidencias asociadas y se conserva su histórico.';
  return 'Eliminar departamento';
}

function openCreate() {
  editing.value = null;
  Object.assign(form, { name: '', email: '', description: '', managerId: '' });
  formError.value = '';
  modalOpen.value = true;
}

function openEdit(department) {
  editing.value = department;
  Object.assign(form, {
    name: department.name,
    email: department.email,
    description: department.description || '',
    managerId: department.manager_id || '',
  });
  formError.value = '';
  modalOpen.value = true;
}

async function saveDepartment() {
  if (saving.value) return;
  formError.value = '';
  if (!form.name.trim()) {
    formError.value = 'El nombre del departamento es obligatorio.';
    return;
  }
  if (!form.email.trim()) {
    formError.value = 'El buzón de correo del departamento es obligatorio.';
    return;
  }
  saving.value = true;
  try {
    const payload = {
      name: form.name.trim(),
      email: form.email.trim(),
      description: form.description.trim(),
      managerId: form.managerId ? Number(form.managerId) : null,
    };
    if (editing.value) {
      await actions.updateDepartment(editing.value.id, payload);
      toast(`Departamento «${payload.name}» actualizado.`, 'success');
    } else {
      await actions.createDepartment(payload);
      toast(`Departamento «${payload.name}» creado. Añade usuarios y asígnale un responsable.`, 'success');
    }
    modalOpen.value = false;
  } catch (error) {
    formError.value = errorMessage(error);
  } finally {
    saving.value = false;
  }
}

function askDelete(department) {
  deleteTarget.value = department;
  deleteOpen.value = true;
}

async function confirmDelete() {
  if (!deleteTarget.value || deleting.value) return;
  deleting.value = true;
  try {
    const name = deleteTarget.value.name;
    await actions.deleteDepartment(deleteTarget.value.id);
    toast(`Departamento «${name}» eliminado.`, 'success');
    deleteOpen.value = false;
  } catch (error) {
    toast(errorMessage(error), 'danger');
    deleteOpen.value = false;
  } finally {
    deleting.value = false;
  }
}
</script>

<template>
  <div class="page">
    <AccessDenied
      v-if="!isAdmin"
      title="Gestión de departamentos restringida"
      :text="`Solo un administrador puede gestionar departamentos. Estás viendo la herramienta como ${user?.name || 'un usuario sin permisos'}.`"
    />

    <template v-else>
      <PageHeader
        eyebrow="Administración"
        title="Departamentos"
        subtitle="Cada departamento tiene un buzón de correo obligatorio y un responsable que puede reasignar incidencias y cambiar su tipología."
      >
        <template #actions>
          <button type="button" class="btn btn-primary" @click="openCreate">
            <i class="ti ti-plus"></i> Nuevo departamento
          </button>
        </template>
      </PageHeader>

      <div class="d-flex flex-wrap gap-2 mb-3">
        <span class="tag teal"><i class="ti ti-building-community"></i> {{ state.departments.length }} departamentos</span>
        <span class="tag"><i class="ti ti-shield-check"></i> {{ managerCount }} con responsable</span>
        <span class="tag" :class="managerCount < state.departments.length ? 'amber' : ''">
          <i class="ti ti-alert-triangle"></i> {{ state.departments.length - managerCount }} sin responsable
        </span>
      </div>

      <div class="admin-grid">
        <article v-for="department in state.departments" :key="department.id" class="card-panel dept-card">
          <div class="dept-card-top">
            <span class="dept-icon"><i class="ti ti-building-community"></i></span>
            <div class="min-w-0">
              <h3>{{ department.name }}</h3>
              <span class="dept-card-email"><i class="ti ti-mail"></i> {{ department.email }}</span>
            </div>
          </div>

          <p class="dept-desc">{{ department.description || 'Sin descripción.' }}</p>

          <div v-if="department.manager_name" class="dept-manager">
            <UserAvatar :name="department.manager_name" size="md" />
            <div class="dept-manager-text min-w-0">
              <span>Responsable</span>
              <strong>{{ department.manager_name }}</strong>
            </div>
            <span class="tag teal ms-auto"><i class="ti ti-shield-check"></i> Manager</span>
          </div>
          <div v-else class="dept-manager no-manager">
            <span class="avatar avatar-md" style="color: #9a5b06; background: #ffe8c4"><i class="ti ti-user-off"></i></span>
            <div class="dept-manager-text">
              <span>Responsable</span>
              <strong>Sin asignar</strong>
            </div>
            <span class="tag amber ms-auto"><i class="ti ti-alert-triangle"></i> Pendiente</span>
          </div>

          <div class="dept-stats">
            <div class="dept-stat">
              <strong>{{ department.member_count }}</strong>
              <span>{{ department.member_count === 1 ? 'persona activa' : 'personas activas' }}</span>
            </div>
            <div class="dept-stat">
              <strong>{{ department.open_incidents }}</strong>
              <span>incidencias vivas</span>
            </div>
            <div class="dept-stat">
              <strong>{{ incidentCountByDept.get(department.id) || 0 }}</strong>
              <span>histórico total</span>
            </div>
          </div>

          <div class="dept-card-foot">
            <button
              type="button"
              class="btn btn-icon btn-sm btn-soft-danger"
              :title="deleteHint(department)"
              :aria-label="`Eliminar ${department.name}`"
              :disabled="!canDelete(department)"
              @click="askDelete(department)"
            >
              <i class="ti ti-trash"></i>
            </button>
            <button type="button" class="btn btn-soft btn-sm" @click="openEdit(department)">
              <i class="ti ti-pencil"></i> Editar departamento
            </button>
          </div>
        </article>
      </div>
    </template>

    <!-- Modal crear / editar -->
    <BaseModal
      :show="modalOpen"
      :title="editing ? 'Editar departamento' : 'Nuevo departamento'"
      :subtitle="editing ? 'Cambia el buzón, la descripción o el responsable.' : 'Crea el departamento con su buzón; después podrás añadir usuarios y asignar un responsable.'"
      @update:show="modalOpen = $event"
    >
      <form novalidate @submit.prevent="saveDepartment">
        <div v-if="formError" class="soft-note danger mb-3">
          <i class="ti ti-alert-circle"></i>
          <span>{{ formError }}</span>
        </div>

        <div class="mb-3">
          <label for="dept-name" class="form-label">Nombre del departamento <span class="req">*</span></label>
          <input id="dept-name" v-model="form.name" type="text" class="form-control" maxlength="100" placeholder="Ej.: Calidad y Procesos" autocomplete="off" />
        </div>

        <div class="mb-3">
          <label for="dept-email" class="form-label">Buzón de correo <span class="req">*</span></label>
          <input id="dept-email" v-model="form.email" type="email" class="form-control" maxlength="150" placeholder="calidad@incidia.local" autocomplete="off" />
          <p class="form-hint">Obligatorio: aquí llegan el acuse de recibo de las nuevas incidencias y las reasignaciones.</p>
        </div>

        <div class="mb-3">
          <label for="dept-description" class="form-label">Descripción</label>
          <textarea id="dept-description" v-model="form.description" class="form-control" rows="2" maxlength="300" placeholder="¿De qué se encarga este departamento?"></textarea>
        </div>

        <div v-if="editing" class="mb-1">
          <label for="dept-manager" class="form-label">Responsable del departamento</label>
          <select id="dept-manager" v-model="form.managerId" class="form-select" :disabled="eligibleManagers.length === 0 && !form.managerId">
            <option value="">Sin responsable (no recomendado)</option>
            <option v-for="member in eligibleManagers" :key="member.id" :value="member.id">
              {{ member.name }} · {{ member.email }}
            </option>
          </select>
          <p v-if="eligibleManagers.length === 0" class="form-hint" style="color: #94590a">
            No hay usuarios activos en este departamento. Añádelos desde Usuarios y vuelve aquí para asignar un responsable.
          </p>
          <p v-else class="form-hint">
            Solo pueden ser responsables personas activas del propio departamento. Sin responsable no se puede reasignar
            ni avisar de cierres rechazados.
          </p>
        </div>
        <div v-else class="soft-note mb-1">
          <i class="ti ti-info-circle"></i>
          <span>Tras crearlo, asigna usuarios al departamento desde «Usuarios» y después vuelve aquí para elegir a su responsable.</span>
        </div>

        <div class="d-flex flex-wrap gap-2 justify-content-end mt-4">
          <button type="button" class="btn btn-white" :disabled="saving" @click="modalOpen = false">Cancelar</button>
          <button type="submit" class="btn btn-primary" :disabled="saving">
            <span v-if="saving" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
            <i v-else class="ti ti-device-floppy"></i>
            {{ saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear departamento' }}
          </button>
        </div>
      </form>
    </BaseModal>

    <!-- Confirmar eliminación -->
    <BaseModal
      :show="deleteOpen"
      title="Eliminar departamento"
      :subtitle="deleteTarget?.name || ''"
      size="sm"
      @update:show="deleteOpen = $event"
    >
      <div class="soft-note danger">
        <i class="ti ti-alert-triangle"></i>
        <span>El departamento «{{ deleteTarget?.name }}» se eliminará de forma permanente. Solo es posible si no tiene usuarios ni incidencias asociadas.</span>
      </div>
      <template #footer>
        <button type="button" class="btn btn-white" :disabled="deleting" @click="deleteOpen = false">Cancelar</button>
        <button type="button" class="btn btn-danger" :disabled="deleting" @click="confirmDelete">
          <span v-if="deleting" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
          <i v-else class="ti ti-trash"></i>
          Eliminar departamento
        </button>
      </template>
    </BaseModal>
  </div>
</template>
