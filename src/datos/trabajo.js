// Guardar el trabajo del equipo en Supabase (S19): altas manuales, ediciones de la plantilla, personalidad,
// audiencia manual, campañas armadas en el Radar, propuestas de scouting y, desde S35, las redes del creador. Lo que antes iba al almacenamiento
// de cada navegador.
//
// - Autor y fecha los pone la base (migración de S19): acá nunca se mandan.
// - Toda falla se lanza como ErrorGuardado, con un mensaje para la persona y un `tipo` (red, conflicto,
//   permiso, repetido, base). Quien guarda la muestra con ui/guardado.js: nada falla en silencio.
// - Propuestas: guardar exige la versión leída. Si alguien guardó antes, la base no cambia ninguna fila y
//   acá se lanza un conflicto: nunca se pisa en silencio.
// - Las filas de un alta manual salen del mismo mapeo que usa el importador (importador/mapeo.js), con
//   origen 'manual': así el adaptador las devuelve como cualquier otra persona.
import { supabase } from './cliente.js';
import { filaPersona, filasCuentas, filaContacto, filaCampana } from '../../importador/mapeo.js';
import { rutaFoto, validarSalida, separarDataUrl } from '../calculo/fotos.js';
import { olvidarUrl } from './fotos.js';
import { COLUMNAS_CARGA } from './cargar.js';
import { anotarFilas, quitarFilas, anotarContactos } from './memoria.js';
import { motivoAprobacion } from '../calculo/aprobacion.js';
import { paginar } from './paginar.js';
import { esFallaDeRed, MSJ_SESION_SIN_RENOVAR } from '../calculo/red.js';
import { CAMPOS_DE_CONTACTO } from '../calculo/ediciones.js';
import { CAMPOS_PERSONALES } from '../calculo/cache.js';

export class ErrorGuardado extends Error {
  /** @param {string} mensaje @param {'red' | 'conflicto' | 'permiso' | 'repetido' | 'base'} tipo */
  constructor(mensaje, tipo) { super(mensaje); this.name = 'ErrorGuardado'; this.tipo = tipo; this.generico = false; }
}

/**
 * S66: el error sin causa conocida. Dice qué hacer y, si la base dio un código con forma de código (23514,
 * PGRST204…), lo lleva para que un admin lo encuentre. Nunca el mensaje técnico: puede traer datos de la fila.
 * `generico` le dice a ui/guardado.js que el mensaje ya es una instrucción, no un porqué.
 * @param {unknown} codigo
 */
export const errorGenerico = codigo => {
  const c = String(codigo ?? '').trim();
  const visible = /^[A-Z0-9]{2,10}$/i.test(c) ? ` (código ${c})` : '';
  const e = new ErrorGuardado(`Vuelve a intentar; si sigue pasando, avísale a un admin${visible}.`, 'base');
  e.generico = true;
  return e;
};

// 2026-11-17: por qué la base no deja quitar a un creador de una campaña (RPC quitar_creador; códigos propios del
// Radar, como VR001 de S64). `motivo` es el de motivoNoQuitar (calculo/seguimiento.js).
/** @type {Record<string, [string, string]>} */
const RAZONES = {
  VR002: ['publicaciones', 'Tiene publicaciones en esta campaña: no se puede quitar.'],
  VR003: ['importada', 'La campaña viene del export de Lefty: se actualiza al importar.'],
  // S83: cambiar_personalidad_lote con más de 500 ids (la barra no lo ofrece)
  VR010: ['demasiados', 'Son demasiados: elige 500 o menos.'],
  // S84: el responsable de un creador tiene que ser del equipo (la lista pudo cambiar mientras se elegía)
  VR004: ['no-equipo', 'Esa persona ya no es del equipo: elige a otra.'],
  // S84: guardar_estado_creadores con alguien que ya no está en la campaña (otra persona lo quitó)
  VR011: ['no-esta', 'Alguno ya no está en la campaña: actualiza la página y vuelve a intentarlo.'],
  // S89: el tope de recordatorios sin hacer por persona (trigger de la migración recordatorios)
  VR012: ['tope-recordatorios', 'Tienes 200 recordatorios sin hacer: marca alguno como hecho antes de crear otro.'],
  // S91: el tope de favoritos por persona (trigger de la migración favoritos)
  VR013: ['tope-favoritos', 'Tienes 50 favoritos: quita alguno antes de agregar otro.'],
  // S119: contacto_de, más de 2000 personas distintas en la última hora fuera de sus campañas
  VR016: ['tope-contactos', 'Contactos fuera de tus campañas en pausa por seguridad (más de 2.000 en la última '
    + 'hora): se reanudan solos antes de una hora.'],
};

// S103 y S111: por qué Deshacer ya no devuelve una pieza quitada (VR015 de restaurar_piezas_plan).
/** @type {Record<string, string>} */
const NO_SE_DEVUELVE = {
  vencida: 'Pasaron más de 24 horas: ya no se puede deshacer.',
  no_existe: 'Ya no se puede devolver: ya se deshizo o se borró la campaña.',
  no_es_tuya: 'Ya no puedes devolverla: no la quitaste tú o ya no ves la campaña.',
  // S111 (BUG-4): volvería a una campaña de la que su creador ya salió
  sin_creador: 'Esa pieza no volvió: el creador ya no está en la campaña.',
};

