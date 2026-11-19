// Campañas: la lista (activas, finalizadas y pools) y Crear campaña, que proyecta alcance y EMV de
// los creadores elegidos y deja armado el flujo de la campaña.
import { esc, nf, kf, p0, clp, clpk, fechaTxt, listaY, erEnLinea, erCopia } from '../ui/formato.js';
import { diaMas, hoyISO } from '../ui/fechas.js';
import { cargar } from '../ui/cargar.js';
import { $ } from '../ui/dom.js';
import { RED, logo } from '../ui/redes.js';
import { SON, sfx } from '../ui/sonido.js';
import { irA } from '../ui/navegacion.js';
import { leerCampoNum } from '../ui/campos-num.js';
import { combobox } from '../ui/combobox.js';
import { avisar } from '../ui/avisos.js';
import { textoAviso, reinsertar } from '../calculo/avisos.js';
import { TRAMO_ORDEN, TRAMO_LBL } from '../calculo/personas.js';
import { proyectar as proyectarCon } from '../calculo/proyeccion.js';
import { PLATAFORMAS, PLATAFORMAS_DEF, FORMATOS, validarFechas, agregarKeyword, keywordsUsadas,
  extraBrief, validarQue, textoQue, validarVariantes, textoVariantes } from '../calculo/brief.js';
import { validarCuentasMarca, textoCuentasMarca } from '../calculo/cruce.js';
import { resolverHandles } from '../calculo/handles.js';
import { pasaFiltrosB, canjeDe, canjePromedio, redesSeguirDe, piezasPorFormato, totalPiezas,
  extraInvitado } from '../calculo/invitados.js';
import { notaComoSeCalcula, msgsProyectar, pieProyeccion } from './proyeccion-textos.js';
import { referenciaDe, notaReferencia } from './referencia.js';
import { M, B, P, PID, CFG, CFG_DEF, T, erRank, cpsAgregar, cpsCambiar, estadoCamp,
  todasCampanas } from '../estado.js';
import { registrar } from '../datos/actividad.js';
import { crearCampanaCreadores, crearPasos, editarCampana } from '../datos/trabajo.js';
import { pasosIniciales, cifrasDeCampana, creadoresDeCampana, piezasDe, noAcepto } from '../calculo/seguimiento.js';
import { FILTROS_LISTA, filtrarLista, estaArchivada } from '../calculo/campanas.js';
import { guardando, conPausa } from '../ui/guardado.js';
import { ciudadesTop } from './creadores.js';
import { abrirAlta, abrirEditor, persDe } from './alta-editor.js';
import { formCalc } from './formulas.js';
import { pintarCalendarioCamps, sumarPasos } from './alertas.js';
import { ponerEnMarcha, abrirCampanaVista } from './campana.js';

/* ---------- crear campaña ---------- */
export const SEL = new Map();          // id -> piezas

/* ---------- el brief (S36) ----------
   El paso 1 pide plataformas (chips, varias), formatos de publicación (chips), fecha de inicio y
   de término (obligatorias) y keywords (chips que se crean escribiendo; se sugieren las de otras
   campañas). El estado vive acá, no en el DOM.
   Lo que se guarda: campanas.desde/hasta y, en campanas.extra, plataformas[], formatos[] y keywords[]
   (ver calculo/brief.js): el adaptador vuelca `extra` en la campaña.
   S37 (a quién invitamos: pegar handles, filtros nuevos, piezas por formato) y S38 (el flujo tipo
   Lefty) vienen después sobre este mismo archivo: S37 lee BRIEF.formatos para las piezas por formato
   y puede reusar combobox() para sus filtros; S38: bCrear no pinta un flujo en $('flujo'):
   pone en marcha la campaña (ponerEnMarchaB) y abre su vista tipo Lefty (vistas/campana.js). */
export const BRIEF = { plataformas: new Set(PLATAFORMAS_DEF), formatos: new Set(), keywords: [] };
let kwCombo = null, ciudadCombo = null;
let briefPintado = false;   // si el paso 1 ya quedó armado

/* ---------- a quién invitamos (S37) ----------
   El paso 2 suma: pegar una lista de cuentas (calculo/handles.js), un buscador por nombre o
   usuario, varias ciudades principales, canje mínimo y máximo, género y edad de la audiencia y
   personalidad (calculo/invitados.js), y por cada invitado
   las redes a seguir, las piezas por formato (según los formatos del brief) y el canje, con un
   lápiz que abre el editor de la plantilla. SEL es id → piezas; lo
   demás de cada invitado vive en INV y se guarda en campana_creadores.extra al crear la campaña
   (datos/trabajo.js, crearCampanaCreadores). Los filtros que son chips o desplegable viven en FIL;
   los demás, en sus inputs.
   S38 (el flujo "Poner en marcha" tipo Lefty) viene después sobre este archivo: tiene SEL, INV y
   BRIEF en memoria al crear, y después de recargar lee campana_creadores (el adaptador las deja en
   el historial de cada persona, p.hist, con `redes_seguir`, `piezas_por_formato` y `canje`). */
/** @type {Map<string, import('../calculo/invitados.js').Invitado>} */
export const INV = new Map();
export const FIL = { ciudades: new Set(), pers: '' };
let persCombo = null;
let ultimoAgregado = null;    // la fila recién agregada, para destacarla al pintar la tabla

// Las plataformas que filtran a quién sugerir y qué cuentas proyectar: las chips del brief.
const redesBrief = () => [...BRIEF.plataformas];
// Las ciudades del paso 2: las chips del desplegable buscable (varias, S37).
const ciudadesFiltro = () => FIL.ciudades;
// "Instagram, TikTok y YouTube" (o "Instagram y TikTok" sin red elegida); listaY y fechaTxt viven en ui/formato.js
const redesTxt = redes => redes.length ? listaY(redes.map(r => RED[r] || r)) : 'Instagram y TikTok';

// El aviso del brief (fechas o plataformas que faltan): bajo los campos, con el foco en el que falla.
const avisarBrief = (texto, campo) => {
  const a = $('briefAviso');
  a.hidden = !texto; a.textContent = texto || '';
  $('briefB').querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
  if (campo) { campo.setAttribute('aria-invalid', 'true'); campo.focus(); }
};
// S95: lo que va a campanas.extra desde el brief de B, con las variantes ya validadas y "Requiere aprobación".
const extraDeBrief = variantes => extraBrief({ ...BRIEF, variantes,
  aprobacion: /** @type {HTMLInputElement} */ ($('cAprob')).checked });
// Las fechas de la campaña: las del brief (validadas).
const fechasBrief = () => validarFechas($('cDesde').value, $('cHasta').value);

const pintarChips = (cont, lista, set, nombre) => {
  cont.innerHTML = lista.map(v => `<button type="button" class="tag" data-chip="${esc(v)}"
    aria-pressed="${set.has(v)}">${esc(nombre(v))}</button>`).join('');
  cont.querySelectorAll('[data-chip]').forEach(b => b.onclick = () => {
    const v = b.dataset.chip;
    if (set.has(v)) set.delete(v); else set.add(v);
    b.setAttribute('aria-pressed', String(set.has(v)));
    sfx(set.has(v) ? 'mas' : 'menos');
    avisarBrief('');
    if (cont.id === 'cPlat') pintarSug();     // las plataformas filtran a quién sugerir
    if (cont.id === 'cFmt' && SEL.size) pintarSel();   // S37: las piezas por formato siguen a los formatos
  });
};
const opcionesKw = () => keywordsUsadas(todasCampanas()).filter(k => !BRIEF.keywords.includes(k))
  .map(k => ({ v: k, l: k }));
