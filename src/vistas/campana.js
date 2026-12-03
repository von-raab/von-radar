// La vista de una campaña, tipo Lefty (S38). Reemplaza en B al tablero de "Poner en marcha":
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
import { esc, nf, kf, clp, clpk, fechaTxt, listaY, erEnLinea } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { RED, logo } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { irA } from '../ui/navegacion.js';
import { acciones } from '../ui/acciones.js';
import { hoyISO } from '../ui/fechas.js';
import { copiarBtn } from '../ui/copiar.js';
import { guardando } from '../ui/guardado.js';
import { ESTADOS, ESTADO_LBL, estadoDe, cifrasCampana, piezasTxt, creadoresDeCampana, piezasRegistradas, medidosDe,
  noAcepto, rechazosTxt, motivoNoQuitar, queCambioEstado, queQuitarCreador, comprometidasPorPlan, textoSinPlan } from '../calculo/seguimiento.js';
import { estadoPropio, ESTADO_PROPIO_LBL, estaArchivada, queArchivar, cerradaAMano, queCerrar, sePuedeCerrar } from '../calculo/campanas.js';
import { queTareaHecha } from '../calculo/alertas.js';
import { diasEntre, enDias } from '../calculo/alertas.js';
import { P, PID, T, todasCampanas, cpsCambiar } from '../app/estado.js';
import { guardarEstadoCreador, marcarPaso, editarCampana, quitarCreador, restaurarCreadores } from '../datos/trabajo.js';
import { pasosLeidos, repintarAlertas, estadoPasos, desmarcarTarea, pasoGuardado } from './alertas.js';
import { barra, esqueleto, errorBloque } from '../ui/esqueleto.js';
import { avisar } from '../ui/avisos.js';
import { textoAviso } from '../calculo/avisos.js';
import { cifrasConPiezas } from '../calculo/piezas.js';
import { publicacionesHTML, montarPublicaciones, releerPiezas } from './publicaciones.js';
import { historiasCapturadasHTML, montarHistoriasCapturadas, releerHistorias } from './historias-capturadas.js';
import { montarCapturaCampana, releerGastoCampana } from './captura-campana.js';
import { respuestaFormulario, textoRespuesta } from '../calculo/formulario.js';
import { abrirFormularioCreador, montarFormularioCreador } from './formulario-creador.js';
import { briefDeCampana, editarCampanaB } from './campanas.js';
import { armarEnCampana } from './creadores.js';
import { responsablesHTML } from './responsables.js';
import { descargarEnvios } from './envios.js';
import { variantesTexto } from '../calculo/brief.js';
import { planHTML, montarPlan, releerPlan, cerrarPlan, planFuera, planDeVuelta, trasPintarPlan } from './plan.js';
import { cruceHTML, repintarCruce, montarCruce } from './cruce.js';
import { cuentasMarca } from '../calculo/cruce.js';
import { montarHistorial, enfocarNota, cuentaDe } from './historial.js';
import { botonRecordar, lineasRecordatorios } from './recordatorios.js';
import { botonFavorito, anotarReciente } from './favoritos.js';
import { montarLoteCampana, filasVisibles, soloMiosOn, celdaSel, celdaResp, herramientasHTML, sinMiosHTML, pintarLote,
  limpiarLote, moverLote, elegidosLote, equipoLote } from './campana-lote.js';
import { montarTablero, modoActual, modoTablero, selectorModoHTML, tableroDeCampana, repintarTablero, trasPintarTablero,
  limpiarTablero, pintandoCampana } from './tablero.js';

let CV = null;          // el id de la campaña a la vista
let AVISO = '';         // lo que no se alcanzó a guardar al ponerla en marcha (se dice arriba)
let CONFIRMAR = false;  // S68: la confirmación de "Archivar" está abierta
let QUITAR = null;      // 2026-11-17: el id del creador con la confirmación de "Quitar" abierta
let QUITAR_MOTIVO = null; // y por qué la base no lo dejó quitar ('publicaciones'), si ya lo intentó

