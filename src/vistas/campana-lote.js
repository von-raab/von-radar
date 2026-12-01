// S84 · El lote en la vista de una campaña y el responsable de cada creador.
//
// La tabla de creadores de la campaña (vistas/campana.js) lleva casillas con la selección de S83 (ui/seleccion.js:
// Shift + clic, X, Ctrl/⌘ A, Esc) y la barra de los elegidos (vistas/lote.js) con cuatro acciones:
//   * Cambiar estado a… (Invitado, Aceptó, Publicó, No aceptó): RPC guardar_estado_creadores, un grupo por persona
//     (todos sus ids si está fundida), atómica. Deshacer vuelve cada grupo a su estado de antes, salvo los que otra
//     persona cambió después (la base lo revisa: `si`), y lo dice.
//   * Asignar a… (el equipo, de equipo_asignable, y "Sin responsable"): RPC asignar_creadores. Deshacer vuelve cada
//     fila a su responsable de antes solo si sigue con el del lote (p_revisar).
//   * Quitar de la campaña (solo las armadas en el Radar): uno por uno con quitar_creador; los que tienen
//     publicaciones no salen y el aviso ofrece "Cambiar a «No aceptó»". Deshacer los vuelve a crear tal como estaban.
//   * Copiar cuentas: las cuentas que se siguen de los elegidos, para pegar en Lefty.
// Cada acción es UNA entrada de Deshacer. Además: la columna Responsable (las iniciales, el nombre en el `title`) con
// su selector por fila, "Elegir todos" y el filtro "Solo los míos". Lo puro está en calculo/seguimiento.js y
// calculo/responsables.js; las RPC, en datos/trabajo.js.
// S93: con el tablero a la vista (vistas/tablero.js), la misma selección va en el orden del tablero (columna por
// columna), "Cambiar estado a…" se llama "Mover a…" y arrastrar varias elegidas usa moverLote.
import { esc, nf } from '../ui/formato.js';
import { sfx } from '../ui/sonido.js';
import { avisar } from '../ui/avisos.js';
import { guardando } from '../ui/guardado.js';
import { montarSeleccion, casillaSel } from '../ui/seleccion.js';
import { montarBarraLote } from './lote.js';
import { planFuera, planDeVuelta } from './plan.js';
import { RED } from '../ui/redes.js';
import { ESTADOS, ESTADO_LBL, motivoNoQuitar, noAcepto, gruposDeLote, textoLoteEstado, textoLoteQuitar, textosNoVolvieron,
  textoCambiadosDespues, textoSinPlan } from '../calculo/seguimiento.js';
import { responsableDeCreador, soloMios, inicialesDe, textoLoteAsignar, textoAsignarUno, nombreDe, SIN_RESPONSABLE,
  ALGUIEN_EQUIPO } from '../calculo/responsables.js';
import { estadoPagina } from '../calculo/lote.js';
import { idsPorColumna } from '../calculo/tablero.js';
import { modoTablero } from './tablero.js';
import { guardarEstadoCreadores, asignarCreadores, quitarCreador, restaurarCreadores } from '../datos/trabajo.js';
import { leerEquipo, equipoYaLeido } from '../datos/responsables.js';
import { YO, PID } from '../app/estado.js';

/**
 * @typedef {{p: any, h: any}} Fila un creador de la campaña (creadoresDeCampana)
 * @typedef {{campana: () => any, creadores: (c: any) => Fila[], visible: () => boolean, repintar: () => void}} Contexto
 */

/** @type {Contexto | null} */
let CTX = null;
/** @type {ReturnType<typeof montarSeleccion> | null} */
let SELC = null;
/** @type {{pintar: () => void, cerrarPanel: () => void} | null} */
let BARRA = null;
let SOLO_MIOS = false;
/** El equipo para el selector (equipo_asignable), cuando llega. @type {{user_id: string, nombre: string}[] | null} */
let EQUIPO = null;
let pidiendo = false;

