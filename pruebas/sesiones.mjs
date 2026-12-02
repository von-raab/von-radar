// Sesiones de prueba de los E2E (S18). Corre en Node.
//
// Los E2E corren contra el Supabase LOCAL (supabase start + seed.sql sintético + el fixture sintético del
// importador; ver .github/workflows/ci.yml). El seed trae cuatro usuarios con la misma contraseña sintética,
// que solo existe en ese Supabase local: uno `equipo`, uno `admin`, uno sin membresía y, desde S20, uno
// `equipo` para un solo test de actividad (`actividad`). Desde S81 hay otro `equipo` (`equipo2`): la persona ajena o
// la asignada en las pruebas de responsables.
//
// Para no entrar por la pantalla en cada test (y no gastar el límite de inicios de sesión de Auth), el
// globalSetup entra una vez por rol por la API de Auth y deja las sesiones en una variable de entorno que
// los workers heredan. Cada test que la necesita la pone en localStorage antes de abrir la página
// (ponerSesion, en radar.mjs), igual que la deja supabase-js después de entrar.

export const USUARIOS = Object.freeze({
  equipo: 'ficticio.equipo@vonraab.com',
  admin: 'ficticio.admin@vonraab.com',
  sinacceso: 'ficticio.sinacceso@vonraab.com',
  // S20: un miembro `equipo` que usa un solo test, para contar su actividad sin que otros le sumen.
  actividad: 'ficticio.actividad@vonraab.com',
  // S81: un segundo miembro `equipo`, para probar quién ve qué (el ajeno, el asignado).
  equipo2: 'ficticio.equipo2@vonraab.com',
});
// La de supabase/seed.sql. Sintética, solo del Supabase local.
export const CLAVE_SEMILLA = 'Semilla-Radar-2026';
// La misma clave de localStorage que usa src/datos/cliente.js (CLAVE_SESION).
export const CLAVE_SESION = 'radar-sesion';

/** URL y publishable key del Supabase local: las mismas con que se armó el build de test. */
export const supabaseLocal = () => {
  const url = (process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
  const clave = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
  if (!url || !clave) {
    throw new Error('Los E2E necesitan el Supabase local: exporta VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY '
      + '(npx supabase status -o env) y arma de nuevo con npm test. Ver "Cómo probar" en CLAUDE.md.');
  }
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url)) {
    throw new Error('Los E2E solo corren contra un Supabase local (127.0.0.1 o localhost), nunca contra el proyecto real.');
  }
  return { url, clave };
};

/** Entra por la API de Auth con email y contraseña y devuelve la sesión tal como la guarda supabase-js. */
export const entrarPorApi = async (email, password = CLAVE_SEMILLA) => {
  const { url, clave } = supabaseLocal();
  const r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const s = await r.json().catch(() => null);
  if (!r.ok || !s?.access_token) throw new Error(`no pude entrar como ${email} en el Supabase local (status ${r.status})`);
  if (!s.expires_at) s.expires_at = Math.floor(Date.now() / 1000) + (s.expires_in || 3600);
  return s;
};

/** Llama a una RPC por la Data API, anónima o con la sesión de `rol`, y devuelve la respuesta. */
export const rpc = (nombre, cuerpo, { rol = null } = {}) => {
  const { url, clave } = supabaseLocal();
  return fetch(`${url}/rest/v1/rpc/${nombre}`, { method: 'POST',
    headers: { apikey: clave, 'Content-Type': 'application/json',
      ...(rol ? { Authorization: `Bearer ${sesionDe(rol).access_token}` } : {}) },
    body: JSON.stringify(cuerpo) });
};

/** crear_enlace_publico con la sesión de `rol`: falla si no da 200 y devuelve {id, token, expira_en}. */
export const crearEnlacePublico = async (cuerpo, rol = 'equipo') => {
  const r = await rpc('crear_enlace_publico', cuerpo, { rol });
  if (r.status !== 200) throw new Error(`crear_enlace_publico respondió ${r.status}: ${await r.text()}`);
  return r.json();
};

/** Si ese email y esa contraseña entran (sin dejar la sesión en ninguna página). */
export const puedeEntrar = (email, clave) => entrarPorApi(email, clave).then(() => true, () => false);

/** Las sesiones que dejó el globalSetup, por rol. */
export const sesionDe = rol => {
  const todas = JSON.parse(process.env.__RADAR_SESIONES || 'null');
  if (!todas?.[rol]) throw new Error(`no hay sesión de prueba para el rol "${rol}": ¿corrió el globalSetup de playwright.config.mjs?`);
  return todas[rol];
};

/**
 * Lee la base por la Data API con la sesión de un rol, sin pasar por el código de la app.
 * @param {string} ruta por ejemplo 'personas?select=id&id=eq.x'
 * @param {{rol?: string, contar?: boolean}} [opciones] contar: devuelve el total (Content-Range) y no las filas
 */
