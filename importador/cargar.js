// La carga: lee la base, arma el plan, escribe y verifica. Todo lo que sabe de la base es la interfaz de
// base.js (leer, upsert, insertar, actualizarPorId), así que los tests la corren contra una base en memoria.
//
//   1. Lee de la base lo que ya hay y mapea el JSON a filas (mapeo.js). El id de cada persona fundida se resuelve
//      ahí, contra las personas importadas que ya están (idsEstables): si cambió cuál de sus plantillas tiene más
//      seguidores, la persona y todas sus filas siguen con el id de antes.
//   2. Planea por tabla: crear, actualizar o dejar igual (plan.js). A las piezas nuevas les asigna su campaña cuando
//      no hay duda (campana-de-pieza.js); las que ya están no se tocan. Si una fila choca con algo del equipo
//      (una persona o campaña manual con el mismo id, una cuenta que ya es de otra persona), se detiene
//      antes de escribir nada.
//   3. Con `dryRun` termina acá: no escribió nada.
//   4. Escribe en orden de claves foráneas, solo lo que hay que crear o actualizar. Lo igual no se toca:
//      una segunda corrida no escribe nada.
//   5. Verifica: vuelve a leer y exige que cada fila del JSON esté en la base, igual. Si no, falla.
//   6. (S94) Si la verificación cuadra, cruza lo importado con las campañas: la RPC cruzar_publicaciones asigna su
//      campaña a las publicaciones sin campaña que calzan con una sola (por período, hashtag o mención de la marca),
//      con lo que la base deja publicadas sus piezas comprometidas, y revisa cada pieza de campaña (#ad, hashtag,
//      mención). Si falla (por ejemplo, la migración no está aplicada), la carga igual queda bien y se avisa.
//   7. (S33) Deja una fila en `importaciones` con los conteos de la corrida (bitacora.js), con el resumen del cruce en
//      `detalle.cruce`. Con `dryRun` o con choques no se escribió nada, así que tampoco hay corrida que registrar.
//
// Nada de lo que imprime (`log`) ni de lo que devuelve lleva filas: solo conteos.
import { mapear } from './mapeo.js';
import { TABLAS, TABLAS_EN_ORDEN, columnasDeLectura } from './tablas.js';
import { planear } from './plan.js';
import { reconocerAlias } from './alias.js';
import { registrarCorrida, detalleDeCarga } from './bitacora.js';
import { asignarCampanas } from './campana-de-pieza.js';
import { respetarSeguidores, fechaDeDatos } from './seguidores.js';

const leerTodo = async (base, nombres = TABLAS_EN_ORDEN) => {
  const existentes = {};
  for (const nombre of nombres) {
    const spec = TABLAS[nombre];
    existentes[nombre] = await base.leer(nombre, columnasDeLectura(spec), spec.orden);
  }
  return existentes;
};

// Antes de planear: las cuentas cuyo usuario corrigió un admin se reconocen por su alias (alias.js) y los seguidores
// que trajo la captura automática con fecha posterior al archivo no se pisan (S101, seguidores.js; ajusta también el
// seg de la persona). `respetadas` cuenta esas cuentas.
const deseadasTodas = (tablas, existentes, fecha) => {
  const r = respetarSeguidores({ cuentas: reconocerAlias(tablas.cuentas, existentes.cuentas), personas: tablas.personas },
    existentes.cuentas, fecha);
  return { deseadas: { ...tablas, cuentas: r.cuentas, personas: r.personas }, respetadas: r.respetadas };
};
const planearTodo = (tablas, existentes, fecha) => {
  const { deseadas, respetadas } = deseadasTodas(tablas, existentes, fecha);
  const planes = Object.fromEntries(TABLAS_EN_ORDEN.map(n => [n, planear(TABLAS[n], deseadas[n], existentes[n])]));
  return { planes, respetadas };
};

