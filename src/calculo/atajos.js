// S90 · El registro único de los atajos de teclado de la app. Antes estaban repartidos (app/tema-y-barra.js, que se
// llamaba diseno.js, ui/ayuda.js, ui/seleccion.js, vistas/recordatorios.js) y la tabla de "?" iba escrita a mano en index.html; ahora todo sale de
// ATAJOS: la hoja de "?", los tooltips, la columna de ⌘K y el único `keydown` (ui/atajos.js).
//
// Reglas (NN/g y WCAG 2.1.4): atajos solo para lo frecuente; nada sobre los del navegador (Ctrl/⌘ S, P, R, W, T, L, N);
// los de una sola tecla nunca dentro de un campo, se pueden apagar ("Atajos de una sola tecla") y no corren con un
// diálogo encima. "G luego D" es una secuencia, como en Linear: la G espera 1,5 s a la segunda tecla.
//
// Lo puro: sin DOM. `escribiendo` recibe el destino del evento y solo usa su `closest`.

/** @typedef {'global' | 'lista' | 'ficha'} AmbitoAtajo */
/**
 * @typedef {object} Atajo
 * @property {string} id
 * @property {string[]} teclas cada paso de la secuencia; en un paso, `Mod` es Ctrl o ⌘ (`Mod+K`), `Esc` es Escape
 * @property {string} texto lo que hace, para la hoja de "?"
 * @property {string} corto el nombre del botón o el comando, para el tooltip ("Buscar (⌘ K)")
 * @property {AmbitoAtajo} ambito dónde vale
 * @property {boolean} unaTecla sin Ctrl/⌘: no corre en un campo, con un diálogo encima ni con el interruptor apagado
 * @property {boolean} [propio] su `keydown` vive en otro lado (Deshacer en ui/avisos.js, Esc en cada capa)
 */
/** @typedef {{key: string, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean, shiftKey?: boolean}} Tecla */

/** Los ámbitos, en el orden de la hoja. */
export const AMBITOS = /** @type {const} */ (['global', 'lista', 'ficha']);
const TITULOS = { global: 'En todo el Radar', lista: 'En una lista', ficha: 'En una ficha' };

/** Cuánto espera la G a la segunda tecla (ms). */
export const ESPERA_SECUENCIA = 1500;

/** @type {readonly Atajo[]} */
export const ATAJOS = Object.freeze([
  { id: 'buscar', teclas: ['Mod+K'], corto: 'Buscar', ambito: 'global', unaTecla: false,
    texto: 'Buscar en todo el Radar: creadores, campañas, propuestas y vistas' },
  { id: 'buscador', teclas: ['/'], corto: 'Buscador de Creadores', ambito: 'global', unaTecla: true,
    texto: 'Ir al buscador de Creadores' },
  { id: 'ir-midia', teclas: ['G', 'D'], corto: 'Mi día', ambito: 'global', unaTecla: true, texto: 'Ir a Mi día' },
  { id: 'ir-home', teclas: ['G', 'H'], corto: 'Home', ambito: 'global', unaTecla: true, texto: 'Ir al Home' },
  { id: 'ir-campanas', teclas: ['G', 'C'], corto: 'Campañas', ambito: 'global', unaTecla: true, texto: 'Ir a Campañas' },
  { id: 'ir-scouting', teclas: ['G', 'S'], corto: 'Scouting', ambito: 'global', unaTecla: true, texto: 'Ir a Scouting' },
  // S92: la bandeja de avisos (la campana de la barra)
  { id: 'ir-bandeja', teclas: ['G', 'B'], corto: 'Avisos', ambito: 'global', unaTecla: true, texto: 'Abrir tus avisos' },
  { id: 'menu', teclas: ['Mod+\\'], corto: 'Menú', ambito: 'global', unaTecla: false, texto: 'Ocultar o mostrar el menú' },
  { id: 'deshacer', teclas: ['Mod+Z'], corto: 'Deshacer', ambito: 'global', unaTecla: false, propio: true,
    texto: 'Deshacer lo último que hiciste en esta sesión, aunque su aviso ya se haya ido. También con la flecha junto al buscador' },
  { id: 'ayuda', teclas: ['?'], corto: 'Atajos y ayuda', ambito: 'global', unaTecla: true,
    texto: 'Esta ayuda, con los atajos y el manual' },
  { id: 'cerrar', teclas: ['Esc'], corto: 'Cerrar', ambito: 'global', unaTecla: false, propio: true,
    texto: 'Cerrar lo que esté abierto' },
  { id: 'elegir', teclas: ['X'], corto: 'Elegir', ambito: 'lista', unaTecla: true,
    texto: 'Elegir o soltar el creador donde está el cursor' },
  { id: 'rango', teclas: ['Shift+clic'], corto: 'Elegir desde la última', ambito: 'lista', unaTecla: false,
    texto: 'Elegir todos desde la última casilla que marcaste' },
  { id: 'todo', teclas: ['Mod+A'], corto: 'Elegir todos', ambito: 'lista', unaTecla: false,
    texto: 'Con el cursor en la lista: elegir todos los del filtro, no solo los de esta página' },
  { id: 'quitar-seleccion', teclas: ['Esc'], corto: 'Quitar la selección', ambito: 'lista', unaTecla: false,
    texto: 'Con el cursor en la lista: quitar la selección' },
  { id: 'nota', teclas: ['N'], corto: 'Nota nueva', ambito: 'ficha', unaTecla: true,
    texto: 'Escribir una nota en el Historial' },
  { id: 'recordar', teclas: ['H'], corto: 'Recordarme', ambito: 'ficha', unaTecla: true,
    texto: 'Recordarme sobre lo que tienes abierto' },
  // S91: la estrella de la ficha abierta
  { id: 'favorito', teclas: ['S'], corto: 'Agregar a favoritos', ambito: 'ficha', unaTecla: true,
    texto: 'Agregar a favoritos o quitar lo que tienes abierto' },
]);

