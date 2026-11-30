// Scouting: el brief del cliente, la propuesta de creadores que arma la plataforma (quiénes entran
// y en qué orden lo decide seleccionar, en calculo/scouting.js) y de ahí la propuesta imprimible.
// Todo el cálculo usa nuestros propios benchmarks.
//
// Este es el archivo de entrada de la vista (main.js y las otras vistas importan de acá): pinta lo de la propuesta
// abierta (scAbrirPropuesta, scPintarActual) y engancha la vista (montarScouting); cada parte vive en vistas/scouting/:
//   * brief.js: el brief, quiénes calzan, lo elegido (SC_SEL) y sus totales;
//   * guardado.js: las propuestas guardadas, la abierta y el autoguardado;
//   * lista.js: proponer, la tabla de la propuesta, "Agregar a mano", las sugerencias y el lote;
//   * propuesta.js: la propuesta imprimible y el texto para el PPT.
import { esc, clpk } from '../ui/formato.js';
import { copiarBtn } from '../ui/copiar.js';
import { guardando } from '../ui/guardado.js';
import { cabeceraModal } from '../ui/modal.js';
import { $ } from '../ui/dom.js';
import { sfx } from '../ui/sonido.js';
import { avisar } from '../ui/avisos.js';
import { textoAviso, reinsertar } from '../calculo/avisos.js';
import { PORQUE_MAX } from '../calculo/brief.js';
import { crearPropuestas } from '../datos/trabajo.js';
import { PID, YO, esAdmin } from '../app/estado.js';
import { abrirModal, cerrarDuelo } from './duelo.js';
import { pintarListaCliente } from './lista-cliente.js';
import { pintarResponsables } from './responsables.js';
import { montarHistorial } from './historial.js';
import { botonRecordar, lineasRecordatorios } from './recordatorios.js';
import { botonFavorito, anotarReciente } from './favoritos.js';
import { irA } from '../ui/navegacion.js';
import { SC_SEL, SC_TRAMOS, ponerSel, ponerTramos, ponerBriefPropuesto, scBrief, scClave, scPintarBrief }
  from './scouting/brief.js';
import { SC_LISTA, SC_ACTUAL, SC_PORQUE, ponerActual, olvidarPorque, fijarAbrirPropuesta, scAutoguardado, scCambios,
  scGuardarAbierta, scCambiarEn, scProgramarGuardado } from './scouting/guardado.js';
import { scProponer, scNotaDe, scPintar, montarLoteScouting, soltarElegidos } from './scouting/lista.js';
import { scTexto, scVerPropuesta } from './scouting/propuesta.js';

export { SC_SEL, SC_TRAMOS, scBrief, scCosto, scAlcance, scCandidatos, opcionesConConteo } from './scouting/brief.js';
export { scGuardarYa, scGuardadoProgramado, scSinGuardar, scActual, scFundir, scPropuestas, scUltimaMia }
  from './scouting/guardado.js';
export { scProponer, scPintar } from './scouting/lista.js';
export { scVerPropuesta } from './scouting/propuesta.js';

