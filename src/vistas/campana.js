// La vista de una campaña, tipo Lefty (S38). Reemplaza al tablero de "Poner en marcha":
//   * al apretar Crear campaña, "Armando tu campaña…" (ponerEnMarcha) mientras se guarda de verdad la campaña,
//     sus invitados y sus tareas a mano, y después esta vista;
//   * también se abre desde la lista de Campañas (abrirCampanaVista).
// Arriba la cabecera (nombre, cliente, fechas, plataformas, formatos, keywords), las cifras (invitados,
// aceptaron, publicaron, piezas, alcance, EMV), la tabla de creadores con su estado editable (invitado, aceptó,
// publicó y, desde el 2026-11-17, no aceptó: campana_creadores.extra.estado, guardado con datos/trabajo.js) y las
// tareas a mano con fecha (campana_pasos, las mismas que alerta S32). Quien no aceptó queda en la tabla como
// historial pero no cuenta como invitado (las cifras dicen "N no aceptaron"); en una campaña armada en el Radar, cada
// fila trae "Quitar" (para quien se agregó por error: confirmación en la tabla y Deshacer). Los creadores salen del historial de cada persona (p.hist, como lo
// deja el adaptador); lo puro está en calculo/seguimiento.js. Desde S87, entre los creadores y las publicaciones,
// "Piezas comprometidas" (vistas/plan.js).
// S84: la tabla lleva casillas y la barra de los elegidos (Cambiar estado a…, Asignar a…, Quitar de la campaña, Copiar
// cuentas), la columna Responsable con su selector por fila y "Solo los míos": todo eso está en campana-lote.js.
// S93: el selector Tabla | Tablero (se recuerda por aparato) cambia la tabla por el tablero (vistas/tablero.js): una
// columna por estado; mover una tarjeta usa el mismo guardado que el selector de estado de la tabla (ponerEstado).
// Este es el archivo de entrada de la vista (main.js, el Home, las alertas y las demás vistas importan de acá); cada
// parte vive en vistas/campana/:
//   * estado.js: la campaña a la vista y lo que tiene abierto (EN_VISTA), sus creadores y las cuentas para Lefty;
//   * pintar.js: pintar la vista entera y repintar sus cifras;
//   * acciones-creadores.js: cambiar el estado de un creador y quitarlo de la campaña;
//   * gestion.js: archivar, cerrar y reabrir, y marcar una tarea;
//   * armando.js: "Armando tu campaña…" (ponerEnMarcha), mientras Crear campaña guarda.
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { irA } from '../ui/navegacion.js';
import { acciones } from '../ui/acciones.js';
import { hoyISO } from '../ui/fechas.js';
import { copiarBtn } from '../ui/copiar.js';
import { T, todasCampanas } from '../app/estado.js';
import { avisar } from '../ui/avisos.js';
import { montarPublicaciones, releerPiezas } from './publicaciones.js';
import { montarHistoriasCapturadas, releerHistorias } from './historias-capturadas.js';
import { montarCapturaCampana, releerGastoCampana } from './captura-campana.js';
import { abrirFormularioCreador, montarFormularioCreador } from './formulario-creador.js';
import { briefDeCampana, editarBriefDeCampana } from './campanas.js';
import { armarEnCampana } from './creadores.js';
import { descargarEnvios } from './envios.js';
import { montarPlan, releerPlan, cerrarPlan } from './plan.js';
import { montarCruce } from './cruce.js';
import { enfocarNota } from './historial.js';
import { anotarReciente } from './favoritos.js';
import { montarLoteCampana, filasVisibles, limpiarLote, moverLote, elegidosLote, equipoLote } from './campana-lote.js';
import { montarTablero, limpiarTablero } from './tablero.js';
import { EN_VISTA, creadoresDe, campanaPorId, campanaActual, GUARDANDO, claveFila, cuentasLefty } from './campana/estado.js';
import { pintarCampana, tareasHTML, repintarCifras } from './campana/pintar.js';
import { cambiarEstado, estadoConAviso, ponerEstado, mostrarQuitar, quitarDeCampana } from './campana/acciones-creadores.js';
import { archivarConAviso, mostrarConfirmar, cerrarCampanaConAviso, marcarTarea } from './campana/gestion.js';

export { pintarCampana } from './campana/pintar.js';
export { cerrarCampanaConAviso } from './campana/gestion.js';
export { ponerEnMarcha } from './campana/armando.js';

