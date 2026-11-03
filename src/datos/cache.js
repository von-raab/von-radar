// S45, abrir al instante (solo en B): la copia local de lo último cargado, en IndexedDB del navegador (nativo,
// sin librerías). Lo que se guarda lo arma calculo/cache.js: sin datos de contacto, con el usuario y la versión
// del esquema. Una sola copia por aparato, en una sola clave.
//
// - Nada de acá lanza: si IndexedDB no está, falla o se demora (modo privado, cuota llena, datos del sitio
//   bloqueados), leer da null y guardar o borrar no hacen nada. La app cae a la carga normal sin avisar.
// - La copia solo sirve para abrir rápido: el trabajo del equipo se sigue guardando en la base (datos/trabajo.js).
const BD = 'radar-copia';
const ALMACEN = 'copia';
const CLAVE = 'ultima';
// Si IndexedDB no contesta en este tiempo, se sigue sin copia (no puede demorar la entrada).
const ESPERA_MS = 2000;

const conTope = (promesa, valor) => new Promise(listo => {
  const reloj = setTimeout(() => listo(valor), ESPERA_MS);
  promesa.then(v => { clearTimeout(reloj); listo(v); }, () => { clearTimeout(reloj); listo(valor); });
});

/** @returns {Promise<IDBDatabase>} */
const abrir = () => new Promise((ok, mal) => {
  const pedido = indexedDB.open(BD, 1);
  pedido.onupgradeneeded = () => { if (!pedido.result.objectStoreNames.contains(ALMACEN)) pedido.result.createObjectStore(ALMACEN); };
  pedido.onsuccess = () => ok(pedido.result);
  pedido.onerror = () => mal(pedido.error);
  pedido.onblocked = () => mal(new Error('IndexedDB bloqueada'));
});

/**
 * Una operación en el almacén; la base se cierra al terminar.
 * @param {'readonly' | 'readwrite'} modo @param {(a: IDBObjectStore) => IDBRequest | void} hacer
 */
const operar = async (modo, hacer) => {
  const bd = await abrir();
  try {
    return await new Promise((ok, mal) => {
      const tx = bd.transaction(ALMACEN, modo);
      const pedido = hacer(tx.objectStore(ALMACEN));
      tx.oncomplete = () => ok(pedido ? pedido.result : undefined);
      tx.onerror = () => mal(tx.error);
      tx.onabort = () => mal(tx.error);
    });
  } finally { bd.close(); }
};

const hayIDB = () => { try { return typeof indexedDB !== 'undefined' && !!indexedDB; } catch { return false; } };

/** La copia guardada, tal cual (quien la usa la revisa con copiaValida), o null. */
export const leerCopia = () => (hayIDB() ? conTope(operar('readonly', a => a.get(CLAVE)).then(v => v ?? null), null) : Promise.resolve(null));

// Al borrar (salir) ya no se guarda nada más en esta página, aunque una carga en segundo plano termine después.
let cerrada = false;
let guardando = Promise.resolve();

/** Guarda la copia (reemplaza la anterior). Si no se puede, no pasa nada. @param {object} copia */
export const guardarCopia = copia => {
  if (!hayIDB() || cerrada) return Promise.resolve(false);
  const p = conTope(operar('readwrite', a => { if (!cerrada) a.put(copia, CLAVE); }).then(() => !cerrada), false);
  guardando = p;
  return p;
};

// Borra la base entera (no la crea si no existe). Las conexiones se cierran después de cada operación, así que
// no queda bloqueada; si igual se demora, se sigue.
const borrarBD = () => new Promise((ok, mal) => {
  const pedido = indexedDB.deleteDatabase(BD);
  pedido.onsuccess = () => ok(true);
  pedido.onerror = () => mal(pedido.error);
});

/** Descarta una copia que no sirve (de otro usuario, vieja o de otro esquema). Después se puede volver a guardar. */
export const descartarCopia = () => (hayIDB() ? conTope(borrarBD(), false) : Promise.resolve(false));

/** Borra la copia y no deja guardar otra en esta página (al salir, con la sesión vencida o sin acceso). */
export const borrarCopia = async () => {
  cerrada = true;
  if (!hayIDB()) return false;
  await guardando;
  return descartarCopia();
};
