// El reporte final de una campaña (S57; carga aparte, ver vistas/cargadores.js). Se abre con "Reporte
// final" desde la vista de la campaña (campana.js) y es un documento listo para entregar: cifras (EMV, impresiones,
// alcance, ER, piezas publicadas de comprometidas, creadores activos de invitados), el brief, los 6 mejores
// contenidos con su link, EMV por creador y la tabla por creador. Lo puro está en calculo/reporte-final.js y el HTML
// en ui/reporte-final.js, los mismos que usa la página pública: las cifras son las de la vista de la campaña
// (cifrasDeCampana, con las piezas registradas en "Publicaciones").
// Salidas: Imprimir / PDF (la impresión del navegador: pantallas/reporte-final-radar.css deja solo el documento),
// Excel (y Google Sheets) y Google Slides con lo de S39 (ui/exportar-google.js), y "Compartir reporte": un enlace
// público de solo lectura /p/reporte/<token> con el componente de S53 (ui/enlace-publico.js).
import '../estilos/pantallas/reporte-final-radar.css';
import { esc } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { irA } from '../ui/navegacion.js';
import { acciones } from '../ui/acciones.js';
import { hoyISO } from '../ui/fechas.js';
import { exportarSheets, exportarSlides } from '../ui/exportar-google.js';
import { esVersionNueva, textoRecargar } from '../ui/version-nueva.js';
import { montarEnlacePublico } from '../ui/enlace-publico.js';
import { reporteHTML } from '../ui/reporte-final.js';
import { reporteFinal, piezasDeCampanaEnMemoria, docReporte, tituloArchivo } from '../calculo/reporte-final.js';
import { creadoresDeCampana } from '../calculo/seguimiento.js';
import { P, T, todasCampanas } from '../app/estado.js';
import { campanaVista } from './campana.js';

let COMPARTIR = false;      // el panel "Compartir reporte" abierto
let EXPORTANDO_RF = false;

const campanaDelReporte = () => { const id = campanaVista(); return todasCampanas().find(x => x.id === id) || null; };

/** El reporte de la campaña a la vista, con lo que hay en memoria (lo mismo que suma la vista de la campaña). */
export const reporteDeCampana = c => reporteFinal({ campana: c, creadores: creadoresDeCampana(P, c),
  piezas: piezasDeCampanaEnMemoria(P, c.id), plan: T.plan });

/** Pinta el reporte (main.js lo llama al entrar a 'repfinal'). */
export const pintarReporteFinal = () => {
  const cuerpo = $('rfCuerpo');
  const c = campanaDelReporte();
  if (!c) {
    cuerpo.innerHTML = `<p class="cv-vacia">Esa campaña ya no está en la lista.
      <button type="button" class="lnk" data-accion="rf-volver">Volver a la campaña</button></p>`;
    return;
  }
  const r = reporteDeCampana(c);
  cuerpo.innerHTML = `
    <div class="rf-acciones">
      <button type="button" class="cv-volver" data-accion="rf-volver">← ${esc(c.nombre)}</button>
      <div class="rf-acc" role="group" aria-label="Entregar el reporte">
        <button type="button" class="pbtn sec" data-accion="imprimir">Imprimir / PDF</button>
        <button type="button" class="pbtn sec" id="rfExcel" data-accion="rf-excel">Excel</button>
        <button type="button" class="pbtn sec" id="rfSlides" data-accion="rf-slides">Google Slides</button>
        <button type="button" class="pbtn" id="rfCompartirBtn" data-accion="rf-compartir" aria-expanded="${COMPARTIR}"
          aria-controls="rfCompartir">Compartir reporte</button>
      </div>
    </div>
    <p class="${esc(`rf-msg ${MSG.campana === c.id ? MSG.clase : ''}`.trim())}" id="rfMsg" role="status" aria-live="polite">${
      MSG.campana === c.id ? esc(MSG.texto) : ''}</p>
    <div id="rfCompartir"${COMPARTIR ? '' : ' hidden'}></div>
    ${reporteHTML(r, { h: 1 })}`;
  if (COMPARTIR) void montarEnlacePublico($('rfCompartir'), { tipo: 'reporte', campanaId: c.id });
};

// El último mensaje de "Excel" / "Google Slides" de la campaña a la vista. El reporte final se repinta con cualquier cambio
// en vivo de un compañero: si el mensaje solo viviera en el <p> de ese momento, se perdía ("Se descargó el Excel" vacío
// en el E2E s57 con la suite en paralelo). Se escribe en el que está y se pinta con el reporte.
const MSG = { campana: /** @type {string | null} */ (null), texto: '', clase: '' };
const mensajeRf = (texto, clase = '') => {
  MSG.campana = campanaDelReporte()?.id ?? null; MSG.texto = texto; MSG.clase = clase;
  const m = $('rfMsg'); if (m) { m.className = `rf-msg ${clase}`.trim(); m.textContent = texto; }
};

/** Excel (que Google Sheets abre tal cual) o Google Slides, con los exportadores de S39. */
const exportarReporteFinal = async (btn, que) => {
  const c = campanaDelReporte();
  if (!c || EXPORTANDO_RF) return;
  EXPORTANDO_RF = true;
  btn.disabled = true;
  mensajeRf(que === 'xlsx' ? 'Armando el Excel…' : 'Armando la presentación…');
  try {
    // el documento dice "Reporte final · <campaña>" (portada y pie); la fecha va solo en el nombre del archivo
    const doc = { ...docReporte(reporteDeCampana(c)), archivo: tituloArchivo(c.nombre, hoyISO()) };
    await (que === 'xlsx' ? exportarSheets(doc) : exportarSlides(doc));
    sfx('listo');
    mensajeRf(que === 'xlsx' ? 'Se descargó el Excel. En Google Sheets: Archivo → Abrir.'
      : 'Se descargó la presentación. En Google Slides: Archivo → Abrir.', 'ok');
  } catch (err) {
    if (esVersionNueva(err)) return mensajeRf(textoRecargar('armar el archivo'), 'error');   // S106 (R7)
    console.error('No se pudo armar el archivo del reporte', err);
    mensajeRf('No se pudo armar el archivo. Vuelve a intentarlo.', 'error');
  } finally {
    EXPORTANDO_RF = false;
    btn.disabled = false;
  }
};

/** Los clics de la vista. cargarVista lo llama una vez, al llegar el módulo. */
export const montarReporteFinal = () => {
  acciones({
    'rf-volver': () => { sfx('nav'); COMPARTIR = false; irA('campana'); },
    'rf-excel': btn => exportarReporteFinal(btn, 'xlsx'),
    'rf-slides': btn => exportarReporteFinal(btn, 'pptx'),
    'rf-compartir': btn => {
      const c = campanaDelReporte(); const panel = $('rfCompartir');
      if (!c || !panel) return;
      COMPARTIR = !COMPARTIR;
      btn.setAttribute('aria-expanded', String(COMPARTIR));
      panel.hidden = !COMPARTIR;
      sfx(COMPARTIR ? 'mas' : 'menos');
      if (COMPARTIR) void montarEnlacePublico(panel, { tipo: 'reporte', campanaId: c.id });
    },
  });
};
