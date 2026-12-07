// @ts-check
// S99 · Captura automática: el cliente mínimo de la API de Apify (docs/captura-automatica.md §4). `fetch` inyectable
// (en los tests, uno de mentira: nada sale a la red).
//
//   * El token va SOLO en `Authorization: Bearer`. Nunca `?token=` en la URL (quedaría en los logs) ni en un mensaje
//     de error: los errores son ErrorApify con el status y un texto fijo, sin lo que respondió Apify ni la causa.
//   * Un reintento ante 429, 5xx o una falla de red (con Retry-After, hasta 5 s), **solo en los GET** (leer no cobra).
//     S109 (R6): un POST /runs no se repite nunca: si Apify alcanzó a aceptarlo, el segundo lanzaría otra corrida
//     pagada que ninguna fila cuenta. Lo demás falla al tiro.
//   * S109 (R6): cada pedido se corta a los PLAZO_MS (20 s): una Edge Function que espera a Apify sin tope puede morir
//     por su límite de pared entre lanzar la corrida y guardar su run_id.
//   * Las corridas son asíncronas y avisan por webhook (base64 de la lista, con `headersTemplate` que lleva el header
//     `x-radar-webhook`): una Edge Function no puede esperar los hasta 300 s de run-sync.

/** La base de la API. "Probar conexión" (accion `probar`) la valida. */
export const BASE = 'https://api.apify.com/v2';
const EVENTOS = ['ACTOR.RUN.SUCCEEDED', 'ACTOR.RUN.FAILED', 'ACTOR.RUN.TIMED_OUT', 'ACTOR.RUN.ABORTED'];
const ESPERA_MAX_MS = 5000;
/** S109: cuánto se espera a Apify en cada pedido (lanzar, leer una corrida o sus ítems) antes de cortarlo. */
export const PLAZO_MS = 20_000;

/**
 * Una señal que se aborta a los `ms` (con setTimeout y no AbortSignal.timeout, para que los tests usen su reloj).
 * @param {number} ms @returns {{signal: AbortSignal, listo: () => void}}
 */
const conPlazo = ms => {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  return { signal: c.signal, listo: () => clearTimeout(t) };
};

export class ErrorApify extends Error {
  /** @param {number} status 0 si no hubo respuesta (red) */
  constructor(status) {
    super(status ? `Apify respondió ${status}` : 'No se pudo conectar con Apify');
    this.name = 'ErrorApify';
    this.status = status;
  }
}

/** base64 de un texto (UTF-8), en Deno y en Node. @param {string} texto */
const base64 = texto => {
  let bin = '';
  for (const b of new TextEncoder().encode(texto)) bin += String.fromCharCode(b);
  return btoa(bin);
};

/**
 * El parámetro `webhooks` de una corrida: Apify llama a `url` al terminar (bien, mal, por tiempo o abortada) con el
 * header `x-radar-webhook: <secreto>`.
 * @param {{url: string, secreto: string}} w
 */
export const webhooksDe = ({ url, secreto }) => base64(JSON.stringify([{
  eventTypes: EVENTOS,
  requestUrl: url,
  headersTemplate: JSON.stringify({ 'x-radar-webhook': secreto }),
}]));

/** "usuario/actor" → "usuario~actor" (el id de la ruta), escapado. @param {string} actorId */
const idActor = actorId => encodeURIComponent(actorId.replace('/', '~'));

/**
 * @param {{token: string, fetch?: typeof fetch, base?: string, esperar?: (ms: number) => Promise<unknown>,
 *   plazoMs?: number}} o
 */
export const crearApify = ({ token, fetch: f = globalThis.fetch, base = BASE, esperar = ms => new Promise(r => setTimeout(r, ms)),
  plazoMs = PLAZO_MS }) => {
  if (!token) throw new Error('crearApify: falta el token');

  /**
   * @param {string} ruta con su query, sin token
   * @param {{method?: string, body?: unknown}} [o]
   * @returns {Promise<any>} el JSON de la respuesta
   */
  const pedir = async (ruta, { method = 'GET', body } = {}) => {
    /** @type {Record<string, string>} */
    const headers = { Authorization: `Bearer ${token}`, Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const init = { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) };
    for (let intento = 0; ; intento++) {
      const plazo = conPlazo(plazoMs);
      /** @type {Response | null} */
      const r = await f(`${base}${ruta}`, { ...init, signal: plazo.signal }).catch(() => null);
      if (r && r.ok) {
        try { return await r.json(); } catch { throw new ErrorApify(r.status); } finally { plazo.listo(); }
      }
      plazo.listo();
      const reintentable = method === 'GET' && (!r || r.status === 429 || r.status >= 500);
      if (!reintentable || intento >= 1) throw new ErrorApify(r ? r.status : 0);
      const pide = Number(r?.headers.get('Retry-After'));
      await esperar(Number.isFinite(pide) && pide > 0 ? Math.min(pide * 1000, ESPERA_MAX_MS) : 1000);
    }
  };

  return {
    /**
     * Lanza una corrida asíncrona. Responde con el run (`id`, `status`, `defaultDatasetId`).
     * @param {string} actorId "usuario/actor"
     * @param {Record<string, unknown>} input
     * @param {{maxTotalChargeUsd: number, maxItems: number, timeout: number, webhook: {url: string, secreto: string}}} o
     * @returns {Promise<{id: string, status: string, defaultDatasetId: string}>}
     */
    iniciarCorrida: async (actorId, input, { maxTotalChargeUsd, maxItems, timeout, webhook }) => {
      const q = new URLSearchParams({
        maxTotalChargeUsd: String(maxTotalChargeUsd), maxItems: String(maxItems), timeout: String(timeout),
        webhooks: webhooksDe(webhook),
      });
      const r = await pedir(`/acts/${idActor(actorId)}/runs?${q}`, { method: 'POST', body: input });
      const d = r?.data || {};
      return { id: d.id, status: d.status, defaultDatasetId: d.defaultDatasetId };
    },
    /** El run completo (estado, dataset y costo: `usageTotalUsd`). @param {string} runId @returns {Promise<any>} */
    leerCorrida: async runId => (await pedir(`/actor-runs/${encodeURIComponent(runId)}`))?.data || {},
    /**
     * Los ítems del dataset de una corrida.
     * @param {string} datasetId @param {{limit: number}} o @returns {Promise<unknown[]>}
     */
    leerItems: async (datasetId, { limit }) => {
      const q = new URLSearchParams({ clean: 'true', format: 'json', limit: String(limit) });
      const r = await pedir(`/datasets/${encodeURIComponent(datasetId)}/items?${q}`);
      return Array.isArray(r) ? r : [];
    },
    /**
     * "Probar conexión": el nombre del plan y, si el token deja (uno limitado puede no dejar), el límite y el uso del
     * mes. Nada más de la cuenta.
     * @returns {Promise<{plan: string | null, limites: {maxMensualUsd: number | null, usadoMesUsd: number | null} | null}>}
     */
    probar: async () => {
      const yo = (await pedir('/users/me'))?.data || {};
      const plan = typeof yo.plan?.id === 'string' ? yo.plan.id : null;
      const num = (/** @type {unknown} */ v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
      const l = await pedir('/users/me/limits').then(r => r?.data || {}, () => null);
      const limites = l ? { maxMensualUsd: num(l.limits?.maxMonthlyUsageUsd), usadoMesUsd: num(l.current?.monthlyUsageUsd) } : null;
      return { plan, limites };
    },
  };
};
