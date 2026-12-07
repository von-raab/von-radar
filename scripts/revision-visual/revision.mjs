// La revisión visual: compara cómo se ven las pantallas del Radar entre dos versiones del código, sin Docker ni
// Supabase. Para después de una limpieza o un cambio de CSS que no debería verse.
//
//   npm run revision-visual -- <antes> [despues] [opciones]
//
// <antes> y [despues] son referencias de git (origin/v5, HEAD~3, un hash…). Sin [despues], se compara contra el árbol
// actual: lo versionado y lo nuevo sin ignorar, tal como está en el disco (con los cambios sin commit). Para comparar
// solo lo commiteado, pasa HEAD.
//
// Por cada versión: copia el código a una carpeta temporal fuera del repo (git archive; el árbol actual, archivo por
// archivo), usa el node_modules del repo si su package-lock.json es igual (si no, `npm ci` en la copia), arma el build
// de test (`npm run build:test`, con VITE_SUPABASE_URL=http://127.0.0.1:54321 y una publishable key inventada), lo
// sirve con `vite preview --mode test` en un puerto libre y lo captura contra la base de mentira (capturar.mjs). Al
// final compara (comparar.mjs) e imprime "N pares, M iguales" con cada diferencia. Las capturas quedan en una carpeta
// temporal fuera del repo, que se nombra al final; los servidores se apagan y las copias se borran SIEMPRE, aunque algo
// falle o se corte con Ctrl+C. También dice qué vistas quedaron más anchas que la pantalla (hay que deslizar de lado) y
// qué las ensancha, y qué se monta sobre su vecino de fila (un texto más ancho que su columna sobre un botón). Sale con
// 0 si todo es igual, 1 si algo cambió, una vista no se pudo abrir o una del después es más ancha que la pantalla o
// tiene algo montado, 2 si falló.
// Detalle: docs/arquitectura/pruebas.md, "Revisión visual".
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, closeSync, readdirSync, readFileSync, rmSync,
  symlinkSync, unlinkSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { SUPA, CLAVE_PUBLICA } from './base-falsa.mjs';
import { capturar, elegir, lineasDesborde, lineasMontados, VISTAS, ANCHOS, ANCHOS_DESBORDE, TEMAS } from './capturar.mjs';
import { compararCarpetas, resumen } from './comparar.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ESPERA_SERVIDOR_MS = 30000;
const ESPERA_APAGADO_MS = 5000;

export const AYUDA = `Uso: npm run revision-visual -- <antes> [despues] [opciones]

  <antes>, [despues]   referencias de git (origin/v5, HEAD~3, un hash). Sin [despues]: el árbol actual,
                       con los cambios sin commit. Para comparar solo lo commiteado, pasa HEAD.

Opciones:
  --vistas a,b         solo esas vistas (hay: ${VISTAS.map(v => v.nombre).join(', ')})
  --anchos 1280,390    esos anchos en px, de 240 a 3840 (si no: ${ANCHOS.join(', ')})
  --temas claro,oscuro solo esos temas (hay: ${Object.keys(TEMAS).join(', ')})
  --detalle            por cada par distinto: la diferencia más grande, los tramos, las zonas y una imagen
                       antes | después | lo distinto, en <salida>/diferencias/
  --salida <carpeta>   dónde dejar las capturas (fuera del repo; vacía o nueva). Por defecto, una temporal
  --ayuda              esto

Dice también qué vistas quedaron más anchas que la pantalla (hay que deslizar de lado) y qué las ensancha: en
los anchos que captura y, sin capturar, en ${ANCHOS_DESBORDE.join(' y ')} px (en el primer tema).
Sale con 0 si todo es igual, 1 si algo cambió, una vista no se pudo abrir o una del después es más ancha que
la pantalla, 2 si algo falló.`;

/**
 * Lee los argumentos. Lanza con un mensaje si sobran o faltan.
 * @param {string[]} argv
 */
export const leerArgs = argv => {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
    vistas: { type: 'string' }, anchos: { type: 'string' }, temas: { type: 'string' },
    detalle: { type: 'boolean', default: false }, salida: { type: 'string' }, ayuda: { type: 'boolean', short: 'h', default: false },
  } });
  if (values.ayuda) return { ayuda: true };
  if (positionals.length < 1 || positionals.length > 2) throw new Error('Falta <antes> (o sobran argumentos).');
  const [antes, despues = null] = positionals;
  return { ayuda: false, antes, despues, detalle: values.detalle, salida: values.salida ?? null, ...elegir(values) };
};

