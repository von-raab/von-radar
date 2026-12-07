// Scouting (vistas/scouting.js): la lista de la propuesta. Proponer (scProponer), la nota con los conteos, la tabla de
// los elegidos con su "¿Por qué este creador?", "Agregar a mano" y, abajo, las sugerencias ("Otros que calzan") con la
// selección y el lote de cada lista (S83).
import { esc, sinAc, nf, kf, p0, clp, clpk, kpi } from '../../ui/formato.js';
import { imgFoto } from '../../ui/fotos.js';
import { $ } from '../../ui/dom.js';
import { RED } from '../../ui/redes.js';
import { sfx } from '../../ui/sonido.js';
import { avisar } from '../../ui/avisos.js';
import { textoAviso } from '../../calculo/avisos.js';
import { seleccionar, sugeridos } from '../../calculo/scouting.js';
import { textoLote, reponerVarios } from '../../calculo/lote.js';
import { montarSeleccion, casillaSel } from '../../ui/seleccion.js';
import { montarBarraLote } from '../lote.js';
import { PORQUE_MAX } from '../../calculo/brief.js';
import { P, PID, CFG, versionP } from '../../app/estado.js';
import { armarIndice, buscarEnIndice } from '../../calculo/buscador.js';
import { SC_SEL, SC_BRIEF, ponerSel, ponerBriefPropuesto, scBrief, scClave, scCosto, scAlcance, scEmv, scCandidatos,
  scTotales, scNombreActual } from './brief.js';
import { SC_ACTUAL, scPorqueDe, scCambiarEn, scProgramarGuardado } from './guardado.js';

// 2026-11-17: los usuarios normalizados para "Agregar a mano" (#scAdd), en el orden de P: se arman una vez y se
// rearman si cambian las personas (versionP), no en cada tecla (calculo/buscador.js).
let scIndice = null, scIndiceVersion = -1, scIndiceLargo = -1;
const indiceUsuarios = () => {
  if (!scIndice || scIndiceVersion !== versionP() || scIndiceLargo !== P.length) {
    scIndice = armarIndice(P, p => sinAc(p.u));
    scIndiceVersion = versionP(); scIndiceLargo = P.length;
  }
  return scIndice;
};
// Quiénes entran y en qué orden lo decide seleccionar (calculo/scouting.js): presupuesto,
// piezas y canje, con los topes SC_TOPE y SC_TOPE_CANJE.
export const scProponer = () => {
  const B2 = scBrief();
  ponerSel(seleccionar(scCandidatos(B2), B2, CFG));
  ponerBriefPropuesto(scClave(B2));
  scNotaDe(B2);
  scPintar(); sfx('listo');
};
// La nota de arriba se arma con el brief que se le pasa y no con el que quedó de la vez
// anterior: al abrir una propuesta guardada los conteos tienen que ser los suyos.
// Cuántos entran y de qué tipo lo escribe scPintar en #scDesglose (ver ahí).
export const scNotaDe = B2 => {
  const cand = scCandidatos(B2);
  const sinFicha = cand.filter(p => !p.ficha_envio).length;
  const nPagados = SC_SEL.map(id => PID.get(id))
    .filter(p => p && scCosto(p) > 0).length;
  // con presupuesto y ningún pagado, se dice por qué: o no alcanza, o nadie tiene tarifa
  const porQueNinguno = !cand.some(p => scCosto(p) > 0)
    ? ' Ninguno de los que calzan tiene tarifa cargada.'
    : ' El presupuesto no alcanza para ninguna tarifa.';
  $('scNota').innerHTML = `Calzan <b>${nf(cand.length)}</b> creadores con este brief.
    <span id="scDesglose"></span>${B2.pres > 0 && !nPagados ? porQueNinguno : ''}
    ${sinFicha ? `<br><b>${nf(sinFicha)}</b> de los que calzan no tienen
         ficha de envío: se pueden proponer, pero no despachar hoy.` : ''}`;
};
// S68: "¿Por qué este creador?" bajo cada fila; lo ve el cliente en su lista (/p/lista/<token>).
const porqueFila = (p, i) => {
  const v = scPorqueDe(p.id);
  return `<tr class="scpq" style="--i:${Math.min(i,12)}"><td colspan="8"><div class="scpq-c">
    <label class="scpq-l" for="scpq${i}">¿Por qué ${esc(p.u)}?</label>
    <textarea id="scpq${i}" class="scpq-in" data-scporque="${esc(p.id)}" rows="1" maxlength="${PORQUE_MAX}"
      aria-describedby="scpqn${i}" placeholder="Lo que verá el cliente junto a su tarjeta: por qué calza con la marca">${esc(v)}</textarea>
    <span class="scpq-n" id="scpqn${i}" aria-live="polite">${v.length}/${PORQUE_MAX}</span></div></td></tr>`;
};
// Las celdas de un creador, de la casilla al envío: iguales en la propuesta y en "Otros que calzan". `sel` es la
// selección de esa tabla (S83).
const celdasCreador = (p, B2, sel) => `<td>${casillaSel(p.id, p.u, !!sel?.tiene(p.id))}<span class="av">${
  p.foto ? imgFoto(p) : esc(p.ini)}</span><button
    class="lnk" data-accion="ficha" data-id="${esc(p.id)}"><b>${esc(p.u)}</b></button>
    ${p.nom ? `<br><span style="color:var(--ink3);font-size:11.5px">${esc(p.nom)}</span>` : ''}</td>
  <td><span class="trchip ${p.tier}">${esc(p.tramo)}</span></td>
  <td class="r">${nf(p.seg)}</td>
  <td class="r">${kf(scAlcance(p) * B2.pz)}</td>
  <td class="r">${clpk(scEmv(p, B2.pz))}</td>
  <td class="r">${scCosto(p) ? clp(scCosto(p) * B2.pz) : '—'}</td>
  <td>${p.ficha_envio ? '<span class="e g">listo</span>' : '<span class="e w">falta ficha</span>'}</td>`;
