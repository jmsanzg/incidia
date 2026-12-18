<script setup>
defineProps({
  icon: { type: String, default: 'ti-inbox' },
  title: { type: String, default: 'Nada por aquí' },
  text: { type: String, default: '' },
});
</script>

<template>
  <div class="empty-state">
    <div class="empty-state-icon"><i class="ti" :class="icon"></i></div>
    <h3>{{ title }}</h3>
    <p v-if="text">{{ text }}</p>
    <slot />
  </div>
</template>