// El error de supabase-js → lo que se le dice a la persona. Nunca el mensaje técnico ni datos de filas.
// S106 (R2): qué es falta de red lo dice calculo/red.js (también el "Load failed" de Safari); `status` es el de la
// respuesta de postgrest-js (0 si el pedido no llegó), que no viene dentro del error. R8: el pedido que datos/cliente.js
// no dejó salir como anónimo dice que no se pudo renovar la sesión.
const traducir = (error, status = error?.status) => {
  const codigo = String(error?.code || '');
  const texto = String(error?.message || error?.name || '');
  if (!navigator.onLine || esFallaDeRed({ name: error?.name, message: texto, code: codigo, status })) {
    return new ErrorGuardado(texto.includes(MSJ_SESION_SIN_RENOVAR) ? MSJ_SESION_SIN_RENOVAR
      : 'No hay conexión con la base.', 'red');
  }
  if (codigo === '42501' || codigo === 'PGRST301' || /row-level security|permission denied/i.test(texto))
    return new ErrorGuardado('La base no te dejó guardar. Revisa que sigas con acceso.', 'permiso');
  if (codigo === '23505') return new ErrorGuardado('Ya existe uno igual en la base.', 'repetido');
  // S96: el flujo de aprobación de una pieza dice su motivo en el mensaje (falta_borrador, movida…), que no trae datos
  if (codigo === 'VR014') {
    const motivo = texto.trim();
    return Object.assign(new ErrorGuardado(motivoAprobacion(motivo), 'conflicto'), { motivo });
  }
  // S103: Deshacer de quitar piezas (restaurar_piezas_plan) dice por qué ya no se puede, con el motivo como mensaje
  if (codigo === 'VR015') {
    const motivo = texto.trim();
    return Object.assign(new ErrorGuardado(NO_SE_DEVUELVE[motivo] || NO_SE_DEVUELVE.no_existe, 'conflicto'), { motivo });
  }
  if (RAZONES[codigo]) return Object.assign(new ErrorGuardado(RAZONES[codigo][1], 'conflicto'), { motivo: RAZONES[codigo][0] });
  return errorGenerico(codigo);
};

/** Corre una consulta y devuelve sus filas; si falla, lanza un ErrorGuardado. */
export const pedir = async consulta => {
  let r;
  try { r = await consulta; } catch (e) { throw traducir(e); }
  if (r.error) throw traducir(r.error, r.status);
  return r.data;
};
// Un UPDATE que la RLS no deja pasar no da error: afecta 0 filas. Eso también es una falla.
export const alMenosUna = filas => {
  if (!filas || !filas.length) throw new ErrorGuardado('La base no te dejó guardar. Revisa que sigas con acceso.', 'permiso');
  return filas;
};
/**
 * Solo las columnas que el cliente escribe (las que vienen; undefined pasa a null). Plan y recordatorios.
 * @param {Record<string, any>} f @param {string[]} columnas
 */
export const solo = (f, columnas) => Object.fromEntries(columnas.filter(c => c in f).map(c => [c, f[c] ?? null]));

/* ---------- las filas en memoria (S62) ---------- */
// Cada guardado pide de vuelta las filas con las mismas columnas que la carga (COLUMNAS_CARGA) y las anota en memoria
// (anotarFilas, datos/memoria.js): los cambios en vivo de otra persona rearman el estado desde ahí, y así lo propio
// recién guardado no vuelve al valor viejo y la copia local de S45 queda al día.
const CLAVES_FILAS = { contactos: ['persona_id'], campana_creadores: ['campana_id', 'persona_id'] };
/** @param {string} tabla @param {any[]} filas @returns {any[]} las mismas filas */
const alDia = (tabla, filas) => anotarFilas(tabla, filas, CLAVES_FILAS[tabla]);
/** Solo esas columnas de cada fila (lo que devolvía el guardado antes de S62). */
const soloColumnas = (filas, columnas) => filas.map(f => Object.fromEntries(columnas.split(',').map(c => c.trim()).map(c => [c, f[c]])));

/* ---------- altas manuales ---------- */

/**
 * Las filas de un alta manual (la persona que arma manAPersona, antes de prepararla).
 * @param {any} p
 */
export const filasAlta = p => ({
  persona: { ...filaPersona(p), origen: 'manual' },
  cuentas: filasCuentas(p),
  contacto: filaContacto(p),
});

/**
 * Guarda varias altas manuales: una operación por tabla (personas, cuentas, contactos). Si falla a mitad,
 * borra las personas que alcanzó a crear (sus cuentas y contactos se van con ellas).
 * @param {ReturnType<typeof filasAlta>[]} altas
 */
export const guardarAltas = async altas => {
  if (!altas.length) return 0;
  const personas = altas.map(a => a.persona);
  const filasP = await pedir(supabase.from('personas').insert(personas).select(COLUMNAS_CARGA.personas));
  let filasC, filasK = [];
  try {
    filasC = await pedir(supabase.from('cuentas').insert(altas.flatMap(a => a.cuentas)).select(COLUMNAS_CARGA.cuentas));
    const contactos = altas.map(a => a.contacto).filter(Boolean);
    // S119: sin pedirla de vuelta (el equipo no tiene grant de esas columnas); lo escrito es la fila completa y queda
    // leído (la carga trae de contactos solo la tarifa)
    if (contactos.length) { await pedir(supabase.from('contactos').insert(contactos)); filasK = contactos; }
  } catch (e) {
    await supabase.from('personas').delete().in('id', personas.map(f => f.id)).then(() => {}, () => {});
    throw e;
  }
  // Recién cuando entró todo: un alta a medias no aparece en memoria.
  alDia('personas', filasP); alDia('cuentas', filasC); alDia('contactos', filasK);
  anotarContactos(personas.map(f => f.id), filasK);   // la ficha no lo vuelve a pedir; una carga nueva no lo pierde
  return altas.length;
};

/* ---------- ediciones, personalidad y audiencia ---------- */

