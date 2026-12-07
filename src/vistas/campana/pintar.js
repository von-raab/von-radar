// La vista de una campaña (vistas/campana.js): pintarla. La cabecera con el brief y los botones, las cifras, la tabla
// de creadores (o el tablero), las piezas comprometidas, las publicaciones, las historias, las tareas a mano y el
// historial; y repintar solo las cifras cuando cambia un estado.
import { esc, nf, kf, clp, clpk, fechaTxt, erEnLinea } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { RED, logo } from '../../ui/redes.js';
import { hoyISO } from '../../ui/fechas.js';
import { ESTADOS, ESTADO_LBL, estadoDe, cifrasCampana, piezasTxt, piezasRegistradas, medidosDe, noAcepto,
  rechazosTxt, motivoNoQuitar, comprometidasPorPlan } from '../../calculo/seguimiento.js';
import { estadoPropio, ESTADO_PROPIO_LBL, estaArchivada, cerradaAMano, sePuedeCerrar } from '../../calculo/campanas.js';
import { diasEntre, enDias } from '../../calculo/alertas.js';
import { P, T } from '../../app/estado.js';
import { pasosLeidos, estadoPasos } from '../alertas.js';
import { barra, esqueleto, errorBloque } from '../../ui/esqueleto.js';
import { cifrasConPiezas } from '../../calculo/piezas.js';
import { publicacionesHTML } from '../publicaciones.js';
import { historiasCapturadasHTML } from '../historias-capturadas.js';
import { respuestaFormulario, textoRespuesta } from '../../calculo/formulario.js';
import { responsablesHTML } from '../responsables.js';
import { variantesTexto } from '../../calculo/brief.js';
import { planHTML, trasPintarPlan } from '../plan.js';
import { cruceHTML, repintarCruce } from '../cruce.js';
import { cuentasMarca } from '../../calculo/cruce.js';
import { montarHistorial, cuentaDe } from '../historial.js';
import { botonRecordar, lineasRecordatorios } from '../recordatorios.js';
import { botonFavorito } from '../favoritos.js';
import { filasVisibles, soloMiosOn, celdaSel, celdaResp, herramientasHTML, sinMiosHTML, pintarLote } from '../campana-lote.js';
import { modoActual, modoTablero, selectorModoHTML, tableroDeCampana, trasPintarTablero, pintandoCampana } from '../tablero.js';
import { EN_VISTA, creadoresDe, campanaActual, GUARDANDO, claveFila, plataformasTxt, cuentasLefty, cuentasTxt } from './estado.js';

/* ---------- pintar ---------- */
/** S61 (H-bug 10): cuántos creadores tienen publicaciones registradas que no se suman porque el export ya los midió. */
const sinSumarDe = filas => {
  const medidos = medidosDe(filas);
  return new Set(piezasRegistradas(P, EN_VISTA.id).map(t => t.persona_id).filter(id => medidos.has(id))).size;
};
const notaCifras = filas => {
  const n = sinSumarDe(filas);
  return n ? `Las publicaciones registradas de ${n === 1 ? '1 creador no se suman' : `${n} creadores no se suman`}: el export ya trae sus piezas medidas.` : '';
};

// S68: Qué sí / Qué no del brief (los ve el creador en su formulario); sin nada escrito, no se muestra
const queHTML = (titulo, l) => Array.isArray(l) && l.length
  ? `<div class="cv-que"><dt>${titulo}</dt><dd><ul>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul></dd></div>` : '';
const chips = (l, vacio) => l?.length ? l.map(x => `<span class="cv-chip">${esc(x)}</span>`).join('') : `<span class="cv-nada">${vacio}</span>`;

