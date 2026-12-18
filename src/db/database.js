import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { createRepository } from './repository.js';

const IDB_NAME = 'incidia-local';
const IDB_STORE = 'sqlite';
const IDB_KEY = 'database';

let sqlPromise = null;

function getSql() {
  if (!sqlPromise) {
    sqlPromise = initSqlJs({ locateFile: () => wasmUrl });
  }
  return sqlPromise;
}

function openIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no está disponible en este navegador.'));
      return;
    }
    const request = indexedDB.open(IDB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(IDB_STORE)) {
        request.result.createObjectStore(IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore(mode, callback) {
  const db = await openIdb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, mode);
      const store = tx.objectStore(IDB_STORE);
      const request = callback(store);
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Operación cancelada en IndexedDB.'));
    });
  } finally {
    db.close();
  }
}

async function loadBytes() {
  const value = await withStore('readonly', (store) => store.get(IDB_KEY));
  return value instanceof Uint8Array ? value : null;
}

async function saveBytes(bytes) {
  await withStore('readwrite', (store) => store.put(bytes, IDB_KEY));
}

async function clearBytes() {
  await withStore('readwrite', (store) => store.delete(IDB_KEY));
}

/**
 * Abre la base SQLite persistida en IndexedDB. Si no existe (o si se pide
 * una base limpia), crea el esquema y carga los datos de demostración.
 */
export async function openBrowserRepository({ fresh = false } = {}) {
  const SQL = await getSql();
  if (fresh) {
    await clearBytes().catch(() => {});
  }

  let bytes = null;
  if (!fresh) {
    try {
      bytes = await loadBytes();
    } catch {
      bytes = null;
    }
  }

  let repository;
  try {
    repository = createRepository({ SQL, bytes });
  } catch (error) {
    if (!bytes) throw error;
    // Si la copia persistida está corrupta o es incompatible, se regenera.
    console.warn('No se pudo cargar la base local; se recrea con datos de demo.', error);
    await clearBytes().catch(() => {});
    repository = createRepository({ SQL, bytes: null });
  }

  if (!bytes) {
    await saveBytes(repository.exportBytes());
  }

  return {
    repository,
    async persist() {
      await saveBytes(repository.exportBytes());
    },
  };
}