const pintarKws = () => {
  $('cKwChips').innerHTML = BRIEF.keywords.map(k => `<span class="kw">${esc(k)}<button type="button"
    class="kwx" data-kw="${esc(k)}" aria-label="Quitar ${esc(k)}">×</button></span>`).join('');
  $('cKwChips').querySelectorAll('[data-kw]').forEach(b => b.onclick = () => quitarKw(b.dataset.kw));
  kwCombo?.opciones(opcionesKw());
};
const agregarKw = t => {
  const lista = agregarKeyword(BRIEF.keywords, t);
  if (lista.length !== BRIEF.keywords.length) { BRIEF.keywords = lista; sfx('mas'); }
  pintarKws();
};
const quitarKw = k => {
  if (!k) return;
  BRIEF.keywords = BRIEF.keywords.filter(x => x !== k); sfx('menos'); pintarKws();
  kwCombo?.input.focus();
};
// S40: el nombre y el cliente parten vacíos, con un ejemplo gris (el placeholder de index.html), para que nadie cree
// por descuido una campaña con el nombre de muestra.
// Pinta el paso 1. Lo llama pintarSug (que corre al entrar a la vista y con cada filtro): arma las chips y los
// desplegables una sola vez (rearmarlos en cada pasada les quitaría el foco).
// El inicio que se puso solo (S62): si la vista sigue abierta pasada la medianoche y nadie lo cambió, pasa a hoy.
let desdeSolo = '';
export const pintarBrief = () => {
  if (desdeSolo && $('cDesde').value === desdeSolo && desdeSolo !== hoyISO()) {
    $('cDesde').value = desdeSolo = hoyISO(); $('cHasta').min = desdeSolo;
  }
  $('briefH').textContent = EDITANDO ? 'Cambia lo que necesites y guarda: los creadores invitados no se tocan'
    : 'Define qué campaña es: plataformas, formatos, fechas, keywords y qué sí y qué no';
  $('fCiudadLbl').htmlFor = 'fCiudadIn';
  if (briefPintado) {
    kwCombo?.opciones(opcionesKw()); persCombo?.opciones([{ v: '', l: 'Cualquiera' }, ...personalidadesEnUso().map(x => ({ v: x, l: x }))]);
    return;
  }
  briefPintado = true;
  pintarChips($('cPlat'), PLATAFORMAS, BRIEF.plataformas, r => RED[r]);
  pintarChips($('cFmt'), FORMATOS, BRIEF.formatos, f => f);
  // el inicio parte en hoy (el de ahora, no el de cuando se abrió la pestaña); el término lo pone el equipo
  if (!$('cDesde').value) $('cDesde').value = desdeSolo = hoyISO();
  $('cHasta').min = $('cDesde').value;
  kwCombo = combobox($('cKwCombo'), { id: 'cKwIn', opciones: opcionesKw(), libre: true,
    placeholder: 'Escribe una keyword', nada: 'Ninguna campaña usó keywords todavía',
    alElegir: agregarKw, alBorrarAtras: () => quitarKw(BRIEF.keywords[BRIEF.keywords.length - 1]) });
  pintarKws();
  pintarFiltrosB();   // la ciudad (varias, buscable) y la personalidad: S37
};

/* ---------- los filtros de B (S37) ---------- */
// Las ciudades elegidas, como chips, y el desplegable buscable para sumar otra (todas las ciudades). Se arma una
// vez, desde pintarBrief.
const opcionesCiudad = () => ciudadesTop.filter(c => !FIL.ciudades.has(c)).map(c => ({ v: c, l: c }));
const pintarCiudades = () => {
  $('fCiudadChips').innerHTML = [...FIL.ciudades].map(c => `<span class="kw">${esc(c)}<button type="button"
    class="kwx" data-ciudad="${esc(c)}" aria-label="Quitar ${esc(c)}">×</button></span>`).join('');
  $('fCiudadChips').querySelectorAll('[data-ciudad]').forEach(b => b.onclick = () => quitarCiudad(b.dataset.ciudad));
  if (ciudadCombo) { ciudadCombo.opciones(opcionesCiudad()); ciudadCombo.input.placeholder = FIL.ciudades.size ? 'Otra ciudad' : 'Todas'; }
};
const agregarCiudad = (v, opcion) => {
  if (!opcion || FIL.ciudades.has(v)) return;      // solo ciudades de la lista, no texto libre
  FIL.ciudades.add(v); sfx('mas'); pintarCiudades(); pintarSug();
};
const quitarCiudad = c => {
  if (!c || !FIL.ciudades.has(c)) return;
  FIL.ciudades.delete(c); sfx('menos'); pintarCiudades(); pintarSug();
  ciudadCombo?.input.focus();
};
// La personalidad: las etiquetas que el equipo ya le puso a alguien (personas.personalidad), de la más
// usada a la menos. Lo que nadie tiene no se ofrece: no filtraría a nadie.
const personalidadesEnUso = () => {
  const veces = new Map();
  Object.values(T.pers || {}).forEach(l => (Array.isArray(l) ? l : []).forEach(v => veces.set(v, (veces.get(v) || 0) + 1)));
  return [...veces].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).map(([v]) => v);
};
const pintarFiltrosB = () => {
  $('fCiudadB').innerHTML = '<div class="kws"><div class="chips" id="fCiudadChips"></div><div id="fCiudadCombo"></div></div>';
  ciudadCombo = combobox($('fCiudadCombo'), { id: 'fCiudadIn', opciones: opcionesCiudad(), libre: true, soloLista: true,
    placeholder: 'Todas', nada: 'Ninguna ciudad se llama así', alElegir: agregarCiudad,
    alBorrarAtras: () => quitarCiudad([...FIL.ciudades].pop()) });
  // su nombre accesible es la etiqueta "Ciudad principal"
  ciudadCombo.input.setAttribute('aria-labelledby', 'fCiudadLbl');
  pintarCiudades();
  persCombo = combobox($('fPersB'), { id: 'fPersIn', valor: FIL.pers, placeholder: 'Cualquiera',
    opciones: [{ v: '', l: 'Cualquiera' }, ...personalidadesEnUso().map(v => ({ v, l: v }))],
    nada: 'Nadie tiene esa personalidad', alElegir: v => { FIL.pers = v; pintarSug(); } });
};
// Los filtros nuevos tal como los lee calculo/invitados.js (las ciudades las mira candidatos()).
const numOpc = id => { const v = $(id).value.trim(); return v === '' ? null : +v; };
// Los canjes son montos: "50.000" son cincuenta mil (leerCampoNum, revisión 2026-11-16 #6).
const montoOpc = id => { const v = leerCampoNum($(id)); return Number.isFinite(v) ? v : null; };
const filtrosB = () => ({ canjeMin: montoOpc('fCanjeMin'), canjeMax: montoOpc('fCanjeMax'), genero: $('fGenero').value,
  edadMin: numOpc('fEdadMin'), edadMax: numOpc('fEdadMax'), pers: FIL.pers, busca: $('fBusca').value });