// Los creadores de la campaña: por el id de la campaña en el historial (calculo/seguimiento.js).
const creadoresDe = c => creadoresDeCampana(P, c);
const campanaPorId = id => todasCampanas().find(x => x.id === id) || null;
const campanaActual = () => campanaPorId(CV);
/** Las filas con su estado guardándose (`campaña|persona`) y cuántos cambios lleva cada una. */
const GUARDANDO = new Set(), VERSIONES = new Map();
const claveFila = (cid, pid) => `${cid}|${pid}`;
const plataformasDe = c => Array.isArray(c.plataformas) && c.plataformas.length ? c.plataformas : null;
const plataformasTxt = c => plataformasDe(c) ? listaY(plataformasDe(c).map(r => RED[r] || r)) : (c.redes || '');

// Las cuentas para pegar al crear la campaña en Lefty: las que se siguen de cada invitado (S37) o, si no se
// eligieron, sus cuentas en las plataformas de la campaña. Quien no aceptó no va: no hay nada que seguirle.
const cuentasLefty = c => creadoresDe(c).filter(({ h }) => !noAcepto(h)).flatMap(({ p, h }) => {
  const redes = Array.isArray(h.redes_seguir) && h.redes_seguir.length ? h.redes_seguir : plataformasDe(c);
  return p.cuentas.filter(k => !redes || redes.includes(k.red)).map(k => '@' + (k.u || '') + '  ' + (RED[k.red] || k.red));
});

/* ---------- pintar ---------- */
/** S61 (H-bug 10): cuántos creadores tienen publicaciones registradas que no se suman porque el export ya los midió. */
const sinSumarDe = filas => {
  const medidos = medidosDe(filas);
  return new Set(piezasRegistradas(P, CV).map(t => t.persona_id).filter(id => medidos.has(id))).size;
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
  const k = cifrasConPiezas(cifrasCampana(filas.map(f => f.h), comprometidasPorPlan(filas, T.plan, CV)),
    piezasRegistradas(P, CV), medidosDe(filas));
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
    <button type="button" class="cv-qbtn" data-accion="cv-quitar" data-id="${esc(p.id)}" aria-expanded="${QUITAR === p.id}"
      aria-controls="cvQuitar" aria-label="Quitar a ${esc(p.u)} de la campaña">Quitar</button></td>`;
const quitarConfHTML = (c, { p, h }) => {
  const u = `<b>${esc(p.u)}</b>`;
  const motivo = motivoNoQuitar(c, { p, h }) || QUITAR_MOTIVO;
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
      GUARDANDO.has(claveFila(CV, p.id)) ? ' disabled' : ''}>
      ${ESTADOS.map(x => `<option value="${x}"${x === e ? ' selected' : ''}>${ESTADO_LBL[x]}</option>`).join('')}</select></td>
    ${celdaResp(p, h)}
    <td class="cv-pz">${esc(piezasTxt(h))}</td>
    <td class="cv-rd">${redes.length ? `<span class="cv-redes">${redes.map(r => `<span class="cv-red">${logo(r)}${esc(RED[r] || r)}</span>`).join('')}</span>`
      : '<span class="cv-nada">—</span>'}</td>
    <td class="r cv-imp">${h.imp ? nf(h.imp) : '<span class="cv-nada">—</span>'}</td>
    <td class="r cv-emv">${h.emv ? clp(h.emv) : '<span class="cv-nada">—</span>'}</td>
    <td class="cv-form">${formularioCelda(p, h)}</td>
    ${quitarCelda(c, p)}
  </tr>${QUITAR === p.id && c.origen === 'radar' ? quitarConfHTML(c, { p, h }) : ''}`;
};