const idsDe = p => (p.ids?.length ? [...p.ids] : [p.id]);
const histDe = (p, cid) => (p.hist || []).filter(x => x.cid === cid);
const equipo = () => EQUIPO || equipoYaLeido() || [];
const pedirEquipo = () => {
  if (EQUIPO || pidiendo) return;
  pidiendo = true;
  leerEquipo().then(l => { EQUIPO = l; if (CTX?.visible()) CTX.repintar(); }, () => {}).finally(() => { pidiendo = false; });
};

/** Los creadores que muestra la tabla: todos o, con "Solo los míos", los asignados a quien mira. @param {any} c */
export const filasVisibles = c => {
  const todas = CTX ? CTX.creadores(c) : [];
  return SOLO_MIOS ? soloMios(todas, YO.id) : todas;
};
/** ¿Está puesto "Solo los míos"? */
export const soloMiosOn = () => SOLO_MIOS;
const idsVisibles = () => {
  const c = CTX?.campana(); if (!c) return [];
  return modoTablero() ? idsPorColumna(filasVisibles(c)) : filasVisibles(c).map(f => f.p.id);
};
/** S93: los elegidos (el tablero marca sus tarjetas y, si se arrastra una elegida, mueve todas). */
export const elegidosLote = () => /** @type {ReadonlySet<string>} */ (SELC?.sel() || new Set());
/** S93: el equipo para los responsables de las tarjetas (lo pide si todavía no llega). */
export const equipoLote = () => { pedirEquipo(); return equipo(); };

/* ---------- lo que pinta la tabla ---------- */

/** La casilla de una fila (en su celda; al tacto, la etiqueta mide 44 px). @param {any} p */
export const celdaSel = p => `<td class="cv-sel"><label class="cv-selbox">${casillaSel(p.id, p.u, !!SELC?.tiene(p.id))}</label></td>`;

/** "Elegir todos" y "Solo los míos", sobre la tabla. @param {Fila[]} todas las de la campaña */
export const herramientasHTML = todas => {
  const mios = YO.id ? soloMios(todas, YO.id).length : 0;
  return `<div class="cv-herr" role="group" aria-label="Elegir y filtrar creadores">
    <label class="cv-herrop"><input type="checkbox" class="selcas" id="cvSelTodos" aria-describedby="cvCreN"> Elegir todos</label>
    <label class="cv-herrop"><input type="checkbox" class="selcas" id="cvMios"${SOLO_MIOS ? ' checked' : ''}> Solo los míos
      <span class="cv-herrn">${nf(mios)}</span></label></div>`;
};

/** Sin ninguno a cargo de quien mira, con "Solo los míos" puesto. */
export const sinMiosHTML = () => `<div class="cv-vacia cv-sinmios" id="cvSinMios">No tienes creadores a cargo en esta campaña.
  Asígnate desde la columna Responsable o con «Asignar a…».
  <button type="button" class="lnk" data-accion="cv-ver-todos">Ver todos</button></div>`;

/** La celda Responsable: las iniciales (el nombre en el `title`) y, encima, su selector. @param {any} p @param {any} h */
export const celdaResp = (p, h) => {
  pedirEquipo();
  const uid = responsableDeCreador(h);
  const gente = equipo();
  const nombre = uid ? nombreDe(gente, uid) : SIN_RESPONSABLE.l;
  const esta = !uid || gente.some(m => m.user_id === uid);
  const opciones = [`<option value=""${uid ? '' : ' selected'}>${SIN_RESPONSABLE.l}</option>`,
    ...(esta ? [] : [`<option value="${esc(uid)}" selected>${esc(gente.length ? ALGUIEN_EQUIPO : '…')}</option>`]),
    ...gente.map(m => `<option value="${esc(m.user_id)}"${m.user_id === uid ? ' selected' : ''}>${esc(m.nombre)}</option>`)];
  return `<td class="cv-respcel"><label class="cv-respsel${uid ? '' : ' nadie'}" title="${esc(nombre)}">
    <span class="cv-ini" aria-hidden="true">${uid ? esc(gente.length ? inicialesDe(nombre) : '…') : '—'}</span>
    <select data-resp-cv="${esc(p.id)}" aria-label="Responsable de @${esc(p.u)}">${opciones.join('')}</select></label></td>`;
};

