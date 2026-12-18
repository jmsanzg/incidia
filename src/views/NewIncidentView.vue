<script setup>
import { computed, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { state, currentUser, actions, toast } from '../stores/app.js';
import { MAX_FILES_PER_ACTION, MAX_FILE_MB } from '../domain/constants.js';
import { errorMessage, fileSize } from '../utils/format.js';
import { useAttachments } from '../composables/useAttachments.js';
import PageHeader from '../components/PageHeader.vue';
import UserAvatar from '../components/UserAvatar.vue';

const router = useRouter();
const { items: attachments, addFiles, remove, payload } = useAttachments();
const submitting = ref(false);
const dragging = ref(false);
const fileInput = ref(null);

const form = reactive({
  title: '',
  typologyId: '',
  departmentId: currentUser.value?.department_id || '',
  description: '',
});

const errors = reactive({ title: '', typologyId: '', departmentId: '', description: '' });

const selectedDepartment = computed(() =>
  state.departments.find((department) => department.id === Number(form.departmentId)),
);

const selectedTypology = computed(() =>
  state.typologies.find((typology) => typology.id === Number(form.typologyId)),
);

function validate() {
  errors.title = form.title.trim() ? '' : 'Escribe un título breve para la incidencia.';
  errors.typologyId = form.typologyId ? '' : 'Selecciona la tipología que mejor describa la incidencia.';
  errors.departmentId = form.departmentId ? '' : 'Selecciona el departamento al que se asigna.';
  errors.description = form.description.trim() ? '' : 'Explica qué ocurre con el mayor detalle posible.';
  return !errors.title && !errors.typologyId && !errors.departmentId && !errors.description;
}

async function onFileInput(event) {
  await addFiles(event.target.files);
  if (fileInput.value) fileInput.value.value = '';
}

async function onDrop(event) {
  dragging.value = false;
  await addFiles(event.dataTransfer?.files);
}

async function submit() {
  if (submitting.value) return;
  if (!validate()) {
    toast('Revisa los campos marcados antes de crear la incidencia.', 'warning');
    return;
  }
  submitting.value = true;
  try {
    const id = await actions.createIncident({
      title: form.title.trim(),
      description: form.description.trim(),
      typologyId: Number(form.typologyId),
      departmentId: Number(form.departmentId),
      attachments: payload(),
    });
    const created = state.incidents.find((incident) => incident.id === id);
    toast(`${created?.code || 'Incidencia'} creada. Se ha generado el acuse de recibo para ti y para el departamento.`, 'success');
    router.push(`/incidencias/${id}`);
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="page">
    <RouterLink to="/incidencias" class="breadcrumb-back">
      <i class="ti ti-arrow-left"></i> Volver a incidencias
    </RouterLink>

    <PageHeader
      eyebrow="Nueva incidencia"
      title="Abrir una incidencia"
      subtitle="Cuéntanos qué ocurre. La incidencia quedará asignada al departamento que elijas y pendiente de aceptación."
    />

    <form class="form-layout" novalidate @submit.prevent="submit">
      <div class="card-panel">
        <section class="form-section">
          <div class="form-section-head">
            <span class="form-section-num">1</span>
            <div>
              <h2>Información básica</h2>
              <p>Un título claro y la tipología ayudan a priorizar y resolver antes.</p>
            </div>
          </div>

          <div class="mb-3">
            <label for="incident-title" class="form-label">Título <span class="req">*</span></label>
            <input
              id="incident-title"
              v-model="form.title"
              type="text"
              class="form-control"
              :class="{ 'is-invalid': errors.title }"
              maxlength="160"
              placeholder="Ej.: La impresora de facturación no responde"
              autocomplete="off"
              @input="errors.title = ''"
            />
            <p v-if="errors.title" class="form-error">{{ errors.title }}</p>
            <p v-else class="form-hint">Máximo 160 caracteres. Resume el problema en una frase.</p>
          </div>

          <div class="row g-3">
            <div class="col-md-6">
              <label for="incident-typology" class="form-label">Tipología de incidencia <span class="req">*</span></label>
              <select
                id="incident-typology"
                v-model="form.typologyId"
                class="form-select"
                :class="{ 'is-invalid': errors.typologyId }"
                @change="errors.typologyId = ''"
              >
                <option value="" disabled>Selecciona una tipología…</option>
                <option v-for="typology in state.typologies" :key="typology.id" :value="typology.id">
                  {{ typology.name }}
                </option>
              </select>
              <p v-if="errors.typologyId" class="form-error">{{ errors.typologyId }}</p>
              <p v-else-if="selectedTypology" class="form-hint">
                {{ selectedTypology.resolution_count }} resoluciones disponibles para esta tipología.
              </p>
              <p v-else class="form-hint">El responsable podrá cambiarla más adelante si es necesario.</p>
            </div>

            <div class="col-md-6">
              <label for="incident-department" class="form-label">Departamento al que se asigna <span class="req">*</span></label>
              <select
                id="incident-department"
                v-model="form.departmentId"
                class="form-select"
                :class="{ 'is-invalid': errors.departmentId }"
                @change="errors.departmentId = ''"
              >
                <option value="" disabled>Selecciona un departamento…</option>
                <option v-for="department in state.departments" :key="department.id" :value="department.id">
                  {{ department.name }}
                </option>
              </select>
              <p v-if="errors.departmentId" class="form-error">{{ errors.departmentId }}</p>
              <p v-else-if="selectedDepartment" class="form-hint">
                Buzón: {{ selectedDepartment.email }} · Responsable: {{ selectedDepartment.manager_name || 'sin asignar' }}
              </p>
              <p v-else class="form-hint">Su buzón recibirá el acuse de recibo de la incidencia.</p>
            </div>
          </div>
        </section>

        <section class="form-section">
          <div class="form-section-head">
            <span class="form-section-num">2</span>
            <div>
              <h2>Descripción y adjuntos</h2>
              <p>Explica los hechos, cuándo empezaron y qué impacto tienen.</p>
            </div>
          </div>

          <div class="mb-3">
            <label for="incident-description" class="form-label">Texto explicativo <span class="req">*</span></label>
            <textarea
              id="incident-description"
              v-model="form.description"
              class="form-control"
              :class="{ 'is-invalid': errors.description }"
              rows="7"
              maxlength="6000"
              placeholder="Describe qué ocurre, desde cuándo, a quién afecta y qué has intentado ya…"
              @input="errors.description = ''"
            ></textarea>
            <div class="d-flex justify-content-between gap-2">
              <p v-if="errors.description" class="form-error">{{ errors.description }}</p>
              <p v-else class="form-hint">Puedes añadir imágenes y archivos anexos debajo.</p>
              <span class="form-hint">{{ form.description.length }}/6000</span>
            </div>
          </div>

          <div>
            <span class="form-label d-block">Imágenes y archivos anexos <span class="text-muted-app fw-normal">(opcional)</span></span>
            <label
              class="dropzone"
              :class="{ dragging }"
              @dragover.prevent="dragging = true"
              @dragleave.prevent="dragging = false"
              @drop.prevent="onDrop"
            >
              <input ref="fileInput" type="file" multiple @change="onFileInput" />
              <i class="ti ti-cloud-upload"></i>
              <strong>Arrastra archivos aquí o haz clic para seleccionarlos</strong>
              <span>Hasta {{ MAX_FILES_PER_ACTION }} archivos, {{ MAX_FILE_MB }} MB cada uno · imágenes, PDF, ofimática, texto…</span>
            </label>

            <div v-if="attachments.length" class="attach-grid">
              <div v-for="item in attachments" :key="item.key" class="attach-item">
                <span class="attach-thumb">
                  <img v-if="item.previewUrl" :src="item.previewUrl" :alt="item.name" />
                  <i v-else class="ti" :class="item.type.includes('pdf') ? 'ti-file-type-pdf' : 'ti-paperclip'"></i>
                </span>
                <span class="attach-info">
                  <span class="attach-name">{{ item.name }}</span>
                  <span class="attach-size">{{ fileSize(item.size) }} · listo para adjuntar</span>
                </span>
                <button type="button" class="attach-remove" :aria-label="`Quitar ${item.name}`" @click="remove(item.key)">
                  <i class="ti ti-trash"></i>
                </button>
              </div>
            </div>
          </div>
        </section>

        <div class="form-actions">
          <RouterLink to="/incidencias" class="btn btn-white">Cancelar</RouterLink>
          <button type="submit" class="btn btn-primary" :disabled="submitting">
            <span v-if="submitting" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
            <i v-else class="ti ti-send"></i>
            {{ submitting ? 'Creando incidencia…' : 'Crear incidencia' }}
          </button>
        </div>
      </div>

      <aside class="side-stack">
        <section class="card-panel side-card">
          <h3><i class="ti ti-bell-ringing"></i> Qué ocurrirá al crearla</h3>
          <div class="mb-2">
            <div class="recipient-line">
              <span class="recipient-line-icon"><i class="ti ti-user"></i></span>
              <div class="min-w-0">
                <strong>Acuse de recibo para ti</strong>
                <span>{{ currentUser?.email }}</span>
              </div>
            </div>
            <div class="recipient-line">
              <span class="recipient-line-icon"><i class="ti ti-mailbox"></i></span>
              <div class="min-w-0">
                <strong>Buzón del departamento destinatario</strong>
                <span>{{ selectedDepartment?.email || 'Selecciona un departamento' }}</span>
              </div>
            </div>
          </div>
          <div class="soft-note">
            <i class="ti ti-mail-off"></i>
            <span>Las notificaciones son simuladas dentro de la aplicación: esta maqueta no envía correos reales.</span>
          </div>
        </section>

        <section class="card-panel side-card">
          <h3><i class="ti ti-list-check"></i> Cómo funciona</h3>
          <ul class="rule-list">
            <li>
              <i class="ti ti-circle-number-1"></i>
              <span>La incidencia nace en estado <strong>Creada</strong>, pendiente de que alguien del departamento la acepte.</span>
            </li>
            <li>
              <i class="ti ti-circle-number-2"></i>
              <span>Cuando una persona del departamento la acepta, pasa a <strong>En curso</strong> y queda asignada a esa persona.</span>
            </li>
            <li>
              <i class="ti ti-circle-number-3"></i>
              <span>Al proponer una resolución pasa a <strong>Cierre pendiente</strong> y tú confirmas si estás conforme.</span>
            </li>
            <li>
              <i class="ti ti-circle-number-4"></i>
              <span>Si no aceptas el cierre, vuelve a <strong>En curso</strong> y se avisa al responsable del departamento.</span>
            </li>
          </ul>
        </section>

        <section class="card-panel side-card">
          <h3><i class="ti ti-user-circle"></i> Origen de la incidencia</h3>
          <div class="person-row">
            <UserAvatar :name="currentUser?.name || ''" size="lg" />
            <div class="person-row-text">
              <span class="person-row-name">{{ currentUser?.name }}</span>
              <span class="person-row-sub">{{ currentUser?.department_name }} · {{ currentUser?.email }}</span>
            </div>
          </div>
        </section>
      </aside>
    </form>
  </div>
</template>
