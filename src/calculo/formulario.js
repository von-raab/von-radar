// S55 · El formulario para creadores (docs/historia/PRD-v3-tipo-lefty.md §2 fila 4 y §3). Lógica pura, sin DOM ni red:
//   * los límites y la validación de cada dato de envío (los mismos que revisa la base en enviar_formulario: la
//     página avisa antes, la base es la que manda);
//   * cuándo vence el enlace del formulario (con la campaña, o 30 días);
//   * cómo se lee en el Radar la respuesta que dejó el creador en campana_creadores.extra.formulario;
//   * qué pasó con un envío, según lo que devuelve la RPC.
// S95 (migración formulario_v2): la dirección va por partes y validada —región, comuna de la lista de esa región
// (calculo/comunas-cl.js), calle, número (dígitos o S/N), depto y referencia opcionales— y el teléfono es un
// celular chileno. Si la campaña lo pide, una opción de cada variante (campanas.extra.variantes) y la casilla "no
// publico sin aprobación" (campanas.extra.aprobacion). Y lo que el equipo ve de un envío (el diálogo y el Excel).
import { comunaPorCut, nombreRegion } from './comunas-cl.js';

/** Los datos de envío, en el orden del formulario. */
export const CAMPOS_ENVIO = Object.freeze(['nombre', 'region', 'comuna', 'calle', 'numero', 'depto', 'referencia',
  'telefono']);

/** Largo mínimo y máximo de cada campo (en caracteres, ya sin espacios a los lados). Iguales en la migración. */
export const LIMITES = Object.freeze({
  nombre: Object.freeze({ min: 2, max: 120 }),
  region: Object.freeze({ min: 2, max: 2 }),
  comuna: Object.freeze({ min: 5, max: 5 }),
  calle: Object.freeze({ min: 3, max: 120 }),
  numero: Object.freeze({ min: 1, max: 6 }),
  depto: Object.freeze({ min: 0, max: 40 }),
  referencia: Object.freeze({ min: 0, max: 120 }),
  telefono: Object.freeze({ min: 9, max: 20 }),
});

const OPCIONALES = new Set(['depto', 'referencia']);
const VACIO = {
  nombre: 'Escribe el nombre y apellido de quien recibe.',
  region: 'Elige tu región.',
  comuna: 'Elige la comuna de la lista.',
  calle: 'Escribe el nombre de la calle.',
  numero: 'Escribe el número o S/N.',
  telefono: 'Escribe tu celular para el despacho.',
};
const CORTO = {
  nombre: 'Escribe el nombre completo.',
  calle: 'Escribe el nombre completo de la calle.',
};
const MAL = {
  region: 'Elige tu región.',
  comuna: 'Elige la comuna de la lista.',
  numero: 'El número de la calle: solo dígitos o S/N.',
  telefono: 'Escribe un celular chileno: +56 9 y 8 dígitos.',
};
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

/**
 * Un celular chileno escrito siempre igual ("+56 9 5555 0101"), o null si no es uno. Acepta espacios, guiones y
 * puntos, con o sin el +56 (o 56).
 * @param {unknown} valor @returns {string | null}
 */
export const telefonoCL = valor => {
  const t = String(valor ?? '').replace(/[\s.-]/g, '');
  const m = /^(?:\+?56)?9(\d{4})(\d{4})$/.exec(t);
  return m ? `+56 9 ${m[1]} ${m[2]}` : null;
};

/**
 * El número de la calle tal como se guarda: hasta 6 dígitos, o "S/N" (sin número), o null si no es ninguno.
 * @param {unknown} valor @returns {string | null}
 */
export const numeroCalle = valor => {
  const t = String(valor ?? '').replace(/\s+/g, '').toUpperCase();
  if (/^\d{1,6}$/.test(t)) return t;
  return /^S\/?N$/.test(t) ? 'S/N' : null;
};

/**
 * Si el autocompletar del celular dejó "Calle Ficticia 123" en la calle, la calle y el número por separado; si no
 * termina en un número (de hasta 6 dígitos, después de un nombre), null.
 * P1 (S105): lo que la persona escribió a mano (`aMano`) no se parte nunca: "Pasaje 7", "Calle 2" o "Ruta 68" son
 * nombres de calle. Ahí la página, a lo más, pregunta si el número final es el Número (sin `aMano`, este mismo cálculo
 * dice cuál sería).
 * @param {unknown} calle @param {{aMano?: boolean}} [o]
 * @returns {{calle: string, numero: string} | null}
 */