const candidatos = () => {
  const redes = redesBrief(), tr = $('fTramo').value, ci = ciudadesFiltro();
  // el género de la audiencia (S37) va en los filtros de filtrosB
  const er = +$('fEr').value/100, est = $('fEstado').value;
  const fb = filtrosB();
  return P.filter(p => {
    if (redes.length && !redes.some(r => p.redes.includes(r))) return false;
    if (tr && p.tramo !== tr) return false;
    if (ci.size && !ci.has(p.ciudades?.[0]?.[0])) return false;
    if (er && (p.er||0) < er) return false;
    if (est === 'act' && !p.activado) return false;
    if (est === 'nuevo' && p.activado) return false;
    if (est === 'ficha' && !p.ficha_envio) return false;
    if (!pasaFiltrosB(p, fb, persDe)) return false;
    return true;
  }).sort((a,b) => erRank(b)-erRank(a));
};
export const pintarSug = () => {
  pintarBrief();     // el paso 1 (S36); antes de candidatos, que lee sus campos
  pintarPieCamp();    // con el benchmark de la última carga (S45: la copia local y la carga real pueden traer otro)
  const c = candidatos();
  // S37: quien ya está invitado sigue a la vista con el botón en "Agregado"
  const ver = c.slice(0,12);
  const prom = canjePromedio(c);
  $('sugC').textContent = `${nf(c.length)} calzan · mostrando ${ver.length} ordenados por engagement` +
    (prom ? ` · canje promedio ${clpk(prom)}` : '');
  // cada fila abre la ficha también con el teclado (Enter o espacio, ui/acciones.js)
  const comoBoton = ' role="button" tabindex="0"';
  $('sug').innerHTML = ver.length ? ver.map(p => `<div class="sugrow${SEL.has(p.id) ? ' ya' : ''}" data-accion="ficha" data-id="${esc(p.id)}"${comoBoton}>
      <span class="av trchip ${p.tier}">${esc(p.ini)}</span>
      <span class="nm"><b class="abrir">${esc(p.u)}</b><span>${p.cuentas.map(c2=>RED[c2.red]).join(' + ')} ·
        ${kf(p.seg)} seg · ${erEnLinea(p.er)} · ${p0(p.muj)} muj</span></span>
      ${SEL.has(p.id) ? `<button class="addb ok" data-add="${esc(p.id)}" aria-disabled="true" aria-pressed="true">Agregado</button>`
        : `<button class="addb" data-add="${esc(p.id)}" title="Agregar">+</button>`}</div>`).join('')
    : `<div class="vacia">Nadie calza con esos filtros. Suelta alguno${$('fBusca').value ? ' o borra la búsqueda' : ''}.</div>`;
  $('sug').querySelectorAll('[data-add]').forEach(b => b.onclick = () => agregarInvitado(b.dataset.add, b.closest('.sugrow')));
};
// Lo que se sabe de un invitado al entrar: sus cuentas en las plataformas del brief, las piezas
// por defecto repartidas en los formatos del brief y la tarifa que declaró como canje.
const invitadoDe = (p, porDefecto) => ({ redes_seguir: redesSeguirDe(p, BRIEF.plataformas),
  piezas_por_formato: piezasPorFormato(null, [...BRIEF.formatos], porDefecto), canje: canjeDe(p) });
/**
 * Agrega a alguien a la campaña: desde el "+", desde una lista pegada o desde un alta (S37). Quien ya
 * está no se repite (el botón dice "Agregado"). `fila` es la fila sugerida desde donde sale
 * volando; con `pintar` en false quien llama repinta después (una lista pegada entra de una vez).
 */
export const agregarInvitado = (id, fila = null, pintar = true) => {
  if (SEL.has(id)) { sfx('nada'); return false; }
  const p = PID.get(id); if (!p) return false;
  const porDefecto = +$('cPiezas').value || 1;
  const inv = invitadoDe(p, porDefecto);
  INV.set(id, inv);
  SEL.set(id, totalPiezas(inv.piezas_por_formato) || porDefecto);
  ultimoAgregado = id;
  if (fila) volarAInvitados(fila);
  sfx('mas');
  if (pintar) { pintarSug(); pintarSel(); }
  return true;
};
/* ---------- la animación al agregar (S37) ----------
   El nombre sale de la fila sugerida hacia "Creadores invitados" (una copia que se mueve con la Web
   Animations API, medio segundo) y la fila nueva de la tabla se destaca un momento (CSS). Con
   prefers-reduced-motion no se mueve nada: la persona aparece en la tabla y el botón dice "Agregado". */
const volarAInvitados = fila => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !fila.animate) return;
  const nombre = fila.querySelector('.nm b') || fila;
  const de = nombre.getBoundingClientRect(), a = $('selC').getBoundingClientRect();
  const copia = document.createElement('span');
  copia.className = 'vuela'; copia.textContent = nombre.textContent; copia.setAttribute('aria-hidden', 'true');
  copia.style.left = de.left + 'px'; copia.style.top = de.top + 'px';
  document.body.appendChild(copia);
  const fuera = () => copia.remove();
  copia.animate([
    { transform: 'translate(0,0) scale(1)', opacity: 1 },
    { transform: `translate(${a.left - de.left}px, ${a.top - de.top}px) scale(.7)`, opacity: .15 },
  ], { duration: 480, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' }).finished.then(fuera, fuera);
};
export const pintarSel = () => {
  const ids = [...SEL.keys()];
  $('selC').textContent = ids.length ? `${ids.length} creadores` : 'nadie todavía';
  if (!ids.length) {
    $('selBody').innerHTML = '<div class="vacia">Agrega creadores desde el paso 2 con el botón <b>+</b>.</div>';
    return;
  }
  pintarSelB(ids);     // S37: redes a seguir, piezas por formato, canje y lápiz
};
// Sacar a alguien de la campaña que se está armando. S44: el aviso trae "Deshacer", que lo vuelve a poner en su
// lugar con sus piezas y su invitación (redes, piezas por formato, canje) tal como estaban.
const reponer = (mapa, id, valor, pos) => {
  const viejo = new Map(mapa);
  viejo.set(id, valor);
  mapa.clear();
  reinsertar([...viejo.keys()].filter(k => k !== id), id, pos).forEach(k => mapa.set(k, viejo.get(k)));
};
const sacarDeCampana = id => {
  const pos = [...SEL.keys()].indexOf(id), piezas = SEL.get(id), inv = INV.get(id);
  SEL.delete(id); INV.delete(id);
  sfx('menos'); pintarSug(); pintarSel();
  avisar(textoAviso('sacar-de-campana', PID.get(id)?.u || ''), { deshacer: () => {
    if (SEL.has(id)) return;
    reponer(SEL, id, piezas, pos);
    if (inv) reponer(INV, id, inv, [...INV.keys()].length);
    sfx('mas'); pintarSug(); pintarSel();
  } });
};
// El lápiz se dibuja (los glifos escritos caen en la fuente de símbolos del sistema).
const LAPIZ = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/>' +
  '<path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
// La tabla de invitados (S37): por persona, qué cuentas se siguen (se scrapean), cuántas piezas
// por cada formato del brief (o el número de siempre si el brief no tiene formatos), el canje, el
// lápiz que abre el editor de la plantilla y el quitar. El nombre abre la ficha.
const pintarSelB = ids => {
  const fmts = [...BRIEF.formatos], porDefecto = +$('cPiezas').value || 1;
  ids.forEach(id => {
    // quien no tiene INV todavía lo arma acá; las piezas por formato siguen a los formatos del brief
    const inv = INV.get(id) || invitadoDe(PID.get(id), SEL.get(id) || porDefecto);
    inv.piezas_por_formato = piezasPorFormato(inv.piezas_por_formato, fmts, SEL.get(id) || porDefecto);
    INV.set(id, inv);
    if (fmts.length) SEL.set(id, totalPiezas(inv.piezas_por_formato) || 1);
  });
  $('selBody').innerHTML = `<div class="selb"><table class="htab invb">
    <thead><tr><th>Creador</th><th>Redes a seguir</th><th>${fmts.length ? 'Piezas por formato' : 'Piezas'}</th>
    <th class="r">Canje (CLP)</th><th></th></tr></thead><tbody>
    ${ids.map(id => { const p = PID.get(id), inv = INV.get(id); return `<tr${id === ultimoAgregado ? ' class="nueva"' : ''}>
      <td class="nombre"><b class="abrir" role="button" tabindex="0" data-accion="ficha" data-id="${esc(id)}">${esc(p.u)}</b>
        <span class="dato">${p.nom && p.nom !== p.u ? esc(p.nom) + ' · ' : ''}${kf(p.seg)} seg · ${erEnLinea(p.er)}</span></td>
      <td><div class="rrss">${p.cuentas.map(c => `<label class="rs"><input type="checkbox" data-rs="${esc(id)}"
          value="${esc(c.red)}"${inv.redes_seguir.includes(c.red) ? ' checked' : ''}>${logo(c.red)}<span>${esc(RED[c.red] || c.red)}</span></label>`).join('')
        || '<span class="dato">sin cuentas</span>'}</div></td>
      <td><div class="pzs">${fmts.length ? fmts.map(f => `<label class="pz"><input class="piezas" type="number" min="0" max="20"
          value="${inv.piezas_por_formato[f] || 0}" data-pzf="${esc(id)}" data-f="${esc(f)}" aria-label="${esc(f)} de ${esc(p.u)}"><span>${esc(f)}</span></label>`).join('')
        : `<input class="piezas" type="number" min="1" max="10" value="${SEL.get(id)}" data-pz="${esc(id)}" aria-label="Piezas de ${esc(p.u)}">`}</div></td>
      <td class="r"><input class="canje" type="text" inputmode="numeric" autocomplete="off" data-num="monto" value="${inv.canje ?? ''}" placeholder="—"
          data-canje="${esc(id)}" aria-label="Canje de ${esc(p.u)}"></td>
      <td class="r"><div class="acc">
        <button class="addb lapiz" data-edit="${esc(id)}" title="Editar la plantilla" aria-label="Editar la plantilla de ${esc(p.u)}">${LAPIZ}</button>
        <button class="addb quitar" data-del="${esc(id)}" title="Quitar" aria-label="Quitar a ${esc(p.u)}">−</button></div></td>
      </tr>`; }).join('')}</tbody></table></div>`;
  ultimoAgregado = null;
  const cuerpo = $('selBody');
  cuerpo.querySelectorAll('[data-del]').forEach(b => b.onclick = () => sacarDeCampana(b.dataset.del));
  cuerpo.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => abrirEditor(b.dataset.edit));
  cuerpo.querySelectorAll('[data-rs]').forEach(c => c.onchange = () => {
    const id = c.dataset.rs;
    INV.get(id).redes_seguir = [...cuerpo.querySelectorAll(`[data-rs="${CSS.escape(id)}"]:checked`)].map(x => x.value);
    sfx('tick'); });
  cuerpo.querySelectorAll('[data-pzf]').forEach(i => i.onchange = () => {
    const id = i.dataset.pzf, inv = INV.get(id);
    inv.piezas_por_formato[i.dataset.f] = Math.max(0, Math.floor(+i.value) || 0);
    i.value = String(inv.piezas_por_formato[i.dataset.f]);
    SEL.set(id, totalPiezas(inv.piezas_por_formato) || 1); });
  cuerpo.querySelectorAll('[data-pz]').forEach(i => i.onchange = () => {
    SEL.set(i.dataset.pz, Math.max(1, +i.value || 1)); });
  cuerpo.querySelectorAll('[data-canje]').forEach(i => i.onchange = () => {
    const v = leerCampoNum(i); INV.get(i.dataset.canje).canje = v > 0 ? v : null; });
};

