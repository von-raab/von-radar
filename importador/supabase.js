/* ===== CONEXIÓN CON SUPABASE =====
   La clave secreta salta RLS: vive solo en el `.env` local de quien carga la base, nunca en el
   repo, nunca en el navegador y nunca en CI. Este archivo es lo único que sabe de supabase-js. */
import { createClient } from '@supabase/supabase-js';
import { TABLAS, ORIGEN_IMPORT } from './esquema.js';

export const PAGINA = 1000;

/* Una clave publicable o anon no falla al conectarse: falla después, en silencio, porque RLS no
   la deja escribir. Mejor cortar acá y decirlo. */
const rolDelJwt = clave => {
  const partes = String(clave).split('.');
  if (partes.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(partes[1], 'base64url').toString('utf8')).role || null;
  } catch { return null; }
};

export function revisarEntorno(entorno) {
  const url = entorno.SUPABASE_URL, clave = entorno.SUPABASE_CLAVE_SECRETA;
  const faltan = [];
  if (!url) faltan.push('SUPABASE_URL');
  if (!clave) faltan.push('SUPABASE_CLAVE_SECRETA');
  if (faltan.length) {
    throw new Error(`Falta ${faltan.join(' y ')} en el .env. Copia .env.example y complétalo.`);
  }
  if (clave.startsWith('sb_publishable_')) {
    throw new Error('SUPABASE_CLAVE_SECRETA tiene una clave publicable. El importador necesita ' +
                    'la clave secreta (sb_secret_…); la publicable es la del navegador.');
  }
  const rol = rolDelJwt(clave);
  if (rol && rol !== 'service_role') {
    throw new Error(`SUPABASE_CLAVE_SECRETA tiene una clave de rol "${rol}". El importador ` +
                    'necesita la clave secreta (service_role).');
  }
  return { url, clave };
}

export function crearCliente(entorno) {
  const { url, clave } = revisarEntorno(entorno);
  return createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } });
}

export function repositorioSupabase(cliente, { pagina = PAGINA } = {}) {
  const fallo = (tabla, accion, error) =>
    new Error(`Supabase falló al ${accion} ${tabla}: ${error.message}`);

  return {
    async leer(tabla) {
      const columnas = TABLAS[tabla].columnas.join(',');
      const out = [];
      for (let desde = 0; ; desde += pagina) {
        const { data, error } = await cliente.from(tabla).select(columnas)
          .eq('origen', ORIGEN_IMPORT).range(desde, desde + pagina - 1);
        if (error) throw fallo(tabla, 'leer', error);
        out.push(...data);
        if (data.length < pagina) return out;
      }
    },

    async escribir(tabla, filas, clave) {
      const { error } = await cliente.from(tabla)
        .upsert(filas, { onConflict: clave.join(','), defaultToNull: false });
      if (error) throw fallo(tabla, 'escribir en', error);
    },

    async contar(tabla) {
      const { count, error } = await cliente.from(tabla)
        .select('*', { count: 'exact', head: true }).eq('origen', ORIGEN_IMPORT);
      if (error) throw fallo(tabla, 'contar', error);
      return count;
    },
  };
}
