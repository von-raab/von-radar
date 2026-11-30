// Alta y editor (vistas/alta-editor.js): la personalidad de cada creador. Las etiquetas que pone el equipo (la lista
// fija y las propias, S35), por fila de `personas` (en un creador fundido, persDe junta las de todas sus filas), con su
// aviso y su "Deshacer".
import { esc } from '../../ui/formato.js';
import { guardando } from '../../ui/guardado.js';
import { cambiarPersonalidad } from '../../datos/trabajo.js';
import { PID, T } from '../../app/estado.js';
import { render } from '../creadores.js';
import { abrir, fichaAbierta } from '../ficha.js';
import { avisar } from '../../ui/avisos.js';
import { textoAviso } from '../../calculo/avisos.js';

/* ================= PERSONALIDAD ================= */
// La personalidad no viene en ningún export: la pone el equipo, que es quien conoce al creador.
// Vive en personas.personalidad (S19): la ve todo el equipo.
export const PERS_OPC = ['Carismático','Serio','Gracioso','Elegante','Cercano','Provocador','Educativo',
  'Deportista','Familiar','Aspiracional','Auténtico','Técnico','Sofisticado','Irreverente'];
// Por fila de `personas`: en un creador fundido, cada plantilla tiene las suyas (C3, S108). persDe las junta (la del id
// de la persona primero, sin repetir) y se puede pedir con cualquiera de sus ids.
export const PERS = T.pers;
/** Los ids de la persona de `id`, el suyo primero. @param {string} id @returns {string[]} */
const persIds = id => {
  const p = PID.get(id);
  return p ? [p.id, ...(Array.isArray(p.ids) ? p.ids : []).filter(x => x !== p.id)] : [id];
};
/** Las etiquetas de una sola fila. @param {string} id @returns {string[]} */
export const persDeFila = id => PERS[id] || [];
/** Las etiquetas de la persona, de todas sus filas. @param {string} id @returns {string[]} */
export const persDe = id => {
  const ids = persIds(id);
  return ids.length === 1 ? persDeFila(ids[0]) : [...new Set(ids.flatMap(persDeFila))];
};
const persPoner = (id, l) => { if (l.length) PERS[id] = l; else delete PERS[id]; };
// S83 ("Etiquetar…" de la barra de los elegidos): las etiquetas que existen, las fijas y las que el equipo puso a mano,
// y fijar la lista de un creador como quedó en la base tras el lote.
export const persTodas = () => [...new Set([...PERS_OPC, ...Object.values(PERS).flat()])];
/** @param {string} id @param {readonly string[]} lista */
export const persFijar = (id, lista) => persPoner(id, [...lista]);
// Pone o quita UNA etiqueta. Cambia en pantalla al tiro y se guarda solo esa (bug #16: la base la agrega o la saca
// de la lista que tiene ahora, así no se borra lo que otro miembro etiquetó después de que esta pestaña cargó); al
// volver, la lista queda como quedó en la base, con lo de los demás. Si la base no lo acepta, vuelve a como estaba y
// el indicador de guardado dice por qué. Si mientras tanto hubo otro cambio en esta pestaña, ese manda. Devuelve el
// resultado del guardado. C3 (S108): en un creador fundido se escribe en UNA fila: poner, en la del id de la persona;
// quitar, en la que la tiene (y si otra fila también la tiene, se quita de esa después).
const persCambiar = (id, v, poner, vueltas = persIds(id).length) => {
  const ids = persIds(id);
  const fila = poner ? ids[0] : ids.find(i => persDeFila(i).includes(v)) ?? ids[0];
  const antes = persDeFila(fila);
  const l = poner ? (persDe(id).includes(v) ? antes : [...antes, v]) : antes.filter(x => x !== v);
  persPoner(fila, l);
  // ¿la fila sigue como la dejó este cambio? (vacía, persPoner la borra)
  const sigue = () => (l.length ? PERS[fila] === l : PERS[fila] === undefined);
  return guardando(cambiarPersonalidad(fila, v, poner), 'la personalidad', { id: `${fila}|${v}` }).then(r => {
    if (!sigue()) return r;
    if (!r.ok) { persPoner(fila, antes); render(); return r; }
    const enBase = r.valor?.[0]?.personalidad;
    if (Array.isArray(enBase) && (enBase.length !== l.length || enBase.some((x, i) => x !== l[i]))) {
      persPoner(fila, [...enBase]); persRepintar(id);
    }
    if (!poner && vueltas > 1 && persDe(id).includes(v)) return persCambiar(id, v, false, vueltas - 1);
    return r;
  });
};
export const persToggle = (id, v) => persCambiar(id, v, !persDe(id).includes(v));
// S44 (B): "Deshacer" de quitar una etiqueta la vuelve a poner (solo esa: lo que cambió mientras tanto se queda); desde
// el 2026-11-17 también al revés, el de ponerla la saca.
const persVolver = (id, v, poner) => {
  const r = persCambiar(id, v, poner);
  persRepintar(id);
  return r.then(x => { if (!x.ok) persRepintar(id); return x.ok; });
};
// El aviso de poner o quitar una etiqueta, con su "Deshacer". Los de una misma persona se reemplazan (clave): tocar
// varias etiquetas seguidas no apila avisos, y cada una igual queda en el historial de la barra.
export const persAvisar = (id, v, puso) => {
  const u = PID.get(id)?.u || '';
  avisar(textoAviso(puso ? 'poner-personalidad' : 'quitar-personalidad', v), {
    clave: 'personalidad-' + id,
    que: `etiqueta «${v}» ${puso ? 'puesta a' : 'quitada a'} @${u}`,
    deshacer: () => persVolver(id, v, !puso),
  });
};
// Las casillas a la vista (la ficha abierta se vuelve a pintar: una etiqueta propia quitada ya no tenía casilla).
const persRepintar = id => {
  render();
  if (fichaAbierta() === id) { abrir(id, { repintar: true }); return; }
  document.querySelectorAll(`[data-accion="personalidad"][data-pers="${CSS.escape(id)}"]`).forEach(el => {
    const on = persDe(id).includes(/** @type {HTMLElement} */ (el).dataset.v || '');
    el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on));
  });
};
// Una etiqueta propia del equipo (S35, el "+" de la ficha): se suma a la lista de la persona y se
// guarda igual que las demás. Repetida (sin importar mayúsculas) no se duplica. Devuelve el resultado del guardado.
export const PERS_LARGO = 30;
export const persAgregar = (id, texto) => {
  const v = String(texto ?? '').replace(/\s+/g, ' ').trim().slice(0, PERS_LARGO);
  const antes = persDe(id);
  if (!v || antes.some(x => x.toLowerCase() === v.toLowerCase())) return Promise.resolve({ ok: true, valor: antes, igual: true });
  return persCambiar(id, v, true).then(r => { if (r.ok) persAvisar(id, v, true); return r; });
};
// Las etiquetas de una persona. Editables: las de la lista fija y, con `propias` (B, S35), también las que el
// equipo le puso a mano, más el "+" que abre el campo para otra. No editables: solo las que tiene.
export const persChips = (p, editable, { propias = false } = {}) => {
  const mias = persDe(p.id);
  const lista = !editable ? mias : propias ? [...PERS_OPC, ...mias.filter(v => !PERS_OPC.includes(v))] : PERS_OPC;
  return `<div class="perschips">
  ${lista.map(v => {
    const on = mias.includes(v);
    return editable
      ? `<button class="pchip2${on ? ' on' : ''}" data-accion="personalidad" data-pers="${esc(p.id)}" data-v="${esc(v)}"
           aria-pressed="${on}">${esc(v)}</button>`
      : `<span class="pchip2 on">${esc(v)}</span>`; }).join('')}
  ${editable && propias ? `<button class="pchip2 pmas" type="button" data-accion="personalidad-mas" data-pers="${esc(p.id)}"
      aria-label="Agregar una etiqueta propia" title="Agregar una etiqueta propia">+</button>` : ''}
</div>`;
};
