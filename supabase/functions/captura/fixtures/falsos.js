// Lo de mentira que comparten los tests del manejador de la captura (manejador.test.js, manejador-perfiles.test.js e
// historias-corrida.test.js). No es un test ni lo importa la función: nada de acá se despliega. Todo sintético.
import { readFileSync } from 'node:fs';
import { enVuelo } from '../consultas.js';

/** Un fixture sintético de esta carpeta. @param {string} nombre */
export const fixture = nombre => JSON.parse(readFileSync(new URL(`./${nombre}`, import.meta.url), 'utf8'));

export const CRON = 'secreto-cron-sintetico-0123456789';
export const WEBHOOK = 'secreto-webhook-sintetico-9876543210';
export const URL_WEBHOOK = 'https://sintetico.supabase.co/functions/v1/captura/webhook';

const ABIERTAS = ['pendiente', 'corriendo'];

/**
 * S109 (R4): lo que cuenta una corrida en lo gastado, como private.gasto_mes: su costo o, si está en vuelo y todavía
 * no lo tiene, su tope.
 * @param {any} k
 */
export const gastoDe = k => Number(k.costo_usd ?? (ABIERTAS.includes(k.estado) ? k.tope_usd : 0) ?? 0) || 0;

/**
 * La parte de las capturas de un repositorio en memoria (la misma interfaz que repo.js), para mezclar con `...` en el
 * repoFalso de cada test. `clonar`: cómo se copia lo que entra y lo que sale (por defecto, una copia de un nivel).
 * S109: crearCaptura imita el índice capturas_manual_en_vuelo_uidx (lanza CapturaEnVuelo); reservarCaptura, la RPC
 * reservar_captura (de a una, como su candado; usa config, gastoMes y gastoCampana del repo); `fallas.runId` hace
 * fallar las próximas N veces que se guarda un run_id.
 * @param {{ahora: {t: Date}, capturas: Map<number, any>, reparto: any[], clonar?: (x: any) => any}} o
 */
export const capturasEnMemoria = ({ ahora, capturas, reparto, clonar = x => ({ ...x }) }) => {
  let n = 0;
  /** @type {Promise<unknown>} */
  let candado = Promise.resolve();
  const lote = (/** @type {any} */ k) => String(k.detalle?.lote ?? '0');
  return {
    fallas: { runId: 0 },
    crearCaptura: async (/** @type {any} */ fila) => {
      const nueva = { run_id: null, estado: 'pendiente', costo_usd: null, costo_final: false, terminada: null,
        creada: ahora.t.toISOString(), detalle: {}, ...clonar(fila) };
      if (nueva.motivo === 'manual' && ABIERTAS.includes(nueva.estado) && [...capturas.values()].some(k => k.motivo === 'manual'
        && ABIERTAS.includes(k.estado) && k.campana_id === nueva.campana_id && lote(k) === lote(nueva))) throw enVuelo();
      const id = ++n;
      capturas.set(id, { id, ...nueva });
      return id;
    },
    actualizarCaptura: async function (/** @type {number} */ id, /** @type {any} */ cambios) {
      if (cambios.run_id && this.fallas.runId > 0) { this.fallas.runId--; throw new Error('lectura de capturas'); }
      Object.assign(capturas.get(id), cambios);
    },
    reservarCaptura: function (/** @type {number} */ id, /** @type {{pedido: number, minimo: number, topeCampana?: number | null}} */ o) {
      const hacer = async () => {
        const k = capturas.get(id);
        if (!k || k.estado !== 'pendiente' || k.run_id) return 0;
        const propio = gastoDe(k);
        const opciones = [o.pedido, Number((await this.config())?.tope_mes_usd) - (Number(await this.gastoMes()) - propio)];
        if (k.campana_id && o.topeCampana != null)
          opciones.push(o.topeCampana - (Number(await this.gastoCampana(k.campana_id)) - propio));
        const queda = Math.floor(Math.max(0, Math.min(...opciones)) * 100 + 1e-9) / 100;
        if (queda <= 0 || queda < Math.max(o.minimo || 0, 0.1)) { Object.assign(k, { estado: 'sin_presupuesto', tope_usd: 0 }); return 0; }
        k.tope_usd = queda;
        return queda;
      };
      const r = candado.then(hacer);
      candado = r.catch(() => {});
      return r;
    },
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
