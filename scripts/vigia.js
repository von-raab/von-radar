// S51 · Lógica de la vigilancia diaria de producción (pruebas/vigia/vigia.spec.mjs y
// .github/workflows/vigilancia-produccion.yml). Sin dependencias: la usan el spec de Playwright y el workflow.
//
//   node scripts/vigia.js resumen <resultado.json> <enlace a la corrida>   imprime el cuerpo del issue
//   node scripts/vigia.js errores <salida.md> <enlace a la corrida>        (S69) cuenta errores_cliente de 24 h
//   node scripts/vigia.js aviso <resultado.json>                           (S75) la ::notice si el CAPTCHA está activo
//
// S75 · Con el CAPTCHA de Supabase encendido la vigía no puede entrar con sesión (Supabase no exime a ningún usuario):
// el recorrido comprueba sin sesión que la página carga y que la API responde, y `errores` se salta, en verde y con
// una ::notice (AVISO_CAPTCHA).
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
// POST que no escriben datos del Radar: entrar o renovar la sesión, firmar las URLs de las fotos y (mejoras) preguntar
// si un enlace público sirve (enlace_publico_estado es `stable`: solo lee).
const POST_PERMITIDOS = [/\/auth\/v1\/token(\?|$)/, /\/storage\/v1\/object\/sign\//,
  /\/rest\/v1\/rpc\/enlace_publico_estado(\?|$)/];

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
  const cab = `La vigilancia de producción del ${fecha} encontró problemas en producción.`;
  const pie = `Corrida: ${enlace}\n\nSin datos personales ni capturas: el detalle está en el log de la corrida.`;
  if (!Array.isArray(fallos)) {
    return `${cab}\n\nLa prueba no terminó (no dejó resultado): puede ser el login, la red o producción caída. Mira el log.\n\n${pie}`;
  }
  const lineas = [...new Set(fallos.map((f) =>
    `- **${limpiarTexto(f.vista)}** · ${TIPOS[f.tipo] || limpiarTexto(f.tipo)}: ${limpiarTexto(f.detalle)}`))];
  const resto = lineas.length > MAX ? `\n\n…y ${lineas.length - MAX} más.` : '';
  return `${cab}\n\n${lineas.slice(0, MAX).join('\n')}${resto}\n\n${pie}`;
};

// Salida v4 · Lo que recorre la vigía (pruebas/vigia/vigia.spec.mjs), en este orden. El usuario vigía es `equipo`: desde
// S79, en B el equipo no ve Estadística, Reportes ni lo de Más (calculo/permisos.js), y Audiencia la abre desde la
// plantilla de un creador, no desde su barra (2026-11-16), así que la vigía recorre los botones de su barra. `id` es
// la vista de irA; scripts/vigia.test.js revisa que el rol equipo la vea.
export const VISTAS_VIGIA = Object.freeze([
  { id: 'busca', nombre: 'Creadores', boton: '#navBusca', visible: '#vBusca:not(.oculto)', listo: '#grid .carta' },
  { id: 'camps', nombre: 'Campañas', boton: '#navCamps', visible: '#vCamps:not(.oculto)' },
  { id: 'clientes', nombre: 'Clientes', boton: '#navClientes', visible: '#vClientes:not(.oculto)' },
  { id: 'scout', nombre: 'Scouting', boton: '#navScout', visible: '#vScout:not(.oculto)' },
  { id: 'home', nombre: 'Home', boton: '#navHome', visible: '#vHome:not(.oculto)', listo: '#hKpis .hk' },
]);

// Mejoras · operacion-4: lo que abren los clientes y el manual, revisado SIN SESIÓN y antes de entrar (también con el
// CAPTCHA activo). La página pública con un enlace que no existe pasa por todo lo que pasa un cliente: Vercel la sirve
// (rewrite de /p/), baja su JS y le pregunta a la base por el enlace (RPC enlace_publico_estado, como anon); tiene que
// terminar en "Enlace no válido" sin errores de consola. El token tiene la forma de uno real (43 caracteres
// base64url, calculo/enlaces.js) para que la página no corte antes de preguntar; los reales son 32 bytes al azar.
// scripts/vigia.test.js revisa que el texto y los selectores sigan siendo los de la página y del manual.
export const TOKEN_INVENTADO = 'vigia-enlace-inventado-no-existe-en-la-base';
export const PAGINAS_SIN_SESION = Object.freeze([
  { nombre: 'Página pública', ruta: `/p/lista/${TOKEN_INVENTADO}`, listo: '#pub[data-estado="no_valido"]',
    titulo: '#pub .pub-tit', texto: 'Enlace no válido' },
  { nombre: 'Manual', ruta: '/manual.html', listo: '#manual h2' },
]);

