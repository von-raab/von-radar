// S83 · La barra de los elegidos. Evoluciona la de S43: aparece con algo elegido, abajo y fija, dice
// cuántos van (y cuántos no se ven con el filtro de ahora), ofrece "Elegir los N del filtro" cuando se eligió toda la
// página y trae las acciones: Agregar a propuesta…, Agregar a campaña…, Etiquetar…, Exportar a Excel, las propias de
// cada vista (Quitar de la propuesta, Agregar a la propuesta) y Quitar selección. Con más de 500 elegidos las acciones
// se deshabilitan con el motivo. En el celular, la primera acción queda a la vista y el resto va en "Más acciones".
//
// Cada acción que cambia datos avisa con avisar(texto, {deshacer, que}) y entra al historial de Deshacer como UNA
// entrada: agregar a una campaña se deshace quitando solo las filas que creó; etiquetar, con la RPC al revés solo para
// los que cambiaron. La propuesta (leer, sumar y la versión) la pone Creadores, que conoce Scouting. Lo puro está en
// calculo/lote.js y calculo/seleccion.js; la selección, en ui/seleccion.js.
//
// S84: la vista de una campaña monta la suya con paneles propios (`paneles`: Cambiar estado a…, Asignar a…, cada uno
// con su lista, su botón y su `hacer(valor, ids)`), acciones propias que se esconden según la campaña (`oculta`) y un
// resultado que puede traer un botón en su aviso (`boton`: "Cambiar a «No aceptó»" tras quitar en lote).
import { esc, nf } from '../ui/formato.js';
import { $ } from '../ui/dom.js';
import { acciones } from '../ui/acciones.js';
import { sfx } from '../ui/sonido.js';
import { avisar } from '../ui/avisos.js';
import { guardando } from '../ui/guardado.js';
import { combobox } from '../ui/combobox.js';
import { descargar } from '../ui/descargar.js';
import { importarOAvisar, esVersionNueva, textoRecargar } from '../ui/version-nueva.js';
import { hoyISO } from '../ui/fechas.js';
import { RED } from '../ui/redes.js';
import { registrar } from '../datos/actividad.js';
import { crearCampanaCreadores, leerCampanaCreadores, quitarAgregados, cambiarPersonalidadLote } from '../datos/trabajo.js';
import { repartir, textoLote, TEXTOS_LOTE, COLUMNAS_EXCEL, filasExcel, nombreExcel, estadoPagina,
  textoQuedanEnCampana } from '../calculo/lote.js';
import { estadoSeleccion, textosSeleccion, sobreTope } from '../calculo/seleccion.js';
import { extraInvitado } from '../calculo/invitados.js';
import { TRAMO_LBL } from '../calculo/personas.js';
import { PID, todasCampanas } from '../app/estado.js';
import { persDeFila, persTodas, persFijar } from './alta-editor.js';

