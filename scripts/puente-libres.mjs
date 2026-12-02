#!/usr/bin/env node
// 2026-11-18 · Puente de pruebas chequeado: node scripts/puente-libres.mjs [dist-test] [pruebas]
//
// Los E2E le pasan funciones a enRadar() (pruebas/radar.mjs), que las serializa y las ejecuta con el eval directo de
// main.js (window.__radar, solo en el build de test). Lo que esas funciones no declaran (P, CFG, tramoDe, abrir…) lo
// buscan por nombre en el módulo de main.js. ESLint no lo ve (pruebas/** tiene no-undef apagado) y un renombre, o un
// choque de nombres que el bundler resuelve con tramoDe$1, rompía los E2E a mitad de la suite, en la CI.
//
// Este script, en segundos y sin navegador: saca los nombres libres de cada función de enRadar en pruebas/ (sin los
// globales del navegador ni de JavaScript) y revisa que el archivo main-*.js de dist-test los declare en su primer
// nivel con el nombre exacto. Si falta alguno, sale con 1 y muestra el nombre y el spec. Usa espree y eslint-scope,
// los de ESLint (ya están en node_modules), sobre el bundle de verdad: el build de test no minifica ni divide.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as espree from 'espree';
import { analyze } from 'eslint-scope';
import globals from 'globals';

const ECMA = 2009 + espree.latestEcmaVersion;
const NAVEGADOR_Y_JS = new Set([...Object.keys(globals.browser), ...Object.keys(globals.builtin)]);

const parsear = (codigo, sourceType) =>
  espree.parse(codigo, { ecmaVersion: ECMA, sourceType, loc: true, range: true });
const ambitos = (ast, sourceType) => analyze(ast, { ecmaVersion: ECMA, sourceType });

// Recorre el árbol de espree (sus nodos no traen parent) y llama a fn con cada nodo.
const recorrer = (nodo, fn) => {
  if (!nodo || typeof nodo.type !== 'string') return;
  fn(nodo);
  for (const k of espree.VisitorKeys[nodo.type] || []) {
    const v = nodo[k];
    if (Array.isArray(v)) v.forEach((h) => recorrer(h, fn));
    else recorrer(v, fn);
  }
};

// La función que se pasa a enRadar por nombre (enRadar(page, espiar)) se busca en el mismo archivo.
const funcionNombrada = (manager, id, archivo) => {
  // eslint-scope no indexa las referencias por nodo: se busca en cada ámbito la que apunta a este identificador
  for (const scope of manager.scopes) {
    const r = scope.references.find((x) => x.identifier === id);
    if (!r) continue;
    const def = r.resolved?.defs[0];
    if (def?.type === 'FunctionName') return def.node;
    if (def?.type === 'Variable' && /Function/.test(def.node.init?.type || '')) return def.node.init;
    break;
  }
  throw new Error(`${archivo}:${id.loc.start.line}: enRadar recibe "${id.name}" y no encuentro esa función en el `
    + 'archivo: escríbela ahí (o en línea) para que se pueda revisar.');
};

/**
 * Los nombres que cada función de enRadar() de un spec toma del módulo del Radar.
 * @param {string} codigo  el spec
 * @param {string} archivo cómo se nombra en los mensajes
 * @returns {{nombre: string, archivo: string, linea: number}[]}
 */
export const libresDeLambdas = (codigo, archivo) => {
  const ast = parsear(codigo, 'module');
  let manager;
  const usos = [];
  recorrer(ast, (n) => {
    if (n.type !== 'CallExpression' || n.callee.type !== 'Identifier' || n.callee.name !== 'enRadar') return;
    let fn = n.arguments[1];
    if (fn?.type === 'Identifier') fn = funcionNombrada(manager ??= ambitos(ast, 'module'), fn, archivo);
    if (!fn || !/Function/.test(fn.type)) {
      throw new Error(`${archivo}:${n.loc.start.line}: enRadar sin una función como segundo argumento`);
    }
    // Igual que enRadar: el texto de la función, entre paréntesis y solo, sin lo que la rodea en el spec.
    const sola = parsear(`(${codigo.slice(fn.range[0], fn.range[1])})`, 'script');
    const desde = fn.loc.start.line - 1;
    for (const r of ambitos(sola, 'script').globalScope.through) {
      const nombre = r.identifier.name;
      if (!NAVEGADOR_Y_JS.has(nombre)) usos.push({ nombre, archivo, linea: desde + r.identifier.loc.start.line });
    }
  });
  return usos;
};

