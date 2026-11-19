// Lo de mentira que comparten los tests del manejador de la captura (manejador.test.js, manejador-perfiles.test.js e
// historias-corrida.test.js). No es un test ni lo importa la función: nada de acá se despliega. Todo sintético.
import { readFileSync } from 'node:fs';

/** Un fixture sintético de esta carpeta. @param {string} nombre */
export const fixture = nombre => JSON.parse(readFileSync(new URL(`./${nombre}`, import.meta.url), 'utf8'));

export const CRON = 'secreto-cron-sintetico-0123456789';
export const WEBHOOK = 'secreto-webhook-sintetico-9876543210';
export const URL_WEBHOOK = 'https://sintetico.supabase.co/functions/v1/captura/webhook';

const ABIERTAS = ['pendiente', 'corriendo'];

/**
 * La parte de las capturas de un repositorio en memoria (la misma interfaz que repo.js), para mezclar con `...` en el
 * repoFalso de cada test. `clonar`: cómo se copia lo que entra y lo que sale (por defecto, una copia de un nivel).
 * @param {{ahora: {t: Date}, capturas: Map<number, any>, reparto: any[], clonar?: (x: any) => any}} o
 */
export const capturasEnMemoria = ({ ahora, capturas, reparto, clonar = x => ({ ...x }) }) => {
  let n = 0;
  return {
    crearCaptura: async (/** @type {any} */ fila) => {
      const id = ++n;
      capturas.set(id, { id, run_id: null, estado: 'pendiente', costo_usd: null, costo_final: false, terminada: null,
        creada: ahora.t.toISOString(), detalle: {}, ...clonar(fila) });
      return id;
    },
    actualizarCaptura: async (/** @type {number} */ id, /** @type {any} */ cambios) => { Object.assign(capturas.get(id), cambios); },
    guardarReparto: async (/** @type {number} */ capturaId, /** @type {any[]} */ filas) => {
      for (const f of filas) {
        const i = reparto.findIndex(r => r.captura_id === capturaId && r.campana_id === f.campana_id);
        if (i >= 0) reparto[i] = { captura_id: capturaId, ...f }; else reparto.push({ captura_id: capturaId, ...f });
      }
    },
    repartoDe: async (/** @type {number} */ capturaId) =>
      reparto.filter(r => r.captura_id === capturaId).map(({ campana_id, items }) => ({ campana_id, items })),
    capturaPorRun: async (/** @type {string} */ runId) => {
      const k = [...capturas.values()].find(x => x.run_id === runId);
      return k ? clonar(k) : null;
    },
    reclamar: async (/** @type {number} */ id, /** @type {string} */ vencido) => {
      const k = capturas.get(id);
      if (!k || !ABIERTAS.includes(k.estado) || (k.terminada && k.terminada >= vencido)) return false;
      k.terminada = ahora.t.toISOString();
      return true;
    },
    soltar: async (/** @type {number} */ id) => { const k = capturas.get(id); if (k && ABIERTAS.includes(k.estado)) k.terminada = null; },
  };
};

/**
 * Apify de mentira: corridas que se crean y se leen; sus ítems salen de `items[dataset]`. `falla.iniciar` y `falla.leer`
 * hacen fallar esas llamadas. Con `anotarCorridas`, leerCorrida también queda en `llamadas`.
 * @param {{dataset: (actorId: string) => string, items: Record<string, any[]>, limites?: any, anotarCorridas?: boolean}} o
 */
export const apifyFalso = ({ dataset, items, limites = null, anotarCorridas = false }) => {
  let n = 0;
  const corridas = new Map();
  /** @type {any[]} */ const llamadas = [];
  return {
    corridas, items, llamadas, falla: { iniciar: false, leer: false },
    iniciarCorrida: async function (/** @type {string} */ actorId, /** @type {any} */ input, /** @type {any} */ o) {
      llamadas.push({ que: 'iniciar', actorId, input, o });
      if (this.falla.iniciar) { const e = Object.assign(new Error('Apify respondió 500'), { name: 'ErrorApify', status: 500 }); throw e; }
      const id = `run_${++n}`;
      const ds = dataset(actorId);
      corridas.set(id, { id, status: 'RUNNING', defaultDatasetId: ds, usageTotalUsd: 0 });
      return { id, status: 'READY', defaultDatasetId: ds };
    },
    leerCorrida: async function (/** @type {string} */ id) {
      if (anotarCorridas) llamadas.push({ que: 'leerCorrida', id });
      if (this.falla.leer) { const e = Object.assign(new Error('Apify respondió 502'), { name: 'ErrorApify', status: 502 }); throw e; }
      return { ...corridas.get(id) };
    },
    leerItems: async (/** @type {string} */ ds, /** @type {any} */ o) => { llamadas.push({ que: 'leerItems', ds, o }); return items[ds] || []; },
    probar: async () => ({ plan: 'STARTER', limites }),
  };
};