export const scPintar = () => {
  const { B2, ps, alc, emv } = scTotales();
  // El desglose de la nota sale de lo elegido ahora y no de lo que se propuso: después de
  // agregar o quitar a mano tiene que seguir diciendo lo mismo que los KPIs. Solo está mientras
  // la nota es la de la última propuesta; guardar o limpiar la reemplazan. Y si el brief de la
  // pantalla ya no es el que armó la selección, no hay nada que desglosar: se pide proponer de
  // nuevo en vez de mezclar los datos de dos momentos.
  const desglose = $('scDesglose');
  if (desglose && SC_BRIEF && scClave(B2) !== SC_BRIEF) {
    desglose.textContent = ' Cambiaste el brief: vuelve a proponer.';
  } else if (desglose) {
    const nPag = ps.filter(p => scCosto(p) > 0).length;
    const gasto = ps.reduce((a,p) => a + scCosto(p)*B2.pz, 0);
    desglose.innerHTML = B2.pres > 0
      ? `Con ${clp(B2.pres)} de presupuesto entran <b>${ps.length}</b>:
         <b>${nPag}</b> ${nPag === 1 ? 'pagado' : 'pagados'}${nPag ? ` por ${clp(gasto)}` : ''}
         y <b>${ps.length - nPag}</b> por canje.`
      : `Sin presupuesto declarado se propone una lista corta de <b>${ps.length}</b>; para
         llenar por plata, pon el presupuesto y la tarifa de cada uno.`;
  }
  $('scKpis').classList.toggle('oculto', !ps.length);
  scProgramarGuardado();
  if (!ps.length) {
    $('scSalida').innerHTML = `<div class="vacia">Llena el brief y aprieta
      <b>Proponer creadores</b>.</div>`;
    $('scH2').textContent = 'Se puede agregar y quitar a mano';   // tras Limpiar no queda el conteo viejo
    scPintarSug();
    scPintarLote();
    return;
  }
  const cost = ps.reduce((a,p) => a + scCosto(p)*B2.pz, 0);
  const seg = ps.reduce((a,p) => a + (p.seg||0), 0);
  $('scKpis').innerHTML = [
    [nf(ps.length), 'creadores en la propuesta', ''],
    [kf(seg), 'seguidores sumados', ''],
    [kf(alc), 'alcance esperado', `${B2.pz} ${B2.pz===1?'pieza':'piezas'} por creador`],
    [clpk(emv), 'EMV esperado', ''],
    [cost ? clpk(cost) : 'canje', 'costo', cost ? `${p0(cost/(B2.pres||cost))} del presupuesto` : 'sin tarifas cargadas'],
    [cost ? '×'+(emv/cost).toLocaleString('es-CL',{maximumFractionDigits:1}) : '—', 'retorno en EMV', ''],
    // (un "—" queda marcado como dato que falta por ui/sindato.js)
  ].map(([v,l,s2],i) => kpi(v, l, s2, i)).join('');

  $('scH2').textContent = `${ps.length} elegidos · clic en el nombre para ver su plantilla`;
  // S83: una casilla por fila y la de toda la propuesta en la cabecera, dentro de la celda del creador (la tabla se
  // vuelve filas en el celular por la posición de cada columna); la barra de los elegidos va aparte
  $('scSalida').innerHTML = `<div class="tablaw"><table class="lst"><thead><tr>
      <th><input type="checkbox" class="selcas" id="scLoteTodos" data-sc-todos
        aria-label="Elegir todos los de la propuesta">Creador</th><th>Categoría</th><th class="r">Seguidores</th>
      <th class="r">Alcance esperado</th><th class="r">EMV esperado</th><th class="r">Costo</th>
      <th>Envío</th><th></th></tr></thead><tbody>
    ${ps.map((p,i) => `<tr style="--i:${Math.min(i,12)}" class="conpq${SC_SELC?.tiene(p.id) ? ' elegida' : ''}" data-sel-id="${esc(p.id)}">
      ${celdasCreador(p, B2, SC_SELC)}
      <td><button class="addb quitar" data-scq="${esc(p.id)}" title="Sacar de la propuesta"
        aria-label="Sacar a ${esc(p.u)} de la propuesta">−</button></td>
    </tr>${porqueFila(p, i)}`).join('')}</tbody></table></div>
    <div class="campos" style="margin:16px 0 0">
      <label style="min-width:280px"><span class="eyebrow">Agregar a mano</span>
        <input id="scAdd" list="scLista" placeholder="@usuario" autocomplete="off">
        <datalist id="scLista"></datalist></label>
    </div>
    <p class="nota" id="scAviso" style="margin:10px 0 0"></p>`;
  const inp = $('scAdd');
  // Dos personas distintas pueden tener el mismo usuario —el alta manual no se funde con la
  // base—, así que cuando eso pasa la opción del datalist se distingue con su red, sus
  // seguidores y, si es el caso, que es un alta manual, y acá se anota a quién corresponde esa
  // etiqueta. Solo entran las etiquetas largas: el usuario pelado se resuelve buscando en P, y
  // así no se confunden. El mapa no se vacía al repintar porque elegir una opción también
  // dispara input, y ahí se perdería la etiqueta recién ofrecida.
  const opciones = new Map();
  const aviso = html => { $('scAviso').innerHTML = html; };
  const pintarLista = ps => {
    // se cuenta con la misma clave con que busca agregar: "ana" y "ANA" son el mismo usuario
    const veces = {};
    ps.forEach(p => { const k = sinAc(p.u); veces[k] = (veces[k] || 0) + 1; });
    $('scLista').innerHTML = ps.map(p => {
      if (veces[sinAc(p.u)] < 2) return `<option value="${esc(p.u)}">`;
      let et = `${p.u} · ${p.redes.map(r => RED[r] || r).join(' + ')} · ${kf(p.seg || 0)}`
        + (p.manual ? ' · alta manual' : '');
      while (opciones.has(et) && opciones.get(et) !== p.id) et += ' ·';
      opciones.set(et, p.id);
      return `<option value="${esc(et)}">`;
    }).join('');
  };
  // mientras se escribe solo se sugiere: "ana" camino a "ana_m" no puede meter a nadie
  inp.addEventListener('input', () => {
    aviso('');
    const t = inp.value.trim();
    if (opciones.has(t)) return;   // acaba de elegir una opción: no se le deshace la lista
    const q = sinAc(t.replace(/^@/,''));
    pintarLista(!q ? [] : buscarEnIndice(indiceUsuarios(), q, 20));
  });
  // se agrega al confirmar: con Enter, o con el change que dispara elegir del datalist
  const agregar = () => {
    const t = inp.value.trim();
    if (!t) return;
    const elegido = opciones.has(t) ? PID.get(opciones.get(t)) : null;
    const hall = elegido ? [elegido] : P.filter(x => sinAc(x.u) === sinAc(t.replace(/^@/,'')));
    if (!hall.length) { aviso(`No hay nadie con el usuario <b>${esc(t)}</b>.`); return; }
    if (hall.length > 1) {
      pintarLista(hall);
      aviso(`<b>${esc(hall[0].u)}</b> está <b>repetido</b>: hay ${hall.length} creadores con ese
        usuario. Elige cuál en la lista de sugerencias.`);
      return;
    }
    const p = hall[0];
    inp.value = '';
    if (SC_SEL.includes(p.id)) { aviso(`<b>${esc(p.u)}</b> ya estaba en la propuesta.`); return; }
    const x = SC_ACTUAL;
    SC_SEL.push(p.id); sfx('mas'); scPintar();
    // 2026-11-17: con "Deshacer", que lo saca de la propuesta donde se agregó (aunque ya se haya abierto otra)
    avisar(textoAviso('agregar-a-propuesta', p.u), { que: `@${p.u} agregado a la propuesta`, deshacer: () => {
      if (SC_ACTUAL !== x) return scCambiarEn(x, sel => sel.filter(y => y !== p.id));
      if (!SC_SEL.includes(p.id)) return { ok: false, motivo: 'Ya no estaba en la lista.' };
      ponerSel(SC_SEL.filter(y => y !== p.id)); sfx('menos'); scPintar(); return true; } });
  };
  // change también salta al salir del campo, y eso no es confirmar: el clic afuera metería lo
  // que iba escrito, y el repintado se comería el clic en el "−" de una fila. Al elegir del
  // datalist el foco sigue en el campo; al salir, no.
  inp.addEventListener('change', () => { if (document.activeElement === inp) agregar(); });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } });
  scPintarSug();
  scPintarLote();
};
/* ---------- S83: la selección y el lote en Scouting ----------
   Casillas en la lista de la propuesta y en las sugerencias (los que calzan con el brief y no están, de más alcance a
   menos). Cada lista tiene su barra de los elegidos (vistas/lote.js): en la propuesta, Quitar de la propuesta,
   Agregar a campaña…, Etiquetar… y Exportar a Excel; en las sugerencias, Agregar a la propuesta. Elegir en una
   suelta lo elegido en la otra (una barra a la vez). Quitar y agregar cambian la pantalla al tiro y el autoguardado
   guarda con la versión; "Deshacer" vuelve a la propuesta de origen aunque ya se haya abierto otra (scCambiarEn). */