/** Escribe lo que el plan manda crear o actualizar. */
const escribir = async (base, nombre, plan) => {
  const spec = TABLAS[nombre];
  if (spec.conflicto) {
    // Un upsert en lote pone en null las columnas que traen otras filas del lote y esta no (PostgREST). Las piezas
    // nuevas traen campana_id y las que se actualizan no (es del equipo): van en lotes separados, por columnas.
    const porColumnas = new Map();
    for (const fila of [...plan.crear, ...plan.actualizar.map(a => a.fila)]) {
      const k = Object.keys(fila).sort().join(',');
      if (!porColumnas.has(k)) porColumnas.set(k, []);
      porColumnas.get(k).push(fila);
    }
    for (const filas of porColumnas.values()) await base.upsert(nombre, filas, spec.conflicto);
    return;
  }
  // Sin clave natural en la base: lo nuevo se inserta y lo cambiado se actualiza por id.
  if (plan.crear.length) await base.insertar(nombre, plan.crear);
  for (const { fila, existente } of plan.actualizar) await base.actualizarPorId(nombre, existente.id, fila);
};

/** Los conteos que devuelve cruzar_publicaciones por campaña (S94), en el orden en que se imprimen. */
export const CONTEOS_CRUCE = ['asignadas', 'publicadas', 'dudosas', 'vencidas_sin_post', 'sin_divulgacion', 'sin_hashtag',
  'sin_mencion'];
const entero = v => (Number.isInteger(v) && v > 0 ? v : 0);
/**
 * El resumen del cruce para la bitácora y la pantalla: los totales y los conteos por campaña (sin los ids de piezas).
 * @param {any} respuesta lo que devolvió cruzar_publicaciones: {fecha, campanas: {id: {asignadas, …}}}
 */
export const resumenDeCruce = respuesta => {
  const por = respuesta && typeof respuesta.campanas === 'object' && respuesta.campanas ? respuesta.campanas : {};
  const por_campana = Object.fromEntries(Object.entries(por).map(([id, c]) =>
    [id, Object.fromEntries(CONTEOS_CRUCE.map(k => [k, entero(c?.[k])]))]));
  const totales = Object.fromEntries(CONTEOS_CRUCE.map(k => [k, Object.values(por_campana).reduce((a, c) => a + c[k], 0)]));
  return { totales: { campanas: Object.keys(por_campana).length, ...totales }, por_campana };
};

/**
 * @typedef {{json: number, crea: number, actualiza: number, igual: number, choques: number, enBase: number}} FilaPlan
 * @typedef {{json: number, enBase: number, total: number, ok: boolean}} FilaVerificacion
 * @typedef {{
 *   plan: Record<string, FilaPlan>,
 *   verificacion: Record<string, FilaVerificacion> | null,
 *   avisos: {piezas_sin_link: number, piezas_repetidas: number, fusiones_repartidas: number, er_100: number,
 *     seguidores_0: number, numeros_texto: number, fechas_raras: number, piezas_asignadas: number,
 *     piezas_sin_campana: number, seguidores_respetados: number},
 *   escrito: boolean, huboCambios: boolean, choques: number, ok: boolean, plantillas: number,
 *   registrada: boolean, cruce: Record<string, number> | null,
 * }} Resultado
 */

/**
 * @param {{datos: {meta?: any, personas: any[]}, base: any, dryRun?: boolean, log?: (texto: string) => void,
 *   fuente?: string}} args `fuente` es lo que queda en la bitácora ('json' por defecto)
 * @returns {Promise<Resultado>}
 */
