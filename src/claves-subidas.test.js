// S20: la configuración, las fórmulas, las noticias y el registro de uso dejaron el navegador (config_equipo y
// actividad). Sus claves de localStorage solo pueden quedar en la lectura del archivo de S11 que hace S19
// (calculo/trabajo.js y su test).
import { test, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const RAIZ = join(import.meta.dirname, '.');
const EXCEPCIONES = new Set(['calculo/trabajo.js', 'calculo/trabajo.test.js', 'claves-subidas.test.js']);
const archivos = dir => readdirSync(dir).flatMap(n => {
  const ruta = join(dir, n);
  return statSync(ruta).isDirectory() ? archivos(ruta) : /\.js$/.test(n) ? [ruta] : [];
});

test('radar_uso, radar_cfg, radar_form y radar_noti no aparecen en src (salvo el importador de S19)', () => {
  const con = archivos(RAIZ)
    .map(r => relative(RAIZ, r))
    .filter(r => !EXCEPCIONES.has(r) && !r.endsWith('ui/kal.js'))
    .filter(r => /radar_uso|radar_cfg|radar_form|radar_noti/.test(readFileSync(join(RAIZ, r), 'utf8')));
  expect(con).toEqual([]);
});