/* ---------- pegar una lista de cuentas (S37, B) ----------
   Lo pegado se resuelve contra la base (calculo/handles.js): los encontrados entran de una vez, los
   ambiguos se preguntan con sus candidatas y los que no están quedan con "Agregar a mano", que abre
   el alta de siempre con el usuario puesto; si se guarda, la persona nueva entra a la campaña. */
const personaTxt = p => `${esc(p.u)}${p.nom ? ` · ${esc(p.nom)}` : ''} · ${p.cuentas.map(c => RED[c.red] || c.red).join(' + ')} · ${kf(p.seg)} seg`;
const filaNo = (handle, red) => `<div class="pegaq no" data-h="${esc(handle)}"><span class="ph"><b>@${esc(handle)}</b> no está en la base.</span>
  <button type="button" class="pbtn sec chico" data-alta="${esc(handle)}" data-red="${esc(red || '')}">Agregar a mano</button></div>`;
const pintarPegaRes = (r, nuevos, yaEstaban) => {
  const partes = [];
  if (nuevos) partes.push(`<b>${nuevos}</b> ${nuevos === 1 ? 'entró' : 'entraron'} a la campaña`);
  if (yaEstaban) partes.push(`${yaEstaban} ya ${yaEstaban === 1 ? 'estaba' : 'estaban'}`);
  if (r.ambiguos.length) partes.push(`${r.ambiguos.length} por confirmar`);
  if (r.no.length) partes.push(`${r.no.length} no ${r.no.length === 1 ? 'está' : 'están'} en la base`);
  if (r.cortos.length) partes.push(`${r.cortos.length} ${r.cortos.length === 1 ? 'link corto' : 'links cortos'} sin usuario`);
  if (r.sinPerfil.length) partes.push(`${r.sinPerfil.length} ${r.sinPerfil.length === 1 ? 'link' : 'links'} que no ${r.sinPerfil.length === 1 ? 'es' : 'son'} de un perfil`);
  $('pegaRes').innerHTML = `<p class="pegasum">${r.total
    ? `De ${r.total} ${r.total === 1 ? 'cuenta' : 'cuentas'}: ${partes.join(' · ')}.`
    : 'No se entendió ninguna cuenta en lo pegado: una por línea, coma o espacio, con o sin @.'}</p>
    ${r.ambiguos.map(a => `<div class="pegaq amb" data-h="${esc(a.handle)}">
      <span class="ph"><b>@${esc(a.handle)}</b> puede ser más de una persona. ¿Cuál es?</span>
      <div class="cands">${a.candidatos.map(p => `<button type="button" class="tag" data-cand="${esc(p.id)}">${personaTxt(p)}</button>`).join('')}
        <button type="button" class="tag" data-ninguna="${esc(a.handle)}" data-red="${esc(a.red || '')}">Ninguna de estas</button></div></div>`).join('')}
    ${r.no.map(n => filaNo(n.handle, n.red)).join('')}
    ${r.cortos.map(c => `<div class="pegaq corto"><span class="ph"><b>${esc(c.crudo)}</b>: ese link corto no trae el usuario.
      Ábrelo y pega el link del perfil, o escribe el @.</span></div>`).join('')}
    ${r.sinPerfil.map(c => `<div class="pegaq sinperfil"><span class="ph"><b>${esc(c.crudo)}</b>: ese link no es de un perfil.
      Pega el link del perfil o escribe el @.</span></div>`).join('')}`;
};
const pegarHandles = () => {
  const texto = $('pegaIn').value;
  if (!texto.trim()) { $('pegaIn').focus(); return; }
  const r = resolverHandles(texto, P);
  let nuevos = 0, yaEstaban = 0;
  r.encontrados.forEach(e => { if (SEL.has(e.persona.id)) yaEstaban++; else if (agregarInvitado(e.persona.id, null, false)) nuevos++; });
  ultimoAgregado = null;   // entraron varios: no se destaca uno
  $('pegaIn').value = '';
  pintarPegaRes(r, nuevos, yaEstaban);
  pintarSug(); pintarSel();
  if (!nuevos) sfx('nada');
};
// "Agregar a mano": el alta de vistas/alta-editor.js con el usuario (y la red, si venía de un link) ya
// puestos. Al guardar, el alta de siempre deja a la persona en PID: si está, entra a la campaña y la fila
// de "no está" se da por resuelta. Si el alta no pasó (faltaban datos), sigue abierta y no pasa nada.
const altaDesdeHandle = (handle, red, fila) => {
  abrirAlta();
  if ($('ma_u')) $('ma_u').value = handle;
  if (red && $('ma_red')) $('ma_red').value = red;
  const guardar = $('maGuardar'), original = guardar.onclick;
  guardar.onclick = ev => {
    const id = 'man:' + ($('ma_u')?.value || '').replace(/^@/, '').trim();
    original?.call(guardar, ev);
    if (!PID.has(id)) return;
    agregarInvitado(id);
    if (fila?.isConnected) fila.outerHTML = `<p class="pegaok">@${esc(handle)} se agregó a mano y entró a la campaña.</p>`;
  };
};
const clicEnPegaRes = e => {
  const cand = e.target.closest('[data-cand]');
  if (cand) {
    const fila = cand.closest('.pegaq'), p = PID.get(cand.dataset.cand);
    agregarInvitado(cand.dataset.cand);
    if (p) fila.outerHTML = `<p class="pegaok">@${esc(fila.dataset.h)} entró como <b>${esc(p.u)}</b>.</p>`;
    return;
  }
  const ninguna = e.target.closest('[data-ninguna]');
  if (ninguna) { ninguna.closest('.pegaq').outerHTML = filaNo(ninguna.dataset.ninguna, ninguna.dataset.red); return; }
  const alta = e.target.closest('[data-alta]');
  if (alta) altaDesdeHandle(alta.dataset.alta, alta.dataset.red, alta.closest('.pegaq'));
};
// Los números de la campaña que se está armando: los creadores elegidos, las plataformas y el costo del paso 1, la configuración y las fórmulas vigentes.
export const proyectar = () => proyectarCon(SEL, PID,
  {redes: redesBrief(), costo: leerCampoNum($('cCosto')) || 0}, CFG, formCalc);
