// La vista de una campaña (vistas/campana.js): lo que se hace con un creador de la tabla. Cambiar su estado (se ve al
// tiro, se guarda y trae "Deshacer"; el tablero y las publicaciones usan el mismo guardado) y quitarlo de la campaña,
// con su confirmación y su "Deshacer".
import { $ } from '../../ui/dom.js';
import { sfx } from '../../ui/sonido.js';
import { guardando } from '../../ui/guardado.js';
import { estadoDe, motivoNoQuitar, queCambioEstado, queQuitarCreador, textoSinPlan } from '../../calculo/seguimiento.js';
import { PID } from '../../app/estado.js';
import { guardarEstadoCreador, quitarCreador, restaurarCreadores } from '../../datos/trabajo.js';
import { avisar } from '../../ui/avisos.js';
import { textoAviso } from '../../calculo/avisos.js';
import { planFuera, planDeVuelta } from '../plan.js';
import { modoTablero, repintarTablero } from '../tablero.js';
import { EN_VISTA, creadoresDe, campanaActual, GUARDANDO, VERSIONES, claveFila } from './estado.js';
import { pintarCampana, repintarCifras } from './pintar.js';

/* ---------- cambiar el estado de un creador ---------- */
// Se ve al tiro (la casilla, las cifras) y se guarda; si la base no lo acepta, vuelve a como estaba.
// Mientras se guarda, la casilla de esa fila queda deshabilitada (también si la vista se repinta). Cada cambio
// lleva su número por fila: si falla uno que ya no es el último, no se vuelve atrás (pisaría el más nuevo).
const casillaDe = pid => /** @type {HTMLSelectElement | null} */ (
  $('vCampana').querySelector(`select[data-estado="${CSS.escape(pid)}"]`));
// S44 (B): si se guardó, el aviso "Estado cambiado" con "Deshacer", que vuelve al estado de antes con el mismo
// guardado. Deshacer no deja otro "Deshacer". Desde el 2026-11-17, si después alguien (otra persona, en vivo, o el
// creador desde el formulario) le cambió el estado, Deshacer no lo pisa: devuelve false.
export const cambiarEstado = async (sel) => {
  const c = campanaActual(); if (!c) return;
  await estadoConAviso(c, sel.dataset.estado, /** @type {import('../../calculo/seguimiento.js').EstadoCreador} */ (sel.value));
};
/**
 * @param {any} c la campaña @param {string} pid @param {import('../../calculo/seguimiento.js').EstadoCreador} estado
 * @param {string} [texto] la frase del aviso; S93: el tablero pasa la suya ("Moviste a @ana a «Aceptó»")
 */
export const estadoConAviso = async (c, pid, estado, texto = '') => {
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
 * @param {import('../../calculo/seguimiento.js').EstadoCreador} estado
 */
export const ponerEstado = async (c, pid, estado) => {
  const fila = creadoresDe(c).find(f => f.p.id === pid); if (!fila) return null;
  const { p, h } = fila;
  const tenia = Object.prototype.hasOwnProperty.call(h, 'estado'), antes = h.estado, antesVisto = estadoDe(h);
  if (antesVisto === estado && tenia) return { ok: true, igual: true, pid, antes: antesVisto };
  const clave = claveFila(c.id, p.id), version = (VERSIONES.get(clave) || 0) + 1;
  VERSIONES.set(clave, version);
  GUARDANDO.add(clave);
  const poner = v => {
    // S93: con el tablero a la vista no hay casilla: la tarjeta cambia de columna (y vuelve si la base no lo acepta)
    if (c.id === EN_VISTA.id && modoTablero()) { repintarTablero(); return; }
    const s = c.id === EN_VISTA.id ? casillaDe(p.id) : null; if (!s) return;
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
export const mostrarQuitar = pid => {
  const antes = EN_VISTA.quitar;
  EN_VISTA.quitar = pid; EN_VISTA.quitarMotivo = null;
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
export const quitarDeCampana = async (c, pid) => {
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
    if (EN_VISTA.quitar === pid && r.error?.motivo === 'publicaciones') EN_VISTA.quitarMotivo = 'publicaciones';
    if (c.id === EN_VISTA.id && !$('vCampana').classList.contains('oculto')) {
      pintarCampana(); /** @type {HTMLElement | null} */ (filaQuitar()?.querySelector('.pbtn'))?.focus();
    }
    return;
  }
  EN_VISTA.quitar = null;
  const k = p.hist?.indexOf(h) ?? -1;
  if (k >= 0) p.hist.splice(k, 1);
  planFuera((r.valor.plan || []).map(x => x.id));   // pulido v5: sus piezas comprometidas se fueron con él
  sfx('menos');
  if (c.id === EN_VISTA.id && !$('vCampana').classList.contains('oculto')) { pintarCampana(); enfocarTrasQuitar(i); }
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
  if (cid === EN_VISTA.id && !$('vCampana').classList.contains('oculto')) pintarCampana();
  // pulido v5: sus piezas comprometidas se fueron con él; si no volvieron, se dice
  return r.valor?.planFalto ? { ok: true, nota: textoSinPlan(1) } : true;
};
