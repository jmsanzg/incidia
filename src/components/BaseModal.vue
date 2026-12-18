<script setup>
import { onBeforeUnmount, watch } from 'vue';

const props = defineProps({
  show: { type: Boolean, default: false },
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  size: { type: String, default: 'md' },
});

const emit = defineEmits(['update:show']);

function close() {
  emit('update:show', false);
}

function onKeydown(event) {
  if (event.key === 'Escape' && props.show) close();
}

watch(
  () => props.show,
  (open) => {
    document.body.style.overflow = open ? 'hidden' : '';
    if (open) window.addEventListener('keydown', onKeydown);
    else window.removeEventListener('keydown', onKeydown);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  document.body.style.overflow = '';
  window.removeEventListener('keydown', onKeydown);
});
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="show" class="modal-backdrop-custom" role="presentation" @mousedown.self="close">
        <section class="modal-card" :class="size" role="dialog" aria-modal="true" :aria-label="title">
          <header class="modal-head">
            <div>
              <h3>{{ title }}</h3>
              <p v-if="subtitle">{{ subtitle }}</p>
            </div>
            <button type="button" class="modal-close" aria-label="Cerrar" @click="close">
              <i class="ti ti-x"></i>
            </button>
          </header>
          <div class="modal-body">
            <slot />
          </div>
          <footer v-if="$slots.footer" class="modal-foot">
            <slot name="footer" />
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>
