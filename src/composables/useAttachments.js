import { onBeforeUnmount, ref } from 'vue';
import { MAX_FILES_PER_ACTION, MAX_FILE_BYTES, MAX_FILE_MB } from '../domain/constants.js';
import { toast } from '../stores/app.js';

/**
 * Gestiona los archivos seleccionados en un formulario: los lee como bytes
 * para SQLite, valida tamaño/cantidad y crea previsualizaciones de imágenes.
 */
export function useAttachments(limit = MAX_FILES_PER_ACTION) {
  const items = ref([]);
  let seq = 0;

  function revoke(item) {
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  }

  async function addFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    const free = limit - items.value.length;
    if (free <= 0) {
      toast(`Puedes adjuntar como máximo ${limit} archivos por operación.`, 'warning');
      return;
    }
    if (files.length > free) {
      toast(`Solo quedan ${free} hueco${free === 1 ? '' : 's'} de adjuntos. Se han añadido los primeros.`, 'warning');
    }
    for (const file of files.slice(0, free)) {
      if (file.size === 0) {
        toast(`El archivo «${file.name}» está vacío.`, 'warning');
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        toast(`«${file.name}» supera el máximo de ${MAX_FILE_MB} MB.`, 'warning');
        continue;
      }
      try {
        const buffer = await file.arrayBuffer();
        items.value.push({
          key: ++seq,
          name: file.name,
          type: file.type || 'application/octet-stream',
          size: file.size,
          data: new Uint8Array(buffer),
          previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : '',
        });
      } catch {
        toast(`No se pudo leer el archivo «${file.name}».`, 'danger');
      }
    }
  }

  function remove(key) {
    const index = items.value.findIndex((item) => item.key === key);
    if (index === -1) return;
    revoke(items.value[index]);
    items.value.splice(index, 1);
  }

  function clear() {
    items.value.forEach(revoke);
    items.value = [];
  }

  function payload() {
    return items.value.map((item) => ({ name: item.name, type: item.type, data: item.data }));
  }

  onBeforeUnmount(clear);

  return { items, addFiles, remove, clear, payload };
}
