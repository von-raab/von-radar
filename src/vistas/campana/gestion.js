// La vista de una campaña (vistas/campana.js): gestionarla. Archivar y desarchivar, cerrar y reabrir (con la versión
// leída y "Deshacer") y marcar una tarea a mano.
import { $ } from '../../ui/dom.js';
import { sfx } from '../../ui/sonido.js';
import { guardando } from '../../ui/guardado.js';
import { estaArchivada, queArchivar, cerradaAMano, queCerrar, sePuedeCerrar } from '../../calculo/campanas.js';
import { queTareaHecha } from '../../calculo/alertas.js';
import { todasCampanas, cpsCambiar } from '../../app/estado.js';
import { marcarPaso, editarCampana } from '../../datos/trabajo.js';
import { pasosLeidos, repintarAlertas, desmarcarTarea, pasoGuardado } from '../alertas.js';
import { avisar } from '../../ui/avisos.js';
import { textoAviso } from '../../calculo/avisos.js';
import { EN_VISTA } from './estado.js';
import { pintarCampana } from './pintar.js';

/* ---------- archivar (S68, U4) ----------
   "Archivar" abre una confirmación en la misma vista; al confirmar se guarda (archivada_en, la fecha la pone la base)
   y el aviso trae "Deshacer". Una archivada no sale en el Home, las alertas, el calendario, Clientes ni el buscador;
   la lista de Campañas la muestra con el filtro "Archivadas", y desde su vista se desarchiva. Nunca se borra. */
const enfocar = id => requestAnimationFrame(() => $(id)?.focus({ preventScroll: true }));
// Las campañas que se están archivando o desarchivando. Un segundo toque mientras se guarda no hace nada: saldría con
// la misma versión y la base diría "Alguien más editó esta campaña" (la confirmación sigue a la vista hasta repintar).
const ARCHIVANDO = new Set();
/**
 * Guarda un cambio de estado de la campaña (archivar o cerrar) con la versión leída; `ocupadas` frena el doble toque.
 * Si salió: suena `sonido`, repinta las alertas y, con la campaña a la vista, la repinta y deja el foco en `foco`.
 * @param {any} c @param {object} cambios @param {Set<string>} ocupadas @param {string} sonido @param {string} foco
 */
const guardarEstadoCampana = async (c, cambios, ocupadas, sonido, foco) => {
  if (ocupadas.has(c.id)) return false;
  ocupadas.add(c.id);
  const r = await guardando(editarCampana(c.id, cambios, c.version), 'la campaña', { id: c.id })
    .finally(() => ocupadas.delete(c.id));
  if (!r.ok) { sfx('nada'); return false; }
  cpsCambiar(r.valor);
  sfx(sonido);
  repintarAlertas();
  if (EN_VISTA.id === c.id && !$('vCampana').classList.contains('oculto')) { pintarCampana(); enfocar(foco); }
  return true;
};
/** @param {string} id @param {boolean} archivar */
const ponerArchivada = async (id, archivar) => {
  const c = todasCampanas().find(x => x.id === id); if (!c) return false;
  if (estaArchivada(c) === archivar) return true;
  return guardarEstadoCampana(c, { archivada_en: archivar ? new Date().toISOString() : null }, ARCHIVANDO,
    archivar ? 'menos' : 'mas', archivar ? 'cvDesarchivar' : 'cvArchivar');
};
/** @param {string} id @param {boolean} archivar */
export const archivarConAviso = async (id, archivar) => {
  const c = todasCampanas().find(x => x.id === id);
  if (!await ponerArchivada(id, archivar)) return;
  avisar(textoAviso(archivar ? 'archivar-campana' : 'desarchivar-campana', c?.nombre || ''),
    { que: queArchivar(c?.nombre, archivar), deshacer: () => ponerArchivada(id, !archivar) });
};
export const mostrarConfirmar = on => {
  EN_VISTA.confirmar = on;
  const conf = $('cvArchivarConf'), btn = $('cvArchivar');
  if (conf) conf.hidden = !on;
  btn?.setAttribute('aria-expanded', String(on));
  if (on) /** @type {HTMLElement | null} */ (conf?.querySelector('[data-accion="cv-archivar-si"]'))?.focus();
  else btn?.focus();
};

/* ---------- cerrar y reabrir (2026-11-18) ----------
   Una campaña armada en el Radar se cierra a mano: `extra.cerrada` en true (editarCampana lo junta con el `extra` de la
   base y exige la versión leída, como archivar). Cerrada deja de alertar (calculo/alertas.js), en el calendario se ve
   "Cerrada" y no en rojo, y en la lista de Campañas cuenta como finalizada. A diferencia de archivar, sigue en el Home,
   Clientes y Reportes. "Reabrir" la deja en false. Las del export de Lefty no: se cierran solas con sus resultados
   (`piezas`) y el importador pisa su `extra`. Se cierra desde la vista y desde la alerta "sigue sin cerrar" del Home. */
const CERRANDO = new Set();
/** @param {string} id @param {boolean} cerrar */
const ponerCerrada = async (id, cerrar) => {
  const c = todasCampanas().find(x => x.id === id);
  if (!sePuedeCerrar(c)) return false;
  if (cerradaAMano(c) === cerrar) return true;
  return guardarEstadoCampana(c, { extra: { cerrada: cerrar } }, CERRANDO, cerrar ? 'listo' : 'mas',
    cerrar ? 'cvReabrir' : 'cvCerrar');
};
/**
 * Cierra (o reabre) y avisa con "Deshacer", que hace lo contrario con la versión nueva. Devuelve si se guardó.
 * La vista de la campaña y la alerta "sigue sin cerrar" del Home (vistas/alertas.js) llaman a esta.
 * @param {string} id @param {boolean} cerrar
 */
export const cerrarCampanaConAviso = async (id, cerrar) => {
  const c = todasCampanas().find(x => x.id === id);
  if (!await ponerCerrada(id, cerrar)) return false;
  avisar(textoAviso(cerrar ? 'cerrar-campana' : 'reabrir-campana', c?.nombre || ''),
    { que: queCerrar(c?.nombre, cerrar), deshacer: () => ponerCerrada(id, !cerrar) });
  return true;
};

/* ---------- marcar una tarea ----------
   2026-11-17: marcarla como hecha trae "Deshacer" (el mismo del banner del Home: desmarcarTarea, que la vuelve a
   pendiente solo si sigue con la marca que puso la base). Desmarcarla no: volver a marcarla la firmaría quien deshace,
   a esa hora (la base pone hecho_por y hecho_at al marcar), y no quedaría como estaba (calculo/avisos.js). */
export const marcarTarea = async (caja) => {
  const id = Number(caja.dataset.pasoCv);
  const x = pasosLeidos().find(f => f.id === id); if (!x) return;
  const antes = x.hecho_at, hecho = caja.checked;
  x.hecho_at = hecho ? new Date().toISOString() : null;
  sfx(hecho ? 'listo' : 'menos');
  repintarAlertas();
  const r = await guardando(marcarPaso(id, hecho), 'la tarea', { id });
  if (r.ok) {
    pasoGuardado();
    Object.assign(pasosLeidos().find(f => f.id === id) ?? x, r.valor);   // una lectura pudo cambiar la lista
  } else x.hecho_at = antes;
  repintarAlertas();
  const hechoEn = r.ok && hecho ? r.valor?.hecho_at : null;
  if (hechoEn) avisar(textoAviso('tarea-hecha', x.paso || ''), { que: queTareaHecha(x.paso), deshacer: () => desmarcarTarea(id, hechoEn) });
};
