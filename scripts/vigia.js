// S51 · Lógica de la vigilancia diaria de producción (pruebas/vigia/vigia.spec.mjs y
// .github/workflows/vigilancia-produccion.yml). Sin dependencias: la usan el spec de Playwright y el workflow.
//
//   node scripts/vigia.js resumen <resultado.json> <enlace a la corrida>   imprime el cuerpo del issue
//
// Nada de lo que sale de acá (log, issue) puede traer datos personales: todo texto que viene del navegador pasa
// por limpiarTexto, y el issue lleva solo vista, tipo de fallo y un mensaje recortado.
import { readFileSync } from 'node:fs';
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

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [orden, archivo, enlace = ''] = process.argv.slice(2);
  if (orden !== 'resumen') {
    console.error('uso: node scripts/vigia.js resumen <resultado.json> <enlace>');
    process.exit(2);
  }
  let fallos = null;
  try { fallos = JSON.parse(readFileSync(archivo, 'utf8')).fallos ?? null; } catch { /* sin resultado */ }
  process.stdout.write(resumenIssue({ fallos, enlace, fecha: new Date().toISOString().slice(0, 10) }));
}
