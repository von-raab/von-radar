// S53 · Enlaces públicos (docs/historia/PRD-v3-tipo-lefty.md §2 fila 0). Lógica pura: la ruta /p/<ruta>/<token> que abre
// publico.html, el link que se comparte desde el Radar y cómo se lee lo que responde la RPC pública
// (enlace_publico_estado). Sin DOM ni red: lo usan src/publico/ y src/ui/enlace-publico.js.

/** Por cada tipo de enlace (como lo guarda la base, enlaces_publicos.tipo), el tramo de su URL: el formulario va
 * corto (/p/form/…), como lo pide el PRD. */
export const RUTA_DE_TIPO = Object.freeze({ lista: 'lista', formulario: 'form', reporte: 'reporte', revision: 'revision' });

const TIPO_DE_RUTA = Object.freeze(Object.fromEntries(Object.entries(RUTA_DE_TIPO).map(([t, r]) => [r, t])));

/**
 * ¿Tiene la forma de un token? 32 bytes en base64url sin relleno = 43 caracteres de [A-Za-z0-9_-].
 * @param {unknown} token @returns {boolean}
 */
export const esTokenValido = token => typeof token === 'string' && /^[A-Za-z0-9_-]{43}$/.test(token);

/**
 * El tipo (el de la base) y el token de una ruta pública, o null si no es una.
 * @param {string} ruta el pathname, por ejemplo '/p/lista/<token>'
 * @returns {{tipo: string, token: string} | null}
 */
export const leerRutaPublica = ruta => {
  const m = /^\/p\/([a-z]+)\/([^/]+)\/?$/.exec(String(ruta || ''));
  if (!m || !Object.hasOwn(TIPO_DE_RUTA, m[1]) || !esTokenValido(m[2])) return null;
  return { tipo: TIPO_DE_RUTA[m[1]], token: m[2] };
};

/**
 * El link que se comparte.
 * @param {string} origen por ejemplo 'https://von-radar.vercel.app' (con o sin / al final)
 * @param {string} tipo una clave de RUTA_DE_TIPO @param {string} token
 * @returns {string}
 */
export const urlEnlace = (origen, tipo, token) => {
  if (!Object.hasOwn(RUTA_DE_TIPO, tipo)) throw new Error(`tipo de enlace desconocido: ${tipo}`);
  return `${String(origen).replace(/\/+$/, '')}/p/${RUTA_DE_TIPO[tipo]}/${token}`;
};

/** Los motivos de "no válido" que la página explica aparte; cualquier otro es "no_valido". */
const MOTIVOS = new Set(['vencido', 'revocado', 'agotado']);

/**
 * Lo que la página pública muestra según la respuesta de enlace_publico_estado.
 * @param {{tipo?: string, valido?: unknown, vence?: string|null, motivo?: string|null} | null | undefined} r
 * @returns {{estado: 'valido'|'vencido'|'revocado'|'agotado'|'no_valido', tipo?: string, vence?: string|null}}
 */
export const estadoPublico = r => {
  if (r && r.valido === true) return { estado: 'valido', tipo: r.tipo, vence: r.vence ?? null };
  const motivo = r?.motivo;
  return { estado: typeof motivo === 'string' && MOTIVOS.has(motivo) ? /** @type {'vencido'|'revocado'|'agotado'} */ (motivo) : 'no_valido' };
};

// El día de calendario de un instante en la hora local de quien mira, contado en días desde 1970 (sin horas ni
// cambios de hora: la fecha local se lleva a UTC).
/** @param {number} ms */
const diaLocal = ms => { const d = new Date(ms); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000; };

/**
 * "Vence en 30 días", "Vence mañana", "Vence hoy", "Venció" o "Desactivado". Cuenta días de calendario en la hora
 * local, hasta el último momento en que el enlace sirve: uno que vence a las 00:00 del 21 "vence hoy" todo el 20 y
 * "mañana" todo el 19 (antes se redondeaban bloques de 24 horas y el 20 a las 10:00 decía "mañana"). Un enlace
 * recién creado de 30 días dice 30.
 * @param {string|null|undefined} vence fecha ISO @param {Date} ahora
 * @param {{revocado?: boolean}} [opciones]
 * @returns {string}
 */
export const venceTexto = (vence, ahora, { revocado = false } = {}) => {
  if (revocado) return 'Desactivado';
  const t = vence ? Date.parse(vence) : NaN;
  if (Number.isNaN(t)) return '';
  if (t <= ahora.getTime()) return 'Venció';
  const dias = diaLocal(t - 1) - diaLocal(ahora.getTime());
  return dias === 0 ? 'Vence hoy' : dias === 1 ? 'Vence mañana' : `Vence en ${dias} días`;
};

/** S77: un enlace activo al que le queda menos que esto se marca "Vence pronto" (3 días). */
export const VENCE_PRONTO_MS = 3 * 86400000;

/**
 * Los enlaces de un recurso tal como los lista el componente "Copiar enlace" (ui/enlace-publico.js): los activos
 * primero (con cuánto les queda) y después los que ya no sirven, con el porqué. Dentro de cada grupo, el orden
 * que traen (el más nuevo primero).
 * @param {Array<{id: number, tipo?: string, expira_en: string, revocado_en: string|null, usos: number, max_usos: number|null, created_at: string, created_by?: string|null}> | null | undefined} enlaces
 * @param {Date} ahora
 * @returns {Array<{id: number, activo: boolean, estado: string, creado: string, pronto: boolean, creadoPor: string|null}>}
 */
