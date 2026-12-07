// Los E2E en la CI corren con 2 workers (pruebas/proyectos-e2e.mjs). Acá se revisa, sin navegador ni Supabase, que
// el reparto en proyectos de playwright.config.mjs siga siendo el que permite eso sin volver los tests intermitentes:
// los que se repintan en vivo con lo que escribe el otro worker (solos), los de umbral de tiempo y los que cambian la
// configuración del equipo corren al final, de a uno, cada proyecto detrás del anterior; cada spec cae en un solo proyecto; y no hay reintentos que tapen un choque.
import { describe, expect, test } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { PROYECTOS, workersE2E } from '../pruebas/proyectos-e2e.mjs';

const RAIZ = path.resolve(import.meta.dirname, '..');
const CONFIG = readFileSync(path.join(RAIZ, 'playwright.config.mjs'), 'utf8');

// Los specs de pruebas/ tal como los ve Playwright: ruta absoluta y el testMatch por defecto. La vigilancia de
// producción (pruebas/vigia/) tiene su propio config y la CI normal no la corre.
const SPECS = readdirSync(path.join(RAIZ, 'pruebas'), { recursive: true })
  .map((f) => path.join(RAIZ, 'pruebas', String(f)))
  .filter((f) => /\.spec\.mjs$/.test(f));
const lista = (x) => (x === undefined ? [] : [x].flat());
const corre = (p, archivo) => {
  const match = lista(p.testMatch);
  const entra = match.length === 0 || match.some((re) => re.test(archivo));
  return entra && !lista(p.testIgnore).some((re) => re.test(archivo));
};
const proyecto = (nombre) => PROYECTOS.find((p) => p.name === nombre);
const enProyecto = (nombre) => SPECS.filter((f) => corre(proyecto(nombre), f)).map((f) => path.basename(f));

describe('workers de los E2E', () => {
  test('en la CI son 2: el runner tiene 2 vCPU y ahí también corre el Supabase en Docker', () => {
    expect(workersE2E({ CI: 'true' })).toBe(2);
  });

  test('fuera de la CI se deja el valor por defecto de Playwright', () => {
    expect(workersE2E({})).toBeUndefined();
  });

  test('playwright.config.mjs usa ese valor y los proyectos de pruebas/proyectos-e2e.mjs', () => {
    expect(CONFIG).toMatch(/from '\.\/pruebas\/proyectos-e2e\.mjs'/);
    expect(CONFIG).toMatch(/workers: workersE2E\(process\.env\)/);
    expect(CONFIG).toMatch(/PROYECTOS\.map\(/);
  });

  test('sin reintentos: un choque entre tests que corren en paralelo tiene que verse en rojo', () => {
    expect(CONFIG).not.toMatch(/retries\s*:\s*[1-9]/);
  });
});

describe('proyectos de los E2E', () => {
  test('van en cadena: chromium, después solos, tiempos, config-compartida y al final segundo-factor', () => {
    expect(PROYECTOS.map((p) => [p.name, p.dependencies ?? []])).toEqual([
      ['chromium', []],
      ['solos', ['chromium']],
      ['tiempos', ['solos']],
      ['config-compartida', ['tiempos']],
      ['segundo-factor', ['config-compartida']],
    ]);
  });

  test('los que van detrás de chromium corren de a un test por vez', () => {
    for (const p of PROYECTOS.slice(1)) expect(p.workers, p.name).toBe(1);
  });

  test('los specs que se repintan en vivo con lo que escribe el otro worker corren solos, no junto a chromium', () => {
    expect(enProyecto('solos').sort()).toEqual([
      'deshacer-siempre-a-la-vista.spec.mjs', 'no-acepto-y-quitar.spec.mjs', 'pulido-v5.spec.mjs', 's102-captura-ajustes.spec.mjs', 's11-exportar-datos.spec.mjs',
      's32-alertas-calendario.spec.mjs', 's44-cargas-sin-espera.spec.mjs', 's56-captura-publicaciones.spec.mjs',
      's57-reporte-final.spec.mjs', 's58-panel-clientes.spec.mjs', 's79-vistas-por-rol.spec.mjs',
      's83-lote-creadores-y-scouting.spec.mjs', 's88-mi-dia.spec.mjs', 's93-tablero-de-la-campana.spec.mjs',
      's96-aprobacion-equipo.spec.mjs', 's97-revision-cliente.spec.mjs',
    ]);
  });

  test('los umbrales de tiempo (S9: 500 y 1500 ms; S41: 50 ms por tecla) corren en tiempos, no junto a chromium', () => {
    expect(enProyecto('tiempos')).toEqual(['s41-buscador-global.spec.mjs', 's9-sin-esperas.spec.mjs']);
  });

  test('cada spec corre en un solo proyecto, salvo la vigilancia de producción, que no corre en ninguno', () => {
    for (const f of SPECS) {
      const donde = PROYECTOS.filter((p) => corre(p, f)).map((p) => p.name);
      const rel = path.relative(RAIZ, f);
      expect(donde, rel).toHaveLength(rel.startsWith(path.join('pruebas', 'vigia')) ? 0 : 1);
    }
  });

  test('config-compartida y segundo-factor siguen con sus specs', () => {
    expect(enProyecto('config-compartida')).toEqual(['s20-config-compartida.spec.mjs']);
    expect(enProyecto('segundo-factor')).toEqual(['s76-segundo-factor-compartida.spec.mjs']);
  });
});
