// La revisión previa del JSON (mejoras 2026-11-18): corre antes de mapear, también con --dry-run.
//
//   · bloqueos  lo esencial que falta: la carga se DETIENE antes de leer o escribir nada. Una persona sin id (antes
//               quedaba con el id "undefined"), una persona sin usuario, una cuenta sin red o con una red que la base
//               no acepta (cuentas_red_valida: la base la rechazaría a mitad de la carga, con las personas ya escritas).
//   · avisos    lo que se carga igual pero probablemente está mal escrito: un ER de 100 % o más (el ER va en fracción:
//               un 4 se lee como 400 %), 0 seguidores, números escritos como texto ("15.000" se carga vacío, o como 0
//               en seguidores) y fechas raras, también las que no existen como 2026-02-30 (se cargan vacías: BUG-8,
//               mapeo.js). No bloquean: en producción hay ER sobre 1 de verdad.
//
// Función pura: solo cuenta. Ni los bloqueos ni los avisos citan datos (CLAUDE.md, "Datos personales").
// El formato completo está en docs/formato-json.md.
import { normU0 } from '../src/calculo/personas.js';
import { RED } from '../src/ui/redes.js';

/** Las redes que acepta la base (constraint cuentas_red_valida): las llaves de RED. */
export const REDES = Object.freeze(Object.keys(RED));

const vacio = v => v === undefined || v === null || String(v).trim() === '';
/** Un número escrito como texto: "15.000", "4,5", "12000". Un texto que no parece número no cuenta. */
const numeroTexto = v => typeof v === 'string' && /^\s*[-+]?[\d.,\s]*\d[\d.,\s]*%?\s*$/.test(v);
/**
 * Una fecha presente que no es AAAA-MM-DD (con o sin hora) o que no existe en el calendario (2026-02-30). La usa
 * también mapeo.js (BUG-8): una fecha rara se carga vacía, nunca llega a la base.
 * @param {unknown} v @returns {boolean}
 */
export const fechaRara = v => {
  if (vacio(v)) return false;
  const m = typeof v === 'string' && /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/.exec(v);
  if (!m) return true;
  const [a, mes, dia] = m.slice(1).map(Number);
  const d = new Date(Date.UTC(a, mes - 1, dia));
  return d.getUTCFullYear() !== a || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia;
};

// Los campos numéricos de cada nivel del JSON (los que mapeo.js lee con num o entero).
const NUM_PERSONA = ['seg', 'er'];
const NUM_CUENTA = ['seg', 'er'];
const NUM_PIEZA = ['impresiones', 'reach', 'likes', 'comentarios', 'shares', 'er', 'emv_clp'];
const NUM_HIST = ['pub', 'imp', 'emv'];
const NUM_CONTACTO = ['tarifa'];
const NUM_CAMPANA = ['influencers', 'perfiles', 'activos', 'piezas', 'impresiones', 'emv'];
const NUM_DESPACHO = ['bultos'];

/**
 * @param {{meta?: any, personas?: any[]}} datos el JSON tal cual (las plantillas, antes de fundirlas)
 * @returns {{bloqueos: {personas_sin_id: number, personas_sin_usuario: number, cuentas_sin_red: number,
 *   cuentas_red_desconocida: number}, avisos: {er_100: number, seguidores_0: number, numeros_texto: number,
 *   fechas_raras: number}}}
 */
