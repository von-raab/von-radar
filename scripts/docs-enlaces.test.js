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

// S114 (PRD v5.2 §2.9) · Orden para el que llega: cada carpeta principal dice qué va en ella y qué no (un README.md
// corto que enlaza, no repite), docs/EMPEZAR-AQUI.md es el camino para una persona (los primeros 10 minutos y los tres
// flujos: una migración, un slice, una salida) y el estado vive solo en docs/ESTADO.md.
describe('los README de carpeta y EMPEZAR-AQUI (S114)', () => {
  const CARPETAS = ['src', 'src/app', 'src/datos', 'src/calculo', 'src/vistas', 'src/ui', 'src/publico', 'src/sesion',
    'src/estilos', 'src/revisiones', 'supabase', 'supabase/migrations', 'supabase/functions', 'pruebas', 'scripts',
    'importador', 'docs'];
  const EMPEZAR = join(RAIZ, 'docs', 'EMPEZAR-AQUI.md');
  const filasDeTabla = (t) => t.split('\n').filter((l) => l.startsWith('|')).join('\n');

  test.each(CARPETAS)('%s/README.md: 30 líneas o menos, "Qué hay aquí", "Qué NO va aquí" y "Más"', (c) => {
    const r = join(RAIZ, c, 'README.md');
    expect(existsSync(r), `${c}/README.md`).toBe(true);
    const t = leer(r);
    expect(t.trimEnd().split('\n').length).toBeLessThanOrEqual(30);
    expect(t).toMatch(/^## Qué hay aquí$/m);
    expect(t).toMatch(/^## Qué NO va aquí$/m);
    expect(t).toMatch(/^## Más$/m);
    const largas = t.split('\n').map((l, i) => [i + 1, [...l].length]).filter(([, n]) => n > 120);
    expect(largas).toEqual([]);
    const rotos = [...t.matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)].map((m) => m[1])
      .filter((d) => !/^https?:/.test(d) && !existsSync(resolve(join(RAIZ, c), d)));
    expect(rotos).toEqual([]);
  });

  test('cada script de scripts/ (salvo tests y fixtures/) está en la tabla de scripts/README.md', () => {
    const tabla = filasDeTabla(existsSync(join(RAIZ, 'scripts', 'README.md')) ? leer(join(RAIZ, 'scripts', 'README.md')) : '');
    const faltan = readdirSync(join(RAIZ, 'scripts'))
      .filter((n) => n !== 'README.md' && n !== 'fixtures' && !n.endsWith('.test.js'))
      .filter((n) => !tabla.includes(`\`${n}`));
    expect(faltan).toEqual([]);
  });

  test('cada carpeta de supabase/functions/ está en la tabla de su README', () => {
    const r = join(RAIZ, 'supabase', 'functions', 'README.md');
    const tabla = filasDeTabla(existsSync(r) ? leer(r) : '');
    const faltan = readdirSync(join(RAIZ, 'supabase', 'functions'))
      .filter((n) => statSync(join(RAIZ, 'supabase', 'functions', n)).isDirectory())
      .filter((n) => !tabla.includes(`\`${n}`));
    expect(faltan).toEqual([]);
  });

  test('README.md enlaza docs/ESTADO.md y, después, docs/EMPEZAR-AQUI.md', () => {
    const docs = [...leer(join(RAIZ, 'README.md')).matchAll(/docs\/[\w-]+(\/[\w-]+)?\.md/g)].map((m) => m[0]);
    expect([...new Set(docs)].slice(0, 2)).toEqual(['docs/ESTADO.md', 'docs/EMPEZAR-AQUI.md']);
  });

  test('CLAUDE.md, "Por dónde empezar", nombra EMPEZAR-AQUI.md y los README de carpeta', () => {
    const t = leer(join(RAIZ, 'CLAUDE.md'));
    const seccion = t.slice(t.indexOf('## Por dónde empezar'), t.indexOf('\n## ', t.indexOf('## Por dónde empezar') + 1));
    expect(seccion).toMatch(/docs\/EMPEZAR-AQUI\.md/);
    expect(seccion).toMatch(/README\.md` de cada carpeta/);
  });

  test('docs/EMPEZAR-AQUI.md trae los primeros 10 minutos, los tres flujos y dónde está cada decisión', () => {
    expect(existsSync(EMPEZAR)).toBe(true);
    const t = leer(EMPEZAR);
    for (const titulo of [/^## Los primeros 10 minutos/m, /^## Instalar, correr y probar/m,
      /^## El flujo de una migración/m, /^## El flujo de un slice/m, /^## El flujo de una salida/m,
      /^## Dónde está cada decisión/m, /^## Lo que sabemos que falta/m])
      expect(t).toMatch(titulo);
  });

  test.each(['README.md', 'CLAUDE.md', 'docs/EMPEZAR-AQUI.md'])('%s no dice el estado: lo enlaza en ESTADO.md', (n) => {
    const t = existsSync(join(RAIZ, n)) ? leer(join(RAIZ, n)) : '';
    expect(t).not.toMatch(/mientras[^.]*en pausa/i);
    expect(t).not.toMatch(/en pausa desde|sin minutos desde/i);
    expect(t).toMatch(/Cómo se empuja hoy/);
  });
});

// S114 · COD-1: ACCIONES_DESHACER y admiteDeshacer no los usaba nadie (cada vista decide si su aviso trae Deshacer) y
// los docs los presentaban como lo que decide qué se deshace. Ya no existen: ni el código ni un doc vivo los nombra.
describe('COD-1: lo que se deshace lo decide cada vista', () => {
  const REGISTRO = (r) => /^docs\/(historia|slices)\/|^docs\/(auditoria-|PRD-|salida-)/.test(rel(r))
    || rel(r) === 'scripts/docs-enlaces.test.js';

  test('nadie nombra ACCIONES_DESHACER ni admiteDeshacer', () => {
    const malos = TODOS.filter((r) => !REGISTRO(r) && /ACCIONES_DESHACER|admiteDeshacer/.test(leer(r))).map(rel);
    expect(malos).toEqual([]);
  });

  test('"Lo que no se deshace" vive en vivo-y-guardado.md', () => {
    expect(leer(join(CARPETA, 'vivo-y-guardado.md'))).toMatch(/^#+ Lo que no se deshace/m);
  });
});
