// Scouting: el brief del cliente, la propuesta de creadores que arma la plataforma (quiénes entran
// y en qué orden lo decide seleccionar, en calculo/scouting.js) y de ahí la propuesta imprimible.
// Todo el cálculo usa nuestros propios benchmarks.
import { esc, urlSegura, sinAc, nf, kf, p0, clp, clpk, erCopia } from '../ui/formato.js';
import { copiarBtn } from '../ui/copiar.js';
import { imgFoto } from '../ui/fotos.js';
import { guardando, conPausa, yaNoFaltaGuardar } from '../ui/guardado.js';
import { cabeceraModal } from '../ui/modal.js';
import { $ } from '../ui/dom.js';
import { RED } from '../ui/redes.js';
import { sfx } from '../ui/sonido.js';
import { esB } from '../ui/version.js';
import { leerCampoNum } from '../ui/campos-num.js';
import { avisar } from '../ui/avisos.js';
import { textoAviso, reinsertar } from '../calculo/avisos.js';
import { TRAMO_ORDEN, TRAMO_LBL } from '../calculo/personas.js';
import { costoDe, seleccionar, sugeridos, SC_TOPE_CANJE } from '../calculo/scouting.js';
import { textoLote, reponerVarios } from '../calculo/lote.js';
import { montarSeleccion, casillaSel } from '../ui/seleccion.js';
import { montarBarraLote } from './lote.js';
import { erParaCliente } from '../calculo/engagement.js';
import { mismoBrief } from '../calculo/trabajo.js';
import { juntarPorque, PORQUE_MAX } from '../calculo/brief.js';
import { crearPropuestas, guardarPropuesta, leerPropuesta } from '../datos/trabajo.js';
import { P, PID, CFG, T, YO, alcEsp, fundirPorId, esAdmin, versionP } from '../estado.js';
import { armarIndice, buscarEnIndice } from '../calculo/buscador.js';
import { abrirModal, cerrarDuelo } from './duelo.js';
import { referenciaDe } from './referencia.js';
import { persDe } from './alta-editor.js';
import { pintarListaCliente } from './lista-cliente.js';
import { pintarResponsables } from './responsables.js';
import { montarHistorial } from './historial.js';
import { botonRecordar, lineasRecordatorios } from './recordatorios.js';
import { botonFavorito, anotarReciente } from './favoritos.js';
import { abrirCapa, cerrarCapa } from '../ui/capa.js';

// El brief entra arriba, la plataforma propone gente de la base ordenada por alcance por peso,
// y de ahí sale una propuesta imprimible. Todo el cálculo usa nuestros propios benchmarks.
export let SC_SEL = [];            // ids elegidos, en orden
export let SC_TRAMOS = new Set();
// El brief con el que se armó SC_SEL. Si el de la pantalla ya no es ese, la nota deja de
// desglosar una selección que no le corresponde y pide volver a proponer.
let SC_BRIEF = null;

/* ---------- las propuestas guardadas (S19: en la base del equipo) ----------
   SC_LISTA son las propuestas que esta persona puede ver (desde S81, las suyas y las que tiene a cargo; un
   admin, todas), la más nueva primero, como llegaron de la base más las
   que se guardaron en esta sesión. SC_ACTUAL es la que está abierta: desde que se guarda (o se abre), cada
   cambio al brief o a la selección se guarda solo, 1 s después del último. El guardado exige la versión
   que se leyó: si alguien guardó antes, la base no cambia nada y se avisa "Alguien más editó esta
   propuesta", con "Recargar" para traer lo suyo. Nunca se pisa en silencio. */