/** Deja "Elegir todos" como va la selección (marcada, a medias o no) y pinta la barra. */
export const pintarLote = () => {
  SELC?.sincronizar();   // la vista se repintó: las casillas y la clase `elegida`, como va la selección
  const todos = /** @type {HTMLInputElement | null} */ (document.getElementById('cvSelTodos'));
  if (todos && SELC) {
    const est = estadoPagina(idsVisibles(), /** @type {Set<string>} */ (SELC.sel()));
    todos.checked = est === 'todos'; todos.indeterminate = est === 'algunos';
  }
  BARRA?.pintar();
  // S93: en el tablero, cambiar el estado es mover
  const est = document.querySelector?.('#cvLoteAcc [data-panel="estado"]');
  if (est) est.textContent = modoTablero() ? 'Mover a…' : 'Cambiar estado a…';
};

/** Al abrir otra campaña: sin elegidos ni filtro. */
export const limpiarLote = () => { SOLO_MIOS = false; SELC?.limpiar(); BARRA?.cerrarPanel(); };

/* ---------- la memoria ---------- */

/** El estado en la participación de la persona en esta campaña (null: sin estado guardado; se ve el del export). */
const ponerEstadoEnMemoria = (p, cid, estado) => histDe(p, cid).forEach(x => { if (estado == null) delete x.estado; else x.estado = estado; });
const ponerRespEnMemoria = (p, cid, uid) => histDe(p, cid).forEach(x => { if (uid) x.resp = uid; else delete x.resp; });
/** La fila de la campaña de cada id (una persona fundida tiene varios). @param {Fila[]} filas */
const porId = filas => { const m = new Map(); filas.forEach(f => idsDe(f.p).forEach(id => m.set(id, f))); return m; };

/* ---------- Cambiar estado a… ---------- */

const NINGUNO = 'Ninguno de los elegidos está en esta campaña.';
/**
 * @param {any} c @param {string[]} ids los elegidos @param {import('../calculo/seguimiento.js').EstadoCreador} estado
 * @returns {Promise<import('./lote.js').Resultado>}
 */
const estadoLote = async (c, ids, estado) => {
  const filas = CTX ? CTX.creadores(c) : [];
  const grupos = gruposDeLote(filas, ids);
  if (!grupos.length) return { ok: false, texto: NINGUNO };
  const r = await guardando(guardarEstadoCreadores(c.id, grupos, estado), 'el estado', { id: `${c.id}|lote` });
  if (!r.ok) return { ok: false, texto: r.error?.message || 'No se guardó el estado.' };
  const ids1 = porId(filas);
  const cambios = r.valor.cambios;
  cambios.forEach(x => { const f = ids1.get(x.ids[0]); if (f) ponerEstadoEnMemoria(f.p, c.id, estado); });
  const texto = textoLoteEstado(cambios.length, estado, grupos.length - cambios.length);
  return { ok: true, n: cambios.length, accion: 'estado', texto, que: texto,
    deshacer: cambios.length ? () => deshacerEstado(c, cambios, estado) : undefined };
};
/**
 * Cada grupo vuelve a su estado de antes, solo si sigue en el del lote (la base lo revisa con `si`). Pulido v5: con los
 * `previos` que dio la base, cada fila vuelve a su estado guardado y, si no tenía, a no tenerlo (así lo que diga
 * después el export, como que publicó, se vuelve a ver). Sin `previos` (la base de antes), al estado que se veía.
 * @param {any} c @param {{ids: string[], antes: string, previos?: Record<string, string | null>}[]} cambios
 * @param {string} estado
 */
const deshacerEstado = async (c, cambios, estado) => {
  const grupos = cambios.map(x => ({ ids: x.ids, estado: x.antes, si: estado, ...(x.previos ? { previos: x.previos } : {}) }));
  const r = await guardando(guardarEstadoCreadores(c.id, grupos, /** @type {any} */ (estado)), 'el estado', { id: `${c.id}|lote` });
  if (!r.ok) return r;
  const antesDe = new Map(cambios.map(x => [x.ids[0], x.previos && x.ids[0] in x.previos ? x.previos[x.ids[0]] : x.antes]));
  const ids1 = porId(CTX ? CTX.creadores(c) : []);
  r.valor.cambios.forEach(x => { const f = ids1.get(x.ids[0]); if (f) ponerEstadoEnMemoria(f.p, c.id, antesDe.get(x.ids[0])); });
  CTX?.repintar();
  const otros = cambios.length - r.valor.cambios.length;
  if (!r.valor.cambios.length) return { ok: false, motivo: 'Otra persona los cambió después: quedan como los dejó.' };
  return otros ? { ok: true, nota: textoCambiadosDespues(otros) } : true;
};

