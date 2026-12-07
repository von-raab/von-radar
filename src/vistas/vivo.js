// S47, cambios en vivo: lo que cambia otro miembro en campañas, participaciones, tareas y propuestas
// aparece sin recargar. La suscripción es de datos/vivo.js; lo puro (si es ajeno, cómo se aplica, qué dice el
// aviso), de calculo/vivo.js. Acá: aplicar a las filas en memoria, rearmar el estado (como la carga fresca de
// S45), repintar la vista sin perder el lugar y avisar.
//
// - Lo propio se aplica a las filas sin repintar ni avisar: ya se ve. Salvo que traiga algo que memoria no tiene
//   (bug #8: lo hizo la misma persona en otra pestaña u otro aparato): se rearma sin aviso, y si es la propuesta
//   abierta y esta pestaña no tiene esa versión, "Hay cambios tuyos de otra pestaña o aparato · Actualizar".
// - Lo ajeno se junta un momento (varios cambios seguidos = un solo repintado y un solo aviso). Desde el 2026-11-17
//   no rearma las 6.504 personas: se aplica solo lo que cambió (adaptarVivo: el historial de las personas tocadas,
//   meta y el trabajo) y main.js repinta la vista abierta solo si muestra esas tablas (vistaAfectada).
// - Si toca lo que se está editando (la propuesta abierta en Scouting o un campo en foco en la vista de esa
//   campaña) no se pisa: "Hay cambios nuevos de otra persona · Actualizar".
// - La copia local de S45 queda al día (sin contactos ni despachos: la arma calculo/cache.js).
import { avisar, quitarAvisos } from '../ui/avisos.js';
import { YO, todasCampanas, quitarDelTrabajo } from '../app/estado.js';
import { filasActuales, avisoFilas, anotarFilas, anotarCambio, releerComoCarga, msDesdeLaCarga } from '../datos/memoria.js';
import { guardadosPendientes } from '../ui/guardado.js';
import { adaptar, adaptarVivo } from '../datos/adaptador.js';
import { COLUMNAS_CARGA } from '../datos/cargar.js';
import { guardarCopia } from '../datos/cache.js';
import { escucharCambios, dejarDeEscuchar, releerTablasVivo, leerNombresEquipo, estadoVivo, leerPiezasDe } from '../datos/vivo.js';
import { armarCopia, crearCopiaEspaciada } from '../calculo/cache.js';
import { esAjeno, aplicarCambio, pisaEdicion, quienCambio, textoAviso, resumirAvisos, columnasDeSelect,
  autorDe, campanaDe, traeAlgoNuevo, mismasFilas, personasDeCambios, TABLAS_VIVO } from '../calculo/vivo.js';
import { efectoAsignacion, textoAsignacion, recursoDe, creadorAsignado, textoCreadoresAsignados } from '../calculo/responsables.js';
import { scActual, scPropuestas, scAbrirPropuesta, scGuardarYa } from './scouting.js';
import { campanaVista } from './campana.js';
import { cargarPasos, pasosLeidos } from './alertas.js';

const JUNTAR_MS = 300;          // cuánto se esperan otros cambios antes de repintar
const AVISO_MS = 8000;          // cuánto queda a la vista el aviso informativo
export const TXT_PISADA = 'Hay cambios nuevos de otra persona';
export const TXT_PISADA_PROPIA = 'Hay cambios tuyos de otra pestaña o aparato';

/** @type {(datos: any, o?: {repintar?: boolean}) => Promise<void>} */
let aplicar = async () => {};
/** Cada cambio con su aviso; `texto` vacío: es propio (de otra pestaña u otro aparato) y no se avisa.
 * @type {{cambio: import('../calculo/vivo.js').Cambio, texto: string}[]} */