export const filasEnlaces = (enlaces, ahora) => {
  const filas = (enlaces || []).map(e => {
    const vencido = Date.parse(e.expira_en) <= ahora.getTime();
    const agotado = e.max_usos != null && e.usos >= e.max_usos;
    const activo = !e.revocado_en && !vencido && !agotado;
    const estado = e.revocado_en ? 'Desactivado' : vencido ? 'Venció' : agotado ? 'Ya se usó' : venceTexto(e.expira_en, ahora);
    // S77: activo y con menos de 3 días: "Vence pronto" con "Renovar". El formulario no: vence con la campaña y
    // renovar_enlace no lo acepta.
    const pronto = activo && e.tipo !== 'formulario' && Date.parse(e.expira_en) - ahora.getTime() < VENCE_PRONTO_MS;
    return { id: e.id, activo, estado, creado: e.created_at, pronto, creadoPor: e.created_by ?? null };
  });
  return [...filas.filter(f => f.activo), ...filas.filter(f => !f.activo)];
};

/**
 * ¿Se le ofrecen "Renovar" y "Revocar" a quien entró? La base los deja solo a quien creó el enlace o a un admin
 * (renovar_enlace y la RLS de enlaces_publicos); desde S81 el responsable de una propuesta no suele ser su creador.
 * Sin saber quién entró (sin id), se ofrecen y decide la base: sus avisos de permiso quedan de respaldo.
 * @param {{creadoPor: string|null}} fila la de filasEnlaces
 * @param {{rol?: string, id?: string} | null | undefined} yo quien usa el Radar (datos/memoria.js, miembroActual)
 */
export const puedeGestionarEnlace = (fila, yo) =>
  !yo?.id || yo.rol === 'admin' || (!!fila.creadoPor && fila.creadoPor === yo.id);

/**
 * Lo que ve, en lugar de los botones, quien no puede renovar ni revocar un enlace activo: quién lo creó (si su nombre
 * ya está a mano) y quién puede hacerlo. "Renovar" solo si el enlace vence pronto (es cuando se ofrece).
 * @param {string|null|undefined} nombre de quien lo creó, o nada si no se sabe
 * @param {boolean} pronto
 */
export const notaEnlaceAjeno = (nombre, pronto) => {
  const n = String(nombre ?? '').trim();
  const que = pronto ? 'renovarlo o desactivarlo' : 'desactivarlo';
  return n ? `Lo creó ${n}: solo ${n} o un admin puede ${que}.`
    : `Lo creó otra persona del equipo: solo ella o un admin puede ${que}.`;
};

/** Quién deja de poder abrir el enlace de cada tipo, dicho para la persona (S66). */
const QUIEN_LO_ABRE = Object.freeze({ lista: 'El cliente', reporte: 'El cliente', revision: 'El cliente', formulario: 'El creador' });

/**
 * S66 (U20): lo que dice el segundo toque de "Revocar": la acción en el botón y, al lado, la consecuencia. Desactivar
 * no tiene vuelta atrás (la base pone `revocado_en` y no lo deja quitar).
 * @param {string} tipo 'lista', 'formulario' o 'reporte'
 * @returns {{boton: string, consecuencia: string}}
 */
export const confirmarRevocar = tipo => ({
  boton: 'Sí, desactivar el enlace',
  consecuencia: `${QUIEN_LO_ABRE[tipo] || 'Quien lo tenga'} ya no podrá abrirlo; no se puede deshacer.`,
});

/** S77: los días que se pueden elegir en "Copiar enlace" para la lista y el reporte, y el que viene marcado. */
export const DIAS_ENLACE = Object.freeze([7, 14, 30, 90]);
export const DIAS_POR_DEFECTO = 14;
/** S77: los usos con que nace el enlace de un reporte (una recarga dentro de 30 s no cuenta otro). */
export const MAX_USOS_REPORTE = 200;

/**
 * S77: lo que se le pide a crear_enlace_publico desde "Copiar enlace". La lista y el reporte vencen a los `dias`
 * elegidos (7, 14, 30 o 90; otro valor, 14) y el reporte lleva 200 usos si no trae otro tope. El formulario no
 * cambia: trae su fecha (la de la campaña) y sus usos.
 * @template {{tipo: string, expiraEn?: string, maxUsos?: number}} R
 * @param {R} recurso @param {unknown} dias @param {Date} ahora
 * @returns {R}
 */
export const pedidoEnlace = (recurso, dias, ahora) => {
  if (recurso.tipo === 'formulario') return recurso;
  const n = Number(dias);
  const d = DIAS_ENLACE.includes(n) ? n : DIAS_POR_DEFECTO;
  const pedido = { ...recurso, expiraEn: new Date(ahora.getTime() + d * 86400000).toISOString() };
  if (recurso.tipo === 'reporte') pedido.maxUsos = recurso.maxUsos ?? MAX_USOS_REPORTE;
  return pedido;
};

/** Los códigos que lanzan las RPC públicas (raise exception '<código>'). */
const CODIGOS_RPC = new Set(['enlace_no_valido', 'lista_no_disponible', 'lista_confirmada', 'persona_ajena',
  'demasiadas_respuestas',
  // S97: la revisión del cliente (revisar_pieza)
  'revision_no_disponible', 'decision_no_valida', 'falta_comentario', 'comentario_largo', 'pieza_ajena', 'pieza_no_por_revisar',
  // S111 (BUG-2): el borrador que el cliente vio ya no es el de la pieza
  'borrador_cambio']);

/**
 * S77: el código de una RPC pública que falló, o null (un error técnico no se muestra ni se guarda).
 * @param {{message?: unknown} | null | undefined} error @returns {string|null}
 */
export const codigoError = error => {
  const m = error?.message;
  return typeof m === 'string' && CODIGOS_RPC.has(m) ? m : null;
};