/* ---------- Asignar a… ---------- */

/**
 * Pone a `uid` (null = sin responsable) a cargo de esos creadores. Cuenta por creador (no por fila).
 * @param {any} c @param {Fila[]} elegidas @param {string | null} uid
 */
const asignar = async (c, elegidas, uid) => {
  const ids = elegidas.flatMap(f => idsDe(f.p));
  const r = await guardando(asignarCreadores(c.id, ids, uid), 'el responsable', { id: `${c.id}|resp` });
  if (!r.ok) return r;
  const cambiaron = new Set(r.valor.cambios.map(x => x.persona_id));
  const tocadas = elegidas.filter(f => idsDe(f.p).some(id => cambiaron.has(id)));
  tocadas.forEach(f => ponerRespEnMemoria(f.p, c.id, uid));
  return { ok: true, valor: { cambios: r.valor.cambios, tocadas } };
};
/**
 * Deshacer de asignar: cada fila vuelve a su responsable de antes, solo si sigue con `uid` (agrupadas por el de antes:
 * una llamada por cada uno).
 * @param {any} c @param {{persona_id: string, antes: string | null}[]} cambios @param {string | null} uid
 * @param {Fila[]} tocadas
 */
const deshacerAsignar = async (c, cambios, uid, tocadas) => {
  /** @type {Map<string | null, string[]>} */
  const porAntes = new Map();
  cambios.forEach(x => porAntes.set(x.antes ?? null, [...(porAntes.get(x.antes ?? null) || []), x.persona_id]));
  const volvieron = new Set();
  let fallo = null;
  for (const [antes, ids] of porAntes) {
    const r = await guardando(asignarCreadores(c.id, ids, antes, { era: uid }), 'el responsable', { id: `${c.id}|resp` });
    // si una falla, las anteriores ya quedaron en la base: la memoria tiene que quedar igual (abajo) antes de salir
    if (!r.ok) { fallo = r; break; }
    r.valor.cambios.forEach(x => volvieron.add(x.persona_id));
  }
  const antesDe = new Map(cambios.map(x => [x.persona_id, x.antes ?? null]));
  let otros = 0;
  tocadas.forEach(f => {
    const ids = idsDe(f.p).filter(id => antesDe.has(id));
    if (ids.length && ids.every(id => volvieron.has(id))) ponerRespEnMemoria(f.p, c.id, antesDe.get(ids[0]));
    else otros++;
  });
  CTX?.repintar();
  if (fallo) return fallo;
  if (!volvieron.size) return { ok: false, motivo: 'Otra persona los cambió después: quedan como los dejó.' };
  return otros ? { ok: true, nota: textoCambiadosDespues(otros) } : true;
};

const elegidasDe = (c, ids) => { const s = new Set(ids); return (CTX ? CTX.creadores(c) : []).filter(f => s.has(f.p.id)); };
/** @param {any} c @param {string[]} ids @param {string} valor un user_id o 'nadie' @returns {Promise<import('./lote.js').Resultado>} */
const asignarLote = async (c, ids, valor) => {
  const uid = valor === SIN_RESPONSABLE.v ? null : valor;
  const elegidas = elegidasDe(c, ids);
  if (!elegidas.length) return { ok: false, texto: NINGUNO };
  const r = await asignar(c, elegidas, uid);
  if (!r.ok) return { ok: false, texto: r.error?.message || 'No se guardó el responsable.' };
  const { cambios, tocadas } = r.valor;
  const texto = textoLoteAsignar(tocadas.length, uid ? nombreDe(equipo(), uid) : null, elegidas.length - tocadas.length);
  return { ok: true, n: tocadas.length, accion: 'asignar', texto, que: texto,
    deshacer: tocadas.length ? () => deshacerAsignar(c, cambios, uid, tocadas) : undefined };
};