let lote = [];
/** @type {ReturnType<typeof setTimeout> | null} */
let relojLote = null;
let escuchando = false;
let hayPisada = false;
/** @type {{user_id: string, nombre: string | null}[]} */
let equipo = [];
// Los últimos avisos, uno por cambio (sin resumir): los miran los E2E, que corren junto a otros que también cambian cosas.
const HISTORIAL = [];
const anotar = t => { HISTORIAL.push(t); if (HISTORIAL.length > 50) HISTORIAL.shift(); };
// S84: los creadores que otra persona me dejó a cargo en este lote de cambios, por campaña: un solo aviso por campaña
// ("Te asignaron 3 creadores en «X»") en vez del genérico "Ana cambió los creadores de «X»".
/** @type {Map<string, number>} */
const ASIGNADOS = new Map();

/* ---------- el aviso ----------
   Los avisos breves de S44 (ui/avisos.js), con la clave 'vivo': uno a la vez (el nuevo reemplaza al anterior).
   El informativo se va solo a los AVISO_MS; el de "Hay cambios nuevos de otra persona" queda con "Actualizar"
   hasta que la persona decida, y su ✕ lo olvida. */
const ocultarAviso = () => quitarAvisos('vivo');
const mostrarAviso = (texto, conActualizar) => {
  avisar(texto, conActualizar
    ? { clave: 'vivo', fijo: true, accion: { texto: 'Actualizar', hacer: () => actualizar() }, alCerrar: () => { hayPisada = false; } }
    : { clave: 'vivo', duracion: AVISO_MS });
};

/* ---------- lo que se está editando ---------- */
// La campaña de la vista, solo si hay un campo de esa vista en foco (por ejemplo, el estado de un creador).
// Un campo de solo lectura o desactivado (el link de "Compartir revisión con el cliente", que queda elegido al crearlo)
// no se está editando: un cambio en vivo se repinta al tiro (falla 42 de la CI de v5).
/** @param {any} a */
const editable = a => !!a?.matches?.('input, textarea, select, [contenteditable="true"]') && !a.readOnly && !a.disabled;
const campanaEnEdicion = () => {
  const a = document.activeElement;
  return a && a.closest?.('#vCampana') && editable(a) ? campanaVista() : null;
};
const edicion = () => ({ propuesta: scActual()?.id ?? null, campana: campanaEnEdicion() });

/* ---------- la copia local (S45) ----------
   S106 (R9): como mucho cada 60 s y cuando el navegador queda libre, no 1 s después de cada cambio (el clon de ~6 MB
   trababa la escritura); al ocultar la pestaña o salir de la página, al tiro (calculo/cache.js, crearCopiaEspaciada). */
const enReposo = f => (typeof requestIdleCallback === 'function'
  ? requestIdleCallback(() => f(), { timeout: 10_000 }) : setTimeout(f, 0));
const copiaLocal = crearCopiaEspaciada({
  escribir: () => {
    const filas = filasActuales();
    if (filas && YO.id) guardarCopia(armarCopia(filas, YO.id, Date.now()));
  },
  programar: (f, ms) => setTimeout(f, ms), cancelar: id => clearTimeout(id), enReposo,
});
const guardarCopiaPronto = () => copiaLocal.pronto();

/* ---------- los nombres ---------- */
// Primero en las filas (al día con lo propio, que no repinta), después en lo que se ve.
const enFilas = (tabla, id) => (filasActuales()?.[tabla] || []).find(f => String(f.id) === String(id))?.nombre || null;
const nombres = {
  campana: id => enFilas('campanas', id) || todasCampanas().find(c => String(c.id) === String(id))?.nombre || null,
  propuesta: id => scPropuestas().find(x => String(x.id) === String(id))?.nombre || null,
};
const quien = cambio => quienCambio(cambio, equipo);

/* ---------- aplicar ---------- */
// Con un campo en foco (escribiendo en un buscador, eligiendo en un select…) no se repinta: se pierde lo que se
// está haciendo. Los datos quedan al día igual y la vista se repinta al salir del campo.
const escribiendo = () => {
  const a = document.activeElement;
  return !!a && a !== document.body && editable(a);
};
/** @typedef {{tablas: string[], ids: Set<string>}} Alcance lo que cambió: las tablas y las personas tocadas */
/** Lo que queda por repintar al salir del campo: nada (null), todo ('todo') o lo de estas tablas y personas.
 * @type {null | 'todo' | Alcance} */
