// La base de datos vista por el importador: supabase-js con la clave SECRETA, y nada más.
//
// Es la única parte del importador que habla con la red. Tiene seis operaciones, que es lo que le pide la
// carga (cargar.js) y lo que imita la base en memoria de los tests (memoria.js):
//   leer(tabla, columnas, orden)           todas las filas, de a 1.000 (PostgREST no entrega más por pedido)
//   upsert(tabla, filas, conflicto)        por lotes; solo toca las columnas que traen las filas
//   insertar(tabla, filas)                 por lotes; sin reintentos, porque repetir un insert duplicaría filas
//   actualizarPorId(tabla, id, valores)    una fila
//   subirFoto(ruta, bytes)                 (S24) una foto al bucket `fotos`, con upsert
//   rpc(nombre, args)                      (S94) llama una función de la base (cruzar_publicaciones) y devuelve su valor
//
// La clave secreta salta la RLS: este módulo no la imprime ni la guarda, y los errores que sale a la superficie
// no llevan datos de las filas (PostgREST los trae en `details`: se descartan).
import { createClient } from '@supabase/supabase-js';
import { ErrorImportador } from './errores.js';

const FILAS_POR_PEDIDO = 1000;   // el máximo de la Data API (max_rows)
const FILAS_POR_LOTE = 500;
const BYTES_POR_LOTE = 600_000;  // un pedido de escritura no pasa de ~0,6 MB
const INTENTOS = 3;

/** El cliente de supabase-js para un script: sin sesión, sin renovar tokens. */
export const crearCliente = (url, claveSecreta) => createClient(url, claveSecreta, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

/**
 * Parte las filas en lotes de hasta 500 filas y ~0,6 MB.
 * @param {any[]} filas
 * @returns {any[][]}
 */
export const enLotes = (filas, maxFilas = FILAS_POR_LOTE, maxBytes = BYTES_POR_LOTE) => {
  const lotes = [];
  let actual = [];
  let bytes = 0;
  for (const fila of filas) {
    const peso = JSON.stringify(fila).length;
    if (actual.length && (actual.length >= maxFilas || bytes + peso > maxBytes)) { lotes.push(actual); actual = []; bytes = 0; }
    actual.push(fila);
    bytes += peso;
  }
  if (actual.length) lotes.push(actual);
  return lotes;
};

/**
 * Un error de PostgREST sin los datos de la fila: solo el código, el estado HTTP y, para las clases de error
 * cuyo mensaje nunca cita valores (permisos, objetos que no existen, nombres de restricciones), el mensaje.
 */
export const errorSeguro = (accion, tabla, { error, status }) => {
  const codigo = error.code || String(status || 'red');
  const sinDatos = /^(23|42|PGRST)/.test(codigo) ? `: ${String(error.message).split('\n')[0]}` : '';
  const pista = codigo === 'PGRST205' || codigo === '42P01'
    ? ' ¿Aplicaste las migraciones al proyecto? (docs/supabase.md, paso 3)'
    : status === 401 || status === 403 ? ' Revisa SUPABASE_SECRET_KEY: tiene que ser la clave secreta del proyecto.'
      : !status ? ' Revisa SUPABASE_URL y la conexión a internet.' : '';
  return new ErrorImportador(`${accion} ${tabla} falló (código ${codigo}, HTTP ${status || 0})${sinDatos}.${pista}`);
};

const dormir = ms => new Promise(r => setTimeout(r, ms));

/** Repite un pedido idempotente si la red o el servidor fallan a medias (HTTP 5xx o sin respuesta). */
const conReintentos = async (pedir, reintentar = true) => {
  for (let intento = 1; ; intento += 1) {
    const res = await pedir();
    const transitorio = res.error && (!res.status || res.status >= 500);
    if (!transitorio || !reintentar || intento >= INTENTOS) return res;
    await dormir(400 * 2 ** (intento - 1));
  }
};

/**
 * @param {ReturnType<typeof createClient>} cliente
 */
export const crearBase = cliente => ({
  async leer(tabla, columnas, orden) {
    const filas = [];
    let total = null;
    for (;;) {
      const res = await conReintentos(() => {
        let q = cliente.from(tabla).select(columnas.join(','), total === null ? { count: 'exact' } : undefined);
        for (const o of orden) q = q.order(o, { ascending: true });
        return q.range(filas.length, filas.length + FILAS_POR_PEDIDO - 1);
      });
      if (res.error) throw errorSeguro('leer', tabla, res);
      if (total === null) total = res.count ?? 0;
      filas.push(...res.data);
      if (!res.data.length || filas.length >= total) return filas;
    }
  },

  async upsert(tabla, filas, conflicto) {
    for (const lote of enLotes(filas)) {
      const res = await conReintentos(() => cliente.from(tabla).upsert(lote, { onConflict: conflicto }));
      if (res.error) throw errorSeguro('escribir', tabla, res);
    }
  },

  async insertar(tabla, filas) {
    for (const lote of enLotes(filas)) {
      const res = await conReintentos(() => cliente.from(tabla).insert(lote), false);
      if (res.error) throw errorSeguro('escribir', tabla, res);
    }
  },

  /** Sube (o reemplaza) una foto ya procesada al bucket privado `fotos`. Lanza si Storage la rechaza. */
  async subirFoto(ruta, bytes) {
    const { error } = await cliente.storage.from('fotos').upload(ruta, bytes, { contentType: 'image/webp', upsert: true });
    if (error) throw new ErrorImportador(`subir la foto a Storage falló (HTTP ${error.statusCode ?? error.status ?? 0}).`);
  },

  /** S94: una función de la base, sin reintentos (puede escribir). Lanza un error sin datos si falla. */
  async rpc(nombre, args = {}) {
    const res = await cliente.rpc(nombre, args);
    if (res.error) throw errorSeguro('llamar', nombre, res);
    return res.data;
  },

  async actualizarPorId(tabla, id, valores) {
    const res = await conReintentos(() => cliente.from(tabla).update(valores).eq('id', id));
    if (res.error) throw errorSeguro('escribir', tabla, res);
  },
});