// S56: con las piezas registradas en "Publicaciones" sumadas (piezas, alcance y EMV), igual que cifrasDeCampana: la
// lista de Campañas y el panel de Clientes dicen lo mismo (publicaciones.js deja las piezas en p.top_posts)
// S61: sin las de un creador que el export ya trae medido (medidosDe); la nota de abajo lo dice
// S87: quien tiene piezas comprometidas (T.plan) compromete esas
const cifrasHTML = filas => {
  const k = cifrasConPiezas(cifrasCampana(filas.map(f => f.h), comprometidasPorPlan(filas, T.plan, EN_VISTA.id)),
    piezasRegistradas(P, EN_VISTA.id), medidosDe(filas));
  const celda = (lbl, val, extra = '', nota = '') => `<div class="cv-cifra" role="listitem"><span>${lbl}</span><b>${val}${extra}</b>${nota}</div>`;
  const raya = '<i class="cv-raya" aria-label="sin medir">—</i>';
  // 2026-11-17: quien no aceptó no es invitado; se dice aparte, bajo la cifra
  return celda('Invitados', nf(k.invitados), '', k.rechazaron ? `<small class="cv-rech">${rechazosTxt(k.rechazaron)}</small>` : '')
    + celda('Aceptaron', nf(k.aceptaron))
    + celda('Publicaron', nf(k.publicaron))
    // publicadas (medidas por el export; "—" sin medir) de comprometidas (las de la invitación)
    + celda('Piezas', k.piezas != null ? nf(k.piezas) : raya, k.comprometidas ? `<small> de ${nf(k.comprometidas)}</small>` : '')
    + celda('Alcance', k.alcance ? kf(k.alcance) : raya)
    + celda('EMV', k.emv ? clpk(k.emv) : raya);
};

// S55: si el creador respondió el formulario (campana_creadores.extra.formulario, sin datos personales) y el botón
// que abre "Enviar formulario" (formulario-creador.js), con el enlace y, si aceptó, sus datos de envío.
const formularioCelda = (p, h) => {
  const r = respuestaFormulario(h);
  return `${r ? `<span class="cv-resp ${r.acepta ? 'si' : 'no'}" data-respondio="${r.acepta ? 'si' : 'no'}">${textoRespuesta(r)}</span>` : ''}
    <button type="button" class="pbtn sec chico" data-accion="cv-form" data-id="${esc(p.id)}"
      aria-label="${r ? 'Ver la respuesta' : 'Enviar formulario'} de ${esc(p.u)}">${r ? 'Ver respuesta' : 'Enviar formulario'}</button>`;
};

// La cuenta de la tabla: "8 invitados" y, si hay, "· 2 no aceptaron".
const creadoresN = filas => {
  const k = cifrasCampana(filas.map(f => f.h));
  return `${nf(k.invitados)} ${k.invitados === 1 ? 'invitado' : 'invitados'}${k.rechazaron ? ' · ' + rechazosTxt(k.rechazaron) : ''}`;
};

// 2026-11-17: "Quitar" de una fila (solo en una campaña armada en el Radar: la importación pisaría lo de una del
// export). Abre, debajo de la fila, la confirmación o, si tiene publicaciones, por qué no se puede y la salida.
const quitarCelda = (c, p) => c.origen !== 'radar' ? '' : `<td class="cv-quitar">
    <button type="button" class="cv-qbtn" data-accion="cv-quitar" data-id="${esc(p.id)}" aria-expanded="${EN_VISTA.quitar === p.id}"
      aria-controls="cvQuitar" aria-label="Quitar a ${esc(p.u)} de la campaña">Quitar</button></td>`;