const POR_ID = new Map(ATAJOS.map(a => [a.id, a]));
/** @param {string} id @returns {Atajo | undefined} */
export const atajo = id => POR_ID.get(id);

/** Las partes de un paso: `Mod+K` → {mod: true, tecla: 'K'}. @param {string} paso */
const partes = paso => {
  const p = paso.split('+');
  const tecla = p.pop() || '+';
  return { mod: p.includes('Mod'), shift: p.includes('Shift'), tecla, raton: tecla === 'clic' };
};

/**
 * "⌘ K" en un Mac, "Ctrl K" en lo demás; "G luego D"; "Shift + clic". `tecla` envuelve cada una (ya con ⌘ o Ctrl):
 * la hoja de atajos las pone en <kbd>.
 * @param {Atajo} a @param {boolean} esMac @param {(x: string) => string} [tecla]
 */
export const textoAtajo = (a, esMac, tecla = x => x) => a.teclas.map(paso => {
  const { raton } = partes(paso);
  return paso.split('+').map(x => tecla(x === 'Mod' ? (esMac ? '⌘' : 'Ctrl') : x)).join(raton ? ' + ' : ' ');
}).join(' luego ');

/**
 * Para `aria-keyshortcuts`: "Control+K Meta+K", "H", "Escape". Una secuencia o un clic no se pueden decir ahí: "".
 * @param {Atajo} a
 */
export const ariaAtajo = a => {
  if (a.teclas.length !== 1) return '';
  const { mod, tecla, raton } = partes(a.teclas[0]);
  if (raton) return '';
  const k = tecla === 'Esc' ? 'Escape' : tecla;
  return mod ? `Control+${k} Meta+${k}` : k;
};

/** @param {string} k */
const norm = k => (k === 'Esc' ? 'escape' : String(k).toLowerCase());

/**
 * ¿La tecla es este atajo? Solo los de un paso (una secuencia la lleva `secuencia`). Ctrl o ⌘ valen en cualquier
 * sistema, como siempre en el Radar. Con Ctrl/⌘ no puede haber Shift ni Alt; sin ellos, Shift da igual (? y / lo
 * piden en muchos teclados) y Alt no.
 * @param {Tecla} e @param {Atajo} a
 */