/**
 * Agrega ediciones al historial: una fila por campo. `valor: null` deja el campo como venía de la base.
 * @param {{persona_id: string, campo: string, valor: any}[]} filas
 */
export const guardarEdiciones = async filas => {
  if (!filas.length) return [];
  return alDia('ediciones', await pedir(supabase.from('ediciones').insert(filas).select(COLUMNAS_CARGA.ediciones)));
};

/**
 * S112 (SEG-1): corrige RUT, teléfono, correo o dirección de un creador en `contactos` (RPC guardar_contacto), nunca
 * en `ediciones`. Con `esperado` (Deshacer) la base no pisa lo que otra persona cambió después y contesta
 * `{conflicto: [campos]}`. Si entró, la fila completa queda en memoria (ya leída: la ficha no la vuelve a pedir).
 * @param {string} personaId
 * @param {Record<string, string | null>} campos solo rut, telefono, email y direccion (null: dejarlo sin dato)
 * @param {Record<string, string | null> | null} [esperado] cómo dejó esos campos el cambio que se deshace
 * @returns {Promise<{fila: any, antes: Record<string, string | null>} | {conflicto: string[]}>}
 */
export const guardarContacto = async (personaId, campos, esperado = null) => {
  const claves = Object.keys(campos || {});
  if (!claves.length || claves.some(k => !CAMPOS_DE_CONTACTO.includes(k)))
    throw new ErrorGuardado('Solo se corrigen el RUT, el teléfono, el correo y la dirección.', 'base');
  const r = await pedir(supabase.rpc('guardar_contacto', { p_persona_id: personaId, p_campos: campos,
    p_esperado: esperado }));
  if (r?.fila) anotarContactos([String(r.fila.persona_id)], [r.fila]);
  return r;
};

/**
 * El historial de ediciones de una persona como está ahora en la base (2026-11-17): antes de deshacer una edición
 * o "Borrar todo lo editado" se mira si alguien editó esos campos después (calculo/ediciones.js, vigentesDe). Solo
 * lee: no toca lo que hay en memoria.
 * @param {string} personaId
 * @returns {Promise<{id: number, campo: string, valor: any}[]>}
 */
export const leerEdiciones = async personaId =>
  pedir(supabase.from('ediciones').select('id, campo, valor').eq('persona_id', personaId).order('id', { ascending: true }));

/**
 * Bug #16: pone o quita UNA etiqueta de personalidad. La RPC `cambiar_personalidad` la agrega o la saca de la lista
 * que hay en la base en ese momento (atómico): lo que otro miembro etiquetó después de cargar no se borra. Devuelve
 * la fila con la lista que quedó (y la deja en memoria).
 * @param {string} id @param {string} etiqueta @param {boolean} poner
 */
export const cambiarPersonalidad = async (id, etiqueta, poner) => alDia('personas',
  alMenosUna(await pedir(supabase.rpc('cambiar_personalidad', { p_persona_id: id, p_etiqueta: etiqueta, p_poner: poner })
    .select(COLUMNAS_CARGA.personas))));

/**
 * S83: pone o quita UNA etiqueta a varios creadores (la barra de los elegidos, hasta 500). La RPC
 * `cambiar_personalidad_lote` lo hace en un paso sobre lo que hay en la base y devuelve solo los ids que cambiaron:
 * "Deshacer" vuelve atrás con esos. Después relee esas filas (de a 100, para no alargar la URL) y las deja en memoria;
 * si la relectura falla, el cambio ya está hecho y vuelve sin filas (quien llama arma la lista en memoria).
 * @param {string[]} ids @param {string} etiqueta @param {boolean} poner
 * @returns {Promise<{cambiados: string[], filas: any[]}>}
 */
export const cambiarPersonalidadLote = async (ids, etiqueta, poner) => {
  const r = await pedir(supabase.rpc('cambiar_personalidad_lote', { p_ids: ids, p_etiqueta: etiqueta, p_poner: poner }));
  const cambiados = Array.isArray(r) ? r.map(String) : [];
  const filas = [];
  try {
    for (let i = 0; i < cambiados.length; i += 100)
      filas.push(...await pedir(supabase.from('personas').select(COLUMNAS_CARGA.personas).in('id', cambiados.slice(i, i + 100))));
  } catch { return { cambiados, filas: [] }; }
  return { cambiados, filas: alDia('personas', filas) };
};

/** @param {string} id @param {string[]} lista */
export const guardarPersonalidad = async (id, lista) => alDia('personas',
  alMenosUna(await pedir(supabase.from('personas').update({ personalidad: lista }).eq('id', id).select(COLUMNAS_CARGA.personas))));

/** @param {string} personaId @param {string} red @param {Record<string, any>} datos */
export const guardarAudiencia = async (personaId, red, datos) => alDia('cuentas',
  alMenosUna(await pedir(supabase.from('cuentas').update({ audiencia_manual: datos })
    .eq('persona_id', personaId).eq('red', red).select(COLUMNAS_CARGA.cuentas))));

/* ---------- las redes del creador (S35) ---------- */

/**
 * Lo que el editor de B cambia en `cuentas`: agrega las redes nuevas (sin seguidores ni cifras: eso lo trae el
 * importador) y, solo un admin, corrige el usuario de una red que ya tiene (se busca por red y usuario
 * normalizado de antes, en la fila de personas de esa cuenta: en un creador fundido puede no ser `personaId`,
 * revisión 2026-11-16 #3). `usuario_norm` no se manda: lo calcula la base (trigger `cuentas_normalizar`), que
 * además guarda el usuario anterior como alias para el importador. La RLS rechaza que un `equipo` cambie el
 * usuario aunque lo intente. Primero las correcciones, después las altas; si una falla, lanza y lo anterior queda.
 * @param {string} personaId
 * @param {{cambios?: {red: string, normAntes: string, usuario: string, link: string | null, persona_id?: string}[],
 *   nuevas?: {red: string, usuario: string, link: string | null}[]}} redes
 * @returns {Promise<number>} cuántas cuentas tocó
 */
