<script setup>
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { state, currentUser, actions, toast } from '../stores/app.js';
import { notificationVisual } from '../domain/notifications.js';
import { errorMessage, formatDateTime, timeAgo } from '../utils/format.js';
import PageHeader from '../components/PageHeader.vue';
import EmptyState from '../components/EmptyState.vue';

const router = useRouter();
const tab = ref('personal');
const unreadOnly = ref(false);
const markingAll = ref(false);
const openingId = ref(null);

const user = computed(() => currentUser.value);
const department = computed(() =>
  state.departments.find((item) => item.id === user.value?.department_id),
);

const personal = computed(() =>
  state.notifications.filter(
    (item) => item.recipient_type === 'user' && item.recipient_id === user.value?.id,
  ),
);

const departmentBox = computed(() =>
  state.notifications.filter(
    (item) => item.recipient_type === 'department' && item.recipient_id === user.value?.department_id,
  ),
);

const personalUnread = computed(() => personal.value.filter((item) => !item.read_at).length);
const departmentUnread = computed(() => departmentBox.value.filter((item) => !item.read_at).length);
const totalUnread = computed(() => personalUnread.value + departmentUnread.value);

const visible = computed(() => {
  const list = tab.value === 'personal' ? personal.value : departmentBox.value;
  return unreadOnly.value ? list.filter((item) => !item.read_at) : list;
});

const tabHelp = computed(() =>
  tab.value === 'personal'
    ? 'Avisos dirigidos a ti como originante, persona asignada o seguidor de una incidencia.'
    : `Avisos dirigidos al buzón de ${department.value?.name || 'tu departamento'}: nuevas incidencias asignadas y reasignaciones.`,
);

async function markAllRead() {
  if (markingAll.value || totalUnread.value === 0) return;
  markingAll.value = true;
  try {
    await actions.markAllNotificationsRead();
    toast('Todas las notificaciones se han marcado como leídas.', 'success');
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    markingAll.value = false;
  }
}

async function openNotification(item) {
  if (openingId.value) return;
  openingId.value = item.id;
  try {
    if (!item.read_at) await actions.markNotificationRead(item.id);
    router.push(`/incidencias/${item.incident_id}`);
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    openingId.value = null;
  }
}
</script>

<template>
  <div class="page">
    <PageHeader
      eyebrow="Comunicaciones"
      title="Notificaciones"
      subtitle="Bandeja personal y buzones de departamento. Todo queda registrado en la base SQLite local."
    >
      <template #actions>
        <button
          type="button"
          class="btn btn-white"
          :disabled="totalUnread === 0 || markingAll"
          @click="markAllRead"
        >
          <span v-if="markingAll" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
          <i v-else class="ti ti-checks"></i>
          Marcar todo como leído
        </button>
      </template>
    </PageHeader>

    <div class="notif-layout">
      <div class="soft-note">
        <i class="ti ti-mail-off"></i>
        <span>
          <strong>Envío simulado:</strong> esta maqueta no manda correos reales. Cada aviso se guarda en la bandeja del
          usuario y/o en el buzón del departamento correspondiente, que es lo que se muestra aquí.
        </span>
      </div>

      <div class="d-flex flex-wrap gap-3 align-items-center justify-content-between">
        <div class="notif-tabs" role="tablist" aria-label="Bandejas de notificaciones">
          <button
            type="button"
            role="tab"
            class="notif-tab"
            :class="{ active: tab === 'personal' }"
            :aria-selected="tab === 'personal'"
            @click="tab = 'personal'"
          >
            <i class="ti ti-user"></i> Mi bandeja
            <span v-if="personalUnread" class="n">{{ personalUnread }}</span>
          </button>
          <button
            type="button"
            role="tab"
            class="notif-tab"
            :class="{ active: tab === 'department' }"
            :aria-selected="tab === 'department'"
            @click="tab = 'department'"
          >
            <i class="ti ti-mailbox"></i> Buzón de {{ department?.name || 'mi departamento' }}
            <span v-if="departmentUnread" class="n">{{ departmentUnread }}</span>
          </button>
        </div>

        <label class="d-inline-flex gap-2 align-items-center small fw-650 text-ink" style="cursor: pointer">
          <input v-model="unreadOnly" class="form-check-input mt-0" type="checkbox" />
          Solo no leídas
        </label>
      </div>

      <div class="d-flex flex-wrap gap-2 align-items-center small text-muted-app">
        <i class="ti ti-info-circle"></i>
        <span>{{ tabHelp }}</span>
        <span v-if="tab === 'personal'" class="tag teal ms-auto"><i class="ti ti-mail"></i> {{ user?.email }}</span>
        <span v-else class="tag blue ms-auto"><i class="ti ti-mailbox"></i> {{ department?.email }}</span>
      </div>

      <div v-if="visible.length" class="d-flex flex-column gap-2">
        <button
          v-for="item in visible"
          :key="item.id"
          type="button"
          class="notif-card"
          :class="{ unread: !item.read_at }"
          :disabled="openingId === item.id"
          @click="openNotification(item)"
        >
          <span class="notif-icon" :class="notificationVisual(item.event).tone">
            <i class="ti" :class="notificationVisual(item.event).icon"></i>
          </span>

          <span class="notif-main">
            <span class="notif-title-row">
              <span v-if="!item.read_at" class="unread-dot" aria-label="No leída"></span>
              <strong>{{ item.title }}</strong>
              <span class="tag" :class="item.recipient_type === 'department' ? 'blue' : 'teal'">
                <i class="ti" :class="item.recipient_type === 'department' ? 'ti-mailbox' : 'ti-user'"></i>
                {{ item.recipient_type === 'department' ? `Buzón ${item.recipient_name}` : 'Para ti' }}
              </span>
            </span>
            <span class="notif-body d-block">{{ item.body }}</span>
            <span class="notif-meta">
              <span><i class="ti ti-user"></i> {{ item.actor_name }}</span>
              <span><i class="ti ti-ticket"></i> {{ item.incident_code }} · {{ item.incident_title }}</span>
              <span><i class="ti ti-mail"></i> {{ item.recipient_email }}</span>
              <span :title="formatDateTime(item.created_at)"><i class="ti ti-clock"></i> {{ timeAgo(item.created_at) }}</span>
            </span>
          </span>

          <i class="ti ti-chevron-right align-self-center text-muted-app" style="font-size: 18px"></i>
        </button>
      </div>

      <section v-else class="card-panel">
        <EmptyState
          icon="ti-bell-off"
          :title="unreadOnly ? 'No tienes notificaciones sin leer' : 'Esta bandeja está vacía'"
          :text="
            unreadOnly
              ? 'Desmarca «Solo no leídas» para ver el histórico completo de esta bandeja.'
              : 'Cuando haya novedades sobre tus incidencias o llegue una incidencia al buzón de tu departamento, aparecerán aquí.'
          "
        >
          <button v-if="unreadOnly" type="button" class="btn btn-white" @click="unreadOnly = false">
            <i class="ti ti-list"></i> Ver todas
          </button>
        </EmptyState>
      </section>
    </div>
  </div>
</template>
