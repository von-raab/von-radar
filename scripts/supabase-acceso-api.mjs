// Pruebas de acceso de punta a punta contra el Supabase local (S16).
//
// pgTAP (supabase/tests) prueba las políticas desde adentro de la base. Esto prueba lo que pgTAP
// no ve: que el registro abierto está cerrado, que Supabase Auth de verdad llama al hook de registro
// en el registro (y que la API admin no pasa por él), la política de contraseñas, que el bucket `fotos` rechaza
// tamaños y tipos, y que la Data API no le muestra nada a quien no debe (tampoco a una cuenta sin
// membresía que haya creado un admin).
//
// Uso (con el stack local corriendo: `npx supabase start`):
//   node scripts/supabase-acceso-api.mjs
// Lo corre la CI en .github/workflows/supabase.yml. Todo lo que crea es sintético y lo borra al final.

import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { crearTap } from './tap.mjs';

const estado = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8' }));
const leer = (...nombres) => {
  for (const n of nombres) if (estado[n]) return estado[n];
  throw new Error(`supabase status no trae ninguna de: ${nombres.join(', ')}`);
};
const API = leer('API_URL').replace(/\/$/, '');
const ANON = leer('ANON_KEY', 'PUBLISHABLE_KEY');
const SECRETA = leer('SERVICE_ROLE_KEY', 'SECRET_KEY');

const { ok, terminar } = crearTap({ fallaron: 'pruebas de acceso', pasaron: 'pruebas de acceso por la API' });

const pedir = async (ruta, { metodo = 'GET', token = ANON, apikey = ANON, cuerpo, tipo = 'application/json', extra = {} } = {}) => {
  const res = await fetch(`${API}${ruta}`, {
    method: metodo,
    headers: { apikey, Authorization: `Bearer ${token}`, 'Content-Type': tipo, ...extra },
    body: cuerpo === undefined ? undefined : (tipo === 'application/json' ? JSON.stringify(cuerpo) : cuerpo),
  });
  let datos;
  const texto = await res.text();
  try { datos = texto ? JSON.parse(texto) : null; } catch { datos = texto; }
  return { status: res.status, ok: res.ok, datos };
};
const comoServicio = { token: SECRETA, apikey: SECRETA };

// Cumple la política (S59: 6 o más, sin caracteres obligatorios).
const clave = () => `Prueba-${randomBytes(9).toString('hex')}X9`;
const registrar = (email) => pedir('/auth/v1/signup', { metodo: 'POST', cuerpo: { email, password: clave() } });
// Lo que hace un admin en el dashboard (Authentication → Add user): la API admin con la clave secreta.
const crearComoAdmin = (email, password) => pedir('/auth/v1/admin/users', {
  metodo: 'POST', ...comoServicio, cuerpo: { email, password, email_confirm: true } });
const entrar = (email, password) => pedir('/auth/v1/token?grant_type=password', {
  metodo: 'POST', cuerpo: { email, password } });
const usuarioExiste = async (email) => {
  const r = await pedir('/auth/v1/admin/users?per_page=1000', comoServicio);
  return (r.datos?.users || []).some(u => u.email === email);
};

const MIEMBRO = 'ficticio.e2e@vonraab.com';
const NO_MIEMBRO = 'ficticio.e2e.noesta@vonraab.com';
const OTRO_DOMINIO = 'ficticio.e2e@example.com';

// Una imagen WebP de 1×1 px, sintética.
const WEBP = Buffer.from('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA', 'base64');

// ---------------------------------------------------------------------------------------
// 1. Cuentas: no hay registro abierto; las crea un admin, y sin membresía no se ve nada
// ---------------------------------------------------------------------------------------
let r = await pedir('/rest/v1/miembros', { metodo: 'POST', ...comoServicio, cuerpo: { email: MIEMBRO, rol: 'equipo' } });
ok(r.ok, 'preparación: la clave secreta agrega un miembro', `status ${r.status}`);

r = await registrar(MIEMBRO);
ok(!r.ok, 'registro abierto: cerrado, ni siquiera un miembro se crea la cuenta solo', `status ${r.status}`);
ok(!(await usuarioExiste(MIEMBRO)), 'registro abierto: no se creó el usuario');
r = await registrar(OTRO_DOMINIO);
ok(!r.ok, 'registro abierto: cerrado para otro dominio', `status ${r.status}`);