const SC_LISTA = [...T.propuestas].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
let SC_ACTUAL = null;
const scNombre = B2 => [B2.cli || 'Sin cliente', B2.camp].filter(Boolean).join(' · ');
// S54: el porqué de cada creador para el cliente (brief.porque, lo lee la lista pública). Desde S68 se escribe en B,
// en la fila de cada creador ("¿Por qué este creador?"): SC_PORQUE tiene solo lo escrito acá, y al guardar va encima de
// lo que ya tenía la propuesta abierta (juntarPorque; un texto vacío lo borra). En A no hay campo y se conserva igual.
let SC_PORQUE = {};
const scPorqueDe = id => SC_PORQUE[id] ?? SC_ACTUAL?.brief?.porque?.[id] ?? '';
const scCambios = () => {
  const B2 = scBrief(); const porque = juntarPorque(SC_ACTUAL?.brief?.porque, SC_PORQUE);
  return { nombre: scNombre(B2), brief: Object.keys(porque).length ? { ...B2, porque } : B2, seleccion: [...SC_SEL] };
};
const scIgualA = (x, c) => x.nombre === c.nombre && mismoBrief(x.brief, c.brief) && mismoBrief(x.seleccion, c.seleccion);
let scEnCurso = null;
const scGuardarActual = () => {
  const x = SC_ACTUAL;
  if (!x || x._conflicto) return Promise.resolve({ ok: true, valor: null });
  // S63: lo de la pantalla se toma ahora, antes de esperar nada: mientras se crea o se guarda lo anterior la
  // persona puede abrir otra propuesta, y esa pantalla no es de esta (H-bug 20).
  return scGuardarEn(x, scCambios());
};
// Guarda `c` (nombre, brief y selección) en la propuesta `x`. Los guardados van en fila: cada uno espera al anterior y
// usa la versión que ese dejó. Si salieran a la vez, con red lenta el segundo llevaría la versión vieja y la base diría
// "Alguien más editó" sin que nadie lo hiciera (H-bug 4).
const scGuardarEn = (x, c) => {
  scEnCurso = (scEnCurso || Promise.resolve()).then(async () => {
    if (x._creando) await x._creando;           // recién guardada: primero tiene que existir
    if (!x.id || x._conflicto) return { ok: true, valor: null };
    if (scIgualA(x, c) && !x._cortado) {
      // Mejoras (2026-11-18): lo que no se pudo guardar volvió a estar como en la base (la persona lo deshizo): la
      // barra deja de decir "No se guardó la propuesta" y cerrar la pestaña deja de preguntar.
      if (x._fallo) { x._fallo = null; yaNoFaltaGuardar('la propuesta', x.id); }
      return { ok: true, valor: x };
    }
    // La barra de guardado lo puede reintentar (mejoras): "Haz clic aquí para reintentar" llama a scReintentar(x).
    const r = await guardando(scGuardarTrasCorte(x, c), 'la propuesta', { id: x.id, reintentar: () => scReintentar(x) });
    // _fallo: lo último que no se pudo guardar de esta propuesta (scSinGuardar; si ya no está abierta, el reintento de
    // la barra lo vuelve a mandar). Un conflicto no: lo resuelve "Recargar la propuesta".
    x._fallo = !r.ok && r.error?.tipo !== 'conflicto' ? c : null;
    if (r.ok) { Object.assign(x, r.valor); x._cortado = null; }
    else if (r.error?.tipo === 'red') x._cortado = x._cortado || c;
    else if (r.error?.tipo === 'conflicto') { x._cortado = null; x._conflicto = true; scAvisoConflicto(x); }
    return r;
  });
  return scEnCurso;
};
// Auditoría de fiabilidad (2026-11-18): un PATCH que se cortó por la red (o por el tope de tiempo de cliente.js) pudo
// entrar igual en la base, y entonces la versión ya avanzó. Antes del siguiente se relee la propuesta: si avanzó y
// tiene justo lo que se mandó, era el propio cambio y se toma como guardado (no es "Alguien más editó"). Si tiene otra
// cosa, otra persona la cambió: el PATCH va con la versión vieja y la base lo rechaza como conflicto, sin pisar nada.
// Si la relectura también falla, se intenta el PATCH igual (dirá de nuevo "Sin conexión").
const scGuardarTrasCorte = async (x, c) => {
  const enviado = x._cortado;
  if (enviado) {
    const fila = await leerPropuesta(x.id).catch(() => null);
    if (fila && fila.version > x.version && scIgualA(fila, enviado)) Object.assign(x, fila);
    if (fila) x._cortado = null;
    if (scIgualA(x, c)) return x;
  }
  return guardarPropuesta(x.id, x.version, c);
};
const scAutoguardado = conPausa(scGuardarActual, 1000);
/**
 * Mejoras (2026-11-18): reintentar a mano lo que no se guardó de la propuesta `x` (el clic en la barra de guardado y
 * "Guardar propuesta" con ella abierta). Si sigue abierta, guarda ya lo de la pantalla, sin esperar el segundo del
 * autoguardado; si no (Limpiar, abrir otra), lo que no salió, en esa propuesta y sin tocar la pantalla.
 * @returns {Promise<{ok: boolean, valor?: any, error?: any}>}
 */