/**
 * @typedef {{ok: true, n: number, texto: string, accion: string, que?: string, deshacer?: () => unknown,
 *   boton?: {texto: string, hacer: () => unknown}}
 *   | {ok: false, texto: string}} Resultado lo que devuelve cada acción. `accion` va a la actividad (`lote`); `boton`,
 *   S84: una acción que ofrece el aviso del resultado (también sin "Deshacer").
 * @typedef {{v: string, l: string}} Opcion
 * @typedef {{texto: string, titulo: string, opciones: () => Opcion[], placeholder?: string, nada?: string,
 *   boton?: (n: number, ocupado: boolean) => string, vacio?: string, botones?: boolean,
 *   hacer: (valor: string, ids: string[]) => Promise<Resultado>}} Panel con `botones`, pocas opciones: un botón por
 *   cada una, que hace la acción con un clic (Cambiar estado a…); sin él, una lista que se busca y un botón al lado.
 * @typedef {{tipo: 'propuesta' | 'campana', id: string, nombre: string}} Destino
 * @typedef {object} OpcionesBarra
 * @property {string} pre el prefijo de los ids de la barra (`${pre}Panel`, `${pre}Destino`) y su nombre en data-barra
 * @property {{n: () => number, sel: () => ReadonlySet<string>, todo: () => void, limpiar: () => void,
 *   marcar: (ids: Iterable<string>, on: boolean) => void}} sel la selección (ui/seleccion.js)
 * @property {() => boolean} visible si la barra se puede mostrar (la vista a la vista, sin otro modo)
 * @property {() => readonly string[]} visibles todo lo filtrado (para "no se ven con este filtro")
 * @property {(() => readonly string[]) | null} [pagina] los de la página, para ofrecer "Elegir los N del filtro"
 * @property {('propuesta' | 'campana' | 'etiqueta' | 'excel' | string)[]} acciones en orden; las propias, por su
 *   nombre en `propias`
 * @property {Record<string, {texto: string, hacer: (ids: string[]) => Promise<Resultado>, oculta?: () => boolean}>} [propias]
 *   `oculta` (S84): si esa acción no va ahora (Quitar de la campaña, en una del export)
 * @property {Record<string, Panel>} [paneles] S84: acciones con una lista para elegir (Cambiar estado a…, Asignar a…)
 * @property {{opciones: () => Opcion[], agregar: (id: string, ids: string[]) => Promise<Resultado>,
 *   destinoDe?: (id: string) => Destino | null}} [propuesta]
 * @property {((d: Destino | null) => void) | null} [alOcultar] "Ocultar los que ya están en «X»" (Creadores)
 * @property {(() => {tipo: string, id: string} | null) | null} [ocultoEn]
 * @property {() => void} [alTerminar] tras una acción que cambió datos (repintar la vista)
 * @property {() => HTMLElement | null} [foco] a dónde va el foco tras "Quitar selección" (la barra se va)
 */

/** Las barras montadas, por prefijo. @type {Map<string, ReturnType<typeof crearBarra>>} */
const BARRAS = new Map();
const barraDe = el => BARRAS.get(/** @type {HTMLElement} */ (el.closest('[data-barra]'))?.dataset.barra || '');

/* ---------- las acciones que no dependen de la vista ---------- */

/** Las campañas a las que se puede agregar: las del Radar y las del export (no los pozos de scouting), la más nueva primero. */
export const opcionesCampana = () => todasCampanas().filter(c => c.id && c.tipo !== 'pool_scouting')
  .sort((a, b) => String(b.desde || '').localeCompare(String(a.desde || '')))
  .map(c => ({ v: String(c.id), l: [c.nombre || 'Sin nombre', c.cliente].filter(Boolean).join(' · ') }));

/**
 * Agregar a una campaña: quiénes ya están se lee de la base justo antes (una persona fundida está si cualquiera de sus
 * ids está) y los nuevos entran a campana_creadores como en Crear campaña. Deshacer quita solo las filas que creó y que
 * siguen sin tocar (sacarDeCampana).
 * @param {string} id la campaña @param {any[]} gente las personas (de PID)
 * @returns {Promise<Resultado & {agregados?: number}>}
 */
export const loteACampana = async (id, gente) => {
  const camp = todasCampanas().find(c => String(c.id) === String(id));
  if (!camp) return { ok: false, texto: 'Esa campaña ya no está.' };
  const lei = await guardando(leerCampanaCreadores(camp.id), 'la campaña', { id: camp.id });
  if (!lei.ok) return { ok: false, texto: lei.error?.message || 'No se pudo leer la campaña.' };
  const estan = new Set(lei.valor);
  const yaEstan = gente.filter(p => (p.ids?.length ? p.ids : [p.id]).some(x => estan.has(x))).map(p => p.id);
  const { nuevos, yaEstaban } = repartir(gente.map(p => p.id), yaEstan);
  const filas = nuevos.map(pid => ({ campana_id: camp.id, persona_id: pid, piezas: 1,
    extra: extraInvitado({ redes_seguir: PID.get(pid)?.redes || [] }) }));
  const g = await guardando(crearCampanaCreadores(filas), 'los creadores de la campaña', { id: camp.id });
  if (!g.ok) return { ok: false, texto: g.error?.message || 'No se agregaron.' };
  // como en Crear campaña: entran al historial en memoria, y la vista de la campaña los muestra sin recargar
  filas.forEach(f => {
    const p = PID.get(f.persona_id); if (!p) return;
    (p.hist ||= []).push({ ...f.extra, cid: camp.id, c: camp.nombre, cli: camp.cliente ?? null, tipo: camp.tipo,
      desde: camp.desde ?? null, act: 0, pub: f.piezas, imp: 0, emv: 0 });
  });
  const texto = textoLote({ accion: 'agregar', n: nuevos.length, destino: camp.nombre, yaEstaban: yaEstaban.length });
  return { ok: true, n: nuevos.length, agregados: nuevos.length, accion: 'a-campana', texto, que: texto,
    deshacer: nuevos.length ? () => sacarDeCampana(camp, nuevos) : undefined };
};

