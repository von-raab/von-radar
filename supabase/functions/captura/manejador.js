// S99 · Captura automática: el manejador de la Edge Function `captura` (docs/captura-automatica.md §4 y §5), sin Deno
// ni red: recibe el `repo` (repo.js, contra Supabase con la clave secreta; en los tests, uno en memoria), el cliente de
// Apify (apify.js; null si no hay APIFY_TOKEN), los secretos y la hora, y devuelve `(req: Request) => Promise<Response>`.
//
// Entradas:
//   POST /captura {accion: 'estado'}                    miembro (JWT)        → {configurado, encendida, tipos, mes, enfriar_horas}
//   POST /captura {accion: 'actualizar', campana_id}     miembro que ve la campaña (su RLS)  → corridas de posts
//   POST /captura {accion: 'probar'}                     admin (con código si se exige)      → plan y límites de Apify
//   POST /captura {accion: 'programada', tipo}           header x-radar-cron (pg_cron, S98)  → historias (S100) |
//                                                         posts_semanal | posts_cierre | reconciliar | limpiar (perfiles: S101)
//   POST /captura/webhook                                header x-radar-webhook (Apify)       → procesa la corrida
//
// Sin APIFY_TOKEN todo responde "no configurado" (estado: {configurado: false} y nada más), salvo `limpiar`, que no
// necesita a Apify. Las respuestas son JSON con `ok` y, si no se hizo, un `motivo` de una lista cerrada (MOTIVOS):
// nunca un mensaje de Apify, un secreto ni el token. Lo que "no se corre" (apagada, sin presupuesto, muy seguido…)
// responde 200; la sesión o el secreto que no sirven, 401/403; Apify que no responde, 502.
//
// Idempotencia: el webhook puede llegar repetido o junto con `reconciliar`. Antes de procesar, `repo.reclamar` marca la
// corrida (terminada = ahora, solo si estaba libre o su marca venció); si otro ya la tomó, responde {ya: true}. Si
// Apify no la terminó o no se pudo leer, la suelta (`repo.soltar`) para el próximo aviso.
import { cabecerasCors } from '../admin-usuarios/reglas.js';
import { ACTORES, actorDePosts, actorPorId, enLotes } from './actores.js';
import { capturable, claveDeLink, cambiosDePieza, diaChile, emvDesde } from './mapeo.js';
import { decidir, enfriado, maxItems, campanasParaPosts, recienPublicada } from './topes.js';
import { crearHistorias } from './historias-corrida.js';

/** Los motivos con que la función dice que no hizo algo. */
export const MOTIVOS = Object.freeze(['no_configurado', 'apagada', 'sin_presupuesto', 'muy_seguido', 'sin_piezas',
  'no_autorizado', 'apify_fallo', 'no_disponible']);
const TIPOS_PROGRAMADA = new Set(['historias', 'posts_semanal', 'posts_cierre', 'perfiles', 'reconciliar', 'limpiar']);
const ESTADOS_APIFY_FINALES = new Set(['SUCCEEDED', 'FAILED', 'TIMED-OUT', 'TIMED_OUT', 'ABORTED']);
const HORA = 3600 * 1000;
/** Una corrida sin aviso de Apify después de esto la lee `reconciliar`. */
const SIN_WEBHOOK_MS = 2 * HORA;
/** Una corrida que sigue sin terminar después de esto se da por perdida. */
const PERDIDA_MS = 24 * HORA;
/** La marca de `reclamar` vence a la media hora (si la función se cayó a mitad, otro aviso la retoma). */
const RECLAMO_MS = 30 * 60 * 1000;
/** `capturas` se borra a los 400 días (§10). */
const RETENCION_DIAS = 400;

class ErrorPedido extends Error {
  /** @param {number} status @param {string} motivo */
  constructor(status, motivo) { super(motivo); this.status = status; this.motivo = motivo; }
}
const falla = (/** @type {number} */ status, /** @type {string} */ motivo) => { throw new ErrorPedido(status, motivo); };

/** Comparación en tiempo constante (no dice por el tiempo cuántos caracteres acertó). @param {string} a @param {string} b */
export const igualSeguro = (a, b) => {
  const x = new TextEncoder().encode(String(a ?? ''));
  const y = new TextEncoder().encode(String(b ?? ''));
  let dif = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) dif |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return dif === 0;
};