export const leerBase = async (ruta, { rol = 'equipo', contar = false } = {}) => {
  const { url, clave } = supabaseLocal();
  const r = await fetch(`${url}/rest/v1/${ruta}`, {
    method: contar ? 'HEAD' : 'GET',
    headers: { apikey: clave, Authorization: `Bearer ${sesionDe(rol).access_token}`,
      ...(contar ? { Prefer: 'count=exact' } : {}) },
  });
  if (!r.ok) throw new Error(`la Data API respondió ${r.status} a ${ruta.split('?')[0]}`);
  if (contar) return Number((r.headers.get('content-range') || '').split('/')[1]);
  return r.json();
};

/**
 * Escribe en la base por la Data API con la sesión de un rol, sin pasar por la app (S19: probar que la RLS
 * rechaza a quien no es miembro). Devuelve el status y las filas afectadas, sin lanzar.
 * @param {string} ruta por ejemplo 'propuestas' o 'personas?id=eq.x'
 * @param {{rol?: string, metodo?: string, cuerpo?: any}} [opciones]
 * @returns {Promise<{status: number, filas: any[] | null}>}
 */
export const escribirBase = async (ruta, { rol = 'equipo', metodo = 'POST', cuerpo } = {}) => {
  const { url, clave } = supabaseLocal();
  const r = await fetch(`${url}/rest/v1/${ruta}`, {
    method: metodo,
    headers: { apikey: clave, Authorization: `Bearer ${sesionDe(rol).access_token}`,
      'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  const filas = await r.json().catch(() => null);
  return { status: r.status, filas: Array.isArray(filas) ? filas : null };
};

/**
 * S119: la fila completa de `contactos` de una persona, por la RPC (como la ficha: la Data API ya no da el RUT, el
 * teléfono ni la dirección de la tabla), con la sesión de `rol`; null si no tiene. Cuenta en el tope de la hora.
 */
export const contactoDe = async (pid, rol = 'equipo') => {
  const r = await rpc('contacto_de', { p_ids: [pid] }, { rol });
  if (!r.ok) throw new Error(`contacto_de respondió ${r.status}`);
  return (await r.json())[0] || null;
};
/** El contacto (teléfono y dirección) de una persona antes de un test, para dejarlo igual al final; null si no tiene. */
export const fotoContacto = async pid => {
  const k = await contactoDe(pid);
  return k && { persona_id: k.persona_id, telefono: k.telefono, direccion: k.direccion };
};
/** Deja el contacto de una persona como lo dejó la foto de fotoContacto (lo borra si no tenía). */
export const restaurarContacto = async (pid, antes) => {
  const ruta = `contactos?persona_id=eq.${encodeURIComponent(pid)}`;
  if (!antes) await escribirBase(ruta, { metodo: 'DELETE' });
  else await escribirBase(ruta, { metodo: 'PATCH', cuerpo: { telefono: antes.telefono, direccion: antes.direccion } });
};

/** El id de usuario (auth.uid()) de la sesión de prueba de un rol. */
/** Crea una propuesta de prueba por la Data API con la sesión de `rol`; falla si no da 201 y devuelve su fila. */
export const crearPropuestaPorApi = async (cuerpo, rol = 'equipo') => {
  const { status, filas } = await escribirBase('propuestas', { rol, cuerpo });
  if (status !== 201) throw new Error(`crear la propuesta respondió ${status}`);
  return filas[0];
};
// Borran lo que creó una prueba, con la sesión de `rol`: la RLS depende de quién borra. Una campaña solo la borra un
// admin (S104, SB-01: la app archiva, nunca borra).
export const borrarCampana = (cod, rol = 'admin') => escribirBase(`campanas?id=eq.${encodeURIComponent(cod)}`, { rol, metodo: 'DELETE' });
export const borrarPropuesta = (id, rol = 'equipo') => escribirBase(`propuestas?id=eq.${id}`, { rol, metodo: 'DELETE' });
export const idDe = rol => sesionDe(rol).user.id;

/**
 * S81: deja a alguien a cargo de una campaña o de una propuesta (una fila en `responsables`), por la Data API. Desde
 * S81 un miembro `equipo` solo ve lo que creó o donde es responsable: un test en que una persona crea y otra mira
 * necesita esto. Por defecto asigna el admin (también puede quien creó el recurso).
 * @param {{campana_id?: string, propuesta_id?: number}} recurso @param {string} rol a quién se asigna
 * @param {{por?: string}} [opciones] con la sesión de quién
 */
export const asignar = async (recurso, rol, { por = 'admin' } = {}) => {
  const r = await escribirBase('responsables', { rol: por, cuerpo: { ...recurso, user_id: idDe(rol) } });
  if (r.status !== 201) throw new Error(`no pude asignar a ${rol} (status ${r.status})`);
  return r.filas[0];
};