// Los mensajes del cargador al proyectar: se arman al mostrarse, con los valores de Ajustes de ese momento (CFG, lo
// que usa proyectar), no con el benchmark medido (2026-11-18, vistas/proyeccion-textos.js).
const msgs = () => msgsProyectar({ n: P.length, cuentas: M.n_cuentas, b: B, cfg: CFG, def: CFG_DEF });
// hoyISO y diaMas (fechas locales, sin el salto de día de toISOString) viven en ui/fechas.js.
export const fecha = n => diaMas(n).toLocaleDateString('es-CL', {day:'numeric', month:'long'});
const slugCamp = t => (t||'campana').normalize('NFD').replace(/[̀-ͯ]/g,'')
  .toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,34);

/* ---------- la campaña queda lista: las plantillas entran volando ---------- */
// Movimiento con sentido: cada creador elegido "vuela" a su lugar en el equipo. Rápido (bajo
// medio segundo por carta, todas encimadas) y una sola vez, para que no canse. La animación es
// de CSS: se dispara y listo, nadie espera a que termine para ver la proyección.
const volarPlantillas = ids => {
  const cont = $('proyVuelo');
  const gente = ids.map(id => PID.get(id)).filter(Boolean).slice(0, 12);
  if (!gente.length) return;
  cont.classList.remove('oculto');
  cont.innerHTML = `<div class="vtit"><b>El equipo quedó así</b>
      <span>${gente.length} ${gente.length === 1 ? 'creador' : 'creadores'} en cancha</span></div>
    <div class="vpista">${gente.map((p,i) => `
      <div class="vcarta" style="--i:${i};--gi:${(i%2?1:-1)*(18+i*4)}deg">
        <span class="av trchip ${p.tier}">${esc(p.ini)}</span>
        <b>${esc(p.u)}</b>
        <em>${kf(p.seg)} · ${esc(TRAMO_LBL[p.tramo]||'')}</em>
      </div>`).join('')}</div>`;
  if (SON) gente.forEach((_,i) => setTimeout(() => sfx('tick'), i*70));
};


/* ---------- el brief copiable ----------
   El texto de "Copiar el brief" (en la vista de la campaña, S38): el periodo, las plataformas, los invitados con lo
   que se sigue de cada uno, Qué sí y Qué no, la proyección y las fichas. */
// S68: `piezasDe(id)` y `detalle(id)` dicen las piezas y lo que se sigue de cada invitado (de la campaña guardada: su
// `extra` y sus filas de campana_creadores).
const lineasQue = (titulo, l) => l?.length ? ['', titulo, ...l.map(x => `  - ${x}`)] : [];
const textoBrief = ({ nom, cli, cod, desde, hasta, extra, enRedes, gente, r, pzIgual, conFicha, sinFicha,
  piezasDe: piezasDeId, detalle }) => [

        `CAMPAÑA: ${nom}`, `Cliente: ${cli}`, `Código: ${cod}`,
        desde ? `Periodo de tracking: ${fechaTxt(desde)} al ${hasta ? fechaTxt(hasta) : '—'} (${desde} al ${hasta || '—'})`
          : 'Periodo de tracking: sin periodo declarado',
        // S36: las plataformas, los formatos y las keywords
        `Plataformas: ${enRedes}`,
        `Formatos: ${extra.formatos.length ? extra.formatos.join(', ') : 'sin definir'}`,
        `Keywords: ${extra.keywords.length ? extra.keywords.join(', ') : 'sin keywords'}`,
        `Piezas por creador: ${pzIgual != null ? pzIgual : 'distintas por creador (ver INVITADOS)'}`,
        '', `INVITADOS (${gente.length})`,
        ...gente.map(p => `  ${p.u} · ${TRAMO_LBL[p.tramo]} · ${nf(p.seg)} seg · ER ${erCopia(p.er)} · ` +
          `${p.ficha_envio ? 'ficha lista' : 'FALTA FICHA'}${p.activado ? ' · ya trabajó con nosotros' : ''}` +
          `${pzIgual != null ? '' : ` · ${piezasDeId(p.id)} ${piezasDeId(p.id) === 1 ? 'pieza' : 'piezas'}`}` +
          detalle(p.id)),   // S37: qué se sigue y las piezas por formato
        ...lineasQue('QUÉ SÍ', extra.dos), ...lineasQue('QUÉ NO', extra.donts),
        // 2026-11-18: de dónde sale la referencia de alcance para estos invitados (vistas/referencia.js)
        '', 'PROYECCIÓN', '  ' + referenciaDe(gente),
        `  Alcance sumado: ${nf(r.seg)} seguidores (con superposición)`,
        `  Impresiones esperadas: ${nf(r.impR)}`,
        `  EMV esperado: ${clp(r.emvR)}`,
        `  Publicarían ${Math.round(r.n*r.act)} de ${r.n} (activación ${p0(r.act)})`,
        '', 'FICHAS', `  ${conFicha} con RUT y dirección · ${sinFicha} por capturar`,
      ].join('\n');

/* ---------- "Copiar el brief" de la vista de la campaña (S68, U6) ----------
   Se arma cada vez desde la campaña guardada (sus columnas y su `extra`) y sus creadores (campana_creadores en el
   historial de cada persona, con lo que se sigue de cada uno), no desde lo que había en memoria al crearla: el botón
   está siempre, también después de recargar o en otro computador. La proyección se vuelve a calcular con los
   benchmarks de hoy. */
