// Carga de fotos de perfil desde el export de Lefty (S24): descarga cada imagen al correr (las URLs vencen en horas
// o días), la achica a 256 px en webp con la misma regla de calculo/fotos.js (S21), la sube a Storage y guarda la ruta
// en personas.foto. Solo cuenta: nada de lo que imprime o devuelve lleva nombres, usuarios ni URLs.
import sharp from 'sharp';
import { calzar } from './fuentes/lefty.js';
import { FOTO_LADO, FOTO_MAX_ENTRADA, rutaFoto, validarEntrada, validarSalida } from '../src/calculo/fotos.js';

const CONCURRENCIA = 4;
const INTENTOS = 3;
const TIMEOUT_MS = 15_000;

/** Un fallo de una sola foto. `motivo` es una palabra fija (nunca la URL) y `reintentable`, si vale la pena repetir. */
class ErrorFoto extends Error {
  constructor(motivo, reintentable = false) { super(motivo); this.name = 'ErrorFoto'; this.motivo = motivo; this.reintentable = reintentable; }
}

/**
 * Bytes de cualquier imagen → webp cuadrado de 256 px que cabe en el bucket (512 KB).
 * @param {Buffer} bytes
 * @returns {Promise<Buffer>}
 */
export const procesarImagen = async bytes => {
  try {
    for (const calidad of [80, 60, 40, 20]) {
      const salida = await sharp(bytes).rotate().resize(FOTO_LADO, FOTO_LADO, { fit: 'cover' }).webp({ quality: calidad }).toBuffer();
      if (!validarSalida({ type: 'image/webp', size: salida.length })) return salida;
    }
  } catch {
    throw new ErrorFoto('ilegible');
  }
  throw new ErrorFoto('grande');
};

const descargar = async (url, timeoutMs) => {
  let u;
  try { u = new URL(url); } catch { throw new ErrorFoto('url'); }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new ErrorFoto('url');
  let res;
  try {
    res = await fetch(u, { signal: AbortSignal.timeout(timeoutMs), redirect: 'follow' });
  } catch (error) {
    throw new ErrorFoto(error?.name === 'TimeoutError' ? 'timeout' : 'red', true);
  }
  if (!res.ok) throw new ErrorFoto('http', res.status >= 500 || res.status === 429);
  const tipo = (res.headers.get('content-type') ?? '').split(';')[0].trim();
  const declarado = Number(res.headers.get('content-length') ?? 0);
  if (validarEntrada({ type: tipo, size: declarado })) throw new ErrorFoto(/^image\//.test(tipo) ? 'grande' : 'no_imagen');
  let bytes;
  try { bytes = Buffer.from(await res.arrayBuffer()); } catch (error) {
    throw new ErrorFoto(error?.name === 'TimeoutError' ? 'timeout' : 'red', true);
  }
  if (bytes.length > FOTO_MAX_ENTRADA) throw new ErrorFoto('grande');
  return bytes;
};

const subirUna = async ({ personaId, foto }, { base, intentos, espera, timeoutMs }) => {
  for (let intento = 1; ; intento += 1) {
    try {
      const bytes = await procesarImagen(await descargar(foto, timeoutMs));
      const ruta = rutaFoto(personaId);
      try { await base.subirFoto(ruta, bytes); await base.actualizarPorId('personas', personaId, { foto: ruta }); } catch { throw new ErrorFoto('subida', true); }
      return;
    } catch (error) {
      if (!(error instanceof ErrorFoto)) throw error;
      if (!error.reintentable || intento >= intentos) throw error;
      await espera(500 * 2 ** (intento - 1));
    }
  }
};

const dormir = ms => new Promise(r => setTimeout(r, ms));

/**
 * @param {{filas: {red: string, usuario: string, foto: string}[], base: any, dryRun?: boolean, limite?: number,
 *   reemplazar?: boolean, concurrencia?: number, intentos?: number, timeoutMs?: number,
 *   espera?: (ms: number) => Promise<void>, log?: (t: string) => void}} args
 */
export const cargarFotos = async ({
  filas, base, dryRun = false, limite = Infinity, reemplazar = false,
  concurrencia = CONCURRENCIA, intentos = INTENTOS, timeoutMs = TIMEOUT_MS, espera = dormir, log = () => {},
}) => {
  const cuentas = await base.leer('cuentas', ['persona_id', 'red', 'usuario_norm'], ['id']);
  const personas = await base.leer('personas', ['id', 'foto', 'updated_by'], ['id']);
  const unidas = calzar(filas, cuentas, personas.length);
  const actual = new Map(personas.map(p => [p.id, p.foto]));

  // Una foto que ya está (la puso el equipo a mano, o una corrida anterior) no se pisa, salvo con --reemplazar.
  const saltadas = reemplazar ? [] : unidas.porPersona.filter(f => actual.get(f.personaId));
  const pendientes = unidas.porPersona.filter(f => reemplazar || !actual.get(f.personaId)).slice(0, limite);
  const resultado = {
    calzadas: unidas.calzadas, sinCalce: unidas.sinCalce, saltadas: saltadas.length,
    subidas: 0, fallidas: 0, porSubir: pendientes.length, motivos: /** @type {Record<string, number>} */ ({}),
    personasTotal: personas.length, personasSinFoto: 0,
  };
  const conFoto = personas.filter(p => p.foto).length;

  if (dryRun) {
    resultado.personasSinFoto = personas.length - conFoto - pendientes.filter(f => !actual.get(f.personaId)).length;
    return resultado;
  }

  const cola = [...pendientes];
  const contexto = { base, intentos, espera, timeoutMs };
  const trabajador = async () => {
    for (let f = cola.shift(); f; f = cola.shift()) {
      try {
        await subirUna(f, contexto);
        resultado.subidas += 1;
        actual.set(f.personaId, 'subida');
      } catch (error) {
        if (!(error instanceof ErrorFoto)) throw error;
        resultado.fallidas += 1;
        resultado.motivos[error.motivo] = (resultado.motivos[error.motivo] ?? 0) + 1;
      }
      if ((resultado.subidas + resultado.fallidas) % 100 === 0) log(`${resultado.subidas + resultado.fallidas} de ${pendientes.length} procesadas`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrencia) }, trabajador));
  resultado.personasSinFoto = personas.filter(p => !actual.get(p.id)).length;
  delete resultado.porSubir;
  return resultado;
};
