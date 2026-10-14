// El entorno del importador: de dónde salen la URL y la clave secreta, y las barreras que impiden cargar
// lo que no corresponde.
//
// La clave secreta SALTA la RLS. Solo se lee del entorno: del .env de la raíz (que no se versiona) o de las
// variables de la CI. Este módulo no la imprime, no la guarda y ningún error la incluye.
import { ErrorImportador } from './errores.js';

/** Carga el .env de la raíz al entorno del proceso. No pisa lo que ya esté puesto (la CI manda). Sin .env, no hace nada. */
export const cargarEnv = ruta => {
  try {
    process.loadEnvFile(ruta);
  } catch (error) {
    if (error.code !== 'ENOENT') throw new ErrorImportador(`No pude leer el .env (${error.code || error.name}).`, { codigo: 2 });
  }
};

const HOSTS_LOCALES = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
/** @param {string} url */
export const esLocal = url => {
  try { return HOSTS_LOCALES.has(new URL(url).hostname); } catch { return false; }
};

/** El rol que declara una clave JWT (las claves legacy `anon` y `service_role`); null si no es un JWT legible. */
const rolDelJwt = clave => {
  try { return JSON.parse(Buffer.from(clave.split('.')[1], 'base64url').toString('utf8')).role ?? null; } catch { return null; }
};

const verdadero = v => v !== undefined && v !== '' && v !== '0' && v.toLowerCase() !== 'false';

/**
 * Resuelve la URL y la clave y aplica las barreras. Lanza ErrorImportador (código 2) si algo no corresponde.
 *
 *   · La URL es SUPABASE_URL o, si no está, VITE_SUPABASE_URL (la misma del frontend: es pública).
 *   · La clave es SUPABASE_SECRET_KEY, y tiene que ser la secreta: la publicable (`sb_publishable_…` o la `anon`
 *     legacy) no salta la RLS y el importador no podría escribir.
 *   · Un fixture sintético (`meta.sintetico`) solo se carga en un Supabase local: nunca ensucia el proyecto real.
 *   · En la CI (`CI` puesta) solo se carga un fixture sintético y solo en un Supabase local: los datos reales
 *     no se cargan nunca desde un PR (S17).
 *
 * @param {{env: Record<string, string|undefined>, datos: {meta?: any}}} args
 * @returns {{url: string, clave: string, local: boolean}}
 */
export const resolverEntorno = ({ env, datos }) => {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').trim();
  const clave = (env.SUPABASE_SECRET_KEY || '').trim();
  const falta = [];
  if (!url) falta.push('SUPABASE_URL (o VITE_SUPABASE_URL)');
  if (!clave) falta.push('SUPABASE_SECRET_KEY');
  if (falta.length) {
    throw new ErrorImportador(`Falta ${falta.join(' y ')} en el .env de la raíz. Pasos en docs/supabase.md, sección "Cargar los datos".`, { codigo: 2 });
  }
  try { new URL(url); } catch { throw new ErrorImportador('SUPABASE_URL no es una URL válida.', { codigo: 2 }); }
  if (clave.startsWith('sb_publishable_') || rolDelJwt(clave) === 'anon') {
    throw new ErrorImportador('SUPABASE_SECRET_KEY trae una clave publicable. El importador necesita la clave SECRETA (sb_secret_…) del proyecto.', { codigo: 2 });
  }

  const local = esLocal(url);
  const sintetico = datos?.meta?.sintetico === true;
  if (sintetico && !local) {
    throw new ErrorImportador('Los datos sintéticos de prueba solo se cargan en un Supabase local, nunca en un proyecto real.', { codigo: 2 });
  }
  if (verdadero(env.CI ?? '')) {
    if (!sintetico) throw new ErrorImportador('En la CI no se cargan datos reales: solo el fixture sintético.', { codigo: 2 });
    if (!local) throw new ErrorImportador('En la CI el importador solo corre contra el Supabase local.', { codigo: 2 });
  }
  return { url, clave, local };
};
