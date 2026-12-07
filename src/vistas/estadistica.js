// Estadística: cómo se reparte lo que la agencia midió, qué alcance prometer y si un precio conviene.
// Las variables (VARS) se ajustan a una log-normal (calculo/estadistica.js); acá están los gráficos
// SVG, el panel del "?" con la fórmula y las filas de atrás, y la pantalla (pintarEst).
//
// Este es el archivo de entrada de la vista (la cargan perezosas.js y Kal.AI): engancha la vista (montarEstadistica);
// cada parte vive en vistas/estadistica/:
//   * variables.js: el catálogo de variables (VARS) y el universo de cada una;
//   * pantalla.js: los controles de cada pregunta (EST_MODO) y pintarEst;
//   * panel.js: el panel del "?" (NFO, abrirNfo) con la fórmula y las filas de atrás.
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { TRAMO_ORDEN, TRAMO_LBL } from '../calculo/personas.js';
import { M } from '../app/estado.js';
import { prepararCamposNum } from '../ui/campos-num.js';
import { VARS, N_BASE, pintarVars } from './estadistica/variables.js';
import { EST_MODO, CTRL_HTML, aplicarModo, ponerModo, pintarEst, pintarEstPronto } from './estadistica/pantalla.js';
import { cerrarNfo } from './estadistica/panel.js';

export { Z, VARS, N_BASE, universo, invalidarUniversos } from './estadistica/variables.js';
export { pintarEst } from './estadistica/pantalla.js';
export { teoriaHTML, EST_ST, zDe, NFO, abrirNfo } from './estadistica/panel.js';

// Los controles y listeners de la vista. main.js lo llama donde estaba este código.
export const montarEstadistica = () => {
  $('eCtrl').innerHTML = CTRL_HTML;
  prepararCamposNum($('eCtrl'));   // seguidores y costo: de texto con punto de miles (revisión 2026-11-16, #6)
  $('eTramo').innerHTML = '<option value="">Todas las categorías</option>' +
    TRAMO_ORDEN.map(t => `<option value="${t}">${TRAMO_LBL[t]}</option>`).join('');
  $('ePreg').addEventListener('click', e => {
    const b = e.target.closest('[data-modo]'); if (!b) return;
    ponerModo(b.dataset.modo); aplicarModo(); sfx('tick');
    // cada pregunta arranca con la variable que le sirve
    if (EST_MODO === 'promesa' || EST_MODO === 'precio') $('eVar').value = 'imp_seg';
    else if (!VARS.base[$('eVar').value]) $('eVar').value = 'er';
    pintarEst();
  });
  $('nfow').addEventListener('click', e => { if (e.target.id === 'nfow') cerrarNfo(); });
  // Escape lo cierra desde ui/capa.js
  // S46: el clic en un "?" ([data-nfo], también en el Home) lo escucha main.js, que carga este módulo y llama a abrirNfo.
  ['eVar','eRed','eTramo','eSeg','ePz','eCosto','eConf'].forEach(id =>
    $(id).addEventListener('input', pintarEstPronto));
  pintarVars();
  aplicarModo();
  $('pieEst').innerHTML = `<b>Esta pantalla no habla de una campaña.</b> Habla de la operación
    comercial completa: todo lo que la agencia ha medido, junto. Sirve para decidir a quién
    contactar, cuánto pagar y qué esperar — antes de que exista una campaña.
    <br><b>Por qué algunas variables dicen "de las publicaciones medidas".</b>
    Casi todo sale de la base completa: engagement, seguidores, likes, audiencia — ${N_BASE.size}
    cuentas. Pero el <b>alcance y el EMV solo existen donde hubo una publicación medida</b>
    (${(M.universo||[]).length} hasta ahora), porque solo hay impresiones de las publicaciones
    que estuvieron bajo tracking. No es una decisión de diseño: es lo que hay, y ese grupo crece con
    cada export que entre.
    <br><b>Para qué sirve esta pantalla.</b> No es una evolución en el tiempo: es
    la distribución de lo que ya midió la agencia. Te dice si un número está en el centro de lo normal
    o en la cola, y con qué probabilidad.
    <br><b>El caso de uso de costo:</b> pones lo que te piden cobrar y te dice qué rendimiento hace
    falta para no perder, y qué porcentaje del universo rinde por debajo de eso. Esa es la
    probabilidad de perder plata a ese precio.`;
};