let alSalir = null;
let apretando = false;   // hay un botón del mouse o un dedo apretado (pointerdown sin su pointerup todavía)
/** @param {null | 'todo' | Alcance} a @param {Alcance | null} b */
const juntarAlcance = (a, b) => (a === 'todo' || !b ? 'todo' : !a ? b
  : { tablas: [...new Set([...a.tablas, ...b.tablas])], ids: new Set([...a.ids, ...b.ids]) });
const repintarAlSalir = () => {
  if (!alSalir || !escuchando) return;
  if (escribiendo()) return;
  const alcance = alSalir;
  alSalir = null;
  rearmar(true, alcance === 'todo' ? null : alcance);
};
// Mientras se aprieta (un clic, un arrastre del tablero) no se repinta: se repinta al soltar. Repintar entre el
// mousedown y el mouseup reemplazaba el botón y el clic se perdía (E2E s88 88.2, "Agregar" de "¿Qué sigue?" al salir
// del campo), o soltaba la tarjeta que se estaba arrastrando (s93 93.1). El click llega en el mismo evento que el
// pointerup: el setTimeout lo deja pasar primero.
const alSalirDelCampo = () => { if (!apretando) setTimeout(repintarAlSalir, 0); };
const alSoltar = () => {
  if (!apretando) return;
  apretando = false;
  if (alSalir) setTimeout(repintarAlSalir, 0);
};
// Sin `alcance`, se rearma todo desde las filas (la relectura de bug #17, "Actualizar", una asignación de S81); con
// él, solo lo que cambió (adaptarVivo) y la vista se repinta solo si lo muestra (main.js, vistaAfectada).
/** @param {boolean} repintar @param {Alcance | null} [alcance] */
const rearmar = async (repintar, alcance = null) => {
  // S62: primero lo propio que se está guardando, que deja sus filas al día (datos/trabajo.js): si se rearmara antes,
  // lo recién editado volvería al valor viejo.
  await guardadosPendientes();
  const filas = /** @type {any} */ (filasActuales());
  if (!filas) return;
  const ahora = repintar && !escribiendo() && !apretando;
  if (repintar && !ahora) alSalir = juntarAlcance(alSalir, alcance);
  await aplicar(alcance ? adaptarVivo(filas, alcance) : adaptar(filas), { repintar: ahora });
};

// Bug #8: si esta pestaña ya tiene esa versión de la propuesta abierta, el cambio era el eco de su propio guardado
// (llegó antes que la respuesta): no hay nada nuevo que ofrecer.
const yaLaTiene = (x, cambio) => x?.version != null && cambio.nueva?.version != null
  && Number(x.version) >= Number(cambio.nueva.version);