// La API admin (lo mismo que "Add user" en el dashboard) NO pasa por el hook "before user created": lo
// comprobó esta CI. Si un admin crea la cuenta de alguien que no está en miembros, la cuenta existe pero
// no ve nada: la barrera de fondo es la RLS (es_miembro). Por eso el orden es primero miembros, después la cuenta.
// S104 (SB-05): despachos se lee por columna y sin el teléfono; `select=*` da 42501 aunque la RLS no deje ver ninguna
// fila. Se piden columnas que la base da, para que lo que se pruebe sea la RLS (0 filas) y no el permiso. S119: contactos
// también va por columna (solo persona_id, tarifa, las fechas y las dos banderas calculadas ficha_envio y tiene_email).
const SELECT_DE = { despachos: 'id,nombre,rut', contactos: 'persona_id,tarifa' };
const selectDe = tabla => SELECT_DE[tabla] ?? '*';
const CLAVE_NO_MIEMBRO = clave();
r = await crearComoAdmin(NO_MIEMBRO, CLAVE_NO_MIEMBRO);
const idNoMiembro = r.datos?.id;
ok(r.ok && idNoMiembro, 'admin: la API admin crea la cuenta aunque no esté en miembros (no pasa por el hook)', `status ${r.status}`);
r = await entrar(NO_MIEMBRO, CLAVE_NO_MIEMBRO);
const tokenNoMiembro = r.datos?.access_token;
ok(r.ok && tokenNoMiembro, 'sin membresía: puede iniciar sesión', `status ${r.status}`);
for (const tabla of ['personas', 'contactos', 'despachos', 'miembros']) {
  r = await pedir(`/rest/v1/${tabla}?select=${selectDe(tabla)}&limit=5`, { token: tokenNoMiembro });
  ok(r.ok && Array.isArray(r.datos) && r.datos.length === 0, `sin membresía: no recibe ninguna fila de ${tabla}`, `status ${r.status}`);
}
await pedir(`/auth/v1/admin/users/${idNoMiembro}`, { metodo: 'DELETE', ...comoServicio });

const CLAVE = clave();
r = await crearComoAdmin(MIEMBRO, CLAVE);
const userId = r.datos?.id;
ok(r.ok && userId, 'admin: crea la cuenta de un miembro con email y contraseña', `status ${r.status}`);

r = await entrar(MIEMBRO, `${CLAVE}-otra`);
ok(!r.ok && !r.datos?.access_token, 'login: con la contraseña equivocada no entra', `status ${r.status}`);
r = await entrar(MIEMBRO, CLAVE);
const token = r.datos?.access_token;
ok(r.ok && token && r.datos?.user?.id === userId, 'login: el miembro entra con su email y contraseña', `status ${r.status}`);

r = await pedir(`/rest/v1/miembros?email=eq.${encodeURIComponent(MIEMBRO)}&select=user_id`, comoServicio);
ok(r.ok && r.datos?.[0]?.user_id === userId, 'cuenta: miembros.user_id queda vinculado al crearla');

// La política de contraseñas, al cambiarla (lo mismo que pide la pantalla de contraseña nueva). S59: solo el largo,
// 6 como mínimo (el mínimo de Supabase), sin mayúsculas, dígitos ni símbolos obligatorios.
r = await pedir('/auth/v1/user', { metodo: 'PUT', token, cuerpo: { password: 'corta' } });
ok(!r.ok, 'contraseña: rechaza una de menos de 6 caracteres', `status ${r.status}`);
r = await pedir('/auth/v1/user', { metodo: 'PUT', token, cuerpo: { password: 'solominusculas' } });
ok(r.ok, 'contraseña: acepta una de 6 o más solo con minúsculas', `status ${r.status}`);

// ---------------------------------------------------------------------------------------
// 2. Data API
// ---------------------------------------------------------------------------------------
for (const tabla of ['personas', 'contactos', 'despachos', 'miembros']) {
  r = await pedir(`/rest/v1/${tabla}?select=${selectDe(tabla)}&limit=1`);
  ok(!r.ok, `Data API: anon no puede leer ${tabla}`, `status ${r.status}`);
}

const comoMiembro = { token };
r = await pedir('/rest/v1/personas?select=id&limit=5', comoMiembro);
ok(r.ok && r.datos.length > 0, 'Data API: el miembro lee personas', `status ${r.status}`);
r = await pedir('/rest/v1/contactos?select=persona_id&limit=1', comoMiembro);
ok(r.ok && r.datos.length === 1, 'Data API: el miembro lee contactos', `status ${r.status}`);
r = await pedir('/rest/v1/contactos?select=rut&limit=1', comoMiembro);
ok(!r.ok, 'Data API (S119): el miembro no lee el RUT de la tabla, solo por contacto_de', `status ${r.status}`);
r = await pedir('/rest/v1/config_equipo?id=eq.true', { metodo: 'PATCH', ...comoMiembro, cuerpo: { cfg: { x: 1 } }, extra: { Prefer: 'return=representation' } });
ok(r.ok && Array.isArray(r.datos) && r.datos.length === 0, 'Data API: el miembro equipo no cambia la configuración (0 filas)', `status ${r.status}`);

