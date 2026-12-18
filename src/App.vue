<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  state,
  currentUser,
  isAdmin,
  managedDepartments,
  canReports,
  unreadNotifications,
  actions,
  switchUser,
  resetDemo,
  toast,
  dismissToast,
} from './stores/app.js';
import { notificationVisual } from './domain/notifications.js';
import { errorMessage, timeAgo } from './utils/format.js';
import UserAvatar from './components/UserAvatar.vue';
import BaseModal from './components/BaseModal.vue';

const route = useRoute();
const router = useRouter();

const desktopOpen = ref(true);
const mobileOpen = ref(false);
const openMenu = ref(null);
const searchQuery = ref('');
const resetModalOpen = ref(false);
const resetting = ref(false);

const activeUsers = computed(() => state.users.filter((user) => user.active));
const recentNotifications = computed(() => state.notifications.slice(0, 6));
const sidebarUnread = computed(() => unreadNotifications.value.length);
const currentDepartment = computed(() =>
  state.departments.find((department) => department.id === currentUser.value?.department_id),
);

const roleSummary = computed(() => {
  const user = currentUser.value;
  if (!user) return '';
  const parts = [];
  if (user.is_admin) parts.push('Admin');
  if (managedDepartments.value.length > 0) parts.push('Responsable');
  parts.push(currentDepartment.value?.name || 'Sin departamento');
  return parts.join(' · ');
});

function isManagerOfAny(userId) {
  return state.departments.some((department) => department.manager_id === userId);
}

function toggleSidebar() {
  openMenu.value = null;
  if (window.innerWidth < 1024) mobileOpen.value = !mobileOpen.value;
  else desktopOpen.value = !desktopOpen.value;
}

function closeMobile() {
  mobileOpen.value = false;
}

function toggleMenu(name) {
  openMenu.value = openMenu.value === name ? null : name;
}

function goSearch() {
  const query = searchQuery.value.trim();
  openMenu.value = null;
  router.push(query ? { path: '/incidencias', query: { q: query } } : { path: '/incidencias' });
  searchQuery.value = '';
}

function selectUser(user) {
  if (user.id !== state.currentUserId) switchUser(user.id);
  openMenu.value = null;
  mobileOpen.value = false;
}

async function openNotification(notification) {
  openMenu.value = null;
  if (!notification.read_at) {
    try {
      await actions.markNotificationRead(notification.id);
    } catch (error) {
      toast(errorMessage(error), 'danger');
    }
  }
  router.push(`/incidencias/${notification.incident_id}`);
}

async function markAllRead() {
  try {
    await actions.markAllNotificationsRead();
    toast('Notificaciones marcadas como leídas.', 'success');
  } catch (error) {
    toast(errorMessage(error), 'danger');
  }
}

function askReset() {
  openMenu.value = null;
  resetModalOpen.value = true;
}

async function confirmReset() {
  resetting.value = true;
  try {
    await resetDemo();
    resetModalOpen.value = false;
  } catch (error) {
    toast(errorMessage(error), 'danger');
  } finally {
    resetting.value = false;
  }
}

function onKeydown(event) {
  if (event.key === 'Escape') {
    openMenu.value = null;
    mobileOpen.value = false;
  }
}

watch(
  () => route.fullPath,
  () => {
    mobileOpen.value = false;
    openMenu.value = null;
  },
);

onMounted(() => window.addEventListener('keydown', onKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));

const toastIcons = {
  success: 'ti-circle-check',
  danger: 'ti-alert-circle',
  warning: 'ti-alert-triangle',
  info: 'ti-info-circle',
};
</script>

