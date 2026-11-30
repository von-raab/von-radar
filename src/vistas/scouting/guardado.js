// Scouting (vistas/scouting.js): las propuestas guardadas y el autoguardado. La lista de propuestas (SC_LISTA), la
// abierta (SC_ACTUAL) y cómo se guarda cada cambio, en fila y con la versión que se leyó, sin pisar nunca en silencio
// lo de otra persona.
import { esc } from '../../ui/formato.js';
import { guardando, conPausa, yaNoFaltaGuardar } from '../../ui/guardado.js';
import { $ } from '../../ui/dom.js';
import { sfx } from '../../ui/sonido.js';
import { mismoBrief } from '../../calculo/trabajo.js';
import { juntarPorque } from '../../calculo/brief.js';
import { guardarPropuesta, leerPropuesta } from '../../datos/trabajo.js';
import { T, YO, fundirPorId } from '../../app/estado.js';
import { SC_SEL, scBrief, scNombre } from './brief.js';

/* ---------- las propuestas guardadas (S19: en la base del equipo) ----------
   SC_LISTA son las propuestas que esta persona puede ver (desde S81, las suyas y las que tiene a cargo; un
   admin, todas), la más nueva primero, como llegaron de la base más las
   que se guardaron en esta sesión. SC_ACTUAL es la que está abierta: desde que se guarda (o se abre), cada
   cambio al brief o a la selección se guarda solo, 1 s después del último. El guardado exige la versión
   que se leyó: si alguien guardó antes, la base no cambia nada y se avisa "Alguien más editó esta
   propuesta", con "Recargar" para traer lo suyo. Nunca se pisa en silencio. */
export const SC_LISTA = [...T.propuestas].sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
export let SC_ACTUAL = null;
/** @param {any} x la propuesta que queda abierta, o null */
export const ponerActual = x => { SC_ACTUAL = x; };
// "Recargar la propuesta" (tras un conflicto) la vuelve a abrir con scAbrirPropuesta, que vive en la entrada
// (vistas/scouting.js) y la entrega al cargarse: este módulo no la importa, para no cerrar un ciclo.
let abrirPropuesta = () => {};
/** @param {(x: any) => void} f scAbrirPropuesta */
export const fijarAbrirPropuesta = f => { abrirPropuesta = f; };
// S54: el porqué de cada creador para el cliente (brief.porque, lo lee la lista pública). Desde S68 se escribe
// en la fila de cada creador ("¿Por qué este creador?"): SC_PORQUE tiene solo lo escrito acá, y al guardar va encima de
// lo que ya tenía la propuesta abierta (juntarPorque; un texto vacío lo borra).
export let SC_PORQUE = {};
export const olvidarPorque = () => { SC_PORQUE = {}; };
export const scPorqueDe = id => SC_PORQUE[id] ?? SC_ACTUAL?.brief?.porque?.[id] ?? '';
export const scCambios = () => {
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
    // La barra de guardado lo puede reintentar (mejoras): su botón Reintentar (S107) llama a scReintentar(x).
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
export const scAutoguardado = conPausa(scGuardarActual, 1000);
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
export const scGuardarAbierta = async x => {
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
// "Deshacer" en una propuesta que ya no está abierta (sacar o agregar a alguien, S44 y 2026-11-17; un lote, S83): se
// guarda directo en la de origen (en la fila de guardados, con la versión que dejó el anterior), sin tocar la
// pantalla; `cambiar` dice cómo queda su selección. Sin id o si la base no lo acepta, no se deshace (devuelve false y
// el aviso no dice "Deshecho"); un conflicto se ve al volver a abrirla y editarla.
export const scCambiarEn = (x, cambiar) => {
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
export const scProgramarGuardado = () => { if (SC_ACTUAL && !SC_ACTUAL._conflicto) scAutoguardado.programar(); };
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
      abrirPropuesta(x);
    } catch (e) {
      $('scRecargar').disabled = false;
      $('scConflicto').insertAdjacentHTML('beforeend', `<br><b style="color:var(--bad)">${esc(e.message)}</b>`);
    }
  };
};
// S45: la propuesta abierta (no se pisa al llegar la carga fresca) y la lista al día con T.propuestas.
export const scActual = () => SC_ACTUAL;
export const scFundir = () => {
  fundirPorId(SC_LISTA, T.propuestas, new Set(SC_ACTUAL ? [SC_ACTUAL] : []));
  SC_LISTA.sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
};
/** Las propuestas del equipo de esta sesión (las cargadas y las guardadas acá): las usa "Importar mis datos". */
export const scPropuestas = () => SC_LISTA;
// "Seguir donde quedé" (Home): la última propuesta que esta persona guardó.
export const scUltimaMia = () => SC_LISTA.find(x => x.id && x.updated_by && x.updated_by === YO.id) || null;