// ---------------------------------------------------------------------------------------
// 3. Storage: bucket fotos
// ---------------------------------------------------------------------------------------
const subir = (ruta, cuerpo, tipo, opciones = {}) =>
  pedir(`/storage/v1/object/fotos/${ruta}`, { metodo: 'POST', cuerpo, tipo, ...opciones });

r = await subir('personas/e2e.webp', WEBP, 'image/webp', comoMiembro);
ok(r.ok, 'fotos: el miembro sube una foto webp a personas/', `status ${r.status}`);
r = await subir('personas/e2e.webp', WEBP, 'image/webp', { ...comoMiembro, extra: { 'x-upsert': 'true' } });
ok(r.ok, 'fotos: el miembro reemplaza la foto (upsert)', `status ${r.status}`);
r = await subir('personas/e2e-grande.webp', Buffer.alloc(600 * 1024, 1), 'image/webp', comoMiembro);
ok(!r.ok, 'fotos: rechaza un archivo de más de 512 KB', `status ${r.status}`);
r = await subir('personas/e2e.png', WEBP, 'image/png', comoMiembro);
ok(!r.ok, 'fotos: rechaza un tipo que no es webp ni jpeg', `status ${r.status}`);
r = await subir('otra-carpeta/e2e.webp', WEBP, 'image/webp', comoMiembro);
ok(!r.ok, 'fotos: rechaza subir fuera de personas/', `status ${r.status}`);
r = await pedir('/storage/v1/object/sign/fotos/personas/e2e.webp', { metodo: 'POST', ...comoMiembro, cuerpo: { expiresIn: 60 } });
ok(r.ok && (r.datos?.signedURL || r.datos?.signedUrl), 'fotos: el miembro obtiene una URL firmada', `status ${r.status}`);
r = await pedir('/storage/v1/object/fotos/personas/e2e.webp');
ok(!r.ok, 'fotos: anon no puede descargar', `status ${r.status}`);
r = await subir('personas/e2e-anon.webp', WEBP, 'image/webp');
ok(!r.ok, 'fotos: anon no puede subir', `status ${r.status}`);

// ---------------------------------------------------------------------------------------
// 4. Quitarlo de miembros le corta el acceso con la misma sesión
// ---------------------------------------------------------------------------------------
r = await pedir(`/rest/v1/miembros?email=eq.${encodeURIComponent(MIEMBRO)}`, { metodo: 'DELETE', ...comoServicio });
ok(r.ok, 'preparación: la clave secreta quita al miembro', `status ${r.status}`);
r = await pedir('/rest/v1/contactos?select=persona_id&limit=1', comoMiembro);
ok(r.ok && r.datos.length === 0, 'ex miembro: con la misma sesión ya no ve contactos', `status ${r.status}`);
r = await subir('personas/e2e-ex.webp', WEBP, 'image/webp', comoMiembro);
ok(!r.ok, 'ex miembro: ya no puede subir fotos', `status ${r.status}`);
r = await pedir('/storage/v1/object/sign/fotos/personas/e2e.webp', { metodo: 'POST', ...comoMiembro, cuerpo: { expiresIn: 60 } });
ok(!r.ok, 'ex miembro: ya no obtiene URLs firmadas', `status ${r.status}`);

// ---------------------------------------------------------------------------------------
// 5. Borrar foto (S21) y limpieza
// ---------------------------------------------------------------------------------------
await pedir(`/rest/v1/miembros`, { metodo: 'POST', ...comoServicio, cuerpo: { email: MIEMBRO, rol: 'equipo' } });
r = await pedir('/storage/v1/object/fotos', { metodo: 'DELETE', ...comoMiembro, cuerpo: { prefixes: ['personas/e2e.webp'] } });
ok(r.ok && Array.isArray(r.datos) && r.datos.length === 1, 'fotos: el miembro puede borrar una foto', `status ${r.status}`);

await pedir(`/rest/v1/miembros?email=eq.${encodeURIComponent(MIEMBRO)}`, { metodo: 'DELETE', ...comoServicio });
await pedir(`/auth/v1/admin/users/${userId}`, { metodo: 'DELETE', ...comoServicio });

terminar();
