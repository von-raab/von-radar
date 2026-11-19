// S95 · "Descargar envíos" de la campaña (solo en B; el botón lo pone vistas/campana.js): un .xlsx con quienes
// aceptaron en su formulario (la última respuesta de cada creador: calculo/formulario.js, ultimasAceptadas), con lo
// que necesita el courier —nombre, dirección, comuna, región, celular, variante y referencia— y nunca el RUT ni el
// correo. Es dato personal: el botón lo advierte y la descarga queda en la actividad (`descarga_envios`, con la
// campaña y cuántos). La RLS deja leer las respuestas a quien ve la campaña: admin, quien la creó y sus responsables.
// write-excel-file se carga recién al apretar.
import { leerEnvios } from '../datos/formularios.js';
import { registrar } from '../datos/actividad.js';
import { descargar } from '../ui/descargar.js';
import { hoyISO } from '../ui/fechas.js';
import { P } from '../estado.js';
import { ultimasAceptadas, filasEnvios, ENCABEZADO_ENVIOS } from '../calculo/formulario.js';

/** @typedef {{ok: true, n: number, texto: string} | {ok: false, texto: string}} ResultadoEnvios */

/** La persona del Radar de cada id (una fundida tiene varios). */
const personasPorId = () => {
  /** @type {Map<string, any>} */ const m = new Map();
  P.forEach(p => (p.fundida > 1 && Array.isArray(p.ids) ? p.ids : [p.id]).forEach(id => m.set(String(id), p)));
  return m;
};

/**
 * Arma y baja el Excel de envíos de una campaña.
 * @param {{id: string}} c @returns {Promise<ResultadoEnvios>}
 */
export const descargarEnvios = async c => {
  let respuestas;
  try { respuestas = await leerEnvios(c.id); }
  catch { return { ok: false, texto: 'No se pudieron leer los envíos. Revisa la conexión y vuelve a intentarlo.' }; }
  const porId = personasPorId();
  const envios = ultimasAceptadas(respuestas, id => String(porId.get(id)?.id ?? id));
  if (!envios.length) return { ok: false, texto: 'Nadie ha aceptado con sus datos todavía: no hay envíos que descargar.' };
  try {
    const { default: writeXlsxFile } = await import('write-excel-file/browser');
    const filas = filasEnvios(envios, { usuarioDe: id => porId.get(id)?.u || '' });
    const blob = await writeXlsxFile(filas, { sheet: 'Envíos',
      columns: ENCABEZADO_ENVIOS.map(t => ({ width: t === 'Dirección' ? 34 : t === 'Referencia' ? 30 : 20 })) }).toBlob();
    descargar(blob, `envios-${c.id}-${hoyISO()}.xlsx`);
  } catch {
    return { ok: false, texto: 'No se pudo armar el Excel. Vuelve a intentarlo.' };
  }
  registrar('descarga_envios', { campana_id: c.id, n: envios.length });
  const n = envios.length;
  return { ok: true, n, texto: `Envíos descargados: ${n} ${n === 1 ? 'creador' : 'creadores'}.` };
};
