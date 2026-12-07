// Publicaciones de una campaña (vistas/publicaciones.js), S99: "Actualizar cifras" con la captura automática (Apify).
// Pide las cifras a la función `captura`, espera sus corridas en vivo (y las mira cada tanto), relee las piezas y dice
// cuánto costó, con un solo "Deshacer". Sin la captura configurada y encendida, el botón no existe.
import { esc } from '../../ui/formato.js';
import { $ } from '../../ui/dom.js';
import { sfx } from '../../ui/sonido.js';
import { guardando } from '../../ui/guardado.js';
import { avisar } from '../../ui/avisos.js';
import { capturaVisible, textoCosto, textoMotivo, finDeCorridas, cambiosDeCaptura } from '../../calculo/captura.js';
import { estadoCaptura, estadoCapturaGuardado, actualizarCifras, leerCapturas, escucharCapturas, capturasEnCurso } from '../../datos/captura.js';
import { repintarCapturaCampana } from '../captura-campana.js';
import { todasCampanas } from '../../app/estado.js';
import { CTX, piezasDeCampana } from './estado.js';
import { leer } from './tabla.js';
import { deshacerImportacion } from './cifras.js';

/** S99: "Actualizar cifras" por campaña: {pidiendo: boolean, texto: string}. */
const PIDE = new Map();
/** Cada cuánto se miran las corridas si no llega el aviso en vivo, y cuándo se deja de esperar. */
const SONDEO_MS = 20000;
const ESPERA_MAX_MS = 30 * 60 * 1000;

/* ---------- S99: "Actualizar cifras" (captura automática con Apify) ---------- */
export const notaCsv = () => `Columnas: link, impresiones, alcance, likes, comentarios, compartidos.${!capturaVisible(estadoCapturaGuardado())
  ? ' Las cifras se escriben a mano: no hay captura automática activada.' : ''}`;

/** El botón y lo que pasó con el último pedido. Sin la captura configurada y encendida, nada. */
export const capturaHTML = c => {
  if (!capturaVisible(estadoCapturaGuardado())) return '';
  const p = PIDE.get(c.id);
  return `<button type="button" class="pbtn sec" id="cvPzActualizar" data-accion="cv-pz-actualizar"${
    p?.pidiendo ? ' disabled aria-busy="true"' : ''}>Actualizar cifras</button>
    <span class="cv-pz-captura" id="cvPzCapturaTxt" role="status">${esc(p?.texto || '')}</span>`;
};
export const repintarCaptura = () => {
  const c = CTX.campana(); if (!c) return;
  const el = $('cvPzAuto'); if (el) el.innerHTML = capturaHTML(c);
  const nota = $('cvCsvNota'); if (nota) nota.textContent = notaCsv();
  repintarCapturaCampana();   // S102: lo gastado y el tope propio (solo admin, con la captura configurada)
};
/** @param {string} cid @param {{pidiendo: boolean, texto: string}} estado */
const ponerPide = (cid, estado) => { PIDE.set(cid, estado); if (CTX.campana()?.id === cid) repintarCaptura(); };

/**
 * Pide las cifras de la campaña `cid`. Lo que llega después va a esa campaña aunque ya no esté a la vista.
 * @param {string} cid
 */
export const pedirCifras = async cid => {
  if (!cid || PIDE.get(cid)?.pidiendo) return;
  // cómo estaban las piezas: lo que "Deshacer" devuelve
  const antes = piezasDeCampana(cid).map(p => ({ ...p, extra: { ...(p.extra || {}) } }));
  ponerPide(cid, { pidiendo: true, texto: 'Pidiendo cifras… (tarda unos minutos)' });
  // S109 (R5): el corte (60 s sin respuesta, o la red que se cae a mitad) no dice si el pedido llegó: no va a la barra
  // con "Reintentar" (otro pedido podría ser otra corrida pagada); se mira si su corrida ya existe
  const pedido = actualizarCifras(cid).catch(e => (e?.tipo === 'red' ? { ok: false, motivo: EN_CAMINO } : Promise.reject(e)));
  const r = await guardando(pedido, 'el pedido de cifras', { id: cid, reintentar: () => pedirCifras(cid) });
  if (!r.ok) { ponerPide(cid, { pidiendo: false, texto: '' }); return; }
  const v = r.valor || {};
  if (v.motivo === EN_CAMINO) { await buscarPedido(cid, antes); return; }
  if (!v.ok) {
    if (v.motivo === 'apagada' || v.motivo === 'no_configurado') await estadoCaptura({ forzar: true });
    const e = estadoCapturaGuardado();
    ponerPide(cid, { pidiendo: false, texto: textoMotivo(v, { enfriarHoras: Number(e?.enfriar_horas) || 6, ahora: new Date() }) });
    sfx('nada');
    return;
  }
  esperarCorridas(cid, (v.capturas || []).map(Number), antes);
};