const detalleDe = h => {
  const x = extraInvitado(h);
  const pz = Object.entries(x.piezas_por_formato).map(([f, n]) => `${n} ${f}`).join(' + ');
  return `${x.redes_seguir.length ? ` · sigue ${x.redes_seguir.map(r => RED[r] || r).join(' y ')}` : ''}` +
    `${pz ? ` · ${pz}` : ''}${x.canje ? ` · canje ${clp(x.canje)}` : ''}`;
};
/** El texto de "Copiar el brief" de una campaña (2026-11-17: sin quienes no aceptaron). @param {any} c */
export const briefDeCampana = c => {
  const filas = creadoresDeCampana(P, c).filter(f => !noAcepto(f.h));
  const gente = filas.map(f => f.p);
  const piezas = new Map(filas.map(({ p, h }) => [p.id, piezasDe(h).comprometidas ?? Math.floor(+h.pub || 0)]));
  const detalles = new Map(filas.map(({ p, h }) => [p.id, detalleDe(h)]));
  const redes = Array.isArray(c.plataformas) ? c.plataformas : [];
  const r = proyectarCon(new Map(gente.map(p => [p.id, piezas.get(p.id) || 1])), PID, { redes, costo: 0 }, CFG, formCalc);
  const pzs = [...piezas.values()], pzIgual = pzs.length && pzs.every(x => x === pzs[0]) ? pzs[0] : null;
  const conFicha = gente.filter(p => p.ficha_envio).length;
  const lista = v => Array.isArray(v) ? v : [];
  return textoBrief({ nom: c.nombre, cli: c.cliente || 'Sin cliente', cod: c.id, desde: c.desde, hasta: c.hasta,
    extra: { formatos: lista(c.formatos), keywords: lista(c.keywords), dos: lista(c.dos), donts: lista(c.donts) },
    enRedes: redes.length ? redesTxt(redes) : (c.redes || redesTxt([])), gente, r, pzIgual, conFicha,
    sinFicha: gente.length - conFicha, piezasDe: id => piezas.get(id), detalle: id => detalles.get(id) || '' });
};

/* ---------- poner en marcha (S38) ----------
   La campaña con su brief en campanas.extra, los invitados en campana_creadores (S37) y las tareas a mano con fecha (campana_pasos: seguimiento en Lefty y despacho, que
   S32 alerta si vencen). Mientras se guarda, "Armando tu campaña…"; después, la vista de la campaña. Los
   invitados entran al historial de cada persona en memoria, como quedan al recargar (adaptador, histDe), y
   así la vista los encuentra. Si la campaña no se guardó, no se abre nada: el aviso queda en "Poner en marcha". */
const ponerEnMarchaB = async ({ nom, cli, cod, desde, hasta, que, marca, variantes }) => {
  const r = proyectar();
  const gente = [...SEL.keys()].map(id => PID.get(id)).filter(Boolean);
  // S68: Qué sí / Qué no van a extra.dos / donts (el formulario público los lee); el brief copiable se arma después
  // desde la campaña guardada (briefDeCampana)
  const redes = redesBrief(), extra = { ...extraDeBrief(variantes), dos: que.dos, donts: que.donts, cuentas_marca: marca };
  const filasInv = gente.map(p => ({ campana_id: cod, persona_id: p.id, piezas: SEL.get(p.id) || 0,
    extra: extraInvitado(INV.get(p.id) || invitadoDe(p, SEL.get(p.id) || 1)) }));
  const hoy = hoyISO();     // la fecha de ahora: la pestaña puede llevar abierta desde antes de la medianoche
  const pasos = pasosIniciales({ desde, hasta }, hoy);
  registrar('campana');
  let fallo = null, aviso = '';
  await ponerEnMarcha({ nombre: nom, gente, lineas: ['Guardando la campaña',
    `Invitando a ${gente.length} ${gente.length === 1 ? 'creador' : 'creadores'}`,
    `Dejando ${pasos.length} tareas a mano con fecha`] }, async marcar => {
    const g = await cpsAgregar({ id: cod, nombre: nom, cliente: cli, tipo: 'campana', desde, hasta,
      redes: redes.length ? redes.map(x => RED[x] || x).join(', ') : 'Instagram, TikTok', influencers: gente.length,
      perfiles: r.cuentas, activos: null, piezas: null, impresiones: null, emv: null, carga: hoy, ...extra });
    if (!g.ok) { fallo = g.error; return; }
    marcar(0);
    const inv = await guardando(crearCampanaCreadores(filasInv), 'los invitados', { id: cod });
    if (inv.ok) {
      filasInv.forEach(f => {
        const p = PID.get(f.persona_id); if (!p) return;
        (p.hist ||= []).push({ ...f.extra, cid: cod, c: nom, cli, tipo: 'campana', desde, act: 0, pub: f.piezas, imp: 0, emv: 0 });
      });
      marcar(1);
    } else aviso = 'Los invitados no quedaron guardados en la base: la tabla de creadores queda vacía.';
    const ps = await guardando(crearPasos(cod, pasos), 'las tareas', { id: cod });
    if (ps.ok) { sumarPasos(ps.valor); marcar(2); }
    else aviso = (aviso ? aviso + ' ' : '') + 'Las tareas a mano no quedaron guardadas.';
  });
  if (fallo) {
    $('flujo').innerHTML = `<p class="nota aviso-guardado" role="alert">
      <b style="color:var(--bad)">La campaña no quedó guardada en la base.</b> ${esc(fallo?.message || '')}
      Revisa la conexión y vuelve a apretar <b>Crear campaña</b>.</p>`;
    sfx('nada');
    return;
  }
  await abrirCampanaVista(cod, aviso);
};

/* ---------- editar una campaña (S68, U4) ----------
   "Editar campaña" (vista de la campaña) reabre este mismo brief (BRIEF, pintarBrief) con lo que tiene la campaña;
   #vCamp lleva data-editando y el CSS de B deja solo el brief, con Guardar cambios / Cancelar. Lo que la persona
   tenía a medio armar en Crear campaña se guarda aparte (BORRADOR) y vuelve al terminar. Se guarda con la versión
   leída (editarCampana): si alguien guardó antes, no se pisa y el aviso lo dice. Salir hacia cualquier otra vista
   termina la edición (main.js llama a terminarEdicion en irA). */
let EDITANDO = null;      // {id, version, nombre} de la campaña que se edita
let BORRADOR = null;      // lo que había en Crear campaña antes de editar
const CAMPOS_BRIEF = ['cNom', 'cCli', 'cDesde', 'cHasta', 'cDos', 'cDonts', 'cMarca', 'cVar'];
const tomarBrief = () => ({ campos: Object.fromEntries(CAMPOS_BRIEF.map(id => [id, $(id).value])),
  plataformas: [...BRIEF.plataformas], formatos: [...BRIEF.formatos], keywords: [...BRIEF.keywords], desdeSolo,
  aprobacion: /** @type {HTMLInputElement} */ ($('cAprob')).checked });