const scPintarActual = () => {
  const el = $('scActual'); if (!el) return;
  const x = SC_ACTUAL;
  el.classList.toggle('oculto', !x);
  el.innerHTML = x ? `Abierta: <b>${esc(x.nombre || 'Sin cliente')}</b>. Los cambios se guardan solos en la
    base del equipo; <b>Limpiar</b> para empezar otra.` : '';  // S54 (B): la lista para el cliente de la propuesta abierta (compartir y ver lo que respondió)
  pintarListaCliente($('scCliente'), x);
  // S81 (B): quién está a cargo de la propuesta abierta (recién cuando ya está guardada: tiene id)
  pintarResponsables($('scResp'), x && x.id != null ? { tipo: 'propuesta', id: x.id } : null);
  // S89 (B): "Recordarme" y mis recordatorios de la propuesta abierta (recién guardada: tiene id)
  const rec = $('scRec');
  if (rec) {
    const f = x && x.id != null ? { tipo: /** @type {const} */ ('propuesta'), id: x.id } : null;
    rec.classList.toggle('oculto', !f);
    // S91: y la estrella de favoritos, junto a "Recordarme"
    rec.innerHTML = f ? `${botonFavorito(f, 'pbtn sec chico')}${botonRecordar(f, 'pbtn sec chico')}${lineasRecordatorios(f)}` : '';
  }
  // S86 (B): las notas y los cambios de la propuesta abierta (vistas/historial.js)
  montarHistorial($('scHist'), x && x.id != null ? { tipo: 'propuesta', id: x.id, titulo: 3 } : null);
};
// Carga una propuesta en la pantalla: el brief, la selección y la nota con sus propios conteos.
export const scAbrirPropuesta = x => {
  scAutoguardado.ya();
  const b = x.brief || {};
  $('scCli').value = b.cli || ''; $('scCamp').value = b.camp || '';
  $('scPres').value = b.pres || 0; $('scPz').value = b.pz || 1;
  $('scMin').value = b.min || 0; $('scComuna').value = b.comuna || '';
  $('scNicho').value = b.nicho || ''; $('scRed').value = b.red || '';
  $('scSoloDesp').checked = !!b.soloDesp;
  ponerTramos(new Set(b.tramos || []));
  document.querySelectorAll('[data-sctramo]').forEach(t =>
    t.setAttribute('aria-pressed', String(SC_TRAMOS.has(t.dataset.sctramo))));
  ponerSel([...(x.seleccion || [])]);
  ponerActual(x); olvidarPorque();
  if (x.id != null) anotarReciente({ tipo: 'propuesta', id: x.id });   // S91: para ⌘K (Recientes)
  soltarElegidos();   // S83: lo elegido era de la otra propuesta
  if (!x._conflicto) { $('scConflicto').classList.add('oculto'); $('scConflicto').innerHTML = ''; }
  // la nota se vuelve a armar con el brief de esta propuesta: la de la anterior no aplica
  const B2 = scBrief(); ponerBriefPropuesto(scClave(B2)); scNotaDe(B2);
  scPintarActual();
  scPintar();
};
fijarAbrirPropuesta(scAbrirPropuesta);   // "Recargar la propuesta" de guardado.js
// S43: "Agregar a propuesta…" de Creadores guardó una selección nueva en `x`; si es la que está abierta acá,
// la pantalla toma esa selección (y su versión), para que el autoguardado no choque con lo recién guardado.
export const scSiAbiertaRecargar = x => { if (SC_ACTUAL === x) scAbrirPropuesta(x); };
/** Va a Scouting y abre la propuesta `id` (texto o número), si está: la paleta ⌘K, favoritos, Equipo y Mi día. */
export const abrirPropuestaPorId = async id => {
  const x = SC_LISTA.find(y => String(y.id) === String(id));
  await irA('scout');
  if (x) scAbrirPropuesta(x);
};
const scQuien = x => x.updated_by && x.updated_by === YO.id ? 'tuya' : 'de otra persona del equipo';
// Cuáles trae "Propuestas guardadas": desde S81 el equipo ve las suyas y las que tiene a cargo; un admin, todas.
const GUARDADAS_DE = () => esAdmin() ? 'Todas las del equipo' : 'Las tuyas y las que te asignaron';

// Lo que se pinta al entrar a Scouting (irA).
export const pintarScout = () => { scPintarBrief(); scPintar(); scPintarActual(); };

