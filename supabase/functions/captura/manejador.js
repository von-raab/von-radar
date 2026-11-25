// S99 · Captura automática: el manejador de la Edge Function `captura` (docs/captura-automatica.md §4 y §5), sin Deno
// ni red: recibe el `repo` (repo.js, contra Supabase con la clave secreta; en los tests, uno en memoria), el cliente de
// Apify (apify.js; null si no hay APIFY_TOKEN), los secretos y la hora, y devuelve `(req: Request) => Promise<Response>`.
//
// Entradas:
//   POST /captura {accion: 'estado'}                    miembro (JWT)        → {configurado, encendida, tipos, mes, enfriar_horas}
//   POST /captura {accion: 'actualizar', campana_id}     miembro que ve la campaña (su RLS)  → corridas de posts
//   POST /captura {accion: 'probar'}                     admin (con código si se exige)      → plan y límites de Apify
//   POST /captura {accion: 'programada', tipo}           header x-radar-cron (pg_cron, S98)  → historias (S100) |
//                                                         posts_semanal | posts_cierre | perfiles (S101) | reconciliar | limpiar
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
import { ACTORES, actorDePosts, actorDePerfiles, actorPorId, enLotes, LOTE_PERFILES } from './actores.js';
import { capturable, claveDeLink, cambiosDePieza, diaChile, emvDesde, clavePerfil, filaPerfil, cambiosDeCuenta } from './mapeo.js';
import { decidir, enfriado, maxItems, campanasParaPosts, recienPublicada, topeDeCampana } from './topes.js';
import { crearHistorias } from './historias-corrida.js';
import { elegirPerfiles, cupoBase } from './perfiles.js';

/** Los motivos con que la función dice que no hizo algo. */
export const MOTIVOS = Object.freeze(['no_configurado', 'apagada', 'sin_presupuesto', 'muy_seguido', 'sin_piezas',
  'no_autorizado', 'apify_fallo']);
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
/** Un usuario que se le puede pedir a los actores de perfiles (Instagram y TikTok): letras, números, punto y guion bajo. */
const USUARIO_PERFIL = /^[a-z0-9._]{1,30}$/;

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
 * Lanza en Apify la corrida de la captura `id` (ya creada como pendiente) y la deja corriendo. Si Apify no la acepta,
 * la deja fallida, sin costo y cerrada. Devuelve si se lanzó. Lo usan posts, perfiles e historias (historias-corrida.js).
 * @param {{repo: any, apify: any, ahora: () => Date, secretos: {webhook: string}, webhookUrl: string}} o
 * @returns {(id: number, actor: import('./actores.js').Actor, entrada: unknown, o: {tope: number, maxItems: number})
 *   => Promise<boolean>}
 */
