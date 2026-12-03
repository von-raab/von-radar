// S59: Edge Function `admin-usuarios` — un admin del Radar crea usuarios (S80: sin clave, Auth les manda un correo para
// que la creen; o con clave, sin correo), cambia su clave o su rol, los elimina y ve la lista con el último acceso.
// POST JSON {accion: 'listar' | 'crear' | 'enviar_enlace' | 'cambiar_clave' | 'cambiar_rol' | 'eliminar' |
// 'quitar_factor', ...}. Los correos (S80) los manda Supabase Auth por el SMTP del proyecto, con las plantillas de
// supabase/templates/: la función no llama a ninguna API de correo ni necesita secretos nuevos. La lógica está en manejador.js (probada con Vitest) y reglas.js (compartida con B).
//
// verify_jwt = false (supabase/config.toml): la función valida el JWT ella misma con Auth (repo.usuarioDeToken), así
// funciona con las claves nuevas y las de firma asimétrica. Después exige rol 'admin' en `miembros`.
//
// La clave secreta la inyecta Supabase (SUPABASE_SECRET_KEYS o, la de antes, SUPABASE_SERVICE_ROLE_KEY): nunca está en
// el repo ni en el frontend. RADAR_ORIGENES (secreto opcional, separados por coma) suma orígenes CORS a los de reglas.js:
// el dominio propio del Radar (S70, ver docs/despliegue.md → "Agregar un dominio propio").
//
// Desplegar (lo hace quien administra Supabase): npx supabase functions deploy admin-usuarios --project-ref <ref>
// Versión ~2.117 (la del frontend); con "~" y no la exacta para que scripts/chequeo-datos.js no la lea como un correo.
import { createClient } from 'npm:@supabase/supabase-js@~2.117.2';
import { crearManejador } from './manejador.js';
import { origenesDeEntorno } from './reglas.js';
import { crearRepo } from './repo.js';

const secretaNueva = (): string | undefined => {
  try { return JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}')?.default; } catch { return undefined; }
};
const url = Deno.env.get('SUPABASE_URL') ?? '';
const publicaNueva = (): string | undefined => {
  try { return JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') || '{}')?.default; } catch { return undefined; }
};
const secreta = secretaNueva() || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const publica = publicaNueva() || Deno.env.get('SUPABASE_ANON_KEY') || '';
if (!url || !secreta || !publica) console.error('admin-usuarios: faltan SUPABASE_URL o las claves en el entorno');

const sinSesion = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const admin = createClient(url, secreta, { auth: sinSesion });
// Con la sesión de quien llama: para preguntar si la base todavía lo cuenta como miembro (S118, repo.sesionViva).
const comoUsuario = (token: string) =>
  createClient(url, publica, { auth: sinSesion, global: { headers: { Authorization: `Bearer ${token}` } } });
const origenesExtra = origenesDeEntorno(Deno.env.get('RADAR_ORIGENES'));

Deno.serve(crearManejador({ repo: crearRepo(admin, { comoUsuario }), origenesExtra }));
