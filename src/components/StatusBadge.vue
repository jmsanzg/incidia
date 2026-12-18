<script setup>
import { computed } from 'vue';
import { STATUS_LABELS, STATUS_FULL_LABELS } from '../domain/constants.js';
import { statusTone } from '../utils/format.js';

const props = defineProps({
  status: { type: String, required: true },
  full: { type: Boolean, default: false },
});

const label = computed(() =>
  props.full ? STATUS_FULL_LABELS[props.status] : STATUS_LABELS[props.status],
);
const tone = computed(() => statusTone(props.status));
</script>

<template>
  <span class="status-pill" :class="`status-${tone}`">
    <span class="dot" aria-hidden="true"></span>{{ label }}
  </span>
</template>
