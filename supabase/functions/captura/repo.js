// S99 · Captura automática: lo que la función `captura` lee y escribe en la base. `admin` es un cliente de supabase-js
// con la clave secreta (la inyecta Supabase; nunca va al frontend) y se usa solo DESPUÉS de validar quién llama
// (manejador.js). `comoUsuario(token)` arma un cliente con la sesión de quien llama: con él se pregunta si ve una
// campaña, así decide su RLS (S81) y no la clave secreta. Misma interfaz que el repositorio en memoria de
// manejador.test.js.
//
// Una lectura que falla lanza (el manejador responde 500 sin detalles); actualizarPieza devuelve {error} para contar las
// que no se guardaron. Ningún mensaje de la base sale de acá.
import { aalDelToken } from '../admin-usuarios/reglas.js';
import { leer, todas, trozos, porTrozos, enVuelo } from './consultas.js';

const COLUMNAS_CONFIG = 'encendida, historias, posts, perfiles_activos, perfiles_base, actor_historias, tope_mes_usd, '
  + 'tope_campana_usd, tope_corrida_usd, cierre_dias, enfriar_horas, guardar_imagen_historias, dias_imagen';
const COLUMNAS_CAPTURA = 'id, tipo, motivo, campana_id, actor, run_id, estado, items_pedidos, tope_usd, costo_usd, '
  + 'costo_final, creada, terminada, detalle';
const COLUMNAS_PIEZA = 'id, persona_id, campana_id, red, tipo, fecha, link, impresiones, alcance, likes, comentarios, '
  + 'compartidos, er, emv, extra';
const COLUMNAS_CUENTA = 'id, persona_id, red, usuario_norm, seg, extra';
const REDES_PERFIL = ['INSTA', 'TIK_TOK'];
const PROPUESTAS_ABIERTAS = ['borrador', 'enviada'];
const ABIERTAS = ['pendiente', 'corriendo'];

/**
 * @param {any} admin cliente con la clave secreta, sin sesión persistida
 * @param {{comoUsuario: (token: string) => any}} o
 */
