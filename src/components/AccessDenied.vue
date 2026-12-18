<script setup>
defineProps({
  title: { type: String, default: 'Acceso restringido' },
  text: { type: String, default: '' },
});
</script>

<template>
  <div class="card-panel access-card">
    <div class="access-icon"><i class="ti ti-lock"></i></div>
    <h1>{{ title }}</h1>
    <p>{{ text }}</p>
    <div class="d-flex flex-wrap gap-2 justify-content-center">
      <RouterLink to="/tablero" class="btn btn-primary">
        <i class="ti ti-layout-dashboard"></i> Volver al tablero
      </RouterLink>
      <RouterLink to="/incidencias" class="btn btn-white">
        <i class="ti ti-ticket"></i> Ver incidencias
      </RouterLink>
    </div>
    <p class="mt-3 mb-0 small text-muted-app">
      En esta maqueta no hay login: cambia de usuario desde el menú de la esquina superior derecha para probar otro rol.
    </p>
  </div>
</template>
