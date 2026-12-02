// Historial (vistas/historial.js): lo que va y viene de la base. Leer la línea de tiempo (y "Ver más"), las notas
// nuevas en vivo (Realtime), las menciones con la @ y escribir, editar y borrar una nota, cada una con su "Deshacer".
// La red está en datos/historial.js; cada función recibe el estado de esa ficha (`st`, vistas/historial.js).
import { esc } from '../../ui/formato.js';
import { guardando } from '../../ui/guardado.js';
import { avisar } from '../../ui/avisos.js';
import { textoAviso } from '../../calculo/avisos.js';
import { sfx } from '../../ui/sonido.js';
import { marcarBien } from '../../ui/esqueleto.js';
import { T, YO, PID } from '../../app/estado.js';
import { registrar } from '../../datos/actividad.js';
import { leerEquipo, equipoYaLeido } from '../../datos/responsables.js';
import { leerLineaDeTiempo, contarSistema, crearNota, editarNota, borrarNota, volverNota, escucharNotas } from '../../datos/historial.js';
import {
  quienEvento, mencionesDe, sugerirMencion, mencionEnCurso, notaAEvento, juntarEventos, quienesVen, PAGINA_HISTORIAL,
} from '../../calculo/historial.js';
import { recursoDe, equipo, registro, pintarLista } from './pintar.js';

/* ---------- leer ---------- */
/**
 * El cursor de "Ver más": el último evento de la página tal como lo ordenó la base (creado con sus microsegundos,
 * clase e id). No el último de `st.eventos`: ese orden es del Radar (milisegundos) y lo nuevo en vivo se le junta.
 * @param {any[]} filas
 */
const cursorDe = filas => {
  const u = filas[filas.length - 1];
  return u ? { creado: u.creado, clase: u.clase, id: u.id } : null;
};
// Sin `silencioso`, la primera página reemplaza lo que había (al entrar o al cambiar el interruptor del sistema); con
// él (volver a una ficha ya leída), lo nuevo se junta con lo que ya estaba y no se ve "Cargando".
export const cargarHistorial = async (st, { silencioso = false } = {}) => {
  if (!silencioso && st.estado !== 'listo') { st.estado = 'cargando'; pintarLista(st); }
  const sistema = st.sistema;
  try {
    const filas = await leerLineaDeTiempo({ tipo: st.tipo, id: st.id, sistema });
    if (sistema !== st.sistema) return;   // cambió el interruptor mientras tanto: manda la lectura nueva
    if (silencioso && st.estado === 'listo') st.eventos = juntarEventos(st.eventos, filas);
    else { st.eventos = juntarEventos([], filas); st.hayMas = filas.length === PAGINA_HISTORIAL; st.cursor = cursorDe(filas); }
    st.estado = 'listo'; st.leidoEn = Date.now();
    marcarBien(`hist:${st.clave}`);
  } catch {
    if (st.estado !== 'listo') st.estado = 'error';
    else if (!silencioso) avisar('No se pudo leer el historial. Vuelve a intentar.');
  }
  pintarLista(st);
};
export const cargarMas = async st => {
  if (st.pidiendoMas || !st.hayMas) return;
  const antes = st.cursor;
  st.pidiendoMas = true; pintarLista(st);
  try {
    const filas = await leerLineaDeTiempo({ tipo: st.tipo, id: st.id, sistema: st.sistema, antes });
    st.eventos = juntarEventos(st.eventos, filas);
    st.hayMas = filas.length === PAGINA_HISTORIAL;
    st.cursor = cursorDe(filas) || st.cursor;
  } catch {
    avisar('No se pudo cargar más del historial. Vuelve a intentar.');
  }
  st.pidiendoMas = false;
  pintarLista(st);
  /** @type {HTMLElement | null} */ (st.raiz?.querySelector('.hist-mas, .hist-lista li:last-child button, .hist-lista'))?.focus?.();
};
export const contarDelSistema = async st => {
  // C3 (S108): de un creador fundido, los de todas sus filas (la línea de tiempo ya trae la familia)
  const ids = st.tipo === 'persona' ? PID.get(st.id)?.ids ?? null : null;
  st.nSistema = await contarSistema({ tipo: st.tipo, id: st.id, ids });
  pintarLista(st);
};

