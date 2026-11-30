// scripts/limpiar-ramas.sh: después de las salidas, lista las ramas de origin que ya están enteras en origin/main y,
// con --borrar y un "si" escrito, las borra. Se prueba contra un origin de mentira (un repo bare en una carpeta
// temporal): nunca contra GitHub.
import { describe, test, expect, beforeEach, afterEach } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = join(import.meta.dirname, 'limpiar-ramas.sh');
const hayShellcheck = (() => { try { execFileSync('shellcheck', ['--version']); return true; } catch { return false; } })();

let base, origen, clon, env;
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
const commit = (msg) => {
  writeFileSync(join(clon, `${msg}.txt`), msg);
  git(clon, 'add', '.');
  git(clon, 'commit', '-q', '-m', msg);
};
const correr = (args, entrada = '') =>
  spawnSync('/bin/bash', [SCRIPT, ...args], { cwd: clon, env, input: entrada, encoding: 'utf8' });
const ramasEnOrigen = () => git(origen, 'for-each-ref', '--format=%(refname)', 'refs/heads/').split('\n')
  .map((r) => r.replace('refs/heads/', '')).sort();
const etiquetasEnOrigen = () => git(origen, 'tag', '--list').split('\n').filter(Boolean);

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'limpiar-ramas-'));
  const global = join(base, 'gitconfig');
  writeFileSync(global, '');
  env = {
    ...process.env, GIT_CONFIG_GLOBAL: global, GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'prueba', GIT_AUTHOR_EMAIL: 'prueba@ejemplo.invalid',
    GIT_COMMITTER_NAME: 'prueba', GIT_COMMITTER_EMAIL: 'prueba@ejemplo.invalid',
  };
  origen = join(base, 'origen.git');
  clon = join(base, 'clon');
  git(base, 'init', '-q', '--bare', '-b', 'main', origen);
  git(base, 'clone', '-q', origen, clon);
  git(clon, 'checkout', '-q', '-b', 'main');
  commit('inicio');
  git(clon, 'push', '-q', 'origin', 'main');
  // mergeada: un commit propio, mergeado en main con merge commit (como el merge automático)
  git(clon, 'checkout', '-q', '-b', 'mergeada');
  commit('trabajo-mergeado');
  git(clon, 'push', '-q', 'origin', 'mergeada');
  git(clon, 'tag', 'mergeada');   // una etiqueta con el mismo nombre que la rama: no se toca
  git(clon, 'push', '-q', 'origin', 'refs/tags/mergeada');
  git(clon, 'checkout', '-q', 'main');
  git(clon, 'merge', '-q', '--no-ff', '-m', 'Merge mergeada', 'mergeada');
  git(clon, 'push', '-q', 'origin', 'main');
  // a-medias: tiene un commit que main no tiene
  git(clon, 'checkout', '-q', '-b', 'a-medias');
  commit('sin-mergear');
  git(clon, 'push', '-q', 'origin', 'a-medias');
  git(clon, 'checkout', '-q', 'main');
  // v5: igual a main (contenida), para probar las protegidas
  git(clon, 'push', '-q', 'origin', 'main:refs/heads/v5');
  git(clon, 'remote', 'set-head', 'origin', 'main');
  git(clon, 'fetch', '-q', 'origin');
});

afterEach(() => rmSync(base, { recursive: true, force: true }));

describe('scripts/limpiar-ramas.sh', () => {
  test('bash 3.2, set -euo pipefail y sin errores de sintaxis', () => {
    const texto = readFileSync(SCRIPT, 'utf8');
    expect(texto.split('\n')[0]).toBe('#!/usr/bin/env bash');
    expect(texto).toMatch(/^set -euo pipefail$/m);
    execFileSync('/bin/bash', ['-n', SCRIPT]);
  });

  test.skipIf(!hayShellcheck)('pasa shellcheck', () => {
    execFileSync('shellcheck', [SCRIPT]);
  });

  test('por defecto solo lista las contenidas en origin/main, sin main ni HEAD', () => {
    const r = correr([]);
    expect(r.status).toBe(0);
    const listadas = r.stdout.split('\n').filter((l) => l.startsWith('  ')).map((l) => l.trim());
    expect(listadas.sort()).toEqual(['mergeada', 'v5']);
    expect(r.stdout).toMatch(/Solo se listaron/);
    expect(ramasEnOrigen()).toEqual(['a-medias', 'main', 'mergeada', 'v5']);
  });

  test('las ramas protegidas que se pasan no se listan', () => {
    const r = correr(['v5']);
    const listadas = r.stdout.split('\n').filter((l) => l.startsWith('  ')).map((l) => l.trim());
    expect(listadas).toEqual(['mergeada']);
  });

  test('--borrar sin un "si" escrito no borra nada y sale con 1', () => {
    for (const entrada of ['', 'no\n', 's\n', 'SI DE TODAS FORMAS\n']) {
      const r = correr(['--borrar'], entrada);
      expect(r.status).toBe(1);
      expect(r.stdout).toMatch(/No se borró nada/);
    }
    expect(ramasEnOrigen()).toEqual(['a-medias', 'main', 'mergeada', 'v5']);
  });

  test('--borrar con "si" borra solo las contenidas y las no protegidas; las etiquetas quedan', () => {
    const r = correr(['--borrar', 'v5'], 'si\n');
    expect(r.status).toBe(0);
    expect(ramasEnOrigen()).toEqual(['a-medias', 'main', 'v5']);
    expect(etiquetasEnOrigen()).toEqual(['mergeada']);
    expect(correr([]).stdout).not.toMatch(/^ {2}mergeada$/m);   // el --prune la saca de la lista
  });

  test('sin nada que borrar lo dice y sale con 0', () => {
    const r = correr(['--borrar', 'v5', 'mergeada']);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/No hay ramas/);
  });

  test('una opción desconocida sale con 2 y no toca nada', () => {
    const r = correr(['--borrar-todo'], 'si\n');
    expect(r.status).toBe(2);
    expect(ramasEnOrigen()).toEqual(['a-medias', 'main', 'mergeada', 'v5']);
  });
});