const crearLanzarCorrida = ({ repo, apify, ahora, secretos, webhookUrl }) => async (id, actor, entrada, { tope, maxItems }) => {
  try {
    const run = await apify.iniciarCorrida(actor.id, actor.armarInput(entrada), { maxTotalChargeUsd: tope, maxItems,
      timeout: actor.timeout, webhook: { url: webhookUrl, secreto: secretos.webhook } });
    await repo.actualizarCaptura(id, { run_id: run.id, estado: 'corriendo' });
    return true;
  } catch {
    await repo.actualizarCaptura(id, { estado: 'fallida', error: 'Apify no aceptó la corrida.', terminada: ahora().toISOString(),
      costo_usd: 0, costo_final: true });
    return false;
  }
};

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
  const lanzarCorrida = crearLanzarCorrida({ repo, apify, ahora, secretos, webhookUrl });
  const historias = crearHistorias({ repo, apify, almacen, descargar, ahora, lanzarCorrida, presupuestoImagenesMs });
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
      if (tipo === 'perfiles') {
        if (!c.perfiles_activos && !c.perfiles_base) return no('apagada');
        return responder(200, await perfilesProgramados(c));
      }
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

    // S102: con su tope propio (campanas.extra.tope_captura_usd), si un admin le dio uno
    const topeCampana = campanaUnica
      ? topeDeCampana({ tope_captura_usd: await repo.topePropio(campanaUnica) }, c.tope_campana_usd) : null;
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
      if (await lanzarCorrida(id, actor, lote.map(x => x.url), { tope: d.maxTotalChargeUsd, maxItems: maxItems(lote.length) }))
        ids.push(id);
      else fallidas++;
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
      if ((Number(await repo.gastoCampana(k.id)) || 0) < topeDeCampana(k, c.tope_campana_usd)) conPresupuesto.push(k.id);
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
      resultado = k.tipo === 'historias' ? await historias.escribir(k, run)
        : k.tipo === 'perfiles' ? await escribirPerfiles(k, run) : await escribirPiezas(k, run);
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

  // =====================================================================================
  // S101 · Perfiles: seguidores, siguiendo y publicaciones de los creadores
  // =====================================================================================

  /**
   * La programada `perfiles` (lunes): las cuentas de Instagram y TikTok de los creadores de campañas activas (las que
   * todavía tienen presupuesto) y de propuestas abiertas (prioridad 4) y, si un admin la encendió, la rotación de la
   * base (prioridad 5). Una corrida por red y por grupo (como mucho 4), hasta LOTE_PERFILES cuentas por red; los activos
   * se deciden primero, así se llevan el presupuesto antes que la base. Lo que el tope de la corrida no alcanza a pagar
   * queda fuera (se cuenta en `detalle.fuera_de_tope`) y se lee la semana siguiente.
   * @param {any} c captura_config
   */
  async function perfilesProgramados(c) {
    const hoy = /** @type {string} */ (diaChile(ahora().toISOString()));
    /** @type {any[]} */
    let activos = [];
    /** @type {Map<string, string[]>} persona → sus campañas activas (para repartir el costo) */
    const campanasDe = new Map();
    if (c.perfiles_activos) {
      const campanas = campanasParaPosts(await repo.campanasActivas(), 'semanal', hoy, Number(c.cierre_dias) || 0);
      /** @type {string[]} */
      const conPresupuesto = [];
      for (const k of campanas)
        if ((Number(await repo.gastoCampana(k.id)) || 0) < topeDeCampana(k, c.tope_campana_usd)) conPresupuesto.push(k.id);
      const creadores = conPresupuesto.length ? await repo.creadoresParaPerfiles(conPresupuesto) : [];
      for (const f of creadores) campanasDe.set(f.persona_id, [...(campanasDe.get(f.persona_id) || []), f.campana_id]);
      const pids = [...new Set([...creadores.map((/** @type {any} */ f) => f.persona_id), ...(await repo.personasDePropuestasAbiertas())])];
      activos = pids.length ? await repo.cuentasParaPerfiles(pids) : [];
    }
    const base = c.perfiles_base ? await repo.cuentasBase() : [];
    const leible = (/** @type {any} */ k) => !!actorDePerfiles(k.red) && USUARIO_PERFIL.test(String(k.usuario_norm || ''));
    /** @type {Map<number, string>} la última lectura de cada cuenta: la de Apify o la del export que la reemplazó */
    const ultimas = new Map();
    for (const k of [...activos, ...base]) if (typeof k.extra?.seg_fecha === 'string') ultimas.set(k.id, k.extra.seg_fecha);

    /** @type {{red: string, motivo: 'semanal' | 'base', lista: any[]}[]} */
    const grupos = [];
    for (const red of ['INSTA', 'TIK_TOK']) {
      const deRed = (/** @type {any[]} */ l) => l.filter(k => k.red === red && leible(k));
      const bas = deRed(base);
      const e = elegirPerfiles({ activos: deRed(activos), base: bas, ultimas, cupo: cupoBase(bas.length), tope: LOTE_PERFILES, hoy });
      grupos.push({ red, motivo: 'semanal', lista: e.activos }, { red, motivo: 'base', lista: e.base });
    }
    // los activos (prioridad 4) antes que la base (5), para las dos redes
    grupos.sort((a, b) => (a.motivo === b.motivo ? 0 : a.motivo === 'semanal' ? -1 : 1));

    let gastadoMes = Number(await repo.gastoMes()) || 0;
    /** @type {number[]} */
    const ids = [];
    let fallidas = 0, sinPresupuesto = 0, cuentas = 0, deBase = 0;
    for (const { red, motivo, lista } of grupos) {
      if (!lista.length) continue;
      const actor = /** @type {import('./actores.js').Actor} */ (actorDePerfiles(red));
      const d = decidir({ motivo: motivo === 'base' ? 'base' : 'perfiles', topeMes: Number(c.tope_mes_usd), gastadoMes,
        topeCorrida: Number(c.tope_corrida_usd), minimoActor: actor.minimoUsd });
      const caben = d.correr ? Math.floor((d.maxTotalChargeUsd * 1000) / actor.precioPorMilUsd + 1e-9) : 0;
      const fila = { tipo: 'perfiles', motivo, pedida_por: null, actor: actor.id };
      if (!d.correr || caben < 1) {
        sinPresupuesto++;
        await repo.crearCaptura({ ...fila, campana_id: null, estado: 'sin_presupuesto', tope_usd: 0, items_pedidos: lista.length,
          detalle: { cuentas: lista.length } });
        continue;
      }
      const lote = lista.slice(0, caben);
      // la campaña de la corrida: la única de todas sus cuentas; si no (varias, o alguna solo de una propuesta), null y
      // el costo se reparte por ítems entre las campañas
      const porCampana = new Map();
      let sinCampana = 0;
      if (motivo === 'semanal') for (const k of lote) {
        const cs = [...new Set(campanasDe.get(k.persona_id) || [])];
        if (!cs.length) sinCampana++;
        for (const cid of cs) porCampana.set(cid, (porCampana.get(cid) || 0) + 1);
      }
      const unica = !sinCampana && porCampana.size === 1 && [...porCampana.values()][0] === lote.length ? [...porCampana.keys()][0] : null;
      const id = await repo.crearCaptura({ ...fila, campana_id: unica, estado: 'pendiente', tope_usd: d.maxTotalChargeUsd,
        items_pedidos: lote.length,
        detalle: { cuentas: lote.map(k => k.id), ...(lista.length > lote.length ? { fuera_de_tope: lista.length - lote.length } : {}) } });
      if (!unica && porCampana.size)
        await repo.guardarReparto(id, [...porCampana].map(([campana_id, items]) => ({ campana_id, items, costo_usd: 0 })));
      gastadoMes += d.maxTotalChargeUsd;
      const usuarios = lote.map(k => String(k.usuario_norm));
      if (!(await lanzarCorrida(id, actor, usuarios, { tope: d.maxTotalChargeUsd, maxItems: maxItems(lote.length) }))) {
        fallidas++;
        continue;
      }
      ids.push(id);
      if (motivo === 'base') deBase += lote.length; else cuentas += lote.length;
    }
    if (!ids.length && fallidas) return { ok: false, motivo: 'apify_fallo' };
    if (!ids.length && sinPresupuesto) return { ok: false, motivo: 'sin_presupuesto' };
    return { ok: true, capturas: ids, cuentas, base: deBase };
  }

  /**
   * Lee los perfiles de la corrida: una fila de perfiles_metricas por cuenta y día (la del día en que terminó la
   * corrida, en Chile) y, si la lectura es más nueva que lo que tenía, cuentas.seg con extra.seg_fuente / seg_fecha.
   * Después, personas.seg y su tramo (private.recalcular_seg_persona) de las personas que cambiaron.
   * @param {any} k @param {any} run
   */
  async function escribirPerfiles(k, run) {
    const actor = actorPorId(k.actor);
    const ids = (Array.isArray(k.detalle?.cuentas) ? k.detalle.cuentas : []).map(Number).filter(Number.isFinite);
    const items = actor ? await apify.leerItems(run.defaultDatasetId, { limit: maxItems(Number(k.items_pedidos) || ids.length) }) : [];
    const porClave = new Map();
    for (const it of items) { const r = actor?.mapear(it); if (r) porClave.set(r.clave, r); }
    const cuentas = ids.length ? await repo.cuentasPerfilPorIds(ids) : [];
    const fecha = diaChile(run.finishedAt) || diaChile(run.startedAt) || /** @type {string} */ (diaChile(ahora().toISOString()));
    const filas = [];
    const personas = new Set();
    let sinDatos = 0, actualizadas = 0, fallidas = 0;
    for (const cuenta of cuentas) {
      const r = porClave.get(clavePerfil(cuenta));
      if (!r) { sinDatos++; continue; }
      filas.push(filaPerfil(cuenta.id, r, { fecha, capturaId: k.id }));
      const cambio = cambiosDeCuenta(cuenta, r, fecha);
      if (!cambio) continue;
      const g = await repo.actualizarCuenta(cuenta.id, cambio);
      if (g?.error) fallidas++; else { actualizadas++; personas.add(cuenta.persona_id); }
    }
    const g = filas.length ? await repo.guardarPerfiles(filas) : {};
    if (personas.size) await repo.recalcularSegPersonas([...personas]);
    const noGuardadas = fallidas + (g?.error ? filas.length : 0);
    return { recibidos: items.length, escritas: g?.error ? 0 : filas.length,
      detalle: { pedidas: ids.length, sin_datos: sinDatos, seg_actualizados: actualizadas, ...(noGuardadas ? { no_guardadas: noGuardadas } : {}) } };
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