const quitarConfHTML = (c, { p, h }) => {
  const u = `<b>${esc(p.u)}</b>`;
  const motivo = motivoNoQuitar(c, { p, h }) || EN_VISTA.quitarMotivo;
  const cuerpo = motivo === 'publicaciones'
    ? `<p id="cvQuitarTxt">${u} tiene publicaciones en esta campaña: no se puede quitar. Si no va a participar, cambia su
        estado a «No aceptó»; si las publicaciones están mal, bórralas antes en Publicaciones.</p>
      <div class="cv-confirmar-acc">
        ${noAcepto(h) ? '' : '<button type="button" class="pbtn" data-accion="cv-quitar-rechazo">Cambiar a «No aceptó»</button>'}
        <button type="button" class="pbtn sec" data-accion="cv-quitar-no">Cerrar</button>
      </div>`
    : `<p id="cvQuitarTxt">¿Quitar a ${u} de esta campaña? Sale de la tabla y de las cifras. Es para quien se agregó por
        error: si te dijo que no, mejor cambia su estado a «No aceptó» y queda en el historial.</p>
      <div class="cv-confirmar-acc">
        <button type="button" class="pbtn" data-accion="cv-quitar-si">Quitar de la campaña</button>
        <button type="button" class="pbtn sec" data-accion="cv-quitar-no">Cancelar</button>
      </div>`;
  return `<tr class="cv-qconf"><td colspan="10">
    <div class="cv-confirmar" id="cvQuitar" role="alertdialog" aria-labelledby="cvQuitarTxt" data-id="${esc(p.id)}">${cuerpo}</div></td></tr>`;
};

const filaHTML = ({ p, h }, c) => {
  const e = estadoDe(h);
  const redes = Array.isArray(h.redes_seguir) ? h.redes_seguir : [];
  return `<tr data-pid="${esc(p.id)}" data-sel-id="${esc(p.id)}"${e === 'rechazo' ? ' class="rechazo"' : ''}>
    ${celdaSel(p)}
    <td class="nombre"><b class="abrir" role="button" tabindex="0" data-accion="ficha" data-id="${esc(p.id)}">${esc(p.u)}</b>
      <span class="dato">${kf(p.seg)} seg${p.er != null ? ` · ${erEnLinea(p.er)}` : ''}</span></td>
    <td class="cv-estcel"><select class="cv-estado ${e}" data-estado="${esc(p.id)}" aria-label="Estado de ${esc(p.u)}"${
      GUARDANDO.has(claveFila(EN_VISTA.id, p.id)) ? ' disabled' : ''}>
      ${ESTADOS.map(x => `<option value="${x}"${x === e ? ' selected' : ''}>${ESTADO_LBL[x]}</option>`).join('')}</select></td>
    ${celdaResp(p, h)}
    <td class="cv-pz">${esc(piezasTxt(h))}</td>
    <td class="cv-rd">${redes.length ? `<span class="cv-redes">${redes.map(r => `<span class="cv-red">${logo(r)}${esc(RED[r] || r)}</span>`).join('')}</span>`
      : '<span class="cv-nada">—</span>'}</td>
    <td class="r cv-imp">${h.imp ? nf(h.imp) : '<span class="cv-nada">—</span>'}</td>
    <td class="r cv-emv">${h.emv ? clp(h.emv) : '<span class="cv-nada">—</span>'}</td>
    <td class="cv-form">${formularioCelda(p, h)}</td>
    ${quitarCelda(c, p)}
  </tr>${EN_VISTA.quitar === p.id && c.origen === 'radar' ? quitarConfHTML(c, { p, h }) : ''}`;
};

export const tareasHTML = () => {
  const hoy = hoyISO();
  const pasos = pasosLeidos().filter(x => x.campana_id === EN_VISTA.id);
  const pend = pasos.filter(x => !x.hecho_at).length;
  const est = estadoPasos();
  const cab = `<div class="cv-bcab"><h2 id="cvTarTit">Tareas a mano</h2>
    <span>${est === 'ok' && pasos.length ? (pend ? `${pend} ${pend === 1 ? 'pendiente' : 'pendientes'}` : 'todas hechas') : ''}</span></div>`;
  // S44: mientras se leen (o si la lectura falló) no se dice "sin tareas": las dos filas de siempre, en gris
  if (est === 'error' && !pasos.length) return cab + errorBloque({ que: 'las tareas a mano', clave: 'pasos', accion: 'alertas-reintentar' });
  if (est !== 'ok' && !pasos.length) return cab + esqueleto('Leyendo las tareas a mano…', `<ul class="cv-tareas">${[[260, 120], [200, 96]]
    .map(([a, b]) => `<li><label>${barra(16, 16)}${barra(a, 14)}</label><span class="cv-vence">${barra(b, 12)}</span></li>`).join('')}</ul>`);
  if (!pasos.length) return cab + `<p class="cv-vacia">Sin tareas a mano para esta campaña. Las que se ponen en marcha
    desde el Radar traen dos: dejarla bajo seguimiento en Lefty y despachar los productos.</p>`;
  return cab + `<ul class="cv-tareas">${pasos.map(x => {
    const dias = x.vence ? diasEntre(hoy, x.vence) : null;
    const vencida = !x.hecho_at && dias != null && dias < 0;
    const cuando = x.hecho_at ? 'hecha' : x.vence ? `${fechaTxt(x.vence)} · ${dias === 0 ? 'vence hoy' : dias < 0 ? `venció ${enDias(dias)}` : enDias(dias)}` : 'sin fecha';
    return `<li class="${x.hecho_at ? 'hecha' : ''}${vencida ? ' vencida' : ''}">
      <label><input type="checkbox" data-paso-cv="${x.id}"${x.hecho_at ? ' checked' : ''}><span>${esc(x.paso)}</span></label>
      <span class="cv-vence">${esc(cuando)}</span></li>`;
  }).join('')}</ul>`;
};

