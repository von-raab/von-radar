// Lo que pone el equipo a mano: la personalidad de cada creador, el alta de un creador que no está
// en ninguna planilla y el editor de la plantilla. Desde S19 todo se guarda en la base del equipo
// (datos/trabajo.js), firmado con quién lo hizo y cuándo: lo ve el resto al recargar.
// Desde S35: la ficha deja agregar una etiqueta propia de personalidad, y el editor cambia
// "Usuario que se muestra" por la lista de redes (crea o corrige `cuentas`) y ya no edita los
// seguidores ni el engagement (los trae el importador; lo editado antes se conserva).
//
// Este es el archivo de entrada de la vista (main.js y las otras vistas importan de acá): la monta
// (montarAltaEditor); cada parte vive en vistas/alta-editor/:
//   * personalidad.js: las etiquetas de personalidad (persDe, persChips, persAgregar…);
//   * alta.js: Agregar creador a mano (abrirAlta); la persona del alta es manAPersona, de calculo/alta-manual.js;
//   * ediciones.js: lo editado en memoria (EDITS, aplicarEdit), los contactos a pedido y deshacer una edición;
//   * editor.js: el editor de la plantilla (abrirEditor).
import { montarFotos } from '../ui/fotos.js';
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { acciones } from '../ui/acciones.js';
import { P } from '../app/estado.js';
import { render } from './creadores.js';
import { abrirEnHistorial } from './ficha.js';
import { cerrarDuelo } from './duelo.js';
import { persDe, persToggle, persAvisar } from './alta-editor/personalidad.js';
import { abrirAlta } from './alta-editor/alta.js';
import { aplicarEdit } from './alta-editor/ediciones.js';

export { persDe, persDeFila, persTodas, persFijar, persToggle, persAvisar, PERS_LARGO, persAgregar, persChips }
  from './alta-editor/personalidad.js';
export { abrirAlta } from './alta-editor/alta.js';
export { manAPersona } from '../calculo/alta-manual.js';
export { EDITS, aplicarEdit, estadoContacto, pedirContacto } from './alta-editor/ediciones.js';
export { abrirEditor } from './alta-editor/editor.js';

// Las altas manuales ya llegan en P desde la base (son personas con origen 'manual'); acá se aplican
// las ediciones vigentes. La regla vieja del engagement (radar_er_v2) y el paso de ids de personas
// fundidas ahora corren al importar lo de antes (calculo/trabajo.js). main.js lo monta antes que
// Crear campaña, que ya ve a P completo.
export const montarAltaEditor = () => {
  montarFotos();
  $('bAlta').onclick = () => { sfx('abrir'); abrirAlta(); };
  P.forEach(aplicarEdit);
  acciones({
    // S86: "Escribe notas en el Historial" cierra el editor y abre la ficha en el Historial, con el foco en la nota
    'ed-historial': el => { cerrarDuelo(); abrirEnHistorial(el.dataset.id); },
    // las etiquetas de personalidad de la ficha
    personalidad: el => {
      const pinta = () => { const on = persDe(el.dataset.pers).includes(el.dataset.v);
        el.classList.toggle('on', on); el.setAttribute('aria-pressed', String(on)); };
      const id = el.dataset.pers, v = el.dataset.v, antes = persDe(id), quita = antes.includes(v);
      persToggle(id, v).then(r => {
        if (!r.ok) { pinta(); return; }
        persAvisar(id, v, !quita);
      });
      pinta(); sfx('tick'); render(); },
  });
};