/** ¿`ruta` (absoluta) queda fuera de `raiz`? @param {string} ruta @param {string} raiz */
export const fueraDe = (ruta, raiz) => {
  const r = relative(raiz, ruta);
  return r !== '' && (r.startsWith('..') || isAbsolute(r));
};

/**
 * Las líneas de consola que aparecen en una versión y no en la otra, por tema y ancho.
 * @param {Record<string, string[]>} antes @param {Record<string, string[]>} despues
 * @returns {{nuevas: string[], idas: string[]}}
 */
export const cambiosDeConsola = (antes, despues) => {
  const todas = c => new Set(Object.entries(c).flatMap(([clave, ls]) => ls.map(l => `${clave}: ${l}`)));
  const [a, d] = [todas(antes), todas(despues)];
  return { nuevas: [...d].filter(l => !a.has(l)), idas: [...a].filter(l => !d.has(l)) };
};

/**
 * Con qué sale el comando: 1 si algún par cambió, una vista no se pudo abrir (en cualquiera de las dos versiones) o
 * una vista del después quedó más ancha que la pantalla o con algo montado sobre su vecino de fila; si no, 0. Un
 * desborde o un montado que ya estaba antes no basta para salir con 1 si el después lo arregló.
 * @param {{distintos: unknown[], antes: {fallos: unknown[]},
 *   despues: {fallos: unknown[], desbordes: unknown[], montados: unknown[]}}} o
 */
export const codigoDeSalida = ({ distintos, antes, despues }) =>
  distintos.length || antes.fallos.length || despues.fallos.length || despues.desbordes.length || despues.montados.length ? 1 : 0;

/* ---------- procesos y carpetas que hay que soltar siempre ---------- */

/** @type {Set<import('node:child_process').ChildProcess>} */
const HIJOS = new Set();
/** @type {string[]} */
const CARPETAS = [];
/** Dónde quedan las capturas (para decirlo también si se corta). */
let salidaActual = '';

/** Lanza un proceso en su propio grupo (para apagarlo con todo lo que abra), con la salida a un log. */
const lanzar = (cmd, args, { cwd, env, log }) => {
  const fd = openSync(log, 'a');
  const hijo = spawn(cmd, args, { cwd, env, stdio: ['ignore', fd, fd], detached: true });
  closeSync(fd);
  HIJOS.add(hijo);
  hijo.once('exit', () => HIJOS.delete(hijo));
  return hijo;
};
const matar = (hijo, senal) => { try { process.kill(-hijo.pid, senal); } catch { /* ya no estaba */ } };
const colaDe = (log, n = 25) => { try { return readFileSync(log, 'utf8').trimEnd().split('\n').slice(-n).join('\n'); } catch { return ''; } };

/** Corre un comando hasta que termine; si sale con error, lanza con el final de su log. */
const correr = (cmd, args, o) => new Promise((ok, mal) => {
  const hijo = lanzar(cmd, args, o);
  hijo.once('error', mal);
  hijo.once('exit', codigo => codigo === 0 ? ok() : mal(new Error(`${cmd} ${args.join(' ')} salió con ${codigo}:\n${colaDe(o.log)}`)));
});

const apagar = async () => {
  const vivos = [...HIJOS];
  vivos.forEach(h => matar(h, 'SIGTERM'));
  await Promise.all(vivos.map(h => new Promise(ok => {
    if (h.exitCode !== null || h.signalCode !== null) return ok();
    const t = setTimeout(() => { matar(h, 'SIGKILL'); ok(); }, ESPERA_APAGADO_MS);
    h.once('exit', () => { clearTimeout(t); ok(); });
  })));
};
/** Borra las copias: antes, el enlace a node_modules del repo (para no seguirlo nunca). */
const borrar = () => {
  for (const c of CARPETAS.splice(0)) {
    for (const v of existsSync(c) ? readdirSync(c) : []) {
      const enlace = join(c, v, 'node_modules');
      try { if (lstatSync(enlace).isSymbolicLink()) unlinkSync(enlace); } catch { /* no estaba */ }
    }
    rmSync(c, { recursive: true, force: true });
  }
};
/** Para Ctrl+C: sin esperar a nadie. */
const soltarYa = () => { [...HIJOS].forEach(h => matar(h, 'SIGKILL')); borrar(); };

/* ---------- cada versión ---------- */