/** Los nombres de `nombres` que no están en `env` o están vacíos. */
export const secretosFaltantes = (env, nombres) => nombres.filter((n) => !String(env[n] ?? '').trim());

// S69 · errores_cliente: más de esto en 24 h es un aviso.
export const UMBRAL_ERRORES = 20;
export const hayQueAvisar = (n) => n > UMBRAL_ERRORES;

// S75 · El CAPTCHA activo no es un fallo de producción.
export const AVISO_CAPTCHA = 'CAPTCHA activo: la vigía no entra con sesión';
/** Auth pidió el CAPTCHA al entrar: la vigía no puede usar la sesión. */
export class CaptchaActivo extends Error {
  constructor() { super(AVISO_CAPTCHA); this.name = 'CaptchaActivo'; }
}
/** true si la respuesta de Auth es la del CAPTCHA (error_code captcha_failed). */
const pideCaptcha = (cuerpo) => cuerpo?.error_code === 'captcha_failed' || /captcha/i.test(String(cuerpo?.msg ?? ''));

/**
 * La ::notice para el log de Actions si el recorrido encontró el CAPTCHA activo ('' si no).
 * @param {{captcha?: boolean} | null} resultado lo que dejó el recorrido en $VIGIA_RESULTADO
 */
export const avisoCaptcha = (resultado) => (resultado?.captcha
  ? `::notice title=Vigilancia de producción::${AVISO_CAPTCHA}: comprobó sin sesión que la página carga y que la API `
    + 'responde. Las vistas y los errores de la app no se revisaron (docs/despliegue.md, paso 6).'
  : '');

/** La API contesta como en supabase-sin-pausas.yml: 200, o 401 con 42501 (anon sin permisos sobre la tabla). */
export const apiResponde = (status, codigo) => status === 200 || (status === 401 && codigo === '42501');

/** La consulta liviana de supabase-sin-pausas, sin sesión. Nunca lanza: {ok, status} (status 0 si no hubo respuesta). */
export const comprobarApi = async ({ url, clave, fetch = globalThis.fetch }) => {
  try {
    const r = await fetch(`${String(url).replace(/\/+$/, '')}/rest/v1/miembros?select=email&limit=1`, {
      headers: { apikey: clave, Accept: 'application/json' }, signal: AbortSignal.timeout(30_000),
    });
    const cuerpo = await r.json().catch(() => null);
    const codigo = cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo) ? String(cuerpo.code ?? '') : '';
    return { ok: apiResponde(r.status, codigo), status: r.status };
  } catch {
    return { ok: false, status: 0 };
  }
};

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
  if (!login.ok) {
    if (pideCaptcha(await login.json().catch(() => null))) throw new CaptchaActivo();
    throw new Error(`El usuario vigía no pudo entrar a Supabase (HTTP ${login.status}).`);
  }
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
      if (e instanceof CaptchaActivo) {
        console.log(`::notice title=Vigilancia de producción::${AVISO_CAPTCHA}: no se contaron los errores de la app.`);
        process.exit(0);
      }
      console.log(`::error title=Vigilancia de producción::${limpiarTexto(e.message)}`);
      process.exit(1);
    }
    process.exit(0);
  }
  if (orden === 'aviso') {
    let resultado = null;
    try { resultado = JSON.parse(readFileSync(archivo, 'utf8')); } catch { /* sin resultado: nada que avisar */ }
    const aviso = avisoCaptcha(resultado);
    if (aviso) console.log(aviso);
    process.exit(0);
  }
  if (orden !== 'resumen') {
    console.error('uso: node scripts/vigia.js resumen <resultado.json> <enlace> | errores <salida.md> <enlace> | aviso <resultado.json>');
    process.exit(2);
  }
  let fallos = null;
  try { fallos = JSON.parse(readFileSync(archivo, 'utf8')).fallos ?? null; } catch { /* sin resultado */ }
  process.stdout.write(resumenIssue({ fallos, enlace, fecha }));
}
