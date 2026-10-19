// Las fuentes del importador: el JSON actual y el contrato de Lefty (todavía sin implementar).
import { describe, test, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { jsonActual } from './json-actual.js';
import { lefty } from './lefty.js';
import { ErrorImportador } from '../errores.js';

const dirs = [];
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }); });
const archivoCon = contenido => {
  const dir = mkdtempSync(join(tmpdir(), 'importador-fuente-'));
  dirs.push(dir);
  const ruta = join(dir, 'datos.json');
  writeFileSync(ruta, contenido);
  return ruta;
};
const rechaza = async promesa => {
  try { await promesa; } catch (e) { expect(e).toBeInstanceOf(ErrorImportador); return e; }
  throw new Error('se esperaba un ErrorImportador');
};

describe('jsonActual', () => {
  test('lee {meta, personas} de un archivo', async () => {
    const datos = await jsonActual.leer({ archivo: archivoCon('{"meta":{"generado":"2026-10-01"},"personas":[{"id":"a"}]}') });
    expect(datos).toEqual({ meta: { generado: '2026-10-01' }, personas: [{ id: 'a' }] });
  });

  test('sin meta, devuelve un meta vacío', async () => {
    expect((await jsonActual.leer({ archivo: archivoCon('{"personas":[]}') })).meta).toEqual({});
  });

  test('sin ruta de archivo se rechaza: ya no hay datos por defecto dentro del repo (S23)', async () => {
    const e = await rechaza(jsonActual.leer());
    expect(e.codigo).toBe(2);
    expect(e.message).toMatch(/IMPORTADOR_ARCHIVO/);
  });

  test('un archivo que no existe da un error con código 2 y sin la ruta', async () => {
    const e = await rechaza(jsonActual.leer({ archivo: join(tmpdir(), 'importador-no-existe', 'datos.json') }));
    expect(e.codigo).toBe(2);
    expect(e.message).toMatch(/ENOENT/);
  });

  test('un JSON roto no muestra el trozo de texto que cita JSON.parse: son datos', async () => {
    const e = await rechaza(jsonActual.leer({ archivo: archivoCon('{"personas": [{"u": "TEXTO-SECRETO-DE-PRUEBA", ]}') }));
    expect(e.message).toBe('El archivo de datos no es un JSON válido.');
    expect(e.message).not.toContain('SECRETO');
  });

  test('un JSON que no tiene la forma {meta, personas[]} se rechaza', async () => {
    for (const malo of ['[]', '{"personas": "no es lista"}', '{"meta": {}}', 'null']) {
      const e = await rechaza(jsonActual.leer({ archivo: archivoCon(malo) }));
      expect(e.message).toMatch(/no tiene la forma esperada/);
    }
  });
});

describe('lefty (el paso 2, todavía sin implementar)', () => {
  test('tiene nombre y falla de forma explícita, con código 2, en vez de cargar algo inventado', async () => {
    expect(lefty.nombre).toBe('lefty');
    const e = await rechaza(lefty.leer());
    expect(e.codigo).toBe(2);
    expect(e.message).toMatch(/todavía no está implementada/);
    expect(e.message).toMatch(/§9\.3/);
  });

  test('cumple la misma forma de fuente que jsonActual: {nombre, leer}', () => {
    for (const f of [jsonActual, lefty]) {
      expect(typeof f.nombre).toBe('string');
      expect(typeof f.leer).toBe('function');
    }
  });
});
