// Crear campaña (vistas/campanas.js): armar el paso 1 en pantalla (chips, keywords y filtros) y el paso 2, a quién
// invitamos. Las sugerencias filtradas, agregar y sacar invitados (SEL e INV) y la tabla con lo que se sigue de cada
// uno; también el pie de la pantalla.
import { esc, nf, kf, p0, clpk, erEnLinea } from '../../ui/formato.js';
import { hoyISO } from '../../ui/fechas.js';
import { $ } from '../../ui/dom.js';
import { RED, logo } from '../../ui/redes.js';
import { sfx } from '../../ui/sonido.js';
import { leerCampoNum } from '../../ui/campos-num.js';
import { combobox } from '../../ui/combobox.js';
import { avisar } from '../../ui/avisos.js';
import { textoAviso, reinsertar } from '../../calculo/avisos.js';
import { PLATAFORMAS, FORMATOS, agregarKeyword, keywordsUsadas } from '../../calculo/brief.js';
import { pasaFiltrosB, canjeDe, canjePromedio, redesSeguirDe, piezasPorFormato, totalPiezas } from '../../calculo/invitados.js';
import { pieProyeccion } from '../proyeccion-textos.js';
import { referenciaDe } from '../referencia.js';
import { B, P, PID, CFG, CFG_DEF, T, erRank, todasCampanas } from '../../app/estado.js';
import { ciudadesTop } from '../creadores.js';
import { abrirEditor, persDe } from '../alta-editor.js';
import { BRIEF, CREAR, redesBrief, avisarBrief } from './brief.js';

/* ---------- crear campaña ---------- */
export const SEL = new Map();          // id -> piezas

let kwCombo = null, ciudadCombo = null;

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
/** Una lista pegada entra de una vez: no se destaca a nadie al pintar la tabla. */
export const olvidarDestacado = () => { ultimoAgregado = null; };

// Las ciudades del paso 2: las chips del desplegable buscable (varias, S37).
const ciudadesFiltro = () => FIL.ciudades;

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
export const pintarBrief = () => {
  if (CREAR.desdeSolo && $('cDesde').value === CREAR.desdeSolo && CREAR.desdeSolo !== hoyISO()) {
    $('cDesde').value = CREAR.desdeSolo = hoyISO(); $('cHasta').min = CREAR.desdeSolo;
  }
  $('briefH').textContent = CREAR.editando ? 'Cambia lo que necesites y guarda: los creadores invitados no se tocan'
    : 'Define qué campaña es: plataformas, formatos, fechas, keywords y qué sí y qué no';
  $('fCiudadLbl').htmlFor = 'fCiudadIn';
  if (CREAR.briefPintado) {
    kwCombo?.opciones(opcionesKw()); persCombo?.opciones([{ v: '', l: 'Cualquiera' }, ...personalidadesEnUso().map(x => ({ v: x, l: x }))]);
    return;
  }
  CREAR.briefPintado = true;
  pintarChips($('cPlat'), PLATAFORMAS, BRIEF.plataformas, r => RED[r]);
  pintarChips($('cFmt'), FORMATOS, BRIEF.formatos, f => f);
  // el inicio parte en hoy (el de ahora, no el de cuando se abrió la pestaña); el término lo pone el equipo
  if (!$('cDesde').value) $('cDesde').value = CREAR.desdeSolo = hoyISO();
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
  $('sug').innerHTML = ver.length ? ver.map(p => `<div class="sugrow${SEL.has(p.id) ? ' ya' : ''}" data-accion="ficha" data-id="${esc(p.id)}" role="button" tabindex="0">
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
export const invitadoDe = (p, porDefecto) => ({ redes_seguir: redesSeguirDe(p, BRIEF.plataformas),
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

// El pie de Crear campaña: de dónde salen los creadores sugeridos y los números de la proyección. Cita la campaña
// medida del benchmark solo si la carga la trae (hayBench); sin ella decía "undefined publicaciones". 2026-11-17: sin
// el lema del prototipo (src/revisiones/textos.test.js lo vigila). 2026-11-18: los valores son los de Ajustes (CFG), los que usa
// el cálculo, con el medido al lado si un admin cambió alguno (vistas/proyeccion-textos.js), y de dónde sale la
// referencia de alcance de cada tamaño (vistas/referencia.js).
export const pintarPieCamp = () => {
  $('pieCamp').innerHTML = `Los creadores que sugiere salen de la base. ${pieProyeccion(B, CFG, CFG_DEF)}
    <br><span data-ref-alcance>${esc(referenciaDe([]))}</span>
    <br>Con más campañas cargadas, estos números se afinan solos: cada medición que entra a la base
    recalcula las medianas.`;
};
