// Una regla que usan el Radar y una Edge Function vive en un solo lugar: en supabase/functions/ (lo que el servidor
// puede desplegar), y src/calculo/ la reexporta con `export { … } from`. Si los dos lados la definen por su cuenta, las
// copias se separan sin que nada avise (pasó con emailDeUsuario: el login y Ajustes tenían cada uno la suya).
// Este test busca nombres definidos (`export const` o `export function`) en los dos lados a la vez.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

const RAIZ = fileURLToPath(new URL('../../', import.meta.url));
const DEFINE = /^export\s+(?:const|let|function|async\s+function|class)\s+([A-Za-z_$][\w$]*)/gm;

const archivos = (dir) => readdirSync(dir).flatMap((n) => {
  const ruta = join(dir, n);
  if (statSync(ruta).isDirectory()) return archivos(ruta);
  return /\.js$/.test(n) && !/\.test\.js$/.test(n) ? [ruta] : [];
});

/** @returns {Map<string, string[]>} nombre → archivos (relativos a la raíz) que lo definen */
const definiciones = (dir) => {
  const m = new Map();
  for (const f of archivos(join(RAIZ, dir))) {
    for (const [, nombre] of readFileSync(f, 'utf8').matchAll(DEFINE)) {
      m.set(nombre, [...(m.get(nombre) || []), relative(RAIZ, f)]);
    }
  }
  return m;
};

describe('una sola fuente entre src/calculo/ y supabase/functions/', () => {
  test('ningún nombre se define en los dos lados (el Radar lo reexporta)', () => {
    const servidor = definiciones('supabase/functions');
    const radar = definiciones('src/calculo');
    const repetidos = [...radar.keys()].filter((n) => servidor.has(n))
      .map((n) => `${n}: ${radar.get(n).join(', ')} y ${servidor.get(n).join(', ')}`);
    expect(repetidos).toEqual([]);
  });

  test('el login y Ajustes usan la misma emailDeUsuario', async () => {
    const login = await import('../calculo/usuario.js');
    const reglas = await import('../../supabase/functions/admin-usuarios/reglas.js');
    expect(login.emailDeUsuario).toBe(reglas.emailDeUsuario);
    expect(login.DOMINIO).toBe(reglas.DOMINIO);
  });
});
