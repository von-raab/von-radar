// S81 · "Responsables": quién está a cargo de una campaña o de una propuesta, en la vista de la campaña
// y en Scouting. Quien la creó o un admin agrega y quita personas con un selector; el resto solo ve la lista.
//
// La regla de verdad está en la base (RLS de `responsables`): acá solo se decide qué se muestra
// (calculo/responsables.js) y se guarda con datos/responsables.js. La lista del equipo se pide una vez
// (equipo_asignable) y, mientras llega, los nombres se ven como "…".
//
// Cómo se usa: un contenedor `<div class="resp" data-resp-tipo="campana|propuesta" data-resp-id="…">` con
// `responsablesHTML(tipo, id)` adentro (o `pintarResponsables(el, {tipo, id})`). `repintarResponsables()` vuelve a
// pintar todos los que haya en la página.
import { esc } from '../ui/formato.js';
import { acciones } from '../ui/acciones.js';
import { guardando } from '../ui/guardado.js';
import { avisar } from '../ui/avisos.js';
import { sfx } from '../ui/sonido.js';
import { T, YO, todasCampanas } from '../app/estado.js';
import { responsablesDe, puedeCambiarResponsables, personasACargo, porAsignar, nombreDe } from '../calculo/responsables.js';
import { leerEquipo, olvidarEquipo, agregarResponsable, quitarResponsable } from '../datos/responsables.js';

/** @type {{user_id: string, nombre: string}[] | null} */
let RESP_GENTE = null;
let respPidiendo = false, respFallo = false;

const respPedirEquipo = () => {
  if (RESP_GENTE || respPidiendo) return;
  respPidiendo = true; respFallo = false;
  leerEquipo().then(l => { RESP_GENTE = l; }, () => { respFallo = true; })
    .finally(() => { respPidiendo = false; repintarResponsables(); });
};

const respRecurso = (tipo, id) => (tipo === 'campana'
  ? todasCampanas().find(c => String(c.id) === String(id))
  : T.propuestas.find(x => String(x.id) === String(id))) || null;
const RESP_LA = { campana: 'esta campaña', propuesta: 'esta propuesta' };

/**
 * El bloque "Responsables" de una campaña o propuesta (lo de adentro del contenedor `.resp`).
 * @param {'campana' | 'propuesta'} tipo @param {any} id
 * @returns {string}
 */
export const responsablesHTML = (tipo, id) => {
  if (id == null) return '';
  respPedirEquipo();
  const recurso = respRecurso(tipo, id);
  const filas = responsablesDe(T.responsables, { [tipo]: id });
  const puede = puedeCambiarResponsables(recurso, YO);
  const gente = personasACargo(filas, RESP_GENTE || [], recurso?.created_by ?? recurso?.owner ?? null);
  const quedan = puede && RESP_GENTE ? porAsignar(RESP_GENTE, filas) : [];
  const importada = tipo === 'campana' && recurso?.origen !== 'radar';
  const nota = importada ? 'Viene del export de Lefty: la ve todo el equipo.'
    : `Solo estas personas y los admins ven y editan ${RESP_LA[tipo]}.`;
  return `
    <div class="resp-cab"><h3 class="resp-tit">Responsables</h3><span class="resp-nota">${nota}</span></div>
    <ul class="resp-lista"${RESP_GENTE ? '' : ' aria-busy="true"'}>
      ${gente.map(g => `<li class="resp-chip" data-resp-user="${esc(g.user_id)}">
        <span class="resp-nom">${RESP_GENTE ? esc(g.nombre) : '…'}</span>${g.creo ? '<span class="resp-creo">la creó</span>' : ''}
        ${puede ? `<button type="button" class="resp-quitar" data-accion="resp-quitar" data-id="${esc(g.id)}"
          aria-label="Quitar a ${RESP_GENTE ? esc(g.nombre) : 'esta persona'} de responsables">×</button>` : ''}</li>`).join('')
      || `<li class="resp-nadie">${importada ? 'Nadie asignado.' : 'Nadie a cargo todavía.'}</li>`}
    </ul>
    ${puede && quedan.length ? `<select class="resp-agregar" data-resp-agregar aria-label="Agregar un responsable a ${RESP_LA[tipo]}">
        <option value="">Agregar a alguien…</option>
        ${quedan.map(m => `<option value="${esc(m.user_id)}">${esc(m.nombre)}</option>`).join('')}
      </select>` : ''}
    ${puede && respFallo ? `<span class="resp-error" role="alert">No pudimos leer la lista del equipo.
        <button type="button" class="lnk" data-accion="resp-reintentar">Reintentar</button></span>` : ''}`;
};

/**
 * Pinta el bloque en un contenedor (o lo esconde con `null`).
 * @param {HTMLElement | null} el @param {{tipo: 'campana' | 'propuesta', id: any} | null} recurso
 */