/** El selector de una fila: el mismo guardado, con su aviso y Deshacer. @param {HTMLSelectElement} sel */
const asignarUno = async sel => {
  const c = CTX?.campana(); if (!c) return;
  const f = CTX?.creadores(c).find(x => x.p.id === sel.dataset.respCv); if (!f) return;
  const uid = sel.value || null;
  if (uid === responsableDeCreador(f.h)) return;
  sel.disabled = true;
  const r = await asignar(c, [f], uid);
  sel.disabled = false;
  if (!r.ok) { sfx('nada'); CTX?.repintar(); return; }
  sfx('tick');
  CTX?.repintar();
  if (!r.valor.tocadas.length) return;
  const texto = textoAsignarUno(f.p.u, uid ? nombreDe(equipo(), uid) : null);
  avisar(texto, { que: `responsable de @${String(f.p.u || '').replace(/^@+/, '')}`,
    deshacer: () => deshacerAsignar(c, r.valor.cambios, uid, r.valor.tocadas) });
};

/* ---------- Quitar de la campaña ---------- */

/** @param {any} c @param {string[]} ids @returns {Promise<import('./lote.js').Resultado>} */
const quitarLote = async (c, ids) => {
  const elegidas = elegidasDe(c, ids);
  if (!elegidas.length) return { ok: false, texto: NINGUNO };
  /** @type {{f: Fila, k: number, quitado: {filas: any[], plan: any[], papelera: number[]}}[]} */ const quitados = [];
  /** @type {string[]} */ const conPub = [];
  /** @type {any[]} */ const errores = [];
  // uno por uno (la base revisa a cada uno: quitar_creador); todo junto en el indicador de guardado
  const todo = (async () => {
    for (const f of elegidas) {
      if (motivoNoQuitar(c, f)) { conPub.push(f.p.id); continue; }
      try { quitados.push({ f, k: f.p.hist?.indexOf(f.h) ?? -1, quitado: await quitarCreador(c.id, idsDe(f.p)) }); }
      catch (e) { if (/** @type {any} */ (e)?.motivo === 'publicaciones') conPub.push(f.p.id); else errores.push(e); }
    }
    if (errores.length && !quitados.length && !conPub.length) throw errores[0];
  })();
  const r = await guardando(todo, 'los creadores de la campaña', { id: `${c.id}|quitar` });
  if (!r.ok) return { ok: false, texto: r.error?.message || 'No se quitó ninguno.' };
  quitados.forEach(({ f }) => { f.p.hist = (f.p.hist || []).filter(x => x !== f.h); });
  planFuera(quitados.flatMap(({ quitado }) => (quitado.plan || []).map(x => x.id)));
  // quedan elegidos los que no salieron: así "Cambiar estado a…" sigue con ellos
  SELC?.fijar(conPub);
  const texto = textoLoteQuitar({ quitados: quitados.length, conPublicaciones: conPub.length, otros: errores.length });
  const conPubNoRechazo = conPub.filter(id => { const f = elegidas.find(x => x.p.id === id); return f && !noAcepto(f.h); });
  return { ok: true, n: quitados.length, accion: 'quitar-de-campana', texto, que: texto,
    boton: conPubNoRechazo.length ? { texto: 'Cambiar a «No aceptó»', hacer: () => rechazoConAviso(c, conPubNoRechazo) } : undefined,
    deshacer: quitados.length ? () => devolverLote(c, quitados) : undefined };
};
/** El botón del aviso: los que tenían publicaciones pasan a "No aceptó" (su propio aviso y Deshacer). */
const rechazoConAviso = (c, ids) => moverLote(c, ids, 'rechazo');
/**
 * Pasa a `estado` a esos creadores en lote, con su aviso y UNA entrada de Deshacer. La usan el botón "Cambiar a «No
 * aceptó»" de quitar en lote y, desde S93, el tablero al arrastrar varias tarjetas elegidas.
 * @param {any} c @param {string[]} ids @param {import('../calculo/seguimiento.js').EstadoCreador} estado
 */
