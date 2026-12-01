// S115 (CAR-2): con la config de verdad (el plugin archivos-del-radar de vite.config.js), un build chico: la entrada
// con la marca y un import('./main.js'); main.js importa una parte propia y otra que comparte con la entrada. La marca
// queda cambiada por la lista de main y su parte, sin la compartida (ya llegó con la entrada).
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test, expect, beforeAll, afterAll } from 'vitest';
import { build } from 'vite';
import viteConfig from '../vite.config.js';

let carpeta;
const armar = async (mode) => {
  const { build: b, plugins } = viteConfig({ mode, command: 'build' });
  const salida = await build({
    configFile: false, root: carpeta, logLevel: 'silent',
    plugins: plugins.filter(p => p.name === 'archivos-del-radar'),
    build: {
      write: false, minify: b.minify,
      rollupOptions: { input: join(carpeta, 'src/app/arranque.js'), output: { ...b.rollupOptions.output, codeSplitting: undefined } },
    },
  });
  return (Array.isArray(salida) ? salida : [salida]).flatMap(s => s.output).filter(a => a.type === 'chunk');
};

beforeAll(() => {
  carpeta = mkdtempSync(join(tmpdir(), 'radar-precarga-'));
  mkdirSync(join(carpeta, 'src/app'), { recursive: true });
  const f = (n, t) => writeFileSync(join(carpeta, 'src/app', n), t);
  f('comun.js', 'export const comun = () => globalThis.x = 1;\n');
  f('parte.js', 'export const parte = () => globalThis.y = 2;\n');
  f('main.js', "import { comun } from './comun.js';\nimport { parte } from './parte.js';\ncomun(); parte();\n");
  f('arranque.js', "import { comun } from './comun.js';\nconst ARCHIVOS = '__ARCHIVOS_DEL_RADAR__';\n"
    + "globalThis.lista = ARCHIVOS; comun();\nglobalThis.abrir = () => import('./main.js');\n");
});
afterAll(() => { rmSync(carpeta, { recursive: true, force: true }); });

describe('archivos-del-radar', () => {
  for (const mode of ['production', 'test']) {
    test(`${mode}: la marca queda cambiada por main y su parte, sin lo que ya trae la entrada`, async () => {
      const trozos = await armar(mode);
      const entrada = trozos.find(t => t.isEntry);
      const main = trozos.find(t => /[\\/]src[\\/]app[\\/]main\.js$/.test(t.facadeModuleId || ''));
      expect(entrada.code).not.toContain('__ARCHIVOS_DEL_RADAR__');
      const lista = JSON.parse(entrada.code.match(/(\["\/[^\]]*\])/)?.[1] || 'null');
      const esperados = [main.fileName, ...main.imports.filter(i => !entrada.imports.includes(i) && i !== entrada.fileName)];
      expect(lista).toEqual(esperados.map(f => `/${f}`));
      expect(lista[0]).toMatch(/main/);
    }, 60000);
  }
});
