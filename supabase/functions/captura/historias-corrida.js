// @ts-check
// S100 · Captura automática: las corridas de historias de Instagram (docs/captura-automatica.md §5.4, §6 y §10). El
// manejador (manejador.js) las usa desde tres lugares:
//   * `lanzar(c)`              programada `historias` (pg_cron, todos los días): a quién se le piden y la corrida.
//   * `escribir(k, run)`       el webhook (o reconciliar) de una corrida de historias que terminó bien.
//   * `limpiarImagenes(c)`     `limpiar` (semanal): las imágenes viejas, por la API de Storage.
// Todo lo externo llega por parámetro (repo, Apify, Storage, la descarga y la hora): historias-corrida.test.js lo prueba
// sin red.
//
// Lo que se guarda (y lo que no): de las historias que traiga el actor, solo las que COINCIDEN con una campaña activa del
// creador van a `historias_capturadas` (con qué coincidió, sin textos ni otras cuentas), con su imagen (si
// `guardar_imagen_historias`) en el bucket privado `historias` y su `piezas` tipo `story` (el trigger de S87 la vincula a
// una pieza comprometida Story pendiente). Las demás solo se cuentan en `capturas.detalle`. Las imágenes se bajan en la
// misma corrida del webhook (las URLs de Instagram vencen en horas), de a 5 en paralelo, con un presupuesto de 100 s:
// las que no alcanzan quedan con la historia guardada y sin imagen (`detalle.sin_imagen`).
import { actorDeHistorias, actorPorId, enLotes, LOTE_HISTORIAS, HISTORIAS_POR_USUARIO } from './actores.js';
import { diaChile } from './mapeo.js';
import { decidir, campanasParaPosts, topeDeCampana } from './topes.js';
import { pedidoHistorias, elegirCampana, rutaImagen, linkHistoria } from './historias.js';

/** Imágenes que se bajan a la vez. */
const EN_PARALELO = 5;
/** El tiempo que tiene el webhook para bajar imágenes (una Edge Function del plan gratis corta a los 150 s). */
export const PRESUPUESTO_IMAGENES_MS = 100 * 1000;
/** El tamaño máximo del bucket `historias` (S98). */
const MAX_BYTES = 2 * 1024 * 1024;
const TIPOS_IMAGEN = new Set(['image/jpeg', 'image/webp', 'image/png']);
/** Se borran de a esto por llamada a Storage. */
const LOTE_BORRAR = 100;

/**
 * Bajar una imagen de una historia: solo https, solo jpeg/webp/png y de 2 MB o menos, sin cookies ni credenciales y con
 * un tiempo máximo. null si no se pudo (nunca lanza).
 * @param {{fetch?: typeof fetch, timeoutMs?: number}} [o]
 * @returns {(url: string) => Promise<{bytes: Uint8Array, tipo: string} | null>}
 */
