// "Publicaciones" de una campaña (S56): la sección de la vista tipo Lefty (vistas/campana.js) donde el
// equipo registra lo que publicó cada creador.
//   * Pegar uno o varios links → se reconoce la red y, si el link lo trae, el usuario (calculo/links.js); cada link
//     va a un creador de la campaña (calculo/piezas.js: candidatosPieza; en Instagram se elige, con el único
//     candidato preseleccionado) → Guardar crea las filas de `piezas` con la campaña (datos/piezas.js).
//   * La primera pieza de un creador lo deja en "Publicó" (el mismo guardado del estado que la tabla de creadores).
//   * La tabla de piezas con sus cifras editables en línea (ER y EMV se recalculan: el EMV con la fórmula del
//     equipo) e "Importar CSV" (o .xlsx) con link, impresiones, alcance, likes, comentarios, compartidos.
//   * Las cifras de la campaña suman estas piezas (cifrasConPiezas).
// Sin la captura automática encendida no se llama a nada externo: las cifras se escriben a mano o se importan.
//   * S99: con la captura automática configurada (APIFY_TOKEN en Supabase) y encendida, "Actualizar cifras" le pide a
//     la función `captura` las cifras de las piezas de la campaña (datos/captura.js), espera sus filas de `capturas` en
//     vivo, relee las piezas y dice cuánto costó, con un solo "Deshacer". Sin token, el botón no existe. Cada pieza dice
//     de dónde y de cuándo es su cifra (calculo/captura.js: origenCifra).
//   * S109: si el pedido se corta (60 s) no se ofrece reintentarlo: "Las cifras pueden estar en camino" y se mira si su
//     corrida ya existe (capturasEnCurso); si no hay ninguna, el pedido no llegó y el botón vuelve.
// Este es el archivo de entrada de la sección (la vista de la campaña, el cruce y el plan importan de acá); cada parte
// vive en vistas/publicaciones/:
//   * estado.js: las piezas leídas (PZ), lo que pasa la vista de la campaña (CTX) y la memoria al día;
//   * tabla.js: la tabla de piezas, lo resaltado por el cruce y leer las piezas;
//   * pegar.js: pegar links y guardarlos;
//   * cifras.js: editar una cifra, borrar una pieza e importar cifras (CSV o Excel);
//   * actualizar-cifras.js: "Actualizar cifras" con la captura automática (S99).
import { esc } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { acciones } from '../ui/acciones.js';
import { estadoCaptura, estadoCapturaGuardado } from '../datos/captura.js';
import { capturaCampanaHTML } from './captura-campana.js';
import { PZ, fijarCtx, CTX, piezasDeCampana } from './publicaciones/estado.js';
import { leer, tablaHTML, repintarTabla, repintarTablaSiNoSeEdita } from './publicaciones/tabla.js';
import { pegadoDe, reconocer, prevHTML, guardarPegado } from './publicaciones/pegar.js';
import { editarCifra, borrar, importar, resCsvDe } from './publicaciones/cifras.js';
import { notaCsv, capturaHTML, repintarCaptura, pedirCifras } from './publicaciones/actualizar-cifras.js';

export { piezasDeCampana } from './publicaciones/estado.js';
export { resaltarPiezas, releerPiezas } from './publicaciones/tabla.js';

/** La sección entera (vistas/campana.js la pinta en la vista de la campaña). */
export const publicacionesHTML = () => {
  const c = CTX.campana(); if (!c) return '';
  if (!PZ.has(c.id)) leer(c.id);
  const n = piezasDeCampana(c.id).length;
  // S99: el estado de la captura se pregunta una vez (queda 10 min); cuando llega, se pinta el botón si corresponde y,
  // si cambió (de no configurada a configurada), la tabla con el origen de cada cifra
  const antes = !!estadoCapturaGuardado()?.configurado;
  estadoCaptura().then(e => {
    if (CTX.campana()?.id !== c.id) return;
    repintarCaptura();
    if (!!e?.configurado !== antes) repintarTablaSiNoSeEdita();
  }, () => {});
  return `<div class="cv-bcab"><h2 id="cvPubTit">Publicaciones</h2><span id="cvPubN">${n} ${n === 1 ? 'registrada' : 'registradas'}</span></div>
    <div class="cv-pz-pegar">
      <label for="cvLinks">Pega uno o varios links de lo que publicaron (Instagram, TikTok, YouTube u otros)</label>
      <textarea id="cvLinks" rows="2" spellcheck="false" placeholder="https://www.tiktok.com/@usuario/video/…">${esc(pegadoDe(c.id).texto)}</textarea>
      <div id="cvPrev" aria-live="polite">${prevHTML()}</div>
    </div>
    <div class="cv-pz-csv">
      <label class="pbtn sec" for="cvCsv">Importar cifras (CSV o Excel)</label>
      <input type="file" id="cvCsv" class="cv-sr" accept=".csv,.txt,.xlsx,text/csv">
      <span id="cvCsvNota">${notaCsv()}</span>
    </div>
    <div class="cv-pz-auto" id="cvPzAuto">${capturaHTML(c)}</div>
    <div id="cvCapCampana">${capturaCampanaHTML(c)}</div>
    <p class="cv-pz-res" id="cvCsvRes" role="status">${esc(resCsvDe(c.id))}</p>
    <div id="cvPzTabla">${tablaHTML()}</div>`;
};

/** Los clics y cambios de la sección. vistas/campana.js lo llama en su montarCampana(). */
export const montarPublicaciones = ctx => {
  fijarCtx(ctx);
  let espera = 0;
  acciones({
    'cv-pz-guardar': () => guardarPegado(),
    'cv-pz-borrar': el => borrar(Number(el.dataset.id)),
    'cv-pz-reintentar': () => { const c = CTX.campana(); if (c) { leer(c.id); repintarTabla(); } },
    'cv-pz-actualizar': () => pedirCifras(CTX.campana()?.id),
  });
  const vista = $('vCampana');
  vista.addEventListener('input', e => {
    const t = e.target;
    if (!(t instanceof HTMLTextAreaElement) || t.id !== 'cvLinks') return;
    clearTimeout(espera);
    espera = window.setTimeout(() => reconocer(t.value), 120);
  });
  vista.addEventListener('change', e => {
    const t = e.target;
    if (t instanceof HTMLSelectElement && t.matches('select[data-prev-i]')) {
      const c = CTX.campana(); if (!c) return;
      const x = pegadoDe(c.id).links[Number(t.dataset.prevI)]; if (!x) return;
      x.elegido = t.value || null;
      const foco = t.dataset.prevI;
      $('cvPrev').innerHTML = prevHTML();
      /** @type {HTMLElement | null} */ ($('cvPrev').querySelector(`[data-prev-i="${foco}"]`))?.focus();
    } else if (t instanceof HTMLInputElement && t.matches('input[data-pz-id]')) editarCifra(t);
    else if (t instanceof HTMLInputElement && t.id === 'cvCsv' && t.files?.[0]) {
      const f = t.files[0]; t.value = '';
      importar(f);
    }
  });
  // Enter en una cifra la guarda (como salir del campo)
  vista.addEventListener('keydown', e => {
    const t = e.target;
    if (e.key === 'Enter' && t instanceof HTMLInputElement && t.matches('input[data-pz-id]')) t.blur();
  });
};
