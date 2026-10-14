// Pruebas de acceso de punta a punta contra el Supabase local (S16).
//
// pgTAP (supabase/tests) prueba las políticas desde adentro de la base. Esto prueba lo que pgTAP
// no ve: que Supabase Auth de verdad llama al hook de registro, que el bucket `fotos` rechaza
// tamaños y tipos, y que la Data API no le muestra nada a quien no debe.
//
// Uso (con el stack local corriendo: `npx supabase start`):
//   node scripts/supabase-acceso-api.mjs
// Lo corre la CI en .github/workflows/supabase.yml. Todo lo que crea es sintético y lo borra al final.

import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const estado = JSON.parse(execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8' }));
const leer = (...nombres) => {
  for (const n of nombres) if (estado[n]) return estado[n];
  throw new Error(`supabase status no trae ninguna de: ${nombres.join(', ')}`);
};
const API = leer('API_URL').replace(/\/$/, '');
const ANON = leer('ANON_KEY', 'PUBLISHABLE_KEY');
const SECRETA = leer('SERVICE_ROLE_KEY', 'SECRET_KEY');

let fallas = 0;
let n = 0;
const ok = (cond, desc, detalle = '') => {
  n += 1;
  if (cond) console.log(`ok ${n} - ${desc}`);
  else { fallas += 1; console.log(`not ok ${n} - ${desc}${detalle ? `  (${detalle})` : ''}`); }
};

const pedir = async (ruta, { metodo = 'GET', token = ANON, apikey = ANON, cuerpo, tipo = 'application/json', extra = {} } = {}) => {
  const res = await fetch(`${API}${ruta}`, {
    method: metodo,
    headers: { apikey, Authorization: `Bearer ${token}`, 'Content-Type': tipo, ...extra },
    body: cuerpo === undefined ? undefined : (tipo === 'application/json' ? JSON.stringify(cuerpo) : cuerpo),
  });
  let datos = null;
  const texto = await res.text();
  try { datos = texto ? JSON.parse(texto) : null; } catch { datos = texto; }
  return { status: res.status, ok: res.ok, datos };
};
const comoServicio = { token: SECRETA, apikey: SECRETA };

const clave = () => `Prueba-${randomBytes(9).toString('hex')}`;
const registrar = (email) => pedir('/auth/v1/signup', { metodo: 'POST', cuerpo: { email, password: clave() } });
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
// 1. Registro: el hook solo deja crear cuentas @vonraab.com que estén en miembros
// ---------------------------------------------------------------------------------------
let r = await registrar(OTRO_DOMINIO);
ok(!r.ok, 'registro: rechaza un correo de otro dominio', `status ${r.status}`);
ok(!(await usuarioExiste(OTRO_DOMINIO)), 'registro: el usuario de otro dominio no se creó');

r = await registrar(NO_MIEMBRO);
ok(!r.ok, 'registro: rechaza un @vonraab.com que no está en miembros', `status ${r.status}`);
ok(!(await usuarioExiste(NO_MIEMBRO)), 'registro: el usuario sin membresía no se creó');

r = await pedir('/rest/v1/miembros', { metodo: 'POST', ...comoServicio, cuerpo: { email: MIEMBRO, rol: 'equipo' } });
ok(r.ok, 'preparación: la clave secreta agrega un miembro', `status ${r.status}`);

r = await registrar(MIEMBRO);
const token = r.datos?.access_token;
const userId = r.datos?.user?.id;
ok(r.ok && token && userId, 'registro: un miembro @vonraab.com sí puede crear su cuenta', `status ${r.status}`);

r = await pedir(`/rest/v1/miembros?email=eq.${encodeURIComponent(MIEMBRO)}&select=user_id`, comoServicio);
ok(r.ok && r.datos?.[0]?.user_id === userId, 'registro: miembros.user_id queda vinculado al entrar');

// ---------------------------------------------------------------------------------------
// 2. Data API
// ---------------------------------------------------------------------------------------
for (const tabla of ['personas', 'contactos', 'despachos', 'miembros']) {
  r = await pedir(`/rest/v1/${tabla}?select=*&limit=1`);
  ok(!r.ok, `Data API: anon no puede leer ${tabla}`, `status ${r.status}`);
}

const comoMiembro = { token };
r = await pedir('/rest/v1/personas?select=id&limit=5', comoMiembro);
ok(r.ok && r.datos.length > 0, 'Data API: el miembro lee personas', `status ${r.status}`);
r = await pedir('/rest/v1/contactos?select=persona_id&limit=1', comoMiembro);
ok(r.ok && r.datos.length === 1, 'Data API: el miembro lee contactos', `status ${r.status}`);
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

console.log(`1..${n}`);
if (fallas) {
  console.error(`${fallas} de ${n} pruebas de acceso fallaron.`);
  process.exit(1);
}
console.log(`Las ${n} pruebas de acceso por la API pasaron.`);