export const importar = async ({ datos, base, dryRun = false, log = () => {}, fuente = 'json' }) => {
  const inicio = new Date();
  const existentes = await leerTodo(base);
  const { tablas, avisos: avisosMapeo, plantillas, fusion } = mapear(datos, { existentes });
  // S101: de cuándo son los datos del archivo (meta.generado o, si no viene, el día de la carga)
  const fecha = fechaDeDatos(datos.meta, inicio);
  const { planes, respetadas } = planearTodo(tablas, existentes, fecha);
  // Las piezas NUEVAS llevan su campaña solo si no hay duda (campana-de-pieza.js), mirando las campañas y
  // participaciones del JSON y de la base. Las que ya están no se tocan: su campana_id es del equipo.
  const asignacion = asignarCampanas(planes.piezas.crear, {
    campanas: [...existentes.campanas, ...tablas.campanas],
    creadores: [...existentes.campana_creadores, ...tablas.campana_creadores],
  });
  planes.piezas.crear = asignacion.filas;
  const avisos = { ...avisosMapeo, fusiones_repartidas: fusion.repartidas,
    piezas_asignadas: asignacion.asignadas, piezas_sin_campana: asignacion.sinAsignar, seguidores_respetados: respetadas };

  /** @type {Record<string, FilaPlan>} */
  const plan = {};
  for (const n of TABLAS_EN_ORDEN) {
    const p = planes[n];
    plan[n] = { json: tablas[n].length, crea: p.crear.length, actualiza: p.actualizar.length, igual: p.igual,
      choques: p.choques, enBase: existentes[n].length };
  }
  const choques = Object.values(plan).reduce((a, f) => a + f.choques, 0);
  const huboCambios = Object.values(plan).some(f => f.crea || f.actualiza);
  const resultado = { plan, verificacion: null, avisos, escrito: false, huboCambios, choques, ok: false, plantillas,
    registrada: false, cruce: null };

  // Un choque es una fila del JSON que pisaría algo del equipo: no se escribe nada hasta que alguien lo mire.
  if (choques) return resultado;
  if (dryRun) { resultado.ok = true; return resultado; }

  // La bitácora (S33): la corrida queda registrada termine bien o mal; si la escritura se corta a mitad, con
  // ok = false y el tipo del error (nunca su mensaje: puede citar datos).
  const corrida = detalle => registrarCorrida(base, {
    fuente, inicio, filas: Object.values(plan).reduce((a, f) => a + f.json, 0), cuentas: plan.cuentas.json,
    ok: resultado.ok, detalle, log,
  });
  try {
    for (const n of TABLAS_EN_ORDEN) {
      const p = planes[n];
      if (!p.crear.length && !p.actualizar.length) continue;
      log(`${n}: escribiendo ${p.crear.length} nuevas y ${p.actualizar.length} actualizadas`);
      await escribir(base, n, p);
    }
    resultado.escrito = huboCambios;

    // Verificación: lo que hay ahora en la base contra lo que dice el JSON, por tabla.
    const despues = await leerTodo(base);
    const { planes: replanes } = planearTodo(tablas, despues, fecha);
    resultado.verificacion = {};
    for (const n of TABLAS_EN_ORDEN) {
      const r = replanes[n];
      const ok = r.crear.length === 0 && r.actualizar.length === 0 && r.choques === 0 && r.igual === tablas[n].length;
      resultado.verificacion[n] = { json: tablas[n].length, enBase: r.igual, total: despues[n].length, ok };
    }
    resultado.ok = Object.values(resultado.verificacion).every(v => v.ok);
  } catch (error) {
    await corrida({ ...detalleDeCarga(resultado), error: error?.name ?? 'Error' });
    throw error;
  }
  // S94: el cruce, solo con la base ya igual al JSON. No es parte de la carga: si falla, se avisa y nada más.
  let porCampana = null;
  if (resultado.ok) {
    try {
      const { totales, por_campana } = resumenDeCruce(await base.rpc('cruzar_publicaciones', {}));
      resultado.cruce = totales;
      porCampana = por_campana;
    } catch (error) {
      const codigo = String(error?.message || '').match(/código ([A-Za-z0-9]+)/)?.[1] ?? error?.name ?? 'Error';
      log(`cruce: no se pudo cruzar (${codigo}). ¿Aplicaste la migración cruzar_publicaciones? La carga quedó bien igual.`);
    }
  }
  resultado.registrada = await corrida({ ...detalleDeCarga(resultado),
    cruce: resultado.cruce ? { ...resultado.cruce, por_campana: porCampana } : null });
  return resultado;
};