const procesarLote = async () => {
  relojLote = null;
  const cambios = lote;
  lote = [];
  if (!cambios.length || !escuchando) return;
  // Lo que esta pestaña está guardando deja al día sus filas y la propuesta abierta: se espera antes de decidir.
  await guardadosPendientes();
  if (!escuchando) return;
  const ed = edicion();
  // Lo propio de otra pestaña (sin texto) no pide "Actualizar", salvo la propuesta abierta si esta pestaña no la tiene:
  // el rearmado no la toca y el autoguardado chocaría. Una campaña con un campo en foco se repinta al salir del campo.
  // La propuesta abierta, de quien sea, pide "Actualizar" solo si trae una versión que esta pestaña no tiene: el alta
  // de otra persona que llega por el canal después de abrirla (la releída al asignarla ya la trajo) no es una pisada,
  // y si lo fuera, "Actualizar" no traería nada y el cambio de verdad que llegue después se confundiría con ella.
  const pisadas = cambios.filter(({ cambio, texto }) => pisaEdicion(cambio, ed)
    && (cambio.tabla === 'propuestas' ? !yaLaTiene(scActual(), cambio) : !!texto));
  // Lo que otra persona borró sale de las listas (salvo la propuesta abierta: se avisa y se decide al actualizar).
  cambios.forEach(({ cambio: c }) => {
    if (c.tipo !== 'DELETE' || (c.tabla !== 'campanas' && c.tabla !== 'propuestas')) return;
    const id = c.vieja?.id;
    if (c.tabla === 'propuestas' && String(id) === String(ed.propuesta)) return;
    quitarDelTrabajo(c.tabla, id);
    if (c.tabla === 'propuestas') {
      const l = scPropuestas(), i = l.findIndex(x => String(x.id) === String(id));
      if (i >= 0) l.splice(i, 1);
    }
  });
  const delTrabajo = cambios.map(x => x.cambio).filter(c => c.tabla !== 'campana_pasos');
  if (delTrabajo.length) {
    const alcance = { tablas: [...new Set(delTrabajo.map(c => c.tabla))],
      ids: personasDeCambios(delTrabajo, filasActuales()?.campana_creadores) };
    // Si hay un campo de la campaña en foco, no se repinta (se perdería lo que se está eligiendo).
    await rearmar(!pisadas.some(({ cambio }) => campanaDe(cambio) != null && String(campanaDe(cambio)) === String(ed.campana)),
      alcance);
    guardarCopiaPronto();
  }
  if (cambios.some(({ cambio }) => cambio.tabla === 'campana_pasos')) cargarPasos();
  const textos = cambios.map(x => x.texto).filter(Boolean);
  if (pisadas.length) { hayPisada = true; mostrarAviso(pisadas.some(x => x.texto) ? TXT_PISADA : TXT_PISADA_PROPIA, true); }
  else if (!hayPisada && textos.length) mostrarAviso(resumirAvisos(textos), false);
  avisarAsignados();
};
/** S84: "Te asignaron 3 creadores en «X»", uno por campaña (S92 lo suma a la bandeja). */
const avisarAsignados = () => {
  const lista = [...ASIGNADOS];
  ASIGNADOS.clear();
  lista.forEach(([cid, n]) => {
    const texto = textoCreadoresAsignados(n, nombres.campana(cid));
    anotar(texto);
    avisar(texto, { clave: `asignados:${cid}`, duracion: AVISO_MS });
  });
};

/* ---------- releer (bug #17) ----------
   Al quedar suscrito (la primera vez y al volver tras un corte) se releen las tablas en vivo: lo que cambió entre la
   lectura de la carga y la suscripción no llega por el canal. Se relee como una carga más (datos/memoria.js,
   releerComoCarga: lo propio y lo que llega en vivo mientras tanto no se pierde, y si la carga real termina después,
   no lo pisa) y se deja en las filas que haya al terminar, que pueden ser otras si mientras tanto terminó la carga
   real. Devuelve si trajo algo distinto de lo que había. Lanza si falla. */
const TABLAS_RELEER = TABLAS_VIVO.filter(t => t !== 'campana_pasos');
const releerVivo = async () => {
  const releidas = await releerComoCarga(TABLAS_RELEER, releerTablasVivo);
  const filas = filasActuales();
  if (!filas) return false;
  const distinto = Object.keys(releidas).some(t => !mismasFilas(filas[t], releidas[t]));
  Object.assign(filas, releidas);
  return distinto;
};

/* ---------- S81: responsables ----------
   Cuando a esta persona la asignan a una campaña o propuesta que no veía, ese recurso y lo que cuelga no están en
   memoria (la RLS no se los daba): se releen las tablas en vivo y las piezas de esa campaña, y se avisa "Te
   asignaron a «X»". Si la quitan, lo mismo al revés: lo que ya no ve sale con la relectura. Que cambie la lista de
   algo que ya ve solo repinta (el bloque "Responsables"). Lo propio ya está en memoria (datos/responsables.js). */