export const guardarCuentas = async (personaId, { cambios = [], nuevas = [] }) => {
  for (const c of cambios)
    alDia('cuentas', alMenosUna(await pedir(supabase.from('cuentas')
      .update({ usuario: c.usuario, link: c.link })
      .eq('persona_id', c.persona_id || personaId).eq('red', c.red).eq('usuario_norm', c.normAntes).select(COLUMNAS_CARGA.cuentas))));
  if (nuevas.length)
    alDia('cuentas', await pedir(supabase.from('cuentas').insert(nuevas.map(c => ({
      persona_id: personaId, red: c.red, usuario: c.usuario, link: c.link }))).select(COLUMNAS_CARGA.cuentas)));
  return cambios.length + nuevas.length;
};

/* ---------- fotos (S21) ---------- */

// El error de Storage → lo que se le dice a la persona. El bucket también valida tamaño y tipo.
const traducirStorage = error => {
  const codigo = String(error?.statusCode ?? error?.status ?? '');
  const texto = String(error?.message || '');
  if (codigo === '413' || /exceed|too large|maximum allowed/i.test(texto))
    return new ErrorGuardado('La foto pesa demasiado: el máximo es 512 KB.', 'base');
  if (codigo === '415' || /mime|not supported|invalid.*type/i.test(texto))
    return new ErrorGuardado('Ese tipo de archivo no se acepta: la foto tiene que ser WebP o JPG.', 'base');
  return traducir(error);
};

/** Corre una operación de Storage y devuelve su `data`; si falla, lanza un ErrorGuardado. */
const pedirStorage = async operacion => {
  let r;
  try { r = await operacion; } catch (e) { throw traducirStorage(e); }
  if (r.error) throw traducirStorage(r.error);
  return r.data;
};

/** Pone o quita la ruta de la foto en la persona. @param {string} id @param {string | null} ruta */
export const guardarFoto = async (id, ruta) => alDia('personas',
  alMenosUna(await pedir(supabase.from('personas').update({ foto: ruta }).eq('id', id).select(COLUMNAS_CARGA.personas))));

/**
 * Sube la foto de una persona a `fotos/personas/<id>.webp` (reemplaza la anterior) y guarda la ruta en
 * `personas.foto`. Si la anterior estaba en otra ruta (otro tipo), borra ese objeto.
 * @param {string} id @param {Blob} blob la foto ya achicada (webp o jpeg)
 * @param {string | null} [anterior] la ruta que tenía
 * @returns {Promise<string>} la ruta nueva
 */
export const subirFoto = async (id, blob, anterior = null) => {
  const mal = validarSalida(blob);
  if (mal) throw new ErrorGuardado(mal, 'base');
  const ruta = rutaFoto(id, blob.type);
  await pedirStorage(supabase.storage.from('fotos').upload(ruta, blob, { upsert: true, contentType: blob.type, cacheControl: '3600' }));
  olvidarUrl(ruta);
  await guardarFoto(id, ruta);
  if (anterior && anterior !== ruta && !anterior.startsWith('data:'))
    await supabase.storage.from('fotos').remove([anterior]).then(() => olvidarUrl(anterior), () => {});
  return ruta;
};

/**
 * Borra la foto de una persona: primero la ruta de la fila (así nunca queda apuntando a nada) y después el objeto.
 * @param {string} id @param {string | null} ruta la que tenía
 */
export const borrarFoto = async (id, ruta) => {
  await guardarFoto(id, null);
  if (!ruta || ruta.startsWith('data:')) return;
  await pedirStorage(supabase.storage.from('fotos').remove([ruta]));
  olvidarUrl(ruta);
};

const aBlob = ({ tipo, base64 }) => {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: tipo });
};

/**
 * Las fotos que venían en base64 en las ediciones de "Importar mis datos" → Storage. Una persona que ya tiene
 * foto en la base no se pisa. Si una no sirve (otro tipo, demasiado grande) lanza, y las demás no se tocan.
 * @param {{persona_id: string, valor: string}[]} lista
 * @returns {Promise<number>} cuántas subió
 */
export const migrarFotos = async lista => {
  if (!lista.length) return 0;
  const ids = lista.map(f => f.persona_id);
  const ya = await pedir(supabase.from('personas').select('id, foto').in('id', ids));
  const conFoto = new Set(ya.filter(f => f.foto).map(f => f.id));
  const nuevas = lista.filter(f => !conFoto.has(f.persona_id));
  const blobs = nuevas.map(f => {
    const blob = aBlob(separarDataUrl(f.valor));
    const mal = validarSalida(blob);
    if (mal) throw new ErrorGuardado(`Una de las fotos importadas no sirve. ${mal}`, 'base');
    return blob;
  });
  for (let i = 0; i < nuevas.length; i++) await subirFoto(nuevas[i].persona_id, blobs[i]);
  return nuevas.length;
};

/* ---------- campañas ---------- */

const COLUMNAS_CAMPANA = 'id, version, updated_at, created_by, updated_by';
/** Las filas de campañas armadas en el Radar (la forma de cpsLeer). @param {any[]} lista */
export const filasCampanas = lista => lista.map(c => ({ ...filaCampana(c), origen: 'radar' }));