export const crearDescargar = ({ fetch: f = globalThis.fetch, timeoutMs = 15000 } = {}) => async url => {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return null;
  try {
    const r = await f(url, { method: 'GET', redirect: 'follow', credentials: 'omit', signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) return null;
    const tipo = String(r.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
    if (!TIPOS_IMAGEN.has(tipo)) return null;
    const largo = Number(r.headers.get('Content-Length'));
    if (Number.isFinite(largo) && largo > MAX_BYTES) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_BYTES) return null;
    return { bytes, tipo };
  } catch {
    return null;
  }
};

/**
 * El bucket `historias` con el cliente de la clave secreta (Supabase no deja borrar archivos de Storage con SQL: hay que
 * usar su API). Responde si se pudo; nunca lanza ni devuelve el mensaje de Storage.
 * @param {any} admin
 */
export const crearAlmacen = admin => {
  const bucket = () => admin.storage.from('historias');
  return {
    subir: async (/** @type {string} */ ruta, /** @type {Uint8Array} */ bytes, /** @type {string} */ tipo) => {
      try { return !(await bucket().upload(ruta, bytes, { contentType: tipo, upsert: true }))?.error; } catch { return false; }
    },
    borrar: async (/** @type {string[]} */ rutas) => {
      try { return !(await bucket().remove(rutas))?.error; } catch { return false; }
    },
  };
};

/** 'YYYY-MM-DD' − n días. @param {string} dia @param {number} n */
const restarDias = (dia, n) => {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};

/**
 * @param {{repo: any, apify: any, almacen: any, descargar: (url: string) => Promise<{bytes: Uint8Array, tipo: string} | null>,
 *   ahora: () => Date, secretos: {webhook: string}, webhookUrl: string, presupuestoImagenesMs?: number}} o
 */
export const crearHistorias = ({ repo, apify, almacen, descargar, ahora, secretos, webhookUrl,
  presupuestoImagenesMs = PRESUPUESTO_IMAGENES_MS }) => {
  /**
   * La corrida diaria: los creadores en Aceptó o Publicó de las campañas activas (que no gastaron su tope del mes), con
   * Instagram, una sola vez cada uno. Una corrida por actor con todos (de a 500), prioridad 1 (`diaria`), con el costo
   * repartido por campaña en capturas_reparto.
   * @param {any} c captura_config
   * @returns {Promise<{status: number, cuerpo: Record<string, unknown>}>}
   */
  const lanzar = async c => {
    const ok = (/** @type {Record<string, unknown>} */ cuerpo, status = 200) => ({ status, cuerpo });
    const hoy = /** @type {string} */ (diaChile(ahora().toISOString()));
    const activas = campanasParaPosts(await repo.campanasActivas(), 'semanal', hoy, Number(c.cierre_dias) || 0);
    /** @type {{id: string}[]} */
    const campanas = [];
    for (const k of activas)
      if ((Number(await repo.gastoCampana(k.id)) || 0) < topeDeCampana(k, c.tope_campana_usd)) campanas.push({ id: k.id });
    const creadores = campanas.length ? await repo.creadoresDeCampanas(campanas.map(k => k.id)) : [];
    const pids = [...new Set(creadores.map((/** @type {any} */ f) => f.persona_id))];
    const cuentas = pids.length ? await repo.cuentasDePersonas(pids) : [];
    const pedido = pedidoHistorias({ campanas, creadores, cuentas });
    if (!pedido.usuarios.length) return ok({ ok: true, capturas: [], usuarios: 0 });

    const actor = actorDeHistorias(c.actor_historias);
    // usuario → su cuenta (para armar cada lote con sus ids)
    const cuentaDe = new Map(cuentas.filter((/** @type {any} */ k) => pedido.cuentas[String(k.id)])
      .map((/** @type {any} */ k) => [String(k.usuario_norm).toLowerCase(), String(k.id)]));
    let gastadoMes = Number(await repo.gastoMes()) || 0;
    /** @type {number[]} */
    const ids = [];
    let fallidas = 0, sinPresupuesto = 0;
    for (const lote of enLotes(pedido.usuarios, LOTE_HISTORIAS)) {
      /** @type {Record<string, string[]>} */
      const detalleCuentas = {};
      /** @type {Map<string, number>} */
      const porCampana = new Map();
      for (const u of lote) {
        const id = /** @type {string} */ (cuentaDe.get(u));
        detalleCuentas[id] = pedido.cuentas[id];
        for (const cid of pedido.cuentas[id]) porCampana.set(cid, (porCampana.get(cid) || 0) + 1);
      }
      const campanaId = porCampana.size === 1 ? [...porCampana.keys()][0] : null;
      const d = decidir({ motivo: 'diaria', topeMes: Number(c.tope_mes_usd), gastadoMes, topeCampana: null,
        topeCorrida: Number(c.tope_corrida_usd), minimoActor: actor.minimoUsd });
      const fila = { tipo: 'historias', motivo: 'diaria', campana_id: campanaId, pedida_por: null, actor: actor.id,
        items_pedidos: lote.length, detalle: { cuentas: detalleCuentas } };
      if (!d.correr) {
        sinPresupuesto++;
        await repo.crearCaptura({ ...fila, estado: 'sin_presupuesto', tope_usd: 0, detalle: { usuarios: lote.length } });
        continue;
      }
      const id = await repo.crearCaptura({ ...fila, estado: 'pendiente', tope_usd: d.maxTotalChargeUsd });
      if (!campanaId) await repo.guardarReparto(id, [...porCampana].map(([campana_id, items]) => ({ campana_id, items, costo_usd: 0 })));
      gastadoMes += d.maxTotalChargeUsd;
      try {
        const run = await apify.iniciarCorrida(actor.id, actor.armarInput(lote),
          { maxTotalChargeUsd: d.maxTotalChargeUsd, maxItems: lote.length * HISTORIAS_POR_USUARIO, timeout: actor.timeout,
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
    return ok({ ok: true, capturas: ids, usuarios: pedido.usuarios.length });
  };

  /**
   * Baja y sube las imágenes, de a 5 y dentro del presupuesto de tiempo. Devuelve las rutas que quedaron en Storage. Lo
   * que termina de bajar después del plazo no se sube (no quedan archivos sin su fila).
   * @param {{ruta: string, url: string}[]} lista
   * @returns {Promise<Set<string>>}
   */
  const subirImagenes = async lista => {
    const listas = new Set();
    const fin = Date.now() + presupuestoImagenesMs;
    let i = 0;
    const trabajador = async () => {
      while (i < lista.length && Date.now() < fin) {
        const x = lista[i++];
        const img = await descargar(x.url).catch(() => null);
        if (!img || Date.now() >= fin) continue;
        if (await almacen.subir(x.ruta, img.bytes, img.tipo).catch(() => false)) {
          if (Date.now() < fin) listas.add(x.ruta);
          else await almacen.borrar([x.ruta]).catch(() => false);
        }
      }
    };
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let reloj;
    const plazo = new Promise(r => { reloj = setTimeout(r, presupuestoImagenesMs); });
    await Promise.race([Promise.all(Array.from({ length: EN_PARALELO }, trabajador)), plazo]);
    clearTimeout(reloj);
    // una foto que llegó justo en el borde puede estar en `listas` aunque la carrera la cortó: vale igual
    return new Set(listas);
  };

  /**
   * Lee los ítems de una corrida de historias y guarda las que coinciden.
   * @param {any} k la fila de capturas @param {any} run
   * @returns {Promise<{recibidos: number, escritas: number, detalle: Record<string, number>}>}
   */
  const escribir = async (k, run) => {
    const actor = actorPorId(k.actor);
    /** @type {Record<string, string[]>} */
    const pedidas = k.detalle?.cuentas && typeof k.detalle.cuentas === 'object' ? k.detalle.cuentas : {};
    const cuentaIds = Object.keys(pedidas).map(Number).filter(Number.isFinite);
    const items = actor && cuentaIds.length
      ? await apify.leerItems(run.defaultDatasetId, { limit: Math.max(1, cuentaIds.length * HISTORIAS_POR_USUARIO) }) : [];
    const historias = items.map((/** @type {unknown} */ it) => actor?.mapear(it)).filter(Boolean);
    const detalle = { coinciden: 0, no_coinciden: 0, ya: 0, sin_cuenta: 0, sin_imagen: 0 };
    if (!historias.length) return { recibidos: items.length, escritas: 0, detalle };

    const cuentas = await repo.cuentasPorIds(cuentaIds);
    const porUsuario = new Map(cuentas.map((/** @type {any} */ x) => [String(x.usuario_norm).toLowerCase(), x]));
    const cids = [...new Set(Object.values(pedidas).flat())];
    const campanas = cids.length ? await repo.campanasPorIds(cids) : [];
    // con empate gana la primera: la campaña más reciente
    campanas.sort((/** @type {any} */ a, /** @type {any} */ b) => String(b.desde || '').localeCompare(String(a.desde || '')));
    const ya = new Set((await repo.historiasGuardadas(cuentaIds)).map((/** @type {any} */ h) => `${h.cuenta_id}:${h.story_id}`));
    const c = await repo.config();
    const conImagen = c?.guardar_imagen_historias !== false;

    /** @type {{h: any, cuenta: any, campana: any, coincide: any, ruta: string | null}[]} */
    const guardar = [];
    for (const h of historias) {
      const cuenta = porUsuario.get(h.usuario);
      if (!cuenta || !pedidas[String(cuenta.id)]) { detalle.sin_cuenta++; continue; }
      const clave = `${cuenta.id}:${h.storyId}`;
      if (ya.has(clave)) { detalle.ya++; continue; }
      const suyas = campanas.filter((/** @type {any} */ x) => pedidas[String(cuenta.id)].includes(x.id));
      const e = elegirCampana(h, suyas);
      if (!e) { detalle.no_coinciden++; continue; }
      ya.add(clave);   // la misma historia dos veces en la corrida: una fila
      guardar.push({ h, cuenta, campana: e.campana, coincide: e.coincide,
        ruta: conImagen && h.imagenUrl ? rutaImagen(e.campana.id, cuenta.persona_id, h.storyId) : null });
    }

    const subidas = almacen ? await subirImagenes(/** @type {{ruta: string, url: string}[]} */ (guardar
      .filter(x => x.ruta).map(x => ({ ruta: x.ruta, url: x.h.imagenUrl })))) : new Set();
    const hoy = /** @type {string} */ (diaChile(ahora().toISOString()));
    let escritas = 0;
    for (const x of guardar) {
      const imagen = x.ruta && subidas.has(x.ruta) ? x.ruta : null;
      if (conImagen && !imagen) detalle.sin_imagen++;
      const piezaId = await repo.piezaHistoria({ persona_id: x.cuenta.persona_id, campana_id: x.campana.id, red: 'INSTA', tipo: 'story',
        fecha: diaChile(x.h.publicadaEn) || hoy, link: linkHistoria(x.h.usuario, x.h.storyId),
        extra: { captura: { fecha: hoy, captura_id: k.id, actor: k.actor, historia: true } } });
      const nueva = await repo.guardarHistoria({ captura_id: k.id, campana_id: x.campana.id, persona_id: x.cuenta.persona_id,
        cuenta_id: x.cuenta.id, story_id: x.h.storyId, publicada_en: x.h.publicadaEn, vence_en: x.h.venceEn, tipo: x.h.tipo,
        ...x.coincide, imagen, pieza_id: piezaId ?? null });
      if (nueva) { escritas++; detalle.coinciden++; } else detalle.ya++;
    }
    return { recibidos: items.length, escritas, detalle };
  };

  /**
   * Retención (§10): las imágenes de historias de campañas que terminaron hace más de `dias_imagen` (180) se borran del
   * bucket por la API de Storage, y su fila queda con `imagen = null`. Si Storage no deja borrar un lote, sus filas no
   * cambian (se intenta la próxima semana). Devuelve cuántas se borraron.
   * @param {any} c captura_config (o null)
   */
  const limpiarImagenes = async c => {
    if (!almacen) return 0;
    const dias = Number(c?.dias_imagen) || 180;
    const limite = restarDias(/** @type {string} */ (diaChile(ahora().toISOString())), dias);
    const viejas = /** @type {{id: number, imagen: string}[]} */ (await repo.historiasConImagenVieja(limite));
    let borradas = 0;
    for (const lote of enLotes(viejas, LOTE_BORRAR)) {
      if (!(await almacen.borrar(lote.map(x => x.imagen)))) continue;
      await repo.quitarImagenes(lote.map(x => x.id));
      borradas += lote.length;
    }
    return borradas;
  };

  return { lanzar, escribir, limpiarImagenes };
};
