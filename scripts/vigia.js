// S51 · Lógica de la vigilancia diaria de producción (pruebas/vigia/vigia.spec.mjs y
// .github/workflows/vigilancia-produccion.yml). Sin dependencias: la usan el spec de Playwright y el workflow.
//
//   node scripts/vigia.js resumen <resultado.json> <enlace a la corrida>   imprime el cuerpo del issue
//   node scripts/vigia.js errores <salida.md> <enlace a la corrida>        (S69) cuenta errores_cliente de 24 h
//
// `errores` entra a Supabase con el usuario vigía (VIGIA_USUARIO, VIGIA_CLAVE; URL y clave pública en
// VITE_SUPABASE_URL y VITE_SUPABASE_PUBLISHABLE_KEY) y llama a la RPC errores_recientes(), que devuelve solo un
// número. Imprime el conteo; si pasa de UMBRAL_ERRORES escribe en <salida.md> el cuerpo del aviso (el workflow
// comenta el issue `vigia` abierto o abre uno `errores`). Entrar y consultar también cuenta como actividad de la base.
//
// Nada de lo que sale de acá (log, issue) puede traer datos personales: todo texto que viene del navegador pasa
// por limpiarTexto, y el issue lleva solo vista, tipo de fallo y un mensaje recortado.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const LECTURA = new Set(['GET', 'HEAD', 'OPTIONS']);
// POST que no escriben datos del Radar: entrar o renovar la sesión, y firmar las URLs de las fotos.
const POST_PERMITIDOS = [/\/auth\/v1\/token(\?|$)/, /\/storage\/v1\/object\/sign\//];

/** true si el pedido escribiría algo (la vigía lo contesta sin dejarlo salir). */
export const esEscritura = (metodo, url) => {
  const m = String(metodo).toUpperCase();
  if (LECTURA.has(m)) return false;
  return !(m === 'POST' && POST_PERMITIDOS.some((re) => re.test(url)));
};

/** Quita correos, RUT, números largos, claves y la consulta de las URLs, y recorta a 200 caracteres. */
export const limpiarTexto = (t) => String(t ?? '')
  .replace(/(https?:\/\/[^\s?#"']+)\?[^\s"']*/g, '$1?…')
  .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+/g, '[correo]')
  .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[clave]')
  .replace(/\bsb_(publishable|secret)_[\w-]+/g, '[clave]')
  .replace(/\+?\d[\d.\- ]{4,}[\dkK]\b/g, '[número]')
  .slice(0, 200);

const TIPOS = { vista: 'vista', consola: 'consola', csp: 'CSP' };
const MAX = 20;

/**
 * El cuerpo del issue. `fallos` null = la prueba no dejó resultado (se cayó antes de terminar).
 * @param {{fallos: {tipo: string, vista: string, detalle: string}[] | null, enlace: string, fecha: string}} r
 */
export const resumenIssue = ({ fallos, enlace, fecha }) => {
  const cab = `La vigilancia de producción del ${fecha} encontró problemas en la versión B.`;
  const pie = `Corrida: ${enlace}\n\nSin datos personales ni capturas: el detalle está en el log de la corrida.`;
  if (!Array.isArray(fallos)) {
    return `${cab}\n\nLa prueba no terminó (no dejó resultado): puede ser el login, la red o producción caída. Mira el log.\n\n${pie}`;
  }
  const lineas = [...new Set(fallos.map((f) =>
    `- **${limpiarTexto(f.vista)}** · ${TIPOS[f.tipo] || limpiarTexto(f.tipo)}: ${limpiarTexto(f.detalle)}`))];
  const resto = lineas.length > MAX ? `\n\n…y ${lineas.length - MAX} más.` : '';
  return `${cab}\n\n${lineas.slice(0, MAX).join('\n')}${resto}\n\n${pie}`;
};

/** Los nombres de `nombres` que no están en `env` o están vacíos. */
export const secretosFaltantes = (env, nombres) => nombres.filter((n) => !String(env[n] ?? '').trim());

// S69 · errores_cliente: más de esto en 24 h es un aviso.
export const UMBRAL_ERRORES = 20;
export const hayQueAvisar = (n) => n > UMBRAL_ERRORES;

/**
 * Cuántos errores_cliente llegaron en las últimas 24 h, con la sesión del usuario vigía (rol `equipo`). Los errores
 * que lanza no traen la respuesta ni las claves: solo qué paso falló y el status.
 */
export const contarErrores = async ({ url, clave, usuario, contrasena, fetch = globalThis.fetch }) => {
  const base = String(url).replace(/\/+$/, '');
  const json = { 'Content-Type': 'application/json', apikey: clave };
  const login = await fetch(`${base}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: json, body: JSON.stringify({ email: usuario, password: contrasena }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!login.ok) throw new Error(`El usuario vigía no pudo entrar a Supabase (HTTP ${login.status}).`);
  const { access_token: token } = await login.json();
  if (!token) throw new Error('Supabase no devolvió la sesión del usuario vigía.');
  const rpc = await fetch(`${base}/rest/v1/rpc/errores_recientes`, {
    method: 'POST', headers: { ...json, Authorization: `Bearer ${token}` }, body: '{}',
    signal: AbortSignal.timeout(30_000),
  });
  if (!rpc.ok) throw new Error(`La RPC errores_recientes falló (HTTP ${rpc.status}).`);
  const n = await rpc.json();
  if (!Number.isInteger(n) || n < 0) throw new Error('La RPC errores_recientes no devolvió un número.');
  return n;
};

/** El cuerpo del aviso de errores: solo el conteo, dónde mirarlos y la corrida. */
export const cuerpoErrores = ({ n, enlace, fecha }) =>
  `La vigilancia del ${fecha} contó **${n} errores de la app** en las últimas 24 h (el aviso salta con más de `
  + `${UMBRAL_ERRORES}).\n\nUn admin los ve agrupados por mensaje en el Radar: **Eficiencia** (sección de errores de los últimos 7 días). Si es `
  + 'uno solo repetido, suele ser un bug de una vista; si son muchos distintos, mira si hubo un despliegue ese día.'
  + `\n\nCorrida: ${enlace}\n\nSin mensajes ni datos personales: solo el conteo.`;

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [orden, archivo, enlace = ''] = process.argv.slice(2);
  const fecha = new Date().toISOString().slice(0, 10);
  if (orden === 'errores') {
    const env = process.env;
    const faltan = secretosFaltantes(env, ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'VIGIA_USUARIO', 'VIGIA_CLAVE']);
    if (faltan.length || !archivo) {
      console.log(`::error title=Vigilancia de producción::Faltan ${faltan.join(', ') || 'argumentos'} para contar los errores de la app; ver docs/operacion.md.`);
      process.exit(1);
    }
    try {
      const n = await contarErrores({ url: env.VITE_SUPABASE_URL, clave: env.VITE_SUPABASE_PUBLISHABLE_KEY,
        usuario: env.VIGIA_USUARIO, contrasena: env.VIGIA_CLAVE });
      console.log(`Errores de la app en las últimas 24 h: ${n} (aviso con más de ${UMBRAL_ERRORES}).`);
      if (hayQueAvisar(n)) writeFileSync(archivo, cuerpoErrores({ n, enlace, fecha }));
    } catch (e) {
      console.log(`::error title=Vigilancia de producción::${limpiarTexto(e.message)}`);
      process.exit(1);
    }
    process.exit(0);
  }
  if (orden !== 'resumen') {
    console.error('uso: node scripts/vigia.js resumen <resultado.json> <enlace> | errores <salida.md> <enlace>');
    process.exit(2);
  }
  let fallos = null;
  try { fallos = JSON.parse(readFileSync(archivo, 'utf8')).fallos ?? null; } catch { /* sin resultado */ }
  process.stdout.write(resumenIssue({ fallos, enlace, fecha }));
}