export const pintarResponsables = (el, recurso) => {
  if (!el) return;
  const ver = !!recurso && recurso.id != null;
  el.classList.toggle('oculto', !ver);
  if (!ver) { el.innerHTML = ''; delete el.dataset.respTipo; delete el.dataset.respId; return; }
  el.classList.add('resp');
  el.dataset.respTipo = recurso.tipo; el.dataset.respId = String(recurso.id);
  el.innerHTML = responsablesHTML(recurso.tipo, recurso.id);
};

/** Vuelve a pintar todos los bloques de la página (cambió la lista, llegó el equipo o hubo un cambio en vivo). */
export const repintarResponsables = () => {
  document.querySelectorAll('.resp[data-resp-tipo]').forEach(n => {
    const el = /** @type {HTMLElement} */ (n);
    const conFoco = el.contains(document.activeElement);
    el.innerHTML = responsablesHTML(/** @type {any} */ (el.dataset.respTipo), el.dataset.respId);
    if (conFoco) /** @type {HTMLElement | null} */ (el.querySelector('[data-resp-agregar], .resp-quitar'))?.focus();
  });
};

const respDeEl = el => {
  const caja = /** @type {HTMLElement | null} */ (el.closest('.resp[data-resp-tipo]'));
  if (!caja) return null;
  const tipo = caja.dataset.respTipo, id = caja.dataset.respId;
  // el id de la propuesta es un número en la base; el de la campaña, texto
  return tipo === 'propuesta' ? { tipo, clave: { propuestaId: Number(id) } } : { tipo, clave: { campanaId: id } };
};

// La persona a cargo de esa campaña o propuesta: el registro de su falla en el indicador de guardado (agregarla y
// quitarla son el mismo).
const registro = (clave, userId) => `${clave.campanaId != null ? `c:${clave.campanaId}` : `p:${clave.propuestaId}`}|${userId}`;
const claveDeFila = fila => fila.campana_id != null ? { campanaId: fila.campana_id } : { propuestaId: fila.propuesta_id };
const respAgregar = async (clave, userId) => {
  const r = await guardando(agregarResponsable(clave, userId), 'los responsables', { id: registro(clave, userId) });
  if (r.ok && !T.responsables.some(f => f.id === r.valor.id)) T.responsables.push({ ...r.valor });
  repintarResponsables();
  return r;
};
/**
 * Los ids de responsables que se están quitando. BUG-6 (S117): con doble clic, el segundo llegaba con la fila todavía
 * en memoria, pedía borrarla de nuevo y la base (que ya no la tenía) contestaba como una falta de permiso: la barra
 * quedaba en un error falso. Mientras uno va, el otro no hace nada (como QUITANDO de la campaña).
 */
const QUITANDO_RESP = new Set();
const respQuitar = async (id, { conAviso = true } = {}) => {
  const fila = T.responsables.find(f => String(f.id) === String(id));
  if (!fila || QUITANDO_RESP.has(String(fila.id))) return false;
  const clave = claveDeFila(fila);
  QUITANDO_RESP.add(String(fila.id));
  const r = await guardando(quitarResponsable(fila.id), 'los responsables', { id: registro(clave, fila.user_id) })
    .finally(() => QUITANDO_RESP.delete(String(fila.id)));
  if (r.ok) { const i = T.responsables.indexOf(fila); if (i >= 0) T.responsables.splice(i, 1); }
  repintarResponsables();
  if (!r.ok || !conAviso) return r.ok;
  const nombre = nombreDe(RESP_GENTE || [], fila.user_id);
  avisar(`${nombre} ya no es responsable`,
    { que: `quitar a ${nombre} de responsables`, deshacer: async () => (await respAgregar(clave, fila.user_id)).ok });
  return true;
};

/** Los clics y el selector. main.js lo llama una vez al arrancar. */
export const montarResponsables = () => {
  acciones({
    'resp-quitar': el => { sfx('menos'); void respQuitar(el.dataset.id); },
    'resp-reintentar': () => { olvidarEquipo(); respPedirEquipo(); },
  });
  document.body.addEventListener('change', e => {
    const t = e.target;
    if (!(t instanceof HTMLSelectElement) || !t.matches('[data-resp-agregar]') || !t.value) return;
    const r = respDeEl(t);
    if (!r) return;
    sfx('click');
    t.disabled = true;
    const userId = t.value;
    // 2026-11-17: con "Deshacer", que lo vuelve a quitar (como "Quitar")
    void respAgregar(r.clave, userId).then(x => {
      if (!x.ok || !x.valor?.id) return;
      const nombre = nombreDe(RESP_GENTE || [], userId);
      avisar(`${nombre} es responsable`, { que: `${nombre} como responsable`,
        deshacer: () => respQuitar(x.valor.id, { conAviso: false }) });
    });
  });
};