const ponerBrief = b => {
  CAMPOS_BRIEF.forEach(id => { $(id).value = b.campos[id] ?? ''; });
  /** @type {HTMLInputElement} */ ($('cAprob')).checked = b.aprobacion === true;
  BRIEF.plataformas.clear(); b.plataformas.forEach(x => BRIEF.plataformas.add(x));
  BRIEF.formatos.clear(); b.formatos.forEach(x => BRIEF.formatos.add(x));
  BRIEF.keywords = [...b.keywords];
  desdeSolo = b.desdeSolo || '';
  $('cHasta').min = $('cDesde').value;
  briefPintado = false;    // las chips y las keywords se vuelven a armar con lo nuevo
};
const marcarEdicion = on => {
  $('vCamp').toggleAttribute('data-editando', on);
  $('cTit').textContent = on ? 'Editar campaña' : 'Crear campaña';
  $('briefEditar').hidden = !on;
  $('bVolverCamps').textContent = on ? '← Volver a la campaña' : '← Volver a campañas';
};
/** Abre el brief con lo que tiene la campaña. @param {any} c */
export const editarCampanaB = async c => {
  if (!c) return;
  if (!EDITANDO) BORRADOR = tomarBrief();
  EDITANDO = { id: c.id, version: c.version, nombre: c.nombre };
  const lista = v => Array.isArray(v) ? v : [];
  ponerBrief({ campos: { cNom: c.nombre || '', cCli: c.cliente || '', cDesde: c.desde || '', cHasta: c.hasta || '',
    cDos: textoQue(c.dos), cDonts: textoQue(c.donts), cMarca: textoCuentasMarca(c.cuentas_marca),
    cVar: textoVariantes(c.variantes) },
    plataformas: lista(c.plataformas), formatos: lista(c.formatos), keywords: lista(c.keywords), desdeSolo: '',
    aprobacion: c.aprobacion === true });
  avisarBrief('');
  marcarEdicion(true);
  sfx('abrir');
  await irA('camp');
  $('cNom').focus({ preventScroll: true });
};
/** Deja Crear campaña como estaba antes de editar (si se estaba editando). */
export const terminarEdicion = () => {
  if (!EDITANDO) return;
  EDITANDO = null;
  if (BORRADOR) ponerBrief(BORRADOR);
  BORRADOR = null;
  marcarEdicion(false);
  avisarBrief('');
};
const guardarEdicion = async () => {
  const e = EDITANDO; if (!e) return;
  const btn = /** @type {HTMLButtonElement} */ ($('bGuardarCamp'));
  if (btn.getAttribute('aria-busy') === 'true') return;
  const nombre = $('cNom').value.trim();
  if (!nombre) { avisarBrief('Escribe el nombre de la campaña.', $('cNom')); sfx('nada'); return; }
  const fechas = validarFechas($('cDesde').value, $('cHasta').value);
  if (!fechas.ok) { avisarBrief(fechas.error, $(fechas.campo === 'desde' ? 'cDesde' : 'cHasta')); sfx('nada'); return; }
  if (!BRIEF.plataformas.size) {
    avisarBrief('Elige al menos una plataforma para la campaña.', $('cPlat').querySelector('button')); sfx('nada'); return;
  }
  const que = validarQue($('cDos').value, $('cDonts').value);
  if (!que.ok) { avisarBrief(que.error, $(que.campo === 'dos' ? 'cDos' : 'cDonts')); sfx('nada'); return; }
  const marca = validarCuentasMarca($('cMarca').value);
  if (!marca.ok) { avisarBrief(marca.error, $('cMarca')); sfx('nada'); return; }
  const vars = validarVariantes($('cVar').value);
  if (!vars.ok) { avisarBrief(vars.error, $('cVar')); sfx('nada'); return; }
  const redes = [...BRIEF.plataformas];
  const cambios = { nombre, cliente: $('cCli').value.trim() || 'Sin cliente', desde: fechas.desde, hasta: fechas.hasta,
    redes: redes.map(x => RED[x] || x).join(', '),
    extra: { ...extraDeBrief(vars.variantes), dos: que.dos, donts: que.donts, cuentas_marca: marca.cuentas } };
  btn.setAttribute('aria-busy', 'true'); btn.textContent = 'Guardando…';
  const r = await guardando(editarCampana(e.id, cambios, e.version), 'la campaña', { id: e.id });
  btn.removeAttribute('aria-busy'); btn.textContent = 'Guardar cambios';
  if (r.ok) cpsCambiar(r.valor);
  if (EDITANDO !== e) return;        // se fue a otra vista mientras guardaba: lo guardado igual queda en memoria
  if (!r.ok) { avisarBrief(r.error?.message || 'La campaña no quedó guardada.'); btn.focus(); sfx('nada'); return; }
  terminarEdicion();
  sfx('listo');
  await abrirCampanaVista(e.id);
  avisar(textoAviso('editar-campana', nombre));
};

/* ---------- la lista de campañas ---------- */
const EST_LBL = {activa:'Activa', fin:'Finalizada', pool:'Pool de scouting'};
let cpsFiltro = '';
// S40 (B): las cifras de cada campaña salen de lo mismo que su vista tipo Lefty (calculo/seguimiento.js,
// cifrasDeCampana): sus creadores en campana_creadores con el estado que les puso el equipo. El resumen del
// export (influencers, activos) contaba perfiles que no están en la base y no veía los estados a mano.
const cifrasB = (c, num) => {
  const k = cifrasDeCampana(P, c, T.plan);
  return `${num(nf(k.invitados), k.invitados === 1 ? 'invitado' : 'invitados')}
        ${num(nf(k.publicaron), 'publicaron')}
        ${num(k.piezas != null ? nf(k.piezas) : '—', 'piezas')}
        ${num(k.alcance ? kf(k.alcance) : '—', 'alcance')}
        ${num(k.emv ? clpk(k.emv) : '—', 'EMV')}`;
};
export const pintarCamps = () => {
  const todas = todasCampanas();
  const act = todas.filter(c => estadoCamp(c) === 'activa').length;
  const fin = todas.filter(c => estadoCamp(c) === 'fin').length;
  $('cpsSub').textContent = `${act} ${act===1?'activa':'activas'} · ${fin} ${fin===1?'finalizada':'finalizadas'} · ` +
    `${todas.filter(c => estadoCamp(c)==='pool').length} pools · ${todas.length} en total`;
  // S68: las archivadas solo con el filtro "Archivadas"
  $('cpsFiltros').innerHTML = FILTROS_LISTA
    .map(([v,l]) => `<button class="tag" aria-pressed="${cpsFiltro===v}" data-f="${v}">${l}</button>`).join('');
  $('cpsFiltros').querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
    cpsFiltro = b.dataset.f; pintarCamps(); });
  const ver = filtrarLista(todas, cpsFiltro, estadoCamp);
  $('cpsLista').innerHTML = ver.length ? ver.map((c,i) => {
    const e = estadoCamp(c);
    const num = (b,l) => `<div><b>${b}</b><span>${l}</span></div>`;
    return `<div class="cpcard" data-camp="${esc(c.id)}" style="--i:${i}" role="link" tabindex="0">
      <div class="cpizq">
        <span class="cpest ${e}">${EST_LBL[e]}</span>
        ${estaArchivada(c) ? '<span class="cpest archivada">Archivada</span>' : ''}
        ${c.origen === 'radar' ? '<span class="cpest pool">armada en el Radar</span>' : ''}
        <h3>${esc(c.nombre)}</h3>
        <div class="meta">${c.cliente ? esc(c.cliente)+' · ' : ''}${
          c.desde ? esc(c.desde)+' al '+esc(c.hasta||'—') : 'sin periodo declarado'}${
          c.redes ? ' · '+esc(c.redes) : ''}</div>
      </div>
      <div class="cpnums">${c.tipo === 'campana' ? cifrasB(c, num) : `
        ${num(nf(c.influencers), 'creadores')}
        ${num(c.activos != null ? nf(c.activos) : '—', 'publicaron')}
        ${num(c.piezas ? nf(c.piezas) : '—', 'piezas')}
        ${num(c.impresiones ? kf(c.impresiones) : '—', 'impresiones')}
        ${num(c.emv ? clpk(c.emv) : '—', 'EMV')}`}
      </div></div>`;
  }).join('') : `<div class="vacia">${cpsFiltro === 'archivada' ? 'No hay campañas archivadas. Se archivan desde la vista de cada campaña.'
    : 'No hay campañas con ese filtro.'}</div>`;
  $('cpsLista').querySelectorAll('[data-camp]').forEach(el => el.onclick = () => {
    const c = todas.find(x => x.id === el.dataset.camp);
    // S38: una campaña se abre en su vista tipo Lefty; un pool, en Creadores
    if (c && c.tipo === 'campana') { sfx('nav'); abrirCampanaVista(c.id); return; }
    irA('busca');
  });
  $('pieCamps').innerHTML = PIE_CAMPS +
    '<br>Clic en una campaña abre su vista: los creadores invitados, en qué estado va cada uno y las tareas a mano.';
  pintarCalendarioCamps();   // S32: las pestañas Lista | Calendario
};
const PIE_CAMPS = `<b>Estado.</b> Una campaña está <b>activa</b> si su periodo de tracking
    todavía no terminó, y <b>finalizada</b> si ya pasó. Los <b>pools</b> son exports sin publicaciones:
    listas de candidatos, no campañas ejecutadas.`;