/* ---------- en vivo ---------- */
const escribiendo = st => {
  const a = st.raiz?.querySelector('[data-hist-nota]');
  return !!a && (a === document.activeElement || !!/** @type {HTMLTextAreaElement} */ (a).value.trim());
};
export const escuchar = st => {
  if (st.dejar) return;
  st.dejar = escucharNotas(st.tipo, st.id, ({ tipo, fila }) => {
    if (!st.raiz?.isConnected) { soltar(st); return; }
    if (tipo === 'DELETE') { st.eventos = st.eventos.filter(e => !(e.clase === 'nota' && e.id === Number(fila.id))); pintarLista(st); return; }
    const ev = notaAEvento(fila);
    const nueva = tipo === 'INSERT' && ev.actor !== YO.id && !st.eventos.some(e => e.clase === 'nota' && e.id === ev.id);
    st.eventos = juntarEventos(st.eventos, [ev]);
    if (nueva) {
      st.nuevas.add(ev.id);
      // no mueve el foco: si estás escribiendo, solo un aviso discreto (role="status") arriba de la lista
      st.llego = escribiendo(st) ? `Llegó una nota de ${quienEvento(ev, equipo())}.` : '';
    }
    pintarLista(st);
  });
};
export const soltar = st => { st.dejar?.(); st.dejar = null; };

/* ---------- las menciones (la @) ---------- */
export const sugCerrar = st => {
  st.sug = null;
  const raiz = st.raiz; if (!raiz) return;
  const lista = /** @type {HTMLElement} */ (raiz.querySelector('.hist-sug'));
  lista.hidden = true; lista.innerHTML = '';
  raiz.querySelector('[data-hist-nota]')?.setAttribute('aria-activedescendant', '');
};
export const sugPintar = st => {
  const raiz = st.raiz; if (!raiz || !st.sug) return;
  const lista = /** @type {HTMLElement} */ (raiz.querySelector('.hist-sug'));
  const s = st.sug;
  lista.innerHTML = s.lista.length ? s.lista.map((m, i) => `<li id="hist-sug-${st.n}-${i}" role="option" class="cbx-op${
    i === s.activo ? ' activo' : ''}" aria-selected="${i === s.activo}" data-i="${i}">${esc(m.nombre)}</li>`).join('')
    : `<li class="cbx-nada" role="presentation">${equipoYaLeido() ? 'Nadie más ve esta ficha con ese nombre' : 'Cargando el equipo…'}</li>`;
  lista.hidden = false;
  raiz.querySelector('[data-hist-nota]')?.setAttribute('aria-activedescendant', s.activo >= 0 ? `hist-sug-${st.n}-${s.activo}` : '');
  const vivo = raiz.querySelector('[data-hist-sugvivo]');
  if (vivo) vivo.textContent = s.lista.length ? `${s.lista.length === 1 ? 'Una persona' : `${s.lista.length} personas`} para mencionar. Flechas para elegir, Enter para mencionar.` : '';
};
export const sugActualizar = (st, area) => {
  const m = mencionEnCurso(area.value, area.selectionStart ?? area.value.length);
  if (!m) { if (st.sug) sugCerrar(st); return; }
  if (!equipoYaLeido()) leerEquipo().then(() => { if (st.sug) sugActualizar(st, area); }, () => {});
  const gente = quienesVen({ tipo: st.tipo, recurso: recursoDe(st), responsables: T.responsables, equipo: equipo(), yo: YO.id });
  st.sug = { ...m, lista: sugerirMencion(m.prefijo, gente), activo: st.sug?.prefijo === m.prefijo ? st.sug.activo : 0 };
  if (!st.sug.lista.length) st.sug.activo = -1;
  sugPintar(st);
};
export const sugElegir = (st, area, i) => {
  const s = st.sug; const m = s?.lista[i]; if (!s || !m) return;
  const fin = area.selectionStart ?? area.value.length;
  const poner = `@${m.nombre} `;
  area.value = area.value.slice(0, s.inicio) + poner + area.value.slice(fin);
  const cursor = s.inicio + poner.length;
  area.setSelectionRange(cursor, cursor);
  st.borrador = area.value;
  sugCerrar(st);
  area.focus();
  sfx('tick');
};

/* ---------- escribir, editar, borrar ---------- */
export const errorCampo = (st, texto) => {
  const p = st.raiz?.querySelector('.hist-error');
  if (p) p.textContent = texto;
  const area = st.raiz?.querySelector('[data-hist-nota]');
  if (texto) area?.setAttribute('aria-invalid', 'true'); else area?.removeAttribute('aria-invalid');
};
const mencionesDeTexto = (st, texto) => mencionesDe(texto,
  quienesVen({ tipo: st.tipo, recurso: recursoDe(st), responsables: T.responsables, equipo: equipo(), yo: YO.id })).ids;

