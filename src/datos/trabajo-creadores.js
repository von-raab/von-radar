// Lo que el equipo guarda de los creadores (S19, S21, S35): las altas manuales, las ediciones de la plantilla, la
// personalidad, la audiencia manual, las redes (cuentas) y las fotos. Se usa por datos/trabajo.js, que lo exporta.
//
// - Autor y fecha los pone la base (migración de S19): acá nunca se mandan.
// - Las filas de un alta manual salen del mismo mapeo que usa el importador (importador/mapeo.js), con origen
//   'manual': así el adaptador las devuelve como cualquier otra persona.
import { supabase } from './cliente.js';
import { filaPersona, filasCuentas, filaContacto } from '../../importador/mapeo.js';
import { rutaFoto, validarSalida, separarDataUrl } from '../calculo/fotos.js';
import { olvidarUrl } from './fotos.js';
import { COLUMNAS_CARGA } from './cargar.js';
import { anotarContactos } from './memoria.js';
import { ErrorGuardado, pedir, alMenosUna, alDia, traducir } from './pedir.js';
import { CAMPOS_DE_CONTACTO } from '../calculo/ediciones.js';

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
    const contactos = altas.map(a => a.contacto).filter(c => c !== null);   // filaContacto: la fila o null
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
    // importarTrabajo solo le pasa las que son data URL (esFoto)
    const blob = aBlob(/** @type {{tipo: string, base64: string}} */ (separarDataUrl(f.valor)));
    const mal = validarSalida(blob);
    if (mal) throw new ErrorGuardado(`Una de las fotos importadas no sirve. ${mal}`, 'base');
    return blob;
  });
  for (let i = 0; i < nuevas.length; i++) await subirFoto(nuevas[i].persona_id, blobs[i]);
  return nuevas.length;
};
