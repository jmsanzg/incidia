<script setup>
import EmptyState from '../components/EmptyState.vue';
</script>

<template>
  <div class="page">
    <section class="card-panel" style="margin-top: 6vh">
      <EmptyState
        icon="ti-error-404"
        title="Página no encontrada"
        text="La dirección a la que has llegado no existe en Incidia. Puedes volver al tablero o consultar las incidencias."
      >
        <div class="d-flex flex-wrap gap-2 justify-content-center">
          <RouterLink to="/tablero" class="btn btn-primary"><i class="ti ti-layout-dashboard"></i> Ir al tablero</RouterLink>
          <RouterLink to="/incidencias" class="btn btn-white"><i class="ti ti-ticket"></i> Ver incidencias</RouterLink>
        </div>
      </EmptyState>
    </section>
  </div>
</template>