const borrarCallado = async (st, id) => {
  const r = await guardando(borrarNota(id), 'la nota', { id: registro(st) });
  if (r.ok) { st.eventos = juntarEventos(st.eventos, [notaAEvento(r.valor)]); pintarLista(st); }
  return r.ok;
};
export const guardarNota = async st => {
  const area = /** @type {HTMLTextAreaElement | null} */ (st.raiz?.querySelector('[data-hist-nota]'));
  if (!area) return;
  const texto = area.value.trim();
  if (!texto) { errorCampo(st, 'Escribe la nota antes de guardarla.'); area.focus(); return; }
  errorCampo(st, '');
  const boton = /** @type {HTMLButtonElement | null} */ (st.raiz?.querySelector('.hist-nueva [type="submit"]'));
  if (boton?.getAttribute('aria-busy') === 'true') return;
  boton?.setAttribute('aria-busy', 'true'); if (boton) boton.textContent = 'Guardando…';
  const intento = () => crearNota({ tipo: st.tipo, id: st.id, texto, menciones: mencionesDeTexto(st, texto) });
  const r = await guardando(intento(), 'la nota', { id: registro(st), reintentar: () => guardarNota(st) });
  boton?.removeAttribute('aria-busy'); if (boton) boton.textContent = 'Guardar nota';
  if (!r.ok) { errorCampo(st, `No se guardó la nota. ${r.error?.message || ''} Lo que escribiste sigue acá.`); return; }
  const ev = notaAEvento(r.valor);
  st.eventos = juntarEventos(st.eventos, [ev]);
  if (st.raiz?.querySelector('[data-hist-nota]') === area && area.value.trim() === texto) { area.value = ''; st.borrador = ''; }
  st.llego = '';
  pintarLista(st);
  registrar('nota', { [`${st.tipo}_id`]: st.id });
  sfx('listo');
  avisar(textoAviso('escribir-nota'), { que: 'la nota nueva', deshacer: () => borrarCallado(st, ev.id) });
};
export const guardarEdicion = async (st, id) => {
  const ev = st.eventos.find(e => e.clase === 'nota' && e.id === id); if (!ev) return;
  const area = /** @type {HTMLTextAreaElement | null} */ (st.raiz?.querySelector('[data-hist-editar]'));
  const texto = (area?.value ?? st.editTexto).trim();
  if (!texto) { area?.focus(); errorCampo(st, 'La nota no puede quedar vacía. Para sacarla, usa Borrar.'); return; }
  errorCampo(st, '');
  if (texto === ev.texto) { st.editando = null; pintarLista(st); return; }
  const antes = { texto: ev.texto || '', menciones: ev.menciones || [] };
  st.eventos = juntarEventos(st.eventos, [{ ...ev, texto, editada_en: new Date().toISOString() }]);
  st.editando = null; pintarLista(st);
  focoNota(st, id);
  const r = await guardando(editarNota(id, { texto, menciones: mencionesDeTexto(st, texto) }), 'la nota', { id: registro(st) });
  if (!r.ok) { st.eventos = juntarEventos(st.eventos, [ev]); st.editando = id; st.editTexto = texto; pintarLista(st); return; }
  st.eventos = juntarEventos(st.eventos, [notaAEvento(r.valor)]);
  pintarLista(st);
  sfx('listo');
  avisar(textoAviso('editar-nota'), { que: 'la edición de la nota', deshacer: async () => {
    const x = await guardando(editarNota(id, antes), 'la nota', { id: registro(st) });
    if (x.ok) { st.eventos = juntarEventos(st.eventos, [notaAEvento(x.valor)]); pintarLista(st); }
    return x.ok;
  } });
};
export const borrar = async (st, id) => {
  const ev = st.eventos.find(e => e.clase === 'nota' && e.id === id); if (!ev) return;
  st.eventos = juntarEventos(st.eventos, [{ ...ev, borrada_en: new Date().toISOString() }]);
  pintarLista(st);
  /** @type {HTMLElement | null} */ (st.raiz?.querySelector('[data-hist-nota]'))?.focus({ preventScroll: true });
  sfx('menos');
  const r = await guardando(borrarNota(id), 'la nota', { id: registro(st) });
  if (!r.ok) { st.eventos = juntarEventos(st.eventos, [ev]); pintarLista(st); return; }
  st.eventos = juntarEventos(st.eventos, [notaAEvento(r.valor)]);
  avisar(textoAviso('borrar-nota'), { que: 'borrar la nota', deshacer: async () => {
    const x = await guardando(volverNota(id), 'la nota', { id: registro(st) });
    if (x.ok) { st.eventos = juntarEventos(st.eventos, [notaAEvento(x.valor)]); pintarLista(st); }
    return x.ok;
  } });
};
export const focoNota = (st, id) => /** @type {HTMLElement | null} */ (st.raiz?.querySelector(`[data-nota="${id}"] [data-accion="hist-editar"]`))?.focus();
