// S99: Edge Function `captura` — la captura automática de cifras con Apify (docs/captura-automatica.md). Construida y
// APAGADA: sin el secreto APIFY_TOKEN todo responde "no configurado" y nada llama a Apify; con él, además hace falta
// encenderla en Ajustes (captura_config, S98/S102). La lógica está en manejador.js (probada con Vitest, sin red);
// acá solo se lee el entorno y se arma.
//
// verify_jwt = false (supabase/config.toml): la valida ella misma. Las acciones del Radar exigen el JWT de un miembro
// (repo.usuarioDeToken con Auth + `miembros`); las de pg_cron, el header x-radar-cron = CAPTURA_CRON_SECRET; el webhook
// de Apify, x-radar-webhook = CAPTURA_WEBHOOK_SECRET. Ninguna de esas dos entradas trae un JWT: por eso no puede ser
// verify_jwt = true.
//
// Secretos (solo en Supabase → Edge Functions; nunca en el repo, .env, VITE_* ni Vercel): APIFY_TOKEN,
// CAPTURA_CRON_SECRET, CAPTURA_WEBHOOK_SECRET. SUPABASE_URL, la clave secreta y la pública los inyecta Supabase.
// RADAR_ORIGENES (opcional) suma orígenes CORS, como en admin-usuarios.
//
// Desplegar (lo hace quien administra Supabase; docs/salida-v5.md):
//   npx supabase functions deploy captura --project-ref <ref>
// Versión ~2.117 (la del frontend); con "~" y no la exacta para que scripts/chequeo-datos.js no la lea como un correo.
import { createClient } from 'npm:@supabase/supabase-js@~2.117.2';
import { crearManejador } from './manejador.js';
import { crearApify } from './apify.js';
import { crearRepo } from './repo.js';
import { crearRepoHistorias } from './repo-historias.js';
import { crearAlmacen, crearDescargar } from './historias-corrida.js';
import { crearResolverCorto } from './resolver.js';
import { origenesDeEntorno } from '../admin-usuarios/reglas.js';

const deJson = (nombre: string): string | undefined => {
  try { return JSON.parse(Deno.env.get(nombre) || '{}')?.default; } catch { return undefined; }
};
const url = Deno.env.get('SUPABASE_URL') ?? '';
const secreta = deJson('SUPABASE_SECRET_KEYS') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const publica = deJson('SUPABASE_PUBLISHABLE_KEYS') || Deno.env.get('SUPABASE_ANON_KEY') || '';
if (!url || !secreta || !publica) console.error('captura: faltan SUPABASE_URL o las claves en el entorno');

const sinSesion = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const admin = createClient(url, secreta, { auth: sinSesion });
// Con la sesión de quien llama: para preguntar si ve una campaña con SU RLS.
const comoUsuario = (token: string) =>
  createClient(url, publica, { auth: sinSesion, global: { headers: { Authorization: `Bearer ${token}` } } });

const token = Deno.env.get('APIFY_TOKEN') ?? '';
const apify = token ? crearApify({ token }) : null;

Deno.serve(crearManejador({
  repo: { ...crearRepo(admin, { comoUsuario }), ...crearRepoHistorias(admin) },
  apify,
  // S100: el bucket privado `historias` (subir y borrar, con la clave secreta) y la descarga de las imágenes
  almacen: crearAlmacen(admin),
  descargar: crearDescargar(),
  secretos: { cron: Deno.env.get('CAPTURA_CRON_SECRET') ?? '', webhook: Deno.env.get('CAPTURA_WEBHOOK_SECRET') ?? '' },
  webhookUrl: `${url.replace(/\/+$/, '')}/functions/v1/captura/webhook`,
  resolverCorto: crearResolverCorto(),
  origenesExtra: origenesDeEntorno(Deno.env.get('RADAR_ORIGENES')),
}));