const nombreRecurso = r => {
  if (!r) return null;
  const tabla = r.tipo === 'campana' ? 'campanas' : 'propuestas';
  return (filasActuales()?.[tabla] || []).find(f => String(f.id) === String(r.id))?.nombre || nombres[r.tipo](r.id);
};
const alCambioResponsables = async cambio => {
  const filas = filasActuales();
  if (!filas) return;
  const efecto = efectoAsignacion(cambio, YO.id, filas.responsables);
  const fila = cambio.tipo === 'DELETE'
    ? (filas.responsables || []).find(f => String(f.id) === String(cambio.vieja?.id)) : cambio.nueva;
  const recurso = recursoDe(fila);
  const antes = nombreRecurso(recurso);     // antes de releer: si la quitaron, después ya no está
  const columnas = columnasDeSelect(COLUMNAS_CARGA.responsables);
  filas.responsables = aplicarCambio(filas.responsables, cambio, columnas);
  anotarCambio(cambio, columnas);   // bug #17: si corre la carga real, que no lo pise
  if (efecto === 'nada') return;
  if (efecto === 'propio') { guardarCopiaPronto(); return; }
  const meToca = efecto === 'asignado' || efecto === 'quitado';
  if (meToca) {
    try {
      await releerVivo();
      // las piezas de la campaña, juntas con las de memoria (y con las de una carga que esté corriendo)
      if (efecto === 'asignado' && recurso?.tipo === 'campana') anotarFilas('piezas', await leerPiezasDe(String(recurso.id)));
    } catch { /* sin red todavía: lo trae la próxima reconexión o la próxima carga */ }
    if (!escuchando) return;
    cargarPasos();
  }
  // A quien asignan o quitan se le releyeron las tablas (y las piezas): se rearma todo. Si no, cambió solo la lista.
  await rearmar(true, meToca ? null : { tablas: ['responsables'], ids: new Set() });
  guardarCopiaPronto();
  if (!meToca || !recurso) return;
  const texto = textoAsignacion(efecto, recurso.tipo, antes || nombreRecurso(recurso));
  anotar(texto);
  avisar(texto, { clave: 'asignacion', duracion: AVISO_MS });
};

const alCambio = cambio => {
  if (!escuchando) return;
  if (cambio.tabla === 'responsables') { void alCambioResponsables(cambio); return; }
  const filas = filasActuales();
  if (cambio.tabla === 'campana_pasos') {
    if (esAjeno(cambio, YO.id, pasosLeidos())) encolar(cambio);
    return;
  }
  if (!filas) return;
  const columnas = columnasDeSelect(COLUMNAS_CARGA[cambio.tabla]);
  const ajeno = esAjeno(cambio, YO.id, filas[cambio.tabla]);
  // Bug #8: lo propio que trae algo que memoria no tiene viene de otra pestaña u otro aparato (el eco de un guardado
  // de esta pestaña ya está en memoria con su versión): se rearma igual que lo ajeno, pero sin aviso.
  const deOtraPestana = !ajeno && traeAlgoNuevo(cambio, filas[cambio.tabla], columnas);
  // S84: si otra persona me dejó a cargo de un creador, el aviso es ese (se juntan por campaña al procesar el lote)
  const antes = cambio.tabla === 'campana_creadores' ? (filas.campana_creadores || []).find(f =>
    f.campana_id === cambio.nueva?.campana_id && f.persona_id === cambio.nueva?.persona_id) : null;
  const meAsignaron = creadorAsignado(cambio, YO.id, antes);
  if (meAsignaron) ASIGNADOS.set(String(cambio.nueva.campana_id), (ASIGNADOS.get(String(cambio.nueva.campana_id)) || 0) + 1);
  const texto = ajeno && !meAsignaron ? textoAviso(cambio, quien(cambio), nombres) : '';
  filas[cambio.tabla] = aplicarCambio(filas[cambio.tabla], cambio, columnas);
  anotarCambio(cambio, columnas);   // bug #17: si corre una carga completa (pudo leer la tabla antes), que no lo pise
  if (ajeno || deOtraPestana || meAsignaron) encolar(cambio, texto);
  else guardarCopiaPronto();
};
const encolar = (cambio, texto = textoAviso(cambio, quien(cambio), nombres)) => {
  lote.push({ cambio, texto });
  if (!relojLote) relojLote = setTimeout(procesarLote, JUNTAR_MS);
  if (!texto) return;   // propio, de otra pestaña: sin aviso
  // Alguien que no está en la lista (entró después): se vuelve a leer, sin esperar.
  const autor = autorDe(cambio.nueva, cambio.tipo);
  if (autor && !equipo.some(m => m.user_id === autor)) leerNombresEquipo().then(l => { if (l.length) equipo = l; });
  anotar(texto);
};