export const moverLote = async (c, ids, estado) => {
  const r = await estadoLote(c, ids, estado);
  if (!r.ok) { sfx('nada'); avisar(r.texto); return; }
  sfx('tick');
  CTX?.repintar(); BARRA?.pintar();
  if (r.n && r.deshacer) {
    const d = r.deshacer;
    avisar(r.texto, { que: r.que, deshacer: async () => { const x = await d(); CTX?.repintar(); BARRA?.pintar(); return x; } });
  } else avisar(r.texto);
};
/**
 * Deshacer "Quitar" en lote: vuelve a crear las filas de cada uno tal como estaban y lo pone de nuevo en el historial
 * de la persona. Si alguien ya volvió a agregar a alguno, ese no se repite y se dice.
 * BUG-5 (S117): si la red falla con algunos, se sigue con el resto y los que no volvieron quedan en una entrada nueva
 * de Deshacer (con su aviso): antes la entrada se gastaba con "1 no volvió." y no había cómo traerlos. Si no volvió
 * ninguno, el error va al indicador de guardado y la entrada nueva los trae a todos.
 * @param {any} c @param {{f: Fila, k: number, quitado: {filas: any[], plan: any[], papelera: number[]}}[]} quitados
 */
const devolverLote = async (c, quitados) => {
  let vueltos = 0, yaEstaban = 0, sinPlan = 0;
  /** @type {typeof quitados} */ const sinRed = [];
  /** @type {any} */ let error = null;
  const todo = (async () => {
    for (const q of quitados) {
      const { f, k, quitado } = q;
      try {
        const v = await restaurarCreadores(quitado);
        vueltos++;
        if (v?.planFalto) sinPlan++;
        planDeVuelta(v?.plan || []);
        const p = PID.get(f.p.id) || f.p;   // la persona de ahora: un cambio en vivo pudo rearmarla
        if (!(p.hist || []).some(x => x.cid === c.id)) (p.hist ||= []).splice(k >= 0 ? Math.min(k, p.hist.length) : p.hist.length, 0, f.h);
      } catch (e) {
        if (/** @type {any} */ (e)?.tipo === 'repetido') yaEstaban++; else { sinRed.push(q); error = e; }
      }
    }
    if (!vueltos && error) throw error;
  })();
  const r = await guardando(todo, 'los creadores de la campaña', { id: `${c.id}|quitar` });
  CTX?.repintar();
  const t = textosNoVolvieron(sinRed.length);
  if (sinRed.length) avisar(t.aviso, { que: t.que, deshacer: () => devolverLote(c, sinRed) });
  if (!r.ok) return r;
  if (!vueltos) return { ok: false, motivo: 'Ya están de vuelta: alguien los volvió a agregar.' };
  const otros = quitados.length - vueltos - sinRed.length;
  const notas = [
    otros ? `${nf(otros)} no ${otros === 1 ? 'volvió' : 'volvieron'}${yaEstaban ? ': alguien ya los había vuelto a agregar' : ''}.` : '',
    sinRed.length ? t.nota : '',
    textoSinPlan(sinPlan),
  ].filter(Boolean);
  return notas.length ? { ok: true, nota: notas.join(' ') } : true;
};

/* ---------- Copiar cuentas ---------- */

/** Las cuentas que se siguen de cada elegido (o, si no se eligieron, las de las plataformas de la campaña). */
const cuentasDe = (c, filas) => filas.flatMap(({ p, h }) => {
  const redes = Array.isArray(h.redes_seguir) && h.redes_seguir.length ? h.redes_seguir
    : Array.isArray(c.plataformas) && c.plataformas.length ? c.plataformas : null;
  return (p.cuentas || []).filter(k => !redes || redes.includes(k.red)).map(k => '@' + (k.u || '') + '  ' + (RED[k.red] || k.red));
});
/** @param {any} c @param {string[]} ids @returns {Promise<import('./lote.js').Resultado>} */
const copiarLote = async (c, ids) => {
  const lineas = cuentasDe(c, elegidasDe(c, ids));
  if (!lineas.length) return { ok: false, texto: 'Los elegidos no tienen cuentas para copiar.' };
  try { await navigator.clipboard.writeText(lineas.join('\n')); }
  catch { return { ok: false, texto: 'No se pudo copiar: el navegador no dejó usar el portapapeles.' }; }
  const n = lineas.length;
  return { ok: true, n, accion: 'copiar-cuentas', texto: `${nf(n)} ${n === 1 ? 'cuenta copiada' : 'cuentas copiadas'}` };
};