export const revisar = datos => {
  const bloqueos = { personas_sin_id: 0, personas_sin_usuario: 0, cuentas_sin_red: 0, cuentas_red_desconocida: 0 };
  const avisos = { er_100: 0, seguidores_0: 0, numeros_texto: 0, fechas_raras: 0 };
  const textos = (o, campos) => { for (const k of campos) if (numeroTexto(o?.[k])) avisos.numeros_texto += 1; };
  /** ER y seguidores de una persona o una cuenta. */
  const medida = o => {
    if (typeof o.er === 'number' && o.er >= 1) avisos.er_100 += 1;
    if (o.seg === undefined || o.seg === null || o.seg === 0) avisos.seguidores_0 += 1;
  };
  const meta = datos?.meta || {};

  for (const p of datos?.personas || []) {
    if (!p || typeof p !== 'object') { bloqueos.personas_sin_id += 1; continue; }
    if (vacio(p.id)) bloqueos.personas_sin_id += 1;
    if (!normU0(p.u)) bloqueos.personas_sin_usuario += 1;
    medida(p);
    textos(p, NUM_PERSONA);
    textos(p.contacto, NUM_CONTACTO);
    for (const c of p.cuentas || []) {
      if (vacio(c?.red)) bloqueos.cuentas_sin_red += 1;
      else if (!REDES.includes(String(c.red))) bloqueos.cuentas_red_desconocida += 1;
      medida(c || {});
      textos(c, NUM_CUENTA);
    }
    for (const t of p.top_posts || []) {
      textos(t, NUM_PIEZA);
      if (fechaRara(t?.fecha)) avisos.fechas_raras += 1;
    }
    for (const h of p.hist || []) textos(h, NUM_HIST);
  }
  for (const c of meta.campanas || []) {
    textos(c, NUM_CAMPANA);
    for (const k of ['desde', 'hasta', 'carga']) if (fechaRara(c?.[k])) avisos.fechas_raras += 1;
  }
  for (const f of meta.despachos?.filas || []) textos(f, NUM_DESPACHO);
  return { bloqueos, avisos };
};

const plural = (n, uno, varios) => `${n.toLocaleString('es-CL')} ${n === 1 ? uno : varios}`;

/**
 * El mensaje con que se detiene la carga, o null si no falta nada esencial. Solo conteos.
 * @param {ReturnType<typeof revisar>['bloqueos']} b
 */
export const textoBloqueos = b => {
  const partes = [
    b.personas_sin_id && plural(b.personas_sin_id, 'persona sin id', 'personas sin id'),
    b.personas_sin_usuario && plural(b.personas_sin_usuario, 'persona sin usuario', 'personas sin usuario'),
    b.cuentas_sin_red && plural(b.cuentas_sin_red, 'cuenta sin red', 'cuentas sin red'),
    b.cuentas_red_desconocida && plural(b.cuentas_red_desconocida, 'cuenta con una red que la base no acepta',
      'cuentas con una red que la base no acepta') + ` (las válidas son ${REDES.join(', ')})`,
  ].filter(Boolean);
  if (!partes.length) return null;
  const lista = partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}`;
  return `El JSON no se puede cargar: falta lo esencial en ${lista}. Corrígelo en el archivo (el formato está en docs/formato-json.md) y vuelve a correr. No se escribió nada.`;
};

/**
 * Las líneas de aviso del resumen, una por aviso con conteo.
 * @param {Partial<ReturnType<typeof revisar>['avisos']>} a
 * @returns {string[]}
 */
export const lineasAvisos = a => /** @type {string[]} */ ([
  a.er_100 && `Aviso: ${plural(a.er_100, 'ER de 100 % o más', 'ER de 100 % o más')} en personas o cuentas. El ER va en fracción (0,05 = 5 %): un 4 se lee como 400 %. Si es un viral de verdad, déjalo.`,
  a.seguidores_0 && `Aviso: ${plural(a.seguidores_0, 'persona o cuenta con 0 seguidores', 'personas o cuentas con 0 seguidores')} (o sin el dato).`,
  a.numeros_texto && `Aviso: ${plural(a.numeros_texto, 'número escrito como texto', 'números escritos como texto')} (por ejemplo "15.000"): se carga vacío, o como 0 si son seguidores. Escríbelo como número: 15000.`,
  a.fechas_raras && `Aviso: ${plural(a.fechas_raras, 'fecha rara', 'fechas raras')} (no es AAAA-MM-DD o no existe): se carga vacía.`,
].filter(Boolean));