const git = (...args) => execFileSync('git', ['-C', RAIZ, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const resolverRef = ref => {
  try { return git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`); }
  catch { throw new Error(`"${ref}" no es una referencia de git de este repo (¿falta un git fetch?)`); }
};

/** Copia el código de la versión a `dir`: la referencia con git archive, o el árbol actual archivo por archivo. */
const copiarCodigo = (version, dir) => {
  mkdirSync(dir);
  if (version.sha) {
    const tar = execFileSync('git', ['-C', RAIZ, 'archive', '--format=tar', version.sha], { maxBuffer: 1 << 30 });
    execFileSync('tar', ['-x', '-f', '-', '-C', dir], { input: tar });
    return;
  }
  const archivos = git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0');
  for (const f of new Set(archivos)) {
    if (!f || f.endsWith('/') || !existsSync(join(RAIZ, f))) continue;   // borrado sin commit, o un repo adentro
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    cpSync(join(RAIZ, f), join(dir, f), { verbatimSymlinks: true });
  }
};

/** El entorno del build: sin ninguna VITE_ de afuera, con la base de mentira y sin CAPTCHA. */
const entornoBuild = () => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITE_'))),
  VITE_SUPABASE_URL: SUPA, VITE_SUPABASE_PUBLISHABLE_KEY: CLAVE_PUBLICA, VITE_TURNSTILE_SITE_KEY: '',
});

const preparar = async (version, trabajo) => {
  const dir = join(trabajo, version.nombre);
  copiarCodigo(version, dir);
  const lock = f => { try { return readFileSync(join(f, 'package-lock.json')); } catch { return null; } };
  const mismo = !version.sha || lock(dir)?.equals(lock(RAIZ));
  if (mismo) symlinkSync(join(RAIZ, 'node_modules'), join(dir, 'node_modules'), 'dir');
  else {
    console.log(`  su package-lock.json no es el del repo: npm ci en la copia (tarda un poco)`);
    await correr('npm', ['ci', '--no-audit', '--no-fund'], { cwd: dir, env: process.env, log: join(trabajo, `npm-ci-${version.nombre}.log`) });
  }
  await correr('npm', ['run', 'build:test'], { cwd: dir, env: entornoBuild(), log: join(trabajo, `build-${version.nombre}.log`) });
  return dir;
};

const puertoLibre = () => new Promise((ok, mal) => {
  const s = createServer();
  s.once('error', mal);
  s.listen(0, '127.0.0.1', () => { const { port } = /** @type {import('node:net').AddressInfo} */ (s.address()); s.close(() => ok(port)); });
});

/** Sirve dist-test/ de la copia con vite preview --mode test y espera a que conteste. */
const servir = async (version, trabajo) => {
  const puerto = await puertoLibre();
  const log = join(trabajo, `servidor-${version.nombre}.log`);
  const vite = join(version.dir, 'node_modules', 'vite', 'bin', 'vite.js');
  const hijo = lanzar(process.execPath, [vite, 'preview', '--mode', 'test', '--host', '127.0.0.1', '--port', String(puerto), '--strictPort'],
    { cwd: version.dir, env: entornoBuild(), log });
  const url = `http://127.0.0.1:${puerto}`;
  const hasta = Date.now() + ESPERA_SERVIDOR_MS;
  while (Date.now() < hasta) {
    if (hijo.exitCode !== null) throw new Error(`vite preview (${version.nombre}) se cerró:\n${colaDe(log)}`);
    try { if ((await fetch(url + '/')).ok) return url; } catch { /* todavía no */ }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error(`vite preview (${version.nombre}) no contestó en ${ESPERA_SERVIDOR_MS / 1000} s:\n${colaDe(log)}`);
};

const segundos = ms => `${Math.round(ms / 1000)} s`;

const principal = async () => {
  const o = leerArgs(process.argv.slice(2));
  if (o.ayuda) { console.log(AYUDA); return 0; }
  if (!existsSync(join(RAIZ, 'node_modules', 'vite'))) throw new Error('Falta node_modules: corre npm ci en el repo primero.');
  const versiones = [
    { nombre: 'antes', etiqueta: o.antes, sha: resolverRef(o.antes) },
    o.despues ? { nombre: 'despues', etiqueta: o.despues, sha: resolverRef(o.despues) } : { nombre: 'despues', etiqueta: 'el árbol actual', sha: null },
  ];
  if (!fueraDe(tmpdir(), RAIZ)) throw new Error(`La carpeta temporal (${tmpdir()}) está dentro del repo: cambia TMPDIR.`);
  const salida = o.salida ? resolve(o.salida) : mkdtempSync(join(tmpdir(), 'radar-revision-visual-'));
  if (!fueraDe(salida, RAIZ)) throw new Error(`--salida tiene que quedar fuera del repo (${RAIZ}).`);
  if (existsSync(salida) && readdirSync(salida).length) throw new Error(`--salida tiene que ser una carpeta nueva o vacía: ${salida}`);
  mkdirSync(salida, { recursive: true });
  salidaActual = salida;
  const trabajo = mkdtempSync(join(tmpdir(), 'radar-revision-visual-codigo-'));
  CARPETAS.push(trabajo);
  const inicio = Date.now();
  try {
    for (const v of versiones) {
      console.log(`Armando ${v.nombre}: ${v.etiqueta}${v.sha ? ` (${v.sha.slice(0, 7)})` : ''}`);
      v.dir = await preparar(v, trabajo);
    }
    for (const v of versiones) v.url = await servir(v, trabajo);
    for (const v of versiones) {
      const medir = ANCHOS_DESBORDE.filter(a => !o.anchos.includes(a));
      console.log(`Capturando ${v.nombre} (${o.vistas.length} vistas × ${o.anchos.length} anchos × ${o.temas.length} temas)` +
        (medir.length ? `; el ancho de la página, también en ${medir.join(' y ')} px` : ''));
      v.r = await capturar({ base: v.url, salida: join(salida, v.nombre), vistas: o.vistas, anchos: o.anchos, temas: o.temas,
        medir, avisar: t => console.log(t) });
    }
    await apagar();
    const c = await compararCarpetas(join(salida, 'antes'), join(salida, 'despues'),
      { diferencias: o.detalle ? join(salida, 'diferencias') : undefined });
    const [antes, despues] = versiones.map(v => v.r);
    console.log('');
    resumen(c, { detalle: o.detalle }).forEach(l => console.log(l));
    for (const v of versiones) {
      if (v.r.fallos.length) console.log(`\nVistas que no se pudieron abrir en ${v.nombre}:\n  ${v.r.fallos.join('\n  ')}`);
      if (v.r.desconocidos.length) {
        console.log(`\nLa base de mentira no supo contestar en ${v.nombre} (agrégalo a scripts/revision-visual/base-falsa.mjs):` +
          `\n  ${v.r.desconocidos.join('\n  ')}`);
      }
    }
    for (const v of versiones) {
      if (v.r.desbordes.length) {
        console.log(`\nMás anchas que la pantalla en ${v.nombre} (hay que deslizar de lado):\n  ${lineasDesborde(v.r.desbordes).join('\n  ')}`);
      }
      if (v.r.montados.length) {
        console.log(`\nSe monta sobre su vecino de fila en ${v.nombre}:\n  ${lineasMontados(v.r.montados).join('\n  ')}`);
      }
    }
    const consola = cambiosDeConsola(antes.consola, despues.consola);
    if (consola.nuevas.length) console.log(`\nEn la consola, solo después:\n  ${consola.nuevas.slice(0, 20).join('\n  ')}`);
    if (consola.idas.length) console.log(`\nEn la consola, solo antes:\n  ${consola.idas.slice(0, 20).join('\n  ')}`);
    const errores = versiones.map(v => Object.values(v.r.consola).flat().length);
    console.log(`\nConsola: ${errores[0]} errores o avisos antes, ${errores[1]} después.`);
    if (o.detalle && c.distintos.some(d => d.r)) console.log(`Imágenes de las diferencias: ${join(salida, 'diferencias')}`);
    console.log(`Capturas (antes/ y despues/): ${salida}`);
    console.log(`Listo en ${segundos(Date.now() - inicio)}.`);
    return codigoDeSalida({ distintos: c.distintos, antes, despues });
  } finally {
    await apagar();
    borrar();
  }
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Los servidores van en su propio grupo de procesos: si este se cae por lo que sea (un error que nadie atrapó), no
  // se mueren solos. Al salir, de cualquier forma, se apagan y se borran las copias (todo síncrono: así corre en 'exit').
  process.on('exit', soltarYa);
  // Con la salida cortada (`… | head`), escribir daría EPIPE y botaría el proceso a medias: se sigue sin imprimir.
  for (const flujo of [process.stdout, process.stderr]) flujo.on('error', e => { if (e.code !== 'EPIPE') throw e; });
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.once(s, () => {
      console.error(`\n${s}: apago los servidores y borro las copias.${salidaActual ? ` Lo capturado quedó en ${salidaActual}` : ''}`);
      soltarYa();
      process.exit(130);
    });
  }
  try {
    process.exitCode = await principal();
  } catch (e) {
    console.error(`\nrevision-visual: ${e.message}`);
    if (/Falta <antes>|Unknown option|Unexpected argument|no existe/.test(e.message)) console.error('\n' + AYUDA);
    process.exitCode = 2;
  }
}