/** @param {any[]} lista campañas con la forma de las de cpsLeer */
export const crearCampanas = async lista => {
  if (!lista.length) return [];
  const filas = alDia('campanas', await pedir(supabase.from('campanas').insert(filasCampanas(lista)).select(COLUMNAS_CARGA.campanas)));
  return soloColumnas(filas, COLUMNAS_CAMPANA);
};

/**
 * Edita o archiva una campaña (S68) solo si nadie la guardó desde que se leyó (`version`), como las
 * propuestas: si alguien guardó antes, la base no cambia nada y se lanza un conflicto. `cambios.extra` se junta con
 * el `extra` que tiene la base (no se pierden las llaves que la pantalla no edita, como `objetivo`); para eso se lee
 * antes. Archivar es `{archivada_en: <cualquier valor>}` (la fecha la pone la base) y desarchivar, `{archivada_en:
 * null}`. La base deja editar solo estas columnas (S104: `grant update (nombre, cliente, desde, hasta, redes, extra,
 * archivada_en)`; otra da 42501) y la RLS de S81. Devuelve la fila con las columnas de la carga, que queda en
 * filasActuales() (S62).
 * @param {string} id
 * @param {{nombre?: string, cliente?: string | null, desde?: string, hasta?: string, redes?: string | null,
 *   extra?: Record<string, any>, archivada_en?: string | null}} cambios
 * @param {number} version la leída
 * @returns {Promise<any>}
 */
export const editarCampana = async (id, cambios, version) => {
  const conflicto = () => new ErrorGuardado('Alguien más editó esta campaña. Vuelve a abrirla para ver lo suyo.', 'conflicto');
  let fila = cambios;
  if (cambios.extra) {
    const [hoy] = await pedir(supabase.from('campanas').select('extra, version').eq('id', id));
    if (!hoy) throw new ErrorGuardado('Esa campaña ya no está en la base.', 'base');
    if (hoy.version !== version) throw conflicto();
    fila = { ...cambios, extra: { ...(hoy.extra || {}), ...cambios.extra } };
  }
  const filas = await pedir(supabase.from('campanas').update(fila).eq('id', id).eq('version', version)
    .select(COLUMNAS_CARGA.campanas));
  if (!filas.length) throw conflicto();
  return alDia('campanas', filas)[0];
};

/**
 * Los invitados de una campaña armada en el Radar (S37): una fila por persona en
 * campana_creadores, con las piezas comprometidas y, en `extra`, las redes a seguir, las piezas por
 * formato y el canje (calculo/invitados.js, extraInvitado). Se llama después de que la campaña quedó
 * en la base (la fila la referencia). La campaña sigue siendo la misma fila
 * de `campanas`; estas filas solo entran al historial de cada persona (adaptador, histDe) como
 * "invitada, sin publicar", igual que las que trae el importador.
 * @param {{campana_id: string, persona_id: string, piezas: number, extra: Record<string, any>}[]} filas
 */
export const crearCampanaCreadores = async filas => {
  if (!filas.length) return [];
  const creadas = alDia('campana_creadores', await pedir(supabase.from('campana_creadores').insert(filas.map(f => ({
    campana_id: f.campana_id, persona_id: f.persona_id, piezas: f.piezas, activado: false, publico: false, extra: f.extra,
  }))).select(COLUMNAS_CARGA.campana_creadores)));
  return soloColumnas(creadas, 'campana_id, persona_id');
};

/**
 * Quiénes están hoy en una campaña (S43, "Agregar a campaña…" de la lista de Creadores): los `persona_id` de
 * sus filas en campana_creadores, leídos justo antes de agregar para no repetir a nadie.
 * @param {string} campanaId
 * @returns {Promise<string[]>}
 */
export const leerCampanaCreadores = async campanaId =>
  (await pedir(supabase.from('campana_creadores').select('persona_id').eq('campana_id', campanaId)))
    .map(f => f.persona_id);

/**
 * El estado de un creador en una campaña (S38): invitado, aceptó, publicó o, desde el 2026-11-17, no
 * aceptó (`rechazo`), en `campana_creadores.extra.estado`. Lo cambia la base en un solo paso (RPC `guardar_estado_creador`,
 * `extra || {estado}`), sin tocar lo demás de `extra` (redes a seguir, piezas por formato, canje) ni pisar lo que
 * otro guardó entre medio. `personaIds` son los ids de la persona (una persona fundida tiene más de una
 * plantilla): desde S61 se cambian las filas de todos sus ids en la campaña. Devuelve la primera.
 * @param {string} campanaId
 * @param {string[]} personaIds
 * @param {'invitado' | 'acepto' | 'publico' | 'rechazo'} estado
 * @returns {Promise<{campana_id: string, persona_id: string, extra: Record<string, any>}>}
 */
export const guardarEstadoCreador = async (campanaId, personaIds, estado) => {
  const filas = alMenosUna(await pedir(supabase.rpc('guardar_estado_creador',
    { p_campana_id: campanaId, p_persona_ids: personaIds, p_estado: estado })));
  return alDia('campana_creadores', filas)[0];
};

/**
 * 2026-11-17, "Quitar de la campaña" (para quien se agregó por error): borra las filas de campana_creadores de una
 * persona (todos sus ids: una fundida tiene una por id) en esa campaña, en un solo paso. Desde el pulido v5, con la
 * RPC `quitar_de_campana` (security invoker: la RLS de S81 decide quién puede), que se lleva también sus piezas
 * comprometidas (`piezas_plan`) en esa campaña y las devuelve. La base no deja si tiene publicaciones en la campaña
 * (VR002) o si la campaña viene del export (VR003). Devuelve las filas enteras, el plan y (S103) los ids de papelera
 * de esas piezas, para que Deshacer vuelva a crear las filas y devuelva las piezas idénticas (restaurarCreadores).
 * @param {string} campanaId
 * @param {string[]} personaIds
 * @returns {Promise<{filas: Record<string, any>[], plan: Record<string, any>[], papelera: number[]}>}
 */
