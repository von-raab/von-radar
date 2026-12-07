// COD-2 (S116): la suite pasa con el testTimeout por defecto (5 s). Los tests que corren bash, git o Postgres van en
// su propio proyecto de Vitest ("shell", 30 s por test): con el Mac cargado un proceso hijo tarda lo que tarda, y antes
// la suite entera se corría con --testTimeout=120000 para no caerse. Los que levantan Postgres, además, solo con
// BASE_LOCAL=1 (docs/arquitectura/pruebas.md).
import { describe, test, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import viteConfig, { PRUEBAS_DE_SHELL } from '../vite.config.js';

const raiz = join(import.meta.dirname, '..');
const config = typeof viteConfig === 'function' ? viteConfig({ mode: 'test', command: 'serve' }) : viteConfig;
const proyectos = Object.fromEntries(config.test.projects.map(p => [p.test.name, p.test]));

describe('dos proyectos: unidad y shell', () => {
  test('unidad (el testTimeout por defecto) y shell (30 s), los dos con la config de la raíz', () => {
    expect(Object.keys(proyectos)).toEqual(['unidad', 'shell']);
    expect(config.test.projects.every(p => p.extends === true)).toBe(true);
    expect(proyectos.unidad.testTimeout).toBeUndefined();
    expect(proyectos.shell.testTimeout).toBe(30_000);
  });

  test('shell trae justo PRUEBAS_DE_SHELL y unidad las deja afuera', () => {
    expect(proyectos.shell.include).toEqual(PRUEBAS_DE_SHELL);
    for (const f of PRUEBAS_DE_SHELL) expect(proyectos.unidad.exclude, f).toContain(f);
  });

  test('todo test de scripts/ que corre un proceso (child_process) está en shell', () => {
    const conProcesos = readdirSync(join(raiz, 'scripts'))
      // (este archivo nombra el import en el texto: no cuenta)
      .filter(n => n !== 'proyectos-vitest.test.js')
      .filter(n => n.endsWith('.test.js') && /from 'node:child_process'/.test(readFileSync(join(raiz, 'scripts', n), 'utf8')))
      .map(n => `scripts/${n}`);
    expect(conProcesos.length).toBeGreaterThan(3);
    for (const f of conProcesos) expect(PRUEBAS_DE_SHELL, f).toContain(f);
  });

  test('los de Postgres se saltan sin BASE_LOCAL=1', () => {
    for (const f of ['scripts/base-local.test.js', 'scripts/tipos-de-la-base.test.js']) {
      expect(readFileSync(join(raiz, f), 'utf8'), f).toMatch(/process\.env\.BASE_LOCAL [!=]== '1'/);
    }
  });
});