const tareasHTML = () => {
  const hoy = hoyISO();
  const pasos = pasosLeidos().filter(x => x.campana_id === CV);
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
  if (QUITAR && !filas.some(f => f.p.id === QUITAR)) QUITAR = null;   // ya no está (otro lo quitó)
  // S68: se edita lo armado en el Radar (lo cargado por el importador lo volvería a pisar en la próxima carga)
  const editable = c.origen === 'radar';
  const cerrada = cerradaAMano(c);
  // falla 40 de la CI de v5: el foco que se va con el HTML viejo no suelta la tarjeta levantada (tablero.js)
  const html = `
    <button type="button" class="cv-volver" data-accion="cv-volver">← Campañas</button>
    ${AVISO ? `<p class="nota aviso-guardado" role="alert">${esc(AVISO)}</p>` : ''}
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
        : `<button type="button" class="pbtn sec chico" id="cvArchivar" data-accion="cv-archivar" aria-expanded="${CONFIRMAR}"
            aria-controls="cvArchivarConf">Archivar</button>`}
      ${editable ? '' // S75: por qué no se edita (el importador la volvería a pisar)
        : '<span class="cv-gnota" id="cvImportada">Viene del export de Lefty: se actualiza al importar.</span>'}
      ${filas.length ? '<span class="cv-gnota" id="cvEnviosNota">«Descargar envíos» trae direcciones y teléfonos: compártelo solo con el courier.</span>' : ''}
      ${archivada ? '<span class="cv-gnota">Archivada: no sale en el Home, las alertas, el calendario ni Clientes.</span>'
        : cerrada ? '<span class="cv-gnota" id="cvCerradaNota">Cerrada: ya no avisa en el Home ni sale en rojo en el calendario. Sigue en Clientes y en Reportes.</span>' : ''}
    </div>
    <div class="cv-confirmar" id="cvArchivarConf" role="alertdialog" aria-labelledby="cvArchivarTxt"${CONFIRMAR && !archivada ? '' : ' hidden'}>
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

/** S47: el id de la campaña a la vista (o null). */
export const campanaVista = () => CV;

/** Abre la vista de una campaña. `aviso`: lo que no quedó guardado al ponerla en marcha. */
export const abrirCampanaVista = async (id, aviso = '') => {
  if (CV !== id) { cerrarPlan(); limpiarLote(); limpiarTablero(); }   // S84: otra campaña, sin elegidos ni "Solo los míos"
  CV = id; AVISO = aviso; CONFIRMAR = false; QUITAR = null;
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

/* ---------- cambiar el estado de un creador ---------- */
// Se ve al tiro (la casilla, las cifras) y se guarda; si la base no lo acepta, vuelve a como estaba.
const cuentasTxt = n => `Copiar las ${n} cuentas para Lefty`;
const repintarCifras = () => {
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
// Mientras se guarda, la casilla de esa fila queda deshabilitada (también si la vista se repinta). Cada cambio
// lleva su número por fila: si falla uno que ya no es el último, no se vuelve atrás (pisaría el más nuevo).
const casillaDe = pid => /** @type {HTMLSelectElement | null} */ (
  $('vCampana').querySelector(`select[data-estado="${CSS.escape(pid)}"]`));
// S44 (B): si se guardó, el aviso "Estado cambiado" con "Deshacer", que vuelve al estado de antes con el mismo
// guardado. Deshacer no deja otro "Deshacer". Desde el 2026-11-17, si después alguien (otra persona, en vivo, o el
// creador desde el formulario) le cambió el estado, Deshacer no lo pisa: devuelve false.
const cambiarEstado = async (sel) => {
  const c = campanaActual(); if (!c) return;
  await estadoConAviso(c, sel.dataset.estado, /** @type {import('../calculo/seguimiento.js').EstadoCreador} */ (sel.value));
};
/**
 * @param {any} c la campaña @param {string} pid @param {import('../calculo/seguimiento.js').EstadoCreador} estado
 * @param {string} [texto] la frase del aviso; S93: el tablero pasa la suya ("Moviste a @ana a «Aceptó»")
 */
const estadoConAviso = async (c, pid, estado, texto = '') => {
  const r = await ponerEstado(c, pid, estado);
  if (!r?.ok || r.igual) return r;
  const u = creadoresDe(c).find(x => x.p.id === r.pid)?.p.u;
  // 2026-11-17: en el historial de Deshacer, "estado de @ana a No aceptó"
  avisar(texto || textoAviso('estado-creador'), { que: queCambioEstado(u, estado), deshacer: async () => {
    const f = creadoresDe(c).find(x => x.p.id === r.pid);
    if (!f) return { ok: false, motivo: 'Ya no está en la campaña.' };
    if (estadoDe(f.h) !== estado) return { ok: false, motivo: MOTIVO_ESTADO_CAMBIADO };   // otro lo cambió después: ese manda
    const r2 = await ponerEstado(c, r.pid, r.antes);
    return r2?.ok ? true : { ok: false, motivo: null };
  } });
  return r;
};
const MOTIVO_ESTADO_CAMBIADO = 'Alguien le cambió el estado después: queda como esa persona lo dejó.';
/**
 * @param {any} c la campaña
 * @param {string} pid
 * @param {import('../calculo/seguimiento.js').EstadoCreador} estado
 */
const ponerEstado = async (c, pid, estado) => {
  const fila = creadoresDe(c).find(f => f.p.id === pid); if (!fila) return null;
  const { p, h } = fila;
  const tenia = Object.prototype.hasOwnProperty.call(h, 'estado'), antes = h.estado, antesVisto = estadoDe(h);
  if (antesVisto === estado && tenia) return { ok: true, igual: true, pid, antes: antesVisto };
  const clave = claveFila(c.id, p.id), version = (VERSIONES.get(clave) || 0) + 1;
  VERSIONES.set(clave, version);
  GUARDANDO.add(clave);
  const poner = v => {
    // S93: con el tablero a la vista no hay casilla: la tarjeta cambia de columna (y vuelve si la base no lo acepta)
    if (c.id === CV && modoTablero()) { repintarTablero(); return; }
    const s = c.id === CV ? casillaDe(p.id) : null; if (!s) return;
    s.className = `cv-estado ${estadoDe(h)}`; s.value = v; s.disabled = GUARDANDO.has(clave);
    s.closest('tr')?.classList.toggle('rechazo', estadoDe(h) === 'rechazo');   // 2026-11-17: la fila, en gris
  };
  h.estado = estado;
  poner(estado); repintarCifras();
  sfx(estado === 'publico' ? 'listo' : 'tick');
  const r = await guardando(guardarEstadoCreador(c.id, p.ids?.length ? p.ids : [p.id], estado), 'el estado', { id: clave });
  if (VERSIONES.get(clave) !== version) return { ok: false, pid, antes: antesVisto };   // hubo un cambio más nuevo: ese manda
  GUARDANDO.delete(clave);
  if (!r.ok) { if (tenia) h.estado = antes; else delete h.estado; }
  poner(estadoDe(h)); repintarCifras();
  return { ok: r.ok, pid, antes: antesVisto };
};

/* ---------- quitar de la campaña (2026-11-17) ----------
   Para quien se agregó por error, en una campaña armada en el Radar. "Quitar" abre una confirmación debajo de su fila
   (o, si tiene publicaciones en la campaña, por qué no se puede y "Cambiar a «No aceptó»"). Al confirmar se borra su
   fila en la base (RPC quitar_creador, que lo vuelve a revisar) y sale de la tabla y de las cifras; el aviso trae
   "Deshacer", que vuelve a crear la fila tal como estaba (estado, piezas, redes, canje, formulario). Sus respuestas
   del formulario y sus enlaces no se tocan. Si alguien lo volvió a agregar entre medio, Deshacer no puede: false. */
const QUITANDO = new Set();
const filaQuitar = () => /** @type {HTMLElement | null} */ ($('vCampana').querySelector('#cvQuitar'));
/** @param {string | null} pid */
const mostrarQuitar = pid => {
  const antes = QUITAR;
  QUITAR = pid; QUITAR_MOTIVO = null;
  pintarCampana();
  if (pid) /** @type {HTMLElement | null} */ (filaQuitar()?.querySelector('.pbtn'))?.focus();
  else if (antes) /** @type {HTMLElement | null} */ ($('vCampana').querySelector(`[data-accion="cv-quitar"][data-id="${CSS.escape(antes)}"]`))?.focus();
};
// Después de quitar, el foco va al estado de la fila que quedó en su lugar (o a la anterior, o a "Agregar creadores").
const enfocarTrasQuitar = i => {
  const sels = $('vCampana').querySelectorAll('select[data-estado]');
  const sel = /** @type {HTMLElement | undefined} */ (sels[i] || sels[i - 1]);
  (sel || $('cvAgregar'))?.focus({ preventScroll: true });
};
/** @param {any} c @param {string} pid */
const quitarDeCampana = async (c, pid) => {
  const filas = creadoresDe(c);
  const i = filas.findIndex(f => f.p.id === pid); if (i < 0) return;
  const { p, h } = filas[i];
  const clave = claveFila(c.id, p.id);
  if (motivoNoQuitar(c, { p, h }) || QUITANDO.has(clave)) return;
  QUITANDO.add(clave);
  const boton = /** @type {HTMLButtonElement | null} */ (filaQuitar()?.querySelector('[data-accion="cv-quitar-si"]'));
  if (boton) { boton.disabled = true; boton.textContent = 'Quitando…'; }
  const r = await guardando(quitarCreador(c.id, p.ids?.length ? p.ids : [p.id]), 'el cambio', { id: clave }).finally(() => QUITANDO.delete(clave));
  if (!r.ok) {
    sfx('nada');
    // la base vio publicaciones que acá no estaban: la confirmación pasa a decir por qué no y qué hacer; lo demás
    // (sin red, sin permiso) lo dice la barra de guardado
    if (QUITAR === pid && r.error?.motivo === 'publicaciones') QUITAR_MOTIVO = 'publicaciones';
    if (c.id === CV && !$('vCampana').classList.contains('oculto')) {
      pintarCampana(); /** @type {HTMLElement | null} */ (filaQuitar()?.querySelector('.pbtn'))?.focus();
    }
    return;
  }
  QUITAR = null;
  const k = p.hist?.indexOf(h) ?? -1;
  if (k >= 0) p.hist.splice(k, 1);
  planFuera((r.valor.plan || []).map(x => x.id));   // pulido v5: sus piezas comprometidas se fueron con él
  sfx('menos');
  if (c.id === CV && !$('vCampana').classList.contains('oculto')) { pintarCampana(); enfocarTrasQuitar(i); }
  avisar(textoAviso('quitar-de-campana', String(p.u ?? '')),
    { que: queQuitarCreador(p.u), deshacer: () => devolverACampana(c.id, p.id, h, k, r.valor) });
};
/**
 * Deshacer "Quitar": vuelve a crear sus filas tal como estaban, y sus piezas comprometidas (pulido v5), y lo pone de
 * nuevo en el historial de la persona (la misma participación, en el mismo lugar). false si no se pudo (alguien ya lo
 * volvió a agregar, o sin red).
 * @param {string} cid @param {string} pid @param {any} h @param {number} k
 * @param {{filas: Record<string, any>[], plan: Record<string, any>[], papelera: number[]}} quitado lo que devolvió
 *   quitarCreador (S103: sus piezas vuelven idénticas desde la papelera de la base)
 */
const devolverACampana = async (cid, pid, h, k, quitado) => {
  const r = await guardando(restaurarCreadores(quitado), 'el cambio', { id: claveFila(cid, pid) });
  if (!r.ok) return r.error?.tipo === 'repetido' ? { ok: false, motivo: 'Ya está de vuelta: alguien lo volvió a agregar.' } : r;
  const p = PID.get(pid);   // la persona de ahora: un cambio en vivo pudo rearmarla
  if (p && !(p.hist || []).some(x => x.cid === cid)) (p.hist ||= []).splice(k >= 0 ? Math.min(k, p.hist.length) : p.hist.length, 0, h);
  planDeVuelta(r.valor?.plan || []);
  if (cid === CV && !$('vCampana').classList.contains('oculto')) pintarCampana();
  // pulido v5: sus piezas comprometidas se fueron con él; si no volvieron, se dice
  return r.valor?.planFalto ? { ok: true, nota: textoSinPlan(1) } : true;
};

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
  if (CV === c.id && !$('vCampana').classList.contains('oculto')) { pintarCampana(); enfocar(foco); }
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
const archivarConAviso = async (id, archivar) => {
  const c = todasCampanas().find(x => x.id === id);
  if (!await ponerArchivada(id, archivar)) return;
  avisar(textoAviso(archivar ? 'archivar-campana' : 'desarchivar-campana', c?.nombre || ''),
    { que: queArchivar(c?.nombre, archivar), deshacer: () => ponerArchivada(id, !archivar) });
};
const mostrarConfirmar = on => {
  CONFIRMAR = on;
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
const marcarTarea = async (caja) => {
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

/* ---------- "Armando tu campaña…" ----------
   Mientras se guarda de verdad (la campaña, sus invitados, sus tareas) una tarjeta al centro: el nombre, las
   iniciales de los invitados que van entrando y tres líneas que se marcan a medida que cada guardado termina.
   Dura lo que dure el guardado y al menos ARMANDO_MS (un clic acorta ese mínimo, no el guardado). Con
   prefers-reduced-motion no se mueve nada y no se espera ningún mínimo. Sin librerías: CSS (pantallas/campanas.css). */
const ARMANDO_MS = 1400;
/**
 * @template T
 * @param {{nombre: string, gente: any[], lineas: string[]}} que
 * @param {(marcar: (i: number) => void) => Promise<T>} trabajo
 * @returns {Promise<T>}
 */
export const ponerEnMarcha = async ({ nombre, gente, lineas }, trabajo) => {
  const el = $('armando');
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ver = gente.slice(0, 8);
  el.innerHTML = `<div class="arm-caja" role="dialog" aria-modal="true" aria-label="Armando tu campaña" tabindex="-1">
      <p class="arm-tit">Armando tu campaña…</p>
      <p class="arm-nom">${esc(nombre)}</p>
      <div class="arm-gente" aria-hidden="true">${ver.map((p, i) =>
        `<span class="av trchip ${esc(p.tier || '')}" style="--i:${i}">${esc(p.ini || '')}</span>`).join('')}${
        gente.length > ver.length ? `<span class="arm-mas" style="--i:${ver.length}">+${gente.length - ver.length}</span>` : ''}</div>
      <ul class="arm-lineas">${lineas.map((l, i) => `<li data-i="${i}" style="--i:${i}">${esc(l)}</li>`).join('')}</ul>
    </div>`;
  el.hidden = false;
  // mientras está abierta, el foco queda en la tarjeta (Tab no se va a la página de atrás) y al cerrar vuelve
  // a donde estaba (el botón Crear campaña); si después se abre la campaña, esa vista lo lleva a su título
  const caja = /** @type {HTMLElement} */ (el.querySelector('.arm-caja'));
  const antes = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const atrapar = (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Tab') { e.preventDefault(); caja.focus(); } };
  const retener = (/** @type {FocusEvent} */ e) => { if (!el.contains(/** @type {Node} */ (e.target))) caja.focus(); };
  document.addEventListener('keydown', atrapar, true);
  document.addEventListener('focusin', retener);
  caja.focus({ preventScroll: true });
  let saltar = () => {};
  const minimo = new Promise(r => { saltar = r; setTimeout(r, quieto ? 0 : ARMANDO_MS); });
  el.onclick = () => saltar();
  const marcar = i => el.querySelector(`[data-i="${i}"]`)?.classList.add('ok');
  try {
    const [res] = await Promise.all([trabajo(marcar), minimo]);
    return res;
  } finally {
    document.removeEventListener('keydown', atrapar, true);
    document.removeEventListener('focusin', retener);
    el.hidden = true; el.innerHTML = ''; el.onclick = null;
    if (antes?.isConnected) antes.focus({ preventScroll: true });
  }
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
    ocupado: pid => GUARDANDO.has(claveFila(CV, pid)), elegidos: elegidosLote, equipo: equipoLote,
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
    'cv-editar': () => { const c = campanaActual(); if (c) void editarCampanaB(c); },
    'cv-agregar': () => { const c = campanaActual(); if (c) { sfx('nav'); void armarEnCampana(c.id); } },
    'cv-archivar': () => { sfx('click'); mostrarConfirmar(!CONFIRMAR); },
    'cv-archivar-no': () => { sfx('menos'); mostrarConfirmar(false); },
    'cv-archivar-si': () => { CONFIRMAR = false; if (CV) void archivarConAviso(CV, true); },
    'cv-desarchivar': () => { if (CV) void archivarConAviso(CV, false); },
    'cv-cerrar': () => { if (CV) void cerrarCampanaConAviso(CV, true); },
    'cv-reabrir': () => { if (CV) void cerrarCampanaConAviso(CV, false); },
    // 2026-11-17: quitar de la campaña
    'cv-quitar': el => { sfx('click'); mostrarQuitar(QUITAR === el.dataset.id ? null : el.dataset.id || null); },
    'cv-quitar-no': () => { sfx('menos'); mostrarQuitar(null); },
    'cv-quitar-si': () => { const c = campanaActual(); if (c && QUITAR) void quitarDeCampana(c, QUITAR); },
    'cv-quitar-rechazo': () => {
      const c = campanaActual(), pid = QUITAR; if (!c || !pid) return;
      mostrarQuitar(null);
      void estadoConAviso(c, pid, 'rechazo');
    },
  });
  // Escape cierra la confirmación de Archivar o la de Quitar
  $('vCampana').addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (QUITAR) { e.preventDefault(); mostrarQuitar(null); }
    else if (CONFIRMAR) { e.preventDefault(); mostrarConfirmar(false); }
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