/** S47: el id de la campaña a la vista (o null). */
export const campanaVista = () => EN_VISTA.id;

/** Abre la vista de una campaña. `aviso`: lo que no quedó guardado al ponerla en marcha. */
export const abrirCampanaVista = async (id, aviso = '') => {
  if (EN_VISTA.id !== id) { cerrarPlan(); limpiarLote(); limpiarTablero(); }   // S84: otra campaña, sin elegidos ni "Solo los míos"
  EN_VISTA.id = id; EN_VISTA.aviso = aviso; EN_VISTA.confirmar = false; EN_VISTA.quitar = null;
  releerPiezas(id);
  releerHistorias(id);   // S100
  releerGastoCampana(id);   // S102: lo gastado este mes en captura (solo admin)
  await irA('campana');
  anotarReciente({ tipo: 'campana', id });   // S91: para ⌘K (Recientes)
  $('cvTit')?.focus({ preventScroll: true });
};

/**
 * S40: el Home ("Tus campañas"), el banner de alertas y el calendario abren la vista de la campaña, igual que la lista
 * de Campañas. Solo si es una campaña (un pool no tiene vista): devuelve false si no la abrió, y quien
 * llama sigue como antes (la lista de Campañas con esa campaña a la vista).
 * @param {string} id
 */
export const abrirSiTieneVista = async id => {
  const c = todasCampanas().find(x => x.id === id);
  if (!c || c.tipo !== 'campana') return false;
  await abrirCampanaVista(id);
  return true;
};