/* ---------- montar ---------- */

/**
 * Monta la selección y la barra de la vista de la campaña. `campana.js` lo llama en su montarCampana.
 * @param {Contexto} ctx @param {{contenedor: HTMLElement, barra: HTMLElement}} donde
 */
export const montarLoteCampana = (ctx, { contenedor, barra }) => {
  CTX = ctx;
  const enVista = () => ctx.visible();
  // las teclas de la selección (X, Ctrl/⌘ A, Esc) no son de esta tabla con el foco en otra parte de la vista (las piezas
  // comprometidas de S87 tienen su propia selección)
  const otraParte = () => !!document.activeElement?.closest?.('#cvCuerpo > :not(#cvCreadores)');
  SELC = montarSeleccion(contenedor, { ids: idsVisibles, activo: () => enVista() && !otraParte(),
    alCambiar: () => pintarLote() });
  const conCampana = hacer => async (/** @type {string} */ v, /** @type {string[]} */ ids) => {
    const c = ctx.campana(); if (!c) return { ok: false, texto: 'Esa campaña ya no está.' };
    return hacer(c, ids, v);
  };
  BARRA = montarBarraLote(barra, {
    pre: 'cvLote', sel: SELC, visible: enVista, visibles: idsVisibles,
    acciones: ['estado', 'asignar', 'quitar', 'copiar'],
    paneles: {
      estado: { texto: 'Cambiar estado a…', titulo: 'Pasar los elegidos a', botones: true,
        opciones: () => ESTADOS.map(e => ({ v: e, l: ESTADO_LBL[e] })),
        hacer: conCampana((c, ids, v) => estadoLote(c, ids, /** @type {any} */ (v))) },
      asignar: { texto: 'Asignar a…', titulo: 'Responsable', placeholder: 'Busca por nombre',
        nada: 'Nadie del equipo calza con eso', vacio: 'Todavía no llega la lista del equipo.',
        opciones: () => { pedirEquipo(); return [SIN_RESPONSABLE, ...equipo().map(m => ({ v: m.user_id, l: m.nombre }))]; },
        boton: (n, ocupado) => (ocupado ? 'Asignando…' : `Asignar ${n === 1 ? '1 creador' : `los ${nf(n)}`}`),
        hacer: conCampana((c, ids, v) => asignarLote(c, ids, v)) },
    },
    propias: {
      quitar: { texto: 'Quitar de la campaña', oculta: () => ctx.campana()?.origen !== 'radar',
        hacer: ids => conCampana((c, l) => quitarLote(c, l))('', ids) },
      copiar: { texto: 'Copiar cuentas', hacer: ids => conCampana((c, l) => copiarLote(c, l))('', ids) },
    },
    alTerminar: () => ctx.repintar(),
    foco: () => document.getElementById('cvSelTodos'),
  });
  contenedor.addEventListener('change', e => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement || t instanceof HTMLSelectElement)) return;
    if (t.id === 'cvSelTodos') { SELC?.marcar(idsVisibles(), /** @type {HTMLInputElement} */ (t).checked); sfx(/** @type {HTMLInputElement} */ (t).checked ? 'tick' : 'menos'); }
    else if (t.id === 'cvMios') {
      SOLO_MIOS = /** @type {HTMLInputElement} */ (t).checked; sfx(SOLO_MIOS ? 'tick' : 'menos');
      ctx.repintar(); document.getElementById('cvMios')?.focus({ preventScroll: true });
    } else if (t.matches('select[data-resp-cv]')) void asignarUno(/** @type {HTMLSelectElement} */ (t));
  });
  return { verTodos: () => { SOLO_MIOS = false; ctx.repintar(); document.getElementById('cvMios')?.focus({ preventScroll: true }); } };
};
