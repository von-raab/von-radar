// @ts-check
// S99 · Captura automática: los topes de gasto (docs/captura-automatica.md §6). Puro: los montos y la hora llegan por
// parámetro (manejador.js los lee de captura_config y de las RPC de gasto de S98).
//
// Antes de cada corrida: queda = min(tope_corrida, tope_mes − gastado_mes, tope_campaña − gastado_campaña), redondeado
// hacia abajo al centavo. Si es menor que el mínimo del actor (o que US$0,10), no corre. Lo que queda va como
// `maxTotalChargeUsd`: Apify no cobra más que eso. Cuando el mes se acaba, las de prioridad 3 a 5 (posts semanales,
// perfiles, rotación de la base) corren solo si queda más del 20 % del tope del mes.

/** Lo mínimo que se le da a una corrida (Apify no acepta menos que `minimalMaxTotalChargeUsd` del actor). */
export const MINIMO_USD = 0.1;
/** Las de prioridad mayor que esta solo corren si queda más de RESERVA del tope del mes. */
const ULTIMA_PRIORITARIA = 2;
const RESERVA = 0.2;

/**
 * Prioridad por motivo (1 = la más importante). `manual` ("Actualizar cifras") va con los posts al cierre: alguien lo
 * pidió para mirarlo ahora.
 */
export const PRIORIDAD = Object.freeze({ historias: 1, diaria: 1, cierre: 2, manual: 2, semanal: 3, perfiles: 4, base: 5 });

/** @param {unknown} v @returns {number} un número, o NaN */
const n = v => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : Number.NaN);
/** Al centavo, hacia abajo, nunca negativo (y 0 si no es un número). @param {number} x */
const centavos = x => (Number.isFinite(x) && x > 0 ? Math.floor(x * 100 + 1e-9) / 100 : 0);

/**
 * Lo que queda para una corrida. `topeCampana` null: una corrida de varias campañas (sin tope de campaña).
 * @param {{topeMes: unknown, gastadoMes: unknown, topeCampana?: unknown, gastadoCampana?: unknown, topeCorrida: unknown}} t
 * @returns {number}
 */
export const presupuesto = ({ topeMes, gastadoMes, topeCampana = null, gastadoCampana = null, topeCorrida }) => {
  const opciones = [n(topeCorrida), n(topeMes) - n(gastadoMes)];
  if (topeCampana != null) opciones.push(n(topeCampana) - n(gastadoCampana ?? 0));
  if (opciones.some(x => !Number.isFinite(x))) return 0;
  return centavos(Math.min(...opciones));
};

/**
 * ¿Corre esta corrida? Con `{correr: true, maxTotalChargeUsd}` o `{correr: false, motivo: 'sin_presupuesto'}`.
 * @param {{motivo: string, topeMes: unknown, gastadoMes: unknown, topeCampana?: unknown, gastadoCampana?: unknown,
 *   topeCorrida: unknown, minimoActor?: number}} t
 * @returns {{correr: true, maxTotalChargeUsd: number} | {correr: false, motivo: 'sin_presupuesto'}}
 */
export const decidir = ({ motivo, minimoActor = MINIMO_USD, ...t }) => {
  const no = /** @type {const} */ ({ correr: false, motivo: 'sin_presupuesto' });
  const prioridad = Object.prototype.hasOwnProperty.call(PRIORIDAD, motivo)
    ? PRIORIDAD[/** @type {keyof typeof PRIORIDAD} */ (motivo)] : null;
  if (prioridad == null) return no;
  if (prioridad > ULTIMA_PRIORITARIA) {
    const quedaMes = n(t.topeMes) - n(t.gastadoMes);
    if (!(quedaMes > RESERVA * n(t.topeMes))) return no;
  }
  const queda = presupuesto(t);
  if (queda < Math.max(MINIMO_USD, Number.isFinite(minimoActor) ? minimoActor : MINIMO_USD)) return no;
  return { correr: true, maxTotalChargeUsd: queda };
};

/**
 * `maxItems` de una corrida: lo pedido más un 10 % (limita lo que se cobra en los actores de pago por resultado).
 * @param {number} pedidos
 */
export const maxItems = pedidos => Math.max(1, Math.max(0, pedidos) + Math.ceil(Math.max(0, pedidos) * 0.1));

/**
 * "Actualizar cifras" de una campaña: una vez cada `enfriarHoras`. `ultima`: cuándo se pidió la anterior (ISO).
 * @param {{ultima: string | null | undefined, enfriarHoras: number, ahora: Date}} o
 * @returns {{ok: true} | {ok: false, vuelve: string}}
 */
export const enfriado = ({ ultima, enfriarHoras, ahora }) => {
  const t = ultima ? new Date(ultima).getTime() : Number.NaN;
  if (!Number.isFinite(t)) return { ok: true };
  const vuelve = t + enfriarHoras * 3600 * 1000;
  return ahora.getTime() >= vuelve ? { ok: true } : { ok: false, vuelve: new Date(vuelve).toISOString() };
};