const scReintentar = x => {
  if (SC_ACTUAL === x) { scAutoguardado.cancelar(); return scGuardarActual(); }
  if (x._fallo) return scGuardarEn(x, x._fallo);
  yaNoFaltaGuardar('la propuesta', x.id);       // nada que mandar: que la barra no lo siga ofreciendo
  return Promise.resolve({ ok: true, valor: null });
};
// "Guardar propuesta" con una propuesta abierta: la guarda a ella (lo reintenta si había fallado) y dice cómo empezar
// otra. Antes creaba otra con lo mismo.
const scGuardarAbierta = async x => {
  const r = await scReintentar(x);
  if (SC_ACTUAL !== x) return r;
  if (r.ok && x.id) {
    sfx('listo');
    $('scNota').innerHTML = `<b>Guardada.</b> Es la propuesta abierta: sus cambios se guardan solos. Para empezar otra,
      aprieta <b>Limpiar</b>.`;
  } else if (!r.ok && r.error?.tipo !== 'conflicto') {
    $('scNota').innerHTML = `<b style="color:var(--bad)">La propuesta no quedó guardada.</b> ${esc(r.error?.message || '')}`;
  }
  return r;
};
// "Deshacer" de sacar a alguien de una propuesta que ya no está abierta: se guarda directo en esa (en la fila de
// guardados, con la versión que dejó el anterior), sin tocar la pantalla. Sin id o si la base no lo acepta, no se
// deshace (devuelve false y el aviso no dice "Deshecho"); un conflicto se ve al volver a abrirla y editarla.
const scDevolverA = (x, id, pos) => {
  if (!x) return Promise.resolve(false);
  scEnCurso = (scEnCurso || Promise.resolve()).then(async () => {
    if (x._creando) await x._creando;
    if (!x.id || x._conflicto) return { ok: false };
    const r = await guardando(guardarPropuesta(x.id, x.version, { seleccion: reinsertar(x.seleccion || [], id, pos) }),
      'la propuesta', { id: x.id });
    if (r.ok) Object.assign(x, r.valor);
    return r;
  });
  return scEnCurso.then(r => !!r?.ok);
};
// 2026-11-17: lo mismo para "Deshacer" de agregar a alguien: lo saca directo de la propuesta de origen si ya no está
// abierta, con la versión que dejó el guardado anterior.
const scSacarDe = (x, id) => {
  if (!x) return Promise.resolve(false);
  scEnCurso = (scEnCurso || Promise.resolve()).then(async () => {
    if (x._creando) await x._creando;
    if (!x.id || x._conflicto) return { ok: false };
    const r = await guardando(guardarPropuesta(x.id, x.version, { seleccion: (x.seleccion || []).filter(y => y !== id) }),
      'la propuesta', { id: x.id });
    if (r.ok) Object.assign(x, r.valor);
    return r;
  });
  return scEnCurso.then(r => !!r?.ok);
};
// S83: lo mismo para el lote, directo en la propuesta de origen si ya no está abierta (en la fila de guardados, con la
// versión que dejó el anterior): sacar a los que se agregaron, o volver a poner a los que se quitaron donde estaban.
const scCambiarEn = (x, cambiar) => {
  if (!x) return Promise.resolve(false);
  scEnCurso = (scEnCurso || Promise.resolve()).then(async () => {
    if (x._creando) await x._creando;
    if (!x.id || x._conflicto) return { ok: false };
    const r = await guardando(guardarPropuesta(x.id, x.version, { seleccion: cambiar(x.seleccion || []) }), 'la propuesta', { id: x.id });
    if (r.ok) Object.assign(x, r.valor);
    return r;
  });
  return scEnCurso.then(r => !!r?.ok);
};
const scProgramarGuardado = () => { if (SC_ACTUAL && !SC_ACTUAL._conflicto) scAutoguardado.programar(); };
/** Guarda ya lo que esté esperando (lo usan abrir otra propuesta, limpiar y los E2E). */
export const scGuardarYa = () => scAutoguardado.ya() || scEnCurso || Promise.resolve({ ok: true, valor: null });
/**
 * ¿Hay un cambio de la propuesta abierta esperando el segundo del autoguardado? Lo usa el aviso al cerrar la pestaña
 * (main.js). Repintar Scouting programa el guardado aunque nada haya cambiado: eso no cuenta, o el navegador
 * preguntaría al cerrar sin que haya nada que perder.
 */
export const scGuardadoProgramado = () => {
  const x = SC_ACTUAL;
  if (!scAutoguardado.programado() || !x || x._conflicto) return false;
  return Boolean(x._cortado) || !scIgualA(x, scCambios());
};
/**
 * Mejoras (2026-11-18): ¿la propuesta abierta tiene un cambio que no se pudo guardar (sin red, el tope de tiempo, un
 * 5xx) y sigue en la pantalla, sin nada programado ni en curso? Lo usa el aviso al cerrar la pestaña (main.js), aunque
 * la persona haya cerrado el error de la barra. Deja de contar cuando se guarda bien, cuando la pantalla vuelve a estar
 * como en la base, con Limpiar o al abrir otra. Un conflicto no cuenta: lo resuelve "Recargar la propuesta".
 */
export const scSinGuardar = () => {
  const x = SC_ACTUAL;
  if (!x || !x._fallo || x._conflicto) return false;
  return Boolean(x._cortado) || !scIgualA(x, scCambios());
};

const scAvisoConflicto = x => {
  $('scConflicto').innerHTML = `<b>Alguien más editó esta propuesta</b> («${esc(x.nombre || 'sin nombre')}»)
    mientras la tenías abierta. Tus últimos cambios no se guardaron, para no pisar los suyos.
    <button class="pbtn sec" id="scRecargar">Recargar la propuesta</button>`;
  $('scConflicto').classList.remove('oculto');
  $('scRecargar').onclick = async () => {
    $('scRecargar').disabled = true;
    try {
      const fila = await leerPropuesta(x.id);
      Object.assign(x, fila, { _conflicto: false });
      $('scConflicto').classList.add('oculto'); $('scConflicto').innerHTML = '';
      scAbrirPropuesta(x);
    } catch (e) {
      $('scRecargar').disabled = false;
      $('scConflicto').insertAdjacentHTML('beforeend', `<br><b style="color:var(--bad)">${esc(e.message)}</b>`);
    }
  };
};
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
    const f = esB() && x && x.id != null ? { tipo: /** @type {const} */ ('propuesta'), id: x.id } : null;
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
  SC_TRAMOS = new Set(b.tramos || []);
  document.querySelectorAll('[data-sctramo]').forEach(t =>
    t.setAttribute('aria-pressed', String(SC_TRAMOS.has(t.dataset.sctramo))));
  SC_SEL = [...(x.seleccion || [])];
  SC_ACTUAL = x; SC_PORQUE = {};
  if (x.id != null) anotarReciente({ tipo: 'propuesta', id: x.id });   // S91: para ⌘K (Recientes)
  SC_SELC?.limpiar(); SC_SUGC?.limpiar();   // S83: lo elegido era de la otra propuesta
  if (!x._conflicto) { $('scConflicto').classList.add('oculto'); $('scConflicto').innerHTML = ''; }
  // la nota se vuelve a armar con el brief de esta propuesta: la de la anterior no aplica
  const B2 = scBrief(); SC_BRIEF = scClave(B2); scNotaDe(B2);
  scPintarActual();
  scPintar();
};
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
// S45: la propuesta abierta (no se pisa al llegar la carga fresca) y la lista al día con T.propuestas.
export const scActual = () => SC_ACTUAL;
export const scFundir = () => {
  fundirPorId(SC_LISTA, T.propuestas, new Set(SC_ACTUAL ? [SC_ACTUAL] : []));
  SC_LISTA.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
};
// S43: "Agregar a propuesta…" de Creadores guardó una selección nueva en `x`; si es la que está abierta acá,
// la pantalla toma esa selección (y su versión), para que el autoguardado no choque con lo recién guardado.
export const scSiAbiertaRecargar = x => { if (SC_ACTUAL === x) scAbrirPropuesta(x); };
/** Las propuestas del equipo de esta sesión (las cargadas y las guardadas acá): las usa "Importar mis datos". */
export const scPropuestas = () => SC_LISTA;
// "Seguir donde quedé" (Home): la última propuesta que esta persona guardó.
export const scUltimaMia = () => SC_LISTA.find(x => x.id && x.updated_by && x.updated_by === YO.id) || null;
const scQuien = x => x.updated_by && x.updated_by === YO.id ? 'tuya' : 'de otra persona del equipo';
// Cuáles trae "Propuestas guardadas": desde S81 el equipo ve las suyas y las que tiene a cargo; un admin, todas.
const GUARDADAS_DE = () => esAdmin() ? 'Todas las del equipo' : 'Las tuyas y las que te asignaron';