export const quitarCreador = async (campanaId, personaIds) => {
  const r = await pedir(supabase.rpc('quitar_de_campana', { p_campana_id: campanaId, p_persona_ids: personaIds }));
  const filas = alMenosUna(Array.isArray(r?.filas) ? r.filas : []);
  const plan = Array.isArray(r?.plan) ? r.plan : [];
  const papelera = Array.isArray(r?.papelera) ? r.papelera : [];
  quitarFilas('campana_creadores', filas, CLAVES_FILAS.campana_creadores);
  quitarFilas('piezas_plan', plan.map(f => f.id));
  return { filas, plan, papelera };
};

/**
 * S103 (C1): devuelve piezas comprometidas quitadas (quitar_piezas_plan, quitar_de_campana) desde la papelera de la
 * base, con su mismo id, estado, borrador, revisión y comentarios (`restaurar_piezas_plan`: solo quien las quitó y
 * dentro de 24 h; si no, VR015 con el motivo). Las deja de vuelta en memoria.
 * @param {readonly number[]} papelera los ids de papelera que devolvió quitar
 * @returns {Promise<Record<string, any>[]>}
 */
export const restaurarPiezasPlan = async papelera => {
  if (!papelera?.length) return [];
  const r = await pedir(supabase.rpc('restaurar_piezas_plan', { p_papelera: [...papelera] }));
  return anotarFilas('piezas_plan', alMenosUna(Array.isArray(r) ? r : []));
};

/** Las columnas que Deshacer vuelve a escribir: todas menos `updated_by`, que la firma la base. */
const COLUMNAS_RESTAURAR = ['campana_id', 'persona_id', 'piezas', 'activado', 'publico', 'impresiones', 'emv', 'extra',
  'responsable', 'created_at', 'updated_at'];
/**
 * Deshacer de quitarCreador: vuelve a crear las filas tal como estaban (también su fecha de creación) y después
 * devuelve sus piezas comprometidas desde la papelera (S103: idénticas, con su mismo id y sus comentarios). Si alguien
 * ya lo volvió a agregar, la base dice repetido (23505), no cambia nada y el plan no se toca. Si las filas volvieron
 * pero el plan no (pasaron 24 h, o lo quitó un Radar de antes, sin papelera), no falla: lo dice `planFalto` (el
 * creador ya está de vuelta; sus piezas se arman de nuevo).
 * @param {{filas: Record<string, any>[], plan?: Record<string, any>[], papelera?: number[]} | Record<string, any>[]} quitado
 *   lo que devolvió quitarCreador (o, como antes, solo sus filas)
 * @returns {Promise<{filas: any[], plan: any[], planFalto: boolean}>}
 */
export const restaurarCreadores = async quitado => {
  const { filas = [], plan = [], papelera = [] } = Array.isArray(quitado) ? { filas: quitado } : (quitado || {});
  if (!filas.length) return { filas: [], plan: [], planFalto: false };
  const nuevas = filas.map(f => Object.fromEntries(COLUMNAS_RESTAURAR.filter(c => c in f).map(c => [c, f[c]])));
  const vueltas = alDia('campana_creadores', alMenosUna(await pedir(supabase.from('campana_creadores').insert(nuevas)
    .select(COLUMNAS_CARGA.campana_creadores))));
  if (!plan.length) return { filas: vueltas, plan: [], planFalto: false };
  if (!papelera.length) return { filas: vueltas, plan: [], planFalto: true };
  try {
    return { filas: vueltas, plan: await restaurarPiezasPlan(papelera), planFalto: false };
  } catch {
    return { filas: vueltas, plan: [], planFalto: true };
  }
};

/**
 * Pulido v5: Deshacer "Agregar a campaña…" (S83). La RPC `quitar_agregados` quita de la campaña solo las filas de esos
 * persona_id que siguen como se crearon y devuelve, por cada uno, `motivo`: null si salió; si no, por qué queda
 * (publicaciones, plan, formulario, responsable, estado, cambios, sin_permiso) o `no_esta` (ya no estaba). Las que
 * salieron (o ya no estaban) salen también de memoria.
 * @param {string} campanaId @param {string[]} personaIds
 * @returns {Promise<{persona_id: string, motivo: string | null}[]>}
 */
export const quitarAgregados = async (campanaId, personaIds) => {
  const r = await pedir(supabase.rpc('quitar_agregados', { p_campana: campanaId, p_persona_ids: personaIds }));
  const lista = Array.isArray(r) ? r : [];
  quitarFilas('campana_creadores', lista.filter(x => x.motivo == null || x.motivo === 'no_esta')
    .map(x => ({ campana_id: campanaId, persona_id: x.persona_id })), CLAVES_FILAS.campana_creadores);
  return lista;
};

/* ---------- S84: el lote de la vista de la campaña ---------- */

/** Relee de a 100 las filas de esos persona_id en la campaña y las deja en memoria; si falla, sin filas (ya se guardó). */
const releerCreadores = async (campanaId, ids) => {
  const filas = [];
  try {
    for (let i = 0; i < ids.length; i += 100)
      filas.push(...await pedir(supabase.from('campana_creadores').select(COLUMNAS_CARGA.campana_creadores)
        .eq('campana_id', campanaId).in('persona_id', ids.slice(i, i + 100))));
  } catch { return []; }
  return alDia('campana_creadores', filas);
};

