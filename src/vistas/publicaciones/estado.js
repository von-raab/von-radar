// Publicaciones de una campaña (vistas/publicaciones.js): lo que comparten sus partes. Las piezas leídas por campaña
// (PZ), lo que la vista de la campaña le pasa a la sección (CTX, que fija montarPublicaciones), dejar en memoria las
// piezas tal como están en la base (sincronizar) y los datos de un creador de la campaña.
import { formCalc } from '../formulas.js';
import { CFG, P, PID } from '../../app/estado.js';
import { filasActuales } from '../../datos/memoria.js';
import { piezaDe } from '../../datos/adaptador.js';

/** Las piezas leídas por campaña: {estado: 'leyendo' | 'ok' | 'error', filas}. */
export const PZ = new Map();
export const TIPO_LBL = { post: 'Publicación', reel: 'Reel', igtv: 'IGTV', story: 'Historia', video: 'Video', foto: 'Fotos', short: 'Short', link: 'Link' };

/**
 * Lo que la vista de la campaña le pasa a esta sección. `marcarPublico` y `volverEstado` reciben la campaña: lo que
 * llega tarde (la respuesta del guardado, "Deshacer") va a la campaña donde se guardó, no a la que está a la vista.
 * @type {{campana: () => any, creadores: () => {p: any, h: any}[],
 *   marcarPublico: (cid: string, pid: string) => Promise<{ok: boolean, antes?: string} | null>,
 *   volverEstado: (cid: string, pid: string, estado: string) => Promise<unknown>, repintarCifras: () => void,
 *   piezasCambiaron?: (cid: string) => void}} `piezasCambiaron` (S87): se registraron o borraron piezas de esa campaña
 */
export let CTX;
/** montarPublicaciones() deja acá lo que le pasa la vista de la campaña. @param {typeof CTX} ctx */
export const fijarCtx = ctx => { CTX = ctx; };

/** Las piezas ya leídas de una campaña (vacío mientras se leen). @param {string} cid */
export const piezasDeCampana = cid => (PZ.get(cid)?.estado === 'ok' ? PZ.get(cid).filas : []);

/**
 * Deja en memoria las piezas de la campaña tal como están en la base: en `p.top_posts` de cada creador (de ahí salen
 * las cifras de la lista de Campañas, de la vista y del panel de Clientes: cifrasDeCampana) y en las filas crudas de
 * la carga (S47: si el estado se rearma desde ellas, las piezas siguen ahí). Así nada pide recargar.
 * Una pieza que el importador trajo sin campaña y que se le asignó (S61) ya estaba en memoria con `campana_id` null:
 * sale de ahí (en las filas, por id; en `top_posts`, por el link, único por creador en la base) para no quedar doble.
 * `sueltas`: las que "Deshacer" devolvió a sin campaña, que vuelven a memoria así.
 * @param {string} cid @param {any[]} [sueltas]
 */
export const sincronizar = (cid, sueltas = []) => {
  if (PZ.get(cid)?.estado !== 'ok') return;
  const filas = [...PZ.get(cid).filas, ...sueltas];
  const ids = new Set(filas.map(f => f.id));
  const crudas = filasActuales();
  if (crudas?.piezas) crudas.piezas = [...crudas.piezas.filter(f => f.campana_id !== cid && !ids.has(f.id)), ...filas];
  const personaDeFila = f => PID.get(f.persona_id) || P.find(x => Array.isArray(x.ids) && x.ids.includes(f.persona_id));
  const links = new Map();   // persona → los links que vuelven abajo
  for (const f of filas) {
    const p = personaDeFila(f);
    if (p) links.set(p, (links.get(p) || new Set()).add(f.link));
  }
  for (const p of P) {
    const suyos = links.get(p);
    if (!p.top_posts?.some(t => t.cid === cid || suyos?.has(t.link))) continue;
    p.top_posts = p.top_posts.filter(t => t.cid !== cid && !suyos?.has(t.link));   // vuelven abajo, como están en la base
    if (!p.top_posts.length) delete p.top_posts;
  }
  for (const f of filas) {
    const p = personaDeFila(f);
    if (p) (p.top_posts ||= []).push(piezaDe(f));
  }
};
/** Tras leer o cambiar piezas: la memoria al día y las cifras de la campaña repintadas. */
export const alCambiar = (cid = CTX.campana()?.id) => { if (cid) sincronizar(cid); CTX.repintarCifras(); };

export const linkCorto = l => l.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
export const quienTxt = p => '@' + (p?.u || '—');
export const personaDe = pid => CTX.creadores().find(f => f.p.id === pid)?.p || null;
/** La fila {p, h} del creador de una pieza en la campaña a la vista (también si la pieza es de un id fundido). */
export const filaCreadorDe = pid => CTX.creadores().find(f => f.p.id === pid || (Array.isArray(f.p.ids) && f.p.ids.includes(pid))) || null;
export const seguidoresDe = (p, red) => {
  const k = (p?.cuentas || []).find(x => x.red === red);
  return Number(k?.seg) || Number(p?.seg) || null;
};
export const emvDe = imp => formCalc('emv', { impresiones: imp, emv_imp: CFG.emv_imp || 0 });
