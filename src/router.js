import { createRouter, createWebHashHistory } from 'vue-router';

const routes = [
  { path: '/', redirect: '/tablero' },
  {
    path: '/tablero',
    name: 'dashboard',
    component: () => import('./views/DashboardView.vue'),
    meta: { title: 'Tablero' },
  },
  {
    path: '/incidencias',
    name: 'incidents',
    component: () => import('./views/IncidentsView.vue'),
    meta: { title: 'Incidencias' },
  },
  {
    path: '/incidencias/nueva',
    name: 'incident-new',
    component: () => import('./views/NewIncidentView.vue'),
    meta: { title: 'Nueva incidencia' },
  },
  {
    path: '/incidencias/:id',
    name: 'incident-detail',
    component: () => import('./views/IncidentDetailView.vue'),
    meta: { title: 'Detalle de incidencia' },
  },
  {
    path: '/notificaciones',
    name: 'notifications',
    component: () => import('./views/NotificationsView.vue'),
    meta: { title: 'Notificaciones' },
  },
  {
    path: '/informes',
    name: 'reports',
    component: () => import('./views/ReportsView.vue'),
    meta: { title: 'Extracción de datos' },
  },
  {
    path: '/admin/usuarios',
    name: 'admin-users',
    component: () => import('./views/AdminUsersView.vue'),
    meta: { title: 'Usuarios' },
  },
  {
    path: '/admin/departamentos',
    name: 'admin-departments',
    component: () => import('./views/AdminDepartmentsView.vue'),
    meta: { title: 'Departamentos' },
  },
  {
    path: '/admin/tipologias',
    name: 'admin-typologies',
    component: () => import('./views/AdminTypologiesView.vue'),
    meta: { title: 'Tipologías y resoluciones' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('./views/NotFoundView.vue'),
    meta: { title: 'Página no encontrada' },
  },
];

export const router = createRouter({
  // Hash history evita configurar redirecciones SPA al publicar en GitHub Pages.
  history: createWebHashHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition;
    return { top: 0 };
  },
});

router.afterEach((to) => {
  document.title = `${to.meta.title || 'Incidia'} · Incidia`;
});