<template>
  <div
    class="app-layout"
    :class="{ 'desktop-closed': !desktopOpen, 'mobile-open': mobileOpen }"
  >
    <aside id="app-sidebar" class="app-sidebar" aria-label="Navegación principal">
      <RouterLink to="/tablero" class="sidebar-brand">
        <span class="brand-mark"><i class="ti ti-layers-intersect"></i></span>
        <span class="brand-text">
          <span class="brand-name">Incidia</span>
          <span class="brand-sub">Gestión de incidencias</span>
        </span>
      </RouterLink>

      <nav class="sidebar-nav">
        <p class="nav-section">Principal</p>
        <RouterLink to="/tablero" class="nav-link-side">
          <i class="ti ti-layout-dashboard"></i>
          <span>Tablero</span>
        </RouterLink>
        <RouterLink
          to="/incidencias"
          class="nav-link-side"
          active-class=""
          :class="{ 'router-link-active': ['incidents', 'incident-detail'].includes(route.name) }"
        >
          <i class="ti ti-ticket"></i>
          <span>Incidencias</span>
        </RouterLink>
        <RouterLink to="/notificaciones" class="nav-link-side">
          <i class="ti ti-bell"></i>
          <span>Notificaciones</span>
          <span v-if="sidebarUnread" class="nav-badge">{{ sidebarUnread }}</span>
        </RouterLink>
        <RouterLink v-if="canReports" to="/informes" class="nav-link-side">
          <i class="ti ti-chart-bar"></i>
          <span>Extracción de datos</span>
        </RouterLink>

        <template v-if="isAdmin">
          <p class="nav-section">Administración</p>
          <RouterLink to="/admin/usuarios" class="nav-link-side">
            <i class="ti ti-users"></i>
            <span>Usuarios</span>
          </RouterLink>
          <RouterLink to="/admin/departamentos" class="nav-link-side">
            <i class="ti ti-building-community"></i>
            <span>Departamentos</span>
          </RouterLink>
          <RouterLink to="/admin/tipologias" class="nav-link-side">
            <i class="ti ti-tags"></i>
            <span>Tipologías</span>
          </RouterLink>
        </template>

        <p class="nav-section">Atajos</p>
        <RouterLink to="/incidencias/nueva" class="nav-link-side">
          <i class="ti ti-circle-plus"></i>
          <span>Nueva incidencia</span>
          <i class="ti ti-arrow-up-right ms-auto" style="font-size: 14px"></i>
        </RouterLink>
      </nav>

      <div class="sidebar-footer">
        <div class="sidebar-db">
          <span class="sidebar-db-icon"><i class="ti ti-database"></i></span>
          <div>
            <strong>SQLite en tu navegador</strong>
            <span>Datos locales · sin servidor</span>
          </div>
        </div>
      </div>
    </aside>

    <div class="sidebar-backdrop" @click="closeMobile"></div>

    <div class="app-main">
      <header class="app-topbar">
        <button
          type="button"
          class="topbar-toggle"
          aria-label="Mostrar u ocultar el menú lateral"
          :aria-expanded="desktopOpen || mobileOpen"
          @click="toggleSidebar"
        >
          <i class="ti ti-menu-2"></i>
        </button>

        <form class="topbar-search d-none d-md-block" role="search" @submit.prevent="goSearch">
          <i class="ti ti-search"></i>
          <input
            v-model="searchQuery"
            type="search"
            name="q"
            aria-label="Buscar incidencias"
            placeholder="Buscar incidencia, código o texto…"
          />
        </form>

        <div class="topbar-actions">
          <span class="demo-chip d-none d-xxl-inline-flex">
            <i class="ti ti-sparkles"></i> Maqueta · sin login
          </span>

          <RouterLink to="/incidencias/nueva" class="btn btn-primary btn-sm d-none d-sm-inline-flex">
            <i class="ti ti-plus"></i> Nueva incidencia
          </RouterLink>

          <div class="position-relative">
            <button
              type="button"
              class="topbar-icon-btn"
              :class="{ open: openMenu === 'bell' }"
              aria-label="Abrir notificaciones"
              :aria-expanded="openMenu === 'bell'"
              @click="toggleMenu('bell')"
            >
              <i class="ti ti-bell"></i>
              <span v-if="sidebarUnread" class="topbar-dot">{{ sidebarUnread > 99 ? '99+' : sidebarUnread }}</span>
            </button>

            <template v-if="openMenu === 'bell'">
              <div class="topbar-menu">
                <div class="menu-head">
                  <div>
                    <h6>Notificaciones</h6>
                    <p>Tu bandeja y el buzón de {{ currentDepartment?.name || 'tu departamento' }}</p>
                  </div>
                  <span class="count-chip" :class="sidebarUnread ? 'danger' : ''">{{ sidebarUnread }} sin leer</span>
                </div>

                <div class="menu-scroll">
                  <button
                    v-for="item in recentNotifications"
                    :key="item.id"
                    type="button"
                    class="menu-notif"
                    :class="{ unread: !item.read_at }"
                    @click="openNotification(item)"
                  >
                    <span
                      class="notif-icon"
                      :class="notificationVisual(item.event).tone"
                      style="width: 34px; height: 34px; font-size: 17px"
                    >
                      <i class="ti" :class="notificationVisual(item.event).icon"></i>
                    </span>
                    <span class="flex-grow-1 min-w-0">
                      <span class="menu-notif-title">{{ item.title }}</span>
                      <span class="menu-notif-body">{{ item.body }}</span>
                      <span class="menu-notif-meta">
                        <i class="ti ti-clock" style="font-size: 12px"></i> {{ timeAgo(item.created_at) }}
                        <span>·</span>
                        <i class="ti ti-mail" style="font-size: 12px"></i> {{ item.recipient_email }}
                      </span>
                    </span>
                    <span v-if="!item.read_at" class="unread-dot" style="margin-top: 6px"></span>
                  </button>

                  <div v-if="recentNotifications.length === 0" class="px-3 py-4 text-center small text-muted-app">
                    No tienes notificaciones todavía.
                  </div>
                </div>

                <div class="menu-foot">
                  <RouterLink to="/notificaciones" class="fw-650">Ver todas</RouterLink>
                  <button
                    type="button"
                    class="btn btn-link btn-sm p-0"
                    :disabled="sidebarUnread === 0"
                    @click="markAllRead"
                  >
                    Marcar leídas
                  </button>
                </div>
              </div>
            </template>
          </div>

          <div class="position-relative">
            <button
              type="button"
              class="user-chip"
              :class="{ open: openMenu === 'user' }"
              aria-label="Cambiar de usuario"
              :aria-expanded="openMenu === 'user'"
              @click="toggleMenu('user')"
            >
              <UserAvatar :name="currentUser?.name || ''" size="md" />
              <span class="user-chip-text d-none d-lg-flex">
                <span class="user-chip-name">{{ currentUser?.name }}</span>
                <span class="user-chip-role">{{ roleSummary }}</span>
              </span>
              <i class="ti ti-chevron-down d-none d-lg-inline text-muted-app" style="font-size: 14px"></i>
            </button>

            <template v-if="openMenu === 'user'">
              <div class="topbar-menu wide">
                <div class="menu-head">
                  <div>
                    <h6>Cambiar de usuario</h6>
                    <p>Modo maqueta sin login: elige quién usa la herramienta.</p>
                  </div>
                  <span class="demo-chip"><i class="ti ti-sparkles"></i> Demo</span>
                </div>

                <div class="menu-scroll">
                  <template v-for="department in state.departments" :key="department.id">
                    <template v-if="activeUsers.some((user) => user.department_id === department.id)">
                      <p class="menu-group-label">{{ department.name }}</p>
                      <button
                        v-for="user in activeUsers.filter((item) => item.department_id === department.id)"
                        :key="user.id"
                        type="button"
                        class="menu-user"
                        :class="{ current: user.id === state.currentUserId }"
                        @click="selectUser(user)"
                      >
                        <UserAvatar :name="user.name" size="md" />
                        <span class="flex-grow-1 min-w-0">
                          <span class="menu-user-name">
                            {{ user.name }}
                            <span v-if="user.is_admin" class="role-tag admin">Admin</span>
                            <span v-if="isManagerOfAny(user.id)" class="role-tag manager">Responsable</span>
                          </span>
                          <span class="menu-user-email">{{ user.email }}</span>
                        </span>
                        <i v-if="user.id === state.currentUserId" class="ti ti-circle-check text-primary" style="font-size: 19px"></i>
                      </button>
                    </template>
                  </template>
                </div>

                <div class="menu-danger-zone">
                  <div class="d-flex gap-2 align-items-center justify-content-between">
                    <span class="small text-muted-app" style="font-size: 11px">Los cambios se guardan en este navegador.</span>
                    <button type="button" class="btn btn-soft-danger btn-sm" @click="askReset">
                      <i class="ti ti-refresh"></i> Restablecer demo
                    </button>
                  </div>
                </div>
              </div>
            </template>
          </div>
        </div>
      </header>

      <main class="app-content">
        <div v-if="state.loadingError" class="card-panel access-card">
          <div class="access-icon"><i class="ti ti-database-off"></i></div>
          <h1>No se pudo abrir la base de datos local</h1>
          <p>{{ state.loadingError }}</p>
        </div>
        <RouterView v-else />
      </main>
    </div>

    <div v-if="openMenu" class="menu-catcher" @click="openMenu = null"></div>

    <BaseModal
      :show="resetModalOpen"
      title="Restablecer datos de demostración"
      subtitle="Se borrarán los cambios que hayas hecho en esta maqueta."
      size="sm"
      @update:show="resetModalOpen = $event"
    >
      <div class="soft-note warning">
        <i class="ti ti-alert-triangle"></i>
        <span>
          La base SQLite local volverá a generarse con los 17 ejemplos iniciales, usuarios, departamentos y tipologías.
          Esta acción no se puede deshacer.
        </span>
      </div>
      <template #footer>
        <button type="button" class="btn btn-white" :disabled="resetting" @click="resetModalOpen = false">Cancelar</button>
        <button type="button" class="btn btn-danger" :disabled="resetting" @click="confirmReset">
          <span v-if="resetting" class="spinner-border spinner-border-sm" aria-hidden="true"></span>
          <i v-else class="ti ti-refresh"></i>
          Restablecer
        </button>
      </template>
    </BaseModal>

    <div class="toast-host" aria-live="polite" aria-atomic="false">
      <TransitionGroup name="toast-list">
        <div v-for="item in state.toasts" :key="item.id" class="app-toast" :class="item.type" role="status">
          <i class="ti" :class="toastIcons[item.type] || toastIcons.info"></i>
          <span>{{ item.message }}</span>
          <button type="button" aria-label="Cerrar aviso" @click="dismissToast(item.id)">
            <i class="ti ti-x"></i>
          </button>
        </div>
      </TransitionGroup>
    </div>
  </div>
</template>