export const coincide = (e, a) => {
  if (a.teclas.length !== 1) return false;
  const { mod, tecla, raton } = partes(a.teclas[0]);
  if (raton || e.altKey) return false;
  const conMod = !!(e.ctrlKey || e.metaKey);
  if (conMod !== mod || (mod && e.shiftKey)) return false;
  return norm(e.key) === norm(tecla);
};

const NO_TEXTO = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);
const CAMPOS = 'textarea, select, [contenteditable]:not([contenteditable="false"]), [role="combobox"]';
/**
 * El criterio único de "estás escribiendo": un input de texto, un textarea, un select, algo editable o un combobox.
 * Una casilla o un botón no lo son (X sobre una casilla elige).
 * @param {unknown} destino el `target` del evento
 */
export const escribiendo = destino => {
  const d = /** @type {{closest?: (s: string) => any}} */ (destino);
  if (!d || typeof d.closest !== 'function') return false;
  if (d.closest(CAMPOS)) return true;
  const i = d.closest('input');
  return !!i && !NO_TEXTO.has(String(i.type || 'text').toLowerCase());
};

const SECUENCIAS = ATAJOS.filter(a => a.teclas.length > 1);
/**
 * El estado de "G luego…": `tecla(e, ahora)` devuelve 'espera' con la G, el id del atajo con la segunda tecla a tiempo,
 * o null (y la secuencia se corta). `cortar()` la deja en cero.
 * @param {number} [espera]
 */
export const secuencia = (espera = ESPERA_SECUENCIA) => {
  /** @type {{primera: string, desde: number} | null} */ let pendiente = null;
  return {
    /** @param {Tecla} e @param {number} ahora @returns {string | null} */
    tecla: (e, ahora) => {
      if (e.ctrlKey || e.metaKey || e.altKey) { pendiente = null; return null; }
      const k = norm(e.key);
      if (pendiente && ahora - pendiente.desde < espera) {
        const p = pendiente;
        pendiente = null;
        const a = SECUENCIAS.find(s => norm(s.teclas[0]) === p.primera && norm(s.teclas[1]) === k);
        if (a) return a.id;
      }
      pendiente = null;
      if (SECUENCIAS.some(s => norm(s.teclas[0]) === k)) { pendiente = { primera: k, desde: ahora }; return 'espera'; }
      return null;
    },
    cortar: () => { pendiente = null; },
  };
};

const DEL_RADAR = ATAJOS.filter(a => a.ambito !== 'lista' && !a.propio && a.teclas.length === 1);
const MODIFICADORES = new Set(['shift', 'control', 'meta', 'alt', 'altgraph', 'capslock']);

/**
 * El criterio único del `keydown` de todo el Radar (ui/atajos.js): qué atajo es esta tecla. Los de una lista (X, Esc,
 * Ctrl/⌘ A) los resuelve la lista (ui/seleccion.js, con `teclaSeleccion`); Deshacer y Esc, los suyos.
 * @param {Tecla} e
 * @param {{enCampo: boolean, unaTecla: boolean, conDialogo: boolean, ahora: number,
 *   sec: ReturnType<typeof secuencia>}} o
 * @returns {string | null} el id, 'espera' (la G de una secuencia) o null
 */
export const resolverTecla = (e, { enCampo, unaTecla, conDialogo, ahora, sec }) => {
  if (MODIFICADORES.has(norm(e.key))) return null;   // Shift solo (para la G mayúscula) no corta nada
  if (e.ctrlKey || e.metaKey || e.altKey || norm(e.key) === 'escape') {
    sec.cortar();
    return DEL_RADAR.find(a => !a.unaTecla && coincide(e, a))?.id ?? null;
  }
  if (!unaTecla || enCampo || conDialogo) { sec.cortar(); return null; }
  const s = sec.tecla(e, ahora);
  if (s) return s;
  return DEL_RADAR.find(a => a.unaTecla && coincide(e, a))?.id ?? null;
};

/**
 * La hoja de "?": los atajos por ámbito, en el orden de AMBITOS.
 * @param {readonly Atajo[]} lista
 * @returns {{ambito: AmbitoAtajo, titulo: string, atajos: Atajo[]}[]}
 */
export const agruparAtajos = lista => AMBITOS.map(ambito =>
  ({ ambito, titulo: TITULOS[ambito], atajos: lista.filter(a => a.ambito === ambito) }));
