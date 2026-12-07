// S76: el cierre de sesión por inactividad. Sin clics ni teclas en el Radar durante las horas de
// config_equipo.inactividad_horas (12 por defecto), se cierra la sesión de este aparato con el aviso "Cerramos tu
// sesión por inactividad". La marca de la última actividad vive en localStorage (`radar_ultima_actividad`), que
// comparten las pestañas: usar el Radar en una mantiene viva la otra, y cerrar el navegador no la borra (si se vuelve
// a abrir al otro día, se cierra al entrar). Lo puro (horas, cuándo venció) está en calculo/inactividad.js.
//
// Como app/tema-y-barra.js, lo usa arranque.js (que no importa ui/): por eso toca localStorage acá mismo, siempre con try/catch.
// Sin almacenamiento (modo privado) no hay marca y no se cierra nada.
import { vencioInactividad, horasInactividad } from '../calculo/inactividad.js';

export const CLAVE_ULTIMA = 'radar_ultima_actividad';
const CLAVE_AVISO = 'radar_cierre_inactividad';
const CADA_MS = 60_000;
const ESCRIBIR_CADA_MS = 15_000;
const EVENTOS = ['click', 'keydown', 'pointerdown', 'touchstart'];

/**
 * @param {{almacen: any, doc: any, ahora?: () => number, horas: unknown, alVencer: () => void}} opciones
 */
export const crearVigiaInactividad = ({ almacen, doc, ahora = Date.now, horas, alVencer }) => {
  let h = horasInactividad(horas);
  let timer = null, escrita = 0, vencida = false, activo = false;
  const leer = () => {
    try { const n = Number(almacen.getItem(CLAVE_ULTIMA)); return n > 0 ? n : null; } catch { return null; }
  };
  const escribir = (t) => { escrita = t; try { almacen.setItem(CLAVE_ULTIMA, String(t)); } catch { /* sin almacenamiento */ } };
  // Antes de renovar la marca, se revisa si ya venció: al despertar de una suspensión (sin visibilitychange), el
  // primer clic llega antes que el control de cada minuto y la renovaría.
  const alUsar = () => {
    const t = ahora();
    if (t - escrita < ESCRIBIR_CADA_MS || revisar()) return;
    escribir(t);
  };
  const revisar = () => {
    if (vencida) return true;
    if (!vencioInactividad(leer(), ahora(), h)) return false;
    vencida = true; parar(); alVencer();
    return true;
  };
  const alVer = () => { if (doc.visibilityState !== 'hidden') revisar(); };
  const parar = () => {
    if (timer) clearInterval(timer);
    timer = null;
    if (!activo) return;
    activo = false;
    EVENTOS.forEach(e => doc.removeEventListener(e, alUsar, true));
    doc.removeEventListener('visibilitychange', alVer);
  };
  return {
    /** Recién entrado con la clave: la marca vieja no cuenta. */
    marcarAhora: () => escribir(ahora()),
    /** Revisa y empieza a vigilar. false si ya venció (y llamó a alVencer). */
    arrancar: () => {
      if (revisar()) return false;
      escribir(ahora());
      if (!activo) {
        activo = true;
        EVENTOS.forEach(e => doc.addEventListener(e, alUsar, { capture: true, passive: true }));
        doc.addEventListener('visibilitychange', alVer);
      }
      if (!timer) timer = setInterval(revisar, CADA_MS);
      return true;
    },
    /** @param {unknown} n */
    cambiarHoras: (n) => { h = horasInactividad(n); },
    parar,
  };
};

const almacenNavegador = () => { try { return localStorage; } catch { return null; } };
const sinAlmacen = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

let VIGIA = null;
/** El vigía de este aparato (uno solo). @param {{horas: unknown, alVencer: () => void}} opciones */
export const vigiaInactividad = ({ horas, alVencer }) => {
  if (!VIGIA) VIGIA = crearVigiaInactividad({ almacen: almacenNavegador() || sinAlmacen, doc: document, horas, alVencer });
  else VIGIA.cambiarHoras(horas);
  return VIGIA;
};
/** Ajustes → Seguridad cambió las horas. @param {unknown} n */
export const cambiarHorasInactividad = (n) => { VIGIA?.cambiarHoras(n); };

/** Antes de recargar tras el cierre: la pantalla de entrar muestra el aviso una vez. */
export const anotarCierrePorInactividad = () => { try { almacenNavegador()?.setItem(CLAVE_AVISO, '1'); } catch { /* sin aviso */ } };
/** ¿Se cerró por inactividad? Lo dice una sola vez. */
export const tomarAvisoInactividad = () => {
  try {
    const a = almacenNavegador();
    const si = a?.getItem(CLAVE_AVISO) === '1';
    if (si) a.removeItem(CLAVE_AVISO);
    return si;
  } catch { return false; }
};
