// S101 · Los seguidores que trajo la captura automática no se pisan con un export más viejo (docs/captura-automatica.md
// §5.4). La función `captura` deja en `cuentas.extra` de dónde y de cuándo son los seguidores de la cuenta
// (`seg_fuente: 'apify'`, `seg_fecha`: el día de la lectura). Antes de planear, cada cuenta del archivo se mira contra
// la de la base:
//   * Apify con fecha POSTERIOR a los datos del archivo → `seg` y `er` quedan los de la base (y su marca). Se cuenta en
//     `respetadas`, y la persona de esa cuenta suma la diferencia (su `seg` y su `tramo`, con los cortes de tramoDe):
//     la misma regla que private.recalcular_seg_persona (personas.seg = la suma de sus cuentas).
//   * Apify del mismo día o anterior → gana el archivo, y la cuenta pasa a decir `seg_fuente: 'export'` con la fecha
//     del archivo (si no, seguiría diciendo "Apify" con la cifra del export).
//   * Ya decía "export" → conserva su fecha mientras los seguidores no cambien (reimportar lo mismo no escribe nada).
//   * Sin marca (lo de siempre) o cuenta nueva → la fila del archivo tal cual.
// Como alias.js, va como paso previo y no por `extraDelEquipo`: con esas llaves "del equipo" la base dejaría siempre su
// `seg_fuente`, y una cuenta que el export sí actualizó seguiría diciendo "Apify". Función pura: no cambia lo que recibe.
import { tramoDe } from '../src/calculo/personas.js';
import { fechaRara } from './revision.js';

const llave = (red, norm) => `${red}\u001f${norm}`;
const DIA = /^\d{4}-\d{2}-\d{2}/;
const CHILE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' });
const esObjeto = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/**
 * De cuándo son los datos del archivo: `meta.generado` (AAAA-MM-DD) o, si no viene, el día de la carga en Chile.
 * @param {any} meta @param {Date} cuando
 * @returns {string}
 */
export const fechaDeDatos = (meta, cuando) => {
  const g = typeof meta?.generado === 'string' ? meta.generado.trim() : '';
  // BUG-8: una fecha que no existe (2026-02-30) no sirve: iría a extra.seg_fecha
  if (DIA.test(g) && !fechaRara(g)) return g.slice(0, 10);
  return CHILE.format(cuando);
};

/**
 * @param {{cuentas: any[], personas: any[]}} deseadas las filas del JSON (cuentas ya con el alias resuelto)
 * @param {any[]} existentes las cuentas de la base (con `seg`, `er` y `extra`)
 * @param {string} fecha la de los datos del archivo (fechaDeDatos)
 * @returns {{cuentas: any[], personas: any[], respetadas: number}}
 */
export const respetarSeguidores = ({ cuentas, personas }, existentes, fecha) => {
  const porClave = new Map(existentes.map(e => [llave(e.red, e.usuario_norm), e]));
  const diferencia = new Map();
  let respetadas = 0;
  const nuevas = cuentas.map(fila => {
    const e = porClave.get(llave(fila.red, fila.usuario_norm));
    const x = esObjeto(e?.extra) ? e.extra : {};
    if (!e || (x.seg_fuente !== 'apify' && x.seg_fuente !== 'export')) return fila;
    const extra = esObjeto(fila.extra) ? fila.extra : {};
    if (x.seg_fuente === 'apify' && typeof x.seg_fecha === 'string' && x.seg_fecha > fecha) {
      respetadas += 1;
      const pid = String(fila.persona_id);
      diferencia.set(pid, (diferencia.get(pid) || 0) + (Number(e.seg) || 0) - (Number(fila.seg) || 0));
      return { ...fila, seg: e.seg, er: e.er ?? null, extra: { ...extra, seg_fuente: 'apify', seg_fecha: x.seg_fecha } };
    }
    const igual = x.seg_fuente === 'export' && typeof x.seg_fecha === 'string' && Number(e.seg) === Number(fila.seg);
    return { ...fila, extra: { ...extra, seg_fuente: 'export', seg_fecha: igual ? x.seg_fecha : fecha } };
  });
  const nuevasPersonas = diferencia.size ? personas.map(p => {
    if (!diferencia.has(String(p.id))) return p;
    const seg = Math.max(0, (Number(p.seg) || 0) + diferencia.get(String(p.id)));
    return { ...p, seg, tramo: tramoDe(seg) };
  }) : personas;
  return { cuentas: nuevas, personas: nuevasPersonas, respetadas };
};
