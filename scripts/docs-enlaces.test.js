// 2026-11-23 · La arquitectura es una carpeta, docs/arquitectura/, con un README índice y un archivo por área (solo el
// presente; lo histórico va a docs/historia/historia-por-slice.md). Este test cuida que nadie apunte al archivo viejo
// (docs/arquitectura.md), que cada enlace a la carpeta llegue a un archivo que existe, que las líneas de la carpeta
// sigan escaneables y que docs/ESTADO.md (el estado de una página) sea lo primero que enlazan README y CLAUDE.md.
import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, relative, dirname } from 'node:path';

const RAIZ = resolve(import.meta.dirname, '..');
const CARPETA = join(RAIZ, 'docs', 'arquitectura');
const FUERA = new Set(['node_modules', 'dist', 'dist-test', '.git', 'test-results', 'playwright-report']);
const EXT = /\.(md|js|mjs|ts|sql|sh|yml|yaml|json|toml|html)$/;

const archivos = (dir) => readdirSync(dir).flatMap((n) => {
  if (FUERA.has(n)) return [];
  const r = join(dir, n);
  if (statSync(r).isDirectory()) return archivos(r);
  return EXT.test(n) ? [r] : [];
});
const TODOS = archivos(RAIZ);
const rel = (r) => relative(RAIZ, r);
const leer = (r) => readFileSync(r, 'utf8');

// La historia puede contar que el archivo existió; este test lo nombra para buscarlo.
const PUEDEN_NOMBRARLO = new Set(['docs/historia/historia-por-slice.md', 'scripts/docs-enlaces.test.js']);
// Los resultados en bruto de auditorías y revisiones son registro: citan las rutas que había ese día.
const EN_BRUTO = (r) => rel(r).startsWith('docs/historia/revisiones/');
const VIEJO = /(?<![\w/.-])(?:docs\/)?arquitectura\.md\b/;