/** Pinta la campaña a la vista (main.js lo llama al entrar a 'campana'). */
export const pintarCampana = () => {
  const cuerpo = $('cvCuerpo');
  const c = campanaActual();
  if (!c) {
    cuerpo.innerHTML = `<p class="cv-vacia">Esa campaña ya no está en la lista.
      <button type="button" class="lnk" data-accion="cv-volver">Volver a campañas</button></p>`;
    return;
  }
  const filas = creadoresDe(c);
  const vistas = filasVisibles(c);   // S84: con "Solo los míos", los asignados a quien mira
  const est = estadoPropio(c, hoyISO());
  const archivada = estaArchivada(c);
  const nCuentas = cuentasLefty(c).length;
  if (EN_VISTA.quitar && !filas.some(f => f.p.id === EN_VISTA.quitar)) EN_VISTA.quitar = null;   // ya no está (otro lo quitó)
  // S68: se edita lo armado en el Radar (lo cargado por el importador lo volvería a pisar en la próxima carga)
  const editable = c.origen === 'radar';
  const cerrada = cerradaAMano(c);
  // falla 40 de la CI de v5: el foco que se va con el HTML viejo no suelta la tarjeta levantada (tablero.js)
  const html = `
    <button type="button" class="cv-volver" data-accion="cv-volver">← Campañas</button>
    ${EN_VISTA.aviso ? `<p class="nota aviso-guardado" role="alert">${esc(EN_VISTA.aviso)}</p>` : ''}
    <div class="cv-cab">
      <div class="cv-id">
        <div class="cv-titulo"><h1 class="tit1" id="cvTit" tabindex="-1">${esc(c.nombre)}</h1>
          <span class="cv-est ${archivada ? 'archivada' : est}">${archivada ? 'Archivada' : ESTADO_PROPIO_LBL[est]}</span></div>
        <p class="cv-sub">${c.cliente ? esc(c.cliente) + ' · ' : ''}${c.desde
          ? `${fechaTxt(c.desde)} al ${c.hasta ? fechaTxt(c.hasta) : '—'}` : 'sin periodo declarado'}${
          plataformasTxt(c) ? ' · ' + esc(plataformasTxt(c)) : ''}</p>
        <dl class="cv-brief">
          <div><dt>Formatos</dt><dd>${chips(c.formatos, 'sin definir')}</dd></div>
          <div><dt>Keywords</dt><dd>${chips(c.keywords, 'sin keywords')}</dd></div>
          <div><dt>Cuentas de la marca</dt><dd>${chips(cuentasMarca(c.cuentas_marca).map(x => '@' + x), 'sin cuentas')}</dd></div>
          <div><dt>Variantes</dt><dd>${chips(variantesTexto(c.variantes), 'sin variantes')}</dd></div>
          ${c.aprobacion === true ? '<div><dt>Aprobación</dt><dd><span class="cv-chip">Requiere aprobación antes de publicar</span></dd></div>' : ''}
          ${queHTML('Qué sí', c.dos)}${queHTML('Qué no', c.donts)}
        </dl>
      </div>
      <div class="cv-acc">
        <span class="cod" id="cvCod">${esc(c.id)}</span>
        <button type="button" class="pbtn sec" id="cvCuentas" data-accion="cv-cuentas"${nCuentas ? '' : ' hidden'}>${cuentasTxt(nCuentas)}</button>
        <button type="button" class="pbtn sec" id="cvBrief" data-accion="cv-brief">Copiar el brief</button>
        <button type="button" class="pbtn sec" id="cvHistIr" data-accion="cv-historial" aria-controls="cvHist">Historial<span
          id="cvHistN">${cuentaDe('campana', c.id) ? ` (${cuentaDe('campana', c.id)})` : ''}</span></button>
        ${botonFavorito({ tipo: 'campana', id: c.id })}
        ${botonRecordar({ tipo: 'campana', id: c.id })}
        <button type="button" class="pbtn" id="cvReporte" data-accion="cv-reporte">Reporte final</button>
      </div>
    </div>
    ${lineasRecordatorios({ tipo: 'campana', id: c.id })}
    <div class="cv-gestion" role="group" aria-label="Gestionar la campaña">
      ${editable ? '<button type="button" class="pbtn sec chico" id="cvEditar" data-accion="cv-editar">Editar campaña</button>' : ''}
      <button type="button" class="pbtn sec chico" id="cvAgregar" data-accion="cv-agregar">Agregar creadores</button>
      ${filas.length ? `<button type="button" class="pbtn sec chico" id="cvEnvios" data-accion="cv-envios"
        aria-describedby="cvEnviosNota">Descargar envíos</button>` : ''}
      ${!sePuedeCerrar(c) ? '' : cerrada // 2026-11-18: el mismo permiso que editarla (lo que deja la RLS de S81)
        ? '<button type="button" class="pbtn sec chico" id="cvReabrir" data-accion="cv-reabrir">Reabrir</button>'
        : '<button type="button" class="pbtn sec chico" id="cvCerrar" data-accion="cv-cerrar">Cerrar campaña</button>'}
      ${archivada
        ? '<button type="button" class="pbtn sec chico" id="cvDesarchivar" data-accion="cv-desarchivar">Desarchivar</button>'
        : `<button type="button" class="pbtn sec chico" id="cvArchivar" data-accion="cv-archivar" aria-expanded="${EN_VISTA.confirmar}"
            aria-controls="cvArchivarConf">Archivar</button>`}
      ${editable ? '' // S75: por qué no se edita (el importador la volvería a pisar)
        : '<span class="cv-gnota" id="cvImportada">Viene del export de Lefty: se actualiza al importar.</span>'}
      ${filas.length ? '<span class="cv-gnota" id="cvEnviosNota">«Descargar envíos» trae direcciones y teléfonos: compártelo solo con el courier.</span>' : ''}
      ${archivada ? '<span class="cv-gnota">Archivada: no sale en el Home, las alertas, el calendario ni Clientes.</span>'
        : cerrada ? '<span class="cv-gnota" id="cvCerradaNota">Cerrada: ya no avisa en el Home ni sale en rojo en el calendario. Sigue en Clientes y en Reportes.</span>' : ''}
    </div>
    <div class="cv-confirmar" id="cvArchivarConf" role="alertdialog" aria-labelledby="cvArchivarTxt"${EN_VISTA.confirmar && !archivada ? '' : ' hidden'}>
      <p id="cvArchivarTxt">¿Archivar «${esc(c.nombre)}»? Deja de salir en el Home, las alertas, el calendario y Clientes.
        No se borra nada: la encuentras en Campañas, con el filtro «Archivadas».</p>
      <div class="cv-confirmar-acc">
        <button type="button" class="pbtn" data-accion="cv-archivar-si">Archivar</button>
        <button type="button" class="pbtn sec" data-accion="cv-archivar-no">Cancelar</button>
      </div>
    </div>
    <div class="resp" id="cvResp" role="group" aria-label="Responsables de la campaña" data-resp-tipo="campana"
      data-resp-id="${esc(c.id)}">${responsablesHTML('campana', c.id)}</div>
    <div class="cv-cifras" id="cvCifras" role="list" aria-label="Cifras de la campaña">${cifrasHTML(filas)}</div>
    <p class="cv-cifras-nota" id="cvCifrasNota"${notaCifras(filas) ? '' : ' hidden'}>${notaCifras(filas)}</p>
    ${cruceHTML(c)}
    <section class="cv-bloque" id="cvCreadores" aria-labelledby="cvCreTit">
      <div class="cv-bcab"><h2 id="cvCreTit">Creadores</h2><span id="cvCreN">${creadoresN(filas)}</span>
        ${filas.length ? selectorModoHTML(modoActual()) + herramientasHTML(filas) : ''}</div>
      ${filas.length && !vistas.length && soloMiosOn() ? sinMiosHTML() : filas.length && modoTablero() ? tableroDeCampana(c)
      : filas.length ? `<div class="cv-tabla"><table class="htab cvt">
        <thead><tr><th class="cv-sel"><span class="cv-sr">Elegir</span></th><th>Creador</th><th>Estado</th><th>Responsable</th>
          <th>Piezas</th><th>Redes seguidas</th>
          <th class="r">Impresiones</th><th class="r">EMV</th><th>Formulario</th>${
          editable ? '<th><span class="cv-sr">Quitar</span></th>' : ''}</tr></thead>
        <tbody>${vistas.map(f => filaHTML(f, c)).join('')}</tbody></table></div>`
      : `<div class="cv-vacia cv-sin">Esta campaña todavía no tiene creadores invitados.
          <button type="button" class="pbtn chico" data-accion="cv-agregar">Agregar creadores</button></div>`}
    </section>
    <section class="cv-bloque" id="cvPlan" aria-labelledby="cvPlanTit">${planHTML()}</section>
    <section class="cv-bloque" id="cvPubs" aria-labelledby="cvPubTit">${publicacionesHTML()}</section>
    ${historiasSeccion()}
    <section class="cv-bloque" id="cvTareas" aria-labelledby="cvTarTit">${tareasHTML()}</section>
    <div class="cv-bloque cv-hist" id="cvHist"></div>`;
  pintandoCampana(() => { cuerpo.innerHTML = html; });
  // S86: las notas y los cambios de la campaña, al final (vistas/historial.js); el botón de la cabecera lleva acá
  montarHistorial($('cvHist'), { tipo: 'campana', id: c.id, titulo: true,
    alContar: t => { const n = $('cvHistN'); if (n) n.textContent = t ? ` (${t})` : ''; } });
  pintarLote();
  trasPintarTablero();
  trasPintarPlan();   // S97: el panel de "Compartir revisión con el cliente", si estaba abierto
};

/** S100: "Historias capturadas" (vistas/historias-capturadas.js): sin la captura configurada y encendida, escondida. */
const historiasSeccion = () => {
  const hc = historiasCapturadasHTML();
  return `<section class="cv-bloque" id="cvHistorias" aria-labelledby="cvHisTit"${hc ? '' : ' hidden'}>${hc}</section>`;
};

export const repintarCifras = () => {
  const c = campanaActual(); if (!c || !$('cvCifras')) return;
  const filas = creadoresDe(c);
  $('cvCifras').innerHTML = cifrasHTML(filas);
  const nota = $('cvCifrasNota');
  if (nota) { const t = notaCifras(filas); nota.textContent = t; nota.hidden = !t; }
  // 2026-11-17: "No aceptó" cambia también la cuenta de la tabla y las cuentas para Lefty
  if ($('cvCreN')) $('cvCreN').textContent = creadoresN(filas);
  const cuentas = $('cvCuentas'), n = cuentasLefty(c).length;
  if (cuentas) { cuentas.textContent = cuentasTxt(n); cuentas.hidden = !n; }
  repintarCruce();   // S94: de qué fecha son las cifras y lo que dejó el cruce
};