// Los listeners de la vista. main.js lo llama donde estaba este código.
export const montarScouting = () => {
  montarLoteScouting();
  $('scProponer').onclick = scProponer;
  $('scLimpiar').onclick = () => { scAutoguardado.ya(); ponerActual(null); scPintarActual();
    $('scConflicto').classList.add('oculto'); $('scConflicto').innerHTML = '';
    ponerSel([]); SC_TRAMOS.clear(); ponerBriefPropuesto(null); olvidarPorque(); soltarElegidos();
    document.querySelectorAll('[data-sctramo]').forEach(b => b.setAttribute('aria-pressed','false'));
    $('scNota').innerHTML = ''; scPintar(); sfx('menos'); };
  $('scVer').onclick = scVerPropuesta;
  // S40 (B): "Ver la propuesta" se cierra con Escape, como los demás diálogos (desde el 2026-11-17, en ui/capa.js)
  $('scCopiar').onclick = async e => {
    if (!SC_SEL.length) { $('scNota').innerHTML = '<b>Primero arma la lista.</b>'; return; }
    await copiarBtn(e.target, scTexto, {vuelta: 'Copiar para PPT', ms: 1800});
  };
  // Guardar crea una propuesta nueva en la base, a nombre de quien la guarda, y la deja abierta: desde
  // ahí cada cambio se guarda solo. Entra al tiro a la lista; si la base no la acepta, sale y se dice.
  // Mejoras (2026-11-18): con una propuesta abierta, Guardar guarda esa (y reintenta lo que no se pudo
  // guardar), no crea otra igual; otra se empieza con Limpiar. En conflicto (alguien más la editó) guardar en esa
  // pisaría lo suyo: crea una nueva con lo de la pantalla, y la nota lo dice.
  $('scSalvar').onclick = () => {
    const abierta = SC_ACTUAL;
    if (abierta && !abierta._conflicto) return scGuardarAbierta(abierta);
    if (!SC_SEL.length) { $('scNota').innerHTML = '<b>Primero arma la lista.</b>'; return; }
    scAutoguardado.ya();
    const c = scCambios();
    const x = {...c, version: null, owner: YO.id, updated_by: YO.id, updated_at: new Date().toISOString()};
    SC_LISTA.unshift(x); ponerActual(x); scPintarActual();
    x._creando = guardando(crearPropuestas([c]), 'la propuesta').then(r => {
      x._creando = null;
      if (r.ok) { Object.assign(x, r.valor[0]); if (SC_ACTUAL === x) scPintarActual(); return r; }
      const i = SC_LISTA.indexOf(x); if (i >= 0) SC_LISTA.splice(i, 1);
      if (SC_ACTUAL === x) { ponerActual(null); scPintarActual(); }
      $('scNota').innerHTML = `<b style="color:var(--bad)">La propuesta no quedó guardada.</b> ${esc(r.error?.message || '')}`;
      return r;
    });
    sfx('listo');
    if (abierta) {
      // la de antes queda como la dejó la otra persona: su aviso de conflicto ya no es de lo que está abierto
      $('scConflicto').classList.add('oculto'); $('scConflicto').innerHTML = '';
      $('scNota').innerHTML = `<b>Guardada como una propuesta nueva</b>, a tu nombre. La otra queda como la dejó quien
        la editó; desde ahora los cambios se guardan solos en esta.`;
    } else {
      $('scNota').innerHTML = `<b>Guardada</b> a tu nombre. Desde ahora los cambios se guardan solos y la
        encuentras en <b>Propuestas guardadas</b>.`;
    }
  };
  $('scGuardadas').onclick = () => {
    const l = SC_LISTA;
    $('cmpbox').innerHTML = `
      ${cabeceraModal('Propuestas guardadas', `${GUARDADAS_DE()}, la más nueva primero. Al abrir una se vuelve a cargar el brief.`)}
      <div class="nfobody">${l.length ? l.map((x,i) => `<div class="hfila" data-scabrir="${i}" role="button" tabindex="0">
          <span class="nm"><b>${esc(x.nombre || 'Sin cliente')}</b>
            <span>${(x.seleccion || []).length} creadores · ${scQuien(x)} ·
              ${esc(new Date(x.updated_at || Date.now()).toLocaleDateString('es-CL'))}</span></span>
          <span class="val"><b>${clpk((x.brief || {}).pres)}</b></span></div>`).join('')
        : '<p class="nota">Todavía no hay ninguna guardada.</p>'}</div>`;
    abrirModal();
  };
  document.body.addEventListener('click', e => {
    const t = e.target.closest('[data-sctramo]');
    if (t) { const v = t.dataset.sctramo;
      SC_TRAMOS.has(v) ? SC_TRAMOS.delete(v) : SC_TRAMOS.add(v);
      t.setAttribute('aria-pressed', String(SC_TRAMOS.has(v))); sfx('tick'); scProgramarGuardado(); return; }
    const q = e.target.closest('[data-scq]');
    if (q) { const id = q.dataset.scq, pos = SC_SEL.indexOf(id), x = SC_ACTUAL;
      ponerSel(SC_SEL.filter(y => y !== id)); sfx('menos'); scPintar();
      // S44 (B): "Deshacer" lo vuelve a poner en su lugar; el guardado automático guarda la propuesta igual que al sacarlo.
      // Si mientras tanto se abrió otra propuesta, vuelve a la de origen (x), no a la que está a la vista.
      avisar(textoAviso('sacar-de-propuesta', PID.get(id)?.u || ''), { deshacer: () => {
        if (SC_ACTUAL !== x) return scCambiarEn(x, sel => reinsertar(sel, id, pos));
        ponerSel(reinsertar(SC_SEL, id, pos)); sfx('mas'); scPintar(); return true; } });
      return; }
    const a = e.target.closest('[data-scabrir]');
    if (a) { const x = SC_LISTA[+a.dataset.scabrir]; if (!x) return;
      scAbrirPropuesta(x); cerrarDuelo(); sfx('listo'); }
  });
  // S68: el porqué de cada creador se guarda solo, como el brief (y el contador dice cuánto queda)
  document.body.addEventListener('input', e => {
    const t = e.target;
    if (!(t instanceof HTMLTextAreaElement) || !t.dataset.scporque) return;
    SC_PORQUE[t.dataset.scporque] = t.value;
    const n = t.parentElement?.querySelector('.scpq-n');
    if (n) { n.textContent = `${t.value.length}/${PORQUE_MAX}`; n.classList.toggle('cerca', t.value.length > PORQUE_MAX - 30); }
    scProgramarGuardado();
  });
  // Un cambio en el brief de una propuesta abierta también se guarda solo.
  ['scCli','scCamp','scComuna','scNicho','scRed','scMin','scPres','scPz','scSoloDesp'].forEach(id =>
    $(id).addEventListener('input', scProgramarGuardado));
  // Auditoría de fiabilidad (2026-11-18): al volver la red, lo que no se guardó de la propuesta abierta se guarda solo.
  // Es seguro: va en la fila, manda la versión (un cambio de otra persona es conflicto) y si nada cambió no manda nada.
  window.addEventListener('online', scProgramarGuardado);
};