// Los selectores y botones de Crear campaña y de la lista. main.js lo llama donde estaba este código.
export const montarCampanas = () => {
  $('fTramo').innerHTML = '<option value="">Todas</option>' +
    TRAMO_ORDEN.filter(k => P.some(p => p.tramo === k))
      .map(k => `<option value="${k}">${TRAMO_LBL[k]}</option>`).join('');
  $('bArmar').onclick = async () => {
    if (!SEL.size) { $('proyVacia').innerHTML = 'Primero agrega creadores en el paso 2.'; return; }
    volarPlantillas([...SEL.keys()]);      // la animación corre sola; los números no la esperan
    const r = await cargar(msgs(), proyectar);
    $('proyVacia').classList.add('oculto');
    $('proyKpis').classList.remove('oculto');
    $('proyNota').classList.remove('oculto');
    $('proyKpis').innerHTML = `
      <div class="kpi big"><b>${clpk(r.emvR)}</b><span>EMV esperado</span></div>
      <div class="kpi"><b>${kf(r.impR)}</b><span>impresiones esperadas</span></div>
      <div class="kpi"><b>${kf(r.seg)}</b><span>seguidores alcanzables</span></div>
      <div class="kpi"><b>${r.n}</b><span>creadores invitados</span></div>
      <div class="kpi"><b>${Math.round(r.n*r.act)}</b><span>publicarían</span></div>
      ${r.costoTot ? `<div class="kpi"><b>${clpk(r.costoTot)}</b><span>costo total</span></div>
        <div class="kpi"><b>${r.roi ? r.roi.toLocaleString('es-CL',{maximumFractionDigits:1})+'x' : '—'}</b>
        <span>retorno en EMV</span></div>` : ''}`;
    // Con los valores que usó el cálculo (CFG); si alguno es de Ajustes, lo dice con el medido al lado. Debajo, de dónde
    // sale la referencia de alcance para estos creadores (hallazgo datos-y-calculos-4, 2026-11-18).
    const gente = [...SEL.keys()].map(id => PID.get(id)).filter(Boolean);
    $('proyNota').innerHTML = notaComoSeCalcula(B, CFG, CFG_DEF, r, { kf, clpk }) + notaReferencia(gente);
  };
  ['cPiezas','fTramo','fEr','fEstado'].forEach(id =>
    $(id).addEventListener('change', pintarSug));
  // S36: el término no puede quedar antes del inicio, y tocar cualquier campo del brief apaga el aviso
  $('cDesde').addEventListener('change', () => { $('cHasta').min = $('cDesde').value; });
  $('briefB').addEventListener('input', () => avisarBrief(''));
  // S37: los filtros nuevos y el buscador repintan las sugerencias (el buscador, al dejar de escribir);
  // pegar una lista (el botón, o Ctrl/⌘ + Enter en el campo) y lo que se contesta debajo
  ['fCanjeMin','fCanjeMax','fGenero','fEdadMin','fEdadMax'].forEach(id => $(id).addEventListener('change', pintarSug));
  const buscar = conPausa(pintarSug, 120);
  $('fBusca').addEventListener('input', () => buscar.programar());
  $('pegaBtn').onclick = pegarHandles;
  $('pegaIn').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); pegarHandles(); } });
  $('pegaRes').addEventListener('click', clicEnPegaRes);
  $('bCrear').onclick = async () => {
    if (!SEL.size) {
      $('flujo').innerHTML = '<div class="vacia">Primero agrega creadores en el paso 2.</div>';
      return;
    }
    // S36: el brief tiene que estar completo antes de crear nada
    const fechas = fechasBrief();
    if (!fechas.ok) {
      avisarBrief(fechas.error, $(fechas.campo === 'desde' ? 'cDesde' : 'cHasta')); sfx('nada'); return;
    }
    if (!BRIEF.plataformas.size) {
      avisarBrief('Elige al menos una plataforma para la campaña.', $('cPlat').querySelector('button')); sfx('nada'); return;
    }
    // S68: Qué sí / Qué no, hasta 10 líneas de 120 caracteres cada una
    const que = validarQue($('cDos').value, $('cDonts').value);
    if (!que.ok) { avisarBrief(que.error, $(que.campo === 'dos' ? 'cDos' : 'cDonts')); sfx('nada'); return; }
    // S94: las cuentas de la marca, hasta 5
    const marca = validarCuentasMarca($('cMarca').value);
    if (!marca.ok) { avisarBrief(marca.error, $('cMarca')); sfx('nada'); return; }
    // S95: las variantes del producto, hasta 3
    const vars = validarVariantes($('cVar').value);
    if (!vars.ok) { avisarBrief(vars.error, $('cVar')); sfx('nada'); return; }
    const nom = $('cNom').value.trim() || 'Campaña sin nombre';
    const cli = $('cCli').value.trim() || 'Sin cliente';
    const cod = slugCamp(cli) + '-' + slugCamp(nom);
    // Si el código ya está tomado no se guarda nada: hay que avisarlo antes de armar el flujo,
    // o la pantalla diría que la campaña se creó cuando no se creó ninguna.
    if (todasCampanas().some(x => x.id === cod)) {
      $('flujo').innerHTML = `<div class="vacia">Ya existe una campaña con el código
        <b>${esc(cod)}</b>. Cambia el nombre o el cliente en el paso 1 y vuelve a apretar
        <b>Crear campaña</b>.</div>`;
      sfx('nada');
      return;
    }
    // S38: "Armando tu campaña…" y la vista de la campaña
    await ponerEnMarchaB({ nom, cli, cod, ...fechas, que, marca: marca.cuentas, variantes: vars.variantes });
  };
  $('bNueva').onclick = () => { terminarEdicion(); irA('camp'); };
  // S68: Guardar cambios / Cancelar al editar una campaña
  $('bGuardarCamp').onclick = guardarEdicion;
  $('bCancelarEd').onclick = () => { const id = EDITANDO?.id; terminarEdicion(); sfx('menos'); if (id) abrirCampanaVista(id); else irA('camps'); };
  $('bVolverCamps').onclick = () => { const id = EDITANDO?.id; terminarEdicion(); if (id) abrirCampanaVista(id); else irA('camps'); };
  pintarPieCamp();
};

// El pie de Crear campaña: de dónde salen los creadores sugeridos y los números de la proyección. Cita la campaña
// medida del benchmark solo si la carga la trae (hayBench); sin ella decía "undefined publicaciones". 2026-11-17: sin
// el lema del prototipo (src/textos.test.js lo vigila). 2026-11-18: los valores son los de Ajustes (CFG), los que usa
// el cálculo, con el medido al lado si un admin cambió alguno (vistas/proyeccion-textos.js), y de dónde sale la
// referencia de alcance de cada tamaño (vistas/referencia.js).
const pintarPieCamp = () => {
  $('pieCamp').innerHTML = `Los creadores que sugiere salen de la base. ${pieProyeccion(B, CFG, CFG_DEF)}
    <br><span data-ref-alcance>${esc(referenciaDe([]))}</span>
    <br>Con más campañas cargadas, estos números se afinan solos: cada medición que entra a la base
    recalcula las medianas.`;
};