let SC_SELC = null, SC_SUGC = null, SC_BARRA = null, SC_SUG_BARRA = null;
let SC_SUG = [];   // las sugerencias a la vista, en orden
// Lo elegido en las dos listas se suelta al abrir otra propuesta o con Limpiar: era de la otra.
export const soltarElegidos = () => { SC_SELC?.limpiar(); SC_SUGC?.limpiar(); };
const scPintarSug = () => {
  const el = $('scSug'); if (!el) return;
  const B2 = scBrief();
  const ver = SC_BRIEF != null || SC_ACTUAL != null;
  SC_SUG = ver ? sugeridos(scCandidatos(B2), SC_SEL, scAlcance) : [];
  el.classList.toggle('oculto', !ver);
  if (!ver) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="scsug-cab"><h3>Otros que calzan con el brief</h3>
      <span>${SC_SUG.length ? `Los ${SC_SUG.length === 1 ? '' : nf(SC_SUG.length) + ' '}de más alcance esperado que no están en la
        propuesta. Elige y agrégalos.` : 'Todos los que calzan ya están en la propuesta.'}</span></div>
    ${SC_SUG.length ? `<div class="tablaw"><table class="lst"><thead><tr>
      <th>Creador</th><th>Categoría</th><th class="r">Seguidores</th><th class="r">Alcance esperado</th>
      <th class="r">EMV esperado</th><th class="r">Costo</th><th>Envío</th><th></th></tr></thead><tbody>
      ${SC_SUG.map(p => `<tr data-sel-id="${esc(p.id)}"${SC_SUGC?.tiene(p.id) ? ' class="elegida"' : ''}>
        ${celdasCreador(p, B2, SC_SUGC)}<td></td></tr>`).join('')}
      </tbody></table></div>` : ''}`;
};
const scPintarLote = () => {
  const todos = /** @type {HTMLInputElement | null} */ ($('scLoteTodos'));
  if (todos && SC_SELC) {
    const n = SC_SEL.filter(id => SC_SELC.tiene(id)).length;
    todos.checked = !!n && n === SC_SEL.length; todos.indeterminate = !!n && n < SC_SEL.length;
  }
  SC_BARRA?.pintar(); SC_SUG_BARRA?.pintar();
};
// Quitar de la propuesta los elegidos: la pantalla al tiro (el autoguardado guarda con la versión); Deshacer los vuelve
// a poner donde estaban, en esta propuesta o, si ya se abrió otra, directo en la de origen.
const scQuitarLote = async ids => {
  const x = SC_ACTUAL, antes = [...SC_SEL], fuera = new Set(ids);
  const sacados = antes.filter(id => fuera.has(id));
  ponerSel(antes.filter(id => !fuera.has(id)));
  SC_SELC?.limpiar();
  sfx('menos'); scPintar();
  const texto = textoLote({ accion: 'quitar', n: sacados.length, destino: scNombreActual(x) });
  return { ok: true, n: sacados.length, accion: 'quitar-de-propuesta', texto, que: texto, deshacer: () => {
    if (SC_ACTUAL !== x) return scCambiarEn(x, sel => reponerVarios(sel, antes, sacados));
    ponerSel(reponerVarios(SC_SEL, antes, sacados)); sfx('mas'); scPintar(); return true;
  } };
};
// Agregar a la propuesta los elegidos de las sugerencias, al final; Deshacer saca solo a esos.
const scSumarLote = async ids => {
  const x = SC_ACTUAL, nuevos = ids.filter(id => !SC_SEL.includes(id));
  ponerSel([...SC_SEL, ...nuevos]);
  SC_SUGC?.limpiar();
  sfx('mas'); scPintar();
  const texto = textoLote({ accion: 'agregar', n: nuevos.length, destino: scNombreActual(x), yaEstaban: ids.length - nuevos.length });
  const fuera = new Set(nuevos);
  return { ok: true, n: nuevos.length, accion: 'sumar-a-propuesta', texto, que: texto, deshacer: () => {
    if (SC_ACTUAL !== x) return scCambiarEn(x, sel => sel.filter(id => !fuera.has(id)));
    if (!SC_SEL.some(id => fuera.has(id))) return { ok: false, motivo: 'Ya no estaban en la lista.' };
    ponerSel(SC_SEL.filter(id => !fuera.has(id))); sfx('menos'); scPintar(); return true;
  } };
};
const scVerProp = () => !$('vScout').classList.contains('oculto');
export const montarLoteScouting = () => {
  // una barra a la vez: elegir en una lista suelta lo elegido en la otra
  const soltar = otra => () => { if (otra()?.n()) otra().limpiar(); };
  const soltarSug = soltar(() => SC_SUGC), soltarProp = soltar(() => SC_SELC);
  SC_SELC = montarSeleccion($('scSalida'), { ids: () => SC_SEL,
    alCambiar: e => { if (e.n) soltarSug(); scPintarLote(); } });
  SC_SUGC = montarSeleccion($('scSug'), { ids: () => SC_SUG.map(p => p.id),
    alCambiar: e => { if (e.n) soltarProp(); scPintarLote(); } });
  SC_BARRA = montarBarraLote($('scLoteBarra'), {
    pre: 'scLote', sel: SC_SELC, visible: scVerProp, visibles: () => SC_SEL,
    acciones: ['sacar', 'campana', 'etiqueta', 'excel'],
    propias: { sacar: { texto: 'Quitar de la propuesta', hacer: scQuitarLote } },
    alTerminar: () => scPintar(),
    foco: () => $('scLoteTodos'),
  });
  SC_SUG_BARRA = montarBarraLote($('scSugBarra'), {
    pre: 'scSugLote', sel: SC_SUGC, visible: scVerProp, visibles: () => SC_SUG.map(p => p.id),
    acciones: ['sumar'],
    propias: { sumar: { texto: 'Agregar a la propuesta', hacer: scSumarLote } },
    alTerminar: () => scPintar(),
    foco: () => /** @type {HTMLElement | null} */ ($('scSug').querySelector('input[data-sel]')),
  });
  // la casilla de la cabecera: toda la propuesta o nada
  $('scSalida').addEventListener('change', e => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || !t.hasAttribute('data-sc-todos') || !SC_SELC) return;
    if (t.checked) SC_SELC.todo(); else SC_SELC.limpiar();
    sfx(t.checked ? 'tick' : 'menos');
  });
};