/**
 * Deshacer "Agregar a campaña…": quita de la campaña solo a los que siguen como se agregaron (pulido v5: RPC
 * quitar_agregados, en un paso) y los saca del historial en memoria. Los que ya tienen trabajo (publicaciones, piezas
 * comprometidas, formulario, responsable, estado u otro cambio) se quedan y el aviso dice cuántos y por qué. Si no
 * salió ninguno, no se deshizo.
 * @param {{id: string}} camp @param {string[]} ids
 */
const sacarDeCampana = async (camp, ids) => {
  const r = await guardando(quitarAgregados(camp.id, ids), 'los creadores de la campaña', { id: camp.id });
  if (!r.ok) return r;
  /** @type {Record<string, number>} */ const porMotivo = {};
  /** @type {string[]} */ const fuera = [];
  r.valor.forEach(x => {
    if (x.motivo == null || x.motivo === 'no_esta') fuera.push(x.persona_id);
    else porMotivo[x.motivo] = (porMotivo[x.motivo] || 0) + 1;
  });
  fuera.forEach(pid => { const p = PID.get(pid); if (p?.hist) p.hist = p.hist.filter(h => h.cid !== camp.id); });
  BARRAS.forEach(b => b.o.alTerminar?.());
  const nota = textoQuedanEnCampana(porMotivo);
  if (!nota) return true;
  return r.valor.some(x => x.motivo == null) ? { ok: true, nota } : { ok: false, motivo: nota };
};

/**
 * Pone o quita una etiqueta de personalidad a varios (la RPC cambiar_personalidad_lote) y deja la memoria como quedó
 * en la base. Deshacer: la misma RPC al revés, solo con los que cambiaron. C3 (S108): un creador fundido tiene sus
 * etiquetas en la fila de cada plantilla (la ficha las junta): quitar va a todas sus filas y poner, a su id. El aviso
 * cuenta personas, no filas.
 * @param {string[]} ids @param {string} v @param {boolean} poner
 * @returns {Promise<Resultado>}
 */
export const etiquetarLote = async (ids, v, poner) => {
  const filasDe = id => { const p = PID.get(id); return !poner && Array.isArray(p?.ids) && p.ids.length ? p.ids : [id]; };
  const pedidos = [...new Set(ids.flatMap(filasDe).map(String))];
  const r = await guardando(cambiarPersonalidadLote(pedidos, v, poner), 'las etiquetas', { id: `lote|${v}` });
  if (!r.ok) return { ok: false, texto: r.error?.message || 'No se guardaron las etiquetas.' };
  const { cambiados, filas } = r.valor;
  aplicarEtiqueta(cambiados, filas, v, poner);
  const n = new Set(cambiados.map(id => String(PID.get(id)?.id ?? id))).size;
  const texto = textoLote({ accion: poner ? 'poner-etiqueta' : 'quitar-etiqueta', n, destino: v,
    yaEstaban: ids.length - n });
  return { ok: true, n, accion: poner ? 'poner-etiqueta' : 'quitar-etiqueta', texto, que: texto,
    deshacer: cambiados.length ? async () => {
      const d = await guardando(cambiarPersonalidadLote(cambiados, v, !poner), 'las etiquetas', { id: `lote|${v}` });
      if (!d.ok) return d;
      aplicarEtiqueta(d.valor.cambiados, d.valor.filas, v, !poner);
      BARRAS.forEach(b => b.o.alTerminar?.());
      return true;
    } : undefined };
};
/** La lista de cada uno como la devolvió la base; si no volvió su fila, se arma acá con la etiqueta. */
const aplicarEtiqueta = (cambiados, filas, v, poner) => {
  const porId = new Map(filas.map(f => [String(f.id), f.personalidad]));
  cambiados.forEach(id => {
    const enBase = porId.get(id);
    if (Array.isArray(enBase)) { persFijar(id, enBase); return; }
    const antes = persDeFila(id);
    persFijar(id, poner ? (antes.some(x => x.toLowerCase() === v.toLowerCase()) ? antes : [...antes, v]) : antes.filter(x => x !== v));
  });
};