export const crearRepo = (admin, { comoUsuario }) => ({
  usuarioDeToken: async (/** @type {string} */ token) => {
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data?.user) return null;
    return { id: data.user.id, aal: aalDelToken(token) };
  },
  miembroPorUserId: (/** @type {string} */ id) => leer(admin.from('miembros').select('rol').eq('user_id', id).maybeSingle(), 'miembros'),
  // Revisión 2026-12-02 (S118): ¿la base todavía lo cuenta como miembro? Auth valida el token, pero no mira
  // config_equipo.sesion_dias ni que la sesión siga en auth.sessions: eso lo hace private.es_miembro(), la regla de
  // todas las políticas. Se lee config_equipo con la sesión de quien llama: sin fila, no entra. Un error tampoco abre.
  sesionViva: async (token) => {
    const { data, error } = await comoUsuario(token).from('config_equipo').select('id').eq('id', true).maybeSingle();
    // Revisión 2026-12-03: si la base no responde, 500 con registro (ErrorConfigEquipo), no un 401 que saque a todos
    if (error) throw Object.assign(new Error(error.code || 'config_equipo'), { name: 'ErrorConfigEquipo' });
    return !!data;
  },
  // "Exigir código a los admins" (config_equipo, S76). Si no se puede leer, se exige.
  exigirCodigo: async () => {
    const { data, error } = await admin.from('config_equipo').select('exigir_codigo_admins').eq('id', true).maybeSingle();
    if (error || !data) return true;
    return data.exigir_codigo_admins !== false;
  },
  // S109 (SB-04): ¿la cuenta tiene un código (factor) verificado? Como private.es_miembro(): con uno, la contraseña sola
  // (aal1) no basta. Si no se pueden leer los factores, se exige (como exigirCodigo).
  tieneCodigo: async (/** @type {string} */ id) => {
    const { data, error } = await admin.auth.admin.mfa.listFactors({ userId: id });
    if (error) return true;
    return (data?.factors || []).some((/** @type {any} */ f) => f.status === 'verified');
  },
  // Con la sesión de quien llama: la RLS de campanas decide (un `equipo` ve las suyas y las importadas, S81).
  campanaVisible: async (/** @type {string} */ token, /** @type {string} */ cid) => {
    const { data, error } = await comoUsuario(token).from('campanas').select('id').eq('id', cid).maybeSingle();
    return !error && !!data;
  },
  config: () => leer(admin.from('captura_config').select(COLUMNAS_CONFIG).eq('id', true).maybeSingle(), 'captura_config'),
  configEquipo: () => leer(admin.from('config_equipo').select('cfg, formulas, bench').eq('id', true).maybeSingle(), 'config_equipo'),
  // Lo gastado: las RPC de S98 (security invoker; con la clave secreta suman todo).
  gastoMes: async () => Number((await leer(admin.rpc('estado_captura'), 'estado_captura'))?.gastado_mes) || 0,
  gastoCampana: async (/** @type {string} */ cid) => Number(await leer(admin.rpc('gasto_campana', { p_campana: cid }), 'gasto_campana')) || 0,
  // La última "Actualizar cifras" de la campaña que cuenta para el "una cada enfriar_horas" (las que fallaron, no).
  ultimaManual: async (/** @type {string} */ cid) => {
    const fila = await leer(admin.from('capturas').select('creada').eq('campana_id', cid).eq('motivo', 'manual')
      .in('estado', ['pendiente', 'corriendo', 'terminada']).order('creada', { ascending: false }).limit(1).maybeSingle(), 'capturas');
    return fila?.creada || null;
  },
  // S102: con su tope propio (campanas.extra.tope_captura_usd; solo esa llave de extra), si un admin le dio uno
  campanasActivas: () => todas((d, h) => admin.from('campanas').select('id, desde, hasta, tope_captura_usd:extra->tope_captura_usd')
    .is('archivada_en', null)
    .eq('tipo', 'campana').order('id').range(d, h), 'campanas'),
  topePropio: async (/** @type {string} */ cid) => (await leer(admin.from('campanas')
    .select('tope_captura_usd:extra->tope_captura_usd').eq('id', cid).maybeSingle(), 'campanas'))?.tope_captura_usd ?? null,
  piezasDeCampanas: (/** @type {string[]} */ cids) => todas((d, h) => admin.from('piezas').select(COLUMNAS_PIEZA)
    .in('campana_id', cids).not('link', 'is', null).order('id').range(d, h), 'piezas'),
  piezasPorIds: (/** @type {number[]} */ ids) => porTrozos(t => admin.from('piezas').select(COLUMNAS_PIEZA).in('id', t), ids, 'piezas'),
  seguidores: async (/** @type {string[]} */ pids) => {
    const cuentas = [], personas = [];
    for (const t of trozos(pids)) {
      cuentas.push(...((await leer(admin.from('cuentas').select('persona_id, red, seg').in('persona_id', t), 'cuentas')) || []));
      personas.push(...((await leer(admin.from('personas').select('id, seg').in('id', t), 'personas')) || []));
    }
    return { cuentas, personas };
  },
  // S109 (R5): una "Actualizar cifras" de una campaña que ya tiene una en vuelo choca con capturas_manual_en_vuelo_uidx
  // (23505; es el único único que un insert puede pisar: run_id nace en null) y lanza CapturaEnVuelo.
  crearCaptura: async (/** @type {Record<string, unknown>} */ fila) => {
    const { data, error } = await admin.from('capturas').insert(fila).select('id').single();
    if (error?.code === '23505') throw enVuelo();
    if (error) throw new Error('lectura de capturas');
    return data?.id;
  },
  // S109 (R4): la RPC reservar_captura (con su candado) le deja a la corrida pendiente lo que de verdad queda de
  // `pedido`; 0 si no hay saldo (la base la dejó sin_presupuesto).
  reservarCaptura: async (/** @type {number} */ id,
    /** @type {{pedido: number, minimo: number, topeCampana?: number | null}} */ { pedido, minimo, topeCampana = null }) =>
    Number(await leer(admin.rpc('reservar_captura', { p_id: id, p_pedido: pedido, p_minimo: minimo, p_tope_campana: topeCampana }),
      'reservar_captura')) || 0,
  actualizarCaptura: async (/** @type {number} */ id, /** @type {Record<string, unknown>} */ cambios) => {
    await leer(admin.from('capturas').update(cambios).eq('id', id), 'capturas');
  },
  guardarReparto: async (/** @type {number} */ capturaId, /** @type {{campana_id: string, items: number, costo_usd: number}[]} */ filas) => {
    if (!filas.length) return;
    await leer(admin.from('capturas_reparto').upsert(filas.map(f => ({ captura_id: capturaId, ...f })),
      { onConflict: 'captura_id,campana_id' }), 'capturas_reparto');
  },
  repartoDe: (/** @type {number} */ capturaId) =>
    leer(admin.from('capturas_reparto').select('campana_id, items').eq('captura_id', capturaId), 'capturas_reparto').then(d => d || []),
  capturaPorRun: (/** @type {string} */ runId) =>
    leer(admin.from('capturas').select(COLUMNAS_CAPTURA).eq('run_id', runId).maybeSingle(), 'capturas'),
  // La marca para no procesar dos veces la misma corrida (webhook repetido, o junto con reconciliar): solo si sigue
  // abierta y nadie la tomó (o su marca venció). Devuelve si la tomó.
  reclamar: async (/** @type {number} */ id, /** @type {string} */ vencido) => {
    const filas = await leer(admin.from('capturas').update({ terminada: new Date().toISOString() }).eq('id', id)
      .in('estado', ABIERTAS).or(`terminada.is.null,terminada.lt.${vencido}`).select('id'), 'capturas');
    return Array.isArray(filas) && filas.length > 0;
  },
  soltar: async (/** @type {number} */ id) => {
    await leer(admin.from('capturas').update({ terminada: null }).eq('id', id).in('estado', ABIERTAS), 'capturas');
  },
  // Para `reconciliar`: las abiertas desde antes de `antes` y las cerradas con el costo todavía preliminar.
  capturasPorReconciliar: async (/** @type {string} */ antes) => {
    const abiertas = await leer(admin.from('capturas').select(COLUMNAS_CAPTURA).in('estado', ABIERTAS).lt('creada', antes)
      .order('creada').limit(200), 'capturas');
    const costos = await leer(admin.from('capturas').select(COLUMNAS_CAPTURA).in('estado', ['terminada', 'fallida'])
      .eq('costo_final', false).not('run_id', 'is', null).order('creada').limit(200), 'capturas');
    return [...(abiertas || []), ...(costos || [])];
  },
  actualizarPieza: async (/** @type {number} */ id, /** @type {Record<string, unknown>} */ cambios) => {
    const { error } = await admin.from('piezas').update(cambios).eq('id', id);
    return error ? { error: { code: error.code } } : {};
  },
  // ---------- S101: perfiles ----------
  creadoresParaPerfiles: (/** @type {string[]} */ cids) => todas((d, h) => admin.from('campana_creadores')
    .select('campana_id, persona_id').in('campana_id', cids).order('campana_id').order('persona_id').range(d, h), 'campana_creadores'),
  // Las personas elegidas en las propuestas abiertas (borrador o enviada): `seleccion` es la lista de sus ids.
  personasDePropuestasAbiertas: async () => {
    const filas = await leer(admin.from('propuestas').select('seleccion').in('estado', PROPUESTAS_ABIERTAS), 'propuestas');
    const ids = (filas || []).flatMap((/** @type {any} */ f) => (Array.isArray(f.seleccion) ? f.seleccion : []))
      .filter((/** @type {unknown} */ x) => x != null && x !== '').map(String);
    return [...new Set(ids)];
  },
  cuentasParaPerfiles: (/** @type {string[]} */ pids) => porTrozos(t => admin.from('cuentas').select(COLUMNAS_CUENTA)
    .in('persona_id', t).in('red', REDES_PERFIL).order('id'), pids, 'cuentas'),
  cuentasBase: () => todas((d, h) => admin.from('cuentas').select(COLUMNAS_CUENTA).in('red', REDES_PERFIL).order('id').range(d, h), 'cuentas'),
  cuentasPerfilPorIds: (/** @type {number[]} */ ids) => porTrozos(t => admin.from('cuentas').select(COLUMNAS_CUENTA)
    .in('id', t), ids, 'cuentas'),
  // Solo seg y el extra con seg_fuente / seg_fecha (mapeo.js, cambiosDeCuenta): nada más de la cuenta.
  actualizarCuenta: async (/** @type {number} */ id, /** @type {{seg: number, extra: Record<string, unknown>}} */ cambios) => {
    const { error } = await admin.from('cuentas').update({ seg: cambios.seg, extra: cambios.extra }).eq('id', id);
    return error ? { error: { code: error.code } } : {};
  },
  // Una por cuenta y día (único en la base): una segunda lectura del mismo día la reemplaza.
  guardarPerfiles: async (/** @type {Record<string, unknown>[]} */ filas) => {
    const { error } = await admin.from('perfiles_metricas').upsert(filas, { onConflict: 'cuenta_id,fecha' });
    return error ? { error: { code: error.code } } : {};
  },
  // personas.seg = la suma de sus cuentas y su tramo (private.recalcular_seg_persona, por la RPC de S101, solo service_role).
  recalcularSegPersonas: async (/** @type {string[]} */ pids) => {
    await leer(admin.rpc('recalcular_seg_personas', { p_personas: pids }), 'recalcular_seg_personas');
  },
  // Retención (§10): las corridas de antes de `antes`. Su reparto se va en cascada; historias y perfiles quedan con
  // captura_id en null. Las imágenes de historias las agrega S100.
  limpiar: async (/** @type {string} */ antes) =>
    ((await leer(admin.from('capturas').delete().lt('creada', antes).select('id'), 'capturas')) || []).length,
});
