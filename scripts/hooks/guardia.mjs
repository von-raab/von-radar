// Hook de Claude Code (PreToolUse, .claude/settings.json): la capa local de dos reglas de seguridad. La CI es la capa
// remota de las mismas (job `chequeos`: chequeo-datos.js y gitleaks). Qué hace, por qué y cómo saltarlo: docs/hooks.md.
//
// - Bash con `git commit` o `git push`: bloquea (salida 2) si lo que se va a subir trae una clave (gitleaks si está
//   instalado; si no, las reglas de .gitleaks.toml leídas aquí) o un dato personal (revisar() de chequeo-datos.js).
//   Solo mira las líneas agregadas: lo del staging en un commit; en un push, los commits que no están en origin.
// - Edit o Write: bloquea escribir .env o .env.* (salvo .env.example) y editar una migración que ya está en origin.
//
// Solo imprime rutas, reglas y conteos, nunca el valor. Lee el JSON del hook por stdin. Si algo de la infraestructura
// falla (sin git, JSON roto), deja pasar: la CI sigue revisando.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { revisar, SALTAR } from '../chequeo-datos.js';

const RAIZ = resolve(import.meta.dirname, '..', '..');
const CONFIG = join(RAIZ, '.gitleaks.toml');

// ---------------------------------------------------------------- claves

const entropia = (s) => {
  const n = {};
  for (const c of s) n[c] = (n[c] || 0) + 1;
  return Object.values(n).reduce((h, k) => h - (k / s.length) * Math.log2(k / s.length), 0);
};

