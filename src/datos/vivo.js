// S47, cambios en vivo: la suscripción a Supabase Realtime ("Postgres Changes") de las tablas del
// trabajo compartido (campañas, participaciones, tareas, propuestas y, desde S81, responsables). Lo que llega pasa por calculo/vivo.js (normalizarCambio) y se lo entrega a quien escucha
// (vistas/vivo.js); acá no se decide nada de la pantalla.
//
// - Un solo canal para las cuatro tablas, con la sesión de quien entró: Realtime aplica la RLS de SELECT de cada
//   tabla con ese JWT, así que solo llegan filas que esta persona ya puede leer (supabase-js le pasa el token y lo
//   renueva solo).
// - Se reconecta solo tras un corte (error del canal, tiempo agotado o cierre que no pedimos), con espera creciente
//   de 1 s a 30 s, y al volver la red. Cuando vuelve a quedar suscrito después de un corte avisa con `alVolver`,
//   para releer lo que pudo cambiar mientras tanto. Bug #17: también la primera vez (`{primera: true}`): lo que
//   cambió entre la lectura de la carga y la suscripción no llega por el canal.
// - `dejarDeEscuchar` cierra el canal (al salir) y no deja nada programado.
import { supabase } from './cliente.js';
import { leerTablas, COLUMNAS_CARGA } from './cargar.js';
import { TABLAS_VIVO, normalizarCambio } from '../calculo/vivo.js';

const CANAL = 'radar-vivo';
const ESPERA_MIN = 1000, ESPERA_MAX = 30000;

/** @type {any} */
let canal = null;
let generacion = 0;       // cada canal nuevo sube el número: lo que avise un canal viejo se ignora
let espera = ESPERA_MIN;
/** @type {ReturnType<typeof setTimeout> | null} */
let reloj = null;
let activo = false;
let suscritoAntes = false;
let estado = 'cerrado';   // 'conectando' | 'suscrito' | 'cortado' | 'cerrado'
/** @type {{alCambio: (c: import('../calculo/vivo.js').Cambio) => void, alVolver: (o: {primera: boolean}) => void}} */
let oyentes = { alCambio: () => {}, alVolver: () => {} };
// S92: la bandeja escucha `avisos` en este mismo canal (la RLS de SELECT deja pasar solo los propios). Lo crudo va a
// vistas/bandeja.js (calculo/bandeja.js, normalizarAviso); `alVolver`, al quedar suscrito, para releer los sin leer.
/** @type {{alAviso: (payload: any) => void, alVolver?: () => void} | null} */
let oyenteAvisos = null;

const quitarCanal = () => {
  if (!canal) return;
  const c = canal;
  canal = null;
  supabase?.removeChannel(c).catch(() => {});
};

const reintentar = () => {
  if (!activo || reloj) return;
  estado = 'cortado';
  quitarCanal();
  reloj = setTimeout(() => { reloj = null; abrirCanal(); }, espera);
  espera = Math.min(espera * 2, ESPERA_MAX);
};

const abrirCanal = () => {
  if (!activo || !supabase) return;
  quitarCanal();
  const mia = ++generacion;
  estado = 'conectando';
  let c = supabase.channel(CANAL);
  TABLAS_VIVO.forEach(table => {
    c = c.on('postgres_changes', { event: '*', schema: 'public', table }, payload => {
      if (mia !== generacion) return;
      const cambio = normalizarCambio(payload);
      if (cambio) oyentes.alCambio(cambio);
    });
  });
  if (oyenteAvisos) {
    c = c.on('postgres_changes', { event: '*', schema: 'public', table: 'avisos' }, payload => {
      if (mia === generacion) oyenteAvisos?.alAviso(payload);
    });
  }
  canal = c;
  c.subscribe(status => {
    if (mia !== generacion || !activo) return;
    if (status === 'SUBSCRIBED') {
      estado = 'suscrito';
      espera = ESPERA_MIN;
      const primera = !suscritoAntes;
      suscritoAntes = true;
      oyentes.alVolver({ primera });
      oyenteAvisos?.alVolver?.();
    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
      reintentar();
    }
  });
};

// Al volver la red, sin esperar el próximo intento.
const alVolverRed = () => {
  if (!activo || estado === 'suscrito' || estado === 'conectando') return;
  if (reloj) { clearTimeout(reloj); reloj = null; }
  abrirCanal();
};

/**
 * Empieza a escuchar los cambios (si ya escuchaba, solo cambia a quién avisa). `alVolver` corre cada vez que queda
 * suscrito: la primera y al volver tras un corte.
 * @param {{alCambio: (c: import('../calculo/vivo.js').Cambio) => void, alVolver?: (o: {primera: boolean}) => void}} o
 */
export const escucharCambios = ({ alCambio, alVolver = () => {} }) => {
  oyentes = { alCambio, alVolver };
  if (activo || !supabase) return;
  activo = true;
  suscritoAntes = false;
  espera = ESPERA_MIN;
  window.addEventListener('online', alVolverRed);
  abrirCanal();
};

/**
 * S92: los avisos de quien entró, en el mismo canal. Si el canal ya está abierto, se vuelve a abrir con ellos; con
 * null deja de escucharlos (en la próxima apertura).
 * @param {{alAviso: (payload: any) => void, alVolver?: () => void} | null} o
 */
export const escucharAvisos = o => {
  const antes = !!oyenteAvisos;
  oyenteAvisos = o;
  if (o && !antes && activo && canal) abrirCanal();
};

/** Deja de escuchar: cierra el canal y no reintenta más. */
export const dejarDeEscuchar = () => {
  activo = false;
  estado = 'cerrado';
  generacion++;
  if (reloj) { clearTimeout(reloj); reloj = null; }
  if (typeof window !== 'undefined') window.removeEventListener('online', alVolverRed);
  quitarCanal();
};

/** Cómo está la suscripción (lo usan los E2E): 'cerrado', 'conectando', 'suscrito' o 'cortado'. */
export const estadoVivo = () => estado;

/** Relee las tablas de la carga que escucha esto (campanas, campana_creadores, propuestas, responsables), al quedar suscrito. */
export const releerTablasVivo = () => leerTablas(TABLAS_VIVO.filter(t => t !== 'campana_pasos'));

/**
 * Los nombres del equipo que esta persona puede ver (la RLS de `miembros` le deja ver todo a un admin y solo su
 * propia fila al resto). Si falla, ninguno: el aviso dice "Alguien del equipo".
 * @returns {Promise<{user_id: string | null, nombre: string | null}[]>} user_id es null en quien todavía no entró
 */
export const leerNombresEquipo = async () => {
  if (!supabase) return [];
  const { data, error } = await supabase.from('miembros').select('user_id, nombre');
  return error ? [] : (data || []);
};

/**
 * S81: las piezas de una campaña, con las columnas de la carga. Cuando a alguien lo asignan a una campaña que no
 * veía, sus publicaciones tampoco estaban en memoria (la RLS no se las daba). Lanza si falla.
 * @param {string} campanaId @returns {Promise<any[]>}
 */
export const leerPiezasDe = async campanaId => {
  if (!supabase) return [];
  const { data, error } = await supabase.from('piezas').select(COLUMNAS_CARGA.piezas)
    .eq('campana_id', campanaId).order('id', { ascending: true }).limit(1000);
  if (error) throw error;
  return data || [];
};
