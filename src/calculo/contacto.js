// Los datos de contacto de un creador (la fila de `contactos` y su `extra`, en `p.contacto`): qué campos hay, cómo se
// llaman y cuáles hacen falta para enviarle producto. Desde el 2026-11-17, con solo B, la ficha de B muestra lo mismo
// que mostraba A en Contacto (RUT, dirección y los demás): acá se decide qué va en "Ficha de envío" y qué en "Más
// datos". Lo pinta ui/contacto.js; A sigue con su contactoHTML (vistas/ficha.js), con los mismos campos.
import { rutValido } from './rut.js';

/** @typedef {[string, string, string]} Campo [clave, rótulo, tipo: t | rut | tel | mail | url | clp] */
/** @typedef {{k: string, lbl: string, tipo: string, valor: any}} Fila */

/** Todos los campos de contacto que muestra la ficha, en orden. @type {Campo[]} */
export const CONT_CAMPOS = [
  ['nombre_ficha','Nombre para la ficha', 't'],
  ['rut',         'RUT',                  'rut'],
  ['telefono',    'Teléfono',             'tel'],
  ['email',       'Email',                'mail'],
  ['direccion',   'Dirección',            't'],
  ['depto',       'Depto / casa',         't'],
  ['comuna',      'Comuna',               't'],
  ['ciudad',      'Ciudad',               't'],
  ['region',      'Región',               't'],
  ['cp',          'Código postal',        't'],
  ['pais',        'País',                 't'],
  ['website',     'Sitio o link extra',   'url'],
  ['nicho',       'Nicho declarado',      't'],
  ['tarifa',      'Tarifa base declarada','clp'],
  ['agente',      'Agente',               't'],
  ['agente_email','Email del agente',     'mail'],
  ['agente_tel',  'Teléfono del agente',  'tel'],
  ['origen',      'De qué lista salió',   't'],
  ['nota_equipo', 'Nota del equipo',      't'],
  ['filtrado',    'Filtro de la agencia',  't'],
  ['quiere_regalo','Quiere regalo',        't'],
  ['cumple_requisitos','Cumple requisitos de envío', 't'],
  ['estado',      'Estado de la automatización', 't'],
  ['comentario',  'Comentario del scouting','t'],
];
/** Lo que hace falta para enviar producto (la regla de siempre de A). */
export const CONT_ENVIO = ['nombre_ficha', 'rut', 'telefono', 'direccion', 'comuna', 'ciudad'];
/** La "Ficha de envío" de B, en orden; RUT, dirección, comuna y ciudad van siempre (con raya si faltan). */
const ENVIO = ['nombre_ficha', 'rut', 'direccion', 'depto', 'comuna', 'ciudad', 'region', 'cp', 'pais'];
const ENVIO_SIEMPRE = ['rut', 'direccion', 'comuna', 'ciudad'];
/** El celular y el mail ya van entre los cinco de arriba (S35). */
const EN_LOS_CINCO = ['telefono', 'email'];
/** Cómo se nombra cada dato que falta, con las palabras de la ficha de B. */
const FALTA = { nombre_ficha: 'nombre para la ficha', rut: 'RUT', telefono: 'celular', direccion: 'dirección',
  comuna: 'comuna', ciudad: 'ciudad' };

const hay = (/** @type {any} */ v) => v != null && String(v).trim() !== '';
/** S86: cómo se llama un campo en la ficha de B cuando no es como en A. Las notas del equipo van al Historial: la que
 * trae la planilla importada (`nota_equipo`, la escribe el importador) es "Nota de la planilla". */
const ROTULO_B = /** @type {Record<string, string>} */ ({ nota_equipo: 'Nota de la planilla' });

/**
 * La ficha de contacto de B a partir de `p.contacto`. `nombre` (el de la persona) cuenta como nombre para la ficha, y
 * `comuna` (la de la persona) sirve si el contacto no trae la suya. No cambia lo que recibe.
 * @param {Record<string, any>} contacto
 * @param {{nombre?: string | null, comuna?: string | null}} [persona]
 * @returns {{envio: Fila[], otros: Fila[], faltan: string[]}}
 */
export const fichaContacto = (contacto, { nombre = null, comuna = null } = {}) => {
  const c = { ...(contacto || {}) };
  if (!hay(c.comuna) && hay(comuna)) c.comuna = comuna;
  const fila = (/** @type {string} */ k) => {
    const [, lbl, tipo] = /** @type {Campo} */ (CONT_CAMPOS.find(x => x[0] === k));
    return { k, lbl: ROTULO_B[k] || lbl, tipo, valor: hay(c[k]) ? c[k] : null };
  };
  const envio = ENVIO.filter(k => ENVIO_SIEMPRE.includes(k) || (hay(c[k]) && !(k === 'nombre_ficha' && c[k] === nombre)))
    .map(fila);
  const otros = CONT_CAMPOS.filter(([k]) => !ENVIO.includes(k) && !EN_LOS_CINCO.includes(k) && hay(c[k])).map(([k]) => fila(k));
  const faltan = CONT_ENVIO.filter(k => !(hay(c[k]) || (k === 'nombre_ficha' && hay(nombre))));
  return { envio, otros, faltan };
};

/**
 * ¿El RUT valida? Lo que diga la base (`rut_ok`, del importador o del editor) manda; si no lo dice, el dígito verificador.
 * @param {string} rut
 * @param {boolean | null} [rutOk]
 * @returns {'valido' | 'invalido'}
 */
export const estadoRut = (rut, rutOk) => {
  if (rutOk === true) return 'valido';
  if (rutOk === false) return 'invalido';
  return rutValido(String(rut ?? '')) ? 'valido' : 'invalido';
};

/**
 * Lo que falta para enviar, dicho para la persona: "RUT, celular y dirección".
 * @param {string[]} faltan claves de CONT_ENVIO
 */
export const faltaTexto = faltan => {
  const t = faltan.map(k => FALTA[/** @type {keyof typeof FALTA} */ (k)] || k);
  return t.length > 1 ? `${t.slice(0, -1).join(', ')} y ${t.at(-1)}` : (t[0] || '');
};

/**
 * Mejoras después de la v4 (contactos a pedido): Auditoría y Kal.AI cuentan con la base cuántos tienen un dato de
 * contacto (datos/contactos.js, contarConDato), pero lo que el equipo editó vive en `ediciones`, no en `contactos`.
 * Por cada campo: los ids de las personas que lo tienen editado (todos los de una fundida), que la base no cuenta, y
 * cuántas son, que se suman. Una edición de alguien que no está en P no cuenta.
 * @param {{id: string, fundida?: number, ids?: string[]}[]} personas P
 * @param {Record<string, Record<string, any>>} ediciones las vigentes, por id de persona (T.ediciones)
 * @param {string[]} campos
 * @returns {Record<string, {fuera: string[], suman: number}>}
 */
export const editadosCon = (personas, ediciones, campos) => Object.fromEntries(campos.map(campo => {
  const con = personas.filter(p => { const v = ediciones?.[p.id]?.[campo]; return v !== null && v !== undefined && v !== ''; });
  return [campo, { fuera: con.flatMap(p => ((p.fundida ?? 0) > 1 && Array.isArray(p.ids) ? p.ids : [p.id])), suman: con.length }];
}));