/** El motivo (solo del Radar) de un pedido que se cortó sin saber si llegó. */
const EN_CAMINO = 'en_camino';

/**
 * S109 (R5): tras el corte, ¿llegó el pedido? Si su corrida está en vuelo, la espera como siempre; si no hay ninguna,
 * no llegó y se puede volver a pedir.
 * @param {string} cid @param {any[]} antes
 */
const buscarPedido = async (cid, antes) => {
  ponerPide(cid, { pidiendo: true, texto: 'Las cifras pueden estar en camino…' });
  let filas;
  try { filas = await capturasEnCurso(cid); } catch {
    ponerPide(cid, { pidiendo: false, texto: 'Las cifras pueden estar en camino: vuelve a abrir la campaña en un rato' });
    return;
  }
  const ids = (filas || []).map((/** @type {any} */ f) => Number(f.id)).filter(Number.isFinite);
  if (!ids.length) {
    ponerPide(cid, { pidiendo: false, texto: 'El pedido no llegó. Vuelve a intentar' });
    sfx('nada');
    return;
  }
  esperarCorridas(cid, ids, antes);
};

/**
 * Espera las corridas en vivo (y, por si el aviso no llega, las mira cada SONDEO_MS). Al terminar todas, termina.
 * @param {string} cid @param {number[]} ids @param {any[]} antes
 */
const esperarCorridas = (cid, ids, antes) => {
  const filas = new Map(ids.map(id => [id, { id, estado: 'pendiente' }]));
  let listo = false;
  const inicio = Date.now();
  /** @type {() => void} */
  let parar = () => {};
  let sondeo = 0;
  const cerrar = () => { listo = true; parar(); window.clearInterval(sondeo); };
  const revisar = () => {
    if (listo) return;
    const fin = finDeCorridas([...filas.values()]);
    if (fin) { cerrar(); void terminarPedido(cid, fin, antes, ids); return; }
    if (Date.now() - inicio > ESPERA_MAX_MS) {
      cerrar();
      ponerPide(cid, { pidiendo: false, texto: 'Las cifras siguen en camino: vuelve a abrir la campaña en un rato' });
    }
  };
  parar = escucharCapturas(ids, f => { if (filas.has(f.id)) { filas.set(f.id, { ...filas.get(f.id), ...f }); revisar(); } });
  sondeo = window.setInterval(async () => {
    try { for (const f of await leerCapturas(ids)) if (filas.has(f.id)) filas.set(f.id, f); } catch { /* el próximo */ }
    revisar();
  }, SONDEO_MS);
  if (!ids.length) revisar();
};

/**
 * @param {string} cid @param {{resultado: string, costo: number}} fin @param {any[]} antes @param {number[]} ids
 */
const terminarPedido = async (cid, fin, antes, ids) => {
  await leer(cid);
  const cambios = fin.resultado === 'fallida' ? [] : cambiosDeCaptura(antes, piezasDeCampana(cid), ids);
  const texto = fin.resultado === 'fallida' ? 'No se pudieron traer las cifras. Vuelve a intentar más tarde'
    : `${fin.resultado === 'parcial' ? 'Parte de las cifras actualizadas' : 'Cifras actualizadas'} · ${textoCosto(fin.costo)}`;
  ponerPide(cid, { pidiendo: false, texto });
  sfx(fin.resultado === 'fallida' ? 'nada' : 'listo');
  const nombre = todasCampanas().find(x => String(x.id) === String(cid))?.nombre;
  avisar(CTX.campana()?.id === cid || !nombre ? texto : `${texto} («${nombre}»)`, {
    que: `cifras de Apify (${cambios.length})`,
    deshacer: cambios.length ? () => deshacerImportacion(cid, cambios) : null,
  });
};