export const separarNumero = (calle, { aMano = false } = {}) => {
  if (aMano) return null;
  const m = /^(.*\D)\s+(\d{1,6})$/.exec(String(calle ?? '').trim());
  return m && m[1].trim().length >= LIMITES.calle.min ? { calle: m[1].trim(), numero: m[2] } : null;
};

/**
 * P1 (S105): de dónde salió lo último que entró a un campo. 'autocompletar' si el navegador lo reemplazó entero
 * (`insertReplacementText`) o si llegó un `input` sin tipo y sin una tecla antes (así lo dejan algunos autocompletar);
 * 'mano' en todo lo demás: teclas, el teclado del celular, dictado, pegar o borrar.
 * @param {string | undefined} inputType el `inputType` del evento `input` (vacío si no es un InputEvent)
 * @param {boolean} huboTecla si hubo un `keydown` en el campo desde el `input` anterior
 * @returns {'autocompletar' | 'mano'}
 */
export const origenEscritura = (inputType, huboTecla) =>
  inputType === 'insertReplacementText' || (!inputType && !huboTecla) ? 'autocompletar' : 'mano';

/**
 * El error de un campo, o '' si está bien.
 * @param {string} campo uno de CAMPOS_ENVIO @param {unknown} valor
 * @param {{region?: unknown}} [ctx] la comuna se revisa contra la región elegida
 * @returns {string}
 */
export const validarCampo = (campo, valor, ctx = {}) => {
  if (!Object.hasOwn(LIMITES, campo)) return 'Campo desconocido.';
  const v = typeof valor === 'string' ? valor.trim() : '';
  if (!v) return OPCIONALES.has(campo) ? '' : VACIO[campo];
  if (campo === 'region') return nombreRegion(v) ? '' : MAL.region;
  if (campo === 'comuna') return comunaPorCut(v)?.region_cut === ctx.region ? '' : MAL.comuna;
  if (campo === 'numero') return numeroCalle(v) ? '' : MAL.numero;
  if (campo === 'telefono') return telefonoCL(v) ? '' : MAL.telefono;
  const { min, max } = LIMITES[campo];
  if (v.length > max) return `Máximo ${max} caracteres.`;
  if (CONTROL.test(v)) return 'Tiene caracteres que no se pueden guardar.';
  if (v.length < min) return CORTO[campo] || `Mínimo ${min} caracteres.`;
  return '';
};

/** @typedef {{nombre: string, opciones: string[]}} VarianteCampana */

/**
 * Valida todos los datos de envío. `datos` trae solo los campos del formulario, recortados y normalizados (el
 * teléfono y el número como los guarda la base; depto y referencia vacíos, null). Con variantes en la campaña,
 * `datos.variantes` ({Talla: 'M'}); si pide aprobación, `datos.aprobacion`. Los errores de las variantes van como
 * `variante_<i>`.
 * @param {Record<string, unknown>} entrada
 * @param {{variantes?: readonly VarianteCampana[], aprobacion?: boolean}} [campana]
 * @returns {{ok: boolean, errores: Record<string, string>, datos: Record<string, any>}}
 */
export const validarEnvio = (entrada, campana = {}) => {
  /** @type {Record<string, string>} */ const errores = {};
  /** @type {Record<string, any>} */ const datos = {};
  for (const c of CAMPOS_ENVIO) {
    const v = entrada?.[c];
    const e = validarCampo(c, v, { region: entrada?.region });
    if (e) errores[c] = e;
    const limpio = typeof v === 'string' ? v.trim() : '';
    datos[c] = c === 'telefono' ? telefonoCL(limpio) ?? limpio : c === 'numero' ? numeroCalle(limpio) ?? limpio
      : limpio || (OPCIONALES.has(c) ? null : '');
  }
  const variantes = campana.variantes || [];
  if (variantes.length) {
    const elegidas = entrada?.variantes && typeof entrada.variantes === 'object' ? entrada.variantes : {};
    datos.variantes = {};
    variantes.forEach((v, i) => {
      const x = elegidas[v.nombre];
      if (typeof x === 'string' && v.opciones.includes(x)) datos.variantes[v.nombre] = x;
      else errores[`variante_${i}`] = `Elige una opción de «${v.nombre}».`;
    });
  }
  if (campana.aprobacion) {
    datos.aprobacion = entrada?.aprobacion === true;
    if (!datos.aprobacion) errores.aprobacion = 'Para participar, confirma que no publicarás sin la aprobación de la marca.';
  }
  return { ok: !Object.keys(errores).length, errores, datos };
};