/**
 * El estado de muchos creadores de una campaña en un paso (RPC `guardar_estado_creadores`, security invoker, atómica).
 * `grupos`: los ids de cada persona (una fundida tiene varios), o {ids, estado, si, previos} para Deshacer (solo si
 * sigue en `si`; con `previos`, desde el pulido v5, cada fila vuelve a su estado guardado, o a no tenerlo si era null).
 * Devuelve los que cambiaron con su estado de antes (el que se veía), `previos` (el guardado de cada fila, null si no
 * tenía) y sus filas releídas (vacías si la relectura falló).
 * @param {string} campanaId
 * @param {(string[] | {ids: string[], estado?: string, si?: string, previos?: Record<string, string | null>})[]} grupos
 * @param {'invitado' | 'acepto' | 'publico' | 'rechazo'} estado
 * @returns {Promise<{cambios: {ids: string[], antes: string, previos?: Record<string, string | null>}[], filas: any[]}>}
 */
export const guardarEstadoCreadores = async (campanaId, grupos, estado) => {
  const r = await pedir(supabase.rpc('guardar_estado_creadores', { p_campana: campanaId, p_grupos: grupos, p_estado: estado }));
  const cambios = Array.isArray(r) ? r : [];
  if (!cambios.length) return { cambios, filas: [] };
  return { cambios, filas: await releerCreadores(campanaId, cambios.flatMap(c => c.ids)) };
};

/**
 * El responsable de muchos creadores de una campaña en un paso (RPC `asignar_creadores`). `userId` null = sin
 * responsable. Con `era` (Deshacer), solo cambia las filas que todavía tienen ese responsable. Devuelve las filas que
 * cambiaron, con el de antes, y las filas releídas.
 * @param {string} campanaId @param {string[]} personaIds todos los ids (los de las fundidas también)
 * @param {string | null} userId @param {{era?: string | null}} [o]
 * @returns {Promise<{cambios: {persona_id: string, antes: string | null}[], filas: any[]}>}
 */
export const asignarCreadores = async (campanaId, personaIds, userId, o = {}) => {
  const args = { p_campana: campanaId, p_personas: personaIds, p_user: userId,
    ...('era' in o ? { p_revisar: true, p_era: o.era ?? null } : {}) };
  const r = await pedir(supabase.rpc('asignar_creadores', args));
  const cambios = Array.isArray(r) ? r : [];
  if (!cambios.length) return { cambios, filas: [] };
  return { cambios, filas: await releerCreadores(campanaId, cambios.map(c => c.persona_id)) };
};

/* ---------- propuestas ---------- */

const COLUMNAS_PROPUESTA = 'id, owner, nombre, estado, brief, seleccion, version, created_at, updated_at, updated_by';

/** @param {{nombre: string, brief: any, seleccion: string[]}[]} lista */
export const crearPropuestas = async lista => {
  if (!lista.length) return [];
  return alDia('propuestas', await pedir(supabase.from('propuestas').insert(lista).select(COLUMNAS_PROPUESTA)));
};

/**
 * Guarda los cambios de una propuesta solo si nadie la guardó desde que se leyó (`version`).
 * @param {number} id @param {number} version la leída
 * @param {{nombre?: string, brief?: any, seleccion?: string[]}} cambios
 * @returns {Promise<any>} la fila con su versión nueva
 */
export const guardarPropuesta = async (id, version, cambios) => {
  const filas = await pedir(supabase.from('propuestas').update(cambios)
    .eq('id', id).eq('version', version).select(COLUMNAS_PROPUESTA));
  if (!filas.length) throw new ErrorGuardado('Alguien más editó esta propuesta.', 'conflicto');
  return alDia('propuestas', filas)[0];
};

/** La propuesta tal como está ahora en la base. @param {number} id */
export const leerPropuesta = async id => {
  const filas = await pedir(supabase.from('propuestas').select(COLUMNAS_PROPUESTA).eq('id', id));
  if (!filas.length) throw new ErrorGuardado('Esa propuesta ya no está en la base.', 'base');
  return filas[0];
};

/* ---------- importar (S11 → S19) ---------- */

/**
 * Guarda lo que trae "Importar mis datos": una operación por tipo, en orden de claves foráneas (las altas
 * antes que las ediciones que las tocan). Si un paso falla se detiene y dice cuáles alcanzaron a entrar.
 * La personalidad y la audiencia son un UPDATE por persona y por cuenta.
 * @param {{altas: ReturnType<typeof filasAlta>[], ediciones: any[], campanas: any[], propuestas: any[],
 *   pers: {persona_id: string, personalidad: string[]}[], aud: {persona_id: string, red: string, audiencia_manual: any}[]}} plan
 * @returns {Promise<{hecho: string[], falla?: string, error?: any, propuestas: any[], campanas: any[]}>}
 */