// Al quedar suscrito (la primera vez o después de un corte): lo que cambió mientras tanto se relee entero (sin
// aviso) y, si trajo algo, se rearma (bug #17). S115 (CAR-6): la primera vez, si la carga completa terminó hace menos
// de RECIEN_MS, no: traería lo mismo que acaba de llegar (siete pedidos de más al abrir).
const RECIEN_MS = 2000;
/** @param {{primera?: boolean}} [o] */
const alVolver = async ({ primera = false } = {}) => {
  if (!filasActuales() || !escuchando) return;
  if (!(primera && msDesdeLaCarga() < RECIEN_MS)) {
    try {
      const distinto = await releerVivo();
      if (!escuchando) return;
      if (distinto) { await rearmar(true); guardarCopiaPronto(); }
    } catch { /* sin red todavía: lo trae la próxima reconexión o la próxima carga */ }
  }
  cargarPasos();
};

// "Actualizar": la propuesta abierta toma lo de la base (lo que no se guardó se descarta, como en "Recargar la
// propuesta") y la vista se vuelve a pintar.
const actualizar = async () => {
  hayPisada = false;
  ocultarAviso();
  const x = scActual(), filas = filasActuales();
  if (x?.id != null && filas) {
    // Lo que estaba por guardarse sale primero con la versión vieja: la base lo rechaza (no pisa lo del otro).
    await scGuardarYa();
    const fresca = (filas.propuestas || []).find(f => String(f.id) === String(x.id));
    if (fresca) { Object.assign(x, { ...fresca }, { _conflicto: false }); scAbrirPropuesta(x); }
  }
  /** @type {HTMLElement | null} */ (document.activeElement)?.blur?.();
  await rearmar(true);
};

/* ---------- abrir y cerrar ---------- */
const empezar = () => {
  if (escuchando || !YO.id || !filasActuales()) return;
  escuchando = true;
  leerNombresEquipo().then(l => { equipo = l; });
  escucharCambios({ alCambio, alVolver });
};
const parar = () => {
  if (!escuchando) return;
  escuchando = false;
  dejarDeEscuchar();
  lote = [];
  hayPisada = false;
  alSalir = null;
  if (relojLote) { clearTimeout(relojLote); relojLote = null; }
  ocultarAviso();
  quitarAvisos('asignacion');
};
/** Abre la suscripción (al arrancar y al volver a una página guardada por el navegador). */
export const sincronizarVivo = () => empezar();
/** Cómo está la suscripción: 'cerrado', 'conectando', 'suscrito' o 'cortado' (lo usan los E2E). */
export const suscripcionVivo = () => estadoVivo();
/** Los últimos avisos, uno por cambio ajeno (lo usan los E2E). */
export const avisosRecientes = () => [...HISTORIAL];
/** Si hay un cambio esperando "Actualizar" (lo usan los E2E). */
export const vivoPendiente = () => hayPisada;

/**
 * Se llama una vez desde main.js. `aplicarDatos` reemplaza el estado por dentro y repinta (el mismo camino que la
 * carga fresca de S45).
 * @param {(datos: any, o?: {repintar?: boolean}) => Promise<void>} aplicarDatos
 */
export const montarVivo = aplicarDatos => {
  aplicar = aplicarDatos;
  // S62: un guardado propio dejó las filas al día; la copia local también.
  avisoFilas(() => { guardarCopiaPronto(); });
  document.addEventListener('focusout', alSalirDelCampo);
  document.addEventListener('pointerdown', () => { apretando = true; }, true);
  document.addEventListener('pointerup', alSoltar, true);
  document.addEventListener('pointercancel', alSoltar, true);
  window.addEventListener('blur', alSoltar);   // se soltó fuera de la ventana: que no quede apretado para siempre
  window.addEventListener('pagehide', parar);
  // S106 (R9): lo pendiente de la copia local se escribe al ocultar la pestaña o salir de la página
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') copiaLocal.ya(); });
  window.addEventListener('pagehide', () => copiaLocal.ya());
  window.addEventListener('pageshow', e => { if (e.persisted) sincronizarVivo(); });
  sincronizarVivo();
};
