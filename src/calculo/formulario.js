// S55 · El formulario para creadores (docs/PRD-v3-tipo-lefty.md §2 fila 4 y §3). Lógica pura, sin DOM ni red:
//   * los límites y la validación de cada dato de envío (los mismos que revisa la base en enviar_formulario: la
//     página avisa antes, la base es la que manda);
//   * cuándo vence el enlace del formulario (con la campaña, o 30 días);
//   * cómo se lee en el Radar la respuesta que dejó el creador en campana_creadores.extra.formulario;
//   * qué pasó con un envío, según lo que devuelve la RPC.

/** Los datos de envío, en el orden del formulario. */
export const CAMPOS_ENVIO = Object.freeze(['nombre', 'direccion', 'comuna', 'telefono', 'nota']);

/** Largo mínimo y máximo de cada campo (en caracteres, ya sin espacios a los lados). Iguales en la migración. */
export const LIMITES = Object.freeze({
  nombre: Object.freeze({ min: 2, max: 120 }),
  direccion: Object.freeze({ min: 5, max: 200 }),
  comuna: Object.freeze({ min: 2, max: 80 }),
  telefono: Object.freeze({ min: 8, max: 20 }),
  nota: Object.freeze({ min: 0, max: 300 }),
});

const VACIO = {
  nombre: 'Escribe tu nombre y apellido.',
  direccion: 'Escribe la dirección donde recibes el producto (calle y número).',
  comuna: 'Escribe tu comuna.',
  telefono: 'Escribe un teléfono de contacto para el despacho.',
};
const CORTO = {
  nombre: 'Escribe tu nombre completo.',
  direccion: 'Agrega calle y número.',
  comuna: 'Escribe el nombre completo de la comuna.',
};
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
// eslint-disable-next-line no-control-regex
const CONTROL_NOTA = /[\u0000-\u0009\u000b-\u001f\u007f]/;   // la nota admite saltos de línea
const TELEFONO = /^\+?[0-9 ()-]+$/;

/**
 * El error de un campo, o '' si está bien.
 * @param {string} campo uno de CAMPOS_ENVIO @param {unknown} valor
 * @returns {string}
 */
export const validarCampo = (campo, valor) => {
  if (!Object.hasOwn(LIMITES, campo)) return 'Campo desconocido.';
  const v = typeof valor === 'string' ? valor.trim() : '';
  const { min, max } = LIMITES[campo];
  if (!v) return campo === 'nota' ? '' : VACIO[campo];
  if (v.length > max) return `Máximo ${max} caracteres.`;
  if ((campo === 'nota' ? CONTROL_NOTA : CONTROL).test(v)) return 'Tiene caracteres que no se pueden guardar.';
  if (campo === 'telefono') {
    const digitos = v.replace(/\D/g, '').length;
    if (!TELEFONO.test(v) || digitos < 8 || digitos > 15) return 'Usa solo números (puede llevar + y espacios), al menos 8 dígitos.';
    return '';
  }
  if (v.length < min) return CORTO[campo] || `Mínimo ${min} caracteres.`;
  return '';
};

/**
 * Valida todos los datos de envío. `datos` trae solo los campos del formulario, recortados (la nota vacía, null).
 * @param {Record<string, unknown>} entrada
 * @returns {{ok: boolean, errores: Record<string, string>, datos: Record<string, string|null>}}
 */
export const validarEnvio = entrada => {
  /** @type {Record<string, string>} */ const errores = {};
  /** @type {Record<string, string|null>} */ const datos = {};
  for (const c of CAMPOS_ENVIO) {
    const v = entrada?.[c];
    const e = validarCampo(c, v);
    if (e) errores[c] = e;
    const limpio = typeof v === 'string' ? v.trim() : '';
    datos[c] = limpio || (c === 'nota' ? null : '');
  }
  return { ok: !Object.keys(errores).length, errores, datos };
};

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