/**
 * El resumen de arriba cuando el envío no pasa: "Revisa 2 datos: Comuna y Número."
 * @param {readonly string[]} etiquetas los nombres de los campos con error, en el orden del formulario
 * @returns {string}
 */
export const resumenErrores = etiquetas => {
  const n = etiquetas.length;
  if (!n) return '';
  const lista = n === 1 ? etiquetas[0] : `${etiquetas.slice(0, -1).join(', ')} y ${etiquetas[n - 1]}`;
  return `Revisa ${n} ${n === 1 ? 'dato' : 'datos'}: ${lista}.`;
};

/* ---------- lo que ve el equipo de un envío (S95) ---------- */

/**
 * @typedef {{id?: number, persona_id?: string, acepta?: boolean, created_at?: string, nombre?: string|null,
 *   direccion?: string|null, numero?: string|null, depto?: string|null, comuna?: string|null, region?: string|null,
 *   telefono?: string|null, referencia?: string|null, variantes?: unknown}} EnvioFormulario
 */

/**
 * La dirección para el despacho: calle, número y depto. Una respuesta de antes de S95 la trae entera en `direccion`.
 * @param {EnvioFormulario | null | undefined} r @returns {string}
 */
export const direccionEnvio = r => {
  if (!r?.direccion) return '';
  const calle = r.numero ? `${r.direccion} ${r.numero}` : r.direccion;
  return r.depto ? `${calle}, ${r.depto}` : calle;
};

/** Las variantes elegidas: "Talla: M · Color: Rojo". @param {unknown} v @returns {string} */
export const variantesRespuesta = v => (v && typeof v === 'object' && !Array.isArray(v)
  ? Object.entries(v).filter(([, x]) => typeof x === 'string').map(([k, x]) => `${k}: ${x}`).join(' · ') : '');

/**
 * Los datos de envío de una respuesta que acepta, como los muestra el diálogo "Formulario" de la campaña:
 * [etiqueta, valor], sin los vacíos. La comuna va con su región; la nota, solo en las respuestas de antes de S95.
 * @param {EnvioFormulario & {nota?: string|null} | null | undefined} r
 * @returns {[string, string][]}
 */
export const datosEnvio = r => {
  if (!r?.acepta) return [];
  const comuna = [r.comuna, r.region].filter(Boolean).join(', ');
  return /** @type {[string, string][]} */ ([['Nombre', r.nombre || ''], ['Dirección', direccionEnvio(r)],
    ['Comuna', comuna], ['Teléfono', r.telefono || ''], ['Referencia', r.referencia || ''],
    ['Variante', variantesRespuesta(r.variantes)], ['Talla o nota', r.nota || '']]).filter(([, v]) => v);
};

/**
 * La última respuesta de cada persona (las de una persona fundida, juntas por `claveDe`), solo si aceptó. En el
 * orden de quien respondió último.
 * @template {EnvioFormulario} T
 * @param {readonly T[]} respuestas @param {(personaId: string) => string} claveDe
 * @returns {T[]}
 */
export const ultimasAceptadas = (respuestas, claveDe) => {
  /** @type {Map<string, T>} */ const ultima = new Map();
  const despues = (/** @type {T} */ a, /** @type {T} */ b) =>
    String(a.created_at) > String(b.created_at) || (a.created_at === b.created_at && (a.id ?? 0) > (b.id ?? 0));
  for (const r of respuestas) {
    const k = claveDe(String(r.persona_id));
    const antes = ultima.get(k);
    if (!antes || despues(r, antes)) ultima.set(k, r);
  }
  return [...ultima.values()].filter(r => r.acepta).sort((a, b) => (despues(a, b) ? -1 : 1));
};

/** Las columnas del Excel "Descargar envíos". */
export const ENCABEZADO_ENVIOS = Object.freeze(['Creador', 'Nombre', 'Dirección', 'Comuna', 'Región', 'Teléfono',
  'Variante', 'Referencia']);

/**
 * Las filas del Excel de envíos (lo que recibe write-excel-file): la cabecera en negrita y una fila por creador que
 * aceptó. Solo lo que necesita el courier: nunca el RUT ni el correo.
 * @param {readonly EnvioFormulario[]} envios
 * @param {{usuarioDe: (personaId: string) => string}} o
 * @returns {{value: string, fontWeight?: 'bold'}[][]}
 */