/** Los clics y cambios de la vista. main.js lo llama al arrancar. */
export const montarCampana = () => {
  // S56: la sección Publicaciones; registrar la primera pieza de un creador lo deja en "Publicó"
  montarPublicaciones({
    campana: campanaActual,
    creadores: () => { const c = campanaActual(); return c ? creadoresDe(c) : []; },
    // la campaña donde se guardaron las piezas, que puede no ser la que está a la vista cuando contesta la base
    marcarPublico: async (cid, pid) => { const c = campanaPorId(cid); return c ? ponerEstado(c, pid, 'publico') : null; },
    volverEstado: async (cid, pid, estado) => { const c = campanaPorId(cid); return c ? ponerEstado(c, pid, estado) : null; },
    repintarCifras,
    // S87: la base deja publicada (o de vuelta pendiente) la pieza comprometida de una publicación registrada o borrada
    piezasCambiaron: cid => { void releerPlan(cid); },
  });
  // S87: las piezas comprometidas con fecha
  montarPlan({
    campana: campanaActual,
    creadores: () => { const c = campanaActual(); return c ? creadoresDe(c) : []; },
    repintarCifras,
  });
  // S94: de qué fecha son las cifras, lo que dejó el cruce y "Revisar publicaciones"
  montarCruce({ campana: campanaActual });
  // S100: las historias de Instagram que guardó la captura automática
  montarHistoriasCapturadas({
    campana: campanaActual,
    creadores: () => { const c = campanaActual(); return c ? creadoresDe(c) : []; },
  });
  // S102: lo gastado en captura y el tope propio de la campaña (solo admin)
  montarCapturaCampana({ campana: campanaActual });
  montarFormularioCreador();
  // S84: las casillas, la barra de los elegidos, el responsable de cada fila y "Solo los míos"
  const enVista = () => !$('vCampana').classList.contains('oculto');
  const lote = montarLoteCampana({
    campana: campanaActual, creadores: creadoresDe, visible: enVista,
    repintar: () => { if (enVista()) pintarCampana(); },
  }, { contenedor: $('cvCuerpo'), barra: $('cvLoteBarra') });
  // S93: el tablero (después del lote: sus teclas van en captura, antes que las de la selección)
  montarTablero({
    campana: campanaActual, filas: c => filasVisibles(c), plan: () => T.plan || [], hoy: hoyISO,
    ocupado: pid => GUARDANDO.has(claveFila(EN_VISTA.id, pid)), elegidos: elegidosLote, equipo: equipoLote,
    moverUno: (c, pid, estado, texto) => estadoConAviso(c, pid, estado, texto),
    moverVarios: (c, ids, estado) => moverLote(c, ids, estado),
    visible: enVista, repintar: () => { if (enVista()) pintarCampana(); },
  }, $('cvCuerpo'));
  acciones({
    'cv-ver-todos': () => { sfx('click'); lote.verTodos(); },
    'cv-form': el => {
      const c = campanaActual(); const f = c && creadoresDe(c).find(x => x.p.id === el.dataset.id);
      if (f) void abrirFormularioCreador(c, f.p);
    },
    'cv-volver': () => { sfx('nav'); irA('camps'); },
    'cv-reporte': () => { sfx('nav'); irA('repfinal'); },   // S57: vistas/reporte-final.js (carga aparte)
    'cv-cuentas': el => { const c = campanaActual(); if (c) copiarBtn(el, () => cuentasLefty(c).join('\n'), { ok: 'Copiadas', ms: 1700 }); },
    // S68 (U6): el brief se arma desde la campaña guardada cada vez: está también después de recargar
    // S86: "Historial (12)" de la cabecera baja a la sección, con el foco en la nota
    'cv-historial': () => { sfx('tick'); enfocarNota($('cvHist')); },
    'cv-brief': el => { const c = campanaActual(); if (c) copiarBtn(el, () => briefDeCampana(c), { ok: 'Brief copiado', ms: 1700 }); },
    // S95: el Excel para el courier (vistas/envios.js); un doble toque no lo baja dos veces
    'cv-envios': async el => {
      const c = campanaActual();
      if (!c || el.getAttribute('aria-busy') === 'true') return;
      el.setAttribute('aria-busy', 'true');
      const r = await descargarEnvios(c);
      el.removeAttribute('aria-busy');
      sfx(r.ok ? 'listo' : 'nada');
      avisar(r.texto);
    },
    'cv-editar': () => { const c = campanaActual(); if (c) void editarBriefDeCampana(c); },
    'cv-agregar': () => { const c = campanaActual(); if (c) { sfx('nav'); void armarEnCampana(c.id); } },
    'cv-archivar': () => { sfx('click'); mostrarConfirmar(!EN_VISTA.confirmar); },
    'cv-archivar-no': () => { sfx('menos'); mostrarConfirmar(false); },
    'cv-archivar-si': () => { EN_VISTA.confirmar = false; if (EN_VISTA.id) void archivarConAviso(EN_VISTA.id, true); },
    'cv-desarchivar': () => { if (EN_VISTA.id) void archivarConAviso(EN_VISTA.id, false); },
    'cv-cerrar': () => { if (EN_VISTA.id) void cerrarCampanaConAviso(EN_VISTA.id, true); },
    'cv-reabrir': () => { if (EN_VISTA.id) void cerrarCampanaConAviso(EN_VISTA.id, false); },
    // 2026-11-17: quitar de la campaña
    'cv-quitar': el => { sfx('click'); mostrarQuitar(EN_VISTA.quitar === el.dataset.id ? null : el.dataset.id || null); },
    'cv-quitar-no': () => { sfx('menos'); mostrarQuitar(null); },
    'cv-quitar-si': () => { const c = campanaActual(); if (c && EN_VISTA.quitar) void quitarDeCampana(c, EN_VISTA.quitar); },
    'cv-quitar-rechazo': () => {
      const c = campanaActual(), pid = EN_VISTA.quitar; if (!c || !pid) return;
      mostrarQuitar(null);
      void estadoConAviso(c, pid, 'rechazo');
    },
  });
  // Escape cierra la confirmación de Archivar o la de Quitar
  $('vCampana').addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (EN_VISTA.quitar) { e.preventDefault(); mostrarQuitar(null); }
    else if (EN_VISTA.confirmar) { e.preventDefault(); mostrarConfirmar(false); }
  });
  $('vCampana').addEventListener('change', e => {
    const t = e.target;
    if (!(t instanceof HTMLElement)) return;
    if (t.matches('select[data-estado]')) cambiarEstado(/** @type {HTMLSelectElement} */ (t));
    else if (t.matches('input[data-paso-cv]')) marcarTarea(/** @type {HTMLInputElement} */ (t));
  });
  // las tareas cambian también desde el banner de alertas (S32) y al terminar de leerse
  document.addEventListener('radar:pasos', () => {
    if ($('vCampana').classList.contains('oculto') || !$('cvTareas')) return;
    const foco = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.pasoCv : null;
    $('cvTareas').innerHTML = tareasHTML();
    if (foco) /** @type {HTMLElement | null} */ ($('cvTareas').querySelector(`[data-paso-cv="${foco}"]`))?.focus();
  });
};