/**
 * El Excel de los elegidos: las columnas de la lista, nunca el contacto. La librería se carga recién al apretar.
 * @param {any[]} gente @returns {Promise<Resultado>}
 */
export const exportarLote = async gente => {
  try {
    const { default: writeXlsxFile } = await importarOAvisar(() => import('write-excel-file/browser'));   // S106 (R7)
    const blob = await writeXlsxFile(filasExcel(gente, { red: RED, tramo: TRAMO_LBL }), {
      columns: COLUMNAS_EXCEL.map((c, i) => ({ width: i < 2 ? 26 : 14 })), sheet: 'Creadores' }).toBlob();
    descargar(blob, nombreExcel(hoyISO()));
    return { ok: true, n: gente.length, accion: 'excel', texto: textoLote({ accion: 'excel', n: gente.length }) };
  } catch (e) {
    return { ok: false, texto: esVersionNueva(e) ? textoRecargar('armar el Excel') : 'No se pudo armar el Excel. Vuelve a intentarlo.' };
  }
};

/* ---------- la barra ---------- */

/** @param {HTMLElement} barra @param {OpcionesBarra} o */
const crearBarra = (barra, o) => {
  const pre = o.pre;
  /** @type {null | string} 'campana', 'propuesta', 'etiqueta' o uno de `o.paneles` */ let panel = null;
  /** @type {ReturnType<typeof combobox> | null} */ let combo = null;
  let ocupado = false, etiqueta = '', masAbierto = false;
  const q = s => /** @type {HTMLElement} */ (barra.querySelector(s));
  // S84: el mensaje puede sumar una línea a la barra: se vuelve a medir, para que los avisos no queden encima
  const msg = (texto, tipo = '') => { const m = q('.lotemsg'); if (m) { m.textContent = texto; m.dataset.tipo = tipo; medir(); } };
  const ids = () => [...o.sel.sel()];
  const gente = () => ids().map(id => PID.get(id)).filter(Boolean);
  const propioPanel = () => (panel && o.paneles?.[panel]) || null;
  const botonAccion = a => {
    if (o.paneles?.[a]) return `<button class="pbtn sec" type="button" data-accion="lote-panel" data-barra="${pre}" data-panel="${esc(a)}"
        aria-expanded="false" aria-controls="${pre}Panel">${esc(o.paneles[a].texto)}</button>`;
    if (a === 'propuesta' || a === 'campana' || a === 'etiqueta')
      return `<button class="pbtn sec" type="button" data-accion="lote-panel" data-barra="${pre}" data-panel="${a}"
        aria-expanded="false" aria-controls="${pre}Panel">${TEXTOS_LOTE[a]}</button>`;
    if (a === 'excel') return `<button class="pbtn sec" type="button" data-accion="lote-excel" data-barra="${pre}">${TEXTOS_LOTE.excel}</button>`;
    const p = o.propias?.[a];
    return p ? `<button class="pbtn sec" type="button" data-accion="lote-propia" data-barra="${pre}" data-propia="${esc(a)}">${esc(p.texto)}</button>` : '';
  };
  const armar = () => {
    if (barra.firstElementChild) return;
    barra.dataset.barra = pre;
    barra.innerHTML = `<div class="lotefila">
        <p class="n"><span aria-live="polite"><b></b> <span class="nt"></span></span><span class="lotefuera" aria-live="polite"></span></p>
        <button class="pbtn sec lotetodo" type="button" data-accion="lote-todo" data-barra="${pre}" hidden></button>
        <div class="loteacc" id="${pre}Acc">${o.acciones.map(botonAccion).join('')}</div>
        <button class="pbtn sec lotemas" type="button" data-accion="lote-mas" data-barra="${pre}" aria-expanded="false"
          aria-controls="${pre}Acc">${TEXTOS_LOTE.mas}</button>
        <button class="pbtn sec lotequitar" type="button" data-accion="lote-quitar" data-barra="${pre}">${TEXTOS_LOTE.limpiar}</button>
      </div>
      <p class="lotetope" hidden></p>
      <div class="lotepanel" id="${pre}Panel" hidden>
        <label class="lotetit" for="${pre}Destino"></label>
        <div class="lotecampo"><div class="lotecombo" id="${pre}Combo"></div>
          <button class="pbtn" type="button" data-accion="lote-agregar" data-barra="${pre}" disabled>Agregar</button>
          <button class="pbtn lotepq" type="button" data-accion="lote-etiquetar" data-barra="${pre}" data-poner="1" disabled hidden>Poner</button>
          <button class="pbtn sec lotepq" type="button" data-accion="lote-etiquetar" data-barra="${pre}" data-poner="0" disabled hidden>Quitar</button>
          <button class="pbtn sec" type="button" data-accion="lote-cerrar" data-barra="${pre}">Cancelar</button></div>
        <p class="loteelegida" hidden></p>
        <label class="loteocultar" hidden><input type="checkbox" data-lote-ocultar> <span></span></label>
      </div>
      <p class="lotemsg" role="status" tabindex="-1"></p>`;
    // Escape cierra el panel (si el desplegable está abierto, esa tecla solo lo cierra a él) o "Más acciones"
    barra.addEventListener('keydown', e => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (panel) { cerrarPanel(); q(`[data-panel]`)?.focus(); e.preventDefault(); return; }
      if (masAbierto) { masAbierto = false; pintar(); q('.lotemas')?.focus(); e.preventDefault(); }
    });
    barra.addEventListener('change', e => {
      const t = e.target;
      if (!(t instanceof HTMLInputElement) || !t.hasAttribute('data-lote-ocultar')) return;
      const d = destinoElegido();
      o.alOcultar?.(t.checked && d ? d : null);
      sfx(t.checked ? 'tick' : 'menos');
    });
  };
  /** El destino elegido en el panel (propuesta o campaña), con su nombre. @returns {Destino | null} */
  const destinoElegido = () => {
    const v = combo?.valor();
    if (!v || (panel !== 'propuesta' && panel !== 'campana')) return null;
    const op = (panel === 'campana' ? opcionesCampana() : o.propuesta?.opciones() || []).find(x => x.v === v);
    return { tipo: panel, id: v, nombre: op ? op.l.split(' · ')[0] : '' };
  };
  // el alto de la barra, para que los avisos (y su "Deshacer") suban sobre ella aunque se haga de dos líneas
  const medir = () => { if (barra.classList.contains('on')) document.documentElement.style.setProperty('--app-lote-alto', `${barra.offsetHeight}px`); };
  const pintar = () => { pintarBarra(); medir(); };
  const pintarBarra = () => {
    const ver = o.visible() && o.sel.n() > 0;
    barra.hidden = !ver; barra.classList.toggle('on', ver);
    if (!ver) { if (panel) cerrarPanel(false); masAbierto = false; return; }
    armar();
    const visibles = o.visibles();
    const est = estadoSeleccion(o.sel.sel(), visibles);
    const t = textosSeleccion(est);
    const [num, ...resto] = t.n.split(' ');
    q('.n b').textContent = num; q('.n .nt').textContent = resto.join(' ');
    q('.lotefuera').textContent = t.fuera;
    // "Elegir los 1.234 del filtro": con toda la página elegida y más resultados que la página
    const pag = o.pagina?.() || null;
    const todo = q('.lotetodo');
    const ofrecer = !!pag && pag.length > 0 && estadoPagina([...pag], /** @type {Set<string>} */ (o.sel.sel())) === 'todos'
      && !est.todosVisibles && visibles.length > pag.length;
    todo.hidden = !ofrecer;
    if (ofrecer) todo.textContent = `Elegir los ${nf(visibles.length)} del filtro`;
    const tope = sobreTope(est.n);
    const topeEl = q('.lotetope');
    topeEl.hidden = !tope; topeEl.textContent = tope ? `${t.tope}: las acciones aceptan hasta 500 a la vez.` : '';
    barra.classList.toggle('mas', masAbierto);
    q('.lotemas').setAttribute('aria-expanded', String(masAbierto));
    barra.querySelectorAll('.loteacc button, .lotepanel button').forEach(b => {
      const el = /** @type {HTMLButtonElement} */ (b);
      const cerrar = el.dataset.accion === 'lote-cerrar';
      el.disabled = !cerrar && (ocupado || tope);
      if (tope && !cerrar) el.title = t.tope; else el.removeAttribute('title');
    });
    barra.querySelectorAll('[data-panel]').forEach(b =>
      b.setAttribute('aria-expanded', String(panel === /** @type {HTMLElement} */ (b).dataset.panel)));
    // S84: las propias que no van ahora (Quitar de la campaña en una del export)
    barra.querySelectorAll('[data-propia]').forEach(b => {
      /** @type {HTMLElement} */ (b).hidden = !!o.propias?.[/** @type {HTMLElement} */ (b).dataset.propia || '']?.oculta?.(); });
    if (!panel) return;
    const n = est.n;
    const agregar = /** @type {HTMLButtonElement} */ (q('[data-accion="lote-agregar"]'));
    agregar.hidden = panel === 'etiqueta' || !!propioPanel()?.botones;
    barra.querySelectorAll('[data-accion="lote-opcion"]').forEach(b => { /** @type {HTMLButtonElement} */ (b).disabled = ocupado || tope; });
    agregar.disabled = ocupado || tope || !combo?.valor();
    const pp = propioPanel();
    agregar.textContent = pp?.boton ? pp.boton(n, ocupado) : ocupado ? 'Agregando…' : `Agregar ${n === 1 ? '1 creador' : `los ${nf(n)}`}`;
    barra.querySelectorAll('[data-accion="lote-etiquetar"]').forEach(b => {
      const el = /** @type {HTMLButtonElement} */ (b), poner = el.dataset.poner === '1';
      el.hidden = panel !== 'etiqueta';
      el.disabled = ocupado || tope || !etiqueta;
      el.textContent = `${poner ? 'Poner' : 'Quitar'} ${n === 1 ? 'a 1' : `a los ${nf(n)}`}`;
    });
    const elegida = q('.loteelegida');
    elegida.hidden = panel !== 'etiqueta' || !etiqueta;
    elegida.textContent = etiqueta ? `Etiqueta: «${etiqueta}»` : '';
    const d = destinoElegido();
    const oc = /** @type {HTMLElement} */ (q('.loteocultar'));
    oc.hidden = !o.alOcultar || !d;
    if (d) {
      /** @type {HTMLElement} */ (oc.querySelector('span')).textContent = `Ocultar de la búsqueda los que ya están en «${d.nombre}»`;
      const actual = o.ocultoEn?.();
      /** @type {HTMLInputElement} */ (oc.querySelector('input')).checked = !!actual && actual.tipo === d.tipo && String(actual.id) === d.id;
    }
  };
  const abrirPanel = que => {
    if (panel === que) { sfx('menos'); cerrarPanel(); return; }
    panel = que; etiqueta = ''; msg('');
    const p = /** @type {HTMLElement} */ ($(`${pre}Panel`));
    p.hidden = false;
    const tit = q('.lotetit');
    const pp = o.paneles?.[que];
    if (pp?.botones) {
      tit.textContent = pp.titulo;
      combo = null;
      const caja = /** @type {HTMLElement} */ ($(`${pre}Combo`));
      caja.innerHTML = `<div class="loteops" role="group" aria-label="${esc(pp.titulo)}">${pp.opciones().map(x =>
        `<button class="pbtn sec" type="button" data-accion="lote-opcion" data-barra="${pre}" data-v="${esc(x.v)}">${esc(x.l)}</button>`).join('')}</div>`;
      sfx('click');
      pintar();
      /** @type {HTMLElement | null} */ (caja.querySelector('button'))?.focus();
      return;
    }
    if (pp) {
      tit.textContent = pp.titulo;
      const opciones = pp.opciones();
      combo = combobox(/** @type {HTMLElement} */ ($(`${pre}Combo`)), { id: `${pre}Destino`, opciones, valor: '',
        placeholder: pp.placeholder, nada: pp.nada, alElegir: () => { sfx('tick'); pintar(); } });
      if (!opciones.length && pp.vacio) msg(pp.vacio);
    } else if (que === 'etiqueta') {
      tit.textContent = 'Etiqueta de personalidad';
      combo = combobox(/** @type {HTMLElement} */ ($(`${pre}Combo`)), { id: `${pre}Destino`, libre: true,
        opciones: persTodas().map(v => ({ v, l: v })),
        placeholder: 'Elige una o escribe una nueva', nada: 'Ninguna calza: Enter crea esa',
        alElegir: v => { etiqueta = String(v).replace(/\s+/g, ' ').trim().slice(0, 30); sfx('tick'); pintar(); } });
    } else {
      const opciones = que === 'campana' ? opcionesCampana() : o.propuesta?.opciones() || [];
      tit.textContent = que === 'campana' ? 'Agregar a la campaña' : 'Agregar a la propuesta';
      combo = combobox(/** @type {HTMLElement} */ ($(`${pre}Combo`)), { id: `${pre}Destino`, opciones, valor: '',
        placeholder: que === 'campana' ? 'Busca por nombre o cliente' : 'Busca una propuesta guardada',
        nada: que === 'campana' ? 'Ninguna campaña calza con eso' : 'Ninguna propuesta calza con eso',
        alElegir: () => { sfx('tick'); pintar(); } });
      if (!opciones.length) msg(que === 'campana' ? 'Todavía no hay campañas.' : 'Todavía no hay propuestas guardadas.');
    }
    sfx('click');
    pintar();
    combo.input.focus();
    combo.abrir('');
  };
  const cerrarPanel = (repintar = true) => {
    panel = null; combo = null; etiqueta = '';
    const p = $(`${pre}Panel`); if (!p) return;
    p.hidden = true; $(`${pre}Combo`).innerHTML = '';
    if (repintar) pintar();
  };
  /**
   * UX-5 (S117): después de una acción el foco no puede quedar en el body (el botón "Agregar los N" se va con el panel,
   * o quedó deshabilitado mientras guardaba): vuelve a donde estaba si sigue a la vista; si no, al botón que abrió el
   * panel; si tampoco se ve (en el celular, dentro de "Más acciones"), al mensaje del resultado.
   * @param {Element | null} antes @param {string | null} que el panel que estaba abierto
   */
  const devolverFoco = (antes, que) => {
    const a = document.activeElement;
    const ve = el => el instanceof HTMLElement && el.isConnected && el.getClientRects().length > 0
      && !(/** @type {HTMLButtonElement} */ (el).disabled);
    if (a && a !== document.body && ve(a)) return;
    for (const el of [antes, que ? q(`[data-panel="${que}"]`) : null, q('.lotemsg')]) {
      if (!ve(el)) continue;
      /** @type {HTMLElement} */ (el).focus({ preventScroll: true });
      if (document.activeElement === el) return;
    }
  };
  /** Corre una acción con la barra ocupada y dice el resultado (en la barra y, si se deshace, en un aviso). */
  const correr = async (/** @type {() => Promise<Resultado>} */ hacer, { cerrar = true } = {}) => {
    if (ocupado || !o.sel.n() || sobreTope(o.sel.n())) return;
    const antes = barra.contains(document.activeElement) ? document.activeElement : null, que = panel;
    ocupado = true; msg(''); pintar();
    let r;
    try { r = await hacer(); } catch { r = { ok: false, texto: 'Algo falló. Vuelve a intentarlo.' }; }
    ocupado = false;
    if (!r.ok) { sfx('nada'); pintar(); msg(r.texto, 'error'); if (antes) devolverFoco(antes, que); return; }
    if (cerrar && panel) cerrarPanel(false);
    sfx(r.n ? 'listo' : 'nada');
    registrar('lote', { accion: r.accion, n: r.n });
    if (r.n && r.deshacer) {
      const deshacer = r.deshacer;
      avisar(r.texto, { que: r.que || r.texto, accion: r.boton || null, ...(r.boton ? { duracion: 12000 } : {}),
        deshacer: async () => {
          const x = await deshacer(); o.alTerminar?.(); pintar();
          // UX-6 (S117): deshecho, el mensaje de la barra ("3 agregados a «…»") ya no es verdad
          if (x !== false && /** @type {any} */ (x)?.ok !== false && q('.lotemsg')?.textContent === r.texto) msg('');
          return x;
        } });
    } else if (r.boton) avisar(r.texto, { accion: r.boton, fijo: true });   // S84: sin nada que deshacer, el aviso espera el botón
    o.alTerminar?.();
    pintar();
    msg(r.texto, 'ok');
    if (antes) devolverFoco(antes, que);
  };
  const agregar = () => {
    const v = combo?.valor(); if (!v) return;
    const pp = propioPanel();
    if (pp) return correr(() => pp.hacer(v, ids()));
    if (panel === 'campana') return correr(() => loteACampana(v, gente()));
    if (panel === 'propuesta' && o.propuesta) return correr(() => /** @type {any} */ (o.propuesta).agregar(v, ids()));
  };
  const b = {
    o, pintar, abrirPanel, cerrarPanel, agregar,
    opcion: (/** @type {string} */ v) => { const pp = propioPanel(); if (pp && v) return correr(() => pp.hacer(v, ids())); },
    etiquetar: (/** @type {boolean} */ poner) => { if (etiqueta) return correr(() => etiquetarLote(ids(), etiqueta, poner)); },
    excel: () => correr(() => exportarLote(gente()), { cerrar: false }),
    propia: nombre => { const p = o.propias?.[nombre]; if (p) return correr(() => p.hacer(ids()), { cerrar: false }); },
    todo: () => { o.sel.todo(); sfx('tick'); },
    mas: () => { masAbierto = !masAbierto; sfx('click'); pintar(); if (masAbierto) /** @type {HTMLElement | null} */ (q('.loteacc button'))?.focus(); },
    quitar: () => { o.sel.limpiar(); msg(''); sfx('menos'); o.foco?.()?.focus({ preventScroll: true }); },
  };
  return b;
};

