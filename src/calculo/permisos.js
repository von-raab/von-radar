// S79: qué ve cada rol en la versión B. Es la única regla: la navegación, ⌘K, los atajos de la barra, el menú,
// la precarga, la ayuda y Kal.AI le preguntan a este módulo (por ui/permisos.js, que sabe quién entró y si se está
// en B; en el diseño clásico no se aplica).
// Es una regla de PANTALLA, no de seguridad: los datos que alimentan Estadística o Reportes los carga cualquier
// miembro (salvo los despachos desde el 2026-11-18: cargaDespachos, abajo). Lo que de verdad es solo de admin en la base (actividad, errores, guardar la configuración, usuarios) lo
// protege la RLS y la función admin-usuarios, no esto.

/** @typedef {'admin' | 'equipo' | string | null | undefined} Rol */

/**
 * Las vistas de irA que solo abre un admin: Estadística, Reportes, lo que cuelga de Más y Equipo (S81). Audiencia no:
 * desde el 2026-11-16 (decisión del usuario) la abre también el equipo.
 */
export const VISTAS_SOLO_ADMIN = Object.freeze(['est', 'rep', 'cfg', 'desp', 'audit', 'efic', 'equipo']);

/**
 * Lo que el equipo puede abrir pero no lleva en su barra: Audiencia (2026-11-16) se abre desde la plantilla de un
 * creador ("Analizar audiencia"), ⌘K o Kal.AI, y su barra sigue con lo de todos los días (S79, también en el celular).
 */
export const BARRA_SOLO_ADMIN = Object.freeze(['aud']);

/** Lo del menú que no es una vista y también es solo de admin. */
export const ZONAS_SOLO_ADMIN = Object.freeze(['preferencias', 'migracion']);

/** Los módulos de vistas/cargadores.js que solo traen vistas de admin (mas: Ajustes, Despacho, Auditoría, glosario). */
export const MODULOS_SOLO_ADMIN = Object.freeze(['est', 'rep', 'mas', 'efic', 'equipo']);

/**
 * Las entradas del menú (por id) que tiene cualquiera: el menú de sesión del equipo, en este orden. Tema, desde el
 * 2026-11-16 (decisión del usuario); Efectos de sonido y Entrada al abrir siguen siendo del admin.
 */
export const ENTRADAS_DE_SESION = Object.freeze(['bTema', 'bTutM', 'bAyudaM', 'bManualM', 'bCuenta', 'bClave', 'bSalir']);

const deAdmin = (/** @type {Rol} */ rol) => rol === 'admin';

/**
 * ¿Este rol ve la vista (o la zona del menú)? Un rol desconocido cuenta como equipo.
 * @param {string} vista una vista de irA (est, rep, cfg…) o una zona (preferencias, migracion)
 * @param {Rol} rol
 */
export const puedeVer = (vista, rol) =>
  deAdmin(rol) || !(VISTAS_SOLO_ADMIN.includes(vista) || ZONAS_SOLO_ADMIN.includes(vista));

/**
 * Adónde va de verdad quien pide la vista: a ella, o al Home si no la tiene.
 * @param {string} vista
 * @param {Rol} rol
 */
export const vistaPermitida = (vista, rol) => (puedeVer(vista, rol) ? vista : 'home');

/**
 * De una lista de vistas y acciones (las de ⌘K), las que este rol puede abrir. No cambia la lista.
 * @template {{id: string}} T
 * @param {T[]} lista
 * @param {Rol} rol
 * @returns {T[]}
 */
export const filtrarVistas = (lista, rol) => lista.filter(x => puedeVer(x.id, rol));

/**
 * De los módulos que se piden en reposo, los que le sirven a este rol.
 * @param {string[]} modulos claves de vistas/cargadores.js
 * @param {Rol} rol
 */
export const modulosPermitidos = (modulos, rol) =>
  (deAdmin(rol) ? [...modulos] : modulos.filter(m => !MODULOS_SOLO_ADMIN.includes(m)));

/**
 * ¿La barra le muestra esta sección? Lo que no puede abrir, no; y Audiencia, al equipo tampoco (BARRA_SOLO_ADMIN).
 * @param {string} vista
 * @param {Rol} rol
 */
export const enLaBarra = (vista, rol) => puedeVer(vista, rol) && (deAdmin(rol) || !BARRA_SOLO_ADMIN.includes(vista));

/**
 * ¿Esta entrada del menú (por su id) se le muestra a este rol?
 * @param {string | null | undefined} id
 * @param {Rol} rol
 */
export const entradaVisible = (id, rol) => deAdmin(rol) || ENTRADAS_DE_SESION.includes(String(id ?? ''));

/**
 * Cómo se llama el botón del menú: para el equipo es su menú de sesión.
 * @param {Rol} rol
 */
export const rotuloMenu = rol => (deAdmin(rol) ? 'Más' : 'Mi cuenta');

/**
 * ¿Kal.AI le ofrece esta pregunta? `de` dice de qué pantalla o zona trata; una que solo lleva (`ir`) a una pantalla
 * de admin se ofrece igual, sin el "Llévame ahí".
 * @param {{de?: string}} pregunta
 * @param {Rol} rol
 */
export const preguntaVisible = (pregunta, rol) => !pregunta.de || puedeVer(pregunta.de, rol);

/**
 * Los pasos del recorrido que este rol puede seguir: fuera los que llevan a una vista que no tiene.
 * @template {{ir?: string}} T
 * @param {T[]} pasos
 * @param {Rol} rol
 * @returns {T[]}
 */
export const pasosPermitidos = (pasos, rol) => pasos.filter(p => !p.ir || puedeVer(p.ir, rol));

/**
 * 2026-11-18: ¿la carga trae los despachos (nombre, RUT y comuna de quien recibe)? Solo los usa Despacho (y sus
 * conteos en Estadística y Kal.AI, que también son de admin): en B, solo para quien puede abrirla. En A (que existe solo
 * en el build de pruebas) la regla de S79 no aplica y los trae para cualquiera, como siempre. Lo decide arranque.js
 * antes de cargar; la RLS sigue dejando leer la tabla a cualquier miembro (esto es minimizar lo que baja cada
 * navegador, no seguridad).
 * @param {Rol} rol
 * @param {boolean} enB
 */
export const cargaDespachos = (rol, enB) => !enB || puedeVer('desp', rol);