export const importarTrabajo = async plan => {
  const hecho = [];
  const salida = { hecho, propuestas: [], campanas: [] };
  // Las fotos en base64 no van al historial de ediciones: van a Storage (S21).
  const esFoto = e => e.campo === 'foto' && separarDataUrl(e.valor);
  const fotos = plan.ediciones.filter(esFoto);
  // S112 (SEG-1): RUT, teléfono, correo y dirección van a `contactos` (uno por persona); los demás datos de contacto
  // no se importan: la base los rechaza en `ediciones`.
  const contactos = new Map();
  plan.ediciones.filter(e => CAMPOS_DE_CONTACTO.includes(e.campo))
    .forEach(e => { contactos.set(e.persona_id, { ...contactos.get(e.persona_id), [e.campo]: String(e.valor) }); });
  const ediciones = plan.ediciones.filter(e => !CAMPOS_PERSONALES.includes(e.campo));
  const pasos = [
    ['altas', () => guardarAltas(plan.altas)],
    ['fotos', () => migrarFotos(fotos)],
    ['ediciones', async () => {
      await guardarEdiciones(ediciones);
      for (const [id, campos] of contactos) await guardarContacto(id, campos);
    }],
    ['campañas', async () => { salida.campanas = await crearCampanas(plan.campanas); }],
    ['propuestas', async () => { salida.propuestas = await crearPropuestas(plan.propuestas); }],
    ['personalidad', () => Promise.all(plan.pers.map(x => guardarPersonalidad(x.persona_id, x.personalidad)))],
    ['audiencias', () => Promise.all(plan.aud.map(x => guardarAudiencia(x.persona_id, x.red, x.audiencia_manual)))],
  ];
  for (const [nombre, paso] of pasos) {
    try { await paso(); } catch (e) { return { ...salida, falla: nombre, error: e }; }
    hecho.push(nombre);
  }
  return salida;
};

/* ---------- pasos manuales de cada campaña (S32) ---------- */

// Los pasos "a mano" del flujo de una campaña (tabla campana_pasos): qué hay que hacer, para cuándo y si ya
// se hizo. Un paso vencido y sin marcar es una alerta (calculo/alertas.js). La marca de "hecho" la firma la
// base: acá se manda cualquier hecho_at (o null para desmarcar) y el trigger pone now() y auth.uid().
const COLUMNAS_PASO = 'id, campana_id, paso, responsable, vence, hecho_at, hecho_por';

/**
 * Todos los pasos de todas las campañas, por fecha de vencimiento. Paginado como la carga inicial.
 * Si la tabla no existe todavía en la base (la migración no se aplicó) lanza un ErrorGuardado de tipo
 * 'base': quien llama decide qué hacer (el Home sigue sin alertas de pasos).
 * @returns {Promise<{id: number, campana_id: string, paso: string, responsable: string | null, vence: string | null,
 *   hecho_at: string | null, hecho_por: string | null}[]>}
 */
export const leerPasos = () => paginar(async (a, b) => ({ error: null, data: await pedir(supabase.from('campana_pasos')
  .select(COLUMNAS_PASO).order('vence', { ascending: true, nullsFirst: false }).order('id', { ascending: true })
  .range(a, b)) }), 'No se pudieron leer los pasos');

/**
 * Marca un paso como hecho (o lo vuelve a pendiente con `hecho = false`). Devuelve la fila como quedó, con la
 * firma que puso la base.
 * @param {number} id
 * @param {boolean} [hecho]
 */
export const marcarPaso = async (id, hecho = true) => {
  const filas = alMenosUna(await pedir(supabase.from('campana_pasos')
    .update({ hecho_at: hecho ? new Date().toISOString() : null }).eq('id', id).select(COLUMNAS_PASO)));
  return filas[0];
};

/**
 * Deshacer "Marcar como hecho" (2026-11-17): vuelve el paso a pendiente solo si sigue con la misma marca de hecho que
 * puso la base (`hecho_at`, la versión del paso). Si otro lo desmarcó o lo volvió a marcar después, no toca nada y
 * devuelve null (no lanza: quien deshace dice por qué).
 * @param {number} id
 * @param {string} hechoEn el `hecho_at` que devolvió marcarPaso
 */
export const desmarcarPaso = async (id, hechoEn) => {
  const filas = await pedir(supabase.from('campana_pasos').update({ hecho_at: null }).eq('id', id).eq('hecho_at', hechoEn)
    .select(COLUMNAS_PASO));
  return filas[0] ?? null;
};

/**
 * S88: borra un paso (Deshacer "¿Qué sigue?" de Mi día, que lo acaba de crear). La RLS de S81 deja borrar a quien ve la
 * campaña; si no borra ninguno, es una falla de permiso (ErrorGuardado).
 * @param {number} id
 */
export const borrarPaso = async id => {
  alMenosUna(await pedir(supabase.from('campana_pasos').delete().eq('id', id).select('id')));
};

/**
 * S88: las propuestas enviadas que la persona ve, con cuándo se envió su lista (el enlace activo más viejo), la última
 * respuesta del cliente y si confirmó (RPC esperando_cliente, security invoker). Lanza ErrorGuardado si falla.
 * @returns {Promise<{propuesta_id: number, enviada_en: string | null, ultima_respuesta: string | null, confirmada: boolean}[]>}
 */
export const leerEsperando = async () => (await pedir(supabase.rpc('esperando_cliente'))) || [];

/**
 * Crea los pasos manuales de una campaña (los usa S38 al ponerla en marcha). Cada paso lleva su texto y,
 * si tiene fecha límite, `vence` en AAAA-MM-DD; `responsable` es el id de auth.uid() de a quién le toca
 * (opcional). Nacen pendientes. Devuelve las filas creadas, con su `id`.
 * @param {string} campanaId el id de la campaña (campanas.id)
 * @param {{paso: string, vence?: string | null, responsable?: string | null}[]} pasos
 * @returns {Promise<{id: number, campana_id: string, paso: string, responsable: string | null, vence: string | null,
 *   hecho_at: string | null, hecho_por: string | null}[]>}
 */
export const crearPasos = async (campanaId, pasos) => {
  if (!pasos.length) return [];
  const filas = pasos.map(p => ({ campana_id: campanaId, paso: p.paso, vence: p.vence ?? null, responsable: p.responsable ?? null }));
  return pedir(supabase.from('campana_pasos').insert(filas).select(COLUMNAS_PASO));
};