export const scBrief = () => ({
  cli: $('scCli').value.trim(), camp: $('scCamp').value.trim(),
  comuna: $('scComuna').value, nicho: $('scNicho').value, red: $('scRed').value,
  min: leerCampoNum($('scMin')) || 0, pres: leerCampoNum($('scPres')) || 0,
  pz: Math.max(1, +$('scPz').value || 1), soloDesp: $('scSoloDesp').checked,
  tramos: [...SC_TRAMOS],
});
// dos briefs son el mismo si piden lo mismo: las categorías son un Set, así que van ordenadas
const scClave = B2 => JSON.stringify({...B2, tramos: [...B2.tramos].sort()});
// lo que se le paga a un creador: su tarifa declarada, o el costo por creador de Ajustes
export const scCosto = p => costoDe(p, CFG);
export const scAlcance = p => alcEsp(p) || 0;
const scEmv = (p, pz) => scAlcance(p) * pz * CFG.emv_imp;

export const scCandidatos = B2 => P.filter(p => {
  if (B2.min && (p.seg || 0) < B2.min) return false;
  if (B2.tramos.length && !B2.tramos.includes(p.tramo)) return false;
  if (B2.comuna && p.comuna !== B2.comuna) return false;
  if (B2.nicho && (p.contacto?.nicho || '') !== B2.nicho) return false;
  if (B2.red && !p.redes.includes(B2.red)) return false;
  if (B2.soloDesp && !p.ficha_envio) return false;
  return true;
});
// Quiénes entran y en qué orden lo decide seleccionar (calculo/scouting.js): presupuesto,
// piezas y canje, con los topes SC_TOPE y SC_TOPE_CANJE.
export const scProponer = () => {
  const B2 = scBrief();
  SC_SEL = seleccionar(scCandidatos(B2), B2, CFG);
  SC_BRIEF = scClave(B2);
  scNotaDe(B2);
  scPintar(); sfx('listo');
};
// La nota de arriba se arma con el brief que se le pasa y no con el que quedó de la vez
// anterior: al abrir una propuesta guardada los conteos tienen que ser los suyos.
// Cuántos entran y de qué tipo lo escribe scPintar en #scDesglose (ver ahí).
const scNotaDe = B2 => {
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
// S68 (B): "¿Por qué este creador?" bajo cada fila; lo ve el cliente en su lista (/p/lista/<token>).
const porqueFila = (p, i) => {
  const v = scPorqueDe(p.id);
  return `<tr class="scpq" style="--i:${Math.min(i,12)}"><td colspan="8"><div class="scpq-c">
    <label class="scpq-l" for="scpq${i}">¿Por qué ${esc(p.u)}?</label>
    <textarea id="scpq${i}" class="scpq-in" data-scporque="${esc(p.id)}" rows="1" maxlength="${PORQUE_MAX}"
      aria-describedby="scpqn${i}" placeholder="Lo que verá el cliente junto a su tarjeta: por qué calza con la marca">${esc(v)}</textarea>
    <span class="scpq-n" id="scpqn${i}" aria-live="polite">${v.length}/${PORQUE_MAX}</span></div></td></tr>`;
};
export const scPintar = () => {
  const B2 = scBrief();
  const ps = SC_SEL.map(id => PID.get(id)).filter(Boolean);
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
  const alc = ps.reduce((a,p) => a + scAlcance(p)*B2.pz, 0);
  const emv = ps.reduce((a,p) => a + scEmv(p, B2.pz), 0);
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
  ].map(([v,l,s2],i) => `<div class="kpi" style="--i:${i}"><b>${v}</b><span>${esc(l)}</span>
      ${s2 ? `<em>${esc(s2)}</em>` : ''}</div>`).join('');

  $('scH2').textContent = `${ps.length} elegidos · clic en el nombre para ver su plantilla`;
  // S83 (B): una casilla por fila y la de toda la propuesta en la cabecera, dentro de la celda del creador (la tabla se
  // vuelve filas en el celular por la posición de cada columna); la barra de los elegidos va aparte
  const conSel = esB();
  $('scSalida').innerHTML = `<div class="tablaw"><table class="lst"><thead><tr>
      <th>${conSel ? `<input type="checkbox" class="selcas" id="scLoteTodos" data-sc-todos
        aria-label="Elegir todos los de la propuesta">` : ''}Creador</th><th>Categoría</th><th class="r">Seguidores</th>
      <th class="r">Alcance esperado</th><th class="r">EMV esperado</th><th class="r">Costo</th>
      <th>Envío</th><th></th></tr></thead><tbody>
    ${ps.map((p,i) => `<tr style="--i:${Math.min(i,12)}"${esB() ? ` class="conpq${SC_SELC?.tiene(p.id) ? ' elegida' : ''}" data-sel-id="${esc(p.id)}"` : ''}>
      <td>${conSel ? casillaSel(p.id, p.u, !!SC_SELC?.tiene(p.id)) : ''}<span class="av">${p.foto ? imgFoto(p) : esc(p.ini)}</span><button class="lnk" data-accion="ficha" data-id="${esc(p.id)}"><b>${esc(p.u)}</b></button>
        ${p.nom ? `<br><span style="color:var(--ink3);font-size:11.5px">${esc(p.nom)}</span>`:''}</td>
      <td><span class="trchip ${p.tier}">${esc(p.tramo)}</span></td>
      <td class="r">${nf(p.seg)}</td>
      <td class="r">${kf(scAlcance(p)*B2.pz)}</td>
      <td class="r">${clpk(scEmv(p, B2.pz))}</td>
      <td class="r">${scCosto(p) ? clp(scCosto(p)*B2.pz) : '—'}</td>
      <td>${p.ficha_envio ? '<span class="e g">listo</span>' : '<span class="e w">falta ficha</span>'}</td>
      <td><button class="addb quitar" data-scq="${esc(p.id)}" title="Sacar de la propuesta">−</button></td>
    </tr>${esB() ? porqueFila(p, i) : ''}`).join('')}</tbody></table></div>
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
    // 2026-11-17 (B): con "Deshacer", que lo saca de la propuesta donde se agregó (aunque ya se haya abierto otra)
    avisar(textoAviso('agregar-a-propuesta', p.u), { que: `@${p.u} agregado a la propuesta`, deshacer: () => {
      if (SC_ACTUAL !== x) return scSacarDe(x, p.id);
      if (!SC_SEL.includes(p.id)) return { ok: false, motivo: 'Ya no estaba en la lista.' };
      SC_SEL = SC_SEL.filter(y => y !== p.id); sfx('menos'); scPintar(); return true; } });
  };
  // change también salta al salir del campo, y eso no es confirmar: el clic afuera metería lo
  // que iba escrito, y el repintado se comería el clic en el "−" de una fila. Al elegir del
  // datalist el foco sigue en el campo; al salir, no.
  inp.addEventListener('change', () => { if (document.activeElement === inp) agregar(); });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); agregar(); } });
  scPintarSug();
  scPintarLote();
};
/* ---------- S83: la selección y el lote en Scouting (solo en B) ----------
   Casillas en la lista de la propuesta y en las sugerencias (los que calzan con el brief y no están, de más alcance a
   menos). Cada lista tiene su barra de los elegidos (vistas/lote.js): en la propuesta, Quitar de la propuesta,
   Agregar a campaña…, Etiquetar… y Exportar a Excel; en las sugerencias, Agregar a la propuesta. Elegir en una
   suelta lo elegido en la otra (una barra a la vez). Quitar y agregar cambian la pantalla al tiro y el autoguardado
   guarda con la versión; "Deshacer" vuelve a la propuesta de origen aunque ya se haya abierto otra (scCambiarEn). */
let SC_SELC = null, SC_SUGC = null, SC_BARRA = null, SC_SUG_BARRA = null;
let SC_SUG = [];   // las sugerencias a la vista, en orden
const scNombreActual = x => x?.nombre || scNombre(scBrief());
const scPintarSug = () => {
  const el = $('scSug'); if (!el) return;
  const B2 = scBrief();
  const ver = esB() && (SC_BRIEF != null || SC_ACTUAL != null);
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
        <td>${casillaSel(p.id, p.u, !!SC_SUGC?.tiene(p.id))}<span class="av">${p.foto ? imgFoto(p) : esc(p.ini)}</span><button
          class="lnk" data-accion="ficha" data-id="${esc(p.id)}"><b>${esc(p.u)}</b></button>
          ${p.nom ? `<br><span style="color:var(--ink3);font-size:11.5px">${esc(p.nom)}</span>` : ''}</td>
        <td><span class="trchip ${p.tier}">${esc(p.tramo)}</span></td>
        <td class="r">${nf(p.seg)}</td>
        <td class="r">${kf(scAlcance(p) * B2.pz)}</td>
        <td class="r">${clpk(scEmv(p, B2.pz))}</td>
        <td class="r">${scCosto(p) ? clp(scCosto(p) * B2.pz) : '—'}</td>
        <td>${p.ficha_envio ? '<span class="e g">listo</span>' : '<span class="e w">falta ficha</span>'}</td><td></td></tr>`).join('')}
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
  SC_SEL = antes.filter(id => !fuera.has(id));
  SC_SELC?.limpiar();
  sfx('menos'); scPintar();
  const texto = textoLote({ accion: 'quitar', n: sacados.length, destino: scNombreActual(x) });
  return { ok: true, n: sacados.length, accion: 'quitar-de-propuesta', texto, que: texto, deshacer: () => {
    if (SC_ACTUAL !== x) return scCambiarEn(x, sel => reponerVarios(sel, antes, sacados));
    SC_SEL = reponerVarios(SC_SEL, antes, sacados); sfx('mas'); scPintar(); return true;
  } };
};
// Agregar a la propuesta los elegidos de las sugerencias, al final; Deshacer saca solo a esos.
const scSumarLote = async ids => {
  const x = SC_ACTUAL, nuevos = ids.filter(id => !SC_SEL.includes(id));
  SC_SEL = [...SC_SEL, ...nuevos];
  SC_SUGC?.limpiar();
  sfx('mas'); scPintar();
  const texto = textoLote({ accion: 'agregar', n: nuevos.length, destino: scNombreActual(x), yaEstaban: ids.length - nuevos.length });
  const fuera = new Set(nuevos);
  return { ok: true, n: nuevos.length, accion: 'sumar-a-propuesta', texto, que: texto, deshacer: () => {
    if (SC_ACTUAL !== x) return scCambiarEn(x, sel => sel.filter(id => !fuera.has(id)));
    if (!SC_SEL.some(id => fuera.has(id))) return { ok: false, motivo: 'Ya no estaban en la lista.' };
    SC_SEL = SC_SEL.filter(id => !fuera.has(id)); sfx('menos'); scPintar(); return true;
  } };
};
const scVerProp = () => esB() && !$('vScout').classList.contains('oculto');
const montarLoteScouting = () => {
  // una barra a la vez: elegir en una lista suelta lo elegido en la otra
  const soltar = otra => () => { if (otra()?.n()) otra().limpiar(); };
  const soltarSug = soltar(() => SC_SUGC), soltarProp = soltar(() => SC_SELC);
  SC_SELC = montarSeleccion($('scSalida'), { ids: () => SC_SEL, activo: esB,
    alCambiar: e => { if (e.n) soltarSug(); scPintarLote(); } });
  SC_SUGC = montarSeleccion($('scSug'), { ids: () => SC_SUG.map(p => p.id), activo: esB,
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

const scTexto = () => {
  const B2 = scBrief();
  const ps = SC_SEL.map(id => PID.get(id)).filter(Boolean);
  const alc = ps.reduce((a,p) => a + scAlcance(p)*B2.pz, 0);
  const emv = ps.reduce((a,p) => a + scEmv(p, B2.pz), 0);
  return [`PROPUESTA DE INFLUENCERS — ${B2.cli || 'cliente'}${B2.camp ? ' · '+B2.camp : ''}`,
    `${ps.length} creadores · ${kf(alc)} de alcance esperado · ${clp(emv)} de EMV esperado`,
    `Von-Raab · ${new Date().toLocaleDateString('es-CL')}`, '',
    ...ps.map((p,i) => [
      `${i+1}. @${p.u}${p.nom ? ' — '+p.nom : ''}`,
      `   ${TRAMO_LBL[p.tramo]} · ${nf(p.seg)} seguidores · ${p.redes.map(r=>RED[r]).join(' + ')}`,
      // mejoras (er-imposible-a-revisar): la propuesta va al cliente, así que un engagement imposible es «—», sin marca
      `   Engagement ${erCopia(p.er)}${p.er_decl && erParaCliente(p.er) != null ? ' (declarado)' : ''}${p.muj != null ? ' · '+p0(p.muj)+' mujeres' : ''}${p.comuna ? ' · '+p.comuna : ''}`,
      `   Alcance esperado ${kf(scAlcance(p)*B2.pz)} · EMV esperado ${clp(scEmv(p, B2.pz))}`,
      p.contacto?.nicho ? `   Contenido: ${p.contacto.nicho}` : '',
      persDe(p.id).length ? `   Personalidad: ${persDe(p.id).join(', ')}` : '',
      p.cuentas.filter(c=>c.link).map(c=>'   '+c.link).join('\n'),
    ].filter(Boolean).join('\n')),
    // 2026-11-18, en B: de dónde sale la referencia de alcance de estos creadores, dicho para el cliente
    '', esB() ? `${referenciaDe(ps, { paraCliente: true })} EMV: ${clp(CFG.emv_imp)} por impresión.`
      : `Alcance y EMV proyectados con los benchmarks medidos por la agencia: ${p0(CFG.imp_seg_INSTA)} de los seguidores por pieza en Instagram, ${p0(CFG.imp_seg_TIK_TOK)} en TikTok, y ${clp(CFG.emv_imp)} de EMV por impresión.`,
  ].join('\n');
};
export const scVerPropuesta = () => {
  const B2 = scBrief();
  const ps = SC_SEL.map(id => PID.get(id)).filter(Boolean);
  if (!ps.length) { $('scNota').innerHTML = '<b>Primero arma la lista.</b>'; return; }
  const alc = ps.reduce((a,p) => a + scAlcance(p)*B2.pz, 0);
  const emv = ps.reduce((a,p) => a + scEmv(p, B2.pz), 0);
  $('propBox').innerHTML = `
    <div class="propbarra">
      <button class="pbtn" id="propImp">Imprimir o guardar como PDF</button>
      <button class="pbtn sec" id="propX">Volver</button>
    </div>
    <div class="prop">
      <div class="prophoja portada">
        <div class="propmarca"><span class="vr">VR</span><span>Von-Raab</span></div>
        <h1>Propuesta de influencers</h1>
        <p class="cli">${esc(B2.cli || 'Cliente')}${B2.camp ? ' · '+esc(B2.camp) : ''}</p>
        <div class="proptot">
          <div><b>${nf(ps.length)}</b><span>creadores</span></div>
          <div><b>${kf(ps.reduce((a,p)=>a+(p.seg||0),0))}</b><span>seguidores sumados</span></div>
          <div><b>${kf(alc)}</b><span>alcance esperado</span></div>
          <div><b>${clpk(emv)}</b><span>EMV esperado</span></div>
        </div>
        <p class="propnota">${esB() ? `${esc(referenciaDe(ps, { paraCliente: true }))} EMV: ${clp(CFG.emv_imp)} por
          impresión.` : `Alcance y EMV proyectados con los números que la agencia midió en sus
          propias campañas: ${p0(CFG.imp_seg_INSTA)} de los seguidores por pieza en Instagram,
          ${p0(CFG.imp_seg_TIK_TOK)} en TikTok, y ${clp(CFG.emv_imp)} de EMV por impresión.`}
          ${B2.pz} ${B2.pz===1?'pieza':'piezas'} por creador.</p>
        <p class="propfecha">${new Date().toLocaleDateString('es-CL',{day:'numeric',month:'long',year:'numeric'})}</p>
      </div>
      ${ps.map((p,i) => `<div class="prophoja">
        <div class="propcab"><span class="pn">${i+1}</span>
          <div><h2>@${esc(p.u)}</h2>
            ${p.nom ? `<p class="real">${esc(p.nom)}</p>` : ''}</div>
          <span class="trchip ${p.tier}">${esc(TRAMO_LBL[p.tramo]||'')}</span></div>
        <div class="propcuerpo">
          <div class="propfoto">${p.foto ? imgFoto(p)
            : `<span class="ini">${esc(p.ini)}</span>`}</div>
          <div class="propdatos">
            <div class="pd"><b>${nf(p.seg)}</b><span>seguidores</span></div>
            <div class="pd"><b>${erCopia(p.er)}${p.er_decl && erParaCliente(p.er) != null ? '*' : ''}</b><span>engagement</span></div>
            <div class="pd"><b>${p.muj != null ? p0(p.muj) : '—'}</b><span>mujeres</span></div>
            <div class="pd"><b>${p.edad_top ? esc(p.edad_top) : '—'}</b><span>edad principal</span></div>
            <div class="pd"><b>${kf(scAlcance(p)*B2.pz)}</b><span>alcance esperado</span></div>
            <div class="pd"><b>${clpk(scEmv(p, B2.pz))}</b><span>EMV esperado</span></div>
          </div>
        </div>
        <div class="propetq">
          ${p.redes.map(r => `<span class="e">${esc(RED[r]||r)}</span>`).join('')}
          ${p.comuna ? `<span class="e">${esc(p.comuna)}</span>` : ''}
          ${p.contacto?.nicho ? `<span class="e">${esc(p.contacto.nicho)}</span>` : ''}
          ${persDe(p.id).map(x => `<span class="e">${esc(x)}</span>`).join('')}
          ${p.activado ? '<span class="e g">ya trabajó con nosotros</span>' : ''}
        </div>
        ${(p.marcas||[]).length ? `<p class="propmarcas"><b>Ya publicó con:</b>
          ${p.marcas.slice(0,8).map(m => esc(m.marca)).join(' · ')}</p>` : ''}
        <p class="proplinks">${p.cuentas.filter(c=>c.link)
          .map(c => `<a href="${esc(urlSegura(c.link))}">${esc(c.link)}</a>`).join('<br>')}</p>
      </div>`).join('')}
    </div>`;
  $('propw').classList.add('on'); sfx('abrir');
  // 2026-11-17: capa modal en B (ui/capa.js): el foco entra al título, Tab no sale y "Volver" o Escape (S40, solo en B)
  // devuelven el foco a "Ver la propuesta"
  abrirCapa($('propw'), { cerrar: esB() ? cerrarPropuesta : undefined });
  $('propX').onclick = cerrarPropuesta;
  $('propImp').onclick = () => window.print();
};
const cerrarPropuesta = () => { $('propw').classList.remove('on'); sfx('cerrar'); cerrarCapa($('propw')); };
const scPintarBrief = () => {
  const cuenta = campo => {
    const t = {};
    P.forEach(p => { const v = campo(p); if (v) t[v] = (t[v]||0)+1; });
    return Object.entries(t).sort((a,b) => b[1]-a[1]);
  };
  if (!$('scComuna').dataset.listo) {
    $('scComuna').innerHTML = '<option value="">Cualquiera</option>' +
      cuenta(p => p.comuna).map(([k,n2]) => `<option value="${esc(k)}">${esc(k)} (${n2})</option>`).join('');
    $('scNicho').innerHTML = '<option value="">Cualquiera</option>' +
      cuenta(p => p.contacto?.nicho).map(([k,n2]) => `<option value="${esc(k)}">${esc(k)} (${n2})</option>`).join('');
    $('scTramos').innerHTML = '<span class="eyebrow" style="align-self:center">Categorías</span>' +
      TRAMO_ORDEN.map(t => `<button class="tag" data-sctramo="${t}" aria-pressed="false"
        >${esc(TRAMO_LBL[t])}</button>`).join('');
    $('scComuna').dataset.listo = '1';
  }
  $('pieScout').innerHTML = `<b>Cómo elige la plataforma.</b> Siempre da una ventaja a quien ya se
    puede despachar y a quien tiene métricas medidas. Si la campaña es <b>canje</b> —sin presupuesto
    declarado— ordena a todos por <b>alcance esperado</b> y propone los ${SC_TOPE_CANJE} primeros;
    tener tarifa cargada no penaliza. Si hay <b>presupuesto</b>, los que cobran se ordenan por
    <b>alcance esperado por peso</b> y se llena hasta agotarlo, y los que salen en canje entran
    aparte, por alcance y hasta ${SC_TOPE_CANJE}: no gastan presupuesto, pero tampoco se quedan con
    toda la propuesta.
    <br>El costo de cada creador es su <b>tarifa declarada</b> si la tiene; si no, el
    <b>costo por creador</b> de Ajustes (${clp(CFG.costo_creador) === '—' ? 'hoy en cero' : clp(CFG.costo_creador)}).
    Por eso vale la pena cargar tarifas: sin ellas la propuesta no puede optimizar por plata.
    <br>La propuesta se imprime a PDF o se copia como texto para pegarla en la plantilla de la
    agencia.`;
};

// Lo que se pinta al entrar a Scouting (irA).
export const pintarScout = () => { scPintarBrief(); scPintar(); scPintarActual(); };

// Los listeners de la vista. main.js lo llama donde estaba este código.
export const montarScouting = () => {
  montarLoteScouting();
  $('scProponer').onclick = scProponer;
  $('scLimpiar').onclick = () => { scAutoguardado.ya(); SC_ACTUAL = null; scPintarActual();
    $('scConflicto').classList.add('oculto'); $('scConflicto').innerHTML = '';
    SC_SEL = []; SC_TRAMOS.clear(); SC_BRIEF = null; SC_PORQUE = {}; SC_SELC?.limpiar(); SC_SUGC?.limpiar();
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
  // Mejoras (2026-11-18, solo en B): con una propuesta abierta, Guardar guarda esa (y reintenta lo que no se pudo
  // guardar), no crea otra igual; otra se empieza con Limpiar. En conflicto (alguien más la editó) guardar en esa
  // pisaría lo suyo: crea una nueva con lo de la pantalla, y la nota lo dice. En A, como antes.
  $('scSalvar').onclick = () => {
    const abierta = esB() ? SC_ACTUAL : null;
    if (abierta && !abierta._conflicto) return scGuardarAbierta(abierta);
    if (!SC_SEL.length) { $('scNota').innerHTML = '<b>Primero arma la lista.</b>'; return; }
    scAutoguardado.ya();
    const c = scCambios();
    const x = {...c, version: null, owner: YO.id, updated_by: YO.id, updated_at: new Date().toISOString()};
    SC_LISTA.unshift(x); SC_ACTUAL = x; scPintarActual();
    x._creando = guardando(crearPropuestas([c]), 'la propuesta').then(r => {
      x._creando = null;
      if (r.ok) { Object.assign(x, r.valor[0]); if (SC_ACTUAL === x) scPintarActual(); return r; }
      const i = SC_LISTA.indexOf(x); if (i >= 0) SC_LISTA.splice(i, 1);
      if (SC_ACTUAL === x) { SC_ACTUAL = null; scPintarActual(); }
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
    $('cmpX').onclick = cerrarDuelo;
  };
  document.body.addEventListener('click', e => {
    const t = e.target.closest('[data-sctramo]');
    if (t) { const v = t.dataset.sctramo;
      SC_TRAMOS.has(v) ? SC_TRAMOS.delete(v) : SC_TRAMOS.add(v);
      t.setAttribute('aria-pressed', String(SC_TRAMOS.has(v))); sfx('tick'); scProgramarGuardado(); return; }
    const q = e.target.closest('[data-scq]');
    if (q) { const id = q.dataset.scq, pos = SC_SEL.indexOf(id), x = SC_ACTUAL;
      SC_SEL = SC_SEL.filter(y => y !== id); sfx('menos'); scPintar();
      // S44 (B): "Deshacer" lo vuelve a poner en su lugar; el guardado automático guarda la propuesta igual que al sacarlo.
      // Si mientras tanto se abrió otra propuesta, vuelve a la de origen (x), no a la que está a la vista.
      avisar(textoAviso('sacar-de-propuesta', PID.get(id)?.u || ''), { deshacer: () => {
        if (SC_ACTUAL !== x) return scDevolverA(x, id, pos);
        SC_SEL = reinsertar(SC_SEL, id, pos); sfx('mas'); scPintar(); return true; } });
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