let montadas = false;
/**
 * Monta la barra de los elegidos en `barra` (un elemento vacío con role="region"). Devuelve `pintar`, que la vista
 * llama cuando cambia la selección o lo que se ve.
 * @param {HTMLElement} barra @param {OpcionesBarra} o
 */
export const montarBarraLote = (barra, o) => {
  const b = crearBarra(barra, o);
  BARRAS.set(o.pre, b);
  if (!montadas) {
    montadas = true;
    acciones({
      'lote-panel': el => barraDe(el)?.abrirPanel(/** @type {any} */ (el.dataset.panel)),
      'lote-cerrar': el => { sfx('menos'); barraDe(el)?.cerrarPanel(); },
      'lote-agregar': el => barraDe(el)?.agregar(),
      'lote-opcion': el => barraDe(el)?.opcion(el.dataset.v || ''),
      'lote-etiquetar': el => barraDe(el)?.etiquetar(el.dataset.poner === '1'),
      'lote-excel': el => barraDe(el)?.excel(),
      'lote-propia': el => barraDe(el)?.propia(el.dataset.propia || ''),
      'lote-todo': el => barraDe(el)?.todo(),
      'lote-mas': el => barraDe(el)?.mas(),
      'lote-quitar': el => barraDe(el)?.quitar(),
    });
  }
  return { pintar: b.pintar, cerrarPanel: () => b.cerrarPanel() };
};
