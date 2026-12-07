// Campañas: la lista (activas, finalizadas y pools) y Crear campaña, que proyecta alcance y EMV de
// los creadores elegidos y deja armado el flujo de la campaña.
// Este es el archivo de entrada de la pantalla (main.js, Creadores y la vista de la campaña importan de acá); cada
// parte vive en vistas/campanas/:
//   * lista.js: la lista de campañas;
//   * brief.js: el brief (el paso 1), su aviso y editar una campaña ya creada;
//   * invitados.js: el paso 1 en pantalla, las sugerencias y los invitados (SEL, INV) del paso 2, y el pie;
//   * pegar-lista.js: pegar una lista de cuentas;
//   * crear.js: proyectar, crear la campaña y el brief copiable.
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { irA } from '../ui/navegacion.js';
import { TRAMO_ORDEN, TRAMO_LBL } from '../calculo/personas.js';
import { P } from '../app/estado.js';
import { conPausa } from '../ui/guardado.js';
import { abrirCampanaVista } from './campana.js';
import { CREAR, avisarBrief, terminarEdicion, guardarEdicion } from './campanas/brief.js';
import { pintarSug, pintarPieCamp } from './campanas/invitados.js';
import { pegarHandles, clicEnPegaRes } from './campanas/pegar-lista.js';
import { armarProyeccion, crearCampana } from './campanas/crear.js';

export { BRIEF, editarBriefDeCampana, terminarEdicion, guardarEdicion, leerBrief } from './campanas/brief.js';
export { SEL, INV, FIL, pintarBrief, pintarSug, agregarInvitado, pintarSel } from './campanas/invitados.js';
export { proyectar, fecha, briefDeCampana, crearCampana } from './campanas/crear.js';
export { pintarCamps } from './campanas/lista.js';

// Los selectores y botones de Crear campaña y de la lista. main.js lo llama donde estaba este código.
export const montarCampanas = () => {
  $('fTramo').innerHTML = '<option value="">Todas</option>' +
    TRAMO_ORDEN.filter(k => P.some(p => p.tramo === k))
      .map(k => `<option value="${k}">${TRAMO_LBL[k]}</option>`).join('');
  $('bArmar').onclick = armarProyeccion;
  ['cPiezas','fTramo','fEr','fEstado'].forEach(id =>
    $(id).addEventListener('change', pintarSug));
  // S36: el término no puede quedar antes del inicio, y tocar cualquier campo del brief apaga el aviso
  $('cDesde').addEventListener('change', () => { $('cHasta').min = $('cDesde').value; });
  $('briefCampana').addEventListener('input', () => avisarBrief(''));
  // S37: los filtros nuevos y el buscador repintan las sugerencias (el buscador, al dejar de escribir);
  // pegar una lista (el botón, o Ctrl/⌘ + Enter en el campo) y lo que se contesta debajo
  ['fCanjeMin','fCanjeMax','fGenero','fEdadMin','fEdadMax'].forEach(id => $(id).addEventListener('change', pintarSug));
  const buscar = conPausa(pintarSug, 120);
  $('fBusca').addEventListener('input', () => buscar.programar());
  $('pegaBtn').onclick = pegarHandles;
  $('pegaIn').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); pegarHandles(); } });
  $('pegaRes').addEventListener('click', clicEnPegaRes);
  $('bCrear').onclick = crearCampana;
  $('bNueva').onclick = () => { terminarEdicion(); irA('camp'); };
  // S68: Guardar cambios / Cancelar al editar una campaña
  $('bGuardarCamp').onclick = guardarEdicion;
  $('bCancelarEd').onclick = () => { const id = CREAR.editando?.id; terminarEdicion(); sfx('menos'); if (id) abrirCampanaVista(id); else irA('camps'); };
  $('bVolverCamps').onclick = () => { const id = CREAR.editando?.id; terminarEdicion(); if (id) abrirCampanaVista(id); else irA('camps'); };
  pintarPieCamp();
};