export const filasEnvios = (envios, { usuarioDe }) => [
  ENCABEZADO_ENVIOS.map(value => ({ value, fontWeight: /** @type {'bold'} */ ('bold') })),
  ...envios.map(r => [
    usuarioDe(String(r.persona_id)) ? `@${usuarioDe(String(r.persona_id))}` : '', r.nombre || '', direccionEnvio(r),
    r.comuna || '', r.region || '', r.telefono || '', variantesRespuesta(r.variantes), r.referencia || '',
  ].map(value => ({ value }))),
];

const DIA = 86400000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// Minutos que la hora de Santiago va detrás de UTC en ese instante (180 en verano, 240 en invierno).
const desfaseChile = instante => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Santiago', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(instante).map(x => [x.type, x.value]));
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return Math.round((instante.getTime() - local) / 60000);
};

/**
 * Cuándo vence el enlace del formulario de una campaña: al terminar el día de fin (hora de Chile). Sin fecha de
 * fin, o si ya pasó, a los 30 días. Nunca más de 90 días (S64: crear_enlace_publico no da más).
 * @param {string|null|undefined} hasta fecha ISO (AAAA-MM-DD) del fin de la campaña
 * @param {Date} ahora
 * @returns {string} fecha ISO
 */
export const venceFormulario = (hasta, ahora) => {
  const treinta = new Date(ahora.getTime() + 30 * DIA);
  if (typeof hasta !== 'string' || !ISO.test(hasta)) return treinta.toISOString();
  const [a, m, d] = hasta.split('-').map(Number);
  const medianocheUTC = Date.UTC(a, m - 1, d + 1);
  if (Number.isNaN(medianocheUTC)) return treinta.toISOString();
  const fin = new Date(medianocheUTC + desfaseChile(new Date(medianocheUTC)) * 60000);
  if (fin.getTime() <= ahora.getTime()) return treinta.toISOString();
  const tope = ahora.getTime() + 90 * DIA;
  return new Date(Math.min(fin.getTime(), tope)).toISOString();
};

/**
 * La respuesta del creador, tal como la deja enviar_formulario en campana_creadores.extra.formulario
 * (`{respuesta: 'si'|'no', en}`), o null si no respondió. Sin datos personales: esos están en respuestas_formulario.
 * @param {{formulario?: {respuesta?: unknown, en?: unknown}} | null | undefined} h la participación (p.hist)
 * @returns {{acepta: boolean, en: string|null} | null}
 */
export const respuestaFormulario = h => {
  const f = h?.formulario;
  if (!f || (f.respuesta !== 'si' && f.respuesta !== 'no')) return null;
  return { acepta: f.respuesta === 'si', en: typeof f.en === 'string' ? f.en : null };
};

/** "Respondió: acepta" / "Respondió: no acepta" / ''. @param {{acepta: boolean} | null} r */
export const textoRespuesta = r => !r ? '' : r.acepta ? 'Respondió: acepta' : 'Respondió: no acepta';

/**
 * Qué pasó con un envío según lo que devuelve enviar_formulario.
 * @param {{ok?: unknown, motivo?: unknown} | null | undefined} r
 * @returns {'ok'|'enlace'|'datos'|'consentimiento'|'error'}
 */
export const motivoEnvio = r => {
  if (r?.ok === true) return 'ok';
  const m = r?.motivo;
  return m === 'enlace' || m === 'datos' || m === 'consentimiento' ? m : 'error';
};

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre',
  'noviembre', 'diciembre'];
const partes = iso => {
  if (typeof iso !== 'string' || !ISO.test(iso)) return null;
  const [a, m, d] = iso.split('-').map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? { a, m, d } : null;
};
const dia = (f, conAnio) => `${f.d} de ${MESES[f.m - 1]}${conAnio ? ` de ${f.a}` : ''}`;

/**
 * Las fechas de la campaña en palabras: "Del 1 de noviembre al 20 de diciembre de 2026" (el año del inicio solo si
 * es otro). '' si no hay fechas.
 * @param {string|null|undefined} desde @param {string|null|undefined} hasta fechas ISO
 * @returns {string}
 */
export const periodoTexto = (desde, hasta) => {
  const a = partes(desde), b = partes(hasta);
  if (a && b) return `Del ${dia(a, a.a !== b.a)} al ${dia(b, true)}`;
  if (a) return `Desde el ${dia(a, true)}`;
  if (b) return `Hasta el ${dia(b, true)}`;
  return '';
};
