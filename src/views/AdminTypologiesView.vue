<script setup>
import { computed, ref, watch } from 'vue';
import { state, currentUser, isAdmin, actions, toast } from '../stores/app.js';
import { errorMessage } from '../utils/format.js';
import PageHeader from '../components/PageHeader.vue';
import AccessDenied from '../components/AccessDenied.vue';
import BaseModal from '../components/BaseModal.vue';
import EmptyState from '../components/EmptyState.vue';

const user = computed(() => currentUser.value);
const selectedId = ref(null);
const newResolution = ref('');
const addingResolution = ref(false);

const typologyModalOpen = ref(false);
const editingTypology = ref(null);
const typologyName = ref('');
const typologyError = ref('');
const savingTypology = ref(false);

const resolutionModalOpen = ref(false);
const editingResolution = ref(null);
const resolutionName = ref('');
const resolutionError = ref('');
const savingResolution = ref(false);

const deleteTarget = ref(null);
const deleteOpen = ref(false);
const deleting = ref(false);

const selected = computed(() =>
  state.typologies.find((typology) => typology.id === selectedId.value) || null,
);

const resolutions = computed(() =>
  state.resolutions
    .filter((resolution) => resolution.typology_id === selectedId.value)
    .sort((a, b) => a.name.localeCompare(b.name, 'es')),
);

const unusedTypologies = computed(() => state.typologies.filter((typology) => typology.incident_count === 0).length);

watch(
  () => state.typologies.map((typology) => typology.id),
  (ids) => {
    if (!ids.includes(selectedId.value)) selectedId.value = ids[0] ?? null;
  },
  { immediate: true },
);

function openCreateTypology() {
  editingTypology.value = null;
  typologyName.value = '';
  typologyError.value = '';
  typologyModalOpen.value = true;
}

function openEditTypology(typology) {
  editingTypology.value = typology;
  typologyName.value = typology.name;
  typologyError.value = '';
  typologyModalOpen.value = true;
}

async function saveTypology() {
  if (savingTypology.value) return;
  typologyError.value = '';
  if (!typologyName.value.trim()) {
    typologyError.value = 'Escribe un nombre para la tipología.';
    return;
  }
  savingTypology.value = true;
  try {
    if (editingTypology.value) {
      await actions.updateTypology(editingTypology.value.id, { name: typologyName.value.trim() });
      toast(`Tipología renombrada a «${typologyName.value.trim()}».`, 'success');
    } else {
      const id = await actions.createTypology({ name: typologyName.value.trim() });
      selectedId.value = id;
      toast(`Tipología «${typologyName.value.trim()}» creada. Añádele sus resoluciones disponibles.`, 'success');
    }
    typologyModalOpen.value = false;
  } catch (error) {
    typologyError.value = errorMessage(error);
  } finally {
    savingTypology.value = false;
  }
}

async function addResolution() {
  if (addingResolution.value || !selected.value) return;
  const name = newResolution.value.trim();
  if (!name) {
    toast('Escribe el nombre de la resolución.', 'warning');
    return;
  }
  addingResolution.value = true;
  try {
    await actions.createResolution(selected.value.id, { name });
    newResolution.value = '';
    toast(`Resolución «${name}» añadida a ${selected.value.name}.`, 'success');
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    addingResolution.value = false;
  }
}

function openEditResolution(resolution) {
  editingResolution.value = resolution;
  resolutionName.value = resolution.name;
  resolutionError.value = '';
  resolutionModalOpen.value = true;
}

async function saveResolution() {
  if (savingResolution.value || !editingResolution.value) return;
  resolutionError.value = '';
  if (!resolutionName.value.trim()) {
    resolutionError.value = 'Escribe un nombre para la resolución.';
    return;
  }
  savingResolution.value = true;
  try {
    await actions.updateResolution(editingResolution.value.id, { name: resolutionName.value.trim() });
    toast('Resolución actualizada.', 'success');
    resolutionModalOpen.value = false;
  } catch (error) {
    resolutionError.value = errorMessage(error);
  } finally {
    savingResolution.value = false;
  }
}