/** Las reglas propias de .gitleaks.toml (regex, entropía y excepciones) y dos de las de gitleaks por defecto. */
export const reglasDeGitleaks = (toml) => {
  const reglas = [];
  for (const bloque of toml.split(/^(?=\[\[)/m)) {
    const regexes = [...bloque.matchAll(/'''(.+?)'''/g)].map((m) => new RegExp(m[1]));
    if (bloque.startsWith('[[rules]]')) {
      reglas.push({
        id: /^id = "(.+)"/m.exec(bloque)[1],
        re: new RegExp(/^regex = '''(.+)'''/m.exec(bloque)[1], 'g'),
        entropia: Number(/^entropy = ([\d.]+)/m.exec(bloque)?.[1] || 0),
        permitidas: [],
      });
    } else if (bloque.startsWith('[[rules.allowlists]]')) {
      const objetivo = /regexTarget = "secret"/.test(bloque) ? 'secret' : 'match';
      reglas.at(-1).permitidas.push(...regexes.map((re) => ({ objetivo, re })));
    }
  }
  reglas.push(
    { id: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, entropia: 0, permitidas: [] },
    { id: 'clave-privada', re: /-----BEGIN[A-Z ]*PRIVATE KEY-----/g, entropia: 0, permitidas: [] },
  );
  return reglas;
};

/** @returns {string[]} los id de regla que coinciden en el texto (una vez por coincidencia), sin el valor */
export const clavesEn = (texto, reglas) => {
  const hallados = [];
  for (const linea of texto.split('\n')) {
    if (linea.includes('gitleaks:allow')) continue;
    for (const r of reglas) {
      for (const m of linea.matchAll(r.re)) {
        const secreto = m.slice(1).find(Boolean) || m[0];
        if (r.entropia && entropia(secreto) < r.entropia) continue;
        if (r.permitidas.some((p) => p.re.test(p.objetivo === 'secret' ? secreto : m[0]))) continue;
        hallados.push(r.id);
      }
    }
  }
  return hallados;
};

/**
 * gitleaks (sus reglas por defecto + .gitleaks.toml), una sola vez sobre todo el texto; cada hallazgo vuelve a su
 * archivo por el número de línea. @returns {Map<string, string[]> | null} null si gitleaks no está instalado
 */
const clavesConGitleaks = (entradas) => {
  const inicios = [];
  let texto = '';
  let linea = 1;
  for (const [ruta, t] of entradas) {
    const con = t.endsWith('\n') ? t : `${t}\n`;
    inicios.push([linea, ruta]);
    texto += con;
    linea += con.split('\n').length - 1;
  }
  const r = spawnSync('gitleaks', ['stdin', '--config', CONFIG, '--redact', '--no-banner', '--exit-code', '1',
    '-f', 'json', '-r', '-'], { input: texto, encoding: 'utf8' });
  if (r.error || (r.status !== 0 && r.status !== 1)) return null;
  const por = new Map();
  try {
    for (const f of JSON.parse(r.stdout || '[]')) {
      const ruta = inicios.findLast(([desde]) => desde <= f.StartLine)[1];
      por.set(ruta, [...(por.get(ruta) || []), f.RuleID]);
    }
  } catch { return null; }
  return por;
};

// ---------------------------------------------------------------- lo que se va a subir

/** Las líneas agregadas de un `git diff -U0` (o `git log -p`), por archivo. */
export const agregadoPorArchivo = (parche) => {
  const por = new Map();
  let actual = null;
  for (const l of parche.split('\n')) {
    if (l.startsWith('+++ ')) actual = l === '+++ /dev/null' ? null : l.slice(6);
    else if (l.startsWith('diff --git ')) actual = null;
    else if (actual && l.startsWith('+')) por.set(actual, `${por.get(actual) || ''}${l.slice(1)}\n`);
  }
  return por;
};

/** De un comando de Bash: si hace commit o push, en qué carpeta y si el commit lleva -a. */
export const leerComando = (comando, cwd) => {
  const gits = [...comando.matchAll(/(?:^|[;&|(\s])git\s+((?:-[Cc]\s+\S+\s+)*)(commit|push)\b([^;&|]*)/g)];
  if (!gits.length) return null;
  const sinComillas = (s) => s.replace(/^['"]|['"]$/g, '');
  const conC = /-C\s+(\S+)/.exec(gits[0][1])?.[1];
  const cd = /^\s*cd\s+(\S+)\s*&&/.exec(comando)?.[1];
  const dir = sinComillas(conC || cd || '.');
  return {
    dir: isAbsolute(dir) ? dir : resolve(cwd, dir),
    commit: gits.some((g) => g[2] === 'commit'),
    todo: gits.some((g) => g[2] === 'commit' && /\s(?:--all\b|-[A-Za-z]*a[A-Za-z]*\b)/.test(` ${g[3]}`)),
    push: gits.some((g) => g[2] === 'push'),
  };
};

/** @returns {Map<string, string>} ruta → líneas agregadas, de lo que el comando va a subir */
const loQueSube = ({ dir, commit, todo, push }) => {
  const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 28 });
  const diff = ['-U0', '--no-color', '--no-ext-diff', '--diff-filter=ACMR'];
  const partes = [];
  const nombres = [];
  if (commit) {
    partes.push(git('diff', '--cached', ...diff));
    nombres.push(git('diff', '--cached', '--name-only', '--diff-filter=ACMR'));
    if (todo) {
      partes.push(git('diff', ...diff));
      nombres.push(git('diff', '--name-only', '--diff-filter=ACMR'));
    }
  }
  if (push) {
    // shortcut: revisa HEAD (lo que no está en ningún remoto); `git push origin otra-rama` desde otra rama no se mira,
    // la CI sí.
    const rango = ['HEAD', '--not', '--remotes'];
    partes.push(git('log', '-p', '--format=', ...diff, ...rango));
    nombres.push(git('log', '--name-only', '--format=', '--diff-filter=ACMR', ...rango));
  }
  const por = agregadoPorArchivo(partes.join('\n'));
  for (const n of nombres.join('\n').split('\n').filter(Boolean)) if (!por.has(n)) por.set(n, '');
  return por;
};

/** @returns {string[]} problemas por archivo, sin ningún valor */
export const problemasDeLoQueSube = (por, comando, reglas, gitleaks = clavesConGitleaks) => {
  const problemas = [];
  const contar = (ids) => Object.entries(ids.reduce((c, id) => ({ ...c, [id]: (c[id] || 0) + 1 }), {}))
    .map(([id, n]) => `${n} clave(s) ${id}`);
  const entradas = [...por, ['(el comando)', comando]];
  const deGitleaks = gitleaks(entradas);
  for (const [ruta, texto] of entradas) {
    const ids = deGitleaks ? (deGitleaks.get(ruta) || []) : clavesEn(texto, reglas);
    const datos = ruta === '(el comando)' ? [] : revisar(ruta, SALTAR.test(ruta) ? '' : texto);
    const todos = [...contar(ids), ...datos];
    if (todos.length) problemas.push(`${ruta}: ${todos.join('; ')}`);
  }
  return problemas;
};

// ---------------------------------------------------------------- archivos protegidos

/** @returns {string | null} por qué no se escribe ese archivo, o null si se puede */
export const archivoProtegido = (ruta, enOrigin) => {
  const n = basename(ruta);
  if (/^\.env(\..+)?$/.test(n) && n !== '.env.example') {
    return `${n}: los .env no los escribe un agente. Las claves viven en el gestor de contraseñas y en los paneles; ` +
      'la plantilla (sin valores) es .env.example.';
  }
  if (/(^|\/)supabase\/migrations\/[^/]+\.sql$/.test(ruta) && existsSync(ruta) && enOrigin(ruta)) {
    return `${n} ya está en origin (puede estar aplicada en producción): una migración subida no se edita. ` +
      'Crea otra: npx supabase migration new <nombre> < /dev/null';
  }
  return null;
};

const estaEnOrigin = (ruta) => {
  try {
    return execFileSync('git', ['rev-list', '-1', '--remotes', '--', basename(ruta)],
      { cwd: dirname(ruta), encoding: 'utf8' }).trim() !== '';
  } catch { return false; }
};

// ---------------------------------------------------------------- el hook

/** @returns {{bloquear: string[], dir: string}} */
export const decidir = (entrada) => {
  const { tool_name: herramienta, tool_input: datos = {}, cwd = process.cwd() } = entrada;
  if (herramienta === 'Bash') {
    const c = leerComando(String(datos.command || ''), cwd);
    if (!c) return { bloquear: [], dir: cwd };
    const reglas = reglasDeGitleaks(readFileSync(CONFIG, 'utf8'));
    return { bloquear: problemasDeLoQueSube(loQueSube(c), String(datos.command), reglas), dir: c.dir };
  }
  if (herramienta === 'Edit' || herramienta === 'Write') {
    const ruta = resolve(cwd, String(datos.file_path || ''));
    const por = archivoProtegido(ruta, estaEnOrigin);
    return { bloquear: por ? [por] : [], dir: dirname(ruta) };
  }
  return { bloquear: [], dir: cwd };
};

const anotarSalto = (dir, motivo, bloquear) => {
  try {
    const log = resolve(dir, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: dir, encoding: 'utf8' }).trim(),
      'radar-hooks.log');
    appendFileSync(log, `${new Date().toISOString()}\t${motivo}\t${bloquear.join(' | ')}\n`);
    return relative(dir, log);
  } catch { return '(no se pudo anotar)'; }
};

const principal = () => {
  let entrada;
  try { entrada = JSON.parse(readFileSync(0, 'utf8')); } catch { return; }
  let r;
  try { r = decidir(entrada); } catch { return; }
  if (!r.bloquear.length) return;
  const saltar = process.env.RADAR_HOOK_SALTAR;
  if (saltar) {
    const donde = anotarSalto(r.dir, saltar, r.bloquear);
    console.log(JSON.stringify({ systemMessage: `Hook de seguridad saltado (RADAR_HOOK_SALTAR="${saltar}"), anotado en ` +
      `${donde}. La CI igual lo revisa.` }));
    return;
  }
  const queHacer = entrada.tool_name !== 'Bash' ? [] : [
    'Una clave: sácala (variable de entorno o secreto) y, si es real, rótala (runbook, anexo B). Un valor inventado de',
    'un test: `gitleaks:allow` en esa línea. Un dato personal: fuera del repo (CLAUDE.md, "Datos personales"). Si ya',
    'está en un commit local, rehaz ese commit antes de empujar.'];
  console.error(['Bloqueado por el hook de seguridad del Radar (docs/hooks.md):', ...r.bloquear.map((p) => `  - ${p}`),
    ...queHacer].join('\n'));
  process.exit(2);
};

if (process.argv[1] && basename(process.argv[1]) === 'guardia.mjs') principal();