const errorDeApify = (/** @type {string} */ estado) => `La corrida terminó en Apify con estado ${estado === 'FAILED' ? 'fallido'
  : estado === 'ABORTED' ? 'abortado' : 'fuera de tiempo'}.`;

/**
 * @param {{repo: any, apify: any, secretos: {cron: string, webhook: string}, webhookUrl: string,
 *   resolverCorto?: (link: string) => Promise<string | null>, ahora?: () => Date, origenesExtra?: string[],
 *   almacen?: any, descargar?: (url: string) => Promise<{bytes: Uint8Array, tipo: string} | null>,
 *   presupuestoImagenesMs?: number}} o
 *   `almacen` (el bucket historias, historias-corrida.js) y `descargar` (las imágenes de las historias): S100.
 * @returns {(req: Request) => Promise<Response>}
 */
export const crearManejador = ({ repo, apify, secretos, webhookUrl, resolverCorto = async () => null,
  ahora = () => new Date(), origenesExtra = [], almacen = null, descargar = async () => null, presupuestoImagenesMs }) => async (req) => {
  const historias = crearHistorias({ repo, apify, almacen, descargar, ahora, secretos, webhookUrl, presupuestoImagenesMs });
  const cors = cabecerasCors(req.headers.get('Origin'), origenesExtra);
  const responder = (/** @type {number} */ status, /** @type {any} */ cuerpo) => new Response(cuerpo == null ? null : JSON.stringify(cuerpo),
    { status, headers: { ...cors, ...(cuerpo == null ? {} : { 'Content-Type': 'application/json; charset=utf-8' }) } });
  const no = (/** @type {string} */ motivo, extra = {}) => responder(200, { ok: false, motivo, ...extra });

  if (req.method === 'OPTIONS') return responder(204, null);
  if (req.method !== 'POST') return responder(405, { ok: false });

  let que = '-';
  try {
    const esWebhook = new URL(req.url).pathname.replace(/\/+$/, '').endsWith('/webhook');
    let cuerpo;
    const leerCuerpo = async () => { try { return await req.json(); } catch { return falla(400, 'pedido'); } };

    // ---------- el webhook de Apify ----------
    if (esWebhook) {
      que = 'webhook';
      if (!secretos.webhook || !igualSeguro(req.headers.get('x-radar-webhook') || '', secretos.webhook)) falla(401, 'no_autorizado');
      cuerpo = await leerCuerpo();
      if (!apify) return no('no_configurado');
      const runId = String(cuerpo?.resource?.id || cuerpo?.eventData?.actorRunId || '');
      const k = runId ? await repo.capturaPorRun(runId) : null;
      if (!k) return responder(200, { ok: true, ignorada: true });
      return responder(200, await procesar(k, { final: false }));
    }

    // ---------- lo que llama pg_cron ----------
    const cronHeader = req.headers.get('x-radar-cron');
    if (cronHeader != null) {
      que = 'programada';
      if (!secretos.cron || !igualSeguro(cronHeader, secretos.cron)) falla(401, 'no_autorizado');
      cuerpo = await leerCuerpo();
      const tipo = String(cuerpo?.tipo || '');
      if (cuerpo?.accion !== 'programada' || !TIPOS_PROGRAMADA.has(tipo)) falla(400, 'pedido');
      que = tipo;
      if (tipo === 'limpiar') {
        const antes = new Date(ahora().getTime() - RETENCION_DIAS * 24 * HORA).toISOString();
        const borradas = await repo.limpiar(antes);
        // S100: las imágenes de historias viejas, por la API de Storage (con SQL no se puede)
        const imagenes = await historias.limpiarImagenes(almacen ? await repo.config() : null);
        return responder(200, { ok: true, borradas, imagenes });
      }
      if (!apify) return no('no_configurado');
      const c = await repo.config();
      if (!c?.encendida) return no('apagada');
      if (tipo === 'reconciliar') return responder(200, await reconciliar());
      if (tipo === 'historias') {
        if (!c.historias) return no('apagada');
        const r = await historias.lanzar(c);
        return responder(r.status, r.cuerpo);
      }
      if (tipo === 'perfiles') return no('no_disponible');   // S101
      if (!c.posts) return no('apagada');
      return responder(200, await postsProgramados(c, tipo === 'posts_cierre' ? 'cierre' : 'semanal'));
    }

    // ---------- lo que pide el Radar (con la sesión) ----------
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) falla(401, 'no_autorizado');
    const usuario = await repo.usuarioDeToken(token);
    if (!usuario?.id) falla(401, 'no_autorizado');
    const yo = await repo.miembroPorUserId(usuario.id);
    if (!yo) falla(403, 'no_autorizado');
    cuerpo = await leerCuerpo();
    const accion = String(cuerpo?.accion || '');
    que = accion || '-';

    switch (accion) {
      case 'estado': {
        if (!apify) return responder(200, { configurado: false });
        const c = await repo.config();
        return responder(200, {
          configurado: true, encendida: !!c?.encendida,
          tipos: { historias: !!c?.historias, posts: !!c?.posts, perfiles_activos: !!c?.perfiles_activos, perfiles_base: !!c?.perfiles_base },
          mes: { gastado: Number(await repo.gastoMes()) || 0, tope: Number(c?.tope_mes_usd) || 0 },
          enfriar_horas: Number(c?.enfriar_horas) || 6,
        });
      }
      case 'actualizar': {
        const cid = typeof cuerpo.campana_id === 'string' ? cuerpo.campana_id.trim() : '';
        if (!cid || cid.length > 100) falla(400, 'pedido');
        // la RLS de quien llama decide si ve la campaña (consulta con su token, no con la clave secreta)
        if (!(await repo.campanaVisible(token, cid))) falla(403, 'no_autorizado');
        if (!apify) return no('no_configurado');
        const c = await repo.config();
        if (!c?.encendida || !c.posts) return no('apagada');
        const e = enfriado({ ultima: await repo.ultimaManual(cid), enfriarHoras: Number(c.enfriar_horas) || 6, ahora: ahora() });
        if (!e.ok) return no('muy_seguido', { vuelve: e.vuelve });
        const piezas = (await repo.piezasDeCampanas([cid])).filter((/** @type {any} */ p) => capturable(p.link));
        if (!piezas.length) return no('sin_piezas');
        const r = await lanzarPosts(c, piezas, { motivo: 'manual', pedidaPor: usuario.id, campanaUnica: cid });
        return responder(r.status, r.cuerpo);
      }
      case 'probar': {
        if (yo.rol !== 'admin') falla(403, 'no_autorizado');
        if (usuario.aal !== 'aal2' && (await repo.exigirCodigo())) falla(403, 'no_autorizado');
        if (!apify) return no('no_configurado');
        try {
          const r = await apify.probar();
          return responder(200, { ok: true, plan: r.plan, limites: r.limites });
        } catch { return responder(502, { ok: false, motivo: 'apify_fallo' }); }
      }
      case 'programada':
        falla(401, 'no_autorizado');   // solo con el secreto del cron, nunca con una sesión
        break;
      default:
        falla(400, 'pedido');
    }
  } catch (e) {
    if (e instanceof ErrorPedido) {
      if (e.motivo === 'pedido') return responder(e.status, { ok: false });
      return responder(e.status, { ok: false, motivo: e.motivo });
    }
    // Apify no respondió (al leer una corrida): 502, y el webhook se reintenta solo.
    if (/** @type {any} */ (e)?.name === 'ErrorApify') {
      console.error(`captura: ${que} → 502 (Apify ${/** @type {any} */ (e).status || 'sin respuesta'})`);
      return responder(502, { ok: false, motivo: 'apify_fallo' });
    }
    // Solo qué se hacía y el nombre del error: el mensaje podría traer datos.
    console.error(`captura: ${que} → 500 (${/** @type {any} */ (e)?.name || 'Error'})`);
    return responder(500, { ok: false });
  }

  // =====================================================================================
  // Lanzar corridas de posts
  // =====================================================================================

  /**
   * Las piezas (ya filtradas: capturables) → corridas por red y de a 100, con los links cortos de TikTok resueltos.
   * @param {any} c captura_config
   * @param {any[]} piezas
   * @param {{motivo: 'manual' | 'semanal' | 'cierre', pedidaPor: string | null, campanaUnica?: string}} o
   * @returns {Promise<{status: number, cuerpo: Record<string, unknown>}>}
   */
  async function lanzarPosts(c, piezas, { motivo, pedidaPor, campanaUnica }) {
    // los cortos (vm.tiktok.com…) se resuelven con la redirección; si no resuelven, no se piden ni se cobran
    let sinResolver = 0;
    /** @type {{pieza: any, url: string, clave: string, red: string}[]} */
    const pedidas = [];
    for (const p of piezas) {
      const k = /** @type {{red: string, corto: boolean}} */ (capturable(p.link));
      let url = p.link;
      if (k.corto) {
        const largo = await resolverCorto(p.link).catch(() => null);
        if (!largo || !claveDeLink(largo) || capturable(largo)?.red !== k.red) { sinResolver++; continue; }
        url = largo.split('?')[0];
      }
      const clave = claveDeLink(url);
      if (clave) pedidas.push({ pieza: p, url, clave, red: k.red });
    }
    const ok = (/** @type {Record<string, unknown>} */ cuerpo, status = 200) => ({ status, cuerpo });
    if (!pedidas.length) return ok({ ok: false, motivo: 'sin_piezas' });

    const topeCampana = campanaUnica ? Number(c.tope_campana_usd) : null;
    let gastadoMes = Number(await repo.gastoMes()) || 0;
    let gastadoCampana = campanaUnica ? Number(await repo.gastoCampana(campanaUnica)) || 0 : null;
    /** @type {number[]} */
    const ids = [];
    let fallidas = 0, sinPresupuesto = 0;
    const lotes = ['INSTA', 'TIK_TOK'].flatMap(red => enLotes(pedidas.filter(x => x.red === red)).map(lote => ({ red, lote })));
    for (const [i, { red, lote }] of lotes.entries()) {
      const actor = /** @type {import('./actores.js').Actor} */ (actorDePosts(red));
      const porCampana = new Map();
      for (const x of lote) porCampana.set(x.pieza.campana_id, (porCampana.get(x.pieza.campana_id) || 0) + 1);
      const campanaId = campanaUnica || (porCampana.size === 1 ? [...porCampana.keys()][0] : null);
      const d = decidir({ motivo, topeMes: Number(c.tope_mes_usd), gastadoMes, topeCampana, gastadoCampana,
        topeCorrida: Number(c.tope_corrida_usd), minimoActor: actor.minimoUsd });
      const fila = { tipo: 'posts', motivo, campana_id: campanaId, pedida_por: pedidaPor, actor: actor.id, items_pedidos: lote.length,
        detalle: { piezas: Object.fromEntries(lote.map(x => [x.pieza.id, x.clave])), ...(i === lotes.length - 1 && sinResolver ? { sin_resolver: sinResolver } : {}) } };
      if (!d.correr) {
        sinPresupuesto++;
        await repo.crearCaptura({ ...fila, estado: 'sin_presupuesto', tope_usd: 0, detalle: { links: lote.length } });
        continue;
      }
      const id = await repo.crearCaptura({ ...fila, estado: 'pendiente', tope_usd: d.maxTotalChargeUsd });
      if (!campanaId) await repo.guardarReparto(id, [...porCampana].map(([campana_id, items]) => ({ campana_id, items, costo_usd: 0 })));
      // lo asignado a esta corrida ya no está disponible para la siguiente
      gastadoMes += d.maxTotalChargeUsd;
      if (gastadoCampana != null) gastadoCampana += d.maxTotalChargeUsd;
      try {
        const run = await apify.iniciarCorrida(actor.id, actor.armarInput(lote.map(x => x.url)),
          { maxTotalChargeUsd: d.maxTotalChargeUsd, maxItems: maxItems(lote.length), timeout: actor.timeout,
            webhook: { url: webhookUrl, secreto: secretos.webhook } });
        await repo.actualizarCaptura(id, { run_id: run.id, estado: 'corriendo' });
        ids.push(id);
      } catch {
        fallidas++;
        await repo.actualizarCaptura(id, { estado: 'fallida', error: 'Apify no aceptó la corrida.', terminada: ahora().toISOString(),
          costo_usd: 0, costo_final: true });
      }
    }
    if (!ids.length && fallidas) return ok({ ok: false, motivo: 'apify_fallo' }, 502);
    if (!ids.length && sinPresupuesto) return ok({ ok: false, motivo: 'sin_presupuesto' });
    return ok({ ok: true, capturas: ids, piezas: pedidas.length, sin_resolver: sinResolver });
  }

  /**
   * posts_semanal y posts_cierre: las piezas de todas las campañas que tocan, juntas, una corrida por red (de a 100),
   * con el costo repartido por campaña. Una campaña que ya gastó su tope del mes queda fuera.
   * @param {any} c @param {'semanal' | 'cierre'} motivo
   */
  async function postsProgramados(c, motivo) {
    const hoy = /** @type {string} */ (diaChile(ahora().toISOString()));
    const campanas = campanasParaPosts(await repo.campanasActivas(), motivo, hoy, Number(c.cierre_dias) || 0);
    /** @type {string[]} */
    const conPresupuesto = [];
    for (const k of campanas)
      if ((Number(await repo.gastoCampana(k.id)) || 0) < Number(c.tope_campana_usd)) conPresupuesto.push(k.id);
    const piezas = conPresupuesto.length ? (await repo.piezasDeCampanas(conPresupuesto))
      .filter((/** @type {any} */ p) => capturable(p.link) && recienPublicada(p.fecha, hoy)) : [];
    if (!piezas.length) return { ok: true, capturas: [], piezas: 0 };
    return (await lanzarPosts(c, piezas, { motivo, pedidaPor: null })).cuerpo;
  }

  // =====================================================================================
  // Procesar una corrida terminada (webhook o reconciliar)
  // =====================================================================================

  /**
   * @param {any} k la fila de capturas
   * @param {{final: boolean}} o `final`: el costo ya es el definitivo (reconciliar, horas después)
   */
  async function procesar(k, { final }) {
    if (!['pendiente', 'corriendo'].includes(k.estado)) return { ok: true, ya: true };
    const vencido = new Date(ahora().getTime() - RECLAMO_MS).toISOString();
    if (!(await repo.reclamar(k.id, vencido))) return { ok: true, ya: true };
    let run;
    try { run = await apify.leerCorrida(k.run_id); } catch (e) { await repo.soltar(k.id); throw e; }
    const estado = String(run?.status || '');
    if (!ESTADOS_APIFY_FINALES.has(estado)) { await repo.soltar(k.id); return { ok: true, estado: 'corriendo' }; }
    const costo = Number(run.usageTotalUsd);
    const costoUsd = Number.isFinite(costo) && costo >= 0 ? costo : null;
    const terminada = ahora().toISOString();
    if (estado !== 'SUCCEEDED') {
      await repo.actualizarCaptura(k.id, { estado: 'fallida', error: errorDeApify(estado), costo_usd: costoUsd, costo_final: final, terminada });
      await repartir(k, costoUsd);
      return { ok: true, estado: 'fallida' };
    }
    let resultado;
    try {
      resultado = k.tipo === 'historias' ? await historias.escribir(k, run) : await escribirPiezas(k, run);
    } catch (e) { await repo.soltar(k.id); throw e; }
    await repo.actualizarCaptura(k.id, { estado: 'terminada', costo_usd: costoUsd, costo_final: final, terminada,
      items_recibidos: resultado.recibidos, filas_escritas: resultado.escritas,
      detalle: { ...(k.detalle || {}), ...resultado.detalle } });
    await repartir(k, costoUsd);
    return { ok: true, estado: 'terminada' };
  }

  /** Lee los ítems de la corrida y escribe las cifras en sus piezas. @param {any} k @param {any} run */
  async function escribirPiezas(k, run) {
    const actor = actorPorId(k.actor) || (ACTORES.posts_instagram.id === k.actor ? ACTORES.posts_instagram : null);
    const pedidasPorPieza = /** @type {Record<string, string>} */ (k.detalle?.piezas || {});
    const ids = Object.keys(pedidasPorPieza).map(Number).filter(Number.isFinite);
    const items = actor ? await apify.leerItems(run.defaultDatasetId, { limit: maxItems(Number(k.items_pedidos) || ids.length) }) : [];
    const conf = await repo.configEquipo();
    const divulgacion = Array.isArray(conf?.cfg?.divulgacion) && conf.cfg.divulgacion.length ? conf.cfg.divulgacion : undefined;
    const porClave = new Map();
    for (const it of items) {
      const r = actor?.mapear(it, divulgacion ? { divulgacion } : {});
      if (r) porClave.set(r.clave, r);
    }
    const piezas = ids.length ? await repo.piezasPorIds(ids) : [];
    const seg = await seguidoresDe(piezas);
    const emvDe = emvDesde(conf);
    const hoy = /** @type {string} */ (diaChile(ahora().toISOString()));
    let escritas = 0, sinDatos = 0, fallidas = 0;
    for (const p of piezas) {
      const r = porClave.get(pedidasPorPieza[p.id]);
      if (!r) { sinDatos++; continue; }
      const cambios = cambiosDePieza(p, r, { capturaId: k.id, actor: k.actor, hoy, seguidores: seg(p), emvDe });
      const g = await repo.actualizarPieza(p.id, cambios);
      if (g?.error) fallidas++; else escritas++;
    }
    return { recibidos: items.length, escritas, detalle: { pedidas: ids.length, sin_datos: sinDatos, ...(fallidas ? { no_guardadas: fallidas } : {}) } };
  }

  /** Los seguidores de la cuenta de la pieza en su red; si no, los de la persona (la regla de la vista). @param {any[]} piezas */
  async function seguidoresDe(piezas) {
    const pids = [...new Set(piezas.map(p => p.persona_id))];
    const { cuentas = [], personas = [] } = pids.length ? await repo.seguidores(pids) : {};
    return (/** @type {any} */ p) => {
      const k = cuentas.find((/** @type {any} */ x) => x.persona_id === p.persona_id && x.red === p.red);
      const persona = personas.find((/** @type {any} */ x) => x.id === p.persona_id);
      return Number(k?.seg) || Number(persona?.seg) || null;
    };
  }

  /**
   * El costo de una corrida de varias campañas, por ítems, en capturas_reparto (las filas con sus ítems se crean al
   * lanzarla). @param {any} k @param {number | null} costo
   */
  async function repartir(k, costo) {
    if (k.campana_id || costo == null) return;
    const filas = /** @type {{campana_id: string, items: number}[]} */ (await repo.repartoDe(k.id));
    const total = filas.reduce((a, f) => a + (Number(f.items) || 0), 0);
    if (!total) return;
    await repo.guardarReparto(k.id, filas.map(f => ({ campana_id: f.campana_id, items: f.items,
      costo_usd: Math.round((costo * (Number(f.items) || 0) / total) * 10000) / 10000 })));
  }

  /** Costos definitivos y corridas sin aviso de Apify (§7). */
  async function reconciliar() {
    const t = ahora().getTime();
    const filas = await repo.capturasPorReconciliar(new Date(t - SIN_WEBHOOK_MS).toISOString());
    let procesadas = 0, costos = 0, perdidas = 0;
    for (const k of filas) {
      try {
        if (['pendiente', 'corriendo'].includes(k.estado)) {
          const vieja = t - new Date(k.creada).getTime() > PERDIDA_MS;
          if (!k.run_id) {
            await repo.actualizarCaptura(k.id, { estado: 'perdida', terminada: new Date(t).toISOString() });
            perdidas++;
            continue;
          }
          const r = await procesar(k, { final: true });
          if (r.estado === 'terminada' || r.estado === 'fallida') procesadas++;
          else if (r.estado === 'corriendo' && vieja) {
            await repo.actualizarCaptura(k.id, { estado: 'perdida', terminada: new Date(t).toISOString() });
            perdidas++;
          }
        } else if (k.run_id && !k.costo_final) {
          const run = await apify.leerCorrida(k.run_id);
          const costo = Number(run?.usageTotalUsd);
          if (!Number.isFinite(costo) || costo < 0) continue;
          await repo.actualizarCaptura(k.id, { costo_usd: costo, costo_final: true });
          await repartir(k, costo);
          costos++;
        }
      } catch {
        // una corrida que no se pudo leer se reintenta mañana; las demás siguen
      }
    }
    return { ok: true, procesadas, costos, perdidas };
  }
};
