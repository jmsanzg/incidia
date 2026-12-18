<script setup>
import { computed } from 'vue';
import { avatarColor, initials } from '../utils/format.js';

const props = defineProps({
  name: { type: String, default: '' },
  size: { type: String, default: 'md' },
});

const style = computed(() => ({ background: avatarColor(props.name) }));
const label = computed(() => initials(props.name));
</script>

<template>
  <span class="avatar" :class="`avatar-${size}`" :style="style" :title="name" aria-hidden="true">{{ label }}</span>
</template>
