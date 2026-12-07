// Dos avisos que salen siempre y tapan los de verdad:
//   * `npm run build:test` avisaba `[EVAL] Use of direct eval` por el puente de pruebas (la última línea de
//     src/app/main.js). Es a propósito y solo existe en el build de test: se calla ese, y solo ese.
//   * Con Node 25 (que trae localStorage propio), cada worker de Vitest imprimía "`--localstorage-file` was provided
//     without a valid path". Con Node 24 (.nvmrc) no pasa; en 25 o más los workers corren sin ese localStorage.
import { describe, expect, test } from 'vitest';
import viteConfig, { argsDeNode } from '../vite.config.js';

const logDe = (mode) => viteConfig({ mode, command: 'build' }).build.rollupOptions.onLog;
const EVAL_PUENTE = { code: 'EVAL', id: '/repo/src/app/main.js', message: 'Use of direct `eval`' };

describe('el build de test no avisa por el eval del puente', () => {
  test('el EVAL de src/app/main.js se calla en modo test', () => {
    const vistos = [];
    logDe('test')('warn', EVAL_PUENTE, (nivel, log) => vistos.push(log));
    expect(vistos).toEqual([]);
  });

  test('un EVAL de otro archivo sigue avisando', () => {
    const vistos = [];
    const otro = { ...EVAL_PUENTE, id: '/repo/src/vistas/kal.js' };
    logDe('test')('warn', otro, (nivel, log) => vistos.push(log));
    expect(vistos).toEqual([otro]);
  });

  test('otros avisos siguen saliendo', () => {
    const vistos = [];
    const otro = { code: 'CIRCULAR_DEPENDENCY', message: 'x' };
    logDe('test')('warn', otro, (nivel, log) => vistos.push(log));
    expect(vistos).toEqual([otro]);
  });

  test('el build de producción no calla nada', () => {
    const onLog = logDe('production');
    if (!onLog) return;
    const vistos = [];
    onLog('warn', EVAL_PUENTE, (nivel, log) => vistos.push(log));
    expect(vistos).toEqual([EVAL_PUENTE]);
  });
});

describe('Vitest sin el localStorage de Node 25', () => {
  test('con Node 24 no agrega nada', () => {
    expect(argsDeNode('24.11.1')).toEqual([]);
  });
  test('con Node 25 o más apaga el localStorage de Node en los workers', () => {
    expect(argsDeNode('25.3.0')).toEqual(['--no-experimental-webstorage']);
    expect(argsDeNode('26.0.0')).toEqual(['--no-experimental-webstorage']);
  });
  test('la config de Vitest lo usa con la versión que corre', () => {
    expect(viteConfig({ mode: 'test', command: 'serve' }).test.execArgv)
      .toEqual(argsDeNode(process.versions.node));
  });
});