describe('docs/arquitectura/', () => {
  test('el archivo viejo no existe y la carpeta tiene su índice', () => {
    expect(existsSync(join(RAIZ, 'docs', 'arquitectura.md'))).toBe(false);
    expect(existsSync(join(CARPETA, 'README.md'))).toBe(true);
  });

  test('nadie apunta a docs/arquitectura.md', () => {
    const malos = TODOS.filter((r) => !PUEDEN_NOMBRARLO.has(rel(r)) && !EN_BRUTO(r) && VIEJO.test(leer(r))).map(rel);
    expect(malos).toEqual([]);
  });

  test('cada docs/arquitectura/<área>.md citado en el repo existe', () => {
    const rotos = [];
    for (const r of TODOS) {
      for (const m of leer(r).matchAll(/docs\/arquitectura\/([\w-]+\.md)/g)) {
        if (!existsSync(join(CARPETA, m[1]))) rotos.push(`${rel(r)} → ${m[0]}`);
      }
    }
    expect(rotos).toEqual([]);
  });

  test('los enlaces relativos de la carpeta llegan a un archivo', () => {
    const rotos = [];
    for (const n of readdirSync(CARPETA).filter((x) => x.endsWith('.md'))) {
      for (const m of leer(join(CARPETA, n)).matchAll(/\]\(([^)#\s]+\.md)(#[^)]*)?\)/g)) {
        if (!existsSync(resolve(CARPETA, m[1]))) rotos.push(`${n} → ${m[1]}`);
      }
    }
    expect(rotos).toEqual([]);
  });

  test('las líneas de la carpeta tienen 120 caracteres o menos', () => {
    const largas = [];
    for (const n of readdirSync(CARPETA).filter((x) => x.endsWith('.md'))) {
      leer(join(CARPETA, n)).split('\n').forEach((l, i) => {
        if ([...l].length > 120) largas.push(`${n}:${i + 1} (${[...l].length})`);
      });
    }
    expect(largas).toEqual([]);
  });
});

// 2026-11-30 · La historia (slices ya en producción, PRD ya en producción, historia-por-slice) vive en docs/historia/;
// en docs/ quedan arriba solo los vigentes: el doc de un slice nuevo va a docs/slices/ y se muda a docs/historia/slices/
// cuando lo suyo queda en producción. Todo nombre de un doc de slice apunta a uno que existe, y todo enlace relativo de
// docs/ llega.
describe('docs/historia/ y docs/slices/', () => {
  const HISTORIA = join(RAIZ, 'docs', 'historia');
  const VIGENTES = join(RAIZ, 'docs', 'slices');
  const DOCS_MD = archivos(join(RAIZ, 'docs')).filter((r) => r.endsWith('.md'));

  test('la historia tiene su README y sus slices', () => {
    expect(existsSync(join(HISTORIA, 'README.md'))).toBe(true);
    expect(existsSync(join(HISTORIA, 'slices'))).toBe(true);
  });

  test('docs/slices/, si existe, solo trae docs de slice (S##-….md) que no estén también en la historia', () => {
    const vigentes = existsSync(VIGENTES) ? readdirSync(VIGENTES) : [];
    expect(vigentes.filter((n) => !/^S\d+[a-z]?-[\w-]+\.md$/.test(n))).toEqual([]);
    expect(vigentes.filter((n) => existsSync(join(HISTORIA, 'slices', n)))).toEqual([]);
  });

  test('el README de la historia dice que un slice nuevo deja su doc en docs/slices/', () => {
    const t = leer(join(HISTORIA, 'README.md'));
    expect(t).toMatch(/slice nuevo deja su doc en `docs\/slices\/`/);
    expect(t).not.toMatch(/slice nuevo deja\s+aquí su doc/);
  });

  test('nadie apunta a historia-por-slice fuera de docs/historia/', () => {
    // Las migraciones ya aplicadas en producción no se tocan: no la nombran.
    const malos = TODOS.filter((r) => !EN_BRUTO(r) && /docs\/historia-por-slice\.md/.test(leer(r))).map(rel);
    expect(malos).toEqual([]);
  });

  test('cada doc de slice que se nombra (docs/slices/… o docs/historia/slices/…) existe', () => {
    const rotos = [];
    for (const r of TODOS.filter((x) => !EN_BRUTO(x))) {
      for (const m of leer(r).matchAll(/docs\/(historia\/)?slices\/(S\d+[a-z]?-[\w-]+\.md)/g)) {
        if (!existsSync(join(RAIZ, 'docs', m[1] ? 'historia' : '', 'slices', m[2]))) rotos.push(`${rel(r)} → ${m[0]}`);
      }
    }
    expect(rotos).toEqual([]);
  });

  test('los enlaces relativos de docs/, README y CLAUDE llegan a un archivo', () => {
    const rotos = [];
    for (const r of [...DOCS_MD, join(RAIZ, 'README.md'), join(RAIZ, 'CLAUDE.md')]) {
      for (const m of leer(r).matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)) {
        if (/^(https?:|mailto:)/.test(m[1])) continue;
        if (!existsSync(resolve(dirname(r), m[1]))) rotos.push(`${rel(r)} → ${m[1]}`);
      }
    }
    expect(rotos).toEqual([]);
  });
});

describe('docs/ESTADO.md', () => {
  const ESTADO = join(RAIZ, 'docs', 'ESTADO.md');

  test('existe y cabe en una página', () => {
    expect(existsSync(ESTADO)).toBe(true);
    expect(leer(ESTADO).split('\n').length).toBeLessThanOrEqual(90);
  });

  test.each(['README.md', 'CLAUDE.md'])('%s lo enlaza antes que cualquier otro doc', (n) => {
    const t = leer(join(RAIZ, n));
    const primero = t.search(/docs\/[\w-]+(\/[\w-]+)?\.md/);
    expect(t.slice(primero)).toMatch(/^docs\/ESTADO\.md/);
  });

  test('sus enlaces llegan a un archivo', () => {
    const rotos = [...leer(ESTADO).matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)]
      .map((m) => m[1]).filter((d) => !/^https?:/.test(d) && !existsSync(resolve(dirname(ESTADO), d)));
    expect(rotos).toEqual([]);
  });
});