/**
 * Lo que un archivo del bundle declara en su primer nivel (imports, const, let, var, function, class).
 * @param {string} codigo
 * @returns {Set<string>}
 */
export const declaradosArriba = (codigo) => {
  const { globalScope } = ambitos(parsear(codigo, 'module'), 'module');
  const modulo = globalScope.childScopes.find((s) => s.type === 'module');
  return new Set([...globalScope.variables, ...(modulo?.variables || [])].map((v) => v.name));
};

/**
 * Los nombres de la línea `void [...]` de main.js (lo que se importa solo para los E2E).
 * @param {string} codigo
 * @returns {string[]}
 */
export const nombresDelVoid = (codigo) => {
  const nombres = [];
  recorrer(parsear(codigo, 'module'), (n) => {
    if (n.type === 'UnaryExpression' && n.operator === 'void' && n.argument.type === 'ArrayExpression') {
      for (const e of n.argument.elements) if (e?.type === 'Identifier') nombres.push(e.name);
    }
  });
  return nombres;
};

const archivosMjs = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
  d.isDirectory() ? archivosMjs(join(dir, d.name)) : d.name.endsWith('.mjs') ? [join(dir, d.name)] : []);

/**
 * Los usos de todas las funciones de enRadar en una carpeta de E2E (con sus subcarpetas).
 * @param {string} dir
 */
export const libresDeCarpeta = (dir) => archivosMjs(dir).flatMap((f) => {
  const codigo = readFileSync(f, 'utf8');
  return codigo.includes('enRadar') ? libresDeLambdas(codigo, relative(process.cwd(), f)) : [];
});

/**
 * Revisa que el main-*.js de dist-test (el que trae window.__radar) declare cada nombre que usan los E2E.
 * @param {{dist: string, pruebas: string}} rutas
 * @returns {{chunk: string, usos: number, nombres: number, faltan: {nombre: string, archivo: string, linea: number}[]}}
 */
export const revisarPuente = ({ dist, pruebas }) => {
  const assets = join(dist, 'assets');
  const chunk = existsSync(assets) && readdirSync(assets)
    .filter((f) => /^main-.*\.js$/.test(f))
    .map((f) => join(assets, f))
    .find((f) => readFileSync(f, 'utf8').includes('window.__radar'));
  if (!chunk) {
    throw new Error(`no encuentro ${join(assets, 'main-*.js')} con el puente (window.__radar): `
      + 'arma antes el build de test (npm run build:test)');
  }
  const declarados = declaradosArriba(readFileSync(chunk, 'utf8'));
  const usos = libresDeCarpeta(pruebas);
  return {
    chunk: relative(process.cwd(), chunk),
    usos: usos.length,
    nombres: new Set(usos.map((u) => u.nombre)).size,
    faltan: usos.filter((u) => !declarados.has(u.nombre)),
  };
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const raiz = fileURLToPath(new URL('..', import.meta.url));
  const [dist = join(raiz, 'dist-test'), pruebas = join(raiz, 'pruebas')] = process.argv.slice(2);
  try {
    const r = revisarPuente({ dist, pruebas });
    if (!r.faltan.length) {
      console.log(`Puente de pruebas: los ${r.nombres} nombres que usan las funciones de enRadar (${r.usos} usos) `
        + `están declarados en ${r.chunk}.`);
    } else {
      const porNombre = new Map();
      for (const f of r.faltan) porNombre.set(f.nombre, [...(porNombre.get(f.nombre) || []), `${f.archivo}:${f.linea}`]);
      console.error(`Puente de pruebas: ${porNombre.size} nombre(s) que usan los E2E por enRadar no están en ${r.chunk}:`);
      for (const [nombre, donde] of porNombre) {
        console.error(`  ${nombre} — ${donde.slice(0, 5).join(', ')}${donde.length > 5 ? ` y ${donde.length - 5} más` : ''}`);
      }
      console.error('Si lo renombraste, cambia también los E2E. Si vive fuera de main.js, impórtalo ahí con su mismo '
        + 'nombre (sin as) y, si main.js no lo usa, nómbralo en la línea void [...]. Si el bundler le cambió el '
        + 'nombre (por ejemplo tramoDe$1), main.js tiene que importar o declarar el que usan los E2E. '
        + 'Ver "Puente de pruebas" en CLAUDE.md.');
      process.exitCode = 1;
    }
  } catch (e) {
    console.error(`Puente de pruebas: ${e.message}`);
    process.exitCode = 1;
  }
}
