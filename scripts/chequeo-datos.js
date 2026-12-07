// S23: el repo no puede contener datos personales. Falla (salida 1) si un archivo versionado es un archivo de datos
// (*.xlsx, *.xls, datos.json) o trae un RUT chileno o un correo que no sea @vonraab.com ni de un dominio de ejemplo.
//
//   node scripts/chequeo-datos.js            revisa lo versionado (git ls-files)
//   node scripts/chequeo-datos.js <archivos> revisa solo esos archivos
//
// Solo imprime RUTAS y CONTEOS, nunca el texto que coincide: son datos personales.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

export const RUT = /\b\d{1,2}\.\d{3}\.\d{3}-[\dkK]\b/g;
// El último tramo del dominio tiene que ser letras: `setup-node@v7.1.0` o `supabase-js@2.118.0` son versiones, no correos.
export const CORREO = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})(?![A-Za-z0-9-])/g;
/** Dominios que no son de una persona real: el de Von Raab y los reservados para ejemplos (RFC 2606) y pruebas. */
export const DOMINIOS_OK = new Set([
  'vonraab.com', 'example.com', 'example.org', 'example.net', 'users.noreply.github.com', 'noreply.github.com',
  // inventados que ya usan los tests, los placeholders de la UI y la config de Supabase local
  'ejemplo.cl', 'correo.cl', 'email.com', 'notvonraab.com',
]);
/** RUT de ejemplo: placeholders de la UI y vectores de prueba del validador (src/calculo/rut.test.js). Cualquier otro falla. */
export const RUT_OK = new Set([
  '12.345.678-4', '12.345.678-5', '12.345.678-9', '12.345.678-K', '11.111.111-1',
  '1.000.000-9', '10.000.004-0', '10.000.004-K', '10.000.030-0', '10.000.030-K',
]);
/** Vale el dominio de la lista o un subdominio de los de ejemplo (p. ej. un caso negativo `vonraab.com.example.com`). */
const dominioOk = d => DOMINIOS_OK.has(d) || /(^|\.)(example\.(com|org|net)|ejemplo\.cl)$/.test(d);
const NOMBRE_DE_DATOS = /\.(xlsx|xlsm|xls)$|(^|\/)datos\.json$/i;
/** Archivos que no se revisan: binarios, el lock y las poses base64 (no traen texto de personas). */
export const SALTAR = /\.(png|jpe?g|webp|gif|ico|woff2?|pdf)$|(^|\/)package-lock\.json$|(^|\/)src\/ui\/kal\.js$/i;

/** @param {string} ruta @param {string} texto @returns {string[]} problemas, sin ningún dato dentro */
export const revisar = (ruta, texto) => {
  const problemas = [];
  if (NOMBRE_DE_DATOS.test(ruta)) problemas.push('es un archivo de datos (xlsx o datos.json)');
  const ruts = (texto.match(RUT) || []).filter(r => !RUT_OK.has(r.toUpperCase())).length;
  if (ruts) problemas.push(`${ruts} patrón(es) de RUT`);
  const correos = [...texto.matchAll(CORREO)].filter(m => !dominioOk(m[1].toLowerCase())).length;
  if (correos) problemas.push(`${correos} correo(s) fuera de @vonraab.com y de los dominios de ejemplo`);
  return problemas;
};

const principal = () => {
  const args = process.argv.slice(2);
  const archivos = args.length ? args
    : execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\0').filter(Boolean);
  let malos = 0;
  for (const ruta of archivos) {
    let texto = '';
    if (!SALTAR.test(ruta)) {
      try { texto = readFileSync(ruta, 'latin1'); } catch { continue; } // borrado en el árbol de trabajo: nada que revisar
    }
    const problemas = revisar(ruta, texto);
    if (problemas.length) { malos++; console.error(`${ruta}: ${problemas.join('; ')}`); }
  }
  if (malos) {
    console.error(`\nDatos personales en ${malos} archivo(s) versionado(s). Sácalos del repo (CLAUDE.md, "Datos personales").`);
    process.exit(1);
  }
  console.log(`Sin datos personales en ${archivos.length} archivos versionados.`);
};

if (process.argv[1] && basename(process.argv[1]) === 'chequeo-datos.js') principal();