function askDeleteTypology(typology) {
  deleteTarget.value = {
    kind: 'typology',
    id: typology.id,
    name: typology.name,
    message: `La tipología «${typology.name}» y sus ${typology.resolution_count} resoluciones se eliminarán de forma permanente.`,
  };
  deleteOpen.value = true;
}

function askDeleteResolution(resolution) {
  deleteTarget.value = {
    kind: 'resolution',
    id: resolution.id,
    name: resolution.name,
    message: `La resolución «${resolution.name}» dejará de estar disponible para las incidencias de esta tipología.`,
  };
  deleteOpen.value = true;
}

async function confirmDelete() {
  if (!deleteTarget.value || deleting.value) return;
  deleting.value = true;
  try {
    if (deleteTarget.value.kind === 'typology') {
      await actions.deleteTypology(deleteTarget.value.id);
      toast(`Tipología «${deleteTarget.value.name}» eliminada.`, 'success');
    } else {
      await actions.deleteResolution(deleteTarget.value.id);
      toast(`Resolución «${deleteTarget.value.name}» eliminada.`, 'success');
    }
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
      title="Gestión de tipologías restringida"
      :text="`Solo un administrador puede gestionar tipologías y resoluciones. Estás viendo la herramienta como ${user?.name || 'un usuario sin permisos'}.`"
    />

    <template v-else>
      <PageHeader
        eyebrow="Administración"
        title="Tipologías y resoluciones"
        subtitle="Cada tipología define qué resoluciones puede elegir la persona asignada al proponer el cierre de una incidencia."
      />

      <div class="d-flex flex-wrap gap-2 mb-3">
        <span class="tag teal"><i class="ti ti-tags"></i> {{ state.typologies.length }} tipologías</span>
        <span class="tag"><i class="ti ti-list-check"></i> {{ state.resolutions.length }} resoluciones disponibles</span>
        <span class="tag"><i class="ti ti-lock"></i> {{ unusedTypologies }} sin incidencias asociadas</span>
      </div>

      <div class="typo-layout">
        <!-- Lista de tipologías -->
        <section class="card-panel">
          <div class="card-panel-header">
            <div>
              <h2 class="card-panel-title"><i class="ti ti-tags"></i> Tipologías</h2>
              <p class="card-panel-subtitle">Selecciona una para gestionar sus resoluciones.</p>
            </div>
            <span class="count-chip">{{ state.typologies.length }}</span>
          </div>
          <div class="card-panel-body pt-3 pb-3">
            <button type="button" class="btn btn-soft-primary btn-sm w-100" @click="openCreateTypology">
              <i class="ti ti-plus"></i> Nueva tipología
            </button>
          </div>

          <div v-if="state.typologies.length" class="typo-list">
            <div
              v-for="typology in state.typologies"
              :key="typology.id"
              class="typo-item"
              :class="{ active: typology.id === selectedId }"
            >
              <button
                type="button"
                class="typo-item-select"
                :aria-pressed="typology.id === selectedId"
                @click="selectedId = typology.id"
              >
                <span class="typo-item-main">
                  <span class="typo-item-name">{{ typology.name }}</span>
                  <span class="typo-item-meta">
                    {{ typology.resolution_count }} {{ typology.resolution_count === 1 ? 'resolución' : 'resoluciones' }}
                    · {{ typology.incident_count }} {{ typology.incident_count === 1 ? 'incidencia' : 'incidencias' }}
                  </span>
                </span>
              </button>
              <div class="typo-item-actions">
                <button
                  type="button"
                  class="btn btn-icon btn-sm btn-soft"
                  title="Renombrar tipología"
                  :aria-label="`Renombrar ${typology.name}`"
                  @click="openEditTypology(typology)"
                >
                  <i class="ti ti-pencil"></i>
                </button>
                <button
                  type="button"
                  class="btn btn-icon btn-sm"
                  :class="typology.incident_count > 0 ? 'btn-soft' : 'btn-soft-danger'"
                  :title="typology.incident_count > 0 ? 'No se puede eliminar: hay incidencias que usan esta tipología.' : 'Eliminar tipología'"
                  :aria-label="`Eliminar ${typology.name}`"
                  :disabled="typology.incident_count > 0"
                  @click="askDeleteTypology(typology)"
                >
                  <i class="ti ti-trash"></i>
                </button>
              </div>
            </div>
          </div>
          <div v-else class="empty-state" style="padding: 28px 20px">
            <div class="empty-state-icon"><i class="ti ti-tags-off"></i></div>
            <h3>Aún no hay tipologías</h3>
            <p>Crea la primera tipología para que el personal pueda clasificar las incidencias.</p>
          </div>
        </section>

        <!-- Resoluciones de la tipología seleccionada -->
        <section v-if="selected" class="card-panel">
          <div class="card-panel-header">
            <div>
              <h2 class="card-panel-title">
                <i class="ti ti-list-check"></i> Resoluciones de «{{ selected.name }}»
              </h2>
              <p class="card-panel-subtitle">
                Solo estas resoluciones pueden elegirse cuando la incidencia tenga esta tipología.
              </p>
            </div>
            <span class="count-chip accent">{{ resolutions.length }}</span>
          </div>

          <div class="card-panel-body pt-3 pb-3">
            <div v-if="selected.incident_count > 0" class="soft-note">
              <i class="ti ti-lock"></i>
              <span>
                Esta tipología se usa en <strong>{{ selected.incident_count }}</strong>
                {{ selected.incident_count === 1 ? 'incidencia' : 'incidencias' }}. No se puede eliminar mientras las conserve;
                puedes renombrarla sin perder el histórico.
              </span>
            </div>
            <div v-else class="soft-note">
              <i class="ti ti-info-circle"></i>
              <span>Esta tipología todavía no se ha usado en ninguna incidencia. Puede eliminarse si lo necesitas.</span>
            </div>
          </div>

          <div v-if="resolutions.length" class="resolution-list">
            <div v-for="resolution in resolutions" :key="resolution.id" class="resolution-row">
              <span class="resolution-row-icon"><i class="ti ti-check"></i></span>
              <span class="resolution-row-name" :title="resolution.name">{{ resolution.name }}</span>
              <span v-if="resolution.incident_count > 0" class="tag" title="Incidencias que usan esta resolución actualmente">
                <i class="ti ti-ticket"></i> {{ resolution.incident_count }} {{ resolution.incident_count === 1 ? 'uso' : 'usos' }}
              </span>
              <div class="typo-item-actions">
                <button type="button" class="btn btn-icon btn-sm btn-soft" title="Editar resolución" :aria-label="`Editar ${resolution.name}`" @click="openEditResolution(resolution)">
                  <i class="ti ti-pencil"></i>
                </button>
                <button
                  type="button"
                  class="btn btn-icon btn-sm"
                  :class="resolution.incident_count > 0 ? 'btn-soft' : 'btn-soft-danger'"
                  :title="resolution.incident_count > 0 ? 'No se puede eliminar: hay incidencias que usan esta resolución.' : 'Eliminar resolución'"
                  :aria-label="`Eliminar ${resolution.name}`"
                  :disabled="resolution.incident_count > 0"
                  @click="askDeleteResolution(resolution)"
                >
                  <i class="ti ti-trash"></i>
                </button>
              </div>
            </div>
          </div>
          <div v-else class="empty-state" style="padding: 26px 20px">
            <div class="empty-state-icon"><i class="ti ti-list-check"></i></div>
            <h3>Sin resoluciones disponibles</h3>
            <p>Añade al menos una resolución para que la persona asignada pueda proponer el cierre.</p>
          </div>

          <form class="resolution-add" @submit.prevent="addResolution">
            <label for="new-resolution" class="visually-hidden">Nueva resolución</label>
            <input
              id="new-resolution"
              v-model="newResolution"
              type="text"
              class="form-control"
              maxlength="120"
              placeholder="Nueva resolución… Ej.: Resuelto por configuración"
              autocomplete="off"
            />
            <button type="submit" class="btn btn-primary" :disabled="addingResolution || !newResolution.trim()">
              <span v-if="addingResolution" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
              <i v-else class="ti ti-plus"></i>
              Añadir resolución
            </button>
          </form>
        </section>

        <section v-else class="card-panel">
          <EmptyState icon="ti-tags" title="Selecciona una tipología" text="Crea o elige una tipología a la izquierda para configurar sus resoluciones disponibles." />
        </section>
      </div>
    </template>

    <!-- Modal tipología -->
    <BaseModal
      :show="typologyModalOpen"
      :title="editingTypology ? 'Renombrar tipología' : 'Nueva tipología'"
      :subtitle="editingTypology ? 'El cambio se aplica a las incidencias actuales y futuras; el histórico de texto se conserva.' : 'Después podrás añadir sus resoluciones disponibles.'"
      size="sm"
      @update:show="typologyModalOpen = $event"
    >
      <form novalidate @submit.prevent="saveTypology">
        <div v-if="typologyError" class="soft-note danger mb-3">
          <i class="ti ti-alert-circle"></i>
          <span>{{ typologyError }}</span>
        </div>
        <label for="typology-name" class="form-label">Nombre de la tipología <span class="req">*</span></label>
        <input id="typology-name" v-model="typologyName" type="text" class="form-control" maxlength="100" placeholder="Ej.: Incidencia de seguridad" autocomplete="off" />
        <div class="d-flex flex-wrap gap-2 justify-content-end mt-4">
          <button type="button" class="btn btn-white" :disabled="savingTypology" @click="typologyModalOpen = false">Cancelar</button>
          <button type="submit" class="btn btn-primary" :disabled="savingTypology">
            <span v-if="savingTypology" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
            <i v-else class="ti ti-device-floppy"></i>
            {{ editingTypology ? 'Guardar' : 'Crear tipología' }}
          </button>
        </div>
      </form>
    </BaseModal>

    <!-- Modal resolución -->
    <BaseModal
      :show="resolutionModalOpen"
      title="Editar resolución"
      :subtitle="editingResolution ? `Tipología: ${selected?.name || ''}` : ''"
      size="sm"
      @update:show="resolutionModalOpen = $event"
    >
      <form novalidate @submit.prevent="saveResolution">
        <div v-if="resolutionError" class="soft-note danger mb-3">
          <i class="ti ti-alert-circle"></i>
          <span>{{ resolutionError }}</span>
        </div>
        <label for="resolution-name" class="form-label">Nombre de la resolución <span class="req">*</span></label>
        <input id="resolution-name" v-model="resolutionName" type="text" class="form-control" maxlength="120" autocomplete="off" />
        <div class="d-flex flex-wrap gap-2 justify-content-end mt-4">
          <button type="button" class="btn btn-white" :disabled="savingResolution" @click="resolutionModalOpen = false">Cancelar</button>
          <button type="submit" class="btn btn-primary" :disabled="savingResolution">
            <span v-if="savingResolution" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
            <i v-else class="ti ti-device-floppy"></i>
            Guardar
          </button>
        </div>
      </form>
    </BaseModal>

    <!-- Confirmar eliminación -->
    <BaseModal
      :show="deleteOpen"
      :title="deleteTarget?.kind === 'typology' ? 'Eliminar tipología' : 'Eliminar resolución'"
      :subtitle="deleteTarget?.name || ''"
      size="sm"
      @update:show="deleteOpen = $event"
    >
      <div class="soft-note danger">
        <i class="ti ti-alert-triangle"></i>
        <span>{{ deleteTarget?.message }} Esta acción no se puede deshacer.</span>
      </div>
      <template #footer>
        <button type="button" class="btn btn-white" :disabled="deleting" @click="deleteOpen = false">Cancelar</button>
        <button type="button" class="btn btn-danger" :disabled="deleting" @click="confirmDelete">
          <span v-if="deleting" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
          <i v-else class="ti ti-trash"></i>
          Eliminar
        </button>
      </template>
    </BaseModal>
  </div>
</template>
